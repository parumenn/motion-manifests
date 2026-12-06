// リサーチ掲示板 (research.parumenn.com) — エージェント共通のリサーチ結果集約API
// 依存ゼロ (node:20 標準のみ)。データは PostgreSQL (クラスタ内 postgres-svc) に保存し、
// 1エントリ=1レコードの INSERT + url_norm の UNIQUE 制約で同時書き込みの欠落と重複を防ぐ。
// PG クライアントは books と同じく PostgreSQL ワイヤプロトコルの最小実装。
import http from 'node:http';
import net from 'node:net';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const PORT = Number(process.env.PORT || 8080);
const STATIC_DIR = process.env.STATIC_DIR || path.join(process.cwd(), 'app');
const GOAL_PER_LANG = Number(process.env.RBOARD_GOAL_PER_LANG || 400);
const PG_CFG = { host: process.env.RBOARD_PG_HOST || 'postgres-svc', port: Number(process.env.RBOARD_PG_PORT || 5432), user: process.env.RBOARD_PG_USER || 'rboard', db: process.env.RBOARD_PG_DB || 'rboard_db', password: process.env.RBOARD_PG_PASSWORD || '' };

// 対象言語 (15言語)。コード -> 表示名
const LANGS = [
  ['ja', '日本語'], ['en', '英語'], ['ko', '韓国語'],
  ['zh-Hans', '中国語（簡体字）'], ['zh-Hant', '中国語（繁体字）'],
  ['fr', 'フランス語'], ['es', 'スペイン語'], ['ru', 'ロシア語'],
  ['pt', 'ポルトガル語'], ['de', 'ドイツ語'], ['it', 'イタリア語'],
  ['id', 'インドネシア語'], ['vi', 'ベトナム語'], ['th', 'タイ語'], ['hi', 'ヒンディー語'],
];
const LANG_SET = new Set(LANGS.map(([c]) => c));
const LANG_LABEL = Object.fromEntries(LANGS);

// ---------- URL 正規化 (重複判定キー) ----------
// スキームは捨て、www. 除去、末尾スラッシュ除去、トラッキングパラメータ除去、残りはソート。
// youtu.be は youtube.com/watch?v= 形式へ、twitter.com は x.com へ寄せる。
const DROP_PARAMS = /^(utm_.+|fbclid|gclid|dclid|yclid|igshid|ref|ref_src|ref_url|si|feature|spm|mc_cid|mc_eid|_gl|_ga|t)$/i;
function normalizeUrl(raw) {
  const u = new URL(String(raw).trim());
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('url_must_be_http');
  let host = u.hostname.toLowerCase();
  if (host.startsWith('www.')) host = host.slice(4);
  if (host === 'm.youtube.com' || host === 'music.youtube.com') host = 'youtube.com';
  if (host === 'twitter.com' || host === 'mobile.twitter.com') host = 'x.com';
  if (host === 'youtu.be') {
    const id = u.pathname.split('/').filter(Boolean)[0] || '';
    return 'youtube.com/watch?v=' + id;
  }
  let p = u.pathname || '';
  if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
  if (p === '/') p = '';
  const params = [...u.searchParams.entries()].filter(([k]) => !DROP_PARAMS.test(k));
  params.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1));
  const qs = params.map(([k, v]) => k + '=' + v).join('&');
  return host + p + (qs ? '?' + qs : '');
}

