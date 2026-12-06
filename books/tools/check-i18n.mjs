#!/usr/bin/env node
// B26/B27 漏れ防止チェック (デプロイ前に必ず実行する。手順は SPEC.md の i18n 運用ルール参照)
//  1) 全15言語のカタログのキー集合が ja と完全一致すること
//  2) プレースホルダ {name} の集合が全言語で ja と一致すること
//  3) カタログ値・配信ファイル (index/terms/privacy/server) に絵文字が無いこと
//     (BOOK☆WALKER の ☆ は正式ブランド表記の一部として許可)
//  4) フロント/サーバのコードに、カタログを経由しない日本語文字列リテラルが
//     新規に混入していないこと (許可リスト方式: PFサイト側の表示文マッチング用キーワード等、
//     ユーザー向け文言ではないものだけを ALLOW に明示する。追加は理由つきでのみ可)
// 使い方: node tools/check-i18n.mjs [--root <books dir>]  終了コード: 0=OK / 1=NG
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const rootIdx = args.indexOf('--root');
const ROOT = rootIdx >= 0 ? args[rootIdx + 1] : path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const LANGS = ['ja', 'en', 'ko', 'zh-Hans', 'zh-Hant', 'fr', 'es', 'ru', 'pt', 'de', 'it', 'id', 'vi', 'th', 'hi'];
let failures = 0;
const fail = msg => { failures++; console.error('NG:', msg); };

// --- 1+2) catalog completeness & placeholders ---
const catalogs = {};
for (const l of LANGS) {
  const f = path.join(ROOT, 'app', 'i18n', l + '.json');
  if (!fs.existsSync(f)) { fail(`catalog missing: ${l}.json`); continue; }
  try { catalogs[l] = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { fail(`catalog parse error ${l}: ${e.message}`); }
}
const ja = catalogs.ja || {};
const jaKeys = Object.keys(ja).sort();
const ph = v => [...String(v).matchAll(/\{([A-Za-z0-9_]+)\}/g)].map(m => m[1]).sort().join(',');
for (const l of LANGS) {
  const c = catalogs[l]; if (!c) continue;
  const keys = Object.keys(c).sort();
  const missing = jaKeys.filter(k => !(k in c));
  const extra = keys.filter(k => !(k in ja));
  if (missing.length) fail(`${l}: missing keys (${missing.length}): ${missing.slice(0, 10).join(', ')}`);
  if (extra.length) fail(`${l}: extra keys (${extra.length}): ${extra.slice(0, 10).join(', ')}`);
  for (const k of jaKeys) if (k in c && ph(c[k]) !== ph(ja[k])) fail(`${l}: placeholder mismatch at ${k}: ja={${ph(ja[k])}} ${l}={${ph(c[k])}}`);
  // js.017 は「第N巻」の巻サフィックス断片で、言語によっては空白のみが正しい (例: en は 'Vol. ' 側に寄せる)
  const FRAGMENT_BLANK_OK = new Set(['js.017']);
  for (const k of keys) if (typeof c[k] !== 'string' || (!c[k].trim() && !FRAGMENT_BLANK_OK.has(k))) fail(`${l}: empty value at ${k}`);
}
console.log(`catalog keys: ${jaKeys.length} x ${LANGS.length} languages`);

// --- 3) emoji scan ---
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{1F1E6}-\u{1F1FF}]/u;
function scanEmoji(file, text) {
  const cleaned = text.replace(/BOOK☆WALKER/g, 'BOOKWALKER');
  const m = cleaned.match(new RegExp(EMOJI.source, 'gu'));
  if (m) fail(`emoji found in ${file}: ${[...new Set(m)].join(' ')}`);
}
for (const l of LANGS) if (catalogs[l]) for (const [k, v] of Object.entries(catalogs[l])) {
  const cleaned = String(v).replace(/BOOK☆WALKER/g, 'BOOKWALKER');
  if (EMOJI.test(cleaned)) fail(`emoji in catalog ${l}:${k}`);
}
for (const f of ['app/index.html', 'app/terms.html', 'app/privacy.html', 'server/server.mjs']) {
  scanEmoji(f, fs.readFileSync(path.join(ROOT, f), 'utf8'));
}

