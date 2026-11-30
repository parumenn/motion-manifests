'use strict';
/**
 * redirect-safety.js
 * go.parumenn.com プラットフォーム用 リダイレクト安全判定モジュール
 *
 * 対応方針（一般公開前の対応方針.md #6）:
 *   案Bハイブリッド＋ブラックリスト照合。
 *   - 主要ドメイン（許可リスト）は直接遷移（direct）
 *   - それ以外は中継ページ（interstitial: 行き先表示＋移動ボタン）
 *   - 危険判定は Google Safe Browsing を主軸、ローカルフィード照合を補助
 *   - 登録時チェックと定期再照合の両方で使う
 *   - 危険ヒット時: 登録ブロック / 既存分の自動非公開化（呼び出し側が action で判断）
 *
 * 使い方:
 *   const { createRedirectSafety } = require('./redirect-safety');
 *   const safety = createRedirectSafety(); // env GOOGLE_SAFE_BROWSING_KEY を読む
 *   const r = await safety.checkUrl('https://example.com/...');
 *   // r = { url, normalizedUrl, host, mode: 'direct'|'interstitial'|'blocked',
 *   //       action: 'allow'|'warn'|'block'|'unpublish', reasons: ['allowlist_host', ...],
 *   //       threats: [...], checkedAt }
 *
 * 設計メモ:
 *   - Safe Browsing APIキーが未設定、またはAPI障害時は「判定不能」とし、
 *     安全側フォールバックとして中継扱い（interstitial）にする。許可リスト外を
 *     direct に倒すことは決してしない。
 *   - 例外（オーナー指示 2026-12-01）: 主要ECドメイン（楽天/Amazon、
 *     MAJOR_EC_HOSTS）は Safe Browsing の有無に関わらず direct にする。
 *     理由: 訪問者はデッキ/モーダルで購入先（楽天で見る/Amazonで見る）を
 *     自分で選んでおり、移動意思が確認済みのため。フィード照合・
 *     Safe Browsing の脅威ヒット時は主要ECでも従来どおり blocked に
 *     なる（チェック自体は素通りさせない）。
 *   - ローカルフィードは複数ソース対応（DEFAULT_FEEDS）:
 *       - urlhaus: URLhaus csv_recent。2026-11-30 時点でダウンロードは全て
 *         410 Gone（認証キー必須化）。コードパスは残し、キー取得後に
 *         そのまま有効化できるようにしてある（1ソース失敗しても他ソースの
 *         更新は継続し、失敗ソースの旧キャッシュは保持する）。
 *       - openphish: OpenPhish 公開フィード（feed.txt、1行1URL、認証不要）。
 *         URLhaus 失効中の代替として導入。
 *     フィードは refreshFeeds() で取得し、ローカルキャッシュファイル
 *     （JSON）にソース別に保存する。照合はキャッシュのみで行い、
 *     ネットワークに依存しない。キャッシュが無い/古い場合も判定は
 *     続行する（理由コードに残す）。
 *   - 外部依存なし（Node 標準の fetch を使用。リダイレクトは追従する）。
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SAFE_BROWSING_ENDPOINT =
  'https://safebrowsing.googleapis.com/v4/threatMatches:find';
const URLHAUS_CSV_URL = 'https://urlhaus.abuse.ch/downloads/csv_recent/';
const OPENPHISH_FEED_URL = 'https://openphish.com/feed.txt';
const DEFAULT_FEED_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24時間
const DEFAULT_URLHAUS_MAX_AGE_MS = DEFAULT_FEED_MAX_AGE_MS; // 旧名（互換）

/**
 * ローカル照合フィードのソース定義。format はパーサの種類:
 *   'urlhaus-csv' = URLhaus CSV（csv_recent）
 *   'lines'       = 1行1URLのテキスト（OpenPhish feed.txt 等）
 * ソースは個別に成功/失敗を管理し、1つの失敗が他を止めない。
 */
const DEFAULT_FEEDS = [
  { name: 'urlhaus', format: 'urlhaus-csv', url: URLHAUS_CSV_URL },
  { name: 'openphish', format: 'lines', url: OPENPHISH_FEED_URL },
];

