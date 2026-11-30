// 投稿者コンソール (Phase 2)
// - ログインは item-users のセッション (iu_session Cookie) をそのまま使う。
// - 投稿者向け操作は /api/v1/platform/* をセッション認証で呼ぶ。
// - 運営セクションは link-auth の管理セッションがある場合だけ表示する
//   (/auth-api/platform-admin/* が 200 を返したときのみセクションを出す)。
// - ユーザーデータは必ず textContent / DOM API で描画する (innerHTML 不使用)。
'use strict';

const P = '/api/v1/platform';
const ADMIN_API = '/auth-api/platform-admin';

// ---------- Turnstile (poster creation only) ----------
// Site key comes from config.js (public value). When it is empty the
// widget is not rendered and the API call goes without a token; the
// server only enforces verification when TURNSTILE_SECRET_KEY is set.
const TS_SITE_KEY = (window.GO_CONSOLE_CONFIG && window.GO_CONSOLE_CONFIG.turnstileSiteKey) || '';
let tsWidgetId = null;
let tsScriptPromise = null;
function loadTurnstileScript() {
  if (window.turnstile) return Promise.resolve();
  if (!tsScriptPromise) {
    tsScriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.async = true;
      s.defer = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('turnstile_load_failed'));
      document.head.append(s);
    });
  }
  return tsScriptPromise;
}
async function renderTurnstile(container) {
  if (!TS_SITE_KEY || !container) return;
  try {
    await loadTurnstileScript();
    if (tsWidgetId !== null) return;
    tsWidgetId = window.turnstile.render(container, { sitekey: TS_SITE_KEY });
  } catch {
    // Widget failed to load: leave the form usable; the server decides
    // whether a token is mandatory (it is not, while the secret is unset).
  }
}
function turnstileToken() {
  if (!TS_SITE_KEY || tsWidgetId === null || !window.turnstile) return undefined;
  return window.turnstile.getResponse(tsWidgetId) || undefined;
}
function resetTurnstile() {
  if (tsWidgetId !== null && window.turnstile) {
    try { window.turnstile.reset(tsWidgetId); } catch { /* ignore */ }
  }
}

let ME = null;
let POSTER = null;
let PRODUCTS = [];
let POSTS = [];
let IMAGES = [];
let KEYS = [];

// ---------- DOM helpers ----------
function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v);
    }
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}
function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }
function field(labelText, input) {
  return h('div', null, h('label', null, labelText), input);
}
function textInput(value, attrs) {
  return h('input', { type: 'text', value: value ?? '', ...(attrs || {}) });
}
function msgBox() { return h('div', { class: 'msg' }); }
function errText(json, status) {
  if (json && json.error === 'url_blocked') return `URLが安全チェックでブロックされました (${json.field || ''}: ${(json.reasons || []).join(', ')})`;
  if (json && json.message) return json.message;
  if (json && json.reason && SLUG_REASON_MESSAGES[json.reason]) return SLUG_REASON_MESSAGES[json.reason];
  return (json && json.error) || `エラーが発生しました (${status})`;
}

// ---------- Slug validation (mirrors slugValidation in platform.js) ----------
// The slug becomes the public URL path, so only the URL-safe set from the
// poster terms (Article 3) is accepted. Messages mirror the server's
// SLUG_REASON_MESSAGES so both sides explain rejections identically.
const SLUG_REASON_MESSAGES = {
  empty: 'ユーザー名を入力してください',
  too_short: 'ユーザー名は3文字以上で入力してください',
  too_long: 'ユーザー名は30文字以内で入力してください',
  bad_chars: 'ユーザー名に使えるのは半角英小文字・数字・ハイフンだけです（日本語・全角文字・記号・スペースは使えません）',
  leading_hyphen: 'ユーザー名の先頭にハイフンは使えません',
  trailing_hyphen: 'ユーザー名の末尾にハイフンは使えません',
  consecutive_hyphens: 'ハイフンを2つ以上続けることはできません',
  reserved: 'このユーザー名は予約されているため使えません',
  taken: 'このユーザー名はすでに使われています',
};
function validateSlugFormat(v) {
  if (!v) return 'empty';
  if (v.length < 3) return 'too_short';
  if (v.length > 30) return 'too_long';
  if (!/^[a-z0-9-]+$/.test(v)) return 'bad_chars';
  if (v.startsWith('-')) return 'leading_hyphen';
  if (v.endsWith('-')) return 'trailing_hyphen';
  if (v.includes('--')) return 'consecutive_hyphens';
  return null;
}

