// 共通本棚 books.parumenn.com — 認証 + 本棚APIサーバ（依存ゼロの node 単体）
// 流儀は link/auth/server.mjs に合わせる:
// - パスワードは scrypt (PHC文字列) で検証。平文・ハッシュは Git に入れず k8s Secret から env 注入
// - サーバ側セッション（トークン本体は Cookie のみ、保存は SHA-256 ハッシュ）
// - Cookie: __Host-booksadmin / HttpOnly / Secure / SameSite=Lax、絶対期限30日・アイドル7日
// - 状態は DATA_DIR/state.json に永続化（hostPath PV）
// 本棚データ（Work / Edition / Holding の3層）は works[].holdings[] として保持し、
// 取り込み時は ISBN > ASIN > タイトル+著者の正規化一致 で既存 Work に統合する。
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath} from 'node:url';

const PORT = Number(process.env.PORT || 8080);
const DATA_DIR = process.env.DATA_DIR || '/data';
const STATIC_DIR = process.env.STATIC_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'app');
const PASSWORD_HASH = process.env.BOOKS_ADMIN_PASSWORD_HASH || '';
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
acc = { id: newId('a'), platform: h.platform, label: String(h.accountLabel).slice(0, 100), loginIdHint: '', status: 'active', createdAt: new Date().toISOString()};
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
return sendJson(res, 200, { accounts: state.accounts, works: state.works, platforms: state.platforms});
}
if (p === '/api/accounts' && req.method === 'POST') {
const b = await readBody(req);
if (!b.platform) return sendJson(res, 400, { error: 'platform_required'});
const acc = { id: newId('a'), platform: String(b.platform).slice(0, 50), label: String(b.label || 'メイン').slice(0, 100), loginIdHint: String(b.loginIdHint || '').slice(0, 200), status: 'active', createdAt: new Date().toISOString()};
state.accounts.push(acc); saveNow();
return sendJson(res, 200, { account: acc});
}
const accDel = /^\/api\/accounts\/([A-Za-z0-9_]+)$/.exec(p);
if (accDel && req.method === 'DELETE') {
state.accounts = state.accounts.filter(a => a.id!== accDel[1]);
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
