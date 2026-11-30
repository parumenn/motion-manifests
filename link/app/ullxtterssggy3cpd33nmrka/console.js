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
function helpText(t) { return h('div', { class: 'help' }, t); }
function ferrBox() { return h('div', { class: 'ferr' }); }
function fieldEx(labelText, input, help, ferr) {
  return h('div', null, h('label', null, labelText), input,
    help ? helpText(help) : null, ferr || null);
}
function setFieldError(input, ferr, text) {
  if (ferr) ferr.textContent = text || '';
  if (input) input.classList.toggle('invalid', !!text);
}
function looksLikeUrl(v) {
  if (!v) return false;
  try { const u = new URL(v); return u.protocol === 'http:' || u.protocol === 'https:'; } catch { return false; }
}
// Shop name from a URL's domain (used for the product form's automatic
// shop detection and, server-side rendering permitting, button labels).
function detectShop(url) {
  if (!url) return null;
  let host = '';
  try { host = new URL(url).hostname.toLowerCase(); } catch { return null; }
  if (/(^|\.)rakuten\.co\.jp$/.test(host) || /(^|\.)r10\.to$/.test(host)) return '楽天市場';
  if (/(^|\.)amazon\.co\.jp$/.test(host) || host === 'amzn.to' || host === 'amzn.asia' || /(^|\.)amazon\.com$/.test(host)) return 'Amazon';
  if (/(^|\.)yahoo\.co\.jp$/.test(host)) return 'Yahoo!ショッピング';
  return null;
}
const POST_STATUS_LABELS = {
  draft: '下書き', idea: 'アイデア', published: '公開', scheduled: '予約公開', hidden: '非公開',
};
function textInput(value, attrs) {
  return h('input', { type: 'text', value: value ?? '', ...(attrs || {}) });
}
function msgBox() { return h('div', { class: 'msg' }); }
// Server error codes -> plain Japanese that says what to fix. Raw codes
// are never shown to posters (support can still see them in the network
// log / server audit). Keep this table in sync with platform.js.
const ERROR_MESSAGES = {
  'Invalid name': '商品名を入力してください（100文字以内）',
  'Invalid price': '価格は0以上の整数（円）で入力してください',
  'Invalid affiliate_url': 'アフィリエイトリンクのURLが正しく読み取れませんでした。https:// から始まる完全なURLを、公式ツールで作成したまま貼ってください',
  'Invalid item_url': '商品ページのURLが正しく読み取れませんでした。https:// から始まる完全なURLを貼ってください（不要なら空欄にしてください）',
  'Invalid amazon_url': 'AmazonリンクのURLが正しく読み取れませんでした。https:// から始まる完全なURLを貼ってください（不要なら空欄にしてください）',
  'Invalid image_url': '商品画像の設定に失敗しました。画像をアップロードし直してください',
  'Invalid shop': 'ショップ名が長すぎます（100文字以内）',
  'Invalid jan': 'JANコードが長すぎます（32文字以内）',
  'Invalid product_code': '商品コードに使えるのは半角英数字だけです（8文字以内）',
  'Product code already exists': 'この商品コードはすでに使われています。別のコードにするか、空欄にして自動で決めてください',
  'Product quota exceeded': '商品の登録上限に達しています。これ以上は登録できません',
  'Product not found': '商品が見つかりませんでした（削除された可能性があります）',
  'Invalid display_name': '表示名を入力してください（100文字以内）',
  'Invalid bio': 'プロフィール文が長すぎます（2000文字以内）',
  'Invalid icon_url': 'アイコン画像の設定に失敗しました。画像をアップロードし直してください',
  'Invalid theme': 'テーマ／タイトルが長すぎます',
  'Invalid sns_links': 'SNSリンクの内容を確認してください',
  'Terms agreement required': '投稿者利用規約への同意が必要です',
  'Poster already exists': 'あなたの投稿者ページはすでに作成されています',
  'Poster or slug already exists': 'このユーザー名はすでに使われています',
  'Slug cannot be changed': 'ユーザー名は変更できません',
  'Poster not found': '投稿者ページが見つかりませんでした',
  'Poster is not active': 'このアカウントは現在利用を停止されているため、操作できません',
  'Session required': 'この操作にはログインが必要です。トップページでログインし直してください',
  'Invalid post_key': '投稿IDに使えるのは半角英数字とハイフン・アンダースコアだけです（64文字以内）',
  'Post key already exists': 'この投稿IDはすでに使われています。別のIDにしてください',
  'Invalid body': '本文が長すぎます',
  'Invalid instagram_url': 'Instagram投稿URLが正しく読み取れませんでした。https:// から始まる完全なURLを貼ってください（不要なら空欄にしてください）',
  'Invalid date': '日付の形式が正しくありません',
  'Invalid status': '公開状態の指定が正しくありません',
  'Invalid publish_at': '予約公開日時の形式が正しくありません',
  'publish_at required for scheduled': '予約公開には、予約公開日時を指定してください',
  'Post quota exceeded': '投稿の作成上限に達しています',
  'Post not found': '投稿が見つかりませんでした（削除された可能性があります）',
  'invalid_product_ids': '紹介する商品の指定が正しくありません',
  'unknown_product': '指定した商品が見つかりませんでした。商品を登録し直してから投稿してください',
  'invalid_slides': 'スライドの内容が正しくありません。画像の選び直しをしてください',
  'unknown_image': '指定した画像が見つかりませんでした。画像をアップロードし直してください',
  'Storage quota exceeded': '画像の保存容量の上限に達しています。不要な画像を削除してください',
  'empty': '画像ファイルが空です。別の画像を選んでください',
  'too_large': '画像が大きすぎます。6MB以下の画像を選んでください',
  'unsupported_format': '対応していない画像形式です。JPEG / PNG / WebP の画像を選んでください',
  'format_mismatch': '画像ファイルの形式が申告と一致しませんでした。別の画像を選んでください',
  'dimensions_too_large': '画像のサイズ（縦横）が大きすぎます。小さい画像を選んでください',
  'decode_failed': '画像を読み取れませんでした。別の画像を選んでください',
  'sharp_unavailable': '画像の処理に失敗しました。時間をおいてもう一度お試しください',
  'API key not found': 'APIキーが見つかりませんでした',
  'Invalid resolution': '対応結果の指定が正しくありません',
  'Invalid target_type': '通報の対象の指定が正しくありません',
  'Invalid target_id': '通報の対象の指定が正しくありません',
  'Invalid reason': '理由を入力してください',
  'Report not found': '通報が見つかりませんでした',
  'Target not found': '対象が見つかりませんでした',
  'Invalid user_id': 'ユーザー指定が正しくありません',
  'User not found': 'ユーザーが見つかりませんでした',
  'Invalid slug': 'ユーザー名の形式が正しくありません',
  'Nothing to update': '変更する内容がありません',
  'Not found': '対象が見つかりませんでした',
  'Image not found': '画像が見つかりませんでした',
  'Forbidden': 'この操作は許可されていません',
  'Unauthorized': 'ログインの有効期限が切れています。トップページでログインし直してください',
  'Too many requests': '操作が集中しています。少し時間をおいてもう一度お試しください',
  'turnstile_token_required': '認証（Turnstile）が完了していません。画面の認証チェックが終わってから、もう一度押してください',
  'turnstile_failed': '認証（Turnstile）に失敗しました。ページを再読み込みしてもう一度お試しください',
  'turnstile_unreachable': '認証サーバに接続できませんでした。時間をおいてもう一度お試しください',
  'feed_refresh_failed': '安全チェック情報の更新に失敗しました',
};
const URL_FIELD_LABELS = {
  item_url: '商品ページのURL', affiliate_url: 'アフィリエイトリンク',
  amazon_url: 'Amazonリンク', icon_url: 'アイコン画像', image_url: '商品画像',
};
const URL_BLOCK_REASONS = {
  invalid_url: 'URLの形式が正しくありません。https:// から始まる完全なURLを貼ってください',
  blocked_host: 'このリンク先は安全のため使えません',
  not_https: 'http:// のリンクは使えません。https:// のリンクにしてください',
};
function errText(json, status) {
  if (json && json.error === 'url_blocked') {
    const fieldLabel = URL_FIELD_LABELS[json.field] || 'URL';
    const reasons = (json.reasons || []).map((r) => URL_BLOCK_REASONS[r] || '危険なリンクの可能性があるため使えませんでした');
    return `${fieldLabel}が使えませんでした。${[...new Set(reasons)].join('／')}。別のリンクに変えてください`;
  }
  if (json && json.message) return json.message;
  if (json && json.reason && SLUG_REASON_MESSAGES[json.reason]) return SLUG_REASON_MESSAGES[json.reason];
  if (json && json.error && ERROR_MESSAGES[json.error]) return ERROR_MESSAGES[json.error];
  if (status === 401) return ERROR_MESSAGES['Unauthorized'];
  if (status === 429) return ERROR_MESSAGES['Too many requests'];
  return 'うまくいきませんでした。入力内容を確認して、もう一度お試しください';
}

