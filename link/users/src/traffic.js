// Visitor traffic recording for the public poster pages (itemhiroba).
//
// Records two event kinds into the PostgreSQL table `view_events`
// (see db.js for the schema):
//   view  — a public poster page (/<slug>/) was rendered.
//   click — a purchase link was followed. Two paths produce a click:
//           (a) the app-mediated /<slug>/out/<code>[/amazon] route
//               rendered (interstitial page or 302 direct verdict), and
//           (b) a direct-mode buy button on the poster page was pressed,
//               reported by the click beacon embedded in the page
//               (direct links never touch this server, so the /out
//               route cannot see them; the beacon is accepted only for
//               products whose per-link verdict is actually 'direct',
//               so the two paths can never double-count).
//
// The field set mirrors the blog platform's view_events (J-165) so the
// log platform (splunk.parumenn.com, index=go) exposes both under one
// mental model: created_at / slug / path / referrer (+host) /
// user_agent / ip / device / visitor_id / source_class, plus the
// click-only product fields (product_code / product_name / via /
// target_host).
//
// source_class follows the blog's classifyViewSource:
//   internal — operator ranges (TRAFFIC_INTERNAL_IP_PREFIXES, comma
//              separated prefixes or CIDRs), or an explicit ?pv=off /
//              iu_pv_exclude cookie (the operator's own checks; keeps
//              them out of reader aggregation)
//   warp     — Cloudflare WARP egress ranges
//   crawler  — known crawler user agents
//   reader   — everyone else
//
// Retention (same policy as the blog platform): raw IPs are kept for
// 90 days, then rounded (IPv4 /24, IPv6 /64); rows are kept for one
// year in total. The rounding job is separate — this module only
// writes raw events.
//
// Recording is fire-and-forget: callers never await it and every
// failure is swallowed, so a logging problem can never break page
// delivery or an outbound click.

const crypto = require('crypto');

const WARP_CIDR_RANGES = ['2606:54c0::/20', '104.28.0.0/16'];
const CRAWLER_UA_SUBSTRINGS = [
  'meta-webindexer', 'hatchfeed', 'facebookexternalhit', 'googlebot',
  'bingbot', 'duckduckbot', 'yandexbot', 'baiduspider', 'twitterbot',
  'slackbot', 'discordbot', 'whatsapp', 'telegrambot', 'applebot',
  'petalbot', 'semrushbot', 'ahrefsbot', 'mj12bot', 'dotbot', 'gptbot',
  'claudebot', 'ccbot', 'bytespider', 'amazonbot', 'ia_archiver',
  'uptimerobot', 'pingdom', 'gtmetrix', 'lighthouse',
];

const VISITOR_COOKIE = 'iu_vid';
const PV_EXCLUDE_COOKIE = 'iu_pv_exclude';

// --- IP prefix / CIDR matching (ported from the blog platform) ---
function ipToBigInt(ip) {
  const s = String(ip || '').trim().toLowerCase();
  if (s.includes('.')) {
    const parts = s.split('.');
    if (parts.length !== 4) return null;
    let n = 0n;
    for (const p of parts) {
      if (!/^\d{1,3}$/.test(p)) return null;
      const v = Number(p);
      if (v > 255) return null;
      n = (n << 8n) | BigInt(v);
    }
    return n;
  }
  if (!s.includes(':')) return null;
  // IPv6: expand :: and parse hextets.
  let addr = s;
  if (addr.includes('::')) {
    const [head, tail] = addr.split('::');
    const headParts = head ? head.split(':') : [];
    const tailParts = tail ? tail.split(':') : [];
    const missing = 8 - headParts.length - tailParts.length;
    if (missing < 1) return null;
    addr = [...headParts, ...Array(missing).fill('0'), ...tailParts].join(':');
  }
  const parts = addr.split(':');
  if (parts.length !== 8) return null;
  let n = 0n;
  for (const p of parts) {
    if (!/^[0-9a-f]{1,4}$/.test(p)) return null;
    n = (n << 16n) | BigInt(parseInt(p, 16));
  }
  return n;
}

