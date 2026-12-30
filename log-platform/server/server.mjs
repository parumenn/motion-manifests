// @bun
var __esm = (fn, res, err) => () => {
  if (fn)
    try {
      res = fn(fn = 0);
    } catch (e) {
      err = [e];
    }
  if (err)
    throw err[0];
  return res;
};

// src/spl.ts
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
var SplError, TERM_RE;
var init_spl = __esm(() => {
  SplError = class SplError extends Error {
    position;
    length;
    constructor(message, position, length = 0) {
      super(message);
      this.position = position;
      this.length = length;
    }
  };
  TERM_RE = /^([A-Za-z_][A-Za-z0-9_]*)(!=|=)([\s\S]*)$/;
});

// src/limits.ts
var LIMITS;
var init_limits = __esm(() => {
  LIMITS = {
    MAX_RANGE_MS: 365 * 86400000,
    MAX_EVENT_ROWS: 1e4,
    SEARCH_PAGE_LIMIT: 200,
    QUERY_TIMEOUT_MS: 1e4,
    MAX_CONCURRENT_SEARCHES: 4,
    AUDIT_RETENTION_MS: 30 * 86400000,
    AUDIT_PURGE_INTERVAL_MS: 24 * 3600000
  };
});

// src/metrics.ts
import { Database as Database2 } from "bun:sqlite";
import { mkdirSync } from "fs";
import { dirname, join } from "path";
function metricsDbPath() {
  if (process.env.LP_METRICS_DB_PATH)
    return process.env.LP_METRICS_DB_PATH;
  const lp = process.env.LP_DB_PATH ?? "data/log-platform.db";
  return join(dirname(lp), "server-metrics.db");
}
function nodeExporterUrl() {
  return process.env.NODE_EXPORTER_URL ?? "http://my-monitor-prometheus-node-exporter.monitoring.svc.cluster.local:9100/metrics";
}
function metricsDb() {
  if (wdb)
    return wdb;
  const path = metricsDbPath();
  if (path !== ":memory:") {
    mkdirSync(dirname(path), { recursive: true });
  }
  const db = new Database2(path, { create: true });
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS samples (
      ts INTEGER NOT NULL,
      metric TEXT NOT NULL,
      mount TEXT NOT NULL DEFAULT '',
      value REAL NOT NULL
    );
    CREATE INDEX IF NOT EXISTS samples_metric_ts ON samples(metric, ts);
  `);
  wdb = db;
  return db;
}
function parseNodeExporter(text, ts) {
  let cpuBusy = 0;
  let cpuTotal = 0;
  let cpuCount = 0;
  const cpuSeen = new Set;
  let memTotal = NaN;
  let memAvail = NaN;
  const loads = {};
  const diskSize = new Map;
  const diskAvail = new Map;
  for (const line of text.split(`
`)) {
    if (!line || line.startsWith("#"))
      continue;
    const sp = line.lastIndexOf(" ");
    if (sp < 0)
      continue;
    const head = line.slice(0, sp);
    const value = Number(line.slice(sp + 1));
    if (!Number.isFinite(value))
      continue;
    const brace = head.indexOf("{");
    const name = brace < 0 ? head : head.slice(0, brace);
    const labels = brace < 0 ? "" : head.slice(brace + 1, head.lastIndexOf("}"));
    const label = (k) => {
      const m = new RegExp(`(?:^|,)${k}="([^"]*)"`).exec(labels);
      return m ? m[1] : "";
    };
    switch (name) {
      case "node_cpu_seconds_total": {
        const cpu = label("cpu");
        if (!cpuSeen.has(cpu)) {
          cpuSeen.add(cpu);
          cpuCount += 1;
        }
        cpuTotal += value;
        if (label("mode") !== "idle")
          cpuBusy += value;
        break;
      }
      case "node_memory_MemTotal_bytes":
        memTotal = value;
        break;
      case "node_memory_MemAvailable_bytes":
        memAvail = value;
        break;
      case "node_load1":
        loads.load1 = value;
        break;
      case "node_load5":
        loads.load5 = value;
        break;
      case "node_load15":
        loads.load15 = value;
        break;
      case "node_filesystem_size_bytes":
        if (DISK_FSTYPES.has(label("fstype"))) {
          diskSize.set(label("mountpoint"), value);
        }
        break;
      case "node_filesystem_avail_bytes":
        if (DISK_FSTYPES.has(label("fstype"))) {
          diskAvail.set(label("mountpoint"), value);
        }
        break;
    }
  }
  const out = [];
  if (cpuTotal > 0) {
    out.push({ metric: "cpu_busy_seconds", mount: "", value: cpuBusy });
    out.push({ metric: "cpu_total_seconds", mount: "", value: cpuTotal });
    out.push({ metric: "cpu_count", mount: "", value: cpuCount });
  }
  if (Number.isFinite(memTotal) && memTotal > 0) {
    out.push({ metric: "mem_total_bytes", mount: "", value: memTotal });
    out.push({ metric: "mem_avail_bytes", mount: "", value: memAvail });
  }
  for (const [metric, v] of Object.entries(loads)) {
    out.push({ metric, mount: "", value: v });
  }
  for (const [mount, size] of diskSize) {
    const avail = diskAvail.get(mount);
    if (avail === undefined)
      continue;
    out.push({ metric: "disk_size_bytes", mount, value: size });
    out.push({ metric: "disk_avail_bytes", mount, value: avail });
  }
  return out;
}
function insertSamples(ts, rows) {
  const db = metricsDb();
  const stmt = db.query(`INSERT INTO samples (ts, metric, mount, value) VALUES (?, ?, ?, ?)`);
  db.transaction(() => {
    for (const r of rows)
      stmt.run(ts, r.metric, r.mount, r.value);
  })();
}
function purgeOldSamples(now = Date.now()) {
  const res = metricsDb().query(`DELETE FROM samples WHERE ts < ?`).run(now - RETENTION_MS);
  return res.changes;
}
async function scrapeOnce() {
  const url = nodeExporterUrl();
  if (!url)
    return;
  const res = await fetch(url, { signal: AbortSignal.timeout(1e4) });
  if (!res.ok)
    throw new Error(`node_exporter HTTP ${res.status}`);
  const text = await res.text();
  const ts = Date.now();
  const rows = parseNodeExporter(text, ts);
  if (rows.length === 0)
    throw new Error("node_exporter: no usable metrics");
  insertSamples(ts, rows);
}
function startMetricsSampler() {
  if (samplerStarted)
    return;
  samplerStarted = true;
  if (process.env.LP_METRICS_ENABLED === "0") {
    console.log("metrics sampler disabled (LP_METRICS_ENABLED=0)");
    return;
  }
  try {
    metricsDb();
    purgeOldSamples();
  } catch (e) {
    console.error("metrics db init failed", e);
  }
  const tick = () => {
    scrapeOnce().catch((e) => console.error("metrics scrape failed", e));
  };
  tick();
  const timer = setInterval(tick, SAMPLE_INTERVAL_MS);
  timer.unref?.();
  const purgeTimer = setInterval(() => {
    try {
      purgeOldSamples();
    } catch (e) {
      console.error("metrics purge failed", e);
    }
  }, LIMITS.AUDIT_PURGE_INTERVAL_MS);
  purgeTimer.unref?.();
  console.log(`metrics sampler started (interval ${SAMPLE_INTERVAL_MS}ms, source ${nodeExporterUrl()})`);
}
function rawSeries(db, metric, mount, from, to, includeBefore) {
  const rows = db.query(`SELECT ts, value FROM samples WHERE metric = ? AND mount = ? AND ts >= ? AND ts <= ? ORDER BY ts`).all(metric, mount, from, to);
  if (includeBefore) {
    const prev = db.query(`SELECT ts, value FROM samples WHERE metric = ? AND mount = ? AND ts < ? ORDER BY ts DESC LIMIT 1`).get(metric, mount, from);
    if (prev)
      rows.unshift(prev);
  }
  return rows.map((r) => ({ ts: Number(r.ts), value: Number(r.value) }));
}
function downsample(points, maxPoints) {
  if (points.length <= maxPoints)
    return points;
  const from = points[0].t;
  const to = points[points.length - 1].t;
  const bucket = Math.max(1, Math.ceil((to - from) / maxPoints));
  const out = [];
  let acc = 0;
  let n = 0;
  let cur = -1;
  for (const p of points) {
    const b = Math.floor((p.t - from) / bucket);
    if (b !== cur) {
      if (n > 0)
        out.push({ t: from + cur * bucket + bucket / 2, v: acc / n });
      cur = b;
      acc = 0;
      n = 0;
    }
    acc += p.v;
    n += 1;
  }
  if (n > 0)
    out.push({ t: from + cur * bucket + bucket / 2, v: acc / n });
  return out;
}
function kpiOf(points, from, to) {
  const span = to - from;
  const cur = points.filter((p) => p.t >= from && p.t <= to);
  const prev = points.filter((p) => p.t >= from - span && p.t < from);
  const avg = (xs) => xs.length ? xs.reduce((s, p) => s + p.v, 0) / xs.length : null;
  const a = avg(cur);
  const pa = avg(prev);
  return {
    current: cur.length ? round1(cur[cur.length - 1].v) : null,
    avg: a === null ? null : round1(a),
    prevAvg: pa === null ? null : round1(pa),
    delta: a === null || pa === null ? null : round1(a - pa)
  };
}
function queryMetrics(from, to) {
  const db = metricsDb();
  const span = to - from;
  const readFrom = from - span;
  const first = db.query(`SELECT MIN(ts) AS ts FROM samples`).get();
  const cpuCountRow = db.query(`SELECT value FROM samples WHERE metric = 'cpu_count' ORDER BY ts DESC LIMIT 1`).get();
  const cpuCount = cpuCountRow ? Number(cpuCountRow.value) : null;
  const busy = rawSeries(db, "cpu_busy_seconds", "", readFrom, to, true);
  const total = rawSeries(db, "cpu_total_seconds", "", readFrom, to, true);
  const cpuPctFull = [];
  const totalByTs = new Map(total.map((r) => [r.ts, r.value]));
  for (let i = 1;i < busy.length; i++) {
    const t1 = busy[i - 1];
    const t2 = busy[i];
    const tot1 = totalByTs.get(t1.ts);
    const tot2 = totalByTs.get(t2.ts);
    if (tot1 === undefined || tot2 === undefined)
      continue;
    const dt = tot2 - tot1;
    if (dt <= 0)
      continue;
    const pct = 100 * (t2.value - t1.value) / dt;
    cpuPctFull.push({ t: t2.ts, v: Math.min(100, Math.max(0, pct)) });
  }
  const memT = rawSeries(db, "mem_total_bytes", "", readFrom, to, false);
  const memA = rawSeries(db, "mem_avail_bytes", "", readFrom, to, false);
  const availByTs = new Map(memA.map((r) => [r.ts, r.value]));
  const memPctFull = [];
  for (const r of memT) {
    const avail = availByTs.get(r.ts);
    if (avail === undefined || r.value <= 0)
      continue;
    memPctFull.push({ t: r.ts, v: 100 * (1 - avail / r.value) });
  }
  const loadRows = rawSeries(db, "load1", "", readFrom, to, false);
  const loadFull = loadRows.map((r) => ({ t: r.ts, v: r.value }));
  const loadPerCoreFull = cpuCount && cpuCount > 0 ? loadFull.map((p) => ({ t: p.t, v: p.v / cpuCount })) : [];
  const mounts = db.query(`SELECT DISTINCT mount FROM samples WHERE metric = 'disk_size_bytes' AND ts >= ? AND ts <= ? ORDER BY mount`).all(readFrom, to);
  const disk = mounts.map((m) => {
    const size = rawSeries(db, "disk_size_bytes", m.mount, readFrom, to, false);
    const avail = rawSeries(db, "disk_avail_bytes", m.mount, readFrom, to, false);
    const availMap = new Map(avail.map((r) => [r.ts, r.value]));
    const full = [];
    for (const r of size) {
      const a = availMap.get(r.ts);
      if (a === undefined || r.value <= 0)
        continue;
      full.push({ t: r.ts, v: 100 * (1 - a / r.value) });
    }
    const inRange = full.filter((p) => p.t >= from && p.t <= to);
    return {
      mount: m.mount,
      sizeBytes: size.length ? size[size.length - 1].value : null,
      series: downsample(inRange, 300),
      kpi: kpiOf(full, from, to)
    };
  });
  const inRange = (xs) => downsample(xs.filter((p) => p.t >= from && p.t <= to), 300);
  return {
    source: "node_exporter",
    sampleIntervalMs: SAMPLE_INTERVAL_MS,
    firstSampleAt: first.ts === null ? null : Number(first.ts),
    cpuCount,
    series: {
      cpu_pct: inRange(cpuPctFull),
      mem_pct: inRange(memPctFull),
      load1: inRange(loadFull),
      load_per_core: inRange(loadPerCoreFull)
    },
    disk,
    kpi: {
      cpu_pct: kpiOf(cpuPctFull, from, to),
      mem_pct: kpiOf(memPctFull, from, to),
      load_per_core: kpiOf(loadPerCoreFull, from, to)
    }
  };
}
var SAMPLE_INTERVAL_MS, RETENTION_MS, wdb = null, DISK_FSTYPES, samplerStarted = false, round1 = (v) => Math.round(v * 10) / 10;
var init_metrics = __esm(() => {
  init_limits();
  SAMPLE_INTERVAL_MS = Number(process.env.LP_METRICS_INTERVAL_MS ?? 60000);
  RETENTION_MS = LIMITS.AUDIT_RETENTION_MS;
  DISK_FSTYPES = new Set(["ext4", "xfs", "btrfs"]);
});