// ---------- Slug validation (mirrors slugValidation in platform.js) ----------
// The slug becomes the public URL path, so only the URL-safe set from the
// poster terms (Article 3) is accepted. Messages mirror the server's
// SLUG_REASON_MESSAGES so both sides explain rejections identically.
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
function validateSlugFormat(v) {
  if (!v) return 'empty';
  if (v.length < 3) return 'too_short';
  if (v.length > 30) return 'too_long';
  if (!/^[a-z0-9\u3041-\u3096\u30a1-\u30f6\u30fc\u30fb\u3005\u4e00-\u9fff-]+$/.test(v)) return 'bad_chars';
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
    renderGuide();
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
  const slug = textInput('', { placeholder: '例: my-shop / てづくり雑貨', autocomplete: 'off', spellcheck: 'false' });
  const slugStatus = h('div', { class: 'slug-status' }, '半角英小文字・数字・ハイフンと日本語（ひらがな・カタカナ・漢字）が使えます。3〜30文字。ユーザー名は後から変更できません。');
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
      slugStatus.textContent = '半角英小文字・数字・ハイフンと日本語（ひらがな・カタカナ・漢字）が使えます。3〜30文字。ユーザー名は後から変更できません。';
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
    h('p', { style: 'font-size:13px;line-height:1.7' }, 'ページを作ると、おすすめ商品の紹介投稿を作って、Instagramのプロフィールなどから見に来てもらえるようになります。日本語のユーザー名もそのままURLにできます。'),
    field('ユーザー名 (slug)', slug),
    slugStatus, slugUrl,
    fieldEx('表示名', name, '公開ページに表示されるあなたの名前です'),
    fieldEx('プロフィール文', bio, '公開ページのプロフィール欄に表示されます'),
    field('アイコン画像 (任意)', picker.el),
    fieldEx('テーマ (任意)', theme, 'あなたのページのテーマです（例: 在宅ワークグッズ）'),
    termsBox,
    ...(tsBox ? [tsBox] : []),
    submit, msg,
  ];
}

