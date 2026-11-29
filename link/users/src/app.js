const http = require('http');
const crypto = require('crypto');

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
      const isAuthExempt = pathname.startsWith('/api/v1/auth/');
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
          if (insertLike.rows.length > 0) migratedCount++;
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
                 u.pwa_installed_at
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
        const existing = await findUserByEmail(email);
        if (existing && !existing.deleted_at) {
          if (existing.password_hash) {
            return sendJson(res, 409, { error: 'already_registered', password_set: true });
          }
          return sendJson(res, 409, { error: 'account_exists_password_not_set', password_set: false });
        }
        if ((await issueEmailCode(email, 'register')) === 'rate_limited') {
          return sendJson(res, 429, { error: 'Too many requests' });
        }
        return sendJson(res, 200, { ok: true });
      }

      // 2c. POST /api/v1/auth/register/verify — step 2: verify code, return a setup token.
      if (method === 'POST' && pathname === '/api/v1/auth/register/verify') {
        const { email, code } = await readEmailAndCode();
        if (!email || !code) {
          return sendJson(res, 400, { error: 'Missing email or code' });
        }
        const result = await verifyEmailCode(email, code, 'register');
        if (result === 'max_attempts') return sendJson(res, 400, { error: 'Max attempts exceeded' });
        if (result !== 'ok') return sendJson(res, 400, { error: 'Invalid or expired code' });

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
        const user = await findUserByEmail(email);
        if (!user || user.deleted_at) {
          return sendJson(res, 401, { error: 'Invalid email or password' });
        }
        if (!user.password_hash) {
          return sendJson(res, 401, { error: 'password_not_set', password_set: false });
        }
        if (!verifyPassword(password, user.password_hash)) {
          return sendJson(res, 401, { error: 'Invalid email or password' });
        }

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
        const user = await findUserByEmail(email);
        if (!user || user.deleted_at || !user.password_hash) {
          return sendJson(res, 400, { error: 'Invalid or expired code' });
        }
        const result = await verifyEmailCode(email, code, 'login_challenge');
        if (result === 'max_attempts') return sendJson(res, 400, { error: 'Max attempts exceeded' });
        if (result !== 'ok') return sendJson(res, 400, { error: 'Invalid or expired code' });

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
        const user = await findUserByEmail(email);
        if (!user || user.deleted_at) {
          return sendJson(res, 400, { error: 'Invalid or expired code' });
        }
        const result = await verifyEmailCode(email, code, 'password_reset');
        if (result === 'max_attempts') return sendJson(res, 400, { error: 'Max attempts exceeded' });
        if (result !== 'ok') return sendJson(res, 400, { error: 'Invalid or expired code' });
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

        const result = await verifyEmailCode(email, code, 'login');
        if (result === 'max_attempts') return sendJson(res, 400, { error: 'Max attempts exceeded' });
        if (result !== 'ok') return sendJson(res, 400, { error: 'Invalid or expired code' });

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
        const displayName = body.display_name !== undefined ? body.display_name : null;

        const updateRes = await pool.query(
          `UPDATE users SET display_name = $1 WHERE id = $2 RETURNING id, email, display_name, created_at`,
          [displayName, auth.user.id]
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
        const filter = scope === 'weekly' ? `WHERE created_at > NOW() - INTERVAL '7 days'` : '';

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
