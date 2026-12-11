// ここにゃす リンクサイト管理ページ用 認証バックエンド
// MyBoard (board.parumenn.com) の認証方式に倣った単一管理者向け実装:
//  - パスワードログイン（ハッシュは k8s Secret の環境変数で受け取る）
//  - パスキー (WebAuthn) 登録/ログイン（ユーザーネームレス、RP ID = parumenn.com）
//  - サーバ側セッション（トークン本体は Cookie のみ、保存は HMAC ハッシュ）
//  - Cookie: __Host-linkadmin / HttpOnly / Secure / SameSite=Lax、絶対期限30日・アイドル7日
//  - パスキー追加/削除には再認証 (step-up, 5分) を要求
// 依存パッケージなし (Node 標準ライブラリのみ)。状態は DATA_DIR/state.json に永続化。
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const PORT = Number(process.env.PORT || 8080);
const RP_ID = process.env.RP_ID || 'parumenn.com';
const RP_NAME = process.env.RP_NAME || 'ここにゃす管理ページ';
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS ||
  'https://go.parumenn.com,https://xn--28j2a2bwg7em2vmhs219bu3ub.parumenn.com')
  .split(',').map(s => s.trim()).filter(Boolean);
const PASSWORD_HASH = process.env.LINK_ADMIN_PASSWORD_HASH || '';
const AUTH_SECRET = process.env.AUTH_SECRET || '';
const DATA_DIR = process.env.DATA_DIR || '/data';
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const COOKIE_NAME = '__Host-linkadmin';
const SESSION_TTL_MS = 30 * 24 * 3600 * 1000;
const SESSION_IDLE_MS = 7 * 24 * 3600 * 1000;
const STEP_UP_WINDOW_MS = 5 * 60 * 1000;
const CHALLENGE_TTL_MS = 10 * 60 * 1000;
const ADMIN_USER_ID = Buffer.from('link-admin', 'utf8');// FB (管理ページのフィードバック) を保存できるテナント。状態は state.fb[tenant][post_id] に集約する
const FB_TENANTS = (process.env.TENANTS || 'kokonyasu,mugi,nemu,soruto,tsuku,siromiya,otel,crache,romu,muse5,muse6,muse7,muse8')
  .split(',').map(x => x.trim()).filter(Boolean);
const FB_POST_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const FB_TEXT_MAX = 4000;
// FB kinds: request (fix it) / praise (positive, no action) /
// caution (negative but no fix wanted; keep in mind for the future).
const FB_KINDS = ['request', 'praise', 'caution'];
const fbKindOf = v => FB_KINDS.includes(v)? v: 'request';
const CAPTION_MAX = 4000;
// Post-now requests (admin console -> the tenant agent's bridge thread).
// Tenant (public slug) -> bridge thread id mapping comes from env BRIDGE_THREADS (JSON).
// The common bridge token comes from env BRIDGE_TOKEN (k8s Secret link-auth-secret; never in Git).
const BRIDGE_API_URL = (process.env.BRIDGE_API_URL || 'https://bridge.parumenn.com').replace(/\/+$/, '');
const BRIDGE_TOKEN = process.env.BRIDGE_TOKEN || '';
const BRIDGE_THREADS = (() => { try { return JSON.parse(process.env.BRIDGE_THREADS || '{}'); } catch { return {}; } })();
const POSTNOW_WINDOW_MS = 30 * 60 * 1000;
// Tenant product/post data lives in the platform DB (item-users), which
// is the single source of truth. The legacy per-tenant data.json files
// were retired in the 2026-12 migration; nothing reads them anymore.
// fetchTenantData() below returns the data.json-shaped document for a
// tenant from item-users' internal endpoint.
// Member list for the admin console: item-users holds the member data and
// only accepts server-to-server calls with the shared INTERNAL_TOKEN
// (k8s Secrets; never in Git, never exposed to the browser). The admin
// session is verified here before proxying.
const ITEM_USERS_API_URL = (process.env.ITEM_USERS_API_URL || 'http://item-users-svc:8080').replace(/\/+$/, '');
const INTERNAL_TOKEN = process.env.INTERNAL_TOKEN || '';
const ADMIN_USER_NAME = 'admin@go.parumenn.com';

// Full tenant document (profile/products/posts, data.json shape) from
// item-users. Returns null when the tenant is unknown or the lookup
// fails, so callers can treat it exactly like a missing data.json.
async function fetchTenantData(tenant) {
  if (!INTERNAL_TOKEN) return null;
  try {
    const r = await fetch(`${ITEM_USERS_API_URL}/api/v1/internal/tenant-data?tenant=${encodeURIComponent(tenant)}`, {
      headers: { 'x-internal-token': INTERNAL_TOKEN, 'X-Item-Client': '1' },
    });
    if (!r.ok) return null;
    return await r.json();
  } catch (e) {
    console.error('tenant-data fetch failed', tenant, e && e.message);
    return null;
  }
}

// ---------- small helpers ----------
const b64url = buf => Buffer.from(buf).toString('base64url');
const b64urlDecode = s => Buffer.from(String(s), 'base64url');
const sha256 = buf => crypto.createHash('sha256').update(buf).digest();
const randomToken = (bytes = 32) => b64url(crypto.randomBytes(bytes));
const nowIso = () => new Date().toISOString();

function tokenHash(token) {
  return crypto.createHmac('sha256', AUTH_SECRET || 'insecure-dev-secret')
    .update(token).digest('hex');
}

// ---------- minimal CBOR decoder (WebAuthn で必要な型のみ) ----------
function cborDecode(buf, offset = 0) {
  const first = buf[offset];
  const major = first >> 5;
  const ai = first & 0x1f;
  let pos = offset + 1;
  let arg;
  if (ai < 24) arg = ai;
  else if (ai === 24) { arg = buf[pos]; pos += 1; }
  else if (ai === 25) { arg = buf.readUInt16BE(pos); pos += 2; }
  else if (ai === 26) { arg = buf.readUInt32BE(pos); pos += 4; }
  else if (ai === 27) { arg = Number(buf.readBigUInt64BE(pos)); pos += 8; }
  else if (ai === 31) arg = -1; // indefinite (map/array の break は呼び出し側で処理)
  else throw new Error('cbor: unsupported additional info');
  switch (major) {
    case 0: return { value: arg, next: pos };
    case 1: return { value: -1 - arg, next: pos };
    case 2: return { value: buf.subarray(pos, pos + arg), next: pos + arg };
    case 3: return { value: buf.subarray(pos, pos + arg).toString('utf8'), next: pos + arg };
    case 4: {
      const arr = [];
      if (arg === -1) {
        while (buf[pos] !== 0xff) { const r = cborDecode(buf, pos); arr.push(r.value); pos = r.next; }
        return { value: arr, next: pos + 1 };
      }
      for (let i = 0; i < arg; i++) { const r = cborDecode(buf, pos); arr.push(r.value); pos = r.next; }
      return { value: arr, next: pos };
    }
    case 5: {
      const map = new Map();
      if (arg === -1) {
        while (buf[pos] !== 0xff) {
          const k = cborDecode(buf, pos); const v = cborDecode(buf, k.next);
          map.set(k.value, v.value); pos = v.next;
        }
        return { value: map, next: pos + 1 };
      }
      for (let i = 0; i < arg; i++) {
        const k = cborDecode(buf, pos); const v = cborDecode(buf, k.next);
        map.set(k.value, v.value); pos = v.next;
      }
      return { value: map, next: pos };
    }
    case 7: {
      if (ai === 20) return { value: false, next: pos };
      if (ai === 21) return { value: true, next: pos };
      if (ai === 22) return { value: null, next: pos };
      if (ai === 25) { // float16 (上で読み済みの値)
        const u = arg; const sign = (u & 0x8000) ? -1 : 1; const exp = (u >> 10) & 0x1f; const frac = u & 0x3ff;
        const val = exp === 0 ? sign * (frac / 1024) * Math.pow(2, -14)
          : exp === 31 ? (frac ? NaN : sign * Infinity)
          : sign * (1 + frac / 1024) * Math.pow(2, exp - 15);
        return { value: val, next: pos };
      }
      if (ai === 26) return { value: buf.readFloatBE(offset + 1), next: pos };
      if (ai === 27) return { value: buf.readDoubleBE(offset + 1), next: pos };
      return { value: arg, next: pos }; // simple value
    }
    default: throw new Error('cbor: unsupported major type');
  }
}