// ---------- Usage guide ----------
function renderGuide() {
  const app = document.getElementById('app');
  if (!app || document.getElementById('guideCard')) return;
  const g = h('section', { class: 'card', id: 'guideCard' },
    h('h2', null, '使い方（3ステップ）'),
    h('div', { class: 'steps' },
      h('div', { class: 'step' }, h('b', null, '① 商品を登録する'),
        '下の「商品」から、紹介したい商品とアフィリエイトリンクを登録します。'),
      h('div', { class: 'step' }, h('b', null, '② 投稿を作る'),
        '「投稿」で、登録した商品と画像を組み合わせて投稿を作ります。'),
      h('div', { class: 'step' }, h('b', null, '③ 公開して確認する'),
        '投稿の状態を「公開」にすると、あなたのページに表示されます。')),
    h('p', { class: 'help' }, 'あなたの公開ページ: ',
      h('a', { href: `/${encodeURIComponent(POSTER.slug)}/`, target: '_blank', rel: 'noopener' },
        `go.parumenn.com/${POSTER.slug}/`),
      '（InstagramのプロフィールなどにこのURLを貼って使います）'),
  );
  app.prepend(g);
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

const SNS_TYPES = [
  ['instagram', 'Instagram'], ['x', 'X（旧Twitter）'], ['tiktok', 'TikTok'],
  ['youtube', 'YouTube'], ['link', 'その他のリンク'],
];
function snsRow(data) {
  const sel = h('select', null, ...SNS_TYPES.map(([v, l]) => h('option', { value: v }, l)));
  if (data && data.type) sel.value = SNS_TYPES.some(([v]) => v === data.type) ? data.type : 'link';
  const url = textInput(data ? (data.url || '') : '', { placeholder: 'https://…' });
  const row = h('div', { class: 'sns-row' }, sel, url,
    h('button', { class: 'btn danger small', onclick: () => row.remove() }, '削除'));
  row._sel = sel; row._url = url;
  return row;
}
function renderProfile() {
  const card = document.getElementById('profileCard');
  clear(card);
  const name = textInput(POSTER.display_name);
  const bio = h('textarea', { maxlength: '2000' }, POSTER.bio || '');
  const theme = textInput(POSTER.theme || '', { placeholder: '例: 在宅ワークグッズ' });
  const snsBox = h('div', null, ...(POSTER.sns_links || []).map((s) => snsRow(s)));
  const addSns = h('button', { class: 'btn sub small', style: 'margin-top:8px', onclick: () => snsBox.append(snsRow(null)) }, 'SNSリンクを追加');
  const msg = msgBox();
  const save = h('button', { class: 'btn', onclick: async () => {
    msg.textContent = '';
    msg.className = 'msg';
    const links = [];
    for (const row of snsBox.querySelectorAll('.sns-row')) {
      const u = row._url.value.trim();
      if (!u) continue;
      if (!looksLikeUrl(u)) {
        msg.className = 'msg err';
        msg.textContent = 'SNSリンクのURLが正しく読み取れませんでした。https:// から始まる完全なURLを貼ってください';
        row._url.focus();
        return;
      }
      links.push({ type: row._sel.value, url: u });
    }
    const r = await api('PATCH', `${P}/poster`, {
      display_name: name.value.trim(), bio: bio.value || null,
      theme: theme.value.trim() || null,
      sns_links: links,
    });
    if (r.status === 200) { POSTER = r.json.poster; msg.className = 'msg ok'; msg.textContent = '保存しました'; }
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
      `公開URL: go.parumenn.com/${POSTER.slug}/ (状態: ${POSTER.status === 'active' ? '公開中' : '利用停止中'})`),
    field('表示名', name),
    fieldEx('プロフィール文', bio, '公開ページのプロフィール欄に表示されます'),
    field('アイコン画像', iconView),
    fieldEx('テーマ', theme, 'あなたのページのテーマです（例: 在宅ワークグッズ）。ページの見出しなどに使われます'),
    h('div', null, h('label', null, 'SNSリンク'), snsBox, addSns,
      helpText('Instagramなどを登録すると、公開ページからリンクされます')),
    h('div', null, save,
      h('button', { class: 'btn sub', style: 'margin-left:8px', onclick: () => window.open(`/${encodeURIComponent(POSTER.slug)}/`, '_blank', 'noopener') }, '公開ページを見る')),
    msg,
  );
}

// ---------- Products ----------
let editingProductId = null;
const KNOWN_SHOPS = ['楽天市場', 'Amazon', 'Yahoo!ショッピング'];
function productImagePicker() {
  const state = { file: null, url: null };
  const fileInput = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', style: 'display:none' });
  const previewBox = h('div', null);
  function draw() {
    clear(previewBox);
    if (state.file) previewBox.append(h('img', { class: 'prod-preview', src: URL.createObjectURL(state.file), alt: '' }));
    else if (state.url) previewBox.append(h('img', { class: 'prod-preview', src: state.url, alt: '' }));
    else previewBox.append(h('div', { class: 'icon-placeholder' }, '未設定'));
  }
  draw();
  fileInput.addEventListener('change', () => {
    state.file = (fileInput.files && fileInput.files[0]) || null;
    draw();
  });
  const el = h('div', { class: 'icon-row' }, previewBox,
    h('div', null,
      h('button', { class: 'btn sub small', onclick: () => fileInput.click() }, '画像を選ぶ'),
      h('div', { style: 'font-size:11px;opacity:.65;margin-top:6px;line-height:1.5' },
        'JPEG / PNG / WebP、最大6MB。アップロード時に WebP へ変換され、メタデータは除去されます。'),
      fileInput));
  return { el, state, setUrl(u) { state.url = u || null; state.file = null; draw(); } };
}
function productForm() {
  const f = {
    name: textInput('', { placeholder: '例: 卓上クリーナー' }),
    price: h('input', { type: 'number', min: '0', placeholder: '例: 1580' }),
    item_url: textInput('', { placeholder: 'https://…' }),
    affiliate_url: textInput('', { placeholder: 'https://…' }),
    amazon_url: textInput('', { placeholder: 'https://…' }),
    jan: textInput(''),
    product_code: textInput('', { placeholder: '空欄で自動 (例: D01)' }),
  };
  const ferr = { name: ferrBox(), price: ferrBox(), affiliate_url: ferrBox(), amazon_url: ferrBox(), item_url: ferrBox() };
  const imgPicker = productImagePicker();
  // Shop: detected from the pasted URLs; a manual select appears only
  // when detection cannot tell (the poster never types a shop name).
  const shopNote = h('div', { class: 'shop-note' }, 'アフィリエイトリンクを貼ると、ショップは自動で判定されます');
  const shopSel = h('select', { class: 'hidden' },
    h('option', { value: '' }, 'ショップを選ぶ（任意）'),
    ...KNOWN_SHOPS.map((s) => h('option', { value: s }, s)),
    h('option', { value: '__other' }, 'その他'));
  let detectedShop = null;
  let existingShop = null;
  function updateShop() {
    detectedShop = detectShop(f.affiliate_url.value.trim())
      || detectShop(f.item_url.value.trim()) || detectShop(f.amazon_url.value.trim());
    const anyUrl = f.affiliate_url.value.trim() || f.item_url.value.trim() || f.amazon_url.value.trim();
    clear(shopNote);
    if (detectedShop) {
      shopNote.append('ショップ: ', h('b', null, detectedShop), '（URLから自動で判定しました）');
      shopSel.classList.add('hidden');
    } else if (anyUrl) {
      shopNote.textContent = 'ショップが自動で分かりませんでした。分かれば選んでください（空欄でも登録できます）';
      shopSel.classList.remove('hidden');
    } else {
      shopNote.textContent = 'アフィリエイトリンクを貼ると、ショップは自動で判定されます';
      shopSel.classList.add('hidden');
    }
  }
  [f.affiliate_url, f.item_url, f.amazon_url].forEach((el) => el.addEventListener('input', updateShop));
  function effectiveShop() {
    if (detectedShop) return detectedShop;
    const v = shopSel.value;
    if (v && v !== '__other') return v;
    if (v === '__other') return existingShop;
    return existingShop;
  }
  const msg = msgBox();
  const title = h('h2', null, '商品を登録');
  const submit = h('button', { class: 'btn' }, '登録する');
  const cancel = h('button', { class: 'btn sub hidden', style: 'margin-left:8px' }, '編集をやめる');
  submit.addEventListener('click', async () => {
    msg.textContent = '';
    msg.className = 'msg';
    setFieldError(f.name, ferr.name); setFieldError(f.price, ferr.price);
    setFieldError(f.affiliate_url, ferr.affiliate_url);
    setFieldError(f.amazon_url, ferr.amazon_url); setFieldError(f.item_url, ferr.item_url);
    let firstBad = null;
    const bad = (input, box, text) => { setFieldError(input, box, text); if (!firstBad) firstBad = input; };
    if (!f.name.value.trim()) bad(f.name, ferr.name, '商品名を入力してください');
    if (f.price.value === '' || Number.isNaN(Number(f.price.value))) bad(f.price, ferr.price, '価格を入力してください（数字のみ）');
    else if (!Number.isInteger(Number(f.price.value)) || Number(f.price.value) < 0) bad(f.price, ferr.price, '価格は0以上の整数（円）で入力してください');
    const aff = f.affiliate_url.value.trim();
    if (!aff) bad(f.affiliate_url, ferr.affiliate_url, 'アフィリエイトリンクを貼ってください');
    else if (!looksLikeUrl(aff)) bad(f.affiliate_url, ferr.affiliate_url, 'URLが正しく読み取れません。https:// から始まる完全なURLを、公式ツールで作成したまま貼ってください');
    const amz = f.amazon_url.value.trim();
    if (amz && !looksLikeUrl(amz)) bad(f.amazon_url, ferr.amazon_url, 'URLが正しく読み取れません。https:// から始まる完全なURLを貼ってください（不要なら空欄にしてください）');
    const itu = f.item_url.value.trim();
    if (itu && !looksLikeUrl(itu)) bad(f.item_url, ferr.item_url, 'URLが正しく読み取れません。https:// から始まる完全なURLを貼ってください（不要なら空欄にしてください）');
    if (firstBad) { firstBad.focus(); return; }
    submit.disabled = true;
    submit.textContent = '保存中…';
    try {
      let imageUrl = imgPicker.state.url || null;
      if (imgPicker.state.file) {
        const image = await uploadImageFile(imgPicker.state.file);
        imageUrl = image.url;
      }
      const body = {
        name: f.name.value.trim(),
        price: Number(f.price.value),
        shop: effectiveShop(),
        item_url: itu || null,
        affiliate_url: aff,
        amazon_url: amz || null,
        image_url: imageUrl,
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
        const nf = document.getElementById('productForm');
        if (nf && nf._msg) { nf._msg.className = 'msg ok'; nf._msg.textContent = '保存しました'; }
      } else {
        msg.className = 'msg err';
        msg.textContent = errText(r.json, r.status);
      }
    } catch (e) {
      msg.className = 'msg err';
      msg.textContent = (e && e.message) || '保存に失敗しました。時間をおいてもう一度お試しください';
    } finally {
      if (document.body.contains(submit)) {
        submit.disabled = false;
        submit.textContent = editingProductId ? '更新する' : '登録する';
      }
    }
  });
  cancel.addEventListener('click', () => { editingProductId = null; renderProducts(); });
  const adv = h('details', { class: 'adv' },
    h('summary', null, '詳細設定（任意）'),
    fieldEx('JANコード', f.jan, '同じ商品を他の投稿者の商品とまとめて、価格の値下がり通知などに使うための共通番号です。分からなければ空欄でかまいません'),
    fieldEx('商品コード', f.product_code, '公開ページで商品を指す短いIDです。空欄なら自動で決まります。Instagramの投稿で「D01で検索してね」のように案内できます'),
  );
  const form = h('div', { id: 'productForm' },
    title,
    h('p', { class: 'help', style: 'margin-top:0' }, '紹介したい商品を登録します。必須は「商品名」「価格」「アフィリエイトリンク」の3つだけです。'),
    fieldEx('商品名 *', f.name, '公開ページに表示される名前です', ferr.name),
    fieldEx('価格（円）*', f.price, '税込価格を数字だけで入力してください', ferr.price),
    fieldEx('アフィリエイトリンク *', f.affiliate_url,
      '楽天アフィリエイトやAmazonアソシエイトなど、公式ツールで作成した「あなたのID入りの購入リンク」をそのまま貼ってください。ここから購入されると、あなたの成果になります', ferr.affiliate_url),
    h('div', null, h('label', null, 'ショップ'), shopNote, shopSel),
    fieldEx('Amazonのリンク（任意）', f.amazon_url,
      '同じ商品がAmazonでも売られている場合に、Amazonアソシエイトで作成したリンクを貼ると、公開ページに「Amazonで見る」ボタンが追加されます', ferr.amazon_url),
    fieldEx('商品ページのURL（任意）', f.item_url,
      'アフィリエイトリンクとは別に、ショップの商品ページそのもののURLです。価格のチェックなどに使います。分からなければ空欄でかまいません', ferr.item_url),
    fieldEx('商品画像（任意）', imgPicker.el, '商品の画像です。お持ちの画像ファイルをアップロードしてください'),
    adv,
    submit, cancel, msg,
  );
  form._fields = f; form._title = title; form._submit = submit; form._cancel = cancel; form._msg = msg;
  form._imgPicker = imgPicker;
  form._setShop = (pr) => {
    existingShop = pr ? (pr.shop || null) : null;
    if (pr && pr.shop) shopSel.value = KNOWN_SHOPS.includes(pr.shop) ? pr.shop : '__other';
    updateShop();
  };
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
      pr.image_url ? h('img', { class: 'list-thumb', src: pr.image_url, alt: '' }) : null,
      h('div', { class: 'ttl' }, `${pr.product_code} : ${pr.name}`),
      h('div', { class: 'meta' }, [
        pr.status === 'active' ? '公開中' : '非公開',
        pr.price != null ? ` / ¥${Number(pr.price).toLocaleString('ja-JP')}` : '',
        pr.shop ? ` / ${pr.shop}` : '',
        pr.amazon_url ? ' / Amazonリンクあり' : '',
      ].join('')),
      acts,
    ));
  }
  if (!PRODUCTS.length) list.append(h('p', { style: 'font-size:13px;opacity:.7' }, 'まだ商品がありません。上のフォームから、紹介したい商品を登録しましょう。'));
  card.append(h('h2', { style: 'margin-top:22px' }, `商品一覧 (${PRODUCTS.length})`), list);
}
function startEditProduct(pr) {
  editingProductId = pr.id;
  const form = document.getElementById('productForm');
  if (!form) return;
  form._fields.name.value = pr.name || '';
  form._fields.price.value = pr.price ?? '';
  form._fields.item_url.value = pr.item_url || '';
  form._fields.affiliate_url.value = pr.affiliate_url || '';
  form._fields.amazon_url.value = pr.amazon_url || '';
  form._fields.jan.value = pr.jan || '';
  form._fields.product_code.value = pr.product_code || '';
  form._fields.product_code.disabled = true;
  form._imgPicker.setUrl(pr.image_url || null);
  form._setShop(pr);
  form._title.textContent = `商品を編集 (${pr.product_code})`;
  form._submit.textContent = '更新する';
  form._cancel.classList.remove('hidden');
  form.scrollIntoView({ behavior: 'smooth' });
}

