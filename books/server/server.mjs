// 共通本棚 books.parumenn.com — 認証 + 本棚APIサーバ（依存ゼロの node 単体）
// 流儀は link/auth/server.mjs に合わせる:
// - パスワードは scrypt (PHC文字列) で検証。平文・ハッシュは Git に入れず k8s Secret から env 注入
// - サーバ側セッション（トークン本体は Cookie のみ、保存は SHA-256 ハッシュ）
// - Cookie: __Host-booksadmin / HttpOnly / Secure / SameSite=Lax、絶対期限30日・アイドル7日
// - 状態は DATA_DIR/state.json に永続化（hostPath PV）
// 本棚データ（Work / Edition / Holding の3層）は works[].holdings[] として保持し、
// 取り込み時は ISBN > ASIN > タイトル+著者の正規化一致 で既存 Work に統合する。
// v2 (マネーフォワード式アカウント連携):
// - 各PFのアカウント認証情報は AES-256-GCM で暗号化し、暗号文だけを state.json に保存する。
//   平文パスワードは保存・Git・ログ・API応答のいずれにも絶対に出さない。
// - 暗号化マスターキー BOOKS_VAULT_KEY (base64, 32byte) は k8s Secret books-secret から env 注入。
// - 同期はアカウント単位・直列実行のみ（メモリ逼迫対策）。2FAコードは保存せず、
//   継続用セッションはメモリ上のみに最大10分保持する。
import http from 'node:http';
import dns from 'node:dns/promises';
import net from 'node:net';
import tls from 'node:tls';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath} from 'node:url';
import { AsyncLocalStorage } from 'node:async_hooks';

const PORT = Number(process.env.PORT || 8080);
const DATA_DIR = process.env.DATA_DIR || '/data';
const STATIC_DIR = process.env.STATIC_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'app');

// ---------- i18n (B26): 文字列カタログ (app/i18n/<lang>.json) ----------
const LANGS = ['ja','en','ko','zh-Hans','zh-Hant','fr','es','ru','pt','de','it','id','vi','th','hi'];
const CATALOGS = {};
for (const l of LANGS) { try { CATALOGS[l] = JSON.parse(fs.readFileSync(path.join(STATIC_DIR, 'i18n', l + '.json'), 'utf8')); } catch (e) { console.error('[i18n] catalog load failed:', l, e.message); } }
const als = new AsyncLocalStorage();
function currentLang() { const st = als.getStore(); return (st && LANGS.includes(st.lang)) ? st.lang : 'ja'; }
function msgFor(lang, key, vars) {
  let v = (CATALOGS[lang] && CATALOGS[lang][key]) || (CATALOGS.ja && CATALOGS.ja[key]) || key;
  if (vars) for (const k of Object.keys(vars)) v = String(v).split('{' + k + '}').join(String(vars[k]));
  return v;
}
function langOfUser(uid) { const l = uid && state.langPref && state.langPref[uid]; return LANGS.includes(l) ? l : 'ja'; }
function langFromAccept(h) {
  for (const part of String(h || '').split(',')) {
    const tag = part.split(';')[0].trim(); if (!tag) continue;
    if (tag === 'zh-TW' || tag === 'zh-HK' || tag.startsWith('zh-Hant')) return 'zh-Hant';
    if (tag === 'zh' || tag.startsWith('zh')) return 'zh-Hans';
    const p = tag.split('-')[0]; if (LANGS.includes(tag)) return tag; if (LANGS.includes(p)) return p;
  }
  return 'ja';
}
function parseCookies(req) { const out = {}; for (const part of String(req.headers.cookie || '').split(';')) { const i = part.indexOf('='); if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim(); } return out; }
function langOfReq(req) {
  try { const c = parseCookies(req); const cl = c.books_lang && decodeURIComponent(c.books_lang); if (LANGS.includes(cl)) return cl; } catch {}
  try { const uid = curUserId(req); if (uid) { const l = langOfUser(uid); if (l !== 'ja') return l; } } catch {}
  return langFromAccept(req.headers['accept-language']);
}

const PASSWORD_HASH = process.env.BOOKS_ADMIN_PASSWORD_HASH || '';
const VAULT_KEY_B64 = process.env.BOOKS_VAULT_KEY || '';
const COOKIE_NAME = '__Host-booksadmin';
const SESSION_ABS_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_IDLE_MS = 24 * 60 * 60 * 1000; // F10: sessions guard third-party credentials; idle window shortened from 7d to 24h (absolute cap stays 30d)
const STATE_FILE = path.join(DATA_DIR, 'state.json');

fs.mkdirSync(DATA_DIR, { recursive: true});

function loadState() {
try {
const s = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
if (!s.accounts) s.accounts = [];
if (!s.works) s.works = [];
if (!s.platforms) s.platforms = {};
if (!s.sessions) s.sessions = {};
if (!s.passkeys) s.passkeys = [];
if (!s.totp) s.totp = {};
if (!s.vault) s.vault = { users: {} };
if (!s.notices) s.notices = [];
return s;
} catch {
return { accounts: [], works: [], platforms: {}, sessions: {}, passkeys: [], totp: {}, vault: { users: {} }, notices: [] };
}
}
const state = loadState();
// v1 -> v2 アカウント移行: 連携状態モデルの既定値を補う
for (const a of state.accounts) {
if (!a.connection_status) a.connection_status = a.credentialEnc ? 'linked' : 'not_linked';
if (!('last_sync_at' in a)) a.last_sync_at = null;
if (!('last_sync_result' in a)) a.last_sync_result = null;
if (!('loginId' in a)) a.loginId = '';
if (!('attention' in a)) a.attention = null;
if (!('auto' in a)) a.auto = null;
}
// v2.7 表示状態 (visibility) 移行: 既存の本はすべて visible として扱う
const VISIBILITIES = ['visible', 'secret', 'hidden'];
const visOf = w => VISIBILITIES.includes(w && w.visibility) ? w.visibility : 'visible';
for (const w of state.works) w.visibility = visOf(w);
let saveTimer = null;
function saveState() {
clearTimeout(saveTimer);
saveTimer = setTimeout(() => {
const tmp = STATE_FILE + '.tmp';
fs.writeFileSync(tmp, JSON.stringify(state, null, 1));
fs.renameSync(tmp, STATE_FILE);
}, 50);
}
function saveNow() {
clearTimeout(saveTimer);
const tmp = STATE_FILE + '.tmp';
fs.writeFileSync(tmp, JSON.stringify(state, null, 1));
fs.renameSync(tmp, STATE_FILE);
scheduleDbSave();
}

// ---------- credential vault: envelope encryption (B8, Phase 2) ----------
// KEK = BOOKS_VAULT_KEY (env/Secret)。ユーザーごとにランダムな DEK を生成し、
// KEK で包んで (wrap) state.vault.users[uid] に保持する。認証情報・セッションは
// DEK で暗号化する (形式 v:2)。旧形式 v:1 は KEK 直接暗号化で、移行時に v:2 へ
// 再暗号化する。KEK ローテーションは BOOKS_VAULT_KEY_PREV に旧 KEK を入れて
// 起動すると、起動時移行が全 DEK を新 KEK で包み直す (データ本体は触らない)。
// 漏洩時の影響範囲: state だけ漏れても KEK なしでは復号不可。KEK が漏れても
// 対象ユーザーの DEK だけを失効 (再生成+再暗号化) すれば当該ユーザーに限定できる。
const KEK_PREV_B64 = process.env.BOOKS_VAULT_KEY_PREV || '';
function kekFrom(b64) { if (!b64) return null; const k = Buffer.from(b64, 'base64'); return k.length === 32 ? k : null; }
function vaultKey() { return kekFrom(VAULT_KEY_B64); }
function prevKek() { return kekFrom(KEK_PREV_B64); }
const vaultReady = () => !!vaultKey();
function gcmEncrypt(key, plainBuf) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(plainBuf), cipher.final()]);
  return { alg: 'aes-256-gcm', iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') };
}
function gcmDecrypt(key, enc) {
  if (!key || !enc || enc.alg !== 'aes-256-gcm') return null;
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(enc.iv, 'base64'));
    d.setAuthTag(Buffer.from(enc.tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(enc.data, 'base64')), d.final()]);
  } catch { return null; }
}
function dekFor(ownerId, create) {
  if (!ownerId || !vaultKey()) return null;
  if (!state.vault) state.vault = { users: {} };
  if (!state.vault.users) state.vault.users = {};
  let rec = state.vault.users[ownerId];
  if (rec) {
    let dek = gcmDecrypt(vaultKey(), rec.wrapped);
    if (!dek && prevKek()) {
      dek = gcmDecrypt(prevKek(), rec.wrapped);
      if (dek) { rec.wrapped = { v: 2, ...gcmEncrypt(vaultKey(), dek) }; rec.kekVer = 2; }
    }
    if (dek) return dek;
    if (!create) return null;
  }
  if (!create) return null;
  const dek = crypto.randomBytes(32);
  state.vault.users[ownerId] = { wrapped: { v: 2, ...gcmEncrypt(vaultKey(), dek) }, createdAt: new Date().toISOString(), kekVer: 2 };
  return dek;
}
function encryptCredential(plain, ownerId) {
  const dek = ownerId ? dekFor(ownerId, true) : null;
  if (dek) return { v: 2, ...gcmEncrypt(dek, Buffer.from(String(plain), 'utf8')) };
  const key = vaultKey();
  if (!key) return null;
  return { v: 1, ...gcmEncrypt(key, Buffer.from(String(plain), 'utf8')) };
}
function decryptCredential(enc, ownerId) {
  if (!enc) return null;
  if (enc.v === 2) {
    const dek = ownerId ? dekFor(ownerId, false) : null;
    const buf = dek ? gcmDecrypt(dek, enc) : null;
    return buf ? buf.toString('utf8') : null;
  }
  let buf = gcmDecrypt(vaultKey(), enc);
  if (!buf && prevKek()) buf = gcmDecrypt(prevKek(), enc);
  return buf ? buf.toString('utf8') : null;
}
// API応答用: 暗号文を落とし、状態だけを返す
function publicAccount(a) {
const { credentialEnc, sessionEnc, ...rest } = a;
return { ...rest, hasCredential: !!credentialEnc, hasSession: !!sessionEnc };
}
function encryptFor(acc, plain) { return encryptCredential(plain, acc && acc.ownerId); }
function decryptFor(acc, enc) { return decryptCredential(enc, acc && acc.ownerId); }
// 起動時移行: v1 (KEK直接) の暗号文をすべて v2 (DEK) へ再暗号化し、
// 旧 KEK で包まれた DEK を新 KEK で包み直す。失敗した項目は旧形式のまま残し
// (復号不能にしない)、件数だけをログに出す (値は出さない)。
function migrateVault() {
  if (!vaultKey()) return { migrated: 0, rewrapped: 0, failed: 0 };
  let migrated = 0, rewrapped = 0, failed = 0;
  for (const uid of Object.keys((state.vault && state.vault.users) || {})) {
    const before = JSON.stringify(state.vault.users[uid].wrapped);
    dekFor(uid, false);
    if (JSON.stringify(state.vault.users[uid].wrapped) !== before) rewrapped++;
  }
  for (const acc of state.accounts) {
    for (const field of ['credentialEnc', 'sessionEnc']) {
      const enc = acc[field];
      if (enc && enc.v !== 2) {
        const plain = decryptCredential(enc, acc.ownerId);
        if (plain == null) { failed++; continue; }
        const ne = encryptFor(acc, plain);
        if (ne && ne.v === 2) { acc[field] = ne; migrated++; } else failed++;
      }
    }
  }
  for (const uid of Object.keys(state.totp || {})) {
    const t = state.totp[uid];
    if (t && t.secretEnc && t.secretEnc.v !== 2) {
      const plain = decryptCredential(t.secretEnc, uid);
      if (plain != null) { const ne = encryptCredential(plain, uid); if (ne && ne.v === 2) { t.secretEnc = ne; migrated++; } }
    }
  }
  if (migrated || rewrapped) saveNow();
  console.log('[vault] migration: re-encrypted=' + migrated + ' rewrapped=' + rewrapped + ' failed=' + failed);
  return { migrated, rewrapped, failed };
}
// ---------- password (scrypt, PHC 文字列形式 / link-auth と同一形式) ----------
function scryptAsync(password, salt, keylen, params) {
return new Promise((resolve, reject) => {
crypto.scrypt(password, salt, keylen, params, (err, key) => err? reject(err): resolve(key));
});
}
async function verifyPasswordHash(password, phc) {
const m = /^\$scrypt\$ln=(\d+),r=(\d+),p=(\d+)\$([A-Za-z0-9+/=]+)\$([A-Za-z0-9+/=]+)$/.exec(phc || '');
if (!m) return false;
const params = { N: 2 ** Number(m[1]), r: Number(m[2]), p: Number(m[3]), maxmem: 128 * 1024 * 1024};
const salt = Buffer.from(m[4], 'base64');
const expected = Buffer.from(m[5], 'base64');
const derived = await scryptAsync(password, salt, expected.length, params);
return crypto.timingSafeEqual(derived, expected);
}
async function verifyPassword(password) { return verifyPasswordHash(password, PASSWORD_HASH); }
export async function hashPassword(password) {
const salt = crypto.randomBytes(16);
const key = await scryptAsync(password, salt, 64, { N: 2 ** 14, r: 8, p: 1, maxmem: 128 * 1024 * 1024});
return `$scrypt$ln=14,r=8,p=1$${salt.toString('base64')}$${key.toString('base64')}`;
}