// ---------- PostgreSQL minimal client (simple query protocol, SCRAM-SHA-256 / md5 / cleartext) ----------
let pgReady = false;
const pg = {
  sock: null, waiters: [], msgQueue: [],
  send(type, body) { const len = Buffer.alloc(4); len.writeInt32BE(body.length + 4); this.sock.write(Buffer.concat([Buffer.from(type), len, body])); },
  sendRaw(buf) { this.sock.write(buf); },
  deliver(msg) { const w = this.waiters.shift(); if (w) w.resolve(msg); else this.msgQueue.push(msg); },
  next() { if (this.msgQueue.length) return Promise.resolve(this.msgQueue.shift()); return new Promise((resolve, reject) => this.waiters.push({ resolve, reject })); },
  failAll(e) { const w = this.waiters.splice(0); for (const x of w) x.reject(e); },
};
function pgMsgBody(parts) { return Buffer.concat(parts); }
function pgCString(s) { return Buffer.concat([Buffer.from(String(s), 'utf8'), Buffer.from([0])]); }
function pgParseError(body) {
  let msg = 'pg_error', code = '', detail = ''; let off = 0;
  while (off < body.length && body[off] !== 0) {
    const f = String.fromCharCode(body[off]); const end = body.indexOf(0, off + 1);
    const val = body.subarray(off + 1, end < 0 ? body.length : end).toString('utf8');
    if (f === 'M') msg = val; else if (f === 'C') code = val; else if (f === 'D') detail = val;
    off = (end < 0 ? body.length : end + 1);
  }
  const e = new Error(msg); e.pgCode = code; e.pgDetail = detail; return e;
}
async function pgConnect() {
  if (pg.sock && pgReady) return;
  if (pg.sock) { try { pg.sock.destroy(); } catch {} pg.sock = null; }
  await new Promise((resolve, reject) => {
    const sock = net.connect(PG_CFG.port, PG_CFG.host);
    pg.sock = sock;
    let buf = Buffer.alloc(0);
    const to = setTimeout(() => { try { sock.destroy(); } catch {} reject(new Error('pg_connect_timeout')); }, 10000);
    sock.on('data', d => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 5) {
        const len = buf.readInt32BE(1);
        if (len < 4 || buf.length < 1 + len) break;
        const type = String.fromCharCode(buf[0]);
        const body = Buffer.from(buf.subarray(5, 1 + len));
        buf = buf.subarray(1 + len);
        pg.deliver({ type, body });
      }
    });
    sock.on('error', e => { pgReady = false; pg.failAll(e); clearTimeout(to); reject(e); });
    sock.on('close', () => { pgReady = false; pg.failAll(new Error('pg_closed')); });
    sock.on('connect', async () => {
      try {
        const params = pgMsgBody([pgCString('user'), pgCString(PG_CFG.user), pgCString('database'), pgCString(PG_CFG.db), Buffer.from([0])]);
        const head = Buffer.alloc(8); head.writeInt32BE(params.length + 8, 0); head.writeInt32BE(196608, 4);
        pg.sendRaw(Buffer.concat([head, params]));
        let scram = null;
        for (;;) {
          const m = await pg.next();
          if (m.type === 'E') throw pgParseError(m.body);
          if (m.type === 'Z') break;
          if (m.type === 'R') {
            const code = m.body.readInt32BE(0);
            if (code === 0) continue;
            if (code === 3) { pg.send('p', pgCString(PG_CFG.password)); continue; }
            if (code === 5) {
              const salt = m.body.subarray(4, 8);
              const stage1 = crypto.createHash('md5').update(PG_CFG.password + PG_CFG.user).digest('hex');
              const stage2 = crypto.createHash('md5').update(Buffer.concat([Buffer.from(stage1), salt])).digest('hex');
              pg.send('p', pgCString('md5' + stage2)); continue;
            }
            if (code === 10) {
              const nonce = crypto.randomBytes(18).toString('base64');
              const uname = PG_CFG.user.replace(/=/g, '=3D').replace(/,/g, '=2C');
              scram = { nonce, bare: 'n=' + uname + ',r=' + nonce };
              const mech = pgCString('SCRAM-SHA-256');
              const first = Buffer.from('n,,' + scram.bare, 'utf8');
              const lenb = Buffer.alloc(4); lenb.writeInt32BE(first.length);
              pg.send('p', pgMsgBody([mech, lenb, first])); continue;
            }
            if (code === 11 && scram) {
              const sf = m.body.subarray(4).toString('utf8');
              const parts = {}; for (const kv of sf.split(',')) { const i = kv.indexOf('='); parts[kv.slice(0, i)] = kv.slice(i + 1); }
              const salt = Buffer.from(parts.s, 'base64'); const iter = Number(parts.i);
              const salted = crypto.pbkdf2Sync(PG_CFG.password, salt, iter, 32, 'sha256');
              const clientKey = crypto.createHmac('sha256', salted).update('Client Key').digest();
              const storedKey = crypto.createHash('sha256').update(clientKey).digest();
              const finalNoProof = 'c=biws,r=' + parts.r;
              const authMsg = scram.bare + ',' + sf + ',' + finalNoProof;
              const sig = crypto.createHmac('sha256', storedKey).update(authMsg).digest();
              const proof = Buffer.alloc(32); for (let i = 0; i < 32; i++) proof[i] = clientKey[i] ^ sig[i];
              scram.expected = crypto.createHmac('sha256', crypto.createHmac('sha256', salted).update('Server Key').digest()).update(authMsg).digest('base64');
              pg.send('p', Buffer.from(finalNoProof + ',p=' + proof.toString('base64'), 'utf8')); continue;
            }
            if (code === 12 && scram) {
              const v = /(?:^|,)v=([^,]+)/.exec(m.body.subarray(4).toString('utf8'));
              if (!v || v[1] !== scram.expected) throw new Error('scram_server_signature_mismatch');
              continue;
            }
            throw new Error('pg_auth_unsupported_' + code);
          }
        }
        pgReady = true; clearTimeout(to); resolve();
      } catch (e) { clearTimeout(to); reject(e); }
    });
  });
}
let pgQueue = Promise.resolve();
function dbQuery(sql) {
  const run = async () => {
    await pgConnect();
    pg.send('Q', pgCString(sql));
    let cols = null; const rows = []; let err = null;
    for (;;) {
      const m = await pg.next();
      if (m.type === 'Z') break;
      if (m.type === 'E') { err = pgParseError(m.body); continue; }
      if (m.type === 'T') {
        cols = []; let off = 0; const n = m.body.readInt16BE(off); off += 2;
        for (let i = 0; i < n; i++) { const end = m.body.indexOf(0, off); cols.push(m.body.subarray(off, end).toString('utf8')); off = end + 1 + 18; }
        continue;
      }
      if (m.type === 'D' && cols) {
        let off = 0; const n = m.body.readInt16BE(off); off += 2; const row = {};
        for (let i = 0; i < n; i++) { const len = m.body.readInt32BE(off); off += 4; row[cols[i]] = len < 0 ? null : m.body.subarray(off, off + len).toString('utf8'); if (len > 0) off += len; }
        rows.push(row); continue;
      }
    }
    if (err) throw err;
    return rows;
  };
  const p = pgQueue.then(run, run);
  pgQueue = p.catch(() => {});
  return p;
}
const lit = v => v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : "'" + String(v).replace(/'/g, "''") + "'";
const likeEsc = s => String(s).replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_').replace(/'/g, "''");