/**
 * 直接遷移を許可する主要ドメイン（ホスト名の完全一致、またはサブドメイン）。
 * 投稿リンクの実態（楽天/Amazon等の正規ドメイン）に合わせた初期値。
 * 運用で増減する場合は createRedirectSafety({ allowlistHosts }) で上書きする。
 */
const DEFAULT_ALLOWLIST_HOSTS = [
  // 楽天
  'rakuten.co.jp',
  'afl.rakuten.co.jp',
  'hb.afl.rakuten.co.jp',
  'item.rakuten.co.jp',
  'books.rakuten.co.jp',
  'bic.rakuten.co.jp',
  'app.rakuten.co.jp',
  'room.rakuten.co.jp',
  'r10.to', // 楽天公式 短縮
  // Amazon
  'amazon.co.jp',
  'www.amazon.co.jp',
  'amzn.to',
  'amzn.asia',
  // Yahoo!ショッピング
  'shopping.yahoo.co.jp',
  'store.shopping.yahoo.co.jp',
  // もしもアフィリエイト経由で頻出する公式ストア
  'moshimo.com',
  'af.moshimo.com',
];

/**
 * 主要ECドメイン（楽天・Amazon）。許可リストのうち、Safe Browsing の
 * 有無に関わらず直接遷移（direct）させる範囲（オーナー指示 2026-12-01）。
 * 判定は hostMatchesAllowlist と同じ「完全一致またはサブドメイン」方式
 * なので、'rakuten.co.jp' で item.rakuten.co.jp や楽天アフィリエイトの
 * 公式リダイレクタ hb.afl.rakuten.co.jp を含む全サブドメインが対象に
 * なり、'amazon.co.jp' で www.amazon.co.jp も対象になる。
 * Yahoo!ショッピング・もしも等の他の許可リストドメインは含めない
 * （従来どおり Safe Browsing が使える場合のみ direct）。
 */
const MAJOR_EC_HOSTS = [
  // 楽天（公式リダイレクタ hb.afl.rakuten.co.jp 等はサブドメインとして含む）
  'rakuten.co.jp',
  'r10.to', // 楽天公式 短縮（a.r10.to 等）
  // Amazon
  'amazon.co.jp',
  'amzn.to', // Amazon 公式短縮
  'amzn.asia', // Amazon 公式短縮
];

function isMajorEcHost(host) {
  return hostMatchesAllowlist(host, MAJOR_EC_HOSTS);
}

/** 明らかに内部・予約・危険なホストを弾くためのサフィックス/完全一致リスト */
const ALWAYS_BLOCKED_HOSTS = [
  'localhost',
];
const ALWAYS_BLOCKED_SUFFIXES = [
  '.local',
  '.internal',
  '.lan',
  '.home.arpa',
];

/** プライベート/ループバック等のIP帯（SSRF・内部誘導の防止） */
function isPrivateOrReservedIp(host) {
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true; // link-local
    if (a >= 224) return true; // multicast / reserved
    return false;
  }
  const h = host.toLowerCase();
  if (h === '::1' || h.startsWith('fe80:') || h.startsWith('fc') || h.startsWith('fd')) return true;
  return false;
}

/**
 * URLを正規化する。パース不能・http(s)以外は null。
 * 戻り値: { url: URL, normalizedUrl: string, host: string }
 */
function normalizeUrl(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  let u;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  if (u.username || u.password) return null; // 認証情報埋め込みは不可
  const host = u.hostname.toLowerCase();
  // 末尾ドットを除去
  const cleanHost = host.endsWith('.') ? host.slice(0, -1) : host;
  u.hostname = cleanHost;
  u.hash = ''; // フラグメントは遷移先判定に不要
  return { url: u, normalizedUrl: u.toString(), host: cleanHost };
}

function hostMatchesAllowlist(host, allowlist) {
  return allowlist.some((entry) => host === entry || host.endsWith('.' + entry));
}

