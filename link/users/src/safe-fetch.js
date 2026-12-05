'use strict';
/**
 * safe-fetch.js
 * SSRF 対策付きの「公開URL専用」フェッチャ（item-users 用）。
 *
 * 背景（2026-12-05 SSRF診断）:
 *   価格チェック（在庫確認）が poster 登録 URL を Pod 内から無検証で
 *   fetch していた。登録時チェック（redirect-safety.js）には IPv6 表記
 *   のすり抜けがあり、DNS 解決後IPの検証もリダイレクト先の再検証も
 *   無かった。本モジュールは取得の直前で以下を全て行う:
 *     - スキームは http/https のみ
 *     - ホスト名は DNS 解決し、得られた全アドレス（IPv4/IPv6、
 *       IPv4射影IPv6 を含む）がプライベート/予約済み帯なら取得しない
 *     - 接続先は検証済みアドレスに固定する（カスタム lookup で接続時
 *       再解決を差し替えるため、検証と接続の間の DNS 差し替えにも耐える）
 *     - リダイレクトは上限まで手動で追い、各ホップで同じ検証を繰り返す
 *     - 全体タイムアウトで打ち切り、本文は読まずヘッダのみで判定する
 *
 * isPrivateOrReservedIp は redirect-safety.js の登録時チェックと共有し、
 * 判定ロジックを一本化している。
 */

const dns = require('node:dns');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');

/* ------------------------------------------------------------------ */
/* IP 範囲判定（IPv4 / IPv6）                                            */
/* ------------------------------------------------------------------ */

const IPV4_BLOCKED_CIDRS = [
  ['0.0.0.0', 8], // "this" network
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // CGNAT shared address space
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local (cloud metadata 169.254.169.254 を含む)
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // TEST-NET-1 (documentation)
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // TEST-NET-2 (documentation)
  ['203.0.113.0', 24], // TEST-NET-3 (documentation)
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved (255.255.255.255 を含む)
];

const IPV6_BLOCKED_CIDRS = [
  ['::', 128], // unspecified
  ['::1', 128], // loopback
  ['64:ff9b::', 96], // NAT64 well-known prefix（埋め込みIPv4経由の到達を防ぐ）
  ['64:ff9b:1::', 48], // NAT64 local-use prefix
  ['100::', 64], // discard-only
  ['2001::', 32], // Teredo（埋め込みIPv4経由の到達を防ぐ）
  ['2001:db8::', 32], // documentation
  ['fc00::', 7], // unique local
  ['fe80::', 10], // link-local
  ['ff00::', 8], // multicast
];

function ipv4ToInt(ip) {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const v = Number(p);
    if (v > 255) return null;
    n = n * 256 + v;
  }
  return n;
}

/** IPv6 文字列を 16 バイトの配列にする。パース不能なら null。 */
function ipv6ToBytes(ip) {
  let s = ip.toLowerCase();
  // 末尾の埋め込み IPv4（::ffff:127.0.0.1 等）を16進2グループに変換する
  const lastColon = s.lastIndexOf(':');
  if (lastColon >= 0) {
    const tail = s.slice(lastColon + 1);
    if (tail.includes('.')) {
      const v4 = ipv4ToInt(tail);
      if (v4 === null) return null;
      const hi = Math.floor(v4 / 65536).toString(16);
      const lo = (v4 % 65536).toString(16);
      s = s.slice(0, lastColon + 1) + hi + ':' + lo;
    }
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tailGroups = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  if (halves.length === 1 && head.length !== 8) return null;
  const missing = 8 - head.length - tailGroups.length;
  if (missing < 0) return null;
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill('0'), ...tailGroups];
  if (groups.length !== 8) return null;
  const bytes = [];
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    const v = parseInt(g, 16);
    bytes.push(Math.floor(v / 256), v % 256);
  }
  return bytes;
}

function bytesInCidr(bytes, baseBytes, bits) {
  const full = Math.floor(bits / 8);
  const rem = bits % 8;
  for (let i = 0; i < full; i++) {
    if (bytes[i] !== baseBytes[i]) return false;
  }
  if (rem === 0) return true;
  const mask = (0xff << (8 - rem)) & 0xff;
  return (bytes[full] & mask) === (baseBytes[full] & mask);
}

