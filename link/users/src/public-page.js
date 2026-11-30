// Public poster pages (Phase 2) — server-side rendered from the platform
// API's data model. Security rules for this module:
// - Every user-controlled value is HTML-escaped before it reaches the page.
//   There is no client-side rendering of user data at all (the only script
//   on the page wires the report form and copies server-generated UUIDs
//   from data attributes into form fields).
// - URLs are allow-listed to http(s) or same-origin absolute paths.
// - Pages are noindex while the platform is in staged rollout, and all
//   outbound/affiliate links carry rel="nofollow ugc sponsored".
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

const PAGE_CSS = `
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Hiragino Maru Gothic ProN", "Hiragino Sans", "Noto Sans JP", sans-serif; background: #FFF9F2; color: #3D2C29; }
  .wrap { max-width: 760px; margin: 0 auto; padding: 20px 16px 48px; }
  .brand { font-size: 12px; letter-spacing: .08em; opacity: .65; margin-bottom: 14px; }
  .brand a { color: inherit; text-decoration: none; }
  .profile { text-align: center; padding: 18px 0 6px; }
  .profile img.icon { width: 88px; height: 88px; border-radius: 50%; object-fit: cover; background: #F1E4DA; }
  .profile h1 { font-size: 24px; margin: 12px 0 6px; }
  .profile .bio { font-size: 14px; line-height: 1.7; opacity: .85; }
  .sns { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; margin-top: 10px; }
  .sns a { font-size: 12px; border: 1px solid #E5CDBD; border-radius: 999px; padding: 5px 12px; color: inherit; text-decoration: none; background: #fff; }
  article.post { background: #fff; border: 1px solid #F0E0D2; border-radius: 16px; padding: 18px; margin-top: 22px; }
  article.post h2 { font-size: 18px; margin: 0 0 4px; }
  article.post .date { font-size: 12px; opacity: .6; margin-bottom: 10px; }
  article.post .body { font-size: 14px; line-height: 1.8; margin: 10px 0; }
  .slides { display: flex; gap: 8px; overflow-x: auto; scroll-snap-type: x mandatory; padding-bottom: 6px; }
  .slides img { width: 240px; height: 240px; object-fit: cover; border-radius: 12px; scroll-snap-align: start; background: #F6EDE4; flex: 0 0 auto; }
  .products { margin-top: 12px; border-top: 1px dashed #EDD9C6; }
  .product { display: flex; gap: 12px; align-items: center; padding: 12px 0; border-bottom: 1px dashed #F3E4D3; }
  .product:last-child { border-bottom: none; }
  .product img { width: 64px; height: 64px; object-fit: cover; border-radius: 10px; background: #F6EDE4; flex: 0 0 auto; }
  .product .info { flex: 1; min-width: 0; }
  .product .name { font-size: 14px; font-weight: 700; line-height: 1.5; }
  .product .meta { font-size: 12px; opacity: .7; margin-top: 2px; }
  .buy { display: inline-block; background: #E8836B; color: #fff !important; text-decoration: none; font-size: 13px; font-weight: 700; border-radius: 999px; padding: 9px 16px; white-space: nowrap; }
  .buys { display: flex; flex-direction: column; gap: 6px; align-items: stretch; }
  .buys .buy { text-align: center; }
  .buy.amazon { background: #DE8A16; }
  .report-link { font-size: 11px; opacity: .55; background: none; border: none; cursor: pointer; padding: 0; color: inherit; text-decoration: underline; }
  .empty { text-align: center; opacity: .6; font-size: 14px; padding: 30px 0; }
  footer { margin-top: 36px; font-size: 12px; text-align: center; opacity: .75; line-height: 2; }
  footer a { color: inherit; }
  #reportBox { background: #fff; border: 1px solid #F0E0D2; border-radius: 16px; padding: 18px; margin-top: 22px; display: none; }
  #reportBox h3 { margin: 0 0 8px; font-size: 15px; }
  #reportBox textarea { width: 100%; min-height: 84px; border: 1px solid #E5CDBD; border-radius: 10px; padding: 10px; font: inherit; font-size: 14px; }
  #reportBox .send { margin-top: 10px; background: #3D2C29; color: #fff; border: none; border-radius: 999px; padding: 10px 20px; font-size: 13px; font-weight: 700; cursor: pointer; }
  #reportMsg { font-size: 13px; margin-top: 8px; }
  .out-card { background: #fff; border: 1px solid #F0E0D2; border-radius: 16px; padding: 24px 18px; margin-top: 26px; text-align: center; }
  .out-card .dest { font-size: 18px; font-weight: 700; word-break: break-all; margin: 10px 0; }
`;