// src/indexes.ts
import { Database as Database3 } from "bun:sqlite";
function openReadonly(key, path) {
  const cached = dbCache.get(key);
  if (cached)
    return cached;
  if (!path) {
    throw new Error(`index "${key}" \u306EDB\u30D1\u30B9\u304C\u8A2D\u5B9A\u3055\u308C\u3066\u3044\u307E\u305B\u3093\uFF08\u74B0\u5883\u5909\u6570\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\uFF09`);
  }
  const db = new Database3(path, { readonly: true });
  dbCache.set(key, db);
  return db;
}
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
var dbCache, BLOG_SERVICE = "blog", blogIndex, GO_SERVICE = "go", goIndex, SERVER_SERVICE = "server", serverIndex, INDEXES, DEFAULT_INDEX = "blog";
var init_indexes = __esm(() => {
  init_metrics();
  dbCache = new Map;
  blogIndex = {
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
  goIndex = {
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
  serverIndex = {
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
  INDEXES = {
    blog: blogIndex,
    go: goIndex,
    server: serverIndex
  };
});

// src/engine.ts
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
function runTimeline(db, def, parsed, from, to) {
  const spanMs = TIMELINE_SPANS.find((s) => (to - from) / s <= 120) ?? TIMELINE_SPANS[TIMELINE_SPANS.length - 1];
  const where = buildWhere(def, { ...parsed, pipes: [] }, from, to);
  const bucketExpr = `cast((${def.timeExpr} + ${JST_OFFSET_MS}) / ${spanMs} as integer) * ${spanMs} - ${JST_OFFSET_MS}`;
  const rows = db.query(`SELECT ${bucketExpr} AS bucket, count(*) AS n FROM ${def.from} WHERE ${where.sql} GROUP BY bucket`).all(...where.params);
  const counts = new Map(rows.map((r) => [Number(r.bucket), Number(r.n)]));
  const first = Math.floor((from + JST_OFFSET_MS) / spanMs) * spanMs - JST_OFFSET_MS;
  const last = Math.floor((Math.max(from, to - 1) + JST_OFFSET_MS) / spanMs) * spanMs - JST_OFFSET_MS;
  const buckets = [];
  let total = 0;
  for (let b = first;b <= last; b += spanMs) {
    const c = counts.get(b) ?? 0;
    total += c;
    buckets.push({ start: b, count: c });
  }
  return { spanMs, total, buckets };
}
function runFields(db, def, parsed, from, to, field) {
  const where = buildWhere(def, { ...parsed, pipes: [] }, from, to);
  const totalRow = db.query(`SELECT count(*) AS n FROM ${def.from} WHERE ${where.sql}`).get(...where.params);
  const total = Number(totalRow?.n ?? 0);
  if (field) {
    const expr = fieldExpr(def, field);
    const rows = db.query(`SELECT coalesce(${expr}, '') AS v, count(*) AS n FROM ${def.from} WHERE ${where.sql} GROUP BY v ORDER BY n DESC LIMIT 20`).all(...where.params);
    return {
      total,
      values: rows.map((r) => ({
        value: String(r.v ?? ""),
        count: Number(r.n),
        pct: total > 0 ? Math.round(Number(r.n) / total * 1000) / 10 : 0
      }))
    };
  }
  const fields = [];
  {
    const row = db.query(`SELECT count(*) AS present, count(distinct ${def.timeExpr}) AS dc FROM ${def.from} WHERE ${where.sql} AND ${def.timeExpr} IS NOT NULL`).get(...where.params);
    fields.push({
      name: "time",
      label: "\u6642\u523B",
      coverage: total > 0 ? Math.round(Number(row.present) / total * 1000) / 10 : 0,
      distinct: Number(row.dc)
    });
  }
  for (const [name, fdef] of Object.entries(def.fields)) {
    const row = db.query(`SELECT count(*) AS present, count(distinct ${fdef.expr}) AS dc FROM ${def.from} WHERE ${where.sql} AND ${fdef.expr} IS NOT NULL AND ${fdef.expr} <> ''`).get(...where.params);
    fields.push({
      name,
      label: fdef.label,
      coverage: total > 0 ? Math.round(Number(row.present) / total * 1000) / 10 : 0,
      distinct: Number(row.dc)
    });
  }
  return { total, fields };
}
function topValues(db, def, field, from, to, limit = 50) {
  const expr = fieldExpr(def, field);
  const rows = db.query(`SELECT coalesce(${expr}, '') AS v, count(*) AS n FROM ${def.from} WHERE ${def.timeExpr} >= ? AND ${def.timeExpr} < ? GROUP BY v ORDER BY n DESC LIMIT ?`).all(from, to, limit);
  return rows.map((r) => String(r.v ?? ""));
}
function quoteIfNeeded(v) {
  return v === "" || /[\s"|]/.test(v) ? `"${v.replace(/"/g, "")}"` : v;
}
function runComplete(query, cursor, from, to) {
  const empty = {
    candidates: [],
    replaceFrom: cursor,
    replaceTo: cursor
  };
  const before = query.slice(0, cursor);
  const segments = splSplitPipes(before);
  const seg = segments[segments.length - 1];
  const segIndex = segments.length - 1;
  const tokens = splTokenize(seg.text);
  const endsWithSpace = before.length === 0 || /\s/.test(before[before.length - 1]);
  const searchTokens = splTokenize(splSplitPipes(query)[0]?.text ?? "");
  let indexName = "blog";
  for (const t of searchTokens) {
    const m = /^index=([\s\S]*)$/.exec(t.text);
    if (m && m[1])
      indexName = m[1];
  }
  const def = INDEXES[indexName];
  const fieldNames = def ? fieldNamesOf(def) : [];
  let curText = "";
  let curStart = cursor;
  if (!endsWithSpace && tokens.length > 0) {
    const last = tokens[tokens.length - 1];
    curText = last.text;
    curStart = seg.start + last.start;
  }
  const filterByPrefix = (cands, prefix, rangeFrom, rangeTo) => ({
    candidates: cands.filter((c) => c.insert.toLowerCase().startsWith(prefix.toLowerCase())),
    replaceFrom: rangeFrom,
    replaceTo: rangeTo
  });
  if (segIndex === 0) {
    const eqAt = curText.indexOf("=");
    if (eqAt >= 0 && !curText.startsWith("index=")) {
      const fieldName = curText.slice(0, eqAt).replace(/!$/, "");
      if (fieldName === "time")
        return empty;
      if (def && fieldNames.includes(fieldName)) {
        const valuePart = curText.slice(eqAt + 1).replace(/^["']/, "");
        const values = topValues(def.openDb(), def, fieldName, from, to);
        return filterByPrefix(values.map((v) => ({
          insert: quoteIfNeeded(v),
          label: v === "" ? "(\u7A7A)" : v,
          kind: "value"
        })), valuePart, curStart + eqAt + 1, cursor);
      }
      return empty;
    }
    if (curText.startsWith("index=")) {
      const valuePart = curText.slice("index=".length);
      return filterByPrefix(Object.keys(INDEXES).map((n) => ({
        insert: n,
        label: INDEXES[n].description,
        kind: "index"
      })), valuePart, curStart + "index=".length, cursor);
    }
    const cands = [
      ...fieldNames.map((f) => ({
        insert: `${f}=`,
        label: def?.fields[f]?.label ?? f,
        kind: "field"
      })),
      { insert: "index=", label: "index \u306E\u6307\u5B9A", kind: "keyword" }
    ];
    if (searchTokens.some((t) => t.text.includes("=") && !t.text.startsWith("index="))) {
      cands.push({ insert: "OR", label: "\u6761\u4EF6\u306E OR", kind: "keyword" });
    }
    return filterByPrefix(cands, curText, curStart, cursor);
  }
  const isFirstToken = tokens.length === 0 || tokens.length === 1 && !endsWithSpace;
  if (isFirstToken) {
    return filterByPrefix(PIPE_COMMANDS.map((c) => ({
      insert: c,
      label: c,
      kind: "command"
    })), curText, curStart, cursor);
  }
  const cmd = tokens[0].text.toLowerCase();
  const prevText = tokens.length >= 2 ? tokens[tokens.length - 2].text : "";
  const fieldCands = fieldNames.map((f) => ({
    insert: f,
    label: def?.fields[f]?.label ?? f,
    kind: "field"
  }));
  if (cmd === "stats") {
    if (curText.startsWith("dc(") && !curText.includes(")")) {
      const inner = curText.slice(3);
      return filterByPrefix(fieldCands.map((c) => ({ ...c, insert: `${c.insert})` })), inner, curStart + 3, cursor);
    }
    if (prevText.toLowerCase() === "by" || curText.includes(",")) {
      return filterByPrefix(fieldCands, curText.split(",").pop() ?? "", curStart, cursor);
    }
    return filterByPrefix([
      { insert: "count", label: "\u4EF6\u6570", kind: "keyword" },
      { insert: "dc(", label: "dc(field) \u30E6\u30CB\u30FC\u30AF\u6570", kind: "keyword" },
      { insert: "by", label: "\u30B0\u30EB\u30FC\u30D4\u30F3\u30B0", kind: "keyword" }
    ], curText, curStart, cursor);
  }
  if (cmd === "timechart") {
    if (prevText.toLowerCase() === "by") {
      return filterByPrefix(fieldCands, curText, curStart, cursor);
    }
    if (curText.startsWith("span=")) {
      return filterByPrefix(SPAN_VALUES.map((s) => ({
        insert: s,
        label: s,
        kind: "keyword"
      })), curText, curStart, cursor);
    }
    return filterByPrefix([
      ...SPAN_VALUES.map((s) => ({
        insert: s,
        label: s,
        kind: "keyword"
      })),
      { insert: "count", label: "\u4EF6\u6570", kind: "keyword" },
      { insert: "by", label: "\u7CFB\u5217\u5206\u3051", kind: "keyword" }
    ], curText, curStart, cursor);
  }
  if (cmd === "sort") {
    const neg = curText.startsWith("-");
    const base = neg ? curText.slice(1) : curText;
    const cands = [
      { insert: "time", label: "\u6642\u523B", kind: "field" },
      { insert: "count", label: "\u4EF6\u6570\uFF08stats\u7D50\u679C\uFF09", kind: "field" },
      ...fieldCands
    ].map((c) => neg ? { ...c, insert: `-${c.insert}` } : c);
    return {
      candidates: cands.filter((c) => (neg ? c.insert.slice(1) : c.insert).toLowerCase().startsWith(base.toLowerCase())),
      replaceFrom: curStart,
      replaceTo: cursor
    };
  }
  if (cmd === "top" || cmd === "dedup") {
    return filterByPrefix(fieldCands, curText.split(",").pop() ?? "", curStart, cursor);
  }
  if (cmd === "where") {
    return filterByPrefix([
      { insert: "count", label: "\u4EF6\u6570\uFF08stats\u7D50\u679C\uFF09", kind: "field" },
      ...fieldCands
    ], curText, curStart, cursor);
  }
  if (cmd === "head") {
    return filterByPrefix(["10", "50", "100", "500", "1000"].map((n) => ({
      insert: n,
      label: n,
      kind: "keyword"
    })), curText, curStart, cursor);
  }
  return empty;
}
function formatExport(res, def, format) {
  if (res.kind !== "events") {
    throw new SplError("\u66F8\u304D\u51FA\u3057\u306F\u30A4\u30D9\u30F3\u30C8\u7D50\u679C\u3067\u306E\u307F\u4F7F\u3048\u307E\u3059", 0);
  }
  if (format === "json") {
    return {
      contentType: "application/json; charset=utf-8",
      filename: "events.json",
      body: JSON.stringify(res.rows.map((r) => ({
        time: new Date(r.time).toISOString(),
        ...r
      })), null, 2)
    };
  }
  const esc = (v) => /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  const header = ["time", ...def.eventFields];
  const lines = [header.join(",")];
  for (const r of res.rows) {
    lines.push(header.map((h) => esc(h === "time" ? new Date(r.time).toISOString() : String(r[h] ?? ""))).join(","));
  }
  return {
    contentType: "text/csv; charset=utf-8",
    filename: "events.csv",
    body: lines.join(`
`) + `
`
  };
}
function parseForQuery(query) {
  const parsed = parseSpl(query, parserRegistry());
  return { parsed, def: getIndex(parsed.index) };
}
var JST_OFFSET_MS = 32400000, TIMELINE_SPANS, PIPE_COMMANDS, SPAN_VALUES;
var init_engine = __esm(() => {
  init_spl();
  init_indexes();
  init_limits();
  TIMELINE_SPANS = [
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
  PIPE_COMMANDS = ["stats", "timechart", "top", "where", "dedup", "sort", "head"];
  SPAN_VALUES = ["span=5m", "span=15m", "span=1h", "span=6h", "span=1d"];
});

// server.ts
import { existsSync as existsSync2, realpathSync, statSync } from "fs";
import { dirname as dirname4, join as join3, normalize } from "path";

// src/auth.ts
import { Database } from "bun:sqlite";
import { createHash } from "crypto";
var SESSION_COOKIES = ["__Secure-blog_session", "__Host-blog_session"];
var blogDb = null;
function openBlogDb() {
  if (blogDb)
    return blogDb;
  const path = process.env.BLOG_DB_PATH;
  if (!path)
    return null;
  try {
    blogDb = new Database(path, { readonly: true });
    return blogDb;
  } catch {
    return null;
  }
}
function sha256Hex(text) {
  return createHash("sha256").update(text).digest("hex");
}
function sessionTokenFromRequest(req) {
  const auth = req.headers.get("authorization");
  if (auth?.startsWith("Bearer "))
    return auth.slice("Bearer ".length).trim();
  const header = req.headers.get("cookie");
  if (!header)
    return "";
  const jar = new Map;
  for (const part of header.split(";")) {
    const eqAt = part.indexOf("=");
    if (eqAt < 0)
      continue;
    jar.set(part.slice(0, eqAt).trim(), decodeURIComponent(part.slice(eqAt + 1).trim()));
  }
  for (const name of SESSION_COOKIES) {
    const v = jar.get(name);
    if (v)
      return v;
  }
  return "";
}
function authenticate(req) {
  const db = openBlogDb();
  if (!db)
    return { user: null, reason: "unavailable" };
  const token = sessionTokenFromRequest(req);
  if (!token)
    return { user: null, reason: "no-session" };
  const row = db.query(`SELECT s.user_id AS userId, s.token_version AS sessionTokenVersion,
              s.expires_at AS expiresAt, u.email AS email, u.role AS role,
              u.status AS status, u.token_version AS userTokenVersion,
              u.totp_enabled_at AS totpEnabledAt
       FROM user_sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`).get(sha256Hex(token));
  if (!row)
    return { user: null, reason: "no-session" };
  if (Number(row.expiresAt) <= Date.now()) {
    return { user: null, reason: "no-session" };
  }
  if (row.status !== "active")
    return { user: null, reason: "no-session" };
  if (Number(row.sessionTokenVersion) !== Number(row.userTokenVersion)) {
    return { user: null, reason: "no-session" };
  }
  if (row.role !== "admin")
    return { user: null, reason: "not-admin" };
  if (!row.totpEnabledAt) {
    const pk = db.query(`SELECT id FROM passkeys WHERE user_id = ? LIMIT 1`).get(row.userId);
    if (!pk)
      return { user: null, reason: "no-second-factor" };
  }
  return { user: { id: Number(row.userId), email: String(row.email) } };
}

// src/api.ts
init_spl();
init_indexes();
init_engine();

// src/search-runner.ts
init_limits();
init_spl();
import { existsSync } from "fs";
import { dirname as dirname2, join as join2 } from "path";
import { fileURLToPath } from "url";

class SearchTimeoutError extends Error {
  status = 504;
  constructor() {
    super(`\u691C\u7D22\u304C\u30BF\u30A4\u30E0\u30A2\u30A6\u30C8\u3057\u307E\u3057\u305F\uFF08${LIMITS.QUERY_TIMEOUT_MS / 1000}\u79D2\uFF09\u3002\u671F\u9593\u3092\u7D5E\u308B\u304B\u6761\u4EF6\u3092\u898B\u76F4\u3057\u3066\u304F\u3060\u3055\u3044\u3002`);
  }
}
var running = 0;
var waiters = [];
async function acquireSlot() {
  if (running < LIMITS.MAX_CONCURRENT_SEARCHES) {
    running++;
    return;
  }
  await new Promise((resolve) => waiters.push(resolve));
  running++;
}
function releaseSlot() {
  running--;
  const next = waiters.shift();
  if (next)
    next();
}
function workerPath() {
  const override = process.env.LP_WORKER_PATH;
  if (override)
    return override;
  const candidates = [];
  const argv1 = process.argv[1];
  if (argv1)
    candidates.push(join2(dirname2(argv1), "search-worker.mjs"));
  const here = dirname2(fileURLToPath(import.meta.url));
  candidates.push(join2(here, "search-worker.mjs"));
  candidates.push(join2(here, "search-worker.ts"));
  for (const c of candidates)
    if (existsSync(c))
      return c;
  return candidates[0];
}
async function runInProcess(job) {
  await Promise.resolve().then(() => init_engine());
  const { parsed, def } = parseForQuery(job.query);
  return runSearch(def.openDb(), def, parsed, {
    from: job.from,
    to: job.to,
    limit: job.limit,
    offset: job.offset,
    baseOnly: job.baseOnly
  });
}
function dbPathEnv() {
  const out = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (/_DB_PATH$/.test(k) && typeof v === "string" && v)
      out[k] = v;
  }
  return out;
}
async function runSearchWithTimeout(job, timeoutMs = LIMITS.QUERY_TIMEOUT_MS) {
  await acquireSlot();
  let worker = null;
  try {
    try {
      worker = new Worker(workerPath());
    } catch {
      worker = null;
    }
    if (!worker) {
      return await runInProcess(job);
    }
    const w = worker;
    return await new Promise((resolve, reject) => {
      let settled = false;
      const ok = (r) => {
        if (settled)
          return;
        settled = true;
        clearTimeout(timer);
        resolve(r);
      };
      const ng = (e) => {
        if (settled)
          return;
        settled = true;
        clearTimeout(timer);
        reject(e);
      };
      const degrade = () => {
        if (settled)
          return;
        clearTimeout(timer);
        runInProcess(job).then(ok, ng);
      };
      const timer = setTimeout(() => {
        try {
          w.terminate();
        } catch {}
        ng(new SearchTimeoutError);
      }, timeoutMs);
      w.onmessage = (e) => {
        const msg = e.data;
        if (msg.ok && msg.result) {
          ok(msg.result);
        } else if (msg.error && msg.error.position !== undefined) {
          ng(new SplError(msg.error.message, msg.error.position, msg.error.length ?? 0));
        } else {
          ng(new Error(msg.error?.message ?? "\u691C\u7D22\u306B\u5931\u6557\u3057\u307E\u3057\u305F"));
        }
      };
      w.onerror = () => degrade();
      try {
        w.postMessage({ ...job, env: dbPathEnv() });
      } catch {
        degrade();
      }
    });
  } finally {
    try {
      worker?.terminate();
    } catch {}
    releaseSlot();
  }
}

// src/api.ts
init_limits();

// src/store.ts
init_limits();
import { Database as Database4 } from "bun:sqlite";
import { mkdirSync as mkdirSync2 } from "fs";
import { dirname as dirname3 } from "path";
var db = null;
function ownDb() {
  if (db)
    return db;
  const path = process.env.LP_DB_PATH ?? "data/log-platform.db";
  if (path !== ":memory:") {
    mkdirSync2(dirname3(path), { recursive: true });
  }
  db = new Database4(path, { create: true });
  db.exec(`
    CREATE TABLE IF NOT EXISTS saved_searches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      query TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS saved_searches_user ON saved_searches(user_id);
    CREATE TABLE IF NOT EXISTS search_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      query TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS search_history_user ON search_history(user_id, id DESC);
    CREATE TABLE IF NOT EXISTS dashboards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      definition TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS dashboards_user ON dashboards(user_id);
    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      user_email TEXT NOT NULL DEFAULT '',
      query TEXT NOT NULL,
      from_ms INTEGER NOT NULL,
      to_ms INTEGER NOT NULL,
      result_count INTEGER NOT NULL DEFAULT 0,
      kind TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS audit_log_created ON audit_log(created_at);
  `);
  return db;
}
function listSavedSearches(userId) {
  const rows = ownDb().query(`SELECT id, name, query, created_at AS createdAt FROM saved_searches WHERE user_id = ? ORDER BY id DESC`).all(userId);
  return rows.map((r) => ({ ...r, id: Number(r.id), createdAt: Number(r.createdAt) }));
}
function createSavedSearch(userId, name, query) {
  const now = Date.now();
  const row = ownDb().query(`INSERT INTO saved_searches (user_id, name, query, created_at) VALUES (?, ?, ?, ?) RETURNING id, name, query, created_at AS createdAt`).get(userId, name, query, now);
  return { ...row, id: Number(row.id), createdAt: Number(row.createdAt) };
}
function deleteSavedSearch(userId, id) {
  const res = ownDb().query(`DELETE FROM saved_searches WHERE id = ? AND user_id = ?`).run(id, userId);
  return res.changes > 0;
}
var HISTORY_KEEP = 200;
function recordHistory(userId, query) {
  const d = ownDb();
  d.query(`INSERT INTO search_history (user_id, query, created_at) VALUES (?, ?, ?)`).run(userId, query, Date.now());
  d.query(`DELETE FROM search_history WHERE user_id = ? AND id NOT IN (
       SELECT id FROM search_history WHERE user_id = ? ORDER BY id DESC LIMIT ?
     )`).run(userId, userId, HISTORY_KEEP);
}
function listHistory(userId, limit = 50) {
  const rows = ownDb().query(`SELECT id, query, created_at AS createdAt FROM search_history WHERE user_id = ? ORDER BY id DESC LIMIT ?`).all(userId, limit);
  return rows.map((r) => ({ ...r, id: Number(r.id), createdAt: Number(r.createdAt) }));
}
function clearHistory(userId) {
  ownDb().query(`DELETE FROM search_history WHERE user_id = ?`).run(userId);
}
var PANEL_KINDS = [
  "query",
  "kpi",
  "metric",
  "access-services",
  "access-blogs"
];
var PANEL_METRICS = new Set([
  "cpu_pct",
  "mem_pct",
  "disk_pct",
  "load_per_core",
  "access_total"
]);
function clampInt(v, min, max) {
  const n = Number(v);
  if (!Number.isFinite(n))
    return null;
  return Math.min(max, Math.max(min, Math.round(n)));
}
var MAP_COLOR_PALETTE = [
  "#6366F1",
  "#22D3EE",
  "#34D399",
  "#FBBF24",
  "#FB7185",
  "#A78BFA",
  "#38BDF8",
  "#A3E635",
  "#94A3B8"
];
function sanitizeMapColor(input) {
  if (typeof input !== "string")
    return;
  return MAP_COLOR_PALETTE.find((c) => c.toLowerCase() === input.trim().toLowerCase());
}
function validateKpiRanges(input) {
  if (!Array.isArray(input))
    return;
  const out = [];
  for (const r of input.slice(0, 8)) {
    const rr = r ?? {};
    const max = rr.max === null ? null : Number(rr.max);
    if (max !== null && !Number.isFinite(max))
      continue;
    if (typeof rr.color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(rr.color)) {
      continue;
    }
    out.push({ max, color: rr.color });
  }
  return out;
}
function validatePanelLayout(input) {
  if (!input || typeof input !== "object")
    return;
  const l = input;
  const x = clampInt(l.x, 0, 11);
  const y = clampInt(l.y, 0, 500);
  const w = clampInt(l.w, 1, 12);
  const h = clampInt(l.h, 1, 60);
  if (x === null || y === null || w === null || h === null)
    return;
  return { x: Math.min(x, 12 - w), y, w, h };
}
function validateDashboardDefinition(def) {
  if (!def || typeof def !== "object") {
    throw new Error("\u30C0\u30C3\u30B7\u30E5\u30DC\u30FC\u30C9\u5B9A\u7FA9\u304C\u4E0D\u6B63\u3067\u3059");
  }
  const d = def;
  const name = typeof d.name === "string" ? d.name : "";
  if (!name.trim())
    throw new Error("\u30C0\u30C3\u30B7\u30E5\u30DC\u30FC\u30C9\u540D\u304C\u5FC5\u8981\u3067\u3059");
  const panelsIn = Array.isArray(d.panels) ? d.panels : [];
  const panels = panelsIn.map((p, i) => {
    const pp = p ?? {};
    const viz = pp.viz === "stats" || pp.viz === "timechart" ? pp.viz : "events";
    const chart = pp.chart === "bar" || pp.chart === "area" || pp.chart === "pie" || pp.chart === "map" || pp.chart === "single" ? pp.chart : "line";
    const kind = PANEL_KINDS.includes(pp.kind) ? pp.kind : undefined;
    const metric = typeof pp.metric === "string" && PANEL_METRICS.has(pp.metric) ? pp.metric : undefined;
    return {
      id: typeof pp.id === "string" && pp.id ? pp.id : `panel-${i + 1}`,
      title: typeof pp.title === "string" ? pp.title : "",
      query: typeof pp.query === "string" ? pp.query : "",
      viz,
      chart,
      zeroMode: pp.zeroMode === "zero" ? "zero" : pp.zeroMode === "skip" ? "skip" : undefined,
      pieTopN: typeof pp.pieTopN === "number" && Number.isFinite(pp.pieTopN) ? Math.min(50, Math.max(1, Math.floor(pp.pieTopN))) : undefined,
      pieStyle: pp.pieStyle === "donut" ? "donut" : pp.pieStyle === "pie" ? "pie" : undefined,
      pieLabels: pp.pieLabels === "inside" || pp.pieLabels === "callout" ? pp.pieLabels : pp.pieLabels === "legend" ? "legend" : undefined,
      mapMode: pp.mapMode === "bubble" || pp.mapMode === "pie" || pp.mapMode === "arc" ? pp.mapMode : undefined,
      mapArcs: typeof pp.mapArcs === "boolean" ? pp.mapArcs : undefined,
      mapLegend: typeof pp.mapLegend === "boolean" ? pp.mapLegend : undefined,
      mapColor: sanitizeMapColor(pp.mapColor),
      mapZoomButtons: typeof pp.mapZoomButtons === "boolean" ? pp.mapZoomButtons : undefined,
      hideHeader: typeof pp.hideHeader === "boolean" ? pp.hideHeader : undefined,
      kind,
      metric,
      mount: typeof pp.mount === "string" && pp.mount ? pp.mount : undefined,
      ranges: validateKpiRanges(pp.ranges),
      layout: validatePanelLayout(pp.layout)
    };
  });
  const varsIn = Array.isArray(d.variables) ? d.variables : [];
  const variables = varsIn.map((v) => {
    const vv = v ?? {};
    return {
      name: typeof vv.name === "string" ? vv.name : "",
      type: vv.type === "dropdown" ? "dropdown" : "text",
      field: typeof vv.field === "string" ? vv.field : undefined,
      index: typeof vv.index === "string" ? vv.index : undefined,
      default: typeof vv.default === "string" ? vv.default : undefined
    };
  }).filter((v) => v.name);
  const alertsIn = d.alerts ?? {};
  return {
    name,
    panels,
    variables,
    defaultPeriod: typeof d.defaultPeriod === "string" ? d.defaultPeriod : "24h",
    alerts: d.alerts && typeof d.alerts === "object" ? { enabled: alertsIn.enabled === true } : undefined,
    system: typeof d.system === "string" && /^[a-z][a-z0-9-]{0,19}$/.test(d.system) ? d.system : undefined
  };
}
function rowToDashboard(r) {
  return {
    id: Number(r.id),
    name: r.name,
    definition: JSON.parse(r.definition),
    createdAt: Number(r.createdAt),
    updatedAt: Number(r.updatedAt)
  };
}
function listDashboards(userId) {
  const rows = ownDb().query(`SELECT id, name, definition, created_at AS createdAt, updated_at AS updatedAt FROM dashboards WHERE user_id = ? ORDER BY updated_at DESC`).all(userId);
  return rows.map(rowToDashboard);
}
function getDashboard(userId, id) {
  const row = ownDb().query(`SELECT id, name, definition, created_at AS createdAt, updated_at AS updatedAt FROM dashboards WHERE id = ? AND user_id = ?`).get(id, userId);
  return row ? rowToDashboard(row) : null;
}
function createDashboard(userId, def) {
  const now = Date.now();
  const row = ownDb().query(`INSERT INTO dashboards (user_id, name, definition, created_at, updated_at) VALUES (?, ?, ?, ?, ?) RETURNING id, name, definition, created_at AS createdAt, updated_at AS updatedAt`).get(userId, def.name, JSON.stringify(def), now, now);
  return rowToDashboard(row);
}
function updateDashboard(userId, id, def) {
  const res = ownDb().query(`UPDATE dashboards SET name = ?, definition = ?, updated_at = ? WHERE id = ? AND user_id = ?`).run(def.name, JSON.stringify(def), Date.now(), id, userId);
  if (res.changes === 0)
    return null;
  return getDashboard(userId, id);
}
function deleteDashboard(userId, id) {
  const res = ownDb().query(`DELETE FROM dashboards WHERE id = ? AND user_id = ?`).run(id, userId);
  return res.changes > 0;
}
var MONITOR_KPI_DEFAULT_RANGES = {
  cpu_pct: [
    { max: 90, color: "#6366F1" },
    { max: 97, color: "#9a6206" },
    { max: null, color: "#a41f1f" }
  ],
  mem_pct: [
    { max: 90, color: "#6366F1" },
    { max: 95, color: "#9a6206" },
    { max: null, color: "#a41f1f" }
  ],
  disk_pct: [
    { max: 85, color: "#6366F1" },
    { max: 95, color: "#9a6206" },
    { max: null, color: "#a41f1f" }
  ],
  load_per_core: [
    { max: 1, color: "#6366F1" },
    { max: 1.5, color: "#9a6206" },
    { max: null, color: "#a41f1f" }
  ]
};
var MONITOR_DASHBOARD_DEFINITION = {
  name: "\u30B5\u30FC\u30D0\u76E3\u8996",
  system: "monitor",
  alerts: { enabled: true },
  defaultPeriod: "24h",
  variables: [],
  panels: [
    { id: "kpi-cpu", title: "CPU\u4F7F\u7528\u7387\uFF08\u73FE\u5728\uFF09", query: "", viz: "stats", chart: "line", kind: "kpi", metric: "cpu_pct", ranges: MONITOR_KPI_DEFAULT_RANGES.cpu_pct, layout: { x: 0, y: 0, w: 3, h: 2 } },
    { id: "kpi-mem", title: "\u30E1\u30E2\u30EA\u4F7F\u7528\u7387\uFF08\u73FE\u5728\uFF09", query: "", viz: "stats", chart: "line", kind: "kpi", metric: "mem_pct", ranges: MONITOR_KPI_DEFAULT_RANGES.mem_pct, layout: { x: 3, y: 0, w: 3, h: 2 } },
    { id: "kpi-disk", title: "\u30C7\u30A3\u30B9\u30AF\u4F7F\u7528\u7387\uFF08\u73FE\u5728\u30FB/\uFF09", query: "", viz: "stats", chart: "line", kind: "kpi", metric: "disk_pct", mount: "/", ranges: MONITOR_KPI_DEFAULT_RANGES.disk_pct, layout: { x: 6, y: 0, w: 2, h: 2 } },
    { id: "kpi-load", title: "\u30ED\u30FC\u30C9\u5E73\u5747\uFF08\u73FE\u5728\u30FB\u30B3\u30A2\u3042\u305F\u308A\uFF09", query: "", viz: "stats", chart: "line", kind: "kpi", metric: "load_per_core", ranges: MONITOR_KPI_DEFAULT_RANGES.load_per_core, layout: { x: 8, y: 0, w: 2, h: 2 } },
    { id: "kpi-access", title: "\u30A2\u30AF\u30BB\u30B9\u6570\uFF08\u671F\u9593\u5408\u8A08\uFF09", query: "", viz: "stats", chart: "line", kind: "kpi", metric: "access_total", layout: { x: 10, y: 0, w: 2, h: 2 } },
    { id: "chart-cpu", title: "CPU\u4F7F\u7528\u7387\uFF08%\uFF09", query: "", viz: "timechart", chart: "area", kind: "metric", metric: "cpu_pct", ranges: MONITOR_KPI_DEFAULT_RANGES.cpu_pct, layout: { x: 0, y: 2, w: 6, h: 4 } },
    { id: "chart-mem", title: "\u30E1\u30E2\u30EA\u4F7F\u7528\u7387\uFF08%\uFF09", query: "", viz: "timechart", chart: "area", kind: "metric", metric: "mem_pct", ranges: MONITOR_KPI_DEFAULT_RANGES.mem_pct, layout: { x: 6, y: 2, w: 6, h: 4 } },
    { id: "chart-disk", title: "\u30C7\u30A3\u30B9\u30AF\u4F7F\u7528\u7387\uFF08%\uFF09", query: "", viz: "timechart", chart: "area", kind: "metric", metric: "disk_pct", ranges: MONITOR_KPI_DEFAULT_RANGES.disk_pct, layout: { x: 0, y: 6, w: 6, h: 4 } },
    { id: "chart-load", title: "\u30ED\u30FC\u30C9\u5E73\u5747", query: "", viz: "timechart", chart: "area", kind: "metric", metric: "load_per_core", ranges: MONITOR_KPI_DEFAULT_RANGES.load_per_core, layout: { x: 6, y: 6, w: 6, h: 4 } },
    { id: "access-services", title: "\u30B5\u30FC\u30D3\u30B9\u5225\u30A2\u30AF\u30BB\u30B9\u6570", query: "", viz: "timechart", chart: "area", kind: "access-services", layout: { x: 0, y: 10, w: 12, h: 5 } },
    { id: "access-blogs", title: "\u30D6\u30ED\u30B0\u5225\u30A2\u30AF\u30BB\u30B9\u6570\uFF08\u3071\u308B\u3081\u3093\u30D7\u30EC\u30B9\uFF09", query: "", viz: "timechart", chart: "area", kind: "access-blogs", layout: { x: 0, y: 15, w: 12, h: 5 } }
  ]
};
function ensureMonitorDashboard(userId) {
  const existing = listDashboards(userId).find((d) => d.definition.system === "monitor");
  if (existing) {
    let changed = false;
    const panels = existing.definition.panels.map((p) => {
      if ((p.kind === "kpi" || p.kind === "metric") && p.ranges === undefined && p.metric) {
        const def = MONITOR_KPI_DEFAULT_RANGES[p.metric];
        if (def) {
          changed = true;
          return { ...p, ranges: structuredClone(def) };
        }
      }
      return p;
    });
    if (changed) {
      return updateDashboard(userId, existing.id, {
        ...existing.definition,
        panels
      }) ?? existing;
    }
    return existing;
  }
  return createDashboard(userId, structuredClone(MONITOR_DASHBOARD_DEFINITION));
}
function recordAudit(entry) {
  ownDb().query(`INSERT INTO audit_log (user_id, user_email, query, from_ms, to_ms, result_count, kind, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(entry.userId, entry.userEmail, entry.query, entry.fromMs, entry.toMs, entry.resultCount, entry.kind, entry.createdAt ?? Date.now());
}
function purgeAuditLog(now = Date.now()) {
  const res = ownDb().query(`DELETE FROM audit_log WHERE created_at < ?`).run(now - LIMITS.AUDIT_RETENTION_MS);
  return res.changes;
}

// src/api.ts
init_metrics();

// src/alerts.ts
var DEFAULT_ALERT_SOUND = {
  warnPattern: "bell",
  critPattern: "trill",
  repeat: "every",
  schedule: []
};
var ALERT_PATTERNS = ["bell", "rise", "trill"];
var ALERT_REPEATS = ["every", "once", "1min", "5min"];
var ALERT_METRICS = {
  cpu_pct: { label: "CPU\u4F7F\u7528\u7387", unit: "%" },
  mem_pct: { label: "\u30E1\u30E2\u30EA\u4F7F\u7528\u7387", unit: "%" },
  disk_pct: { label: "\u30C7\u30A3\u30B9\u30AF\u4F7F\u7528\u7387", unit: "%" },
  load_per_core: { label: "\u30ED\u30FC\u30C9\u5E73\u5747\uFF081\u5206\u30FB\u30B3\u30A2\u3042\u305F\u308A\uFF09", unit: "" }
};
var DEFAULT_ALERT_SETTINGS = {
  sound: { ...DEFAULT_ALERT_SOUND },
  rules: [
    {
      id: "cpu",
      label: "CPU\u4F7F\u7528\u7387",
      metric: "cpu_pct",
      warn: 90,
      crit: 97,
      durationMin: 5,
      enabled: true
    },
    {
      id: "mem",
      label: "\u30E1\u30E2\u30EA\u4F7F\u7528\u7387",
      metric: "mem_pct",
      warn: 90,
      crit: 95,
      durationMin: 0,
      enabled: true
    },
    {
      id: "disk-root",
      label: "\u30C7\u30A3\u30B9\u30AF\u4F7F\u7528\u7387\uFF08/\uFF09",
      metric: "disk_pct",
      mount: "/",
      warn: 85,
      crit: 95,
      durationMin: 0,
      enabled: true
    },
    {
      id: "load",
      label: "\u30ED\u30FC\u30C9\u5E73\u5747\uFF08\u30B3\u30A2\u3042\u305F\u308A\uFF09",
      metric: "load_per_core",
      warn: 1,
      crit: 1.5,
      durationMin: 5,
      enabled: true
    }
  ],
  updatedAt: 0
};
function ensureTable() {
  ownDb().exec(`
    CREATE TABLE IF NOT EXISTS alert_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      settings TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);
}
function getAlertSettings() {
  ensureTable();
  const row = ownDb().query(`SELECT settings, updated_at AS updatedAt FROM alert_settings WHERE id = 1`).get();
  if (!row)
    return structuredClone(DEFAULT_ALERT_SETTINGS);
  try {
    const parsed = JSON.parse(row.settings);
    return {
      rules: parsed.rules,
      sound: normalizeSound(parsed.sound),
      updatedAt: Number(row.updatedAt)
    };
  } catch {
    return structuredClone(DEFAULT_ALERT_SETTINGS);
  }
}
function parseHmServer(v) {
  if (typeof v !== "string")
    return null;
  const m = /^(\d{2}):(\d{2})$/.exec(v.trim());
  if (!m)
    return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59)
    return null;
  return h * 60 + min;
}
function normalizeScheduleServer(input) {
  if (!Array.isArray(input))
    return [];
  const out = [];
  for (const r of input.slice(0, 12)) {
    const rr = r ?? {};
    const start = parseHmServer(rr.start);
    const end = parseHmServer(rr.end);
    if (start === null || end === null || start === end)
      continue;
    if (rr.mode !== "mute" && rr.mode !== "volume")
      continue;
    let volume = 0;
    if (rr.mode === "volume") {
      const v = Number(rr.volume);
      if (!Number.isFinite(v))
        continue;
      volume = Math.min(100, Math.max(0, Math.round(v)));
    }
    const fmt = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
    out.push({ start: fmt(start), end: fmt(end), mode: rr.mode, volume });
  }
  return out;
}
function normalizeSound(input) {
  const s = input ?? {};
  return {
    warnPattern: ALERT_PATTERNS.includes(s.warnPattern) ? s.warnPattern : DEFAULT_ALERT_SOUND.warnPattern,
    critPattern: ALERT_PATTERNS.includes(s.critPattern) ? s.critPattern : DEFAULT_ALERT_SOUND.critPattern,
    repeat: ALERT_REPEATS.includes(s.repeat) ? s.repeat : DEFAULT_ALERT_SOUND.repeat,
    schedule: normalizeScheduleServer(s.schedule)
  };
}
function numOrNull(v, field) {
  if (v === null || v === undefined || v === "")
    return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 1e5) {
    throw new Error(`${field} \u304C\u4E0D\u6B63\u3067\u3059`);
  }
  return n;
}
function validateAlertSettings(input) {
  if (!input || typeof input !== "object") {
    throw new Error("\u30A2\u30E9\u30FC\u30C8\u8A2D\u5B9A\u304C\u4E0D\u6B63\u3067\u3059");
  }
  const rulesIn = input.rules;
  if (!Array.isArray(rulesIn) || rulesIn.length === 0 || rulesIn.length > 20) {
    throw new Error("\u30EB\u30FC\u30EB\u306F1\u301C20\u4EF6\u3067\u6307\u5B9A\u3057\u3066\u304F\u3060\u3055\u3044");
  }
  const rules = rulesIn.map((r, i) => {
    const rr = r ?? {};
    const metric = typeof rr.metric === "string" ? rr.metric : "";
    if (!ALERT_METRICS[metric]) {
      throw new Error(`\u672A\u77E5\u306E\u76E3\u8996\u9805\u76EE\u3067\u3059: ${metric}`);
    }
    const warn = numOrNull(rr.warn, "\u8B66\u544A\u3057\u304D\u3044\u5024");
    const crit = numOrNull(rr.crit, "\u5371\u967A\u3057\u304D\u3044\u5024");
    if (warn === null && crit === null) {
      throw new Error("\u8B66\u544A\u304B\u5371\u967A\u306E\u3069\u3061\u3089\u304B\u306E\u3057\u304D\u3044\u5024\u304C\u5FC5\u8981\u3067\u3059");
    }
    if (warn !== null && crit !== null && crit <= warn) {
      throw new Error("\u5371\u967A\u3057\u304D\u3044\u5024\u306F\u8B66\u544A\u3057\u304D\u3044\u5024\u3088\u308A\u5927\u304D\u304F\u3057\u3066\u304F\u3060\u3055\u3044");
    }
    const durationMin = Number(rr.durationMin ?? 0);
    if (!Number.isFinite(durationMin) || durationMin < 0 || durationMin > 120) {
      throw new Error("\u7D99\u7D9A\u6642\u9593\uFF08\u5206\uFF09\u304C\u4E0D\u6B63\u3067\u3059");
    }
    return {
      id: typeof rr.id === "string" && rr.id ? rr.id : `rule-${i + 1}`,
      label: typeof rr.label === "string" && rr.label.trim() ? rr.label.trim().slice(0, 40) : ALERT_METRICS[metric].label,
      metric,
      mount: metric === "disk_pct" ? typeof rr.mount === "string" && rr.mount ? rr.mount : "/" : undefined,
      warn,
      crit,
      durationMin,
      enabled: rr.enabled !== false,
      repeat: ALERT_REPEATS.includes(rr.repeat) ? rr.repeat : undefined,
      pattern: ALERT_PATTERNS.includes(rr.pattern) ? rr.pattern : undefined
    };
  });
  const sound = normalizeSound(input.sound);
  return { rules, sound, updatedAt: Date.now() };
}
function saveAlertSettings(settings) {
  ensureTable();
  const now = Date.now();
  const sound = normalizeSound(settings.sound);
  ownDb().query(`INSERT INTO alert_settings (id, settings, updated_at) VALUES (1, ?, ?)
       ON CONFLICT(id) DO UPDATE SET settings = excluded.settings, updated_at = excluded.updated_at`).run(JSON.stringify({ rules: settings.rules, sound }), now);
  return { rules: settings.rules, sound, updatedAt: now };
}

// src/api.ts
init_indexes();
function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers }
  });
}
function errorResponse(e) {
  if (e instanceof SearchTimeoutError) {
    return json({ error: e.message }, 504);
  }
  if (e instanceof SplError) {
    return json({ error: e.message, position: e.position, length: e.length }, 400);
  }
  if (e instanceof Error)
    return json({ error: e.message }, 400);
  return json({ error: "\u4E0D\u660E\u306A\u30A8\u30E9\u30FC\u304C\u767A\u751F\u3057\u307E\u3057\u305F" }, 500);
}
async function readBody(req) {
  try {
    const parsed = await req.json();
    if (parsed && typeof parsed === "object") {
      return parsed;
    }
  } catch {}
  throw new Error("JSON \u30DC\u30C7\u30A3\u304C\u4E0D\u6B63\u3067\u3059");
}
function periodOf(body) {
  const from = Number(body.from);
  const to = Number(body.to);
  if (!Number.isFinite(from) || !Number.isFinite(to) || from >= to) {
    throw new Error("\u671F\u9593\uFF08from / to\uFF09\u304C\u4E0D\u6B63\u3067\u3059");
  }
  if (to - from > LIMITS.MAX_RANGE_MS) {
    throw new Error("\u671F\u9593\u304C\u9577\u3059\u304E\u307E\u3059\uFF08\u6700\u59271\u5E74\u307E\u3067\uFF09");
  }
  return { from, to };
}
function requireQuery(body) {
  const q = body.query;
  if (typeof q !== "string")
    throw new Error("query \u304C\u5FC5\u8981\u3067\u3059");
  return q;
}
async function handleApi(req, url) {
  const auth = authenticate(req);
  if (!auth.user) {
    if (auth.reason === "unavailable") {
      return json({ error: "\u8A8D\u8A3C\u57FA\u76E4\uFF08\u30D6\u30ED\u30B0DB\uFF09\u306B\u63A5\u7D9A\u3067\u304D\u307E\u305B\u3093\u3002BLOG_DB_PATH \u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002", reason: auth.reason }, 503);
    }
    if (auth.reason === "not-admin") {
      return json({ error: "\u904B\u55B6\u8005\u6A29\u9650\u304C\u5FC5\u8981\u3067\u3059\u3002", reason: auth.reason }, 403);
    }
    if (auth.reason === "no-second-factor") {
      return json({ error: "\u904B\u55B6\u8005\u30A2\u30AB\u30A6\u30F3\u30C8\u306B\u306F2\u8981\u7D20\u8A8D\u8A3C\uFF08TOTP\u307E\u305F\u306F\u30D1\u30B9\u30AD\u30FC\uFF09\u306E\u8A2D\u5B9A\u304C\u5FC5\u8981\u3067\u3059\u3002", reason: auth.reason }, 403);
    }
    return json({ error: "\u30ED\u30B0\u30A4\u30F3\u304C\u5FC5\u8981\u3067\u3059\u3002", reason: auth.reason }, 401);
  }
  const user = auth.user;
  const path = url.pathname;
  const method = req.method;
  try {
    if (path === "/api/me" && method === "GET") {
      return json({ id: user.id, email: user.email });
    }
    if (path === "/api/indexes" && method === "GET") {
      return json({
        indexes: Object.values(INDEXES).map((d) => ({
          name: d.name,
          description: d.description,
          fields: [
            { name: "time", label: "\u6642\u523B" },
            ...Object.entries(d.fields).map(([name, f]) => ({
              name,
              label: f.label
            }))
          ],
          eventFields: d.eventFields
        }))
      });
    }
    if (path === "/api/search" && method === "POST") {
      const body = await readBody(req);
      const query = requireQuery(body);
      const { from, to } = periodOf(body);
      const limit = Math.min(LIMITS.SEARCH_PAGE_LIMIT, Math.max(1, Number(body.limit ?? 50) || 50));
      const offset = Math.max(0, Number(body.offset ?? 0) || 0);
      const baseOnly = body.baseOnly === true;
      const result = await runSearchWithTimeout({
        query,
        from,
        to,
        limit,
        offset,
        baseOnly
      });
      if (body.recordHistory !== false) {
        recordHistory(user.id, query);
      }
      if (!baseOnly) {
        recordAudit({
          userId: user.id,
          userEmail: user.email,
          query,
          fromMs: from,
          toMs: to,
          resultCount: result.total,
          kind: result.kind
        });
      }
      return json(result);
    }
    if (path === "/api/timeline" && method === "POST") {
      const body = await readBody(req);
      const query = requireQuery(body);
      const { from, to } = periodOf(body);
      const { parsed, def } = parseForQuery(query);
      return json(runTimeline(def.openDb(), def, parsed, from, to));
    }
    if (path === "/api/fields" && method === "POST") {
      const body = await readBody(req);
      const query = requireQuery(body);
      const { from, to } = periodOf(body);
      const field = typeof body.field === "string" && body.field ? body.field : undefined;
      const { parsed, def } = parseForQuery(query);
      if (field && !def.fields[field]) {
        throw new Error(`\u672A\u77E5\u306E\u30D5\u30A3\u30FC\u30EB\u30C9\u3067\u3059: ${field}`);
      }
      return json(runFields(def.openDb(), def, parsed, from, to, field));
    }
    if (path === "/api/complete" && method === "POST") {
      const body = await readBody(req);
      const query = requireQuery(body);
      const cursor = Math.max(0, Math.min(query.length, Number(body.cursor ?? query.length) || 0));
      const now = Date.now();
      const from = Number.isFinite(Number(body.from)) ? Number(body.from) : now - 30 * 86400000;
      const to = Number.isFinite(Number(body.to)) ? Number(body.to) : now;
      return json(runComplete(query, cursor, from, to));
    }
    if (path === "/api/validate" && method === "POST") {
      const body = await readBody(req);
      const query = requireQuery(body);
      try {
        parseForQuery(query);
        return json({ ok: true });
      } catch (e) {
        if (e instanceof SplError) {
          return json({
            ok: false,
            position: e.position,
            length: e.length,
            message: e.message
          });
        }
        throw e;
      }
    }
    if (path === "/api/export" && method === "GET") {
      const query = url.searchParams.get("query") ?? "";
      const { from, to } = periodOf({
        from: Number(url.searchParams.get("from")),
        to: Number(url.searchParams.get("to"))
      });
      const format = url.searchParams.get("format") === "json" ? "json" : "csv";
      const { def } = parseForQuery(query);
      const res = await runSearchWithTimeout({
        query,
        from,
        to,
        limit: LIMITS.MAX_EVENT_ROWS,
        offset: 0
      });
      const out = formatExport(res, def, format);
      recordAudit({
        userId: user.id,
        userEmail: user.email,
        query,
        fromMs: from,
        toMs: to,
        resultCount: res.rows.length,
        kind: "export"
      });
      return new Response(out.body, {
        headers: {
          "content-type": out.contentType,
          "content-disposition": `attachment; filename="${out.filename}"`
        }
      });
    }
    if (path === "/api/monitor/metrics" && method === "GET") {
      const { from, to } = periodOf({
        from: Number(url.searchParams.get("from")),
        to: Number(url.searchParams.get("to"))
      });
      return json(queryMetrics(from, to));
    }
    if (path === "/api/monitor/access" && method === "GET") {
      const { from, to } = periodOf({
        from: Number(url.searchParams.get("from")),
        to: Number(url.searchParams.get("to"))
      });
      return json(queryAccess(from, to));
    }
    if (path === "/api/alerts/settings" && method === "GET") {
      return json({ settings: getAlertSettings() });
    }
    if (path === "/api/alerts/settings" && method === "PUT") {
      const body = await readBody(req);
      const settings = validateAlertSettings(body.settings ?? body);
      return json({ settings: saveAlertSettings(settings) });
    }
    if (path === "/api/saved" && method === "GET") {
      return json({ saved: listSavedSearches(user.id) });
    }
    if (path === "/api/saved" && method === "POST") {
      const body = await readBody(req);
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const query = requireQuery(body);
      if (!name)
        throw new Error("\u540D\u524D\u304C\u5FC5\u8981\u3067\u3059");
      return json({ saved: createSavedSearch(user.id, name, query) }, 201);
    }
    const savedDel = /^\/api\/saved\/(\d+)$/.exec(path);
    if (savedDel && method === "DELETE") {
      const ok = deleteSavedSearch(user.id, Number(savedDel[1]));
      return json({ ok }, ok ? 200 : 404);
    }
    if (path === "/api/history" && method === "GET") {
      return json({ history: listHistory(user.id) });
    }
    if (path === "/api/history" && method === "DELETE") {
      clearHistory(user.id);
      return json({ ok: true });
    }
    if (path === "/api/dashboards" && method === "GET") {
      ensureMonitorDashboard(user.id);
      return json({ dashboards: listDashboards(user.id) });
    }
    if (path === "/api/dashboards" && method === "POST") {
      const body = await readBody(req);
      const def = validateDashboardDefinition(body.definition);
      return json({ dashboard: createDashboard(user.id, def) }, 201);
    }
    const dashMatch = /^\/api\/dashboards\/(\d+)$/.exec(path);
    if (dashMatch && method === "GET") {
      const dash = getDashboard(user.id, Number(dashMatch[1]));
      return dash ? json({ dashboard: dash }) : json({ error: "\u898B\u3064\u304B\u308A\u307E\u305B\u3093" }, 404);
    }
    if (dashMatch && method === "PUT") {
      const body = await readBody(req);
      const def = validateDashboardDefinition(body.definition);
      const dash = updateDashboard(user.id, Number(dashMatch[1]), def);
      return dash ? json({ dashboard: dash }) : json({ error: "\u898B\u3064\u304B\u308A\u307E\u305B\u3093" }, 404);
    }
    if (dashMatch && method === "DELETE") {
      const ok = deleteDashboard(user.id, Number(dashMatch[1]));
      return json({ ok }, ok ? 200 : 404);
    }
    return json({ error: "\u672A\u5B9A\u7FA9\u306E\u30A8\u30F3\u30C9\u30DD\u30A4\u30F3\u30C8\u3067\u3059" }, 404);
  } catch (e) {
    return errorResponse(e);
  }
}
var BUCKET_STEPS_MS = [
  60000,
  300000,
  900000,
  1800000,
  3600000,
  21600000,
  86400000
];
function bucketFor(rangeMs) {
  for (const step of BUCKET_STEPS_MS) {
    if (rangeMs / step <= 180)
      return step;
  }
  return BUCKET_STEPS_MS[BUCKET_STEPS_MS.length - 1];
}
function fillSeries(rows, from, to, bucket) {
  const counts = new Map;
  for (const r of rows) {
    const t = Number(r.bk) * bucket;
    counts.set(t, (counts.get(t) ?? 0) + Number(r.c));
  }
  const out = [];
  const start = Math.floor(from / bucket) * bucket;
  for (let t = start;t < to; t += bucket) {
    out.push({ t, v: counts.get(t) ?? 0 });
  }
  return out;
}
var UNAVAILABLE_SERVICES = [
  { name: "motion", label: "Motion\uFF08\u30E1\u30E2\uFF09" },
  { name: "board", label: "board\uFF08\u63B2\u793A\u677F\uFF09" },
  { name: "books", label: "books\uFF08\u5171\u901A\u672C\u68DA\uFF09" },
  { name: "bridge", label: "bridge\uFF08\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u9023\u643A\uFF09" }
];
var TOP_BLOGS = 8;
function queryAccess(from, to) {
  const bucket = bucketFor(to - from);
  const span = to - from;
  const prevFrom = from - span;
  const unavailable = [...UNAVAILABLE_SERVICES];
  const services = [];
  let blogs = [];
  let otherBlogs = null;
  try {
    const db = getIndex("blog").openDb();
    const fromClause = "view_events ve JOIN articles a ON a.id = ve.article_id JOIN blogs b ON b.id = coalesce(a.blog_id, 1)";
    const totalRows = db.query(`SELECT CAST(ve.created_at / ? AS INTEGER) AS bk, COUNT(*) AS c FROM ${fromClause} WHERE ve.created_at >= ? AND ve.created_at < ? GROUP BY bk`).all(bucket, from, to);
    const total = totalRows.reduce((s, r) => s + Number(r.c), 0);
    const prevRow = db.query(`SELECT COUNT(*) AS c FROM ${fromClause} WHERE ve.created_at >= ? AND ve.created_at < ?`).get(prevFrom, from);
    services.push({
      name: "blog",
      label: "\u30D6\u30ED\u30B0\uFF08\u3071\u308B\u3081\u3093\u30D7\u30EC\u30B9\uFF09",
      total,
      prevTotal: Number(prevRow.c),
      series: fillSeries(totalRows, from, to, bucket)
    });
    const perBlog = db.query(`SELECT CAST(ve.created_at / ? AS INTEGER) AS bk, b.slug AS slug, COUNT(*) AS c FROM ${fromClause} WHERE ve.created_at >= ? AND ve.created_at < ? GROUP BY bk, b.slug`).all(bucket, from, to);
    const bySlug = new Map;
    const totals = new Map;
    for (const r of perBlog) {
      const slug = String(r.slug ?? "");
      if (!bySlug.has(slug))
        bySlug.set(slug, []);
      bySlug.get(slug).push(r);
      totals.set(slug, (totals.get(slug) ?? 0) + Number(r.c));
    }
    const ranked = [...totals.entries()].sort((a, b2) => b2[1] - a[1]);
    const top = ranked.slice(0, TOP_BLOGS);
    blogs = top.map(([slug, t]) => ({
      slug,
      total: t,
      series: fillSeries(bySlug.get(slug) ?? [], from, to, bucket)
    }));
    const rest = ranked.slice(TOP_BLOGS);
    if (rest.length > 0) {
      const restRows = [];
      for (const [slug] of rest)
        restRows.push(...bySlug.get(slug) ?? []);
      otherBlogs = {
        total: rest.reduce((s, [, t]) => s + t, 0),
        series: fillSeries(restRows, from, to, bucket)
      };
    }
  } catch {
    unavailable.push({ name: "blog", label: "\u30D6\u30ED\u30B0\uFF08\u3071\u308B\u3081\u3093\u30D7\u30EC\u30B9\uFF09" });
  }
  try {
    const db = getIndex("go").openDb();
    const totalRows = db.query(`SELECT CAST(ve.created_at / ? AS INTEGER) AS bk, COUNT(*) AS c FROM view_events ve WHERE ve.created_at >= ? AND ve.created_at < ? GROUP BY bk`).all(bucket, from, to);
    const total = totalRows.reduce((s, r) => s + Number(r.c), 0);
    const prevRow = db.query(`SELECT COUNT(*) AS c FROM view_events ve WHERE ve.created_at >= ? AND ve.created_at < ?`).get(prevFrom, from);
    services.push({
      name: "go",
      label: "itemhiroba\uFF08go\uFF09",
      total,
      prevTotal: Number(prevRow.c),
      series: fillSeries(totalRows, from, to, bucket)
    });
  } catch {
    unavailable.push({ name: "go", label: "itemhiroba\uFF08go\uFF09" });
  }
  return { bucketMs: bucket, services, blogs, otherBlogs, unavailable };
}

// server.ts
init_metrics();
init_limits();
function resolveClientDist() {
  if (process.env.LP_CLIENT_DIST)
    return process.env.LP_CLIENT_DIST;
  const candidates = [
    join3(import.meta.dir, "client-dist"),
    join3(import.meta.dir, "..", "client-dist")
  ];
  for (const c of candidates) {
    if (existsSync2(join3(c, "index.html")))
      return c;
  }
  return candidates[0];
}
var CLIENT_DIST = resolveClientDist();
var MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon"
};
function originOk(req, url) {
  const sfs = req.headers.get("sec-fetch-site");
  if (sfs && sfs === "cross-site")
    return false;
  const origin = req.headers.get("origin");
  if (origin) {
    try {
      if (new URL(origin).host !== url.host)
        return false;
    } catch {
      return false;
    }
  }
  return true;
}
async function serveStatic(pathname) {
  const rel = pathname === "/" ? "index.html" : pathname.slice(1);
  const safe = normalize(rel);
  if (safe.startsWith(".."))
    return new Response("not found", { status: 404 });
  const file = Bun.file(join3(CLIENT_DIST, safe));
  if (await file.exists()) {
    const ext = safe.slice(safe.lastIndexOf("."));
    return new Response(file, {
      headers: { "content-type": MIME[ext] ?? "application/octet-stream" }
    });
  }
  const index = Bun.file(join3(CLIENT_DIST, "index.html"));
  if (await index.exists()) {
    return new Response(index, {
      headers: { "content-type": MIME[".html"] }
    });
  }
  return new Response("log platform client is not built yet (run: bun run build:client)", { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });
}
async function handleRequest(req) {
  const url = new URL(req.url);
  if (url.pathname.startsWith("/api/")) {
    if (req.method !== "GET" && !originOk(req, url)) {
      return new Response(JSON.stringify({ error: "cross-site request refused" }), {
        status: 403,
        headers: { "content-type": "application/json; charset=utf-8" }
      });
    }
    return handleApi(req, url);
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    return new Response("method not allowed", { status: 405 });
  }
  return serveStatic(url.pathname);
}
function watchBundleFiles() {
  if (process.env.LP_SUPERVISED === "1")
    return;
  const dist = process.env.LP_CLIENT_DIST;
  if (!dist)
    return;
  let real;
  try {
    real = realpathSync(dist);
  } catch {
    return;
  }
  if (real === dist)
    return;
  const root = dirname4(dist);
  const targets = [
    join3(root, "server", "server.mjs"),
    join3(root, "server", "search-worker.mjs"),
    join3(dist, "index.html")
  ];
  const sig = (p) => {
    try {
      const s = statSync(p);
      return `${s.ino}:${s.size}:${s.mtimeMs}`;
    } catch {
      return "missing";
    }
  };
  const before = new Map(targets.map((t) => [t, sig(t)]));
  const timer = setInterval(() => {
    for (const t of targets) {
      const now = sig(t);
      if (now !== before.get(t)) {
        before.set(t, now);
        console.log(`bundle changed (${t}); not exiting (stopgap: exit-on-change disabled)`);
      }
    }
  }, 30000);
  timer.unref?.();
}
if (import.meta.main) {
  const port = Number(process.env.PORT ?? 8741);
  watchBundleFiles();
  try {
    const removed = purgeAuditLog();
    if (removed > 0)
      console.log(`audit log purged: ${removed} rows`);
  } catch (e) {
    console.error("audit log purge failed", e);
  }
  const purgeTimer = setInterval(() => {
    try {
      purgeAuditLog();
    } catch (e) {
      console.error("audit log purge failed", e);
    }
  }, LIMITS.AUDIT_PURGE_INTERVAL_MS);
  purgeTimer.unref?.();
  try {
    startMetricsSampler();
  } catch (e) {
    console.error("metrics sampler failed to start", e);
  }
  Bun.serve({ port, fetch: handleRequest });
  console.log(`parumenn log platform listening on :${port}`);
}
export {
  handleRequest
};
