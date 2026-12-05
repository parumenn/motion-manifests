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
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath} from 'node:url';

const PORT = Number(process.env.PORT || 8080);
const DATA_DIR = process.env.DATA_DIR || '/data';
const STATIC_DIR = process.env.STATIC_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'app');
const PASSWORD_HASH = process.env.BOOKS_ADMIN_PASSWORD_HASH || '';
const VAULT_KEY_B64 = process.env.BOOKS_VAULT_KEY || '';
const COOKIE_NAME = '__Host-booksadmin';
const SESSION_ABS_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_IDLE_MS = 7 * 24 * 60 * 60 * 1000;
const STATE_FILE = path.join(DATA_DIR, 'state.json');

fs.mkdirSync(DATA_DIR, { recursive: true});

function loadState() {
try {
const s = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
if (!s.accounts) s.accounts = [];
if (!s.works) s.works = [];
if (!s.platforms) s.platforms = {};
if (!s.sessions) s.sessions = {};
return s;
} catch {
return { accounts: [], works: [], platforms: {}, sessions: {}};
}
}
const state = loadState();
// v1 -> v2 アカウント移行: 連携状態モデルの既定値を補う
for (const a of state.accounts) {
if (!a.connection_status) a.connection_status = a.credentialEnc ? 'linked' : 'not_linked';
if (!('last_sync_at' in a)) a.last_sync_at = null;
if (!('last_sync_result' in a)) a.last_sync_result = null;
if (!('loginId' in a)) a.loginId = '';
}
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
}

// ---------- credential vault (AES-256-GCM) ----------
function vaultKey() {
if (!VAULT_KEY_B64) return null;
const k = Buffer.from(VAULT_KEY_B64, 'base64');
return k.length === 32 ? k : null;
}
const vaultReady = () => !!vaultKey();
function encryptCredential(plain) {
const key = vaultKey();
if (!key) return null;
const iv = crypto.randomBytes(12);
const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
return { v: 1, alg: 'aes-256-gcm', iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') };
}
function decryptCredential(enc) {
const key = vaultKey();
if (!key || !enc || enc.alg !== 'aes-256-gcm') return null;
try {
const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(enc.iv, 'base64'));
decipher.setAuthTag(Buffer.from(enc.tag, 'base64'));
return Buffer.concat([decipher.update(Buffer.from(enc.data, 'base64')), decipher.final()]).toString('utf8');
} catch { return null; }
}
// API応答用: 暗号文を落とし、状態だけを返す
function publicAccount(a) {
const { credentialEnc, ...rest } = a;
return { ...rest, hasCredential: !!credentialEnc };
}

// ---------- password (scrypt, PHC 文字列形式 / link-auth と同一形式) ----------
function scryptAsync(password, salt, keylen, params) {
return new Promise((resolve, reject) => {
crypto.scrypt(password, salt, keylen, params, (err, key) => err? reject(err): resolve(key));
});
}
async function verifyPassword(password) {
const m = /^\$scrypt\$ln=(\d+),r=(\d+),p=(\d+)\$([A-Za-z0-9+/=]+)\$([A-Za-z0-9+/=]+)$/.exec(PASSWORD_HASH || '');
if (!m) return false;
const params = { N: 2 ** Number(m[1]), r: Number(m[2]), p: Number(m[3]), maxmem: 128 * 1024 * 1024};
const salt = Buffer.from(m[4], 'base64');
const expected = Buffer.from(m[5], 'base64');
const derived = await scryptAsync(password, salt, expected.length, params);
return crypto.timingSafeEqual(derived, expected);
}
export async function hashPassword(password) {
const salt = crypto.randomBytes(16);
const key = await scryptAsync(password, salt, 64, { N: 2 ** 14, r: 8, p: 1, maxmem: 128 * 1024 * 1024});
return `$scrypt$ln=14,r=8,p=1$${salt.toString('base64')}$${key.toString('base64')}`;
}

