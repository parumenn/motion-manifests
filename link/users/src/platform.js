// Platform API (Phase 1) — poster profiles, API keys, products, posts.
//
// Everything here is gated behind PLATFORM_API_ENABLED=1. When the flag is
// off, handle() returns false immediately and app.js falls through to its
// normal 404, so the surface is invisible in production until launch.
//
// Design notes (see Phase1詳細設計.md):
// - New tables only; existing item-users tables are never altered.
// - Authorization is always scoped by poster_id resolved from the caller
//   (session user or API key). There is no way to address another poster's
//   data: ids from the path are always checked against the caller's poster.
// - API keys are stored as HMAC-peppered SHA-256 hashes (same sha256()
//   helper as sessions/codes); the plaintext is returned exactly once.
const crypto = require('crypto');

const PLATFORM_SCHEMA = `
CREATE TABLE IF NOT EXISTS posters(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES users(id),
  slug citext UNIQUE NOT NULL,
  display_name text NOT NULL,
  bio text,
  icon_url text,
  sns_links jsonb NOT NULL DEFAULT '[]',
  theme text,
  plan text NOT NULL DEFAULT 'free',
  entitlements jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'active',
  terms_agreed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS poster_api_keys(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poster_id uuid NOT NULL REFERENCES posters(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id),
  name text,
  key_prefix text NOT NULL,
  key_hash text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz);
CREATE INDEX IF NOT EXISTS idx_poster_api_keys_poster ON poster_api_keys(poster_id);
CREATE TABLE IF NOT EXISTS poster_products(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poster_id uuid NOT NULL REFERENCES posters(id) ON DELETE CASCADE,
  product_code text NOT NULL,
  name text NOT NULL,
  price int,
  shop text,
  item_url text,
  affiliate_url text NOT NULL,
  image_url text,
  asin text,
  jan text,
  canonical_id uuid REFERENCES canonical_products(id),
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(poster_id, product_code));
CREATE INDEX IF NOT EXISTS idx_poster_products_poster ON poster_products(poster_id);
CREATE TABLE IF NOT EXISTS poster_posts(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poster_id uuid NOT NULL REFERENCES posters(id) ON DELETE CASCADE,
  post_key text NOT NULL,
  date date,
  theme text,
  body text,
  instagram_url text,
  status text NOT NULL DEFAULT 'draft',
  publish_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(poster_id, post_key));
CREATE INDEX IF NOT EXISTS idx_poster_posts_poster ON poster_posts(poster_id, created_at DESC);
CREATE TABLE IF NOT EXISTS poster_images(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poster_id uuid NOT NULL REFERENCES posters(id) ON DELETE CASCADE,
  url text NOT NULL,
  bytes int,
  width int,
  height int,
  content_type text,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS poster_post_products(
  post_id uuid NOT NULL REFERENCES poster_posts(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES poster_products(id) ON DELETE CASCADE,
  position int NOT NULL DEFAULT 0,
  PRIMARY KEY(post_id, product_id));
CREATE TABLE IF NOT EXISTS poster_post_slides(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES poster_posts(id) ON DELETE CASCADE,
  position int NOT NULL,
  image_id uuid REFERENCES poster_images(id) ON DELETE SET NULL,
  src text,
  product_id uuid REFERENCES poster_products(id) ON DELETE SET NULL,
  UNIQUE(post_id, position));
CREATE TABLE IF NOT EXISTS poster_quotas(
  poster_id uuid PRIMARY KEY REFERENCES posters(id) ON DELETE CASCADE,
  storage_bytes_limit bigint NOT NULL DEFAULT 52428800,
  storage_bytes_used bigint NOT NULL DEFAULT 0,
  max_products int NOT NULL DEFAULT 500,
  max_posts int NOT NULL DEFAULT 500,
  updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS moderation_queue(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poster_id uuid REFERENCES posters(id) ON DELETE SET NULL,
  target_type text NOT NULL,
  target_id uuid,
  reason text,
  source text NOT NULL DEFAULT 'auto',
  status text NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by text,
  resolution text);
CREATE TABLE IF NOT EXISTS audit_log(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid REFERENCES users(id),
  poster_id uuid REFERENCES posters(id) ON DELETE SET NULL,
  action text NOT NULL,
  target_type text,
  target_id uuid,
  detail jsonb,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS idx_audit_log_poster ON audit_log(poster_id, created_at DESC);
CREATE TABLE IF NOT EXISTS reports(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_user_id uuid REFERENCES users(id),
  poster_id uuid REFERENCES posters(id) ON DELETE SET NULL,
  target_type text NOT NULL,
  target_id uuid,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz);
`;

async function migratePlatform(pool) {
  await pool.query(PLATFORM_SCHEMA);
}