function cidrContains(ip, cidr) {
  const m = String(cidr || '').match(/^(.+)\/(\d+)$/);
  if (!m) return false;
  const addr = ipToBigInt(ip);
  const base = ipToBigInt(m[1]);
  if (addr === null || base === null) return false;
  const bits = String(ip).includes(':') ? 128 : 32;
  if (m[1].includes(':') !== String(ip).includes(':')) return false;
  const prefix = Number(m[2]);
  if (prefix < 0 || prefix > bits) return false;
  if (prefix === 0) return true;
  const shift = BigInt(bits - prefix);
  return (addr >> shift) === (base >> shift);
}

function ipMatchesPrefixEntry(ip, entry) {
  const e = String(entry || '').trim();
  if (!e) return false;
  if (e.includes('/')) return cidrContains(ip, e);
  return String(ip).toLowerCase().startsWith(e.toLowerCase());
}

// --- Field derivations (ported from the blog platform) ---
function validateVisitorId(raw) {
  if (!raw) return null;
  const v = String(raw).trim();
  if (!v || v.length > 64) return null;
  if (!/^[A-Za-z0-9-]+$/.test(v)) return null;
  return v;
}

function deviceTypeOf(ua) {
  const s = (ua ?? '').toLowerCase();
  if (!s) return '';
  if (/ipad|tablet|kindle|silk\/|playbook|nexus 7|nexus 9|nexus 10|sm-t|tab/.test(s)
    || (/android/.test(s) && !/mobile/.test(s))) {
    return 'tablet';
  }
  if (/iphone|ipod|android|mobile|windows phone|blackberry|opera mini|iemobile/.test(s)) {
    return 'mobile';
  }
  return 'desktop';
}

function classifySource(ip, ua, pvOff) {
  if (pvOff) return 'internal';
  if (ip) {
    const prefixes = (process.env.TRAFFIC_INTERNAL_IP_PREFIXES || '')
      .split(',').map((s) => s.trim()).filter(Boolean);
    if (prefixes.some((p) => ipMatchesPrefixEntry(ip, p))) return 'internal';
    if (WARP_CIDR_RANGES.some((c) => cidrContains(ip, c))) return 'warp';
  }
  const low = (ua || '').toLowerCase();
  if (CRAWLER_UA_SUBSTRINGS.some((p) => low.includes(p))) return 'crawler';
  return 'reader';
}

function parseCookies(header) {
  const out = {};
  if (typeof header !== 'string') return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const name = part.slice(0, eq).trim();
    if (!name || out[name] !== undefined) continue;
    try { out[name] = decodeURIComponent(part.slice(eq + 1).trim()); }
    catch { out[name] = part.slice(eq + 1).trim(); }
  }
  return out;
}

function hostOf(url) {
  if (!url) return '';
  try { return new URL(url).hostname.toLowerCase().slice(0, 200); }
  catch { return ''; }
}