// ---------- sessions ----------
const tokenHash = t => crypto.createHash('sha256').update(String(t)).digest('hex');
function createSession() {
const token = crypto.randomBytes(32).toString('base64url');
const now = Date.now();
state.sessions[tokenHash(token)] = { created: now, seen: now, expires: now + SESSION_ABS_MS};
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

// ---------- matching ----------
const norm = s => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s　・:：/／\-―ー~〜!！?？「」『』（）()]/g, '');
const digits = s => String(s || '').replace(/[^0-9xX]/g, '').toLowerCase();
function findWork(item) {
const isbn = digits(item.isbn);
if (isbn) {
const hit = state.works.find(w => digits(w.isbn) === isbn);
if (hit) return hit;
}
const asin = String(item.asin || '').trim().toUpperCase();
if (asin) {
const hit = state.works.find(w => String(w.asin || '').trim().toUpperCase() === asin);
if (hit) return hit;
}
const t = norm(item.title), a = norm(item.author);
if (t) {
const hit = state.works.find(w => norm(w.title) === t && norm(w.author) === a);
if (hit) return hit;
}
return null;
}
const newId = p => p + '_' + crypto.randomBytes(8).toString('hex');
function upsertBook(item) {
let work = findWork(item);
const matched =!!work;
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
coverUrl: String(item.coverUrl || '').slice(0, 2000),
holdings: [],
};
state.works.push(work);
} else {
// 既存 Work に不足フィールドだけ補完する
for (const k of ['series', 'volume', 'isbn', 'asin', 'publisher', 'coverUrl']) {
if (!work[k] && item[k]) work[k] = String(item[k]).slice(0, 2000);
}
}
const h = item.holding || {};
let accountId = h.accountId || null;
if (!accountId && h.platform && h.accountLabel) {
let acc = state.accounts.find(a => a.platform === h.platform && a.label === h.accountLabel);
if (!acc) {
acc = { id: newId('a'), platform: h.platform, label: String(h.accountLabel).slice(0, 100), loginId: '', loginIdHint: '', credentialEnc: null, connection_status: 'not_linked', last_sync_at: null, last_sync_result: null, status: 'active', createdAt: new Date().toISOString()};
state.accounts.push(acc);
}
accountId = acc.id;
}
const acc = state.accounts.find(a => a.id === accountId);
const platform = h.platform || (acc && acc.platform) || '';
if (platform || accountId) {
const dup = work.holdings.find(x => x.accountId === accountId && x.platform === platform);
if (!dup) {
work.holdings.push({
id: newId('h'),
accountId,
platform,
type: ['購入', '読み放題', '無料', 'レンタル', 'その他'].includes(h.type)? h.type: '購入',
progress: Math.max(0, Math.min(100, Number(h.progress) || 0)),
purchasedAt: String(h.purchasedAt || '').slice(0, 20),
openUrl: String(h.openUrl || '').slice(0, 2000),
});
}
}
return { work, matched};
}