// Slugs that can never be taken by a poster: system routes, legal/support
// pages, and the 9 existing Git-managed tenant names (slug doubles as the
// tenant key in product_refs/likes, so collisions would corrupt that
// namespace).
const RESERVED_SLUGS = new Set([
  'admin', 'api', 'login', 'logout', 'register', 'signup', 'terms', 'privacy',
  'ranking', 'search', 'settings', 'support', 'help', 'about', 'contact',
  'platform', 'internal', 'me', 'posts', 'products', 'post', 'product',
  'new', 'edit', 'assets', 'static', 'public', 'go', 'motion', 'board',
  'parumenn', 'official', 'staff', 'root', 'null', 'undefined', 'home',
  'index', 'healthz', 'r', 'link', 'links', 'shop', 'store', 'blog',
  'kokonyasu', 'mugi', 'nemu', 'soruto', 'tsuku', 'siromiya', 'otel',
  'crache', 'romu',
]);

const POST_STATUSES = new Set(['draft', 'published', 'scheduled', 'idea', 'hidden']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidSlug(slug) {
  return typeof slug === 'string'
    && slug.length >= 3 && slug.length <= 30
    && /^[a-z0-9-]+$/.test(slug)
    && !slug.startsWith('-') && !slug.endsWith('-')
    && !RESERVED_SLUGS.has(slug);
}

function optStr(v, max) {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string') return undefined; // invalid marker
  const t = v.trim();
  if (t.length > max) return undefined;
  return t || null;
}

function optUrl(v) {
  const s = optStr(v, 2048);
  if (s === undefined || s === null) return s;
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return undefined;
  } catch { return undefined; }
  return s;
}

