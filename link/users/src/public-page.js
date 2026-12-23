// Public poster pages (Phase 2) — server-side rendered from the platform
// API's data model. Security rules for this module:
// - Every user-controlled value is HTML-escaped before it reaches the page.
//   There is no client-side rendering of user data at all (the page's
//   scripts only wire the report form — copying server-generated UUIDs
//   from data attributes into form fields — the post ⋮ menus (open/close
//   only; their report item reuses the same report wiring), the deck's
//   one-time intro wiggle (transforms and static chip labels only), the
//   like/follow toggles,
//   which read server-generated product codes from data attributes and
//   talk to the existing item-users APIs, the swipe deck, which only
//   rearranges server-rendered cards and forwards its like action to the
//   same data-like buttons, the post permalink/copy helpers, which
//   read server-generated post keys from data attributes, the live
//   search, which clones server-rendered product cards out of a hidden
//   store and puts the typed query into its heading via textContent,
//   and the account bar / login modal ported from the tenant SPA,
//   whose markup is static string literals and which shows the account
//   email via textContent and form values via .value).
// - URLs are allow-listed to http(s) or same-origin absolute paths.
// - The nine migrated tenants are indexable with their SPA-era head
//   meta; new posters' pages are noindex while the platform is in
//   staged rollout. All outbound/affiliate links carry
//   rel="nofollow ugc sponsored".
// Visibility rules: only posters with status='active', posts that are
// published (or scheduled whose publish_at has passed), and products with
// status='active' and redirect_mode<>'blocked' are rendered.
'use strict';

const REL = 'nofollow ugc sponsored noopener';

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

// Escape, then turn newlines into <br> (order matters: escape first).
function escMultiline(s) {
  return esc(s).replace(/\r\n|\r|\n/g, '<br>');
}

function safeUrl(u) {
  if (typeof u !== 'string' || !u) return null;
  if (u.startsWith('/') && !u.startsWith('//')) return u;
  try {
    const parsed = new URL(u);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return u;
  } catch { /* fall through */ }
  return null;
}

// Slugs may contain Japanese characters; percent-encode when a slug is
// placed into a URL (identity for the existing ASCII tenant slugs).
function slugPath(slug) {
  return encodeURIComponent(String(slug ?? ''));
}

// Purchase button label for the primary link: name the shop when it can
// be told from the stored shop text or the affiliate URL's domain, so
// visitors see "楽天で見る" / "Amazonで見る" instead of a generic label.
function buyLabel(pr) {
  const hay = `${(pr && pr.shop) || ''} ${(pr && pr.affiliate_url) || ''}`;
  if (/楽天|rakuten|r10\.to/i.test(hay)) return '楽天で見る';
  if (/amazon|amzn\./i.test(hay)) return 'Amazonで見る';
  if (/yahoo|ヤフー/i.test(hay)) return 'Yahoo!ショッピングで見る';
  return '購入先を見る';
}

function formatPrice(price) {
  if (price === null || price === undefined) return '';
  const n = Number(price);
  if (!Number.isFinite(n)) return '';
  return `¥${n.toLocaleString('ja-JP')}`;
}

function formatDate(d) {
  if (!d) return '';
  const dt = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toISOString().slice(0, 10);
}

// The nine migrated tenants keep the identity they had on the tenant
// SPA: their theme colours (the SPA template's :root variables), page
// title, meta description and theme-color, all extracted from each
// tenant's SPA index.html. Slugs not listed here (new self-registered
// posters) use the platform default palette and stay noindex.
const TENANT_META = {
  kokonyasu: {
    theme: { bg: '#FAF9F6', ink: '#57534A', accent: '#8A8172', pink: '#E5638C', line: '#E7E2D9' },
    themeColor: '#FAF9F6',
    ogTitle: 'ここにゃす｜アイテム検索はこちら',
    description: 'ここにゃす（Instagram @coco.nyas）のアイテム検索ページ。在宅ワーク環境のアイテム（おしゃれで便利なデスク周り・家電・おうちカフェ）を商品IDで検索できます。気になる商品を♡すると、値下がりしたときに通知でお知らせします。',
  },
  mugi: {
    theme: { bg: '#FFF9F7', ink: '#6B4A52', accent: '#BC6A86', pink: '#E5638C', line: '#F0DDE1' },
    themeColor: '#FFF9F7',
    ogTitle: 'むぎ｜アイテム検索はこちら',
    description: 'むぎ（Instagram @mugi.outi）のアイテム検索ページ。毎日の暮らしをちょっと楽にする、主婦目線の生活アイテムを商品IDで検索できます。気になる商品を♡すると、値下がりしたときに通知でお知らせします。',
  },
  soruto: {
    theme: { bg: '#FFFAF3', ink: '#6B4226', accent: '#C96A28', pink: '#E5638C', line: '#F3E2D0' },
    themeColor: '#FFFAF3',
    ogTitle: 'そると｜アイテム検索はこちら',
    description: 'そると（Instagram @soruto.dog）のアイテム検索ページ。犬との暮らしのアイテム（お散歩・ケア・いっしょの時間を楽しくする商品）を商品IDで検索できます。気になる商品を♡すると、値下がりしたときに通知でお知らせします。',
  },
  tsuku: {
    theme: { bg: '#FFF7FA', ink: '#6E3A4E', accent: '#CE5F88', pink: '#E5638C', line: '#F6DCE6' },
    themeColor: '#FFF7FA',
    ogTitle: 'つく｜アイテム検索はこちら',
    description: 'つく（Instagram @yuki.pink_919）のアイテム検索ページ。ピンクだけのアイテム（持っているだけで気分が上がるピンク小物）を商品IDで検索できます。気になる商品を♡すると、値下がりしたときに通知でお知らせします。',
  },
  otel: {
    theme: { bg: '#FDFDFD', ink: '#2B2B2B', accent: '#3A3A3A', pink: '#E5638C', line: '#E5E5E5' },
    themeColor: '#FDFDFD',
    ogTitle: 'otel｜アイテム検索はこちら',
    description: 'お～てる（Instagram @otel.666）のアイテム検索ページ。ホテルライクな暮らし（家をホテルみたいに整えるアイテムだけ）を商品IDで検索できます。気になる商品を♡すると、値下がりしたときに通知でお知らせします。',
  },
  crache: {
    theme: { bg: '#FDFDFD', ink: '#2B2B2B', accent: '#3A3A3A', pink: '#E5638C', line: '#E5E5E5' },
    themeColor: '#FDFDFD',
    ogTitle: 'crache｜アイテム検索はこちら',
    description: 'ほーむどあ（Instagram @crache_777）のアイテム検索ページ。おうちキャンプ・アウトドア（家にいながらキャンプ気分を味わえるギアだけ）を商品IDで検索できます。気になる商品を♡すると、値下がりしたときに通知でお知らせします。',
  },
  romu: {
    theme: { bg: '#FDFDFD', ink: '#2B2B2B', accent: '#3A3A3A', pink: '#E5638C', line: '#E5E5E5' },
    themeColor: '#FDFDFD',
    ogTitle: 'romu｜アイテム検索はこちら',
    description: 'ろむ（Instagram @romu.8888）のアイテム検索ページ。緑のある暮らし（お家に緑を取り入れる、やすらぎのアイテムだけ）を商品IDで検索できます。気になる商品を♡すると、値下がりしたときに通知でお知らせします。',
  },
  siromiya: {
    theme: { bg: '#FDFDFD', ink: '#2B2B2B', accent: '#3A3A3A', pink: '#E5638C', line: '#E5E5E5' },
    themeColor: '#FDFDFD',
    ogTitle: 'siromiya｜アイテム検索はこちら',
    description: 'しろみや（Instagram @siromiya_555）のアイテム検索ページ。おしゃれライト（暗い部屋でこそ映える、光るアイテムだけ）を商品IDで検索できます。気になる商品を♡すると、値下がりしたときに通知でお知らせします。',
  },
  nemu: {
    theme: { bg: '#FDFDFD', ink: '#2B2B2B', accent: '#3A3A3A', pink: '#E5638C', line: '#E5E5E5' },
    themeColor: '#FDFDFD',
    ogTitle: 'ねむ｜アイテム検索はこちら',
    description: '白に生きる（Instagram @soruto_0011）のアイテム検索ページ。白だけのアイテム（ホワイトで統一する、静かで清潔感のある暮らしの商品）を商品IDで検索できます。気になる商品を♡すると、値下がりしたときに通知でお知らせします。',
  },
  // Fleet tenants onboarded after the migration (2026-12-11): established
  // operator-run pages, made indexable like the nine above. Their theme
  // is the platform default palette, identical to the no-meta rendering,
  // so the head meta is the only visible change.
  yoi: {
    theme: { bg: '#FFF9F2', ink: '#3D2C29', accent: '#E8836B', pink: '#C4572E', line: '#F0E0D2' },
    themeColor: '#FFF9F2',
    ogTitle: 'よい｜アイテム検索はこちら',
    description: 'よい（Instagram @kotoko.999）のアイテム検索ページ。晩酌のある暮らしを格上げするグラス・酒器・器などのアイテムを商品IDで検索できます。気になる商品を♡すると、値下がりしたときに通知でお知らせします。',
  },
  yusakura: {
    theme: { bg: '#FFF9F2', ink: '#3D2C29', accent: '#E8836B', pink: '#C4572E', line: '#F0E0D2' },
    themeColor: '#FFF9F2',
    ogTitle: 'ゆさくら｜アイテム検索はこちら',
    description: 'ゆさくら（Instagram @yusakura.101010）のアイテム検索ページ。アートのある暮らしを彩る絵画・ポスター・額装・オブジェなどのアイテムを商品IDで検索できます。気になる商品を♡すると、値下がりしたときに通知でお知らせします。',
  },
  nico: {
    theme: { bg: '#FFF9F2', ink: '#3D2C29', accent: '#E8836B', pink: '#C4572E', line: '#F0E0D2' },
    themeColor: '#FFF9F2',
    ogTitle: 'にこ｜アイテム検索はこちら',
    description: 'にこ（Instagram @nicospace.111111）のアイテム検索ページ。腕時計を美しく飾り、大切に保管するための時計ケースやウォッチワインダーなどのアイテムを商品IDで検索できます。気になる商品を♡すると、値下がりしたときに通知でお知らせします。',
  },
  biyori: {
    theme: { bg: '#FFF9F2', ink: '#3D2C29', accent: '#E8836B', pink: '#C4572E', line: '#F0E0D2' },
    themeColor: '#FFF9F2',
    ogTitle: 'びより｜アイテム検索はこちら',
    description: 'びより（Instagram @takespace.121212）のアイテム検索ページ。コーヒーのある暮らしを上質にする豆・器具・カップなどのアイテムを商品IDで検索できます。気になる商品を♡すると、値下がりしたときに通知でお知らせします。',
  },
};