// ---------- password (scrypt, PHC 文字列形式) ----------
// 形式: $scrypt$ln=14,r=8,p=1$<salt base64>$<hash base64>
function scryptAsync(password, salt, keylen, params) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, params, (err, key) => err ? reject(err) : resolve(key));
  });
}
async function verifyPassword(phc, password) {
  try {
    const m = /^\$scrypt\$ln=(\d+),r=(\d+),p=(\d+)\$([A-Za-z0-9+/=]+)\$([A-Za-z0-9+/=]+)$/.exec(phc || '');
    if (!m) return false;
    const params = { N: 2 ** Number(m[1]), r: Number(m[2]), p: Number(m[3]), maxmem: 128 * 1024 * 1024 };
    const salt = Buffer.from(m[4], 'base64');
    const expected = Buffer.from(m[5], 'base64');
    const derived = await scryptAsync(password, salt, expected.length, params);
    return crypto.timingSafeEqual(derived, expected);
  } catch { return false; }
}
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scryptAsync(password, salt, 64, { N: 2 ** 14, r: 8, p: 1, maxmem: 128 * 1024 * 1024 });
  return `$scrypt$ln=14,r=8,p=1$${salt.toString('base64')}$${key.toString('base64')}`;
}

// ---------- state store ----------
let state = { passkeys: [], sessions: {}, fb: {}, postnow: {}, fb_requests: {}, fb_general: {}, fb_kinds: {}, fb_history: {} };
function loadState() {
  try {
    const raw = fs.readFileSync(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.passkeys) && parsed.sessions) {
      state = {
        passkeys: parsed.passkeys,
        sessions: parsed.sessions,
        fb: (parsed.fb && typeof parsed.fb === 'object' && !Array.isArray(parsed.fb)) ? parsed.fb : {},
        postnow: (parsed.postnow && typeof parsed.postnow === 'object' && !Array.isArray(parsed.postnow)) ? parsed.postnow : {},
        fb_requests: (parsed.fb_requests && typeof parsed.fb_requests === 'object' && !Array.isArray(parsed.fb_requests)) ? parsed.fb_requests : {},
        fb_general: (parsed.fb_general && typeof parsed.fb_general === 'object' && !Array.isArray(parsed.fb_general)) ? parsed.fb_general : {},
        fb_kinds: (parsed.fb_kinds && typeof parsed.fb_kinds === 'object' && !Array.isArray(parsed.fb_kinds)) ? parsed.fb_kinds : {},
        fb_history: (parsed.fb_history && typeof parsed.fb_history === 'object' && !Array.isArray(parsed.fb_history)) ? parsed.fb_history : {},
      };
    }
  } catch { /* 初回は空で開始 */ }
}
function saveState() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = STATE_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state), { mode: 0o600 });
  fs.renameSync(tmp, STATE_FILE);
}
loadState();
// FB 送信済み履歴 (state.fb_history[tenant][post_id] = [{ text, sent_at, kind, flag }]) の
// 初期化と、旧仕様の残渣掃除。旧仕様では送信のたびに本文を下書き (state.fb) へ書き戻して
// いたため、管理画面の入力欄に送信済み本文が残り続けていた。最新の送信済みと同一文の
// 下書きは「送信済みの残り」とみなして削除し、履歴が無い投稿は最新の送信済みから履歴を起こす。
function normalizeFbState() {
  if (!state.fb_history || typeof state.fb_history !== 'object' || Array.isArray(state.fb_history)) state.fb_history = {};
  for (const [tenant, reqs] of Object.entries(state.fb_requests || {})) {
    if (!reqs || typeof reqs !== 'object') continue;
    for (const [postId, entry] of Object.entries(reqs)) {
      if (!entry || typeof entry.text !== 'string' || !entry.sent_at) continue;
      if (!state.fb_history[tenant]) state.fb_history[tenant] = {};
      const hist = Array.isArray(state.fb_history[tenant][postId]) ? state.fb_history[tenant][postId] : [];
      if (!hist.some(e => e && e.sent_at === entry.sent_at)) {
        hist.push({ text: entry.text, sent_at: entry.sent_at, kind: entry.kind || 'request', flag: entry.flag || 'unread', ...(entry.flag_at ? { flag_at: entry.flag_at } : {}) });
        hist.sort((a, b) => Date.parse(a.sent_at) - Date.parse(b.sent_at));
        state.fb_history[tenant][postId] = hist.slice(-50);
      }
      const draft = state.fb && state.fb[tenant] && state.fb[tenant][postId];
      if (draft && draft.text === entry.text) delete state.fb[tenant][postId];
    }
  }
}
normalizeFbState();

// ---------- sessions (MyBoard 方式: トークンのハッシュだけを保存) ----------
function createSession(authMethod, req) {
  const token = randomToken();
  const hash = tokenHash(token);
  const expires = new Date(Date.now() + SESSION_TTL_MS);
  state.sessions[hash] = {
    created_at: nowIso(),
    expires_at: expires.toISOString(),
    last_seen_at: nowIso(),
    step_up_at: null,
    auth_method: authMethod,
    ip: req.socket.remoteAddress || '',
    user_agent: req.headers['user-agent'] || '',
  };
  saveState();
  return { token, hash, expires };
}
function findSession(token) {
  if (!token) return null;
  const hash = tokenHash(token);
  const s = state.sessions[hash];
  if (!s) return null;
  const now = Date.now();
  if (now > Date.parse(s.expires_at) || now - Date.parse(s.last_seen_at) > SESSION_IDLE_MS) {
    delete state.sessions[hash];
    saveState();
    return null;
  }
  if (now - Date.parse(s.last_seen_at) >= 60000) {
    s.last_seen_at = nowIso();
    saveState();
  }
  return { hash, ...s };
}
function deleteSession(token) {
  if (!token) return;
  const hash = tokenHash(token);
  if (state.sessions[hash]) { delete state.sessions[hash]; saveState(); }
}
function setSessionCookie(res, token, expires) {
  res.setHeader('Set-Cookie',
    `${COOKIE_NAME}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Expires=${expires.toUTCString()}`);
}
function clearSessionCookie(res) {
  res.setHeader('Set-Cookie',
    `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Expires=${new Date(0).toUTCString()}`);
}
function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}
function requireSession(req) {
  const token = parseCookies(req)[COOKIE_NAME];
  const session = findSession(token);
  return session ? { token, hash: session.hash, session } : null;
}
function assertStepUp(session) {
  const at = session.step_up_at ? Date.parse(session.step_up_at) : 0;
  return at && Date.now() - at <= STEP_UP_WINDOW_MS;
}
function markStepUp(sessionHash) {
  const s = state.sessions[sessionHash];
  if (s) { s.step_up_at = nowIso(); saveState(); }
}

// ---------- WebAuthn ----------
const RP_HASH = sha256(Buffer.from(RP_ID, 'utf8'));
// challenges: key = challenge文字列, value = { kind, sessionHash, expires }
const challenges = new Map();
function saveChallenge(challenge, kind, sessionHash = null) {
  challenges.set(challenge, { kind, sessionHash, expires: Date.now() + CHALLENGE_TTL_MS });
}
function takeChallenge(challenge, kind, sessionHash) {
  const c = challenges.get(challenge);
  if (!c) return false;
  challenges.delete(challenge);
  if (c.expires < Date.now() || c.kind !== kind) return false;
  if (sessionHash !== undefined && c.sessionHash !== sessionHash) return false;
  return true;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of challenges) if (v.expires < now) challenges.delete(k);
}, 60000).unref();