async function initDb() {
  await dbQuery(`CREATE TABLE IF NOT EXISTS entries (
    id BIGSERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    url TEXT NOT NULL,
    url_norm TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL DEFAULT 'その他',
    lang TEXT NOT NULL,
    memo TEXT NOT NULL DEFAULT '',
    author TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await dbQuery(`CREATE INDEX IF NOT EXISTS entries_lang_idx ON entries(lang)`);
  await dbQuery(`CREATE INDEX IF NOT EXISTS entries_created_idx ON entries(created_at DESC)`);
  // 削除ログ: 物理削除したエントリの内容をここに残し、後から追えるようにする。
  // url_norm に UNIQUE は付けない (削除済みURLの再登録を妨げないため)。
  await dbQuery(`CREATE TABLE IF NOT EXISTS deletion_log (
    id BIGSERIAL PRIMARY KEY,
    entry_id BIGINT NOT NULL,
    name TEXT NOT NULL,
    url TEXT NOT NULL,
    url_norm TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT '',
    lang TEXT NOT NULL DEFAULT '',
    memo TEXT NOT NULL DEFAULT '',
    author TEXT NOT NULL DEFAULT '',
    entry_created_at TIMESTAMPTZ,
    deleted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_by TEXT NOT NULL DEFAULT '',
    reason TEXT NOT NULL DEFAULT ''
  )`);
}

// ---------- HTTP ----------
// 認証なし (まさき決定 2026-12-06): リサーチ期間だけの一時的な掲示板のため、
// 投稿・検索・件数・削除のすべてを認証なしで叩ける形にする。終わったらクローズする前提。
function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}
function rowOut(r) {
  return { id: Number(r.id), name: r.name, url: r.url, kind: r.kind, lang: r.lang, lang_label: LANG_LABEL[r.lang] || r.lang, memo: r.memo, author: r.author, created_at: r.created_at };
}
async function readBody(req) {
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > 65536) throw new Error('body_too_large'); chunks.push(c); }
  return Buffer.concat(chunks).toString('utf8');
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://x');
    const p = u.pathname;
    if (p === '/healthz') { return sendJson(res, pgReady ? 200 : 503, { ok: pgReady }); }
    if (p === '/' || p === '/index.html') {
      const f = path.join(STATIC_DIR, 'index.html');
      const html = fs.readFileSync(f);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': html.length });
      return res.end(html);
    }
    if (!p.startsWith('/api/')) return sendJson(res, 404, { ok: false, error: 'not_found' });
    if (!pgReady) return sendJson(res, 503, { ok: false, error: 'db_unavailable' });

    if (p === '/api/langs' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, langs: LANGS.map(([code, label]) => ({ code, label })), goal_per_lang: GOAL_PER_LANG });
    }

    if (p === '/api/stats' && req.method === 'GET') {
      const rows = await dbQuery(`SELECT lang, COUNT(*)::int AS cnt FROM entries GROUP BY lang`);
      const counts = Object.fromEntries(rows.map(r => [r.lang, Number(r.cnt)]));
      const langs = LANGS.map(([code, label]) => {
        const count = counts[code] || 0;
        return { code, label, count, goal: GOAL_PER_LANG, remaining: Math.max(0, GOAL_PER_LANG - count), achieved: count >= GOAL_PER_LANG };
      });
      const total = langs.reduce((s, l) => s + l.count, 0);
      return sendJson(res, 200, { ok: true, total, goal_total: GOAL_PER_LANG * LANGS.length, langs });
    }

    if (p === '/api/entries/check' && req.method === 'GET') {
      const raw = u.searchParams.get('url') || '';
      let norm;
      try { norm = normalizeUrl(raw); } catch { return sendJson(res, 400, { ok: false, error: 'invalid_url' }); }
      const rows = await dbQuery(`SELECT * FROM entries WHERE url_norm=${lit(norm)}`);
      if (!rows.length) return sendJson(res, 200, { ok: true, exists: false, url_norm: norm });
      return sendJson(res, 200, { ok: true, exists: true, url_norm: norm, entry: rowOut(rows[0]) });
    }

    if (p === '/api/entries/search' && req.method === 'GET') {
      const q = (u.searchParams.get('q') || '').trim();
      const lang = u.searchParams.get('lang') || '';
      const kind = (u.searchParams.get('kind') || '').trim();
      const limit = Math.min(200, Math.max(1, Number(u.searchParams.get('limit') || 50)));
      const offset = Math.max(0, Number(u.searchParams.get('offset') || 0));
      const where = [];
      if (q) {
        const pat = "'%" + likeEsc(q) + "%'";
        let urlClause = '';
        try { const norm = normalizeUrl(q); urlClause = ` OR url_norm LIKE '%${likeEsc(norm)}%'`; } catch {}
        where.push(`(name ILIKE ${pat} OR url ILIKE ${pat} OR memo ILIKE ${pat} OR author ILIKE ${pat}${urlClause})`);
      }
      if (lang) { if (!LANG_SET.has(lang)) return sendJson(res, 400, { ok: false, error: 'invalid_lang' }); where.push(`lang=${lit(lang)}`); }
      if (kind) where.push(`kind=${lit(kind)}`);
      const wsql = where.length ? 'WHERE ' + where.join(' AND ') : '';
      const totalRows = await dbQuery(`SELECT COUNT(*)::int AS cnt FROM entries ${wsql}`);
      const rows = await dbQuery(`SELECT * FROM entries ${wsql} ORDER BY created_at DESC, id DESC LIMIT ${limit} OFFSET ${offset}`);
      return sendJson(res, 200, { ok: true, total: Number(totalRows[0].cnt), limit, offset, entries: rows.map(rowOut) });
    }

    if (p === '/api/entries' && req.method === 'GET') {
      u.searchParams.set('limit', u.searchParams.get('limit') || '50');
      req.url = '/api/entries/search?' + u.searchParams.toString();
      // 単純化のため一覧は search と同一処理 (q なし)
      const lang = u.searchParams.get('lang') || '';
      const limit = Math.min(200, Math.max(1, Number(u.searchParams.get('limit') || 50)));
      const offset = Math.max(0, Number(u.searchParams.get('offset') || 0));
      const where = [];
      if (lang) { if (!LANG_SET.has(lang)) return sendJson(res, 400, { ok: false, error: 'invalid_lang' }); where.push(`lang=${lit(lang)}`); }
      const wsql = where.length ? 'WHERE ' + where.join(' AND ') : '';
      const totalRows = await dbQuery(`SELECT COUNT(*)::int AS cnt FROM entries ${wsql}`);
      const rows = await dbQuery(`SELECT * FROM entries ${wsql} ORDER BY created_at DESC, id DESC LIMIT ${limit} OFFSET ${offset}`);
      return sendJson(res, 200, { ok: true, total: Number(totalRows[0].cnt), limit, offset, entries: rows.map(rowOut) });
    }

    if (p === '/api/entries' && req.method === 'POST') {
      let data;
      try { data = JSON.parse(await readBody(req) || '{}'); } catch { return sendJson(res, 400, { ok: false, error: 'invalid_json' }); }
      const name = String(data.name || '').trim();
      const url = String(data.url || '').trim();
      const lang = String(data.lang || '').trim();
      const kind = String(data.kind || 'その他').trim() || 'その他';
      const memo = String(data.memo || '').trim();
      const author = String(data.author || '').trim();
      if (!name || name.length > 300) return sendJson(res, 400, { ok: false, error: 'invalid_name', message: 'name は必須 (300文字以内)' });
      if (!url || url.length > 2000) return sendJson(res, 400, { ok: false, error: 'invalid_url', message: 'url は必須 (2000文字以内)' });
      if (!LANG_SET.has(lang)) return sendJson(res, 400, { ok: false, error: 'invalid_lang', message: 'lang は対象15言語のコードのいずれか', langs: LANGS.map(([c]) => c) });
      if (kind.length > 50) return sendJson(res, 400, { ok: false, error: 'invalid_kind' });
      if (memo.length > 2000) return sendJson(res, 400, { ok: false, error: 'invalid_memo' });
      if (!author || author.length > 100) return sendJson(res, 400, { ok: false, error: 'invalid_author', message: 'author (投稿者名: 名前>>muse番号) は必須' });
      let norm;
      try { norm = normalizeUrl(url); } catch { return sendJson(res, 400, { ok: false, error: 'invalid_url', message: 'http/https のURLを指定してください' }); }
      try {
        const rows = await dbQuery(`INSERT INTO entries(name,url,url_norm,kind,lang,memo,author) VALUES(${lit(name)},${lit(url)},${lit(norm)},${lit(kind)},${lit(lang)},${lit(memo)},${lit(author)}) RETURNING *`);
        return sendJson(res, 201, { ok: true, entry: rowOut(rows[0]) });
      } catch (e) {
        if (e.pgCode === '23505') {
          const rows = await dbQuery(`SELECT * FROM entries WHERE url_norm=${lit(norm)}`);
          return sendJson(res, 409, { ok: false, error: 'duplicate', message: 'このURLは登録済みです', url_norm: norm, existing: rows.length ? rowOut(rows[0]) : null });
        }
        throw e;
      }
    }

    // 管理者による重複エントリの削除 (物理削除 + 削除ログ記録、URLは再登録可能に戻る)
    const delMatch = /^\/api\/entries\/(\d+)$/.exec(p);
    if (delMatch && req.method === 'DELETE') {
      const id = Number(delMatch[1]);
      let data = {};
      try { data = JSON.parse(await readBody(req) || '{}'); } catch {}
      const reason = String(data.reason || '重複確認済み').slice(0, 500);
      const deletedBy = String(data.deleted_by || 'ここにゃす>>muse0').slice(0, 100);
      const rows = await dbQuery(`WITH del AS (DELETE FROM entries WHERE id=${id} RETURNING *)
        INSERT INTO deletion_log(entry_id,name,url,url_norm,kind,lang,memo,author,entry_created_at,deleted_by,reason)
        SELECT id,name,url,url_norm,kind,lang,memo,author,created_at,${lit(deletedBy)},${lit(reason)} FROM del
        RETURNING id AS log_id, entry_id, name, url, lang, author, deleted_at`);
      if (!rows.length) return sendJson(res, 404, { ok: false, error: 'not_found', message: 'そのIDのエントリはありません' });
      const r = rows[0];
      return sendJson(res, 200, { ok: true, deleted: { id: Number(r.entry_id), name: r.name, url: r.url, lang: r.lang, lang_label: LANG_LABEL[r.lang] || r.lang, author: r.author }, log_id: Number(r.log_id), deleted_at: r.deleted_at, reason });
    }

    if (p === '/api/deletion-log' && req.method === 'GET') {
      const limit = Math.min(200, Math.max(1, Number(u.searchParams.get('limit') || 50)));
      const offset = Math.max(0, Number(u.searchParams.get('offset') || 0));
      const totalRows = await dbQuery(`SELECT COUNT(*)::int AS cnt FROM deletion_log`);
      const rows = await dbQuery(`SELECT * FROM deletion_log ORDER BY deleted_at DESC, id DESC LIMIT ${limit} OFFSET ${offset}`);
      return sendJson(res, 200, { ok: true, total: Number(totalRows[0].cnt), limit, offset, logs: rows.map(r => ({ log_id: Number(r.id), entry_id: Number(r.entry_id), name: r.name, url: r.url, kind: r.kind, lang: r.lang, lang_label: LANG_LABEL[r.lang] || r.lang, memo: r.memo, author: r.author, entry_created_at: r.entry_created_at, deleted_at: r.deleted_at, deleted_by: r.deleted_by, reason: r.reason })) });
    }

    return sendJson(res, 404, { ok: false, error: 'not_found' });
  } catch (e) {
    console.error('request_error', e && e.message);
    if (!res.headersSent) sendJson(res, 500, { ok: false, error: 'internal_error' });
  }
});

// 起動: PG 接続とスキーマ初期化をリトライしながら待つ
(async () => {
  server.listen(PORT, () => console.log('rboard listening on ' + PORT));
  for (let i = 0; i < 60; i++) {
    try { await initDb(); console.log('db ready'); break; }
    catch (e) { console.error('db init retry', i, e.message); pgReady = false; if (pg.sock) { try { pg.sock.destroy(); } catch {} pg.sock = null; } await new Promise(r => setTimeout(r, 3000)); }
  }
})();