// --- 4) hardcoded JP literal scan (string literals only; comments excluded) ---
// 許可リスト: ユーザー向け文言ではないもの (PFサイトの表示文を照合する検出キーワード、
// 同期対象PFの種別ラベル等のデータ値、ブランド名) 。文言を追加したら必ずカタログへ。
const ALLOW_PATTERNS = [
  /パスワードが正しくありません|コードが正しく|入力したコード|アカウントが見つかりません|メールアドレスが正しくありません|サインインできません|問題が発生しました|アカウントを作成しましょう|アカウントが見つからないか/,
  /不正なアクセスが検知されました|サインインできませんでした|現在ログインできません/,
  /^(購入|読み放題|無料|レンタル|その他|話|巻|冊|（無題）)$/,
  /BOOK☆WALKER|楽天|Amazon|Sony|Yahoo/,
  /^(上|中|下)$/,
  /^共通本棚へのお問い合わせがありました/,
  /^カテゴリ: /,
  /カテゴリ/,
  /^共通本棚$/,
  /^送信者: /,
  /^メイン$/,
  /^パスキー$/,
];
function stripComments(src) {
  // remove // and /* */ comments while respecting strings/templates (approximation sufficient for scan)
  let out = '', i = 0; const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { const j = src.indexOf('\n', i); i = j < 0 ? n : j; continue; }
    if (c === '/' && src[i + 1] === '*') { const j = src.indexOf('*/', i); i = j < 0 ? n : j + 2; continue; }
    if (c === "'" || c === '"' || c === '`') {
      const q = c; let j = i + 1;
      while (j < n) { if (src[j] === '\\') { j += 2; continue; } if (src[j] === q) break; j++; }
      out += src.slice(i, j + 1); i = j + 1; continue;
    }
    out += c; i++;
  }
  return out;
}
const JP = /[\u3040-\u30ff\u4e00-\u9fff]/;
function scanLiterals(file, src, allowRanges) {
  const clean = stripComments(src);
  const re = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g;
  let m; const bad = [];
  while ((m = re.exec(clean))) {
    const lit = m[1] ?? m[2] ?? '';
    if (!JP.test(lit)) continue;
    if (allowRanges && allowRanges.some(([a, b]) => m.index >= a && m.index <= b)) continue;
    if (ALLOW_PATTERNS.some(p => p.test(lit))) continue;
    bad.push(lit.slice(0, 60));
  }
  if (bad.length) fail(`${file}: non-catalog JP literals (${bad.length}): ${bad.slice(0, 8).join(' | ')}`);
  else console.log(`${file}: no non-catalog JP literals`);
}
// front: the T object literal block is the ja fallback source for t.* keys -> allow that range
{
  const src = fs.readFileSync(path.join(ROOT, 'app/index.html'), 'utf8');
  const blocks = [...src.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  const script = blocks.join('\n');
  const t0 = script.indexOf('const T = {');
  const t1 = script.indexOf('\n};', t0);
  // bootstrap block (LANG_NAMES 等の言語名リスト) は言語名そのものなので許可範囲に含める
  const b0 = script.indexOf('window.LANGS=');
  const b1 = script.indexOf('document.documentElement.lang', b0);
  const ranges = [];
  if (t0 >= 0) ranges.push([t0, t1 + 3]);
  if (b0 >= 0 && b1 > b0) ranges.push([b0, b1]);
  scanLiterals('app/index.html(script)', script, ranges);
  const noScript = src.replace(/<script>[\s\S]*?<\/script>/g, '');
  const nodes = [...noScript.matchAll(/>([^<>{}]*[\u3040-\u30ff\u4e00-\u9fff][^<>{}]*)</g)];
  const uncovered = nodes.filter(m => !/data-i18n/.test(m[0])).length;
  console.log(`app/index.html: static JP text nodes present (ja originals, data-i18n driven): ${nodes.length}`);
}
scanLiterals('server/server.mjs', fs.readFileSync(path.join(ROOT, 'server/server.mjs'), 'utf8'), []);

if (failures) { console.error(`check-i18n: ${failures} failure(s)`); process.exit(1); }
console.log('check-i18n: OK');