function parseClientData(response) {
  const json = JSON.parse(b64urlDecode(response.clientDataJSON).toString('utf8'));
  if (json.crossOrigin === true) throw new Error('cross_origin');
  return json;
}
function checkClientData(json, expectedType, expectedChallenge) {
  if (json.type !== expectedType) throw new Error('bad_type');
  if (json.challenge !== expectedChallenge) throw new Error('bad_challenge');
  if (!ALLOWED_ORIGINS.includes(json.origin)) throw new Error('bad_origin');
}
function parseAuthData(buf) {
  if (buf.length < 37) throw new Error('authdata_short');
  const rpIdHash = buf.subarray(0, 32);
  const flags = buf[32];
  const signCount = buf.readUInt32BE(33);
  if (!rpIdHash.equals(RP_HASH)) throw new Error('bad_rpid');
  if (!(flags & 0x01)) throw new Error('up_missing');
  const out = { flags, signCount, backedUp: !!(flags & 0x10), deviceType: (flags & 0x08) ? 'multiDevice' : 'singleDevice' };
  if (flags & 0x40) { // AT: attested credential data
    let pos = 37 + 16; // aaguid
    const credIdLen = buf.readUInt16BE(pos); pos += 2;
    out.credentialId = buf.subarray(pos, pos + credIdLen); pos += credIdLen;
    if (out.credentialId.length > 1023) throw new Error('credid_too_long');
    const cose = cborDecode(buf, pos);
    out.coseKey = cose.value;
    out.coseBytes = buf.subarray(pos, cose.next);
  }
  return out;
}
function coseToJwk(coseKey) {
  const kty = coseKey.get(1);
  const alg = coseKey.get(3);
  if (kty === 1) { // OKP (Ed25519)
    return { jwk: { kty: 'OKP', crv: 'Ed25519', x: b64url(coseKey.get(-2)) }, alg };
  }
  if (kty === 2) { // EC2 (P-256)
    const crv = coseKey.get(-1);
    if (crv !== 1) throw new Error('unsupported_curve');
    return { jwk: { kty: 'EC', crv: 'P-256', x: b64url(coseKey.get(-2)), y: b64url(coseKey.get(-3)) }, alg };
  }
  if (kty === 3) { // RSA
    return { jwk: { kty: 'RSA', n: b64url(coseKey.get(-1)), e: b64url(coseKey.get(-2)) }, alg };
  }
  throw new Error('unsupported_kty');
}
function verifySignature(coseKey, data, signature) {
  const { jwk, alg } = coseToJwk(coseKey);
  const key = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  if (alg === -8) return crypto.verify(null, data, key, signature);
  if (alg === -7) return crypto.verify('sha256', data, { key, dsaEncoding: 'ieee-p1363' }, signature);
  if (alg === -37) return crypto.verify('sha256', data, { key, padding: crypto.constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 }, signature);
  if (alg === -257) return crypto.verify('sha256', data, { key, padding: crypto.constants.RSA_PKCS1_V1_5_PADDING }, signature);
  throw new Error('unsupported_alg');
}
// 登録レスポンスの検証。成功したら保存用クレデンシャル情報を返す。
function verifyRegistration(response, expectedChallenge) {
  const clientData = parseClientData(response);
  checkClientData(clientData, 'webauthn.create', expectedChallenge);
  const attObj = cborDecode(b64urlDecode(response.attestationObject)).value;
  const authData = parseAuthData(attObj.get('authData'));
  if (!authData.coseKey) throw new Error('no_attested_credential');
  coseToJwk(authData.coseKey); // 対応形式か事前確認
  return {
    credential_id: b64url(authData.credentialId),
    public_key_cose: b64url(authData.coseBytes),
    sign_count: authData.signCount,
    credential_device_type: authData.deviceType,
    backed_up: authData.backedUp,
  };
}
// 認証レスポンスの検証。passkey は保存済みレコード。
function verifyAssertion(response, expectedChallenge, passkey) {
  const clientData = parseClientData(response);
  checkClientData(clientData, 'webauthn.get', expectedChallenge);
  const authDataRaw = b64urlDecode(response.authenticatorData);
  const authData = parseAuthData(authDataRaw);
  const clientDataHash = sha256(b64urlDecode(response.clientDataJSON));
  const signed = Buffer.concat([authDataRaw, clientDataHash]);
  const coseKey = cborDecode(b64urlDecode(passkey.public_key_cose)).value;
  const ok = verifySignature(coseKey, signed, b64urlDecode(response.signature));
  if (!ok) throw new Error('bad_signature');
  return { newCounter: authData.signCount };
}
function registrationOptions(sessionHash) {
  const challenge = randomToken();
  saveChallenge(challenge, 'register', sessionHash);
  return {
    challenge,
    rp: { name: RP_NAME, id: RP_ID },
    user: { id: b64url(ADMIN_USER_ID), name: ADMIN_USER_NAME, displayName: RP_NAME },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -37 }, { type: 'public-key', alg: -8 }],
    timeout: 60000,
    attestation: 'none',
    excludeCredentials: state.passkeys.map(p => ({ id: p.credential_id, type: 'public-key' })),
    authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'preferred' },
  };
}
function authenticationOptions(kind, sessionHash, allowCredentials) {
  const challenge = randomToken();
  saveChallenge(challenge, kind, sessionHash);
  return {
    challenge,
    rpId: RP_ID,
    timeout: 60000,
    userVerification: 'preferred',
    allowCredentials: allowCredentials || [],
  };
}

