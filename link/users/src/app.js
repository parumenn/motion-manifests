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
      const isAuthExempt = pathname === '/api/v1/auth/email/request' || pathname === '/api/v1/auth/email/verify' || pathname === '/api/v1/internal/price-check';
      if (isMutating && !isAuthExempt) {
        if (req.headers['x-item-client'] !== '1') {
          return sendJson(res, 403, { error: 'Forbidden' });
        }
      }

      // Helper to build session cookie header
      const buildCookieHeader = (token, maxAgeSeconds) => {
        let cookie = `iu_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSeconds}`;
        if (process.env.COOKIE_SECURE === '1') {
          cookie += '; Secure';
        }
        return cookie;
      };

      // Helper for authenticating via iu_session cookie
      const authenticate = async () => {
        const cookies = parseCookies(req.headers.cookie);
        const token = cookies.iu_session;
        if (!token) return null;

        const tokenHash = sha256(token);
        const query = `
          SELECT s.id AS session_id, s.token_hash, s.user_id, s.expires_at,
                 u.id, u.email, u.display_name, u.created_at, u.deleted_at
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
            created_at: row.created_at,
          },
        };
      };

      // 2. POST /api/v1/auth/email/request
      if (method === 'POST' && pathname === '/api/v1/auth/email/request') {
        const body = await readJsonBody(req);
        const email = typeof body.email === 'string' ? body.email.trim() : '';
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!email || !emailRegex.test(email)) {
          return sendJson(res, 400, { error: 'Invalid email' });
        }

        // Login mail is paused until the service sender address is ready
        if (process.env.MAIL_DISABLED === '1') {
          return sendJson(res, 503, { error: 'login_paused' });
        }

        // Rate limit: 5 requests in last 1 hour
        const countRes = await pool.query(
          `SELECT COUNT(*) FROM email_codes WHERE email = $1 AND created_at > NOW() - INTERVAL '1 hour'`,
          [email]
        );
        if (parseInt(countRes.rows[0].count, 10) >= 5) {
          return sendJson(res, 429, { error: 'Too many requests' });
        }

        // Invalidate unused previous codes
        await pool.query(
          `UPDATE email_codes SET used_at = NOW() WHERE email = $1 AND used_at IS NULL`,
          [email]
        );

        // Generate 6 digit code
        const code = String(crypto.randomInt(100000, 1000000));
        const codeHash = sha256(code);
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

        await pool.query(
          `INSERT INTO email_codes (email, code_hash, purpose, expires_at, attempts, created_at)
           VALUES ($1, $2, 'login', $3, 0, NOW())`,
          [email, codeHash, expiresAt]
        );

        await mailer.sendCode(email, code);
        return sendJson(res, 200, { ok: true });
      }

      // 3. POST /api/v1/auth/email/verify
      if (method === 'POST' && pathname === '/api/v1/auth/email/verify') {
        const body = await readJsonBody(req);
        const email = typeof body.email === 'string' ? body.email.trim() : '';
        const code = typeof body.code === 'string' ? body.code.trim() : '';
        const guestLikes = Array.isArray(body.guest_likes) ? body.guest_likes : [];

        if (!email || !code) {
          return sendJson(res, 400, { error: 'Missing email or code' });
        }

        const codeRows = await pool.query(
          `SELECT id, code_hash, attempts, expires_at
           FROM email_codes
           WHERE email = $1 AND used_at IS NULL AND expires_at > NOW()
           ORDER BY created_at DESC
           LIMIT 1`,
          [email]
        );

        if (codeRows.rows.length === 0) {
          return sendJson(res, 400, { error: 'Invalid or expired code' });
        }

        const codeRecord = codeRows.rows[0];
        if (codeRecord.attempts >= 5) {
          return sendJson(res, 400, { error: 'Max attempts exceeded' });
        }

        const inputHash = sha256(code);
        if (!hashEqual(inputHash, codeRecord.code_hash)) {
          await pool.query(`UPDATE email_codes SET attempts = attempts + 1 WHERE id = $1`, [codeRecord.id]);
          return sendJson(res, 400, { error: 'Invalid code' });
        }

        // Code matched
        await pool.query(`UPDATE email_codes SET used_at = NOW() WHERE id = $1`, [codeRecord.id]);

        // Find or create user
        let user;
        const userRes = await pool.query(`SELECT id, email, display_name, deleted_at FROM users WHERE email = $1`, [email]);
        if (userRes.rows.length > 0) {
          user = userRes.rows[0];
          if (user.deleted_at) {
            return sendJson(res, 403, { error: 'Account deleted' });
          }
          await pool.query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [user.id]);
        } else {
          const insertRes = await pool.query(
            `INSERT INTO users (email, created_at, last_login_at)
             VALUES ($1, NOW(), NOW())
             RETURNING id, email, display_name`,
            [email]
          );
          user = insertRes.rows[0];
        }

        // Issue session
        const sessionToken = crypto.randomBytes(32).toString('base64url');
        const sessionTokenHash = sha256(sessionToken);
        const sessionExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
        const userAgent = req.headers['user-agent'] || null;

        await pool.query(
          `INSERT INTO sessions (token_hash, user_id, created_at, expires_at, user_agent)
           VALUES ($1, $2, NOW(), $3, $4)`,
          [sessionTokenHash, user.id, sessionExpiresAt, userAgent]
        );

        // Guest likes migration
        let migratedCount = 0;
        for (const item of guestLikes) {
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
            [user.id, item.tenant, item.product_id, canonicalId]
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

        const cookieHeader = buildCookieHeader(sessionToken, 30 * 24 * 60 * 60);
        return sendJson(
          res,
          200,
          {
            user: {
              id: user.id,
              email: user.email,
              display_name: user.display_name,
            },
            migrated: migratedCount,
          },
          { 'Set-Cookie': cookieHeader }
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
          },
        });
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

        const deletedEmail = `deleted-${userId}@deleted.invalid`;
        await pool.query(
          `UPDATE users SET deleted_at = NOW(), email = $1, display_name = NULL WHERE id = $2`,
          [deletedEmail, userId]
        );

        const cookieHeader = buildCookieHeader('', 0);
        return sendJson(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader });
      }

      // 8. GET /api/v1/likes
      // Internal: price-drop check batch (invoked daily by CronJob)
      if (method === 'POST' && pathname === '/api/v1/internal/price-check') {
        const token = process.env.INTERNAL_TOKEN;
        if (!token || !hashEqual(req.headers['x-internal-token'] || '', token)) {
          return sendJson(res, 403, { error: 'Forbidden' });
        }
        const { rows: watches } = await pool.query(
          'SELECT tenant, product_id, baseline_price, last_price FROM price_watches'
        );
        const byTenant = {};
        for (const w of watches) {
          (byTenant[w.tenant] = byTenant[w.tenant] || []).push(w);
        }
        let checked = 0, baselined = 0, notified = 0;
        for (const [tenant, list] of Object.entries(byTenant)) {
          let data = null;
          try {
            const r = await fetch('https://go.parumenn.com/' + tenant + '/data.json', {
              headers: { 'User-Agent': 'item-users-pricecheck/1.0' },
            });
            if (r.ok) data = await r.json();
          } catch (e) { /* skip tenant on fetch failure */ }
          if (!data) continue;
          const priceMap = new Map();
          for (const p of (data.products || [])) {
            if (p && p.id && typeof p.price === 'number') priceMap.set(p.id, p);
          }
          for (const w of list) {
            const prod = priceMap.get(w.product_id);
            if (!prod) continue;
            checked++;
            const cur = prod.price;
            if (w.baseline_price == null) {
              await pool.query(
                'UPDATE price_watches SET baseline_price=$1, last_price=$1, last_checked_at=NOW() WHERE tenant=$2 AND product_id=$3',
                [cur, tenant, w.product_id]
              );
              baselined++;
              continue;
            }
            const drop = w.baseline_price - cur;
            if (cur < w.baseline_price && drop >= 100 && drop / w.baseline_price >= 0.05) {
              const { rows: likers } = await pool.query(
                `SELECT l.user_id FROM likes l JOIN users u ON u.id = l.user_id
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
              }
              await pool.query(
                'UPDATE price_watches SET baseline_price=$1, last_price=$1, last_checked_at=NOW(), last_notified_at=NOW() WHERE tenant=$2 AND product_id=$3',
                [cur, tenant, w.product_id]
              );
            } else {
              await pool.query(
                'UPDATE price_watches SET last_price=$1, last_checked_at=NOW() WHERE tenant=$2 AND product_id=$3',
                [cur, tenant, w.product_id]
              );
            }
          }
        }
        return sendJson(res, 200, { ok: true, watches: watches.length, checked, baselined, notified });
      }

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