// ---------- platform sync (Kindle / Amazon) ----------
// 方針: HTTPベース・直列実行のみ。ヘッドレスブラウザは使わない（メモリ逼迫対策）。
// Amazonログインはフォーム遷移式。CAPTCHA が出たら自動化は諦め、代替手段を案内する。
// 2FA の継続セッション (Cookie jar とフォーム) はメモリ上のみ・10分で破棄し、コードは保存しない。
const SYNC_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
let syncBusy = false;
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
}
async function httpFetch(jar, url, opt = {}) {
let current = url, method = opt.method || 'GET', body = opt.body;
for (let hop = 0; hop < 8; hop++) {
const headers = { 'User-Agent': SYNC_UA, 'Accept-Language': 'ja-JP,ja;q=0.9', ...(opt.headers || {}) };
if (jar && jar.header()) headers.Cookie = jar.header();
const res = await fetch(current, { method, body, redirect: 'manual', headers, signal: AbortSignal.timeout(20000) });
if (jar) jar.absorb(res);
if ([301, 302, 303, 307, 308].includes(res.status)) {
const loc = res.headers.get('location');
const text = await res.text();
if (!loc) return { res, url: current, text };
if (res.status === 303 || ((res.status === 301 || res.status === 302) && method === 'POST')) { method = 'GET'; body = undefined; }
current = new URL(loc, current).toString();
continue;
}
return { res, url: current, text: await res.text() };
}
throw new Error('too_many_redirects');
}
const decodeEntities = s => String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
function parseForms(html) {
const forms = [];
const re = /<form[^>]*>/gi;
let m;
while ((m = re.exec(html))) {
const tag = m[0];
const end = html.indexOf('</form>', re.lastIndex);
const inner = html.slice(re.lastIndex, end < 0 ? undefined : end);
const attrs = {};
for (const am of tag.matchAll(/([\w-]+)="([^"]*)"/g)) attrs[am[1].toLowerCase()] = decodeEntities(am[2]);
const fields = {};
for (const im of inner.matchAll(/<input[^>]*>/gi)) {
const a = {};
for (const am of im[0].matchAll(/([\w-]+)="([^"]*)"/g)) a[am[1].toLowerCase()] = decodeEntities(am[2]);
if (a.name) fields[a.name] = a.value || '';
}
forms.push({ action: attrs.action || '', method: (attrs.method || 'GET').toUpperCase(), id: attrs.id || '', fields });
}
return forms;
}
function detectAmazonChallenge(html, url, jar) {
if (/opfcaptcha|auth-captcha|id="captchacharacters"|文字を入力してください/i.test(html)) return { kind: 'captcha' };
const forms = parseForms(html);
const mfaForm = forms.find(f => /otpCode/i.test(JSON.stringify(f.fields))) ||
(/\/ap\/mfa/.test(url) || /auth-mfa/.test(html) ? forms[0] : null);
if ((/otpCode|auth-mfa-otpcode/i.test(html) || /\/ap\/mfa/.test(url)) && mfaForm) return { kind: 'mfa', form: mfaForm, url };
return null;
}
function isAmazonAuthError(html) {
return html.includes('auth-error-message-box') || html.includes('パスワードが正しくありません') ||
html.includes('パスワードが間違って') || html.includes('アカウントが見つかりません') ||
html.includes('メールアドレスが正しくありません') || html.includes('サインインできません');
}
const hasAuthCookie = jar => jar.has('at-main') || jar.has('sess-at-main');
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
for (let step = 0; step < 4; step++) {
const d = detectAmazonChallenge(page.text, page.url, jar);
if (d) return d;
if (/\/ax\/claim\/intent/.test(page.url) || page.text.includes('アカウントを作成しましょう')) return { kind: 'auth_error' };
if (submittedPassword && isAmazonAuthError(page.text)) return { kind: 'auth_error' };
if (hasAuthCookie(jar)) return { kind: 'ok' };
const forms = parseForms(page.text);
const form = forms.find(f => 'email' in f.fields || 'password' in f.fields);
if (!form) break;
const fields = { ...form.fields };
let acted = false;
if ('email' in fields) { fields.email = loginId; acted = true; }
if ('password' in fields) { fields.password = password; acted = true; submittedPassword = true; }
if (!acted) break;
const action = new URL(form.action || page.url, page.url).toString();
page = await httpFetch(jar, action, { method: 'POST', body: new URLSearchParams(fields), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
}
const d = detectAmazonChallenge(page.text, page.url, jar);
if (d) return d;
if (/\/ax\/claim\/intent/.test(page.url) || page.text.includes('アカウントを作成しましょう')) return { kind: 'auth_error' };
if (hasAuthCookie(jar)) return { kind: 'ok' };
const stillLogin = parseForms(page.text).some(f => 'password' in f.fields);
if (submittedPassword && (stillLogin || isAmazonAuthError(page.text))) return { kind: 'auth_error' };
return { kind: 'unknown', finalPath: (() => { try { return new URL(page.url).pathname; } catch { return ''; } })() };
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
function kindleItemToBook(it, accountId) {
const asin = String(it.asin || it.ASIN || '').toUpperCase();
let author = '';
if (typeof it.author === 'string') author = it.author;
else if (Array.isArray(it.authors)) author = it.authors.map(a => typeof a === 'string' ? a : (a && a.name) || '').filter(Boolean).join(', ');
else if (Array.isArray(it.authorList)) author = it.authorList.join(', ');
const ku = !!(it.isKindleUnlimited || it.ku || /KU/i.test(String(it.membershipType || '')));
return {
title: String(it.title || it.bookTitle || it.name || '').slice(0, 300),
author: String(author || '').slice(0, 200),
asin,
coverUrl: String(it.productImage || it.coverUrl || it.imageUrl || it.cover || '').slice(0, 2000),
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
acc.last_sync_result = { fetched: 0, imported: 0, matched: 0, error: lib.error, message: 'ライブラリ取得に失敗しました（' + lib.error + '）' };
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
acc.last_sync_result = { fetched: lib.items.length, imported, matched, error: null, message: `取得 ${lib.items.length} 件（新規 ${imported} / 統合 ${matched}）` };
saveNow();
return { ok: true, status: acc.connection_status, result: acc.last_sync_result };
}
function setSyncFailure(acc, status, error, message) {
acc.connection_status = status;
acc.last_sync_at = new Date().toISOString();
acc.last_sync_result = { fetched: 0, imported: 0, matched: 0, error, message };
saveNow();
return { ok: false, status, result: acc.last_sync_result };
}
async function runKindleSync(acc) {
const plain = decryptCredential(acc.credentialEnc);
if (!plain) return setSyncFailure(acc, 'not_linked', 'no_credential', '認証情報が登録されていません');
acc.connection_status = 'syncing'; saveNow();
const jar = new CookieJar();
let login;
try { login = await amazonLogin(acc.loginId || acc.loginIdHint || '', plain, jar); }
catch (e) { return setSyncFailure(acc, 'sync_error', 'login_network_error', 'Amazonへの接続でエラーが発生しました'); }
if (login.kind === 'captcha') return setSyncFailure(acc, 'auth_error', 'captcha_required', 'AmazonのCAPTCHAのため自動ログインできませんでした。代替：ログイン済みブラウザでライブラリをエクスポートし、インポート機能で取り込んでください');
if (login.kind === 'auth_error') return setSyncFailure(acc, 'auth_error', 'invalid_credentials', 'ログインIDまたはパスワードが正しくないか、Amazon側で拒否されました');
if (login.kind === 'mfa') {
pendingMfa.set(acc.id, { jar, form: login.form, url: login.url, expires: Date.now() + 10 * 60 * 1000 });
return setSyncFailure(acc, 'twofa_pending', 'twofa_required', '2FAコードの入力待ちです（10分以内に入力してください。コードは保存されません）');
}
if (login.kind !== 'ok') return setSyncFailure(acc, 'sync_error', 'login_unknown', 'ログイン結果を確認できませんでした（想定外の画面遷移: ' + (login.finalPath || '') + '）');
try { return await finishKindleSync(acc, jar); }
catch (e) { return setSyncFailure(acc, 'sync_error', 'library_network_error', 'ライブラリ取得でエラーが発生しました'); }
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
res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream', 'Cache-Control': 'no-cache'});
fs.createReadStream(full).pipe(res);
}

const server = http.createServer(async (req, res) => {
const u = new URL(req.url, 'http://internal');
const p = u.pathname;
try {
// --- auth api ---
if (p === '/auth-api/login' && req.method === 'POST') {
const b = await readBody(req).catch(() => ({}));
if (!PASSWORD_HASH) return sendJson(res, 503, { error: 'password_not_set'});
if (!b.password ||!(await verifyPassword(String(b.password)))) return sendJson(res, 401, { error: 'invalid_password'});
const { token, expires} = createSession();
setSessionCookie(res, token, expires);
return sendJson(res, 200, { ok: true});
}
if (p === '/auth-api/session' && req.method === 'GET') {
return sendJson(res, 200, { loggedIn:!!getSession(req), passwordSet:!!PASSWORD_HASH});
}
if (p === '/auth-api/logout' && req.method === 'POST') {
const s = getSession(req);
if (s) { delete state.sessions[s.hash]; saveNow();}
clearSessionCookie(res);
return sendJson(res, 200, { ok: true});
}
// --- app api (要ログイン) ---
if (p.startsWith('/api/')) {
if (!getSession(req)) return sendJson(res, 401, { error: 'unauthorized'});
if (p === '/api/state' && req.method === 'GET') {
return sendJson(res, 200, { accounts: state.accounts.map(publicAccount), works: state.works, platforms: state.platforms, vaultReady: vaultReady() });
}
if (p === '/api/accounts' && req.method === 'POST') {
const b = await readBody(req);
if (!b.platform) return sendJson(res, 400, { error: 'platform_required'});
let credentialEnc = null;
if (b.password) {
credentialEnc = encryptCredential(String(b.password));
if (!credentialEnc) return sendJson(res, 503, { error: 'vault_not_configured', message: '暗号化ボールト（BOOKS_VAULT_KEY）が未設定のためパスワードを保存できません'});
}
const acc = { id: newId('a'), platform: String(b.platform).slice(0, 50), label: String(b.label || 'メイン').slice(0, 100),
loginId: String(b.loginId || '').slice(0, 200), loginIdHint: String(b.loginIdHint || '').slice(0, 200),
credentialEnc, connection_status: credentialEnc ? 'linked' : 'not_linked', last_sync_at: null, last_sync_result: null,
status: 'active', createdAt: new Date().toISOString()};
state.accounts.push(acc); saveNow();
return sendJson(res, 200, { account: publicAccount(acc) });
}
const accCred = /^\/api\/accounts\/([A-Za-z0-9_]+)\/credential$/.exec(p);
if (accCred && req.method === 'PUT') {
const acc = state.accounts.find(a => a.id === accCred[1]);
if (!acc) return sendJson(res, 404, { error: 'not_found'});
const b = await readBody(req);
if (typeof b.loginId === 'string') acc.loginId = b.loginId.slice(0, 200);
if (b.password) {
const enc = encryptCredential(String(b.password));
if (!enc) return sendJson(res, 503, { error: 'vault_not_configured'});
acc.credentialEnc = enc;
}
acc.connection_status = acc.credentialEnc ? 'linked' : 'not_linked';
acc.last_sync_result = null;
saveNow();
return sendJson(res, 200, { account: publicAccount(acc) });
}
if (accCred && req.method === 'DELETE') {
const acc = state.accounts.find(a => a.id === accCred[1]);
if (!acc) return sendJson(res, 404, { error: 'not_found'});
acc.credentialEnc = null;
acc.connection_status = 'not_linked';
acc.last_sync_result = null;
pendingMfa.delete(acc.id);
saveNow();
return sendJson(res, 200, { account: publicAccount(acc) });
}
const accSync = /^\/api\/accounts\/([A-Za-z0-9_]+)\/sync$/.exec(p);
if (accSync && req.method === 'POST') {
const acc = state.accounts.find(a => a.id === accSync[1]);
if (!acc) return sendJson(res, 404, { error: 'not_found'});
if (!acc.credentialEnc) return sendJson(res, 400, { error: 'no_credential', message: '先にログインIDとパスワードを登録してください'});
if (syncBusy) return sendJson(res, 409, { error: 'sync_busy', message: '別の同期が実行中です（同期は直列実行のみ）'});
if (acc.platform !== 'kindle') {
acc.last_sync_at = new Date().toISOString();
acc.last_sync_result = { fetched: 0, imported: 0, matched: 0, error: 'scraper_not_implemented', message: 'このプラットフォームの自動同期は未実装です。ブラウザ側エクスポート→インポートをご利用ください' };
saveNow();
return sendJson(res, 501, { ok: false, status: acc.connection_status, result: acc.last_sync_result });
}
syncBusy = true;
try { const r = await runKindleSync(acc); return sendJson(res, 200, r); }
finally { syncBusy = false; }
}
const accSync2fa = /^\/api\/accounts\/([A-Za-z0-9_]+)\/sync\/2fa$/.exec(p);
if (accSync2fa && req.method === 'POST') {
const acc = state.accounts.find(a => a.id === accSync2fa[1]);
if (!acc) return sendJson(res, 404, { error: 'not_found'});
const pend = pendingMfa.get(acc.id);
if (!pend || Date.now() > pend.expires) { pendingMfa.delete(acc.id); return sendJson(res, 410, { error: 'twofa_expired', message: '2FA待ちセッションが期限切れです。同期をやり直してください'}); }
if (syncBusy) return sendJson(res, 409, { error: 'sync_busy'});
const b = await readBody(req);
const code = String(b.code || '').replace(/\s/g, '');
if (!code) return sendJson(res, 400, { error: 'code_required'});
syncBusy = true;
try {
const fields = { ...pend.form.fields, otpCode: code, rememberDevice: 'true' };
const action = new URL(pend.form.action || pend.url, pend.url).toString();
const page = await httpFetch(pend.jar, action, { method: 'POST', body: new URLSearchParams(fields), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
pendingMfa.delete(acc.id); // コードもセッションも使い切り。コード自体は保存していない
const d = detectAmazonChallenge(page.text, page.url, pend.jar);
if (d && d.kind === 'captcha') return sendJson(res, 200, setSyncFailure(acc, 'auth_error', 'captcha_required', 'CAPTCHAのため続行できませんでした'));
if (isAmazonAuthError(page.text) || /\/ap\/mfa|\/ax\/claim/.test(page.url) || !hasAuthCookie(pend.jar)) return sendJson(res, 200, setSyncFailure(acc, 'auth_error', 'twofa_failed', '2FAコードが正しくないか、認証に失敗しました'));
const r = await finishKindleSync(acc, pend.jar);
return sendJson(res, 200, r);
} catch (e) {
return sendJson(res, 200, setSyncFailure(acc, 'sync_error', 'twofa_network_error', '2FA続行でエラーが発生しました'));
} finally { syncBusy = false; }
}
const accDel = /^\/api\/accounts\/([A-Za-z0-9_]+)$/.exec(p);
if (accDel && req.method === 'DELETE') {
state.accounts = state.accounts.filter(a => a.id!== accDel[1]);
pendingMfa.delete(accDel[1]);
for (const w of state.works) for (const h of w.holdings) if (h.accountId === accDel[1]) h.accountId = null;
saveNow();
return sendJson(res, 200, { ok: true});
}
if (p === '/api/books' && req.method === 'POST') {
const b = await readBody(req);
if (!b.title) return sendJson(res, 400, { error: 'title_required'});
const r = upsertBook(b); saveNow();
return sendJson(res, 200, { work: r.work, matched: r.matched});
}
if (p === '/api/import' && req.method === 'POST') {
const b = await readBody(req);
const items = Array.isArray(b.items)? b.items: [];
if (!items.length) return sendJson(res, 400, { error: 'no_items'});
let imported = 0, matchedExisting = 0;
for (const it of items.slice(0, 5000)) {
if (!it ||!it.title) continue;
const r = upsertBook(it);
if (r.matched) matchedExisting++; else imported++;
}
saveNow();
return sendJson(res, 200, { imported, matchedExisting, total: state.works.length});
}
const workId = /^\/api\/works\/([A-Za-z0-9_]+)$/.exec(p);
if (workId && req.method === 'PUT') {
const w = state.works.find(x => x.id === workId[1]);
if (!w) return sendJson(res, 404, { error: 'not_found'});
const b = await readBody(req);
for (const k of ['title', 'author', 'series', 'volume', 'isbn', 'asin', 'publisher', 'coverUrl']) {
if (typeof b[k] === 'string') w[k] = b[k].slice(0, 2000);
}
saveNow();
return sendJson(res, 200, { work: w});
}
if (workId && req.method === 'DELETE') {
state.works = state.works.filter(x => x.id!== workId[1]);
saveNow();
return sendJson(res, 200, { ok: true});
}
const holdDel = /^\/api\/works\/([A-Za-z0-9_]+)\/holdings\/([A-Za-z0-9_]+)$/.exec(p);
if (holdDel && req.method === 'DELETE') {
const w = state.works.find(x => x.id === holdDel[1]);
if (w) w.holdings = w.holdings.filter(h => h.id!== holdDel[2]);
saveNow();
return sendJson(res, 200, { ok: true});
}
if (p === '/api/platforms' && req.method === 'PUT') {
const b = await readBody(req);
if (b.platforms && typeof b.platforms === 'object') state.platforms = b.platforms;
saveNow();
return sendJson(res, 200, { ok: true});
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
server.listen(PORT, () => console.log(`books server listening on ${PORT}`));
