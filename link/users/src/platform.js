// Platform API (Phase 1) — poster profiles, API keys, products, posts.
//
// The authenticated API is gated behind PLATFORM_API_ENABLED=1: when the
// flag is off, handle() returns false for it and app.js falls through to
// its normal 404. Public poster pages are governed separately: a poster
// with status='active' is public (its /<slug>/ page renders), which is
// what makes newly registered posters appear automatically after launch.
// While the flag was off during the display-switch staging, the
// PLATFORM_PUBLIC_SLUGS allowlist additionally opened individual tenant
// pages; it remains as a staging override. See publicSlugs() / handle().
//
// Design notes (see Phase1詳細設計.md):
// - New tables only; existing item-users tables are never altered.
// - Authorization is always scoped by poster_id resolved from the caller
//   (session user or API key). There is no way to address another poster's
//   data: ids from the path are always checked against the caller's poster.
// - API keys are stored as HMAC-peppered SHA-256 hashes (same sha256()
//   helper as sessions/codes); the plaintext is returned exactly once.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { createRedirectSafety } = require('./redirect-safety');
const { processImage } = require('./image-pipeline');
const { createPublicPages } = require('./public-page');
const { createTrafficRecorder } = require('./traffic');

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
-- Phase 1 second round: redirect safety verdict per product, report
-- resolution metadata. Idempotent ALTERs; existing rows keep defaults.
ALTER TABLE poster_products ADD COLUMN IF NOT EXISTS redirect_mode text NOT NULL DEFAULT 'interstitial';
ALTER TABLE poster_products ADD COLUMN IF NOT EXISTS redirect_reasons jsonb NOT NULL DEFAULT '[]';
ALTER TABLE poster_products ADD COLUMN IF NOT EXISTS redirect_checked_at timestamptz;
CREATE INDEX IF NOT EXISTS idx_poster_products_status ON poster_products(status);
ALTER TABLE reports ADD COLUMN IF NOT EXISTS resolved_by text;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS resolution text;
-- Phase 3: second purchase link (amazon_url) with its own redirect verdict.
ALTER TABLE poster_products ADD COLUMN IF NOT EXISTS amazon_url text;
-- Phase 4 (data.json retirement): affiliate_url becomes optional.
-- Agents register a product with item_url first and fill affiliate_url
-- in once their affiliate link is issued, so the column must accept NULL
-- (the public page falls back to item_url as the buy link until then).
ALTER TABLE poster_products ALTER COLUMN affiliate_url DROP NOT NULL;
ALTER TABLE poster_products ADD COLUMN IF NOT EXISTS amazon_redirect_mode text NOT NULL DEFAULT 'interstitial';
ALTER TABLE poster_products ADD COLUMN IF NOT EXISTS amazon_redirect_reasons jsonb NOT NULL DEFAULT '[]';
ALTER TABLE poster_products ADD COLUMN IF NOT EXISTS amazon_redirect_checked_at timestamptz;
-- Phase 3 follow-up: legacy product-ID aliases. Tenants migrated from the
-- Git-managed data.json era may have had public product IDs that differ
-- from the platform product_code (siromiya: slug IDs such as "nixie-clock"
-- were renumbered to P01..P20, and old Instagram captions still direct
-- readers to search by the old ID). Aliases are data, imported from the
-- migration mapping table; public search matches them in addition to the
-- product_code, and the public page exposes them as anchor targets.
CREATE TABLE IF NOT EXISTS poster_product_aliases(
  poster_id uuid NOT NULL REFERENCES posters(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES poster_products(id) ON DELETE CASCADE,
  alias citext NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (poster_id, alias));
CREATE INDEX IF NOT EXISTS idx_poster_product_aliases_product ON poster_product_aliases(product_id);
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
  // Phase 2: legal pages and the (unlisted) console path must stay
  // unavailable as poster slugs so public URLs never collide with them.
  'takedown', 'poster-terms', 'ullxtterssggy3cpd33nmrka',
]);