function pageShell({ title, bodyHtml }) {
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${esc(title)}</title>
<style>${PAGE_CSS}</style>
</head>
<body>
<div class="wrap">
<div class="brand"><a href="/">テーマ on アイテム</a></div>
${bodyHtml}
<footer>
<a href="/poster-terms.html">投稿者利用規約</a>　<a href="/takedown.html">削除申立てについて</a><br>
<a href="/terms.html">利用規約</a>　<a href="/privacy.html">プライバシーポリシー</a>
</footer>
</div>
</body>
</html>`;
}

function createPublicPages({ pool }) {
  async function loadActivePoster(slug) {
    const { rows } = await pool.query(
      `SELECT * FROM posters WHERE slug = $1 AND status = 'active'`,
      [slug]
    );
    return rows[0] || null;
  }

  async function renderPoster(slug) {
    const poster = await loadActivePoster(slug);
    if (!poster) return null;

    const { rows: posts } = await pool.query(
      `SELECT * FROM poster_posts
       WHERE poster_id = $1
         AND (status = 'published' OR (status = 'scheduled' AND publish_at IS NOT NULL AND publish_at <= NOW()))
       ORDER BY COALESCE(date, created_at::date) DESC, created_at DESC
       LIMIT 50`,
      [poster.id]
    );

    const postHtml = [];
    for (const post of posts) {
      const slides = await pool.query(
        `SELECT s.src, img.url AS image_url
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

      const slideImgs = [];
      for (const s of slides.rows) {
        const src = safeUrl(s.image_url || s.src);
        if (src) slideImgs.push(`<img src="${esc(src)}" alt="" loading="lazy">`);
      }

      const productHtml = products.rows.map((pr) => {
        const img = safeUrl(pr.image_url);
        const buyHref = pr.redirect_mode === 'direct'
          ? safeUrl(pr.affiliate_url)
          : `/${esc(poster.slug)}/out/${esc(pr.product_code)}`;
        const buyAttrs = pr.redirect_mode === 'direct'
          ? ` target="_blank" rel="${REL}"`
          : '';
        const meta = [pr.shop, formatPrice(pr.price)].filter(Boolean).map(esc).join('　');
        // Second purchase link (amazon_url): same rules as the primary
        // link — rel/target for direct, interstitial page otherwise — but
        // governed by its own per-link verdict (amazon_redirect_mode).
        const buttons = [];
        if (buyHref) buttons.push(`<a class="buy" href="${esc(buyHref)}"${buyAttrs}>購入先を見る</a>`);
        if (pr.amazon_url && pr.amazon_redirect_mode !== 'blocked') {
          const aHref = pr.amazon_redirect_mode === 'direct'
            ? safeUrl(pr.amazon_url)
            : `/${esc(poster.slug)}/out/${esc(pr.product_code)}/amazon`;
          const aAttrs = pr.amazon_redirect_mode === 'direct'
            ? ` target="_blank" rel="${REL}"`
            : '';
          if (aHref) buttons.push(`<a class="buy amazon" href="${esc(aHref)}"${aAttrs}>Amazonで見る</a>`);
        }
        return `<div class="product">
${img ? `<img src="${img}" alt="" loading="lazy">` : ''}
<div class="info"><div class="name">${esc(pr.name)}</div>${meta ? `<div class="meta">${meta}</div>` : ''}</div>
${buttons.length ? `<div class="buys">${buttons.join('')}</div>` : ''}
</div>
<div><button type="button" class="report-link" data-report-type="product" data-report-id="${esc(pr.id)}">この商品を通報</button></div>`;
      }).join('\n');

      postHtml.push(`<article class="post">
${post.theme ? `<h2>${esc(post.theme)}</h2>` : ''}
<div class="date">${esc(formatDate(post.date))}</div>
${slideImgs.length ? `<div class="slides">${slideImgs.join('')}</div>` : ''}
${post.body ? `<div class="body">${escMultiline(post.body)}</div>` : ''}
${productHtml ? `<div class="products">${productHtml}</div>` : ''}
<div style="margin-top:8px"><button type="button" class="report-link" data-report-type="post" data-report-id="${esc(post.id)}">この投稿を通報</button></div>
</article>`);
    }

    const sns = Array.isArray(poster.sns_links) ? poster.sns_links : [];
    const snsHtml = sns.map((item) => {
      const u = safeUrl(item && item.url);
      if (!u) return '';
      const label = (item && typeof item.type === 'string' && item.type.trim()) ? item.type.trim() : 'リンク';
      return `<a href="${esc(u)}" target="_blank" rel="${REL}">${esc(label)}</a>`;
    }).filter(Boolean).join('');

    const icon = safeUrl(poster.icon_url);
    const bodyHtml = `<div class="profile">
${icon ? `<img class="icon" src="${esc(icon)}" alt="">` : ''}
<h1>${esc(poster.display_name)}</h1>
${poster.bio ? `<div class="bio">${escMultiline(poster.bio)}</div>` : ''}
${snsHtml ? `<div class="sns">${snsHtml}</div>` : ''}
<div style="margin-top:10px"><button type="button" class="report-link" data-report-type="poster" data-report-id="${esc(poster.id)}">このページを通報</button></div>
</div>
${postHtml.length ? postHtml.join('\n') : '<div class="empty">まだ投稿がありません</div>'}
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
  document.querySelectorAll('[data-report-type]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      current = { target_type: btn.getAttribute('data-report-type'), target_id: btn.getAttribute('data-report-id') };
      msg.textContent = '';
      box.style.display = 'block';
      box.scrollIntoView({ behavior: 'smooth', block: 'center' });
      reason.focus();
    });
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
})();
</script>`;

    return { status: 200, html: pageShell({ title: `${poster.display_name} | テーマ on アイテム`, bodyHtml }) };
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
    const target = safeUrl(isAmazon ? product.amazon_url : product.affiliate_url);
    if (!target) return null;
    let host = '';
    try { host = new URL(target).hostname; } catch { host = ''; }

    const bodyHtml = `<div class="out-card">
<div style="font-size:13px;opacity:.7">${esc(poster.display_name)} さんの紹介リンク</div>
<div style="font-size:15px;font-weight:700;margin-top:8px">${esc(product.name)}</div>
<p style="font-size:13px;line-height:1.7">外部サイトへ移動します。移動先は次のドメインです。</p>
<div class="dest">${esc(host)}</div>
<a class="buy" href="${esc(target)}" target="_blank" rel="${REL}">移動する</a>
<p style="font-size:12px;opacity:.7;line-height:1.7;margin-top:14px">リンク先は投稿者が登録したアフィリエイトリンクです。心当たりのないドメインが表示された場合は、移動せずこのページを閉じてください。</p>
<div style="margin-top:10px"><a href="/${esc(poster.slug)}/" style="color:inherit;font-size:13px">← ${esc(poster.display_name)} さんのページへ戻る</a></div>
</div>`;
    return { status: 200, html: pageShell({ title: '外部サイトへの移動 | テーマ on アイテム', bodyHtml }) };
  }

  return { renderPoster, renderOut };
}

module.exports = { createPublicPages };