function extractAsin(url) {
  if (!url) return null;
  const m = String(url).match(/\/(?:dp|gp\/product|product)\/([A-Z0-9]{10})(?:[/?#]|$)/i)
    || String(url).match(/[?&]asin=([A-Z0-9]{10})/i);
  return m ? m[1].toUpperCase() : null;
}

function createPlatformHandler({ pool, sha256, sendJson, readJsonBody }) {
  const enabled = () => process.env.PLATFORM_API_ENABLED === '1';

  // Simple in-memory write rate limit (single-replica deployment):
  // 60 writes per user per minute.
  const writeHits = new Map();
  function writeRateOk(userId) {
    const now = Date.now();
    const arr = (writeHits.get(userId) || []).filter((t) => now - t < 60000);
    if (arr.length >= 60) { writeHits.set(userId, arr); return false; }
    arr.push(now);
    writeHits.set(userId, arr);
    return true;
  }

  async function audit(actorUserId, posterId, action, targetType, targetId, detail) {
    try {
      await pool.query(
        `INSERT INTO audit_log (actor_user_id, poster_id, action, target_type, target_id, detail)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [actorUserId || null, posterId || null, action, targetType || null, targetId || null, detail ? JSON.stringify(detail) : null]
      );
    } catch { /* audit must never break the main flow */ }
  }

  const publicPoster = (p) => ({
    id: p.id, slug: p.slug, display_name: p.display_name, bio: p.bio,
    icon_url: p.icon_url, sns_links: p.sns_links, theme: p.theme,
    plan: p.plan, entitlements: p.entitlements, status: p.status,
    terms_agreed_at: p.terms_agreed_at,
    created_at: p.created_at, updated_at: p.updated_at,
  });

  const publicProduct = (p) => ({
    id: p.id, product_code: p.product_code, name: p.name, price: p.price,
    shop: p.shop, item_url: p.item_url, affiliate_url: p.affiliate_url,
    image_url: p.image_url, asin: p.asin, jan: p.jan,
    canonical_id: p.canonical_id, status: p.status,
    created_at: p.created_at, updated_at: p.updated_at,
  });

  async function getPosterByUser(userId) {
    const { rows } = await pool.query(`SELECT * FROM posters WHERE user_id = $1`, [userId]);
    return rows[0] || null;
  }

  // Resolve the caller from an API key (Bearer) or the session cookie.
  // Returns { userId, via, poster } or null. API-key callers always have a
  // poster; session callers may not (yet).
  async function resolveAuth(req, authenticate) {
    const authz = req.headers['authorization'] || '';
    if (authz.startsWith('Bearer ')) {
      const key = authz.slice(7).trim();
      if (!key) return null;
      const { rows } = await pool.query(
        `SELECT k.id AS key_id, p.* FROM poster_api_keys k
         JOIN posters p ON k.poster_id = p.id
         JOIN users u ON p.user_id = u.id
         WHERE k.key_hash = $1 AND k.revoked_at IS NULL AND u.deleted_at IS NULL`,
        [sha256(key)]
      );
      if (rows.length === 0) return null;
      await pool.query(`UPDATE poster_api_keys SET last_used_at = NOW() WHERE id = $1`, [rows[0].key_id]);
      const poster = { ...rows[0] };
      delete poster.key_id;
      return { userId: poster.user_id, via: 'api_key', poster };
    }
    const session = await authenticate();
    if (!session) return null;
    const poster = await getPosterByUser(session.user.id);
    return { userId: session.user.id, via: 'session', poster };
  }

  async function linkCanonical(poster, product) {
    let canonicalId = product.canonical_id || null;
    if (product.asin || product.jan) {
      const found = await pool.query(
        `SELECT id FROM canonical_products
         WHERE ($1::text IS NOT NULL AND asin = $1) OR ($2::text IS NOT NULL AND jan = $2)
         LIMIT 1`,
        [product.asin, product.jan]
      );
      if (found.rows.length) {
        canonicalId = found.rows[0].id;
      } else {
        const ins = await pool.query(
          `INSERT INTO canonical_products (jan, asin, name) VALUES ($1, $2, $3) RETURNING id`,
          [product.jan, product.asin, product.name]
        );
        canonicalId = ins.rows[0].id;
      }
    }
    if (canonicalId && canonicalId !== product.canonical_id) {
      await pool.query(`UPDATE poster_products SET canonical_id = $1 WHERE id = $2`, [canonicalId, product.id]);
      product.canonical_id = canonicalId;
    }
    if (canonicalId) {
      await pool.query(
        `INSERT INTO product_refs (tenant, product_id, canonical_id) VALUES ($1, $2, $3)
         ON CONFLICT (tenant, product_id) DO UPDATE SET canonical_id = EXCLUDED.canonical_id`,
        [poster.slug, product.product_code, canonicalId]
      );
    }
  }

  async function resolveProductRef(posterId, ref) {
    if (typeof ref !== 'string' || !ref) return null;
    const q = UUID_RE.test(ref)
      ? `SELECT * FROM poster_products WHERE poster_id = $1 AND id = $2 AND status <> 'deleted'`
      : `SELECT * FROM poster_products WHERE poster_id = $1 AND product_code = $2 AND status <> 'deleted'`;
    const val = UUID_RE.test(ref) ? ref : ref.toUpperCase();
    const { rows } = await pool.query(q, [posterId, val]);
    return rows[0] || null;
  }

  async function loadPostDetail(post) {
    const links = await pool.query(
      `SELECT pp.product_id, pr.product_code FROM poster_post_products pp
       JOIN poster_products pr ON pr.id = pp.product_id
       WHERE pp.post_id = $1 ORDER BY pp.position`,
      [post.id]
    );
    const slides = await pool.query(
      `SELECT s.position, s.src, s.image_id, pr.product_code
       FROM poster_post_slides s
       LEFT JOIN poster_products pr ON pr.id = s.product_id
       WHERE s.post_id = $1 ORDER BY s.position`,
      [post.id]
    );
    return {
      id: post.id, post_key: post.post_key, date: post.date, theme: post.theme,
      body: post.body, instagram_url: post.instagram_url, status: post.status,
      publish_at: post.publish_at,
      product_ids: links.rows.map((r) => r.product_code),
      slides: slides.rows.map((r) => ({ position: r.position, src: r.src, image_id: r.image_id, product_id: r.product_code })),
      created_at: post.created_at, updated_at: post.updated_at,
    };
  }

  // Replace product links + slides of a post inside an open transaction
  // (client is a pool client already in BEGIN).
  async function replacePostChildren(client, poster, postId, body) {
    if (body.product_ids !== undefined) {
      if (!Array.isArray(body.product_ids) || body.product_ids.length > 100) return 'invalid_product_ids';
      await client.query(`DELETE FROM poster_post_products WHERE post_id = $1`, [postId]);
      for (let i = 0; i < body.product_ids.length; i++) {
        const prod = await resolveProductRef(poster.id, body.product_ids[i]);
        if (!prod) return 'unknown_product';
        await client.query(
          `INSERT INTO poster_post_products (post_id, product_id, position) VALUES ($1, $2, $3)
           ON CONFLICT (post_id, product_id) DO NOTHING`,
          [postId, prod.id, i]
        );
      }
    }
    if (body.slides !== undefined) {
      if (!Array.isArray(body.slides) || body.slides.length > 50) return 'invalid_slides';
      await client.query(`DELETE FROM poster_post_slides WHERE post_id = $1`, [postId]);
      for (let i = 0; i < body.slides.length; i++) {
        const s = body.slides[i] || {};
        const src = s.src === undefined ? null : optStr(s.src, 2048);
        if (src === undefined) return 'invalid_slides';
        let imageId = null;
        if (s.image_id !== undefined && s.image_id !== null) {
          if (!UUID_RE.test(String(s.image_id))) return 'invalid_slides';
          const img = await client.query(`SELECT id FROM poster_images WHERE id = $1 AND poster_id = $2`, [s.image_id, poster.id]);
          if (img.rows.length === 0) return 'unknown_image';
          imageId = s.image_id;
        }
        let productId = null;
        const ref = s.product_id !== undefined ? s.product_id : s.product_code;
        if (ref !== undefined && ref !== null) {
          const prod = await resolveProductRef(poster.id, ref);
          if (!prod) return 'unknown_product';
          productId = prod.id;
        }
        await client.query(
          `INSERT INTO poster_post_slides (post_id, position, image_id, src, product_id) VALUES ($1, $2, $3, $4, $5)`,
          [postId, i, imageId, src, productId]
        );
      }
    }
    return null;
  }

  async function handle(req, res, ctx) {
    if (!enabled()) return false;
    const { method, pathname, authenticate } = ctx;
    const P = '/api/v1/platform';

    const auth = await resolveAuth(req, authenticate);
    if (!auth) { sendJson(res, 401, { error: 'Unauthorized' }); return true; }

    const isWrite = ['POST', 'PATCH', 'PUT', 'DELETE'].includes(method);
    if (isWrite && !writeRateOk(auth.userId)) {
      sendJson(res, 429, { error: 'Too many requests' });
      return true;
    }
    const poster = auth.poster;

    const requirePoster = () => {
      if (!poster) { sendJson(res, 404, { error: 'Poster not found' }); return false; }
      return true;
    };
    const requireWritable = () => {
      if (!requirePoster()) return false;
      if (poster.status !== 'active') { sendJson(res, 403, { error: 'Poster is not active' }); return false; }
      return true;
    };

    // ---- Poster profile ----
    if (method === 'GET' && pathname === `${P}/me/poster`) {
      if (!requirePoster()) return true;
      return sendJson(res, 200, { poster: publicPoster(poster) }), true;
    }

    if (method === 'POST' && pathname === `${P}/poster`) {
      if (auth.via !== 'session') { sendJson(res, 403, { error: 'Session required' }); return true; }
      if (poster) { sendJson(res, 409, { error: 'Poster already exists' }); return true; }
      const body = await readJsonBody(req);
      const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
      if (!isValidSlug(slug)) { sendJson(res, 400, { error: 'Invalid slug' }); return true; }
      const displayName = optStr(body.display_name, 100);
      if (!displayName) { sendJson(res, 400, { error: 'Invalid display_name' }); return true; }
      if (body.terms_agreed !== true) { sendJson(res, 400, { error: 'Terms agreement required' }); return true; }
      const bio = optStr(body.bio, 2000); if (bio === undefined) { sendJson(res, 400, { error: 'Invalid bio' }); return true; }
      const iconUrl = optUrl(body.icon_url); if (iconUrl === undefined) { sendJson(res, 400, { error: 'Invalid icon_url' }); return true; }
      const theme = optStr(body.theme, 100); if (theme === undefined) { sendJson(res, 400, { error: 'Invalid theme' }); return true; }
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const ins = await client.query(
          `INSERT INTO posters (user_id, slug, display_name, bio, icon_url, theme, terms_agreed_at)
           VALUES ($1, $2, $3, $4, $5, $6, NOW()) RETURNING *`,
          [auth.userId, slug, displayName, bio, iconUrl, theme]
        );
        await client.query(`INSERT INTO poster_quotas (poster_id) VALUES ($1)`, [ins.rows[0].id]);
        await client.query('COMMIT');
        await audit(auth.userId, ins.rows[0].id, 'poster.create', 'poster', ins.rows[0].id, { slug });
        return sendJson(res, 201, { poster: publicPoster(ins.rows[0]) }), true;
      } catch (e) {
        await client.query('ROLLBACK');
        if (e.code === '23505') { sendJson(res, 409, { error: 'Slug already taken' }); return true; }
        throw e;
      } finally { client.release(); }
    }

    if (method === 'PATCH' && pathname === `${P}/poster`) {
      if (!requireWritable()) return true;
      const body = await readJsonBody(req);
      if (body.slug !== undefined && String(body.slug).trim().toLowerCase() !== poster.slug) {
        sendJson(res, 400, { error: 'Slug cannot be changed' });
        return true;
      }
      const fields = [];
      const values = [];
      const set = (col, val) => { values.push(val); fields.push(`${col} = $${values.length}`); };
      if (body.display_name !== undefined) { const v = optStr(body.display_name, 100); if (!v) { sendJson(res, 400, { error: 'Invalid display_name' }); return true; } set('display_name', v); }
      if (body.bio !== undefined) { const v = optStr(body.bio, 2000); if (v === undefined) { sendJson(res, 400, { error: 'Invalid bio' }); return true; } set('bio', v); }
      if (body.icon_url !== undefined) { const v = optUrl(body.icon_url); if (v === undefined) { sendJson(res, 400, { error: 'Invalid icon_url' }); return true; } set('icon_url', v); }
      if (body.theme !== undefined) { const v = optStr(body.theme, 100); if (v === undefined) { sendJson(res, 400, { error: 'Invalid theme' }); return true; } set('theme', v); }
      if (body.sns_links !== undefined) {
        if (!Array.isArray(body.sns_links) || body.sns_links.length > 20) { sendJson(res, 400, { error: 'Invalid sns_links' }); return true; }
        const cleaned = [];
        for (const item of body.sns_links) {
          const u = optUrl(item && item.url);
          if (u === undefined || u === null) { sendJson(res, 400, { error: 'Invalid sns_links' }); return true; }
          cleaned.push({ type: optStr(item.type, 30) || 'link', url: u });
        }
        set('sns_links', JSON.stringify(cleaned));
      }
      if (fields.length === 0) { sendJson(res, 400, { error: 'Nothing to update' }); return true; }
      values.push(poster.id);
      const { rows } = await pool.query(
        `UPDATE posters SET ${fields.join(', ')}, updated_at = NOW() WHERE id = $${values.length} RETURNING *`,
        values
      );
      await audit(auth.userId, poster.id, 'poster.update', 'poster', poster.id, null);
      return sendJson(res, 200, { poster: publicPoster(rows[0]) }), true;
    }

    // ---- API keys ----
    if (pathname === `${P}/api-keys` && method === 'GET') {
      if (!requirePoster()) return true;
      const { rows } = await pool.query(
        `SELECT id, name, key_prefix, created_at, last_used_at, revoked_at
         FROM poster_api_keys WHERE poster_id = $1 ORDER BY created_at DESC`,
        [poster.id]
      );
      return sendJson(res, 200, { api_keys: rows }), true;
    }
    if (pathname === `${P}/api-keys` && method === 'POST') {
      if (auth.via !== 'session') { sendJson(res, 403, { error: 'Session required' }); return true; }
      if (!requireWritable()) return true;
      const body = await readJsonBody(req);
      const name = optStr(body.name, 100); if (name === undefined) { sendJson(res, 400, { error: 'Invalid name' }); return true; }
      const plain = `pk_${crypto.randomBytes(32).toString('base64url')}`;
      const { rows } = await pool.query(
        `INSERT INTO poster_api_keys (poster_id, user_id, name, key_prefix, key_hash)
         VALUES ($1, $2, $3, $4, $5) RETURNING id, name, key_prefix, created_at`,
        [poster.id, auth.userId, name, plain.slice(0, 12), sha256(plain)]
      );
      await audit(auth.userId, poster.id, 'api_key.issue', 'api_key', rows[0].id, { name });
      // The plaintext key is returned exactly once, here.
      return sendJson(res, 201, { api_key: { ...rows[0], key: plain } }), true;
    }
    const keyMatch = pathname.match(new RegExp(`^${P}/api-keys/([0-9a-f-]{36})$`));
    if (keyMatch && method === 'DELETE') {
      if (auth.via !== 'session') { sendJson(res, 403, { error: 'Session required' }); return true; }
      if (!requirePoster()) return true;
      const { rowCount } = await pool.query(
        `UPDATE poster_api_keys SET revoked_at = NOW()
         WHERE id = $1 AND poster_id = $2 AND revoked_at IS NULL`,
        [keyMatch[1], poster.id]
      );
      if (rowCount === 0) { sendJson(res, 404, { error: 'API key not found' }); return true; }
      await audit(auth.userId, poster.id, 'api_key.revoke', 'api_key', keyMatch[1], null);
      return sendJson(res, 200, { ok: true }), true;
    }

    // ---- Products ----
    if (pathname === `${P}/products` && method === 'GET') {
      if (!requirePoster()) return true;
      const { rows } = await pool.query(
        `SELECT * FROM poster_products WHERE poster_id = $1 AND status <> 'deleted' ORDER BY created_at LIMIT 500`,
        [poster.id]
      );
      return sendJson(res, 200, { products: rows.map(publicProduct) }), true;
    }
    if (pathname === `${P}/products` && method === 'POST') {
      if (!requireWritable()) return true;
      const quota = await pool.query(`SELECT max_products FROM poster_quotas WHERE poster_id = $1`, [poster.id]);
      const cnt = await pool.query(`SELECT COUNT(*)::int AS c FROM poster_products WHERE poster_id = $1 AND status <> 'deleted'`, [poster.id]);
      if (quota.rows.length && cnt.rows[0].c >= quota.rows[0].max_products) {
        sendJson(res, 403, { error: 'Product quota exceeded' });
        return true;
      }
      const body = await readJsonBody(req);
      const name = optStr(body.name, 300);
      if (!name) { sendJson(res, 400, { error: 'Invalid name' }); return true; }
      const affiliateUrl = optUrl(body.affiliate_url);
      if (!affiliateUrl) { sendJson(res, 400, { error: 'Invalid affiliate_url' }); return true; }
      const itemUrl = optUrl(body.item_url); if (itemUrl === undefined) { sendJson(res, 400, { error: 'Invalid item_url' }); return true; }
      const imageUrl = optUrl(body.image_url); if (imageUrl === undefined) { sendJson(res, 400, { error: 'Invalid image_url' }); return true; }
      const shop = optStr(body.shop, 100); if (shop === undefined) { sendJson(res, 400, { error: 'Invalid shop' }); return true; }
      let price = null;
      if (body.price !== undefined && body.price !== null) {
        if (!Number.isInteger(body.price) || body.price < 0 || body.price > 100000000) { sendJson(res, 400, { error: 'Invalid price' }); return true; }
        price = body.price;
      }
      let jan = optStr(body.jan, 32); if (jan === undefined) { sendJson(res, 400, { error: 'Invalid jan' }); return true; }
      let code = null;
      if (body.product_code !== undefined && body.product_code !== null && body.product_code !== '') {
        code = String(body.product_code).trim().toUpperCase();
        if (!/^[A-Z]{1,3}[0-9]{1,4}$/.test(code)) { sendJson(res, 400, { error: 'Invalid product_code' }); return true; }
      } else {
        const letterRaw = typeof body.genre_letter === 'string' ? body.genre_letter.trim().toUpperCase() : 'P';
        const letter = /^[A-Z]$/.test(letterRaw) ? letterRaw : 'P';
        const existing = await pool.query(
          `SELECT product_code FROM poster_products WHERE poster_id = $1 AND product_code LIKE $2`,
          [poster.id, `${letter}%`]
        );
        let max = 0;
        for (const r of existing.rows) {
          const n = parseInt(r.product_code.slice(letter.length), 10);
          if (Number.isInteger(n) && n > max) max = n;
        }
        code = `${letter}${String(max + 1).padStart(2, '0')}`;
      }
      try {
        const { rows } = await pool.query(
          `INSERT INTO poster_products (poster_id, product_code, name, price, shop, item_url, affiliate_url, image_url, asin, jan)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
          [poster.id, code, name, price, shop, itemUrl, affiliateUrl, imageUrl, extractAsin(itemUrl), jan]
        );
        const product = rows[0];
        await linkCanonical(poster, product);
        await audit(auth.userId, poster.id, 'product.create', 'product', product.id, { product_code: code });
        return sendJson(res, 201, { product: publicProduct(product) }), true;
      } catch (e) {
        if (e.code === '23505') { sendJson(res, 409, { error: 'Product code already exists' }); return true; }
        throw e;
      }
    }
    const prodMatch = pathname.match(new RegExp(`^${P}/products/([0-9a-f-]{36})$`));
    if (prodMatch && (method === 'GET' || method === 'PATCH' || method === 'DELETE')) {
      if (!requirePoster()) return true;
      const { rows } = await pool.query(
        `SELECT * FROM poster_products WHERE id = $1 AND poster_id = $2 AND status <> 'deleted'`,
        [prodMatch[1], poster.id]
      );
      if (rows.length === 0) { sendJson(res, 404, { error: 'Product not found' }); return true; }
      const product = rows[0];
      if (method === 'GET') return sendJson(res, 200, { product: publicProduct(product) }), true;
      if (!requireWritable()) return true;
      if (method === 'DELETE') {
        await pool.query(`UPDATE poster_products SET status = 'deleted', updated_at = NOW() WHERE id = $1`, [product.id]);
        await audit(auth.userId, poster.id, 'product.delete', 'product', product.id, { product_code: product.product_code });
        return sendJson(res, 200, { ok: true }), true;
      }
      const body = await readJsonBody(req);
      const fields = []; const values = [];
      const set = (col, val) => { values.push(val); fields.push(`${col} = $${values.length}`); };
      if (body.name !== undefined) { const v = optStr(body.name, 300); if (!v) { sendJson(res, 400, { error: 'Invalid name' }); return true; } set('name', v); }
      if (body.affiliate_url !== undefined) { const v = optUrl(body.affiliate_url); if (!v) { sendJson(res, 400, { error: 'Invalid affiliate_url' }); return true; } set('affiliate_url', v); }
      if (body.item_url !== undefined) { const v = optUrl(body.item_url); if (v === undefined) { sendJson(res, 400, { error: 'Invalid item_url' }); return true; } set('item_url', v); set('asin', extractAsin(v)); }
      if (body.image_url !== undefined) { const v = optUrl(body.image_url); if (v === undefined) { sendJson(res, 400, { error: 'Invalid image_url' }); return true; } set('image_url', v); }
      if (body.shop !== undefined) { const v = optStr(body.shop, 100); if (v === undefined) { sendJson(res, 400, { error: 'Invalid shop' }); return true; } set('shop', v); }
      if (body.jan !== undefined) { const v = optStr(body.jan, 32); if (v === undefined) { sendJson(res, 400, { error: 'Invalid jan' }); return true; } set('jan', v); }
      if (body.price !== undefined) {
        if (body.price !== null && (!Number.isInteger(body.price) || body.price < 0 || body.price > 100000000)) { sendJson(res, 400, { error: 'Invalid price' }); return true; }
        set('price', body.price);
      }
      if (body.status !== undefined) {
        if (!['active', 'hidden'].includes(body.status)) { sendJson(res, 400, { error: 'Invalid status' }); return true; }
        set('status', body.status);
      }
      if (fields.length === 0) { sendJson(res, 400, { error: 'Nothing to update' }); return true; }
      values.push(product.id);
      const upd = await pool.query(
        `UPDATE poster_products SET ${fields.join(', ')}, updated_at = NOW() WHERE id = $${values.length} RETURNING *`,
        values
      );
      await linkCanonical(poster, upd.rows[0]);
      await audit(auth.userId, poster.id, 'product.update', 'product', product.id, null);
      return sendJson(res, 200, { product: publicProduct(upd.rows[0]) }), true;
    }

    // ---- Posts ----
    if (pathname === `${P}/posts` && method === 'GET') {
      if (!requirePoster()) return true;
      const { rows } = await pool.query(
        `SELECT * FROM poster_posts WHERE poster_id = $1 AND status <> 'deleted' ORDER BY created_at DESC LIMIT 200`,
        [poster.id]
      );
      const posts = [];
      for (const r of rows) posts.push(await loadPostDetail(r));
      return sendJson(res, 200, { posts }), true;
    }
    if (pathname === `${P}/posts` && method === 'POST') {
      if (!requireWritable()) return true;
      const quota = await pool.query(`SELECT max_posts FROM poster_quotas WHERE poster_id = $1`, [poster.id]);
      const cnt = await pool.query(`SELECT COUNT(*)::int AS c FROM poster_posts WHERE poster_id = $1 AND status <> 'deleted'`, [poster.id]);
      if (quota.rows.length && cnt.rows[0].c >= quota.rows[0].max_posts) {
        sendJson(res, 403, { error: 'Post quota exceeded' });
        return true;
      }
      const body = await readJsonBody(req);
      let postKey = null;
      if (body.post_key !== undefined && body.post_key !== null && body.post_key !== '') {
        postKey = String(body.post_key).trim();
        if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(postKey)) { sendJson(res, 400, { error: 'Invalid post_key' }); return true; }
      } else {
        postKey = `p-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
      }
      const theme = optStr(body.theme, 200); if (theme === undefined) { sendJson(res, 400, { error: 'Invalid theme' }); return true; }
      const bodyText = optStr(body.body, 10000); if (bodyText === undefined) { sendJson(res, 400, { error: 'Invalid body' }); return true; }
      const igUrl = optUrl(body.instagram_url); if (igUrl === undefined) { sendJson(res, 400, { error: 'Invalid instagram_url' }); return true; }
      let date = null;
      if (body.date !== undefined && body.date !== null) {
        if (typeof body.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.date)) { sendJson(res, 400, { error: 'Invalid date' }); return true; }
        date = body.date;
      }
      const status = body.status === undefined ? 'draft' : body.status;
      if (!POST_STATUSES.has(status)) { sendJson(res, 400, { error: 'Invalid status' }); return true; }
      let publishAt = null;
      if (body.publish_at !== undefined && body.publish_at !== null) {
        const d = new Date(body.publish_at);
        if (Number.isNaN(d.getTime())) { sendJson(res, 400, { error: 'Invalid publish_at' }); return true; }
        publishAt = d.toISOString();
      }
      if (status === 'scheduled' && !publishAt) { sendJson(res, 400, { error: 'publish_at required for scheduled' }); return true; }
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const ins = await client.query(
          `INSERT INTO poster_posts (poster_id, post_key, date, theme, body, instagram_url, status, publish_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
          [poster.id, postKey, date, theme, bodyText, igUrl, status, publishAt]
        );
        const err = await replacePostChildren(client, poster, ins.rows[0].id, body);
        if (err) { await client.query('ROLLBACK'); sendJson(res, 400, { error: err }); return true; }
        await client.query('COMMIT');
        await audit(auth.userId, poster.id, 'post.create', 'post', ins.rows[0].id, { post_key: postKey, status });
        return sendJson(res, 201, { post: await loadPostDetail(ins.rows[0]) }), true;
      } catch (e) {
        await client.query('ROLLBACK');
        if (e.code === '23505') { sendJson(res, 409, { error: 'Post key already exists' }); return true; }
        throw e;
      } finally { client.release(); }
    }
    const postMatch = pathname.match(new RegExp(`^${P}/posts/([0-9a-f-]{36})$`));
    if (postMatch && (method === 'GET' || method === 'PATCH' || method === 'DELETE')) {
      if (!requirePoster()) return true;
      const { rows } = await pool.query(
        `SELECT * FROM poster_posts WHERE id = $1 AND poster_id = $2 AND status <> 'deleted'`,
        [postMatch[1], poster.id]
      );
      if (rows.length === 0) { sendJson(res, 404, { error: 'Post not found' }); return true; }
      const post = rows[0];
      if (method === 'GET') return sendJson(res, 200, { post: await loadPostDetail(post) }), true;
      if (!requireWritable()) return true;
      if (method === 'DELETE') {
        await pool.query(`UPDATE poster_posts SET status = 'deleted', updated_at = NOW() WHERE id = $1`, [post.id]);
        await audit(auth.userId, poster.id, 'post.delete', 'post', post.id, { post_key: post.post_key });
        return sendJson(res, 200, { ok: true }), true;
      }
      const body = await readJsonBody(req);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const fields = []; const values = [];
        const set = (col, val) => { values.push(val); fields.push(`${col} = $${values.length}`); };
        if (body.theme !== undefined) { const v = optStr(body.theme, 200); if (v === undefined) throw Object.assign(new Error('Invalid theme'), { statusCode: 400 }); set('theme', v); }
        if (body.body !== undefined) { const v = optStr(body.body, 10000); if (v === undefined) throw Object.assign(new Error('Invalid body'), { statusCode: 400 }); set('body', v); }
        if (body.instagram_url !== undefined) { const v = optUrl(body.instagram_url); if (v === undefined) throw Object.assign(new Error('Invalid instagram_url'), { statusCode: 400 }); set('instagram_url', v); }
        if (body.date !== undefined) {
          if (body.date !== null && (typeof body.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.date))) throw Object.assign(new Error('Invalid date'), { statusCode: 400 });
          set('date', body.date);
        }
        if (body.publish_at !== undefined) {
          if (body.publish_at === null) set('publish_at', null);
          else {
            const d = new Date(body.publish_at);
            if (Number.isNaN(d.getTime())) throw Object.assign(new Error('Invalid publish_at'), { statusCode: 400 });
            set('publish_at', d.toISOString());
          }
        }
        if (body.status !== undefined) {
          if (!POST_STATUSES.has(body.status)) throw Object.assign(new Error('Invalid status'), { statusCode: 400 });
          set('status', body.status);
        }
        let updated = post;
        if (fields.length) {
          values.push(post.id);
          const upd = await client.query(
            `UPDATE poster_posts SET ${fields.join(', ')}, updated_at = NOW() WHERE id = $${values.length} RETURNING *`,
            values
          );
          updated = upd.rows[0];
        }
        const err = await replacePostChildren(client, poster, post.id, body);
        if (err) { await client.query('ROLLBACK'); sendJson(res, 400, { error: err }); return true; }
        if (updated.status === 'scheduled' && !updated.publish_at) {
          await client.query('ROLLBACK');
          sendJson(res, 400, { error: 'publish_at required for scheduled' });
          return true;
        }
        await client.query('COMMIT');
        await audit(auth.userId, poster.id, 'post.update', 'post', post.id, null);
        const fresh = await pool.query(`SELECT * FROM poster_posts WHERE id = $1`, [post.id]);
        return sendJson(res, 200, { post: await loadPostDetail(fresh.rows[0]) }), true;
      } catch (e) {
        await client.query('ROLLBACK');
        if (e.statusCode) { sendJson(res, e.statusCode, { error: e.message }); return true; }
        throw e;
      } finally { client.release(); }
    }

    return false; // unknown platform path -> app.js 404
  }

  return { handle };
}

module.exports = { PLATFORM_SCHEMA, migratePlatform, createPlatformHandler, RESERVED_SLUGS };