/**
 * 同期分類（ネットワーク照合なし）。
 * 許可リスト/ブロック条件だけで direct / interstitial / blocked を決める。
 * 戻り値: { mode, reasons: string[] }
 */
function classifyUrl(raw, options = {}) {
  const allowlist = options.allowlistHosts || DEFAULT_ALLOWLIST_HOSTS;
  const parsed = normalizeUrl(raw);
  if (!parsed) {
    return { mode: 'blocked', reasons: ['invalid_url'], parsed: null };
  }
  const { host } = parsed;
  const reasons = [];
  if (
    ALWAYS_BLOCKED_HOSTS.includes(host) ||
    ALWAYS_BLOCKED_SUFFIXES.some((s) => host.endsWith(s)) ||
    isPrivateOrReservedIp(host)
  ) {
    return { mode: 'blocked', reasons: ['blocked_host'], parsed };
  }
  if (parsed.url.protocol !== 'https:') reasons.push('not_https');
  if (hostMatchesAllowlist(host, allowlist)) {
    reasons.push('allowlist_host');
    return { mode: 'direct', reasons, parsed };
  }
  reasons.push('non_allowlist_host');
  return { mode: 'interstitial', reasons, parsed };
}

/* ------------------------------------------------------------------ */
/* Google Safe Browsing v4 Lookup API                                  */
/* ------------------------------------------------------------------ */

/**
 * @param {object} opts
 * @param {string} opts.apiKey
 * @param {string[]} opts.urls
 * @param {Function} [opts.fetchImpl] テスト差し替え用
 * @returns {Promise<{status:'ok'|'unconfigured'|'error', matches:Array}>}
 *   matches: [{ url, threatTypes: string[] }]
 */