const PAGE_CSS = `
  :root { color-scheme: light; --bg: #FFF9F2; --ink: #3D2C29; --accent: #E8836B; --pink: #C4572E; --line: #F0E0D2; --line2: #E5CDBD; --soft: #F6EDE4; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Hiragino Maru Gothic ProN", "Hiragino Sans", "Noto Sans JP", sans-serif; background: var(--bg); color: var(--ink); }
  .wrap { max-width: 760px; margin: 0 auto; padding: 20px 16px 48px; }
  .brand { margin-bottom: 14px; }
  .brand a { color: inherit; text-decoration: none; display: inline-block; }
  .brand img { height: 26px; width: auto; max-width: 100%; display: block; }
  .profile { text-align: center; padding: 18px 0 6px; }
  .profile img.icon { width: 88px; height: 88px; border-radius: 50%; object-fit: cover; background: var(--soft); }
  .profile h1 { font-size: 24px; margin: 12px 0 6px; }
  .profile .bio { font-size: 14px; line-height: 1.7; opacity: .85; }
  .sns { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; margin-top: 10px; }
  .sns a { font-size: 12px; border: 1px solid var(--line2); border-radius: 999px; padding: 5px 12px; color: inherit; text-decoration: none; background: #fff; }
  article.post { background: #fff; border: 1px solid var(--line); border-radius: 16px; padding: 18px; margin-top: 22px; position: relative; }
  article.post h2 { font-size: 18px; margin: 0 0 4px; padding-right: 40px; }
  .postmenu { position: absolute; top: 10px; right: 10px; z-index: 6; }
  .postmenu-btn { width: 40px; height: 40px; border-radius: 50%; border: none; background: none; color: inherit; font-size: 20px; line-height: 1; cursor: pointer; opacity: .6; }
  .postmenu-btn:hover { background: var(--soft); opacity: 1; }
  .postmenu-list { position: absolute; top: 44px; right: 0; background: #fff; border: 1px solid var(--line2); border-radius: 12px; box-shadow: 0 12px 28px rgba(61, 44, 41, .18); min-width: 176px; padding: 6px; }
  .postmenu-list[hidden] { display: none; }
  .postmenu-item { display: block; width: 100%; text-align: left; background: none; border: none; font: inherit; font-size: 13.5px; padding: 11px 12px; border-radius: 8px; cursor: pointer; color: inherit; white-space: nowrap; }
  .postmenu-item:hover { background: var(--soft); }
  .page-report { text-align: center; margin-top: 30px; }
  article.post .date { font-size: 12px; opacity: .6; margin-bottom: 10px; }
  article.post .body { font-size: 14px; line-height: 1.8; margin: 10px 0; }
  .slides { display: flex; gap: 8px; overflow-x: auto; scroll-snap-type: x mandatory; padding-bottom: 6px; }
  .slides img { width: 100%; aspect-ratio: 4/5; object-fit: cover; border-radius: 12px; scroll-snap-align: start; background: var(--soft); display: block; }
  .products { margin-top: 12px; border-top: 1px dashed var(--line); }
  .product { display: flex; gap: 12px; align-items: center; padding: 12px 0; border-bottom: 1px dashed var(--line); }
  .product:last-child { border-bottom: none; }
  .product img { width: 64px; height: 64px; object-fit: cover; border-radius: 10px; background: var(--soft); flex: 0 0 auto; }
  .product .info { flex: 1; min-width: 0; }
  .product .name { font-size: 14px; font-weight: 700; line-height: 1.5; }
  .product .meta { font-size: 12px; opacity: .7; margin-top: 2px; }
  .buy { display: inline-block; background: var(--accent); color: #fff !important; text-decoration: none; font-size: 13px; font-weight: 700; border-radius: 999px; padding: 9px 16px; white-space: nowrap; }
  .buys { display: flex; flex-direction: column; gap: 6px; align-items: stretch; flex: 0 0 166px; width: 166px; }
  .buys .buy { width: 100%; box-sizing: border-box; min-height: 44px; display: flex; align-items: center; justify-content: center; text-align: center; padding: 8px 6px; font-size: 12.5px; }
  .buy.amazon { background: #DE8A16; }
  .report-link { font-size: 11.5px; opacity: .55; background: none; border: none; cursor: pointer; padding: 7px 4px; color: inherit; text-decoration: underline; }
  .empty { text-align: center; opacity: .6; font-size: 14px; padding: 30px 0; }
  footer { margin-top: 36px; font-size: 12px; text-align: center; opacity: .75; line-height: 2; }
  footer a { color: inherit; }
  #reportBox { background: #fff; border: 1px solid var(--line); border-radius: 16px; padding: 18px; margin-top: 22px; display: none; }
  #reportBox h3 { margin: 0 0 8px; font-size: 15px; }
  #reportBox textarea { width: 100%; min-height: 84px; border: 1px solid var(--line2); border-radius: 10px; padding: 10px; font: inherit; font-size: 14px; }
  #reportBox .send { margin-top: 10px; background: var(--ink); color: #fff; border: none; border-radius: 999px; padding: 10px 20px; font-size: 13px; font-weight: 700; cursor: pointer; }
  #reportMsg { font-size: 13px; margin-top: 8px; }
  .out-card { background: #fff; border: 1px solid var(--line); border-radius: 16px; padding: 24px 18px; margin-top: 26px; text-align: center; }
  .out-card .dest { font-size: 18px; font-weight: 700; word-break: break-all; margin: 10px 0; }
  .badge { display: inline-block; background: var(--ink); color: #fff; font-size: 11px; font-weight: 700; border-radius: 6px; padding: 2px 7px; vertical-align: 2px; }
  .likebtn { background: none; border: none; color: #B4A89C; font-size: 22px; line-height: 1; min-width: 44px; height: 44px; padding: 0 8px; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; border-radius: 999px; white-space: nowrap; flex: 0 0 auto; }
  .likebtn .cnt { font-size: 11.5px; margin-left: 2px; }
  .likebtn.on { background: #FDEDF3; color: var(--pink); }
  .product .namerow { display: flex; align-items: flex-start; gap: 6px; }
  .product .namerow .name { flex: 1; min-width: 0; }
  .product .namerow .likebtn { margin-top: -11px; margin-right: -6px; }
  .search { background: #fff; border: 1px solid var(--line); border-radius: 16px; padding: 18px; margin-top: 22px; }
  .search-title { font-weight: 700; font-size: 16px; margin-bottom: 12px; }
  .search-row { display: flex; gap: 8px; }
  .search-row input { flex: 1; min-width: 0; border: 1px solid var(--line2); border-radius: 10px; padding: 11px 12px; font: inherit; font-size: 15px; }
  .search-btn { background: var(--accent); color: #fff; border: none; border-radius: 999px; padding: 10px 20px; font-size: 14px; font-weight: 700; cursor: pointer; white-space: nowrap; }
  .search .hint { font-size: 12px; opacity: .65; margin-top: 8px; }
  h2.section { font-size: 17px; margin: 30px 0 4px; }
  .followwrap { text-align: center; margin-top: 14px; }
  .abtn { background: #fff; border: 1px solid var(--line2); color: inherit; font-size: 13px; font-weight: 700; border-radius: 999px; padding: 9px 18px; cursor: pointer; min-height: 42px; display: inline-flex; align-items: center; justify-content: center; }
  .acctbar .abtn { min-height: 38px; }
  .abtn.on { background: var(--accent); border-color: var(--accent); color: #fff; }
  .banner { background: #FFF4E5; border: 1px solid #F0D9AE; border-radius: 12px; padding: 12px 14px; font-size: 13px; line-height: 1.6; margin-top: 16px; text-align: center; }
  .deck-open { margin-top: 12px; background: var(--ink); color: #fff; border: none; border-radius: 999px; padding: 10px 20px; font-size: 13px; font-weight: 700; cursor: pointer; }
  .post-tools { margin-top: 10px; display: flex; gap: 10px; align-items: center; flex-wrap: wrap; font-size: 12px; }
  .post-tools a { color: inherit; }
  .copy-link { background: #fff; border: 1px solid var(--line2); border-radius: 999px; padding: 9px 14px; font-size: 12px; cursor: pointer; color: inherit; font-family: inherit; }
  .deck-overlay { position: fixed; inset: 0; background: rgba(61, 44, 41, .55); z-index: 60; overflow-y: auto; -webkit-overflow-scrolling: touch; padding: 18px 10px 44px; }
  .deck-overlay[hidden] { display: none; }
  .deck-panel { position: relative; max-width: 560px; margin: 0 auto; background: var(--bg); border-radius: 18px; padding: 18px 14px 22px; box-shadow: 0 18px 44px rgba(61, 44, 41, .35); }
  .deck-close { position: absolute; top: 8px; right: 8px; z-index: 5; width: 38px; height: 38px; border-radius: 50%; border: 1px solid var(--line2); background: #fff; color: inherit; font-size: 19px; line-height: 1; cursor: pointer; }
  .deck-theme { font-size: 17px; font-weight: 700; padding-right: 44px; min-height: 24px; }
  .deckwrap { position: relative; margin-top: 4px; }
  .deck { position: relative; aspect-ratio: 4/5; touch-action: pan-y; user-select: none; -webkit-user-select: none; margin-top: 12px; }
  .dcard { position: absolute; inset: 0; border-radius: 14px; overflow: hidden; background: #fff; box-shadow: 0 10px 28px rgba(61, 44, 41, .18); will-change: transform; }
  .dcard[hidden] { display: none; }
  .dcard img { width: 100%; height: 100%; object-fit: cover; display: block; pointer-events: none; }
  .dcard.behind { transform: translateY(-10px) scale(.965); z-index: 0; }
  .dcard.front { z-index: 1; animation: deckCardIn .38s ease; }
  @keyframes deckCardIn { from { transform: translateY(-10px) scale(.965); } to { transform: translateY(0) scale(1); } }
  @keyframes deckFadeUp { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
  .dividercard { display: flex; flex-direction: column; height: 100%; }
  .dividercard img { flex: 1; min-height: 0; }
  .dividercap { padding: 12px 14px; font-weight: 700; font-size: 15px; background: #fff; }
  .dividercap .sub { font-size: 12px; font-weight: 400; opacity: .75; margin-top: 2px; }
  .endcard { display: flex; flex-direction: column; gap: 12px; align-items: center; justify-content: center; padding: 24px; text-align: center; font-size: 15px; line-height: 1.6; }
  .swipehint { position: absolute; top: 44px; z-index: 3; pointer-events: none; opacity: 0; font-weight: 800; font-size: 21px; letter-spacing: .02em; padding: 13px 22px; border-radius: 999px; color: #fff; border: 3px solid #fff; text-shadow: 0 1px 3px rgba(61, 44, 41, .4); box-shadow: 0 10px 26px rgba(61, 44, 41, .45); will-change: opacity, transform; }
  .swipehint.like { left: 14px; background: var(--pink); transform: rotate(-8deg) scale(.85); }
  .swipehint.next { right: 14px; background: var(--ink); transform: rotate(8deg) scale(.85); }
  .deckintro { position: absolute; left: 12px; right: 12px; bottom: 14px; z-index: 4; display: flex; justify-content: space-between; pointer-events: none; opacity: 0; transition: opacity .3s ease; }
  .deckintro.show { opacity: 1; }
  .deckintro.nextonly .di-like { display: none; }
  .di-chip { background: rgba(255, 255, 255, .94); color: var(--ink); font-size: 13.5px; font-weight: 800; padding: 9px 15px; border-radius: 999px; box-shadow: 0 8px 20px rgba(61, 44, 41, .3); transition: background .25s ease, color .25s ease, transform .25s ease; }
  .di-chip.hot-like { background: var(--pink); color: #fff; transform: scale(1.07); }
  .di-chip.hot-next { background: var(--ink); color: #fff; transform: scale(1.07); }
  .deckmeta { display: flex; justify-content: space-between; align-items: center; margin: 10px 4px 0; font-size: 13px; font-weight: 700; opacity: .95; }
  .deckactions { display: flex; gap: 10px; margin-top: 14px; }
  .deckactions .abtn { flex: 1; display: flex; align-items: center; justify-content: center; min-height: 56px; text-align: center; padding: 14px 12px; font-size: 17px; font-weight: 800; border-width: 2px; text-shadow: 0 1px 2px rgba(61, 44, 41, .25); box-shadow: 0 8px 20px rgba(61, 44, 41, .22); }
  .deckactions .deck-like-next { background: var(--pink); border-color: var(--pink); color: #fff; }
  .deckactions .deck-like-next.liked { background: #fff; border-color: var(--pink); color: var(--pink); text-shadow: none; box-shadow: 0 4px 12px rgba(61, 44, 41, .14); }
  .deckactions #deckNextBtn { background: var(--ink); border-color: var(--ink); color: #fff; }
  .curprod { margin-top: 14px; }
  .curprod .deck-prod > * { animation: deckFadeUp .38s ease; }
  .acctbar { display: flex; gap: 8px; align-items: center; justify-content: flex-end; margin: 2px 0 10px; flex-wrap: wrap; }
  .acctbar .who { font-size: 12px; opacity: .8; margin-right: auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 46%; }
  .acctbar a.abtn { text-decoration: none; color: inherit; display: inline-block; }
  .abtn.solid { background: var(--accent); border-color: var(--accent); color: #fff; }
  .prompt { background: #FDEDF3; border: 1px solid #F3C3D4; border-radius: 12px; padding: 12px 14px; font-size: 13px; line-height: 1.6; margin-top: 16px; display: flex; gap: 10px; align-items: center; }
  .prompt .grow { flex: 1; }
  .prompt[hidden] { display: none; }
  .soldout { display: inline-block; background: #C0392B; color: #fff; font-weight: 700; font-size: 11px; padding: 2px 8px; border-radius: 999px; margin-left: 6px; vertical-align: 2px; }
  .buy.soldoutbtn { background: #B9B0A2; text-align: center; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3px; margin-top: 10px; }
  .grid a { display: block; aspect-ratio: 4/5; overflow: hidden; border-radius: 6px; background: var(--soft); }
  .grid img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .slides figure { margin: 0; flex: 0 0 auto; width: 240px; scroll-snap-align: start; }
  .slideprod { display: flex; gap: 6px; align-items: center; margin-top: 6px; font-size: 12px; color: inherit; text-decoration: none; }
  .slideprod-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ighandle { font-size: 15px; font-weight: 700; margin-top: 4px; }
  .ighandle a { color: inherit; text-decoration: none; }
  .ighandle a:hover { text-decoration: underline; }
  .modal-bg { position: fixed; inset: 0; background: rgba(60, 50, 40, .45); display: none; align-items: flex-end; justify-content: center; z-index: 80; }
  .modal-bg.open { display: flex; }
  .modal { background: #fff; width: 100%; max-width: 480px; border-radius: 18px 18px 0 0; padding: 22px 18px 30px; max-height: 88vh; overflow-y: auto; -webkit-overflow-scrolling: touch; }
  .modal h3 { font-size: 17px; margin: 0 0 8px; }
  .modal p { font-size: 13px; line-height: 1.6; opacity: .85; }
  .modal input { width: 100%; box-sizing: border-box; padding: 13px 14px; font-size: 16px; border: 1px solid var(--line2); border-radius: 12px; outline: none; margin-top: 12px; font-family: inherit; }
  .modal .abtn { width: 100%; text-align: center; margin-top: 12px; padding: 13px; font-size: 15px; box-sizing: border-box; }
  .modal .msg { font-size: 13px; margin-top: 10px; min-height: 18px; }
  .modal .x { float: right; border: none; background: none; font-size: 20px; cursor: pointer; color: inherit; padding: 6px 10px; margin: -6px -10px 0 0; }
  .modal .lm-links { margin-top: 14px; display: flex; flex-direction: column; gap: 9px; font-size: 13px; }
  .modal .lm-links a { color: inherit; font-weight: 700; }
  .modal .lm-note { margin-top: 14px; font-size: 11px; opacity: .65; }
  #liveResults .products { border-top: none; margin-top: 4px; }
  .acctbar a.abtn.navlink { border: none; background: none; padding: 9px 5px; font-weight: 400; text-decoration: underline; text-underline-offset: 3px; }
  .lk-other { display: flex; gap: 8px; align-items: center; padding: 10px 0; border-bottom: 1px dashed var(--line); font-size: 13px; }
  .lk-other .grow { flex: 1; min-width: 0; }
  .lk-prompt { background: #FDEDF3; border: 1px solid #F3C3D4; border-radius: 12px; padding: 12px 14px; font-size: 13px; line-height: 1.6; margin-top: 14px; display: flex; gap: 10px; align-items: center; }
  .lk-prompt .grow { flex: 1; }
  @media (max-width: 767px) { .slides { scroll-snap-type: none; } }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; border-radius: 6px; }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { transition: none !important; animation: none !important; scroll-behavior: auto !important; }
  }
  @media (max-width: 560px) {
    .product { flex-wrap: wrap; }
    .buys { order: 3; flex: 1 1 100%; width: auto; flex-direction: row; margin-top: 4px; }
    .buys .buy { flex: 1 1 0; width: auto; }
  }
`;

