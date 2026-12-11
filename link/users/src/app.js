const http = require('http');
const crypto = require('crypto');
const { createPlatformHandler } = require('./platform');
const { fetchPublicHttpStatus } = require('./safe-fetch');

function sha256(str) {
  const pepper = process.env.HASH_PEPPER;
  if (pepper) {
    return crypto.createHmac('sha256', pepper).update(str).digest('hex');
  }
  return crypto.createHash('sha256').update(str).digest('hex');
}

function hashEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

// Password hashing: Node built-in scrypt, format "scrypt$<salt hex>$<hash hex>"
function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function verifyPassword(password, stored) {
  if (!stored || typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const salt = Buffer.from(parts[1], 'hex');
  const expected = Buffer.from(parts[2], 'hex');
  if (expected.length === 0) return false;
  const actual = crypto.scryptSync(password, salt, expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

function validatePassword(password) {
  if (typeof password !== 'string') return 'Password is required';
  if (password.length < 8) return 'Password must be at least 8 characters';
  if (password.length > 128) return 'Password must be at most 128 characters';
  return null;
}

// ---- WebAuthn helpers (passkeys) ----
const RP_ID = 'parumenn.com';
const b64url = (buf) => Buffer.from(buf).toString('base64url');
const b64urlToBuf = (s) => Buffer.from(String(s || ''), 'base64url');

// Minimal CBOR decoder: enough for attestation objects and COSE keys
// (unsigned/signed ints, byte/text strings, arrays, maps, booleans/null).
function cborDecode(buf, offset = 0) {
  const first = buf[offset];
  const major = first >> 5;
  const ai = first & 0x1f;
  if (major === 7) {
    if (ai === 20) return [false, offset + 1];
    if (ai === 21) return [true, offset + 1];
    if (ai === 22) return [null, offset + 1];
    if (ai === 23) return [undefined, offset + 1];
    throw new Error('unsupported cbor simple value');
  }
  let len;
  let pos = offset + 1;
  if (ai < 24) len = ai;
  else if (ai === 24) { len = buf[pos]; pos += 1; }
  else if (ai === 25) { len = buf.readUInt16BE(pos); pos += 2; }
  else if (ai === 26) { len = buf.readUInt32BE(pos); pos += 4; }
  else if (ai === 27) { len = Number(buf.readBigUInt64BE(pos)); pos += 8; }
  else throw new Error('unsupported cbor additional info');
  switch (major) {
    case 0: return [len, pos];
    case 1: return [-1 - len, pos];
    case 2: return [buf.subarray(pos, pos + len), pos + len];
    case 3: return [buf.toString('utf8', pos, pos + len), pos + len];
    case 4: {
      const arr = [];
      let p = pos;
      for (let i = 0; i < len; i++) { const [v, np] = cborDecode(buf, p); arr.push(v); p = np; }
      return [arr, p];
    }
    case 5: {
      const map = new Map();
      let p = pos;
      for (let i = 0; i < len; i++) {
        const [k, np1] = cborDecode(buf, p);
        const [v, np2] = cborDecode(buf, np1);
        map.set(k, v);
        p = np2;
      }
      return [map, p];
    }
    default: throw new Error('unsupported cbor major type');
  }
}

function parseAuthData(buf) {
  if (!buf || buf.length < 37) return null;
  const rpIdHash = buf.subarray(0, 32);
  const flags = buf[32];
  const signCount = buf.readUInt32BE(33);
  let offset = 37;
  let credentialId = null;
  let coseKey = null;
  if (flags & 0x40) { // attested credential data present
    offset += 16; // AAGUID
    if (buf.length < offset + 2) return null;
    const credLen = buf.readUInt16BE(offset);
    offset += 2;
    credentialId = buf.subarray(offset, offset + credLen);
    offset += credLen;
    const [key] = cborDecode(buf, offset);
    coseKey = key;
  }
  return { rpIdHash, flags, signCount, credentialId, coseKey };
}

function coseToJwk(cose) {
  if (!cose || typeof cose.get !== 'function') return null;
  const kty = cose.get(1);
  if (kty === 2) { // EC2 -> ES256 (P-256)
    const x = cose.get(-2);
    const y = cose.get(-3);
    if (!x || !y) return null;
    return { kty: 'EC', crv: 'P-256', x: b64url(x), y: b64url(y) };
  }
  if (kty === 3) { // RSA -> RS256
    const n = cose.get(-1);
    const e = cose.get(-2);
    if (!n || !e) return null;
    return { kty: 'RSA', n: b64url(n), e: b64url(e) };
  }
  return null;
}

function verifyAssertionSignature(jwk, data, signature) {
  const key = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  if (jwk.kty === 'EC') {
    return crypto.verify('sha256', data, { key, dsaEncoding: 'der' }, signature);
  }
  return crypto.verify('sha256', data, key, signature);
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SESSION_MAX_AGE = 30 * 24 * 60 * 60; // 30 days, in seconds
const DEVICE_MAX_AGE = 365 * 24 * 60 * 60; // 1 year, in seconds

function parseCookies(cookieHeader) {
  const list = {};
  if (!cookieHeader) return list;
  cookieHeader.split(';').forEach((cookie) => {
    const parts = cookie.split('=');
    const name = parts.shift().trim();
    if (name) {
      list[name] = decodeURIComponent(parts.join('='));
    }
  });
  return list;
}

function sendJson(res, statusCode, data, headers = {}) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    // Security headers (A0): no MIME sniffing, no referrer leakage, and
    // API/auth responses are never stored by caches. Callers can override
    // any of these by passing the same header name in `headers`.
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    const maxLimit = 64 * 1024;

    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxLimit) {
        const err = new Error('Body too large');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (chunks.length === 0) {
        return resolve({});
      }
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        return resolve({});
      }
      try {
        const parsed = JSON.parse(raw);
        resolve(parsed);
      } catch (e) {
        const err = new Error('Invalid JSON');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', (err) => reject(err));
  });
}

function createApp({ pool, mailer }) {
  const platformHandler = createPlatformHandler({ pool, sha256, sendJson, readJsonBody });

  // ---- F-02: IP-keyed rate limits for auth code endpoints ----
  // In-memory sliding windows (this service runs a single replica).
  // Client IP follows the F-07 rule: CF-Connecting-IP when present (set by
  // Cloudflare), else the LAST X-Forwarded-For hop (appended by our own
  // ingress via $proxy_add_x_forwarded_for) — never the client-supplied
  // first XFF value.
  const clientIp = (req) => {
    const cf = req.headers['cf-connecting-ip'];
    if (typeof cf === 'string' && cf.trim()) return cf.trim();
    const xff = req.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) {
      const parts = xff.split(',').map((p) => p.trim()).filter(Boolean);
      if (parts.length) return parts[parts.length - 1];
    }
    return (req.socket && req.socket.remoteAddress) || 'unknown';
  };
  const ipWindows = new Map(); // "<kind>:<ip>" -> timestamp[] (ms)
  const hitIpLimit = (kind, req, limit, windowMs = 60 * 60 * 1000) => {
    const key = kind + ':' + clientIp(req);
    const now = Date.now();
    const arr = (ipWindows.get(key) || []).filter((t) => now - t < windowMs);
    arr.push(now);
    ipWindows.set(key, arr);
    return arr.length <= limit;
  };
  // Global hourly cap on code mails actually sent (all purposes and
  // recipients combined); once reached, sends pause (issueEmailCode
  // reports 'rate_limited' and callers answer generically).
  const CODE_SEND_GLOBAL_CAP = 200;
  let codeSendTimes = [];
  const codeSendCapReached = () => {
    const now = Date.now();
    codeSendTimes = codeSendTimes.filter((t) => now - t < 60 * 60 * 1000);
    return codeSendTimes.length >= CODE_SEND_GLOBAL_CAP;
  };

  // Assemble the legacy data.json-shaped document for one tenant from the
  // platform DB (the source of truth). The data.json files themselves are
  // retired: the admin console (via link-auth), the bridge hub, the go top
  // page and the price-check batch all read through this builder instead.
  // Product ids restore the pre-platform id from poster_product_aliases
  // when one exists (e.g. siromiya's slug-style ids), else the product
  // code. Image URLs stored absolute under the tenant base are relativized
  // back to "assets/..." paths, matching the old document shape.
  async function buildTenantData(slug, { publicOnly = false } = {}) {
    const { rows: posters } = await pool.query(
      `SELECT * FROM posters WHERE slug = $1 AND status = 'active'`, [slug]);
    if (!posters.length) return null;
    const poster = posters[0];
    const base = `https://go.parumenn.com/${slug}/`;
    const rel = (u) => (u && u.startsWith(base) ? u.slice(base.length) : u);
    const { rows: aliasRows } = await pool.query(
      `SELECT alias, product_id FROM poster_product_aliases WHERE poster_id = $1`, [poster.id]);
    const aliasByProduct = new Map(aliasRows.map((r) => [r.product_id, r.alias]));
    const { rows: prodRows } = await pool.query(
      `SELECT * FROM poster_products WHERE poster_id = $1 AND status <> 'deleted' ORDER BY created_at`, [poster.id]);
    const { rows: postRows } = await pool.query(
      `SELECT * FROM poster_posts WHERE poster_id = $1 AND status <> 'deleted' ORDER BY created_at`, [poster.id]);
    const postIds = postRows.map((p) => p.id);
    let linkRows = [], slideRows = [];
    if (postIds.length) {
      ({ rows: linkRows } = await pool.query(
        `SELECT post_id, product_id FROM poster_post_products WHERE post_id = ANY($1) ORDER BY position`, [postIds]));
      ({ rows: slideRows } = await pool.query(
        `SELECT post_id, src, product_id FROM poster_post_slides WHERE post_id = ANY($1) ORDER BY position`, [postIds]));
    }
    const prodByUuid = new Map(prodRows.map((p) => [p.id, p]));
    const dispId = (uuid) => {
      const pr = prodByUuid.get(uuid);
      return pr ? (aliasByProduct.get(uuid) || pr.product_code) : null;
    };
    const linksByPost = new Map();
    const postKeyByProduct = new Map();
    const postKeyByUuid = new Map(postRows.map((p) => [p.id, p.post_key]));
    for (const l of linkRows) {
      if (!linksByPost.has(l.post_id)) linksByPost.set(l.post_id, []);
      const id = dispId(l.product_id);
      if (id) linksByPost.get(l.post_id).push(id);
      if (!postKeyByProduct.has(l.product_id)) postKeyByProduct.set(l.product_id, postKeyByUuid.get(l.post_id));
    }
    const slidesByPost = new Map();
    for (const s of slideRows) {
      if (!slidesByPost.has(s.post_id)) slidesByPost.set(s.post_id, []);
      slidesByPost.get(s.post_id).push(s);
    }
    const products = prodRows.map((p) => {
      const out = { id: aliasByProduct.get(p.id) || p.product_code, name: p.name, price: p.price };
      if (p.shop) out.shop = p.shop;
      out.item_url = p.item_url;
      out.affiliate_url = p.affiliate_url;
      if (p.amazon_url) out.amazon_url = p.amazon_url;
      if (p.image_url) out.image = rel(p.image_url);
      const pk = postKeyByProduct.get(p.id);
      if (pk) out.post_id = pk;
      return out;
    });
    let posts = postRows.map((p) => {
      const slides = (slidesByPost.get(p.id) || []).map((s) => ({
        src: rel(s.src),
        product_id: s.product_id ? dispId(s.product_id) : null,
      }));
      const out = { post_id: p.post_key, status: p.status, theme: p.theme };
      if (p.date) out.date = typeof p.date === 'string' ? p.date.slice(0, 10) : new Date(p.date).toISOString().slice(0, 10);
      out.product_ids = linksByPost.get(p.id) || [];
      out.images = slides.map((s) => s.src).filter(Boolean);
      if (slides.length) out.slides = slides;
      if (p.body) out.caption = p.body;
      if (p.instagram_url) out.instagram_url = p.instagram_url;
      return out;
    });
    if (publicOnly) posts = posts.filter((p) => p.status === 'published');
    const ig = (poster.sns_links || []).find((x) => x && x.type === 'instagram');
    const igHandle = ig && ig.url ? ig.url.replace(/\/+$/, '').split('/').pop() : '';
    const profile = {
      name: poster.display_name || '',
      bio: poster.bio || '',
      icon: rel(poster.icon_url) || '',
      id: igHandle || '',
    };
    // assets_version is only a cache-buster for console/top-page images;
    // derive it from the newest content change (YYYYMMDDHHMM).
    let maxUpd = poster.updated_at || null;
    for (const r of [...prodRows, ...postRows]) {
      if (r.updated_at && (!maxUpd || r.updated_at > maxUpd)) maxUpd = r.updated_at;
    }
    const d = maxUpd ? new Date(maxUpd) : new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const assetsVersion = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}`;
    return { assets_version: assetsVersion, profile, products, posts };
  }

  return http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const pathname = urlObj.pathname;
      const method = req.method.toUpperCase();

      // 1. Health check
      if (method === 'GET' && (pathname === '/healthz' || pathname === '/api/v1/healthz')) {
        return sendJson(res, 200, { ok: true });
      }

      // X-Item-Client validation for mutating endpoints (except specific auth ones)
      const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
      const isAuthExempt = pathname.startsWith('/api/v1/auth/') || pathname.startsWith('/api/v1/internal/');
      if (isMutating && !isAuthExempt) {
        if (req.headers['x-item-client'] !== '1') {
          return sendJson(res, 403, { error: 'Forbidden' });
        }
      }

      // Helper to build a cookie header (session / trusted-device)
      const buildNamedCookieHeader = (name, token, maxAgeSeconds) => {
        let cookie = `${name}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSeconds}`;
        if (process.env.COOKIE_SECURE === '1') {
          cookie += '; Secure';
        }
        return cookie;
      };
      const buildCookieHeader = (token, maxAgeSeconds) => buildNamedCookieHeader('iu_session', token, maxAgeSeconds);
      const buildDeviceCookieHeader = (token, maxAgeSeconds) => buildNamedCookieHeader('iu_device', token, maxAgeSeconds);

      const publicUser = (user) => ({
        id: user.id,
        email: user.email,
        display_name: user.display_name,
        password_set: Boolean(user.password_hash),
      });

      const findUserByEmail = async (email) => {
        const { rows } = await pool.query(
          `SELECT id, email, display_name, password_hash, created_at, deleted_at FROM users WHERE email = $1`,
          [email]
        );
        return rows[0] || null;
      };

      // Issue a session for the user; returns the plaintext session token.
      const issueSession = async (userId) => {
        const sessionToken = crypto.randomBytes(32).toString('base64url');
        const sessionExpiresAt = new Date(Date.now() + SESSION_MAX_AGE * 1000);
        await pool.query(
          `INSERT INTO sessions (token_hash, user_id, created_at, expires_at, user_agent)
           VALUES ($1, $2, NOW(), $3, $4)`,
          [sha256(sessionToken), userId, sessionExpiresAt, req.headers['user-agent'] || null]
        );
        return sessionToken;
      };

      // Mark this device as trusted for the user; returns the plaintext device token.
      const issueTrustedDevice = async (userId) => {
        const deviceToken = crypto.randomBytes(32).toString('base64url');
        await pool.query(
          `INSERT INTO trusted_devices (token_hash, user_id, user_agent, created_at, last_used_at)
           VALUES ($1, $2, $3, NOW(), NOW())`,
          [sha256(deviceToken), userId, req.headers['user-agent'] || null]
        );
        return deviceToken;
      };

      // Issue session + trusted-device cookies (login/registration success).
      const issueSessionAndDevice = async (userId) => {
        const sessionToken = await issueSession(userId);
        const deviceToken = await issueTrustedDevice(userId);
        return [buildCookieHeader(sessionToken, SESSION_MAX_AGE), buildDeviceCookieHeader(deviceToken, DEVICE_MAX_AGE)];
      };

      // Resolve the iu_device cookie to a user id, or null when this device is not trusted.
      const trustedDeviceUserId = async () => {
        const cookies = parseCookies(req.headers.cookie);
        const token = cookies.iu_device;
        if (!token) return null;
        const { rows } = await pool.query(
          `SELECT td.id, td.user_id FROM trusted_devices td
           JOIN users u ON td.user_id = u.id
           WHERE td.token_hash = $1 AND u.deleted_at IS NULL`,
          [sha256(token)]
        );
        if (rows.length === 0) return null;
        await pool.query(`UPDATE trusted_devices SET last_used_at = NOW() WHERE id = $1`, [rows[0].id]);
        return rows[0].user_id;
      };

      // Send a 6-digit email code for the given purpose.
      // Returns 'ok' or 'rate_limited'. Rate limit: 5 codes per email per hour (all purposes).
      const issueEmailCode = async (email, purpose) => {
        const countRes = await pool.query(
          `SELECT COUNT(*) FROM email_codes WHERE email = $1 AND created_at > NOW() - INTERVAL '1 hour'`,
          [email]
        );
        if (parseInt(countRes.rows[0].count, 10) >= 5) return 'rate_limited';
        if (codeSendCapReached()) return 'rate_limited';
        await pool.query(
          `UPDATE email_codes SET used_at = NOW() WHERE email = $1 AND purpose = $2 AND used_at IS NULL`,
          [email, purpose]
        );
        const code = String(crypto.randomInt(100000, 1000000));
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
        await pool.query(
          `INSERT INTO email_codes (email, code_hash, purpose, expires_at, attempts, created_at)
           VALUES ($1, $2, $3, $4, 0, NOW())`,
          [email, sha256(code), purpose, expiresAt]
        );
        await mailer.sendCode(email, code);
        codeSendTimes.push(Date.now());
        return 'ok';
      };

      // Verify a 6-digit code for (email, purpose). On success the code is consumed.
      // Returns 'ok' | 'invalid' | 'max_attempts'.
      const verifyEmailCode = async (email, code, purpose) => {
        const { rows } = await pool.query(
          `SELECT id, code_hash, attempts FROM email_codes
           WHERE email = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > NOW()
           ORDER BY created_at DESC LIMIT 1`,
          [email, purpose]
        );
        if (rows.length === 0) return 'invalid';
        const record = rows[0];
        if (record.attempts >= 5) return 'max_attempts';
        if (!hashEqual(sha256(code), record.code_hash)) {
          await pool.query(`UPDATE email_codes SET attempts = attempts + 1 WHERE id = $1`, [record.id]);
          return 'invalid';
        }
        await pool.query(`UPDATE email_codes SET used_at = NOW() WHERE id = $1`, [record.id]);
        return 'ok';
      };

      // Failed-auth tracking for login throttling, kept per email in the DB
      // (same per-email counting style as the email-code issuance limit).
      // Two independent counters: 'password' (wrong password on /auth/login)
      // locks at 10 failures in 15 minutes; 'code' (wrong email code on any
      // verify endpoint) locks at 20 failures in 15 minutes. Underneath,
      // the per-code attempt cap (5) and the code-issuance cap (5/hour per
      // email) stay in force.
      const AUTH_LOCK_WINDOW_MIN = 15;
      const AUTH_LOCK_THRESHOLDS = { password: 10, code: 20 };
      const countAuthFailures = async (email, kind) => {
        const { rows } = await pool.query(
          `SELECT COUNT(*)::int AS count FROM auth_failures
           WHERE email = $1 AND kind = $2 AND created_at > NOW() - INTERVAL '${AUTH_LOCK_WINDOW_MIN} minutes'`,
          [email, kind]
        );
        return rows[0].count;
      };
      const isAuthLocked = async (email, kind) => {
        if (!email) return false;
        return (await countAuthFailures(email, kind)) >= AUTH_LOCK_THRESHOLDS[kind];
      };
      const recordAuthFailure = async (email, kind) => {
        if (!email) return;
        await pool.query(
          `DELETE FROM auth_failures WHERE email = $1 AND kind = $2 AND created_at <= NOW() - INTERVAL '1 hour'`,
          [email, kind]
        );
        await pool.query(
          `INSERT INTO auth_failures (email, kind, created_at) VALUES ($1, $2, NOW())`,
          [email, kind]
        );
      };
      const clearAuthFailures = async (email, kind) => {
        if (!email) return;
        await pool.query(`DELETE FROM auth_failures WHERE email = $1 AND kind = $2`, [email, kind]);
      };

      // One-time token that authorises setting a password (registration / reset).
      const issueSetupToken = async (userId, purpose) => {
        const token = crypto.randomBytes(32).toString('base64url');
        const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
        await pool.query(
          `INSERT INTO password_setup_tokens (user_id, token_hash, purpose, expires_at, created_at)
           VALUES ($1, $2, $3, $4, NOW())`,
          [userId, sha256(token), purpose, expiresAt]
        );
        return token;
      };

      // Validate + consume a setup token. Returns the token row or null.
      const consumeSetupToken = async (token, purpose) => {
        if (!token) return null;
        const { rows } = await pool.query(
          `SELECT id, user_id FROM password_setup_tokens
           WHERE token_hash = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > NOW()`,
          [sha256(token), purpose]
        );
        if (rows.length === 0) return null;
        await pool.query(`UPDATE password_setup_tokens SET used_at = NOW() WHERE id = $1`, [rows[0].id]);
        return rows[0];
      };

      const migrateGuestLikes = async (userId, guestLikes) => {
        let migratedCount = 0;
        for (const item of guestLikes || []) {
          if (!item.tenant || !item.product_id) continue;
          const refRes = await pool.query(
            `SELECT canonical_id FROM product_refs WHERE tenant = $1 AND product_id = $2`,
            [item.tenant, item.product_id]
          );
          const canonicalId = refRes.rows[0]?.canonical_id || null;
          const insertLike = await pool.query(
            `INSERT INTO likes (user_id, tenant, product_id, canonical_id, notify, created_at)
             VALUES ($1, $2, $3, $4, false, NOW())
             ON CONFLICT (user_id, tenant, product_id) DO NOTHING
             RETURNING 1`,
            [userId, item.tenant, item.product_id, canonicalId]
          );
          if (insertLike.rows.length > 0) {
            migratedCount++;
            await pool.query(
              `INSERT INTO price_watches (tenant, product_id, canonical_id)
               VALUES ($1, $2, $3)
               ON CONFLICT DO NOTHING`,
              [item.tenant, item.product_id, canonicalId]
            );
          }
        }
        return migratedCount;
      };

      const readEmailAndCode = async () => {
        const body = await readJsonBody(req);
        return {
          body,
          email: typeof body.email === 'string' ? body.email.trim() : '',
          code: typeof body.code === 'string' ? body.code.trim() : '',
          guestLikes: Array.isArray(body.guest_likes) ? body.guest_likes : [],
        };
      };

      // Helper for authenticating via iu_session cookie
      const authenticate = async () => {
        const cookies = parseCookies(req.headers.cookie);
        const token = cookies.iu_session;
        if (!token) return null;

        const tokenHash = sha256(token);
        const query = `
          SELECT s.id AS session_id, s.token_hash, s.user_id, s.expires_at,
                 u.id, u.email, u.display_name, u.password_hash, u.created_at, u.deleted_at,
                 u.pwa_installed_at, u.email_notify
          FROM sessions s
          JOIN users u ON s.user_id = u.id
          WHERE s.token_hash = $1
        `;
        const { rows } = await pool.query(query, [tokenHash]);
        if (rows.length === 0) return null;

        const row = rows[0];
        if (new Date(row.expires_at) <= new Date()) return null;
        if (row.deleted_at) return null;

        return {
          sessionId: row.session_id,
          tokenHash: row.token_hash,
          user: {
            id: row.id,
            email: row.email,
            display_name: row.display_name,
            password_hash: row.password_hash,
            created_at: row.created_at,
            pwa_installed_at: row.pwa_installed_at,
            email_notify: row.email_notify,
          },
        };
      };

      // 2. POST /api/v1/auth/email/request
      // Legacy / migration code login (for users who have not set a password yet).
      if (method === 'POST' && pathname === '/api/v1/auth/email/request') {
        const body = await readJsonBody(req);
        const email = typeof body.email === 'string' ? body.email.trim() : '';
        if (!email || !EMAIL_REGEX.test(email)) {
          return sendJson(res, 400, { error: 'Invalid email' });
        }
        if (!hitIpLimit('send', req, 10)) {
          return sendJson(res, 429, { error: 'Too many requests' });
        }
        if ((await issueEmailCode(email, 'login')) === 'rate_limited') {
          return sendJson(res, 429, { error: 'Too many requests' });
        }
        return sendJson(res, 200, { ok: true });
      }

      // 2b. POST /api/v1/auth/register/request — step 1 of registration: send code.
      if (method === 'POST' && pathname === '/api/v1/auth/register/request') {
        const body = await readJsonBody(req);
        const email = typeof body.email === 'string' ? body.email.trim() : '';
        if (!email || !EMAIL_REGEX.test(email)) {
          return sendJson(res, 400, { error: 'Invalid email' });
        }
        if (!hitIpLimit('send', req, 10)) {
          return sendJson(res, 429, { error: 'Too many requests' });
        }
        // F-03: this endpoint must not reveal whether the address is
        // already registered or whether it has a password (ADMIN_DESIGN
        // section 3). Every well-formed request gets the same 200
        // response; for an existing account no code is sent, and the
        // already-registered case is handled only after code
        // verification in /register/verify.
        const existing = await findUserByEmail(email);
        if (existing && !existing.deleted_at) {
          return sendJson(res, 200, { ok: true });
        }
        // Even when the per-email/global send cap is hit, keep the
        // response identical (the code is simply not sent).
        await issueEmailCode(email, 'register');
        return sendJson(res, 200, { ok: true });
      }

      // 2c. POST /api/v1/auth/register/verify — step 2: verify code, return a setup token.
      if (method === 'POST' && pathname === '/api/v1/auth/register/verify') {
        const { email, code } = await readEmailAndCode();
        if (!email || !code) {
          return sendJson(res, 400, { error: 'Missing email or code' });
        }
        if (!hitIpLimit('verify', req, 30)) {
          return sendJson(res, 429, { error: 'Too many attempts' });
        }
        if (await isAuthLocked(email, 'code')) return sendJson(res, 429, { error: 'Too many attempts' });
        const result = await verifyEmailCode(email, code, 'register');
        if (result === 'max_attempts') return sendJson(res, 400, { error: 'Max attempts exceeded' });
        if (result !== 'ok') { await recordAuthFailure(email, 'code'); return sendJson(res, 400, { error: 'Invalid or expired code' }); }

        let user = await findUserByEmail(email);
        if (user && user.deleted_at) {
          return sendJson(res, 403, { error: 'Account deleted' });
        }
        if (user && user.password_hash) {
          return sendJson(res, 409, { error: 'already_registered', password_set: true });
        }
        if (!user) {
          const insertRes = await pool.query(
            `INSERT INTO users (email, created_at) VALUES ($1, NOW()) RETURNING id, email, display_name, password_hash`,
            [email]
          );
          user = insertRes.rows[0];
        }
        const setupToken = await issueSetupToken(user.id, 'register');
        return sendJson(res, 200, { ok: true, setup_token: setupToken });
      }

      // 2d. POST /api/v1/auth/register/set-password — step 3: set password, log in, trust device.
      if (method === 'POST' && pathname === '/api/v1/auth/register/set-password') {
        const body = await readJsonBody(req);
        const pwError = validatePassword(body.password);
        if (pwError) return sendJson(res, 400, { error: pwError });
        const tokenRow = await consumeSetupToken(typeof body.setup_token === 'string' ? body.setup_token : '', 'register');
        if (!tokenRow) return sendJson(res, 400, { error: 'Invalid or expired setup token' });

        const updateRes = await pool.query(
          `UPDATE users SET password_hash = $1, password_set_at = NOW(), last_login_at = NOW()
           WHERE id = $2 AND deleted_at IS NULL
           RETURNING id, email, display_name, password_hash`,
          [hashPassword(body.password), tokenRow.user_id]
        );
        if (updateRes.rows.length === 0) return sendJson(res, 403, { error: 'Account deleted' });
        const user = updateRes.rows[0];
        const cookies = await issueSessionAndDevice(user.id);
        return sendJson(res, 200, { user: publicUser(user) }, { 'Set-Cookie': cookies });
      }

      // 2e. POST /api/v1/auth/login — email + password.
      // Trusted device: session issued directly. New device: email-code challenge.
      if (method === 'POST' && pathname === '/api/v1/auth/login') {
        const { body, email, guestLikes } = await readEmailAndCode();
        const password = typeof body.password === 'string' ? body.password : '';
        if (!email || !password) {
          return sendJson(res, 400, { error: 'Missing email or password' });
        }
        if (await isAuthLocked(email, 'password')) {
          return sendJson(res, 429, { error: 'Too many attempts' });
        }
        const user = await findUserByEmail(email);
        if (!user || user.deleted_at) {
          return sendJson(res, 401, { error: 'Invalid email or password' });
        }
        if (!user.password_hash) {
          return sendJson(res, 401, { error: 'password_not_set', password_set: false });
        }
        if (!verifyPassword(password, user.password_hash)) {
          await recordAuthFailure(email, 'password');
          return sendJson(res, 401, { error: 'Invalid email or password' });
        }
        await clearAuthFailures(email, 'password');

        const deviceUserId = await trustedDeviceUserId();
        if (deviceUserId === user.id) {
          const sessionToken = await issueSession(user.id);
          await pool.query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [user.id]);
          const migrated = await migrateGuestLikes(user.id, guestLikes);
          return sendJson(
            res, 200,
            { user: publicUser(user), trusted_device: true, migrated },
            { 'Set-Cookie': buildCookieHeader(sessionToken, SESSION_MAX_AGE) }
          );
        }

        // Untrusted device: require an email code before issuing a session.
        if ((await issueEmailCode(email, 'login_challenge')) === 'rate_limited') {
          return sendJson(res, 429, { error: 'Too many requests', code_required: true });
        }
        return sendJson(res, 401, { error: 'email_code_required', code_required: true, challenge: 'email_code' });
      }

      // 2f. POST /api/v1/auth/login/verify-code — complete the untrusted-device challenge.
      if (method === 'POST' && pathname === '/api/v1/auth/login/verify-code') {
        const { email, code, guestLikes } = await readEmailAndCode();
        if (!email || !code) {
          return sendJson(res, 400, { error: 'Missing email or code' });
        }
        if (!hitIpLimit('verify', req, 30)) {
          return sendJson(res, 429, { error: 'Too many attempts' });
        }
        const user = await findUserByEmail(email);
        if (!user || user.deleted_at || !user.password_hash) {
          return sendJson(res, 400, { error: 'Invalid or expired code' });
        }
        if (await isAuthLocked(email, 'code')) return sendJson(res, 429, { error: 'Too many attempts' });
        const result = await verifyEmailCode(email, code, 'login_challenge');
        if (result === 'max_attempts') return sendJson(res, 400, { error: 'Max attempts exceeded' });
        if (result !== 'ok') { await recordAuthFailure(email, 'code'); return sendJson(res, 400, { error: 'Invalid or expired code' }); }

        await pool.query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [user.id]);
        const migrated = await migrateGuestLikes(user.id, guestLikes);
        const cookies = await issueSessionAndDevice(user.id);
        return sendJson(res, 200, { user: publicUser(user), trusted_device: true, migrated }, { 'Set-Cookie': cookies });
      }

      // 2g. POST /api/v1/auth/password/set — initial password setup for a logged-in
      // legacy user (code login). Blocked once a password exists.
      if (method === 'POST' && pathname === '/api/v1/auth/password/set') {
        const auth = await authenticate();
        if (!auth) return sendJson(res, 401, { error: 'Unauthorized' });
        if (auth.user.password_hash) {
          return sendJson(res, 400, { error: 'Password already set', password_set: true });
        }
        const body = await readJsonBody(req);
        const pwError = validatePassword(body.password);
        if (pwError) return sendJson(res, 400, { error: pwError });
        const updateRes = await pool.query(
          `UPDATE users SET password_hash = $1, password_set_at = NOW()
           WHERE id = $2 RETURNING id, email, display_name, password_hash`,
          [hashPassword(body.password), auth.user.id]
        );
        return sendJson(res, 200, { user: publicUser(updateRes.rows[0]) });
      }

      // 2h. POST /api/v1/auth/password/reset/request — send a reset code.
      // Always 200 for well-formed emails, to avoid account enumeration.
      if (method === 'POST' && pathname === '/api/v1/auth/password/reset/request') {
        const body = await readJsonBody(req);
        const email = typeof body.email === 'string' ? body.email.trim() : '';
        if (!email || !EMAIL_REGEX.test(email)) {
          return sendJson(res, 400, { error: 'Invalid email' });
        }
        if (!hitIpLimit('send', req, 10)) {
          return sendJson(res, 429, { error: 'Too many requests' });
        }
        const user = await findUserByEmail(email);
        if (user && !user.deleted_at) {
          if ((await issueEmailCode(email, 'password_reset')) === 'rate_limited') {
            return sendJson(res, 429, { error: 'Too many requests' });
          }
        }
        return sendJson(res, 200, { ok: true });
      }

      // 2i. POST /api/v1/auth/password/reset/verify — verify reset code, return a setup token.
      if (method === 'POST' && pathname === '/api/v1/auth/password/reset/verify') {
        const { email, code } = await readEmailAndCode();
        if (!email || !code) {
          return sendJson(res, 400, { error: 'Missing email or code' });
        }
        if (!hitIpLimit('verify', req, 30)) {
          return sendJson(res, 429, { error: 'Too many attempts' });
        }
        const user = await findUserByEmail(email);
        if (!user || user.deleted_at) {
          return sendJson(res, 400, { error: 'Invalid or expired code' });
        }
        if (await isAuthLocked(email, 'code')) return sendJson(res, 429, { error: 'Too many attempts' });
        const result = await verifyEmailCode(email, code, 'password_reset');
        if (result === 'max_attempts') return sendJson(res, 400, { error: 'Max attempts exceeded' });
        if (result !== 'ok') { await recordAuthFailure(email, 'code'); return sendJson(res, 400, { error: 'Invalid or expired code' }); }
        const setupToken = await issueSetupToken(user.id, 'password_reset');
        return sendJson(res, 200, { ok: true, setup_token: setupToken });
      }

      // 2j. POST /api/v1/auth/password/reset/set-password — set a new password.
      // Invalidates all existing sessions and trusted devices for the user.
      if (method === 'POST' && pathname === '/api/v1/auth/password/reset/set-password') {
        const body = await readJsonBody(req);
        const pwError = validatePassword(body.password);
        if (pwError) return sendJson(res, 400, { error: pwError });
        const tokenRow = await consumeSetupToken(typeof body.setup_token === 'string' ? body.setup_token : '', 'password_reset');
        if (!tokenRow) return sendJson(res, 400, { error: 'Invalid or expired setup token' });

        const updateRes = await pool.query(
          `UPDATE users SET password_hash = $1, password_set_at = NOW(), last_login_at = NOW()
           WHERE id = $2 AND deleted_at IS NULL
           RETURNING id, email, display_name, password_hash`,
          [hashPassword(body.password), tokenRow.user_id]
        );
        if (updateRes.rows.length === 0) return sendJson(res, 403, { error: 'Account deleted' });
        const user = updateRes.rows[0];
        await pool.query(`DELETE FROM sessions WHERE user_id = $1`, [user.id]);
        await pool.query(`DELETE FROM trusted_devices WHERE user_id = $1`, [user.id]);
        const cookies = await issueSessionAndDevice(user.id);
        return sendJson(res, 200, { user: publicUser(user) }, { 'Set-Cookie': cookies });
      }

      // 3. POST /api/v1/auth/email/verify
      // Legacy / migration code login. Only for users without a password:
      // users who already set a password must use /auth/login (+ challenge).
      // The response carries password_set so the client can force the
      // initial password setup until it is done.
      if (method === 'POST' && pathname === '/api/v1/auth/email/verify') {
        const { email, code, guestLikes } = await readEmailAndCode();
        if (!email || !code) {
          return sendJson(res, 400, { error: 'Missing email or code' });
        }
        if (!hitIpLimit('verify', req, 30)) {
          return sendJson(res, 429, { error: 'Too many attempts' });
        }

        if (await isAuthLocked(email, 'code')) return sendJson(res, 429, { error: 'Too many attempts' });
        const result = await verifyEmailCode(email, code, 'login');
        if (result === 'max_attempts') return sendJson(res, 400, { error: 'Max attempts exceeded' });
        if (result !== 'ok') { await recordAuthFailure(email, 'code'); return sendJson(res, 400, { error: 'Invalid or expired code' }); }

        // Find or create user
        let user = await findUserByEmail(email);
        if (user) {
          if (user.deleted_at) {
            return sendJson(res, 403, { error: 'Account deleted' });
          }
          if (user.password_hash) {
            return sendJson(res, 403, { error: 'password_login_required', password_set: true });
          }
          await pool.query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [user.id]);
        } else {
          const insertRes = await pool.query(
            `INSERT INTO users (email, created_at, last_login_at)
             VALUES ($1, NOW(), NOW())
             RETURNING id, email, display_name, password_hash`,
            [email]
          );
          user = insertRes.rows[0];
        }

        const migratedCount = await migrateGuestLikes(user.id, guestLikes);
        const cookies = await issueSessionAndDevice(user.id);
        return sendJson(
          res,
          200,
          { user: publicUser(user), migrated: migratedCount },
          { 'Set-Cookie': cookies }
        );
      }

      // 4. POST /api/v1/auth/logout
      if (method === 'POST' && pathname === '/api/v1/auth/logout') {
        const auth = await authenticate();
        if (!auth) return sendJson(res, 401, { error: 'Unauthorized' });

        await pool.query(`DELETE FROM sessions WHERE token_hash = $1`, [auth.tokenHash]);
        const cookieHeader = buildCookieHeader('', 0);
        return sendJson(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader });
      }

      // 5. GET /api/v1/me
      if (method === 'GET' && pathname === '/api/v1/me') {
        const auth = await authenticate();
        if (!auth) return sendJson(res, 401, { error: 'Unauthorized' });

        return sendJson(res, 200, {
          user: {
            id: auth.user.id,
            email: auth.user.email,
            display_name: auth.user.display_name,
            created_at: auth.user.created_at,
            password_set: Boolean(auth.user.password_hash),
            pwa_installed: Boolean(auth.user.pwa_installed_at),
            pwa_installed_at: auth.user.pwa_installed_at,
            email_notify: Boolean(auth.user.email_notify),
          },
        });
      }

      // 5b. POST /api/v1/me/pwa-installed
      // Client-side PWA signals (appinstalled event / standalone launch) are
      // reported here by the front-end. The FIRST detection wins: later
      // reports never overwrite pwa_installed_at.
      if (method === 'POST' && pathname === '/api/v1/me/pwa-installed') {
        const auth = await authenticate();
        if (!auth) return sendJson(res, 401, { error: 'Unauthorized' });

        const updateRes = await pool.query(
          `UPDATE users SET pwa_installed_at = NOW()
           WHERE id = $1 AND pwa_installed_at IS NULL
           RETURNING pwa_installed_at`,
          [auth.user.id]
        );
        let installedAt = updateRes.rows[0]?.pwa_installed_at || auth.user.pwa_installed_at;
        if (!installedAt) {
          const { rows } = await pool.query(
            `SELECT pwa_installed_at FROM users WHERE id = $1`,
            [auth.user.id]
          );
          installedAt = rows[0]?.pwa_installed_at || null;
        }
        return sendJson(res, 200, { ok: true, pwa_installed_at: installedAt });
      }

      // 6. PATCH /api/v1/me
      if (method === 'PATCH' && pathname === '/api/v1/me') {
        const auth = await authenticate();
        if (!auth) return sendJson(res, 401, { error: 'Unauthorized' });

        const body = await readJsonBody(req);
        const sets = [];
        const params = [];
        if (body.display_name !== undefined) {
          params.push(body.display_name);
          sets.push(`display_name = $${params.length}`);
        }
        if (body.email_notify !== undefined) {
          params.push(Boolean(body.email_notify));
          sets.push(`email_notify = $${params.length}`);
        }
        if (sets.length === 0) {
          return sendJson(res, 400, { error: 'Nothing to update' });
        }
        params.push(auth.user.id);
        const updateRes = await pool.query(
          `UPDATE users SET ${sets.join(', ')} WHERE id = $${params.length}
           RETURNING id, email, display_name, created_at, email_notify`,
          params
        );

        return sendJson(res, 200, { user: updateRes.rows[0] });
      }

      // 7. DELETE /api/v1/me
      if (method === 'DELETE' && pathname === '/api/v1/me') {
        const auth = await authenticate();
        if (!auth) return sendJson(res, 401, { error: 'Unauthorized' });

        const userId = auth.user.id;
        await pool.query(`DELETE FROM likes WHERE user_id = $1`, [userId]);
        await pool.query(`DELETE FROM view_history WHERE user_id = $1`, [userId]);
        await pool.query(`DELETE FROM notifications WHERE user_id = $1`, [userId]);
        await pool.query(`DELETE FROM passkeys WHERE user_id = $1`, [userId]);
        await pool.query(`DELETE FROM sessions WHERE user_id = $1`, [userId]);
        await pool.query(`DELETE FROM trusted_devices WHERE user_id = $1`, [userId]);
        await pool.query(`DELETE FROM password_setup_tokens WHERE user_id = $1`, [userId]);
        await pool.query(`DELETE FROM follows WHERE user_id = $1`, [userId]);
        await pool.query(`DELETE FROM webauthn_challenges WHERE user_id = $1`, [userId]);

        const deletedEmail = `deleted-${userId}@deleted.invalid`;
        await pool.query(
          `UPDATE users SET deleted_at = NOW(), email = $1, display_name = NULL, password_hash = NULL, password_set_at = NULL, pwa_installed_at = NULL WHERE id = $2`,
          [deletedEmail, userId]
        );

        const clearCookies = [buildCookieHeader('', 0), buildDeviceCookieHeader('', 0)];
        return sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearCookies });
      }

      // 8. GET /api/v1/likes
      if (method === 'GET' && pathname === '/api/v1/likes') {
        const auth = await authenticate();
        if (!auth) return sendJson(res, 401, { error: 'Unauthorized' });

        const { rows } = await pool.query(
          `SELECT user_id, tenant, product_id, canonical_id, notify, created_at
           FROM likes
           WHERE user_id = $1
           ORDER BY created_at DESC`,
          [auth.user.id]
        );
        return sendJson(res, 200, rows);
      }

      // 8b. GET /api/v1/likes/resolve?items=tenant:code,... — public
      // product/poster names for labelling cross-tenant likes (the
      // tenant likes panel and the go-top settings view). Names are
      // public page data; legacy alias codes resolve too.
      if (method === 'GET' && pathname === '/api/v1/likes/resolve') {
        const raw = String(urlObj.searchParams.get('items') || '');
        const pairs = raw.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 50)
          .map((s) => { const i = s.indexOf(':'); return i > 0 ? { tenant: s.slice(0, i), code: s.slice(i + 1) } : null; })
          .filter(Boolean);
        const items = [];
        for (const p of pairs) {
          const { rows } = await pool.query(
            `SELECT po.display_name AS poster_name, pr.name AS product_name
             FROM posters po JOIN poster_products pr ON pr.poster_id = po.id
             WHERE po.slug = $1 AND po.status = 'active' AND pr.status = 'active'
               AND (pr.product_code = $2 OR EXISTS (
                 SELECT 1 FROM poster_product_aliases al
                 WHERE al.poster_id = po.id AND al.product_id = pr.id AND al.alias = $2))`,
            [p.tenant, p.code]
          );
          if (rows.length) items.push({ tenant: p.tenant, product_id: p.code, product_name: rows[0].product_name, poster_name: rows[0].poster_name });
        }
        return sendJson(res, 200, { items });
      }

      // 9. PUT /api/v1/likes
      if (method === 'PUT' && pathname === '/api/v1/likes') {
        const auth = await authenticate();
        if (!auth) return sendJson(res, 401, { error: 'Unauthorized' });

        const body = await readJsonBody(req);
        const { tenant, product_id, notify = false } = body;
        if (!tenant || !product_id) {
          return sendJson(res, 400, { error: 'Missing tenant or product_id' });
        }

        const refRes = await pool.query(
          `SELECT canonical_id FROM product_refs WHERE tenant = $1 AND product_id = $2`,
          [tenant, product_id]
        );
        const canonicalId = refRes.rows[0]?.canonical_id || null;

        const upsertRes = await pool.query(
          `INSERT INTO likes (user_id, tenant, product_id, canonical_id, notify, created_at)
           VALUES ($1, $2, $3, $4, $5, NOW())
           ON CONFLICT (user_id, tenant, product_id)
           DO UPDATE SET canonical_id = EXCLUDED.canonical_id, notify = EXCLUDED.notify
           RETURNING user_id, tenant, product_id, canonical_id, notify, created_at`,
          [auth.user.id, tenant, product_id, canonicalId, Boolean(notify)]
        );

        await pool.query(
          `INSERT INTO price_watches (tenant, product_id, canonical_id)
           VALUES ($1, $2, $3)
           ON CONFLICT DO NOTHING`,
          [tenant, product_id, canonicalId]
        );

        return sendJson(res, 200, upsertRes.rows[0]);
      }

      // 10. PATCH /api/v1/likes/:tenant/:product_id
      const patchLikeMatch = pathname.match(/^\/api\/v1\/likes\/([^/]+)\/([^/]+)$/);
      if (method === 'PATCH' && patchLikeMatch) {
        const auth = await authenticate();
        if (!auth) return sendJson(res, 401, { error: 'Unauthorized' });

        const tenant = decodeURIComponent(patchLikeMatch[1]);
        const productId = decodeURIComponent(patchLikeMatch[2]);
        const body = await readJsonBody(req);

        if (body.notify === undefined) {
          return sendJson(res, 400, { error: 'Missing notify field' });
        }

        const updateRes = await pool.query(
          `UPDATE likes
           SET notify = $1
           WHERE user_id = $2 AND tenant = $3 AND product_id = $4
           RETURNING user_id, tenant, product_id, canonical_id, notify, created_at`,
          [Boolean(body.notify), auth.user.id, tenant, productId]
        );

        if (updateRes.rows.length === 0) {
          return sendJson(res, 404, { error: 'Not found' });
        }
        return sendJson(res, 200, updateRes.rows[0]);
      }

      // 11. DELETE /api/v1/likes/:tenant/:product_id
      const deleteLikeMatch = pathname.match(/^\/api\/v1\/likes\/([^/]+)\/([^/]+)$/);
      if (method === 'DELETE' && deleteLikeMatch) {
        const auth = await authenticate();
        if (!auth) return sendJson(res, 401, { error: 'Unauthorized' });

        const tenant = decodeURIComponent(deleteLikeMatch[1]);
        const productId = decodeURIComponent(deleteLikeMatch[2]);

        await pool.query(
          `DELETE FROM likes WHERE user_id = $1 AND tenant = $2 AND product_id = $3`,
          [auth.user.id, tenant, productId]
        );
        return sendJson(res, 200, { ok: true });
      }

      // 12. GET /api/v1/ranking
      if (method === 'GET' && pathname === '/api/v1/ranking') {
        const scope = urlObj.searchParams.get('scope');
        const filter = scope === 'weekly'
          ? `WHERE created_at > NOW() - INTERVAL '7 days'`
          : scope === 'monthly'
            ? `WHERE created_at > NOW() - INTERVAL '30 days'`
            : '';

        const sql = `
          WITH scoped_likes AS (
            SELECT tenant, product_id, canonical_id
            FROM likes
            ${filter}
          )
          SELECT 
            COALESCE(canonical_id::text, tenant || ':' || product_id) AS key,
            canonical_id,
            (ARRAY_AGG(tenant))[1] AS tenant,
            (ARRAY_AGG(product_id))[1] AS product_id,
            COUNT(*)::int AS count
          FROM scoped_likes
          GROUP BY COALESCE(canonical_id::text, tenant || ':' || product_id), canonical_id
          ORDER BY count DESC
          LIMIT 50
        `;

        const { rows } = await pool.query(sql);
        const items = rows.map((r) => ({
          key: r.key,
          canonical_id: r.canonical_id,
          tenant: r.tenant,
          product_id: r.product_id,
          count: r.count,
        }));
        return sendJson(res, 200, { items });
      }

      // 13. GET /api/v1/like-counts
      if (method === 'GET' && pathname === '/api/v1/like-counts') {
        const tenant = urlObj.searchParams.get('tenant');
        if (!tenant) {
          return sendJson(res, 400, { error: 'Missing tenant query parameter' });
        }

        const { rows } = await pool.query(
          `SELECT product_id, COUNT(*)::int AS count
           FROM likes
           WHERE tenant = $1
           GROUP BY product_id`,
          [tenant]
        );

        const counts = {};
        for (const row of rows) {
          counts[row.product_id] = row.count;
        }
        return sendJson(res, 200, { counts });
      }

      // 14. GET /api/v1/notifications/unread-count
      if (method === 'GET' && pathname === '/api/v1/notifications/unread-count') {
        const auth = await authenticate();
        if (!auth) return sendJson(res, 401, { error: 'Unauthorized' });

        const countRes = await pool.query(
          `SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND read_at IS NULL`,
          [auth.user.id]
        );
        return sendJson(res, 200, { count: countRes.rows[0].count });
      }

      // 14. GET /api/v1/notifications
      if (method === 'GET' && pathname === '/api/v1/notifications') {
        const auth = await authenticate();
        if (!auth) return sendJson(res, 401, { error: 'Unauthorized' });

        const { rows } = await pool.query(
          `SELECT id, user_id, type, tenant, product_id, payload, created_at, read_at
           FROM notifications
           WHERE user_id = $1
           ORDER BY created_at DESC
           LIMIT 50`,
          [auth.user.id]
        );
        return sendJson(res, 200, rows);
      }

      // 14. POST /api/v1/notifications/:id/read
      const readNotifMatch = pathname.match(/^\/api\/v1\/notifications\/([^/]+)\/read$/);
      if (method === 'POST' && readNotifMatch) {
        const auth = await authenticate();
        if (!auth) return sendJson(res, 401, { error: 'Unauthorized' });

        const notifId = decodeURIComponent(readNotifMatch[1]);
        const updateRes = await pool.query(
          `UPDATE notifications
           SET read_at = NOW()
           WHERE id = $1 AND user_id = $2
           RETURNING id`,
          [notifId, auth.user.id]
        );

        if (updateRes.rows.length === 0) {
          return sendJson(res, 404, { error: 'Notification not found' });
        }
        return sendJson(res, 200, { ok: true });
      }

      // ---- WebAuthn (passkey) helpers ----
      const issueChallenge = async (userId, purpose) => {
        const challenge = b64url(crypto.randomBytes(32));
        await pool.query(
          `INSERT INTO webauthn_challenges (user_id, challenge_hash, purpose, expires_at, created_at)
           VALUES ($1, $2, $3, NOW() + INTERVAL '5 minutes', NOW())`,
          [userId, sha256(challenge), purpose]
        );
        return challenge;
      };
      // Consume a challenge by its plaintext value; returns the row or null.
      const consumeChallenge = async (challenge, purpose) => {
        if (!challenge) return null;
        const { rows } = await pool.query(
          `SELECT id, user_id FROM webauthn_challenges
           WHERE challenge_hash = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > NOW()`,
          [sha256(challenge), purpose]
        );
        if (rows.length === 0) return null;
        await pool.query(`UPDATE webauthn_challenges SET used_at = NOW() WHERE id = $1`, [rows[0].id]);
        return rows[0];
      };
      const parseClientData = (clientDataBuf) => {
        try {
          return JSON.parse(clientDataBuf.toString('utf8'));
        } catch {
          return null;
        }
      };
      const clientDataOk = (cd, expectedType) => {
        if (!cd || cd.type !== expectedType || typeof cd.origin !== 'string') return false;
        let origin;
        try {
          origin = new URL(cd.origin);
        } catch {
          return false;
        }
        if (origin.protocol !== 'https:' && process.env.NODE_ENV === 'production') return false;
        return origin.hostname === RP_ID || origin.hostname.endsWith('.' + RP_ID);
      };
      const rpIdHashOk = (authData) => {
        const expected = crypto.createHash('sha256').update(RP_ID).digest();
        return authData && authData.rpIdHash.length === expected.length &&
          crypto.timingSafeEqual(authData.rpIdHash, expected);
      };

      // 16a. POST /api/v1/auth/passkey/register/options — begin passkey registration.
      if (method === 'POST' && pathname === '/api/v1/auth/passkey/register/options') {
        const auth = await authenticate();
        if (!auth) return sendJson(res, 401, { error: 'Unauthorized' });
        const challenge = await issueChallenge(auth.user.id, 'passkey_register');
        const { rows: existing } = await pool.query(
          `SELECT credential_id FROM passkeys WHERE user_id = $1`,
          [auth.user.id]
        );
        return sendJson(res, 200, {
          challenge,
          rp: { id: RP_ID, name: 'テーマ on アイテム' },
          user: {
            id: b64url(Buffer.from(auth.user.id, 'utf8')),
            name: auth.user.email,
            displayName: auth.user.display_name || auth.user.email,
          },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
          excludeCredentials: existing.map((r) => ({ type: 'public-key', id: r.credential_id })),
          authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
          attestation: 'none',
          timeout: 300000,
        });
      }

      // 16b. POST /api/v1/auth/passkey/register/verify — finish registration.
      if (method === 'POST' && pathname === '/api/v1/auth/passkey/register/verify') {
        const auth = await authenticate();
        if (!auth) return sendJson(res, 401, { error: 'Unauthorized' });
        const body = await readJsonBody(req);
        const resp = body.response || {};
        const clientDataBuf = b64urlToBuf(resp.clientDataJSON);
        const cd = parseClientData(clientDataBuf);
        if (!clientDataOk(cd, 'webauthn.create')) {
          return sendJson(res, 400, { error: 'Invalid client data' });
        }
        const challengeRow = await consumeChallenge(cd.challenge, 'passkey_register');
        if (!challengeRow || challengeRow.user_id !== auth.user.id) {
          return sendJson(res, 400, { error: 'Invalid or expired challenge' });
        }
        let attObj;
        try {
          const [parsed] = cborDecode(b64urlToBuf(resp.attestationObject));
          attObj = parsed;
        } catch {
          return sendJson(res, 400, { error: 'Invalid attestation object' });
        }
        if (!attObj || attObj.get('fmt') !== 'none') {
          return sendJson(res, 400, { error: 'Unsupported attestation format' });
        }
        const authData = parseAuthData(attObj.get('authData'));
        if (!authData || !rpIdHashOk(authData) || !(authData.flags & 0x01) || !authData.credentialId) {
          return sendJson(res, 400, { error: 'Invalid authenticator data' });
        }
        const jwk = coseToJwk(authData.coseKey);
        if (!jwk) return sendJson(res, 400, { error: 'Unsupported public key algorithm' });
        const credentialId = b64url(authData.credentialId);
        if (body.id && body.id !== credentialId) {
          return sendJson(res, 400, { error: 'Credential id mismatch' });
        }
        const transports = Array.isArray(body.transports) ? body.transports.join(',') : null;
        const insertRes = await pool.query(
          `INSERT INTO passkeys (credential_id, user_id, public_key, counter, transports, created_at)
           VALUES ($1, $2, $3, $4, $5, NOW())
           ON CONFLICT (credential_id) DO NOTHING
           RETURNING credential_id`,
          [credentialId, auth.user.id, JSON.stringify(jwk), authData.signCount, transports]
        );
        if (insertRes.rows.length === 0) {
          return sendJson(res, 409, { error: 'Passkey already registered' });
        }
        return sendJson(res, 200, { ok: true, credential_id: credentialId });
      }

      // 16c. GET /api/v1/me/passkeys — list the user's passkeys (no key material).
      if (method === 'GET' && pathname === '/api/v1/me/passkeys') {
        const auth = await authenticate();
        if (!auth) return sendJson(res, 401, { error: 'Unauthorized' });
        const { rows } = await pool.query(
          `SELECT credential_id, transports, created_at, last_used_at FROM passkeys
           WHERE user_id = $1 ORDER BY created_at ASC`,
          [auth.user.id]
        );
        return sendJson(res, 200, { passkeys: rows });
      }

      // 16d. DELETE /api/v1/me/passkeys/:credential_id
      const deletePasskeyMatch = pathname.match(/^\/api\/v1\/me\/passkeys\/(.+)$/);
      if (method === 'DELETE' && deletePasskeyMatch) {
        const auth = await authenticate();
        if (!auth) return sendJson(res, 401, { error: 'Unauthorized' });
        const credentialId = decodeURIComponent(deletePasskeyMatch[1]);
        await pool.query(
          `DELETE FROM passkeys WHERE credential_id = $1 AND user_id = $2`,
          [credentialId, auth.user.id]
        );
        return sendJson(res, 200, { ok: true });
      }

      // 16e. POST /api/v1/auth/passkey/login/options — begin passkey login
      // (discoverable credentials: the user is identified by the assertion).
      if (method === 'POST' && pathname === '/api/v1/auth/passkey/login/options') {
        const challenge = await issueChallenge(null, 'passkey_login');
        return sendJson(res, 200, {
          challenge,
          rpId: RP_ID,
          allowCredentials: [],
          userVerification: 'preferred',
          timeout: 300000,
        });
      }

      // 16f. POST /api/v1/auth/passkey/login/verify — verify the assertion,
      // issue a session and trust the device (a passkey is strong auth).
      if (method === 'POST' && pathname === '/api/v1/auth/passkey/login/verify') {
        const { body, guestLikes } = await readEmailAndCode();
        const resp = body.response || {};
        const credentialId = typeof body.id === 'string' ? body.id : '';
        const { rows: pkRows } = await pool.query(
          `SELECT credential_id, user_id, public_key, counter FROM passkeys WHERE credential_id = $1`,
          [credentialId]
        );
        if (pkRows.length === 0) {
          return sendJson(res, 401, { error: 'Passkey not found' });
        }
        const passkey = pkRows[0];
        const clientDataBuf = b64urlToBuf(resp.clientDataJSON);
        const cd = parseClientData(clientDataBuf);
        if (!clientDataOk(cd, 'webauthn.get')) {
          return sendJson(res, 400, { error: 'Invalid client data' });
        }
        const challengeRow = await consumeChallenge(cd.challenge, 'passkey_login');
        if (!challengeRow) {
          return sendJson(res, 400, { error: 'Invalid or expired challenge' });
        }
        const authData = parseAuthData(b64urlToBuf(resp.authenticatorData));
        if (!authData || !rpIdHashOk(authData) || !(authData.flags & 0x01)) {
          return sendJson(res, 400, { error: 'Invalid authenticator data' });
        }
        let jwk;
        try {
          jwk = JSON.parse(passkey.public_key);
        } catch {
          return sendJson(res, 500, { error: 'internal' });
        }
        const signed = Buffer.concat([
          b64urlToBuf(resp.authenticatorData),
          crypto.createHash('sha256').update(clientDataBuf).digest(),
        ]);
        let verified = false;
        try {
          verified = verifyAssertionSignature(jwk, signed, b64urlToBuf(resp.signature));
        } catch {
          verified = false;
        }
        if (!verified) {
          return sendJson(res, 401, { error: 'Invalid signature' });
        }
        if (authData.signCount > 0 && Number(passkey.counter) > 0 && authData.signCount <= Number(passkey.counter)) {
          return sendJson(res, 401, { error: 'Invalid signature counter' });
        }
        const { rows: userRows } = await pool.query(
          `SELECT id, email, display_name, password_hash FROM users WHERE id = $1 AND deleted_at IS NULL`,
          [passkey.user_id]
        );
        if (userRows.length === 0) {
          return sendJson(res, 401, { error: 'Passkey not found' });
        }
        const user = userRows[0];
        await pool.query(
          `UPDATE passkeys SET counter = $1, last_used_at = NOW() WHERE credential_id = $2`,
          [authData.signCount, credentialId]
        );
        await pool.query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [user.id]);
        const migrated = await migrateGuestLikes(user.id, guestLikes);
        const cookies = await issueSessionAndDevice(user.id);
        return sendJson(
          res, 200,
          { user: publicUser(user), trusted_device: true, migrated },
          { 'Set-Cookie': cookies }
        );
      }

      // 17. Follows (theme accounts)
      const KNOWN_TENANTS = ['kokonyasu', 'mugi', 'nemu', 'soruto', 'tsuku', 'siromiya', 'otel', 'crache', 'romu'];
      if (method === 'GET' && pathname === '/api/v1/follows') {
        const auth = await authenticate();
        if (!auth) return sendJson(res, 401, { error: 'Unauthorized' });
        const { rows } = await pool.query(
          `SELECT tenant, created_at FROM follows WHERE user_id = $1 ORDER BY created_at ASC`,
          [auth.user.id]
        );
        return sendJson(res, 200, { follows: rows.map((r) => r.tenant) });
      }
      if (method === 'PUT' && pathname === '/api/v1/follows') {
        const auth = await authenticate();
        if (!auth) return sendJson(res, 401, { error: 'Unauthorized' });
        const body = await readJsonBody(req);
        const tenant = typeof body.tenant === 'string' ? body.tenant : '';
        // Followable accounts: the legacy tenants plus every active
        // platform poster (self-registered posters included — the
        // hardcoded list alone silently broke follow on their pages).
        let known = KNOWN_TENANTS.includes(tenant);
        if (!known && tenant) {
          const { rows } = await pool.query(
            `SELECT 1 FROM posters WHERE slug = $1 AND status = 'active'`,
            [tenant]
          );
          known = rows.length > 0;
        }
        if (!known) {
          return sendJson(res, 400, { error: 'Unknown tenant' });
        }
        await pool.query(
          `INSERT INTO follows (user_id, tenant, created_at) VALUES ($1, $2, NOW())
           ON CONFLICT (user_id, tenant) DO NOTHING`,
          [auth.user.id, tenant]
        );
        return sendJson(res, 200, { ok: true, tenant });
      }
      const deleteFollowMatch = pathname.match(/^\/api\/v1\/follows\/([^/]+)$/);
      if (method === 'DELETE' && deleteFollowMatch) {
        const auth = await authenticate();
        if (!auth) return sendJson(res, 401, { error: 'Unauthorized' });
        const tenant = decodeURIComponent(deleteFollowMatch[1]);
        await pool.query(
          `DELETE FROM follows WHERE user_id = $1 AND tenant = $2`,
          [auth.user.id, tenant]
        );
        return sendJson(res, 200, { ok: true });
      }

      // 18. GET /api/v1/price-history?tenant=&product_id= (public price data)
      if (method === 'GET' && pathname === '/api/v1/price-history') {
        const tenant = urlObj.searchParams.get('tenant');
        const productId = urlObj.searchParams.get('product_id');
        if (!tenant || !productId) {
          return sendJson(res, 400, { error: 'Missing tenant or product_id' });
        }
        const { rows } = await pool.query(
          `SELECT price, checked_at FROM price_history
           WHERE tenant = $1 AND product_id = $2
           ORDER BY checked_at DESC LIMIT 90`,
          [tenant, productId]
        );
        const watchRes = await pool.query(
          `SELECT last_price, in_stock, last_checked_at FROM price_watches WHERE tenant = $1 AND product_id = $2`,
          [tenant, productId]
        );
        const history = rows.map((r) => ({ price: r.price, checked_at: r.checked_at })).reverse();
        const prices = history.map((h) => h.price);
        return sendJson(res, 200, {
          tenant,
          product_id: productId,
          history,
          lowest: prices.length ? Math.min(...prices) : null,
          in_stock: watchRes.rows[0] ? watchRes.rows[0].in_stock : null,
          last_checked_at: watchRes.rows[0] ? watchRes.rows[0].last_checked_at : null,
        });
      }

      // 19. GET /api/v1/stock-status?tenant= (public, bulk for product cards)
      if (method === 'GET' && pathname === '/api/v1/stock-status') {
        const tenant = urlObj.searchParams.get('tenant');
        if (!tenant) {
          return sendJson(res, 400, { error: 'Missing tenant query parameter' });
        }
        const { rows } = await pool.query(
          `SELECT product_id, last_price, in_stock, last_checked_at FROM price_watches WHERE tenant = $1`,
          [tenant]
        );
        const items = {};
        for (const r of rows) {
          items[r.product_id] = { in_stock: r.in_stock, last_price: r.last_price, last_checked_at: r.last_checked_at };
        }
        return sendJson(res, 200, { items });
      }

      // 19b. GET /api/v1/tenant-data/:slug — public tenant document
      // (data.json shape, published posts only). Feeds the go top page
      // (new-posts feed, like-name resolution) now that the static
      // data.json files are retired.
      const tenantDataMatch = pathname.match(/^\/api\/v1\/tenant-data\/([^/]+)$/);
      if (method === 'GET' && tenantDataMatch) {
        let slug = tenantDataMatch[1];
        try { slug = decodeURIComponent(slug); } catch (e) { /* keep raw */ }
        const data = await buildTenantData(slug, { publicOnly: true });
        if (!data) return sendJson(res, 404, { error: 'Tenant not found' });
        return sendJson(res, 200, data);
      }

      // 19c. GET /api/v1/internal/tenant-data?tenant= — full tenant
      // document (all post statuses, captions) for server-to-server
      // consumers: link-auth (admin console, post-now / fb lookups) and,
      // through link-auth, the bridge hub. Internal token only.
      if (method === 'GET' && pathname === '/api/v1/internal/tenant-data') {
        const token = process.env.INTERNAL_TOKEN;
        if (!token || !hashEqual(req.headers['x-internal-token'] || '', token)) {
          return sendJson(res, 403, { error: 'Forbidden' });
        }
        const tenant = urlObj.searchParams.get('tenant');
        if (!tenant) return sendJson(res, 400, { error: 'Missing tenant query parameter' });
        const data = await buildTenantData(tenant);
        if (!data) return sendJson(res, 404, { error: 'Tenant not found' });
        return sendJson(res, 200, data);
      }

      // 20. POST /api/v1/internal/price-check — daily batch (CronJob).
      // Restores the price-drop check that the password-auth rewrite dropped,
      // extended with: price history recording, sold-out detection (only a
      // definitive signal: the item page is gone, HTTP 404/410), price-drop
      // email for users who opted in, and new-post notifications for
      // followers of each theme account.
      if (method === 'POST' && pathname === '/api/v1/internal/price-check') {
        const token = process.env.INTERNAL_TOKEN;
        if (!token || !hashEqual(req.headers['x-internal-token'] || '', token)) {
          return sendJson(res, 403, { error: 'Forbidden' });
        }
        const { rows: watches } = await pool.query(
          'SELECT tenant, product_id, baseline_price, last_price FROM price_watches'
        );
        const { rows: followRows } = await pool.query('SELECT tenant, user_id FROM follows');
        const followersByTenant = {};
        for (const f of followRows) {
          (followersByTenant[f.tenant] = followersByTenant[f.tenant] || []).push(f.user_id);
        }
        const watchesByTenant = {};
        for (const w of watches) {
          (watchesByTenant[w.tenant] = watchesByTenant[w.tenant] || []).push(w);
        }
        const tenants = new Set([...Object.keys(watchesByTenant), ...Object.keys(followersByTenant)]);
        let checked = 0, baselined = 0, notified = 0, emails = 0, newPosts = 0, stockOut = 0;
        for (const tenant of tenants) {
          // Product/post state comes straight from the platform DB (the
          // source of truth); the legacy data.json files are retired.
          // Products are keyed by product_code, and also by their
          // pre-platform alias id when one exists, so price watches
          // recorded under either id keep matching.
          const { rows: prodRows } = await pool.query(
            `SELECT pp.product_code, pp.name, pp.price, pp.item_url, al.alias
               FROM poster_products pp
               JOIN posters po ON po.id = pp.poster_id
               LEFT JOIN poster_product_aliases al ON al.product_id = pp.id
              WHERE po.slug = $1 AND pp.status <> 'deleted'`, [tenant]);
          const priceMap = new Map();
          for (const p of prodRows) {
            if (typeof p.price !== 'number') continue;
            const entry = { id: p.product_code, name: p.name, price: p.price, item_url: p.item_url };
            priceMap.set(p.product_code, entry);
            if (p.alias) priceMap.set(p.alias, entry);
          }

          // --- new published posts -> notify followers ---
          const { rows: pubRows } = await pool.query(
            `SELECT pst.post_key, pst.theme
               FROM poster_posts pst JOIN posters po ON po.id = pst.poster_id
              WHERE po.slug = $1 AND pst.status = 'published'`, [tenant]);
          const published = pubRows.map((p) => ({ post_id: p.post_key, theme: p.theme || '' }));
          if (published.length > 0) {
            const { rows: known } = await pool.query(
              'SELECT post_id FROM known_posts WHERE tenant = $1',
              [tenant]
            );
            const knownSet = new Set(known.map((k) => k.post_id));
            if (knownSet.size === 0) {
              // First sight of this tenant: baseline only, never notify.
              for (const post of published) {
                await pool.query(
                  'INSERT INTO known_posts (tenant, post_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
                  [tenant, post.post_id]
                );
              }
            } else {
              for (const post of published) {
                if (knownSet.has(post.post_id)) continue;
                await pool.query(
                  'INSERT INTO known_posts (tenant, post_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
                  [tenant, post.post_id]
                );
                newPosts++;
                for (const followerId of (followersByTenant[tenant] || [])) {
                  await pool.query(
                    `INSERT INTO notifications (user_id, type, tenant, product_id, payload)
                     VALUES ($1, 'new_post', $2, NULL, $3)`,
                    [followerId, tenant, JSON.stringify({ post_id: post.post_id, theme: post.theme || '' })]
                  );
                  notified++;
                }
              }
            }
          }

          // --- price watches: history, drops, stock ---
          for (const w of (watchesByTenant[tenant] || [])) {
            const prod = priceMap.get(w.product_id);
            if (!prod) continue;
            checked++;
            const cur = prod.price;

            const histRes = await pool.query(
              `SELECT price FROM price_history WHERE tenant = $1 AND product_id = $2 ORDER BY checked_at DESC LIMIT 1`,
              [tenant, w.product_id]
            );
            if (histRes.rows.length === 0 || histRes.rows[0].price !== cur) {
              await pool.query(
                'INSERT INTO price_history (tenant, product_id, price) VALUES ($1, $2, $3)',
                [tenant, w.product_id, cur]
              );
            }

            // Sold-out detection: only a gone item page (404/410) counts as
            // a definitive signal; anything else leaves the state untouched.
            let inStock = null;
            if (prod.item_url) {
              try {
                // SSRF対策（2026-12-05）: poster 登録 URL の取得は safe-fetch
                // 経由に限定する。解決後IPの検証＋接続先固定＋リダイレクト
                // 各ホップ再検証＋全体タイムアウトつき。本文は読まず
                // ステータスのみで在庫を判定する（従来どおり）。
                const ir = await fetchPublicHttpStatus(prod.item_url, {
                  // ヘッダは旧 global fetch（undici）が自動付与していた標準
                  // セットに合わせる。UA のみだと Akamai 系 CDN が応答を
                  // 遅延させ、タイムアウトで在庫判定が止まる実測があるため。
                  headers: {
                    'User-Agent': 'Mozilla/5.0 (compatible; item-users-stockcheck/1.0)',
                    'Accept': '*/*',
                    'Accept-Language': '*',
                    'Accept-Encoding': 'gzip, deflate',
                    'Sec-Fetch-Mode': 'cors',
                  },
                  timeoutMs: 10000,
                  maxRedirects: 5,
                });
                if (ir.status === 404 || ir.status === 410) inStock = false;
                else if (ir.status === 200) inStock = true;
              } catch (e) { /* network error / blocked URL: leave state unchanged */ }
            }
            if (inStock === false) stockOut++;
            const stockSql = inStock === null ? '' : ', in_stock = $4';
            const stockParams = inStock === null ? [] : [inStock];

            if (w.baseline_price == null) {
              await pool.query(
                `UPDATE price_watches SET baseline_price=$1, last_price=$1, last_checked_at=NOW() ${stockSql} WHERE tenant=$2 AND product_id=$3`,
                [cur, tenant, w.product_id, ...stockParams]
              );
              baselined++;
              continue;
            }
            const drop = w.baseline_price - cur;
            if (cur < w.baseline_price && drop >= 100 && drop / w.baseline_price >= 0.05) {
              const { rows: likers } = await pool.query(
                `SELECT l.user_id, u.email, u.email_notify FROM likes l JOIN users u ON u.id = l.user_id
                 WHERE l.tenant=$1 AND l.product_id=$2 AND l.notify = true AND u.deleted_at IS NULL`,
                [tenant, w.product_id]
              );
              for (const liker of likers) {
                const dup = await pool.query(
                  `SELECT 1 FROM notifications WHERE user_id=$1 AND type='price_drop' AND tenant=$2 AND product_id=$3 AND payload->>'new_price' = $4 LIMIT 1`,
                  [liker.user_id, tenant, w.product_id, String(cur)]
                );
                if (dup.rows.length) continue;
                await pool.query(
                  `INSERT INTO notifications (user_id, type, tenant, product_id, payload) VALUES ($1,'price_drop',$2,$3,$4)`,
                  [liker.user_id, tenant, w.product_id, JSON.stringify({ name: prod.name || w.product_id, old_price: w.baseline_price, new_price: cur })]
                );
                notified++;
                if (liker.email_notify && typeof mailer.sendPriceDrop === 'function') {
                  try {
                    await mailer.sendPriceDrop(liker.email, {
                      name: prod.name || w.product_id,
                      oldPrice: w.baseline_price,
                      newPrice: cur,
                      tenant,
                      productId: w.product_id,
                    });
                    emails++;
                  } catch (e) { /* mail failure must not fail the batch */ }
                }
              }
              await pool.query(
                `UPDATE price_watches SET baseline_price=$1, last_price=$1, last_checked_at=NOW(), last_notified_at=NOW() ${stockSql} WHERE tenant=$2 AND product_id=$3`,
                [cur, tenant, w.product_id, ...stockParams]
              );
            } else {
              await pool.query(
                `UPDATE price_watches SET last_price=$1, last_checked_at=NOW() ${stockSql} WHERE tenant=$2 AND product_id=$3`,
                [cur, tenant, w.product_id, ...stockParams]
              );
            }
          }
        }
        return sendJson(res, 200, { ok: true, watches: watches.length, checked, baselined, notified, emails, new_posts: newPosts, stock_out: stockOut });
      }

      // 16. GET /api/v1/internal/likes-summary?from=YYYY-MM-DD&to=YYYY-MM-DD
      // Site-heart counts for the admin console analytics tab. Internal
      // token only (same scheme as /api/v1/internal/members). Attribution:
      // likes.tenant is recorded at like time and holds the public slug of
      // the tenant page the like was made on, so counts group by it
      // directly (product_id alone is NOT unique across tenants). Period
      // boundaries are JST calendar days.
      if (method === 'GET' && pathname === '/api/v1/internal/likes-summary') {
        const internalToken = process.env.INTERNAL_TOKEN;
        if (!internalToken || !hashEqual(req.headers['x-internal-token'] || '', internalToken)) {
          return sendJson(res, 403, { error: 'Forbidden' });
        }
        const dateRe = /^\d{4}-\d{2}-\d{2}$/;
        const from = urlObj.searchParams.get('from') || '2026-11-29';
        const to = urlObj.searchParams.get('to') ||
          new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
        if (!dateRe.test(from) || !dateRe.test(to)) {
          return sendJson(res, 400, { error: 'from/to must be YYYY-MM-DD' });
        }
        // Compare in JST calendar-date space: (timestamptz AT TIME ZONE)
        // yields the Tokyo wall time, whose ::date is the JST day.
        const range = `(created_at AT TIME ZONE 'Asia/Tokyo')::date >= $1::date
                       AND (created_at AT TIME ZONE 'Asia/Tokyo')::date <= $2::date`;
        const totals = await pool.query(
          `SELECT tenant, COUNT(*)::int AS count FROM likes WHERE ${range} GROUP BY tenant`,
          [from, to]
        );
        const daily = await pool.query(
          `SELECT to_char((created_at AT TIME ZONE 'Asia/Tokyo')::date, 'YYYY-MM-DD') AS date,
                  tenant, COUNT(*)::int AS count
           FROM likes WHERE ${range} GROUP BY 1, 2 ORDER BY 1`,
          [from, to]
        );
        const likes = {};
        for (const r of totals.rows) likes[r.tenant] = r.count;
        return sendJson(res, 200, { ok: true, from, to, likes, daily: daily.rows });
      }

      // 15. GET /api/v1/internal/members
      // Admin-console member list. Server-to-server only: the caller must
      // present the shared INTERNAL_TOKEN (same scheme as the internal
      // price-check endpoint). The admin front-end never sees the token;
      // link-auth proxies the request with its admin session checked first.
      if (method === 'GET' && pathname === '/api/v1/internal/members') {
        const internalToken = process.env.INTERNAL_TOKEN;
        if (!internalToken || !hashEqual(req.headers['x-internal-token'] || '', internalToken)) {
          return sendJson(res, 403, { error: 'Forbidden' });
        }
        const { rows } = await pool.query(
          `SELECT u.email, u.created_at, u.pwa_installed_at,
                  COUNT(l.user_id)::int AS likes
           FROM users u
           LEFT JOIN likes l ON l.user_id = u.id
           WHERE u.deleted_at IS NULL
           GROUP BY u.email, u.created_at, u.pwa_installed_at
           ORDER BY u.created_at DESC
           LIMIT 1000`
        );
        return sendJson(res, 200, {
          members: rows.map((r) => ({
            email: r.email,
            created_at: r.created_at,
            pwa_installed_at: r.pwa_installed_at,
            likes: r.likes,
          })),
        });
      }

      // Platform API (Phase 1). Flag-gated inside the handler: when
      // PLATFORM_API_ENABLED is not '1' this returns false and the request
      // falls through to the plain 404 below.
      if (pathname.startsWith('/api/v1/platform/')) {
        const handled = await platformHandler.handle(req, res, { method, pathname, urlObj, authenticate });
        if (handled) return;
      }

      // 404 Not Found
      return sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      if (err.statusCode && err.statusCode < 500) {
        return sendJson(res, err.statusCode, { error: err.message });
      }
      return sendJson(res, 500, { error: 'internal' });
    }
  });
}

module.exports = { createApp };