// ---------- HTTP ----------
function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > 128 * 1024) { reject(new Error('too_large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); }
      catch { reject(new Error('bad_json')); }
    });
    req.on('error', reject);
  });
}
// MyBoard と同じ: ログイン試行は IP あたり 30回/10分
const loginHits = new Map();
function hitLoginRateLimit(ip) {
  const now = Date.now();
  const arr = (loginHits.get(ip) || []).filter(t => now - t < 600000);
  arr.push(now);
  loginHits.set(ip, arr);
  return arr.length <= 30;
}
function clientIp(req) {
  // F-07: never trust the client-supplied FIRST X-Forwarded-For value.
  // Cloudflare and our ingress APPEND to XFF ($proxy_add_x_forwarded_for),
  // so a client can prepend a fake hop and rotate it to defeat the login
  // rate limit. Prefer CF-Connecting-IP (set by Cloudflare on our proxied
  // hosts); otherwise use the LAST XFF element, the hop appended by our
  // own ingress.
  const cf = String(req.headers['cf-connecting-ip'] || '').trim();
  if (cf) return cf;
  const parts = String(req.headers['x-forwarded-for'] || '').split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length) return parts[parts.length - 1];
  return req.socket.remoteAddress || '';
}
function checkOriginHeader(req) {
  const origin = req.headers.origin;
  if (origin && !ALLOWED_ORIGINS.includes(origin)) return false;
  return true;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  try {
    // nginx auth_request 用: セッションが有効なら 200、無効なら 401
    if (req.method === 'GET' && p === '/check') {
      const auth = requireSession(req);
      if (!auth) return sendJson(res, 401, { ok: false });
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'GET' && p === '/healthz') return sendJson(res, 200, { ok: true });
    if (req.method === 'GET' && p === '/config') {
      // ログイン画面が「パスワード未設定」を判定するための公開情報
      return sendJson(res, 200, { password_set: !!PASSWORD_HASH, passkeys_registered: state.passkeys.length });
    }

    // Tenant data relayed by the bridge hub (agent side), same auth
    // pattern as /internal/fb-flag. The hub's GET /site/data serves
    // this document to the tenant agent; the data itself comes from
    // item-users (platform DB), never from data.json files.
    if (req.method === 'GET' && p.startsWith('/internal/tenant-data/')) {
      const hdr = req.headers.authorization || '';
      const tok = hdr.startsWith('Bearer ') ? hdr.slice(7) : '';
      const expected = Buffer.from(BRIDGE_TOKEN || '');
      const given = Buffer.from(tok);
      if (!BRIDGE_TOKEN || given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
        return sendJson(res, 401, { error: 'unauthorized' });
      }
      const tenant = decodeURIComponent(p.slice('/internal/tenant-data/'.length));
      if (!FB_TENANTS.includes(tenant)) return sendJson(res, 404, { error: 'unknown_tenant', message: '対象アカウントが見つかりません' });
      const data = await fetchTenantData(tenant);
      if (!data) return sendJson(res, 502, { error: 'tenant_data_unavailable', message: 'テナントデータを取得できませんでした' });
      return sendJson(res, 200, data);
    }

    // Tenant data for the admin console: the console reads the full
    // tenant document (all post statuses) through this session-checked
    // proxy instead of the retired static data.json files.
    if (req.method === 'GET' && p.startsWith('/tenant-data/')) {
      const auth = requireSession(req);
      if (!auth) return sendJson(res, 401, { error: 'unauthorized' });
      const tenant = decodeURIComponent(p.slice('/tenant-data/'.length));
      if (!FB_TENANTS.includes(tenant)) return sendJson(res, 404, { error: 'unknown_tenant', message: '対象アカウントが見つかりません' });
      const data = await fetchTenantData(tenant);
      if (!data) return sendJson(res, 502, { error: 'tenant_data_unavailable', message: 'テナントデータを取得できませんでした' });
      return sendJson(res, 200, data);
    }

    // Post-now state snapshot for the orchestrator watchdog (server
    // side, same Bearer bridge-token auth as /internal/tenant-data).
    // Lets the watchdog detect requests stuck in requested/read and
    // re-notify the agent + escalate to the orchestrator.
    if (req.method === 'GET' && p === '/internal/postnow-state') {
      const hdr = req.headers.authorization || '';
      const tok = hdr.startsWith('Bearer ') ? hdr.slice(7) : '';
      const expected = Buffer.from(BRIDGE_TOKEN || '');
      const given = Buffer.from(tok);
      if (!BRIDGE_TOKEN || given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
        return sendJson(res, 401, { error: 'unauthorized' });
      }
      const postnow = {};
      for (const [tenant, entries] of Object.entries(state.postnow || {})) {
        postnow[tenant] = {};
        for (const [pid, v] of Object.entries(entries || {})) {
          if (!v) continue;
          postnow[tenant][pid] = {
            requested_at: v.requested_at || null,
            status: ['requested', 'read', 'done'].includes(v.status) ? v.status : 'requested',
            read_at: v.read_at || null,
            done_at: v.done_at || null,
          };
        }
      }
      return sendJson(res, 200, { ok: true, postnow });
    }

    if (req.method === 'POST') {
      if (!checkOriginHeader(req)) return sendJson(res, 403, { error: 'forbidden_origin' });
      const body = await readBody(req).catch(() => null);
      if (body === null) return sendJson(res, 400, { error: 'bad_json' });

      if (p === '/login') {
        if (!PASSWORD_HASH) return sendJson(res, 503, { error: 'password_not_set', message: 'パスワードが未設定です。管理者に設定を依頼してください。' });
        if (!hitLoginRateLimit(clientIp(req))) return sendJson(res, 429, { error: 'too_many_requests' });
        if (typeof body.password !== 'string' || !(await verifyPassword(PASSWORD_HASH, body.password))) {
          return sendJson(res, 401, { error: 'invalid_credentials', message: 'パスワードが正しくありません' });
        }
        const s = createSession('password', req);
        setSessionCookie(res, s.token, s.expires);
        return sendJson(res, 200, { ok: true });
      }

      if (p === '/logout') {
        const token = parseCookies(req)[COOKIE_NAME];
        deleteSession(token);
        clearSessionCookie(res);
        return sendJson(res, 200, { ok: true });
      }

      // パスキーログイン（ユーザーネームレス）
      if (p === '/passkeys/login/options') {
        return sendJson(res, 200, authenticationOptions('auth', null, []));
      }
      if (p === '/passkeys/login/verify') {
        const response = body.response;
        if (!response || !response.id) return sendJson(res, 400, { error: 'bad_request' });
        const passkey = state.passkeys.find(pk => pk.credential_id === response.id);
        if (!passkey) return sendJson(res, 400, { error: 'no_passkeys', message: 'パスキーが登録されていません' });
        let presentedChallenge = null;
        try { presentedChallenge = parseClientData(response).challenge; } catch { /* 下で失敗扱い */ }
        if (!presentedChallenge || !takeChallenge(presentedChallenge, 'auth', null)) {
          return sendJson(res, 400, { error: 'challenge_expired', message: 'チャレンジの有効期限が切れました。もう一度お試しください' });
        }
        const userHandle = response.userHandle;
        if (userHandle) {
          const handleStr = b64urlDecode(userHandle).toString('utf8');
          if (handleStr !== ADMIN_USER_ID.toString('utf8')) return sendJson(res, 400, { error: 'no_passkeys' });
        }
        try {
          const info = verifyAssertion(response, presentedChallenge, passkey);
          passkey.sign_count = info.newCounter;
          passkey.last_used_at = nowIso();
          saveState();
        } catch {
          return sendJson(res, 400, { error: 'verification_failed', message: 'パスキーの検証に失敗しました' });
        }
        const s = createSession('passkey', req);
        setSessionCookie(res, s.token, s.expires);
        return sendJson(res, 200, { ok: true });
      } // FB flag update relayed by the bridge hub (agent side). The hub
// authenticates the agent with its own site token and calls this
// with the common bridge token; no admin session is involved.
// Only request-kind FBs are flaggable; praise/caution count as
// done from the start.
if (p === '/internal/fb-flag') {
const hdr = req.headers.authorization || '';
const tok = hdr.startsWith('Bearer ')? hdr.slice(7): '';
const expected = Buffer.from(BRIDGE_TOKEN || '');
const given = Buffer.from(tok);
if (!BRIDGE_TOKEN || given.length!== expected.length ||!crypto.timingSafeEqual(given, expected)) {
return sendJson(res, 401, { error: 'unauthorized'});
}
const tenant = typeof body.tenant === 'string'? body.tenant: '';
if (!FB_TENANTS.includes(tenant)) return sendJson(res, 404, { error: 'unknown_tenant', message: '対象アカウントが見つかりません'});
const flag = body.flag;
if (!['unread', 'working', 'done'].includes(flag)) {
return sendJson(res, 400, { error: 'bad_flag', message: 'flagが不正です'});
}
const applyFlag = (entry, extraEntries) => {
if ((entry.kind || 'request')!== 'request') {
return sendJson(res, 400, { error: 'not_flaggable', message: 'いいね・留意はフラグ操作不要です'});
}
entry.flag = flag;
entry.flag_at = nowIso();
for (const e of (extraEntries || [])) {
if (e && e!== entry) { e.flag = flag; e.flag_at = entry.flag_at; }
}
saveState();
return sendJson(res, 200, { ok: true, tenant, flag});
};
if (body.scope === 'post') {
const postId = body.post_id;
if (typeof postId!== 'string' ||!FB_POST_ID_RE.test(postId)) {
return sendJson(res, 400, { error: 'bad_post_id', message: '投稿IDが不正です'});
}
const entry = state.fb_requests && state.fb_requests[tenant] && state.fb_requests[tenant][postId];
if (!entry) return sendJson(res, 404, { error: 'fb_not_found', message: '対象のFBが見つかりません'});
const histArr = (state.fb_history && state.fb_history[tenant] && state.fb_history[tenant][postId]) || [];
const histEntry = histArr.find(e => e && e.sent_at === entry.sent_at);
return applyFlag(entry, histEntry ? [histEntry] : []);
}
if (body.scope === 'general') {
const hist = (state.fb_general && state.fb_general[tenant]) || [];
const entry = hist.find(e => e && e.sent_at === body.sent_at);
if (!entry) return sendJson(res, 404, { error: 'fb_not_found', message: '対象のFBが見つかりません'});
return applyFlag(entry);
}
return sendJson(res, 400, { error: 'bad_scope', message: 'scopeが不正です'});
}

      // Post-now status relayed by the bridge hub (agent side), same
      // auth pattern as /internal/fb-flag: the hub authenticates the
      // agent with its own site token and calls this with the common
      // bridge token; no admin session is involved.
      // flag 'read' = agent saw the request (sent before starting the
      // post), 'done' = posting finished. Transitions are monotonic
      // (requested -> read -> done) and idempotent.
      if (p === '/internal/postnow-flag') {
        const hdr = req.headers.authorization || '';
        const tok = hdr.startsWith('Bearer ') ? hdr.slice(7) : '';
        const expected = Buffer.from(BRIDGE_TOKEN || '');
        const given = Buffer.from(tok);
        if (!BRIDGE_TOKEN || given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
          return sendJson(res, 401, { error: 'unauthorized' });
        }
        const tenant = typeof body.tenant === 'string' ? body.tenant : '';
        if (!FB_TENANTS.includes(tenant)) return sendJson(res, 404, { error: 'unknown_tenant', message: '対象アカウントが見つかりません' });
        const postId = body.post_id;
        if (typeof postId !== 'string' || !FB_POST_ID_RE.test(postId)) {
          return sendJson(res, 400, { error: 'bad_post_id', message: '投稿IDが不正です' });
        }
        const flag = body.flag;
        if (!['read', 'done'].includes(flag)) {
          return sendJson(res, 400, { error: 'bad_flag', message: 'flagが不正です' });
        }
        const entry = state.postnow && state.postnow[tenant] && state.postnow[tenant][postId];
        if (!entry) return sendJson(res, 404, { error: 'postnow_not_found', message: '対象の今すぐ投稿リクエストが見つかりません' });
        const rank = { requested: 0, read: 1, done: 2 };
        const cur = ['requested', 'read', 'done'].includes(entry.status) ? entry.status : 'requested';
        if (rank[flag] > rank[cur]) {
          entry.status = flag;
          if (flag === 'read' && !entry.read_at) entry.read_at = nowIso();
          if (flag === 'done' && !entry.done_at) entry.done_at = nowIso();
          saveState();
        }
        return sendJson(res, 200, { ok: true, tenant, post_id: postId, status: entry.status || 'requested' });
      }
// ここから先はセッション必須
const auth = requireSession(req);
      if (!auth) return sendJson(res, 401, { error: 'unauthorized' });

      // Post-now: verify the post is scheduled or idea in the tenant data,
      // then post the instruction to the agent's bridge thread as kokonyasu.
      if (p.startsWith('/post-now/')) {
        const parts = p.split('/').filter(Boolean).map(decodeURIComponent);
        const tenant = parts[1] || '';
        const threadId = BRIDGE_THREADS[tenant];
        if (!threadId) return sendJson(res, 404, { error: 'unknown_tenant', message: '対象アカウントが見つかりません' });
        const postId = body.post_id;
        if (typeof postId !== 'string' || !FB_POST_ID_RE.test(postId)) {
          return sendJson(res, 400, { error: 'bad_post_id', message: '投稿IDが不正です' });
        }
        const data = await fetchTenantData(tenant);
        const post = data ? (data.posts || []).find(x => x.post_id === postId) || null : null;
        if (!post) return sendJson(res, 404, { error: 'post_not_found', message: '投稿が見つかりません' });
        if (post.status !== 'scheduled' && post.status !== 'idea') {
          return sendJson(res, 400, { error: 'not_scheduled', message: '投稿予定（scheduled）または企画中（idea）の投稿だけリクエストできます' });
        }
        const prev = state.postnow && state.postnow[tenant] && state.postnow[tenant][postId];
        if (prev && Date.now() - Date.parse(prev.requested_at) < POSTNOW_WINDOW_MS) {
          return sendJson(res, 409, { error: 'already_requested', message: 'この投稿は既にリクエスト済みです（30分以内）', requested_at: prev.requested_at });
        }
        if (!BRIDGE_TOKEN) return sendJson(res, 503, { error: 'bridge_not_configured', message: 'bridge連携が未設定です' });
        const ideaNote = post.status === 'idea'
          ? 'この投稿は企画中（idea）のキャンペーン投稿で、サイトには公開しない。Instagramへ投稿した後もサイト上のステータスは企画中（idea）のまま変更しないこと。'
          : '';
        const text = `【管理コンソールからの今すぐ投稿リクエスト】まさきが管理画面で「今すぐ投稿」を押した。投稿 ${postId}（${post.theme || ''}、${post.date || '日付未定'}）を、公開前ゲートを確認のうえ通常フローで今すぐ投稿してくれ。${ideaNote}受け取ったら、着手する前にまず既読を送ること（PUT https://bridge.parumenn.com/site/postnow-status、自分のサイトトークンで認証、body は {"post_id": "${postId}", "flag": "read"}）。投稿が完了したら同じAPIで {"post_id": "${postId}", "flag": "done"} を送り、いつも通り3点セットで報告を。`;
        let hubRes;
        try {
          hubRes = await fetch(`${BRIDGE_API_URL}/threads/${threadId}/messages`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${BRIDGE_TOKEN}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ from: 'kokonyasu', text }),
          });
        } catch (e) {
          console.error('post-now bridge fetch failed', e && e.message);
          return sendJson(res, 502, { error: 'bridge_unreachable', message: 'bridgeへ届きませんでした' });
        }
        if (hubRes.status !== 201) {
          console.error('post-now bridge post failed', hubRes.status);
          return sendJson(res, 502, { error: 'bridge_post_failed', message: 'bridgeへの投稿に失敗しました' });
        }
        if (!state.postnow) state.postnow = {};
        if (!state.postnow[tenant]) state.postnow[tenant] = {};
        state.postnow[tenant][postId] = { requested_at: nowIso(), status: 'requested' };
        saveState();
        return sendJson(res, 200, { ok: true, tenant, post_id: postId });
      }

      // FB send request: deliver the FB written in the admin console
      // to the tenant agent's bridge thread.
      if (p.startsWith('/fb-request/')) {
        const parts = p.split('/').filter(Boolean).map(decodeURIComponent);
        const tenant = parts[1] || '';
        const threadId = BRIDGE_THREADS[tenant];
        if (!threadId) return sendJson(res, 404, { error: 'unknown_tenant', message: '対象アカウントが見つかりません' });
        const postId = body.post_id;
        if (typeof postId !== 'string' || !FB_POST_ID_RE.test(postId)) {
          return sendJson(res, 400, { error: 'bad_post_id', message: '投稿IDが不正です' });
        }
        let text = typeof body.text === 'string' ? body.text : '';
        const kind = fbKindOf(body.kind);
        if (text.length > FB_TEXT_MAX) return sendJson(res, 400, { error: 'text_too_long', message: 'FBが長すぎます' });
        if (!text.trim()) {
          const saved = state.fb && state.fb[tenant] && state.fb[tenant][postId];
          text = saved && typeof saved.text === 'string' ? saved.text : '';
        }
        if (!text.trim()) return sendJson(res, 400, { error: 'fb_empty', message: 'FBが未入力です' });
        const data = await fetchTenantData(tenant);
        const post = data ? (data.posts || []).find(x => x.post_id === postId) || null : null;
        if (!post) return sendJson(res, 404, { error: 'post_not_found', message: '投稿が見つかりません' });
        const prevReq = state.fb_requests && state.fb_requests[tenant] && state.fb_requests[tenant][postId];
        if (prevReq && prevReq.text === text && (prevReq.kind || 'request') === kind && Date.now() - Date.parse(prevReq.sent_at) < 60 * 1000) {
          return sendJson(res, 409, { error: 'already_sent', message: '同じ内容を送信済みです（1分以内）', sent_at: prevReq.sent_at });
        }
        if (!BRIDGE_TOKEN) return sendJson(res, 503, { error: 'bridge_not_configured', message: 'bridge連携が未設定です' });
        const msg = kind === 'praise'
          ? `【いいね】まさきから投稿 ${postId}（${post.theme || ''}、${post.date || '日付未定'}）への「いいね」です。改修不要・対応アクション不要です。作業タスクとして扱わず、報告も不要です。\n----\n${text}`
          : kind === 'caution'
          ? `【留意】まさきから投稿 ${postId}（${post.theme || ''}、${post.date || '日付未定'}）への留意です。修正は不要です。今後の作成で気をつけてください（この場の対応・報告は不要です）。
----
${text}`
          : `【管理コンソールからのFB】まさきから投稿 ${postId}（${post.theme || ''}、${post.date || '日付未定'}）へのフィードバックです。内容を確認して対応し、終わったら報告してください。受け取ったら、着手する前にまずFBステータスを「対応中」に更新すること（PUT https://bridge.parumenn.com/site/fb-status、自分のサイトトークンで認証、body は {"scope":"post","post_id":"${postId}","flag":"working"}）。対応が完了したら同じAPIで {"scope":"post","post_id":"${postId}","flag":"done"} を送ること。\n----\n${text}`;
        let hubRes;
        try {
          hubRes = await fetch(`${BRIDGE_API_URL}/threads/${threadId}/messages`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${BRIDGE_TOKEN}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ from: 'kokonyasu', text: msg }),
          });
        } catch (e) {
          console.error('fb-request bridge fetch failed', e && e.message);
          return sendJson(res, 502, { error: 'bridge_unreachable', message: 'bridgeへ届きませんでした' });
        }
        if (hubRes.status !== 201) {
          console.error('fb-request bridge post failed', hubRes.status);
          return sendJson(res, 502, { error: 'bridge_post_failed', message: 'bridgeへの投稿に失敗しました' });
        }
        const sentAt = nowIso();
        // 送信済みの本文は下書きに残さない（次回表示で入力欄が空になるようサーバ側の下書きを消し、
        // 送信済みは fb_history 側に積む。下書きと送信済みは別物として扱う）
        if (state.fb && state.fb[tenant]) delete state.fb[tenant][postId];
        if (!state.fb_history) state.fb_history = {};
        if (!state.fb_history[tenant]) state.fb_history[tenant] = {};
        if (!Array.isArray(state.fb_history[tenant][postId])) state.fb_history[tenant][postId] = [];
        state.fb_history[tenant][postId].push({ text, sent_at: sentAt, kind, flag: kind === 'request' ? 'unread' : 'done' });
        if (state.fb_history[tenant][postId].length > 50) state.fb_history[tenant][postId] = state.fb_history[tenant][postId].slice(-50);
        if (!state.fb_requests) state.fb_requests = {};
        if (!state.fb_requests[tenant]) state.fb_requests[tenant] = {};
        state.fb_requests[tenant][postId] = { text, sent_at: sentAt, kind, flag: kind === 'request'? 'unread': 'done'};
        if (!state.fb_kinds) state.fb_kinds = {};
        if (!state.fb_kinds[tenant]) state.fb_kinds[tenant] = {};
        state.fb_kinds[tenant][postId] = kind;
        saveState();
        return sendJson(res, 200, { ok: true, tenant, post_id: postId, sent_at: sentAt, kind });
      }

      // General FB: feedback for the whole account (not tied to a post),
      // delivered to the tenant agent's bridge thread as kokonyasu.
      // History is kept in state.fb_general[tenant] = [{ text, sent_at }].
      if (p.startsWith('/fb-general/')) {
        const parts = p.split('/').filter(Boolean).map(decodeURIComponent);
        const tenant = parts[1] || '';
        const threadId = BRIDGE_THREADS[tenant];
        if (!threadId) return sendJson(res, 404, { error: 'unknown_tenant', message: '対象アカウントが見つかりません' });
        const text = typeof body.text === 'string' ? body.text : '';
        const kind = fbKindOf(body.kind);
        if (text.length > FB_TEXT_MAX) return sendJson(res, 400, { error: 'text_too_long', message: 'FBが長すぎます' });
        if (!text.trim()) return sendJson(res, 400, { error: 'fb_empty', message: 'FBが未入力です' });
        const hist = (state.fb_general && state.fb_general[tenant]) || [];
        const prev = hist[hist.length - 1];
        if (prev && prev.text === text && (prev.kind || 'request') === kind && Date.now() - Date.parse(prev.sent_at) < 60 * 1000) {
          return sendJson(res, 409, { error: 'already_sent', message: '同じ内容を送信済みです（1分以内）', sent_at: prev.sent_at });
        }
        if (!BRIDGE_TOKEN) return sendJson(res, 503, { error: 'bridge_not_configured', message: 'bridge連携が未設定です' });
        // sent_at は配信メッセージ本文に含めてエージェントへ渡す（全体FBの
        // ステータス更新は sent_at で対象を特定するため、送信前に確定させる）
        const sentAt = nowIso();
        const msg = kind === 'praise'
          ? `【いいね】まさきからアカウント全体への「いいね」です（特定の投稿へのFBではありません）。改修不要・対応アクション不要です。作業タスクとして扱わず、報告も不要です。\n----\n${text}`
          : kind === 'caution'
          ? `【留意】まさきからアカウント全体への留意です（特定の投稿へのFBではありません）。修正は不要です。今後の作成で気をつけてください（この場の対応・報告は不要です）。
----
${text}`
          : `【管理コンソールからの全体FB】まさきからアカウント全体へのフィードバックです（特定の投稿へのFBではありません）。内容を確認して対応し、終わったら報告してください。受け取ったら、着手する前にまずFBステータスを「対応中」に更新すること（PUT https://bridge.parumenn.com/site/fb-status、自分のサイトトークンで認証、body は {"scope":"general","sent_at":"${sentAt}","flag":"working"}）。対応が完了したら同じAPIで {"scope":"general","sent_at":"${sentAt}","flag":"done"} を送ること。\n----\n${text}`;
        let hubRes;
        try {
          hubRes = await fetch(`${BRIDGE_API_URL}/threads/${threadId}/messages`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${BRIDGE_TOKEN}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ from: 'kokonyasu', text: msg }),
          });
        } catch (e) {
          console.error('fb-general bridge fetch failed', e && e.message);
          return sendJson(res, 502, { error: 'bridge_unreachable', message: 'bridgeへ届きませんでした' });
        }
        if (hubRes.status !== 201) {
          console.error('fb-general bridge post failed', hubRes.status);
          return sendJson(res, 502, { error: 'bridge_post_failed', message: 'bridgeへの投稿に失敗しました' });
        }
        if (!state.fb_general) state.fb_general = {};
        if (!state.fb_general[tenant]) state.fb_general[tenant] = [];
        state.fb_general[tenant].push({ text, sent_at: sentAt, kind, flag: kind === 'request'? 'unread': 'done'});
        if (state.fb_general[tenant].length > 50) state.fb_general[tenant] = state.fb_general[tenant].slice(-50);
        saveState();
        return sendJson(res, 200, { ok: true, tenant, sent_at: sentAt, kind });
      }

      if (p === '/me') {
        return sendJson(res, 200, {
          ok: true,
          auth_method: auth.session.auth_method,
          step_up_fresh: !!assertStepUp(auth.session),
          password_set: !!PASSWORD_HASH,
        });
      }

      // 再認証 (step-up): パスワード再入力
      if (p === '/stepup/password') {
        if (!PASSWORD_HASH) return sendJson(res, 503, { error: 'password_not_set' });
        if (typeof body.password !== 'string' || !(await verifyPassword(PASSWORD_HASH, body.password))) {
          return sendJson(res, 401, { error: 'invalid_current_password', message: 'パスワードが正しくありません' });
        }
        markStepUp(auth.hash);
        return sendJson(res, 200, { ok: true });
      }
      // 再認証 (step-up): 既存パスキー
      if (p === '/stepup/passkey/options') {
        if (!state.passkeys.length) return sendJson(res, 400, { error: 'no_passkeys' });
        const allow = state.passkeys.map(pk => ({ id: pk.credential_id, type: 'public-key' }));
        return sendJson(res, 200, authenticationOptions('stepup', auth.hash, allow));
      }
      if (p === '/stepup/passkey/verify') {
        const response = body.response;
        const passkey = response && state.passkeys.find(pk => pk.credential_id === response.id);
        if (!passkey) return sendJson(res, 400, { error: 'no_passkeys' });
        let presentedChallenge = null;
        try { presentedChallenge = parseClientData(response).challenge; } catch { /* 下で失敗扱い */ }
        if (!presentedChallenge || !takeChallenge(presentedChallenge, 'stepup', auth.hash)) {
          return sendJson(res, 400, { error: 'challenge_expired' });
        }
        try {
          const info = verifyAssertion(response, presentedChallenge, passkey);
          passkey.sign_count = info.newCounter;
          passkey.last_used_at = nowIso();
          saveState();
        } catch {
          return sendJson(res, 400, { error: 'verification_failed', message: 'パスキーの検証に失敗しました' });
        }
        markStepUp(auth.hash);
        return sendJson(res, 200, { ok: true });
      }

      // パスキー登録（step-up 必須）
      if (p === '/passkeys/register/options') {
        if (!assertStepUp(auth.session)) return sendJson(res, 403, { error: 'step_up_required', message: 'この操作には再認証が必要です' });
        return sendJson(res, 200, registrationOptions(auth.hash));
      }
      if (p === '/passkeys/register/verify') {
        if (!assertStepUp(auth.session)) return sendJson(res, 403, { error: 'step_up_required', message: 'この操作には再認証が必要です' });
        const response = body.response;
        if (!response || !response.id) return sendJson(res, 400, { error: 'bad_request' });
        if (b64urlDecode(response.id).length > 1023) return sendJson(res, 400, { error: 'verification_failed' });
        let presentedChallenge = null;
        try { presentedChallenge = parseClientData(response).challenge; } catch { /* 下で失敗扱い */ }
        if (!presentedChallenge || !takeChallenge(presentedChallenge, 'register', auth.hash)) {
          return sendJson(res, 400, { error: 'challenge_expired', message: 'チャレンジの有効期限が切れました。もう一度お試しください' });
        }
        let cred;
        try {
          cred = verifyRegistration(response, presentedChallenge);
        } catch (e) {
          console.log('passkey register verify failed:', e && e.message);
          return sendJson(res, 400, { error: 'verification_failed', message: 'パスキーの検証に失敗しました' });
        }
        if (state.passkeys.some(pk => pk.credential_id === cred.credential_id)) {
          return sendJson(res, 400, { error: 'already_registered', message: 'このパスキーは登録済みです' });
        }
        const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 50) : 'パスキー';
        state.passkeys.push({ ...cred, name, created_at: nowIso(), last_used_at: null });
        saveState();
        console.log('passkey registered:', cred.credential_id.slice(0, 8), 'total', state.passkeys.length);
        return sendJson(res, 200, { ok: true });
      }

      // ---------- プラットフォーム運営操作 (Phase 2 コンソール) ----------
      // セッション確認済み (このブロックは requireSession 通過後)。
      // item-users の /api/v1/platform/admin/* を内部トークン付きで中継する。
      // パスは許可リスト形式のみ通し、それ以外は 404。
      if (p.startsWith('/platform-admin/')) {
        if (!INTERNAL_TOKEN) return sendJson(res, 503, { error: 'platform_admin_not_configured', message: 'プラットフォーム運営機能が未設定です' });
        const pm = p.match(/^\/platform-admin\/(reports\/[0-9a-f-]{36}\/resolve|posts\/[0-9a-f-]{36}\/(?:hide|unhide)|products\/[0-9a-f-]{36}\/(?:hide|unhide)|posters\/[0-9a-f-]{36}\/(?:suspend|unsuspend))$/);
        if (!pm) return sendJson(res, 404, { error: 'not_found' });
        let upRes;
        try {
          upRes = await fetch(`${ITEM_USERS_API_URL}/api/v1/platform/admin/${pm[1]}`, {
            method: 'POST',
            headers: { 'x-internal-token': INTERNAL_TOKEN, 'X-Item-Client': '1', 'Content-Type': 'application/json' },
            body: JSON.stringify(body || {}),
          });
        } catch (e) {
          console.error('platform-admin fetch failed', e && e.message);
          return sendJson(res, 502, { error: 'platform_admin_unreachable', message: 'プラットフォーム運営APIへ届きませんでした' });
        }
        const data = await upRes.json().catch(() => ({}));
        return sendJson(res, upRes.status, data);
      }

      return sendJson(res, 404, { error: 'not_found' });
    }

    // ---------- プラットフォーム運営 参照 (Phase 2 コンソール) ----------
    // モデレーションキュー / 通報一覧を、セッション確認のうえ内部トークンで中継する。
    if (req.method === 'GET' && (p === '/platform-admin/moderation-queue' || p === '/platform-admin/reports')) {
      const auth = requireSession(req);
      if (!auth) return sendJson(res, 401, { error: 'unauthorized' });
      if (!INTERNAL_TOKEN) return sendJson(res, 503, { error: 'platform_admin_not_configured', message: 'プラットフォーム運営機能が未設定です' });
      const upstream = p === '/platform-admin/moderation-queue' ? 'moderation-queue' : 'reports';
      const status = url.searchParams.get('status') || 'open';
      let upRes;
      try {
        upRes = await fetch(`${ITEM_USERS_API_URL}/api/v1/platform/admin/${upstream}?status=${encodeURIComponent(status)}`, {
          headers: { 'x-internal-token': INTERNAL_TOKEN },
        });
      } catch (e) {
        console.error('platform-admin fetch failed', e && e.message);
        return sendJson(res, 502, { error: 'platform_admin_unreachable', message: 'プラットフォーム運営APIへ届きませんでした' });
      }
      const data = await upRes.json().catch(() => null);
      if (!data) return sendJson(res, 502, { error: 'platform_admin_fetch_failed', message: 'プラットフォーム運営情報の取得に失敗しました' });
      return sendJson(res, upRes.status, data);
    }

    // ---------- 会員一覧 (管理コンソール) ----------
    // item-users の内部エンドポイントを、内部トークン付きで中継する。
    if (req.method === 'GET' && p === '/members') {
      const auth = requireSession(req);
      if (!auth) return sendJson(res, 401, { error: 'unauthorized' });
      if (!INTERNAL_TOKEN) return sendJson(res, 503, { error: 'members_not_configured', message: '会員一覧が未設定です' });
      let upRes;
      try {
        upRes = await fetch(`${ITEM_USERS_API_URL}/api/v1/internal/members`, {
          headers: { 'x-internal-token': INTERNAL_TOKEN },
        });
      } catch (e) {
        console.error('members fetch failed', e && e.message);
        return sendJson(res, 502, { error: 'members_unreachable', message: '会員情報へ届きませんでした' });
      }
      if (upRes.status !== 200) {
        console.error('members fetch failed', upRes.status);
        return sendJson(res, 502, { error: 'members_fetch_failed', message: '会員情報の取得に失敗しました' });
      }
      const data = await upRes.json().catch(() => null);
      if (!data || !Array.isArray(data.members)) {
        return sendJson(res, 502, { error: 'members_fetch_failed', message: '会員情報の取得に失敗しました' });
      }
      return sendJson(res, 200, { ok: true, members: data.members });
    }

    // ---------- 全体FBの送信履歴 ----------
    if (req.method === 'GET' && p.startsWith('/fb-general/')) {
      const auth = requireSession(req);
      if (!auth) return sendJson(res, 401, { error: 'unauthorized' });
      const parts = p.split('/').filter(Boolean).map(decodeURIComponent);
      const tenant = parts[1] || '';
      if (!BRIDGE_THREADS[tenant]) return sendJson(res, 404, { error: 'unknown_tenant', message: '対象アカウントが見つかりません' });
      const history = (state.fb_general && state.fb_general[tenant]) || [];
      return sendJson(res, 200, { ok: true, tenant, history });
    }

    // ---------- 分析 (管理コンソール) ----------
    // 系列・目標・最終報告日時は bridge ハブの内部エンドポイントから、
    // 期間内のサイト♡数は item-users の内部エンドポイントから取得し、
    // slug をキーにマージして返す。どちらもサーバ間通信のみで、
    // ブラウザにトークンは渡らない。
    if (req.method === 'GET' && p === '/analytics') {
      const auth = requireSession(req);
      if (!auth) return sendJson(res, 401, { error: 'unauthorized' });
      if (!BRIDGE_TOKEN) return sendJson(res, 503, { error: 'analytics_not_configured', message: '分析が未設定です' });
      const qs = new URLSearchParams();
      for (const k of ['from', 'to']) {
        const v = url.searchParams.get(k);
        if (v && /^\d{4}-\d{2}-\d{2}$/.test(v)) qs.set(k, v);
      }
      let hubRes;
      try {
        hubRes = await fetch(`${BRIDGE_API_URL}/internal/analytics?${qs.toString()}`, {
          headers: { 'Authorization': `Bearer ${BRIDGE_TOKEN}` },
        });
      } catch (e) {
        console.error('analytics hub fetch failed', e && e.message);
        return sendJson(res, 502, { error: 'analytics_unreachable', message: '分析データへ届きませんでした' });
      }
      if (hubRes.status !== 200) {
        console.error('analytics hub fetch failed', hubRes.status);
        return sendJson(res, 502, { error: 'analytics_fetch_failed', message: '分析データの取得に失敗しました' });
      }
      const hub = await hubRes.json().catch(() => null);
      if (!hub || !Array.isArray(hub.accounts)) {
        return sendJson(res, 502, { error: 'analytics_fetch_failed', message: '分析データの取得に失敗しました' });
      }
      // サイト♡数（item-users が正源）。失敗しても分析自体は返す。
      let likesBySlug = null;
      let likesDaily = null;
      if (INTERNAL_TOKEN) {
        try {
          const lq = new URLSearchParams();
          if (hub.from) lq.set('from', hub.from);
          if (hub.to) lq.set('to', hub.to);
          const lRes = await fetch(`${ITEM_USERS_API_URL}/api/v1/internal/likes-summary?${lq.toString()}`, {
            headers: { 'x-internal-token': INTERNAL_TOKEN },
          });
          if (lRes.status === 200) {
            const lj = await lRes.json().catch(() => null);
            if (lj && lj.likes) { likesBySlug = lj.likes; likesDaily = lj.daily || []; }
          } else {
            console.error('likes-summary fetch failed', lRes.status);
          }
        } catch (e) {
          console.error('likes-summary fetch failed', e && e.message);
        }
      }
      for (const a of hub.accounts) {
        a.likes_in_period = likesBySlug ? (likesBySlug[a.slug] || 0) : null;
      }
      return sendJson(res, 200, {
        ok: true, from: hub.from, to: hub.to, generated_at: hub.generated_at,
        accounts: hub.accounts, likes_daily: likesDaily,
      });
    }

    // 目標フォロワー数の設定（ハブへ中継）
    if (req.method === 'PUT' && p === '/analytics/goal') {
      const auth = requireSession(req);
      if (!auth) return sendJson(res, 401, { error: 'unauthorized' });
      if (!checkOriginHeader(req)) return sendJson(res, 403, { error: 'forbidden_origin' });
      if (!BRIDGE_TOKEN) return sendJson(res, 503, { error: 'analytics_not_configured', message: '分析が未設定です' });
      const body = await readBody(req).catch(() => null);
      if (body === null) return sendJson(res, 400, { error: 'bad_json' });
      const tenant = typeof body.tenant === 'string' ? body.tenant : '';
      const goal = body.goal_followers;
      if (!tenant) return sendJson(res, 400, { error: 'bad_tenant', message: 'アカウントが不正です' });
      if (!(goal === null || (Number.isInteger(goal) && goal >= 0))) {
        return sendJson(res, 400, { error: 'bad_goal', message: '目標は0以上の整数か、空（未設定）で指定してください' });
      }
      let hubRes;
      try {
        hubRes = await fetch(`${BRIDGE_API_URL}/internal/analytics/goal`, {
          method: 'PUT',
          headers: { 'Authorization': `Bearer ${BRIDGE_TOKEN}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ tenant, goal_followers: goal }),
        });
      } catch (e) {
        console.error('analytics goal fetch failed', e && e.message);
        return sendJson(res, 502, { error: 'analytics_unreachable', message: '分析データへ届きませんでした' });
      }
      const hj = await hubRes.json().catch(() => null);
      if (hubRes.status !== 200) {
        return sendJson(res, hubRes.status === 404 ? 404 : 502, {
          error: (hj && hj.error) || 'goal_failed',
          message: hubRes.status === 404 ? '対象アカウントが見つかりません' : '目標の保存に失敗しました',
        });
      }
      return sendJson(res, 200, { ok: true, tenant: hj.tenant, slug: hj.slug, goal_followers: hj.goal_followers });
    }

    if (req.method === 'GET' && p === '/passkeys') {
      const auth = requireSession(req);
      if (!auth) return sendJson(res, 401, { error: 'unauthorized' });
      return sendJson(res, 200, state.passkeys.map(pk => ({
        credential_id: pk.credential_id, name: pk.name,
        created_at: pk.created_at, last_used_at: pk.last_used_at,
      })));
    }
    if (req.method === 'DELETE' && p.startsWith('/passkeys/')) {
      if (!checkOriginHeader(req)) return sendJson(res, 403, { error: 'forbidden_origin' });
      const auth = requireSession(req);
      if (!auth) return sendJson(res, 401, { error: 'unauthorized' });
      if (!assertStepUp(auth.session)) return sendJson(res, 403, { error: 'step_up_required', message: 'この操作には再認証が必要です' });
      const id = decodeURIComponent(p.slice('/passkeys/'.length));
      const idx = state.passkeys.findIndex(pk => pk.credential_id === id);
      if (idx < 0) return sendJson(res, 404, { error: 'not_found' });
      state.passkeys.splice(idx, 1);
      saveState();
      return sendJson(res, 200, { ok: true });
    } // ---------- キャプション保存（サイトがマスタ） ----------
// 管理コンソールで編集したキャプションを、bridge ハブの内部API経由で
// テナントの投稿データ（プラットフォームDBが正源）へ書き込む。
if (req.method === 'PUT' && p.startsWith('/caption/')) {
const auth = requireSession(req);
if (!auth) return sendJson(res, 401, { error: 'unauthorized'});
if (!checkOriginHeader(req)) return sendJson(res, 403, { error: 'forbidden_origin'});
const parts = p.split('/').filter(Boolean).map(decodeURIComponent);
const tenant = parts[1] || '';
const postId = parts[2] || '';
if (!BRIDGE_THREADS[tenant]) return sendJson(res, 404, { error: 'unknown_tenant', message: '対象アカウントが見つかりません'});
if (!FB_POST_ID_RE.test(postId)) return sendJson(res, 400, { error: 'bad_post_id', message: '投稿IDが不正です'});
const body = await readBody(req).catch(() => null);
if (body === null) return sendJson(res, 400, { error: 'bad_json'});
const caption = body.caption;
if (typeof caption!== 'string' || caption.length > CAPTION_MAX) {
return sendJson(res, 400, { error: 'bad_caption', message: 'キャプションが不正です（4000文字まで）'});
}
if (!BRIDGE_TOKEN) return sendJson(res, 503, { error: 'bridge_not_configured', message: 'bridge連携が未設定です'});
let hubRes;
try {
hubRes = await fetch(`${BRIDGE_API_URL}/internal/site-caption`, {
method: 'PUT',
headers: { 'Authorization': `Bearer ${BRIDGE_TOKEN}`, 'Content-Type': 'application/json'},
body: JSON.stringify({ tenant, post_id: postId, caption}),
});
} catch (e) {
console.error('caption hub fetch failed', e && e.message);
return sendJson(res, 502, { error: 'bridge_unreachable', message: '保存先へ届きませんでした'});
}
const hj = await hubRes.json().catch(() => null);
if (hubRes.status!== 200) {
const code = (hubRes.status === 404 || hubRes.status === 400)? hubRes.status: 502;
return sendJson(res, code, {
error: (hj && hj.error) || 'caption_failed',
message: hubRes.status === 404? '対象の投稿が見つかりません': 'キャプションの保存に失敗しました',
});
}
return sendJson(res, 200, { ok: true, tenant, post_id: postId, caption: hj.caption, changed: hj.changed});
}

    // ---------- Post-now status (管理ページのポーリング用) ----------
    // コンソールが依頼の状態 (未読/既読/完了) をリロードなしで受け取るための読み取りAPI。
    if (req.method === 'GET' && p.startsWith('/post-now/')) {
      const auth = requireSession(req);
      if (!auth) return sendJson(res, 401, { error: 'unauthorized' });
      const parts = p.split('/').filter(Boolean).map(decodeURIComponent);
      const tenant = parts[1] || '';
      if (!FB_TENANTS.includes(tenant)) return sendJson(res, 404, { error: 'unknown_tenant' });
      const entries = (state.postnow && state.postnow[tenant]) || {};
      const postnow = {};
      for (const [pid, v] of Object.entries(entries)) {
        if (!v) continue;
        postnow[pid] = {
          requested_at: v.requested_at || null,
          status: ['requested', 'read', 'done'].includes(v.status) ? v.status : 'requested',
          read_at: v.read_at || null,
          done_at: v.done_at || null,
        };
      }
      return sendJson(res, 200, { ok: true, tenant, postnow });
    }

// ---------- FB (管理ページのフィードバック) ----------
    // 保存先は state.fb[tenant][post_id] = { text, updated_at }。
    // 認証は全テナント共通セッションなので、どの管理ページからでも全テナント分を読み書きできる。
    if (p.startsWith('/fb/')) {
      const auth = requireSession(req);
      if (!auth) return sendJson(res, 401, { error: 'unauthorized' });
      const parts = p.split('/').filter(Boolean).map(decodeURIComponent);
      const tenant = parts[1] || '';
      if (!FB_TENANTS.includes(tenant)) return sendJson(res, 404, { error: 'unknown_tenant' });
      if (req.method === 'GET' && parts.length === 2) {
        const entries = state.fb[tenant] || {};
        const fb = {};
        for (const [pid, v] of Object.entries(entries)) fb[pid] = (v && v.text) || '';
        const fbRequests = (state.fb_requests && state.fb_requests[tenant]) || {};
        const fbKinds = (state.fb_kinds && state.fb_kinds[tenant]) || {};
        const fbHistory = (state.fb_history && state.fb_history[tenant]) || {};
        return sendJson(res, 200, { ok: true, tenant, fb, fb_requests: fbRequests, fb_kinds: fbKinds, fb_history: fbHistory });
      }
      if (req.method === 'PUT' && parts.length === 3) {
        if (!checkOriginHeader(req)) return sendJson(res, 403, { error: 'forbidden_origin' });
        const postId = parts[2];
        if (!FB_POST_ID_RE.test(postId)) return sendJson(res, 400, { error: 'bad_post_id' });
        const body = await readBody(req).catch(() => null);
        if (body === null) return sendJson(res, 400, { error: 'bad_json' });
        const text = typeof body.text === 'string' ? body.text : '';
        if (text.length > FB_TEXT_MAX) return sendJson(res, 400, { error: 'text_too_long' });
        if (!state.fb[tenant]) state.fb[tenant] = {};
        if (text.trim()) state.fb[tenant][postId] = { text, updated_at: nowIso() };
        else delete state.fb[tenant][postId];
        if (FB_KINDS.includes(body.kind)) {
          if (!state.fb_kinds) state.fb_kinds = {};
          if (!state.fb_kinds[tenant]) state.fb_kinds[tenant] = {};
          state.fb_kinds[tenant][postId] = body.kind;
        }
        saveState();
        return sendJson(res, 200, { ok: true });
      }
      return sendJson(res, 404, { error: 'not_found' });
    }

    return sendJson(res, 404, { error: 'not_found' });
  } catch (e) {
    console.error('request error', e);
    return sendJson(res, 500, { error: 'internal_error' });
  }
});

import { pathToFileURL, fileURLToPath } from 'node:url';
// git-sync の symlink 経由で起動されると argv[1] と import.meta.url (実パス解決済み) が
// 一致しないため、realpath で揃えてから比較する
let isMainModule = false;
try {
  isMainModule = !!process.argv[1] &&
    import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href;
} catch { isMainModule = false; }
if (isMainModule) {
  if (!AUTH_SECRET) {
    console.error('AUTH_SECRET が未設定です。k8s Secret (link-auth-secret) を設定してください。起動を中止します。');
    process.exit(1);
  }
  server.listen(PORT, () => {
    console.log(`link-auth listening on :${PORT} rpId=${RP_ID} passwordSet=${!!PASSWORD_HASH} passkeys=${state.passkeys.length}`);
  });
}
export { server };