function pageShell({ title, bodyHtml, headExtra = '', theme = null, noindex = true }) {
  const themeStyle = theme
    ? `<style>:root { --bg: ${theme.bg}; --ink: ${theme.ink}; --accent: ${theme.accent}; --pink: ${theme.pink}; --line: ${theme.line}; --line2: ${theme.line}; --soft: ${theme.line}; }</style>`
    : '';
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${noindex ? '' : '<meta name="google-adsense-account" content="ca-pub-8961158026153736">\n<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-8961158026153736" crossorigin="anonymous"></script>\n'}
${noindex ? '<meta name="robots" content="noindex, nofollow">\n' : ''}<title>${esc(title)}</title>
${headExtra}<script async src="https://www.googletagmanager.com/gtag/js?id=G-M28LEYF08C"></script>
<script>window.dataLayer = window.dataLayer || [];function gtag(){dataLayer.push(arguments);}gtag('js', new Date());gtag('config', 'G-M28LEYF08C');</script>
<style>${PAGE_CSS}</style>
${themeStyle}
</head>
<body>
<div class="wrap">
<div class="brand"><a href="https://go.parumenn.com/"><img src="/logo.png?v=2" alt="テーマ on アイテム"></a></div>
${bodyHtml}
<footer>
リンク先は投稿者が登録した販売ページです。<br>
価格は投稿時点のものです。最新価格はリンク先でご確認ください。<br>
商品リンクにはアフィリエイトリンクが含まれます。<br>
<a href="/poster-terms.html">投稿者利用規約</a>　<a href="/takedown.html">削除申立てについて</a><br>
<a href="/terms.html">利用規約</a>　<a href="/privacy.html">プライバシーポリシー</a><br>
<a href="https://parumenn.com/contact.html">お問い合わせ</a>　<a href="https://parumenn.com/about.html">運営者情報</a>
</footer>
</div>
</body>
</html>`;
}

// Click beacon for direct-mode purchase buttons (data-tc / data-tv).
// Direct links bypass /<slug>/out entirely, so the press is reported
// to the platform beacon endpoint instead; the server records it as a
// click event (see traffic.js). Interstitial buttons carry no data-tc
// — the /out route records those itself, so nothing double-counts.
function clickBeaconScript(slug) {
  const url = `/api/v1/platform/pub/${slugPath(slug)}/beacon`;
  return `<script>
(function () {
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[data-tc]') : null;
    if (!a) return;
    try {
      var payload = JSON.stringify({ product_code: a.getAttribute('data-tc'), via: a.getAttribute('data-tv') || 'affiliate' });
      // fetch (not sendBeacon): the API requires the x-item-client
      // header on mutating requests, which sendBeacon cannot set.
      if (window.fetch) {
        fetch('${url}', { method: 'POST', body: payload, headers: { 'Content-Type': 'application/json', 'x-item-client': '1' }, keepalive: true }).catch(function () {});
      }
    } catch (err) {}
  });
})();
</script>`;
}

function createPublicPages({ pool }) {
  async function loadActivePoster(slug) {
    const { rows } = await pool.query(
      `SELECT * FROM posters WHERE slug = $1 AND status = 'active'`,
      [slug]
    );
    return rows[0] || null;
  }

  async function renderPoster(slug, opts = {}) {
    const poster = await loadActivePoster(slug);
    if (!poster) return null;

    // Like counts come from the item-users likes table (same DB), keyed by
    // tenant slug + product_code — the same keys the tenant SPA used, so
    // counts and like state carry over the display switch unchanged.
    const likeCounts = {};
    try {
      const { rows } = await pool.query(
        `SELECT product_id, COUNT(*)::int AS c FROM likes WHERE tenant = $1 GROUP BY product_id`,
        [slug]
      );
      for (const r of rows) likeCounts[r.product_id] = r.c;
    } catch { /* counts are decorative; never block rendering on them */ }

    // Stock state from the item-users price_watches table (same source
    // as GET /api/v1/stock-status, keyed by tenant + product_code). A
    // product is "sold out" only on the batch's definitive signal
    // (in_stock === false), exactly like the tenant SPA.
    const stockByCode = {};
    try {
      const { rows } = await pool.query(
        `SELECT product_id, in_stock FROM price_watches WHERE tenant = $1`,
        [slug]
      );
      for (const r of rows) stockByCode[r.product_id] = r;
    } catch { /* stock badges are an enhancement; never block rendering */ }

    // Legacy product-ID aliases (migration-era IDs, e.g. siromiya's slug
    // IDs). Used by search below and rendered as anchor targets on the
    // product card so old "#prod-<oldId>" links keep working.
    const aliasesByProduct = {};
    try {
      const { rows } = await pool.query(
        `SELECT product_id, alias FROM poster_product_aliases WHERE poster_id = $1`,
        [poster.id]
      );
      for (const r of rows) {
        if (!aliasesByProduct[r.product_id]) aliasesByProduct[r.product_id] = [];
        aliasesByProduct[r.product_id].push(String(r.alias));
      }
    } catch { /* aliases are an enhancement; never block rendering on them */ }

    // All visible products of this poster by DB id — the swipe deck looks
    // up each slide's linked product here (slides reference products by
    // id, the post product list is ordered separately).
    const productsById = {};
    {
      const { rows } = await pool.query(
        `SELECT * FROM poster_products
         WHERE poster_id = $1 AND status = 'active' AND redirect_mode <> 'blocked'`,
        [poster.id]
      );
      for (const pr of rows) productsById[pr.id] = pr;
    }

    const productCard = (pr) => {
      const img = safeUrl(pr.image_url);
      const buyHref = pr.redirect_mode === 'direct'
        ? safeUrl(pr.affiliate_url || pr.item_url)
        : `/${slugPath(poster.slug)}/out/${esc(pr.product_code)}`;
      const buyAttrs = pr.redirect_mode === 'direct'
        ? ` target="_blank" rel="${REL}" data-tc="${esc(pr.product_code)}" data-tv="affiliate"`
        : '';
      const meta = [pr.shop, formatPrice(pr.price)].filter(Boolean).map(esc).join('　');
      // Second purchase link (amazon_url): same rules as the primary
      // link — rel/target for direct, interstitial page otherwise — but
      // governed by its own per-link verdict (amazon_redirect_mode).
      const soldOut = !!(stockByCode[pr.product_code] && stockByCode[pr.product_code].in_stock === false);
      const buttons = [];
      if (soldOut) buttons.push('<span class="buy soldoutbtn">販売終了</span>');
      else if (buyHref) buttons.push(`<a class="buy" href="${esc(buyHref)}"${buyAttrs}>${buyLabel(pr)}</a>`);
      // Skip the Amazon button when the primary link is already an
      // Amazon link (or the exact same URL): two identical buttons
      // side by side read as a rendering bug to visitors.
      const affIsAmazon = /amazon\.co\.jp|amzn\.to|amzn\.asia/i.test(pr.affiliate_url || '');
      const sameUrl = !!pr.amazon_url && safeUrl(pr.amazon_url) === safeUrl(pr.affiliate_url);
      if (pr.amazon_url && !affIsAmazon && !sameUrl && pr.amazon_redirect_mode !== 'blocked') {
        const aHref = pr.amazon_redirect_mode === 'direct'
          ? safeUrl(pr.amazon_url)
          : `/${slugPath(poster.slug)}/out/${esc(pr.product_code)}/amazon`;
        const aAttrs = pr.amazon_redirect_mode === 'direct'
          ? ` target="_blank" rel="${REL}" data-tc="${esc(pr.product_code)}" data-tv="amazon"`
          : '';
        if (aHref) buttons.push(`<a class="buy amazon" href="${esc(aHref)}"${aAttrs}>Amazonで見る</a>`);
      }
      const cnt = likeCounts[pr.product_code] || 0;
      const likeBtn = `<button type="button" class="likebtn" data-like="${esc(pr.product_code)}" aria-label="いいね"><span class="heart">♡</span>${cnt ? `<span class="cnt">${cnt}</span>` : ''}</button>`;
      const aliasAnchors = (aliasesByProduct[pr.id] || [])
        .map((a) => `<span id="prod-${esc(a)}" class="alias-anchor" aria-hidden="true"></span>`).join('');
      return `<div class="product" id="prod-${esc(pr.product_code)}">${aliasAnchors}
