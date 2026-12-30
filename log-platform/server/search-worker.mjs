// @bun
// src/spl.ts
class SplError extends Error {
  position;
  length;
  constructor(message, position, length = 0) {
    super(message);
    this.position = position;
    this.length = length;
  }
}
function splSplitPipes(query) {
  const parts = [];
  let cur = "";
  let curStart = 0;
  let quote = null;
  for (let i = 0;i < query.length; i++) {
    const ch = query[i];
    if (quote) {
      cur += ch;
      if (ch === quote)
        quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
    } else if (ch === "|") {
      parts.push({ text: cur, start: curStart });
      cur = "";
      curStart = i + 1;
    } else {
      cur += ch;
    }
  }
  parts.push({ text: cur, start: curStart });
  return parts;
}
function splTokenize(segment) {
  const tokens = [];
  let cur = "";
  let quote = null;
  let has = false;
  let start = 0;
  for (let i = 0;i < segment.length; i++) {
    const ch = segment[i];
    if (quote) {
      if (ch === quote)
        quote = null;
      else
        cur += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      if (!has)
        start = i;
      has = true;
    } else if (/\s/.test(ch)) {
      if (has || cur)
        tokens.push({ text: cur, start, end: i });
      cur = "";
      has = false;
    } else {
      if (!has && !cur)
        start = i;
      cur += ch;
      has = true;
    }
  }
  if (has || cur)
    tokens.push({ text: cur, start, end: segment.length });
  return tokens;
}
var TERM_RE = /^([A-Za-z_][A-Za-z0-9_]*)(!=|=)([\s\S]*)$/;
function fieldOrError(name, fields, pos, indexName) {
  if (fields.includes(name))
    return name;
  throw new SplError(`\u672A\u77E5\u306E\u30D5\u30A3\u30FC\u30EB\u30C9\u3067\u3059: ${name}\uFF08index=${indexName} \u3067\u4F7F\u3048\u308B\u30D5\u30A3\u30FC\u30EB\u30C9: ${fields.join(" / ")}\uFF09`, pos, name.length);
}
function parseSpl(query, registry) {
  const segments = splSplitPipes(query);
  const searchSeg = segments[0] ?? { text: "", start: 0 };
  const searchTokens = splTokenize(searchSeg.text);
  let index = registry.defaultIndex;
  let indexPos = 0;
  for (const tok of searchTokens) {
    const m = TERM_RE.exec(tok.text);
    if (m && m[1] === "index") {
      if (!m[3]) {
        throw new SplError("index \u306E\u5024\u304C\u7A7A\u3067\u3059", searchSeg.start + tok.start, tok.text.length);
      }
      index = m[3];
      indexPos = searchSeg.start + tok.start + tok.text.indexOf(m[3]);
    }
  }
  const indexDef = registry.indexes[index];
  if (!indexDef) {
    throw new SplError(`\u5B9A\u7FA9\u3055\u308C\u3066\u3044\u306A\u3044 index \u3067\u3059: ${index}\uFF08\u4F7F\u3048\u308B index: ${Object.keys(registry.indexes).join(" / ")}\uFF09`, indexPos, index.length);
  }
  const fields = indexDef.fields;
  const groups = [[]];
  let negateNext = false;
  for (let ti = 0;ti < searchTokens.length; ti++) {
    const tok = searchTokens[ti];
    const absPos = searchSeg.start + tok.start;
    if (tok.text.toUpperCase() === "OR") {
      groups.push([]);
      continue;
    }
    if (tok.text.toUpperCase() === "NOT") {
      negateNext = true;
      continue;
    }
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(tok.text)) {
      const head = searchTokens[ti + 1];
      if (head && (/^in$/i.test(head.text) || /^in\(/i.test(head.text))) {
        const field = fieldOrError(tok.text, fields, absPos, index);
        let listText;
        if (/^in$/i.test(head.text)) {
          const parts = [];
          let closed = false;
          let j = ti + 2;
          for (;j < searchTokens.length; j++) {
            parts.push(searchTokens[j].text);
            if (searchTokens[j].text.endsWith(")")) {
              closed = true;
              break;
            }
          }
          if (!closed) {
            throw new SplError("IN \u306E\u30EA\u30B9\u30C8\u304C ) \u3067\u9589\u3058\u3089\u308C\u3066\u3044\u307E\u305B\u3093", absPos, tok.text.length);
          }
          listText = parts.join("");
          ti = j;
        } else {
          listText = head.text.slice(2);
          ti = ti + 1;
        }
        if (!listText.startsWith("(") || !listText.endsWith(")")) {
          throw new SplError("IN \u306E\u5F8C\u306B\u306F (\u50241, \u50242, ...) \u306E\u30EA\u30B9\u30C8\u304C\u5FC5\u8981\u3067\u3059", absPos, tok.text.length);
        }
        const values = listText.slice(1, -1).split(",").map((s) => s.trim().replace(/^["']+|["']+$/g, "")).filter((s) => s.length > 0);
        if (values.length === 0) {
          throw new SplError("IN \u306E\u30EA\u30B9\u30C8\u304C\u7A7A\u3067\u3059", absPos, tok.text.length);
        }
        if (values.length > 100) {
          throw new SplError("IN \u306E\u30EA\u30B9\u30C8\u306F100\u4EF6\u307E\u3067\u3067\u3059", absPos, tok.text.length);
        }
        groups[groups.length - 1].push({
          field,
          op: negateNext ? "notin" : "in",
          value: "",
          values,
          pos: absPos
        });
        negateNext = false;
        continue;
      }
    }
    const m = TERM_RE.exec(tok.text);
    if (!m) {
      throw new SplError(`\u6761\u4EF6\u306F field=value \u306E\u5F62\u5F0F\u3067\u6307\u5B9A\u3057\u3066\u304F\u3060\u3055\u3044: ${tok.text}`, absPos, tok.text.length);
    }
    const [, fieldRaw, op, value] = m;
    if (fieldRaw === "index")
      continue;
    const field = fieldOrError(fieldRaw, fields, absPos, index);
    groups[groups.length - 1].push({
      field,
      op: negateNext ? op === "=" ? "!=" : "=" : op,
      value,
      pos: absPos
    });
    negateNext = false;
  }
  const pipes = [];
  let aggSeen = false;
  let aggAlias = null;
  for (const seg of segments.slice(1)) {
    const tokens = splTokenize(seg.text);
    if (tokens.length === 0)
      continue;
    const cmdTok = tokens[0];
    const cmdPos = seg.start + cmdTok.start;
    const cmd = cmdTok.text.toLowerCase();
    if (cmd === "stats") {
      if (aggSeen) {
        throw new SplError("\u96C6\u8A08\u30B3\u30DE\u30F3\u30C9\uFF08stats / timechart\uFF09\u306F1\u3064\u307E\u3067\u3067\u3059", cmdPos, cmdTok.text.length);
      }
      aggSeen = true;
      const rest = tokens.slice(1);
      const byIdx = rest.findIndex((t) => t.text.toLowerCase() === "by");
      let aggToks = byIdx >= 0 ? rest.slice(0, byIdx) : rest;
      let alias = null;
      const asIdx = aggToks.findIndex((t) => t.text.toLowerCase() === "as");
      if (asIdx >= 0) {
        const aliasTok = aggToks[asIdx + 1];
        if (!aliasTok || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(aliasTok.text)) {
          throw new SplError("as \u306E\u5F8C\u306B\u306F\u5225\u540D\uFF08\u82F1\u6570\u5B57\u3068 _\uFF09\u304C\u5FC5\u8981\u3067\u3059", seg.start + aggToks[asIdx].start, aggToks[asIdx].text.length);
        }
        alias = aliasTok.text;
        aggToks = aggToks.slice(0, asIdx);
      }
      aggAlias = alias;
      const aggStr = aggToks.map((t) => t.text).join("");
      const byToks = byIdx >= 0 ? rest.slice(byIdx + 1) : [];
      let agg = "count";
      let dcField = null;
      if (aggStr === "" || aggStr === "count") {
        agg = "count";
      } else {
        const dm = /^dc\(([A-Za-z_][A-Za-z0-9_]*)\)$/.exec(aggStr);
        if (!dm) {
          const at = aggToks[0];
          throw new SplError(`stats \u306E\u96C6\u8A08\u306F count \u307E\u305F\u306F dc(field) \u3092\u6307\u5B9A\u3057\u3066\u304F\u3060\u3055\u3044: ${aggStr}`, at ? seg.start + at.start : cmdPos, aggStr.length);
        }
        agg = "dc";
        dcField = fieldOrError(dm[1], fields, (aggToks[0] ? seg.start + aggToks[0].start : cmdPos) + aggStr.indexOf(dm[1]), index);
      }
      const byJoined = byToks.map((t) => t.text).join(" ");
      const by = byJoined.split(",").map((s) => s.trim()).filter(Boolean).map((f) => {
        const tokForField = byToks.find((t) => t.text.includes(f));
        return fieldOrError(f, fields, tokForField ? seg.start + tokForField.start : cmdPos, index);
      });
      if (by.length > 2) {
        throw new SplError("stats \u306E by \u306F2\u30D5\u30A3\u30FC\u30EB\u30C9\u307E\u3067\u3067\u3059", cmdPos);
      }
      pipes.push({ type: "stats", agg, dcField, alias, by, pos: cmdPos });
    } else if (cmd === "timechart") {
      if (aggSeen) {
        throw new SplError("\u96C6\u8A08\u30B3\u30DE\u30F3\u30C9\uFF08stats / timechart\uFF09\u306F1\u3064\u307E\u3067\u3067\u3059", cmdPos, cmdTok.text.length);
      }
      aggSeen = true;
      let spanMs = null;
      let sawCount = false;
      let by = null;
      let limit = 10;
      let limitDir = "top";
      for (let i = 1;i < tokens.length; i++) {
        const t = tokens[i];
        const tPos = seg.start + t.start;
        const sm = /^span=(.*)$/.exec(t.text);
        const lm = /^limit=(.*)$/.exec(t.text);
        if (lm || t.text === "limit") {
          let v = lm ? lm[1] : "";
          if (v.startsWith("="))
            v = v.slice(1);
          while (v === "" && tokens[i + 1]) {
            i++;
            v = tokens[i].text;
            if (v.startsWith("="))
              v = v.slice(1);
          }
          const vm = /^(top|bottom)?(\d+)$/i.exec(v);
          if (!vm) {
            throw new SplError(`limit \u306E\u5024\u3092\u89E3\u91C8\u3067\u304D\u307E\u305B\u3093: ${v || t.text}\uFF08\u4F8B: limit=5\uFF09`, tPos, t.text.length);
          }
          limit = Number(vm[2]);
          if (limit > 1000) {
            throw new SplError("limit \u306F0\u301C1000\u3067\u6307\u5B9A\u3057\u3066\u304F\u3060\u3055\u3044\uFF080\u3067\u7121\u5236\u9650\uFF09", tPos, t.text.length);
          }
          limitDir = vm[1]?.toLowerCase() === "bottom" ? "bottom" : "top";
        } else if (sm || t.text === "span") {
          let v = sm ? sm[1] : "";
          if (v.startsWith("="))
            v = v.slice(1);
          while (v === "" && tokens[i + 1]) {
            i++;
            v = tokens[i].text;
            if (v.startsWith("="))
              v = v.slice(1);
          }
          const vm = /^(\d+)([mhd])$/.exec(v);
          if (!vm) {
            throw new SplError(`span \u306E\u5024\u3092\u89E3\u91C8\u3067\u304D\u307E\u305B\u3093: ${v || t.text}\uFF08\u4F8B: span=5m\uFF09`, tPos, t.text.length);
          }
          const n = Number(vm[1]);
          spanMs = n * (vm[2] === "m" ? 60000 : vm[2] === "h" ? 3600000 : 86400000);
        } else if (t.text === "count") {
          sawCount = true;
        } else if (t.text.toLowerCase() === "by" && tokens[i + 1]) {
          by = fieldOrError(tokens[i + 1].text, fields, seg.start + tokens[i + 1].start, index);
          i++;
        } else {
          throw new SplError(`timechart \u306E\u5F15\u6570\u3092\u89E3\u91C8\u3067\u304D\u307E\u305B\u3093: ${t.text}`, tPos, t.text.length);
        }
      }
      if (spanMs !== null && spanMs < 60000) {
        throw new SplError("span \u306F1\u5206\u4EE5\u4E0A\u3067\u6307\u5B9A\u3057\u3066\u304F\u3060\u3055\u3044\uFF08\u7701\u7565\u3059\u308B\u3068\u671F\u9593\u304B\u3089\u81EA\u52D5\u3067\u6C7A\u307E\u308A\u307E\u3059\uFF09", cmdPos, cmdTok.text.length);
      }
      if (!sawCount) {
        throw new SplError("timechart \u306B\u306F count \u304C\u5FC5\u8981\u3067\u3059", cmdPos);
      }
      pipes.push({ type: "timechart", spanMs, by, limit, limitDir, pos: cmdPos });
    } else if (cmd === "sort") {
      let raw = tokens[1];
      if (!raw) {
        throw new SplError("sort \u306B\u306F\u30D5\u30A3\u30FC\u30EB\u30C9\u304C\u5FC5\u8981\u3067\u3059", cmdPos);
      }
      let signDesc = null;
      if (raw.text === "-" || raw.text === "+") {
        signDesc = raw.text === "-";
        raw = tokens[2];
        if (!raw) {
          throw new SplError("sort \u306B\u306F\u30D5\u30A3\u30FC\u30EB\u30C9\u304C\u5FC5\u8981\u3067\u3059", cmdPos);
        }
      }
      const desc = signDesc ?? (raw.text.startsWith("-") ? true : raw.text.startsWith("+") ? false : false);
      const field = signDesc !== null ? raw.text : raw.text.startsWith("-") || raw.text.startsWith("+") ? raw.text.slice(1) : raw.text;
      if (!field) {
        throw new SplError("sort \u306B\u306F\u30D5\u30A3\u30FC\u30EB\u30C9\u304C\u5FC5\u8981\u3067\u3059", seg.start + raw.start, raw.text.length);
      }
      if (field !== "time" && field !== "count" && field !== "dc" && field !== aggAlias && !fields.includes(field)) {
        throw new SplError(`\u672A\u77E5\u306E\u30D5\u30A3\u30FC\u30EB\u30C9\u3067\u3059: ${field}\uFF08\u4F7F\u3048\u308B\u30D5\u30A3\u30FC\u30EB\u30C9: time / ${fields.join(" / ")}\uFF09`, seg.start + raw.start + (desc ? 1 : 0), field.length);
      }
      pipes.push({ type: "sort", field, desc, pos: cmdPos });
    } else if (cmd === "head") {
      const nTok = tokens[1];
      const n = nTok ? Number(nTok.text) : NaN;
      if (!nTok || !Number.isInteger(n) || n < 1 || n > 1000) {
        throw new SplError("head \u306B\u306F1\u301C1000\u306E\u6574\u6570\u304C\u5FC5\u8981\u3067\u3059", nTok ? seg.start + nTok.start : cmdPos, nTok ? nTok.text.length : 0);
      }
      pipes.push({ type: "head", n, pos: cmdPos });
    } else if (cmd === "top") {
      if (aggSeen) {
        throw new SplError("\u96C6\u8A08\u30B3\u30DE\u30F3\u30C9\uFF08stats / timechart / top\uFF09\u306F1\u3064\u307E\u3067\u3067\u3059", cmdPos, cmdTok.text.length);
      }
      aggSeen = true;
      let limit = 10;
      const fieldToks = [];
      for (const t of tokens.slice(1)) {
        const lm = /^limit=(\d+)$/.exec(t.text);
        if (lm) {
          limit = Number(lm[1]);
        } else if (/^\d+$/.test(t.text) && fieldToks.length === 0) {
          limit = Number(t.text);
        } else if (/^(showperc|showcount|useother)=/.test(t.text)) {
          continue;
        } else {
          fieldToks.push(t);
        }
      }
      if (!Number.isInteger(limit) || limit < 1 || limit > 1000) {
        throw new SplError("top \u306E limit \u306F1\u301C1000\u3067\u3059", cmdPos, cmdTok.text.length);
      }
      const by = fieldToks.map((t) => t.text).join(" ").split(",").map((x) => x.trim()).filter(Boolean).map((f) => fieldOrError(f, fields, cmdPos, index));
      if (by.length === 0) {
        throw new SplError("top \u306B\u306F\u30D5\u30A3\u30FC\u30EB\u30C9\u304C\u5FC5\u8981\u3067\u3059\uFF08\u4F8B: top limit=20 ip\uFF09", cmdPos, cmdTok.text.length);
      }
      if (by.length > 2) {
        throw new SplError("top \u306E\u30D5\u30A3\u30FC\u30EB\u30C9\u306F2\u3064\u307E\u3067\u3067\u3059", cmdPos);
      }
      pipes.push({ type: "top", limit, by, pos: cmdPos });
    } else if (cmd === "where") {
      const joined = tokens.slice(1).map((t) => t.text).join(" ");
      const wm = /^([A-Za-z_][A-Za-z0-9_]*)\s*(>=|<=|!=|>|<|=)\s*(.+)$/.exec(joined);
      if (!wm) {
        throw new SplError("where \u306F field \u6F14\u7B97\u5B50 value \u306E\u5F62\u5F0F\u3067\u6307\u5B9A\u3057\u3066\u304F\u3060\u3055\u3044\uFF08\u4F8B: where count > 5\uFF09", cmdPos, cmdTok.text.length);
      }
      const [, wField, wOp, wValueRaw] = wm;
      const wValue = wValueRaw.trim();
      if (!aggSeen && (wOp === "=" || wOp === "!=")) {
        const field = fieldOrError(wField, fields, cmdPos, index);
        groups[groups.length - 1].push({
          field,
          op: wOp,
          value: wValue,
          pos: cmdPos
        });
        continue;
      }
      if (wField !== "count" && wField !== "dc" && wField !== aggAlias && !fields.includes(wField)) {
        throw new SplError(`\u672A\u77E5\u306E\u30D5\u30A3\u30FC\u30EB\u30C9\u3067\u3059: ${wField}\uFF08\u4F7F\u3048\u308B\u30D5\u30A3\u30FC\u30EB\u30C9: count / ${fields.join(" / ")}\uFF09`, cmdPos, wField.length);
      }
      pipes.push({
        type: "where",
        field: wField,
        op: wOp,
        value: wValue,
        pos: cmdPos
      });
    } else if (cmd === "dedup") {
      const dedupFields = tokens.slice(1).map((t) => t.text).join(" ").split(",").map((x) => x.trim()).filter(Boolean).map((f) => fieldOrError(f, fields, cmdPos, index));
      if (dedupFields.length === 0) {
        throw new SplError("dedup \u306B\u306F\u30D5\u30A3\u30FC\u30EB\u30C9\u304C\u5FC5\u8981\u3067\u3059\uFF08\u4F8B: dedup ip\uFF09", cmdPos, cmdTok.text.length);
      }
      pipes.push({ type: "dedup", fields: dedupFields, pos: cmdPos });
    } else {
      throw new SplError(`\u672A\u77E5\u306E\u30D1\u30A4\u30D7\u30B3\u30DE\u30F3\u30C9\u3067\u3059: ${cmd}\uFF08\u4F7F\u3048\u308B\u30B3\u30DE\u30F3\u30C9: stats / timechart / top / where / dedup / sort / head\uFF09`, cmdPos, cmdTok.text.length);
    }
  }
  return {
    index,
    groups: groups.filter((g) => g.length > 0),
    pipes
  };
}
function splLikePattern(value) {
  return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_").replace(/\*/g, "%");
}

// src/indexes.ts
import { Database } from "bun:sqlite";

// src/metrics.ts
import { dirname, join } from "path";

// src/limits.ts
var LIMITS = {
  MAX_RANGE_MS: 365 * 86400000,
  MAX_EVENT_ROWS: 1e4,
  SEARCH_PAGE_LIMIT: 200,
  QUERY_TIMEOUT_MS: 1e4,
  MAX_CONCURRENT_SEARCHES: 4,
  AUDIT_RETENTION_MS: 30 * 86400000,
  AUDIT_PURGE_INTERVAL_MS: 24 * 3600000
};

// src/metrics.ts
function metricsDbPath() {
  if (process.env.LP_METRICS_DB_PATH)
    return process.env.LP_METRICS_DB_PATH;
  const lp = process.env.LP_DB_PATH ?? "data/log-platform.db";
  return join(dirname(lp), "server-metrics.db");
}
var SAMPLE_INTERVAL_MS = Number(process.env.LP_METRICS_INTERVAL_MS ?? 60000);
var RETENTION_MS = LIMITS.AUDIT_RETENTION_MS;
var DISK_FSTYPES = new Set(["ext4", "xfs", "btrfs"]);

// src/indexes.ts
var dbCache = new Map;
function openReadonly(key, path) {
  const cached = dbCache.get(key);
  if (cached)
    return cached;
  if (!path) {
    throw new Error(`index "${key}" \u306EDB\u30D1\u30B9\u304C\u8A2D\u5B9A\u3055\u308C\u3066\u3044\u307E\u305B\u3093\uFF08\u74B0\u5883\u5909\u6570\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\uFF09`);
  }
  const db = new Database(path, { readonly: true });
  dbCache.set(key, db);
  return db;
}
var BLOG_SERVICE = "blog";
var blogIndex = {
  name: "blog",
  description: "\u3071\u308B\u3081\u3093\u30D7\u30EC\u30B9 view_events\uFF08\u8A18\u4E8B\u306E\u95B2\u89A7\u8A18\u9332\uFF09",
  service: BLOG_SERVICE,
  openDb: () => openReadonly("blog", process.env.BLOG_DB_PATH),
  from: "view_events ve JOIN articles a ON a.id = ve.article_id JOIN blogs b ON b.id = coalesce(a.blog_id, 1) LEFT JOIN view_event_geo g ON g.view_event_id = ve.id",
  timeExpr: "ve.created_at",
  idExpr: "ve.id",
  fields: {
    service: { expr: `'${BLOG_SERVICE}'`, label: "\u30B5\u30FC\u30D3\u30B9" },
    ip: { expr: "ve.ip", label: "IP\u30A2\u30C9\u30EC\u30B9" },
    blog: { expr: "b.slug", label: "\u30D6\u30ED\u30B0" },
    lang: { expr: "a.lang", label: "\u8A00\u8A9E" },
    slug: { expr: "a.slug", label: "\u8A18\u4E8B\u30B9\u30E9\u30C3\u30B0" },
    title: { expr: "a.title", label: "\u8A18\u4E8B\u30BF\u30A4\u30C8\u30EB" },
    referrer: { expr: "ve.referrer_host", label: "\u6D41\u5165\u5143" },
    device: { expr: "ve.device", label: "\u30C7\u30D0\u30A4\u30B9" },
    visitor: { expr: "ve.visitor_id", label: "\u8A2A\u554F\u8005ID" },
    class: { expr: "ve.source_class", label: "\u767A\u751F\u6E90\u5206\u985E" },
    country: { expr: "g.country_code", label: "\u56FD\uFF08IP\u63A8\u5B9A\uFF09" },
    asn: { expr: "g.asn", label: "ASN\uFF08IP\u63A8\u5B9A\uFF09" },
    asn_org: { expr: "g.asn_org", label: "ASN\u7D44\u7E54\uFF08IP\u63A8\u5B9A\uFF09" }
  },
  eventFields: ["service", "ip", "class", "country", "asn_org", "blog", "slug", "title", "referrer", "device", "visitor"],
  notes: [
    {
      beforeMs: Date.parse("2026-12-18T00:00:00+09:00"),
      text: "ip / class \u306F 2026-12-18\uFF08J-165\uFF09\u4EE5\u964D\u306E\u8A18\u9332\u306B\u306E\u307F\u5024\u304C\u5165\u308A\u307E\u3059\u3002\u305D\u308C\u4EE5\u524D\u306E\u884C\u3067\u306F\u7A7A\u3067\u3059\u3002country / asn / asn_org \u306F IP \u304B\u3089\u96C6\u8A08\u6642\u306B\u4ED8\u52A0\u3055\u308C\u308B\u305F\u3081\u3001IP \u306E\u7121\u3044\u884C\u3067\u306F\u7A7A\u3067\u3059\u3002"
    }
  ]
};
var GO_SERVICE = "go";
var goIndex = {
  name: "go",
  description: "itemhiroba view_events\uFF08\u516C\u958B\u30DA\u30FC\u30B8\u306E\u95B2\u89A7\u30FB\u8CFC\u5165\u30EA\u30F3\u30AF\u306E\u30AF\u30EA\u30C3\u30AF\uFF09",
  service: GO_SERVICE,
  openDb: () => openReadonly("go", process.env.GO_DB_PATH),
  from: "view_events ve LEFT JOIN view_event_geo g ON g.view_event_id = ve.id",
  timeExpr: "ve.created_at",
  idExpr: "ve.id",
  fields: {
    service: { expr: `'${GO_SERVICE}'`, label: "\u30B5\u30FC\u30D3\u30B9" },
    kind: { expr: "ve.kind", label: "\u7A2E\u5225" },
    ip: { expr: "ve.ip", label: "IP\u30A2\u30C9\u30EC\u30B9" },
    shop: { expr: "ve.slug", label: "\u30B7\u30E7\u30C3\u30D7" },
    path: { expr: "ve.path", label: "\u30D1\u30B9" },
    product: { expr: "ve.product_code", label: "\u5546\u54C1\u30B3\u30FC\u30C9" },
    product_name: { expr: "ve.product_name", label: "\u5546\u54C1\u540D" },
    via: { expr: "ve.via", label: "\u30EA\u30F3\u30AF\u7A2E\u5225" },
    target: { expr: "ve.target_host", label: "\u79FB\u52D5\u5148\u30DB\u30B9\u30C8" },
    referrer: { expr: "ve.referrer_host", label: "\u6D41\u5165\u5143" },
    device: { expr: "ve.device", label: "\u30C7\u30D0\u30A4\u30B9" },
    visitor: { expr: "ve.visitor_id", label: "\u8A2A\u554F\u8005ID" },
    class: { expr: "ve.source_class", label: "\u767A\u751F\u6E90\u5206\u985E" },
    country: { expr: "g.country_code", label: "\u56FD\uFF08IP\u63A8\u5B9A\uFF09" },
    asn: { expr: "g.asn", label: "ASN\uFF08IP\u63A8\u5B9A\uFF09" },
    asn_org: { expr: "g.asn_org", label: "ASN\u7D44\u7E54\uFF08IP\u63A8\u5B9A\uFF09" }
  },
  eventFields: ["service", "kind", "ip", "class", "country", "asn_org", "shop", "path", "product", "via", "referrer", "device", "visitor"],
  notes: []
};
var SERVER_SERVICE = "server";
var serverIndex = {
  name: "server",
  description: "\u30B5\u30FC\u30D0\u30EA\u30BD\u30FC\u30B9\uFF08node_exporter \u304B\u30891\u5206\u9593\u9694\u3067\u53CE\u96C6\u3057\u305F\u751F\u30B5\u30F3\u30D7\u30EB\uFF09",
  service: SERVER_SERVICE,
  openDb: () => openReadonly("server", metricsDbPath()),
  from: "samples s",
  timeExpr: "s.ts",
  idExpr: "s.rowid",
  fields: {
    service: { expr: `'${SERVER_SERVICE}'`, label: "\u30B5\u30FC\u30D3\u30B9" },
    metric: { expr: "s.metric", label: "\u30E1\u30C8\u30EA\u30AF\u30B9" },
    value: { expr: "CAST(s.value AS TEXT)", label: "\u5024" },
    mount: { expr: "s.mount", label: "\u30DE\u30A6\u30F3\u30C8" }
  },
  eventFields: ["service", "metric", "value", "mount"],
  notes: []
};
var INDEXES = {
  blog: blogIndex,
  go: goIndex,
  server: serverIndex
};
var DEFAULT_INDEX = "blog";
function fieldNamesOf(def) {
  return ["time", ...Object.keys(def.fields)];
}
function parserRegistry() {
  const indexes = {};
  for (const [name, def] of Object.entries(INDEXES)) {
    indexes[name] = { fields: fieldNamesOf(def) };
  }
  return { indexes, defaultIndex: DEFAULT_INDEX };
}
function getIndex(name) {
  const def = INDEXES[name];
  if (!def)
    throw new Error(`\u5B9A\u7FA9\u3055\u308C\u3066\u3044\u306A\u3044 index \u3067\u3059: ${name}`);
  return def;
}

// src/engine.ts
var JST_OFFSET_MS = 32400000;
function fieldExpr(def, field) {
  if (field === "time")
    return def.timeExpr;
  const f = def.fields[field];
  if (!f)
    throw new SplError(`\u672A\u77E5\u306E\u30D5\u30A3\u30FC\u30EB\u30C9\u3067\u3059: ${field}`, 0);
  return f.expr;
}
function parseTimeTermValue(term) {
  const v = term.value;
  if (/^\d+$/.test(v))
    return Number(v);
  if (!v.includes("*")) {
    const ms = Date.parse(v);
    if (Number.isFinite(ms))
      return ms;
  }
  throw new SplError(`time \u306E\u5024\u306F epoch \u30DF\u30EA\u79D2\u304B ISO \u65E5\u6642\u3067\u6307\u5B9A\u3057\u3066\u304F\u3060\u3055\u3044: ${v}`, term.pos, v.length);
}
function buildWhere(def, parsed, from, to) {
  const params = [from, to];
  let sql = `${def.timeExpr} >= ? AND ${def.timeExpr} < ?`;
  if (parsed.groups.length > 0) {
    const groupSqls = [];
    for (const group of parsed.groups) {
      const termSqls = [];
      for (const term of group) {
        if (term.field === "time") {
          params.push(parseTimeTermValue(term));
          termSqls.push(term.op === "=" ? `${def.timeExpr} = ?` : `${def.timeExpr} <> ?`);
          continue;
        }
        const expr = fieldExpr(def, term.field);
        if (term.op === "in" || term.op === "notin") {
          const negate = term.op === "notin";
          const parts = [];
          for (const v of term.values ?? []) {
            params.push(v.includes("*") ? splLikePattern(v) : v);
            parts.push(v.includes("*") ? negate ? `(${expr} IS NULL OR ${expr} NOT LIKE ? ESCAPE '\\')` : `${expr} LIKE ? ESCAPE '\\'` : negate ? `(${expr} IS NULL OR ${expr} <> ?)` : `${expr} = ?`);
          }
          termSqls.push(negate ? `(${parts.join(" AND ")})` : `(${parts.join(" OR ")})`);
          continue;
        }
        if (term.value.includes("*")) {
          const pat = splLikePattern(term.value);
          params.push(pat);
          termSqls.push(term.op === "=" ? `${expr} LIKE ? ESCAPE '\\'` : `(${expr} IS NULL OR ${expr} NOT LIKE ? ESCAPE '\\')`);
        } else {
          params.push(term.value);
          termSqls.push(term.op === "=" ? `${expr} = ?` : `(${expr} IS NULL OR ${expr} <> ?)`);
        }
      }
      groupSqls.push(`(${termSqls.join(" AND ")})`);
    }
    sql += ` AND (${groupSqls.join(" OR ")})`;
  }
  return { sql, params };
}
function applicableNotes(def, from) {
  return (def.notes ?? []).filter((n) => from < n.beforeMs).map((n) => n.text);
}
function baseResult(def, from) {
  return {
    kind: "events",
    index: def.name,
    total: 0,
    rows: [],
    stats: null,
    timechart: null,
    fields: [...def.eventFields],
    notes: applicableNotes(def, from)
  };
}
function runSearch(db, def, parsedIn, opts) {
  const parsed = opts.baseOnly ? { ...parsedIn, pipes: [] } : parsedIn;
  const { from, to } = opts;
  const where = buildWhere(def, parsed, from, to);
  const result = baseResult(def, from);
  const topPipe = parsed.pipes.find((p) => p.type === "top");
  const wherePipes = parsed.pipes.filter((p) => p.type === "where");
  const dedupPipe = parsed.pipes.find((p) => p.type === "dedup");
  const statsPipe = parsed.pipes.find((p) => p.type === "stats") ?? (topPipe ? {
    type: "stats",
    agg: "count",
    dcField: null,
    alias: null,
    by: topPipe.by,
    pos: topPipe.pos
  } : undefined);
  const timechartPipe = parsed.pipes.find((p) => p.type === "timechart");
  const sortPipe = [...parsed.pipes].reverse().find((p) => p.type === "sort");
  const headPipe = [...parsed.pipes].reverse().find((p) => p.type === "head");
  if (timechartPipe) {
    if (sortPipe || headPipe || wherePipes.length > 0 || dedupPipe) {
      throw new SplError("timechart \u306E\u5F8C\u306B sort / head / where / dedup \u306F\u4F7F\u3048\u307E\u305B\u3093", (sortPipe ?? headPipe ?? wherePipes[0] ?? dedupPipe).pos);
    }
    const spanMs = timechartPipe.spanMs ?? autoTimechartSpanMs(from, to);
    if (timechartPipe.spanMs === null) {
      result.notes.push(`span\u672A\u6307\u5B9A\u306E\u305F\u3081 span=${formatSpan(spanMs)} \u3092\u81EA\u52D5\u3067\u9069\u7528\u3057\u307E\u3057\u305F`);
    }
    const bucketExpr = `cast((${def.timeExpr} + ${JST_OFFSET_MS}) / ${spanMs} as integer) * ${spanMs} - ${JST_OFFSET_MS}`;
    const byExpr = timechartPipe.by ? `coalesce(${fieldExpr(def, timechartPipe.by)}, '')` : `''`;
    const aggRows = db.query(`SELECT ${bucketExpr} AS bucket, ${byExpr} AS byVal, count(*) AS n
         FROM ${def.from} WHERE ${where.sql}
         GROUP BY bucket, byVal`).all(...where.params);
    const bucketSet = new Set;
    const perSeries = new Map;
    const seriesTotals = new Map;
    for (const r of aggRows) {
      const b = Number(r.bucket);
      bucketSet.add(b);
      const name = String(r.byVal ?? "");
      if (!perSeries.has(name))
        perSeries.set(name, new Map);
      perSeries.get(name).set(b, Number(r.n));
      seriesTotals.set(name, (seriesTotals.get(name) ?? 0) + Number(r.n));
    }
    const sortedBuckets = [...bucketSet].sort((a, b) => a - b);
    if (sortedBuckets.length > 1000) {
      throw new SplError("\u30D0\u30B1\u30C3\u30C8\u6570\u304C\u591A\u3059\u304E\u307E\u3059\u3002span \u3092\u5927\u304D\u304F\u3059\u308B\u304B\u671F\u9593\u3092\u7D5E\u3063\u3066\u304F\u3060\u3055\u3044", timechartPipe.pos);
    }
    const buckets = [];
    if (sortedBuckets.length > 0) {
      for (let b = sortedBuckets[0];b <= sortedBuckets[sortedBuckets.length - 1]; b += spanMs) {
        buckets.push(b);
      }
    }
    let series = [];
    if (!timechartPipe.by) {
      const m = perSeries.get("") ?? new Map;
      series = [
        { name: "count", other: false, data: buckets.map((b) => m.get(b) ?? 0) }
      ];
    } else {
      const nullMap = perSeries.get("") ?? null;
      const names = [...seriesTotals.entries()].filter(([n]) => n !== "").sort((a, b) => timechartPipe.limitDir === "bottom" ? a[1] - b[1] : b[1] - a[1]).map(([n]) => n);
      const keep = timechartPipe.limit === 0 ? names : names.slice(0, timechartPipe.limit);
      const rest = timechartPipe.limit === 0 ? [] : names.slice(timechartPipe.limit);
      series = keep.map((name) => {
        const m = perSeries.get(name);
        return {
          name,
          other: false,
          data: buckets.map((b) => m.get(b) ?? 0)
        };
      });
      if (rest.length > 0) {
        series.push({
          name: "",
          other: true,
          data: buckets.map((b) => rest.reduce((sum, n) => sum + (perSeries.get(n).get(b) ?? 0), 0))
        });
      }
      if (nullMap) {
        series.push({
          name: "NULL",
          other: false,
          data: buckets.map((b) => nullMap.get(b) ?? 0)
        });
        result.notes.push(`by ${timechartPipe.by}: \u5024\u304C\u7A7A\u306E\u30A4\u30D9\u30F3\u30C8\u306F NULL \u7CFB\u5217\u3068\u3057\u3066\u96C6\u8A08\u3057\u3066\u3044\u307E\u3059\uFF08Splunk \u306E usenull=true / nullstr=NULL \u76F8\u5F53\uFF09`);
      }
    }
    result.kind = "timechart";
    result.total = aggRows.reduce((s, r) => s + Number(r.n), 0);
    result.timechart = {
      spanMs,
      buckets: buckets.map((b) => new Date(b).toISOString()),
      series
    };
    return result;
  }
  if (statsPipe) {
    const groupExprs = statsPipe.by.map((f) => `coalesce(${fieldExpr(def, f)}, '')`);
    const aggExpr = statsPipe.agg === "count" ? "count(*)" : `count(distinct ${fieldExpr(def, statsPipe.dcField)})`;
    const selectGroups = groupExprs.map((g, i) => `${g} AS g${i}`).join(", ");
    const sqlText = groupExprs.length === 0 ? `SELECT ${aggExpr} AS n FROM ${def.from} WHERE ${where.sql}` : `SELECT ${selectGroups}, ${aggExpr} AS n FROM ${def.from} WHERE ${where.sql} GROUP BY ${groupExprs.join(", ")} ORDER BY count(*) DESC LIMIT 500`;
    const aggRows = db.query(sqlText).all(...where.params);
    let rows = aggRows.map((r) => {
      const group = {};
      statsPipe.by.forEach((f, i) => {
        group[f] = String(r[`g${i}`] ?? "");
      });
      return {
        group,
        count: statsPipe.agg === "count" ? Number(r.n ?? 0) : null,
        dc: statsPipe.agg === "dc" ? Number(r.n ?? 0) : null
      };
    });
    if (dedupPipe) {
      throw new SplError("dedup \u306F\u30A4\u30D9\u30F3\u30C8\u306B\u5BFE\u3057\u3066\u4F7F\u3063\u3066\u304F\u3060\u3055\u3044\uFF08stats / top \u306E\u5F8C\u3067\u306F\u4F7F\u3048\u307E\u305B\u3093\uFF09", dedupPipe.pos);
    }
    for (const wp of wherePipes) {
      rows = rows.filter((r) => {
        const actual = wp.field === "count" || wp.field === "dc" || wp.field === statsPipe.alias ? r.count ?? r.dc ?? 0 : statsPipe.by.includes(wp.field) ? r.group[wp.field] ?? "" : (() => {
          throw new SplError(`where \u306E ${wp.field} \u306F\u96C6\u8A08\u7D50\u679C\u306B\u3042\u308A\u307E\u305B\u3093\uFF08by \u306E\u30D5\u30A3\u30FC\u30EB\u30C9\u304B count \u3092\u6307\u5B9A\u3057\u3066\u304F\u3060\u3055\u3044\uFF09`, wp.pos);
        })();
        const num = Number(wp.value);
        const cmp = typeof actual === "number" && Number.isFinite(num) ? actual - num : String(actual).localeCompare(wp.value);
        switch (wp.op) {
          case ">":
            return cmp > 0;
          case ">=":
            return cmp >= 0;
          case "<":
            return cmp < 0;
          case "<=":
            return cmp <= 0;
          case "=":
            return cmp === 0;
          case "!=":
            return cmp !== 0;
        }
      });
    }
    const effectiveSort = sortPipe ?? (topPipe ? { type: "sort", field: "count", desc: true, pos: topPipe.pos } : undefined);
    if (effectiveSort) {
      const sortPipe = effectiveSort;
      const f = sortPipe.field;
      const val = (r) => {
        if (f === "count" || f === statsPipe.alias)
          return r.count ?? r.dc ?? 0;
        if (f === "dc")
          return r.dc ?? r.count ?? 0;
        if (statsPipe.by.includes(f))
          return r.group[f] ?? "";
        throw new SplError(`stats \u306E\u7D50\u679C\u306F ${f} \u3067\u30BD\u30FC\u30C8\u3067\u304D\u307E\u305B\u3093`, sortPipe.pos);
      };
      rows = [...rows].sort((a, b) => {
        const va = val(a);
        const vb = val(b);
        const c = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb));
        return sortPipe.desc ? -c : c;
      });
    }
    const effectiveHead = headPipe ?? (topPipe ? { n: topPipe.limit } : undefined);
    if (effectiveHead)
      rows = rows.slice(0, effectiveHead.n);
    result.kind = "stats";
    result.total = rows.length;
    result.stats = {
      agg: statsPipe.agg,
      dcField: statsPipe.dcField,
      by: [...statsPipe.by],
      rows
    };
    return result;
  }
  if (wherePipes.length > 0) {
    throw new SplError("where \u306E\u6BD4\u8F03\u6F14\u7B97\u5B50\u306F stats / top \u306E\u5F8C\u3067\u4F7F\u3063\u3066\u304F\u3060\u3055\u3044\uFF08\u30A4\u30D9\u30F3\u30C8\u306E\u7D5E\u308A\u8FBC\u307F\u306F\u691C\u7D22\u6761\u4EF6 field=value \u3067\u66F8\u3051\u307E\u3059\uFF09", wherePipes[0].pos);
  }
  const dedupExprs = dedupPipe ? dedupPipe.fields.map((f) => `coalesce(${fieldExpr(def, f)}, '')`) : null;
  const totalRow = dedupExprs ? db.query(`SELECT count(*) AS n FROM (SELECT 1 FROM ${def.from} WHERE ${where.sql} GROUP BY ${dedupExprs.join(", ")})`).get(...where.params) : db.query(`SELECT count(*) AS n FROM ${def.from} WHERE ${where.sql}`).get(...where.params);
  result.total = Number(totalRow?.n ?? 0);
  let orderBy = `${def.timeExpr} DESC, ${def.idExpr} DESC`;
  if (sortPipe) {
    const f = sortPipe.field;
    if (f === "count" || f === "dc") {
      throw new SplError(`\u30A4\u30D9\u30F3\u30C8\u306F ${f} \u3067\u30BD\u30FC\u30C8\u3067\u304D\u307E\u305B\u3093`, sortPipe.pos);
    }
    const expr = f === "time" ? def.timeExpr : fieldExpr(def, f);
    orderBy = `${expr} ${sortPipe.desc ? "DESC" : "ASC"}, ${def.idExpr} DESC`;
  }
  const offset = headPipe ? 0 : opts.offset;
  const limit = headPipe ? headPipe.n : Math.max(0, Math.min(opts.limit, LIMITS.MAX_EVENT_ROWS - Math.max(0, offset)));
  const selectFields = def.eventFields.map((f) => `${fieldExpr(def, f)} AS "${f}"`).join(", ");
  const outerOrderBy = sortPipe && sortPipe.field !== "time" ? `"${sortPipe.field}" ${sortPipe.desc ? "DESC" : "ASC"}, id DESC` : sortPipe ? `time ${sortPipe.desc ? "DESC" : "ASC"}, id DESC` : `time DESC, id DESC`;
  const page = dedupExprs ? db.query(`SELECT id, time, ${def.eventFields.map((f) => `"${f}"`).join(", ")} FROM (
             SELECT ${def.idExpr} AS id, ${def.timeExpr} AS time, ${selectFields},
                    ROW_NUMBER() OVER (
                      PARTITION BY ${dedupExprs.join(", ")}
                      ORDER BY ${def.timeExpr} DESC, ${def.idExpr} DESC
                    ) AS rn
             FROM ${def.from} WHERE ${where.sql}
           ) WHERE rn = 1
           ORDER BY ${outerOrderBy} LIMIT ? OFFSET ?`).all(...where.params, limit, offset) : db.query(`SELECT ${def.idExpr} AS id, ${def.timeExpr} AS time, ${selectFields}
           FROM ${def.from} WHERE ${where.sql}
           ORDER BY ${orderBy} LIMIT ? OFFSET ?`).all(...where.params, limit, offset);
  result.rows = page.map((r) => {
    const row = { id: Number(r.id), time: Number(r.time) };
    for (const f of def.eventFields) {
      const v = r[f];
      row[f] = v === null || v === undefined ? null : String(v);
    }
    return row;
  });
  if (!headPipe && result.total > LIMITS.MAX_EVENT_ROWS && offset + result.rows.length >= LIMITS.MAX_EVENT_ROWS) {
    result.notes.push(`\u30A4\u30D9\u30F3\u30C8\u53D6\u5F97\u304C\u4E0A\u9650\uFF08${LIMITS.MAX_EVENT_ROWS.toLocaleString()}\u4EF6\uFF09\u306B\u9054\u3057\u305F\u305F\u3081\u6253\u3061\u5207\u308A\u307E\u3057\u305F\u3002\u7DCF\u4EF6\u6570\u306F ${result.total.toLocaleString()} \u4EF6\u3067\u3059\u3002`);
  }
  return result;
}
var TIMELINE_SPANS = [
  60000,
  300000,
  900000,
  3600000,
  10800000,
  21600000,
  43200000,
  86400000,
  604800000
];
function autoTimechartSpanMs(from, to) {
  return TIMELINE_SPANS.find((s) => (to - from) / s <= 120) ?? TIMELINE_SPANS[TIMELINE_SPANS.length - 1];
}
function formatSpan(ms) {
  if (ms % 86400000 === 0)
    return `${ms / 86400000}d`;
  if (ms % 3600000 === 0)
    return `${ms / 3600000}h`;
  if (ms % 60000 === 0)
    return `${ms / 60000}m`;
  return `${Math.round(ms / 1000)}s`;
}
function parseForQuery(query) {
  const parsed = parseSpl(query, parserRegistry());
  return { parsed, def: getIndex(parsed.index) };
}

// src/search-worker.ts
var scope = globalThis;
scope.onmessage = (e) => {
  const job = e.data;
  try {
    if (job.env) {
      for (const [k, v] of Object.entries(job.env))
        process.env[k] = v;
    }
    const { parsed, def } = parseForQuery(job.query);
    const result = runSearch(def.openDb(), def, parsed, {
      from: job.from,
      to: job.to,
      limit: job.limit,
      offset: job.offset,
      baseOnly: job.baseOnly
    });
    scope.postMessage({ ok: true, result });
  } catch (err) {
    if (err instanceof SplError) {
      scope.postMessage({
        ok: false,
        error: { message: err.message, position: err.position, length: err.length }
      });
    } else {
      scope.postMessage({
        ok: false,
        error: { message: err instanceof Error ? err.message : "\u691C\u7D22\u306B\u5931\u6557\u3057\u307E\u3057\u305F" }
      });
    }
  }
};