const POST_STATUSES = new Set(['draft', 'published', 'scheduled', 'idea', 'hidden']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Slug rules (the slug becomes the public URL path go.parumenn.com/<slug>):
// 3-30 chars of [a-z0-9-] plus Japanese (hiragana, katakana, kanji) —
// Japanese slugs are a deliberate feature: the public URL is shared in
// its percent-encoded form while browsers display it in Japanese. No
// leading or trailing hyphen, no consecutive hyphens. slugValidation()
// returns a machine-readable reason so clients can explain exactly what
// is wrong. Keep in sync with the poster terms, Article 3.
const SLUG_CHARS_RE = /^[a-z0-9\u3041-\u3096\u30a1-\u30f6\u30fc\u30fb\u3005\u4e00-\u9fff-]+$/;
const SLUG_REASON_MESSAGES = {
  empty: 'ユーザー名を入力してください',
  too_short: 'ユーザー名は3文字以上で入力してください',
  too_long: 'ユーザー名は30文字以内で入力してください',
  bad_chars: 'ユーザー名に使えるのは半角英小文字・数字・ハイフンと日本語（ひらがな・カタカナ・漢字）だけです（全角の英数字・記号・スペースは使えません）',
  leading_hyphen: 'ユーザー名の先頭にハイフンは使えません',
  trailing_hyphen: 'ユーザー名の末尾にハイフンは使えません',
  consecutive_hyphens: 'ハイフンを2つ以上続けることはできません',
  reserved: 'このユーザー名は予約されているため使えません',
  taken: 'このユーザー名はすでに使われています',
};

function slugValidation(slug) {
  if (typeof slug !== 'string' || slug.length === 0) return { ok: false, reason: 'empty' };
  if (slug.length < 3) return { ok: false, reason: 'too_short' };
  if (slug.length > 30) return { ok: false, reason: 'too_long' };
  if (!SLUG_CHARS_RE.test(slug)) return { ok: false, reason: 'bad_chars' };
  if (slug.startsWith('-')) return { ok: false, reason: 'leading_hyphen' };
  if (slug.endsWith('-')) return { ok: false, reason: 'trailing_hyphen' };
  if (slug.includes('--')) return { ok: false, reason: 'consecutive_hyphens' };
  return { ok: true };
}

// The public-page route receives the slug as a URL path segment. Depending
// on the hop (browser / Cloudflare / nginx rewrite) it can arrive
// percent-encoded, as raw UTF-8 bytes that Node read as latin1, or already
// decoded. Normalize all three back to the intended slug text.
function decodeSlugSegment(seg) {
  let s = String(seg || '');
  try { s = decodeURIComponent(s); } catch { /* keep raw form */ }
  if (/[\u0080-\u00ff]/.test(s) && !/[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]/.test(s)) {
    try {
      const recovered = Buffer.from(s, 'latin1').toString('utf8');
      if (recovered && !recovered.includes('\ufffd')) s = recovered;
    } catch { /* keep decoded form */ }
  }
  return s;
}

function isValidSlugFormat(slug) {
  return slugValidation(slug).ok;
}

function isValidSlug(slug) {
  return isValidSlugFormat(slug) && !RESERVED_SLUGS.has(slug);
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
  // F-01: reject characters that could break out of an HTML attribute when
  // the stored value is rendered (double quote, whitespace, control chars
  // are never legitimate in a URL we accept), and store the NORMALISED
  // serialisation (u.toString()) instead of the raw input string.
  if (/["\s\u0000-\u001F\u007F]/.test(s)) return undefined;
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return undefined;
    return u.toString();
  } catch { return undefined; }
}

// Poster icons set from the console are uploaded images, whose stored URL
// is the site-relative delivery path /api/v1/platform/images/<id>/file.
// Accept exactly that shape in addition to absolute http(s) URLs; the
// caller verifies the referenced image belongs to the poster.
const UPLOADED_IMAGE_URL_RE = /^\/api\/v1\/platform\/images\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/file$/;

function optIconUrl(v) {
  const s = optStr(v, 2048);
  if (s === undefined || s === null) return s;
  if (UPLOADED_IMAGE_URL_RE.test(s)) return s;
  return optUrl(s);
}

function extractAsin(url) {
  if (!url) return null;
  const m = String(url).match(/\/(?:dp|gp\/product|product)\/([A-Z0-9]{10})(?:[/?#]|$)/i)
    || String(url).match(/[?&]asin=([A-Z0-9]{10})/i);
  return m ? m[1].toUpperCase() : null;
}

function createPlatformHandler({ pool, sha256, sendJson, readJsonBody }) {
  const enabled = () => process.env.PLATFORM_API_ENABLED === '1';

  // Public-page gating: a poster is public when its status is 'active'
  // (renderPoster enforces the same rule), so newly registered posters
  // appear at /<slug>/ automatically after launch. The
  // PLATFORM_PUBLIC_SLUGS allowlist is the display-switch staging
  // override that opened individual tenant pages while the API flag was
  // off; it is kept as an additional way to open a page, not a requirement.
  const publicSlugs = () => new Set(
    String(process.env.PLATFORM_PUBLIC_SLUGS || '')
      .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
  );

  async function posterIsPublic(slug) {
    const { rows } = await pool.query(
      `SELECT 1 FROM posters WHERE slug = $1 AND status = 'active'`, [slug]
    );
    return rows.length > 0;
  }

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

  // ---- Phase 1 second round: redirect safety / images / moderation ----

  // Redirect safety (案B hybrid + Safe Browsing + local feeds). The feed
  // cache (URLhaus + OpenPhish, see redirect-safety.js DEFAULT_FEEDS) lives
  // on the persistent volume in production (URLHAUS_CACHE_FILE).
  const safety = createRedirectSafety({
    feedCacheFile: process.env.URLHAUS_CACHE_FILE
      || path.join(process.cwd(), 'data', 'urlhaus-cache.json'),
  });

  // Phase 2: server-side rendered public poster pages (see public-page.js).
  const publicPages = createPublicPages({ pool });

  // Visitor traffic recording for the public pages (view_events table;
  // see traffic.js). Fire-and-forget — never blocks or breaks a page.
  const traffic = createTrafficRecorder({ pool, clientIp });

  function sendHtml(res, status, html, extraHeaders = {}) {
    const buf = Buffer.from(html, 'utf8');
    res.writeHead(status, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': buf.length,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' https: data:; style-src 'unsafe-inline'; script-src 'unsafe-inline' https://www.googletagmanager.com; connect-src 'self' https://www.google-analytics.com https://*.google-analytics.com https://www.googletagmanager.com; base-uri 'none'; frame-ancestors 'none'",
      ...extraHeaders,
    });
    res.end(buf);
  }

  const uploadDir = () => process.env.PLATFORM_UPLOAD_DIR || '/data/uploads';
  const imageFilePath = (posterId, imageId) => path.join(uploadDir(), posterId, `${imageId}.webp`);

  function clientIp(req) {
    // F-07: never trust the client-supplied FIRST X-Forwarded-For value.
    // Cloudflare and our ingress APPEND to XFF ($proxy_add_x_forwarded_for),
    // so a client can prepend a fake hop and rotate it. Prefer
    // CF-Connecting-IP (set by Cloudflare on our proxied hosts); otherwise
    // use the LAST XFF element, the hop appended by our own ingress.
    const cf = req.headers['cf-connecting-ip'];
    if (typeof cf === 'string' && cf.trim()) return cf.trim();
    const xff = req.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) {
      const parts = xff.split(',').map((p) => p.trim()).filter(Boolean);
      if (parts.length) return parts[parts.length - 1];
    }
    return (req.socket && req.socket.remoteAddress) || 'unknown';
  }

  // Raw body reader for image uploads (readJsonBody is JSON-only, 64KB cap).
  function readRawBody(req, maxBytes) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on('data', (chunk) => {
        size += chunk.length;
        if (size > maxBytes) {
          const err = new Error('Body too large');
          err.statusCode = 413;
          reject(err);
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => resolve(Buffer.concat(chunks)));
      req.on('error', (err) => reject(err));
    });
  }

  // Internal/admin calls ride on the existing admin scheme: link-auth checks
  // the admin session first, then proxies with the shared INTERNAL_TOKEN
  // (same as /api/v1/internal/members). Compared in constant time.
  function internalTokenOk(req) {
    const expected = process.env.INTERNAL_TOKEN || '';
    const given = req.headers['x-internal-token'] || '';
    if (!expected || !given) return false;
    const a = crypto.createHash('sha256').update(String(given)).digest();
    const b = crypto.createHash('sha256').update(String(expected)).digest();
    return crypto.timingSafeEqual(a, b);
  }

  // Cloudflare Turnstile server-side verification for poster creation.
  // When TURNSTILE_SECRET_KEY is not configured the check is skipped and
  // current behaviour is preserved. NOTE: the widget/front-end integration
  // is Phase 2 UI work; the API accepts `turnstile_token` in the JSON body.
  async function verifyTurnstile(token, remoteIp) {
    const secret = process.env.TURNSTILE_SECRET_KEY;
    if (!secret) return { ok: true, skipped: true };
    if (!token || typeof token !== 'string') return { ok: false, error: 'turnstile_token_required' };
    try {
      const params = new URLSearchParams({ secret, response: token });
      if (remoteIp) params.set('remoteip', remoteIp);
      const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        body: params,
      });
      const j = await r.json();
      if (j && j.success) return { ok: true };
      return { ok: false, error: 'turnstile_failed', codes: (j && j['error-codes']) || [] };
    } catch {
      return { ok: false, error: 'turnstile_unreachable' };
    }
  }

  // Check both URLs of a product at registration time.
  // Returns { blocked: {field, reasons, threats} } or { mode, reasons } where
  // mode is the worst (most conservative) verdict across the URLs.
  async function checkProductUrls(itemUrl, affiliateUrl) {
    const targets = [];
    if (itemUrl) targets.push(['item_url', itemUrl]);
    if (affiliateUrl) targets.push(['affiliate_url', affiliateUrl]);
    // Worst verdict wins: direct only when every URL is direct.
    let mode = targets.length > 0 ? 'direct' : 'interstitial';
    const reasons = [];
    for (const [field, u] of targets) {
      const r = await safety.checkUrl(u, { phase: 'register' });
      for (const reason of r.reasons) reasons.push(`${field}:${reason}`);
      if (r.action === 'block') {
        return { blocked: { field, reasons: r.reasons, threats: r.threats } };
      }
      if (r.mode !== 'direct') mode = 'interstitial';
    }
    return { mode, reasons };
  }

  // amazon_url (the second purchase link) gets the same checkUrl treatment
  // as the other URLs, but its direct/interstitial verdict is stored per
  // link (amazon_redirect_mode), NOT folded into the product-wide
  // redirect_mode. Rationale: redirect_mode already merges item_url +
  // affiliate_url (worst wins); amazon_url is a different shop's link, and
  // folding it in would silently downgrade the primary button's behaviour
  // and make the interstitial page's displayed destination inconsistent
  // with the verdict that sent the visitor there. A block verdict is not
  // per-link, though: a dangerous amazon_url refuses the whole product
  // registration/update, exactly like a dangerous affiliate_url.
  async function checkAmazonUrl(amazonUrl) {
    if (!amazonUrl) return { mode: 'interstitial', reasons: [] };
    const r = await safety.checkUrl(amazonUrl, { phase: 'register' });
    if (r.action === 'block') {
      return { blocked: { field: 'amazon_url', reasons: r.reasons, threats: r.threats } };
    }
    return { mode: r.mode, reasons: r.reasons.map((x) => `amazon_url:${x}`) };
  }

  // Periodic re-check: refresh the local feeds (URLhaus + OpenPhish),
  // re-judge every active product, auto-unpublish (hide) products whose
  // links turned dangerous, hide published/scheduled posts linked to
  // them, and audit everything. A feed outage never blocks the re-check:
  // refreshFeeds reports per-source results and the last cache is used.
  async function runLinkRecheck() {
    let feeds;
    try {
      feeds = await safety.refreshFeeds();
    } catch (e) {
      feeds = { ok: false, error: String((e && e.message) || e) };
    }
    const { rows } = await pool.query(
      `SELECT * FROM poster_products WHERE status = 'active' ORDER BY created_at LIMIT 1000`
    );
    let unpublished = 0;
    let modeUpdated = 0;
    for (const prod of rows) {
      const urls = [prod.item_url, prod.affiliate_url].filter(Boolean);
      const results = [];
      for (const u of urls) results.push(await safety.checkUrl(u, { phase: 'recheck' }));
      // The second purchase link is re-checked too; a dangerous amazon_url
      // unpublishes the whole product, same as a dangerous primary link.
      let amazonResult = null;
      if (prod.amazon_url) {
        amazonResult = await safety.checkUrl(prod.amazon_url, { phase: 'recheck' });
      }
      const bad = results.find((r) => r.action === 'unpublish')
        || (amazonResult && amazonResult.action === 'unpublish' ? amazonResult : null);
      if (bad) {
        await pool.query(
          `UPDATE poster_products SET status = 'hidden', redirect_mode = 'blocked',
             redirect_reasons = $1, redirect_checked_at = NOW(),
             amazon_redirect_mode = 'blocked', amazon_redirect_checked_at = NOW(),
             updated_at = NOW() WHERE id = $2`,
          [JSON.stringify(bad.reasons), prod.id]
        );
        const hiddenPosts = await pool.query(
          `UPDATE poster_posts SET status = 'hidden', updated_at = NOW()
           WHERE poster_id = $1 AND status IN ('published', 'scheduled')
             AND id IN (SELECT post_id FROM poster_post_products WHERE product_id = $2)
           RETURNING id`,
          [prod.poster_id, prod.id]
        );
        await pool.query(
          `INSERT INTO moderation_queue (poster_id, target_type, target_id, reason, source)
           VALUES ($1, 'product', $2, $3, 'auto')`,
          [prod.poster_id, prod.id, `link_recheck: ${bad.threats.map((t) => `${t.source}:${t.detail}`).join('; ')}`]
        );
        await audit(null, prod.poster_id, 'product.auto_unpublish', 'product', prod.id, {
          threats: bad.threats, reasons: bad.reasons,
          posts_hidden: hiddenPosts.rows.map((r) => r.id),
        });
        unpublished++;
        continue;
      }
      let mode = 'direct';
      const reasons = [];
      for (const r of results) {
        reasons.push(...r.reasons);
        if (r.mode !== 'direct') mode = 'interstitial';
      }
      if (results.length === 0) mode = prod.redirect_mode || 'interstitial';
      if (mode !== prod.redirect_mode) modeUpdated++;
      let amazonMode = prod.amazon_redirect_mode || 'interstitial';
      let amazonReasonsJson = null;
      if (amazonResult) {
        amazonMode = amazonResult.mode;
        amazonReasonsJson = JSON.stringify(amazonResult.reasons);
        if (amazonMode !== (prod.amazon_redirect_mode || 'interstitial')) modeUpdated++;
      }
      await pool.query(
        `UPDATE poster_products SET redirect_mode = $1, redirect_reasons = $2, redirect_checked_at = NOW(),
           amazon_redirect_mode = $3,
           amazon_redirect_reasons = COALESCE($4::jsonb, amazon_redirect_reasons),
           amazon_redirect_checked_at = CASE WHEN $4 IS NULL THEN amazon_redirect_checked_at ELSE NOW() END
         WHERE id = $5`,
        [mode, JSON.stringify(reasons), amazonMode, amazonReasonsJson, prod.id]
      );
    }
    return { scanned: rows.length, unpublished, mode_updated: modeUpdated, feeds };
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
    amazon_url: p.amazon_url || null,
    image_url: p.image_url, asin: p.asin, jan: p.jan,
    canonical_id: p.canonical_id, status: p.status,
    redirect_mode: p.redirect_mode || 'interstitial',
    amazon_redirect_mode: p.amazon_redirect_mode || 'interstitial',
    amazon_redirect_checked_at: p.amazon_redirect_checked_at || null,
    redirect_checked_at: p.redirect_checked_at || null,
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

  // Public report intake rate limit: 10 reports per IP per hour.
  const reportHits = new Map();
  function reportRateOk(ip) {
    const now = Date.now();
    const arr = (reportHits.get(ip) || []).filter((t) => now - t < 3600000);
    if (arr.length >= 10) { reportHits.set(ip, arr); return false; }
    arr.push(now);
    reportHits.set(ip, arr);
    return true;
  }

  async function handle(req, res, ctx) {
    const { method, pathname, urlObj, authenticate } = ctx;
    const P = '/api/v1/platform';

    // ---- Internal batch + admin operations (INTERNAL_TOKEN) ----
    // Admin operations are proxied by link-auth after its admin-session
    // check, exactly like /api/v1/internal/members; the batch CronJob calls
    // the internal route directly with the same token.
    if (enabled() && (pathname.startsWith(`${P}/internal/`) || pathname.startsWith(`${P}/admin/`))) {
      if (!internalTokenOk(req)) { sendJson(res, 403, { error: 'Forbidden' }); return true; }

      if (method === 'POST' && pathname === `${P}/internal/link-recheck`) {
        const result = await runLinkRecheck();
        await audit(null, null, 'link_recheck.run', null, null, result);
        return sendJson(res, 200, { ok: true, ...result }), true;
      }
      // Feed refresh (all sources). The legacy /internal/urlhaus-refresh
      // path is kept as an alias; per-source failures are reported in the
      // body (feeds.<name>.ok) instead of failing the whole call.
      if (method === 'POST' && (pathname === `${P}/internal/feeds-refresh` || pathname === `${P}/internal/urlhaus-refresh`)) {
        try {
          const r = await safety.refreshFeeds();
          return sendJson(res, 200, { ...r }), true;
        } catch (e) {
          return sendJson(res, 502, { error: 'feed_refresh_failed', detail: String((e && e.message) || e) }), true;
        }
      }
      if (method === 'GET' && pathname === `${P}/admin/moderation-queue`) {
        const status = ctx.urlObj.searchParams.get('status') || 'open';
        const { rows } = await pool.query(
          `SELECT * FROM moderation_queue WHERE status = $1 ORDER BY created_at DESC LIMIT 200`,
          [status]
        );
        return sendJson(res, 200, { queue: rows }), true;
      }
      if (method === 'GET' && pathname === `${P}/admin/reports`) {
        const status = ctx.urlObj.searchParams.get('status') || 'open';
        const { rows } = await pool.query(
          `SELECT * FROM reports WHERE status = $1 ORDER BY created_at DESC LIMIT 200`,
          [status]
        );
        return sendJson(res, 200, { reports: rows }), true;
      }
      const reportResolve = pathname.match(new RegExp(`^${P}/admin/reports/([0-9a-f-]{36})/resolve$`));
      if (method === 'POST' && reportResolve) {
        const body = await readJsonBody(req);
        const status = body.status === 'dismissed' ? 'dismissed' : 'resolved';
        const resolution = optStr(body.resolution, 2000);
        if (resolution === undefined) { sendJson(res, 400, { error: 'Invalid resolution' }); return true; }
        const { rows, rowCount } = await pool.query(
          `UPDATE reports SET status = $1, resolved_at = NOW(), resolved_by = 'admin', resolution = $2
           WHERE id = $3 RETURNING *`,
          [status, resolution, reportResolve[1]]
        );
        if (rowCount === 0) { sendJson(res, 404, { error: 'Report not found' }); return true; }
        await pool.query(
          `UPDATE moderation_queue SET status = 'actioned', resolved_at = NOW(), resolved_by = 'admin', resolution = $1
           WHERE target_type = $2 AND target_id = $3 AND status = 'open'`,
          [resolution || status, rows[0].target_type, rows[0].target_id]
        );
        await audit(null, rows[0].poster_id, 'report.resolve', 'report', rows[0].id, { status });
        return sendJson(res, 200, { report: rows[0] }), true;
      }
      const adminPost = pathname.match(new RegExp(`^${P}/admin/posts/([0-9a-f-]{36})/(hide|unhide)$`));
      if (method === 'POST' && adminPost) {
        const target = adminPost[2] === 'hide' ? 'hidden' : 'published';
        const { rows, rowCount } = await pool.query(
          `UPDATE poster_posts SET status = $1, updated_at = NOW() WHERE id = $2 AND status <> 'deleted' RETURNING *`,
          [target, adminPost[1]]
        );
        if (rowCount === 0) { sendJson(res, 404, { error: 'Post not found' }); return true; }
        await pool.query(
          `UPDATE moderation_queue SET status = 'actioned', resolved_at = NOW(), resolved_by = 'admin', resolution = $1
           WHERE target_type = 'post' AND target_id = $2 AND status = 'open'`,
          [`admin_${adminPost[2]}`, adminPost[1]]
        );
        await audit(null, rows[0].poster_id, `post.admin_${adminPost[2]}`, 'post', rows[0].id, null);
        return sendJson(res, 200, { post: { id: rows[0].id, status: rows[0].status } }), true;
      }
      const adminProduct = pathname.match(new RegExp(`^${P}/admin/products/([0-9a-f-]{36})/(hide|unhide)$`));
      if (method === 'POST' && adminProduct) {
        const target = adminProduct[2] === 'hide' ? 'hidden' : 'active';
        const { rows, rowCount } = await pool.query(
          `UPDATE poster_products SET status = $1, updated_at = NOW() WHERE id = $2 AND status <> 'deleted' RETURNING *`,
          [target, adminProduct[1]]
        );
        if (rowCount === 0) { sendJson(res, 404, { error: 'Product not found' }); return true; }
        await pool.query(
          `UPDATE moderation_queue SET status = 'actioned', resolved_at = NOW(), resolved_by = 'admin', resolution = $1
           WHERE target_type = 'product' AND target_id = $2 AND status = 'open'`,
          [`admin_${adminProduct[2]}`, adminProduct[1]]
        );
        await audit(null, rows[0].poster_id, `product.admin_${adminProduct[2]}`, 'product', rows[0].id, null);
        return sendJson(res, 200, { product: { id: rows[0].id, status: rows[0].status } }), true;
      }
      const adminPoster = pathname.match(new RegExp(`^${P}/admin/posters/([0-9a-f-]{36})/(suspend|unsuspend)$`));
      if (method === 'POST' && adminPoster) {
        const posterRow = await pool.query(`SELECT * FROM posters WHERE id = $1`, [adminPoster[1]]);
        if (posterRow.rows.length === 0) { sendJson(res, 404, { error: 'Poster not found' }); return true; }
        if (adminPoster[2] === 'suspend') {
          // BAN: suspend the poster and hide every visible post. Products
          // stay as-is; writes are blocked because requireWritable() demands
          // status='active', and Phase 2 public display must filter on
          // poster status as well.
          await pool.query(`UPDATE posters SET status = 'suspended', updated_at = NOW() WHERE id = $1`, [adminPoster[1]]);
          const hidden = await pool.query(
            `UPDATE poster_posts SET status = 'hidden', updated_at = NOW()
             WHERE poster_id = $1 AND status IN ('published', 'scheduled', 'draft', 'idea') RETURNING id`,
            [adminPoster[1]]
          );
          await audit(null, adminPoster[1], 'poster.suspend', 'poster', adminPoster[1], {
            posts_hidden: hidden.rows.map((r) => r.id),
          });
          return sendJson(res, 200, { poster: { id: adminPoster[1], status: 'suspended' }, posts_hidden: hidden.rows.length }), true;
        }
        // Unsuspend: posts stay hidden on purpose; the admin unhides them
        // one by one after review.
        await pool.query(`UPDATE posters SET status = 'active', updated_at = NOW() WHERE id = $1`, [adminPoster[1]]);
        await audit(null, adminPoster[1], 'poster.unsuspend', 'poster', adminPoster[1], null);
        return sendJson(res, 200, { poster: { id: adminPoster[1], status: 'active' } }), true;
      }
      // Tenant migration (Phase 3): create a poster for an existing user
      // with a slug that self-registration reserves (the 9 Git-managed
      // tenant names are in RESERVED_SLUGS, so POST /poster can never
      // create them). Operator-only path: link-auth proxies after its
      // admin-session check, or a batch job presents INTERNAL_TOKEN
      // directly (the internalTokenOk check above). Only the slug format
      // is validated here — the reserved-slug rejection stays in force
      // for self-registration. terms_agreed_at is set because tenant
      // migration is an operator action under the tenant's existing
      // operating arrangement; the creation is recorded in audit_log.
      if (method === 'POST' && pathname === `${P}/internal/tenant-posters`) {
        const body = await readJsonBody(req);
        const userId = typeof body.user_id === 'string' ? body.user_id : '';
        if (!UUID_RE.test(userId)) { sendJson(res, 400, { error: 'Invalid user_id' }); return true; }
        const userRow = await pool.query(`SELECT id FROM users WHERE id = $1 AND deleted_at IS NULL`, [userId]);
        if (userRow.rows.length === 0) { sendJson(res, 404, { error: 'User not found' }); return true; }
        const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
        if (!isValidSlugFormat(slug)) { sendJson(res, 400, { error: 'Invalid slug' }); return true; }
        const displayName = optStr(body.display_name, 100);
        if (!displayName) { sendJson(res, 400, { error: 'Invalid display_name' }); return true; }
        const bio = optStr(body.bio, 2000); if (bio === undefined) { sendJson(res, 400, { error: 'Invalid bio' }); return true; }
        const iconUrl = optUrl(body.icon_url); if (iconUrl === undefined) { sendJson(res, 400, { error: 'Invalid icon_url' }); return true; }
        const theme = optStr(body.theme, 100); if (theme === undefined) { sendJson(res, 400, { error: 'Invalid theme' }); return true; }
        const snsLinks = [];
        if (body.sns_links !== undefined) {
          if (!Array.isArray(body.sns_links) || body.sns_links.length > 20) { sendJson(res, 400, { error: 'Invalid sns_links' }); return true; }
          for (const item of body.sns_links) {
            const u = optUrl(item && item.url);
            if (u === undefined || u === null) { sendJson(res, 400, { error: 'Invalid sns_links' }); return true; }
            snsLinks.push({ type: optStr(item.type, 30) || 'link', url: u });
          }
        }
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const ins = await client.query(
            `INSERT INTO posters (user_id, slug, display_name, bio, icon_url, theme, sns_links, terms_agreed_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, NOW()) RETURNING *`,
            [userId, slug, displayName, bio, iconUrl, theme, JSON.stringify(snsLinks)]
          );
          await client.query(`INSERT INTO poster_quotas (poster_id) VALUES ($1)`, [ins.rows[0].id]);
          await client.query('COMMIT');
          await audit(null, ins.rows[0].id, 'poster.create_tenant_migration', 'poster', ins.rows[0].id, { slug, user_id: userId });
          return sendJson(res, 201, { poster: publicPoster(ins.rows[0]) }), true;
        } catch (e) {
          await client.query('ROLLBACK');
          if (e.code === '23505') { sendJson(res, 409, { error: 'Poster or slug already exists' }); return true; }
          throw e;
        } finally { client.release(); }
      }
      return false; // unknown internal/admin path -> app.js 404
    }

    // ---- Public poster pages (Phase 2, SSR; no auth) ----
    // nginx rewrites go.parumenn.com/<slug>/ and /<slug>/out/<code> to
    // these paths. Only active posters / visible posts & products render
    // (see public-page.js). Served when the poster is active (the normal
    // post-launch rule), when the platform flag is on, or when the slug
    // is on the PLATFORM_PUBLIC_SLUGS allowlist (display-switch staging).
    const pubMatch = pathname.match(new RegExp(`^${P}/pub/([^/]+?)(?:/out/([A-Za-z0-9]{1,8})(/amazon)?)?$`));
    const pubSlug = pubMatch ? decodeSlugSegment(pubMatch[1]) : null;
    if (method === 'GET' && pubMatch && pubSlug && slugValidation(pubSlug).ok
      && (enabled() || publicSlugs().has(pubSlug) || await posterIsPublic(pubSlug))) {
      const info = traffic.requestInfo(req, urlObj);
      const page = pubMatch[2]
        ? await publicPages.renderOut(pubSlug, pubMatch[2], pubMatch[3] ? 'amazon' : 'affiliate')
        : await publicPages.renderPoster(pubSlug, { q: urlObj ? urlObj.searchParams.get('q') : null });
      if (!page) { sendJson(res, 404, { error: 'Not found' }); return true; }
      const cookieHeaders = info.setCookies.length ? { 'Set-Cookie': info.setCookies } : {};
      if (pubMatch[2]) {
        traffic.recordClick(info, {
          slug: pubSlug,
          productCode: pubMatch[2],
          via: pubMatch[3] ? 'amazon' : 'affiliate',
          path: `/${pubMatch[1]}/out/${pubMatch[2]}${pubMatch[3] ? '/amazon' : ''}`,
        });
      } else {
        const q = urlObj ? urlObj.searchParams.get('q') : null;
        traffic.recordView(info, {
          slug: pubSlug,
          path: `/${pubMatch[1]}/${q ? `?q=${encodeURIComponent(q)}` : ''}`,
        });
      }
      if (page.location) {
        res.writeHead(302, {
          Location: page.location,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
          ...cookieHeaders,
        });
        res.end();
        return true;
      }
      sendHtml(res, page.status, page.html, cookieHeaders);
      return true;
    }

    // Click beacon for direct-mode buy buttons on the poster page.
    // Direct links never pass through /out, so the page reports the
    // click here instead (see public-page.js). The recorder only
    // accepts products whose per-link verdict is 'direct', so this
    // can never double-count an /out click. Always 204 — a beacon
    // must never surface an error to the visitor.
    const beaconMatch = pathname.match(new RegExp(`^${P}/pub/([^/]+?)/beacon$`));
    const beaconSlug = beaconMatch ? decodeSlugSegment(beaconMatch[1]) : null;
    if (method === 'POST' && beaconMatch && beaconSlug && slugValidation(beaconSlug).ok
      && (enabled() || publicSlugs().has(beaconSlug) || await posterIsPublic(beaconSlug))) {
      let body = {};
      try { body = await readJsonBody(req); } catch { body = {}; }
      const code = typeof body.product_code === 'string'
        ? body.product_code.toUpperCase().slice(0, 8) : '';
      if (code) {
        traffic.recordClick(traffic.requestInfo(req, urlObj), {
          slug: beaconSlug,
          productCode: code,
          via: body.via === 'amazon' ? 'amazon' : 'affiliate',
          path: `/${beaconMatch[1]}/`,
          requireDirect: true,
        });
      }
      res.writeHead(204, { 'Cache-Control': 'no-store' });
      res.end();
      return true;
    }

    // ---- Public image file delivery ----
    const imgFileMatch = pathname.match(new RegExp(`^${P}/images/([0-9a-f-]{36})/file$`));
    if (method === 'GET' && imgFileMatch && enabled()) {
      const { rows } = await pool.query(`SELECT * FROM poster_images WHERE id = $1`, [imgFileMatch[1]]);
      if (rows.length === 0) { sendJson(res, 404, { error: 'Image not found' }); return true; }
      const file = imageFilePath(rows[0].poster_id, rows[0].id);
      let stat;
      try { stat = await fs.promises.stat(file); } catch { sendJson(res, 404, { error: 'Image not found' }); return true; }
      res.writeHead(200, {
        'Content-Type': rows[0].content_type || 'image/webp',
        'Content-Length': stat.size,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=31536000, immutable',
      });
      fs.createReadStream(file).pipe(res);
      return true;
    }

    // ---- Public report intake (no auth; IP rate limited) ----
    // Also open while any public page is allowlisted: the SSR pages carry
    // the report form, so their intake must work during the display switch.
    if (method === 'POST' && pathname === `${P}/reports` && (enabled() || publicSlugs().size > 0)) {
      if (!reportRateOk(clientIp(req))) { sendJson(res, 429, { error: 'Too many requests' }); return true; }
      const body = await readJsonBody(req);
      if (!['product', 'post', 'poster'].includes(body.target_type)) {
        sendJson(res, 400, { error: 'Invalid target_type' });
        return true;
      }
      if (typeof body.target_id !== 'string' || !UUID_RE.test(body.target_id)) {
        sendJson(res, 400, { error: 'Invalid target_id' });
        return true;
      }
      const reason = optStr(body.reason, 2000);
      if (!reason) { sendJson(res, 400, { error: 'Invalid reason' }); return true; }
      let posterId = null;
      if (body.target_type === 'poster') {
        const r = await pool.query(`SELECT id FROM posters WHERE id = $1`, [body.target_id]);
        if (r.rows.length) posterId = r.rows[0].id;
      } else if (body.target_type === 'product') {
        const r = await pool.query(`SELECT poster_id FROM poster_products WHERE id = $1`, [body.target_id]);
        if (r.rows.length) posterId = r.rows[0].poster_id;
      } else {
        const r = await pool.query(`SELECT poster_id FROM poster_posts WHERE id = $1`, [body.target_id]);
        if (r.rows.length) posterId = r.rows[0].poster_id;
      }
      if (!posterId) { sendJson(res, 404, { error: 'Target not found' }); return true; }
      const ins = await pool.query(
        `INSERT INTO reports (poster_id, target_type, target_id, reason) VALUES ($1, $2, $3, $4) RETURNING id`,
        [posterId, body.target_type, body.target_id, reason]
      );
      await pool.query(
        `INSERT INTO moderation_queue (poster_id, target_type, target_id, reason, source)
         VALUES ($1, $2, $3, $4, 'report')`,
        [posterId, body.target_type, body.target_id, reason]
      );
      return sendJson(res, 201, { report: { id: ins.rows[0].id, status: 'open' } }), true;
    }

    // Everything below is the authenticated platform API, flag-gated as a
    // whole. The internal/admin block above carries its own enabled()
    // guard; when the flag is off, any platform path that is not a public
    // page or the report intake falls through to this gate and returns
    // false, so app.js answers its normal 404 (surface stays invisible).
    if (!enabled()) return false;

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
      const sv = slugValidation(slug);
      if (!sv.ok) {
        sendJson(res, 400, { error: 'invalid_slug', reason: sv.reason, message: SLUG_REASON_MESSAGES[sv.reason] });
        return true;
      }
      if (RESERVED_SLUGS.has(slug)) {
        sendJson(res, 400, { error: 'invalid_slug', reason: 'reserved', message: SLUG_REASON_MESSAGES.reserved });
        return true;
      }
      const displayName = optStr(body.display_name, 100);
      if (!displayName) { sendJson(res, 400, { error: 'Invalid display_name', message: '表示名を入力してください（100文字以内）' }); return true; }
      if (body.terms_agreed !== true) { sendJson(res, 400, { error: 'Terms agreement required', message: '投稿者利用規約への同意が必要です' }); return true; }
      // Turnstile (skipped entirely when TURNSTILE_SECRET_KEY is unset;
      // the console renders the widget and passes turnstile_token).
      const ts = await verifyTurnstile(body.turnstile_token, clientIp(req));
      if (!ts.ok) {
        const tsMessages = {
          turnstile_token_required: '認証（Turnstile）が完了していません。認証ウィジェットが表示されるまで少し待ってから、もう一度お試しください',
          turnstile_failed: '認証（Turnstile）に失敗しました。もう一度お試しください',
          turnstile_unreachable: '認証サーバに接続できませんでした。時間をおいてもう一度お試しください',
        };
        sendJson(res, 400, { error: ts.error, message: tsMessages[ts.error] || '認証に失敗しました' });
        return true;
      }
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
        if (e.code === '23505') {
          sendJson(res, 409, { error: 'invalid_slug', reason: 'taken', message: SLUG_REASON_MESSAGES.taken });
          return true;
        }
        throw e;
      } finally { client.release(); }
    }

    // Slug availability check for the console's realtime feedback. Format
    // and reserved-word rules are answered without a DB hit; 'taken' is
    // checked against posters (citext, so case-insensitive like the
    // UNIQUE constraint). The caller's own slug also reports 'taken'
    // (they already own a poster, so creation is impossible anyway).
    if (method === 'GET' && pathname === `${P}/slug-check`) {
      const slug = String((urlObj && urlObj.searchParams.get('slug')) || '').trim().toLowerCase();
      const sv = slugValidation(slug);
      if (!sv.ok) { return sendJson(res, 200, { slug, available: false, reason: sv.reason, message: SLUG_REASON_MESSAGES[sv.reason] }), true; }
      if (RESERVED_SLUGS.has(slug)) { return sendJson(res, 200, { slug, available: false, reason: 'reserved', message: SLUG_REASON_MESSAGES.reserved }), true; }
      const { rows } = await pool.query(`SELECT 1 FROM posters WHERE slug = $1`, [slug]);
      if (rows.length > 0) { return sendJson(res, 200, { slug, available: false, reason: 'taken', message: SLUG_REASON_MESSAGES.taken }), true; }
      return sendJson(res, 200, { slug, available: true }), true;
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
      if (body.icon_url !== undefined) {
        const v = optIconUrl(body.icon_url);
        if (v === undefined) { sendJson(res, 400, { error: 'Invalid icon_url' }); return true; }
        const up = typeof v === 'string' && v.match(UPLOADED_IMAGE_URL_RE);
        if (up) {
          // Uploaded-image icons must reference the caller's own image.
          const img = await pool.query(`SELECT 1 FROM poster_images WHERE id = $1 AND poster_id = $2`, [up[1], poster.id]);
          if (img.rows.length === 0) { sendJson(res, 400, { error: 'Invalid icon_url' }); return true; }
        }
        set('icon_url', v);
      }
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

    // ---- Images ----
    // Upload: raw image bytes as the request body (Content-Type declares
    // the format; the pipeline verifies magic bytes, re-encodes to WebP
    // with metadata stripped, and the result is stored on the persistent
    // volume). Quota is charged on the stored (re-encoded) size.
    if (pathname === `${P}/images` && method === 'POST') {
      if (!requireWritable()) return true;
      const buf = await readRawBody(req, 6 * 1024 * 1024);
      const out = await processImage(buf, { declaredMime: req.headers['content-type'] });
      if (!out.ok) { sendJson(res, 400, { error: out.error }); return true; }
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const q = await client.query(`SELECT * FROM poster_quotas WHERE poster_id = $1 FOR UPDATE`, [poster.id]);
        if (q.rows.length && Number(q.rows[0].storage_bytes_used) + out.meta.size > Number(q.rows[0].storage_bytes_limit)) {
          await client.query('ROLLBACK');
          sendJson(res, 403, { error: 'Storage quota exceeded' });
          return true;
        }
        const ins = await client.query(
          `INSERT INTO poster_images (poster_id, url, bytes, width, height, content_type)
           VALUES ($1, '', $2, $3, $4, 'image/webp') RETURNING *`,
          [poster.id, out.meta.size, out.meta.width, out.meta.height]
        );
        const image = ins.rows[0];
        const file = imageFilePath(poster.id, image.id);
        await fs.promises.mkdir(path.dirname(file), { recursive: true });
        await fs.promises.writeFile(file, out.buffer);
        const url = `${P}/images/${image.id}/file`;
        await client.query(`UPDATE poster_images SET url = $1 WHERE id = $2`, [url, image.id]);
        await client.query(
          `UPDATE poster_quotas SET storage_bytes_used = storage_bytes_used + $1, updated_at = NOW() WHERE poster_id = $2`,
          [out.meta.size, poster.id]
        );
        await client.query('COMMIT');
        await audit(auth.userId, poster.id, 'image.upload', 'image', image.id, {
          bytes: out.meta.size, original_format: out.meta.originalFormat,
        });
        return sendJson(res, 201, {
          image: {
            id: image.id, url, bytes: out.meta.size,
            width: out.meta.width, height: out.meta.height, content_type: 'image/webp',
          },
        }), true;
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      } finally { client.release(); }
    }
    if (pathname === `${P}/me/images` && method === 'GET') {
      if (!requirePoster()) return true;
      const { rows } = await pool.query(
        `SELECT id, url, bytes, width, height, content_type, created_at FROM poster_images
         WHERE poster_id = $1 ORDER BY created_at DESC LIMIT 500`,
        [poster.id]
      );
      return sendJson(res, 200, { images: rows }), true;
    }
    const imgMatch = pathname.match(new RegExp(`^${P}/images/([0-9a-f-]{36})$`));
    if (imgMatch && method === 'DELETE') {
      if (!requirePoster()) return true;
      const { rows } = await pool.query(
        `SELECT * FROM poster_images WHERE id = $1 AND poster_id = $2`,
        [imgMatch[1], poster.id]
      );
      if (rows.length === 0) { sendJson(res, 404, { error: 'Image not found' }); return true; }
      const image = rows[0];
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(`DELETE FROM poster_images WHERE id = $1`, [image.id]);
        await client.query(
          `UPDATE poster_quotas SET storage_bytes_used = GREATEST(0, storage_bytes_used - $1), updated_at = NOW() WHERE poster_id = $2`,
          [image.bytes || 0, poster.id]
        );
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      } finally { client.release(); }
      await fs.promises.unlink(imageFilePath(poster.id, image.id)).catch(() => {});
      await audit(auth.userId, poster.id, 'image.delete', 'image', image.id, null);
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
      if (affiliateUrl === undefined) { sendJson(res, 400, { error: 'Invalid affiliate_url' }); return true; }
      const amazonUrl = optUrl(body.amazon_url); if (amazonUrl === undefined) { sendJson(res, 400, { error: 'Invalid amazon_url' }); return true; }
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
      // Redirect safety at registration: dangerous URLs are refused with a
      // reason code; warn-level URLs are stored with redirect_mode so the
      // public redirect layer can route them through the interstitial page.
      const urlCheck = await checkProductUrls(itemUrl, affiliateUrl);
      if (urlCheck.blocked) {
        sendJson(res, 400, {
          error: 'url_blocked', field: urlCheck.blocked.field,
          reasons: urlCheck.blocked.reasons, threats: urlCheck.blocked.threats,
        });
        return true;
      }
      const amazonCheck = await checkAmazonUrl(amazonUrl);
      if (amazonCheck.blocked) {
        sendJson(res, 400, {
          error: 'url_blocked', field: amazonCheck.blocked.field,
          reasons: amazonCheck.blocked.reasons, threats: amazonCheck.blocked.threats,
        });
        return true;
      }
      try {
        const { rows } = await pool.query(
          `INSERT INTO poster_products (poster_id, product_code, name, price, shop, item_url, affiliate_url, amazon_url, image_url, asin, jan, redirect_mode, redirect_reasons, redirect_checked_at, amazon_redirect_mode, amazon_redirect_reasons, amazon_redirect_checked_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW(), $14, $15, $16) RETURNING *`,
          [poster.id, code, name, price, shop, itemUrl, affiliateUrl, amazonUrl, imageUrl, extractAsin(itemUrl), jan, urlCheck.mode, JSON.stringify(urlCheck.reasons), amazonCheck.mode, JSON.stringify(amazonCheck.reasons), amazonUrl ? new Date().toISOString() : null]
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
      if (body.affiliate_url !== undefined) {
        if (body.affiliate_url === null) set('affiliate_url', null);
        else { const v = optUrl(body.affiliate_url); if (!v) { sendJson(res, 400, { error: 'Invalid affiliate_url' }); return true; } set('affiliate_url', v); }
      }
      if (body.amazon_url !== undefined) { const v = optUrl(body.amazon_url); if (v === undefined) { sendJson(res, 400, { error: 'Invalid amazon_url' }); return true; } set('amazon_url', v); }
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
      if (body.item_url !== undefined || body.affiliate_url !== undefined) {
        const effItem = body.item_url !== undefined ? optUrl(body.item_url) : product.item_url;
        const effAff = body.affiliate_url !== undefined ? optUrl(body.affiliate_url) : product.affiliate_url;
        const urlCheck = await checkProductUrls(effItem, effAff);
        if (urlCheck.blocked) {
          sendJson(res, 400, {
            error: 'url_blocked', field: urlCheck.blocked.field,
            reasons: urlCheck.blocked.reasons, threats: urlCheck.blocked.threats,
          });
          return true;
        }
        set('redirect_mode', urlCheck.mode);
        set('redirect_reasons', JSON.stringify(urlCheck.reasons));
        fields.push('redirect_checked_at = NOW()');
      }
      if (body.amazon_url !== undefined) {
        const effAmazon = optUrl(body.amazon_url);
        const amazonCheck = await checkAmazonUrl(effAmazon);
        if (amazonCheck.blocked) {
          sendJson(res, 400, {
            error: 'url_blocked', field: amazonCheck.blocked.field,
            reasons: amazonCheck.blocked.reasons, threats: amazonCheck.blocked.threats,
          });
          return true;
        }
        set('amazon_redirect_mode', amazonCheck.mode);
        set('amazon_redirect_reasons', JSON.stringify(amazonCheck.reasons));
        fields.push(effAmazon ? 'amazon_redirect_checked_at = NOW()' : 'amazon_redirect_checked_at = NULL');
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