${img ? `<img src="${img}" alt="" loading="lazy">` : ''}
<div class="info"><div class="namerow"><div class="name"><span class="badge">${esc(pr.product_code)}</span>${soldOut ? '<span class="soldout">販売終了</span>' : ''} ${esc(pr.name)}</div>${likeBtn}</div>${meta ? `<div class="meta">${meta}</div>` : ''}</div>
<div class="buys">${buttons.join('')}</div>
</div>`;
    };

    // Product search (parity with the tenant SPA): product_code prefix or
    // product-name substring over ALL of the poster's active products.
    const q = typeof opts.q === 'string' ? opts.q.trim() : '';
    let searchHtml = '';
    if (q) {
      const Q = q.toUpperCase();
      const { rows: allProducts } = await pool.query(
        `SELECT * FROM poster_products
         WHERE poster_id = $1 AND status = 'active' AND redirect_mode <> 'blocked'
         ORDER BY product_code`,
        [poster.id]
      );
      const hits = allProducts.filter((pr) =>
        String(pr.product_code || '').toUpperCase().startsWith(Q)
        || String(pr.name || '').toUpperCase().includes(Q)
        || (aliasesByProduct[pr.id] || []).some((a) => a.toUpperCase().startsWith(Q)));
      searchHtml = `<div id="serverSearch"><h2 class="section">「${esc(q)}」の検索結果</h2>`
        + (hits.length
          ? `<div class="products">${hits.map(productCard).join('\n')}</div>`
          : '<div class="empty">見つかりませんでした。IDを確認してみてね。</div>')
        + '</div>';
    }

    const { rows: posts } = await pool.query(
      `SELECT * FROM poster_posts
       WHERE poster_id = $1
         AND (status = 'published' OR (status = 'scheduled' AND publish_at IS NOT NULL AND publish_at <= NOW()))
       ORDER BY COALESCE(date, created_at::date) DESC, created_at DESC
       LIMIT 50`,
      [poster.id]
    );

    const postHtml = [];
    const gridItems = [];
    // Swipe-deck stream (parity with the tenant SPA's buildStream): one
    // continuous stream across posts, in page order, holding only slides
    // linked to a visible product, with a divider card before each
    // subsequent post. Everything is rendered server-side; the deck
    // script only rearranges these cards.
    const deckItems = [];
    const deckPanels = [];
    for (const post of posts) {
      const slides = await pool.query(
        `SELECT s.src, s.product_id, img.url AS image_url
         FROM poster_post_slides s
         LEFT JOIN poster_images img ON img.id = s.image_id
         WHERE s.post_id = $1 ORDER BY s.position`,
        [post.id]
      );
      const products = await pool.query(
        `SELECT pr.* FROM poster_post_products pp
         JOIN poster_products pr ON pr.id = pp.product_id
         WHERE pp.post_id = $1 AND pr.status = 'active' AND pr.redirect_mode <> 'blocked'
         ORDER BY pp.position`,
        [post.id]
      );

      const slideRows = slides.rows.map((s) => ({
        src: safeUrl(s.image_url || s.src),
        product: s.product_id ? (productsById[s.product_id] || null) : null,
        hasProductLink: !!s.product_id,
      }));
      const slideImgs = [];
      for (const s of slideRows) {
        if (!s.src) continue;
        // Slides linked to a product carry a chip naming that product
        // (code + name, linking to the product card's anchor) so the
        // list view shows which image belongs to which product, like
        // the SPA deck's current-product card did.
        const chip = s.product
          ? `<a class="slideprod" href="#prod-${esc(s.product.product_code)}"><span class="badge">${esc(s.product.product_code)}</span><span class="slideprod-name">${esc(s.product.name)}</span></a>`
          : '';
        slideImgs.push(`<figure><img src="${esc(s.src)}" alt="" loading="lazy">${chip}</figure>`);
      }
      const firstImg = slideRows.find((s) => s.src);
      if (firstImg) gridItems.push({ key: post.post_key, src: firstImg.src, theme: post.theme || '' });

      const productHtml = products.rows.map(productCard).join('\n');

      const prodSlides = slideRows.filter((s) => s.product);
      let deckStart = -1;
      if (prodSlides.length) {
        if (deckItems.length) {
          const top = slideRows.find((s) => !s.hasProductLink) || slideRows[0];
          deckItems.push({ kind: 'divider', theme: post.theme || '', src: top ? top.src : null });
        }
        deckStart = deckItems.length;
        for (const s of prodSlides) {
          deckItems.push({ kind: 'slide', theme: post.theme || '', src: s.src, panel: deckPanels.length });
          deckPanels.push(productCard(s.product));
        }
      }

      postHtml.push(`<article class="post" id="post/${esc(post.post_key)}">
<div class="postmenu"><button type="button" class="postmenu-btn" data-postmenu aria-label="投稿のメニュー" aria-haspopup="true" aria-expanded="false">⋮</button><div class="postmenu-list" hidden><button type="button" class="postmenu-item" data-report-type="post" data-report-id="${esc(post.id)}">この投稿を通報</button></div></div>
${post.theme ? `<h2>${esc(post.theme)}</h2>` : ''}
<div class="date">${esc(formatDate(post.date))}</div>
${slideImgs.length ? `<div class="slides">${slideImgs.join('')}</div>` : ''}
${deckStart >= 0 ? `<button type="button" class="deck-open" data-deck-open="${deckStart}" data-post-key="${esc(post.post_key)}">▶ スワイプで見る</button>` : ''}
${post.body ? `<div class="body">${escMultiline(post.body)}</div>` : ''}
${productHtml ? `<div class="products">${productHtml}</div>` : ''}
<div class="post-tools"><a href="#post/${esc(post.post_key)}" data-permalink="${esc(post.post_key)}">この投稿へのリンク</a><button type="button" class="copy-link" data-copy-post="${esc(post.post_key)}">リンクをコピー</button></div>
</article>`);
    }

    const deckCardsHtml = deckItems.map((it) => {
      if (it.kind === 'divider') {
        return `<div class="dcard" data-dtype="divider" data-theme="${esc(it.theme)}" hidden><div class="dividercard">${it.src ? `<img src="${esc(it.src)}" alt="" loading="lazy">` : ''}<div class="dividercap">次の投稿：${esc(it.theme)}<div class="sub">スワイプで続ける</div></div></div></div>`;
      }
      return `<div class="dcard" data-dtype="slide" data-theme="${esc(it.theme)}" data-panel="${it.panel}" hidden>${it.src ? `<img src="${esc(it.src)}" alt="" loading="lazy">` : ''}</div>`;
    }).join('\n');
    const deckHtml = deckItems.length ? `<div id="deckOverlay" class="deck-overlay" hidden>
<div class="deck-panel">
<button type="button" class="deck-close" id="deckClose" aria-label="閉じる">×</button>
<div class="deck-theme" id="deckTheme"></div>
<div class="deckwrap">
<div class="deck" id="deckStage">
${deckCardsHtml}
<div class="dcard endcard" id="deckEnd" hidden><div>ここまで見てくれてありがとう！</div><button type="button" class="abtn" id="deckEndLikes" style="width:100%;text-align:center">♥ いいね一覧を見る</button><a class="abtn" href="/#rank-sec" style="width:100%;text-align:center;text-decoration:none">みんなのランキング</a><button type="button" class="abtn" id="deckEndClose">閉じる</button><a class="abtn" href="/">トップページへ</a></div>
<div class="deckintro" id="deckIntro" aria-hidden="true"><span class="di-chip di-next" id="diNext">← 次へ</span><span class="di-chip di-like" id="diLike">いいね →</span></div>
</div>
<div class="swipehint like" id="deckHintLike">♥ いいね</div>
<div class="swipehint next" id="deckHintNext">次へ →</div>
<div class="deckmeta"><span id="deckCount"></span><span id="deckMetaText">右スワイプ＝いいね／左スワイプ＝次へ</span></div>
<div class="deckactions"><button type="button" class="abtn deck-like-next" id="deckLikeBtn">♡ いいねして次へ</button><button type="button" class="abtn" id="deckNextBtn">次へ →</button></div>
<div class="curprod" id="deckCurProd">${deckPanels.map((p) => `<div class="deck-prod" hidden>${p}</div>`).join('\n')}</div>
</div>
</div>
</div>` : '';

    const sns = Array.isArray(poster.sns_links) ? poster.sns_links : [];
    // The Instagram link gets the SPA's prominent "@handle" treatment in
    // the profile header; other SNS links stay as chips below.
    let igUrl = null;
    let igHandle = null;
    for (const item of sns) {
      const u = safeUrl(item && item.url);
      if (!u) continue;
      let parsed = null;
      try { parsed = new URL(u); } catch { /* ignore */ }
      if (parsed && (parsed.hostname === 'instagram.com' || parsed.hostname.endsWith('.instagram.com'))) {
        const seg = parsed.pathname.split('/').filter(Boolean)[0];
        if (seg) { igUrl = u; igHandle = seg; break; }
      }
    }
    const snsHtml = sns.map((item) => {
      const u = safeUrl(item && item.url);
      if (!u || u === igUrl) return '';
      const label = (item && typeof item.type === 'string' && item.type.trim()) ? item.type.trim() : 'リンク';
      return `<a href="${esc(u)}" target="_blank" rel="${REL}">${esc(label)}</a>`;
    }).filter(Boolean).join('');

    const gridHtml = gridItems.length
      ? `<h2 class="section">投稿一覧</h2>\n<div class="grid">${gridItems.map((g) => `<a href="#post/${esc(g.key)}"><img src="${esc(g.src)}" alt="${esc(g.theme)}" loading="lazy"></a>`).join('')}</div>`
      : '';

    // Hidden store of every visible product card for the live search:
    // the search script clones these server-rendered nodes, so no user
    // data is ever rendered client-side.
    const allProducts = Object.values(productsById)
      .sort((a, b) => String(a.product_code).localeCompare(String(b.product_code)));
    const storeHtml = allProducts.length
      ? `<div id="productStore" hidden>${allProducts.map((pr) => `<div class="pstore-item" data-code="${esc(String(pr.product_code || '').toUpperCase())}" data-name="${esc(String(pr.name || '').toUpperCase())}" data-aliases="${esc((aliasesByProduct[pr.id] || []).map((a) => a.toUpperCase()).join(' '))}">${productCard(pr)}</div>`).join('\n')}</div>`
      : '';

    const icon = safeUrl(poster.icon_url);
    const bodyHtml = `<div id="acctBar"></div>