// clientIp is injected from platform.js (its F-07 resolver:
// CF-Connecting-IP first, else the LAST X-Forwarded-For hop).
function createTrafficRecorder({ pool, clientIp }) {
  // Snapshot of everything a recorded event needs from the request.
  // Also decides the visitor cookie: an existing valid iu_vid is
  // reused; otherwise a fresh id is generated and the caller must
  // send it back via the Set-Cookie strings in `setCookies`.
  function requestInfo(req, urlObj) {
    const ua = (req.headers && req.headers['user-agent']) || '';
    const ipRaw = clientIp ? clientIp(req) : '';
    const ip = ipRaw && ipRaw !== 'unknown' ? String(ipRaw).slice(0, 64) : null;
    const cookies = parseCookies(req.headers && req.headers.cookie);
    const pvOff = (urlObj && urlObj.searchParams && urlObj.searchParams.get('pv') === 'off')
      || cookies[PV_EXCLUDE_COOKIE] === '1';
    const setCookies = [];
    if (urlObj && urlObj.searchParams && urlObj.searchParams.get('pv') === 'off'
      && cookies[PV_EXCLUDE_COOKIE] !== '1') {
      setCookies.push(`${PV_EXCLUDE_COOKIE}=1; Path=/; Max-Age=${30 * 24 * 60 * 60}; SameSite=Lax; Secure; HttpOnly`);
    }
    let visitorId = validateVisitorId(cookies[VISITOR_COOKIE]);
    if (!visitorId) {
      visitorId = crypto.randomBytes(16).toString('hex');
      setCookies.push(`${VISITOR_COOKIE}=${visitorId}; Path=/; Max-Age=${365 * 24 * 60 * 60}; SameSite=Lax; Secure; HttpOnly`);
    }
    const referrer = typeof (req.headers && req.headers.referer) === 'string'
      ? req.headers.referer.slice(0, 500) : '';
    return {
      ip,
      userAgent: String(ua).slice(0, 500),
      device: deviceTypeOf(ua),
      visitorId,
      referrer,
      referrerHost: hostOf(referrer),
      sourceClass: classifySource(ip, ua, pvOff),
      setCookies,
    };
  }

  function insert(row) {
    // Fire-and-forget: never throws, never rejects.
    try {
      const p = pool.query(
        `INSERT INTO view_events
           (kind, slug, path, product_code, product_name, via, target_host,
            referrer, referrer_host, user_agent, ip, device, visitor_id, source_class)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [row.kind, row.slug, row.path || '', row.productCode || null,
         row.productName || null, row.via || null, row.targetHost || null,
         row.referrer || null, row.referrerHost || '', row.userAgent || null,
         row.ip || null, row.device || '', row.visitorId || null,
         row.sourceClass || null]
      );
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch { /* recording must never break the request path */ }
  }

  function recordView(info, { slug, path }) {
    insert({
      kind: 'view', slug, path,
      referrer: info.referrer, referrerHost: info.referrerHost,
      userAgent: info.userAgent, ip: info.ip, device: info.device,
      visitorId: info.visitorId, sourceClass: info.sourceClass,
    });
  }

  // For /out clicks the product is already known-good (renderOut
  // resolved it); for beacon clicks requireDirect additionally checks
  // the per-link verdict so a beacon can never double-count an
  // interstitial click or invent a product.
  function recordClick(info, { slug, productCode, via, path, requireDirect = false }) {
    (async () => {
      try {
        const { rows } = await pool.query(
          `SELECT pp.name, pp.affiliate_url, pp.amazon_url, pp.item_url,
                  pp.redirect_mode, pp.amazon_redirect_mode
             FROM poster_products pp
             JOIN posters p ON p.id = pp.poster_id
            WHERE p.slug = $1 AND pp.product_code = $2
              AND pp.status = 'active' AND p.status = 'active'`,
          [slug, String(productCode).toUpperCase()]
        );
        if (rows.length === 0) return;
        const pr = rows[0];
        const isAmazon = via === 'amazon';
        const mode = isAmazon
          ? (pr.amazon_redirect_mode || 'interstitial')
          : (pr.redirect_mode || 'interstitial');
        if (mode === 'blocked') return;
        if (requireDirect && mode !== 'direct') return;
        const target = isAmazon ? pr.amazon_url : (pr.affiliate_url || pr.item_url);
        insert({
          kind: 'click', slug, path,
          productCode: String(productCode).toUpperCase(),
          productName: pr.name || null,
          via: isAmazon ? 'amazon' : 'affiliate',
          targetHost: hostOf(target),
          referrer: info.referrer, referrerHost: info.referrerHost,
          userAgent: info.userAgent, ip: info.ip, device: info.device,
          visitorId: info.visitorId, sourceClass: info.sourceClass,
        });
      } catch { /* recording must never break the request path */ }
    })();
  }

  return { requestInfo, recordView, recordClick };
}

module.exports = { createTrafficRecorder };
