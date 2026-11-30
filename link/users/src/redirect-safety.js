'use strict';
/**
 * redirect-safety.js
 * go.parumenn.com プラットフォーム用 リダイレクト安全判定モジュール
 *
 * 対応方針（一般公開前の対応方針.md #6）:
 *   案Bハイブリッド＋ブラックリスト照合。
 *   - 主要ドメイン（許可リスト）は直接遷移（direct）
 *   - それ以外は中継ページ（interstitial: 行き先表示＋移動ボタン）
 *   - 危険判定は Google Safe Browsing を主軸、URLhaus のローカル照合を補助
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
 *   - URLhaus フィードは updateUrlhausFeed() で取得し、ローカルキャッシュ
 *     ファイル（JSON）に保存する。照合はキャッシュのみで行い、ネットワークに
 *     依存しない。キャッシュが無い/古い場合も判定は続行する（理由コードに残す）。
 *   - 外部依存なし（Node 標準の fetch を使用）。
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SAFE_BROWSING_ENDPOINT =
  'https://safebrowsing.googleapis.com/v4/threatMatches:find';
const URLHAUS_CSV_URL = 'https://urlhaus.abuse.ch/downloads/csv_recent/';
const DEFAULT_URLHAUS_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24時間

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
/* URLhaus ローカル照合                                                */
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
 * URLhausフィードを取得してキャッシュファイル（JSON）に保存する。
 * @returns {Promise<{ok:boolean, count:number, fetchedAt:string}>}
 */
async function updateUrlhausFeed({ cacheFile, fetchImpl, feedUrl }) {
  const doFetch = fetchImpl || globalThis.fetch;
  const res = await doFetch(feedUrl || URLHAUS_CSV_URL);
  if (!res.ok) throw new Error(`urlhaus fetch failed: ${res.status}`);
  const text = await res.text();
  const urls = parseUrlhausCsv(text);
  const payload = {
    fetchedAt: new Date().toISOString(),
    source: feedUrl || URLHAUS_CSV_URL,
    urls: [...urls],
  };
  fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
  const tmp = cacheFile + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(payload));
  fs.renameSync(tmp, cacheFile);
  return { ok: true, count: urls.size, fetchedAt: payload.fetchedAt };
}

/** キャッシュを読み込む。無ければ null。 */
function loadUrlhausCache(cacheFile) {
  try {
    const raw = fs.readFileSync(cacheFile, 'utf8');
    const data = JSON.parse(raw);
    return {
      fetchedAt: data.fetchedAt || null,
      urls: new Set(data.urls || []),
      hosts: new Set(
        (data.urls || [])
          .map((u) => {
            try { return new URL(u).hostname.toLowerCase(); } catch { return null; }
          })
          .filter(Boolean)
      ),
    };
  } catch {
    return null;
  }
}

/**
 * URLhaus照合。完全一致（末尾スラッシュ違いを吸収）とホスト一致の両方を見る。
 * @returns {{hit:boolean, level:'url'|'host'|null}}
 */
function urlhausMatch(cache, normalizedUrl, host) {
  if (!cache) return { hit: false, level: null };
  const candidates = [normalizedUrl, normalizedUrl.replace(/\/$/, '')];
  for (const c of candidates) {
    if (cache.urls.has(c)) return { hit: true, level: 'url' };
  }
  // ホストが一致する既知の悪性URLがある場合は「要注意」として host レベルで返す
  if (cache.hosts.has(host)) return { hit: true, level: 'host' };
  return { hit: false, level: null };
}

/* ------------------------------------------------------------------ */
/* ファクトリ                                                          */
/* ------------------------------------------------------------------ */

/**
 * @param {object} [options]
 * @param {string} [options.safeBrowsingApiKey] 既定: env GOOGLE_SAFE_BROWSING_KEY
 * @param {string[]} [options.allowlistHosts]
 * @param {string} [options.urlhausCacheFile] 既定: ./data/urlhaus-cache.json（cwd基準）
 * @param {number} [options.urlhausMaxAgeMs]
 * @param {Function} [options.fetchImpl] テスト差し替え用
 */
function createRedirectSafety(options = {}) {
  const apiKey =
    options.safeBrowsingApiKey !== undefined
      ? options.safeBrowsingApiKey
      : process.env.GOOGLE_SAFE_BROWSING_KEY || '';
  const allowlistHosts = options.allowlistHosts || DEFAULT_ALLOWLIST_HOSTS;
  const cacheFile =
    options.urlhausCacheFile ||
    path.join(process.cwd(), 'data', 'urlhaus-cache.json');
  const maxAgeMs = options.urlhausMaxAgeMs || DEFAULT_URLHAUS_MAX_AGE_MS;
  const fetchImpl = options.fetchImpl;

  let urlhausCache = loadUrlhausCache(cacheFile);

  function urlhausStatus() {
    if (!urlhausCache) return { available: false, stale: true, fetchedAt: null };
    const age = Date.now() - Date.parse(urlhausCache.fetchedAt || 0);
    return {
      available: true,
      stale: !(age >= 0 && age <= maxAgeMs),
      fetchedAt: urlhausCache.fetchedAt,
    };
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

    // URLhaus ローカル照合
    const uh = urlhausMatch(urlhausCache, base.normalizedUrl, base.host);
    const uhStat = urlhausStatus();
    if (!uhStat.available) reasons.push('urlhaus_cache_missing');
    else if (uhStat.stale) reasons.push('urlhaus_cache_stale');
    if (uh.hit && uh.level === 'url') {
      threats.push({ source: 'urlhaus', detail: 'url_match' });
    } else if (uh.hit && uh.level === 'host') {
      reasons.push('urlhaus_host_watch');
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

    // 危険ヒットなし。許可リスト内は direct、それ以外は中継（安全側）。
    // Safe Browsing が使えない場合は許可リスト内でも中継に倒す。
    const sbUsable = sb.status === 'ok';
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

  /** URLhausフィードを更新してメモリ内キャッシュも差し替える。 */
  async function refreshUrlhaus() {
    const r = await updateUrlhausFeed({ cacheFile, fetchImpl });
    urlhausCache = loadUrlhausCache(cacheFile);
    return r;
  }

  return {
    checkUrl,
    checkUrls,
    classify: (u) => classifyUrl(u, { allowlistHosts }),
    refreshUrlhaus,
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
  updateUrlhausFeed,
  loadUrlhausCache,
  urlhausMatch,
  resultFingerprint,
  DEFAULT_ALLOWLIST_HOSTS,
};