// ---------- パスワードポリシー (B-02, 2026-12-11) ----------
// 新規設定・リセット・変更時のみ適用する (既存パスワードでのログインは不変)。
// 最低12文字 + 頻出パスワードリスト照合 (末尾の数字・記号を剥がした形でも照合)
// + 明白なパターン (同一文字のみ・連番・キーボード列) の拒否。
const COMMON_PASSWORDS = new Set(('123456 123456789 12345 12345678 qwerty password 1234567 123123 1234567890 1234 111111 1234567 123456 654321 555555 7777777 88888888 123321 qwertyuiop 666666 987654321 123qwe qwerty123 1q2w3e4r 1qaz2wsx zxcvbnm asdfgh asdfghjkl qazwsx iloveyou football baseball dragon monkey shadow superman trustno1 sunshine master michael ashley bailey passw0rd starwars computer michelle jessica pepper 1111 zxcvbn 121212 qwert pass 11111111 1234 qwertyuiop mynoob 12345 123456 abc123 password1 admin123 admin welcome login123 admin1234 root1234 changeme letmein123 letmein pass1234 p@ssw0rd p@ssword default 123456a 123abc a123456 aa123456 abc1234 qwe123 qweasd 123qweasd 159357 123456q 987654 123654 456789 147258 123698745 159753 qaz123 123qwe123 qwe123456 12345a 123456abc 123456789a 1q2w3e qwerty1 password123 pass123 123pass test1234 test123 guest123 user1234 demo1234 secret123 secret love123 god123 sex123 1234567891 12345678910 1111111111 222222 333333 444444 555555555 777777 999999 000000 101010 12121212 12345678901 qwerty1234 qwerty12 asdf1234 asdfgh123 zxcv1234 iloveyou1 princess rockyou nicole anthony justin andrew joshua daniel matrix hello123 freedom whatever nicole1 jordan michael1 hunter charlie thomas soccer hockey killer george crazy pepper1 ginger marlboro diamond golden silver bronze copper happy1 summer winter spring autumn hello1234 welcome1 welcome123 login1234 sun123 flower power123 dragon1 dragon123 ninja mustang access charlie1 aa1234567 passw0rd1 password12 password1234 pass12345 admin2023 admin2024 qwerty2023 qwerty2024 toor rootme guest user pass test qwert qwertyu qwertyui qwertyuiop1 123456789q qazwsxedc zaq12wsx 1qazxsw2 12344321 112233 11223344 123443211234 111222 111222333 123123123 123456654321 qweasdzxc zxcvbn123 zxcvbnm123 asdfghjkl1 asdfghjk qwert12345 qwerty12345 147852369 123456789qwerty qwerty123456789 qaz123456 12345qwert qwertyuiop123 asd123 asd1234 asd12345 asdf123 asdf12345 fubar123 soccer1 soccer123 baseball1 baseball123 football1 football123 monkey1 monkey123 shadow1 shadow123 superman1 batman batman1 batman123 spiderman spiderman1 superman123 michael1 michael123 jessica1 jessica123 ashley1 ashley123 daniel1 daniel123 andrew1 andrew123 joshua1 joshua123 matthew matthew1 nicholas samantha elizabeth margaret jennifer michelle1 kimberly amanda stephanie rebecca christin nicole1 heather heather1 debbie pamela julie julie1 karen karen1 crystal crystal1 shannon shannon1 virginia virginia1 deborah carolyn christine marie catherine catherine1 diana diana1 theresa janice janice1 joyce joyce1 doris doris1 mildred mildred1 pamela1 amber amber1 evelyn evelyn1 robin robin1 kelly kelly1 christina christina1 ruth ruth1 katherine katherine1').split(/\s+/).filter(Boolean));
function passwordPolicyOk(pw) {
  const s = String(pw == null ? '' : pw);
  if (s.length < 12 || s.length > 256) return false;
  const low = s.toLowerCase();
  if (COMMON_PASSWORDS.has(low)) return false;
  const stripped = low.replace(/[0-9!@#$%^&*._\-+]+$/g, '');
  if (stripped && stripped !== low && COMMON_PASSWORDS.has(stripped)) return false;
  if (/^(.)\1+$/.test(s)) return false;
  const seqRows = ['0123456789', 'abcdefghijklmnopqrstuvwxyz', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
  for (const row of seqRows) for (const dir of [row, row.split('').reverse().join('')]) { let run = 1; for (let i = 1; i < low.length; i++) { const a = dir.indexOf(low[i - 1]), b = dir.indexOf(low[i]); run = (a >= 0 && b === a + 1) ? run + 1 : 1; if (run >= 8) return false; } }
  return true;
}
// B-05: 未登録メールでも scrypt 検証相当の時間を消費し、タイミング差で
// アカウント存在を推測できないようにするための固定ダミー PHC 文字列。
const DUMMY_PHC = '$scrypt$ln=14,r=8,p=1$AAECAwQFBgcICQoLDA0ODw==$AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8gISIjJCUmJygpKissLS4vMDEyMzQ1Njc4OTo7PD0+P0A=';


// ---------- sessions ----------
const tokenHash = t => crypto.createHash('sha256').update(String(t)).digest('hex');
function createSession(userId, meta) {
const token = crypto.randomBytes(32).toString('base64url');
const now = Date.now();
state.sessions[tokenHash(token)] = { created: now, seen: now, expires: now + SESSION_ABS_MS, userId: userId || null, ua: String((meta && meta.ua) || '').slice(0, 200), ip: String((meta && meta.ip) || '').slice(0, 64), country: String((meta && meta.country) || '').slice(0, 8) };
saveNow();
return { token, expires: now + SESSION_ABS_MS};
}
function getSession(req) {
const cookies = {};
for (const part of String(req.headers.cookie || '').split(';')) {
const i = part.indexOf('=');
if (i > 0) cookies[part.slice(0, i).trim()] = part.slice(i + 1).trim();
}
const token = cookies[COOKIE_NAME];
if (!token) return null;
const hash = tokenHash(token);
const s = state.sessions[hash];
if (!s) return null;
const now = Date.now();
if (now > s.expires || now - s.seen > SESSION_IDLE_MS) { delete state.sessions[hash]; saveNow(); return null;}
s.seen = now;
return { token, hash, session: s};
}
function setSessionCookie(res, token, expires) {
res.setHeader('Set-Cookie', `${COOKIE_NAME}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Expires=${new Date(expires).toUTCString()}`);
}
function clearSessionCookie(res) {
res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Expires=Thu, 01 Jan 1970 00:00:00 GMT`);
}
// シークレット本棚の解錠状態はセッション単位で保持する（ログアウト／セッション切れで再ロック）
function secretUnlocked(req) {
const s = getSession(req);
return !!(s && s.session && s.session.secretUnlocked);
}

// ---------- matching ----------
const norm = s => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s　・:：/／\-―ー~〜!！?？「」『』（）()]/g, '');
const digits = s => String(s || '').replace(/[^0-9xX]/g, '').toLowerCase();
function findWork(item, ownerId) {
const candidates = ownerId ? state.works.filter(w => ownsWork(w, ownerId)) : state.works;
const isbn = digits(item.isbn);
if (isbn) {
const hit = candidates.find(w => digits(w.isbn) === isbn);
if (hit) return hit;
}
const asin = String(item.asin || '').trim().toUpperCase();
if (asin) {
const hit = candidates.find(w => String(w.asin || '').trim().toUpperCase() === asin);
if (hit) return hit;
}
const t = norm(item.title), a = norm(item.author);
if (t) {
const hit = candidates.find(w => norm(w.title) === t && norm(w.author) === a);
if (hit) return hit;
}
return null;
}
const newId = p => p + '_' + crypto.randomBytes(8).toString('hex');
function resolveOwner(item) {
const aid = item && item.holding && item.holding.accountId;
if (aid) { const a = state.accounts.find(x => x.id === aid); if (a) return a.ownerId || null; }
return activeOwnerId;
}
function upsertBook(item) {
const ownerId = resolveOwner(item);
let work = findWork(item, ownerId);
const matched = !!work;
if (!work) {
work = {
id: newId('w'),
title: String(item.title || '（無題）').slice(0, 300),
author: String(item.author || '').slice(0, 200),
series: String(item.series || '').slice(0, 200),
volume: String(item.volume || '').slice(0, 50),
isbn: String(item.isbn || '').slice(0, 30),
asin: String(item.asin || '').slice(0, 30),
publisher: String(item.publisher || '').slice(0, 200),
coverUrl: sanitizeCoverUrl(item.coverUrl),
visibility: 'visible',
ownerId: ownerId || null,
visMap: {},
seriesMap: {},
holdings: [],
};
state.works.push(work);
} else {
for (const k of ['series', 'volume', 'isbn', 'asin', 'publisher']) {
if (!work[k] && item[k]) work[k] = String(item[k]).slice(0, 2000);
}
if (!work.coverUrl && item.coverUrl) { const cv = sanitizeCoverUrl(item.coverUrl); if (cv) work.coverUrl = cv; }
}
const h = item.holding || {};
let accountId = h.accountId || null;
if (!accountId && h.platform && h.accountLabel) {
let acc = state.accounts.find(a => a.platform === h.platform && a.label === h.accountLabel && (!ownerId || a.ownerId === ownerId));
if (!acc) {
acc = { id: newId('a'), platform: h.platform, label: String(h.accountLabel).slice(0, 100), loginId: '', loginIdHint: '', credentialEnc: null, connection_status: 'not_linked', last_sync_at: null, last_sync_result: null, status: 'active', createdAt: new Date().toISOString(), ownerId: ownerId || null };
state.accounts.push(acc);
}
accountId = acc.id;
}
const acc = state.accounts.find(a => a.id === accountId);
const platform = h.platform || (acc && acc.platform) || '';
if (platform || accountId) {
const unitFields = {};
if (h.unitType === 'episode' || h.unitType === 'volume') {
unitFields.unitType = h.unitType;
if (typeof h.ownedUnits === 'string') unitFields.ownedUnits = h.ownedUnits.slice(0, 2000);
if (Number.isFinite(Number(h.unitCount))) unitFields.unitCount = Math.max(0, Math.floor(Number(h.unitCount)));
if (Number.isFinite(Number(h.totalUnits)) && Number(h.totalUnits) > 0) unitFields.totalUnits = Math.floor(Number(h.totalUnits));
if (h.expiresAt) unitFields.expiresAt = String(h.expiresAt).slice(0, 40);
}
const dup = work.holdings.find(x => x.accountId === accountId && x.platform === platform && (x.unitType || null) === (unitFields.unitType || null));
if (!dup) {
work.holdings.push({
id: newId('h'),
accountId,
platform,
type: ['購入', '読み放題', '無料', 'レンタル', 'その他'].includes(h.type) ? h.type : '購入',
progress: Math.max(0, Math.min(100, Number(h.progress) || 0)),
purchasedAt: String(h.purchasedAt || '').slice(0, 20),
openUrl: String(h.openUrl || '').slice(0, 2000),
...unitFields,
});
} else if (unitFields.unitType) {
// 話/巻単位の所持 (ピッコマ等) は再同期で内訳を最新化する (件数・期限・開くURL)
Object.assign(dup, unitFields);
if (h.openUrl) dup.openUrl = String(h.openUrl).slice(0, 2000);
}
}
return { work, matched };
}

// ---------- platform sync (Kindle / Amazon) ----------
// 方針: HTTPベース・直列実行のみ。ヘッドレスブラウザは使わない（メモリ逼迫対策）。
// Amazonログインはフォーム遷移式。CAPTCHA が出たら自動化は諦め、代替手段を案内する。
// 2FA の継続セッション (Cookie jar とフォーム) はメモリ上のみ・10分で破棄し、コードは保存しない。
const SYNC_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
// 同期の並行制御 (Phase 2, A6): アカウント単位の排他 + 全体上限 + 順番待ちキュー。
// 上限の根拠: ホスト 7.1GB / available 約1.3GB。ブラウザを使う同期は sync-chrome
// 共有でログイン時約570MB を使うため、ブラウザ系と HTTP 系を合わせて同時2件まで
// に制限する (2件でも Chrome 実働は実質1コンテキストずつで上限内に収まる)。
const SYNC_MAX_CONCURRENT = Math.max(1, Number(process.env.BOOKS_SYNC_MAX || 2));
const syncRunning = new Set(); // accountId
const syncWaiters = []; // { accountId, resolve, timer }
function syncTryAcquire(accountId) {
  if (syncRunning.has(accountId)) return 'account_busy';
  if (syncRunning.size >= SYNC_MAX_CONCURRENT) return 'capacity';
  syncRunning.add(accountId); return 'ok';
}
function syncAcquire(accountId, waitMs) {
  const first = syncTryAcquire(accountId);
  if (first !== 'capacity' || !waitMs) return Promise.resolve(first);
  return new Promise(resolve => {
    const w = { accountId, resolve, timer: null };
    w.timer = setTimeout(() => { const i = syncWaiters.indexOf(w); if (i >= 0) syncWaiters.splice(i, 1); resolve('capacity'); }, waitMs);
    syncWaiters.push(w);
  });
}
function syncRelease(accountId) {
  syncRunning.delete(accountId);
  for (let i = 0; i < syncWaiters.length && syncRunning.size < SYNC_MAX_CONCURRENT; i++) {
    const w = syncWaiters[i];
    if (syncRunning.has(w.accountId)) continue;
    syncWaiters.splice(i, 1); clearTimeout(w.timer); syncRunning.add(w.accountId); w.resolve('ok'); i--;
  }
}
const syncBusy = false; // 互換参照用 (実判定は syncRunning を使う)
// 一時停止フラグ (2026-12-08 運用措置): BOOKS_SYNC_DISABLED=1 の間は同期・対話型ログインを実行しない
const SYNC_DISABLED = process.env.BOOKS_SYNC_DISABLED === '1';
const pendingMfa = new Map(); // accountId -> { jar, form, url, expires }

class CookieJar {
constructor() { this.map = new Map(); }
absorb(res) {
const list = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
for (const c of list) {
const pair = c.split(';')[0];
const i = pair.indexOf('=');
if (i > 0) this.map.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
}
}
header() { return [...this.map.entries()].map(([k, v]) => `${k}=${v}`).join('; '); }
has(k) { return this.map.has(k); }
names() { return [...this.map.keys()]; }
}
async function httpFetch(jar, url, opt = {}) {
let current = url, method = opt.method || 'GET', body = opt.body;
const chain = []; // 遷移チェーン診断用 (host/パス/ステータスのみ。クエリや値は残さない)
for (let hop = 0; hop < 8; hop++) {
const headers = { 'User-Agent': SYNC_UA, 'Accept-Language': 'ja-JP,ja;q=0.9', ...(opt.headers || {}) };
if (jar && jar.header()) headers.Cookie = jar.header();
const res = await fetch(current, { method, body, redirect: 'manual', headers, signal: AbortSignal.timeout(20000) });
if (jar) jar.absorb(res);
try { const u = new URL(current); chain.push({ status: res.status, host: u.hostname, path: u.pathname }); } catch {}
if ([301, 302, 303, 307, 308].includes(res.status)) {
const loc = res.headers.get('location');
const text = await res.text();
if (!loc) return { res, url: current, text, chain };
if (res.status === 303 || ((res.status === 301 || res.status === 302) && method === 'POST')) { method = 'GET'; body = undefined; }
current = new URL(loc, current).toString();
continue;
}
return { res, url: current, text: await res.text(), chain };
}
throw new Error('too_many_redirects');
}
const decodeEntities = s => String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
// 属性は " と ' の両対応で読む (Amazonのページは両方が混在する)
function parseAttrs(tag) {
const attrs = {};
for (const am of tag.matchAll(/([\w-]+)\s*=\s*"([^"]*)"/g)) attrs[am[1].toLowerCase()] = decodeEntities(am[2]);
for (const am of tag.matchAll(/([\w-]+)\s*=\s*'([^']*)'/g)) if (!(am[1].toLowerCase() in attrs)) attrs[am[1].toLowerCase()] = decodeEntities(am[2]);
return attrs;
}
function parseForms(html) {
const forms = [];
const re = /<form[^>]*>/gi;
let m;
while ((m = re.exec(html))) {
const tag = m[0];
const end = html.indexOf('</form>', re.lastIndex);
const inner = html.slice(re.lastIndex, end < 0 ? undefined : end);
const attrs = parseAttrs(tag);
const fields = {};
const inputs = [];
for (const im of inner.matchAll(/<input[^>]*>/gi)) {
const a = parseAttrs(im[0]);
if (a.name) { fields[a.name] = a.value || ''; inputs.push({ name: a.name, id: a.id || '', type: (a.type || '').toLowerCase(), value: a.value || '' }); }
}
// <button name=...> や submit input の name/value も送信に必要なページがある
const buttons = [];
for (const bm of inner.matchAll(/<button[^>]*>/gi)) {
const a = parseAttrs(bm[0]);
if (a.name) buttons.push({ name: a.name, value: a.value || '' });
}
for (const inp of inputs) if (inp.type === 'submit' && inp.name) buttons.push({ name: inp.name, value: inp.value || '' });
// <select> は選択中 (なければ先頭) の option 値を入れる
for (const sm of inner.matchAll(/<select[^>]*>[\s\S]*?<\/select>/gi)) {
const a = parseAttrs(sm[0].slice(0, sm[0].indexOf('>') + 1));
if (!a.name) continue;
const opts = [...sm[0].matchAll(/<option[^>]*>/gi)].map(om => parseAttrs(om[0]));
const sel = opts.find(o => 'selected' in o) || opts[0];
fields[a.name] = sel ? (sel.value || '') : '';
}
forms.push({ action: attrs.action || '', method: (attrs.method || 'GET').toUpperCase(), id: attrs.id || '', name: attrs.name || '', fields, inputs, buttons });
}
return forms;
}
const stripTags = s => decodeEntities(String(s || '').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
// Amazonの「見えている」エラーテキストだけを抜く。要素の存在だけではエラー扱いしない
// (旧実装は auth-error-message-box の文字列が含まれるだけで一律エラー判定していた)
function extractVisibleError(html) {
const texts = [];
for (const re of [/id="auth-error-message-box"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi, /a-alert-error[^>]*>([\s\S]*?)<\/div>/gi, /id="auth-error-[^"]*"[^>]*>([\s\S]*?)<\/div>/gi]) {
for (const m of html.matchAll(re)) { const t = stripTags(m[1]); if (t && t.length > 3 && !/JavaScript/i.test(t)) texts.push(t); }
}
for (const kw of ['パスワードが正しくありません', 'コードが正しく', '入力したコード', 'アカウントが見つかりません', 'メールアドレスが正しくありません', 'サインインできません', '問題が発生しました']) {
if (html.includes(kw) && !texts.length) { const i = html.indexOf(kw); texts.push(stripTags(html.slice(Math.max(0, i - 60), i + 120))); }
}
return [...new Set(texts)].join(' / ').slice(0, 300);
}
const pageTitle = html => { const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html || ''); return m ? stripTags(m[1]).slice(0, 80) : ''; };
const pathOf = url => { try { return new URL(url).pathname; } catch { return ''; } };
// 診断情報: 認証情報・OTP・hidden値そのものは入れない (パス/タイトル/フォームID/フィールド名/見えているエラー文だけ)
function diagFor(html, url, status, jar) {
return {
http: status || null,
host: (() => { try { return new URL(url).hostname; } catch { return ''; } })(),
path: pathOf(url),
title: pageTitle(html),
cookieNames: jar ? jar.names() : undefined,
forms: parseForms(html).slice(0, 4).map(f => ({ id: f.id || f.name || '', action: pathOf(new URL(f.action || url, url).toString()), fields: Object.keys(f.fields).slice(0, 25) })),
visibleError: extractVisibleError(html) || '',
};
}
function logSync(stage, info) {
try { console.log('[sync]', stage, JSON.stringify(info)); } catch {}
}
// コード入力欄の実フィールド名を特定する (ページのバリアントで otpCode / code / cvf-input-code 等が違う)
const CODE_FIELD_CANDIDATES = ['otpCode', 'code', 'cvf-input-code', 'otp', 'auth-mfa-otpcode'];
function codeFieldOf(form) {
if (!form) return null;
for (const inp of form.inputs || []) {
if (CODE_FIELD_CANDIDATES.includes(inp.name)) return inp.name;
if (/otpcode/i.test(inp.id)) return inp.name;
}
for (const k of Object.keys(form.fields || {})) if (CODE_FIELD_CANDIDATES.includes(k)) return k;
if (/otpcode/i.test(JSON.stringify(form.inputs || []))) return (form.inputs.find(i => /otpcode/i.test(i.id)) || {}).name || null;
return null;
}
// ページ種別の判別。優先順位: CAPTCHA > 認証Cookie(成功) > コード入力 > 送信先選択 > パスワード > その他
function classifyAmazon(html, url, jar) {
const diag = diagFor(html, url, null, jar);
if (/opfcaptcha|auth-captcha|captchacharacters|文字を入力してください/i.test(html)) return { kind: 'captcha', diag };
if (hasAuthCookie(jar)) return { kind: 'ok', diag };
const forms = parseForms(html);
for (const f of forms) { const cf = codeFieldOf(f); if (cf) return { kind: 'mfa', form: f, codeField: cf, url, diag }; }
// 注: URLが /ap/mfa というだけでコード入力画面とみなさない (旧実装は送信先選択フォームを
// コード入力フォームと取り違え、無関係なフォームに otpCode を足して送信していた)
// OTP送信先の選択ページ (デバイス選択) — コード入力欄はまだ無い
const devForm = forms.find(f => Object.keys(f.fields).some(k => /device|otpDeviceContext/i.test(k)) || (f.inputs || []).some(i => /device/i.test(i.name)));
if (devForm) return { kind: 'mfa_device_select', form: devForm, url, diag };
if (/\/ax\/claim\/intent/.test(url) || html.includes('アカウントを作成しましょう')) return { kind: 'auth_error', errorText: 'アカウントが見つからないか、作成誘導画面に遷移しました', diag };
const pwForm = forms.find(f => 'password' in f.fields || 'email' in f.fields);
if (pwForm) { const et = extractVisibleError(html); return { kind: 'password', form: pwForm, errorText: et, diag }; }
const et = extractVisibleError(html);
if (et) return { kind: 'auth_error', errorText: et, diag };
if (/承認してください|アプリで承認|notification.*approv|approv.*notification/i.test(html)) return { kind: 'approval', diag };
return { kind: 'unknown', diag };
}
function detectAmazonChallenge(html, url, jar) {
const c = classifyAmazon(html, url, jar);
if (c.kind === 'captcha') return { kind: 'captcha' };
if (c.kind === 'mfa') return { kind: 'mfa', form: c.form, url: c.url, codeField: c.codeField, diag: c.diag };
if (c.kind === 'mfa_device_select') return { kind: 'mfa_device_select', form: c.form, url: c.url, diag: c.diag };
return null;
}
function isAmazonAuthError(html) { return !!extractVisibleError(html); }
const AUTH_COOKIE_NAMES = ['at-main', 'sess-at-main', 'at-acbjp', 'sess-at-acbjp'];
const hasAuthCookie = jar => !!jar && (AUTH_COOKIE_NAMES.some(n => jar.has(n)) || jar.names().some(n => /^at-/.test(n) || /^sess-at-/.test(n)));
// 実地調査メモ (2026-12-06): amazon.co.jp のログインは旧 /ap/signin ではなく
// 統合フロー /ax/claim に遷移する。フォームは email+password 同時送信型で、
// 未登録メールだとパスワード照合前に「アカウント作成」誘導 (/ax/claim/intent) へ進む。
// ゲストでも session-id Cookie は付くので、成功判定は認証Cookie (at-main / sess-at-main) で行う。
async function amazonLogin(loginId, password, jar) {
const signinUrl = 'https://www.amazon.co.jp/ap/signin?openid.pape.max_auth_age=0' +
'&openid.return_to=' + encodeURIComponent('https://read.amazon.co.jp/') +
'&openid.identity=' + encodeURIComponent('http://specs.openid.net/auth/2.0/identifier_select') +
'&openid.assoc_handle=jpflex&openid.mode=checkid_setup' +
'&openid.claimed_id=' + encodeURIComponent('http://specs.openid.net/auth/2.0/identifier_select') +
'&openid.ns=' + encodeURIComponent('http://specs.openid.net/auth/2.0');
let page = await httpFetch(jar, signinUrl);
let submittedPassword = false;
for (let step = 0; step < 7; step++) {
const c = classifyAmazon(page.text, page.url, jar);
logSync('login-step', { step, kind: c.kind, host: c.diag.host, path: c.diag.path, title: c.diag.title, cookies: jar.names(), chain: page.chain, visibleError: c.diag.visibleError || undefined });
if (c.kind === 'ok') return { kind: 'ok' };
if (c.kind === 'captcha') return { kind: 'captcha', diag: c.diag };
if (c.kind === 'mfa') return { kind: 'mfa', form: c.form, url: page.url, codeField: c.codeField, diag: c.diag };
if (c.kind === 'approval') return { kind: 'approval', diag: c.diag };
if (c.kind === 'auth_error') return { kind: 'auth_error', errorText: c.errorText, diag: c.diag };
if (c.kind === 'mfa_device_select') {
// 送信先選択ページ: 先頭の選択肢を選んでコード入力画面へ進める
const fields = { ...c.form.fields };
const radio = (c.form.inputs || []).find(i => i.type === 'radio');
if (radio) fields[radio.name] = radio.value;
const btn = (c.form.buttons || [])[0];
if (btn && btn.name) fields[btn.name] = btn.value;
const action = new URL(c.form.action || page.url, page.url).toString();
page = await httpFetch(jar, action, { method: c.form.method === 'GET' ? 'GET' : 'POST', body: c.form.method === 'GET' ? undefined : new URLSearchParams(fields), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
continue;
}
if (c.kind !== 'password') {
if (await probeKindleLibrary(jar)) { logSync('login-probe', { step, ok: true }); return { kind: 'ok', via: 'library_probe' }; }
return { kind: 'unknown', finalPath: c.diag.path, diag: c.diag };
}
const form = c.form;
const fields = { ...form.fields };
let acted = false;
if ('email' in fields) { fields.email = loginId; acted = true; }
if ('password' in fields) { fields.password = password; acted = true; submittedPassword = true; }
if (!acted) return { kind: 'unknown', finalPath: c.diag.path, diag: c.diag };
const action = new URL(form.action || page.url, page.url).toString();
page = await httpFetch(jar, action, { method: 'POST', body: new URLSearchParams(fields), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
}
const c = classifyAmazon(page.text, page.url, jar);
logSync('login-final', { kind: c.kind, host: c.diag.host, path: c.diag.path, title: c.diag.title, cookies: jar.names(), visibleError: c.diag.visibleError || undefined });
if (c.kind === 'unknown' && await probeKindleLibrary(jar)) return { kind: 'ok', via: 'library_probe' };
if (c.kind === 'ok') return { kind: 'ok' };
if (c.kind === 'mfa') return { kind: 'mfa', form: c.form, url: page.url, codeField: c.codeField, diag: c.diag };
if (c.kind === 'captcha') return { kind: 'captcha', diag: c.diag };
if (c.kind === 'approval') return { kind: 'approval', diag: c.diag };
if (submittedPassword && c.kind === 'password') return { kind: 'auth_error', errorText: c.errorText || extractVisibleError(page.text), diag: c.diag };
if (c.kind === 'auth_error') return { kind: 'auth_error', errorText: c.errorText, diag: c.diag };
return { kind: 'unknown', finalPath: c.diag.path, diag: c.diag };
}
function collectBookObjects(node, out, depth) {
if (!node || depth > 8) return;
if (Array.isArray(node)) { for (const x of node) collectBookObjects(x, out, depth + 1); return; }
if (typeof node === 'object') {
if ((node.asin || node.ASIN) && (node.title || node.bookTitle || node.name)) out.push(node);
for (const k of Object.keys(node)) collectBookObjects(node[k], out, depth + 1);
}
}
async function fetchKindleLibrary(jar) {
const items = [];
let token = '';
for (let page = 0; page < 20; page++) {
const url = 'https://read.amazon.co.jp/kindle-library/search?query=&libraryType=BOOKS&sortType=recency&querySize=50' +
(token ? '&paginationToken=' + encodeURIComponent(token) : '');
const { res, text } = await httpFetch(jar, url, { headers: { Accept: 'application/json' } });
if (res.status !== 200) return { error: 'library_http_' + res.status };
let data;
try { data = JSON.parse(text); } catch { return { error: 'library_not_json' }; }
const found = [];
collectBookObjects(data, found, 0);
items.push(...found);
token = data.paginationToken || data.nextPageToken || '';
if (!token || !found.length) break;
}
return { items };
}
// 成否の最終判定は着地ページではなく「ライブラリAPIが実際に引けるか」で行う。
// OTPが通っていても戻り先 (read.amazon.co.jp/) の画面種別は unknown になり得るため。
async function probeKindleLibrary(jar) {
try { const lib = await fetchKindleLibrary(jar); return !lib.error; } catch { return false; }
}
function kindleItemToBook(it, accountId) {
const asin = String(it.asin || it.ASIN || '').toUpperCase();
let author = '';
if (typeof it.author === 'string') author = it.author;
else if (Array.isArray(it.authors)) author = it.authors.map(a => typeof a === 'string' ? a : (a && a.name) || '').filter(Boolean).join(', ');
else if (Array.isArray(it.authorList)) author = it.authorList.join(', ');
const ku = !!(it.isKindleUnlimited || it.ku || /KU/i.test(String(it.membershipType || '')));
// kindle-library/search の JSON は表紙URLフィールドを返さない（実測: 全件 coverUrl 空で取り込まれた）。
// ASIN から組み立てる正規パターン (m.media-amazon.com/images/P/{ASIN}) を補完する（全ASINで実表紙が返ることを実測済み）。
const cover = String(it.productImage || it.productImageUrl || it.coverUrl || it.imageUrl || it.cover || it.image || it.coverImage || it.thumbnailUrl || '').slice(0, 2000) || asinCoverUrl(asin);
return {
title: String(it.title || it.bookTitle || it.name || '').slice(0, 300),
author: String(author || '').slice(0, 200),
asin,
coverUrl: cover,
isbn: '',
holding: {
accountId,
platform: 'kindle',
type: ku ? '読み放題' : '購入',
progress: Math.max(0, Math.min(100, Number(it.percentageRead ?? it.progress) || 0)),
purchasedAt: String(it.purchaseDate || it.acquiredDate || '').slice(0, 20),
openUrl: asin ? `https://read.amazon.co.jp/?asin=${asin}` : 'https://read.amazon.co.jp/',
},
};
}
async function finishKindleSync(acc, jar) {
const lib = await fetchKindleLibrary(jar);
acc.last_sync_at = new Date().toISOString();
if (lib.error) {
acc.connection_status = 'sync_error';
acc.last_sync_result = { fetched: 0, imported: 0, matched: 0, error: lib.error, message: msgFor(currentLang(), 'srv.001') };
saveNow();
return { ok: false, status: acc.connection_status, result: acc.last_sync_result };
}
let imported = 0, matched = 0;
for (const it of lib.items) {
const book = kindleItemToBook(it, acc.id);
if (!book.title) continue;
const r = upsertBook(book);
if (r.matched) matched++; else imported++;
}
acc.connection_status = 'linked';
clearAttention(acc);
acc.last_sync_result = { fetched: lib.items.length, imported, matched, error: null, message: msgFor(currentLang(), 'srv.002', { lib_items_length: lib.items.length, imported, matched }) };
saveNow();
return { ok: true, status: acc.connection_status, result: acc.last_sync_result };
}
function setSyncFailure(acc, status, error, message, diag) {
acc.connection_status = status;
acc.last_sync_at = new Date().toISOString();
acc.last_sync_result = { fetched: 0, imported: 0, matched: 0, error, message, ...(diag ? { diag } : {}) };
noteAttention(acc, status, error, message);
saveNow();
logSync('failure', { account: acc.id, status, error, path: diag && diag.path, title: diag && diag.title, visibleError: diag && diag.visibleError || undefined });
return { ok: false, status, result: acc.last_sync_result };
}
async function runKindleSync(acc) {
const plain = decryptFor(acc, acc.credentialEnc);
if (!plain) return setSyncFailure(acc, 'not_linked', 'no_credential', msgFor(langOfUser(acc.ownerId), 'srv.031'));
acc.connection_status = 'syncing'; saveNow();
const jar = new CookieJar();
let login;
try { login = await amazonLogin(acc.loginId || acc.loginIdHint || '', plain, jar); }
catch (e) { return setSyncFailure(acc, 'sync_error', 'login_network_error', msgFor(langOfUser(acc.ownerId), 'srv.032')); }
if (login.kind === 'captcha') return setSyncFailure(acc, 'auth_error', 'captcha_required', msgFor(langOfUser(acc.ownerId), 'srv.033'), login.diag);
if (login.kind === 'approval') return setSyncFailure(acc, 'auth_error', 'approval_required', msgFor(langOfUser(acc.ownerId), 'srv.034'), login.diag);
if (login.kind === 'auth_error') return setSyncFailure(acc, 'auth_error', 'invalid_credentials', msgFor(langOfUser(acc.ownerId), 'srv.035') + (login.errorText ? msgFor(langOfUser(acc.ownerId), 'srv.106') +  + login.errorText + '）' : ''), login.diag);
if (login.kind === 'mfa') {
pendingMfa.set(acc.id, { jar, form: login.form, url: login.url, codeField: login.codeField || 'otpCode', expires: Date.now() + 10 * 60 * 1000 });
return setSyncFailure(acc, 'twofa_pending', 'twofa_required', msgFor(langOfUser(acc.ownerId), 'srv.036'), login.diag);
}
if (login.kind !== 'ok' && !(login.kind === 'unknown' && await probeKindleLibrary(jar))) return setSyncFailure(acc, 'sync_error', 'login_unknown', msgFor(langOfUser(acc.ownerId), 'srv.037'), login.diag);
try { return await finishKindleSync(acc, jar); }
catch (e) { return setSyncFailure(acc, 'sync_error', 'library_network_error', msgFor(langOfUser(acc.ownerId), 'srv.038')); }
}

// ---------- platform sync (Reader Store / Kobo / BOOK☆WALKER / Tier2) ----------
// 実地調査メモ (2026-12-06, parumenn-server=自宅回線から実測):
// - Reader Store: ログインは invisible reCAPTCHA v2 (送信ボタン自体が .g-recaptcha、
//   data-callback=onSubmit)。実ブラウザ実測 (2026-12-06 第2ラウンド):
//   headless Chrome (UA=HeadlessChrome) ではトークンが発行されても Sony 側のサーバ検証で
//   「不正なアクセスが検知されました」となり照合に到達しない。一方 Xvfb 上の headed Chrome
//   (通常UA) では reCAPTCHA を通過し ID/PASS 照合まで到達した (その際、登録済み認証情報は
//   Sony の「サインインできませんでした」で拒否された = 認証情報側の問題として理由別に返す)。
//   → sync-chrome サイドカーは Xvfb + headed で起動し (manifest)、初回は実ブラウザログイン、
//     以後は Cookie を暗号化保存して HTTP 取得のみ (U-NEXT と同じ方式)。詳細は runReaderStoreSync 側のメモ。
// - 楽天Kobo: ライブラリは楽天SSO (login.account.rakuten.com, client_id=rakuten_kobo_web) のJS SPA で、
//   r10-challenger (不正検知JS) が必須。フォーム自体が存在せず HTTP ログインは完走できない。
//   kobo.com 直アクセスも 403 Challenged。→ rakuten_challenger_required として代替を案内する。
// - BOOK☆WALKER: member.bookwalker.jp/app/03/login/ のフォーム (j_spring_security_check,
//   j_username/j_password/__authenticity_token/j_platform_code) で HTTP ログイン可能
//   (ダミー認証情報で「メールアドレスまたはパスワードが正しくありません」を実測)。
//   本棚は bookwalker.jp/bookshelf/ (member経由でセッション確立)、所持本APIは
//   GET bookwalker.jp/prx/holdBooks-api/hold-book-list/ (未認証 401 を実測)。レスポンス形式は実アカウント未検証のため寛容パース。
// - DMMブックス: accounts.dmm.com/service/login/password のフォーム (login_id/password/token/i3_opnd/i3_vwtp)
//   で HTTP ログイン可能 (ダミーで認証エラーを実測)。本棚は book.dmm.com/shelf/ (JSアプリ、形式未検証のため寛容パース)。
// - honto: honto.jp/reg/login.html のフォーム (dy_lginId/dy_pw)。ダミーでは「現在ログインできません」表示
//   (ID/PW誤りか一時ブロックか判別不能な文言)。成功後の本棚形式は未検証のため寛容パース。
// - eBookJapan: 本棚は Yahoo! JAPAN ログインに遷移し、入口で文字認証 (ncaptcha) が必須 → captcha_required。
// - Google Playブックス: ID/PASS での自動ログインは Google のセキュリティ仕様上できないため、
//   対話型ログイン (本人が画面操作で Google にサインイン) でセッションを取得し、そのセッションで
//   ライブラリを取得する。それも使えない場合の代替は購入履歴のエクスポート→インポート。
// - Apple Books: Webで所持本一覧を取得する手段がない (Apple IDは2FA必須・公式APIなし) → 対象外として明示。
function finishLibrarySync(acc, platform, books) {
acc.last_sync_at = new Date().toISOString();
let imported = 0, matched = 0;
for (const b of books) {
if (!b || !b.title) continue;
const r = upsertBook(b);
if (r.matched) matched++; else imported++;
}
acc.connection_status = 'linked';
clearAttention(acc);
acc.last_sync_result = { fetched: books.length, imported, matched, error: null, message: msgFor(currentLang(), 'srv.003', { books_length: books.length, imported, matched }) };
saveNow();
return { ok: true, status: acc.connection_status, result: acc.last_sync_result };
}
function genericCollectBooks(node, out, depth) {
if (!node || depth > 8 || out.length > 5000) return;
if (Array.isArray(node)) { for (const x of node) genericCollectBooks(x, out, depth + 1); return; }
if (typeof node === 'object') {
const title = node.title || node.bookTitle || node.itemName || node.productName || node.name;
const idv = node.isbn || node.contentId || node.bookId || node.productId || node.id;
if (title && (idv || node.author || node.authorName || node.coverUrl || node.imageUrl)) out.push(node);
for (const k of Object.keys(node)) genericCollectBooks(node[k], out, depth + 1);
}
}
function genericBookToBook(it, accountId, platform, defaultOpenUrl) {
let author = '';
const rawA = it.author || it.authorName || it.authors || it.authorList;
if (typeof rawA === 'string') author = rawA;
else if (Array.isArray(rawA)) author = rawA.map(a => typeof a === 'string' ? a : (a && a.name) || '').filter(Boolean).join(', ');
const isbn = String(it.isbn || it.ISBN || '').replace(/[^0-9xX]/g, '');
return {
title: String(it.title || it.bookTitle || it.itemName || it.productName || it.name || '').slice(0, 300),
author: String(author || '').slice(0, 200),
series: String(it.series || it.seriesName || '').slice(0, 200),
isbn,
publisher: String(it.publisher || it.publisherName || it.companyName || '').slice(0, 200),
coverUrl: String(it.coverUrl || it.imageUrl || it.thumbnailUrl || it.thumbnail || it.image || '').slice(0, 2000),
holding: {
accountId, platform,
type: /無料|free/i.test(String(it.type || it.salesType || '')) ? '無料' : (/読み放題|放題|subscription/i.test(String(it.type || it.salesType || '')) ? '読み放題' : '購入'),
progress: Math.max(0, Math.min(100, Number(it.progress ?? it.percentageRead) || 0)),
purchasedAt: String(it.purchasedAt || it.purchaseDate || it.addDate || it.acquiredDate || '').slice(0, 20),
openUrl: String(it.openUrl || it.url || defaultOpenUrl || '').slice(0, 2000),
},
};
}
function credentialOf(acc) {
const plain = decryptFor(acc, acc.credentialEnc);
return plain;
}
// ---------- platform sync (Reader Store / Sony) ----------
// 取得経路 (2026-12-06 実地調査 第2ラウンドで裏取り):
// - ログイン画面は https://ebookstore.sony.jp/login/rsid/start (フォーム #login__form、
//   _csrf + mailAddress + password)。送信ボタン自体が invisible reCAPTCHA v2 の
//   .g-recaptcha (data-callback="onSubmit") で、プログラム的な click() では実行フローが
//   始まらないため、CDP の Input.insertText で入力し Input.dispatchMouseEvent
//   (信頼済みイベント) でクリックする。
// - headless Chrome では Sony 側検証で弾かれるため、サイドカーは Xvfb + headed (通常UA)。
//   詳細は上の横展開メモ参照。通過後は /mypage/top を開いてセッションを安定させ、
//   .sony.jp 系 Cookie を暗号化保存する。以後は HTTP 取得のみ (失効時のみ再ログイン)。
// - 本棚は /mybook/list (ページネーションは ?page=N)。2026-12-06 に実ページで
//   答え合わせ済み: 各アイテムは商品リンクではなく、アンカーの name 属性
//   (/mybook/list?...&aid={AID}&titleName={タイトル}&authorNm={著者}&publisherNm={出版社})
//   にメタデータを持ち、内側の img.bookshelfList__itemListImage が表紙 (alt は空)。
//   旧想定 (/title/{id}/id/{itemId}/ リンク + img alt) では永久に 0 件になるため
//   readerStoreParseShelf で name 属性から抽出する。タイトルページURLは同一ページ内の
//   レビューリンク /review/title/{titleId}/id/{AID}/post/ から復元する。
//   ページ申告の所持件数 (本棚（N件）) が正なのに抽出 0 件なら「空の本棚」と誤認せず
//   parseFailed として同期エラーにする (空応答の正常誤認防止)。
function readerStoreSeedJar(cookieHeader) {
const jar = new CookieJar();
for (const pair of String(cookieHeader || '').split(';')) {
const i = pair.indexOf('=');
if (i > 0) jar.map.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
}
return jar;
}
const RS_ITEM_RE = /\/title\/\d+\/id\/[A-Za-z0-9]+\//;
function readerStoreParseBooks(html, baseUrl) {
const out = []; const seen = new Set();
for (const m of html.matchAll(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
const href = decodeEntities(m[1]);
if (!RS_ITEM_RE.test(href)) continue;
const img = /<img[^>]+>/i.exec(m[2]);
if (!img) continue;
const attrs = parseAttrs(img[0]);
const title = decodeEntities(attrs.alt || attrs.title || '').trim();
if (!title || title.length < 2) continue;
let openUrl;
try { openUrl = new URL(href, baseUrl); } catch { continue; }
openUrl.search = ''; openUrl.hash = '';
const key = openUrl.toString();
if (seen.has(key)) continue; seen.add(key);
out.push({ title: title.slice(0, 300), coverUrl: String(attrs.src || '').slice(0, 2000), openUrl: key });
}
return out;
}
// 本棚 (/mybook/list) の実マークアップからアイテムを抽出する。
// アンカー name 属性のクエリ (aid/titleName/authorNm/publisherNm) が正で、
// 表紙はアンカー内側の img、タイトルページURLはレビューリンクから復元する。
function readerStoreParseShelf(html, baseUrl) {
const out = []; const seen = new Set();
const titleIdByAid = {};
for (const m of html.matchAll(/\/review\/title\/(\d+)\/id\/([A-Za-z0-9]+)\//g)) titleIdByAid[m[2]] = m[1];
for (const m of html.matchAll(/<a[^>]+>/gi)) {
const attrs = parseAttrs(m[0]);
const name = attrs.name || '';
if (!name.startsWith('/mybook/list?')) continue;
const q = {};
for (const pair of name.slice(name.indexOf('?') + 1).split('&')) {
const i = pair.indexOf('=');
if (i > 0) { let v = pair.slice(i + 1); try { v = decodeURIComponent(v); } catch {} q[pair.slice(0, i)] = v; }
}
const aid = q.aid || '';
const title = String(q.titleName || '').trim();
if (!aid || !title || seen.has(aid)) continue;
seen.add(aid);
const rest = html.slice(m.index, m.index + 3000);
const close = rest.indexOf('</a>');
const inner = close >= 0 ? rest.slice(0, close) : rest;
const img = /<img[^>]+>/i.exec(inner);
let coverUrl = '';
if (img) { const ia = parseAttrs(img[0]); coverUrl = ia.src || ia['data-src'] || ''; }
let coverAbs = '';
try { if (coverUrl) coverAbs = new URL(coverUrl, baseUrl).toString(); } catch {}
const tid = titleIdByAid[aid];
const openUrl = tid ? `https://ebookstore.sony.jp/title/${tid}/id/${aid}/` : `https://ebookstore.sony.jp/mybook/read?aid=${aid}`;
out.push({ title: title.slice(0, 300), author: String(q.authorNm || '').slice(0, 200), publisher: String(q.publisherNm || '').slice(0, 200), coverUrl: coverAbs, openUrl });
}
return out;
}
function readerStoreDeclaredCount(html) {
const m = /本棚\s*（\s*(\d+)\s*件\s*）/.exec(stripTags(html));
return m ? Number(m[1]) : null;
}
function readerStoreMaxPage(html) {
let max = 1;
for (const m of html.matchAll(/\/mybook\/list\?page=(\d+)/g)) max = Math.max(max, Number(m[1]));
return Math.min(max, 50);
}
async function readerStoreCollect(cookieHeader) {
const jar = readerStoreSeedJar(cookieHeader);
const top = await httpFetch(jar, 'https://ebookstore.sony.jp/mypage/top');
if (/\/login\//.test(top.url)) return { authFailed: true };
const books = []; const seen = new Set();
const addParsed = list => { for (const b of list) if (!seen.has(b.openUrl)) { seen.add(b.openUrl); books.push(b); } };
const first = await httpFetch(jar, 'https://ebookstore.sony.jp/mybook/list');
if (/\/login\//.test(first.url)) return { authFailed: true };
addParsed(readerStoreParseShelf(first.text, first.url));
addParsed(readerStoreParseBooks(first.text, first.url)); // 旧形式リンクの保険
const declared = readerStoreDeclaredCount(first.text);
const maxPage = readerStoreMaxPage(first.text);
for (let p = 2; p <= maxPage; p++) {
try { const pg = await httpFetch(jar, 'https://ebookstore.sony.jp/mybook/list?page=' + p); if (!/\/login\//.test(pg.url)) { addParsed(readerStoreParseShelf(pg.text, pg.url)); addParsed(readerStoreParseBooks(pg.text, pg.url)); } } catch {}
}
// ページが「本棚（N件）」と申告しているのに 0 件しか読めなかったら、
// 空の本棚として正常扱いせず parseFailed を立てて呼び出し側でエラーにする。
const parseFailed = declared != null && declared > 0 && books.length === 0;
if (parseFailed) logSync('readerstore-parse', { declared, got: books.length });
return { ok: true, books, declared, parseFailed };
}
async function readerStoreBrowserLogin(loginId, password) {
let cdp;
try { cdp = await Cdp.connectContext('sony.jp'); }
catch { return { kind: 'browser_unavailable' }; }
try {
await cdp.call('Page.enable'); await cdp.call('Runtime.enable'); await cdp.call('Network.enable');
await cdp.nav('https://ebookstore.sony.jp/login/rsid/start');
const hasForm = await cdp.evl("!!document.querySelector('#login__form #mailAddress')").catch(() => false);
if (!hasForm) return { kind: 'unknown' };
await cdp.evl("document.querySelector('#mailAddress').focus()");
await cdp.call('Input.insertText', { text: loginId });
await cdp.evl("document.querySelector('#password').focus()");
await cdp.call('Input.insertText', { text: password });
const rect = await cdp.evl("(()=>{ const b=document.querySelector('button.g-recaptcha')||document.querySelector('#login__form button'); if(!b) return null; const r=b.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()");
if (!rect) return { kind: 'unknown' };
const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
await cdp.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy });
await cdp.call('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', clickCount: 1 });
await cdp.call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', clickCount: 1 });
let outcome = 'timeout';
for (let i = 0; i < 24; i++) {
await sleepMs(2500);
const probe = await cdp.evl(`(()=>{ const t=document.body?document.body.innerText:''; const bf=[...document.querySelectorAll('iframe')].find(f=>/api2\\/bframe/.test(f.src||'')); return { url: location.href, challenge: bf ? bf.getBoundingClientRect().width>50 : false, badAccess: t.includes('不正なアクセスが検知されました'), badCred: t.includes('サインインできませんでした'), hasLoginForm: !!document.querySelector('#login__form') }; })()`).catch(() => null);
if (!probe) continue;
logSync('readerstore-poll', { i, kind: probe.challenge ? 'challenge' : probe.badAccess ? 'bad_access' : probe.badCred ? 'bad_cred' : probe.hasLoginForm ? 'on_form' : 'left', path: pathOf(probe.url) });
if (probe.challenge) { outcome = 'captcha_challenge'; break; }
if (probe.badAccess) { outcome = 'captcha_rejected'; break; }
if (probe.badCred) { outcome = 'invalid_credentials'; break; }
if (!probe.hasLoginForm && !/\/login\//.test(probe.url)) { outcome = 'left'; break; }
}
if (outcome !== 'left') return { kind: outcome === 'timeout' ? 'unknown' : outcome };
// セッションを安定させるためマイページを開いてから Cookie を回収する
await cdp.nav('https://ebookstore.sony.jp/mypage/top');
const here = await cdp.evl('location.href').catch(() => '');
if (/\/login\//.test(here)) return { kind: 'unknown' };
const cookies = await cdp.contextCookies();
if (!cookies.length) return { kind: 'unknown' };
const cookieHeader = cookies.map(c => `${c.name}=${c.value}`).join('; ');
await cdp.nav('about:blank').catch(() => {}); // レンダラを落としてメモリを戻す
return { kind: 'ok', cookieHeader };
} catch (e) {
return { kind: 'error' };
} finally {
await cdp.closeCtx();
}
}
const rsToBook = (b, accountId) => ({ title: b.title, author: b.author || '', publisher: b.publisher || '', coverUrl: b.coverUrl, holding: { accountId, platform: 'readerstore', type: '購入', openUrl: b.openUrl } });
async function runReaderStoreSync(acc) {
acc.connection_status = 'syncing'; saveNow();
// 保存セッション (対話型ブラウザログイン等で取得) があれば ID/PASS より優先して使う。
// Google SSO 等、ID/PASS 預かり方式が原理的に通用しないアカウントはこの経路で同期する。
let cookieHeader = acc.sessionEnc ? decryptFor(acc, acc.sessionEnc) : null;
if (cookieHeader) {
try {
const r = await readerStoreCollect(cookieHeader);
if (r.parseFailed) return setSyncFailure(acc, 'sync_error', 'library_parse_error', msgFor(langOfUser(acc.ownerId), 'srv.039'));
if (r.ok) return finishLibrarySync(acc, 'readerstore', r.books.map(b => rsToBook(b, acc.id)));
if (!r.authFailed) return setSyncFailure(acc, 'sync_error', 'library_error', msgFor(langOfUser(acc.ownerId), 'srv.040'));
} catch (e) { return setSyncFailure(acc, 'sync_error', 'network_error', msgFor(langOfUser(acc.ownerId), 'srv.041')); }
cookieHeader = null; // セッション失効 → ブラウザで再ログイン
}
const plain = credentialOf(acc);
if (!plain) return setSyncFailure(acc, 'not_linked', 'no_credential', msgFor(langOfUser(acc.ownerId), 'srv.042'));
const login = await readerStoreBrowserLogin(acc.loginId || acc.loginIdHint || '', plain);
if (login.kind === 'captcha_challenge') return setSyncFailure(acc, 'auth_error', 'captcha_required', msgFor(langOfUser(acc.ownerId), 'srv.043'));
if (login.kind === 'captcha_rejected') return setSyncFailure(acc, 'auth_error', 'captcha_rejected', msgFor(langOfUser(acc.ownerId), 'srv.044'));
if (login.kind === 'invalid_credentials') return setSyncFailure(acc, 'auth_error', 'invalid_credentials', msgFor(langOfUser(acc.ownerId), 'srv.045'));
if (login.kind === 'browser_unavailable') return setSyncFailure(acc, 'sync_error', 'browser_unavailable', msgFor(langOfUser(acc.ownerId), 'srv.046'));
if (login.kind !== 'ok') return setSyncFailure(acc, 'sync_error', 'login_unknown', msgFor(langOfUser(acc.ownerId), 'srv.047'));
acc.sessionEnc = encryptFor(acc, login.cookieHeader);
saveNow();
try {
const r = await readerStoreCollect(login.cookieHeader);
if (!r.ok) { acc.sessionEnc = null; return setSyncFailure(acc, 'sync_error', 'library_error', msgFor(langOfUser(acc.ownerId), 'srv.048')); }
if (r.parseFailed) return setSyncFailure(acc, 'sync_error', 'library_parse_error', msgFor(langOfUser(acc.ownerId), 'srv.049'));
return finishLibrarySync(acc, 'readerstore', r.books.map(b => rsToBook(b, acc.id)));
} catch (e) {
acc.sessionEnc = null;
return setSyncFailure(acc, 'sync_error', 'network_error', msgFor(langOfUser(acc.ownerId), 'srv.050'));
}
}
async function runKoboSync(acc) {
const plain = credentialOf(acc);
if (!plain) return setSyncFailure(acc, 'not_linked', 'no_credential', msgFor(langOfUser(acc.ownerId), 'srv.051'));
acc.connection_status = 'syncing'; saveNow();
const jar = new CookieJar();
try {
const page = await httpFetch(jar, 'https://books.rakuten.co.jp/e-book/kobo/library/');
if (/r10-challenger|challenger\.api|login\.account\.rakuten\.com/.test(page.text + ' ' + page.url)) {
return setSyncFailure(acc, 'auth_error', 'rakuten_challenger_required', msgFor(langOfUser(acc.ownerId), 'srv.052'));
}
return setSyncFailure(acc, 'sync_error', 'login_unknown', msgFor(langOfUser(acc.ownerId), 'srv.053'));
} catch (e) {
return setSyncFailure(acc, 'sync_error', 'network_error', msgFor(langOfUser(acc.ownerId), 'srv.054'));
}
}
async function runBookWalkerSync(acc) {
const plain = credentialOf(acc);
if (!plain) return setSyncFailure(acc, 'not_linked', 'no_credential', msgFor(langOfUser(acc.ownerId), 'srv.055'));
acc.connection_status = 'syncing'; saveNow();
const jar = new CookieJar();
try {
const loginPage = await httpFetch(jar, 'https://member.bookwalker.jp/app/03/login/');
const forms = parseForms(loginPage.text);
const form = forms.find(f => 'j_username' in f.fields || 'j_password' in f.fields) || forms[0];
if (!form) return setSyncFailure(acc, 'sync_error', 'login_form_changed', msgFor(langOfUser(acc.ownerId), 'srv.056'));
const fields = { ...form.fields, j_username: acc.loginId || acc.loginIdHint || '', j_password: plain };
const action = new URL(form.action || loginPage.url, loginPage.url).toString();
const page = await httpFetch(jar, action, { method: 'POST', body: new URLSearchParams(fields), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
if (page.res.status === 403) return setSyncFailure(acc, 'sync_error', 'login_blocked_403', msgFor(langOfUser(acc.ownerId), 'srv.057'));
if (page.text.includes('メールアドレスまたはパスワードが正しくありません')) return setSyncFailure(acc, 'auth_error', 'invalid_credentials', msgFor(langOfUser(acc.ownerId), 'srv.058'));
// 実測: 初回は認証照合まで到達したが、同じ送信元からの反復試行は E99999 (Could not sign-in) で
// 照合前に拒否された。BOOK☆WALKER側の不正検知 (reCAPTCHA連動) とみられるため、理由を分けて返す。
if (page.text.includes('E99999') || page.text.includes('Could not sign-in')) return setSyncFailure(acc, 'auth_error', 'signin_blocked_e99999', msgFor(langOfUser(acc.ownerId), 'srv.059'));
await httpFetch(jar, 'https://bookwalker.jp/bookshelf/');
const api = await httpFetch(jar, 'https://bookwalker.jp/prx/holdBooks-api/hold-book-list/', { headers: { Accept: 'application/json' } });
if (api.res.status === 401 || api.res.status === 403) return setSyncFailure(acc, 'sync_error', 'session_not_established', msgFor(langOfUser(acc.ownerId), 'srv.060'));
let data;
try { data = JSON.parse(api.text); } catch { return setSyncFailure(acc, 'sync_error', 'library_not_json', msgFor(langOfUser(acc.ownerId), 'srv.061')); }
const objs = [];
genericCollectBooks(data, objs, 0);
return finishLibrarySync(acc, 'bookwalker', objs.map(o => genericBookToBook(o, acc.id, 'bookwalker', 'https://bookwalker.jp/bookshelf/')));
} catch (e) {
return setSyncFailure(acc, 'sync_error', 'network_error', msgFor(langOfUser(acc.ownerId), 'srv.062'));
}
}
async function runDmmSync(acc) {
const plain = credentialOf(acc);
if (!plain) return setSyncFailure(acc, 'not_linked', 'no_credential', msgFor(langOfUser(acc.ownerId), 'srv.063'));
acc.connection_status = 'syncing'; saveNow();
const jar = new CookieJar();
try {
const loginUrl = 'https://accounts.dmm.com/service/login/password?path=' + encodeURIComponent('https://book.dmm.com/shelf/');
const loginPage = await httpFetch(jar, loginUrl);
const forms = parseForms(loginPage.text);
const form = forms.find(f => 'login_id' in f.fields || 'password' in f.fields) || forms[0];
if (!form) return setSyncFailure(acc, 'sync_error', 'login_form_changed', msgFor(langOfUser(acc.ownerId), 'srv.064'));
const fields = { ...form.fields, login_id: acc.loginId || acc.loginIdHint || '', password: plain, recaptchaToken: form.fields.recaptchaToken || '' };
const action = new URL(form.action || loginPage.url, loginPage.url).toString();
const page = await httpFetch(jar, action, { method: 'POST', body: new URLSearchParams(fields), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
if (page.text.includes('メールアドレスまたはパスワードが正しくありません')) return setSyncFailure(acc, 'auth_error', 'invalid_credentials', msgFor(langOfUser(acc.ownerId), 'srv.065'));
const stillLogin = parseForms(page.text).some(f => 'password' in f.fields);
if (stillLogin) {
if (/recaptcha|ロボットではありません/i.test(page.text)) return setSyncFailure(acc, 'auth_error', 'captcha_required', msgFor(langOfUser(acc.ownerId), 'srv.066'));
return setSyncFailure(acc, 'sync_error', 'login_unknown', msgFor(langOfUser(acc.ownerId), 'srv.067'));
}
const shelf = await httpFetch(jar, 'https://book.dmm.com/shelf/');
const objs = [];
for (const m of shelf.text.matchAll(/<script[^>]*type="application\/json"[^>]*>([\s\S]*?)<\/script>/g)) {
try { genericCollectBooks(JSON.parse(decodeEntities(m[1])), objs, 0); } catch {}
}
if (!objs.length) {
for (const m of shelf.text.matchAll(/<a[^>]+href="([^"]+)"[^>]*title="([^"]{2,120})"/g)) objs.push({ title: decodeEntities(m[2]), url: new URL(m[1], shelf.url).toString() });
}
return finishLibrarySync(acc, 'dmm', objs.map(o => genericBookToBook(o, acc.id, 'dmm', 'https://book.dmm.com/shelf/')));
} catch (e) {
return setSyncFailure(acc, 'sync_error', 'network_error', msgFor(langOfUser(acc.ownerId), 'srv.068'));
}
}
async function runHontoSync(acc) {
const plain = credentialOf(acc);
if (!plain) return setSyncFailure(acc, 'not_linked', 'no_credential', msgFor(langOfUser(acc.ownerId), 'srv.069'));
acc.connection_status = 'syncing'; saveNow();
const jar = new CookieJar();
try {
const loginPage = await httpFetch(jar, 'https://honto.jp/reg/login.html');
const forms = parseForms(loginPage.text);
const form = forms.find(f => 'dy_lginId' in f.fields || 'dy_pw' in f.fields) || forms[0];
if (!form) return setSyncFailure(acc, 'sync_error', 'login_form_changed', msgFor(langOfUser(acc.ownerId), 'srv.070'));
const fields = { ...form.fields, dy_lginId: acc.loginId || acc.loginIdHint || '', dy_pw: plain, posted: form.fields.posted || '1' };
const action = new URL(form.action || loginPage.url, loginPage.url).toString();
const page = await httpFetch(jar, action, { method: 'POST', body: new URLSearchParams(fields), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
if (page.text.includes('現在ログインできません')) return setSyncFailure(acc, 'auth_error', 'invalid_credentials_or_blocked', msgFor(langOfUser(acc.ownerId), 'srv.071'));
const stillLogin = parseForms(page.text).some(f => 'dy_pw' in f.fields);
if (stillLogin) return setSyncFailure(acc, 'sync_error', 'login_unknown', msgFor(langOfUser(acc.ownerId), 'srv.072'));
const my = await httpFetch(jar, 'https://honto.jp/my/');
const objs = [];
for (const m of my.text.matchAll(/<a[^>]+href="([^"]+)"[^>]*title="([^"]{2,120})"/g)) objs.push({ title: decodeEntities(m[2]), url: new URL(m[1], my.url).toString() });
return finishLibrarySync(acc, 'honto', objs.map(o => genericBookToBook(o, acc.id, 'honto', 'https://honto.jp/')));
} catch (e) {
return setSyncFailure(acc, 'sync_error', 'network_error', msgFor(langOfUser(acc.ownerId), 'srv.073'));
}
}
async function runEbookJapanSync(acc) {
const plain = credentialOf(acc);
if (!plain) return setSyncFailure(acc, 'not_linked', 'no_credential', msgFor(langOfUser(acc.ownerId), 'srv.074'));
acc.connection_status = 'syncing'; saveNow();
const jar = new CookieJar();
try {
const page = await httpFetch(jar, 'https://ebookjapan.yahoo.co.jp/bookshelf/');
// 実測: 本棚は Yahoo! JAPAN ログインへ遷移する。Cookie無しでは即 ncaptcha (文字認証) 画面、
// Cookie有りでも config/login のWebログイン画面止まりで、ID/PASSの単純POSTでは完走できない
// (途中で文字認証や追加認証が挟まる)。どちらも「Yahooログインに到達した」時点で CAPTCHA 扱いにする。
if (/ncaptcha|文字認証/.test(page.text + ' ' + page.url) || /login\.yahoo\.co\.jp/.test(page.url)) {
return setSyncFailure(acc, 'auth_error', 'captcha_required', msgFor(langOfUser(acc.ownerId), 'srv.075'));
}
return setSyncFailure(acc, 'sync_error', 'login_unknown', msgFor(langOfUser(acc.ownerId), 'srv.076'));
} catch (e) {
return setSyncFailure(acc, 'sync_error', 'network_error', msgFor(langOfUser(acc.ownerId), 'srv.077'));
}
}
// Google Playブックス: ID/PASS での自動ログインは Google のセキュリティ仕様上できない。
// 対話型ログイン (本人が画面操作で Google にサインイン) で取得したセッションを使い、
// ライブラリページが実際に引けることでログイン状態を判定する。
// 未ログイン時は play.google.com/library/books が accounts.google.com へリダイレクトされる (実測)。
async function googlePlayCollect(cookieHeader) {
let res;
try {
res = await fetch('https://play.google.com/library/books', { headers: { 'User-Agent': SYNC_UA, 'Accept-Language': 'ja', Cookie: cookieHeader }, signal: AbortSignal.timeout(25000), redirect: 'follow' });
} catch { return { ok: false, error: 'network_error' }; }
if (/accounts\.google\.com/.test(res.url || '')) return { ok: false, authFailed: true };
if (!res.ok) return { ok: false, error: 'library_http_' + res.status };
const html = await res.text();
const objs = [];
for (const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) {
const t = m[1].trim();
if (!t.startsWith('{') && !t.startsWith('[')) continue;
try { genericCollectBooks(JSON.parse(t), objs, 0); } catch {}
}
// 埋め込みJSONで拾えない場合の保険: 書籍詳細へのリンク (title 属性つき) から拾う
if (!objs.length) {
for (const m of html.matchAll(/<a[^>]+href="(\/store\/books\/details\?id=[^"]+)"[^>]*title="([^"]{2,300})"/g)) {
objs.push({ title: decodeEntities(m[2]), url: new URL(m[1], 'https://play.google.com').toString() });
}
}
const seen = new Set();
const books = [];
for (const o of objs) {
const key = String(o.title || o.bookTitle || o.name || '') + '|' + String(o.author || o.authorName || '');
if (!key.trim() || seen.has(key)) continue;
seen.add(key); books.push(o);
}
return { ok: true, books, parseFailed: books.length === 0 };
}
async function runGooglePlaySync(acc) {
const cookieHeader = acc.sessionEnc ? decryptFor(acc, acc.sessionEnc) : null;
if (cookieHeader) {
const r = await googlePlayCollect(cookieHeader);
if (r.ok && !r.parseFailed) return finishLibrarySync(acc, 'googleplay', r.books.map(o => genericBookToBook(o, acc.id, 'googleplay', 'https://play.google.com/books')));
if (r.ok && r.parseFailed) return setSyncFailure(acc, 'sync_error', 'library_error', msgFor(langOfUser(acc.ownerId), 'srv.078'));
if (!r.authFailed) return setSyncFailure(acc, 'sync_error', 'library_error', msgFor(langOfUser(acc.ownerId), 'srv.079'));
acc.sessionEnc = null; saveNow(); // セッション失効 → 下の連携案内へ
}
return setSyncFailure(acc, 'not_linked', 'browser_login_required', msgFor(langOfUser(acc.ownerId), 'srv.080'));
}
async function runAppleBooksSync(acc) {
return setSyncFailure(acc, 'sync_error', 'apple_library_not_available', msgFor(langOfUser(acc.ownerId), 'srv.081'));
}

// ---------- platform sync (ピッコマ / piccoma) ----------
// 実現性調査 (PICCOMA_FEASIBILITY.md) の結論に従う:
// - 正規ルートは対話型ログイン (BROWSER_LOGIN_CONFIGS.piccoma) で取得した保存セッション。
// - ID/PASS は試行経路 (補助): メールログインフォームは csrfmiddlewaretoken + email +
//   password のフォームPOST (2026-12-06 に本番Podから実フォームを確認済み)。
//   SMS認証が挟まる場合は sms_required として対話型ログインへ誘導する。
// - 同期ソースは本棚「購入作品」 https://piccoma.com/web/bookshelf/purchase のみ
//   (待てば¥0の閲覧分は購入作品に載らないため対象外)。
// - 所持モデル: 話読み (etype=episode) と巻読み (etype=volume) はピッコマ側で
//   購入状態が別管理のため別 Edition 相当として分け、Holding は
//   (アカウント x Work x etype) で1件に集約し unitType/ownedUnits/unitCount/
//   totalUnits/expiresAt に内訳を持つ。
// - ログイン後の本棚ページの現行マークアップは実アカウント未検証のため、
//   埋め込みJSON -> 商品リンクの2層で寛容にパースし、ページ側の申告件数が
//   正なのに抽出0件なら parseFailed として同期エラーにする (空応答の正常誤認防止)。
const PICCOMA_BASE = 'https://piccoma.com';
function piccomaParsePurchase(html) {
  const byKey = new Map();
  const add = it => {
    if (!it || !it.productId || !it.title) return;
    const key = it.productId + '|' + it.etype;
    if (!byKey.has(key)) byKey.set(key, it);
  };
  // 第1層: 埋め込みJSON (本棚データ) から商品オブジェクトを拾う
  const objs = [];
  for (const m of String(html || '').matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) {
    const t = m[1].trim();
    if (!t.startsWith('{') && !t.startsWith('[')) continue;
    try { genericCollectBooks(JSON.parse(t), objs, 0); } catch {}
  }
  for (const o of objs) {
    const pid = String(o.productId || o.product_id || o.id || '');
    if (!/^\d+$/.test(pid)) continue;
    const etype = /volume|巻/.test(String(o.etype || o.type || '')) ? 'volume' : 'episode';
    const it = { productId: pid, etype, title: String(o.title || o.bookTitle || o.name || '').slice(0, 300), author: String(o.author || o.authorName || '').slice(0, 200), coverUrl: String(o.coverUrl || o.imageUrl || o.thumbnailUrl || o.thumbnail || '').slice(0, 2000) };
    const units = o.purchasedEpisodes || o.purchased_episodes || o.ownedUnits || o.episodes;
    if (Array.isArray(units)) {
      const nums = units.map(x => Number(typeof x === 'object' ? (x.episodeNo ?? x.no ?? x.number) : x)).filter(n => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
      if (nums.length) { it.ownedUnits = compressUnitRanges(nums); it.unitCount = nums.length; }
    }
    if (Number(o.totalUnits || o.total_units || o.episodeCount) > 0) it.totalUnits = Math.floor(Number(o.totalUnits || o.total_units || o.episodeCount));
    add(it);
  }
  // 第2層: 商品ページへのリンク (タイトルは img alt / title 属性 / リンクテキストから)
  for (const m of String(html || '').matchAll(/<a[^>]+href="(\/web\/product\/(\d+)(?:\?[^"]*?etype=([EVev]))?[^"]*)"[^>]*>([\s\S]{0,600}?)<\/a>/g)) {
    const inner = m[4] || '';
    const alt = /alt="([^"]{2,300})"/.exec(inner) || /title="([^"]{2,300})"/.exec(m[0]);
    const text = stripTags(inner).trim().slice(0, 300);
    const img = /<img[^>]+src="([^"]+)"/.exec(inner);
    add({ productId: m[2], etype: (m[3] && m[3].toLowerCase() === 'v') ? 'volume' : 'episode', title: decodeEntities((alt && alt[1]) || text || ''), author: '', coverUrl: img ? decodeEntities(img[1]) : '' });
  }
  return [...byKey.values()];
}
function compressUnitRanges(nums) {
  const out = []; let start = null, prev = null;
  for (const n of nums) {
    if (start === null) { start = prev = n; continue; }
    if (n === prev + 1) { prev = n; continue; }
    out.push(start === prev ? String(start) : start + '-' + prev); start = prev = n;
  }
  if (start !== null) out.push(start === prev ? String(start) : start + '-' + prev);
  return out.join(',');
}
function piccomaDeclaredCount(html) {
  const m = /購入作品[^0-9]{0,12}(\d+)\s*件/.exec(String(html || '')) || /(\d+)\s*件/.exec(String(html || '').slice(0, 20000));
  return m ? Number(m[1]) : 0;
}
async function piccomaCollect(cookieHeader) {
  let res;
  try {
    res = await fetch(PICCOMA_BASE + '/web/bookshelf/purchase', { headers: { 'User-Agent': SYNC_UA, 'Accept-Language': 'ja', Cookie: cookieHeader }, signal: AbortSignal.timeout(25000), redirect: 'follow' });
  } catch { return { ok: false, error: 'network_error' }; }
  if (/\/acc\//.test(res.url || '')) return { ok: false, authFailed: true };
  if (!res.ok) return { ok: false, error: 'library_http_' + res.status };
  const html = await res.text();
  const items = piccomaParsePurchase(html);
  const declared = piccomaDeclaredCount(html);
  return { ok: true, items, parseFailed: items.length === 0 && declared > 0 };
}
function piccomaItemToBook(it, accountId) {
  const etype = it.etype === 'volume' ? 'volume' : 'episode';
  return {
    title: it.title,
    author: it.author || '',
    series: it.title,
    publisher: '',
    coverUrl: it.coverUrl || '',
    holding: {
      accountId, platform: 'piccoma', type: '購入', progress: 0, purchasedAt: '',
      openUrl: PICCOMA_BASE + '/web/product/' + it.productId + '?etype=' + etype,
      unitType: etype,
      ...(it.ownedUnits ? { ownedUnits: it.ownedUnits } : {}),
      ...(it.unitCount ? { unitCount: it.unitCount } : {}),
      ...(it.totalUnits ? { totalUnits: it.totalUnits } : {}),
      expiresAt: null,
    },
  };
}
function finishPiccomaSync(acc, items) {
  return finishLibrarySync(acc, 'piccoma', items.map(it => piccomaItemToBook(it, acc.id)));
}
// ID/PASS 試行経路: メールログインフォーム (csrfmiddlewaretoken + email + password) を POST する。
// 成功判定は「本棚が実際に引けること」で行う (着地ページの見た目では判定しない)。
async function piccomaHttpLogin(loginId, password) {
  const jar = new CookieJar();
  let page;
  try { page = await httpFetch(jar, PICCOMA_BASE + '/web/acc/email/signin'); }
  catch { return { kind: 'network_error' }; }
  const form = parseForms(page.text).find(f => f.fields && ('csrfmiddlewaretoken' in f.fields)) || parseForms(page.text)[0];
  if (!form) return { kind: 'login_unknown', diag: diagFor(page.text, page.url, page.res && page.res.status, jar) };
  const fields = { ...form.fields, email: loginId, password, next_url: '/web/bookshelf/purchase' };
  let post;
  try { post = await httpFetch(jar, PICCOMA_BASE + '/web/acc/email/signin', { method: 'POST', body: new URLSearchParams(fields), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }); }
  catch { return { kind: 'network_error' }; }
  const diag = diagFor(post.text, post.url, post.res && post.res.status, jar);
  // SMS認証 (電話番号/認証コードの入力が求められる画面) は純HTTPでは完走できない
  const hasPwForm = parseForms(post.text).some(f => f.fields && 'password' in f.fields);
  if (/\/acc\//.test(pathOf(post.url)) && /(SMS|電話番号|認証コード|本人確認)/.test(post.text) && !hasPwForm) return { kind: 'sms_required', diag };
  const col = await piccomaCollect(jar.header());
  if (col.ok && !col.parseFailed) return { kind: 'ok', jar, items: col.items };
  if (col.ok && col.parseFailed) return { kind: 'parse_failed', diag };
  if (/\/acc\//.test(pathOf(post.url))) {
    const et = extractVisibleError(post.text);
    return { kind: 'auth_error', diag, errorText: et || '' };
  }
  return { kind: 'login_unknown', diag };
}
async function runPiccomaSync(acc) {
  const cookieHeader = acc.sessionEnc ? decryptFor(acc, acc.sessionEnc) : null;
  if (cookieHeader) {
    const r = await piccomaCollect(cookieHeader);
    if (r.ok && !r.parseFailed) return finishPiccomaSync(acc, r.items);
    if (r.ok && r.parseFailed) return setSyncFailure(acc, 'sync_error', 'library_parse_failed', msgFor(langOfUser(acc.ownerId), 'srv.082'));
    if (!r.authFailed) return setSyncFailure(acc, 'sync_error', 'library_error', msgFor(langOfUser(acc.ownerId), 'srv.083'));
    acc.sessionEnc = null; saveNow(); // セッション失効 -> ID/PASS試行 / 対話型ログイン案内へ
  }
  const plain = credentialOf(acc);
  if (plain) {
    const loginId = acc.loginId || acc.loginIdHint || '';
    const r = await piccomaHttpLogin(loginId, plain);
    if (r.kind === 'ok') {
      const jarHeader = r.jar.header();
      if (jarHeader) { const enc = encryptFor(acc, jarHeader); if (enc) acc.sessionEnc = enc; }
      return finishPiccomaSync(acc, r.items);
    }
    if (r.kind === 'sms_required') return setSyncFailure(acc, 'auth_error', 'sms_required', msgFor(langOfUser(acc.ownerId), 'srv.084'), r.diag);
    if (r.kind === 'auth_error') return setSyncFailure(acc, 'auth_error', 'invalid_credentials', msgFor(langOfUser(acc.ownerId), 'srv.085') + (r.errorText ? msgFor(langOfUser(acc.ownerId), 'srv.107') +  + r.errorText + '）' : ''), r.diag);
    if (r.kind === 'parse_failed') return setSyncFailure(acc, 'sync_error', 'library_parse_failed', msgFor(langOfUser(acc.ownerId), 'srv.086'), r.diag);
    if (r.kind === 'network_error') return setSyncFailure(acc, 'sync_error', 'network_error', msgFor(langOfUser(acc.ownerId), 'srv.087'));
    return setSyncFailure(acc, 'sync_error', 'login_unknown', msgFor(langOfUser(acc.ownerId), 'srv.088'), r.diag);
  }
  return setSyncFailure(acc, 'not_linked', 'browser_login_required', msgFor(langOfUser(acc.ownerId), 'srv.089'));
}
const SYNC_HANDLERS = {
kindle: runKindleSync,
piccoma: runPiccomaSync,
unext: runUnextSync,
readerstore: runReaderStoreSync,
kobo: runKoboSync,
bookwalker: runBookWalkerSync,
dmm: runDmmSync,
ebookjapan: runEbookJapanSync,
honto: runHontoSync,
googleplay: runGooglePlaySync,
applebooks: runAppleBooksSync,
};

// ---------- platform sync (U-NEXT) ----------
// 取得経路 (2026-12-06 実地調査で特定・本番実アカウントで検証済み):
// - ログインは account.unext.jp/login のフォーム送信だが、reCAPTCHA Enterprise (不可視) の
//   トークンが必須で、純HTTPのPOSTは FWE010100001 (サーバエラー) になり自動化できない。
//   → 同一Pod内のヘッドレスChrome (sync-chrome サイドカー, CDP 127.0.0.1:9333) で
//     実ブラウザログインし、.unext.jp のセッションCookieを回収する。
// - データ取得は Web フロント (video.unext.jp) と同じ Apollo GraphQL persisted query:
//   GET https://cc.unext.jp/?operationName=cosmo_bookPurchased&variables=...&extensions={persistedQuery}
//   safelist制のため全文クエリは 403 QUERY_NOT_IN_SAFELIST。persisted hash はフロントの
//   バンドルに含まれる固定値を使う (フロント更新で変わったら要追随)。
//   認証は Cookie のみ (Authorization ヘッダなし)。CSRF防止のため Content-Type: application/json を付ける。
// - 回収した Cookie は AES-256-GCM で暗号化して sessionEnc に保存し、次回以降の同期は
//   HTTP直接取得だけで済ませる (Chrome不要・軽量)。Cookie失効時のみ Chrome で再ログインする。
// - 購入済み一覧ページは https://video.unext.jp/library/purchase/book (pageSize 最大200)。
const UNEXT_CDP = 'http://127.0.0.1:9333';
const UNEXT_GQL_HASH = 'fbe09c60cde1024c3efbb47bb522202188e4cb7ba8b13be0cc7c240dd5b526f9';
const sleepMs = ms => new Promise(r => setTimeout(r, ms));

async function unextFetchPage(cookieHeader, nextPageHash) {
const vars = { pageSize: 200, searchQuery: '', sortOrder: 'LAST_UPDATE_DESC', volumeGroupType: 'ALL' };
if (nextPageHash) vars.nextPageHash = nextPageHash;
const u = new URL('https://cc.unext.jp/');
u.searchParams.set('operationName', 'cosmo_bookPurchased');
u.searchParams.set('variables', JSON.stringify(vars));
u.searchParams.set('extensions', JSON.stringify({ persistedQuery: { version: 1, sha256Hash: UNEXT_GQL_HASH } }));
const res = await fetch(u.toString(), { headers: { 'User-Agent': SYNC_UA, 'Accept': 'application/json', 'Content-Type': 'application/json', Cookie: cookieHeader }, signal: AbortSignal.timeout(25000) });
let json = null;
try { json = await res.json(); } catch {}
return { status: res.status, json };
}
function unextAuthFailed(r) {
if (r.status === 401 || r.status === 403) return true;
const errs = (r.json && r.json.errors) || [];
if (errs.some(e => /auth|unauthor|forbidden|ログイン|認証/i.test(String(e.message || '') + ' ' + String((e.extensions && e.extensions.code) || '')))) return true;
// データ本体が無くエラーだけが返る場合は、保存セッション失効として扱い
// ブラウザ再ログインへフォールバックする (gql_http_200 で詰まらせない)
const bp = r.json && r.json.data && r.json.data.bookPurchased;
if (!bp && errs.length) return true;
return false;
}
async function unextCollect(cookieHeader) {
const books = [];
let hash = '';
for (let p = 0; p < 10; p++) {
let r;
try { r = await unextFetchPage(cookieHeader, hash || undefined); }
catch { return { ok: false, error: 'network_error' }; }
const bp = r.json && r.json.data && r.json.data.bookPurchased;
if (!(r.status === 200 && bp && Array.isArray(bp.books))) {
return { ok: false, authFailed: unextAuthFailed(r), error: 'gql_http_' + r.status };
}
books.push(...bp.books);
hash = (bp.pageInfoHash && bp.pageInfoHash.nextPageHash) || '';
if (!hash) break;
}
return { ok: true, books };
}
function unextBookToBook(b, accountId) {
const book = b.book || {};
const author = (book.credits || []).map(c => c && c.penName).filter(Boolean).join(', ');
let cover = '';
if (book.thumbnail && book.thumbnail.standard) {
const s = String(book.thumbnail.standard);
cover = s.startsWith('http') ? s : 'https://' + s.replace(/^\/\//, '');
}
const badges = (b.paymentBadgeList || []).map(x => x && x.code);
const total = Number(b.totalBookNum) || (b.purchasedBooks || []).length || 1;
const bought = (b.purchasedBooks || []).length || total;
return {
title: String(b.name || book.name || '').slice(0, 300),
author: String(author || '').slice(0, 200),
series: (total > 1 || b.isChapter) ? String(b.name || '').slice(0, 200) : '',
volume: total > 1 ? `${bought}/${total}冊` : '',
publisher: String((book.publisher && book.publisher.name) || '').slice(0, 200),
coverUrl: cover.slice(0, 2000),
isbn: '',
holding: {
accountId,
platform: 'unext',
type: badges.includes('SVOD') ? '読み放題' : '購入',
progress: 0, // 購入済みクエリに進捗は含まれない (履歴クエリ側にあるため未取得)
purchasedAt: '',
openUrl: 'https://video.unext.jp/library/purchase/book',
},
};
}
// --- CDP (Chrome DevTools Protocol) 最小クライアント: sync-chrome サイドカーを駆動する ---
async function cdpPageWsUrl() {
const list = await (await fetch(UNEXT_CDP + '/json/list', { signal: AbortSignal.timeout(5000) })).json();
let t = list.find(x => x.type === 'page');
if (!t) {
await fetch(UNEXT_CDP + '/json/new?about:blank', { method: 'PUT', signal: AbortSignal.timeout(5000) });
const l2 = await (await fetch(UNEXT_CDP + '/json/list', { signal: AbortSignal.timeout(5000) })).json();
t = l2.find(x => x.type === 'page');
}
if (!t) throw new Error('no_page_target');
return t.webSocketDebuggerUrl;
}
class Cdp {
constructor(ws) {
this.ws = ws; this.seq = 0; this.pending = new Map(); this.handlers = new Map();
ws.onmessage = ev => {
let m; try { m = JSON.parse(ev.data); } catch { return; }
if (m.id && this.pending.has(m.id)) {
const p = this.pending.get(m.id); this.pending.delete(m.id);
m.error ? p.rej(new Error('cdp_error')) : p.res(m.result);
return;
}
if (m.method && this.handlers.has(m.method)) {
for (const h of this.handlers.get(m.method)) { try { h(m.params || {}); } catch {} }
}
};
}
on(method, fn) { if (!this.handlers.has(method)) this.handlers.set(method, []); this.handlers.get(method).push(fn); }
static async connectTo(wsUrl) {
if (typeof WebSocket === 'undefined') throw new Error('websocket_unavailable');
const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('cdp_connect_failed')); });
return new Cdp(ws);
}
static async connect() {
return Cdp.connectTo(await cdpPageWsUrl());
}
// アカウント単位の BrowserContext でページを開く (Phase 2, A7)。
// 既定コンテキスト (共有プロファイル) は使わず、終了時にコンテキストごと破棄する。
static async connectContext(domainSuffix) {
const browser = await Cdp.connectTo(await cdpBrowserWsUrl());
try {
const ctx = await browser.call('Target.createBrowserContext', {});
// S1/S3 対策: ダウンロード禁止 + ナビゲーションガードを、実ページへ遷移する前に付ける
await browser.call('Browser.setDownloadBehavior', { behavior: 'deny', browserContextId: ctx.browserContextId }).catch(() => {});
const tgt = await browser.call('Target.createTarget', { url: 'about:blank', browserContextId: ctx.browserContextId });
const page = await Cdp.connectTo(await waitPageWsUrl(tgt.targetId));
await attachNavGuard(page, new Map(), 'auto').catch(() => {});
page.contextCookies = async () => {
const r = await browser.call('Storage.getCookies', { browserContextId: ctx.browserContextId });
return (r.cookies || []).filter(c => String(c.domain || '').endsWith(domainSuffix));
};
page.closeCtx = async () => {
try { page.close(); } catch {}
try { await browser.call('Target.disposeBrowserContext', { browserContextId: ctx.browserContextId }); } catch {}
try { browser.close(); } catch {}
};
return page;
} catch (e) { try { browser.close(); } catch {} throw e; }
}
call(method, params = {}) {
const id = ++this.seq;
return new Promise((res, rej) => { this.pending.set(id, { res, rej }); this.ws.send(JSON.stringify({ id, method, params })); });
}
async evl(expr) {
const r = await this.call('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
if (r.exceptionDetails) throw new Error('eval_failed');
return r.result.value;
}
async nav(url) {
await this.call('Page.navigate', { url });
for (let i = 0; i < 30; i++) {
await sleepMs(700);
try { if (await this.evl('document.readyState') === 'complete') { await sleepMs(1500); return; } } catch {}
}
}
close() { try { this.ws.close(); } catch {} }
}
async function unextBrowserLogin(loginId, password) {
let cdp;
try { cdp = await Cdp.connectContext('unext.jp'); }
catch { return { kind: 'browser_unavailable' }; }
try {
await cdp.call('Page.enable'); await cdp.call('Runtime.enable'); await cdp.call('Network.enable');
await cdp.nav('https://account.unext.jp/login');
const hasInput = await cdp.evl("!!document.querySelector('input[name=login_id]')").catch(() => false);
if (hasInput) {
await cdp.evl(`(()=>{ const s=(el,v)=>{ if(!el) return; const d=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value'); d.set.call(el,v); el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); }; s(document.querySelector('input[name=login_id]'), ${JSON.stringify(loginId)}); s(document.querySelector('input[name=password]'), ${JSON.stringify(password)}); return 1; })()`);
await cdp.evl(`(()=>{ const b=[...document.querySelectorAll('button,input[type=submit]')].find(x=>x.type==='submit'||/ログイン/.test(x.textContent||x.value||'')); if(b){ b.click(); return 1; } const f=document.querySelector('form'); if(f) f.requestSubmit(); return 0; })()`);
let outcome = 'timeout';
for (let i = 0; i < 24; i++) {
await sleepMs(2500);
const u = await cdp.evl('location.href').catch(() => '');
if (u && !u.includes('account.unext.jp/login')) { outcome = 'left'; break; }
const probe = await cdp.evl(`(()=>{ const t=document.body?document.body.innerText:''; const code=!!document.querySelector('input[autocomplete="one-time-code"],input[name*="otp" i]'); const cap=!!document.querySelector('iframe[src*="recaptcha/api2"],iframe[title*="recaptcha" i]'); return { code, cap, err: /正しくありません|ログインできません|認証できません/.test(t) }; })()`).catch(() => ({}));
if (probe.code) { outcome = 'twofa'; break; }
if (probe.cap) { outcome = 'captcha'; break; }
if (probe.err && i >= 3) { outcome = 'auth_error'; break; }
}
if (outcome !== 'left') return { kind: outcome === 'timeout' ? 'unknown' : outcome };
}
// セッションCookieを安定させるためライブラリを開いてから回収する
await cdp.nav('https://video.unext.jp/library');
const cookies = await cdp.contextCookies();
if (!cookies.length) return { kind: 'unknown' };
const cookieHeader = cookies.map(c => `${c.name}=${c.value}`).join('; ');
await cdp.nav('about:blank').catch(() => {}); // レンダラを落としてメモリを戻す
return { kind: 'ok', cookieHeader };
} catch (e) {
return { kind: 'error' };
} finally {
await cdp.closeCtx();
}
}
function finishUnextSync(acc, books, viaSession) {
let imported = 0, matched = 0;
for (const b of books) {
const item = unextBookToBook(b, acc.id);
if (!item.title) continue;
const r = upsertBook(item);
if (r.matched) matched++; else imported++;
}
acc.connection_status = 'linked';
acc.last_sync_at = new Date().toISOString();
acc.last_sync_result = { fetched: books.length, imported, matched, error: null, message: msgFor(currentLang(), 'srv.004', { books_length: books.length, imported, matched }) };
saveNow();
return { ok: true, status: acc.connection_status, result: acc.last_sync_result };
}
async function runUnextSync(acc) {
const plain = decryptFor(acc, acc.credentialEnc);
if (!plain) return setSyncFailure(acc, 'not_linked', 'no_credential', msgFor(langOfUser(acc.ownerId), 'srv.090'));
acc.connection_status = 'syncing'; saveNow();
let cookieHeader = acc.sessionEnc ? decryptFor(acc, acc.sessionEnc) : null;
if (cookieHeader) {
const r = await unextCollect(cookieHeader);
if (r.ok) return finishUnextSync(acc, r.books, true);
if (!r.authFailed) return setSyncFailure(acc, 'sync_error', r.error || 'gql_error', msgFor(langOfUser(acc.ownerId), 'srv.112'));
cookieHeader = null; // セッション失効 → ブラウザで再ログイン
}
const login = await unextBrowserLogin(acc.loginId || acc.loginIdHint || '', plain);
if (login.kind === 'captcha') return setSyncFailure(acc, 'auth_error', 'captcha_required', msgFor(langOfUser(acc.ownerId), 'srv.091'));
if (login.kind === 'twofa') return setSyncFailure(acc, 'auth_error', 'twofa_required', msgFor(langOfUser(acc.ownerId), 'srv.092'));
if (login.kind === 'auth_error') return setSyncFailure(acc, 'auth_error', 'invalid_credentials', msgFor(langOfUser(acc.ownerId), 'srv.093'));
if (login.kind === 'browser_unavailable') return setSyncFailure(acc, 'sync_error', 'browser_unavailable', msgFor(langOfUser(acc.ownerId), 'srv.094'));
if (login.kind !== 'ok') return setSyncFailure(acc, 'sync_error', 'login_unknown', msgFor(langOfUser(acc.ownerId), 'srv.095'));
acc.sessionEnc = encryptFor(acc, login.cookieHeader);
saveNow();
const r2 = await unextCollect(login.cookieHeader);
if (!r2.ok) {
acc.sessionEnc = null;
return setSyncFailure(acc, 'sync_error', r2.error || 'gql_error', msgFor(langOfUser(acc.ownerId), 'srv.113'));
}
return finishUnextSync(acc, r2.books, false);
}


// ---------- ブラウザ経路のナビゲーションガード (セキュリティ総点検 S1 対策) ----------
// sync-chrome は Pod のネットワーク名前空間で動くため、遷移先を制限しない中継ブラウザは
// 内部宛先 (127.0.0.1 / クラスタ内 Service / 自宅LAN) への「踏み台」になる。
// CDP Fetch ドメインでページセッションの全リクエストをインターセプトし、次を遮断する:
//  (a) http/https 以外のスキーム (Document 遷移は about:blank のみ許可。blob:/data: は
//      ページ内生成サブリソースに限り許可)
//  (b) IP リテラルがプライベート/ループバック/リンクローカル/予約済み帯の宛先
//      (2130706433 / 0x7f000001 / 127.1 のような inet_aton 難読化表記も正規化して判定)
//  (c) 内部向けホスト名サフィックス (.local / .internal / .cluster.local / .svc 等)
//  (d) DNS 解決結果に (b) の帯域を含むホスト (解決結果は30秒キャッシュ)
// 残余リスク: DNS リバインディング (検査時と実接続時で解決結果が変わる) はこの層単独では
// 防ぎ切れないため、NetworkPolicy (books-netpol.yaml) と多層化する。クロスオリジン
// iframe (reCAPTCHA 等) は別セッションのため本ガードの対象外 (Chrome の Private
// Network Access 制限が別層で効く)。
const NAV_BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.cluster.local', '.svc', '.home.arpa', '.lan'];
function parseInetAton(host) {
  if (!/^[0-9a-fx.]+$/i.test(host)) return null;
  const parts = host.split('.');
  if (parts.length > 4) return null;
  const nums = [];
  for (const p of parts) {
    if (p === '') return null;
    let n;
    if (/^0x[0-9a-f]+$/i.test(p)) n = parseInt(p, 16);
    else if (/^0[0-7]+$/.test(p)) n = parseInt(p, 8);
    else if (/^[0-9]+$/.test(p)) n = parseInt(p, 10);
    else return null;
    if (!Number.isFinite(n) || n < 0) return null;
    nums.push(n);
  }
  const lastMax = [0xff, 0xffff, 0xffffff, 0xffffffff][4 - nums.length];
  for (let i = 0; i < nums.length - 1; i++) if (nums[i] > 0xff) return null;
  if (nums[nums.length - 1] > lastMax) return null;
  const bytes = nums.slice(0, -1);
  const last = nums[nums.length - 1];
  const rem = 4 - bytes.length;
  for (let i = rem - 1; i >= 0; i--) bytes.push((last >>> (8 * i)) & 0xff);
  return bytes.join('.');
}
async function navUrlBlocked(rawUrl, resourceType, dnsCache) {
  let u;
  try { u = new URL(rawUrl); } catch { return true; }
  const scheme = u.protocol;
  if (scheme !== 'http:' && scheme !== 'https:') {
    if (resourceType === 'Document') return !(scheme === 'about:' && (u.pathname === 'blank' || u.pathname === ''));
    return !(scheme === 'blob:' || scheme === 'data:');
  }
  let host = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!host) return true;
  if (host.startsWith('[') && host.endsWith(']')) return ipIsBlocked(host.slice(1, -1)); // IPv6 リテラル
  if (host === 'localhost') return true;
  if (NAV_BLOCKED_SUFFIXES.some(sfx => host.endsWith(sfx))) return true;
  const literal = net.isIP(host) ? host : parseInetAton(host);
  if (literal) return ipIsBlocked(literal);
  const now = Date.now();
  const hit = dnsCache.get(host);
  if (hit && now - hit.at < 30000) return hit.blocked;
  let blocked = false;
  try {
    const addrs = await dns.lookup(host, { all: true, verbatim: true });
    blocked = addrs.some(a => ipIsBlocked(a.address));
  } catch { blocked = false; } // 解決できない宛先は Chrome 側でも接続に失敗する
  dnsCache.set(host, { at: now, blocked });
  return blocked;
}
async function attachNavGuard(pageCdp, dnsCache, tag) {
  if (pageCdp._navGuard) return;
  pageCdp._navGuard = true;
  pageCdp.on('Fetch.requestPaused', params => {
    (async () => {
      const { requestId, request, resourceType } = params;
      let blocked = false;
      try { blocked = await navUrlBlocked(request.url, resourceType, dnsCache); } catch { blocked = false; }
      try {
        if (blocked) {
          logSync('navguard', { stage: 'blocked', tag, type: resourceType, host: (() => { try { return new URL(request.url).hostname; } catch { return ''; } })() });
          await pageCdp.call('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
        } else {
          await pageCdp.call('Fetch.continueRequest', { requestId });
        }
      } catch {}
    })().catch(() => {});
  });
  pageCdp.on('Fetch.authRequired', params => {
    pageCdp.call('Fetch.continueWithAuth', { requestId: params.requestId, authChallengeResponse: { response: 'Default' } }).catch(() => {});
  });
  await pageCdp.call('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
}

// ---------- interactive browser login (対話型ログイン / マネーフォワード式) ----------
// ID/PASS 預かり方式が原理的に通用しないPF (Google SSO・Yahoo!ログイン・対話型CAPTCHA等) のため、
// sync-chrome サイドカーの実ブラウザ画面をユーザー本人に中継し、ログイン操作そのものを
// 本人に行ってもらう方式。システム側は認証情報を入力・保持しない。ログイン完了を検知したら
// セッションCookieだけを回収し、既存の暗号化ボールト (sessionEnc, アカウント単位) に保存する。
// - 同時に1セッションだけ。同時実行の同期 (syncBusy) とも排他にする。
// - アカウント分離: ログインセッションごとに CDP の BrowserContext を新規作成し、その中でだけ
//   ページを開く。Cookie の回収は Storage.getCookies(browserContextId) で当該コンテキストに
//   限定する。終了時はコンテキストごと破棄するので、共用 Chrome でも他アカウントの
//   ログイン状態・Cookie が混ざらない／残らない (1サービス複数アカウント対応の要)。
// - 放置タイムアウト (既定5分) で自動的にコンテキストを破棄して初期化する。
// - 画面フレーム・入力内容・Cookie値はログに残さない (stage と host/パスのみ)。
const ILOGIN_CDP = process.env.BOOKS_CDP_URL || UNEXT_CDP;
const ILOGIN_TIMEOUT_MS = Math.max(15000, Number(process.env.BOOKS_ILOGIN_TIMEOUT_MS || 5 * 60 * 1000));
const BROWSER_LOGIN_CONFIGS = {
readerstore: {
// 開始URLは「サインイン方法の選択画面」にする。/login/rsid/start は Reader Store
// アカウント（メール+パスワード）専用フォームで、Google等のSSOボタンが存在せず、
// SSO ユーザーが入口で詰まる（2026-12-06 実測で確定）。選択画面には Reader Store
// アカウント／ソニーアカウント／Google／LINE／Apple／X が並ぶ。
loginUrl: 'https://ebookstore.sony.jp/login/start?backToApp=false&noCaution=true',
loginHost: 'ebookstore.sony.jp',
cookieDomainSuffix: 'sony.jp',
loginPathRe: /\/login\//,
// 本棚取得が実際に通ればログイン完了とみなす (着地ページの見た目では判定しない)
validate: async cookieHeader => { try { const r = await readerStoreCollect(cookieHeader); return !!(r && r.ok); } catch { return false; } },
},
googleplay: {
// 開始URLは Playブックスの入口 https://play.google.com/books にする。
// /library/books は未ログイン時に通常はサインインへリダイレクトされるが、
// 2026-12-06 の本人の実セッションで Play の404ページが表示された事例があり、
// /library 系は未ログイン応答が不安定 ( /library 単体は恒常404 )。
// /books は全実測 (curl・実Chrome・公開経路E2E) で常に200、未ログイン時は
// 「ログイン」導線、ログイン後は「マイ ブック」に自分の本棚が表示される。
// 取得・完了検知 (validate / googlePlayCollect) は従来どおりセッション付きで
// /library/books を引く (ログイン済みライブラリの正規URLであり、パーサの対象)。
loginUrl: 'https://play.google.com/books',
loginHost: 'play.google.com',
cookieDomainSuffix: 'google.com',
loginPathRe: /signin|ServiceLogin/,
validate: async cookieHeader => { try { const r = await googlePlayCollect(cookieHeader); return !!(r && r.ok); } catch { return false; } },
},
piccoma: {
// 開始URLは「ログイン方法の選択画面」にする (メール/LINE/Google/Apple/Facebook/X)。
// メール専用フォームを開始URLにするとソーシャル利用者が入口で詰まる (Reader の教訓)。
// SMS認証が必要な場合は本人が中継画面でそのまま処理できる。
loginUrl: 'https://piccoma.com/web/acc/signin',
loginHost: 'piccoma.com',
cookieDomainSuffix: 'piccoma.com',
loginPathRe: /\/acc\//,
// 本棚「購入作品」が実際に引けることを完了条件とする (着地ページの見た目では判定しない)。
// 購入0件でも parseFailed にはならないため、空の本棚でも連携は成立する。
validate: async cookieHeader => { try { const r = await piccomaCollect(cookieHeader); return !!(r && r.ok && !r.parseFailed); } catch { return false; } },
},
// 将来PF (kobo 等) はここに { loginUrl, loginHost, cookieDomainSuffix, loginPathRe, validate } を足すだけで載る
};
// 対話型ログイン (Phase 2, A5/B11): セッションは Map で複数保持し、同時実行は
// ILOGIN_MAX まで。超過分はキューに入り、空きが出たら自動で開始する。
// 上限の根拠: 1コンテキストあたり Chrome レンダラ約150-250MB、ホスト available
// 約1.3GB のため同時2セッションが安全圏 (sync-chrome の limit 1Gi 内にも収まる)。
const ILOGIN_MAX = Math.max(1, Number(process.env.BOOKS_ILOGIN_MAX || 2));
const ilogins = new Map(); // sessionId -> session
const iloginQueue = []; // { acc, resolve }
const iloginForAccount = accountId => [...ilogins.values()].find(x => x.accountId === accountId) || null;
const iloginAny = () => ilogins.size > 0;
const iloginPubUrl = u => { try { const x = new URL(u); return x.hostname + x.pathname; } catch { return ''; } };
async function cdpBrowserWsUrl() {
const v = await (await fetch(ILOGIN_CDP + '/json/version', { signal: AbortSignal.timeout(5000) })).json();
if (!v.webSocketDebuggerUrl) throw new Error('no_browser_ws');
return v.webSocketDebuggerUrl;
}
async function waitPageWsUrl(targetId) {
for (let i = 0; i < 12; i++) {
try {
const list = await (await fetch(ILOGIN_CDP + '/json/list', { signal: AbortSignal.timeout(5000) })).json();
const t = list.find(x => x.id === targetId);
if (t && t.webSocketDebuggerUrl) return t.webSocketDebuggerUrl;
} catch {}
await sleepMs(500);
}
throw new Error('page_target_not_found');
}
// 当該セッションの BrowserContext 内の Cookie だけを回収する (他コンテキスト・既定コンテキストは混ざらない)
async function iloginContextCookies(s) {
const r = await s.browserCdp.call('Storage.getCookies', { browserContextId: s.browserContextId });
const map = new Map();
for (const c of (r.cookies || [])) {
const d = String(c.domain || '');
if (d === s.cfg.cookieDomainSuffix || d.endsWith('.' + s.cfg.cookieDomainSuffix)) map.set(c.name, c.value);
}
return { header: [...map.entries()].map(([k, v]) => `${k}=${v}`).join('; '), names: [...map.keys()] };
}
function iloginBroadcast(s, obj) {
const text = JSON.stringify(obj);
for (const c of s.clients) { try { c.sendText(text); } catch {} }
}
async function iloginRefresh(s) {
const url = await s.pageCdp.evl('location.href').catch(() => '');
if (url) s.lastUrl = url;
const ck = await iloginContextCookies(s);
s.cookieHeader = ck.header; s.cookieNames = ck.names;
}
async function iloginComplete(s) {
if (ilogins.get(s.id) !== s || s.status !== 'active') return;
s.status = 'completing';
const acc = state.accounts.find(a => a.id === s.accountId);
const enc = acc && s.cookieHeader ? encryptFor(acc, s.cookieHeader) : null;
if (!acc || !enc) {
iloginBroadcast(s, { type: 'error', message: msgFor(currentLang(), 'srv.005') });
await iloginCleanup(s, 'error');
return;
}
acc.sessionEnc = enc;
acc.connection_status = 'linked';
clearAttention(acc);
acc.last_sync_at = new Date().toISOString();
acc.last_sync_result = { fetched: 0, imported: 0, matched: 0, error: null, message: msgFor(currentLang(), 'srv.006') };
saveNow();
logSync('ilogin', { stage: 'complete', account: acc.id, platform: acc.platform, cookies: (s.cookieNames || []).length });
await audit(acc.ownerId, 'browser_login_completed', { account: acc.id, platform: acc.platform });
iloginBroadcast(s, { type: 'done' });
await iloginCleanup(s, 'done');
}
// ログイン完了の判定: PFドメイン上でログイン画面を離れていて、回収した Cookie で
// 本棚取得 (validate) が実際に通ること。SSO の外部ドメイン滞在中は判定しない。
// force=true (ユーザーの「ログインできたら押す」) ではパス条件を外し validate の結果だけで決める。
async function iloginTryComplete(s, force) {
if (!s || ilogins.get(s.id) !== s || s.status !== 'active' || s.validating) return false;
s.validating = true;
try {
await iloginRefresh(s);
if (!s.cookieHeader) return false;
let host = '', pth = '';
try { const u = new URL(s.lastUrl); host = u.hostname; pth = u.pathname; } catch {}
const onPf = host === s.cfg.cookieDomainSuffix || host.endsWith('.' + s.cfg.cookieDomainSuffix);
if (!force && !(onPf && !s.cfg.loginPathRe.test(pth))) return false;
if (await s.cfg.validate(s.cookieHeader)) { await iloginComplete(s); return true; }
return false;
} catch { return false; }
finally { if (ilogins.get(s.id) === s) s.validating = false; }
}
async function iloginPoll(s) {
if (ilogins.get(s.id) !== s || s.status !== 'active') return;
try {
const url = await s.pageCdp.evl('location.href').catch(() => '');
if (url && url !== s.lastUrl) { s.lastUrl = url; const inScope = iloginHostInScope(url, s.cfg); if (!inScope && !s.scopeWarnedFor) { s.scopeWarnedFor = url; const host = (() => { try { return new URL(url).hostname; } catch { return ''; } })(); logSync('ilogin', { stage: 'out_of_scope_host', host }); iloginBroadcast(s, { type: 'scope', host }); const accO = state.accounts.find(a => a.id === s.accountId); if (accO) audit(accO.ownerId, 'ilogin_out_of_scope', { account: accO.id, host }).catch(() => {}); } if (inScope) s.scopeWarnedFor = null; }
iloginBroadcast(s, { type: 'status', status: s.status, url: iloginPubUrl(s.lastUrl), expiresAt: s.expiresAt });
const now = Date.now();
if (now - (s.lastValidateAt || 0) > 8000) { s.lastValidateAt = now; await iloginTryComplete(s, false); }
} catch {}
}
async function iloginCleanup(s, reason) {
if (ilogins.get(s.id) === s) { ilogins.delete(s.id); iloginPromoteQueue(); }
if (s.pollTimer) clearInterval(s.pollTimer);
if (s.endTimer) clearTimeout(s.endTimer);
if (s.noClientTimer) clearTimeout(s.noClientTimer);
if (s.graceTimer) clearTimeout(s.graceTimer);
if (reason !== 'done') iloginBroadcast(s, { type: 'ended', reason });
for (const c of s.clients) { try { c.close(); } catch {} }
s.clients.clear();
if (s.extraPages) { for (const pc of s.extraPages.values()) { try { pc.close(); } catch {} } s.extraPages.clear(); }
try { await s.pageCdp.call('Page.stopScreencast'); } catch {}
try { s.pageCdp.close(); } catch {}
// コンテキストごと破棄する: このアカウントのブラウザ状態 (Cookie/ストレージ) は Chrome 内に残らない
try { await s.browserCdp.call('Target.disposeBrowserContext', { browserContextId: s.browserContextId }); } catch {}
try { s.browserCdp.close(); } catch {}
logSync('ilogin', { stage: 'cleanup', reason, account: s.accountId, platform: s.platform });
}
function iloginPromoteQueue() {
  while (ilogins.size < ILOGIN_MAX && iloginQueue.length) {
    const q = iloginQueue.shift();
    iloginStartNow(q.acc).then(r => q.resolve(r)).catch(() => q.resolve({ code: 503, body: { error: 'browser_unavailable' } }));
  }
}
async function iloginStart(acc) {
if (SYNC_DISABLED) return { code: 503, body: { error: 'browser_login_suspended', message: MSG.browserLoginSuspended } };
const cfg = BROWSER_LOGIN_CONFIGS[acc.platform];
if (!cfg) return { code: 400, body: { error: 'browser_login_not_supported', message: msgFor(currentLang(), 'srv.007') } };
if (!vaultReady()) return { code: 503, body: { error: 'vault_not_configured', message: msgFor(currentLang(), 'srv.008') } };
for (const x of [...ilogins.values()]) if (Date.now() > x.expiresAt) await iloginCleanup(x, 'expired');
if (iloginForAccount(acc.id)) return { code: 409, body: { error: 'browser_login_busy', message: MSG.browserLoginBusyAccount } };
if (syncRunning.has(acc.id)) return { code: 409, body: { error: 'sync_busy', message: MSG.browserLoginSyncBusy } };
if (ilogins.size >= ILOGIN_MAX) {
  if (iloginQueue.length >= 4) return { code: 429, body: { error: 'browser_login_queue_full', message: MSG.browserLoginQueueFull } };
  // 順番待ち: 空きが出るまで最大90秒待つ (キュー)。待てなければ 429 で案内する。
  const waited = await new Promise(resolve => {
    const q = { acc, resolve };
    q.timer = setTimeout(() => { const i = iloginQueue.indexOf(q); if (i >= 0) iloginQueue.splice(i, 1); resolve(null); }, 90 * 1000);
    const origResolve = q.resolve;
    q.resolve = r => { clearTimeout(q.timer); origResolve(r); };
    iloginQueue.push(q);
  });
  if (waited) return waited;
  return { code: 429, body: { error: 'browser_login_queue_timeout', message: MSG.browserLoginQueueTimeout } };
}
return iloginStartNow(acc);
}
async function iloginStartNow(acc) {
const cfg = BROWSER_LOGIN_CONFIGS[acc.platform];
let browserCdp = null, pageCdp = null, browserContextId = null, mainTargetId = null;
const dnsCache = new Map();
try {
browserCdp = await Cdp.connectTo(await cdpBrowserWsUrl());
const ctx = await browserCdp.call('Target.createBrowserContext', {});
browserContextId = ctx.browserContextId;
// S1/S3 対策: ダウンロードはコンテキスト単位で禁止する
await browserCdp.call('Browser.setDownloadBehavior', { behavior: 'deny', browserContextId }).catch(() => {});
// 開始URLへ直接作らず about:blank で作り、ナビゲーションガードを付けてから遷移する
// (ガード未装着の初回ロードでリダイレクト連鎖が内部宛先へ抜ける窓を塞ぐ)
const tgt = await browserCdp.call('Target.createTarget', { url: 'about:blank', browserContextId });
mainTargetId = tgt.targetId;
const pageWs = await waitPageWsUrl(tgt.targetId);
pageCdp = await Cdp.connectTo(pageWs);
await pageCdp.call('Page.enable'); await pageCdp.call('Runtime.enable'); await pageCdp.call('Network.enable');
await attachNavGuard(pageCdp, dnsCache, 'ilogin');
await pageCdp.call('Page.navigate', { url: cfg.loginUrl });
} catch (e) {
try { if (pageCdp) pageCdp.close(); } catch {}
try { if (browserCdp && browserContextId) await browserCdp.call('Target.disposeBrowserContext', { browserContextId }); } catch {}
try { if (browserCdp) browserCdp.close(); } catch {}
return { code: 503, body: { error: 'browser_unavailable', message: msgFor(currentLang(), 'srv.009') } };
}
const s = { id: newId('bl'), accountId: acc.id, platform: acc.platform, cfg, browserCdp, pageCdp, browserContextId,
startedAt: Date.now(), expiresAt: Date.now() + ILOGIN_TIMEOUT_MS, status: 'active', clients: new Set(),
lastUrl: cfg.loginUrl, viewW: 1280, viewH: 900, validating: false, lastValidateAt: 0, cookieHeader: '', cookieNames: [], inputChain: Promise.resolve(),
targetId: mainTargetId, dnsCache, extraPages: new Map() };
ilogins.set(s.id, s);
// S3 対策: SSO ポップアップ等の新規ターゲットにも同じガードを付ける。
// 中継UIからはポップアップを操作できないが、開いたページのスクリプトが内部宛先を
// 読みにいく経路はあり得るため、装着直後に着地URLも検査し、遮断対象なら剥がす。
try { await browserCdp.call('Target.setDiscoverTargets', { discover: true }); } catch {}
browserCdp.on('Target.targetCreated', params => {
const ti = params.targetInfo || {};
if (ti.type !== 'page' || ti.browserContextId !== s.browserContextId || ti.targetId === s.targetId) return;
(async () => {
try {
const pc = await Cdp.connectTo(await waitPageWsUrl(ti.targetId));
s.extraPages.set(ti.targetId, pc);
await pc.call('Page.enable').catch(() => {});
await attachNavGuard(pc, s.dnsCache, 'ilogin-popup');
const cur = await pc.evl('location.href').catch(() => '');
if (cur && await navUrlBlocked(cur, 'Document', s.dnsCache)) {
logSync('navguard', { stage: 'popup_blocked', host: (() => { try { return new URL(cur).hostname; } catch { return ''; } })() });
await pc.call('Page.navigate', { url: 'about:blank' }).catch(() => {});
}
} catch {}
})();
});
browserCdp.on('Target.targetDestroyed', params => {
const pc = s.extraPages.get(params.targetId);
if (pc) { s.extraPages.delete(params.targetId); try { pc.close(); } catch {} }
});
try { const w = await pageCdp.evl('window.innerWidth'); const h = await pageCdp.evl('window.innerHeight'); if (w) s.viewW = w; if (h) s.viewH = h; } catch {}
pageCdp.on('Page.screencastFrame', params => {
const buf = Buffer.from(params.data, 'base64');
for (const c of s.clients) { try { c.sendBinary(buf); } catch {} }
pageCdp.call('Page.screencastFrameAck', { sessionId: params.sessionId }).catch(() => {});
});
try { await pageCdp.call('Page.startScreencast', { format: 'jpeg', quality: 55, maxWidth: s.viewW, maxHeight: s.viewH, everyNthFrame: 1 }); } catch {}
s.pollTimer = setInterval(() => { iloginPoll(s).catch(() => {}); }, 2500);
s.endTimer = setTimeout(() => { if (ilogins.get(s.id) === s) { iloginCleanup(s, 'timeout').catch(() => {}); } }, ILOGIN_TIMEOUT_MS);
// WS未確立のまま放置されたセッションがロックし続けないように: 開始から60秒以内に
// 一度もWSクライアントが接続しなければ自動終了する (絶対期限5分より前に解放する)
s.everConnected = false;
s.noClientTimer = setTimeout(() => { if (ilogins.get(s.id) === s && !s.everConnected) { iloginCleanup(s, 'no_client').catch(() => {}); } }, 60 * 1000);
logSync('ilogin', { stage: 'start', account: acc.id, platform: acc.platform });
return { code: 200, body: { ok: true, sessionId: s.id, expiresAt: s.expiresAt, width: s.viewW, height: s.viewH } };
}
function iloginQueueInput(s, ev) {
s.inputChain = s.inputChain.then(() => iloginDispatchInput(s, ev)).catch(() => {});
return s.inputChain;
}
async function iloginDispatchInput(s, ev) {
if (ilogins.get(s.id) !== s || s.status !== 'active') return;
const cdp = s.pageCdp;
if (!ev || typeof ev !== 'object') return;
if (ev.kind === 'mouse') {
// S1 対策: 右/中ボタンはコンテキストメニュー (要素を検証・リンクを新規タブ等) の
// 抜け道になるため破棄する。正規フロントは左ボタンしか送らない。
if (ev.button && ev.button !== 'left') return;
const x = Math.max(0, Math.min(s.viewW - 1, Math.round((Number(ev.nx) || 0) * s.viewW)));
const y = Math.max(0, Math.min(s.viewH - 1, Math.round((Number(ev.ny) || 0) * s.viewH)));
const params = { type: String(ev.type || 'mousePressed'), x, y, button: 'left', clickCount: Math.max(1, Math.min(3, Number(ev.clickCount) || 1)) };
if (params.type === 'mouseMoved' && ev.buttons) params.buttons = (Number(ev.buttons) || 0) & 1; // 左ボタンのビットだけ通す
await cdp.call('Input.dispatchMouseEvent', params);
} else if (ev.kind === 'wheel') {
const x = Math.max(0, Math.min(s.viewW - 1, Math.round((Number(ev.nx) || 0) * s.viewW)));
const y = Math.max(0, Math.min(s.viewH - 1, Math.round((Number(ev.ny) || 0) * s.viewH)));
const clamp = v => Math.max(-1200, Math.min(1200, Number(v) || 0));
await cdp.call('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: clamp(ev.deltaX), deltaY: clamp(ev.deltaY) });
} else if (ev.kind === 'key') {
// S1 対策: ブラウザUIショートカット (アドレスバー/新規タブ/開発者ツール/履歴・
// ダウンロード画面等) は中継の抜け道になるため keyDown をサーバ側で破棄する。
// 通常の文字入力・編集キー (Ctrl+A/C/V/X 等) は通す。
const modIn = Number(ev.modifiers) || 0;
const keyLower = String(ev.key || '').toLowerCase();
if (ev.type !== 'keyUp') {
const ctrlMeta = (modIn & 6) !== 0; // Ctrl=2 / Meta=4
const shift = (modIn & 8) !== 0;
if (keyLower === 'f12' || keyLower === 'f6') return; // DevTools / アドレスバーへフォーカス
if (ctrlMeta && shift && ['i', 'j', 'c', 'n', 't', 'w', 'delete'].includes(keyLower)) return; // DevTools群・シークレット・タブ操作
if (ctrlMeta && ['l', 't', 'n', 'w', 'u', 'k', 'e', 's', 'p', 'o', 'h', 'j', 'd'].includes(keyLower)) return; // アドレスバー・タブ・ソース表示・保存・印刷・履歴・ダウンロード・ブックマーク
if ((modIn & 1) && ['d', 'home'].includes(keyLower)) return; // Alt+D (アドレスバー) / Alt+Home
}
const params = { type: ev.type === 'keyUp' ? 'keyUp' : 'keyDown', key: String(ev.key || '').slice(0, 40), code: String(ev.code || '').slice(0, 40), windowsVirtualKeyCode: Number(ev.keyCode) || 0, nativeVirtualKeyCode: Number(ev.keyCode) || 0, modifiers: Number(ev.modifiers) || 0 };
if (ev.text && params.type === 'keyDown') params.text = String(ev.text).slice(0, 4);
await cdp.call('Input.dispatchKeyEvent', params);
} else if (ev.kind === 'text') {
const t = String(ev.text || '').slice(0, 2000);
if (t) await cdp.call('Input.insertText', { text: t });
}
}
// --- 画面中継用 WebSocket (依存ゼロのため RFC6455 の最小実装: 単一接続・テキスト/バイナリ・ping/pong・close) ---
class RelayConn {
constructor(socket, onText) {
this.socket = socket; this.onText = onText; this.buf = Buffer.alloc(0); this.frags = []; this.fragOp = 0; this.closed = false;
socket.on('data', d => { try { this.feed(d); } catch { this.close(); } });
socket.on('close', () => { this.closed = true; });
socket.on('error', () => { this.closed = true; });
}
feed(d) {
this.buf = Buffer.concat([this.buf, d]);
for (;;) {
if (this.buf.length < 2) return;
const b0 = this.buf[0], b1 = this.buf[1];
const fin = !!(b0 & 0x80), op = b0 & 0x0f, masked = !!(b1 & 0x80);
let len = b1 & 0x7f, off = 2;
if (len === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
else if (len === 127) { if (this.buf.length < 10) return; const big = this.buf.readBigUInt64BE(2); if (big > 1024n * 1024n) throw new Error('frame_too_big'); len = Number(big); off = 10; }
let maskKey = null;
if (masked) { if (this.buf.length < off + 4) return; maskKey = this.buf.subarray(off, off + 4); off += 4; }
if (this.buf.length < off + len) return;
const payload = Buffer.from(this.buf.subarray(off, off + len));
this.buf = this.buf.subarray(off + len);
if (maskKey) for (let i = 0; i < payload.length; i++) payload[i] ^= maskKey[i % 4];
if (op === 0x8) { this.close(); return; }
if (op === 0x9) { this.sendFrame(0xA, payload); continue; }
if (op === 0xA) continue;
if (op !== 0x0 && this.frags.length === 0) this.fragOp = op;
this.frags.push(payload);
if (fin) {
const full = Buffer.concat(this.frags); this.frags = [];
if (full.length > 256 * 1024) { this.close(); return; }
if (this.fragOp === 0x1) { try { this.onText(full.toString('utf8')); } catch {} }
this.fragOp = 0;
}
}
}
sendFrame(op, payload) {
if (this.closed || this.socket.destroyed) return false;
const len = payload.length;
let head;
if (len < 126) { head = Buffer.from([0x80 | op, len]); }
else if (len < 65536) { head = Buffer.alloc(4); head[0] = 0x80 | op; head[1] = 126; head.writeUInt16BE(len, 2); }
else { head = Buffer.alloc(10); head[0] = 0x80 | op; head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
try { this.socket.write(Buffer.concat([head, payload])); return true; } catch { return false; }
}
sendText(str) { return this.sendFrame(0x1, Buffer.from(String(str), 'utf8')); }
sendBinary(buf) { if (this.socket.writableLength > 1024 * 1024) return false; return this.sendFrame(0x2, buf); }
close() { if (this.closed) return; this.closed = true; try { this.sendFrame(0x8, Buffer.alloc(0)); } catch {} try { this.socket.end(); } catch {} }
}

// ---------- cover image proxy ----------
// 表紙は外部CDN直リンクにせず自サーバ経由で配信する（ホットリンク制限・mixed content の影響を受けない）。
// キャッシュは DATA_DIR/covers にディスク保存し、上限を超えたら古いものから消す（メモリには載せない）。
const COVER_DIR = path.join(DATA_DIR, 'covers');
const COVER_CACHE_MAX_BYTES = 150 * 1024 * 1024;
const COVER_MIN_BYTES = 3000; // これ未満の応答は「画像なし」プレースホルダとみなし表紙なし扱いにする
const COVER_MISS_TTL_MS = 24 * 60 * 60 * 1000;

// ---------- 表紙URLの検証 (A3: SSRF対策) ----------
// 取得先は各PFのCDNホスト許可リスト方式。プライベート/ループバック/リンクローカル/
// 予約済みIP帯はリテラル・DNS解決結果の両面で拒否し、リダイレクトは各ホップで再検証する。
const COVER_HOST_SUFFIXES = [
  'media-amazon.com', 'ssl-images-amazon.com', 'images-amazon.com', // Amazon画像CDN
  'nxtv.jp', // U-NEXT (metac.nxtv.jp)
  'sony.jp', // Reader Store (ebookstore.sony.jp)
  'bookwalker.jp', // BOOK☆WALKER
  'kobo.com', 'rakuten.co.jp', 'akamaihd.net', // 楽天Kobo (kbimages*-a.akamaihd.net 等)
  'dmm.com', 'dmm.co.jp', // DMMブックス (pics.dmm.com 等)
  'honto.jp', // honto
  'yimg.jp', 'yahoo.co.jp', // eBookJapan
  'googleusercontent.com', 'books.google.com', 'gstatic.com', // Google Playブックス
  'mzstatic.com', // Apple Books
  'kakaocdn.net', 'piccoma.com', // ピッコマ (piccoma.kakaocdn.net)
];
function coverHostAllowed(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/\.$/, '');
  return COVER_HOST_SUFFIXES.some(sfx => h === sfx || h.endsWith('.' + sfx));
}
function ipIsBlocked(ip) {
  const v = net.isIP(String(ip || ''));
  if (!v) return true;
  if (v === 4) {
    const [a, b] = String(ip).split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return true; // this-network / private / loopback
    if (a === 169 && b === 254) return true; // link-local (クラウドメタデータ含む)
    if (a === 172 && b >= 16 && b <= 31) return true; // private
    if (a === 192 && b === 168) return true; // private
    if (a === 192 && b === 0) return true; // 192.0.0.0/24・192.0.2.0/24 (TEST-NET-1)
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
    if (a === 198 && b === 51) return true; // TEST-NET-2
    if (a === 203 && b === 0) return true; // TEST-NET-3 (203.0.113.0/24)
    if (a >= 224) return true; // multicast / reserved
    return false;
  }
  const h = String(ip).toLowerCase();
  if (h === '::1' || h === '::') return true;
  if (h.startsWith('fe8') || h.startsWith('fe9') || h.startsWith('fea') || h.startsWith('feb')) return true; // fe80::/10 link-local
  if (h.startsWith('fc') || h.startsWith('fd')) return true; // fc00::/7 unique-local
  if (h.startsWith('::ffff:')) return ipIsBlocked(h.slice(7)); // IPv4-mapped
  return false;
}
// 登録経路用の同期検証 (DNS解決はしない)。許可リスト外・内部IPリテラル・認証情報付きURLは null。
function validateCoverUrlSyntax(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (u.username || u.password) return null;
    const host = u.hostname.toLowerCase();
    if (!host) return null;
    if (net.isIP(host)) return null; // IPリテラルは許可リスト (ドメイン名) に一致しないため一律拒否
    if (!coverHostAllowed(host)) return null;
    return u.toString();
  } catch { return null; }
}
function sanitizeCoverUrl(raw) {
  const v = validateCoverUrlSyntax(raw);
  return v ? v.slice(0, 2000) : '';
}
// fetch直前の非同期検証: ホスト名の解決結果が内部IP帯なら拒否する (可能な範囲でリバインディングも抑止)
async function assertCoverUrlFetchable(raw) {
  const v = validateCoverUrlSyntax(raw);
  if (!v) throw new Error('cover_host_not_allowed');
  const host = new URL(v).hostname;
  const addrs = await dns.lookup(host, { all: true });
  if (!addrs.length || addrs.some(a => ipIsBlocked(a.address))) throw new Error('cover_host_resolves_private');
  return v;
}
function asinCoverUrl(asin) {
const a = String(asin || '').trim().toUpperCase();
return /^[A-Z0-9]{10}$/.test(a) ? `https://m.media-amazon.com/images/P/${a}.01.LZZZZZZZ.jpg` : '';
}
function coverSourceFor(work) {
const u = String(work.coverUrl || '').trim();
if (/^https?:\/\//i.test(u)) return u;
return asinCoverUrl(work.asin);
}
const coverInflight = new Map();
function pruneCoverCache() {
try {
const files = fs.readdirSync(COVER_DIR).filter(f => f.endsWith('.img'))
.map(f => { const fp = path.join(COVER_DIR, f); const st = fs.statSync(fp); return { fp, size: st.size, mtime: st.mtimeMs }; })
.sort((a, b) => a.mtime - b.mtime);
let total = files.reduce((n, f) => n + f.size, 0);
for (const f of files) {
if (total <= COVER_CACHE_MAX_BYTES) break;
try { fs.unlinkSync(f.fp); fs.unlinkSync(f.fp.replace(/\.img$/, '.type')); } catch {}
total -= f.size;
}
} catch {}
}
async function fetchCoverToCache(key, source) {
const imgPath = path.join(COVER_DIR, key + '.img');
try {
// リダイレクトは自動追従せず、各ホップで宛先 (許可リスト＋解決IP) を再検証する
let current = source, r = null;
for (let hop = 0; hop < 6; hop++) {
current = await assertCoverUrlFetchable(current);
r = await fetch(current, { headers: { 'User-Agent': SYNC_UA, 'Accept': 'image/*' }, redirect: 'manual', signal: AbortSignal.timeout(15000) });
if ([301, 302, 303, 307, 308].includes(r.status)) {
const loc = r.headers.get('location');
try { await r.arrayBuffer(); } catch {}
if (!loc) throw new Error('http_' + r.status);
current = new URL(loc, current).toString();
r = null;
continue;
}
break;
}
if (!r) throw new Error('too_many_redirects');
if (!r.ok) throw new Error('http_' + r.status);
const ct = String(r.headers.get('content-type') || '');
if (!ct.startsWith('image/')) throw new Error('not_image');
const buf = Buffer.from(await r.arrayBuffer());
if (buf.length < COVER_MIN_BYTES || buf.length > 8 * 1024 * 1024) throw new Error('bad_size_' + buf.length);
fs.mkdirSync(COVER_DIR, { recursive: true });
fs.writeFileSync(imgPath + '.tmp', buf);
fs.renameSync(imgPath + '.tmp', imgPath);
fs.writeFileSync(path.join(COVER_DIR, key + '.type'), ct);
try { fs.unlinkSync(path.join(COVER_DIR, key + '.miss')); } catch {}
pruneCoverCache();
return true;
} catch {
try { fs.mkdirSync(COVER_DIR, { recursive: true }); fs.writeFileSync(path.join(COVER_DIR, key + '.miss'), new Date().toISOString()); } catch {}
return false;
}
}
async function serveCover(req, res, workId) {
const work = state.works.find(w => w.id === workId);
if (!work || !ownsWork(work, curUserId(req))) return sendJson(res, 404, { error: 'not_found' });
// シークレットの本の表紙は、解錠済みセッション以外には存在自体を返さない
if (work && visFor(work, curUserId(req)) === 'secret' && !secretUnlocked(req)) return sendJson(res, 404, { error: 'not_found' });
const source = work ? coverSourceFor(work) : '';
if (!source) return sendJson(res, 404, { error: 'no_cover' });
const key = crypto.createHash('sha256').update(source).digest('hex').slice(0, 24);
const imgPath = path.join(COVER_DIR, key + '.img');
const sendFile = () => {
let ct = 'image/jpeg';
try { ct = fs.readFileSync(path.join(COVER_DIR, key + '.type'), 'utf8').trim() || ct; } catch {}
try { const now = new Date(); fs.utimesSync(imgPath, now, now); } catch {}
res.writeHead(200, { 'Content-Type': ct, 'Cache-Control': 'private, max-age=86400' });
fs.createReadStream(imgPath).pipe(res);
};
if (fs.existsSync(imgPath)) return sendFile();
const missPath = path.join(COVER_DIR, key + '.miss');
try { if (Date.now() - fs.statSync(missPath).mtimeMs < COVER_MISS_TTL_MS) return sendJson(res, 404, { error: 'cover_unavailable' }); } catch {}
if (!coverInflight.has(key)) coverInflight.set(key, fetchCoverToCache(key, source).finally(() => coverInflight.delete(key)));
const ok = await coverInflight.get(key);
if (ok && fs.existsSync(imgPath)) return sendFile();
return sendJson(res, 404, { error: 'cover_unavailable' });
}


// ---------- 認証試行の制限 (A4: 総当たり対策) ----------
// IP単位 (endpoint別) の連続失敗で指数バックオフ遅延→一時ロック。全体でも短時間の
// 大量失敗を検知して一時的に全試行を止める。正常ログインは閾値未満では妨げない。
// 失敗はパスワード等の秘密を含まない構造化ログとして stdout に残す。
const AUTH_MAX_FAILS_BEFORE_LOCK = 5;
const AUTH_LOCK_BASE_MS = 30 * 1000;
const AUTH_LOCK_MAX_MS = 15 * 60 * 1000;
// B-01 (2026-12-11): 従来の「全体で40回/10分の失敗で全員を60秒ロック」する
// グローバルカウンタは廃止した。ジャンクな失敗だけで正規ユーザーを締め出す
// DoS レバーになっていたため。置換として (a) アカウント別 (メールアドレスの
// SHA-256 をキー、送信元IPに依存しない) の失敗カウンタ＋漸進ロックを主制御とし、
// (b) エンドポイント別の上限 (300回/10分で当該エンドポイントのみ30秒停止) を
// 濫用の最終防壁として残す。IP別カウンタは従来どおり併用する。
const AUTH_EP_WINDOW_MS = 10 * 60 * 1000;
const AUTH_EP_FAIL_THRESHOLD = 300;
const AUTH_EP_LOCK_MS = 30 * 1000;
const authAttempts = new Map(); // `${endpoint}|${ip}` -> { fails, lockedUntil, lastFail }
const authAccountAttempts = new Map(); // `${endpoint}|acct|${sha256(email)}` -> { fails, lockedUntil, lastFail }
const authEndpointState = new Map(); // endpoint -> { fails: [ts], lockedUntil }
function clientIp(req) {
  // B-10: 転送ヘッダの信頼前提。本アプリへの外部到達経路は Cloudflare Tunnel →
  // クラスタ内 F5 Ingress のみであり、cf-connecting-ip は Cloudflare エッジが
  // 上書き設定する値なので最優先で使う。x-forwarded-for は Ingress が追記するが
  // クライアント申告の先行ホップが残り得るため、CF ヘッダが無い場合の
  // フォールバックに留める (残余リスク: CF を経由しない到達経路が将来できた
  // 場合に備え、フォールバックでは Ingress が追記する最終ホップを採用する
  // (先頭ホップはクライアント申告で詐称可能。link/blog と同一方式に統一)。
  const cf = String(req.headers['cf-connecting-ip'] || '').trim();
  if (cf) return cf;
  const xffHops = String(req.headers['x-forwarded-for'] || '').split(',').map((h) => h.trim()).filter(Boolean);
  const xff = xffHops[xffHops.length - 1] || '';
  if (xff) return xff;
  return String(req.socket && req.socket.remoteAddress || 'unknown');
}
function authLog(event, info) {
  try { console.log('[auth]', JSON.stringify({ event, ...info })); } catch {}
}
function authLockMs(fails) { return Math.min(AUTH_LOCK_MAX_MS, AUTH_LOCK_BASE_MS * 2 ** (fails - AUTH_MAX_FAILS_BEFORE_LOCK)); }
function authAccountKey(endpoint, email) { return endpoint + '|acct|' + crypto.createHash('sha256').update(String(email || '').trim().toLowerCase()).digest('hex'); }
// email を渡すとアカウント別ロックも判定する (B-01)。ログイン等は本文パース後に
// メール付きで再チェックすること。
function authCheck(req, endpoint, email) {
  const now = Date.now();
  const ep = authEndpointState.get(endpoint);
  if (ep && now < ep.lockedUntil) return { blocked: true, retryAfterSec: Math.ceil((ep.lockedUntil - now) / 1000) };
  const rec = authAttempts.get(endpoint + '|' + clientIp(req));
  if (rec && now < rec.lockedUntil) return { blocked: true, retryAfterSec: Math.ceil((rec.lockedUntil - now) / 1000) };
  if (email) {
    const arec = authAccountAttempts.get(authAccountKey(endpoint, email));
    if (arec && now < arec.lockedUntil) return { blocked: true, retryAfterSec: Math.ceil((arec.lockedUntil - now) / 1000) };
  }
  return { blocked: false };
}
// 失敗を記録し、応答前に入れるべき遅延msを返す
function authRegisterFailure(req, endpoint, email) {
  const now = Date.now();
  const ip = clientIp(req);
  const key = endpoint + '|' + ip;
  const rec = authAttempts.get(key) || { fails: 0, lockedUntil: 0, lastFail: 0 };
  rec.fails++; rec.lastFail = now;
  if (rec.fails >= AUTH_MAX_FAILS_BEFORE_LOCK) rec.lockedUntil = now + authLockMs(rec.fails);
  if (authAttempts.size > 10000) { const k = authAttempts.keys().next().value; authAttempts.delete(k); }
  authAttempts.set(key, rec);
  let acctFails = 0, acctLockedUntil = 0;
  if (email) {
    const akey = authAccountKey(endpoint, email);
    const arec = authAccountAttempts.get(akey) || { fails: 0, lockedUntil: 0, lastFail: 0 };
    arec.fails++; arec.lastFail = now;
    if (arec.fails >= AUTH_MAX_FAILS_BEFORE_LOCK) arec.lockedUntil = now + authLockMs(arec.fails);
    if (authAccountAttempts.size > 10000) { const k = authAccountAttempts.keys().next().value; authAccountAttempts.delete(k); }
    authAccountAttempts.set(akey, arec);
    acctFails = arec.fails; acctLockedUntil = arec.lockedUntil;
  }
  const ep = authEndpointState.get(endpoint) || { fails: [], lockedUntil: 0 };
  ep.fails = ep.fails.filter(t => now - t < AUTH_EP_WINDOW_MS);
  ep.fails.push(now);
  let epLocked = false;
  if (ep.fails.length >= AUTH_EP_FAIL_THRESHOLD && now >= ep.lockedUntil) { ep.lockedUntil = now + AUTH_EP_LOCK_MS; epLocked = true; }
  authEndpointState.set(endpoint, ep);
  authLog('auth_failure', { endpoint, ip, fails: rec.fails, lockedUntil: rec.lockedUntil ? new Date(rec.lockedUntil).toISOString() : null, acctFails, acctLockedUntil: acctLockedUntil ? new Date(acctLockedUntil).toISOString() : null, epLocked });
  return Math.min(2000, 100 * 2 ** Math.min(Math.max(rec.fails, acctFails), 5));
}
function authRegisterSuccess(req, endpoint, email) {
  authAttempts.delete(endpoint + '|' + clientIp(req));
  if (email) authAccountAttempts.delete(authAccountKey(endpoint, email));
  authLog('auth_success', { endpoint, ip: clientIp(req) });
}
const authDelay = ms => ms > 0 ? new Promise(r => setTimeout(r, ms)) : Promise.resolve();

// ---------- セキュリティヘッダ / Origin検証 (A13) ----------
const CSP_VALUE = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws: wss:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', CSP_VALUE);
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
}
// 状態変更リクエストの Origin / Sec-Fetch-Site 検証 (自オリジン以外を拒否)。
// Origin が無い非ブラウザ経路は SameSite Cookie と併せて許容する。
function originOk(req) {
  const sfs = String(req.headers['sec-fetch-site'] || '');
  if (sfs && sfs !== 'same-origin' && sfs !== 'same-site' && sfs !== 'none') return false;
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === String(req.headers.host || ''); } catch { return false; }
}

// ================= Phase 1 (B1/B2/B3/B6/B12/B19): 会員制・マルチテナント・DB化 =================
// - ユーザー/認証トークン/監査は PostgreSQL の正規テーブル、本棚データ (アカウント/作品/所持) は
// 所有者ID付きで books_app_state (jsonb) に保存し DB を正とする。PG 未設定/障害時は
// state.json + users.json へフォールバックする (ロールバック経路)。
// - PG クライアントは依存ゼロ方針のため PostgreSQL ワイヤプロトコルを net/crypto で最小実装。
// - メールは SMTP (暗黙TLS 465 / STARTTLS) を net/tls で最小実装。認証情報は env (k8s Secret) のみ。
const PG_CFG = { host: process.env.BOOKS_PG_HOST || '', port: Number(process.env.BOOKS_PG_PORT || 5432), user: process.env.BOOKS_PG_USER || 'books', db: process.env.BOOKS_PG_DB || 'books_db', password: process.env.BOOKS_PG_PASSWORD || ''};
const PUBLIC_URL = process.env.BOOKS_PUBLIC_URL || 'https://books.parumenn.com';
// B-08: 個人メールアドレスをソースに既定値として埋め込まない。未設定時は空文字にし、
// オーナーのブートストラップを行わない (fail closed)。値は k8s Secret books-secret の
// BOOKS_OWNER_EMAIL から注入する。
const OWNER_EMAIL = String(process.env.BOOKS_OWNER_EMAIL || '').toLowerCase();
const TERMS_VERSION = 'v1-2026-12-06';
let pgReady = false;
let OWNER_ID = null;
let activeOwnerId = null;

// ---------- PostgreSQL minimal client (simple query protocol, SCRAM-SHA-256 / md5 / cleartext) ----------
const pg = {
sock: null, waiters: [], msgQueue: [],
send(type, body) { const len = Buffer.alloc(4); len.writeInt32BE(body.length + 4); this.sock.write(Buffer.concat([Buffer.from(type), len, body]));},
sendRaw(buf) { this.sock.write(buf);},
deliver(msg) { const w = this.waiters.shift(); if (w) w.resolve(msg); else this.msgQueue.push(msg);},
next() { if (this.msgQueue.length) return Promise.resolve(this.msgQueue.shift()); return new Promise((resolve, reject) => this.waiters.push({ resolve, reject}));},
failAll(e) { const w = this.waiters.splice(0); for (const x of w) x.reject(e);},
};
function pgMsgBody(parts) { return Buffer.concat(parts);}
function pgCString(s) { return Buffer.concat([Buffer.from(String(s), 'utf8'), Buffer.from([0])]);}
function pgParseError(body) {
let msg = 'pg_error'; let off = 0;
while (off < body.length && body[off]!== 0) { const code = String.fromCharCode(body[off]); const end = body.indexOf(0, off + 1); const val = body.subarray(off + 1, end < 0? body.length: end).toString('utf8'); if (code === 'M') msg = val; off = (end < 0? body.length: end + 1);}
return new Error(msg);
}
async function pgConnect() {
if (pg.sock && pgReady) return;
if (pg.sock) { try { pg.sock.destroy();} catch {} pg.sock = null;}
await new Promise((resolve, reject) => {
const sock = net.connect(PG_CFG.port, PG_CFG.host);
pg.sock = sock;
let buf = Buffer.alloc(0);
const to = setTimeout(() => { try { sock.destroy();} catch {} reject(new Error('pg_connect_timeout'));}, 10000);
sock.on('data', d => {
buf = Buffer.concat([buf, d]);
while (buf.length >= 5) {
const len = buf.readInt32BE(1);
if (len < 4 || buf.length < 1 + len) break;
const type = String.fromCharCode(buf[0]);
const body = Buffer.from(buf.subarray(5, 1 + len));
buf = buf.subarray(1 + len);
pg.deliver({ type, body });
}
});
sock.on('error', e => { pgReady = false; pg.failAll(e); clearTimeout(to); reject(e);});
sock.on('close', () => { pgReady = false; pg.failAll(new Error('pg_closed'));});
sock.on('connect', async () => {
try {
const params = pgMsgBody([pgCString('user'), pgCString(PG_CFG.user), pgCString('database'), pgCString(PG_CFG.db), Buffer.from([0])]);
const head = Buffer.alloc(8); head.writeInt32BE(params.length + 8, 0); head.writeInt32BE(196608, 4);
pg.sendRaw(Buffer.concat([head, params]));
let scram = null;
for (;;) {
const m = await pg.next();
if (m.type === 'E') throw pgParseError(m.body);
if (m.type === 'Z') break;
if (m.type === 'R') {
const code = m.body.readInt32BE(0);
if (code === 0) continue;
if (code === 3) { pg.send('p', pgCString(PG_CFG.password)); continue;}
if (code === 5) {
const salt = m.body.subarray(4, 8);
const stage1 = crypto.createHash('md5').update(PG_CFG.password + PG_CFG.user).digest('hex');
const stage2 = crypto.createHash('md5').update(Buffer.concat([Buffer.from(stage1), salt])).digest('hex');
pg.send('p', pgCString('md5' + stage2)); continue;
}
if (code === 10) {
const nonce = crypto.randomBytes(18).toString('base64');
const uname = PG_CFG.user.replace(/=/g, '=3D').replace(/,/g, '=2C');
              scram = { nonce, bare: 'n=' + uname + ',r=' + nonce };
const mech = pgCString('SCRAM-SHA-256');
const first = Buffer.from('n,,' + scram.bare, 'utf8');
const lenb = Buffer.alloc(4); lenb.writeInt32BE(first.length);
pg.send('p', pgMsgBody([mech, lenb, first])); continue;
}
if (code === 11 && scram) {
const sf = m.body.subarray(4).toString('utf8');
const parts = {}; for (const kv of sf.split(',')) { const i = kv.indexOf('='); parts[kv.slice(0, i)] = kv.slice(i + 1);}
const salt = Buffer.from(parts.s, 'base64'); const iter = Number(parts.i);
const salted = crypto.pbkdf2Sync(PG_CFG.password, salt, iter, 32, 'sha256');
const clientKey = crypto.createHmac('sha256', salted).update('Client Key').digest();
const storedKey = crypto.createHash('sha256').update(clientKey).digest();
const finalNoProof = 'c=biws,r=' + parts.r;
const authMsg = scram.bare + ',' + sf + ',' + finalNoProof;
const sig = crypto.createHmac('sha256', storedKey).update(authMsg).digest();
const proof = Buffer.alloc(32); for (let i = 0; i < 32; i++) proof[i] = clientKey[i] ^ sig[i];
scram.serverSig = crypto.createHmac('sha256', salted).update('Server Key').digest();
scram.expected = crypto.createHmac('sha256', scram.serverSig).update(authMsg).digest('base64');
pg.send('p', Buffer.from(finalNoProof + ',p=' + proof.toString('base64'), 'utf8')); continue;
}
if (code === 12 && scram) {
const v = /(?:^|,)v=([^,]+)/.exec(m.body.subarray(4).toString('utf8'));
if (!v || v[1]!== scram.expected) throw new Error('scram_server_signature_mismatch');
continue;
}
throw new Error('pg_auth_unsupported_' + code);
}
}
pgReady = true; clearTimeout(to); resolve();
} catch (e) { clearTimeout(to); reject(e);}
});
});
}
let pgQueue = Promise.resolve();
function dbQuery(sql) {
const run = async () => {
await pgConnect();
pg.send('Q', pgCString(sql));
let cols = null; const rows = []; let err = null;
for (;;) {
const m = await pg.next();
if (m.type === 'Z') break;
if (m.type === 'E') { err = pgParseError(m.body); continue;}
if (m.type === 'T') {
cols = []; let off = 0; const n = m.body.readInt16BE(off); off += 2;
for (let i = 0; i < n; i++) { const end = m.body.indexOf(0, off); cols.push(m.body.subarray(off, end).toString('utf8')); off = end + 1 + 18;}
continue;
}
if (m.type === 'D' && cols) {
let off = 0; const n = m.body.readInt16BE(off); off += 2; const row = {};
for (let i = 0; i < n; i++) { const len = m.body.readInt32BE(off); off += 4; row[cols[i]] = len < 0? null: m.body.subarray(off, off + len).toString('utf8'); if (len > 0) off += len;}
rows.push(row); continue;
}
}
if (err) throw err;
return rows;
};
const p = pgQueue.then(run, run);
pgQueue = p.catch(() => {});
return p;
}
const lit = v => v === null || v === undefined? 'NULL': typeof v === 'number'? String(v): typeof v === 'boolean'? (v? 'TRUE': 'FALSE'): "'" + String(v).replace(/'/g, "''") + "'";
const litJ = v => lit(JSON.stringify(v)) + '::jsonb';

// ---------- user / token / audit store (PG優先、ファイルフォールバック) ----------
const USERS_FILE = path.join(DATA_DIR, 'users.json');
function fileStoreLoad() { try { const s = JSON.parse(fs.readFileSync(USERS_FILE, 'utf8')); return { users: s.users || [], tokens: s.tokens || []};} catch { return { users: [], tokens: []};}}
function fileStoreSave(s) { const tmp = USERS_FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(s)); fs.renameSync(tmp, USERS_FILE);}
async function userByEmail(email) {
email = String(email || '').toLowerCase();
if (pgReady) { const r = await dbQuery(`SELECT * FROM books_users WHERE email=${lit(email)}`); return r[0] || null;}
return fileStoreLoad().users.find(u => u.email === email) || null;
}
async function userById(id) {
if (pgReady) { const r = await dbQuery(`SELECT * FROM books_users WHERE id=${lit(id)}`); return r[0] || null;}
return fileStoreLoad().users.find(u => u.id === id) || null;
}
async function userCreate(u) {
if (pgReady) { await dbQuery(`INSERT INTO books_users(id,email,password_hash,role,email_verified_at,terms_version,terms_agreed_at) VALUES(${lit(u.id)},${lit(u.email)},${lit(u.password_hash)},${lit(u.role)},${u.email_verified_at? lit(u.email_verified_at): 'NULL'},${lit(u.terms_version)},${u.terms_agreed_at? lit(u.terms_agreed_at): 'NULL'})`); return;}
const s = fileStoreLoad(); s.users.push(u); fileStoreSave(s);
}
async function userUpdate(id, fields) {
const sets = Object.entries(fields).map(([k, v]) => `${k}=${v === null? 'NULL': lit(v)}`).join(',');
if (!sets) return;
if (pgReady) { await dbQuery(`UPDATE books_users SET ${sets} WHERE id=${lit(id)}`); return;}
const s = fileStoreLoad(); const u = s.users.find(x => x.id === id); if (u) { Object.assign(u, fields); fileStoreSave(s);}
}
async function userDelete(id) {
if (pgReady) { await dbQuery(`DELETE FROM books_users WHERE id=${lit(id)}`); return;}
const s = fileStoreLoad(); s.users = s.users.filter(x => x.id!== id); s.tokens = s.tokens.filter(t => t.user_id!== id); fileStoreSave(s);
}
async function tokenCreate(userId, kind, tokenHashHex, expiresMs) {
if (pgReady) { await dbQuery(`INSERT INTO books_auth_tokens(token_hash,user_id,kind,expires_at) VALUES(${lit(tokenHashHex)},${lit(userId)},${lit(kind)},to_timestamp(${Math.floor(expiresMs / 1000)}))`); return;}
const s = fileStoreLoad(); s.tokens.push({ token_hash: tokenHashHex, user_id: userId, kind, expires_at: new Date(expiresMs).toISOString(), used_at: null}); fileStoreSave(s);
}
async function tokenConsume(tokenHashHex, kind) {
if (pgReady) {
const r = await dbQuery(`SELECT * FROM books_auth_tokens WHERE token_hash=${lit(tokenHashHex)} AND kind=${lit(kind)}`);
const t = r[0]; if (!t || t.used_at || new Date(t.expires_at).getTime() < Date.now()) return null;
await dbQuery(`UPDATE books_auth_tokens SET used_at=now() WHERE token_hash=${lit(tokenHashHex)}`);
return t;
}
const s = fileStoreLoad(); const t = s.tokens.find(x => x.token_hash === tokenHashHex && x.kind === kind);
if (!t || t.used_at || new Date(t.expires_at).getTime() < Date.now()) return null;
t.used_at = new Date().toISOString(); fileStoreSave(s); return t;
}
async function tokenDeleteForUser(userId, kind) {
if (pgReady) { await dbQuery(`DELETE FROM books_auth_tokens WHERE user_id=${lit(userId)}${kind? ` AND kind=${lit(kind)}`: ''}`); return;}
const s = fileStoreLoad(); s.tokens = s.tokens.filter(t =>!(t.user_id === userId && (!kind || t.kind === kind))); fileStoreSave(s);
}
async function userListAll() {
if (pgReady) return dbQuery('SELECT * FROM books_users ORDER BY created_at');
return fileStoreLoad().users;
}
async function auditRecent(limit) {
if (pgReady) return dbQuery('SELECT user_id,event,detail,created_at FROM books_audit ORDER BY id DESC LIMIT ' + Math.min(200, Math.max(1, Number(limit) || 50)));
return [];
}
// アクセス記録 (B17 管理者コンソール): 生IPは保存せず、国コード (Cloudflare の
// CF-IPCountry ヘッダ由来) とパス・ステータス・ユーザーIDだけを残す。30日で自動削除。
const accessEventsMem = []; // PG不可用時のフォールバック (直近500件)
async function accessRecord(userId, country, pathName, status) {
  try {
    if (pgReady) {
      await dbQuery(`INSERT INTO books_access_events(user_id,country,path,status) VALUES(${userId ? lit(userId) : 'NULL'},${lit(country || 'unknown')},${lit(String(pathName).slice(0, 200))},${Number(status) || 0})`);
      if (Math.random() < 0.01) dbQuery(`DELETE FROM books_access_events WHERE created_at < now() - interval '30 days'`).catch(() => {});
      return;
    }
    accessEventsMem.push({ user_id: userId || null, country: country || 'unknown', path: String(pathName).slice(0, 200), status: Number(status) || 0, created_at: new Date().toISOString() });
    if (accessEventsMem.length > 500) accessEventsMem.splice(0, accessEventsMem.length - 500);
  } catch {}
}
async function accessRecent(limit) {
  const n = Math.min(200, Math.max(1, Number(limit) || 50));
  if (pgReady) return dbQuery('SELECT user_id,country,path,status,created_at FROM books_access_events ORDER BY id DESC LIMIT ' + n);
  return accessEventsMem.slice(-n).reverse();
}
async function accessCountries() {
  if (pgReady) return dbQuery(`SELECT country, count(*) AS count FROM books_access_events WHERE created_at > now() - interval '30 days' GROUP BY country ORDER BY count DESC`);
  const m = {}; for (const e of accessEventsMem) m[e.country] = (m[e.country] || 0) + 1;
  return Object.entries(m).map(([country, count]) => ({ country, count: String(count) })).sort((a, b) => Number(b.count) - Number(a.count));
}
async function registrationsSeries() {
  if (pgReady) return dbQuery(`SELECT to_char(created_at AT TIME ZONE 'Asia/Tokyo', 'YYYY-MM-DD') AS day, count(*) AS count FROM books_users WHERE created_at > now() - interval '30 days' GROUP BY day ORDER BY day`);
  return [];
}
async function audit(userId, event, detail) {
try {
if (pgReady) { await dbQuery(`INSERT INTO books_audit(user_id,event,detail) VALUES(${userId? lit(userId): 'NULL'},${lit(event)},${detail? litJ(detail): 'NULL'})`); return;}
fs.appendFileSync(path.join(DATA_DIR, 'audit.log'), JSON.stringify({ ts: new Date().toISOString(), userId, event, detail: detail || null}) + '\n');
} catch (e) { console.error('[audit] failed', e.message);}
}

// ---------- state persistence to DB ----------
let dbSaveTimer = null;
function scheduleDbSave() {
if (!pgReady) return;
clearTimeout(dbSaveTimer);
dbSaveTimer = setTimeout(() => {
const payload = JSON.stringify({ accounts: state.accounts, works: state.works, platforms: state.platforms, sessions: state.sessions, passkeys: state.passkeys, totp: state.totp, vault: state.vault, notices: state.notices || [] });
dbQuery(`INSERT INTO books_app_state(id,payload,updated_at) VALUES(1,${lit(payload)}::jsonb,now()) ON CONFLICT(id) DO UPDATE SET payload=EXCLUDED.payload, updated_at=now()`)
.catch(e => console.error('[db] state save failed:', e.message));
}, 300);
}

// ---------- SMTP mailer (依存ゼロ: net/tls) ----------
function smtpSession(sock) {
  const st = { buf: '', waiters: [] };
  const pump = () => {
    const lines = st.buf.split('\r\n');
    for (let i = 0; i < lines.length - 1; i++) {
      if (/^\d{3} /.test(lines[i])) {
        const resp = lines.slice(0, i + 1).join('\n');
        st.buf = lines.slice(i + 1).join('\r\n');
        const w = st.waiters.shift();
        if (w) { w(resp); return; }
      }
    }
  };
  sock.on('data', d => { st.buf += d.toString('utf8'); pump(); });
  st.read = () => new Promise(res => { st.waiters.push(res); pump(); });
  return st;
}
async function sendMail(to, subject, text, extraHeaders) {
  const host = process.env.BOOKS_SMTP_HOST || ''; const port = Number(process.env.BOOKS_SMTP_PORT || 0);
  const user = process.env.BOOKS_SMTP_USER || ''; const pass = process.env.BOOKS_SMTP_PASS || '';
  const from = process.env.BOOKS_MAIL_FROM || user;
  if (!host || !port || !from) return { ok: false, error: 'mail_not_configured' };
  let sock;
  try {
    sock = port === 465
      ? tls.connect({ host, port, servername: host })
      : net.connect({ host, port });
    let st = smtpSession(sock);
    await new Promise((res, rej) => { sock.once(port === 465 ? 'secureConnect' : 'connect', res); sock.once('error', rej); sock.setTimeout(20000, () => rej(new Error('smtp_timeout'))); });
    const expect = async want => { const line = await st.read(); if (!line.startsWith(want)) throw new Error('smtp_unexpected: ' + line.slice(0, 80)); return line; };
    const cmd = async (c, want) => { sock.write(c + '\r\n'); return expect(want); };
    await expect('220');
    let ehlo = await cmd('EHLO books.parumenn.com', '250');
    if (port !== 465 && /STARTTLS/.test(ehlo)) {
      await cmd('STARTTLS', '220');
      sock = tls.connect({ socket: sock, servername: host });
      st = smtpSession(sock);
      await new Promise((res, rej) => { sock.once('secureConnect', res); sock.once('error', rej); });
      ehlo = await cmd('EHLO books.parumenn.com', '250');
    }
    if (user && pass) await cmd('AUTH PLAIN ' + Buffer.from('\0' + user + '\0' + pass).toString('base64'), '235');
    await cmd('MAIL FROM:<' + from + '>', '250');
    await cmd('RCPT TO:<' + to + '>', '250');
    await cmd('DATA', '354');
    const headers = ['From: ' + from, 'To: ' + to, 'Subject: =?UTF-8?B?' + Buffer.from(subject, 'utf8').toString('base64') + '?=', 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8'];
    if (extraHeaders) for (const [k, v] of Object.entries(extraHeaders)) headers.push(k + ': ' + String(v).replace(/[\r\n]/g, ' '));
    headers.push('', '');
    const body = String(text).replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..');
    sock.write(headers.join('\r\n') + body + '\r\n.\r\n');
    await expect('250');
    try { sock.write('QUIT\r\n'); } catch {}
    sock.end();
    return { ok: true };
  } catch (e) {
    try { if (sock) sock.destroy(); } catch {}
    console.error('[mail] send failed:', e.message);
    return { ok: false, error: 'mail_send_failed' };
  }
}
async function sendAuthMail(user, kind) {
const token = crypto.randomBytes(32).toString('base64url');
const ttl = kind === 'verify'? 24 * 3600 * 1000: 3600 * 1000;
await tokenDeleteForUser(user.id, kind);
await tokenCreate(user.id, kind, tokenHash(token), Date.now() + ttl);
const pathQ = kind === 'verify'? '/auth-api/verify?token=' + token: '/?mode=reset&token=' + token;
const mailLang = langOfUser(user.id);
const subj = msgFor(mailLang, kind === 'verify' ? 'mail.verifySubject' : 'mail.resetSubject');
const bodyText = msgFor(mailLang, kind === 'verify' ? 'mail.verifyBody' : 'mail.resetBody', { url: PUBLIC_URL + pathQ });
return sendMail(user.email, subj, bodyText);
}

// ---------- series grouping (B23: スキーマとマージ規則を Phase 1 で確定) ----------
// 自動判定: 巻数表記を除いた正規化タイトル+著者をキーにする。確信度が低いもの (裸の末尾数字のみ等)
// はまとめない方針 (誤グループは漏れより悪い)。PF側シリーズ名 (work.series) がある場合はそれを優先。
// 手動修正は work.seriesMap[userId] = { key, name, detached } に保持し、同期・インポートの
// upsertBook は seriesMap / visMap を一切上書きしない (マージ規則で手動上書きを保護する)。
function seriesAuto(work) {
  const rawTitle = String(work.title || '');
  let base = rawTitle, volume = null, confidence = 0;
  const pats = [
    { re: /第\s*(\d+)\s*[巻話]/, conf: 3 },
    { re: /[(（]\s*(\d+)\s*[)）]/, conf: 3 },
    { re: /\s(\d+)\s*巻/, conf: 3 },
    { re: /[\s　]+(\d+)\s*$/, conf: 1 },
  ];
  for (const p of pats) {
    const m = p.re.exec(rawTitle);
    if (m) { volume = Number(m[1]); confidence = p.conf; base = rawTitle.replace(p.re, ''); break; }
  }
  if (volume === null) {
    const m = /[上中下]\s*巻?\s*$/.exec(rawTitle);
    if (m) { volume = m[0].includes('上') ? 1 : m[0].includes('中') ? 2 : 3; confidence = 2; base = rawTitle.replace(m[0], ''); }
  }
  const baseNorm = norm(base), authorNorm = norm(work.author || '');
  const pfSeries = String(work.series || '').trim();
  if (pfSeries) return { key: 'pf:' + norm(pfSeries) + '|' + authorNorm, name: pfSeries, volume, confidence: 3, source: 'platform' };
  if (volume === null || !baseNorm || !authorNorm || confidence < 2) return { key: null, name: null, volume, confidence, source: 'none' };
  return { key: 'auto:' + baseNorm + '|' + authorNorm, name: base.trim(), volume, confidence, source: 'auto' };
}
function seriesFor(work, uid) {
  const manual = work.seriesMap && uid ? work.seriesMap[uid] : null;
  if (manual && manual.detached) return { key: null, name: null, volume: null, source: 'manual_detached' };
  const auto = seriesAuto(work);
  if (manual && (manual.key || manual.name)) return { key: manual.key || auto.key, name: manual.name || auto.name, volume: auto.volume, source: 'manual' };
  return auto;
}

// ---------- tenancy helpers ----------
function ownsWork(w, uid) {
if (!uid ||!w) return false;
if (w.ownerId === uid) return true;
return (w.holdings || []).some(h => { const a = state.accounts.find(x => x.id === h.accountId); return a && a.ownerId === uid;});
}
function visFor(w, uid) {
if (w.visMap && w.visMap[uid]) return w.visMap[uid];
if (uid && w.ownerId === uid) return visOf(w);
return 'visible';
}
function curUserId(req) { const s = getSession(req); return s && s.session? (s.session.userId || null): null;}
async function curUser(req) { const id = curUserId(req); return id? userById(id): null;}
function ownAccount(req, id) {
const uid = curUserId(req);
const acc = state.accounts.find(a => a.id === id);
return acc && uid && acc.ownerId === uid? acc: null;
}
function revokeUserSessions(userId, exceptHash) {
for (const [h, s] of Object.entries(state.sessions)) if (s.userId === userId && h!== exceptHash) delete state.sessions[h];
saveNow();
}

// ---------- Phase 1 init: schema, migration, owner bootstrap ----------
async function initPhase1() {
if (PG_CFG.host && PG_CFG.password && process.env.BOOKS_DB_DISABLED!== '1') {
try {
await dbQuery('CREATE TABLE IF NOT EXISTS books_users(id text PRIMARY KEY, email text UNIQUE NOT NULL, password_hash text NOT NULL, role text NOT NULL DEFAULT \'member\', email_verified_at timestamptz, terms_version text, terms_agreed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now())');
await dbQuery('CREATE TABLE IF NOT EXISTS books_auth_tokens(token_hash text PRIMARY KEY, user_id text NOT NULL, kind text NOT NULL, expires_at timestamptz NOT NULL, used_at timestamptz, created_at timestamptz NOT NULL DEFAULT now())');
await dbQuery('CREATE TABLE IF NOT EXISTS books_audit(id bigserial PRIMARY KEY, user_id text, event text NOT NULL, detail jsonb, created_at timestamptz NOT NULL DEFAULT now())');
await dbQuery('CREATE TABLE IF NOT EXISTS books_app_state(id int PRIMARY KEY, payload jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())');
await dbQuery('CREATE TABLE IF NOT EXISTS books_access_events(id bigserial PRIMARY KEY, user_id text, country text, path text, status int, created_at timestamptz NOT NULL DEFAULT now())');
await dbQuery('CREATE INDEX IF NOT EXISTS books_access_events_created_idx ON books_access_events(created_at)');
const rows = await dbQuery('SELECT payload FROM books_app_state WHERE id=1');
if (rows.length && rows[0].payload) {
const p = typeof rows[0].payload === 'string'? JSON.parse(rows[0].payload): rows[0].payload;
if (Array.isArray(p.accounts) && Array.isArray(p.works)) {
state.accounts = p.accounts; state.works = p.works; state.platforms = p.platforms || {}; state.sessions = p.sessions || {}; state.passkeys = p.passkeys || []; state.totp = p.totp || {}; state.vault = p.vault || { users: {} }; state.notices = p.notices || [];
console.log('[db] state loaded from PostgreSQL:', state.works.length, 'works,', state.accounts.length, 'accounts');
}
} else {
console.log('[db] migrating state.json into PostgreSQL:', state.works.length, 'works,', state.accounts.length, 'accounts');
}
} catch (e) {
pgReady = false;
console.error('[db] PostgreSQL unavailable, falling back to file storage:', e.message);
}
} else {
console.log('[db] PostgreSQL not configured, file storage mode');
}
// owner bootstrap (既存の管理パスワードハッシュを引き継ぐ)
let owner = OWNER_EMAIL ? await userByEmail(OWNER_EMAIL).catch(() => null) : null;
if (!owner && OWNER_EMAIL && PASSWORD_HASH) {
owner = { id: newId('u'), email: OWNER_EMAIL, password_hash: PASSWORD_HASH, role: 'owner', email_verified_at: new Date().toISOString(), terms_version: TERMS_VERSION, terms_agreed_at: new Date().toISOString()};
await userCreate(owner);
await audit(owner.id, 'owner_bootstrapped', null);
console.log('[db] owner account created');
}
if (owner) {
OWNER_ID = owner.id;
for (const a of state.accounts) if (!a.ownerId) a.ownerId = OWNER_ID;
for (const w of state.works) {
if (!w.ownerId) w.ownerId = OWNER_ID;
if (!w.visMap) w.visMap = {};
const v = visOf(w);
if (v!== 'visible' &&!w.visMap[OWNER_ID]) w.visMap[OWNER_ID] = v;
}
for (const s of Object.values(state.sessions)) if (!s.userId) s.userId = OWNER_ID;
saveNow();
}
try { migrateVault(); } catch (e) { console.error('[vault] migration failed:', e.message); }
if (pgReady) scheduleDbSave();
}

// ================= Phase 2 (B4/B5/B8/B16/B17/A8): MFA・セッション管理・レート制限・監査・運営者 =================
// ユーザー向け文言 (Phase 2 追加分) はここに集約する。多言語化 (B26) の際は
// この MSG と、フロント側の T オブジェクトをカタログ化すればよい。
const MSG = new Proxy({}, { get: (_, k) => (typeof k === 'string' ? msgFor(currentLang(), 'msg.' + k) : undefined) });
const RP_ID = (() => { try { return new URL(PUBLIC_URL).hostname; } catch { return 'books.parumenn.com'; } })();
const b64u = buf => Buffer.from(buf).toString('base64url');
const b64uDec = s => Buffer.from(String(s || ''), 'base64url');
// --- minimal CBOR decoder (WebAuthn attestation/COSE 用) ---
function cborDecode(buf, off = 0) {
  const ib = buf[off]; const major = ib >> 5; let ai = ib & 31; let pos = off + 1;
  const readLen = () => { if (ai < 24) return ai; if (ai === 24) { const v = buf[pos]; pos += 1; return v; } if (ai === 25) { const v = buf.readUInt16BE(pos); pos += 2; return v; } if (ai === 26) { const v = buf.readUInt32BE(pos); pos += 4; return v; } if (ai === 27) { const v = Number(buf.readBigUInt64BE(pos)); pos += 8; return v; } throw new Error('cbor_len'); };
  const len = (major === 7) ? 0 : readLen();
  if (major === 0) return { v: len, next: pos };
  if (major === 1) return { v: -1 - len, next: pos };
  if (major === 2) { const v = buf.subarray(pos, pos + len); return { v, next: pos + len }; }
  if (major === 3) { const v = buf.subarray(pos, pos + len).toString('utf8'); return { v, next: pos + len }; }
  if (major === 4) { const arr = []; let p = pos; for (let i = 0; i < len; i++) { const r = cborDecode(buf, p); arr.push(r.v); p = r.next; } return { v: arr, next: p }; }
  if (major === 5) { const m = new Map(); let p = pos; for (let i = 0; i < len; i++) { const k = cborDecode(buf, p); const val = cborDecode(buf, k.next); m.set(k.v, val.v); p = val.next; } return { v: m, next: p }; }
  if (major === 6) { const inner = cborDecode(buf, pos); return { v: inner.v, next: inner.next }; }
  if (ai === 20) return { v: false, next: pos }; if (ai === 21) return { v: true, next: pos }; if (ai === 22) return { v: null, next: pos };
  if (ai === 25) { return { v: len, next: pos }; }
  return { v: undefined, next: pos };
}
function coseEcKeyToSpki(cose) {
  const x = cose.get(-2), y = cose.get(-3);
  if (!Buffer.isBuffer(x) || !Buffer.isBuffer(y) || x.length !== 32 || y.length !== 32) return null;
  const prefix = Buffer.from('3059301306072a8648ce3d020106082a8648ce3d030107034200', 'hex');
  return crypto.createPublicKey({ key: Buffer.concat([prefix, Buffer.from([4]), x, y]), format: 'der', type: 'spki' });
}
function parseAuthData(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 37) return null;
  const rpIdHash = buf.subarray(0, 32); const flags = buf[32]; const signCount = buf.readUInt32BE(33);
  let off = 37; let attested = null;
  if (flags & 0x40) {
    const aaguid = buf.subarray(off, off + 16); off += 16;
    const credLen = buf.readUInt16BE(off); off += 2;
    const credId = buf.subarray(off, off + credLen); off += credLen;
    const cose = cborDecode(buf, off); off = cose.next;
    attested = { aaguid, credId, coseKey: cose.v };
  }
  return { rpIdHash, flags, signCount, attested, userPresent: !!(flags & 1), userVerified: !!(flags & 4) };
}
const rpHashOk = authData => crypto.timingSafeEqual(authData.rpIdHash, crypto.createHash('sha256').update(RP_ID).digest());
const waChallenges = new Map(); // challenge -> { userId, kind, expires }
function waChallenge(userId, kind) {
  const c = b64u(crypto.randomBytes(32));
  waChallenges.set(c, { userId: userId || null, kind, expires: Date.now() + 5 * 60 * 1000 });
  return c;
}
function waConsumeChallenge(c, kind, userId) {
  const rec = waChallenges.get(String(c || ''));
  if (!rec) return false;
  waChallenges.delete(String(c || ''));
  return rec.kind === kind && Date.now() < rec.expires && (userId == null || rec.userId === userId);
}
// --- TOTP (RFC 6238, HMAC-SHA1) ---
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32Encode(buf) { let bits = 0, val = 0, out = ''; for (const b of buf) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } } if (bits > 0) out += B32[(val << (5 - bits)) & 31]; return out; }
function base32Decode(str) { const clean = String(str || '').toUpperCase().replace(/[^A-Z2-7]/g, ''); let bits = 0, val = 0; const out = []; for (const ch of clean) { val = (val << 5) | B32.indexOf(ch); bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(out); }
function totpAt(secretBuf, counter) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', secretBuf).update(msg).digest();
  const o = h[h.length - 1] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1000000)).padStart(6, '0');
}
function totpVerify(secretB32, code) {
  const secret = base32Decode(secretB32); const c = Math.floor(Date.now() / 30000);
  const given = String(code || '').replace(/\s/g, '');
  for (const d of [-1, 0, 1]) if (crypto.timingSafeEqual(Buffer.from(totpAt(secret, c + d)), Buffer.from(given.padStart(6, '0')))) return true;
  return false;
}
const totpOf = uid => (state.totp && state.totp[uid]) || null;
const totpEnabled = uid => { const t = totpOf(uid); return !!(t && t.enabled); };
// --- MFA pending (パスワード通過後、TOTP/回復コード待ち) ---
const mfaPending = new Map(); // token -> { userId, expires }
function issueSessionFor(req, res, user) {
  const { token, expires } = createSession(user.id, { ua: req.headers['user-agent'], ip: clientIp(req), country: String(req.headers['cf-ipcountry'] || '') });
  setSessionCookie(res, token, expires);
  return { token, expires };
}
// --- generic rate limiting (B16) ---
const rateBuckets = new Map(); // key -> { count, resetAt }
function rateHit(key, max, windowMs) {
  const now = Date.now();
  let b = rateBuckets.get(key);
  if (!b || now > b.resetAt) { b = { count: 0, resetAt: now + windowMs }; rateBuckets.set(key, b); }
  b.count++;
  if (rateBuckets.size > 20000) { const k = rateBuckets.keys().next().value; rateBuckets.delete(k); }
  return b.count > max;
}
// 同期 DoS ブロック (B9/B16): ユーザー単位で短時間の大量同期を検知し一時ブロック
const syncAttempts = new Map(); // userId -> [ts]
const syncBlockedUntil = new Map(); // userId -> ts
function syncAttemptRecord(uid) {
  if (!uid) return;
  const now = Date.now();
  const list = (syncAttempts.get(uid) || []).filter(t => now - t < 10 * 60 * 1000);
  list.push(now); syncAttempts.set(uid, list);
  if (list.length > 15) syncBlockedUntil.set(uid, now + 30 * 60 * 1000);
}
function syncBlockCheck(uid) {
  if (!uid) return false;
  const until = syncBlockedUntil.get(uid) || 0;
  return Date.now() < until;
}
// 中継で到達できる範囲 (A8): PF 本体 + 主要 SSO のホストのみを「想定範囲」とし、
// 範囲外ホストへの遷移は監査ログに残す (連携フロー自体は壊さない)。
const ILOGIN_KNOWN_HOSTS = ['sony.jp', 'google.com', 'google.co.jp', 'yahoo.co.jp', 'yahoo.com', 'apple.com', 'line.me', 'x.com', 'twitter.com', 'microsoft.com', 'live.com', 'rakuten.co.jp', 'amazon.co.jp', 'unext.jp', 'bookwalker.jp', 'dmm.com', 'honto.jp', 'piccoma.com', 'kakao.com', 'facebook.com'];
function iloginHostInScope(url, cfg) {
  try {
    const h = new URL(url).hostname;
    if (h === cfg.cookieDomainSuffix || h.endsWith('.' + cfg.cookieDomainSuffix)) return true;
    return ILOGIN_KNOWN_HOSTS.some(d => h === d || h.endsWith('.' + d));
  } catch { return false; }
}


// ================= Phase 3 (B9/B10/B18/A8): 定期自動同期・要対応の保持と通知・お知らせ =================
// --- 要対応 (attention) の保持 (B10) ---
// 認証切れ・2FA要求・CAPTCHA・SMS認証・対話型ログイン必須など「利用者の対応なしには
// 直らない」同期失敗は、アカウントに attention として理由ごと保持する。自動同期は
// attention が残るアカウントを対象から外すため、直らない失敗を毎日繰り返さない。
// 同期成功 (finishLibrarySync / finishKindleSync / ブラウザログイン完了) と認証情報の
// 更新・解除で attention は解除される。
const ATTENTION_ERRORS = ['browser_login_required', 'sms_required', 'captcha_required', 'rakuten_challenger_required', 'apple_library_not_available', 'google_login_not_supported', 'signin_blocked_e99999'];
function attentionWorthy(status, error) {
  if (status === 'auth_error' || status === 'twofa_pending') return true;
  return ATTENTION_ERRORS.includes(error);
}
function noteAttention(acc, status, error, message) {
  if (!acc || !attentionWorthy(status, error)) return;
  const prev = acc.attention;
  if (!prev || prev.error !== error) {
    acc.attention = { error, message: String(message || '').slice(0, 300), since: new Date().toISOString(), mailedAt: null };
  }
  // 通知メールは自動同期で発生した要対応だけに送る (手動同期の失敗は画面で見ているため)。
  // 同じ理由では7日間は再送しない (連日送信の抑制)。
  if (acc._syncSource === 'auto' && acc.attention) {
    const att = acc.attention;
    const mailedAt = att.mailedAt ? Date.parse(att.mailedAt) : 0;
    if (Date.now() - mailedAt > 7 * 24 * 3600 * 1000) {
      sendAttentionMail(acc, att).then(r => {
        if (r && r.ok && acc.attention === att) { att.mailedAt = new Date().toISOString(); saveNow(); }
      }).catch(() => {});
    }
  }
}
function clearAttention(acc) { if (acc && acc.attention) acc.attention = null; }
async function sendAttentionMail(acc, att) {
  const user = await userById(acc.ownerId).catch(() => null);
  if (!user || !user.email) return { ok: false };
  const body = msgFor(langOfUser(user.id), 'mail.attentionBody', { platform: acc.platform, label: acc.label || '', message: att.message || att.error || '', url: PUBLIC_URL });
  return sendMail(user.email, MSG.attentionMailSubject, body);
}

// --- 定期自動同期 (B9: 1日1回 + 手動併用) ---
// スケジューラはアプリ内タイマー (60秒間隔) で回す。replicas=1 の現行構成では
// CronJob 化するよりアプリ内が自然で、同期の排他・上限 (Phase 2) をそのまま使える。
// 実行時刻はアカウントIDのハッシュで JST 02:00-05:00 の枠内に分散させる (ジッタ)。
// 手動同期が直近20時間以内にあればその日の自動同期は見送る (二重実行の回避)。
// 検証・運用向けに POST /api/admin/autosync (owner専用) で即時実行できる。
const AUTO_TICK_MS = 60 * 1000;
const AUTO_WINDOW_START_MIN = 2 * 60;
const AUTO_WINDOW_END_MIN = 5 * 60;
const CONTACT_TO = String(process.env.BOOKS_CONTACT_TO || '').trim();
function jstParts(d) {
  const parts = {};
  for (const p of new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d)) parts[p.type] = p.value;
  return parts;
}
function jstDateStr(d) { const p = jstParts(d); return p.year + '-' + p.month + '-' + p.day; }
function autoSlotMinute(accountId) {
  let h = 0; const s = String(accountId);
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return AUTO_WINDOW_START_MIN + (h % (AUTO_WINDOW_END_MIN - AUTO_WINDOW_START_MIN));
}
function autoSlotDate(accountId, dateStr) {
  const [y, m, dd] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, dd, 0, autoSlotMinute(accountId), 0) - 9 * 3600 * 1000);
}
function autoNextAt(acc) {
  const now = new Date();
  const today = jstDateStr(now);
  const attempted = !!(acc.auto && acc.auto.lastAttemptDate === today);
  let cand = autoSlotDate(acc.id, today);
  if (attempted || cand.getTime() <= now.getTime()) cand = autoSlotDate(acc.id, jstDateStr(new Date(now.getTime() + 24 * 3600 * 1000)));
  return cand.toISOString();
}
function autoEligible(acc) {
  return !!acc && !!(acc.credentialEnc || acc.sessionEnc) && acc.connection_status !== 'not_linked' && !acc.attention && !!SYNC_HANDLERS[acc.platform];
}
function autoDue(acc, now) {
  if (!autoEligible(acc)) return false;
  if (acc.auto && acc.auto.lastAttemptDate === jstDateStr(now)) return false;
  if (autoSlotDate(acc.id, jstDateStr(now)).getTime() > now.getTime()) return false;
  if (acc.last_sync_at && now.getTime() - Date.parse(acc.last_sync_at) < 20 * 3600 * 1000) return false;
  return true;
}
async function runAutoSyncFor(acc, force) {
  if (!acc) return { ran: false, reason: 'no_account' };
  if (!force && !autoDue(acc, new Date())) return { ran: false, reason: 'not_due' };
  if (!acc.credentialEnc && !acc.sessionEnc) return { ran: false, reason: 'no_credential' };
  const handler = SYNC_HANDLERS[acc.platform];
  if (!handler) return { ran: false, reason: 'no_handler' };
  if (iloginForAccount(acc.id)) return { ran: false, reason: 'browser_login_active' };
  const acq = await syncAcquire(acc.id, force ? 30000 : 3000);
  if (acq !== 'ok') return { ran: false, reason: acq };
  acc.auto = acc.auto || {};
  acc.auto.lastAttemptAt = new Date().toISOString();
  acc.auto.lastAttemptDate = jstDateStr(new Date());
  acc._syncSource = 'auto';
  saveNow();
  await audit(acc.ownerId, 'sync_auto_started', { account: acc.id, platform: acc.platform });
  try {
    const r = await handler(acc);
    await audit(acc.ownerId, 'sync_auto_finished', { account: acc.id, platform: acc.platform, ok: !!(r && r.ok) });
    return { ran: true, ok: !!(r && r.ok), status: acc.connection_status, result: acc.last_sync_result };
  } catch (e) {
    console.error('[autosync] handler failed:', acc.platform, e.message);
    return { ran: true, ok: false, error: 'exception' };
  } finally {
    delete acc._syncSource;
    syncRelease(acc.id);
  }
}
let autoTickBusy = false;
async function autoSyncTick() {
  if (SYNC_DISABLED) return;
  if (autoTickBusy) return;
  autoTickBusy = true;
  try {
    const now = new Date();
    const due = state.accounts.filter(a => autoDue(a, now));
    if (due.length) {
      const r = await runAutoSyncFor(due[0], false);
      if (r.ran) console.log('[autosync]', due[0].platform, due[0].id, r.ok ? 'ok' : 'failed');
    }
  } catch (e) { console.error('[autosync] tick failed:', e.message); }
  finally { autoTickBusy = false; }
}

// --- お知らせ (B18: 運営者からの全体案内) ---
function activeNotices() {
  const now = Date.now();
  return (state.notices || [])
    .filter(n => n && n.active !== false && (!n.startsAt || Date.parse(n.startsAt) <= now) && (!n.endsAt || Date.parse(n.endsAt) >= now))
    .map(n => ({ id: n.id, title: n.title, body: n.body, level: n.level || 'info', updatedAt: n.updatedAt || n.createdAt || null }));
}

// ---------- http ----------
function sendJson(res, code, obj) {
const body = JSON.stringify(obj);
res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
res.end(body);
}
function readBody(req) {
return new Promise((resolve, reject) => {
let size = 0; const chunks = [];
req.on('data', c => { size += c.length; if (size > 5 * 1024 * 1024) { reject(new Error('too_large')); req.destroy();} else chunks.push(c);});
req.on('end', () => { try { resolve(chunks.length? JSON.parse(Buffer.concat(chunks).toString('utf8')): {});} catch { reject(new Error('bad_json'));}});
req.on('error', reject);
});
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.json': 'application/json'};
function serveStatic(req, res, urlPath) {
let rel = urlPath === '/'? 'index.html': urlPath.replace(/^\/+/, '');
const full = path.normalize(path.join(STATIC_DIR, rel));
if (!full.startsWith(path.normalize(STATIC_DIR)) ||!fs.existsSync(full) || fs.statSync(full).isDirectory()) {
res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8'}); return res.end('not found');
}
const mime = MIME[path.extname(full)] || 'application/octet-stream';
if (full.endsWith('.html')) {
  let htmlText = fs.readFileSync(full, 'utf8');
  const lang = langOfReq(req);
  const merged = { ...(CATALOGS.ja || {}), ...(CATALOGS[lang] || {}) };
  const inject = '<script>window.__LANG=' + JSON.stringify(lang) + ';window.__CAT=' + JSON.stringify(merged).replace(/</g, '\\u003c') + ';</script>';
  htmlText = htmlText.replace(/<html[^>]*>/, m0 => m0.replace(/lang="[^"]*"/, 'lang="' + lang + '"'));
  htmlText = htmlText.includes('</head>') ? htmlText.replace('</head>', inject + '</head>') : inject + htmlText;
  res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-cache' });
  return res.end(htmlText);
}
res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-cache' });
fs.createReadStream(full).pipe(res);
}

const server = http.createServer(async (req, res) => {
const u = new URL(req.url, 'http://internal');
const p = u.pathname;
try { als.enterWith({ lang: langOfReq(req) }); } catch {}
setSecurityHeaders(res);
res.on('finish', () => {
  if (p === '/api/admin/access-log' || p === '/api/admin/overview') return;
  const uid = (() => { try { return curUserId(req); } catch { return null; } })();
  accessRecord(uid, String(req.headers['cf-ipcountry'] || 'unknown'), p, res.statusCode);
});
try {
if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(req.method) && (p.startsWith('/api/') || p.startsWith('/auth-api/')) && !originOk(req)) {
return sendJson(res, 403, { error: 'bad_origin' });
}
// --- auth api (Phase 1: 会員制) ---
if (p === '/auth-api/register' && req.method === 'POST') {
if (rateHit('register|' + clientIp(req), 10, 3600 * 1000)) { res.setHeader('Retry-After', '3600'); return sendJson(res, 429, { error: 'too_many_attempts', message: MSG.registerTooMany }); }
const guard = authCheck(req, 'register');
if (guard.blocked) { res.setHeader('Retry-After', String(guard.retryAfterSec)); return sendJson(res, 429, { error: 'too_many_attempts', retryAfterSec: guard.retryAfterSec }); }
const b = await readBody(req).catch(() => ({}));
const email = String(b.email || '').trim().toLowerCase();
const guardAcct = authCheck(req, 'register', email);
if (guardAcct.blocked) { res.setHeader('Retry-After', String(guardAcct.retryAfterSec)); return sendJson(res, 429, { error: 'too_many_attempts', retryAfterSec: guardAcct.retryAfterSec }); }
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return sendJson(res, 400, { error: 'invalid_email', message: msgFor(currentLang(), 'srv.010') });
if (!passwordPolicyOk(b.password)) return sendJson(res, 400, { error: 'weak_password', message: msgFor(currentLang(), 'srv.011') });
if (b.agreeTerms !== true) return sendJson(res, 400, { error: 'terms_required', message: msgFor(currentLang(), 'srv.012') });
const existing = await userByEmail(email);
if (existing) { await authDelay(authRegisterFailure(req, 'register', email)); return sendJson(res, 200, { ok: true, message: msgFor(currentLang(), 'srv.013') }); }
const user = { id: newId('u'), email, password_hash: await hashPassword(String(b.password)), role: 'member', email_verified_at: null, terms_version: TERMS_VERSION, terms_agreed_at: new Date().toISOString() };
await userCreate(user);
const mail = await sendAuthMail(user, 'verify');
await audit(user.id, 'registered', { mailSent: mail.ok });
if (!mail.ok) return sendJson(res, 502, { error: 'mail_send_failed', message: msgFor(currentLang(), 'srv.014') });
return sendJson(res, 200, { ok: true, message: msgFor(currentLang(), 'srv.015') });
}
if (p === '/auth-api/verify' && req.method === 'GET') {
const t = await tokenConsume(tokenHash(String(u.searchParams.get('token') || '')), 'verify');
if (!t) { res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(msgFor(currentLang(), 'srv.108')); }
await userUpdate(t.user_id, { email_verified_at: new Date().toISOString() });
await audit(t.user_id, 'email_verified', null);
res.writeHead(302, { Location: '/?verified=1' }); return res.end();
}
if (p === '/auth-api/resend-verify' && req.method === 'POST') {
const b = await readBody(req).catch(() => ({}));
const user = await userByEmail(String(b.email || '').trim().toLowerCase());
if (user && !user.email_verified_at) await sendAuthMail(user, 'verify');
return sendJson(res, 200, { ok: true });
}
if (p === '/auth-api/login' && req.method === 'POST') {
const b = await readBody(req).catch(() => ({}));
const email = String(b.email || '').trim().toLowerCase();
const guard = authCheck(req, 'login', email);
if (guard.blocked) { res.setHeader('Retry-After', String(guard.retryAfterSec)); return sendJson(res, 429, { error: 'too_many_attempts', retryAfterSec: guard.retryAfterSec }); }
const user = email ? await userByEmail(email) : null;
if (!user && b.password) { try { await verifyPasswordHash(String(b.password), DUMMY_PHC); } catch {} }
if (!user || !b.password || !(await verifyPasswordHash(String(b.password), user.password_hash))) { await authDelay(authRegisterFailure(req, 'login', email)); await audit(user ? user.id : null, 'login_failed', { emailHash: crypto.createHash('sha256').update(email).digest('hex').slice(0, 16) }); return sendJson(res, 401, { error: 'invalid_credentials', message: msgFor(currentLang(), 'srv.016') }); }
if (!user.email_verified_at) return sendJson(res, 403, { error: 'email_not_verified', message: msgFor(currentLang(), 'srv.017') });
authRegisterSuccess(req, 'login', email);
if (totpEnabled(user.id)) {
const mfaToken = crypto.randomBytes(24).toString('base64url');
mfaPending.set(mfaToken, { userId: user.id, expires: Date.now() + 10 * 60 * 1000 });
await audit(user.id, 'login_mfa_pending', null);
return sendJson(res, 200, { ok: false, mfaRequired: true, mfaToken, message: MSG.mfaRequiredMsg });
}
issueSessionFor(req, res, user);
await audit(user.id, 'login', null);
return sendJson(res, 200, { ok: true });
}
if (p === '/auth-api/forgot' && req.method === 'POST') {
const guard = authCheck(req, 'forgot');
if (guard.blocked) { res.setHeader('Retry-After', String(guard.retryAfterSec)); return sendJson(res, 429, { error: 'too_many_attempts', retryAfterSec: guard.retryAfterSec }); }
const b = await readBody(req).catch(() => ({}));
const fEmail = String(b.email || '').trim().toLowerCase();
const guardAcctF = authCheck(req, 'forgot', fEmail);
if (guardAcctF.blocked) { res.setHeader('Retry-After', String(guardAcctF.retryAfterSec)); return sendJson(res, 429, { error: 'too_many_attempts', retryAfterSec: guardAcctF.retryAfterSec }); }
const user = await userByEmail(fEmail);
if (user && user.email_verified_at) { const mail = await sendAuthMail(user, 'reset'); await audit(user.id, 'password_reset_requested', { mailSent: mail.ok }); }
return sendJson(res, 200, { ok: true, message: msgFor(currentLang(), 'srv.018') });
}
if (p === '/auth-api/reset' && req.method === 'POST') {
const b = await readBody(req).catch(() => ({}));
if (!passwordPolicyOk(b.password)) return sendJson(res, 400, { error: 'weak_password', message: msgFor(currentLang(), 'srv.019') });
const t = await tokenConsume(tokenHash(String(b.token || '')), 'reset');
if (!t) return sendJson(res, 400, { error: 'invalid_token', message: msgFor(currentLang(), 'srv.020') });
await userUpdate(t.user_id, { password_hash: await hashPassword(String(b.password)) });
revokeUserSessions(t.user_id, null);
await audit(t.user_id, 'password_reset', null);
return sendJson(res, 200, { ok: true });
}
if (p === '/auth-api/change-password' && req.method === 'POST') {
const user = await curUser(req);
if (!user) return sendJson(res, 401, { error: 'unauthorized' });
const b = await readBody(req).catch(() => ({}));
if (!b.currentPassword || !(await verifyPasswordHash(String(b.currentPassword), user.password_hash))) return sendJson(res, 403, { error: 'invalid_password', message: msgFor(currentLang(), 'srv.021') });
if (!passwordPolicyOk(b.newPassword)) return sendJson(res, 400, { error: 'weak_password', message: msgFor(currentLang(), 'srv.022') });
await userUpdate(user.id, { password_hash: await hashPassword(String(b.newPassword)) });
revokeUserSessions(user.id, null);
clearSessionCookie(res);
await audit(user.id, 'password_changed', null);
return sendJson(res, 200, { ok: true });
}
if (p === '/auth-api/delete-account' && req.method === 'POST') {
const user = await curUser(req);
if (!user) return sendJson(res, 401, { error: 'unauthorized' });
const b = await readBody(req).catch(() => ({}));
if (!b.password || !(await verifyPasswordHash(String(b.password), user.password_hash))) return sendJson(res, 403, { error: 'invalid_password', message: MSG.invalidPassword });
if (user.role === 'owner') return sendJson(res, 400, { error: 'owner_cannot_delete', message: msgFor(currentLang(), 'srv.023') });
const uid = user.id;
const myAccIds = new Set(state.accounts.filter(a => a.ownerId === uid).map(a => a.id));
state.accounts = state.accounts.filter(a => a.ownerId !== uid);
for (const accId of myAccIds) pendingMfa.delete(accId);
for (const w of state.works) {
w.holdings = w.holdings.filter(h => !myAccIds.has(h.accountId));
if (w.visMap) delete w.visMap[uid];
}
state.works = state.works.filter(w => !(w.ownerId === uid && w.holdings.length === 0));
revokeUserSessions(uid, null);
state.passkeys = state.passkeys.filter(k => k.userId !== uid);
if (state.totp) delete state.totp[uid];
if (state.vault && state.vault.users) delete state.vault.users[uid];
if (iloginForAccount) { for (const accId of myAccIds) { const ls = iloginForAccount(accId); if (ls) await iloginCleanup(ls, 'account_deleted'); } }
await tokenDeleteForUser(uid, null);
const emailHash = crypto.createHash('sha256').update(user.email).digest('hex').slice(0, 16);
await userDelete(uid);
await audit(null, 'account_deleted', { emailHash });
clearSessionCookie(res);
saveNow();
return sendJson(res, 200, { ok: true });
}
if (p === '/auth-api/session' && req.method === 'GET') {
const user = await curUser(req);
return sendJson(res, 200, { loggedIn: !!user, email: user ? user.email : null, role: user ? user.role : null });
}
if (p === '/auth-api/logout' && req.method === 'POST') {
const s = getSession(req);
if (s) { delete state.sessions[s.hash]; saveNow(); }
clearSessionCookie(res);
return sendJson(res, 200, { ok: true });
}

// --- Phase 2 auth routes: MFA (TOTP/パスキー)・セッション管理 ---
if (p === '/auth-api/login/totp' && req.method === 'POST') {
const b = await readBody(req).catch(() => ({}));
const pend = mfaPending.get(String(b.mfaToken || ''));
if (!pend || Date.now() > pend.expires) { mfaPending.delete(String(b.mfaToken || '')); return sendJson(res, 401, { error: 'mfa_expired', message: MSG.mfaExpired }); }
const user = await userById(pend.userId);
if (!user) { mfaPending.delete(String(b.mfaToken || '')); return sendJson(res, 401, { error: 'mfa_expired' }); }
const t = totpOf(user.id);
let ok = false, viaRecovery = false;
if (b.code && t && t.secretEnc) { const sec = decryptCredential(t.secretEnc, user.id); if (sec) ok = totpVerify(sec, String(b.code)); }
if (!ok && b.recoveryCode && t) {
const h = crypto.createHash('sha256').update(String(b.recoveryCode).replace(/[^a-zA-Z0-9]/g, '').toLowerCase()).digest('hex');
const idx = (t.recovery || []).indexOf(h);
if (idx >= 0) { t.recovery.splice(idx, 1); saveNow(); ok = true; viaRecovery = true; }
}
if (!ok) { await authDelay(authRegisterFailure(req, 'login_totp')); await audit(user.id, 'login_mfa_failed', null); return sendJson(res, 401, { error: 'invalid_code', message: MSG.invalidCode }); }
mfaPending.delete(String(b.mfaToken || ''));
authRegisterSuccess(req, 'login');
issueSessionFor(req, res, user);
await audit(user.id, 'login', { mfa: viaRecovery ? 'recovery' : 'totp' });
return sendJson(res, 200, { ok: true });
}
if (p === '/auth-api/passkey/login/options' && req.method === 'POST') {
const b = await readBody(req).catch(() => ({}));
let allow = [];
if (b.email) { const u = await userByEmail(String(b.email).trim().toLowerCase()); if (u) allow = state.passkeys.filter(k => k.userId === u.id).map(k => ({ type: 'public-key', id: k.id })); }
const challenge = waChallenge(null, 'login');
return sendJson(res, 200, { challenge, rpId: RP_ID, allowCredentials: allow, userVerification: 'preferred', timeout: 60000 });
}
if (p === '/auth-api/passkey/login/verify' && req.method === 'POST') {
const b = await readBody(req).catch(() => ({}));
try {
const credId = String(b.rawId || b.id || '');
const pk = state.passkeys.find(k => k.id === credId);
if (!pk) return sendJson(res, 401, { error: 'passkey_not_found', message: MSG.passkeyNotFound });
const clientData = JSON.parse(b64uDec(b.response && b.response.clientDataJSON).toString('utf8'));
if (clientData.type !== 'webauthn.get' || clientData.origin !== PUBLIC_URL) return sendJson(res, 400, { error: 'bad_client_data' });
if (!waConsumeChallenge(clientData.challenge, 'login', null)) return sendJson(res, 400, { error: 'bad_challenge', message: MSG.retryAgain });
const authData = b64uDec(b.response.authenticatorData);
const parsed = parseAuthData(authData);
if (!parsed || !parsed.userPresent || !rpHashOk(parsed)) return sendJson(res, 400, { error: 'bad_auth_data' });
const signed = Buffer.concat([authData, crypto.createHash('sha256').update(b64uDec(b.response.clientDataJSON)).digest()]);
const key = crypto.createPublicKey({ key: Buffer.from(pk.publicKeySpki, 'base64'), format: 'der', type: 'spki' });
if (!crypto.verify(null, signed, { key, dsaEncoding: 'ieee-p1363' }, b64uDec(b.response.signature))) { await audit(pk.userId, 'passkey_login_failed', null); return sendJson(res, 401, { error: 'bad_signature', message: MSG.passkeyVerifyFailed }); }
if (parsed.signCount && pk.signCount && parsed.signCount <= pk.signCount) { await audit(pk.userId, 'passkey_login_failed', { reason: 'counter' }); return sendJson(res, 401, { error: 'bad_counter' }); }
pk.signCount = parsed.signCount; pk.lastUsedAt = new Date().toISOString(); saveNow();
const user = await userById(pk.userId);
if (!user || !user.email_verified_at) return sendJson(res, 403, { error: 'email_not_verified' });
authRegisterSuccess(req, 'login');
issueSessionFor(req, res, user);
await audit(user.id, 'login', { mfa: 'passkey' });
return sendJson(res, 200, { ok: true });
} catch (e) { return sendJson(res, 400, { error: 'passkey_verify_failed', message: MSG.passkeyVerifyFailed }); }
}
if (p === '/auth-api/passkey/register/options' && req.method === 'POST') {
const user = await curUser(req);
if (!user) return sendJson(res, 401, { error: 'unauthorized' });
const challenge = waChallenge(user.id, 'create');
return sendJson(res, 200, { challenge, rp: { id: RP_ID, name: msgFor(currentLang(), 'app.name') }, user: { id: b64u(Buffer.from(user.id, 'utf8')), name: user.email, displayName: user.email }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' }, timeout: 60000, attestation: 'none', excludeCredentials: state.passkeys.filter(k => k.userId === user.id).map(k => ({ type: 'public-key', id: k.id })) });
}
if (p === '/auth-api/passkey/register/verify' && req.method === 'POST') {
const user = await curUser(req);
if (!user) return sendJson(res, 401, { error: 'unauthorized' });
const b = await readBody(req).catch(() => ({}));
try {
const clientData = JSON.parse(b64uDec(b.response && b.response.clientDataJSON).toString('utf8'));
if (clientData.type !== 'webauthn.create' || clientData.origin !== PUBLIC_URL) return sendJson(res, 400, { error: 'bad_client_data' });
if (!waConsumeChallenge(clientData.challenge, 'create', user.id)) return sendJson(res, 400, { error: 'bad_challenge', message: MSG.retryAgain });
const att = cborDecode(b64uDec(b.response.attestationObject)).v;
const fmt = att.get('fmt'); const authData = att.get('authData'); const attStmt = att.get('attStmt');
const parsed = parseAuthData(authData);
if (!parsed || !parsed.attested || !rpHashOk(parsed)) return sendJson(res, 400, { error: 'bad_auth_data' });
const cose = parsed.attested.coseKey;
if (!(cose instanceof Map) || cose.get(1) !== 2 || cose.get(3) !== -7) return sendJson(res, 400, { error: 'unsupported_key', message: MSG.unsupportedPasskey });
const keyObj = coseEcKeyToSpki(cose);
if (!keyObj) return sendJson(res, 400, { error: 'unsupported_key' });
if (fmt === 'packed') {
const sig = attStmt && attStmt.get('sig');
const signed = Buffer.concat([authData, crypto.createHash('sha256').update(b64uDec(b.response.clientDataJSON)).digest()]);
if (!sig || !crypto.verify(null, signed, { key: keyObj, dsaEncoding: 'ieee-p1363' }, sig)) return sendJson(res, 400, { error: 'bad_attestation' });
} else if (fmt !== 'none') return sendJson(res, 400, { error: 'unsupported_fmt', message: MSG.unsupportedPasskey });
const credId = b64u(parsed.attested.credId);
if (state.passkeys.some(k => k.id === credId)) return sendJson(res, 400, { error: 'already_registered' });
state.passkeys.push({ id: credId, userId: user.id, publicKeySpki: keyObj.export({ format: 'der', type: 'spki' }).toString('base64'), signCount: parsed.signCount, name: String(b.name || msgFor(currentLang(), 't.passkeyName')).slice(0, 50), createdAt: new Date().toISOString(), lastUsedAt: null });
saveNow();
await audit(user.id, 'passkey_registered', null);
return sendJson(res, 200, { ok: true });
} catch (e) { return sendJson(res, 400, { error: 'passkey_register_failed', message: MSG.passkeyRegisterFailed }); }
}
if (p === '/auth-api/passkey/list' && req.method === 'GET') {
const user = await curUser(req);
if (!user) return sendJson(res, 401, { error: 'unauthorized' });
return sendJson(res, 200, { passkeys: state.passkeys.filter(k => k.userId === user.id).map(k => ({ id: k.id, name: k.name, createdAt: k.createdAt, lastUsedAt: k.lastUsedAt })) });
}
if (p === '/auth-api/passkey/delete' && req.method === 'POST') {
const user = await curUser(req);
if (!user) return sendJson(res, 401, { error: 'unauthorized' });
const b = await readBody(req).catch(() => ({}));
const before = state.passkeys.length;
state.passkeys = state.passkeys.filter(k => !(k.id === String(b.id || '') && k.userId === user.id));
if (state.passkeys.length === before) return sendJson(res, 404, { error: 'not_found' });
saveNow();
await audit(user.id, 'passkey_deleted', null);
return sendJson(res, 200, { ok: true });
}
if (p === '/auth-api/totp/status' && req.method === 'GET') {
const user = await curUser(req);
if (!user) return sendJson(res, 401, { error: 'unauthorized' });
const t = totpOf(user.id);
return sendJson(res, 200, { enabled: !!(t && t.enabled), pending: !!(t && !t.enabled) });
}
if (p === '/auth-api/totp/setup' && req.method === 'POST') {
const user = await curUser(req);
if (!user) return sendJson(res, 401, { error: 'unauthorized' });
if (totpEnabled(user.id)) return sendJson(res, 400, { error: 'already_enabled', message: MSG.alreadyEnabled });
const secret = base32Encode(crypto.randomBytes(20));
const enc = encryptCredential(secret, user.id);
if (!enc) return sendJson(res, 503, { error: 'vault_not_configured' });
if (!state.totp) state.totp = {};
state.totp[user.id] = { secretEnc: enc, enabled: false, recovery: [] };
saveNow();
await audit(user.id, 'totp_setup_started', null);
return sendJson(res, 200, { secret, otpauthUrl: 'otpauth://totp/' + encodeURIComponent(msgFor(currentLang(), 'app.name') + ':' + user.email) + '?secret=' + secret + '&issuer=' + encodeURIComponent(msgFor(currentLang(), 'app.name')) });
}
if (p === '/auth-api/totp/confirm' && req.method === 'POST') {
const user = await curUser(req);
if (!user) return sendJson(res, 401, { error: 'unauthorized' });
const b = await readBody(req).catch(() => ({}));
const t = totpOf(user.id);
if (!t || t.enabled) return sendJson(res, 400, { error: 'no_pending_setup' });
const sec = decryptCredential(t.secretEnc, user.id);
if (!sec || !totpVerify(sec, String(b.code || ''))) return sendJson(res, 400, { error: 'invalid_code', message: MSG.invalidCode });
const codes = [];
t.recovery = [];
for (let i = 0; i < 8; i++) { const c = crypto.randomBytes(5).toString('hex'); codes.push(c.slice(0, 5) + '-' + c.slice(5)); t.recovery.push(crypto.createHash('sha256').update(c).digest('hex')); }
t.enabled = true;
saveNow();
await audit(user.id, 'totp_enabled', null);
return sendJson(res, 200, { ok: true, recoveryCodes: codes });
}
if (p === '/auth-api/totp/disable' && req.method === 'POST') {
const user = await curUser(req);
if (!user) return sendJson(res, 401, { error: 'unauthorized' });
const b = await readBody(req).catch(() => ({}));
if (!b.password || !(await verifyPasswordHash(String(b.password), user.password_hash))) return sendJson(res, 403, { error: 'invalid_password', message: MSG.invalidPassword });
if (state.totp) delete state.totp[user.id];
saveNow();
await audit(user.id, 'totp_disabled', null);
return sendJson(res, 200, { ok: true });
}
if (p === '/auth-api/sessions' && req.method === 'GET') {
const user = await curUser(req);
if (!user) return sendJson(res, 401, { error: 'unauthorized' });
const cur = getSession(req);
const list = Object.entries(state.sessions).filter(([, x]) => x.userId === user.id).map(([h, x]) => ({ id: h.slice(0, 12), current: cur ? h === cur.hash : false, created: x.created, seen: x.seen, expires: x.expires, ua: x.ua || '', ip: x.ip || '' })).sort((a, b2) => b2.seen - a.seen);
return sendJson(res, 200, { sessions: list });
}
if (p === '/auth-api/sessions/revoke' && req.method === 'POST') {
const user = await curUser(req);
if (!user) return sendJson(res, 401, { error: 'unauthorized' });
const b = await readBody(req).catch(() => ({}));
const cur = getSession(req);
let revokedCurrent = false;
if (b.all === true) { for (const [h, x] of Object.entries(state.sessions)) if (x.userId === user.id) { delete state.sessions[h]; if (cur && h === cur.hash) revokedCurrent = true; } }
else if (b.others === true) { for (const [h, x] of Object.entries(state.sessions)) if (x.userId === user.id && (!cur || h !== cur.hash)) delete state.sessions[h]; }
else { const target = Object.keys(state.sessions).find(h => h.startsWith(String(b.id || '')) && state.sessions[h].userId === user.id); if (!target) return sendJson(res, 404, { error: 'not_found' }); delete state.sessions[target]; if (cur && target === cur.hash) revokedCurrent = true; }
saveNow();
await audit(user.id, 'sessions_revoked', { mode: b.all ? 'all' : b.others ? 'others' : 'single' });
if (revokedCurrent) clearSessionCookie(res);
return sendJson(res, 200, { ok: true, revokedCurrent });
}

// --- app api (要ログイン) ---
if (p.startsWith('/api/')) {
if (rateHit('api|' + clientIp(req), 600, 60 * 1000)) { res.setHeader('Retry-After', '60'); return sendJson(res, 429, { error: 'rate_limited', message: MSG.rateLimited }); }
if (!getSession(req)) return sendJson(res, 401, { error: 'unauthorized'});
const coverMatch = /^\/api\/cover\/([A-Za-z0-9_-]+)$/.exec(p);
if (coverMatch && req.method === 'GET') return serveCover(req, res, coverMatch[1]);
if (p === '/api/secret/unlock' && req.method === 'POST') {
const guard = authCheck(req, 'secret_unlock');
if (guard.blocked) { res.setHeader('Retry-After', String(guard.retryAfterSec)); return sendJson(res, 429, { error: 'too_many_attempts', retryAfterSec: guard.retryAfterSec }); }
const b = await readBody(req).catch(() => ({}));
const unlockUser = await curUser(req);
if (unlockUser) { const guardAcctU = authCheck(req, 'secret_unlock', unlockUser.email); if (guardAcctU.blocked) { res.setHeader('Retry-After', String(guardAcctU.retryAfterSec)); return sendJson(res, 429, { error: 'too_many_attempts', retryAfterSec: guardAcctU.retryAfterSec }); } }
if (!unlockUser) return sendJson(res, 401, { error: 'unauthorized' });
// 間違いは 401 ではなく 403 (フロントの api() がログイン切れと誤認しないため)
if (!b.password || !(await verifyPasswordHash(String(b.password), unlockUser.password_hash))) { await authDelay(authRegisterFailure(req, 'secret_unlock', unlockUser ? unlockUser.email : '')); return sendJson(res, 403, { error: 'invalid_password' }); }
authRegisterSuccess(req, 'secret_unlock', unlockUser ? unlockUser.email : '');
const s = getSession(req);
s.session.secretUnlocked = true;
saveNow();
return sendJson(res, 200, { ok: true, secretUnlocked: true });
}
if (p === '/api/secret/lock' && req.method === 'POST') {
const s = getSession(req);
if (s && s.session) { s.session.secretUnlocked = false; saveNow(); }
return sendJson(res, 200, { ok: true, secretUnlocked: false });
}
if (p === '/api/state' && req.method === 'GET') {
const uid = curUserId(req);
const unlocked = secretUnlocked(req);
const myAccounts = state.accounts.filter(a => a.ownerId === uid);
const myAccIds = new Set(myAccounts.map(a => a.id));
const counts = { visible: 0, secret: 0, hidden: 0 };
const pfCounts = {}, accCounts = {};
let totalHoldings = 0;
const myWorks = [];
for (const w of state.works) {
if (!ownsWork(w, uid)) continue;
const vis = visFor(w, uid);
const holdings = w.holdings.filter(h => h.accountId && myAccIds.has(h.accountId) || (w.ownerId === uid && !h.accountId));
counts[vis]++;
totalHoldings += holdings.length;
for (const pf of new Set(holdings.map(h => h.platform).filter(Boolean))) pfCounts[pf] = (pfCounts[pf] || 0) + 1;
for (const aid of new Set(holdings.map(h => h.accountId).filter(Boolean))) accCounts[aid] = (accCounts[aid] || 0) + 1;
myWorks.push({ w, vis, holdings });
}
const works = myWorks.filter(x => unlocked || x.vis !== 'secret').map(x => {
const { visMap, seriesMap, ownerId, ...rest } = x.w;
const sr = seriesFor(x.w, uid);
return { ...rest, visibility: x.vis, holdings: x.holdings, seriesKey: sr.key, seriesName: sr.name, seriesVolume: sr.volume, seriesSource: sr.source };
});
const me = await curUser(req);
return sendJson(res, 200, { accounts: myAccounts.map(a => { const pa = publicAccount(a); delete pa.ownerId; pa.autoSync = { nextAt: (!SYNC_DISABLED && (a.credentialEnc || a.sessionEnc)) ? autoNextAt(a) : null, lastAttemptAt: (a.auto && a.auto.lastAttemptAt) || null }; return pa; }), works, platforms: state.platforms, vaultReady: vaultReady(),
notices: activeNotices(),
browserLoginPlatforms: SYNC_DISABLED ? [] : Object.keys(BROWSER_LOGIN_CONFIGS),
syncSuspended: SYNC_DISABLED,
secretUnlocked: unlocked, counts, totals: { works: myWorks.length, holdings: totalHoldings }, pfCounts, accCounts,
me: me ? { email: me.email, role: me.role, language: langOfUser(uid) } : null, security: { passkeys: state.passkeys.filter(k => k.userId === uid).length, totpEnabled: totpEnabled(uid) } });
}
if (p === '/api/accounts' && req.method === 'POST') {
const b = await readBody(req);
if (!b.platform) return sendJson(res, 400, { error: 'platform_required'});
let credentialEnc = null;
if (b.password) {
credentialEnc = encryptCredential(String(b.password), curUserId(req));
if (!credentialEnc) return sendJson(res, 503, { error: 'vault_not_configured', message: msgFor(currentLang(), 'srv.024')});
}
const acc = { id: newId('a'), platform: String(b.platform).slice(0, 50), label: String(b.label || msgFor(currentLang(), 'srv.111')).slice(0, 100),
loginId: String(b.loginId || '').slice(0, 200), loginIdHint: String(b.loginIdHint || '').slice(0, 200),
credentialEnc, connection_status: credentialEnc ? 'linked' : 'not_linked', last_sync_at: null, last_sync_result: null,
status: 'active', createdAt: new Date().toISOString(), ownerId: curUserId(req)};
state.accounts.push(acc); saveNow();
await audit(acc.ownerId, credentialEnc ? 'credential_registered' : 'account_created', { account: acc.id, platform: acc.platform });
return sendJson(res, 200, { account: publicAccount(acc) });
}
const accCred = /^\/api\/accounts\/([A-Za-z0-9_]+)\/credential$/.exec(p);
if (accCred && req.method === 'PUT') {
const acc = ownAccount(req, accCred[1]);
if (!acc) return sendJson(res, 404, { error: 'not_found'});
const b = await readBody(req);
if (typeof b.loginId === 'string') acc.loginId = b.loginId.slice(0, 200);
if (b.password) {
const enc = encryptFor(acc, String(b.password));
if (!enc) return sendJson(res, 503, { error: 'vault_not_configured'});
acc.credentialEnc = enc;
}
acc.connection_status = acc.credentialEnc ? 'linked' : 'not_linked';
acc.last_sync_result = null;
clearAttention(acc);
saveNow();
await audit(acc.ownerId, 'credential_updated', { account: acc.id, platform: acc.platform });
return sendJson(res, 200, { account: publicAccount(acc) });
}
if (accCred && req.method === 'DELETE') {
const acc = ownAccount(req, accCred[1]);
if (!acc) return sendJson(res, 404, { error: 'not_found'});
acc.credentialEnc = null;
acc.sessionEnc = null;
acc.connection_status = 'not_linked';
acc.last_sync_result = null;
clearAttention(acc);
pendingMfa.delete(acc.id);
saveNow();
await audit(acc.ownerId, 'credential_deleted', { account: acc.id, platform: acc.platform });
return sendJson(res, 200, { account: publicAccount(acc) });
}
const accSync = /^\/api\/accounts\/([A-Za-z0-9_]+)\/sync$/.exec(p);
if (accSync && req.method === 'POST') {
const acc = ownAccount(req, accSync[1]);
if (!acc) return sendJson(res, 404, { error: 'not_found'});
if (SYNC_DISABLED) return sendJson(res, 503, { error: 'sync_suspended', message: MSG.syncSuspended });
if (!acc.credentialEnc && !acc.sessionEnc) return sendJson(res, 400, { error: 'no_credential', message: msgFor(currentLang(), 'srv.025')});
if (iloginForAccount(acc.id)) return sendJson(res, 409, { error: 'browser_login_active', message: msgFor(currentLang(), 'srv.026')});
if (syncBlockCheck(acc.ownerId)) { await audit(acc.ownerId, 'sync_blocked_dos', { account: acc.id }); return sendJson(res, 429, { error: 'sync_blocked', message: MSG.syncBlocked }); }
const handler = SYNC_HANDLERS[acc.platform];
if (!handler) {
acc.last_sync_at = new Date().toISOString();
acc.last_sync_result = { fetched: 0, imported: 0, matched: 0, error: 'scraper_not_implemented', message: msgFor(currentLang(), 'srv.027') };
saveNow();
return sendJson(res, 501, { ok: false, status: acc.connection_status, result: acc.last_sync_result });
}
const acq = await syncAcquire(acc.id, 30000);
if (acq === 'account_busy') return sendJson(res, 409, { error: 'sync_busy', message: MSG.syncAccountBusy });
if (acq !== 'ok') { res.setHeader('Retry-After', '30'); return sendJson(res, 429, { error: 'sync_capacity', message: MSG.syncCapacity }); }
syncAttemptRecord(acc.ownerId);
await audit(acc.ownerId, 'sync_started', { account: acc.id, platform: acc.platform });
try { const r = await handler(acc); await audit(acc.ownerId, 'sync_finished', { account: acc.id, platform: acc.platform, ok: !!(r && r.ok) }); return sendJson(res, 200, r); }
finally { syncRelease(acc.id); }
}
const accSync2fa = /^\/api\/accounts\/([A-Za-z0-9_]+)\/sync\/2fa$/.exec(p);
if (accSync2fa && req.method === 'POST') {
const acc = ownAccount(req, accSync2fa[1]);
if (!acc) return sendJson(res, 404, { error: 'not_found'});
const pend = pendingMfa.get(acc.id);
if (!pend || Date.now() > pend.expires) { pendingMfa.delete(acc.id); return sendJson(res, 410, { error: 'twofa_expired', message: msgFor(currentLang(), 'srv.028')}); }
if (syncRunning.has(acc.id)) return sendJson(res, 409, { error: 'sync_busy'});
const b = await readBody(req);
const code = String(b.code || '').replace(/\s/g, '');
if (!code) return sendJson(res, 400, { error: 'code_required'});
{ const acq2 = syncTryAcquire(acc.id); if (acq2 !== 'ok') return sendJson(res, 409, { error: 'sync_busy' }); }
try {
// コードはフォームの実フィールド名 (バリアントで otpCode / code / cvf-input-code 等) に入れる。
// 旧実装は otpCode 決め打ちで、フィールド名が違うページでは空欄のまま送信されていた。
const fields = { ...pend.form.fields };
const cf = pend.codeField || codeFieldOf(pend.form) || 'otpCode';
fields[cf] = code;
for (const k of Object.keys(fields)) if (/remember/i.test(k) && fields[k] === '') fields[k] = 'true';
const btn = (pend.form.buttons || []).find(b => b.name);
if (btn && !(btn.name in fields)) fields[btn.name] = btn.value;
const action = new URL(pend.form.action || pend.url, pend.url).toString();
let page = await httpFetch(pend.jar, action, { method: 'POST', body: new URLSearchParams(fields), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
const actU = new URL(action);
logSync('2fa-submit', { formId: pend.form.id || pend.form.name || '', actionHost: actU.hostname, actionPath: actU.pathname, method: 'POST', codeField: cf, chain: page.chain, cookies: pend.jar.names() });
const chainSteps = [];
// OTP後の遷移は1回で終わらないことがある (送信先選択/パスワード再入力/続行フォーム) ため、
// 「URLが /ap/mfa や /ax/claim のまま＝失敗」という旧判定はやめ、画面種別で最大4ステップ追う。
let passwordResubmits = 0;
for (let step = 0; step < 4; step++) {
const c = classifyAmazon(page.text, page.url, pend.jar);
chainSteps.push({ step, kind: c.kind, host: c.diag.host, path: c.diag.path, title: c.diag.title });
c.diag.chainSteps = chainSteps;
logSync('2fa-step', { step, kind: c.kind, host: c.diag.host, path: c.diag.path, title: c.diag.title, cookies: pend.jar.names(), chain: page.chain, visibleError: c.diag.visibleError || undefined, codeField: cf });
if (c.kind === 'ok') { pendingMfa.delete(acc.id); const r = await finishKindleSync(acc, pend.jar); return sendJson(res, 200, r); }
if (c.kind === 'captcha') { pendingMfa.delete(acc.id); return sendJson(res, 200, setSyncFailure(acc, 'auth_error', 'captcha_required', msgFor(langOfUser(acc.ownerId), 'srv.096'), c.diag)); }
if (c.kind === 'approval') { pendingMfa.delete(acc.id); return sendJson(res, 200, setSyncFailure(acc, 'auth_error', 'approval_required', msgFor(langOfUser(acc.ownerId), 'srv.097'), c.diag)); }
if (c.kind === 'mfa') {
// コードが本当に弾かれた: Amazon自身のエラー文があればそれを出す。セッションは保持し、再入力できるようにする
const et = c.diag.visibleError;
pendingMfa.set(acc.id, { jar: pend.jar, form: c.form, url: page.url, codeField: c.codeField || cf, expires: Date.now() + 10 * 60 * 1000 });
return sendJson(res, 200, setSyncFailure(acc, 'twofa_pending', 'twofa_rejected', et ? msgFor(langOfUser(acc.ownerId), 'srv.102', { error: et }) : msgFor(langOfUser(acc.ownerId), 'srv.103'), c.diag));
}
if (c.kind === 'mfa_device_select') {
const f2 = { ...c.form.fields };
const radio = (c.form.inputs || []).find(i => i.type === 'radio');
if (radio) f2[radio.name] = radio.value;
const b2 = (c.form.buttons || [])[0];
if (b2 && b2.name) f2[b2.name] = b2.value;
const a2 = new URL(c.form.action || page.url, page.url).toString();
page = await httpFetch(pend.jar, a2, { method: 'POST', body: new URLSearchParams(f2), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
continue;
}
if (c.kind === 'password' && passwordResubmits < 1) {
// OTP後にパスワード再入力を求められた: 保存済み認証情報で1回だけ自動で応答する
const plain = decryptFor(acc, acc.credentialEnc);
if (!plain) break;
passwordResubmits++;
const f3 = { ...c.form.fields };
if ('email' in f3) f3.email = acc.loginId || acc.loginIdHint || '';
if ('password' in f3) f3.password = plain;
const a3 = new URL(c.form.action || page.url, page.url).toString();
page = await httpFetch(pend.jar, a3, { method: 'POST', body: new URLSearchParams(f3), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
continue;
}
if (c.kind === 'auth_error') { pendingMfa.delete(acc.id); return sendJson(res, 200, setSyncFailure(acc, 'auth_error', 'twofa_auth_error', msgFor(langOfUser(acc.ownerId), 'srv.098') + (c.errorText ? msgFor(langOfUser(acc.ownerId), 'srv.106') +  + c.errorText + '）' : ''), c.diag)); }
if (c.kind === 'unknown') {
const probeOk = await probeKindleLibrary(pend.jar);
logSync('2fa-probe', { step, ok: probeOk, host: c.diag.host, path: c.diag.path });
if (probeOk) { pendingMfa.delete(acc.id); const r = await finishKindleSync(acc, pend.jar); return sendJson(res, 200, r); }
c.diag.probe = 'library_failed';
}
// 続行フォームの送信は「認証ドメイン (www.amazon.co.jp) の /ap/ /ax/ 配下」にある場合だけ。
// 着地先ページ (read.amazon.co.jp 等) の検索フォーム等は絶対に送信しない (旧実装の /s 迷走の原因)。
const contForm = parseForms(page.text).find(f => !('password' in f.fields) && !codeFieldOf(f));
if (contForm && step < 2) {
const a4u = new URL(contForm.action || page.url, page.url);
if (a4u.hostname === 'www.amazon.co.jp' && /^\/(ap|ax)\//.test(a4u.pathname)) {
page = await httpFetch(pend.jar, a4u.toString(), { method: contForm.method === 'GET' ? 'GET' : 'POST', body: contForm.method === 'GET' ? undefined : new URLSearchParams(contForm.fields), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
continue;
}
logSync('2fa-contform-blocked', { step, actionHost: a4u.hostname, actionPath: a4u.pathname });
}
pendingMfa.delete(acc.id);
return sendJson(res, 200, setSyncFailure(acc, 'sync_error', 'twofa_unknown', msgFor(langOfUser(acc.ownerId), 'srv.099'), c.diag));
}
pendingMfa.delete(acc.id);
return sendJson(res, 200, setSyncFailure(acc, 'sync_error', 'twofa_unknown', msgFor(langOfUser(acc.ownerId), 'srv.100'), diagFor(page.text, page.url, null, pend.jar)));
} catch (e) {
return sendJson(res, 200, setSyncFailure(acc, 'sync_error', 'twofa_network_error', msgFor(langOfUser(acc.ownerId), 'srv.101')));
} finally { syncRelease(acc.id); }
}
const accBlogin = /^\/api\/accounts\/([A-Za-z0-9_]+)\/browser-login\/(start|status|finish|end)$/.exec(p);
if (SYNC_DISABLED) return sendJson(res, 503, { error: 'browser_login_suspended', message: MSG.browserLoginSuspended });
if (accBlogin && (req.method === 'POST' || req.method === 'GET')) {
const acc = ownAccount(req, accBlogin[1]);
if (!acc) return sendJson(res, 404, { error: 'not_found'});
const action = accBlogin[2];
if (action === 'start' && req.method === 'POST') {
const r = await iloginStart(acc);
return sendJson(res, r.code, r.body);
}
if (action === 'status' && req.method === 'GET') {
const mine = iloginForAccount(acc.id);
if (mine) return sendJson(res, 200, { active: true, sessionId: mine.id, status: mine.status, url: iloginPubUrl(mine.lastUrl), startedAt: mine.startedAt, expiresAt: mine.expiresAt });
const qpos = iloginQueue.findIndex(q => q.acc.id === acc.id);
if (qpos >= 0) return sendJson(res, 200, { active: false, queued: true, position: qpos + 1 });
return sendJson(res, 200, { active: false, busy: ilogins.size > 0 });
}
if (action === 'finish' && req.method === 'POST') {
const mine2 = iloginForAccount(acc.id);
if (!mine2) return sendJson(res, 409, { error: 'no_active_session', message: msgFor(currentLang(), 'srv.029')});
const done = await iloginTryComplete(mine2, true);
return sendJson(res, 200, { completed: done, message: done ? msgFor(currentLang(), 'srv.109') : msgFor(currentLang(), 'srv.110') });
}
if (action === 'end' && req.method === 'POST') {
const mine3 = iloginForAccount(acc.id);
if (mine3) await iloginCleanup(mine3, 'user');
for (let i = iloginQueue.length - 1; i >= 0; i--) if (iloginQueue[i].acc.id === acc.id) iloginQueue.splice(i, 1);
return sendJson(res, 200, { ok: true });
}
return sendJson(res, 405, { error: 'method_not_allowed' });
}
const accDel = /^\/api\/accounts\/([A-Za-z0-9_]+)$/.exec(p);
if (accDel && req.method === 'DELETE') {
if (!ownAccount(req, accDel[1])) return sendJson(res, 404, { error: 'not_found'});
state.accounts = state.accounts.filter(a => a.id!== accDel[1]);
pendingMfa.delete(accDel[1]);
for (const w of state.works) for (const h of w.holdings) if (h.accountId === accDel[1]) h.accountId = null;
saveNow();
return sendJson(res, 200, { ok: true});
}
if (p === '/api/books' && req.method === 'POST') {
const b = await readBody(req);
if (!b.title) return sendJson(res, 400, { error: 'title_required'});
activeOwnerId = curUserId(req);
const r = upsertBook(b); saveNow();
return sendJson(res, 200, { work: r.work, matched: r.matched});
}
if (p === '/api/import' && req.method === 'POST') {
if (rateHit('import|' + curUserId(req), 5, 60 * 1000)) return sendJson(res, 429, { error: 'rate_limited', message: MSG.importRateLimited });
const b = await readBody(req);
const items = Array.isArray(b.items)? b.items: [];
if (!items.length) return sendJson(res, 400, { error: 'no_items'});
let imported = 0, matchedExisting = 0;
activeOwnerId = curUserId(req);
for (const it of items.slice(0, 5000)) {
if (!it ||!it.title) continue;
const r = upsertBook(it);
if (r.matched) matchedExisting++; else imported++;
}
saveNow();
return sendJson(res, 200, { imported, matchedExisting, total: state.works.length});
}
const workSeries = /^\/api\/works\/([A-Za-z0-9_]+)\/series$/.exec(p);
if (workSeries && req.method === 'PUT') {
const w = state.works.find(x => x.id === workSeries[1]);
const wuid = curUserId(req);
if (!w || !ownsWork(w, wuid) || (visFor(w, wuid) === 'secret' && !secretUnlocked(req))) return sendJson(res, 404, { error: 'not_found'});
const b = await readBody(req);
if (!w.seriesMap) w.seriesMap = {};
const cur = w.seriesMap[wuid] || {};
if (typeof b.detached === 'boolean') cur.detached = b.detached;
if (typeof b.seriesKey === 'string') cur.key = b.seriesKey.slice(0, 300) || null;
if (typeof b.seriesName === 'string') cur.name = b.seriesName.slice(0, 300) || null;
if (b.clear === true) delete w.seriesMap[wuid]; else w.seriesMap[wuid] = cur;
saveNow();
const sr = seriesFor(w, wuid);
return sendJson(res, 200, { ok: true, seriesKey: sr.key, seriesName: sr.name, seriesSource: sr.source });
}
const workVis = /^\/api\/works\/([A-Za-z0-9_]+)\/visibility$/.exec(p);
if (workVis && req.method === 'PUT') {
const w = state.works.find(x => x.id === workVis[1]);
const wuid = curUserId(req);
// 未解錠の secret な本は存在自体を返さない (戻す操作も解錠後ビューから行う)
if (!w || !ownsWork(w, wuid) || (visFor(w, wuid) === 'secret' && !secretUnlocked(req))) return sendJson(res, 404, { error: 'not_found'});
const b = await readBody(req);
if (!VISIBILITIES.includes(b.visibility)) return sendJson(res, 400, { error: 'invalid_visibility'});
if (!w.visMap) w.visMap = {};
w.visMap[wuid] = b.visibility;
if (w.ownerId === wuid) w.visibility = b.visibility;
saveNow();
return sendJson(res, 200, { work: w });
}
const workId = /^\/api\/works\/([A-Za-z0-9_]+)$/.exec(p);
if (workId && req.method === 'PUT') {
const w = state.works.find(x => x.id === workId[1]);
if (!w || !ownsWork(w, curUserId(req)) || (visFor(w, curUserId(req)) === 'secret' && !secretUnlocked(req))) return sendJson(res, 404, { error: 'not_found'});
const b = await readBody(req);
if (typeof b.coverUrl === 'string' && b.coverUrl.trim() !== '' && !validateCoverUrlSyntax(b.coverUrl)) return sendJson(res, 400, { error: 'invalid_cover_url', message: msgFor(currentLang(), 'srv.030') });
for (const k of ['title', 'author', 'series', 'volume', 'isbn', 'asin', 'publisher', 'coverUrl']) {
if (typeof b[k] === 'string') w[k] = b[k].slice(0, 2000);
}
saveNow();
return sendJson(res, 200, { work: w});
}
if (workId && req.method === 'DELETE') {
const w = state.works.find(x => x.id === workId[1]);
if (!w || !ownsWork(w, curUserId(req))) return sendJson(res, 404, { error: 'not_found'});
if (w && visFor(w, curUserId(req)) === 'secret' && !secretUnlocked(req)) return sendJson(res, 404, { error: 'not_found'});
if (w.ownerId === curUserId(req)) { state.works = state.works.filter(x => x.id!== workId[1]); }
else { const myIds = new Set(state.accounts.filter(a => a.ownerId === curUserId(req)).map(a => a.id)); w.holdings = w.holdings.filter(h => !myIds.has(h.accountId)); }
saveNow();
return sendJson(res, 200, { ok: true});
}
const holdDel = /^\/api\/works\/([A-Za-z0-9_]+)\/holdings\/([A-Za-z0-9_]+)$/.exec(p);
if (holdDel && req.method === 'DELETE') {
const w = state.works.find(x => x.id === holdDel[1]);
if (!w || !ownsWork(w, curUserId(req))) return sendJson(res, 404, { error: 'not_found'});
if (w && visFor(w, curUserId(req)) === 'secret' && !secretUnlocked(req)) return sendJson(res, 404, { error: 'not_found'});
if (w) { const myIds = new Set(state.accounts.filter(a => a.ownerId === curUserId(req)).map(a => a.id)); w.holdings = w.holdings.filter(h => !(h.id === holdDel[2] && myIds.has(h.accountId))); }
saveNow();
return sendJson(res, 200, { ok: true});
}
if (p === '/api/platforms' && req.method === 'PUT') {
const meP = await curUser(req);
if (!meP || meP.role !== 'owner') return sendJson(res, 404, { error: 'not_found' });
const b = await readBody(req).catch(() => ({}));
if (!b.platforms || typeof b.platforms !== 'object' || Array.isArray(b.platforms)) return sendJson(res, 400, { error: 'bad_platforms' });
const cleanPf = {};
for (const [k, v] of Object.entries(b.platforms).slice(0, 100)) {
if (typeof k !== 'string' || !k || k.length > 100) continue;
if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
const ent = {};
for (const [fk, fv] of Object.entries(v)) { if (typeof fv === 'string') ent[String(fk).slice(0, 50)] = fv.slice(0, 500); else if (typeof fv === 'boolean' || typeof fv === 'number') ent[String(fk).slice(0, 50)] = fv; }
cleanPf[k] = ent;
}
state.platforms = cleanPf;
saveNow();
return sendJson(res, 200, { ok: true });
}
if (p === '/api/contact' && req.method === 'POST') {
const cUser = await curUser(req);
if (!cUser) return sendJson(res, 401, { error: 'unauthorized' });
if (rateHit('contact|' + cUser.id, 5, 3600 * 1000)) { res.setHeader('Retry-After', '3600'); return sendJson(res, 429, { error: 'too_many_attempts', message: MSG.contactTooMany }); }
const cb = await readBody(req).catch(() => ({}));
const category = String(cb.category || 'その他').slice(0, 50);
const message = String(cb.message || '').trim().slice(0, 4000);
if (message.length < 5) return sendJson(res, 400, { error: 'message_too_short', message: MSG.contactTooShort });
const mailBody = '共通本棚へのお問い合わせがありました。\n\n'
  + 'カテゴリ: ' + category + '\n'
  + '送信者: ' + cUser.email + '\n\n'
  + message + '\n';
const mail = await sendMail(CONTACT_TO || OWNER_EMAIL, msgFor('ja', 'msg.contactMailSubject'), mailBody, { 'Reply-To': cUser.email });
await audit(cUser.id, 'contact_sent', { category, delivered: mail.ok });
if (!mail.ok) return sendJson(res, 502, { error: 'mail_send_failed', message: MSG.contactSendFailed });
return sendJson(res, 200, { ok: true, message: MSG.contactSent });
}
if (p === '/api/settings/language' && req.method === 'POST') {
const uid = curUserId(req);
if (!uid) return sendJson(res, 401, { error: 'unauthorized' });
const b = await readBody(req);
if (!LANGS.includes(b.language)) return sendJson(res, 400, { error: 'bad_language', message: msgFor(currentLang(), 'msg.retryAgain') });
state.langPref = state.langPref || {};
state.langPref[uid] = b.language;
saveNow();
res.setHeader('Set-Cookie', 'books_lang=' + encodeURIComponent(b.language) + '; Path=/; Max-Age=31536000; SameSite=Lax; Secure');
return sendJson(res, 200, { ok: true, language: b.language });
}
if (p.startsWith('/api/admin/')) {
const meA = await curUser(req);
if (!meA || meA.role !== 'owner') return sendJson(res, 404, { error: 'not_found' });
if (p === '/api/admin/users' && req.method === 'GET') {
const users = await userListAll();
await audit(meA.id, 'admin_users_viewed', null);
const out = users.map(x => ({ id: x.id, email: x.email, role: x.role, verified: !!x.email_verified_at, createdAt: x.created_at || null, accounts: state.accounts.filter(a => a.ownerId === x.id).map(a => ({ id: a.id, platform: a.platform, label: a.label, status: a.connection_status, lastSyncAt: a.last_sync_at })), works: state.works.filter(w => ownsWork(w, x.id)).length, sessions: Object.values(state.sessions).filter(y => y.userId === x.id).length }));
return sendJson(res, 200, { users: out });
}
const admRevoke = /^\/api\/admin\/users\/([A-Za-z0-9_]+)\/revoke-sessions$/.exec(p);
if (admRevoke && req.method === 'POST') {
revokeUserSessions(admRevoke[1], null);
await audit(meA.id, 'admin_sessions_revoked', { target: admRevoke[1] });
return sendJson(res, 200, { ok: true });
}
if (p === '/api/admin/overview' && req.method === 'GET') {
const now = Date.now();
const usersAll = await userListAll();
const byId = {}; for (const x of usersAll) byId[x.id] = x;
const onlineMap = new Map();
for (const x of Object.values(state.sessions)) {
  if (!x.userId || now - x.seen > 15 * 60 * 1000) continue;
  const cur2 = onlineMap.get(x.userId);
  if (!cur2 || x.seen > cur2.lastSeen) onlineMap.set(x.userId, { userId: x.userId, email: byId[x.userId] ? byId[x.userId].email : '', lastSeen: x.seen, country: x.country || '', active5: now - x.seen <= 5 * 60 * 1000 });
}
const countries = await accessCountries();
const registrations = await registrationsSeries();
await audit(meA.id, 'admin_overview_viewed', null);
return sendJson(res, 200, { online: [...onlineMap.values()].sort((a, b) => b.lastSeen - a.lastSeen), onlineCount: onlineMap.size, activeCount: [...onlineMap.values()].filter(x => x.active5).length, totalUsers: usersAll.length, countries, registrations });
}
if (p === '/api/admin/access-log' && req.method === 'GET') {
const rows = await accessRecent(u.searchParams.get('limit'));
const usersAll2 = await userListAll();
const byId2 = {}; for (const x of usersAll2) byId2[x.id] = x.email;
await audit(meA.id, 'admin_access_log_viewed', null);
return sendJson(res, 200, { log: rows.map(x => ({ ts: x.created_at, country: x.country, path: x.path, status: Number(x.status), email: x.user_id ? (byId2[x.user_id] || '') : '' })) });
}
if (p === '/api/admin/audit' && req.method === 'GET') {
const rows = await auditRecent(u.searchParams.get('limit'));
await audit(meA.id, 'admin_audit_viewed', null);
return sendJson(res, 200, { audit: rows });
}
if (p === '/api/admin/notices' && req.method === 'GET') {
return sendJson(res, 200, { notices: state.notices || [] });
}
if (p === '/api/admin/notices' && req.method === 'POST') {
const nb = await readBody(req).catch(() => ({}));
const title = String(nb.title || '').trim().slice(0, 200);
if (!title) return sendJson(res, 400, { error: 'title_required', message: MSG.noticeTitleRequired });
const notice = { id: newId('n'), title, body: String(nb.body || '').slice(0, 4000), level: nb.level === 'warn' ? 'warn' : 'info', startsAt: nb.startsAt ? String(nb.startsAt).slice(0, 40) : null, endsAt: nb.endsAt ? String(nb.endsAt).slice(0, 40) : null, active: nb.active !== false, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), createdBy: meA.id };
if (!state.notices) state.notices = [];
state.notices.push(notice); saveNow();
await audit(meA.id, 'admin_notice_created', { notice: notice.id });
return sendJson(res, 200, { ok: true, notice });
}
const admNotice = /^\/api\/admin\/notices\/([A-Za-z0-9_]+)$/.exec(p);
if (admNotice && req.method === 'PUT') {
const nt = (state.notices || []).find(x => x.id === admNotice[1]);
if (!nt) return sendJson(res, 404, { error: 'not_found' });
const nb2 = await readBody(req).catch(() => ({}));
if (typeof nb2.title === 'string') nt.title = nb2.title.slice(0, 200);
if (typeof nb2.body === 'string') nt.body = nb2.body.slice(0, 4000);
if (nb2.level === 'warn' || nb2.level === 'info') nt.level = nb2.level;
if ('startsAt' in nb2) nt.startsAt = nb2.startsAt ? String(nb2.startsAt).slice(0, 40) : null;
if ('endsAt' in nb2) nt.endsAt = nb2.endsAt ? String(nb2.endsAt).slice(0, 40) : null;
if (typeof nb2.active === 'boolean') nt.active = nb2.active;
nt.updatedAt = new Date().toISOString();
saveNow();
await audit(meA.id, 'admin_notice_updated', { notice: nt.id });
return sendJson(res, 200, { ok: true, notice: nt });
}
if (admNotice && req.method === 'DELETE') {
state.notices = (state.notices || []).filter(x => x.id !== admNotice[1]);
saveNow();
await audit(meA.id, 'admin_notice_deleted', { notice: admNotice[1] });
return sendJson(res, 200, { ok: true });
}
if (p === '/api/admin/autosync' && req.method === 'POST') {
if (SYNC_DISABLED) return sendJson(res, 503, { error: 'sync_suspended', message: MSG.syncSuspended });
const ab = await readBody(req).catch(() => ({}));
await audit(meA.id, 'admin_autosync_triggered', { account: ab.accountId || 'due' });
if (ab.accountId) {
const acc = state.accounts.find(a => a.id === String(ab.accountId));
if (!acc) return sendJson(res, 404, { error: 'not_found' });
const r = await runAutoSyncFor(acc, true);
return sendJson(res, 200, { ok: true, results: [{ account: acc.id, platform: acc.platform, ...r, result: undefined, lastSyncResult: acc.last_sync_result }] });
}
const now = new Date();
const due = state.accounts.filter(a => autoDue(a, now)).slice(0, 5);
const results = [];
for (const acc of due) { const r = await runAutoSyncFor(acc, false); results.push({ account: acc.id, platform: acc.platform, ...r, result: undefined, lastSyncResult: acc.last_sync_result }); }
return sendJson(res, 200, { ok: true, results });
}
return sendJson(res, 404, { error: 'not_found' });
}
return sendJson(res, 404, { error: 'not_found'});
}
// --- static (ログイン画面とアプリ本体。データはAPI経由でのみ出す) ---
if (req.method === 'GET') return serveStatic(req, res, p);
res.writeHead(405); res.end();
} catch (e) {
console.error(e);
if (!res.headersSent) sendJson(res, 500, { error: 'server_error'});
}
});
// 対話型ログインの画面中継 WebSocket (認証は books ログインセッション必須、対象は進行中セッションのみ)
server.on('upgrade', (req, socket, head) => {
try {
const u = new URL(req.url, 'http://internal');
if (u.pathname !== '/api/browser-login/ws') { socket.destroy(); return; }
if (SYNC_DISABLED) { socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n'); socket.destroy(); return; }
if (!getSession(req)) { socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n'); socket.destroy(); return; }
const s = ilogins.get(u.searchParams.get('sid')) || null;
if (!s || u.searchParams.get('sid') !== s.id || !ownAccount(req, s.accountId)) { socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n'); socket.destroy(); return; }
const key = req.headers['sec-websocket-key'];
if (!key) { socket.destroy(); return; }
const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
const conn = new RelayConn(socket, text => {
try { const ev = JSON.parse(text); if (ev && ev.kind) iloginQueueInput(s, ev); } catch {}
});
s.clients.add(conn);
s.everConnected = true;
if (s.noClientTimer) { clearTimeout(s.noClientTimer); s.noClientTimer = null; }
if (s.graceTimer) { clearTimeout(s.graceTimer); s.graceTimer = null; }
// アイドル切断対策: 静止したログイン画面ではフレームが流れず、経路 (Cloudflare/Ingress) の
// アイドルタイムアウトで WS が切られるため、25秒ごとに小さなハートビートを送る (フロントは未知typeを無視する)
const hb = setInterval(() => { if (!conn.sendText(JSON.stringify({ type: 'hb' }))) { clearInterval(hb); } }, 25000);
socket.on('close', () => {
clearInterval(hb); s.clients.delete(conn);
// モーダル放棄・タブを閉じる等でWSが切れたまま戻らない場合は、60秒の再接続猶予の後に
// セッションを自動終了してロックを解放する (絶対期限を待たない)
if (ilogins.get(s.id) === s && s.clients.size === 0 && !s.graceTimer) {
s.graceTimer = setTimeout(() => { if (ilogins.get(s.id) === s && s.clients.size === 0) { iloginCleanup(s, 'client_gone').catch(() => {}); } }, 60 * 1000);
}
});
conn.sendText(JSON.stringify({ type: 'hello', width: s.viewW, height: s.viewH, expiresAt: s.expiresAt }));
conn.sendText(JSON.stringify({ type: 'status', status: s.status, url: iloginPubUrl(s.lastUrl), expiresAt: s.expiresAt }));
if (head && head.length) conn.feed(head);
} catch { try { socket.destroy(); } catch {} }
});
try { await initPhase1(); } catch (e) { console.error('[db] init failed:', e.message); }
server.listen(PORT, () => console.log(`books server listening on ${PORT}`));
// 定期自動同期スケジューラ (B9): 起動30秒後に初回チェック、以後60秒間隔
setTimeout(() => { autoSyncTick().catch(() => {}); }, 30 * 1000);
setInterval(() => { autoSyncTick().catch(() => {}); }, AUTO_TICK_MS);
// 切り分け・テスト用に内部関数を公開する (APIとしては露出しない)
export { parseForms, classifyAmazon, extractVisibleError, codeFieldOf, CookieJar, hasAuthCookie, probeKindleLibrary, asinCoverUrl, coverSourceFor, RelayConn, BROWSER_LOGIN_CONFIGS, validateCoverUrlSyntax, sanitizeCoverUrl, coverHostAllowed, ipIsBlocked, navUrlBlocked, parseInetAton };