// ---------- Image upload helper ----------
// Raw-bytes POST to the platform image API (same call the images tab
// uses). Resolves with the stored image record ({ id, url, ... }).
async function uploadImageFile(file) {
  const r = await fetch(`${P}/images`, {
    method: 'POST',
    headers: { 'X-Item-Client': '1', 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  });
  const json = await r.json().catch(() => ({}));
  if (r.status !== 201) throw new Error(errText(json, r.status));
  return json.image;
}

// Icon picker: file selection + live preview, no URL typing. The caller
// reads state.file (a File to upload after the poster exists / on save)
// and state.removed (profile modal's delete choice).
function iconPicker(currentUrl) {
  const state = { file: null, removed: false };
  const fileInput = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', style: 'display:none' });
  const previewBox = h('div', null);
  function drawPreview() {
    clear(previewBox);
    if (state.file) previewBox.append(h('img', { class: 'icon-preview', src: URL.createObjectURL(state.file), alt: '' }));
    else if (currentUrl && !state.removed) previewBox.append(h('img', { class: 'icon-preview', src: currentUrl, alt: '' }));
    else previewBox.append(h('div', { class: 'icon-placeholder' }, '未設定'));
  }
  drawPreview();
  fileInput.addEventListener('change', () => {
    state.file = (fileInput.files && fileInput.files[0]) || null;
    if (state.file) state.removed = false;
    drawPreview();
  });
  const el = h('div', { class: 'icon-row' }, previewBox,
    h('div', null,
      h('button', { class: 'btn sub small', onclick: () => fileInput.click() }, '画像を選ぶ'),
      h('div', { style: 'font-size:11px;opacity:.65;margin-top:6px;line-height:1.5' },
        'JPEG / PNG / WebP、最大6MB。アップロード時に WebP へ変換され、位置情報などのメタデータは除去されます。'),
      fileInput));
  return { el, state, redraw: drawPreview };
}

// ---------- API helpers ----------
async function api(method, path, body) {
  const r = await fetch(path, {
    method,
    headers: { 'X-Item-Client': '1', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await r.json().catch(() => ({}));
  return { status: r.status, json };
}
async function adminApi(method, path, body) {
  const r = await fetch(ADMIN_API + path, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await r.json().catch(() => ({}));
  return { status: r.status, json };
}

// ---------- Boot ----------
async function boot() {
  const gate = document.getElementById('gateCard');
  const me = await api('GET', '/api/v1/me');
  if (me.status !== 200) {
    clear(gate);
    gate.append(
      h('h2', null, 'ログインが必要です'),
      h('p', { style: 'font-size:13px;line-height:1.7' }, 'このコンソールは、テーマ on アイテムのアカウントでログインした方だけが使えます。トップページからログインしてから、もう一度開いてください。'),
      h('p', null, h('a', { href: '/' }, 'トップページへ')),
    );
    return;
  }
  ME = me.json.user || me.json;
  const pr = await api('GET', `${P}/me/poster`);
  if (pr.status === 200 && pr.json.poster) {
    POSTER = pr.json.poster;
    gate.classList.add('hidden');
    document.getElementById('app').classList.remove('hidden');
    await refreshAll();
    renderProfile();
    renderProducts();
    renderPosts();
    renderImages();
    renderKeys();
    probeOperator();
  } else {
    clear(gate);
    gate.append(...createPosterForm());
    renderTurnstile(document.getElementById('tsWidget'));
  }
}

function showCreateSuccess(poster, iconNote) {
  const gate = document.getElementById('gateCard');
  clear(gate);
  gate.append(
    h('h2', null, '投稿者ページを作成しました'),
    h('p', { style: 'font-size:13px;line-height:1.7' },
      'あなたの紹介ページが公開されました: ',
      h('b', null, `go.parumenn.com/${poster.slug}/`)),
    ...(iconNote ? [h('p', { class: 'msg err' }, iconNote)] : []),
    h('div', null,
      h('button', { class: 'btn', onclick: () => location.reload() }, 'コンソールを開く'),
      h('button', { class: 'btn sub', style: 'margin-left:8px', onclick: () => window.open(`/${poster.slug}/`, '_blank', 'noopener') }, '公開ページを見る')),
  );
}

function createPosterForm() {
  const slug = textInput('', { placeholder: '例: my-shop', autocomplete: 'off', spellcheck: 'false' });
  const slugStatus = h('div', { class: 'slug-status' }, '半角英小文字・数字・ハイフン、3〜30文字。ユーザー名は後から変更できません。');
  const slugUrl = h('div', { class: 'slug-url' }, '公開URL: go.parumenn.com/ユーザー名/');
  const name = textInput('');
  const bio = h('textarea', { maxlength: '2000' });
  const picker = iconPicker(null);
  const theme = textInput('');
  const agree = h('input', { type: 'checkbox' });
  const tsBox = TS_SITE_KEY ? h('div', { id: 'tsWidget', style: 'margin-top:14px' }) : null;
  const msg = msgBox();
  const submit = h('button', { class: 'btn', disabled: 'disabled' }, '投稿者ページを作成する');

  // Realtime slug feedback: local format rules first (same rules as the
  // server), then a debounced availability check against the API
  // (reserved / taken). The create button stays disabled until the slug
  // is known-good; if the check endpoint itself is unreachable we fall
  // back to format-only gating and let the server decide.
  let slugState = 'empty'; // empty | format | checking | ok | ng | unknown
  let slugTimer = null;
  let slugSeq = 0;
  function updateSlugStatus() {
    const raw = slug.value;
    const v = raw.trim().toLowerCase();
    const caseNote = /[A-Z]/.test(raw) ? ' ※大文字は小文字に変換されます' : '';
    slugUrl.textContent = v ? `公開URL: go.parumenn.com/${v}/` : '公開URL: go.parumenn.com/ユーザー名/';
    clearTimeout(slugTimer);
    if (!v) {
      slugState = 'empty';
      slugStatus.className = 'slug-status';
      slugStatus.textContent = '半角英小文字・数字・ハイフン、3〜30文字。ユーザー名は後から変更できません。';
      submit.disabled = true;
      return;
    }
    const fr = validateSlugFormat(v);
    if (fr) {
      slugState = 'format';
      slugStatus.className = 'slug-status ng';
      slugStatus.textContent = `✗ ${SLUG_REASON_MESSAGES[fr]}`;
      submit.disabled = true;
      return;
    }
    slugState = 'checking';
    slugStatus.className = 'slug-status checking';
    slugStatus.textContent = `使用できるか確認しています…${caseNote}`;
    submit.disabled = true;
    const seq = ++slugSeq;
    slugTimer = setTimeout(async () => {
      let r;
      try { r = await api('GET', `${P}/slug-check?slug=${encodeURIComponent(v)}`); }
      catch { r = { status: 0, json: {} }; }
      if (seq !== slugSeq) return;
      if (r.status !== 200) {
        slugState = 'unknown';
        slugStatus.className = 'slug-status';
        slugStatus.textContent = `形式はOKです（使用可否は作成時に最終確認されます）${caseNote}`;
        submit.disabled = false;
        return;
      }
      if (r.json.available) {
        slugState = 'ok';
        slugStatus.className = 'slug-status ok';
        slugStatus.textContent = `✓ このユーザー名は使えます${caseNote}`;
        submit.disabled = false;
      } else {
        slugState = 'ng';
        slugStatus.className = 'slug-status ng';
        slugStatus.textContent = `✗ ${r.json.message || SLUG_REASON_MESSAGES[r.json.reason] || 'このユーザー名は使えません'}`;
        submit.disabled = true;
      }
    }, 400);
  }
  slug.addEventListener('input', updateSlugStatus);

  let submitting = false;
  submit.addEventListener('click', async () => {
    if (submitting) return;
    msg.textContent = '';
    msg.className = 'msg';
    const fail = (text) => { msg.className = 'msg err'; msg.textContent = text; };
    if (!agree.checked) { fail('投稿者利用規約への同意が必要です'); return; }
    const slugVal = slug.value.trim().toLowerCase();
    const fr = validateSlugFormat(slugVal);
    if (fr) { fail(SLUG_REASON_MESSAGES[fr]); slug.focus(); return; }
    if (slugState === 'ng') { fail(slugStatus.textContent.replace(/^✗ /, '')); return; }
    if (!name.value.trim()) { fail('表示名を入力してください'); name.focus(); return; }
    submitting = true;
    submit.disabled = true;
    submit.textContent = '作成中…';
    try {
      const body = {
        slug: slugVal, display_name: name.value.trim(),
        bio: bio.value || null, icon_url: null,
        theme: theme.value.trim() || null, terms_agreed: true,
      };
      const token = turnstileToken();
      if (token) body.turnstile_token = token;
      const r = await api('POST', `${P}/poster`, body);
      if (r.status !== 201) {
        resetTurnstile();
        fail(r.status === 404
          ? 'サーバに接続できませんでした（投稿者機能が応答しません）。時間をおいてもう一度お試しください。'
          : errText(r.json, r.status));
        return;
      }
      POSTER = r.json.poster;
      // Icon: the upload API needs the poster to exist, so a file chosen
      // in the form is uploaded right after creation and set via PATCH.
      let iconNote = null;
      if (picker.state.file) {
        try {
          const image = await uploadImageFile(picker.state.file);
          const pr = await api('PATCH', `${P}/poster`, { icon_url: image.url });
          if (pr.status === 200) POSTER = pr.json.poster;
          else iconNote = 'ページは作成できましたが、アイコンの設定に失敗しました。コンソールのプロフィール編集から再設定してください。';
        } catch {
          iconNote = 'ページは作成できましたが、アイコンのアップロードに失敗しました。コンソールのプロフィール編集から再設定してください。';
        }
      }
      showCreateSuccess(POSTER, iconNote);
    } catch {
      fail('通信に失敗しました。接続を確認して、もう一度お試しください。');
    } finally {
      submitting = false;
      if (document.body.contains(submit)) {
        submit.disabled = slugState !== 'ok' && slugState !== 'unknown';
        submit.textContent = '投稿者ページを作成する';
      }
    }
  });

  const termsBox = h('div', { class: 'terms-box' },
    h('div', { class: 'terms-head' }, '投稿者利用規約への同意'),
    h('ul', null,
      h('li', null, '投稿内容（文章・画像・リンク・価格などの情報）についての責任は、投稿者にあります'),
      h('li', null, '他人の文章・画像の無断転載、権利侵害、虚偽や誇大な表現は禁止されています'),
      h('li', null, '規約違反や権利者からの申立てがあった場合、事前の通知なく投稿の非公開化や利用停止（BAN）などの措置を取ることがあります'),
      h('li', null, 'ユーザー名（URL）は原則として変更できません'),
    ),
    h('a', { class: 'terms-link', href: '/poster-terms.html', target: '_blank', rel: 'noopener' }, '投稿者利用規約の全文を読む →'),
    h('label', { class: 'terms-agree' }, agree, h('span', null, '上記の要点と利用規約の内容を確認し、同意します')),
  );

  return [
    h('h2', null, '投稿者ページを作成'),
    h('p', { style: 'font-size:13px;line-height:1.7' }, 'あなたの紹介ページが ', h('b', null, 'go.parumenn.com/ユーザー名/'), ' で公開されます。ユーザー名は後から変更できません。'),
    field('ユーザー名 (slug)', slug),
    slugStatus, slugUrl,
    field('表示名', name),
    field('プロフィール文', bio),
    field('アイコン画像 (任意)', picker.el),
    field('テーマ (任意)', theme),
    termsBox,
    ...(tsBox ? [tsBox] : []),
    submit, msg,
  ];
}

// ---------- Profile ----------
function openIconModal() {
  const picker = iconPicker(POSTER.icon_url || null);
  const msg = msgBox();
  const saveBtn = h('button', { class: 'btn' }, 'この内容で設定する');
  const removeBtn = h('button', { class: 'btn sub', style: 'margin-left:8px' }, 'アイコンを削除');
  let overlay;
  const close = () => { if (overlay) overlay.remove(); };
  removeBtn.addEventListener('click', () => {
    picker.state.file = null;
    picker.state.removed = true;
    picker.redraw();
    msg.textContent = '';
  });
  saveBtn.addEventListener('click', async () => {
    msg.textContent = '';
    msg.className = 'msg';
    if (!picker.state.file && !picker.state.removed) { close(); return; }
    saveBtn.disabled = true;
    saveBtn.textContent = picker.state.file ? 'アップロード中…' : '設定中…';
    try {
      let newUrl = null;
      if (picker.state.file) {
        const image = await uploadImageFile(picker.state.file);
        newUrl = image.url;
      }
      const r = await api('PATCH', `${P}/poster`, { icon_url: newUrl });
      if (r.status === 200) {
        POSTER = r.json.poster;
        close();
        renderProfile();
      } else {
        msg.className = 'msg err';
        msg.textContent = errText(r.json, r.status);
      }
    } catch (e) {
      msg.className = 'msg err';
      msg.textContent = (e && e.message) || 'アップロードに失敗しました';
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'この内容で設定する';
    }
  });
  overlay = h('div', { class: 'modal-overlay', onclick: (e) => { if (e.target === overlay) close(); } },
    h('div', { class: 'modal-card' },
      h('h2', null, 'アイコン画像を変更'),
      picker.el,
      h('div', { style: 'margin-top:16px' }, saveBtn, removeBtn,
        h('button', { class: 'btn sub', style: 'margin-left:8px', onclick: close }, 'キャンセル')),
      msg));
  document.body.append(overlay);
}

function renderProfile() {
  const card = document.getElementById('profileCard');
  clear(card);
  const name = textInput(POSTER.display_name);
  const bio = h('textarea', { maxlength: '2000' }, POSTER.bio || '');
  const theme = textInput(POSTER.theme || '');
  const sns = h('textarea', { placeholder: '1行に1件: 種類,URL (例: instagram,https://www.instagram.com/…)' },
    (POSTER.sns_links || []).map((s) => `${s.type || 'link'},${s.url}`).join('\n'));
  const msg = msgBox();
  const save = h('button', { class: 'btn', onclick: async () => {
    msg.textContent = '';
    msg.className = 'msg';
    const links = sns.value.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
      const i = l.indexOf(',');
      return i < 0 ? { type: 'link', url: l } : { type: l.slice(0, i).trim() || 'link', url: l.slice(i + 1).trim() };
    });
    const r = await api('PATCH', `${P}/poster`, {
      display_name: name.value.trim(), bio: bio.value || null,
      theme: theme.value.trim() || null,
      sns_links: links,
    });
    if (r.status === 200) { POSTER = r.json.poster; msg.textContent = '保存しました'; }
    else { msg.className = 'msg err'; msg.textContent = errText(r.json, r.status); }
  } }, '保存する');
  const iconView = h('div', { class: 'icon-row' },
    POSTER.icon_url
      ? h('img', { class: 'icon-preview', src: POSTER.icon_url, alt: '' })
      : h('div', { class: 'icon-placeholder' }, '未設定'),
    h('div', null,
      h('button', { class: 'btn sub small', onclick: openIconModal }, 'アイコンを変更'),
      h('div', { style: 'font-size:11px;opacity:.65;margin-top:6px;line-height:1.5' },
        '画像ファイルを選んでアップロードします（URLの直接入力はありません）。')));
  card.append(
    h('h2', null, 'プロフィール'),
    h('div', { class: 'meta', style: 'font-size:12px;opacity:.7' },
      `公開URL: go.parumenn.com/${POSTER.slug}/ (状態: ${POSTER.status} / プラン: ${POSTER.plan})`),
    field('表示名', name),
    field('プロフィール文', bio),
    field('アイコン画像', iconView),
    field('テーマ', theme),
    field('SNSリンク (種類,URL を1行に1件)', sns),
    save, msg,
  );
}

// ---------- Products ----------
let editingProductId = null;
function productForm() {
  const f = {
    name: textInput(''), price: h('input', { type: 'number', min: '0' }),
    shop: textInput(''), item_url: textInput(''), affiliate_url: textInput(''),
    amazon_url: textInput(''),
    image_url: textInput(''), jan: textInput(''), product_code: textInput('', { placeholder: '空欄で自動採番 (例: D01)' }),
  };
  const msg = msgBox();
  const title = h('h2', null, '商品を登録');
  const submit = h('button', { class: 'btn' }, '登録する');
  const cancel = h('button', { class: 'btn sub hidden', style: 'margin-left:8px' }, '編集をやめる');
  submit.addEventListener('click', async () => {
    msg.textContent = '';
    const body = {
      name: f.name.value.trim(),
      price: f.price.value === '' ? null : Number(f.price.value),
      shop: f.shop.value.trim() || null,
      item_url: f.item_url.value.trim() || null,
      affiliate_url: f.affiliate_url.value.trim(),
      amazon_url: f.amazon_url.value.trim() || null,
      image_url: f.image_url.value.trim() || null,
      jan: f.jan.value.trim() || null,
    };
    let r;
    if (editingProductId) {
      r = await api('PATCH', `${P}/products/${editingProductId}`, body);
    } else {
      if (f.product_code.value.trim()) body.product_code = f.product_code.value.trim();
      r = await api('POST', `${P}/products`, body);
    }
    if (r.status === 200 || r.status === 201) {
      editingProductId = null;
      await refreshProducts(); renderProducts(); renderPosts();
      msg.textContent = '保存しました';
    } else msg.textContent = errText(r.json, r.status);
  });
  cancel.addEventListener('click', () => { editingProductId = null; renderProducts(); });
  const form = h('div', { id: 'productForm' },
    title,
    field('商品名 *', f.name),
    h('div', { class: 'row' }, field('価格 (円)', f.price), field('ショップ', f.shop)),
    field('商品ページURL (item_url)', f.item_url),
    field('アフィリエイトリンク * (公式ツールで作成したURL)', f.affiliate_url),
    field('Amazonリンク (任意・第2購入リンク)', f.amazon_url),
    h('div', { class: 'row' }, field('商品画像URL', f.image_url), field('JANコード', f.jan)),
    field('商品コード (任意)', f.product_code),
    submit, cancel, msg,
  );
  form._fields = f; form._title = title; form._submit = submit; form._cancel = cancel; form._msg = msg;
  return form;
}
function renderProducts() {
  const card = document.getElementById('productsCard');
  clear(card);
  card.append(productForm());
  const list = h('div', null);
  for (const pr of PRODUCTS) {
    const acts = h('div', { class: 'acts' },
      h('button', { class: 'btn sub small', onclick: () => startEditProduct(pr) }, '編集'),
      h('button', { class: 'btn sub small', onclick: async () => {
        await api('PATCH', `${P}/products/${pr.id}`, { status: pr.status === 'active' ? 'hidden' : 'active' });
        await refreshProducts(); renderProducts();
      } }, pr.status === 'active' ? '非公開にする' : '公開する'),
      h('button', { class: 'btn danger small', onclick: async () => {
        if (!confirm('この商品を削除しますか？')) return;
        await api('DELETE', `${P}/products/${pr.id}`);
        await refreshProducts(); renderProducts(); renderPosts();
      } }, '削除'),
    );
    list.append(h('div', { class: 'item' },
      h('div', { class: 'ttl' }, `${pr.product_code} : ${pr.name}`),
      h('div', { class: 'meta' }, [
        `状態: ${pr.status} / 遷移: ${pr.redirect_mode || '-'}`,
        pr.amazon_url ? ` / Amazon: ${pr.amazon_redirect_mode || '-'}` : '',
        pr.price != null ? ` / ¥${Number(pr.price).toLocaleString('ja-JP')}` : '',
        pr.shop ? ` / ${pr.shop}` : '',
      ].join('')),
      acts,
    ));
  }
  if (!PRODUCTS.length) list.append(h('p', { style: 'font-size:13px;opacity:.7' }, 'まだ商品がありません。'));
  card.append(h('h2', { style: 'margin-top:22px' }, `商品一覧 (${PRODUCTS.length})`), list);
}
function startEditProduct(pr) {
  editingProductId = pr.id;
  const form = document.getElementById('productForm');
  if (!form) return;
  form._fields.name.value = pr.name || '';
  form._fields.price.value = pr.price ?? '';
  form._fields.shop.value = pr.shop || '';
  form._fields.item_url.value = pr.item_url || '';
  form._fields.affiliate_url.value = pr.affiliate_url || '';
  form._fields.amazon_url.value = pr.amazon_url || '';
  form._fields.image_url.value = pr.image_url || '';
  form._fields.jan.value = pr.jan || '';
  form._fields.product_code.value = pr.product_code || '';
  form._fields.product_code.disabled = true;
  form._title.textContent = `商品を編集 (${pr.product_code})`;
  form._submit.textContent = '更新する';
  form._cancel.classList.remove('hidden');
  form.scrollIntoView({ behavior: 'smooth' });
}

// ---------- Posts ----------
let editingPostId = null;
function slideRow(data) {
  const imgSel = h('select', null,
    h('option', { value: '' }, 'アップロード画像を使わない'),
    ...IMAGES.map((im) => h('option', { value: im.id }, `画像 ${im.id.slice(0, 8)}…`)));
  if (data && data.image_id) imgSel.value = data.image_id;
  const src = textInput(data && !data.image_id ? (data.src || '') : '', { placeholder: 'または画像URL / パス' });
  const prodSel = h('select', null,
    h('option', { value: '' }, '商品と紐付けない'),
    ...PRODUCTS.map((pr) => h('option', { value: pr.product_code }, `${pr.product_code} : ${pr.name}`)));
  if (data && data.product_id) prodSel.value = data.product_id;
  const row = h('div', { class: 'slide-row' },
    field('画像', imgSel), field('画像URL (直接指定)', src), field('紐付ける商品', prodSel),
    h('button', { class: 'btn danger small', onclick: () => row.remove() }, '行を削除'),
  );
  row._imgSel = imgSel; row._src = src; row._prodSel = prodSel;
  return row;
}
function postForm() {
  const f = {
    post_key: textInput('', { placeholder: '空欄で自動生成' }),
    date: h('input', { type: 'date' }),
    theme: textInput(''), body: h('textarea', null),
    instagram_url: textInput(''),
    status: h('select', null,
      ...['draft', 'idea', 'published', 'scheduled', 'hidden'].map((s) => h('option', { value: s }, s))),
    publish_at: h('input', { type: 'datetime-local' }),
  };
  const prodChecks = h('div', null, ...PRODUCTS.map((pr) => {
    const cb = h('input', { type: 'checkbox', value: pr.product_code });
    return h('label', { class: 'chk' }, cb, `${pr.product_code} : ${pr.name}`);
  }));
  const slidesBox = h('div', null);
  const addSlide = h('button', { class: 'btn sub small', style: 'margin-top:10px', onclick: () => slidesBox.append(slideRow(null)) }, 'スライド行を追加');
  const msg = msgBox();
  const title = h('h2', null, '投稿を作成');
  const submit = h('button', { class: 'btn' }, '作成する');
  const cancel = h('button', { class: 'btn sub hidden', style: 'margin-left:8px' }, '編集をやめる');
  submit.addEventListener('click', async () => {
    msg.textContent = '';
    const productIds = [...prodChecks.querySelectorAll('input[type=checkbox]:checked')].map((c) => c.value);
    const slides = [...slidesBox.querySelectorAll('.slide-row')].map((row) => {
      const s = {};
      if (row._imgSel.value) s.image_id = row._imgSel.value;
      else if (row._src.value.trim()) s.src = row._src.value.trim();
      if (row._prodSel.value) s.product_id = row._prodSel.value;
      return s;
    }).filter((s) => s.image_id || s.src || s.product_id);
    const body = {
      theme: f.theme.value.trim() || null,
      body: f.body.value || null,
      instagram_url: f.instagram_url.value.trim() || null,
      date: f.date.value || null,
      status: f.status.value,
      publish_at: f.publish_at.value ? new Date(f.publish_at.value).toISOString() : null,
      product_ids: productIds,
      slides,
    };
    let r;
    if (editingPostId) r = await api('PATCH', `${P}/posts/${editingPostId}`, body);
    else {
      if (f.post_key.value.trim()) body.post_key = f.post_key.value.trim();
      r = await api('POST', `${P}/posts`, body);
    }
    if (r.status === 200 || r.status === 201) {
      editingPostId = null;
      await refreshPosts(); renderPosts();
      msg.textContent = '保存しました';
    } else msg.textContent = errText(r.json, r.status);
  });
  cancel.addEventListener('click', () => { editingPostId = null; renderPosts(); });
  const form = h('div', { id: 'postForm' },
    title,
    h('div', { class: 'row' }, field('投稿キー (任意)', f.post_key), field('日付', f.date)),
    field('テーマ', f.theme),
    field('本文', f.body),
    field('Instagram投稿URL (任意)', f.instagram_url),
    h('div', { class: 'row' }, field('ステータス', f.status), field('予約公開日時 (scheduled のとき必須)', f.publish_at)),
    h('label', null, '紹介する商品'), prodChecks,
    h('label', null, 'スライド'), slidesBox, addSlide,
    h('div', null, submit, cancel), msg,
  );
  form._fields = f; form._prodChecks = prodChecks; form._slidesBox = slidesBox;
  form._title = title; form._submit = submit; form._cancel = cancel;
  return form;
}
function renderPosts() {
  const card = document.getElementById('postsCard');
  clear(card);
  card.append(postForm());
  const list = h('div', null);
  for (const post of POSTS) {
    list.append(h('div', { class: 'item' },
      h('div', { class: 'ttl' }, post.theme || '(テーマなし)'),
      h('div', { class: 'meta' }, [
        `キー: ${post.post_key} / 状態: ${post.status}`,
        post.date ? ` / ${String(post.date).slice(0, 10)}` : '',
        post.publish_at ? ` / 予約: ${String(post.publish_at).replace('T', ' ').slice(0, 16)}` : '',
        ` / 商品: ${(post.product_ids || []).join(', ') || 'なし'} / スライド: ${(post.slides || []).length}枚`,
      ].join('')),
      h('div', { class: 'acts' },
        h('button', { class: 'btn sub small', onclick: () => startEditPost(post) }, '編集'),
        h('button', { class: 'btn danger small', onclick: async () => {
          if (!confirm('この投稿を削除しますか？')) return;
          await api('DELETE', `${P}/posts/${post.id}`);
          await refreshPosts(); renderPosts();
        } }, '削除'),
      ),
    ));
  }
  if (!POSTS.length) list.append(h('p', { style: 'font-size:13px;opacity:.7' }, 'まだ投稿がありません。'));
  card.append(h('h2', { style: 'margin-top:22px' }, `投稿一覧 (${POSTS.length})`), list);
}
function startEditPost(post) {
  editingPostId = post.id;
  const form = document.getElementById('postForm');
  if (!form) return;
  const f = form._fields;
  f.post_key.value = post.post_key || '';
  f.post_key.disabled = true;
  f.date.value = post.date ? String(post.date).slice(0, 10) : '';
  f.theme.value = post.theme || '';
  f.body.value = post.body || '';
  f.instagram_url.value = post.instagram_url || '';
  f.status.value = post.status || 'draft';
  f.publish_at.value = post.publish_at ? String(post.publish_at).slice(0, 16) : '';
  form._prodChecks.querySelectorAll('input[type=checkbox]').forEach((cb) => {
    cb.checked = (post.product_ids || []).includes(cb.value);
  });
  clear(form._slidesBox);
  for (const s of post.slides || []) form._slidesBox.append(slideRow(s));
  form._title.textContent = `投稿を編集 (${post.post_key})`;
  form._submit.textContent = '更新する';
  form._cancel.classList.remove('hidden');
  form.scrollIntoView({ behavior: 'smooth' });
}

// ---------- Images ----------
function renderImages() {
  const card = document.getElementById('imagesCard');
  clear(card);
  const file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' });
  const msg = msgBox();
  const up = h('button', { class: 'btn', onclick: async () => {
    msg.textContent = '';
    msg.className = 'msg';
    const f0 = file.files && file.files[0];
    if (!f0) { msg.className = 'msg err'; msg.textContent = 'ファイルを選んでください'; return; }
    up.disabled = true;
    up.textContent = 'アップロード中…';
    try {
      await uploadImageFile(f0);
      await refreshImages(); renderImages(); renderPosts();
    } catch (e) {
      msg.className = 'msg err';
      msg.textContent = (e && e.message) || 'アップロードに失敗しました';
    } finally {
      up.disabled = false;
      up.textContent = 'アップロード';
    }
  } }, 'アップロード');
  const thumbs = h('div', { class: 'thumbs' }, ...IMAGES.map((im) => h('div', { class: 'thumb' },
    h('img', { src: im.url, alt: '' }),
    h('div', { class: 'meta' }, `${Math.round((im.bytes || 0) / 1024)} KB`),
    h('button', { class: 'btn danger small', onclick: async () => {
      if (!confirm('この画像を削除しますか？')) return;
      await api('DELETE', `${P}/images/${im.id}`);
      await refreshImages(); renderImages(); renderPosts();
    } }, '削除'),
  )));
  card.append(
    h('h2', null, '画像'),
    h('p', { style: 'font-size:12px;opacity:.7' }, 'JPEG / PNG / WebP、最大6MB。自動で WebP に変換され、位置情報などのメタデータは除去されます。'),
    field('画像ファイル', file), up, msg,
    IMAGES.length ? thumbs : h('p', { style: 'font-size:13px;opacity:.7' }, 'まだ画像がありません。'),
  );
}

// ---------- API keys ----------
function renderKeys() {
  const card = document.getElementById('keysCard');
  clear(card);
  const name = textInput('', { placeholder: 'キーの名前 (例: 日次ジョブ用)' });
  const msg = msgBox();
  const once = h('div', null);
  const issue = h('button', { class: 'btn', onclick: async () => {
    msg.textContent = ''; clear(once);
    const r = await api('POST', `${P}/api-keys`, { name: name.value.trim() || null });
    if (r.status === 201) {
      const keyVal = textInput(r.json.api_key.key, { readonly: 'readonly' });
      once.append(h('div', { class: 'keybox' },
        h('b', null, '新しいAPIキー (この画面でだけ表示されます)'),
        field('キー', keyVal),
        h('div', { style: 'font-size:12px' }, 'コピーして安全な場所に保管してください。再表示はできません。'),
      ));
      await refreshKeys(); renderKeys();
    } else msg.textContent = errText(r.json, r.status);
  } }, '発行する');
  const list = h('div', null, ...KEYS.map((k) => h('div', { class: 'item' },
    h('div', { class: 'ttl' }, k.name || '(名前なし)'),
    h('div', { class: 'meta' }, `${k.key_prefix}… / 作成: ${String(k.created_at).replace('T', ' ').slice(0, 16)}${k.revoked_at ? ' / 失効済み' : ''}${k.last_used_at ? ` / 最終利用: ${String(k.last_used_at).replace('T', ' ').slice(0, 16)}` : ''}`),
    k.revoked_at ? null : h('div', { class: 'acts' }, h('button', { class: 'btn danger small', onclick: async () => {
      if (!confirm('このAPIキーを失効しますか？')) return;
      await api('DELETE', `${P}/api-keys/${k.id}`);
      await refreshKeys(); renderKeys();
    } }, '失効する')),
  )));
  card.append(
    h('h2', null, 'APIキー'),
    h('p', { style: 'font-size:12px;opacity:.7' }, '自動化 (AIエージェント等) から投稿するためのキーです。発行・失効はログイン中のみ行えます。'),
    field('キーの名前', name), issue, msg, once,
    KEYS.length ? list : h('p', { style: 'font-size:13px;opacity:.7' }, '発行済みのキーはありません。'),
  );
}

// ---------- Operator (moderation) ----------
async function probeOperator() {
  const probe = await adminApi('GET', '/moderation-queue?status=open');
  if (probe.status !== 200) return; // 非運営者: セクション自体を出さない
  const card = document.getElementById('operatorCard');
  card.classList.remove('hidden');
  renderOperator(probe.json.queue || []);
}
function opActions(row) {
  const btns = [];
  const reload = async () => renderOperator();
  if (row.target_type === 'post' && row.target_id) {
    btns.push(h('button', { class: 'btn sub small', onclick: async () => { await adminApi('POST', `/posts/${row.target_id}/hide`, {}); reload(); } }, '投稿を非公開'));
    btns.push(h('button', { class: 'btn sub small', onclick: async () => { await adminApi('POST', `/posts/${row.target_id}/unhide`, {}); reload(); } }, '投稿を再公開'));
  }
  if (row.target_type === 'product' && row.target_id) {
    btns.push(h('button', { class: 'btn sub small', onclick: async () => { await adminApi('POST', `/products/${row.target_id}/hide`, {}); reload(); } }, '商品を非公開'));
    btns.push(h('button', { class: 'btn sub small', onclick: async () => { await adminApi('POST', `/products/${row.target_id}/unhide`, {}); reload(); } }, '商品を再公開'));
  }
  if (row.poster_id) {
    btns.push(h('button', { class: 'btn danger small', onclick: async () => {
      if (!confirm('この投稿者を停止 (BAN) しますか？全投稿が非公開になります。')) return;
      await adminApi('POST', `/posters/${row.poster_id}/suspend`, {}); reload();
    } }, '投稿者を停止'));
    btns.push(h('button', { class: 'btn sub small', onclick: async () => { await adminApi('POST', `/posters/${row.poster_id}/unsuspend`, {}); reload(); } }, '停止を解除'));
  }
  return btns;
}
async function renderOperator(prefetchedQueue) {
  const card = document.getElementById('operatorCard');
  clear(card);
  const qStatus = h('select', null,
    ...['open', 'actioned', 'dismissed'].map((s) => h('option', { value: s }, s)));
  const rStatus = h('select', null,
    ...['open', 'resolved', 'dismissed'].map((s) => h('option', { value: s }, s)));
  const qBox = h('div', null);
  const rBox = h('div', null);
  const loadQueue = async () => {
    clear(qBox);
    const r = await adminApi('GET', `/moderation-queue?status=${encodeURIComponent(qStatus.value)}`);
    const rows = (r.json && r.json.queue) || (qStatus.value === 'open' ? (prefetchedQueue || []) : []);
    if (!rows.length) { qBox.append(h('p', { style: 'font-size:13px;opacity:.7' }, '対象はありません。')); return; }
    const table = h('table', { class: 'op' },
      h('tr', null, h('th', null, '日時'), h('th', null, '種別'), h('th', null, '理由'), h('th', null, '操作')),
      ...rows.map((row) => h('tr', null,
        h('td', null, String(row.created_at || '').replace('T', ' ').slice(0, 16)),
        h('td', null, `${row.target_type} (${row.source})`),
        h('td', null, row.reason || ''),
        h('td', null, ...opActions(row)),
      )));
    qBox.append(table);
  };
  const loadReports = async () => {
    clear(rBox);
    const r = await adminApi('GET', `/reports?status=${encodeURIComponent(rStatus.value)}`);
    const rows = (r.json && r.json.reports) || [];
    if (!rows.length) { rBox.append(h('p', { style: 'font-size:13px;opacity:.7' }, '対象はありません。')); return; }
    const table = h('table', { class: 'op' },
      h('tr', null, h('th', null, '日時'), h('th', null, '対象'), h('th', null, '理由'), h('th', null, '対応')),
      ...rows.map((row) => {
        const sel = h('select', null,
          h('option', { value: 'resolved' }, '解決'),
          h('option', { value: 'dismissed' }, '却下'));
        const note = textInput('', { placeholder: '対応メモ' });
        const resolveBtn = h('button', { class: 'btn small', onclick: async () => {
          await adminApi('POST', `/reports/${row.id}/resolve`, { status: sel.value, resolution: note.value || null });
          loadReports(); loadQueue();
        } }, '記録する');
        return h('tr', null,
          h('td', null, String(row.created_at || '').replace('T', ' ').slice(0, 16)),
          h('td', null, row.target_type),
          h('td', null, row.reason || ''),
          h('td', null, sel, note, resolveBtn, ...opActions(row)),
        );
      }));
    rBox.append(table);
  };
  card.append(
    h('h2', null, '運営: モデレーション'),
    h('label', null, 'モデレーションキュー (状態)'), qStatus,
    h('button', { class: 'btn sub small', style: 'margin:8px 0', onclick: loadQueue }, '読み込む'), qBox,
    h('label', null, '通報一覧 (状態)'), rStatus,
    h('button', { class: 'btn sub small', style: 'margin:8px 0', onclick: loadReports }, '読み込む'), rBox,
  );
  loadQueue();
  loadReports();
}

// ---------- Data refresh ----------
async function refreshProducts() {
  const r = await api('GET', `${P}/products`);
  if (r.status === 200) PRODUCTS = r.json.products || [];
}
async function refreshPosts() {
  const r = await api('GET', `${P}/posts`);
  if (r.status === 200) POSTS = r.json.posts || [];
}
async function refreshImages() {
  const r = await api('GET', `${P}/me/images`);
  if (r.status === 200) IMAGES = r.json.images || [];
}
async function refreshKeys() {
  const r = await api('GET', `${P}/api-keys`);
  if (r.status === 200) KEYS = r.json.api_keys || [];
}
async function refreshAll() {
  await Promise.all([refreshProducts(), refreshPosts(), refreshImages(), refreshKeys()]);
}

boot().catch(() => {
  const gate = document.getElementById('gateCard');
  clear(gate);
  gate.append(h('h2', null, '読み込めませんでした'), h('p', { style: 'font-size:13px' }, '時間をおいて、もう一度開いてください。'));
});