async function safeBrowsingLookup({ apiKey, urls, fetchImpl }) {
  if (!apiKey) return { status: 'unconfigured', matches: [] };
  const doFetch = fetchImpl || globalThis.fetch;
  if (typeof doFetch !== 'function') return { status: 'error', matches: [] };
  const body = {
    client: { clientId: 'go-parumenn', clientVersion: '1.0.0' },
    threatInfo: {
      threatTypes: [
        'MALWARE',
        'SOCIAL_ENGINEERING',
        'UNWANTED_SOFTWARE',
        'POTENTIALLY_HARMFUL_APPLICATION',
      ],
      platformTypes: ['ANY_PLATFORM'],
      threatEntryTypes: ['URL'],
      threatEntries: urls.map((url) => ({ url })),
    },
  };
  try {
    const res = await doFetch(`${SAFE_BROWSING_ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) return { status: 'error', matches: [] };
    const json = await res.json();
    const matches = (json.matches || []).map((m) => ({
      url: m.threat && m.threat.url,
      threatTypes: m.threatType ? [m.threatType] : [],
    }));
    // 同一URLの複数脅威タイプをまとめる
    const byUrl = new Map();
    for (const mt of matches) {
      if (!mt.url) continue;
      if (!byUrl.has(mt.url)) byUrl.set(mt.url, { url: mt.url, threatTypes: [] });
      byUrl.get(mt.url).threatTypes.push(...mt.threatTypes);
    }
    return { status: 'ok', matches: [...byUrl.values()] };
  } catch {
    return { status: 'error', matches: [] };
  }
}

/* ------------------------------------------------------------------ */
/* ローカルフィード照合（複数ソース: URLhaus / OpenPhish）              */
/* ------------------------------------------------------------------ */

/**
 * URLhaus CSV（csv_recent）をパースして URL の集合を作る。
 * CSV形式: #コメント行、"id","dateadded","url","url_status",...
 */
function parseUrlhausCsv(csvText) {
  const urls = new Set();
  for (const line of String(csvText).split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue;
    const cols = line.match(/"([^"]*)"/g);
    if (!cols || cols.length < 3) continue;
    const url = cols[2].replace(/^"|"$/g, '');
    if (url) urls.add(url);
  }
  return urls;
}

/**
 * 1行1URL形式のフィード（OpenPhish feed.txt 等）をパースする。
 * 空行と # コメント行は読み飛ばす。URL文字列はそのまま保持する
 * （照合側で末尾スラッシュ違いを吸収する）。
 */
function parseLineFeed(text) {
  const urls = new Set();
  for (const line of String(text).split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    urls.add(t);
  }
  return urls;
}

function parseFeed(format, text) {
  if (format === 'urlhaus-csv') return parseUrlhausCsv(text);
  return parseLineFeed(text); // 'lines' および未知の形式は行形式として扱う
}

function hostsOf(urls) {
  return new Set(
    [...urls]
      .map((u) => {
        try { return new URL(u).hostname.toLowerCase(); } catch { return null; }
      })
      .filter(Boolean)
  );
}

/** キャッシュファイルの生JSONを読む。読めなければ null。 */
function readCacheJson(cacheFile) {
  try {
    return JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
  } catch {
    return null;
  }
}

function writeCacheJson(cacheFile, payload) {
  fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
  const tmp = cacheFile + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(payload));
  fs.renameSync(tmp, cacheFile);
}

/**
 * フィードキャッシュ（v2形式）を読み込む。無ければ null。
 * v2: { version:2, fetchedAt, sources: { <name>: {fetchedAt, count, urls[]} },
 *       urls: [全ソース統合] }
 * v1（旧・単一URLhaus形式: {fetchedAt, source, urls[]}）も urlhaus ソース
 * として読み込む（移行互換）。
 * @returns {{fetchedAt:string|null,
 *   sources: Object<string,{fetchedAt:string|null, count:number, urls:Set, hosts:Set}>,
 *   urls:Set, hosts:Set}|null}
 */
function loadFeedCache(cacheFile) {
  const data = readCacheJson(cacheFile);
  if (!data) return null;
  const sources = {};
  if (data.sources && typeof data.sources === 'object') {
    for (const [name, s] of Object.entries(data.sources)) {
      const urls = new Set((s && s.urls) || []);
      sources[name] = {
        fetchedAt: (s && s.fetchedAt) || null,
        count: urls.size,
        urls,
        hosts: hostsOf(urls),
      };
    }
  } else if (Array.isArray(data.urls)) {
    // v1 互換: 単一リストは urlhaus ソース由来として扱う
    const urls = new Set(data.urls);
    sources.urlhaus = {
      fetchedAt: data.fetchedAt || null,
      count: urls.size,
      urls,
      hosts: hostsOf(urls),
    };
  }
  const names = Object.keys(sources);
  if (names.length === 0) return null;
  const all = new Set();
  for (const name of names) for (const u of sources[name].urls) all.add(u);
  const fetchedAts = names.map((n) => sources[n].fetchedAt).filter(Boolean).sort();
  return {
    fetchedAt: fetchedAts.length ? fetchedAts[fetchedAts.length - 1] : null,
    sources,
    urls: all,
    hosts: hostsOf(all),
  };
}

/**
 * 全フィードソースを取得してキャッシュ（v2形式）に保存する。
 * ソースごとに独立して成功/失敗を判定し、失敗したソースは前回の
 * キャッシュ内容を保持する（例: URLhaus が 410 の間も OpenPhish の
 * 更新は進み、URLhaus の旧データは消えない）。
 * @returns {Promise<{ok:boolean, count:number, fetchedAt:string|null,
 *   feeds: Object<string,{ok:boolean, count:number, error?:string}>}>}
 *   ok は「1つ以上のソースが成功」の意味。キャッシュ書き込み自体の
 *   失敗時のみ throw する。
 */
async function updateFeeds({ cacheFile, fetchImpl, feeds }) {
  const doFetch = fetchImpl || globalThis.fetch;
  const defs = feeds && feeds.length ? feeds : DEFAULT_FEEDS;
  const prev = readCacheJson(cacheFile);
  const prevSources = (prev && prev.sources && typeof prev.sources === 'object')
    ? prev.sources
    : (prev && Array.isArray(prev.urls)
      ? { urlhaus: { fetchedAt: prev.fetchedAt || null, count: prev.urls.length, urls: prev.urls } }
      : {});
  const sources = { ...prevSources };
  const results = {};
  let anyOk = false;
  for (const def of defs) {
    try {
      const res = await doFetch(def.url);
      if (!res.ok) throw new Error(`${def.name} fetch failed: ${res.status}`);
      const text = await res.text();
      const urls = parseFeed(def.format, text);
      if (urls.size === 0) throw new Error(`${def.name} feed parsed empty`);
      sources[def.name] = {
        fetchedAt: new Date().toISOString(),
        count: urls.size,
        urls: [...urls],
      };
      results[def.name] = { ok: true, count: urls.size };
      anyOk = true;
    } catch (e) {
      results[def.name] = {
        ok: false,
        count: sources[def.name] ? (sources[def.name].urls || []).length : 0,
        error: String((e && e.message) || e),
      };
    }
  }
  const merged = new Set();
  for (const s of Object.values(sources)) for (const u of s.urls || []) merged.add(u);
  const fetchedAts = Object.values(sources).map((s) => s.fetchedAt).filter(Boolean).sort();
  const payload = {
    version: 2,
    fetchedAt: fetchedAts.length ? fetchedAts[fetchedAts.length - 1] : null,
    sources,
    urls: [...merged],
  };
  writeCacheJson(cacheFile, payload);
  return { ok: anyOk, count: merged.size, fetchedAt: payload.fetchedAt, feeds: results };
}

/**
 * URLhaus 単独更新（旧インターフェース互換）。全ソース更新は updateFeeds を使う。
 * @returns {Promise<{ok:boolean, count:number, fetchedAt:string}>}
 */
async function updateUrlhausFeed({ cacheFile, fetchImpl, feedUrl }) {
  const def = { name: 'urlhaus', format: 'urlhaus-csv', url: feedUrl || URLHAUS_CSV_URL };
  const r = await updateFeeds({ cacheFile, fetchImpl, feeds: [def] });
  if (!r.feeds.urlhaus.ok) throw new Error(r.feeds.urlhaus.error || 'urlhaus fetch failed');
  return { ok: true, count: r.feeds.urlhaus.count, fetchedAt: r.fetchedAt };
}

/** 旧名互換: loadFeedCache のエイリアス。 */
function loadUrlhausCache(cacheFile) {
  return loadFeedCache(cacheFile);
}

/**
 * フィード照合。ソース別に完全一致（末尾スラッシュ違いを吸収）を見て、
 * ヒットしたソース名を返す。ホスト一致は理由コード用（block しない）。
 * @returns {{hit:boolean, level:'url'|'host'|null, source:string|null}}
 */
function feedMatch(cache, normalizedUrl, host) {
  if (!cache) return { hit: false, level: null, source: null };
  const candidates = [normalizedUrl, normalizedUrl.replace(/\/$/, '')];
  for (const [name, s] of Object.entries(cache.sources || {})) {
    for (const c of candidates) {
      if (s.urls.has(c)) return { hit: true, level: 'url', source: name };
    }
  }
  for (const [name, s] of Object.entries(cache.sources || {})) {
    if (s.hosts.has(host)) return { hit: true, level: 'host', source: name };
  }
  return { hit: false, level: null, source: null };
}

/** 旧インターフェース互換: ソース名を落とした urlhausMatch。 */
function urlhausMatch(cache, normalizedUrl, host) {
  const m = feedMatch(cache, normalizedUrl, host);
  return { hit: m.hit, level: m.level };
}

/* ------------------------------------------------------------------ */
/* ファクトリ                                                          */
/* ------------------------------------------------------------------ */

/**
 * @param {object} [options]
 * @param {string} [options.safeBrowsingApiKey] 既定: env GOOGLE_SAFE_BROWSING_KEY
 * @param {string[]} [options.allowlistHosts]
 * @param {string} [options.feedCacheFile] フィードキャッシュのパス。
 *   旧名 options.urlhausCacheFile も引き続き使える。
 *   既定: ./data/urlhaus-cache.json（cwd基準）
 * @param {Array<{name:string, format:string, url:string}>} [options.feeds]
 *   既定: DEFAULT_FEEDS（urlhaus + openphish）
 * @param {number} [options.feedMaxAgeMs] 既定24時間（旧名 urlhausMaxAgeMs も可）
 * @param {Function} [options.fetchImpl] テスト差し替え用
 */
function createRedirectSafety(options = {}) {
  const apiKey =
    options.safeBrowsingApiKey !== undefined
      ? options.safeBrowsingApiKey
      : process.env.GOOGLE_SAFE_BROWSING_KEY || '';
  const allowlistHosts = options.allowlistHosts || DEFAULT_ALLOWLIST_HOSTS;
  const cacheFile =
    options.feedCacheFile ||
    options.urlhausCacheFile ||
    path.join(process.cwd(), 'data', 'urlhaus-cache.json');
  const maxAgeMs = options.feedMaxAgeMs || options.urlhausMaxAgeMs || DEFAULT_FEED_MAX_AGE_MS;
  const feeds = options.feeds && options.feeds.length ? options.feeds : DEFAULT_FEEDS;
  const fetchImpl = options.fetchImpl;

  let feedCache = loadFeedCache(cacheFile);

  function sourceStale(fetchedAt) {
    if (!fetchedAt) return true;
    const age = Date.now() - Date.parse(fetchedAt);
    return !(age >= 0 && age <= maxAgeMs);
  }

  /** ソース別＋統合のフィード状態。 */
  function feedStatus() {
    if (!feedCache) {
      return { available: false, stale: true, fetchedAt: null, sources: {} };
    }
    const sources = {};
    for (const [name, s] of Object.entries(feedCache.sources)) {
      sources[name] = {
        fetchedAt: s.fetchedAt,
        count: s.count,
        stale: sourceStale(s.fetchedAt),
      };
    }
    return {
      available: true,
      // 統合の鮮度は「最も新しいソースの取得時刻」で見る（1ソースでも
      // 新しければ照合は現行データで行われている）。
      stale: sourceStale(feedCache.fetchedAt),
      fetchedAt: feedCache.fetchedAt,
      sources,
    };
  }

  /** 旧名互換: 統合ステータスのみ返す。 */
  function urlhausStatus() {
    const s = feedStatus();
    return { available: s.available, stale: s.stale, fetchedAt: s.fetchedAt };
  }

  /**
   * 1件のURLを総合判定する（登録時・再照合時 共通）。
   * @returns {Promise<{
   *   url: string, normalizedUrl: string|null, host: string|null,
   *   mode: 'direct'|'interstitial'|'blocked',
   *   action: 'allow'|'warn'|'block'|'unpublish',
   *   reasons: string[], threats: Array<{source:string, detail:string}>,
   *   checkedAt: string
   * }>}
   * action の意味（呼び出し側の運用）:
   *   allow     = そのまま登録/公開継続可
   *   warn      = 登録可だが中継ページ経由（安全側）
   *   block     = 登録ブロック（登録時）
   *   unpublish = 既存分の自動非公開化（再照合時は呼び出し側が文脈で block と読み替える）
   */
  async function checkUrl(rawUrl, context = {}) {
    const isRecheck = context.phase === 'recheck';
    const cls = classifyUrl(rawUrl, { allowlistHosts });
    const base = {
      url: String(rawUrl),
      normalizedUrl: cls.parsed ? cls.parsed.normalizedUrl : null,
      host: cls.parsed ? cls.parsed.host : null,
      checkedAt: new Date().toISOString(),
    };
    if (cls.mode === 'blocked' || !cls.parsed) {
      return {
        ...base,
        mode: 'blocked',
        action: isRecheck ? 'unpublish' : 'block',
        reasons: cls.reasons,
        threats: [{ source: 'classifier', detail: cls.reasons.join(',') }],
      };
    }

    const reasons = [...cls.reasons];
    const threats = [];

    // ローカルフィード照合（URLhaus / OpenPhish）
    const fm = feedMatch(feedCache, base.normalizedUrl, base.host);
    const fStat = feedStatus();
    if (!fStat.available) reasons.push('feed_cache_missing');
    else if (fStat.stale) reasons.push('feed_cache_stale');
    if (fm.hit && fm.level === 'url') {
      threats.push({ source: fm.source || 'feed', detail: 'url_match' });
    } else if (fm.hit && fm.level === 'host') {
      reasons.push('feed_host_watch');
    }

    // Safe Browsing（主軸）
    const sb = await safeBrowsingLookup({
      apiKey,
      urls: [base.normalizedUrl],
      fetchImpl,
    });
    if (sb.status === 'unconfigured') reasons.push('safebrowsing_unconfigured');
    else if (sb.status === 'error') reasons.push('safebrowsing_error');
    for (const m of sb.matches) {
      threats.push({ source: 'safebrowsing', detail: m.threatTypes.join(',') });
    }

    if (threats.length > 0) {
      return {
        ...base,
        mode: 'blocked',
        action: isRecheck ? 'unpublish' : 'block',
        reasons,
        threats,
      };
    }

    // 危険ヒットなし。主要EC（楽天/Amazon）は Safe Browsing の有無に
    // 関わらず direct（オーナー指示 2026-12-01）。ここに来る時点で
    // フィード照合・Safe Browsing の脅威ヒットは blocked として
    // 弾かれているため、主要ECでも安全チェックは素通りしていない。
    // それ以外の許可リスト内は従来どおり、Safe Browsing が使える
    // 場合のみ direct、使えない場合は中継に倒す（安全側）。
    const sbUsable = sb.status === 'ok';
    if (cls.mode === 'direct' && isMajorEcHost(base.host)) {
      reasons.push('major_ec_direct');
      return { ...base, mode: 'direct', action: 'allow', reasons, threats };
    }
    if (cls.mode === 'direct' && sbUsable) {
      return { ...base, mode: 'direct', action: 'allow', reasons, threats };
    }
    if (cls.mode === 'direct' && !sbUsable) {
      reasons.push('downgraded_no_safebrowsing');
      return { ...base, mode: 'interstitial', action: 'warn', reasons, threats };
    }
    return { ...base, mode: 'interstitial', action: 'warn', reasons, threats };
  }

  /** 複数URLの一括判定（定期再照合バッチ用）。 */
  async function checkUrls(urls, context = {}) {
    const results = [];
    for (const u of urls) {
      results.push(await checkUrl(u, context));
    }
    return results;
  }

  /** 全フィードを更新してメモリ内キャッシュも差し替える。 */
  async function refreshFeeds() {
    const r = await updateFeeds({ cacheFile, fetchImpl, feeds });
    feedCache = loadFeedCache(cacheFile);
    return r;
  }

  /** 旧名互換: 全フィード更新（URLhaus だけではない）を行う。 */
  async function refreshUrlhaus() {
    return refreshFeeds();
  }

  return {
    checkUrl,
    checkUrls,
    classify: (u) => classifyUrl(u, { allowlistHosts }),
    refreshFeeds,
    refreshUrlhaus,
    feedStatus,
    urlhausStatus,
    normalizeUrl,
  };
}

/** 結果のフィンガープリント（監査ログ用） */
function resultFingerprint(result) {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify([result.normalizedUrl, result.mode, result.action, result.reasons]))
    .digest('hex')
    .slice(0, 16);
}

module.exports = {
  createRedirectSafety,
  classifyUrl,
  normalizeUrl,
  safeBrowsingLookup,
  parseUrlhausCsv,
  parseLineFeed,
  updateFeeds,
  updateUrlhausFeed,
  loadFeedCache,
  loadUrlhausCache,
  feedMatch,
  urlhausMatch,
  resultFingerprint,
  DEFAULT_ALLOWLIST_HOSTS,
  MAJOR_EC_HOSTS,
  isMajorEcHost,
  DEFAULT_FEEDS,
  URLHAUS_CSV_URL,
  OPENPHISH_FEED_URL,
};