const IPV4_BLOCKED = IPV4_BLOCKED_CIDRS.map(([base, bits]) => ({ base: ipv4ToInt(base), bits }));
const IPV6_BLOCKED = IPV6_BLOCKED_CIDRS.map(([base, bits]) => ({ base: ipv6ToBytes(base), bits }));

function ipv4IntIsBlocked(n) {
  for (const r of IPV4_BLOCKED) {
    const shift = 32 - r.bits;
    if (Math.floor(n / 2 ** shift) === Math.floor(r.base / 2 ** shift)) return true;
  }
  return false;
}

/**
 * IP リテラルがプライベート/予約済み帯かどうか。
 * 角括弧付き IPv6（URL の hostname 形式）も受け付ける。
 * IP リテラルでない文字列（ホスト名等）については false を返す
 * （ホスト名の安全性は解決後IPで判定する。呼び出し側の責務）。
 */
function isPrivateOrReservedIp(ip) {
  if (typeof ip !== 'string') return false;
  let h = ip.trim().toLowerCase();
  if (h.startsWith('[') && h.endsWith(']')) h = h.slice(1, -1);
  const fam = net.isIP(h);
  if (fam === 4) {
    const n = ipv4ToInt(h);
    if (n === null) return true;
    return ipv4IntIsBlocked(n);
  }
  if (fam === 6) {
    const bytes = ipv6ToBytes(h);
    if (!bytes) return true;
    // IPv4-mapped IPv6（::ffff:0:0/96）は一律拒否（別表記での内部指定を防ぐ）
    const isMapped =
      bytes.slice(0, 10).every((b) => b === 0) && bytes[10] === 0xff && bytes[11] === 0xff;
    if (isMapped) return true;
    // IPv4-translated IPv6（::ffff:0:0/96）は埋め込み IPv4 で判定する
    const isTranslated =
      bytes.slice(0, 8).every((b) => b === 0) &&
      bytes[8] === 0xff && bytes[9] === 0xff &&
      bytes[10] === 0 && bytes[11] === 0;
    if (isTranslated) {
      const embedded = bytes[12] * 2 ** 24 + bytes[13] * 2 ** 16 + bytes[14] * 256 + bytes[15];
      return ipv4IntIsBlocked(embedded);
    }
    // 6to4（2002::/16）は埋め込み IPv4 が内部帯なら拒否する
    if (bytes[0] === 0x20 && bytes[1] === 0x02) {
      const embedded = bytes[2] * 2 ** 24 + bytes[3] * 2 ** 16 + bytes[4] * 256 + bytes[5];
      if (ipv4IntIsBlocked(embedded)) return true;
    }
    for (const r of IPV6_BLOCKED) {
      if (bytesInCidr(bytes, r.base, r.bits)) return true;
    }
    return false;
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* 解決後IPの検証                                                       */
/* ------------------------------------------------------------------ */

function blockedError(message) {
  const e = new Error(message);
  e.code = 'SSRF_BLOCKED';
  return e;
}

/**
 * ホスト（IPリテラル or ホスト名）について、接続に使ってよい公開
 * アドレスの一覧を返す。1つでもプライベート/予約済みが混ざれば全体を
 * 拒否する（フォールバックで内部に届く経路を残さない）。
 * @returns {Promise<Array<{address:string, family:number}>>}
 */
async function resolvePublicAddresses(host) {
  let h = String(host || '').trim();
  if (h.startsWith('[') && h.endsWith(']')) h = h.slice(1, -1);
  const fam = net.isIP(h);
  if (fam) {
    if (isPrivateOrReservedIp(h)) {
      throw blockedError(`blocked address: ${h}`);
    }
    return [{ address: h, family: fam }];
  }
  const addrs = await dns.promises.lookup(h, { all: true, verbatim: true });
  if (!addrs || addrs.length === 0) {
    throw new Error(`DNS lookup returned no addresses: ${h}`);
  }
  for (const a of addrs) {
    if (isPrivateOrReservedIp(a.address)) {
      throw blockedError(`host ${h} resolves to a private/reserved address: ${a.address}`);
    }
  }
  return addrs;
}

/* ------------------------------------------------------------------ */
/* SSRF 対策付きフェッチ（ステータス取得用）                              */
/* ------------------------------------------------------------------ */

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function requestToAddress(u, target, { headers, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const isHttps = u.protocol === 'https:';
    const lib = isHttps ? https : http;
    let host = u.hostname;
    if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
    // 接続先を検証済みアドレスに固定する。Node の DNS 再解決を差し替える
    // ため、検証後に DNS が内部IPへ差し替わっても接続先は変わらない。
    const pinnedLookup = (hostname, opts, cb) => {
      if (opts && opts.all) cb(null, [target]);
      else cb(null, target.address, target.family);
    };
    const options = {
      protocol: u.protocol,
      hostname: host,
      port: u.port ? Number(u.port) : isHttps ? 443 : 80,
      path: (u.pathname || '/') + (u.search || ''),
      method: 'GET',
      headers,
      lookup: pinnedLookup,
      agent: false,
    };
    if (isHttps && net.isIP(host) === 0) options.servername = host;
    let known = null; // 応答ヘッダを受けたらステータスは確定として保持する
    const req = lib.request(options, (res) => {
      known = { status: res.statusCode, headers: res.headers };
      // 用途はステータス（とリダイレクト先ヘッダ）の判定のみ。本文は
      // 読まない: ヘッダが届いた時点で結果を確定し、接続は即座に閉じる。
      // これにより、大きなページや低速な配信でも全体タイムアウトを
      // 消費し尽くさない。本文が必要な用途には使わないこと。
      res.on('error', () => {});
      resolve(known);
      setImmediate(() => req.destroy());
    });
    req.setTimeout(Math.max(1, timeoutMs), () => {
      req.destroy(new Error(`fetch timed out after ${timeoutMs}ms`));
    });
    req.on('error', (e) => {
      // 本文の読み捨て中に切れても、ステータス確定済みならそれで判定する
      if (known) resolve(known);
      else reject(e);
    });
    req.end();
  });
}

/**
 * 検証済みアドレスを順に試す（CDN の一部エッジが応答しない場合の
 * フォールバック。undici の happy-eyeballs 的挙動に寄せる）。
 * 全体の締切（deadline）を超えては試さない。
 */
async function requestOnce(u, addresses, { headers, deadline }) {
  let lastErr = null;
  for (const target of addresses) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    try {
      return await requestToAddress(u, target, {
        headers,
        timeoutMs: Math.min(remaining, 5000),
      });
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('no address could be connected');
}

/**
 * 公開URLの HTTP ステータスを安全に取得する。
 * リダイレクトは各ホップで「解決後IPの検証＋接続先固定」をやり直す。
 * 本文は読まない（ヘッダで結果を確定する。在庫確認はステータスのみで
 * 判定するため）。
 * @returns {Promise<{status:number, finalUrl:string, redirects:number}>}
 */
async function fetchPublicHttpStatus(rawUrl, options = {}) {
  const timeoutMs = options.timeoutMs ?? 10000;
  const maxRedirects = options.maxRedirects ?? 5;
  const headers = options.headers || {};
  const deadline = Date.now() + timeoutMs;
  let current = String(rawUrl);
  for (let hop = 0; hop <= maxRedirects; hop++) {
    let u;
    try {
      u = new URL(current);
    } catch {
      throw new Error(`invalid URL: ${current}`);
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      throw blockedError(`blocked scheme: ${u.protocol}`);
    }
    if (u.username || u.password) {
      throw blockedError('URLs with embedded credentials are not allowed');
    }
    if (Date.now() >= deadline) throw new Error(`fetch timed out after ${timeoutMs}ms`);
    const addresses = await resolvePublicAddresses(u.hostname);
    const r = await requestOnce(u, addresses, { headers, deadline });
    if (REDIRECT_STATUSES.has(r.status) && r.headers.location) {
      if (hop === maxRedirects) throw new Error(`too many redirects (>${maxRedirects})`);
      current = new URL(r.headers.location, u).toString();
      continue;
    }
    return { status: r.status, finalUrl: current, redirects: hop };
  }
  throw new Error(`too many redirects (>${maxRedirects})`);
}

module.exports = {
  isPrivateOrReservedIp,
  resolvePublicAddresses,
  fetchPublicHttpStatus,
};