// ---------- Posts ----------
let editingPostId = null;
function fillImageOptions(sel, selectedId) {
  clear(sel);
  sel.append(h('option', { value: '' }, 'アップロード画像を使わない'));
  for (const im of IMAGES) sel.append(h('option', { value: im.id }, `画像 ${im.id.slice(0, 8)}…`));
  if (selectedId) sel.value = selectedId;
}
function slideRow(data) {
  const imgSel = h('select', null);
  fillImageOptions(imgSel, data && data.image_id ? data.image_id : '');
  const src = textInput(data && !data.image_id ? (data.src || '') : '', { placeholder: '通常は空欄でOK' });
  const prodSel = h('select', null,
    h('option', { value: '' }, '商品と紐付けない'),
    ...PRODUCTS.map((pr) => h('option', { value: pr.product_code }, `${pr.product_code} : ${pr.name}`)));
  if (data && data.product_id) prodSel.value = data.product_id;
  const upFile = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', style: 'display:none' });
  const upMsg = ferrBox();
  const upBtn = h('button', { class: 'btn sub small', onclick: () => upFile.click() }, 'この行に画像をアップロード');
  upFile.addEventListener('change', async () => {
    const f0 = upFile.files && upFile.files[0];
    if (!f0) return;
    upMsg.textContent = '';
    upBtn.disabled = true;
    upBtn.textContent = 'アップロード中…';
    try {
      const image = await uploadImageFile(f0);
      await refreshImages();
      fillImageOptions(imgSel, image.id);
      src.value = '';
      renderImages();
    } catch (e) {
      upMsg.textContent = (e && e.message) || 'アップロードに失敗しました';
    } finally {
      upBtn.disabled = false;
      upBtn.textContent = 'この行に画像をアップロード';
    }
  });
  const row = h('div', { class: 'slide-row' },
    field('画像', imgSel), field('画像の場所を直接指定（通常は空欄）', src), field('紐付ける商品', prodSel),
    h('div', null, upBtn, upFile,
      h('button', { class: 'btn danger small', style: 'margin-left:8px', onclick: () => row.remove() }, '行を削除'),
      upMsg),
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
      ...[['draft', '下書き（まだ公開しない）'], ['published', '公開する'], ['scheduled', '予約公開（日時を指定）'],
        ['idea', 'アイデア（メモ用・公開しない）'], ['hidden', '非公開（公開ページから隠す）']]
        .map(([v, l]) => h('option', { value: v }, l))),
    publish_at: h('input', { type: 'datetime-local' }),
  };
  { // New posts default to today (startEditPost overwrites when editing).
    const now = new Date();
    f.date.value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }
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
    msg.className = 'msg';
    if (f.status.value === 'scheduled' && !f.publish_at.value) {
      msg.className = 'msg err';
      msg.textContent = '予約公開には、予約公開日時を指定してください';
      f.publish_at.focus();
      return;
    }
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
      const nf = document.getElementById('postForm');
      if (nf && nf._msg) { nf._msg.className = 'msg ok'; nf._msg.textContent = '保存しました'; }
    } else {
      msg.className = 'msg err';
      msg.textContent = errText(r.json, r.status);
    }
  });
  cancel.addEventListener('click', () => { editingPostId = null; renderPosts(); });
  const form = h('div', { id: 'postForm' },
    title,
    h('p', { class: 'help', style: 'margin-top:0' }, '登録した商品と画像を組み合わせて、公開ページに載せる投稿を作ります。'),
    h('div', { class: 'row' },
      fieldEx('投稿ID（任意）', f.post_key, '空欄で自動生成されます。公開ページのリンク（#post/…）に使われます'),
      field('投稿日', f.date)),
    fieldEx('タイトル（テーマ）', f.theme, '公開ページで投稿の見出しになります'),
    fieldEx('本文（キャプション）', f.body, '公開ページに表示される文章です'),
    fieldEx('Instagram投稿URL（任意）', f.instagram_url, 'この投稿に対応するInstagram投稿のURLです'),
    h('div', { class: 'row' },
      fieldEx('公開状態', f.status, '予約公開のときだけ、右の日時が必要です'),
      field('予約公開日時（予約公開のとき必須）', f.publish_at)),
    h('label', null, '紹介する商品'), prodChecks,
    helpText('この投稿で紹介する商品にチェックを入れてください（商品は先に「商品」から登録します）'),
    h('label', null, 'スライド'), slidesBox, addSlide,
    helpText('投稿に表示する画像です。画像と商品を紐付けると、その画像に商品へのボタンが付きます'),
    h('div', null, submit, cancel), msg,
  );
  form._fields = f; form._prodChecks = prodChecks; form._slidesBox = slidesBox; form._msg = msg;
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
      h('div', { class: 'ttl' }, post.theme || '(タイトルなし)'),
      h('div', { class: 'meta' }, [
        `投稿ID: ${post.post_key} / 状態: ${POST_STATUS_LABELS[post.status] || post.status}`,
        post.date ? ` / ${String(post.date).slice(0, 10)}` : '',
        post.publish_at ? ` / 予約: ${String(post.publish_at).replace('T', ' ').slice(0, 16)}` : '',
        ` / 商品: ${(post.product_ids || []).join(', ') || 'なし'} / スライド: ${(post.slides || []).length}枚`,
      ].join('')),
      h('div', { class: 'acts' },
        h('button', { class: 'btn sub small', onclick: () => startEditPost(post) }, '編集'),
        post.status === 'published'
          ? h('button', { class: 'btn sub small', onclick: () => window.open(`/${encodeURIComponent(POSTER.slug)}/#post/${encodeURIComponent(post.post_key)}`, '_blank', 'noopener') }, '公開ページで見る')
          : null,
        h('button', { class: 'btn danger small', onclick: async () => {
          if (!confirm('この投稿を削除しますか？')) return;
          await api('DELETE', `${P}/posts/${post.id}`);
          await refreshPosts(); renderPosts();
        } }, '削除'),
      ),
    ));
  }
  if (!POSTS.length) list.append(h('p', { style: 'font-size:13px;opacity:.7' }, 'まだ投稿がありません。商品を登録したら、上のフォームで投稿を作りましょう。'));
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
    h('p', { style: 'font-size:12px;opacity:.7' }, 'ここにアップロードした画像は、商品画像や投稿のスライドに使えます。JPEG / PNG / WebP、最大6MB。自動で WebP に変換され、位置情報などのメタデータは除去されます。'),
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
    ...[['open', '対応待ち'], ['actioned', '対応済み'], ['dismissed', '却下']].map(([v, l]) => h('option', { value: v }, l)));
  const rStatus = h('select', null,
    ...[['open', '対応待ち'], ['resolved', '解決'], ['dismissed', '却下']].map(([v, l]) => h('option', { value: v }, l)));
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