<div class="profile">
${icon ? `<img class="icon" src="${esc(icon)}" alt="">` : ''}
<h1>${esc(poster.display_name)}</h1>
${igUrl ? `<div class="ighandle"><a href="${esc(igUrl)}" target="_blank" rel="${REL}">@${esc(igHandle)}</a></div>` : ''}
${poster.bio ? `<div class="bio">${escMultiline(poster.bio)}</div>` : ''}
${snsHtml ? `<div class="sns">${snsHtml}</div>` : ''}
</div>
<div class="followwrap"><button type="button" class="abtn" id="followBtn">このアカウントをフォロー</button></div>
<div class="banner">気になる商品を <b>♡</b> しておくと、<b>値下がり</b>したときに通知でお知らせします。</div>
<div class="prompt" id="guestPrompt" hidden><div class="grow" id="guestPromptText"></div><button type="button" class="abtn solid" id="promptLogin">作る</button></div>
<form class="search" method="get" action="">
<div class="search-title">アイテム検索はこちら</div>
<div class="search-row"><input id="q" name="q" type="text" inputmode="search" autocomplete="off" aria-label="アイテム検索" placeholder="商品ID・商品名で検索（例：D01）" value="${esc(q)}"><button type="submit" class="search-btn">検索</button></div>
<div class="hint">投稿の画像に大きく書いてあるIDを入れてね。商品名でも探せます。</div>
</form>
<div id="liveResults" hidden><h2 class="section" id="liveResultsTitle"></h2><div class="products" id="liveResultsList"></div></div>
${searchHtml}
${gridHtml}
${postHtml.length ? postHtml.join('\n') : '<div class="empty">まだ投稿がありません</div>'}
${storeHtml}
${deckHtml}
<div class="page-report"><button type="button" class="report-link" data-report-type="poster" data-report-id="${esc(poster.id)}">このページを通報</button></div>
<div class="modal-bg" id="loginModal">
<div class="modal">
<button type="button" class="x" id="lmClose" aria-label="閉じる">×</button>
<h3 id="lmTitle">ログイン</h3>
<div id="lmBody"></div>
<div class="msg" id="lmMsg"></div>
<p class="lm-note">ログイン／登録すると<a href="/terms.html" target="_blank" rel="noopener">利用規約</a>と<a href="/privacy.html" target="_blank" rel="noopener">プライバシーポリシー</a>に同意したものとみなします。</p>
</div>
</div>
<div class="modal-bg" id="likesModal">
<div class="modal">
<button type="button" class="x" id="lkClose" aria-label="閉じる">×</button>
<h3>♥ いいね一覧</h3>
<div id="lkBody"></div>
</div>
</div>
<div id="reportBox">
<h3>通報する</h3>
<p style="font-size:13px;margin:0 0 8px">権利侵害・規約違反など、問題の内容を教えてください。</p>
<textarea id="reportReason" maxlength="2000" placeholder="通報の理由"></textarea>
<div><button type="button" class="send" id="reportSend">送信する</button></div>
<div id="reportMsg"></div>
</div>
<script>
(function () {
  var box = document.getElementById('reportBox');
  var reason = document.getElementById('reportReason');
  var msg = document.getElementById('reportMsg');
  var current = null;
  // Delegated: also covers product cards cloned by the live search.
  document.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-report-type]') : null;
    if (!btn) return;
    current = { target_type: btn.getAttribute('data-report-type'), target_id: btn.getAttribute('data-report-id') };
    msg.textContent = '';
    box.style.display = 'block';
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    reason.focus();
  });
  document.getElementById('reportSend').addEventListener('click', function () {
    if (!current) return;
    var text = reason.value.trim();
    if (!text) { msg.textContent = '理由を入力してください'; return; }
    fetch('/api/v1/platform/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Item-Client': '1' },
      body: JSON.stringify({ target_type: current.target_type, target_id: current.target_id, reason: text }),
    }).then(function (r) {
      msg.textContent = r.ok ? '通報を受け付けました。確認のうえ対応します。' : '送信できませんでした。時間をおいて試してください';
      if (r.ok) { reason.value = ''; }
    }).catch(function () { msg.textContent = '送信できませんでした。時間をおいて試してください'; });
  });
  // Post ⋮ menus: the button toggles its list; any other tap (or
  // Escape) closes all lists. Choosing the report item inside a list
  // still reaches the delegated report handler above.
  function closeMenus() {
    document.querySelectorAll('.postmenu-list').forEach(function (l) { l.hidden = true; });
    document.querySelectorAll('[data-postmenu]').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
  }
  document.addEventListener('click', function (e) {
    var mb = e.target && e.target.closest ? e.target.closest('[data-postmenu]') : null;
    if (mb) {
      var wrap = mb.parentNode;
      var list = wrap ? wrap.querySelector('.postmenu-list') : null;
      if (!list) return;
      var willOpen = list.hidden;
      closeMenus();
      list.hidden = !willOpen;
      mb.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      return;
    }
    closeMenus();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenus(); });
})();
</script>
<script>
// Account wiring: account bar, likes, follow, guest prompt, login
// modal (login / register / password reset / passkey login) and the
// PWA install report — ported from the tenant SPA so the SSR page
// offers the same account features. The likes list opens in place
// on this page (guest likes from the local store, account likes from
// the API); notifications and settings live on the go top page, which
// the account bar links to. Static markup comes from string literals
// only; the one user value shown (the account email) is assigned
// through textContent and form values through .value.
(function () {
  var TENANT = ${JSON.stringify(poster.slug)};
  function apiRaw(method, path, body) {
    var o = { method: method, headers: { 'X-Item-Client': '1' } };
    if (body) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); }
    return fetch(path, o).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, json: j }; });
    });
  }
  function api(method, path, body) {
    return apiRaw(method, path, body).then(function (r) {
      if (r.status < 200 || r.status >= 300) throw new Error(path + ' -> ' + r.status);
      return r.json;
    });
  }
  var me = null;
  var myLikes = {};
  var following = false;

  function guestLikes() { try { return JSON.parse(localStorage.getItem('iu_guest_likes_v1') || '[]'); } catch (e) { return []; } }
  function setGuestLikes(v) { try { localStorage.setItem('iu_guest_likes_v1', JSON.stringify(v)); } catch (e) {} }
  function isLiked(code) {
    if (me) return !!myLikes[TENANT + ':' + code];
    return guestLikes().some(function (g) { return g.tenant === TENANT && g.product_id === code; });
  }
  function paintLikes() {
    document.querySelectorAll('[data-like]').forEach(function (b) {
      var on = isLiked(b.getAttribute('data-like'));
      b.classList.toggle('on', on);
      var h = b.querySelector('.heart');
      if (h) h.textContent = on ? '♥' : '♡';
    });
  }
  // Delegated: also covers product cards cloned by the live search.
  // The deck forwards its like action by .click()-ing the current
  // panel's data-like button, which lands here as well.
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-like]') : null;
    if (!b) return;
    var code = b.getAttribute('data-like');
    if (me) {
      var key = TENANT + ':' + code;
      if (myLikes[key]) {
        delete myLikes[key];
        api('DELETE', '/api/v1/likes/' + encodeURIComponent(TENANT) + '/' + encodeURIComponent(code)).catch(function () {});
      } else {
        myLikes[key] = { notify: true };
        api('PUT', '/api/v1/likes', { tenant: TENANT, product_id: code, notify: true }).catch(function () {});
      }
    } else {
      var g = guestLikes();
      if (g.some(function (x) { return x.tenant === TENANT && x.product_id === code; })) {
        g = g.filter(function (x) { return !(x.tenant === TENANT && x.product_id === code); });
      } else {
        g.push({ tenant: TENANT, product_id: code });
      }
      setGuestLikes(g);
    }
    paintLikes();
    paintPrompt();
    if (likesModalEl() && likesModalEl().classList.contains('open')) renderLikesPanel();
  });

  // ---------- account bar ----------
  var acctBar = document.getElementById('acctBar');
  function paintAcctBar() {
    if (!acctBar) return;
    acctBar.innerHTML = '';
    var bar = document.createElement('div');
    bar.className = 'acctbar';
    var who = document.createElement('span');
    who.className = 'who';
    bar.appendChild(who);
    function link(href, text, cls) {
      var a = document.createElement('a');
      a.className = 'abtn' + (cls ? ' ' + cls : '');
      a.href = href;
      a.textContent = text;
      bar.appendChild(a);
    }
    function btn(text, solid, onClick) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'abtn' + (solid ? ' solid' : '');
      b.textContent = text;
      b.addEventListener('click', onClick);
      bar.appendChild(b);
    }
    if (me) {
      who.textContent = me.email || '';
      btn('♥ いいね一覧', false, function () { openLikes(); });
      link('/#rank-sec', 'ランキング', 'navlink');
      link('/#notifications', '通知', 'navlink');
      link('/#settings', '設定', 'navlink');
      btn('ログアウト', false, function () {
        api('POST', '/api/v1/auth/logout').catch(function () {}).then(function () { location.reload(); });
      });
    } else {
      who.textContent = 'ゲストとして閲覧中';
      btn('♥ いいね一覧', false, function () { openLikes(); });
      link('/#rank-sec', 'ランキング', 'navlink');
      btn('ログイン', true, function () { openLogin(); });
    }
    acctBar.appendChild(bar);
  }

  // ---------- guest like-migration prompt ----------
  var promptBox = document.getElementById('guestPrompt');
  function paintPrompt() {
    if (!promptBox) return;
    var n = !me ? guestLikes().length : 0;
    promptBox.hidden = !n;
    if (n) {
      document.getElementById('guestPromptText').textContent =
        '今いいねしてる ' + n + ' 件が消えないように、アカウントを作りませんか？（メールとパスワードで作れます）';
    }
  }
  var promptBtn = document.getElementById('promptLogin');
  if (promptBtn) promptBtn.addEventListener('click', function () { openLogin(); });

  // ---------- likes list (in place) ----------
  // The list opens on this page without navigating away: guest likes
  // come from the local store (iu_guest_likes_v1), account likes from
  // GET /api/v1/likes (already loaded into myLikes at init). This
  // tenant's products are cloned out of the hidden product store, so
  // no user data is rendered client-side; other tenants' likes are
  // shown as plain rows linking to that tenant's product anchor.
  function likesModalEl() { return document.getElementById('likesModal'); }
  function likedEntries() {
    if (me) {
      return Object.keys(myLikes).map(function (k) {
        var i = k.indexOf(':');
        return { tenant: k.slice(0, i), product_id: k.slice(i + 1) };
      });
    }
    return guestLikes();
  }
  function storeCard(code) {
    var store = document.getElementById('productStore');
    if (!store) return null;
    var items = store.querySelectorAll('.pstore-item');
    for (var i = 0; i < items.length; i++) {
      if (items[i].getAttribute('data-code') === code) {
        var prod = items[i].querySelector('.product');
        if (!prod) return null;
        var clone = prod.cloneNode(true);
        clone.removeAttribute('id');
        clone.querySelectorAll('[id]').forEach(function (n) { n.removeAttribute('id'); });
        return clone;
      }
    }
    return null;
  }
  function renderLikesPanel() {
    var body = document.getElementById('lkBody');
    if (!body) return;
    body.innerHTML = '';
    var entries = likedEntries();
    if (!entries.length) {
      var p = document.createElement('p');
      p.textContent = 'まだいいねした商品はありません。気になる商品を ♡ すると、ここに一覧表示されます。';
      body.appendChild(p);
    }
    entries.filter(function (e) { return e.tenant === TENANT; }).forEach(function (e) {
      var card = storeCard(e.product_id);
      if (card) { body.appendChild(card); return; }
      var row = document.createElement('div');
      row.className = 'lk-other';
      var g = document.createElement('div');
      g.className = 'grow';
      g.textContent = '商品 ' + e.product_id;
      g.setAttribute('data-resolve-key', e.tenant + ':' + e.product_id);
      row.appendChild(g);
      body.appendChild(row);
    });
    entries.filter(function (e) { return e.tenant !== TENANT; }).forEach(function (e) {
      var row = document.createElement('div');
      row.className = 'lk-other';
      var g = document.createElement('div');
      g.className = 'grow';
      g.textContent = e.tenant + ' の商品 ' + e.product_id;
      g.setAttribute('data-resolve-key', e.tenant + ':' + e.product_id);
      var a = document.createElement('a');
      a.className = 'abtn';
      a.href = '/' + encodeURIComponent(e.tenant) + '/#prod-' + encodeURIComponent(e.product_id);
      a.textContent = '見る';
      row.appendChild(g);
      row.appendChild(a);
      body.appendChild(row);
    });
    if (!me && entries.length) {
      var box = document.createElement('div');
      box.className = 'lk-prompt';
      var grow = document.createElement('div');
      grow.className = 'grow';
      grow.textContent = 'アカウントを作ると、いいねが消えずに値下がり通知も受け取れます。';
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'abtn solid';
      b.textContent = '作る';
      b.addEventListener('click', function () { closeLikes(); openLogin('register'); });
      box.appendChild(grow);
      box.appendChild(b);
      body.appendChild(box);
    }
    paintLikes();
    resolveLikeNames(body);
  }
  // Replace "slug の商品 CODE" placeholders with real poster/product
  // names via the public resolve API (one request per render).
  function resolveLikeNames(body) {
    var nodes = body.querySelectorAll('[data-resolve-key]');
    if (!nodes.length) return;
    var items = [];
    nodes.forEach(function (n) { items.push(n.getAttribute('data-resolve-key')); });
    fetch('/api/v1/likes/resolve?items=' + encodeURIComponent(items.join(',')), {
      headers: { 'X-Item-Client': '1' },
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || !j.items) return;
      var map = {};
      j.items.forEach(function (it) { map[it.tenant + ':' + it.product_id] = it; });
      nodes.forEach(function (n) {
        var it = map[n.getAttribute('data-resolve-key')];
        if (it) n.textContent = it.poster_name + ' の「' + it.product_name + '」';
      });
    }).catch(function () {});
  }
  // Keep the background still while any overlay (modal or deck) is
  // open; recomputed from live state so overlapping overlays and
  // close-order differences cannot leave the page stuck.
  function syncScrollLock() {
    var deck = document.getElementById('deckOverlay');
    var anyOpen = !!document.querySelector('.modal-bg.open') || (deck && !deck.hidden);
    document.body.style.overflow = anyOpen ? 'hidden' : '';
  }
  function openLikes() {
    var m = likesModalEl();
    if (!m) return;
    renderLikesPanel();
    m.classList.add('open');
    syncScrollLock();
  }
  function closeLikes() {
    var m = likesModalEl();
    if (m) m.classList.remove('open');
    syncScrollLock();
  }
  var lkCloseBtn = document.getElementById('lkClose');
  if (lkCloseBtn) lkCloseBtn.addEventListener('click', closeLikes);
  var lkModalBg = likesModalEl();
  if (lkModalBg) lkModalBg.addEventListener('click', function (e) { if (e.target === lkModalBg) closeLikes(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeLikes(); });
  var deckEndLikesBtn = document.getElementById('deckEndLikes');
  if (deckEndLikesBtn) deckEndLikesBtn.addEventListener('click', function () {
    var c = document.getElementById('deckClose');
    if (c) c.click();
    openLikes();
  });

  // ---------- follow ----------
  var followBtn = document.getElementById('followBtn');
  function paintFollow() {
    if (!followBtn) return;
    followBtn.textContent = following ? 'フォロー中（タップで解除）' : 'このアカウントをフォロー';
    followBtn.classList.toggle('on', following);
  }
  if (followBtn) {
    followBtn.addEventListener('click', function () {
      if (!me) { openLogin(); return; }
      var op = following
        ? api('DELETE', '/api/v1/follows/' + encodeURIComponent(TENANT))
        : api('PUT', '/api/v1/follows', { tenant: TENANT });
      op.then(function () { following = !following; paintFollow(); }).catch(function () {});
    });
  }

  // ---------- login modal (ported from the tenant SPA) ----------
  var modal = document.getElementById('loginModal');
  var lmBody = document.getElementById('lmBody');
  var lmTitle = document.getElementById('lmTitle');
  var lmMsg = document.getElementById('lmMsg');
  var lmState = { step: 'login', email: '', setupToken: '', forced: false };
  function lmSetMsg(t) { lmMsg.textContent = t || ''; }
  function openLogin(mode) {
    var stepMap = { login: 'login', register: 'registerEmail', reset: 'resetEmail' };
    lmState = { step: stepMap[mode] || 'login', email: (me && me.email) || '', setupToken: '', forced: false };
    lmSetMsg('');
    modal.classList.add('open');
    syncScrollLock();
    lmRender();
  }
  function closeLogin() { if (lmState.forced) return; modal.classList.remove('open'); syncScrollLock(); }
  document.getElementById('lmClose').addEventListener('click', closeLogin);
  modal.addEventListener('click', function (e) { if (e.target === modal) closeLogin(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && modal.classList.contains('open')) closeLogin(); });
  function onAuthSuccess(res) {
    if (res && res.migrated) setGuestLikes([]);
    modal.classList.remove('open');
    location.reload();
  }
  function lmRender() {
    var s = lmState;
    document.getElementById('lmClose').style.display = s.forced ? 'none' : '';
    var emailField = '<input id="lmEmail" type="email" inputmode="email" autocomplete="email" placeholder="メールアドレス">';
    var pwFields = '<input id="lmPw" type="password" autocomplete="new-password" placeholder="パスワード（8文字以上）">'
      + '<input id="lmPw2" type="password" autocomplete="new-password" placeholder="パスワード（確認）">';
    var codeField = '<input id="lmCode" type="text" inputmode="numeric" autocomplete="one-time-code" placeholder="6桁コード" maxlength="6">';
    var views = {
      login: function () {
        lmTitle.textContent = 'ログイン';
        return '<p>メールアドレスとパスワードでログインします。</p>' + emailField
          + '<input id="lmPw" type="password" autocomplete="current-password" placeholder="パスワード">'
          + '<button type="button" class="abtn solid" id="lmDo">ログインする</button>'
          + (WA_OK() ? '<button type="button" class="abtn" id="lmPasskey">パスキーでログイン</button>' : '')
          + '<div class="lm-links">'
          + '<a href="#" id="lmGoRegister">はじめての方はこちら（新規登録）</a>'
          + '<a href="#" id="lmGoReset">パスワードを忘れた方</a>'
          + '</div>';
      },
      loginCode: function () {
        lmTitle.textContent = '確認コード入力';
        return '<p>この端末では初めてのログインです。<span id="lmEmailEcho"></span> に送った6桁コードを入力してください（10分以内）。</p>' + codeField
          + '<button type="button" class="abtn solid" id="lmDo">確認する</button>';
      },
      registerEmail: function () {
        lmTitle.textContent = '新規登録';
        return '<p>メールアドレスに6桁の確認コードを送ります。</p>' + emailField
          + '<button type="button" class="abtn solid" id="lmDo">コードを送る</button>'
          + '<div class="lm-links"><a href="#" id="lmGoLogin">アカウントがある方はこちら（ログイン）</a></div>';
      },
      registerCode: function () {
        lmTitle.textContent = '確認コード入力';
        return '<p><span id="lmEmailEcho"></span> に送った6桁コードを入力してください（10分以内）。</p>' + codeField
          + '<button type="button" class="abtn solid" id="lmDo">確認する</button>';
      },
      registerPw: function () {
        lmTitle.textContent = 'パスワード設定';
        return '<p>メール確認できました。ログイン用のパスワードを設定してください。</p>' + pwFields
          + '<button type="button" class="abtn solid" id="lmDo">登録を完了する</button>';
      },
      resetEmail: function () {
        lmTitle.textContent = 'パスワードをリセット';
        return '<p>登録メールアドレスに6桁の確認コードを送ります。</p>' + emailField
          + '<button type="button" class="abtn solid" id="lmDo">コードを送る</button>'
          + '<div class="lm-links"><a href="#" id="lmGoLogin">ログインに戻る</a></div>';
      },
      resetCode: function () {
        lmTitle.textContent = '確認コード入力';
        return '<p><span id="lmEmailEcho"></span> に送った6桁コードを入力してください（10分以内）。</p>' + codeField
          + '<button type="button" class="abtn solid" id="lmDo">確認する</button>';
      },
      resetPw: function () {
        lmTitle.textContent = '新しいパスワード';
        return '<p>新しいパスワードを設定してください。リセットすると、他の端末のログインはすべて無効になります。</p>' + pwFields
          + '<button type="button" class="abtn solid" id="lmDo">パスワードを変更する</button>';
      },
    };
    lmBody.innerHTML = (views[s.step] || views.login)();
    var em = document.getElementById('lmEmail');
    if (em) em.value = s.email;
    var echo = document.getElementById('lmEmailEcho');
    if (echo) echo.textContent = s.email;
    function go(id, step) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('click', function (e) { e.preventDefault(); lmState.step = step; lmSetMsg(''); lmRender(); });
    }
    go('lmGoRegister', 'registerEmail');
    go('lmGoReset', 'resetEmail');
    go('lmGoLogin', 'login');
    var doBtn = document.getElementById('lmDo');
    if (doBtn) doBtn.addEventListener('click', lmSubmit);
    var pkBtn = document.getElementById('lmPasskey');
    if (pkBtn) pkBtn.addEventListener('click', function () {
      lmSetMsg('パスキーを確認しています…');
      passkeyLogin().catch(function () { lmSetMsg('パスキーでログインできませんでした'); });
    });
    var firstInput = lmBody.querySelector('input');
    if (firstInput) setTimeout(function () { firstInput.focus(); }, 50);
  }
  function lmEmailVal() { var el = document.getElementById('lmEmail'); return el ? el.value.trim() : lmState.email; }
  function lmReadPw() {
    var pw = document.getElementById('lmPw').value;
    var pw2 = document.getElementById('lmPw2').value;
    if (pw.length < 8) { lmSetMsg('パスワードは8文字以上にしてください'); return null; }
    if (pw !== pw2) { lmSetMsg('パスワード（確認）が一致しません'); return null; }
    return pw;
  }
  function lmSubmit() {
    var s = lmState;
    var step = s.step;
    lmSetMsg('送信中…');
    (async function () {
      if (step === 'login') {
        var email = lmEmailVal();
        var password = document.getElementById('lmPw').value;
        if (!email || !password) { lmSetMsg('メールアドレスとパスワードを入れてね'); return; }
        s.email = email;
        var r = await apiRaw('POST', '/api/v1/auth/login', { email: email, password: password, guest_likes: guestLikes() });
        if (r.status === 200) { onAuthSuccess(r.json); return; }
        if (r.json.code_required || r.json.error === 'email_code_required') { s.step = 'loginCode'; lmSetMsg(''); lmRender(); return; }
        if (r.json.error === 'password_not_set') { s.step = 'resetEmail'; lmRender(); lmSetMsg('このアカウントはパスワード未設定です。パスワード再設定から設定してください'); return; }
        if (r.json.error === 'Invalid email or password') { lmSetMsg('メールアドレスまたはパスワードが違います'); return; }
        lmSetMsg('ログインできませんでした。時間をおいて試してください');
        return;
      }
      if (step === 'loginCode') {
        var code1 = document.getElementById('lmCode').value.trim();
        if (!code1) { lmSetMsg('コードを入れてね'); return; }
        var r1 = await apiRaw('POST', '/api/v1/auth/login/verify-code', { email: s.email, code: code1, guest_likes: guestLikes() });
        if (r1.status === 200) { onAuthSuccess(r1.json); return; }
        lmSetMsg('コードが違うか、期限切れです');
        return;
      }
      if (step === 'registerEmail') {
        var email2 = lmEmailVal();
        if (!email2) { lmSetMsg('メールアドレスを入れてね'); return; }
        s.email = email2;
        var r2 = await apiRaw('POST', '/api/v1/auth/register/request', { email: email2 });
        if (r2.status === 200) { s.step = 'registerCode'; lmRender(); lmSetMsg('コードを送りました。メールを確認してね'); return; }
        if (r2.json.error === 'already_registered') { s.step = 'login'; lmRender(); lmSetMsg('このメールアドレスは登録済みです。ログインしてください'); return; }
        if (r2.json.error === 'account_exists_password_not_set') { s.step = 'resetEmail'; lmRender(); lmSetMsg('このメールアドレスはパスワード未設定のアカウントです。パスワード再設定から設定してください'); return; }
        if (r2.status === 429) { lmSetMsg('送信回数が多すぎます。しばらく待ってから試してください'); return; }
        if (r2.status === 503) { lmSetMsg('登録は準備中です。もう少し待ってね'); return; }
        lmSetMsg('送信できませんでした。メールアドレスを確認してください');
        return;
      }
      if (step === 'registerCode') {
        var code3 = document.getElementById('lmCode').value.trim();
        if (!code3) { lmSetMsg('コードを入れてね'); return; }
        var r3 = await apiRaw('POST', '/api/v1/auth/register/verify', { email: s.email, code: code3 });
        if (r3.status === 200 && r3.json.setup_token) { s.setupToken = r3.json.setup_token; s.step = 'registerPw'; lmSetMsg(''); lmRender(); return; }
        lmSetMsg('コードが違うか、期限切れです');
        return;
      }
      if (step === 'registerPw') {
        var pw4 = lmReadPw();
        if (!pw4) return;
        var r4 = await apiRaw('POST', '/api/v1/auth/register/set-password', { setup_token: s.setupToken, password: pw4 });
        if (r4.status === 200) { onAuthSuccess(r4.json); return; }
        lmSetMsg('設定できませんでした。最初からやり直してください');
        return;
      }
      if (step === 'resetEmail') {
        var email5 = lmEmailVal();
        if (!email5) { lmSetMsg('メールアドレスを入れてね'); return; }
        s.email = email5;
        var r5 = await apiRaw('POST', '/api/v1/auth/password/reset/request', { email: email5 });
        if (r5.status === 200) { s.step = 'resetCode'; lmRender(); lmSetMsg('登録済みの場合はコードを送りました。メールを確認してね'); return; }
        if (r5.status === 429) { lmSetMsg('送信回数が多すぎます。しばらく待ってから試してください'); return; }
        lmSetMsg('送信できませんでした。少し待って試してね');
        return;
      }
      if (step === 'resetCode') {
        var code6 = document.getElementById('lmCode').value.trim();
        if (!code6) { lmSetMsg('コードを入れてね'); return; }
        var r6 = await apiRaw('POST', '/api/v1/auth/password/reset/verify', { email: s.email, code: code6 });
        if (r6.status === 200 && r6.json.setup_token) { s.setupToken = r6.json.setup_token; s.step = 'resetPw'; lmSetMsg(''); lmRender(); return; }
        lmSetMsg('コードが違うか、期限切れです');
        return;
      }
      if (step === 'resetPw') {
        var pw7 = lmReadPw();
        if (!pw7) return;
        var r7 = await apiRaw('POST', '/api/v1/auth/password/reset/set-password', { setup_token: s.setupToken, password: pw7 });
        if (r7.status === 200) { onAuthSuccess(r7.json); return; }
        lmSetMsg('設定できませんでした。最初からやり直してください');
        return;
      }
    })().catch(function () { lmSetMsg('通信エラーです。時間をおいて試してください'); });
  }

  // ---------- passkey login (WebAuthn) ----------
  function WA_OK() { return !!(window.PublicKeyCredential && navigator.credentials); }
  function b64uToBytes(s) {
    s = String(s);
    return Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), function (c) { return c.charCodeAt(0); });
  }
  function bytesToB64u(b) {
    return btoa(String.fromCharCode.apply(null, new Uint8Array(b))).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
  }
  async function passkeyLogin() {
    var r = await apiRaw('POST', '/api/v1/auth/passkey/login/options', {});
    if (r.status !== 200) throw new Error('options');
    var json = r.json;
    var cred = await navigator.credentials.get({ publicKey: {
      challenge: b64uToBytes(json.challenge),
      rpId: json.rpId,
      allowCredentials: [],
      userVerification: json.userVerification || 'preferred',
      timeout: json.timeout,
    }});
    var resp = cred.response;
    var r2 = await apiRaw('POST', '/api/v1/auth/passkey/login/verify', {
      id: cred.id,
      guest_likes: guestLikes(),
      response: {
        clientDataJSON: bytesToB64u(resp.clientDataJSON),
        authenticatorData: bytesToB64u(resp.authenticatorData),
        signature: bytesToB64u(resp.signature),
        userHandle: resp.userHandle ? bytesToB64u(resp.userHandle) : null,
      },
    });
    if (r2.status !== 200) throw new Error('verify');
    onAuthSuccess(r2.json);
  }

  // ---------- PWA install report ----------
  var SIG_KEY = 'iu_pwa_signal_v1';
  function isStandalone() {
    try {
      return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
        || window.navigator.standalone === true;
    } catch (e) { return false; }
  }
  function hasSignal() { try { return localStorage.getItem(SIG_KEY) === '1'; } catch (e) { return false; } }
  function markSignal() { try { localStorage.setItem(SIG_KEY, '1'); } catch (e) {} }
  var pwaReported = false;
  function tryPwaReport() {
    if (pwaReported || !hasSignal() || !me) return;
    pwaReported = true;
    api('POST', '/api/v1/me/pwa-installed', {}).catch(function () { pwaReported = false; });
  }
  if (isStandalone()) markSignal();
  window.addEventListener('appinstalled', function () { markSignal(); tryPwaReport(); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) tryPwaReport(); });

  // ---------- init ----------
  paintLikes();
  paintPrompt();
  apiRaw('GET', '/api/v1/me').then(function (r) {
    var m = r.json || {};
    me = (r.status === 200 && (m.user || m)) || null;
    if (!me || !me.email) me = null;
    paintAcctBar();
    paintLikes();
    paintPrompt();
    if (!me) return;
    tryPwaReport();
    api('GET', '/api/v1/likes').then(function (rows) {
      (Array.isArray(rows) ? rows : []).forEach(function (x) { myLikes[x.tenant + ':' + x.product_id] = x; });
      paintLikes();
    }).catch(function () {});
    api('GET', '/api/v1/follows').then(function (r2) {
      following = ((r2 && r2.follows) || []).indexOf(TENANT) >= 0;
      paintFollow();
    }).catch(function () {});
  }).catch(function () { paintAcctBar(); paintLikes(); paintPrompt(); });
})();
</script>
<script>
// Live product search (parity with the tenant SPA's instant filter):
// typing filters immediately without navigation. Matches are cloned
// from the server-rendered product store, so no user data is rendered
// client-side; the typed query reaches the heading via textContent
// only. The GET ?q= form remains as the no-JS fallback — its
// server-rendered results section is dropped once live search runs.
(function () {
  var input = document.getElementById('q');
  var store = document.getElementById('productStore');
  var wrap = document.getElementById('liveResults');
  var title = document.getElementById('liveResultsTitle');
  var list = document.getElementById('liveResultsList');
  if (!input || !store || !wrap || !title || !list) return;
  var form = input.closest('form');
  if (form) form.addEventListener('submit', function (e) { e.preventDefault(); run(); input.focus(); });
  function run() {
    var serverSection = document.getElementById('serverSearch');
    if (serverSection) serverSection.remove();
    var v = input.value.trim().toUpperCase();
    list.innerHTML = '';
    if (!v) { wrap.hidden = true; return; }
    var hits = 0;
    store.querySelectorAll('.pstore-item').forEach(function (item) {
      var code = item.getAttribute('data-code') || '';
      var name = item.getAttribute('data-name') || '';
      var aliases = (item.getAttribute('data-aliases') || '').split(' ');
      var hit = code.indexOf(v) === 0 || name.indexOf(v) >= 0
        || aliases.some(function (a) { return !!a && a.indexOf(v) === 0; });
      if (!hit) return;
      hits++;
      var holder = document.createElement('div');
      Array.prototype.slice.call(item.childNodes).forEach(function (n) { holder.appendChild(n.cloneNode(true)); });
      Array.prototype.slice.call(holder.childNodes).forEach(function (n) { list.appendChild(n); });
    });
    if (!hits) {
      var empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = '見つかりませんでした。IDを確認してみてね。';
      list.appendChild(empty);
    }
    title.textContent = '「' + input.value.trim() + '」の検索結果';
    wrap.hidden = false;
  }
  input.addEventListener('input', run);
  if (input.value.trim()) run();
})();
</script>
<script>
// Swipe deck + post permalinks. The deck only rearranges the
// server-rendered cards above and forwards its "like" action to the
// current slide's own data-like button, so like state (account or the
// iu_guest_likes_v1 guest store) and the list buttons stay in sync via
// the wiring in the previous script. No user data is rendered here —
// post keys and themes are read from server-generated attributes and
// assigned through textContent / DOM properties only.
(function () {
  var overlay = document.getElementById('deckOverlay');
  if (!overlay) return;
  var stage = document.getElementById('deckStage');
  var cards = Array.prototype.slice.call(stage.querySelectorAll('.dcard[data-dtype]'));
  var endCard = document.getElementById('deckEnd');
  var panels = Array.prototype.slice.call(document.querySelectorAll('#deckCurProd .deck-prod'));
  var themeEl = document.getElementById('deckTheme');
  var countEl = document.getElementById('deckCount');
  var metaText = document.getElementById('deckMetaText');
  var likeBtn = document.getElementById('deckLikeBtn');
  var nextBtn = document.getElementById('deckNextBtn');
  var hintLike = document.getElementById('deckHintLike');
  var hintNext = document.getElementById('deckHintNext');
  var introEl = document.getElementById('deckIntro');
  var diLike = document.getElementById('diLike');
  var diNext = document.getElementById('diNext');
  var introTimers = [];
  var introPlayed = false;
  var reduceMotion = false;
  try { reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { /* ignore */ }
  function clearIntro() {
    introTimers.forEach(function (t) { clearTimeout(t); });
    introTimers = [];
    if (introEl) introEl.classList.remove('show');
    if (diLike) diLike.classList.remove('hot-like');
    if (diNext) diNext.classList.remove('hot-next');
  }
  // One short guided wiggle the first time the deck opens: the front
  // card leans right (いいね) then left (次へ) while the matching edge
  // chip and the usual drag hint light up in sync, so both swipe
  // directions read at a glance. It plays once per page load, and any
  // touch cancels it immediately. With reduced motion the chips are
  // shown statically instead of moving the card.
  function playIntro() {
    if (introPlayed || !introEl || idx >= cards.length) return;
    introPlayed = true;
    var front = cards[idx];
    var isSlide = front.getAttribute('data-dtype') === 'slide';
    introEl.classList.toggle('nextonly', !isSlide);
    introEl.classList.add('show');
    if (reduceMotion || !isSlide) {
      introTimers.push(setTimeout(clearIntro, 1500));
      return;
    }
    front.style.animation = 'none';
    function at(ms, fn) { introTimers.push(setTimeout(fn, ms)); }
    at(420, function () {
      if (cards[idx] !== front) return;
      front.style.transition = 'transform .42s ease';
      front.style.transform = 'translateX(36px) rotate(2.4deg)';
      hintLike.style.opacity = 0.95;
      if (diLike) diLike.classList.add('hot-like');
    });
    at(980, function () {
      if (cards[idx] !== front) return;
      front.style.transform = 'translateX(-36px) rotate(-2.4deg)';
      hintLike.style.opacity = 0;
      hintNext.style.opacity = 0.95;
      if (diLike) diLike.classList.remove('hot-like');
      if (diNext) diNext.classList.add('hot-next');
    });
    at(1540, function () {
      if (cards[idx] !== front) return;
      front.style.transform = '';
      hintNext.style.opacity = 0;
      if (diNext) diNext.classList.remove('hot-next');
    });
    at(1900, function () {
      front.style.transition = '';
      clearIntro();
    });
  }
  var totalSlides = 0;
  cards.forEach(function (c) { if (c.getAttribute('data-dtype') === 'slide') totalSlides++; });
  var idx = 0, busy = false, seen = 0, isOpen = false;

  function resetHints() { hintLike.style.opacity = 0; hintNext.style.opacity = 0; }
  function panelFor(card) {
    var p = card.getAttribute('data-panel');
    return p === null ? null : panels[Number(p)];
  }
  function curLikeBtn() {
    if (idx >= cards.length) return null;
    var panel = panelFor(cards[idx]);
    return panel ? panel.querySelector('[data-like]') : null;
  }
  function render() {
    resetHints();
    cards.forEach(function (c) {
      c.hidden = true;
      c.classList.remove('front', 'behind');
      c.style.transition = '';
      c.style.transform = '';
      c.style.opacity = '';
    });
    panels.forEach(function (p) { p.hidden = true; });
    if (idx >= cards.length) {
      endCard.hidden = false;
      themeEl.textContent = '';
      countEl.textContent = '';
      if (metaText) metaText.textContent = '';
      likeBtn.style.display = 'none';
      nextBtn.style.display = 'none';
      return;
    }
    endCard.hidden = true;
    var item = cards[idx];
    item.hidden = false;
    item.classList.add('front');
    var behind = cards[idx + 1];
    if (behind) { behind.hidden = false; behind.classList.add('behind'); }
    themeEl.textContent = item.getAttribute('data-theme') || '';
    if (item.getAttribute('data-dtype') === 'slide') {
      seen++;
      if (metaText) metaText.textContent = '右スワイプ＝いいね／左スワイプ＝次へ';
      countEl.textContent = seen + ' / ' + totalSlides;
      var panel = panelFor(item);
      if (panel) panel.hidden = false;
      likeBtn.style.display = '';
      nextBtn.style.display = '';
      var lb = curLikeBtn();
      var liked = !!(lb && lb.classList.contains('on'));
      likeBtn.textContent = liked ? '♥ いいね済み（次へ）' : '♡ いいねして次へ';
      likeBtn.classList.toggle('liked', liked);
    } else {
      countEl.textContent = '次の投稿';
      if (metaText) metaText.textContent = 'スワイプで次へすすむ';
      likeBtn.style.display = 'none';
      nextBtn.style.display = '';
    }
    for (var k = 1; k <= 2; k++) {
      var n = cards[idx + k];
      if (!n) continue;
      var im = n.querySelector('img');
      if (im && im.getAttribute('src')) { var pre = new Image(); pre.src = im.getAttribute('src'); }
    }
  }
  function advance(like) {
    if (busy || idx >= cards.length) return;
    clearIntro();
    resetHints();
    var item = cards[idx];
    var isSlide = item.getAttribute('data-dtype') === 'slide';
    if (like && isSlide) {
      var lb = curLikeBtn();
      if (lb && !lb.classList.contains('on')) lb.click();
    }
    busy = true;
    item.style.transition = 'transform .38s ease, opacity .38s ease';
    item.style.transform = 'translateX(' + (like ? 130 : -130) + '%) rotate(' + (like ? 8 : -8) + 'deg)';
    item.style.opacity = '0';
    setTimeout(function () { idx++; busy = false; render(); }, isSlide ? 395 : 60);
  }
  nextBtn.addEventListener('click', function () { advance(false); });
  likeBtn.addEventListener('click', function () { advance(true); });

  var sx = null, dx = 0;
  stage.addEventListener('pointerdown', function (e) {
    if (idx >= cards.length) return;
    clearIntro();
    if (!busy) {
      var f = cards[idx];
      f.style.transform = '';
      f.style.transition = '';
      resetHints();
    }
    sx = e.clientX; dx = 0;
    cards[idx].style.animation = 'none';
  });
  stage.addEventListener('pointermove', function (e) {
    if (sx === null || busy || idx >= cards.length) return;
    dx = e.clientX - sx;
    var front = cards[idx];
    front.style.transition = 'none';
    front.style.transform = 'translateX(' + dx + 'px) rotate(' + (dx / 20) + 'deg)';
    var p = Math.min(Math.abs(dx) / 90, 1);
    // Likes exist only on product slides: on divider (cover) cards a
    // right drag must never present or act as a like — it just moves
    // on to the next post, whichever way the card is dragged.
    var isSlide = cards[idx].getAttribute('data-dtype') === 'slide';
    var qLike = (isSlide && dx > 0) ? p : 0;
    hintLike.style.opacity = qLike;
    hintLike.style.transform = 'rotate(-8deg) scale(' + (0.85 + 0.15 * qLike) + ')';
    var qNext = isSlide ? (dx < 0 ? p : 0) : p;
    hintNext.style.opacity = qNext;
    hintNext.style.transform = 'rotate(8deg) scale(' + (0.85 + 0.15 * qNext) + ')';
  });
  function endDrag() {
    if (sx === null) return;
    var d = dx;
    sx = null; dx = 0;
    resetHints();
    if (idx >= cards.length) return;
    var isSlide = cards[idx].getAttribute('data-dtype') === 'slide';
    if (d > 55) { advance(isSlide); return; }
    if (d < -55) { advance(false); return; }
    var front = cards[idx];
    front.style.transition = 'transform .32s ease';
    front.style.transform = '';
    setTimeout(function () { front.style.transition = ''; }, 340);
  }
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);

  function openDeck(start) {
    idx = start; seen = 0; busy = false; isOpen = true;
    overlay.hidden = false;
    document.body.style.overflow = 'hidden';
    render();
    playIntro();
  }
  function closeDeck() {
    clearIntro();
    isOpen = false;
    overlay.hidden = true;
    document.body.style.overflow = document.querySelector('.modal-bg.open') ? 'hidden' : '';
    if (location.hash.indexOf('#post/') === 0) {
      history.replaceState(null, '', location.pathname + location.search);
    }
  }
  document.getElementById('deckClose').addEventListener('click', closeDeck);
  document.getElementById('deckEndClose').addEventListener('click', closeDeck);
  overlay.addEventListener('click', function (e) { if (e.target === overlay) closeDeck(); });
  document.addEventListener('keydown', function (e) {
    if (!isOpen) return;
    if (e.key === 'Escape') closeDeck();
    else if (e.key === 'ArrowRight') advance(false);
    else if (e.key === 'ArrowLeft' && !busy && idx > 0) { idx--; render(); }
  });

  var startByKey = {};
  document.querySelectorAll('[data-deck-open]').forEach(function (b) {
    startByKey[b.getAttribute('data-post-key')] = Number(b.getAttribute('data-deck-open'));
    b.addEventListener('click', function () {
      var key = b.getAttribute('data-post-key');
      history.replaceState(null, '', '#post/' + encodeURIComponent(key));
      openDeck(Number(b.getAttribute('data-deck-open')));
    });
  });
  function openFromHash() {
    if (location.hash.indexOf('#post/') !== 0) return;
    var key = location.hash.slice('#post/'.length);
    if (!key) return;
    try { key = decodeURIComponent(key); } catch (e) { /* keep raw */ }
    if (Object.prototype.hasOwnProperty.call(startByKey, key)) {
      if (!isOpen) openDeck(startByKey[key]);
      return;
    }
    var el = document.getElementById('post/' + key);
    if (el) el.scrollIntoView();
  }
  window.addEventListener('hashchange', openFromHash);
  document.querySelectorAll('[data-permalink]').forEach(function (a) {
    a.addEventListener('click', function () { setTimeout(openFromHash, 0); });
  });
  document.querySelectorAll('[data-copy-post]').forEach(function (b) {
    b.addEventListener('click', function () {
      var url = location.origin + location.pathname + '#post/' + encodeURIComponent(b.getAttribute('data-copy-post'));
      var old = b.textContent;
      function done() {
        b.textContent = 'コピーしました';
        setTimeout(function () { b.textContent = old; }, 1600);
      }
      function fallback() {
        var ta = document.createElement('textarea');
        ta.value = url;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); done(); } catch (e) { /* clipboard unavailable */ }
        document.body.removeChild(ta);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done).catch(fallback);
      } else { fallback(); }
    });
  });
  openFromHash();
})();
</script>`;

    // Head meta: the nine migrated tenants get the SPA-era head
    // (description / OGP / canonical / JSON-LD ProfilePage / favicon /
    // manifest / theme-color) and are indexable again, as they were
    // before the display switch. New posters keep the staged-rollout
    // noindex head.
    const meta = TENANT_META[poster.slug] || null;
    let headExtra;
    if (meta) {
      const pageUrl = `https://go.parumenn.com/${slugPath(poster.slug)}/`;
      const ld = {
        '@context': 'https://schema.org',
        '@type': 'ProfilePage',
        url: pageUrl,
        description: meta.description,
        mainEntity: {
          '@type': 'Person',
          name: poster.display_name,
          url: pageUrl,
          sameAs: sns.map((i) => safeUrl(i && i.url)).filter(Boolean),
        },
      };
      headExtra = `<meta name="description" content="${esc(meta.description)}">
<meta property="og:title" content="${esc(meta.ogTitle)}">
<meta property="og:description" content="${esc(meta.description)}">
<meta property="og:type" content="website">
<link rel="canonical" href="${pageUrl}">
<meta property="og:url" content="${pageUrl}">
<meta property="og:image" content="https://go.parumenn.com/${slugPath(poster.slug)}/assets/icon-256.jpg">
<link rel="manifest" href="/${slugPath(poster.slug)}/manifest.webmanifest">
<meta name="theme-color" content="${meta.themeColor}">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<link rel="icon" href="/${slugPath(poster.slug)}/favicon.ico" sizes="any">
<link rel="icon" type="image/png" href="/${slugPath(poster.slug)}/favicon.png">
<link rel="apple-touch-icon" href="/${slugPath(poster.slug)}/apple-touch-icon.png">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
`;
    } else {
      headExtra = `<meta name="theme-color" content="#FFF9F2">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" type="image/png" href="/favicon.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
`;
    }
    return {
      status: 200,
      html: pageShell({
        title: meta ? meta.ogTitle : `${poster.display_name} | テーマ on アイテム`,
        bodyHtml: bodyHtml + clickBeaconScript(poster.slug),
        headExtra,
        theme: meta ? meta.theme : null,
        noindex: !meta,
      }),
    };
  }

  async function renderOut(slug, productCode, via) {
    const poster = await loadActivePoster(slug);
    if (!poster) return null;
    const { rows } = await pool.query(
      `SELECT * FROM poster_products
       WHERE poster_id = $1 AND product_code = $2 AND status = 'active'`,
      [poster.id, String(productCode).toUpperCase()]
    );
    if (rows.length === 0) return null;
    const product = rows[0];
    // Each purchase link is gated on its own verdict: the primary link on
    // redirect_mode, the Amazon link on amazon_redirect_mode.
    const isAmazon = via === 'amazon';
    const mode = isAmazon
      ? (product.amazon_redirect_mode || 'interstitial')
      : (product.redirect_mode || 'interstitial');
    if (mode === 'blocked') return null;
    const target = safeUrl(isAmazon ? product.amazon_url : (product.affiliate_url || product.item_url));
    if (!target) return null;
    // Direct-verdict links skip the interstitial page entirely. This is
    // what makes the /<slug>/r/<code> short links behave like the tenant
    // SPA's #r/ route (immediate redirect to the affiliate URL) while the
    // per-link safety verdict still governs the outcome.
    if (mode === 'direct') return { status: 302, location: target };
    let host = '';
    try { host = new URL(target).hostname; } catch { host = ''; }

    const bodyHtml = `<div class="out-card">
<div style="font-size:13px;opacity:.7">${esc(poster.display_name)} さんの紹介リンク</div>
<h1 style="font-size:15px;font-weight:700;margin-top:8px">${esc(product.name)}</h1>
<p style="font-size:13px;line-height:1.7">外部サイトへ移動します。移動先は次のドメインです。</p>
<div class="dest">${esc(host)}</div>
<a class="buy" href="${esc(target)}" target="_blank" rel="${REL}">移動する</a>
<p style="font-size:12px;opacity:.7;line-height:1.7;margin-top:14px">リンク先は投稿者が登録したアフィリエイトリンクです。心当たりのないドメインが表示された場合は、移動せずこのページを閉じてください。</p>
<div style="margin-top:10px"><a href="/${slugPath(poster.slug)}/" style="color:inherit;font-size:13px">← ${esc(poster.display_name)} さんのページへ戻る</a></div>
</div>`;
    const outMeta = TENANT_META[slug] || null;
    return { status: 200, html: pageShell({ title: '外部サイトへの移動 | テーマ on アイテム', bodyHtml, theme: outMeta ? outMeta.theme : null }) };
  }

  return { renderPoster, renderOut };
}

module.exports = { createPublicPages };
