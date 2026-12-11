// @bun
var __defProp = Object.defineProperty;
var __returnValue = (v) => v;
function __exportSetter(name, newValue) {
  this[name] = __returnValue.bind(null, newValue);
}
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, {
      get: all[name],
      enumerable: true,
      configurable: true,
      set: __exportSetter.bind(all, name)
    });
};

// src/schema.ts
var exports_schema = {};
__export(exports_schema, {
  accounts: () => accounts,
  adminSessions: () => adminSessions,
  articleLikes: () => articleLikes,
  articleRevisions: () => articleRevisions,
  articles: () => articles,
  blogEvents: () => blogEvents,
  blogMembers: () => blogMembers,
  blogs: () => blogs,
  comments: () => comments,
  contactMessages: () => contactMessages,
  legacyRedirects: () => legacyRedirects,
  media: () => media,
  notificationJobs: () => notificationJobs,
  redirects: () => redirects,
  settings: () => settings,
  subscribers: () => subscribers,
  viewEvents: () => viewEvents,
  xPosts: () => xPosts
});

// server.ts
import { Database as Database2 } from "bun:sqlite";

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/bun-sqlite/driver.js
import { Database } from "bun:sqlite";

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/entity.js
var entityKind = Symbol.for("drizzle:entityKind");
var hasOwnEntityKind = Symbol.for("drizzle:hasOwnEntityKind");
function is(value, type) {
  if (!value || typeof value !== "object") {
    return false;
  }
  if (value instanceof type) {
    return true;
  }
  if (!Object.prototype.hasOwnProperty.call(type, entityKind)) {
    throw new Error(`Class "${type.name ?? "<unknown>"}" doesn't look like a Drizzle entity. If this is incorrect and the class is provided by Drizzle, please report this as a bug.`);
  }
  let cls = Object.getPrototypeOf(value).constructor;
  if (cls) {
    while (cls) {
      if (entityKind in cls && cls[entityKind] === type[entityKind]) {
        return true;
      }
      cls = Object.getPrototypeOf(cls);
    }
  }
  return false;
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/logger.js
class ConsoleLogWriter {
  static [entityKind] = "ConsoleLogWriter";
  write(message) {
    console.log(message);
  }
}

class DefaultLogger {
  static [entityKind] = "DefaultLogger";
  writer;
  constructor(config) {
    this.writer = config?.writer ?? new ConsoleLogWriter;
  }
  logQuery(query, params) {
    const stringifiedParams = params.map((p) => {
      try {
        return JSON.stringify(p);
      } catch {
        return String(p);
      }
    });
    const paramsStr = stringifiedParams.length ? ` -- params: [${stringifiedParams.join(", ")}]` : "";
    this.writer.write(`Query: ${query}${paramsStr}`);
  }
}

class NoopLogger {
  static [entityKind] = "NoopLogger";
  logQuery() {}
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/table.utils.js
var TableName = Symbol.for("drizzle:Name");

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/table.js
var Schema = Symbol.for("drizzle:Schema");
var Columns = Symbol.for("drizzle:Columns");
var ExtraConfigColumns = Symbol.for("drizzle:ExtraConfigColumns");
var OriginalName = Symbol.for("drizzle:OriginalName");
var BaseName = Symbol.for("drizzle:BaseName");
var IsAlias = Symbol.for("drizzle:IsAlias");
var ExtraConfigBuilder = Symbol.for("drizzle:ExtraConfigBuilder");
var IsDrizzleTable = Symbol.for("drizzle:IsDrizzleTable");

class Table {
  static [entityKind] = "Table";
  static Symbol = {
    Name: TableName,
    Schema,
    OriginalName,
    Columns,
    ExtraConfigColumns,
    BaseName,
    IsAlias,
    ExtraConfigBuilder
  };
  [TableName];
  [OriginalName];
  [Schema];
  [Columns];
  [ExtraConfigColumns];
  [BaseName];
  [IsAlias] = false;
  [IsDrizzleTable] = true;
  [ExtraConfigBuilder] = undefined;
  constructor(name, schema, baseName) {
    this[TableName] = this[OriginalName] = name;
    this[Schema] = schema;
    this[BaseName] = baseName;
  }
}
function getTableName(table) {
  return table[TableName];
}
function getTableUniqueName(table) {
  return `${table[Schema] ?? "public"}.${table[TableName]}`;
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/column.js
class Column {
  constructor(table, config) {
    this.table = table;
    this.config = config;
    this.name = config.name;
    this.keyAsName = config.keyAsName;
    this.notNull = config.notNull;
    this.default = config.default;
    this.defaultFn = config.defaultFn;
    this.onUpdateFn = config.onUpdateFn;
    this.hasDefault = config.hasDefault;
    this.primary = config.primaryKey;
    this.isUnique = config.isUnique;
    this.uniqueName = config.uniqueName;
    this.uniqueType = config.uniqueType;
    this.dataType = config.dataType;
    this.columnType = config.columnType;
    this.generated = config.generated;
    this.generatedIdentity = config.generatedIdentity;
  }
  static [entityKind] = "Column";
  name;
  keyAsName;
  primary;
  notNull;
  default;
  defaultFn;
  onUpdateFn;
  hasDefault;
  isUnique;
  uniqueName;
  uniqueType;
  dataType;
  columnType;
  enumValues = undefined;
  generated = undefined;
  generatedIdentity = undefined;
  config;
  mapFromDriverValue(value) {
    return value;
  }
  mapToDriverValue(value) {
    return value;
  }
  shouldDisableInsert() {
    return this.config.generated !== undefined && this.config.generated.type !== "byDefault";
  }
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/column-builder.js
class ColumnBuilder {
  static [entityKind] = "ColumnBuilder";
  config;
  constructor(name, dataType, columnType) {
    this.config = {
      name,
      keyAsName: name === "",
      notNull: false,
      default: undefined,
      hasDefault: false,
      primaryKey: false,
      isUnique: false,
      uniqueName: undefined,
      uniqueType: undefined,
      dataType,
      columnType,
      generated: undefined
    };
  }
  $type() {
    return this;
  }
  notNull() {
    this.config.notNull = true;
    return this;
  }
  default(value) {
    this.config.default = value;
    this.config.hasDefault = true;
    return this;
  }
  $defaultFn(fn) {
    this.config.defaultFn = fn;
    this.config.hasDefault = true;
    return this;
  }
  $default = this.$defaultFn;
  $onUpdateFn(fn) {
    this.config.onUpdateFn = fn;
    this.config.hasDefault = true;
    return this;
  }
  $onUpdate = this.$onUpdateFn;
  primaryKey() {
    this.config.primaryKey = true;
    this.config.notNull = true;
    return this;
  }
  setName(name) {
    if (this.config.name !== "")
      return;
    this.config.name = name;
  }
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/tracing-utils.js
function iife(fn, ...args) {
  return fn(...args);
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/pg-core/columns/enum.js
var isPgEnumSym = Symbol.for("drizzle:isPgEnum");
function isPgEnum(obj) {
  return !!obj && typeof obj === "function" && isPgEnumSym in obj && obj[isPgEnumSym] === true;
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/subquery.js
class Subquery {
  static [entityKind] = "Subquery";
  constructor(sql, fields, alias, isWith = false, usedTables = []) {
    this._ = {
      brand: "Subquery",
      sql,
      selectedFields: fields,
      alias,
      isWith,
      usedTables
    };
  }
}

class WithSubquery extends Subquery {
  static [entityKind] = "WithSubquery";
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/version.js
var version = "0.45.2";

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/tracing.js
var otel;
var rawTracer;
var tracer = {
  startActiveSpan(name, fn) {
    if (!otel) {
      return fn();
    }
    if (!rawTracer) {
      rawTracer = otel.trace.getTracer("drizzle-orm", version);
    }
    return iife((otel2, rawTracer2) => rawTracer2.startActiveSpan(name, (span) => {
      try {
        return fn(span);
      } catch (e) {
        span.setStatus({
          code: otel2.SpanStatusCode.ERROR,
          message: e instanceof Error ? e.message : "Unknown error"
        });
        throw e;
      } finally {
        span.end();
      }
    }), otel, rawTracer);
  }
};

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/view-common.js
var ViewBaseConfig = Symbol.for("drizzle:ViewBaseConfig");

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sql/sql.js
function isSQLWrapper(value) {
  return value !== null && value !== undefined && typeof value.getSQL === "function";
}
function mergeQueries(queries) {
  const result = { sql: "", params: [] };
  for (const query of queries) {
    result.sql += query.sql;
    result.params.push(...query.params);
    if (query.typings?.length) {
      if (!result.typings) {
        result.typings = [];
      }
      result.typings.push(...query.typings);
    }
  }
  return result;
}

class StringChunk {
  static [entityKind] = "StringChunk";
  value;
  constructor(value) {
    this.value = Array.isArray(value) ? value : [value];
  }
  getSQL() {
    return new SQL([this]);
  }
}

class SQL {
  constructor(queryChunks) {
    this.queryChunks = queryChunks;
    for (const chunk of queryChunks) {
      if (is(chunk, Table)) {
        const schemaName = chunk[Table.Symbol.Schema];
        this.usedTables.push(schemaName === undefined ? chunk[Table.Symbol.Name] : schemaName + "." + chunk[Table.Symbol.Name]);
      }
    }
  }
  static [entityKind] = "SQL";
  decoder = noopDecoder;
  shouldInlineParams = false;
  usedTables = [];
  append(query) {
    this.queryChunks.push(...query.queryChunks);
    return this;
  }
  toQuery(config) {
    return tracer.startActiveSpan("drizzle.buildSQL", (span) => {
      const query = this.buildQueryFromSourceParams(this.queryChunks, config);
      span?.setAttributes({
        "drizzle.query.text": query.sql,
        "drizzle.query.params": JSON.stringify(query.params)
      });
      return query;
    });
  }
  buildQueryFromSourceParams(chunks, _config) {
    const config = Object.assign({}, _config, {
      inlineParams: _config.inlineParams || this.shouldInlineParams,
      paramStartIndex: _config.paramStartIndex || { value: 0 }
    });
    const {
      casing,
      escapeName,
      escapeParam,
      prepareTyping,
      inlineParams,
      paramStartIndex
    } = config;
    return mergeQueries(chunks.map((chunk) => {
      if (is(chunk, StringChunk)) {
        return { sql: chunk.value.join(""), params: [] };
      }
      if (is(chunk, Name)) {
        return { sql: escapeName(chunk.value), params: [] };
      }
      if (chunk === undefined) {
        return { sql: "", params: [] };
      }
      if (Array.isArray(chunk)) {
        const result = [new StringChunk("(")];
        for (const [i, p] of chunk.entries()) {
          result.push(p);
          if (i < chunk.length - 1) {
            result.push(new StringChunk(", "));
          }
        }
        result.push(new StringChunk(")"));
        return this.buildQueryFromSourceParams(result, config);
      }
      if (is(chunk, SQL)) {
        return this.buildQueryFromSourceParams(chunk.queryChunks, {
          ...config,
          inlineParams: inlineParams || chunk.shouldInlineParams
        });
      }
      if (is(chunk, Table)) {
        const schemaName = chunk[Table.Symbol.Schema];
        const tableName = chunk[Table.Symbol.Name];
        return {
          sql: schemaName === undefined || chunk[IsAlias] ? escapeName(tableName) : escapeName(schemaName) + "." + escapeName(tableName),
          params: []
        };
      }
      if (is(chunk, Column)) {
        const columnName = casing.getColumnCasing(chunk);
        if (_config.invokeSource === "indexes") {
          return { sql: escapeName(columnName), params: [] };
        }
        const schemaName = chunk.table[Table.Symbol.Schema];
        return {
          sql: chunk.table[IsAlias] || schemaName === undefined ? escapeName(chunk.table[Table.Symbol.Name]) + "." + escapeName(columnName) : escapeName(schemaName) + "." + escapeName(chunk.table[Table.Symbol.Name]) + "." + escapeName(columnName),
          params: []
        };
      }
      if (is(chunk, View)) {
        const schemaName = chunk[ViewBaseConfig].schema;
        const viewName = chunk[ViewBaseConfig].name;
        return {
          sql: schemaName === undefined || chunk[ViewBaseConfig].isAlias ? escapeName(viewName) : escapeName(schemaName) + "." + escapeName(viewName),
          params: []
        };
      }
      if (is(chunk, Param)) {
        if (is(chunk.value, Placeholder)) {
          return { sql: escapeParam(paramStartIndex.value++, chunk), params: [chunk], typings: ["none"] };
        }
        const mappedValue = chunk.value === null ? null : chunk.encoder.mapToDriverValue(chunk.value);
        if (is(mappedValue, SQL)) {
          return this.buildQueryFromSourceParams([mappedValue], config);
        }
        if (inlineParams) {
          return { sql: this.mapInlineParam(mappedValue, config), params: [] };
        }
        let typings = ["none"];
        if (prepareTyping) {
          typings = [prepareTyping(chunk.encoder)];
        }
        return { sql: escapeParam(paramStartIndex.value++, mappedValue), params: [mappedValue], typings };
      }
      if (is(chunk, Placeholder)) {
        return { sql: escapeParam(paramStartIndex.value++, chunk), params: [chunk], typings: ["none"] };
      }
      if (is(chunk, SQL.Aliased) && chunk.fieldAlias !== undefined) {
        return { sql: escapeName(chunk.fieldAlias), params: [] };
      }
      if (is(chunk, Subquery)) {
        if (chunk._.isWith) {
          return { sql: escapeName(chunk._.alias), params: [] };
        }
        return this.buildQueryFromSourceParams([
          new StringChunk("("),
          chunk._.sql,
          new StringChunk(") "),
          new Name(chunk._.alias)
        ], config);
      }
      if (isPgEnum(chunk)) {
        if (chunk.schema) {
          return { sql: escapeName(chunk.schema) + "." + escapeName(chunk.enumName), params: [] };
        }
        return { sql: escapeName(chunk.enumName), params: [] };
      }
      if (isSQLWrapper(chunk)) {
        if (chunk.shouldOmitSQLParens?.()) {
          return this.buildQueryFromSourceParams([chunk.getSQL()], config);
        }
        return this.buildQueryFromSourceParams([
          new StringChunk("("),
          chunk.getSQL(),
          new StringChunk(")")
        ], config);
      }
      if (inlineParams) {
        return { sql: this.mapInlineParam(chunk, config), params: [] };
      }
      return { sql: escapeParam(paramStartIndex.value++, chunk), params: [chunk], typings: ["none"] };
    }));
  }
  mapInlineParam(chunk, { escapeString }) {
    if (chunk === null) {
      return "null";
    }
    if (typeof chunk === "number" || typeof chunk === "boolean") {
      return chunk.toString();
    }
    if (typeof chunk === "string") {
      return escapeString(chunk);
    }
    if (typeof chunk === "object") {
      const mappedValueAsString = chunk.toString();
      if (mappedValueAsString === "[object Object]") {
        return escapeString(JSON.stringify(chunk));
      }
      return escapeString(mappedValueAsString);
    }
    throw new Error("Unexpected param value: " + chunk);
  }
  getSQL() {
    return this;
  }
  as(alias) {
    if (alias === undefined) {
      return this;
    }
    return new SQL.Aliased(this, alias);
  }
  mapWith(decoder) {
    this.decoder = typeof decoder === "function" ? { mapFromDriverValue: decoder } : decoder;
    return this;
  }
  inlineParams() {
    this.shouldInlineParams = true;
    return this;
  }
  if(condition) {
    return condition ? this : undefined;
  }
}

class Name {
  constructor(value) {
    this.value = value;
  }
  static [entityKind] = "Name";
  brand;
  getSQL() {
    return new SQL([this]);
  }
}
function isDriverValueEncoder(value) {
  return typeof value === "object" && value !== null && "mapToDriverValue" in value && typeof value.mapToDriverValue === "function";
}
var noopDecoder = {
  mapFromDriverValue: (value) => value
};
var noopEncoder = {
  mapToDriverValue: (value) => value
};
var noopMapper = {
  ...noopDecoder,
  ...noopEncoder
};

class Param {
  constructor(value, encoder = noopEncoder) {
    this.value = value;
    this.encoder = encoder;
  }
  static [entityKind] = "Param";
  brand;
  getSQL() {
    return new SQL([this]);
  }
}
function sql(strings, ...params) {
  const queryChunks = [];
  if (params.length > 0 || strings.length > 0 && strings[0] !== "") {
    queryChunks.push(new StringChunk(strings[0]));
  }
  for (const [paramIndex, param2] of params.entries()) {
    queryChunks.push(param2, new StringChunk(strings[paramIndex + 1]));
  }
  return new SQL(queryChunks);
}
((sql2) => {
  function empty() {
    return new SQL([]);
  }
  sql2.empty = empty;
  function fromList(list) {
    return new SQL(list);
  }
  sql2.fromList = fromList;
  function raw(str) {
    return new SQL([new StringChunk(str)]);
  }
  sql2.raw = raw;
  function join(chunks, separator) {
    const result = [];
    for (const [i, chunk] of chunks.entries()) {
      if (i > 0 && separator !== undefined) {
        result.push(separator);
      }
      result.push(chunk);
    }
    return new SQL(result);
  }
  sql2.join = join;
  function identifier(value) {
    return new Name(value);
  }
  sql2.identifier = identifier;
  function placeholder2(name2) {
    return new Placeholder(name2);
  }
  sql2.placeholder = placeholder2;
  function param2(value, encoder) {
    return new Param(value, encoder);
  }
  sql2.param = param2;
})(sql || (sql = {}));
((SQL2) => {

  class Aliased {
    constructor(sql2, fieldAlias) {
      this.sql = sql2;
      this.fieldAlias = fieldAlias;
    }
    static [entityKind] = "SQL.Aliased";
    isSelectionField = false;
    getSQL() {
      return this.sql;
    }
    clone() {
      return new Aliased(this.sql, this.fieldAlias);
    }
  }
  SQL2.Aliased = Aliased;
})(SQL || (SQL = {}));

class Placeholder {
  constructor(name2) {
    this.name = name2;
  }
  static [entityKind] = "Placeholder";
  getSQL() {
    return new SQL([this]);
  }
}
function fillPlaceholders(params, values) {
  return params.map((p) => {
    if (is(p, Placeholder)) {
      if (!(p.name in values)) {
        throw new Error(`No value for placeholder "${p.name}" was provided`);
      }
      return values[p.name];
    }
    if (is(p, Param) && is(p.value, Placeholder)) {
      if (!(p.value.name in values)) {
        throw new Error(`No value for placeholder "${p.value.name}" was provided`);
      }
      return p.encoder.mapToDriverValue(values[p.value.name]);
    }
    return p;
  });
}
var IsDrizzleView = Symbol.for("drizzle:IsDrizzleView");

class View {
  static [entityKind] = "View";
  [ViewBaseConfig];
  [IsDrizzleView] = true;
  constructor({ name: name2, schema, selectedFields, query }) {
    this[ViewBaseConfig] = {
      name: name2,
      originalName: name2,
      schema,
      selectedFields,
      query,
      isExisting: !query,
      isAlias: false
    };
  }
  getSQL() {
    return new SQL([this]);
  }
}
Column.prototype.getSQL = function() {
  return new SQL([this]);
};
Table.prototype.getSQL = function() {
  return new SQL([this]);
};
Subquery.prototype.getSQL = function() {
  return new SQL([this]);
};

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/utils.js
function mapResultRow(columns, row, joinsNotNullableMap) {
  const nullifyMap = {};
  const result = columns.reduce((result2, { path, field }, columnIndex) => {
    let decoder;
    if (is(field, Column)) {
      decoder = field;
    } else if (is(field, SQL)) {
      decoder = field.decoder;
    } else if (is(field, Subquery)) {
      decoder = field._.sql.decoder;
    } else {
      decoder = field.sql.decoder;
    }
    let node = result2;
    for (const [pathChunkIndex, pathChunk] of path.entries()) {
      if (pathChunkIndex < path.length - 1) {
        if (!(pathChunk in node)) {
          node[pathChunk] = {};
        }
        node = node[pathChunk];
      } else {
        const rawValue = row[columnIndex];
        const value = node[pathChunk] = rawValue === null ? null : decoder.mapFromDriverValue(rawValue);
        if (joinsNotNullableMap && is(field, Column) && path.length === 2) {
          const objectName = path[0];
          if (!(objectName in nullifyMap)) {
            nullifyMap[objectName] = value === null ? getTableName(field.table) : false;
          } else if (typeof nullifyMap[objectName] === "string" && nullifyMap[objectName] !== getTableName(field.table)) {
            nullifyMap[objectName] = false;
          }
        }
      }
    }
    return result2;
  }, {});
  if (joinsNotNullableMap && Object.keys(nullifyMap).length > 0) {
    for (const [objectName, tableName] of Object.entries(nullifyMap)) {
      if (typeof tableName === "string" && !joinsNotNullableMap[tableName]) {
        result[objectName] = null;
      }
    }
  }
  return result;
}
function orderSelectedFields(fields, pathPrefix) {
  return Object.entries(fields).reduce((result, [name, field]) => {
    if (typeof name !== "string") {
      return result;
    }
    const newPath = pathPrefix ? [...pathPrefix, name] : [name];
    if (is(field, Column) || is(field, SQL) || is(field, SQL.Aliased) || is(field, Subquery)) {
      result.push({ path: newPath, field });
    } else if (is(field, Table)) {
      result.push(...orderSelectedFields(field[Table.Symbol.Columns], newPath));
    } else {
      result.push(...orderSelectedFields(field, newPath));
    }
    return result;
  }, []);
}
function haveSameKeys(left, right) {
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) {
    return false;
  }
  for (const [index, key] of leftKeys.entries()) {
    if (key !== rightKeys[index]) {
      return false;
    }
  }
  return true;
}
function mapUpdateSet(table, values) {
  const entries = Object.entries(values).filter(([, value]) => value !== undefined).map(([key, value]) => {
    if (is(value, SQL) || is(value, Column)) {
      return [key, value];
    } else {
      return [key, new Param(value, table[Table.Symbol.Columns][key])];
    }
  });
  if (entries.length === 0) {
    throw new Error("No values to set");
  }
  return Object.fromEntries(entries);
}
function applyMixins(baseClass, extendedClasses) {
  for (const extendedClass of extendedClasses) {
    for (const name of Object.getOwnPropertyNames(extendedClass.prototype)) {
      if (name === "constructor")
        continue;
      Object.defineProperty(baseClass.prototype, name, Object.getOwnPropertyDescriptor(extendedClass.prototype, name) || /* @__PURE__ */ Object.create(null));
    }
  }
}
function getTableColumns(table) {
  return table[Table.Symbol.Columns];
}
function getTableLikeName(table) {
  return is(table, Subquery) ? table._.alias : is(table, View) ? table[ViewBaseConfig].name : is(table, SQL) ? undefined : table[Table.Symbol.IsAlias] ? table[Table.Symbol.Name] : table[Table.Symbol.BaseName];
}
function getColumnNameAndConfig(a, b) {
  return {
    name: typeof a === "string" && a.length > 0 ? a : "",
    config: typeof a === "object" ? a : b
  };
}
function isConfig(data) {
  if (typeof data !== "object" || data === null)
    return false;
  if (data.constructor.name !== "Object")
    return false;
  if ("logger" in data) {
    const type = typeof data["logger"];
    if (type !== "boolean" && (type !== "object" || typeof data["logger"]["logQuery"] !== "function") && type !== "undefined")
      return false;
    return true;
  }
  if ("schema" in data) {
    const type = typeof data["schema"];
    if (type !== "object" && type !== "undefined")
      return false;
    return true;
  }
  if ("casing" in data) {
    const type = typeof data["casing"];
    if (type !== "string" && type !== "undefined")
      return false;
    return true;
  }
  if ("mode" in data) {
    if (data["mode"] !== "default" || data["mode"] !== "planetscale" || data["mode"] !== undefined)
      return false;
    return true;
  }
  if ("connection" in data) {
    const type = typeof data["connection"];
    if (type !== "string" && type !== "object" && type !== "undefined")
      return false;
    return true;
  }
  if ("client" in data) {
    const type = typeof data["client"];
    if (type !== "object" && type !== "function" && type !== "undefined")
      return false;
    return true;
  }
  if (Object.keys(data).length === 0)
    return true;
  return false;
}
var textDecoder = typeof TextDecoder === "undefined" ? null : new TextDecoder;

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/pg-core/table.js
var InlineForeignKeys = Symbol.for("drizzle:PgInlineForeignKeys");
var EnableRLS = Symbol.for("drizzle:EnableRLS");

class PgTable extends Table {
  static [entityKind] = "PgTable";
  static Symbol = Object.assign({}, Table.Symbol, {
    InlineForeignKeys,
    EnableRLS
  });
  [InlineForeignKeys] = [];
  [EnableRLS] = false;
  [Table.Symbol.ExtraConfigBuilder] = undefined;
  [Table.Symbol.ExtraConfigColumns] = {};
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/pg-core/primary-keys.js
class PrimaryKeyBuilder {
  static [entityKind] = "PgPrimaryKeyBuilder";
  columns;
  name;
  constructor(columns, name) {
    this.columns = columns;
    this.name = name;
  }
  build(table) {
    return new PrimaryKey(table, this.columns, this.name);
  }
}

class PrimaryKey {
  constructor(table, columns, name) {
    this.table = table;
    this.columns = columns;
    this.name = name;
  }
  static [entityKind] = "PgPrimaryKey";
  columns;
  name;
  getName() {
    return this.name ?? `${this.table[PgTable.Symbol.Name]}_${this.columns.map((column) => column.name).join("_")}_pk`;
  }
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sql/expressions/conditions.js
function bindIfParam(value, column) {
  if (isDriverValueEncoder(column) && !isSQLWrapper(value) && !is(value, Param) && !is(value, Placeholder) && !is(value, Column) && !is(value, Table) && !is(value, View)) {
    return new Param(value, column);
  }
  return value;
}
var eq = (left, right) => {
  return sql`${left} = ${bindIfParam(right, left)}`;
};
var ne = (left, right) => {
  return sql`${left} <> ${bindIfParam(right, left)}`;
};
function and(...unfilteredConditions) {
  const conditions = unfilteredConditions.filter((c) => c !== undefined);
  if (conditions.length === 0) {
    return;
  }
  if (conditions.length === 1) {
    return new SQL(conditions);
  }
  return new SQL([
    new StringChunk("("),
    sql.join(conditions, new StringChunk(" and ")),
    new StringChunk(")")
  ]);
}
function or(...unfilteredConditions) {
  const conditions = unfilteredConditions.filter((c) => c !== undefined);
  if (conditions.length === 0) {
    return;
  }
  if (conditions.length === 1) {
    return new SQL(conditions);
  }
  return new SQL([
    new StringChunk("("),
    sql.join(conditions, new StringChunk(" or ")),
    new StringChunk(")")
  ]);
}
function not(condition) {
  return sql`not ${condition}`;
}
var gt = (left, right) => {
  return sql`${left} > ${bindIfParam(right, left)}`;
};
var gte = (left, right) => {
  return sql`${left} >= ${bindIfParam(right, left)}`;
};
var lt = (left, right) => {
  return sql`${left} < ${bindIfParam(right, left)}`;
};
var lte = (left, right) => {
  return sql`${left} <= ${bindIfParam(right, left)}`;
};
function inArray(column, values) {
  if (Array.isArray(values)) {
    if (values.length === 0) {
      return sql`false`;
    }
    return sql`${column} in ${values.map((v) => bindIfParam(v, column))}`;
  }
  return sql`${column} in ${bindIfParam(values, column)}`;
}
function notInArray(column, values) {
  if (Array.isArray(values)) {
    if (values.length === 0) {
      return sql`true`;
    }
    return sql`${column} not in ${values.map((v) => bindIfParam(v, column))}`;
  }
  return sql`${column} not in ${bindIfParam(values, column)}`;
}
function isNull(value) {
  return sql`${value} is null`;
}
function isNotNull(value) {
  return sql`${value} is not null`;
}
function exists(subquery) {
  return sql`exists ${subquery}`;
}
function notExists(subquery) {
  return sql`not exists ${subquery}`;
}
function between(column, min, max) {
  return sql`${column} between ${bindIfParam(min, column)} and ${bindIfParam(max, column)}`;
}
function notBetween(column, min, max) {
  return sql`${column} not between ${bindIfParam(min, column)} and ${bindIfParam(max, column)}`;
}
function like(column, value) {
  return sql`${column} like ${value}`;
}
function notLike(column, value) {
  return sql`${column} not like ${value}`;
}
function ilike(column, value) {
  return sql`${column} ilike ${value}`;
}
function notIlike(column, value) {
  return sql`${column} not ilike ${value}`;
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sql/expressions/select.js
function asc(column) {
  return sql`${column} asc`;
}
function desc(column) {
  return sql`${column} desc`;
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/relations.js
class Relation {
  constructor(sourceTable, referencedTable, relationName) {
    this.sourceTable = sourceTable;
    this.referencedTable = referencedTable;
    this.relationName = relationName;
    this.referencedTableName = referencedTable[Table.Symbol.Name];
  }
  static [entityKind] = "Relation";
  referencedTableName;
  fieldName;
}

class Relations {
  constructor(table, config) {
    this.table = table;
    this.config = config;
  }
  static [entityKind] = "Relations";
}

class One extends Relation {
  constructor(sourceTable, referencedTable, config, isNullable) {
    super(sourceTable, referencedTable, config?.relationName);
    this.config = config;
    this.isNullable = isNullable;
  }
  static [entityKind] = "One";
  withFieldName(fieldName) {
    const relation = new One(this.sourceTable, this.referencedTable, this.config, this.isNullable);
    relation.fieldName = fieldName;
    return relation;
  }
}

class Many extends Relation {
  constructor(sourceTable, referencedTable, config) {
    super(sourceTable, referencedTable, config?.relationName);
    this.config = config;
  }
  static [entityKind] = "Many";
  withFieldName(fieldName) {
    const relation = new Many(this.sourceTable, this.referencedTable, this.config);
    relation.fieldName = fieldName;
    return relation;
  }
}
function getOperators() {
  return {
    and,
    between,
    eq,
    exists,
    gt,
    gte,
    ilike,
    inArray,
    isNull,
    isNotNull,
    like,
    lt,
    lte,
    ne,
    not,
    notBetween,
    notExists,
    notLike,
    notIlike,
    notInArray,
    or,
    sql
  };
}
function getOrderByOperators() {
  return {
    sql,
    asc,
    desc
  };
}
function extractTablesRelationalConfig(schema, configHelpers) {
  if (Object.keys(schema).length === 1 && "default" in schema && !is(schema["default"], Table)) {
    schema = schema["default"];
  }
  const tableNamesMap = {};
  const relationsBuffer = {};
  const tablesConfig = {};
  for (const [key, value] of Object.entries(schema)) {
    if (is(value, Table)) {
      const dbName = getTableUniqueName(value);
      const bufferedRelations = relationsBuffer[dbName];
      tableNamesMap[dbName] = key;
      tablesConfig[key] = {
        tsName: key,
        dbName: value[Table.Symbol.Name],
        schema: value[Table.Symbol.Schema],
        columns: value[Table.Symbol.Columns],
        relations: bufferedRelations?.relations ?? {},
        primaryKey: bufferedRelations?.primaryKey ?? []
      };
      for (const column of Object.values(value[Table.Symbol.Columns])) {
        if (column.primary) {
          tablesConfig[key].primaryKey.push(column);
        }
      }
      const extraConfig = value[Table.Symbol.ExtraConfigBuilder]?.(value[Table.Symbol.ExtraConfigColumns]);
      if (extraConfig) {
        for (const configEntry of Object.values(extraConfig)) {
          if (is(configEntry, PrimaryKeyBuilder)) {
            tablesConfig[key].primaryKey.push(...configEntry.columns);
          }
        }
      }
    } else if (is(value, Relations)) {
      const dbName = getTableUniqueName(value.table);
      const tableName = tableNamesMap[dbName];
      const relations2 = value.config(configHelpers(value.table));
      let primaryKey;
      for (const [relationName, relation] of Object.entries(relations2)) {
        if (tableName) {
          const tableConfig = tablesConfig[tableName];
          tableConfig.relations[relationName] = relation;
          if (primaryKey) {
            tableConfig.primaryKey.push(...primaryKey);
          }
        } else {
          if (!(dbName in relationsBuffer)) {
            relationsBuffer[dbName] = {
              relations: {},
              primaryKey
            };
          }
          relationsBuffer[dbName].relations[relationName] = relation;
        }
      }
    }
  }
  return { tables: tablesConfig, tableNamesMap };
}
function createOne(sourceTable) {
  return function one(table, config) {
    return new One(sourceTable, table, config, config?.fields.reduce((res, f) => res && f.notNull, true) ?? false);
  };
}
function createMany(sourceTable) {
  return function many(referencedTable, config) {
    return new Many(sourceTable, referencedTable, config);
  };
}
function normalizeRelation(schema, tableNamesMap, relation) {
  if (is(relation, One) && relation.config) {
    return {
      fields: relation.config.fields,
      references: relation.config.references
    };
  }
  const referencedTableTsName = tableNamesMap[getTableUniqueName(relation.referencedTable)];
  if (!referencedTableTsName) {
    throw new Error(`Table "${relation.referencedTable[Table.Symbol.Name]}" not found in schema`);
  }
  const referencedTableConfig = schema[referencedTableTsName];
  if (!referencedTableConfig) {
    throw new Error(`Table "${referencedTableTsName}" not found in schema`);
  }
  const sourceTable = relation.sourceTable;
  const sourceTableTsName = tableNamesMap[getTableUniqueName(sourceTable)];
  if (!sourceTableTsName) {
    throw new Error(`Table "${sourceTable[Table.Symbol.Name]}" not found in schema`);
  }
  const reverseRelations = [];
  for (const referencedTableRelation of Object.values(referencedTableConfig.relations)) {
    if (relation.relationName && relation !== referencedTableRelation && referencedTableRelation.relationName === relation.relationName || !relation.relationName && referencedTableRelation.referencedTable === relation.sourceTable) {
      reverseRelations.push(referencedTableRelation);
    }
  }
  if (reverseRelations.length > 1) {
    throw relation.relationName ? new Error(`There are multiple relations with name "${relation.relationName}" in table "${referencedTableTsName}"`) : new Error(`There are multiple relations between "${referencedTableTsName}" and "${relation.sourceTable[Table.Symbol.Name]}". Please specify relation name`);
  }
  if (reverseRelations[0] && is(reverseRelations[0], One) && reverseRelations[0].config) {
    return {
      fields: reverseRelations[0].config.references,
      references: reverseRelations[0].config.fields
    };
  }
  throw new Error(`There is not enough information to infer relation "${sourceTableTsName}.${relation.fieldName}"`);
}
function createTableRelationsHelpers(sourceTable) {
  return {
    one: createOne(sourceTable),
    many: createMany(sourceTable)
  };
}
function mapRelationalRow(tablesConfig, tableConfig, row, buildQueryResultSelection, mapColumnValue = (value) => value) {
  const result = {};
  for (const [
    selectionItemIndex,
    selectionItem
  ] of buildQueryResultSelection.entries()) {
    if (selectionItem.isJson) {
      const relation = tableConfig.relations[selectionItem.tsKey];
      const rawSubRows = row[selectionItemIndex];
      const subRows = typeof rawSubRows === "string" ? JSON.parse(rawSubRows) : rawSubRows;
      result[selectionItem.tsKey] = is(relation, One) ? subRows && mapRelationalRow(tablesConfig, tablesConfig[selectionItem.relationTableTsKey], subRows, selectionItem.selection, mapColumnValue) : subRows.map((subRow) => mapRelationalRow(tablesConfig, tablesConfig[selectionItem.relationTableTsKey], subRow, selectionItem.selection, mapColumnValue));
    } else {
      const value = mapColumnValue(row[selectionItemIndex]);
      const field = selectionItem.field;
      let decoder;
      if (is(field, Column)) {
        decoder = field;
      } else if (is(field, SQL)) {
        decoder = field.decoder;
      } else {
        decoder = field.sql.decoder;
      }
      result[selectionItem.tsKey] = value === null ? null : decoder.mapFromDriverValue(value);
    }
  }
  return result;
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/alias.js
class ColumnAliasProxyHandler {
  constructor(table) {
    this.table = table;
  }
  static [entityKind] = "ColumnAliasProxyHandler";
  get(columnObj, prop) {
    if (prop === "table") {
      return this.table;
    }
    return columnObj[prop];
  }
}

class TableAliasProxyHandler {
  constructor(alias, replaceOriginalName) {
    this.alias = alias;
    this.replaceOriginalName = replaceOriginalName;
  }
  static [entityKind] = "TableAliasProxyHandler";
  get(target, prop) {
    if (prop === Table.Symbol.IsAlias) {
      return true;
    }
    if (prop === Table.Symbol.Name) {
      return this.alias;
    }
    if (this.replaceOriginalName && prop === Table.Symbol.OriginalName) {
      return this.alias;
    }
    if (prop === ViewBaseConfig) {
      return {
        ...target[ViewBaseConfig],
        name: this.alias,
        isAlias: true
      };
    }
    if (prop === Table.Symbol.Columns) {
      const columns = target[Table.Symbol.Columns];
      if (!columns) {
        return columns;
      }
      const proxiedColumns = {};
      Object.keys(columns).map((key) => {
        proxiedColumns[key] = new Proxy(columns[key], new ColumnAliasProxyHandler(new Proxy(target, this)));
      });
      return proxiedColumns;
    }
    const value = target[prop];
    if (is(value, Column)) {
      return new Proxy(value, new ColumnAliasProxyHandler(new Proxy(target, this)));
    }
    return value;
  }
}
function aliasedTable(table, tableAlias) {
  return new Proxy(table, new TableAliasProxyHandler(tableAlias, false));
}
function aliasedTableColumn(column, tableAlias) {
  return new Proxy(column, new ColumnAliasProxyHandler(new Proxy(column.table, new TableAliasProxyHandler(tableAlias, false))));
}
function mapColumnsInAliasedSQLToAlias(query, alias) {
  return new SQL.Aliased(mapColumnsInSQLToAlias(query.sql, alias), query.fieldAlias);
}
function mapColumnsInSQLToAlias(query, alias) {
  return sql.join(query.queryChunks.map((c) => {
    if (is(c, Column)) {
      return aliasedTableColumn(c, alias);
    }
    if (is(c, SQL)) {
      return mapColumnsInSQLToAlias(c, alias);
    }
    if (is(c, SQL.Aliased)) {
      return mapColumnsInAliasedSQLToAlias(c, alias);
    }
    return c;
  }));
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/selection-proxy.js
class SelectionProxyHandler {
  static [entityKind] = "SelectionProxyHandler";
  config;
  constructor(config) {
    this.config = { ...config };
  }
  get(subquery, prop) {
    if (prop === "_") {
      return {
        ...subquery["_"],
        selectedFields: new Proxy(subquery._.selectedFields, this)
      };
    }
    if (prop === ViewBaseConfig) {
      return {
        ...subquery[ViewBaseConfig],
        selectedFields: new Proxy(subquery[ViewBaseConfig].selectedFields, this)
      };
    }
    if (typeof prop === "symbol") {
      return subquery[prop];
    }
    const columns = is(subquery, Subquery) ? subquery._.selectedFields : is(subquery, View) ? subquery[ViewBaseConfig].selectedFields : subquery;
    const value = columns[prop];
    if (is(value, SQL.Aliased)) {
      if (this.config.sqlAliasedBehavior === "sql" && !value.isSelectionField) {
        return value.sql;
      }
      const newValue = value.clone();
      newValue.isSelectionField = true;
      return newValue;
    }
    if (is(value, SQL)) {
      if (this.config.sqlBehavior === "sql") {
        return value;
      }
      throw new Error(`You tried to reference "${prop}" field from a subquery, which is a raw SQL field, but it doesn't have an alias declared. Please add an alias to the field using ".as('alias')" method.`);
    }
    if (is(value, Column)) {
      if (this.config.alias) {
        return new Proxy(value, new ColumnAliasProxyHandler(new Proxy(value.table, new TableAliasProxyHandler(this.config.alias, this.config.replaceOriginalName ?? false))));
      }
      return value;
    }
    if (typeof value !== "object" || value === null) {
      return value;
    }
    return new Proxy(value, new SelectionProxyHandler(this.config));
  }
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/query-promise.js
class QueryPromise {
  static [entityKind] = "QueryPromise";
  [Symbol.toStringTag] = "QueryPromise";
  catch(onRejected) {
    return this.then(undefined, onRejected);
  }
  finally(onFinally) {
    return this.then((value) => {
      onFinally?.();
      return value;
    }, (reason) => {
      onFinally?.();
      throw reason;
    });
  }
  then(onFulfilled, onRejected) {
    return this.execute().then(onFulfilled, onRejected);
  }
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sqlite-core/foreign-keys.js
class ForeignKeyBuilder {
  static [entityKind] = "SQLiteForeignKeyBuilder";
  reference;
  _onUpdate;
  _onDelete;
  constructor(config, actions) {
    this.reference = () => {
      const { name, columns, foreignColumns } = config();
      return { name, columns, foreignTable: foreignColumns[0].table, foreignColumns };
    };
    if (actions) {
      this._onUpdate = actions.onUpdate;
      this._onDelete = actions.onDelete;
    }
  }
  onUpdate(action) {
    this._onUpdate = action;
    return this;
  }
  onDelete(action) {
    this._onDelete = action;
    return this;
  }
  build(table) {
    return new ForeignKey(table, this);
  }
}

class ForeignKey {
  constructor(table, builder) {
    this.table = table;
    this.reference = builder.reference;
    this.onUpdate = builder._onUpdate;
    this.onDelete = builder._onDelete;
  }
  static [entityKind] = "SQLiteForeignKey";
  reference;
  onUpdate;
  onDelete;
  getName() {
    const { name, columns, foreignColumns } = this.reference();
    const columnNames = columns.map((column) => column.name);
    const foreignColumnNames = foreignColumns.map((column) => column.name);
    const chunks = [
      this.table[TableName],
      ...columnNames,
      foreignColumns[0].table[TableName],
      ...foreignColumnNames
    ];
    return name ?? `${chunks.join("_")}_fk`;
  }
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sqlite-core/unique-constraint.js
function uniqueKeyName(table, columns) {
  return `${table[TableName]}_${columns.join("_")}_unique`;
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sqlite-core/columns/common.js
class SQLiteColumnBuilder extends ColumnBuilder {
  static [entityKind] = "SQLiteColumnBuilder";
  foreignKeyConfigs = [];
  references(ref, actions = {}) {
    this.foreignKeyConfigs.push({ ref, actions });
    return this;
  }
  unique(name) {
    this.config.isUnique = true;
    this.config.uniqueName = name;
    return this;
  }
  generatedAlwaysAs(as, config) {
    this.config.generated = {
      as,
      type: "always",
      mode: config?.mode ?? "virtual"
    };
    return this;
  }
  buildForeignKeys(column, table) {
    return this.foreignKeyConfigs.map(({ ref, actions }) => {
      return ((ref2, actions2) => {
        const builder = new ForeignKeyBuilder(() => {
          const foreignColumn = ref2();
          return { columns: [column], foreignColumns: [foreignColumn] };
        });
        if (actions2.onUpdate) {
          builder.onUpdate(actions2.onUpdate);
        }
        if (actions2.onDelete) {
          builder.onDelete(actions2.onDelete);
        }
        return builder.build(table);
      })(ref, actions);
    });
  }
}

class SQLiteColumn extends Column {
  constructor(table, config) {
    if (!config.uniqueName) {
      config.uniqueName = uniqueKeyName(table, [config.name]);
    }
    super(table, config);
    this.table = table;
  }
  static [entityKind] = "SQLiteColumn";
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sqlite-core/columns/blob.js
class SQLiteBigIntBuilder extends SQLiteColumnBuilder {
  static [entityKind] = "SQLiteBigIntBuilder";
  constructor(name) {
    super(name, "bigint", "SQLiteBigInt");
  }
  build(table) {
    return new SQLiteBigInt(table, this.config);
  }
}

class SQLiteBigInt extends SQLiteColumn {
  static [entityKind] = "SQLiteBigInt";
  getSQLType() {
    return "blob";
  }
  mapFromDriverValue(value) {
    if (typeof Buffer !== "undefined" && Buffer.from) {
      const buf = Buffer.isBuffer(value) ? value : value instanceof ArrayBuffer ? Buffer.from(value) : value.buffer ? Buffer.from(value.buffer, value.byteOffset, value.byteLength) : Buffer.from(value);
      return BigInt(buf.toString("utf8"));
    }
    return BigInt(textDecoder.decode(value));
  }
  mapToDriverValue(value) {
    return Buffer.from(value.toString());
  }
}

class SQLiteBlobJsonBuilder extends SQLiteColumnBuilder {
  static [entityKind] = "SQLiteBlobJsonBuilder";
  constructor(name) {
    super(name, "json", "SQLiteBlobJson");
  }
  build(table) {
    return new SQLiteBlobJson(table, this.config);
  }
}

class SQLiteBlobJson extends SQLiteColumn {
  static [entityKind] = "SQLiteBlobJson";
  getSQLType() {
    return "blob";
  }
  mapFromDriverValue(value) {
    if (typeof Buffer !== "undefined" && Buffer.from) {
      const buf = Buffer.isBuffer(value) ? value : value instanceof ArrayBuffer ? Buffer.from(value) : value.buffer ? Buffer.from(value.buffer, value.byteOffset, value.byteLength) : Buffer.from(value);
      return JSON.parse(buf.toString("utf8"));
    }
    return JSON.parse(textDecoder.decode(value));
  }
  mapToDriverValue(value) {
    return Buffer.from(JSON.stringify(value));
  }
}

class SQLiteBlobBufferBuilder extends SQLiteColumnBuilder {
  static [entityKind] = "SQLiteBlobBufferBuilder";
  constructor(name) {
    super(name, "buffer", "SQLiteBlobBuffer");
  }
  build(table) {
    return new SQLiteBlobBuffer(table, this.config);
  }
}

class SQLiteBlobBuffer extends SQLiteColumn {
  static [entityKind] = "SQLiteBlobBuffer";
  mapFromDriverValue(value) {
    if (Buffer.isBuffer(value)) {
      return value;
    }
    return Buffer.from(value);
  }
  getSQLType() {
    return "blob";
  }
}
function blob(a, b) {
  const { name, config } = getColumnNameAndConfig(a, b);
  if (config?.mode === "json") {
    return new SQLiteBlobJsonBuilder(name);
  }
  if (config?.mode === "bigint") {
    return new SQLiteBigIntBuilder(name);
  }
  return new SQLiteBlobBufferBuilder(name);
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sqlite-core/columns/custom.js
class SQLiteCustomColumnBuilder extends SQLiteColumnBuilder {
  static [entityKind] = "SQLiteCustomColumnBuilder";
  constructor(name, fieldConfig, customTypeParams) {
    super(name, "custom", "SQLiteCustomColumn");
    this.config.fieldConfig = fieldConfig;
    this.config.customTypeParams = customTypeParams;
  }
  build(table) {
    return new SQLiteCustomColumn(table, this.config);
  }
}

class SQLiteCustomColumn extends SQLiteColumn {
  static [entityKind] = "SQLiteCustomColumn";
  sqlName;
  mapTo;
  mapFrom;
  constructor(table, config) {
    super(table, config);
    this.sqlName = config.customTypeParams.dataType(config.fieldConfig);
    this.mapTo = config.customTypeParams.toDriver;
    this.mapFrom = config.customTypeParams.fromDriver;
  }
  getSQLType() {
    return this.sqlName;
  }
  mapFromDriverValue(value) {
    return typeof this.mapFrom === "function" ? this.mapFrom(value) : value;
  }
  mapToDriverValue(value) {
    return typeof this.mapTo === "function" ? this.mapTo(value) : value;
  }
}
function customType(customTypeParams) {
  return (a, b) => {
    const { name, config } = getColumnNameAndConfig(a, b);
    return new SQLiteCustomColumnBuilder(name, config, customTypeParams);
  };
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sqlite-core/columns/integer.js
class SQLiteBaseIntegerBuilder extends SQLiteColumnBuilder {
  static [entityKind] = "SQLiteBaseIntegerBuilder";
  constructor(name, dataType, columnType) {
    super(name, dataType, columnType);
    this.config.autoIncrement = false;
  }
  primaryKey(config) {
    if (config?.autoIncrement) {
      this.config.autoIncrement = true;
    }
    this.config.hasDefault = true;
    return super.primaryKey();
  }
}

class SQLiteBaseInteger extends SQLiteColumn {
  static [entityKind] = "SQLiteBaseInteger";
  autoIncrement = this.config.autoIncrement;
  getSQLType() {
    return "integer";
  }
}

class SQLiteIntegerBuilder extends SQLiteBaseIntegerBuilder {
  static [entityKind] = "SQLiteIntegerBuilder";
  constructor(name) {
    super(name, "number", "SQLiteInteger");
  }
  build(table) {
    return new SQLiteInteger(table, this.config);
  }
}

class SQLiteInteger extends SQLiteBaseInteger {
  static [entityKind] = "SQLiteInteger";
}

class SQLiteTimestampBuilder extends SQLiteBaseIntegerBuilder {
  static [entityKind] = "SQLiteTimestampBuilder";
  constructor(name, mode) {
    super(name, "date", "SQLiteTimestamp");
    this.config.mode = mode;
  }
  defaultNow() {
    return this.default(sql`(cast((julianday('now') - 2440587.5)*86400000 as integer))`);
  }
  build(table) {
    return new SQLiteTimestamp(table, this.config);
  }
}

class SQLiteTimestamp extends SQLiteBaseInteger {
  static [entityKind] = "SQLiteTimestamp";
  mode = this.config.mode;
  mapFromDriverValue(value) {
    if (this.config.mode === "timestamp") {
      return new Date(value * 1000);
    }
    return new Date(value);
  }
  mapToDriverValue(value) {
    const unix = value.getTime();
    if (this.config.mode === "timestamp") {
      return Math.floor(unix / 1000);
    }
    return unix;
  }
}

class SQLiteBooleanBuilder extends SQLiteBaseIntegerBuilder {
  static [entityKind] = "SQLiteBooleanBuilder";
  constructor(name, mode) {
    super(name, "boolean", "SQLiteBoolean");
    this.config.mode = mode;
  }
  build(table) {
    return new SQLiteBoolean(table, this.config);
  }
}

class SQLiteBoolean extends SQLiteBaseInteger {
  static [entityKind] = "SQLiteBoolean";
  mode = this.config.mode;
  mapFromDriverValue(value) {
    return Number(value) === 1;
  }
  mapToDriverValue(value) {
    return value ? 1 : 0;
  }
}
function integer(a, b) {
  const { name, config } = getColumnNameAndConfig(a, b);
  if (config?.mode === "timestamp" || config?.mode === "timestamp_ms") {
    return new SQLiteTimestampBuilder(name, config.mode);
  }
  if (config?.mode === "boolean") {
    return new SQLiteBooleanBuilder(name, config.mode);
  }
  return new SQLiteIntegerBuilder(name);
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sqlite-core/columns/numeric.js
class SQLiteNumericBuilder extends SQLiteColumnBuilder {
  static [entityKind] = "SQLiteNumericBuilder";
  constructor(name) {
    super(name, "string", "SQLiteNumeric");
  }
  build(table) {
    return new SQLiteNumeric(table, this.config);
  }
}

class SQLiteNumeric extends SQLiteColumn {
  static [entityKind] = "SQLiteNumeric";
  mapFromDriverValue(value) {
    if (typeof value === "string")
      return value;
    return String(value);
  }
  getSQLType() {
    return "numeric";
  }
}

class SQLiteNumericNumberBuilder extends SQLiteColumnBuilder {
  static [entityKind] = "SQLiteNumericNumberBuilder";
  constructor(name) {
    super(name, "number", "SQLiteNumericNumber");
  }
  build(table) {
    return new SQLiteNumericNumber(table, this.config);
  }
}

class SQLiteNumericNumber extends SQLiteColumn {
  static [entityKind] = "SQLiteNumericNumber";
  mapFromDriverValue(value) {
    if (typeof value === "number")
      return value;
    return Number(value);
  }
  mapToDriverValue = String;
  getSQLType() {
    return "numeric";
  }
}

class SQLiteNumericBigIntBuilder extends SQLiteColumnBuilder {
  static [entityKind] = "SQLiteNumericBigIntBuilder";
  constructor(name) {
    super(name, "bigint", "SQLiteNumericBigInt");
  }
  build(table) {
    return new SQLiteNumericBigInt(table, this.config);
  }
}

class SQLiteNumericBigInt extends SQLiteColumn {
  static [entityKind] = "SQLiteNumericBigInt";
  mapFromDriverValue = BigInt;
  mapToDriverValue = String;
  getSQLType() {
    return "numeric";
  }
}
function numeric(a, b) {
  const { name, config } = getColumnNameAndConfig(a, b);
  const mode = config?.mode;
  return mode === "number" ? new SQLiteNumericNumberBuilder(name) : mode === "bigint" ? new SQLiteNumericBigIntBuilder(name) : new SQLiteNumericBuilder(name);
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sqlite-core/columns/real.js
class SQLiteRealBuilder extends SQLiteColumnBuilder {
  static [entityKind] = "SQLiteRealBuilder";
  constructor(name) {
    super(name, "number", "SQLiteReal");
  }
  build(table) {
    return new SQLiteReal(table, this.config);
  }
}

class SQLiteReal extends SQLiteColumn {
  static [entityKind] = "SQLiteReal";
  getSQLType() {
    return "real";
  }
}
function real(name) {
  return new SQLiteRealBuilder(name ?? "");
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sqlite-core/columns/text.js
class SQLiteTextBuilder extends SQLiteColumnBuilder {
  static [entityKind] = "SQLiteTextBuilder";
  constructor(name, config) {
    super(name, "string", "SQLiteText");
    this.config.enumValues = config.enum;
    this.config.length = config.length;
  }
  build(table) {
    return new SQLiteText(table, this.config);
  }
}

class SQLiteText extends SQLiteColumn {
  static [entityKind] = "SQLiteText";
  enumValues = this.config.enumValues;
  length = this.config.length;
  constructor(table, config) {
    super(table, config);
  }
  getSQLType() {
    return `text${this.config.length ? `(${this.config.length})` : ""}`;
  }
}

class SQLiteTextJsonBuilder extends SQLiteColumnBuilder {
  static [entityKind] = "SQLiteTextJsonBuilder";
  constructor(name) {
    super(name, "json", "SQLiteTextJson");
  }
  build(table) {
    return new SQLiteTextJson(table, this.config);
  }
}

class SQLiteTextJson extends SQLiteColumn {
  static [entityKind] = "SQLiteTextJson";
  getSQLType() {
    return "text";
  }
  mapFromDriverValue(value) {
    return JSON.parse(value);
  }
  mapToDriverValue(value) {
    return JSON.stringify(value);
  }
}
function text(a, b = {}) {
  const { name, config } = getColumnNameAndConfig(a, b);
  if (config.mode === "json") {
    return new SQLiteTextJsonBuilder(name);
  }
  return new SQLiteTextBuilder(name, config);
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sqlite-core/columns/all.js
function getSQLiteColumnBuilders() {
  return {
    blob,
    customType,
    integer,
    numeric,
    real,
    text
  };
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sqlite-core/table.js
var InlineForeignKeys2 = Symbol.for("drizzle:SQLiteInlineForeignKeys");

class SQLiteTable extends Table {
  static [entityKind] = "SQLiteTable";
  static Symbol = Object.assign({}, Table.Symbol, {
    InlineForeignKeys: InlineForeignKeys2
  });
  [Table.Symbol.Columns];
  [InlineForeignKeys2] = [];
  [Table.Symbol.ExtraConfigBuilder] = undefined;
}
function sqliteTableBase(name, columns, extraConfig, schema, baseName = name) {
  const rawTable = new SQLiteTable(name, schema, baseName);
  const parsedColumns = typeof columns === "function" ? columns(getSQLiteColumnBuilders()) : columns;
  const builtColumns = Object.fromEntries(Object.entries(parsedColumns).map(([name2, colBuilderBase]) => {
    const colBuilder = colBuilderBase;
    colBuilder.setName(name2);
    const column = colBuilder.build(rawTable);
    rawTable[InlineForeignKeys2].push(...colBuilder.buildForeignKeys(column, rawTable));
    return [name2, column];
  }));
  const table = Object.assign(rawTable, builtColumns);
  table[Table.Symbol.Columns] = builtColumns;
  table[Table.Symbol.ExtraConfigColumns] = builtColumns;
  if (extraConfig) {
    table[SQLiteTable.Symbol.ExtraConfigBuilder] = extraConfig;
  }
  return table;
}
var sqliteTable = (name, columns, extraConfig) => {
  return sqliteTableBase(name, columns, extraConfig);
};

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sqlite-core/indexes.js
class IndexBuilderOn {
  constructor(name, unique) {
    this.name = name;
    this.unique = unique;
  }
  static [entityKind] = "SQLiteIndexBuilderOn";
  on(...columns) {
    return new IndexBuilder(this.name, columns, this.unique);
  }
}

class IndexBuilder {
  static [entityKind] = "SQLiteIndexBuilder";
  config;
  constructor(name, columns, unique) {
    this.config = {
      name,
      columns,
      unique,
      where: undefined
    };
  }
  where(condition) {
    this.config.where = condition;
    return this;
  }
  build(table) {
    return new Index(this.config, table);
  }
}

class Index {
  static [entityKind] = "SQLiteIndex";
  config;
  constructor(config, table) {
    this.config = { ...config, table };
  }
}
function index(name) {
  return new IndexBuilderOn(name, false);
}
function uniqueIndex(name) {
  return new IndexBuilderOn(name, true);
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sqlite-core/primary-keys.js
function primaryKey(...config) {
  if (config[0].columns) {
    return new PrimaryKeyBuilder2(config[0].columns, config[0].name);
  }
  return new PrimaryKeyBuilder2(config);
}

class PrimaryKeyBuilder2 {
  static [entityKind] = "SQLitePrimaryKeyBuilder";
  columns;
  name;
  constructor(columns, name) {
    this.columns = columns;
    this.name = name;
  }
  build(table) {
    return new PrimaryKey2(table, this.columns, this.name);
  }
}

class PrimaryKey2 {
  constructor(table, columns, name) {
    this.table = table;
    this.columns = columns;
    this.name = name;
  }
  static [entityKind] = "SQLitePrimaryKey";
  columns;
  name;
  getName() {
    return this.name ?? `${this.table[SQLiteTable.Symbol.Name]}_${this.columns.map((column) => column.name).join("_")}_pk`;
  }
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sqlite-core/utils.js
function extractUsedTable(table) {
  if (is(table, SQLiteTable)) {
    return [`${table[Table.Symbol.BaseName]}`];
  }
  if (is(table, Subquery)) {
    return table._.usedTables ?? [];
  }
  if (is(table, SQL)) {
    return table.usedTables ?? [];
  }
  return [];
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sqlite-core/query-builders/delete.js
class SQLiteDeleteBase extends QueryPromise {
  constructor(table, session, dialect, withList) {
    super();
    this.table = table;
    this.session = session;
    this.dialect = dialect;
    this.config = { table, withList };
  }
  static [entityKind] = "SQLiteDelete";
  config;
  where(where) {
    this.config.where = where;
    return this;
  }
  orderBy(...columns) {
    if (typeof columns[0] === "function") {
      const orderBy = columns[0](new Proxy(this.config.table[Table.Symbol.Columns], new SelectionProxyHandler({ sqlAliasedBehavior: "alias", sqlBehavior: "sql" })));
      const orderByArray = Array.isArray(orderBy) ? orderBy : [orderBy];
      this.config.orderBy = orderByArray;
    } else {
      const orderByArray = columns;
      this.config.orderBy = orderByArray;
    }
    return this;
  }
  limit(limit) {
    this.config.limit = limit;
    return this;
  }
  returning(fields = this.table[SQLiteTable.Symbol.Columns]) {
    this.config.returning = orderSelectedFields(fields);
    return this;
  }
  getSQL() {
    return this.dialect.buildDeleteQuery(this.config);
  }
  toSQL() {
    const { typings: _typings, ...rest } = this.dialect.sqlToQuery(this.getSQL());
    return rest;
  }
  _prepare(isOneTimeQuery = true) {
    return this.session[isOneTimeQuery ? "prepareOneTimeQuery" : "prepareQuery"](this.dialect.sqlToQuery(this.getSQL()), this.config.returning, this.config.returning ? "all" : "run", true, undefined, {
      type: "delete",
      tables: extractUsedTable(this.config.table)
    });
  }
  prepare() {
    return this._prepare(false);
  }
  run = (placeholderValues) => {
    return this._prepare().run(placeholderValues);
  };
  all = (placeholderValues) => {
    return this._prepare().all(placeholderValues);
  };
  get = (placeholderValues) => {
    return this._prepare().get(placeholderValues);
  };
  values = (placeholderValues) => {
    return this._prepare().values(placeholderValues);
  };
  async execute(placeholderValues) {
    return this._prepare().execute(placeholderValues);
  }
  $dynamic() {
    return this;
  }
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/casing.js
function toSnakeCase(input) {
  const words = input.replace(/['\u2019]/g, "").match(/[\da-z]+|[A-Z]+(?![a-z])|[A-Z][\da-z]+/g) ?? [];
  return words.map((word) => word.toLowerCase()).join("_");
}
function toCamelCase(input) {
  const words = input.replace(/['\u2019]/g, "").match(/[\da-z]+|[A-Z]+(?![a-z])|[A-Z][\da-z]+/g) ?? [];
  return words.reduce((acc, word, i) => {
    const formattedWord = i === 0 ? word.toLowerCase() : `${word[0].toUpperCase()}${word.slice(1)}`;
    return acc + formattedWord;
  }, "");
}
function noopCase(input) {
  return input;
}

class CasingCache {
  static [entityKind] = "CasingCache";
  cache = {};
  cachedTables = {};
  convert;
  constructor(casing) {
    this.convert = casing === "snake_case" ? toSnakeCase : casing === "camelCase" ? toCamelCase : noopCase;
  }
  getColumnCasing(column) {
    if (!column.keyAsName)
      return column.name;
    const schema = column.table[Table.Symbol.Schema] ?? "public";
    const tableName = column.table[Table.Symbol.OriginalName];
    const key = `${schema}.${tableName}.${column.name}`;
    if (!this.cache[key]) {
      this.cacheTable(column.table);
    }
    return this.cache[key];
  }
  cacheTable(table) {
    const schema = table[Table.Symbol.Schema] ?? "public";
    const tableName = table[Table.Symbol.OriginalName];
    const tableKey = `${schema}.${tableName}`;
    if (!this.cachedTables[tableKey]) {
      for (const column of Object.values(table[Table.Symbol.Columns])) {
        const columnKey = `${tableKey}.${column.name}`;
        this.cache[columnKey] = this.convert(column.name);
      }
      this.cachedTables[tableKey] = true;
    }
  }
  clearCache() {
    this.cache = {};
    this.cachedTables = {};
  }
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/errors.js
class DrizzleError extends Error {
  static [entityKind] = "DrizzleError";
  constructor({ message, cause }) {
    super(message);
    this.name = "DrizzleError";
    this.cause = cause;
  }
}

class DrizzleQueryError extends Error {
  constructor(query, params, cause) {
    super(`Failed query: ${query}
params: ${params}`);
    this.query = query;
    this.params = params;
    this.cause = cause;
    Error.captureStackTrace(this, DrizzleQueryError);
    if (cause)
      this.cause = cause;
  }
}

class TransactionRollbackError extends DrizzleError {
  static [entityKind] = "TransactionRollbackError";
  constructor() {
    super({ message: "Rollback" });
  }
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sqlite-core/view-base.js
class SQLiteViewBase extends View {
  static [entityKind] = "SQLiteViewBase";
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sqlite-core/dialect.js
class SQLiteDialect {
  static [entityKind] = "SQLiteDialect";
  casing;
  constructor(config) {
    this.casing = new CasingCache(config?.casing);
  }
  escapeName(name) {
    return `"${name.replace(/"/g, '""')}"`;
  }
  escapeParam(_num) {
    return "?";
  }
  escapeString(str) {
    return `'${str.replace(/'/g, "''")}'`;
  }
  buildWithCTE(queries) {
    if (!queries?.length)
      return;
    const withSqlChunks = [sql`with `];
    for (const [i, w] of queries.entries()) {
      withSqlChunks.push(sql`${sql.identifier(w._.alias)} as (${w._.sql})`);
      if (i < queries.length - 1) {
        withSqlChunks.push(sql`, `);
      }
    }
    withSqlChunks.push(sql` `);
    return sql.join(withSqlChunks);
  }
  buildDeleteQuery({
    table,
    where,
    returning,
    withList,
    limit,
    orderBy
  }) {
    const withSql = this.buildWithCTE(withList);
    const returningSql = returning ? sql` returning ${this.buildSelection(returning, { isSingleTable: true })}` : undefined;
    const whereSql = where ? sql` where ${where}` : undefined;
    const orderBySql = this.buildOrderBy(orderBy);
    const limitSql = this.buildLimit(limit);
    return sql`${withSql}delete from ${table}${whereSql}${returningSql}${orderBySql}${limitSql}`;
  }
  buildUpdateSet(table, set) {
    const tableColumns = table[Table.Symbol.Columns];
    const columnNames = Object.keys(tableColumns).filter((colName) => set[colName] !== undefined || tableColumns[colName]?.onUpdateFn !== undefined);
    const setSize = columnNames.length;
    return sql.join(columnNames.flatMap((colName, i) => {
      const col = tableColumns[colName];
      const onUpdateFnResult = col.onUpdateFn?.();
      const value = set[colName] ?? (is(onUpdateFnResult, SQL) ? onUpdateFnResult : sql.param(onUpdateFnResult, col));
      const res = sql`${sql.identifier(this.casing.getColumnCasing(col))} = ${value}`;
      if (i < setSize - 1) {
        return [res, sql.raw(", ")];
      }
      return [res];
    }));
  }
  buildUpdateQuery({
    table,
    set,
    where,
    returning,
    withList,
    joins,
    from,
    limit,
    orderBy
  }) {
    const withSql = this.buildWithCTE(withList);
    const setSql = this.buildUpdateSet(table, set);
    const fromSql = from && sql.join([sql.raw(" from "), this.buildFromTable(from)]);
    const joinsSql = this.buildJoins(joins);
    const returningSql = returning ? sql` returning ${this.buildSelection(returning, { isSingleTable: true })}` : undefined;
    const whereSql = where ? sql` where ${where}` : undefined;
    const orderBySql = this.buildOrderBy(orderBy);
    const limitSql = this.buildLimit(limit);
    return sql`${withSql}update ${table} set ${setSql}${fromSql}${joinsSql}${whereSql}${returningSql}${orderBySql}${limitSql}`;
  }
  buildSelection(fields, { isSingleTable = false } = {}) {
    const columnsLen = fields.length;
    const chunks = fields.flatMap(({ field }, i) => {
      const chunk = [];
      if (is(field, SQL.Aliased) && field.isSelectionField) {
        chunk.push(sql.identifier(field.fieldAlias));
      } else if (is(field, SQL.Aliased) || is(field, SQL)) {
        const query = is(field, SQL.Aliased) ? field.sql : field;
        if (isSingleTable) {
          chunk.push(new SQL(query.queryChunks.map((c) => {
            if (is(c, Column)) {
              return sql.identifier(this.casing.getColumnCasing(c));
            }
            return c;
          })));
        } else {
          chunk.push(query);
        }
        if (is(field, SQL.Aliased)) {
          chunk.push(sql` as ${sql.identifier(field.fieldAlias)}`);
        }
      } else if (is(field, Column)) {
        const tableName = field.table[Table.Symbol.Name];
        if (field.columnType === "SQLiteNumericBigInt") {
          if (isSingleTable) {
            chunk.push(sql`cast(${sql.identifier(this.casing.getColumnCasing(field))} as text)`);
          } else {
            chunk.push(sql`cast(${sql.identifier(tableName)}.${sql.identifier(this.casing.getColumnCasing(field))} as text)`);
          }
        } else {
          if (isSingleTable) {
            chunk.push(sql.identifier(this.casing.getColumnCasing(field)));
          } else {
            chunk.push(sql`${sql.identifier(tableName)}.${sql.identifier(this.casing.getColumnCasing(field))}`);
          }
        }
      } else if (is(field, Subquery)) {
        const entries = Object.entries(field._.selectedFields);
        if (entries.length === 1) {
          const entry = entries[0][1];
          const fieldDecoder = is(entry, SQL) ? entry.decoder : is(entry, Column) ? { mapFromDriverValue: (v) => entry.mapFromDriverValue(v) } : entry.sql.decoder;
          if (fieldDecoder)
            field._.sql.decoder = fieldDecoder;
        }
        chunk.push(field);
      }
      if (i < columnsLen - 1) {
        chunk.push(sql`, `);
      }
      return chunk;
    });
    return sql.join(chunks);
  }
  buildJoins(joins) {
    if (!joins || joins.length === 0) {
      return;
    }
    const joinsArray = [];
    if (joins) {
      for (const [index, joinMeta] of joins.entries()) {
        if (index === 0) {
          joinsArray.push(sql` `);
        }
        const table = joinMeta.table;
        const onSql = joinMeta.on ? sql` on ${joinMeta.on}` : undefined;
        if (is(table, SQLiteTable)) {
          const tableName = table[SQLiteTable.Symbol.Name];
          const tableSchema = table[SQLiteTable.Symbol.Schema];
          const origTableName = table[SQLiteTable.Symbol.OriginalName];
          const alias = tableName === origTableName ? undefined : joinMeta.alias;
          joinsArray.push(sql`${sql.raw(joinMeta.joinType)} join ${tableSchema ? sql`${sql.identifier(tableSchema)}.` : undefined}${sql.identifier(origTableName)}${alias && sql` ${sql.identifier(alias)}`}${onSql}`);
        } else {
          joinsArray.push(sql`${sql.raw(joinMeta.joinType)} join ${table}${onSql}`);
        }
        if (index < joins.length - 1) {
          joinsArray.push(sql` `);
        }
      }
    }
    return sql.join(joinsArray);
  }
  buildLimit(limit) {
    return typeof limit === "object" || typeof limit === "number" && limit >= 0 ? sql` limit ${limit}` : undefined;
  }
  buildOrderBy(orderBy) {
    const orderByList = [];
    if (orderBy) {
      for (const [index, orderByValue] of orderBy.entries()) {
        orderByList.push(orderByValue);
        if (index < orderBy.length - 1) {
          orderByList.push(sql`, `);
        }
      }
    }
    return orderByList.length > 0 ? sql` order by ${sql.join(orderByList)}` : undefined;
  }
  buildFromTable(table) {
    if (is(table, Table) && table[Table.Symbol.IsAlias]) {
      return sql`${sql`${sql.identifier(table[Table.Symbol.Schema] ?? "")}.`.if(table[Table.Symbol.Schema])}${sql.identifier(table[Table.Symbol.OriginalName])} ${sql.identifier(table[Table.Symbol.Name])}`;
    }
    return table;
  }
  buildSelectQuery({
    withList,
    fields,
    fieldsFlat,
    where,
    having,
    table,
    joins,
    orderBy,
    groupBy,
    limit,
    offset,
    distinct,
    setOperators
  }) {
    const fieldsList = fieldsFlat ?? orderSelectedFields(fields);
    for (const f of fieldsList) {
      if (is(f.field, Column) && getTableName(f.field.table) !== (is(table, Subquery) ? table._.alias : is(table, SQLiteViewBase) ? table[ViewBaseConfig].name : is(table, SQL) ? undefined : getTableName(table)) && !((table2) => joins?.some(({ alias }) => alias === (table2[Table.Symbol.IsAlias] ? getTableName(table2) : table2[Table.Symbol.BaseName])))(f.field.table)) {
        const tableName = getTableName(f.field.table);
        throw new Error(`Your "${f.path.join("->")}" field references a column "${tableName}"."${f.field.name}", but the table "${tableName}" is not part of the query! Did you forget to join it?`);
      }
    }
    const isSingleTable = !joins || joins.length === 0;
    const withSql = this.buildWithCTE(withList);
    const distinctSql = distinct ? sql` distinct` : undefined;
    const selection = this.buildSelection(fieldsList, { isSingleTable });
    const tableSql = this.buildFromTable(table);
    const joinsSql = this.buildJoins(joins);
    const whereSql = where ? sql` where ${where}` : undefined;
    const havingSql = having ? sql` having ${having}` : undefined;
    const groupByList = [];
    if (groupBy) {
      for (const [index, groupByValue] of groupBy.entries()) {
        groupByList.push(groupByValue);
        if (index < groupBy.length - 1) {
          groupByList.push(sql`, `);
        }
      }
    }
    const groupBySql = groupByList.length > 0 ? sql` group by ${sql.join(groupByList)}` : undefined;
    const orderBySql = this.buildOrderBy(orderBy);
    const limitSql = this.buildLimit(limit);
    const offsetSql = offset ? sql` offset ${offset}` : undefined;
    const finalQuery = sql`${withSql}select${distinctSql} ${selection} from ${tableSql}${joinsSql}${whereSql}${groupBySql}${havingSql}${orderBySql}${limitSql}${offsetSql}`;
    if (setOperators.length > 0) {
      return this.buildSetOperations(finalQuery, setOperators);
    }
    return finalQuery;
  }
  buildSetOperations(leftSelect, setOperators) {
    const [setOperator, ...rest] = setOperators;
    if (!setOperator) {
      throw new Error("Cannot pass undefined values to any set operator");
    }
    if (rest.length === 0) {
      return this.buildSetOperationQuery({ leftSelect, setOperator });
    }
    return this.buildSetOperations(this.buildSetOperationQuery({ leftSelect, setOperator }), rest);
  }
  buildSetOperationQuery({
    leftSelect,
    setOperator: { type, isAll, rightSelect, limit, orderBy, offset }
  }) {
    const leftChunk = sql`${leftSelect.getSQL()} `;
    const rightChunk = sql`${rightSelect.getSQL()}`;
    let orderBySql;
    if (orderBy && orderBy.length > 0) {
      const orderByValues = [];
      for (const singleOrderBy of orderBy) {
        if (is(singleOrderBy, SQLiteColumn)) {
          orderByValues.push(sql.identifier(singleOrderBy.name));
        } else if (is(singleOrderBy, SQL)) {
          for (let i = 0;i < singleOrderBy.queryChunks.length; i++) {
            const chunk = singleOrderBy.queryChunks[i];
            if (is(chunk, SQLiteColumn)) {
              singleOrderBy.queryChunks[i] = sql.identifier(this.casing.getColumnCasing(chunk));
            }
          }
          orderByValues.push(sql`${singleOrderBy}`);
        } else {
          orderByValues.push(sql`${singleOrderBy}`);
        }
      }
      orderBySql = sql` order by ${sql.join(orderByValues, sql`, `)}`;
    }
    const limitSql = typeof limit === "object" || typeof limit === "number" && limit >= 0 ? sql` limit ${limit}` : undefined;
    const operatorChunk = sql.raw(`${type} ${isAll ? "all " : ""}`);
    const offsetSql = offset ? sql` offset ${offset}` : undefined;
    return sql`${leftChunk}${operatorChunk}${rightChunk}${orderBySql}${limitSql}${offsetSql}`;
  }
  buildInsertQuery({
    table,
    values: valuesOrSelect,
    onConflict,
    returning,
    withList,
    select
  }) {
    const valuesSqlList = [];
    const columns = table[Table.Symbol.Columns];
    const colEntries = Object.entries(columns).filter(([_, col]) => !col.shouldDisableInsert());
    const insertOrder = colEntries.map(([, column]) => sql.identifier(this.casing.getColumnCasing(column)));
    if (select) {
      const select2 = valuesOrSelect;
      if (is(select2, SQL)) {
        valuesSqlList.push(select2);
      } else {
        valuesSqlList.push(select2.getSQL());
      }
    } else {
      const values = valuesOrSelect;
      valuesSqlList.push(sql.raw("values "));
      for (const [valueIndex, value] of values.entries()) {
        const valueList = [];
        for (const [fieldName, col] of colEntries) {
          const colValue = value[fieldName];
          if (colValue === undefined || is(colValue, Param) && colValue.value === undefined) {
            let defaultValue;
            if (col.default !== null && col.default !== undefined) {
              defaultValue = is(col.default, SQL) ? col.default : sql.param(col.default, col);
            } else if (col.defaultFn !== undefined) {
              const defaultFnResult = col.defaultFn();
              defaultValue = is(defaultFnResult, SQL) ? defaultFnResult : sql.param(defaultFnResult, col);
            } else if (!col.default && col.onUpdateFn !== undefined) {
              const onUpdateFnResult = col.onUpdateFn();
              defaultValue = is(onUpdateFnResult, SQL) ? onUpdateFnResult : sql.param(onUpdateFnResult, col);
            } else {
              defaultValue = sql`null`;
            }
            valueList.push(defaultValue);
          } else {
            valueList.push(colValue);
          }
        }
        valuesSqlList.push(valueList);
        if (valueIndex < values.length - 1) {
          valuesSqlList.push(sql`, `);
        }
      }
    }
    const withSql = this.buildWithCTE(withList);
    const valuesSql = sql.join(valuesSqlList);
    const returningSql = returning ? sql` returning ${this.buildSelection(returning, { isSingleTable: true })}` : undefined;
    const onConflictSql = onConflict?.length ? sql.join(onConflict) : undefined;
    return sql`${withSql}insert into ${table} ${insertOrder} ${valuesSql}${onConflictSql}${returningSql}`;
  }
  sqlToQuery(sql2, invokeSource) {
    return sql2.toQuery({
      casing: this.casing,
      escapeName: this.escapeName,
      escapeParam: this.escapeParam,
      escapeString: this.escapeString,
      invokeSource
    });
  }
  buildRelationalQuery({
    fullSchema,
    schema,
    tableNamesMap,
    table,
    tableConfig,
    queryConfig: config,
    tableAlias,
    nestedQueryRelation,
    joinOn
  }) {
    let selection = [];
    let limit, offset, orderBy = [], where;
    const joins = [];
    if (config === true) {
      const selectionEntries = Object.entries(tableConfig.columns);
      selection = selectionEntries.map(([key, value]) => ({
        dbKey: value.name,
        tsKey: key,
        field: aliasedTableColumn(value, tableAlias),
        relationTableTsKey: undefined,
        isJson: false,
        selection: []
      }));
    } else {
      const aliasedColumns = Object.fromEntries(Object.entries(tableConfig.columns).map(([key, value]) => [
        key,
        aliasedTableColumn(value, tableAlias)
      ]));
      if (config.where) {
        const whereSql = typeof config.where === "function" ? config.where(aliasedColumns, getOperators()) : config.where;
        where = whereSql && mapColumnsInSQLToAlias(whereSql, tableAlias);
      }
      const fieldsSelection = [];
      let selectedColumns = [];
      if (config.columns) {
        let isIncludeMode = false;
        for (const [field, value] of Object.entries(config.columns)) {
          if (value === undefined) {
            continue;
          }
          if (field in tableConfig.columns) {
            if (!isIncludeMode && value === true) {
              isIncludeMode = true;
            }
            selectedColumns.push(field);
          }
        }
        if (selectedColumns.length > 0) {
          selectedColumns = isIncludeMode ? selectedColumns.filter((c) => config.columns?.[c] === true) : Object.keys(tableConfig.columns).filter((key) => !selectedColumns.includes(key));
        }
      } else {
        selectedColumns = Object.keys(tableConfig.columns);
      }
      for (const field of selectedColumns) {
        const column = tableConfig.columns[field];
        fieldsSelection.push({ tsKey: field, value: column });
      }
      let selectedRelations = [];
      if (config.with) {
        selectedRelations = Object.entries(config.with).filter((entry) => !!entry[1]).map(([tsKey, queryConfig]) => ({
          tsKey,
          queryConfig,
          relation: tableConfig.relations[tsKey]
        }));
      }
      let extras;
      if (config.extras) {
        extras = typeof config.extras === "function" ? config.extras(aliasedColumns, { sql }) : config.extras;
        for (const [tsKey, value] of Object.entries(extras)) {
          fieldsSelection.push({
            tsKey,
            value: mapColumnsInAliasedSQLToAlias(value, tableAlias)
          });
        }
      }
      for (const { tsKey, value } of fieldsSelection) {
        selection.push({
          dbKey: is(value, SQL.Aliased) ? value.fieldAlias : tableConfig.columns[tsKey].name,
          tsKey,
          field: is(value, Column) ? aliasedTableColumn(value, tableAlias) : value,
          relationTableTsKey: undefined,
          isJson: false,
          selection: []
        });
      }
      let orderByOrig = typeof config.orderBy === "function" ? config.orderBy(aliasedColumns, getOrderByOperators()) : config.orderBy ?? [];
      if (!Array.isArray(orderByOrig)) {
        orderByOrig = [orderByOrig];
      }
      orderBy = orderByOrig.map((orderByValue) => {
        if (is(orderByValue, Column)) {
          return aliasedTableColumn(orderByValue, tableAlias);
        }
        return mapColumnsInSQLToAlias(orderByValue, tableAlias);
      });
      limit = config.limit;
      offset = config.offset;
      for (const {
        tsKey: selectedRelationTsKey,
        queryConfig: selectedRelationConfigValue,
        relation
      } of selectedRelations) {
        const normalizedRelation = normalizeRelation(schema, tableNamesMap, relation);
        const relationTableName = getTableUniqueName(relation.referencedTable);
        const relationTableTsName = tableNamesMap[relationTableName];
        const relationTableAlias = `${tableAlias}_${selectedRelationTsKey}`;
        const joinOn2 = and(...normalizedRelation.fields.map((field2, i) => eq(aliasedTableColumn(normalizedRelation.references[i], relationTableAlias), aliasedTableColumn(field2, tableAlias))));
        const builtRelation = this.buildRelationalQuery({
          fullSchema,
          schema,
          tableNamesMap,
          table: fullSchema[relationTableTsName],
          tableConfig: schema[relationTableTsName],
          queryConfig: is(relation, One) ? selectedRelationConfigValue === true ? { limit: 1 } : { ...selectedRelationConfigValue, limit: 1 } : selectedRelationConfigValue,
          tableAlias: relationTableAlias,
          joinOn: joinOn2,
          nestedQueryRelation: relation
        });
        const field = sql`(${builtRelation.sql})`.as(selectedRelationTsKey);
        selection.push({
          dbKey: selectedRelationTsKey,
          tsKey: selectedRelationTsKey,
          field,
          relationTableTsKey: relationTableTsName,
          isJson: true,
          selection: builtRelation.selection
        });
      }
    }
    if (selection.length === 0) {
      throw new DrizzleError({
        message: `No fields selected for table "${tableConfig.tsName}" ("${tableAlias}"). You need to have at least one item in "columns", "with" or "extras". If you need to select all columns, omit the "columns" key or set it to undefined.`
      });
    }
    let result;
    where = and(joinOn, where);
    if (nestedQueryRelation) {
      let field = sql`json_array(${sql.join(selection.map(({ field: field2 }) => is(field2, SQLiteColumn) ? sql.identifier(this.casing.getColumnCasing(field2)) : is(field2, SQL.Aliased) ? field2.sql : field2), sql`, `)})`;
      if (is(nestedQueryRelation, Many)) {
        field = sql`coalesce(json_group_array(${field}), json_array())`;
      }
      const nestedSelection = [
        {
          dbKey: "data",
          tsKey: "data",
          field: field.as("data"),
          isJson: true,
          relationTableTsKey: tableConfig.tsName,
          selection
        }
      ];
      const needsSubquery = limit !== undefined || offset !== undefined || orderBy.length > 0;
      if (needsSubquery) {
        result = this.buildSelectQuery({
          table: aliasedTable(table, tableAlias),
          fields: {},
          fieldsFlat: [
            {
              path: [],
              field: sql.raw("*")
            }
          ],
          where,
          limit,
          offset,
          orderBy,
          setOperators: []
        });
        where = undefined;
        limit = undefined;
        offset = undefined;
        orderBy = undefined;
      } else {
        result = aliasedTable(table, tableAlias);
      }
      result = this.buildSelectQuery({
        table: is(result, SQLiteTable) ? result : new Subquery(result, {}, tableAlias),
        fields: {},
        fieldsFlat: nestedSelection.map(({ field: field2 }) => ({
          path: [],
          field: is(field2, Column) ? aliasedTableColumn(field2, tableAlias) : field2
        })),
        joins,
        where,
        limit,
        offset,
        orderBy,
        setOperators: []
      });
    } else {
      result = this.buildSelectQuery({
        table: aliasedTable(table, tableAlias),
        fields: {},
        fieldsFlat: selection.map(({ field }) => ({
          path: [],
          field: is(field, Column) ? aliasedTableColumn(field, tableAlias) : field
        })),
        joins,
        where,
        limit,
        offset,
        orderBy,
        setOperators: []
      });
    }
    return {
      tableTsKey: tableConfig.tsName,
      sql: result,
      selection
    };
  }
}

class SQLiteSyncDialect extends SQLiteDialect {
  static [entityKind] = "SQLiteSyncDialect";
  migrate(migrations, session, config) {
    const migrationsTable = config === undefined ? "__drizzle_migrations" : typeof config === "string" ? "__drizzle_migrations" : config.migrationsTable ?? "__drizzle_migrations";
    const migrationTableCreate = sql`
			CREATE TABLE IF NOT EXISTS ${sql.identifier(migrationsTable)} (
				id SERIAL PRIMARY KEY,
				hash text NOT NULL,
				created_at numeric
			)
		`;
    session.run(migrationTableCreate);
    const dbMigrations = session.values(sql`SELECT id, hash, created_at FROM ${sql.identifier(migrationsTable)} ORDER BY created_at DESC LIMIT 1`);
    const lastDbMigration = dbMigrations[0] ?? undefined;
    session.run(sql`BEGIN`);
    try {
      for (const migration of migrations) {
        if (!lastDbMigration || Number(lastDbMigration[2]) < migration.folderMillis) {
          for (const stmt of migration.sql) {
            session.run(sql.raw(stmt));
          }
          session.run(sql`INSERT INTO ${sql.identifier(migrationsTable)} ("hash", "created_at") VALUES(${migration.hash}, ${migration.folderMillis})`);
        }
      }
      session.run(sql`COMMIT`);
    } catch (e) {
      session.run(sql`ROLLBACK`);
      throw e;
    }
  }
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/query-builders/query-builder.js
class TypedQueryBuilder {
  static [entityKind] = "TypedQueryBuilder";
  getSelectedFields() {
    return this._.selectedFields;
  }
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sqlite-core/query-builders/select.js
class SQLiteSelectBuilder {
  static [entityKind] = "SQLiteSelectBuilder";
  fields;
  session;
  dialect;
  withList;
  distinct;
  constructor(config) {
    this.fields = config.fields;
    this.session = config.session;
    this.dialect = config.dialect;
    this.withList = config.withList;
    this.distinct = config.distinct;
  }
  from(source) {
    const isPartialSelect = !!this.fields;
    let fields;
    if (this.fields) {
      fields = this.fields;
    } else if (is(source, Subquery)) {
      fields = Object.fromEntries(Object.keys(source._.selectedFields).map((key) => [key, source[key]]));
    } else if (is(source, SQLiteViewBase)) {
      fields = source[ViewBaseConfig].selectedFields;
    } else if (is(source, SQL)) {
      fields = {};
    } else {
      fields = getTableColumns(source);
    }
    return new SQLiteSelectBase({
      table: source,
      fields,
      isPartialSelect,
      session: this.session,
      dialect: this.dialect,
      withList: this.withList,
      distinct: this.distinct
    });
  }
}

class SQLiteSelectQueryBuilderBase extends TypedQueryBuilder {
  static [entityKind] = "SQLiteSelectQueryBuilder";
  _;
  config;
  joinsNotNullableMap;
  tableName;
  isPartialSelect;
  session;
  dialect;
  cacheConfig = undefined;
  usedTables = /* @__PURE__ */ new Set;
  constructor({ table, fields, isPartialSelect, session, dialect, withList, distinct }) {
    super();
    this.config = {
      withList,
      table,
      fields: { ...fields },
      distinct,
      setOperators: []
    };
    this.isPartialSelect = isPartialSelect;
    this.session = session;
    this.dialect = dialect;
    this._ = {
      selectedFields: fields,
      config: this.config
    };
    this.tableName = getTableLikeName(table);
    this.joinsNotNullableMap = typeof this.tableName === "string" ? { [this.tableName]: true } : {};
    for (const item of extractUsedTable(table))
      this.usedTables.add(item);
  }
  getUsedTables() {
    return [...this.usedTables];
  }
  createJoin(joinType) {
    return (table, on) => {
      const baseTableName = this.tableName;
      const tableName = getTableLikeName(table);
      for (const item of extractUsedTable(table))
        this.usedTables.add(item);
      if (typeof tableName === "string" && this.config.joins?.some((join) => join.alias === tableName)) {
        throw new Error(`Alias "${tableName}" is already used in this query`);
      }
      if (!this.isPartialSelect) {
        if (Object.keys(this.joinsNotNullableMap).length === 1 && typeof baseTableName === "string") {
          this.config.fields = {
            [baseTableName]: this.config.fields
          };
        }
        if (typeof tableName === "string" && !is(table, SQL)) {
          const selection = is(table, Subquery) ? table._.selectedFields : is(table, View) ? table[ViewBaseConfig].selectedFields : table[Table.Symbol.Columns];
          this.config.fields[tableName] = selection;
        }
      }
      if (typeof on === "function") {
        on = on(new Proxy(this.config.fields, new SelectionProxyHandler({ sqlAliasedBehavior: "sql", sqlBehavior: "sql" })));
      }
      if (!this.config.joins) {
        this.config.joins = [];
      }
      this.config.joins.push({ on, table, joinType, alias: tableName });
      if (typeof tableName === "string") {
        switch (joinType) {
          case "left": {
            this.joinsNotNullableMap[tableName] = false;
            break;
          }
          case "right": {
            this.joinsNotNullableMap = Object.fromEntries(Object.entries(this.joinsNotNullableMap).map(([key]) => [key, false]));
            this.joinsNotNullableMap[tableName] = true;
            break;
          }
          case "cross":
          case "inner": {
            this.joinsNotNullableMap[tableName] = true;
            break;
          }
          case "full": {
            this.joinsNotNullableMap = Object.fromEntries(Object.entries(this.joinsNotNullableMap).map(([key]) => [key, false]));
            this.joinsNotNullableMap[tableName] = false;
            break;
          }
        }
      }
      return this;
    };
  }
  leftJoin = this.createJoin("left");
  rightJoin = this.createJoin("right");
  innerJoin = this.createJoin("inner");
  fullJoin = this.createJoin("full");
  crossJoin = this.createJoin("cross");
  createSetOperator(type, isAll) {
    return (rightSelection) => {
      const rightSelect = typeof rightSelection === "function" ? rightSelection(getSQLiteSetOperators()) : rightSelection;
      if (!haveSameKeys(this.getSelectedFields(), rightSelect.getSelectedFields())) {
        throw new Error("Set operator error (union / intersect / except): selected fields are not the same or are in a different order");
      }
      this.config.setOperators.push({ type, isAll, rightSelect });
      return this;
    };
  }
  union = this.createSetOperator("union", false);
  unionAll = this.createSetOperator("union", true);
  intersect = this.createSetOperator("intersect", false);
  except = this.createSetOperator("except", false);
  addSetOperators(setOperators) {
    this.config.setOperators.push(...setOperators);
    return this;
  }
  where(where) {
    if (typeof where === "function") {
      where = where(new Proxy(this.config.fields, new SelectionProxyHandler({ sqlAliasedBehavior: "sql", sqlBehavior: "sql" })));
    }
    this.config.where = where;
    return this;
  }
  having(having) {
    if (typeof having === "function") {
      having = having(new Proxy(this.config.fields, new SelectionProxyHandler({ sqlAliasedBehavior: "sql", sqlBehavior: "sql" })));
    }
    this.config.having = having;
    return this;
  }
  groupBy(...columns) {
    if (typeof columns[0] === "function") {
      const groupBy = columns[0](new Proxy(this.config.fields, new SelectionProxyHandler({ sqlAliasedBehavior: "alias", sqlBehavior: "sql" })));
      this.config.groupBy = Array.isArray(groupBy) ? groupBy : [groupBy];
    } else {
      this.config.groupBy = columns;
    }
    return this;
  }
  orderBy(...columns) {
    if (typeof columns[0] === "function") {
      const orderBy = columns[0](new Proxy(this.config.fields, new SelectionProxyHandler({ sqlAliasedBehavior: "alias", sqlBehavior: "sql" })));
      const orderByArray = Array.isArray(orderBy) ? orderBy : [orderBy];
      if (this.config.setOperators.length > 0) {
        this.config.setOperators.at(-1).orderBy = orderByArray;
      } else {
        this.config.orderBy = orderByArray;
      }
    } else {
      const orderByArray = columns;
      if (this.config.setOperators.length > 0) {
        this.config.setOperators.at(-1).orderBy = orderByArray;
      } else {
        this.config.orderBy = orderByArray;
      }
    }
    return this;
  }
  limit(limit) {
    if (this.config.setOperators.length > 0) {
      this.config.setOperators.at(-1).limit = limit;
    } else {
      this.config.limit = limit;
    }
    return this;
  }
  offset(offset) {
    if (this.config.setOperators.length > 0) {
      this.config.setOperators.at(-1).offset = offset;
    } else {
      this.config.offset = offset;
    }
    return this;
  }
  getSQL() {
    return this.dialect.buildSelectQuery(this.config);
  }
  toSQL() {
    const { typings: _typings, ...rest } = this.dialect.sqlToQuery(this.getSQL());
    return rest;
  }
  as(alias) {
    const usedTables = [];
    usedTables.push(...extractUsedTable(this.config.table));
    if (this.config.joins) {
      for (const it of this.config.joins)
        usedTables.push(...extractUsedTable(it.table));
    }
    return new Proxy(new Subquery(this.getSQL(), this.config.fields, alias, false, [...new Set(usedTables)]), new SelectionProxyHandler({ alias, sqlAliasedBehavior: "alias", sqlBehavior: "error" }));
  }
  getSelectedFields() {
    return new Proxy(this.config.fields, new SelectionProxyHandler({ alias: this.tableName, sqlAliasedBehavior: "alias", sqlBehavior: "error" }));
  }
  $dynamic() {
    return this;
  }
}

class SQLiteSelectBase extends SQLiteSelectQueryBuilderBase {
  static [entityKind] = "SQLiteSelect";
  _prepare(isOneTimeQuery = true) {
    if (!this.session) {
      throw new Error("Cannot execute a query on a query builder. Please use a database instance instead.");
    }
    const fieldsList = orderSelectedFields(this.config.fields);
    const query = this.session[isOneTimeQuery ? "prepareOneTimeQuery" : "prepareQuery"](this.dialect.sqlToQuery(this.getSQL()), fieldsList, "all", true, undefined, {
      type: "select",
      tables: [...this.usedTables]
    }, this.cacheConfig);
    query.joinsNotNullableMap = this.joinsNotNullableMap;
    return query;
  }
  $withCache(config) {
    this.cacheConfig = config === undefined ? { config: {}, enable: true, autoInvalidate: true } : config === false ? { enable: false } : { enable: true, autoInvalidate: true, ...config };
    return this;
  }
  prepare() {
    return this._prepare(false);
  }
  run = (placeholderValues) => {
    return this._prepare().run(placeholderValues);
  };
  all = (placeholderValues) => {
    return this._prepare().all(placeholderValues);
  };
  get = (placeholderValues) => {
    return this._prepare().get(placeholderValues);
  };
  values = (placeholderValues) => {
    return this._prepare().values(placeholderValues);
  };
  async execute() {
    return this.all();
  }
}
applyMixins(SQLiteSelectBase, [QueryPromise]);
function createSetOperator(type, isAll) {
  return (leftSelect, rightSelect, ...restSelects) => {
    const setOperators = [rightSelect, ...restSelects].map((select) => ({
      type,
      isAll,
      rightSelect: select
    }));
    for (const setOperator of setOperators) {
      if (!haveSameKeys(leftSelect.getSelectedFields(), setOperator.rightSelect.getSelectedFields())) {
        throw new Error("Set operator error (union / intersect / except): selected fields are not the same or are in a different order");
      }
    }
    return leftSelect.addSetOperators(setOperators);
  };
}
var getSQLiteSetOperators = () => ({
  union,
  unionAll,
  intersect,
  except
});
var union = createSetOperator("union", false);
var unionAll = createSetOperator("union", true);
var intersect = createSetOperator("intersect", false);
var except = createSetOperator("except", false);

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sqlite-core/query-builders/query-builder.js
class QueryBuilder {
  static [entityKind] = "SQLiteQueryBuilder";
  dialect;
  dialectConfig;
  constructor(dialect) {
    this.dialect = is(dialect, SQLiteDialect) ? dialect : undefined;
    this.dialectConfig = is(dialect, SQLiteDialect) ? undefined : dialect;
  }
  $with = (alias, selection) => {
    const queryBuilder = this;
    const as = (qb) => {
      if (typeof qb === "function") {
        qb = qb(queryBuilder);
      }
      return new Proxy(new WithSubquery(qb.getSQL(), selection ?? ("getSelectedFields" in qb ? qb.getSelectedFields() ?? {} : {}), alias, true), new SelectionProxyHandler({ alias, sqlAliasedBehavior: "alias", sqlBehavior: "error" }));
    };
    return { as };
  };
  with(...queries) {
    const self = this;
    function select(fields) {
      return new SQLiteSelectBuilder({
        fields: fields ?? undefined,
        session: undefined,
        dialect: self.getDialect(),
        withList: queries
      });
    }
    function selectDistinct(fields) {
      return new SQLiteSelectBuilder({
        fields: fields ?? undefined,
        session: undefined,
        dialect: self.getDialect(),
        withList: queries,
        distinct: true
      });
    }
    return { select, selectDistinct };
  }
  select(fields) {
    return new SQLiteSelectBuilder({ fields: fields ?? undefined, session: undefined, dialect: this.getDialect() });
  }
  selectDistinct(fields) {
    return new SQLiteSelectBuilder({
      fields: fields ?? undefined,
      session: undefined,
      dialect: this.getDialect(),
      distinct: true
    });
  }
  getDialect() {
    if (!this.dialect) {
      this.dialect = new SQLiteSyncDialect(this.dialectConfig);
    }
    return this.dialect;
  }
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sqlite-core/query-builders/insert.js
class SQLiteInsertBuilder {
  constructor(table, session, dialect, withList) {
    this.table = table;
    this.session = session;
    this.dialect = dialect;
    this.withList = withList;
  }
  static [entityKind] = "SQLiteInsertBuilder";
  values(values) {
    values = Array.isArray(values) ? values : [values];
    if (values.length === 0) {
      throw new Error("values() must be called with at least one value");
    }
    const mappedValues = values.map((entry) => {
      const result = {};
      const cols = this.table[Table.Symbol.Columns];
      for (const colKey of Object.keys(entry)) {
        const colValue = entry[colKey];
        result[colKey] = is(colValue, SQL) ? colValue : new Param(colValue, cols[colKey]);
      }
      return result;
    });
    return new SQLiteInsertBase(this.table, mappedValues, this.session, this.dialect, this.withList);
  }
  select(selectQuery) {
    const select = typeof selectQuery === "function" ? selectQuery(new QueryBuilder) : selectQuery;
    if (!is(select, SQL) && !haveSameKeys(this.table[Columns], select._.selectedFields)) {
      throw new Error("Insert select error: selected fields are not the same or are in a different order compared to the table definition");
    }
    return new SQLiteInsertBase(this.table, select, this.session, this.dialect, this.withList, true);
  }
}

class SQLiteInsertBase extends QueryPromise {
  constructor(table, values, session, dialect, withList, select) {
    super();
    this.session = session;
    this.dialect = dialect;
    this.config = { table, values, withList, select };
  }
  static [entityKind] = "SQLiteInsert";
  config;
  returning(fields = this.config.table[SQLiteTable.Symbol.Columns]) {
    this.config.returning = orderSelectedFields(fields);
    return this;
  }
  onConflictDoNothing(config = {}) {
    if (!this.config.onConflict)
      this.config.onConflict = [];
    if (config.target === undefined) {
      this.config.onConflict.push(sql` on conflict do nothing`);
    } else {
      const targetSql = Array.isArray(config.target) ? sql`${config.target}` : sql`${[config.target]}`;
      const whereSql = config.where ? sql` where ${config.where}` : sql``;
      this.config.onConflict.push(sql` on conflict ${targetSql} do nothing${whereSql}`);
    }
    return this;
  }
  onConflictDoUpdate(config) {
    if (config.where && (config.targetWhere || config.setWhere)) {
      throw new Error('You cannot use both "where" and "targetWhere"/"setWhere" at the same time - "where" is deprecated, use "targetWhere" or "setWhere" instead.');
    }
    if (!this.config.onConflict)
      this.config.onConflict = [];
    const whereSql = config.where ? sql` where ${config.where}` : undefined;
    const targetWhereSql = config.targetWhere ? sql` where ${config.targetWhere}` : undefined;
    const setWhereSql = config.setWhere ? sql` where ${config.setWhere}` : undefined;
    const targetSql = Array.isArray(config.target) ? sql`${config.target}` : sql`${[config.target]}`;
    const setSql = this.dialect.buildUpdateSet(this.config.table, mapUpdateSet(this.config.table, config.set));
    this.config.onConflict.push(sql` on conflict ${targetSql}${targetWhereSql} do update set ${setSql}${whereSql}${setWhereSql}`);
    return this;
  }
  getSQL() {
    return this.dialect.buildInsertQuery(this.config);
  }
  toSQL() {
    const { typings: _typings, ...rest } = this.dialect.sqlToQuery(this.getSQL());
    return rest;
  }
  _prepare(isOneTimeQuery = true) {
    return this.session[isOneTimeQuery ? "prepareOneTimeQuery" : "prepareQuery"](this.dialect.sqlToQuery(this.getSQL()), this.config.returning, this.config.returning ? "all" : "run", true, undefined, {
      type: "insert",
      tables: extractUsedTable(this.config.table)
    });
  }
  prepare() {
    return this._prepare(false);
  }
  run = (placeholderValues) => {
    return this._prepare().run(placeholderValues);
  };
  all = (placeholderValues) => {
    return this._prepare().all(placeholderValues);
  };
  get = (placeholderValues) => {
    return this._prepare().get(placeholderValues);
  };
  values = (placeholderValues) => {
    return this._prepare().values(placeholderValues);
  };
  async execute() {
    return this.config.returning ? this.all() : this.run();
  }
  $dynamic() {
    return this;
  }
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sqlite-core/query-builders/update.js
class SQLiteUpdateBuilder {
  constructor(table, session, dialect, withList) {
    this.table = table;
    this.session = session;
    this.dialect = dialect;
    this.withList = withList;
  }
  static [entityKind] = "SQLiteUpdateBuilder";
  set(values) {
    return new SQLiteUpdateBase(this.table, mapUpdateSet(this.table, values), this.session, this.dialect, this.withList);
  }
}

class SQLiteUpdateBase extends QueryPromise {
  constructor(table, set, session, dialect, withList) {
    super();
    this.session = session;
    this.dialect = dialect;
    this.config = { set, table, withList, joins: [] };
  }
  static [entityKind] = "SQLiteUpdate";
  config;
  from(source) {
    this.config.from = source;
    return this;
  }
  createJoin(joinType) {
    return (table, on) => {
      const tableName = getTableLikeName(table);
      if (typeof tableName === "string" && this.config.joins.some((join) => join.alias === tableName)) {
        throw new Error(`Alias "${tableName}" is already used in this query`);
      }
      if (typeof on === "function") {
        const from = this.config.from ? is(table, SQLiteTable) ? table[Table.Symbol.Columns] : is(table, Subquery) ? table._.selectedFields : is(table, SQLiteViewBase) ? table[ViewBaseConfig].selectedFields : undefined : undefined;
        on = on(new Proxy(this.config.table[Table.Symbol.Columns], new SelectionProxyHandler({ sqlAliasedBehavior: "sql", sqlBehavior: "sql" })), from && new Proxy(from, new SelectionProxyHandler({ sqlAliasedBehavior: "sql", sqlBehavior: "sql" })));
      }
      this.config.joins.push({ on, table, joinType, alias: tableName });
      return this;
    };
  }
  leftJoin = this.createJoin("left");
  rightJoin = this.createJoin("right");
  innerJoin = this.createJoin("inner");
  fullJoin = this.createJoin("full");
  where(where) {
    this.config.where = where;
    return this;
  }
  orderBy(...columns) {
    if (typeof columns[0] === "function") {
      const orderBy = columns[0](new Proxy(this.config.table[Table.Symbol.Columns], new SelectionProxyHandler({ sqlAliasedBehavior: "alias", sqlBehavior: "sql" })));
      const orderByArray = Array.isArray(orderBy) ? orderBy : [orderBy];
      this.config.orderBy = orderByArray;
    } else {
      const orderByArray = columns;
      this.config.orderBy = orderByArray;
    }
    return this;
  }
  limit(limit) {
    this.config.limit = limit;
    return this;
  }
  returning(fields = this.config.table[SQLiteTable.Symbol.Columns]) {
    this.config.returning = orderSelectedFields(fields);
    return this;
  }
  getSQL() {
    return this.dialect.buildUpdateQuery(this.config);
  }
  toSQL() {
    const { typings: _typings, ...rest } = this.dialect.sqlToQuery(this.getSQL());
    return rest;
  }
  _prepare(isOneTimeQuery = true) {
    return this.session[isOneTimeQuery ? "prepareOneTimeQuery" : "prepareQuery"](this.dialect.sqlToQuery(this.getSQL()), this.config.returning, this.config.returning ? "all" : "run", true, undefined, {
      type: "insert",
      tables: extractUsedTable(this.config.table)
    });
  }
  prepare() {
    return this._prepare(false);
  }
  run = (placeholderValues) => {
    return this._prepare().run(placeholderValues);
  };
  all = (placeholderValues) => {
    return this._prepare().all(placeholderValues);
  };
  get = (placeholderValues) => {
    return this._prepare().get(placeholderValues);
  };
  values = (placeholderValues) => {
    return this._prepare().values(placeholderValues);
  };
  async execute() {
    return this.config.returning ? this.all() : this.run();
  }
  $dynamic() {
    return this;
  }
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sqlite-core/query-builders/count.js
class SQLiteCountBuilder extends SQL {
  constructor(params) {
    super(SQLiteCountBuilder.buildEmbeddedCount(params.source, params.filters).queryChunks);
    this.params = params;
    this.session = params.session;
    this.sql = SQLiteCountBuilder.buildCount(params.source, params.filters);
  }
  sql;
  static [entityKind] = "SQLiteCountBuilderAsync";
  [Symbol.toStringTag] = "SQLiteCountBuilderAsync";
  session;
  static buildEmbeddedCount(source, filters) {
    return sql`(select count(*) from ${source}${sql.raw(" where ").if(filters)}${filters})`;
  }
  static buildCount(source, filters) {
    return sql`select count(*) from ${source}${sql.raw(" where ").if(filters)}${filters}`;
  }
  then(onfulfilled, onrejected) {
    return Promise.resolve(this.session.count(this.sql)).then(onfulfilled, onrejected);
  }
  catch(onRejected) {
    return this.then(undefined, onRejected);
  }
  finally(onFinally) {
    return this.then((value) => {
      onFinally?.();
      return value;
    }, (reason) => {
      onFinally?.();
      throw reason;
    });
  }
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sqlite-core/query-builders/query.js
class RelationalQueryBuilder {
  constructor(mode, fullSchema, schema, tableNamesMap, table, tableConfig, dialect, session) {
    this.mode = mode;
    this.fullSchema = fullSchema;
    this.schema = schema;
    this.tableNamesMap = tableNamesMap;
    this.table = table;
    this.tableConfig = tableConfig;
    this.dialect = dialect;
    this.session = session;
  }
  static [entityKind] = "SQLiteAsyncRelationalQueryBuilder";
  findMany(config) {
    return this.mode === "sync" ? new SQLiteSyncRelationalQuery(this.fullSchema, this.schema, this.tableNamesMap, this.table, this.tableConfig, this.dialect, this.session, config ? config : {}, "many") : new SQLiteRelationalQuery(this.fullSchema, this.schema, this.tableNamesMap, this.table, this.tableConfig, this.dialect, this.session, config ? config : {}, "many");
  }
  findFirst(config) {
    return this.mode === "sync" ? new SQLiteSyncRelationalQuery(this.fullSchema, this.schema, this.tableNamesMap, this.table, this.tableConfig, this.dialect, this.session, config ? { ...config, limit: 1 } : { limit: 1 }, "first") : new SQLiteRelationalQuery(this.fullSchema, this.schema, this.tableNamesMap, this.table, this.tableConfig, this.dialect, this.session, config ? { ...config, limit: 1 } : { limit: 1 }, "first");
  }
}

class SQLiteRelationalQuery extends QueryPromise {
  constructor(fullSchema, schema, tableNamesMap, table, tableConfig, dialect, session, config, mode) {
    super();
    this.fullSchema = fullSchema;
    this.schema = schema;
    this.tableNamesMap = tableNamesMap;
    this.table = table;
    this.tableConfig = tableConfig;
    this.dialect = dialect;
    this.session = session;
    this.config = config;
    this.mode = mode;
  }
  static [entityKind] = "SQLiteAsyncRelationalQuery";
  mode;
  getSQL() {
    return this.dialect.buildRelationalQuery({
      fullSchema: this.fullSchema,
      schema: this.schema,
      tableNamesMap: this.tableNamesMap,
      table: this.table,
      tableConfig: this.tableConfig,
      queryConfig: this.config,
      tableAlias: this.tableConfig.tsName
    }).sql;
  }
  _prepare(isOneTimeQuery = false) {
    const { query, builtQuery } = this._toSQL();
    return this.session[isOneTimeQuery ? "prepareOneTimeQuery" : "prepareQuery"](builtQuery, undefined, this.mode === "first" ? "get" : "all", true, (rawRows, mapColumnValue) => {
      const rows = rawRows.map((row) => mapRelationalRow(this.schema, this.tableConfig, row, query.selection, mapColumnValue));
      if (this.mode === "first") {
        return rows[0];
      }
      return rows;
    });
  }
  prepare() {
    return this._prepare(false);
  }
  _toSQL() {
    const query = this.dialect.buildRelationalQuery({
      fullSchema: this.fullSchema,
      schema: this.schema,
      tableNamesMap: this.tableNamesMap,
      table: this.table,
      tableConfig: this.tableConfig,
      queryConfig: this.config,
      tableAlias: this.tableConfig.tsName
    });
    const builtQuery = this.dialect.sqlToQuery(query.sql);
    return { query, builtQuery };
  }
  toSQL() {
    return this._toSQL().builtQuery;
  }
  executeRaw() {
    if (this.mode === "first") {
      return this._prepare(false).get();
    }
    return this._prepare(false).all();
  }
  async execute() {
    return this.executeRaw();
  }
}

class SQLiteSyncRelationalQuery extends SQLiteRelationalQuery {
  static [entityKind] = "SQLiteSyncRelationalQuery";
  sync() {
    return this.executeRaw();
  }
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sqlite-core/query-builders/raw.js
class SQLiteRaw extends QueryPromise {
  constructor(execute, getSQL, action, dialect, mapBatchResult) {
    super();
    this.execute = execute;
    this.getSQL = getSQL;
    this.dialect = dialect;
    this.mapBatchResult = mapBatchResult;
    this.config = { action };
  }
  static [entityKind] = "SQLiteRaw";
  config;
  getQuery() {
    return { ...this.dialect.sqlToQuery(this.getSQL()), method: this.config.action };
  }
  mapResult(result, isFromBatch) {
    return isFromBatch ? this.mapBatchResult(result) : result;
  }
  _prepare() {
    return this;
  }
  isResponseInArrayMode() {
    return false;
  }
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sqlite-core/db.js
class BaseSQLiteDatabase {
  constructor(resultKind, dialect, session, schema) {
    this.resultKind = resultKind;
    this.dialect = dialect;
    this.session = session;
    this._ = schema ? {
      schema: schema.schema,
      fullSchema: schema.fullSchema,
      tableNamesMap: schema.tableNamesMap
    } : {
      schema: undefined,
      fullSchema: {},
      tableNamesMap: {}
    };
    this.query = {};
    const query = this.query;
    if (this._.schema) {
      for (const [tableName, columns] of Object.entries(this._.schema)) {
        query[tableName] = new RelationalQueryBuilder(resultKind, schema.fullSchema, this._.schema, this._.tableNamesMap, schema.fullSchema[tableName], columns, dialect, session);
      }
    }
    this.$cache = { invalidate: async (_params) => {} };
  }
  static [entityKind] = "BaseSQLiteDatabase";
  query;
  $with = (alias, selection) => {
    const self = this;
    const as = (qb) => {
      if (typeof qb === "function") {
        qb = qb(new QueryBuilder(self.dialect));
      }
      return new Proxy(new WithSubquery(qb.getSQL(), selection ?? ("getSelectedFields" in qb ? qb.getSelectedFields() ?? {} : {}), alias, true), new SelectionProxyHandler({ alias, sqlAliasedBehavior: "alias", sqlBehavior: "error" }));
    };
    return { as };
  };
  $count(source, filters) {
    return new SQLiteCountBuilder({ source, filters, session: this.session });
  }
  with(...queries) {
    const self = this;
    function select(fields) {
      return new SQLiteSelectBuilder({
        fields: fields ?? undefined,
        session: self.session,
        dialect: self.dialect,
        withList: queries
      });
    }
    function selectDistinct(fields) {
      return new SQLiteSelectBuilder({
        fields: fields ?? undefined,
        session: self.session,
        dialect: self.dialect,
        withList: queries,
        distinct: true
      });
    }
    function update(table) {
      return new SQLiteUpdateBuilder(table, self.session, self.dialect, queries);
    }
    function insert(into) {
      return new SQLiteInsertBuilder(into, self.session, self.dialect, queries);
    }
    function delete_(from) {
      return new SQLiteDeleteBase(from, self.session, self.dialect, queries);
    }
    return { select, selectDistinct, update, insert, delete: delete_ };
  }
  select(fields) {
    return new SQLiteSelectBuilder({ fields: fields ?? undefined, session: this.session, dialect: this.dialect });
  }
  selectDistinct(fields) {
    return new SQLiteSelectBuilder({
      fields: fields ?? undefined,
      session: this.session,
      dialect: this.dialect,
      distinct: true
    });
  }
  update(table) {
    return new SQLiteUpdateBuilder(table, this.session, this.dialect);
  }
  $cache;
  insert(into) {
    return new SQLiteInsertBuilder(into, this.session, this.dialect);
  }
  delete(from) {
    return new SQLiteDeleteBase(from, this.session, this.dialect);
  }
  run(query) {
    const sequel = typeof query === "string" ? sql.raw(query) : query.getSQL();
    if (this.resultKind === "async") {
      return new SQLiteRaw(async () => this.session.run(sequel), () => sequel, "run", this.dialect, this.session.extractRawRunValueFromBatchResult.bind(this.session));
    }
    return this.session.run(sequel);
  }
  all(query) {
    const sequel = typeof query === "string" ? sql.raw(query) : query.getSQL();
    if (this.resultKind === "async") {
      return new SQLiteRaw(async () => this.session.all(sequel), () => sequel, "all", this.dialect, this.session.extractRawAllValueFromBatchResult.bind(this.session));
    }
    return this.session.all(sequel);
  }
  get(query) {
    const sequel = typeof query === "string" ? sql.raw(query) : query.getSQL();
    if (this.resultKind === "async") {
      return new SQLiteRaw(async () => this.session.get(sequel), () => sequel, "get", this.dialect, this.session.extractRawGetValueFromBatchResult.bind(this.session));
    }
    return this.session.get(sequel);
  }
  values(query) {
    const sequel = typeof query === "string" ? sql.raw(query) : query.getSQL();
    if (this.resultKind === "async") {
      return new SQLiteRaw(async () => this.session.values(sequel), () => sequel, "values", this.dialect, this.session.extractRawValuesValueFromBatchResult.bind(this.session));
    }
    return this.session.values(sequel);
  }
  transaction(transaction, config) {
    return this.session.transaction(transaction, config);
  }
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/cache/core/cache.js
class Cache {
  static [entityKind] = "Cache";
}

class NoopCache extends Cache {
  strategy() {
    return "all";
  }
  static [entityKind] = "NoopCache";
  async get(_key) {
    return;
  }
  async put(_hashedQuery, _response, _tables, _config) {}
  async onMutate(_params) {}
}
async function hashQuery(sql, params) {
  const dataToHash = `${sql}-${JSON.stringify(params)}`;
  const encoder = new TextEncoder;
  const data = encoder.encode(dataToHash);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = [...new Uint8Array(hashBuffer)];
  const hashHex = hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  return hashHex;
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/sqlite-core/session.js
class ExecuteResultSync extends QueryPromise {
  constructor(resultCb) {
    super();
    this.resultCb = resultCb;
  }
  static [entityKind] = "ExecuteResultSync";
  async execute() {
    return this.resultCb();
  }
  sync() {
    return this.resultCb();
  }
}

class SQLitePreparedQuery {
  constructor(mode, executeMethod, query, cache, queryMetadata, cacheConfig) {
    this.mode = mode;
    this.executeMethod = executeMethod;
    this.query = query;
    this.cache = cache;
    this.queryMetadata = queryMetadata;
    this.cacheConfig = cacheConfig;
    if (cache && cache.strategy() === "all" && cacheConfig === undefined) {
      this.cacheConfig = { enable: true, autoInvalidate: true };
    }
    if (!this.cacheConfig?.enable) {
      this.cacheConfig = undefined;
    }
  }
  static [entityKind] = "PreparedQuery";
  joinsNotNullableMap;
  async queryWithCache(queryString, params, query) {
    if (this.cache === undefined || is(this.cache, NoopCache) || this.queryMetadata === undefined) {
      try {
        return await query();
      } catch (e) {
        throw new DrizzleQueryError(queryString, params, e);
      }
    }
    if (this.cacheConfig && !this.cacheConfig.enable) {
      try {
        return await query();
      } catch (e) {
        throw new DrizzleQueryError(queryString, params, e);
      }
    }
    if ((this.queryMetadata.type === "insert" || this.queryMetadata.type === "update" || this.queryMetadata.type === "delete") && this.queryMetadata.tables.length > 0) {
      try {
        const [res] = await Promise.all([
          query(),
          this.cache.onMutate({ tables: this.queryMetadata.tables })
        ]);
        return res;
      } catch (e) {
        throw new DrizzleQueryError(queryString, params, e);
      }
    }
    if (!this.cacheConfig) {
      try {
        return await query();
      } catch (e) {
        throw new DrizzleQueryError(queryString, params, e);
      }
    }
    if (this.queryMetadata.type === "select") {
      const fromCache = await this.cache.get(this.cacheConfig.tag ?? await hashQuery(queryString, params), this.queryMetadata.tables, this.cacheConfig.tag !== undefined, this.cacheConfig.autoInvalidate);
      if (fromCache === undefined) {
        let result;
        try {
          result = await query();
        } catch (e) {
          throw new DrizzleQueryError(queryString, params, e);
        }
        await this.cache.put(this.cacheConfig.tag ?? await hashQuery(queryString, params), result, this.cacheConfig.autoInvalidate ? this.queryMetadata.tables : [], this.cacheConfig.tag !== undefined, this.cacheConfig.config);
        return result;
      }
      return fromCache;
    }
    try {
      return await query();
    } catch (e) {
      throw new DrizzleQueryError(queryString, params, e);
    }
  }
  getQuery() {
    return this.query;
  }
  mapRunResult(result, _isFromBatch) {
    return result;
  }
  mapAllResult(_result, _isFromBatch) {
    throw new Error("Not implemented");
  }
  mapGetResult(_result, _isFromBatch) {
    throw new Error("Not implemented");
  }
  execute(placeholderValues) {
    if (this.mode === "async") {
      return this[this.executeMethod](placeholderValues);
    }
    return new ExecuteResultSync(() => this[this.executeMethod](placeholderValues));
  }
  mapResult(response, isFromBatch) {
    switch (this.executeMethod) {
      case "run": {
        return this.mapRunResult(response, isFromBatch);
      }
      case "all": {
        return this.mapAllResult(response, isFromBatch);
      }
      case "get": {
        return this.mapGetResult(response, isFromBatch);
      }
    }
  }
}

class SQLiteSession {
  constructor(dialect) {
    this.dialect = dialect;
  }
  static [entityKind] = "SQLiteSession";
  prepareOneTimeQuery(query, fields, executeMethod, isResponseInArrayMode, customResultMapper, queryMetadata, cacheConfig) {
    return this.prepareQuery(query, fields, executeMethod, isResponseInArrayMode, customResultMapper, queryMetadata, cacheConfig);
  }
  run(query) {
    const staticQuery = this.dialect.sqlToQuery(query);
    try {
      return this.prepareOneTimeQuery(staticQuery, undefined, "run", false).run();
    } catch (err) {
      throw new DrizzleError({ cause: err, message: `Failed to run the query '${staticQuery.sql}'` });
    }
  }
  extractRawRunValueFromBatchResult(result) {
    return result;
  }
  all(query) {
    return this.prepareOneTimeQuery(this.dialect.sqlToQuery(query), undefined, "run", false).all();
  }
  extractRawAllValueFromBatchResult(_result) {
    throw new Error("Not implemented");
  }
  get(query) {
    return this.prepareOneTimeQuery(this.dialect.sqlToQuery(query), undefined, "run", false).get();
  }
  extractRawGetValueFromBatchResult(_result) {
    throw new Error("Not implemented");
  }
  values(query) {
    return this.prepareOneTimeQuery(this.dialect.sqlToQuery(query), undefined, "run", false).values();
  }
  async count(sql) {
    const result = await this.values(sql);
    return result[0][0];
  }
  extractRawValuesValueFromBatchResult(_result) {
    throw new Error("Not implemented");
  }
}

class SQLiteTransaction extends BaseSQLiteDatabase {
  constructor(resultType, dialect, session, schema, nestedIndex = 0) {
    super(resultType, dialect, session, schema);
    this.schema = schema;
    this.nestedIndex = nestedIndex;
  }
  static [entityKind] = "SQLiteTransaction";
  rollback() {
    throw new TransactionRollbackError;
  }
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/bun-sqlite/session.js
class SQLiteBunSession extends SQLiteSession {
  constructor(client, dialect, schema, options = {}) {
    super(dialect);
    this.client = client;
    this.schema = schema;
    this.logger = options.logger ?? new NoopLogger;
  }
  static [entityKind] = "SQLiteBunSession";
  logger;
  exec(query) {
    this.client.exec(query);
  }
  prepareQuery(query, fields, executeMethod, isResponseInArrayMode, customResultMapper) {
    const stmt = this.client.prepare(query.sql);
    return new PreparedQuery(stmt, query, this.logger, fields, executeMethod, isResponseInArrayMode, customResultMapper);
  }
  transaction(transaction, config = {}) {
    const tx = new SQLiteBunTransaction("sync", this.dialect, this, this.schema);
    let result;
    const nativeTx = this.client.transaction(() => {
      result = transaction(tx);
    });
    nativeTx[config.behavior ?? "deferred"]();
    return result;
  }
}

class SQLiteBunTransaction extends SQLiteTransaction {
  static [entityKind] = "SQLiteBunTransaction";
  transaction(transaction) {
    const savepointName = `sp${this.nestedIndex}`;
    const tx = new SQLiteBunTransaction("sync", this.dialect, this.session, this.schema, this.nestedIndex + 1);
    this.session.run(sql.raw(`savepoint ${savepointName}`));
    try {
      const result = transaction(tx);
      this.session.run(sql.raw(`release savepoint ${savepointName}`));
      return result;
    } catch (err) {
      this.session.run(sql.raw(`rollback to savepoint ${savepointName}`));
      throw err;
    }
  }
}

class PreparedQuery extends SQLitePreparedQuery {
  constructor(stmt, query, logger, fields, executeMethod, _isResponseInArrayMode, customResultMapper) {
    super("sync", executeMethod, query);
    this.stmt = stmt;
    this.logger = logger;
    this.fields = fields;
    this._isResponseInArrayMode = _isResponseInArrayMode;
    this.customResultMapper = customResultMapper;
  }
  static [entityKind] = "SQLiteBunPreparedQuery";
  run(placeholderValues) {
    const params = fillPlaceholders(this.query.params, placeholderValues ?? {});
    this.logger.logQuery(this.query.sql, params);
    return this.stmt.run(...params);
  }
  all(placeholderValues) {
    const { fields, query, logger, joinsNotNullableMap, stmt, customResultMapper } = this;
    if (!fields && !customResultMapper) {
      const params = fillPlaceholders(query.params, placeholderValues ?? {});
      logger.logQuery(query.sql, params);
      return stmt.all(...params);
    }
    const rows = this.values(placeholderValues);
    if (customResultMapper) {
      return customResultMapper(rows);
    }
    return rows.map((row) => mapResultRow(fields, row, joinsNotNullableMap));
  }
  get(placeholderValues) {
    const params = fillPlaceholders(this.query.params, placeholderValues ?? {});
    this.logger.logQuery(this.query.sql, params);
    const row = this.stmt.values(...params)[0];
    if (!row) {
      return;
    }
    const { fields, joinsNotNullableMap, customResultMapper } = this;
    if (!fields && !customResultMapper) {
      return row;
    }
    if (customResultMapper) {
      return customResultMapper([row]);
    }
    return mapResultRow(fields, row, joinsNotNullableMap);
  }
  values(placeholderValues) {
    const params = fillPlaceholders(this.query.params, placeholderValues ?? {});
    this.logger.logQuery(this.query.sql, params);
    return this.stmt.values(...params);
  }
  isResponseInArrayMode() {
    return this._isResponseInArrayMode;
  }
}

// ../ts-spaces/burogusaito-2/node_modules/drizzle-orm/bun-sqlite/driver.js
class BunSQLiteDatabase extends BaseSQLiteDatabase {
  static [entityKind] = "BunSQLiteDatabase";
}
function construct(client, config = {}) {
  const dialect = new SQLiteSyncDialect({ casing: config.casing });
  let logger;
  if (config.logger === true) {
    logger = new DefaultLogger;
  } else if (config.logger !== false) {
    logger = config.logger;
  }
  let schema;
  if (config.schema) {
    const tablesConfig = extractTablesRelationalConfig(config.schema, createTableRelationsHelpers);
    schema = {
      fullSchema: config.schema,
      schema: tablesConfig.tables,
      tableNamesMap: tablesConfig.tableNamesMap
    };
  }
  const session = new SQLiteBunSession(client, dialect, schema, { logger });
  const db = new BunSQLiteDatabase("sync", dialect, session, schema);
  db.$client = client;
  return db;
}
function drizzle(...params) {
  if (params[0] === undefined || typeof params[0] === "string") {
    const instance = params[0] === undefined ? new Database : new Database(params[0]);
    return construct(instance, params[1]);
  }
  if (isConfig(params[0])) {
    const { connection, client, ...drizzleConfig } = params[0];
    if (client)
      return construct(client, drizzleConfig);
    if (typeof connection === "object") {
      const { source, ...opts } = connection;
      const options = Object.values(opts).filter((v) => v !== undefined).length ? opts : undefined;
      const instance2 = new Database(source, options);
      return construct(instance2, drizzleConfig);
    }
    const instance = new Database(connection);
    return construct(instance, drizzleConfig);
  }
  return construct(params[0], params[1]);
}
((drizzle2) => {
  function mock(config) {
    return construct({}, config);
  }
  drizzle2.mock = mock;
})(drizzle || (drizzle = {}));

// server.ts
import { existsSync, mkdirSync, readFileSync, statSync } from "fs";
import { createConnection } from "net";
import { connect as tlsConnect } from "tls";
import { join, normalize } from "path";

// ../ts-spaces/burogusaito-2/node_modules/zod/v4/core/core.js
var _a;
function $constructor(name, initializer, params) {
  function init(inst, def) {
    if (!inst._zod) {
      Object.defineProperty(inst, "_zod", {
        value: {
          def,
          constr: _,
          traits: new Set
        },
        enumerable: false
      });
    }
    if (inst._zod.traits.has(name)) {
      return;
    }
    inst._zod.traits.add(name);
    initializer(inst, def);
    const proto = _.prototype;
    const keys = Object.keys(proto);
    for (let i = 0;i < keys.length; i++) {
      const k = keys[i];
      if (!(k in inst)) {
        inst[k] = proto[k].bind(inst);
      }
    }
  }
  const Parent = params?.Parent ?? Object;

  class Definition extends Parent {
  }
  Object.defineProperty(Definition, "name", { value: name });
  function _(def) {
    var _a;
    const inst = params?.Parent ? new Definition : this;
    init(inst, def);
    (_a = inst._zod).deferred ?? (_a.deferred = []);
    for (const fn of inst._zod.deferred) {
      fn();
    }
    return inst;
  }
  Object.defineProperty(_, "init", { value: init });
  Object.defineProperty(_, Symbol.hasInstance, {
    value: (inst) => {
      if (params?.Parent && inst instanceof params.Parent)
        return true;
      return inst?._zod?.traits?.has(name);
    }
  });
  Object.defineProperty(_, "name", { value: name });
  return _;
}
var $brand = Symbol("zod_brand");

class $ZodAsyncError extends Error {
  constructor() {
    super(`Encountered Promise during synchronous parse. Use .parseAsync() instead.`);
  }
}

class $ZodEncodeError extends Error {
  constructor(name) {
    super(`Encountered unidirectional transform during encode: ${name}`);
    this.name = "ZodEncodeError";
  }
}
(_a = globalThis).__zod_globalConfig ?? (_a.__zod_globalConfig = {});
var globalConfig = globalThis.__zod_globalConfig;
function config(newConfig) {
  if (newConfig)
    Object.assign(globalConfig, newConfig);
  return globalConfig;
}
// ../ts-spaces/burogusaito-2/node_modules/zod/v4/core/util.js
function getEnumValues(entries) {
  const numericValues = Object.values(entries).filter((v) => typeof v === "number");
  const values = Object.entries(entries).filter(([k, _]) => numericValues.indexOf(+k) === -1).map(([_, v]) => v);
  return values;
}
function jsonStringifyReplacer(_, value) {
  if (typeof value === "bigint")
    return value.toString();
  return value;
}
function cached(getter) {
  const set = false;
  return {
    get value() {
      if (!set) {
        const value = getter();
        Object.defineProperty(this, "value", { value });
        return value;
      }
      throw new Error("cached value already set");
    }
  };
}
function nullish(input) {
  return input === null || input === undefined;
}
function cleanRegex(source) {
  const start = source.startsWith("^") ? 1 : 0;
  const end = source.endsWith("$") ? source.length - 1 : source.length;
  return source.slice(start, end);
}
function floatSafeRemainder(val, step) {
  const ratio = val / step;
  const roundedRatio = Math.round(ratio);
  const tolerance = Number.EPSILON * Math.max(Math.abs(ratio), 1);
  if (Math.abs(ratio - roundedRatio) < tolerance)
    return 0;
  return ratio - roundedRatio;
}
var EVALUATING = /* @__PURE__ */ Symbol("evaluating");
function defineLazy(object, key, getter) {
  let value = undefined;
  Object.defineProperty(object, key, {
    get() {
      if (value === EVALUATING) {
        return;
      }
      if (value === undefined) {
        value = EVALUATING;
        value = getter();
      }
      return value;
    },
    set(v) {
      Object.defineProperty(object, key, {
        value: v
      });
    },
    configurable: true
  });
}
function assignProp(target, prop, value) {
  Object.defineProperty(target, prop, {
    value,
    writable: true,
    enumerable: true,
    configurable: true
  });
}
function mergeDefs(...defs) {
  const mergedDescriptors = {};
  for (const def of defs) {
    const descriptors = Object.getOwnPropertyDescriptors(def);
    Object.assign(mergedDescriptors, descriptors);
  }
  return Object.defineProperties({}, mergedDescriptors);
}
function esc(str) {
  return JSON.stringify(str);
}
function slugify(input) {
  return input.toLowerCase().trim().replace(/[^\w\s-]/g, "").replace(/[\s_-]+/g, "-").replace(/^-+|-+$/g, "");
}
var captureStackTrace = "captureStackTrace" in Error ? Error.captureStackTrace : (..._args) => {};
function isObject(data) {
  return typeof data === "object" && data !== null && !Array.isArray(data);
}
var allowsEval = /* @__PURE__ */ cached(() => {
  if (globalConfig.jitless) {
    return false;
  }
  if (typeof navigator !== "undefined" && navigator?.userAgent?.includes("Cloudflare")) {
    return false;
  }
  try {
    const F = Function;
    new F("");
    return true;
  } catch (_) {
    return false;
  }
});
function isPlainObject(o) {
  if (isObject(o) === false)
    return false;
  const ctor = o.constructor;
  if (ctor === undefined)
    return true;
  if (typeof ctor !== "function")
    return true;
  const prot = ctor.prototype;
  if (isObject(prot) === false)
    return false;
  if (Object.prototype.hasOwnProperty.call(prot, "isPrototypeOf") === false) {
    return false;
  }
  return true;
}
function shallowClone(o) {
  if (isPlainObject(o))
    return { ...o };
  if (Array.isArray(o))
    return [...o];
  if (o instanceof Map)
    return new Map(o);
  if (o instanceof Set)
    return new Set(o);
  return o;
}
var propertyKeyTypes = /* @__PURE__ */ new Set(["string", "number", "symbol"]);
function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function clone(inst, def, params) {
  const cl = new inst._zod.constr(def ?? inst._zod.def);
  if (!def || params?.parent)
    cl._zod.parent = inst;
  return cl;
}
function normalizeParams(_params) {
  const params = _params;
  if (!params)
    return {};
  if (typeof params === "string")
    return { error: () => params };
  if (params?.message !== undefined) {
    if (params?.error !== undefined)
      throw new Error("Cannot specify both `message` and `error` params");
    params.error = params.message;
  }
  delete params.message;
  if (typeof params.error === "string")
    return { ...params, error: () => params.error };
  return params;
}
function optionalKeys(shape) {
  return Object.keys(shape).filter((k) => {
    return shape[k]._zod.optin === "optional" && shape[k]._zod.optout === "optional";
  });
}
var NUMBER_FORMAT_RANGES = {
  safeint: [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
  int32: [-2147483648, 2147483647],
  uint32: [0, 4294967295],
  float32: [-340282346638528860000000000000000000000, 340282346638528860000000000000000000000],
  float64: [-Number.MAX_VALUE, Number.MAX_VALUE]
};
function pick(schema, mask) {
  const currDef = schema._zod.def;
  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(".pick() cannot be used on object schemas containing refinements");
  }
  const def = mergeDefs(schema._zod.def, {
    get shape() {
      const newShape = {};
      for (const key in mask) {
        if (!(key in currDef.shape)) {
          throw new Error(`Unrecognized key: "${key}"`);
        }
        if (!mask[key])
          continue;
        newShape[key] = currDef.shape[key];
      }
      assignProp(this, "shape", newShape);
      return newShape;
    },
    checks: []
  });
  return clone(schema, def);
}
function omit(schema, mask) {
  const currDef = schema._zod.def;
  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(".omit() cannot be used on object schemas containing refinements");
  }
  const def = mergeDefs(schema._zod.def, {
    get shape() {
      const newShape = { ...schema._zod.def.shape };
      for (const key in mask) {
        if (!(key in currDef.shape)) {
          throw new Error(`Unrecognized key: "${key}"`);
        }
        if (!mask[key])
          continue;
        delete newShape[key];
      }
      assignProp(this, "shape", newShape);
      return newShape;
    },
    checks: []
  });
  return clone(schema, def);
}
function extend(schema, shape) {
  if (!isPlainObject(shape)) {
    throw new Error("Invalid input to extend: expected a plain object");
  }
  const checks = schema._zod.def.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    const existingShape = schema._zod.def.shape;
    for (const key in shape) {
      if (Object.getOwnPropertyDescriptor(existingShape, key) !== undefined) {
        throw new Error("Cannot overwrite keys on object schemas containing refinements. Use `.safeExtend()` instead.");
      }
    }
  }
  const def = mergeDefs(schema._zod.def, {
    get shape() {
      const _shape = { ...schema._zod.def.shape, ...shape };
      assignProp(this, "shape", _shape);
      return _shape;
    }
  });
  return clone(schema, def);
}
function safeExtend(schema, shape) {
  if (!isPlainObject(shape)) {
    throw new Error("Invalid input to safeExtend: expected a plain object");
  }
  const def = mergeDefs(schema._zod.def, {
    get shape() {
      const _shape = { ...schema._zod.def.shape, ...shape };
      assignProp(this, "shape", _shape);
      return _shape;
    }
  });
  return clone(schema, def);
}
function merge(a, b) {
  if (a._zod.def.checks?.length) {
    throw new Error(".merge() cannot be used on object schemas containing refinements. Use .safeExtend() instead.");
  }
  const def = mergeDefs(a._zod.def, {
    get shape() {
      const _shape = { ...a._zod.def.shape, ...b._zod.def.shape };
      assignProp(this, "shape", _shape);
      return _shape;
    },
    get catchall() {
      return b._zod.def.catchall;
    },
    checks: b._zod.def.checks ?? []
  });
  return clone(a, def);
}
function partial(Class, schema, mask) {
  const currDef = schema._zod.def;
  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(".partial() cannot be used on object schemas containing refinements");
  }
  const def = mergeDefs(schema._zod.def, {
    get shape() {
      const oldShape = schema._zod.def.shape;
      const shape = { ...oldShape };
      if (mask) {
        for (const key in mask) {
          if (!(key in oldShape)) {
            throw new Error(`Unrecognized key: "${key}"`);
          }
          if (!mask[key])
            continue;
          shape[key] = Class ? new Class({
            type: "optional",
            innerType: oldShape[key]
          }) : oldShape[key];
        }
      } else {
        for (const key in oldShape) {
          shape[key] = Class ? new Class({
            type: "optional",
            innerType: oldShape[key]
          }) : oldShape[key];
        }
      }
      assignProp(this, "shape", shape);
      return shape;
    },
    checks: []
  });
  return clone(schema, def);
}
function required(Class, schema, mask) {
  const def = mergeDefs(schema._zod.def, {
    get shape() {
      const oldShape = schema._zod.def.shape;
      const shape = { ...oldShape };
      if (mask) {
        for (const key in mask) {
          if (!(key in shape)) {
            throw new Error(`Unrecognized key: "${key}"`);
          }
          if (!mask[key])
            continue;
          shape[key] = new Class({
            type: "nonoptional",
            innerType: oldShape[key]
          });
        }
      } else {
        for (const key in oldShape) {
          shape[key] = new Class({
            type: "nonoptional",
            innerType: oldShape[key]
          });
        }
      }
      assignProp(this, "shape", shape);
      return shape;
    }
  });
  return clone(schema, def);
}
function aborted(x, startIndex = 0) {
  if (x.aborted === true)
    return true;
  for (let i = startIndex;i < x.issues.length; i++) {
    if (x.issues[i]?.continue !== true) {
      return true;
    }
  }
  return false;
}
function explicitlyAborted(x, startIndex = 0) {
  if (x.aborted === true)
    return true;
  for (let i = startIndex;i < x.issues.length; i++) {
    if (x.issues[i]?.continue === false) {
      return true;
    }
  }
  return false;
}
function prefixIssues(path, issues) {
  return issues.map((iss) => {
    var _a;
    (_a = iss).path ?? (_a.path = []);
    iss.path.unshift(path);
    return iss;
  });
}
function unwrapMessage(message) {
  return typeof message === "string" ? message : message?.message;
}
function finalizeIssue(iss, ctx, config) {
  const message = iss.message ? iss.message : unwrapMessage(iss.inst?._zod.def?.error?.(iss)) ?? unwrapMessage(ctx?.error?.(iss)) ?? unwrapMessage(config.customError?.(iss)) ?? unwrapMessage(config.localeError?.(iss)) ?? "Invalid input";
  const { inst: _inst, continue: _continue, input: _input, ...rest } = iss;
  rest.path ?? (rest.path = []);
  rest.message = message;
  if (ctx?.reportInput) {
    rest.input = _input;
  }
  return rest;
}
function getLengthableOrigin(input) {
  if (Array.isArray(input))
    return "array";
  if (typeof input === "string")
    return "string";
  return "unknown";
}
function issue(...args) {
  const [iss, input, inst] = args;
  if (typeof iss === "string") {
    return {
      message: iss,
      code: "custom",
      input,
      inst
    };
  }
  return { ...iss };
}

// ../ts-spaces/burogusaito-2/node_modules/zod/v4/core/errors.js
var initializer = (inst, def) => {
  inst.name = "$ZodError";
  Object.defineProperty(inst, "_zod", {
    value: inst._zod,
    enumerable: false
  });
  Object.defineProperty(inst, "issues", {
    value: def,
    enumerable: false
  });
  inst.message = JSON.stringify(def, jsonStringifyReplacer, 2);
  Object.defineProperty(inst, "toString", {
    value: () => inst.message,
    enumerable: false
  });
};
var $ZodError = $constructor("$ZodError", initializer);
var $ZodRealError = $constructor("$ZodError", initializer, { Parent: Error });
function flattenError(error, mapper = (issue) => issue.message) {
  const fieldErrors = {};
  const formErrors = [];
  for (const sub of error.issues) {
    if (sub.path.length > 0) {
      fieldErrors[sub.path[0]] = fieldErrors[sub.path[0]] || [];
      fieldErrors[sub.path[0]].push(mapper(sub));
    } else {
      formErrors.push(mapper(sub));
    }
  }
  return { formErrors, fieldErrors };
}
function formatError(error, mapper = (issue) => issue.message) {
  const fieldErrors = { _errors: [] };
  const processError = (error, path = []) => {
    for (const issue of error.issues) {
      if (issue.code === "invalid_union" && issue.errors.length) {
        issue.errors.map((issues) => processError({ issues }, [...path, ...issue.path]));
      } else if (issue.code === "invalid_key") {
        processError({ issues: issue.issues }, [...path, ...issue.path]);
      } else if (issue.code === "invalid_element") {
        processError({ issues: issue.issues }, [...path, ...issue.path]);
      } else {
        const fullpath = [...path, ...issue.path];
        if (fullpath.length === 0) {
          fieldErrors._errors.push(mapper(issue));
        } else {
          let curr = fieldErrors;
          let i = 0;
          while (i < fullpath.length) {
            const el = fullpath[i];
            const terminal = i === fullpath.length - 1;
            if (!terminal) {
              curr[el] = curr[el] || { _errors: [] };
            } else {
              curr[el] = curr[el] || { _errors: [] };
              curr[el]._errors.push(mapper(issue));
            }
            curr = curr[el];
            i++;
          }
        }
      }
    }
  };
  processError(error);
  return fieldErrors;
}

// ../ts-spaces/burogusaito-2/node_modules/zod/v4/core/parse.js
var _parse = (_Err) => (schema, value, _ctx, _params) => {
  const ctx = _ctx ? { ..._ctx, async: false } : { async: false };
  const result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise) {
    throw new $ZodAsyncError;
  }
  if (result.issues.length) {
    const e = new (_params?.Err ?? _Err)(result.issues.map((iss) => finalizeIssue(iss, ctx, config())));
    captureStackTrace(e, _params?.callee);
    throw e;
  }
  return result.value;
};
var _parseAsync = (_Err) => async (schema, value, _ctx, params) => {
  const ctx = _ctx ? { ..._ctx, async: true } : { async: true };
  let result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise)
    result = await result;
  if (result.issues.length) {
    const e = new (params?.Err ?? _Err)(result.issues.map((iss) => finalizeIssue(iss, ctx, config())));
    captureStackTrace(e, params?.callee);
    throw e;
  }
  return result.value;
};
var _safeParse = (_Err) => (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, async: false } : { async: false };
  const result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise) {
    throw new $ZodAsyncError;
  }
  return result.issues.length ? {
    success: false,
    error: new (_Err ?? $ZodError)(result.issues.map((iss) => finalizeIssue(iss, ctx, config())))
  } : { success: true, data: result.value };
};
var safeParse = /* @__PURE__ */ _safeParse($ZodRealError);
var _safeParseAsync = (_Err) => async (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, async: true } : { async: true };
  let result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise)
    result = await result;
  return result.issues.length ? {
    success: false,
    error: new _Err(result.issues.map((iss) => finalizeIssue(iss, ctx, config())))
  } : { success: true, data: result.value };
};
var safeParseAsync = /* @__PURE__ */ _safeParseAsync($ZodRealError);
var _encode = (_Err) => (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
  return _parse(_Err)(schema, value, ctx);
};
var _decode = (_Err) => (schema, value, _ctx) => {
  return _parse(_Err)(schema, value, _ctx);
};
var _encodeAsync = (_Err) => async (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
  return _parseAsync(_Err)(schema, value, ctx);
};
var _decodeAsync = (_Err) => async (schema, value, _ctx) => {
  return _parseAsync(_Err)(schema, value, _ctx);
};
var _safeEncode = (_Err) => (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
  return _safeParse(_Err)(schema, value, ctx);
};
var _safeDecode = (_Err) => (schema, value, _ctx) => {
  return _safeParse(_Err)(schema, value, _ctx);
};
var _safeEncodeAsync = (_Err) => async (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
  return _safeParseAsync(_Err)(schema, value, ctx);
};
var _safeDecodeAsync = (_Err) => async (schema, value, _ctx) => {
  return _safeParseAsync(_Err)(schema, value, _ctx);
};
// ../ts-spaces/burogusaito-2/node_modules/zod/v4/core/regexes.js
var cuid = /^[cC][0-9a-z]{6,}$/;
var cuid2 = /^[0-9a-z]+$/;
var ulid = /^[0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{26}$/;
var xid = /^[0-9a-vA-V]{20}$/;
var ksuid = /^[A-Za-z0-9]{27}$/;
var nanoid = /^[a-zA-Z0-9_-]{21}$/;
var duration = /^P(?:(\d+W)|(?!.*W)(?=\d|T\d)(\d+Y)?(\d+M)?(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+([.,]\d+)?S)?)?)$/;
var guid = /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/;
var uuid = (version) => {
  if (!version)
    return /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/;
  return new RegExp(`^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-${version}[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12})$`);
};
var email = /^(?!\.)(?!.*\.\.)([A-Za-z0-9_'+\-\.]*)[A-Za-z0-9_+-]@([A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$/;
var _emoji = `^(\\p{Extended_Pictographic}|\\p{Emoji_Component})+$`;
function emoji() {
  return new RegExp(_emoji, "u");
}
var ipv4 = /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])$/;
var ipv6 = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))$/;
var cidrv4 = /^((25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\/([0-9]|[1-2][0-9]|3[0-2])$/;
var cidrv6 = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|::|([0-9a-fA-F]{1,4})?::([0-9a-fA-F]{1,4}:?){0,6})\/(12[0-8]|1[01][0-9]|[1-9]?[0-9])$/;
var base64 = /^$|^(?:[0-9a-zA-Z+/]{4})*(?:(?:[0-9a-zA-Z+/]{2}==)|(?:[0-9a-zA-Z+/]{3}=))?$/;
var base64url = /^[A-Za-z0-9_-]*$/;
var httpProtocol = /^https?$/;
var e164 = /^\+[1-9]\d{6,14}$/;
var dateSource = `(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))`;
var date = /* @__PURE__ */ new RegExp(`^${dateSource}$`);
function timeSource(args) {
  const hhmm = `(?:[01]\\d|2[0-3]):[0-5]\\d`;
  const regex = typeof args.precision === "number" ? args.precision === -1 ? `${hhmm}` : args.precision === 0 ? `${hhmm}:[0-5]\\d` : `${hhmm}:[0-5]\\d\\.\\d{${args.precision}}` : `${hhmm}(?::[0-5]\\d(?:\\.\\d+)?)?`;
  return regex;
}
function time(args) {
  return new RegExp(`^${timeSource(args)}$`);
}
function datetime(args) {
  const time = timeSource({ precision: args.precision });
  const opts = ["Z"];
  if (args.local)
    opts.push("");
  if (args.offset)
    opts.push(`([+-](?:[01]\\d|2[0-3]):[0-5]\\d)`);
  const timeRegex = `${time}(?:${opts.join("|")})`;
  return new RegExp(`^${dateSource}T(?:${timeRegex})$`);
}
var string = (params) => {
  const regex = params ? `[\\s\\S]{${params?.minimum ?? 0},${params?.maximum ?? ""}}` : `[\\s\\S]*`;
  return new RegExp(`^${regex}$`);
};
var integer2 = /^-?\d+$/;
var number = /^-?\d+(?:\.\d+)?$/;
var boolean = /^(?:true|false)$/i;
var _null = /^null$/i;
var lowercase = /^[^A-Z]*$/;
var uppercase = /^[^a-z]*$/;

// ../ts-spaces/burogusaito-2/node_modules/zod/v4/core/checks.js
var $ZodCheck = /* @__PURE__ */ $constructor("$ZodCheck", (inst, def) => {
  var _a;
  inst._zod ?? (inst._zod = {});
  inst._zod.def = def;
  (_a = inst._zod).onattach ?? (_a.onattach = []);
});
var numericOriginMap = {
  number: "number",
  bigint: "bigint",
  object: "date"
};
var $ZodCheckLessThan = /* @__PURE__ */ $constructor("$ZodCheckLessThan", (inst, def) => {
  $ZodCheck.init(inst, def);
  const origin = numericOriginMap[typeof def.value];
  inst._zod.onattach.push((inst) => {
    const bag = inst._zod.bag;
    const curr = (def.inclusive ? bag.maximum : bag.exclusiveMaximum) ?? Number.POSITIVE_INFINITY;
    if (def.value < curr) {
      if (def.inclusive)
        bag.maximum = def.value;
      else
        bag.exclusiveMaximum = def.value;
    }
  });
  inst._zod.check = (payload) => {
    if (def.inclusive ? payload.value <= def.value : payload.value < def.value) {
      return;
    }
    payload.issues.push({
      origin,
      code: "too_big",
      maximum: typeof def.value === "object" ? def.value.getTime() : def.value,
      input: payload.value,
      inclusive: def.inclusive,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckGreaterThan = /* @__PURE__ */ $constructor("$ZodCheckGreaterThan", (inst, def) => {
  $ZodCheck.init(inst, def);
  const origin = numericOriginMap[typeof def.value];
  inst._zod.onattach.push((inst) => {
    const bag = inst._zod.bag;
    const curr = (def.inclusive ? bag.minimum : bag.exclusiveMinimum) ?? Number.NEGATIVE_INFINITY;
    if (def.value > curr) {
      if (def.inclusive)
        bag.minimum = def.value;
      else
        bag.exclusiveMinimum = def.value;
    }
  });
  inst._zod.check = (payload) => {
    if (def.inclusive ? payload.value >= def.value : payload.value > def.value) {
      return;
    }
    payload.issues.push({
      origin,
      code: "too_small",
      minimum: typeof def.value === "object" ? def.value.getTime() : def.value,
      input: payload.value,
      inclusive: def.inclusive,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckMultipleOf = /* @__PURE__ */ $constructor("$ZodCheckMultipleOf", (inst, def) => {
  $ZodCheck.init(inst, def);
  inst._zod.onattach.push((inst) => {
    var _a;
    (_a = inst._zod.bag).multipleOf ?? (_a.multipleOf = def.value);
  });
  inst._zod.check = (payload) => {
    if (typeof payload.value !== typeof def.value)
      throw new Error("Cannot mix number and bigint in multiple_of check.");
    const isMultiple = typeof payload.value === "bigint" ? payload.value % def.value === BigInt(0) : floatSafeRemainder(payload.value, def.value) === 0;
    if (isMultiple)
      return;
    payload.issues.push({
      origin: typeof payload.value,
      code: "not_multiple_of",
      divisor: def.value,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckNumberFormat = /* @__PURE__ */ $constructor("$ZodCheckNumberFormat", (inst, def) => {
  $ZodCheck.init(inst, def);
  def.format = def.format || "float64";
  const isInt = def.format?.includes("int");
  const origin = isInt ? "int" : "number";
  const [minimum, maximum] = NUMBER_FORMAT_RANGES[def.format];
  inst._zod.onattach.push((inst) => {
    const bag = inst._zod.bag;
    bag.format = def.format;
    bag.minimum = minimum;
    bag.maximum = maximum;
    if (isInt)
      bag.pattern = integer2;
  });
  inst._zod.check = (payload) => {
    const input = payload.value;
    if (isInt) {
      if (!Number.isInteger(input)) {
        payload.issues.push({
          expected: origin,
          format: def.format,
          code: "invalid_type",
          continue: false,
          input,
          inst
        });
        return;
      }
      if (!Number.isSafeInteger(input)) {
        if (input > 0) {
          payload.issues.push({
            input,
            code: "too_big",
            maximum: Number.MAX_SAFE_INTEGER,
            note: "Integers must be within the safe integer range.",
            inst,
            origin,
            inclusive: true,
            continue: !def.abort
          });
        } else {
          payload.issues.push({
            input,
            code: "too_small",
            minimum: Number.MIN_SAFE_INTEGER,
            note: "Integers must be within the safe integer range.",
            inst,
            origin,
            inclusive: true,
            continue: !def.abort
          });
        }
        return;
      }
    }
    if (input < minimum) {
      payload.issues.push({
        origin: "number",
        input,
        code: "too_small",
        minimum,
        inclusive: true,
        inst,
        continue: !def.abort
      });
    }
    if (input > maximum) {
      payload.issues.push({
        origin: "number",
        input,
        code: "too_big",
        maximum,
        inclusive: true,
        inst,
        continue: !def.abort
      });
    }
  };
});
var $ZodCheckMaxLength = /* @__PURE__ */ $constructor("$ZodCheckMaxLength", (inst, def) => {
  var _a;
  $ZodCheck.init(inst, def);
  (_a = inst._zod.def).when ?? (_a.when = (payload) => {
    const val = payload.value;
    return !nullish(val) && val.length !== undefined;
  });
  inst._zod.onattach.push((inst) => {
    const curr = inst._zod.bag.maximum ?? Number.POSITIVE_INFINITY;
    if (def.maximum < curr)
      inst._zod.bag.maximum = def.maximum;
  });
  inst._zod.check = (payload) => {
    const input = payload.value;
    const length = input.length;
    if (length <= def.maximum)
      return;
    const origin = getLengthableOrigin(input);
    payload.issues.push({
      origin,
      code: "too_big",
      maximum: def.maximum,
      inclusive: true,
      input,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckMinLength = /* @__PURE__ */ $constructor("$ZodCheckMinLength", (inst, def) => {
  var _a;
  $ZodCheck.init(inst, def);
  (_a = inst._zod.def).when ?? (_a.when = (payload) => {
    const val = payload.value;
    return !nullish(val) && val.length !== undefined;
  });
  inst._zod.onattach.push((inst) => {
    const curr = inst._zod.bag.minimum ?? Number.NEGATIVE_INFINITY;
    if (def.minimum > curr)
      inst._zod.bag.minimum = def.minimum;
  });
  inst._zod.check = (payload) => {
    const input = payload.value;
    const length = input.length;
    if (length >= def.minimum)
      return;
    const origin = getLengthableOrigin(input);
    payload.issues.push({
      origin,
      code: "too_small",
      minimum: def.minimum,
      inclusive: true,
      input,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckLengthEquals = /* @__PURE__ */ $constructor("$ZodCheckLengthEquals", (inst, def) => {
  var _a;
  $ZodCheck.init(inst, def);
  (_a = inst._zod.def).when ?? (_a.when = (payload) => {
    const val = payload.value;
    return !nullish(val) && val.length !== undefined;
  });
  inst._zod.onattach.push((inst) => {
    const bag = inst._zod.bag;
    bag.minimum = def.length;
    bag.maximum = def.length;
    bag.length = def.length;
  });
  inst._zod.check = (payload) => {
    const input = payload.value;
    const length = input.length;
    if (length === def.length)
      return;
    const origin = getLengthableOrigin(input);
    const tooBig = length > def.length;
    payload.issues.push({
      origin,
      ...tooBig ? { code: "too_big", maximum: def.length } : { code: "too_small", minimum: def.length },
      inclusive: true,
      exact: true,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckStringFormat = /* @__PURE__ */ $constructor("$ZodCheckStringFormat", (inst, def) => {
  var _a, _b;
  $ZodCheck.init(inst, def);
  inst._zod.onattach.push((inst) => {
    const bag = inst._zod.bag;
    bag.format = def.format;
    if (def.pattern) {
      bag.patterns ?? (bag.patterns = new Set);
      bag.patterns.add(def.pattern);
    }
  });
  if (def.pattern)
    (_a = inst._zod).check ?? (_a.check = (payload) => {
      def.pattern.lastIndex = 0;
      if (def.pattern.test(payload.value))
        return;
      payload.issues.push({
        origin: "string",
        code: "invalid_format",
        format: def.format,
        input: payload.value,
        ...def.pattern ? { pattern: def.pattern.toString() } : {},
        inst,
        continue: !def.abort
      });
    });
  else
    (_b = inst._zod).check ?? (_b.check = () => {});
});
var $ZodCheckRegex = /* @__PURE__ */ $constructor("$ZodCheckRegex", (inst, def) => {
  $ZodCheckStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    def.pattern.lastIndex = 0;
    if (def.pattern.test(payload.value))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "regex",
      input: payload.value,
      pattern: def.pattern.toString(),
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckLowerCase = /* @__PURE__ */ $constructor("$ZodCheckLowerCase", (inst, def) => {
  def.pattern ?? (def.pattern = lowercase);
  $ZodCheckStringFormat.init(inst, def);
});
var $ZodCheckUpperCase = /* @__PURE__ */ $constructor("$ZodCheckUpperCase", (inst, def) => {
  def.pattern ?? (def.pattern = uppercase);
  $ZodCheckStringFormat.init(inst, def);
});
var $ZodCheckIncludes = /* @__PURE__ */ $constructor("$ZodCheckIncludes", (inst, def) => {
  $ZodCheck.init(inst, def);
  const escapedRegex = escapeRegex(def.includes);
  const pattern = new RegExp(typeof def.position === "number" ? `^.{${def.position}}${escapedRegex}` : escapedRegex);
  def.pattern = pattern;
  inst._zod.onattach.push((inst) => {
    const bag = inst._zod.bag;
    bag.patterns ?? (bag.patterns = new Set);
    bag.patterns.add(pattern);
  });
  inst._zod.check = (payload) => {
    if (payload.value.includes(def.includes, def.position))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "includes",
      includes: def.includes,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckStartsWith = /* @__PURE__ */ $constructor("$ZodCheckStartsWith", (inst, def) => {
  $ZodCheck.init(inst, def);
  const pattern = new RegExp(`^${escapeRegex(def.prefix)}.*`);
  def.pattern ?? (def.pattern = pattern);
  inst._zod.onattach.push((inst) => {
    const bag = inst._zod.bag;
    bag.patterns ?? (bag.patterns = new Set);
    bag.patterns.add(pattern);
  });
  inst._zod.check = (payload) => {
    if (payload.value.startsWith(def.prefix))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "starts_with",
      prefix: def.prefix,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckEndsWith = /* @__PURE__ */ $constructor("$ZodCheckEndsWith", (inst, def) => {
  $ZodCheck.init(inst, def);
  const pattern = new RegExp(`.*${escapeRegex(def.suffix)}$`);
  def.pattern ?? (def.pattern = pattern);
  inst._zod.onattach.push((inst) => {
    const bag = inst._zod.bag;
    bag.patterns ?? (bag.patterns = new Set);
    bag.patterns.add(pattern);
  });
  inst._zod.check = (payload) => {
    if (payload.value.endsWith(def.suffix))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "ends_with",
      suffix: def.suffix,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckOverwrite = /* @__PURE__ */ $constructor("$ZodCheckOverwrite", (inst, def) => {
  $ZodCheck.init(inst, def);
  inst._zod.check = (payload) => {
    payload.value = def.tx(payload.value);
  };
});

// ../ts-spaces/burogusaito-2/node_modules/zod/v4/core/doc.js
class Doc {
  constructor(args = []) {
    this.content = [];
    this.indent = 0;
    if (this)
      this.args = args;
  }
  indented(fn) {
    this.indent += 1;
    fn(this);
    this.indent -= 1;
  }
  write(arg) {
    if (typeof arg === "function") {
      arg(this, { execution: "sync" });
      arg(this, { execution: "async" });
      return;
    }
    const content = arg;
    const lines = content.split(`
`).filter((x) => x);
    const minIndent = Math.min(...lines.map((x) => x.length - x.trimStart().length));
    const dedented = lines.map((x) => x.slice(minIndent)).map((x) => " ".repeat(this.indent * 2) + x);
    for (const line of dedented) {
      this.content.push(line);
    }
  }
  compile() {
    const F = Function;
    const args = this?.args;
    const content = this?.content ?? [``];
    const lines = [...content.map((x) => `  ${x}`)];
    return new F(...args, lines.join(`
`));
  }
}

// ../ts-spaces/burogusaito-2/node_modules/zod/v4/core/versions.js
var version2 = {
  major: 4,
  minor: 4,
  patch: 3
};

// ../ts-spaces/burogusaito-2/node_modules/zod/v4/core/schemas.js
var $ZodType = /* @__PURE__ */ $constructor("$ZodType", (inst, def) => {
  var _a;
  inst ?? (inst = {});
  inst._zod.def = def;
  inst._zod.bag = inst._zod.bag || {};
  inst._zod.version = version2;
  const checks = [...inst._zod.def.checks ?? []];
  if (inst._zod.traits.has("$ZodCheck")) {
    checks.unshift(inst);
  }
  for (const ch of checks) {
    for (const fn of ch._zod.onattach) {
      fn(inst);
    }
  }
  if (checks.length === 0) {
    (_a = inst._zod).deferred ?? (_a.deferred = []);
    inst._zod.deferred?.push(() => {
      inst._zod.run = inst._zod.parse;
    });
  } else {
    const runChecks = (payload, checks, ctx) => {
      let isAborted = aborted(payload);
      let asyncResult;
      for (const ch of checks) {
        if (ch._zod.def.when) {
          if (explicitlyAborted(payload))
            continue;
          const shouldRun = ch._zod.def.when(payload);
          if (!shouldRun)
            continue;
        } else if (isAborted) {
          continue;
        }
        const currLen = payload.issues.length;
        const _ = ch._zod.check(payload);
        if (_ instanceof Promise && ctx?.async === false) {
          throw new $ZodAsyncError;
        }
        if (asyncResult || _ instanceof Promise) {
          asyncResult = (asyncResult ?? Promise.resolve()).then(async () => {
            await _;
            const nextLen = payload.issues.length;
            if (nextLen === currLen)
              return;
            if (!isAborted)
              isAborted = aborted(payload, currLen);
          });
        } else {
          const nextLen = payload.issues.length;
          if (nextLen === currLen)
            continue;
          if (!isAborted)
            isAborted = aborted(payload, currLen);
        }
      }
      if (asyncResult) {
        return asyncResult.then(() => {
          return payload;
        });
      }
      return payload;
    };
    const handleCanaryResult = (canary, payload, ctx) => {
      if (aborted(canary)) {
        canary.aborted = true;
        return canary;
      }
      const checkResult = runChecks(payload, checks, ctx);
      if (checkResult instanceof Promise) {
        if (ctx.async === false)
          throw new $ZodAsyncError;
        return checkResult.then((checkResult) => inst._zod.parse(checkResult, ctx));
      }
      return inst._zod.parse(checkResult, ctx);
    };
    inst._zod.run = (payload, ctx) => {
      if (ctx.skipChecks) {
        return inst._zod.parse(payload, ctx);
      }
      if (ctx.direction === "backward") {
        const canary = inst._zod.parse({ value: payload.value, issues: [] }, { ...ctx, skipChecks: true });
        if (canary instanceof Promise) {
          return canary.then((canary) => {
            return handleCanaryResult(canary, payload, ctx);
          });
        }
        return handleCanaryResult(canary, payload, ctx);
      }
      const result = inst._zod.parse(payload, ctx);
      if (result instanceof Promise) {
        if (ctx.async === false)
          throw new $ZodAsyncError;
        return result.then((result) => runChecks(result, checks, ctx));
      }
      return runChecks(result, checks, ctx);
    };
  }
  defineLazy(inst, "~standard", () => ({
    validate: (value) => {
      try {
        const r = safeParse(inst, value);
        return r.success ? { value: r.data } : { issues: r.error?.issues };
      } catch (_) {
        return safeParseAsync(inst, value).then((r) => r.success ? { value: r.data } : { issues: r.error?.issues });
      }
    },
    vendor: "zod",
    version: 1
  }));
});
var $ZodString = /* @__PURE__ */ $constructor("$ZodString", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = [...inst?._zod.bag?.patterns ?? []].pop() ?? string(inst._zod.bag);
  inst._zod.parse = (payload, _) => {
    if (def.coerce)
      try {
        payload.value = String(payload.value);
      } catch (_) {}
    if (typeof payload.value === "string")
      return payload;
    payload.issues.push({
      expected: "string",
      code: "invalid_type",
      input: payload.value,
      inst
    });
    return payload;
  };
});
var $ZodStringFormat = /* @__PURE__ */ $constructor("$ZodStringFormat", (inst, def) => {
  $ZodCheckStringFormat.init(inst, def);
  $ZodString.init(inst, def);
});
var $ZodGUID = /* @__PURE__ */ $constructor("$ZodGUID", (inst, def) => {
  def.pattern ?? (def.pattern = guid);
  $ZodStringFormat.init(inst, def);
});
var $ZodUUID = /* @__PURE__ */ $constructor("$ZodUUID", (inst, def) => {
  if (def.version) {
    const versionMap = {
      v1: 1,
      v2: 2,
      v3: 3,
      v4: 4,
      v5: 5,
      v6: 6,
      v7: 7,
      v8: 8
    };
    const v = versionMap[def.version];
    if (v === undefined)
      throw new Error(`Invalid UUID version: "${def.version}"`);
    def.pattern ?? (def.pattern = uuid(v));
  } else
    def.pattern ?? (def.pattern = uuid());
  $ZodStringFormat.init(inst, def);
});
var $ZodEmail = /* @__PURE__ */ $constructor("$ZodEmail", (inst, def) => {
  def.pattern ?? (def.pattern = email);
  $ZodStringFormat.init(inst, def);
});
var $ZodURL = /* @__PURE__ */ $constructor("$ZodURL", (inst, def) => {
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    try {
      const trimmed = payload.value.trim();
      if (!def.normalize && def.protocol?.source === httpProtocol.source) {
        if (!/^https?:\/\//i.test(trimmed)) {
          payload.issues.push({
            code: "invalid_format",
            format: "url",
            note: "Invalid URL format",
            input: payload.value,
            inst,
            continue: !def.abort
          });
          return;
        }
      }
      const url = new URL(trimmed);
      if (def.hostname) {
        def.hostname.lastIndex = 0;
        if (!def.hostname.test(url.hostname)) {
          payload.issues.push({
            code: "invalid_format",
            format: "url",
            note: "Invalid hostname",
            pattern: def.hostname.source,
            input: payload.value,
            inst,
            continue: !def.abort
          });
        }
      }
      if (def.protocol) {
        def.protocol.lastIndex = 0;
        if (!def.protocol.test(url.protocol.endsWith(":") ? url.protocol.slice(0, -1) : url.protocol)) {
          payload.issues.push({
            code: "invalid_format",
            format: "url",
            note: "Invalid protocol",
            pattern: def.protocol.source,
            input: payload.value,
            inst,
            continue: !def.abort
          });
        }
      }
      if (def.normalize) {
        payload.value = url.href;
      } else {
        payload.value = trimmed;
      }
      return;
    } catch (_) {
      payload.issues.push({
        code: "invalid_format",
        format: "url",
        input: payload.value,
        inst,
        continue: !def.abort
      });
    }
  };
});
var $ZodEmoji = /* @__PURE__ */ $constructor("$ZodEmoji", (inst, def) => {
  def.pattern ?? (def.pattern = emoji());
  $ZodStringFormat.init(inst, def);
});
var $ZodNanoID = /* @__PURE__ */ $constructor("$ZodNanoID", (inst, def) => {
  def.pattern ?? (def.pattern = nanoid);
  $ZodStringFormat.init(inst, def);
});
var $ZodCUID = /* @__PURE__ */ $constructor("$ZodCUID", (inst, def) => {
  def.pattern ?? (def.pattern = cuid);
  $ZodStringFormat.init(inst, def);
});
var $ZodCUID2 = /* @__PURE__ */ $constructor("$ZodCUID2", (inst, def) => {
  def.pattern ?? (def.pattern = cuid2);
  $ZodStringFormat.init(inst, def);
});
var $ZodULID = /* @__PURE__ */ $constructor("$ZodULID", (inst, def) => {
  def.pattern ?? (def.pattern = ulid);
  $ZodStringFormat.init(inst, def);
});
var $ZodXID = /* @__PURE__ */ $constructor("$ZodXID", (inst, def) => {
  def.pattern ?? (def.pattern = xid);
  $ZodStringFormat.init(inst, def);
});
var $ZodKSUID = /* @__PURE__ */ $constructor("$ZodKSUID", (inst, def) => {
  def.pattern ?? (def.pattern = ksuid);
  $ZodStringFormat.init(inst, def);
});
var $ZodISODateTime = /* @__PURE__ */ $constructor("$ZodISODateTime", (inst, def) => {
  def.pattern ?? (def.pattern = datetime(def));
  $ZodStringFormat.init(inst, def);
});
var $ZodISODate = /* @__PURE__ */ $constructor("$ZodISODate", (inst, def) => {
  def.pattern ?? (def.pattern = date);
  $ZodStringFormat.init(inst, def);
});
var $ZodISOTime = /* @__PURE__ */ $constructor("$ZodISOTime", (inst, def) => {
  def.pattern ?? (def.pattern = time(def));
  $ZodStringFormat.init(inst, def);
});
var $ZodISODuration = /* @__PURE__ */ $constructor("$ZodISODuration", (inst, def) => {
  def.pattern ?? (def.pattern = duration);
  $ZodStringFormat.init(inst, def);
});
var $ZodIPv4 = /* @__PURE__ */ $constructor("$ZodIPv4", (inst, def) => {
  def.pattern ?? (def.pattern = ipv4);
  $ZodStringFormat.init(inst, def);
  inst._zod.bag.format = `ipv4`;
});
var $ZodIPv6 = /* @__PURE__ */ $constructor("$ZodIPv6", (inst, def) => {
  def.pattern ?? (def.pattern = ipv6);
  $ZodStringFormat.init(inst, def);
  inst._zod.bag.format = `ipv6`;
  inst._zod.check = (payload) => {
    try {
      new URL(`http://[${payload.value}]`);
    } catch {
      payload.issues.push({
        code: "invalid_format",
        format: "ipv6",
        input: payload.value,
        inst,
        continue: !def.abort
      });
    }
  };
});
var $ZodCIDRv4 = /* @__PURE__ */ $constructor("$ZodCIDRv4", (inst, def) => {
  def.pattern ?? (def.pattern = cidrv4);
  $ZodStringFormat.init(inst, def);
});
var $ZodCIDRv6 = /* @__PURE__ */ $constructor("$ZodCIDRv6", (inst, def) => {
  def.pattern ?? (def.pattern = cidrv6);
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    const parts = payload.value.split("/");
    try {
      if (parts.length !== 2)
        throw new Error;
      const [address, prefix] = parts;
      if (!prefix)
        throw new Error;
      const prefixNum = Number(prefix);
      if (`${prefixNum}` !== prefix)
        throw new Error;
      if (prefixNum < 0 || prefixNum > 128)
        throw new Error;
      new URL(`http://[${address}]`);
    } catch {
      payload.issues.push({
        code: "invalid_format",
        format: "cidrv6",
        input: payload.value,
        inst,
        continue: !def.abort
      });
    }
  };
});
function isValidBase64(data) {
  if (data === "")
    return true;
  if (/\s/.test(data))
    return false;
  if (data.length % 4 !== 0)
    return false;
  try {
    atob(data);
    return true;
  } catch {
    return false;
  }
}
var $ZodBase64 = /* @__PURE__ */ $constructor("$ZodBase64", (inst, def) => {
  def.pattern ?? (def.pattern = base64);
  $ZodStringFormat.init(inst, def);
  inst._zod.bag.contentEncoding = "base64";
  inst._zod.check = (payload) => {
    if (isValidBase64(payload.value))
      return;
    payload.issues.push({
      code: "invalid_format",
      format: "base64",
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
function isValidBase64URL(data) {
  if (!base64url.test(data))
    return false;
  const base64 = data.replace(/[-_]/g, (c) => c === "-" ? "+" : "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  return isValidBase64(padded);
}
var $ZodBase64URL = /* @__PURE__ */ $constructor("$ZodBase64URL", (inst, def) => {
  def.pattern ?? (def.pattern = base64url);
  $ZodStringFormat.init(inst, def);
  inst._zod.bag.contentEncoding = "base64url";
  inst._zod.check = (payload) => {
    if (isValidBase64URL(payload.value))
      return;
    payload.issues.push({
      code: "invalid_format",
      format: "base64url",
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodE164 = /* @__PURE__ */ $constructor("$ZodE164", (inst, def) => {
  def.pattern ?? (def.pattern = e164);
  $ZodStringFormat.init(inst, def);
});
function isValidJWT(token, algorithm = null) {
  try {
    const tokensParts = token.split(".");
    if (tokensParts.length !== 3)
      return false;
    const [header] = tokensParts;
    if (!header)
      return false;
    const parsedHeader = JSON.parse(atob(header));
    if ("typ" in parsedHeader && parsedHeader?.typ !== "JWT")
      return false;
    if (!parsedHeader.alg)
      return false;
    if (algorithm && (!("alg" in parsedHeader) || parsedHeader.alg !== algorithm))
      return false;
    return true;
  } catch {
    return false;
  }
}
var $ZodJWT = /* @__PURE__ */ $constructor("$ZodJWT", (inst, def) => {
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (isValidJWT(payload.value, def.alg))
      return;
    payload.issues.push({
      code: "invalid_format",
      format: "jwt",
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodNumber = /* @__PURE__ */ $constructor("$ZodNumber", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = inst._zod.bag.pattern ?? number;
  inst._zod.parse = (payload, _ctx) => {
    if (def.coerce)
      try {
        payload.value = Number(payload.value);
      } catch (_) {}
    const input = payload.value;
    if (typeof input === "number" && !Number.isNaN(input) && Number.isFinite(input)) {
      return payload;
    }
    const received = typeof input === "number" ? Number.isNaN(input) ? "NaN" : !Number.isFinite(input) ? "Infinity" : undefined : undefined;
    payload.issues.push({
      expected: "number",
      code: "invalid_type",
      input,
      inst,
      ...received ? { received } : {}
    });
    return payload;
  };
});
var $ZodNumberFormat = /* @__PURE__ */ $constructor("$ZodNumberFormat", (inst, def) => {
  $ZodCheckNumberFormat.init(inst, def);
  $ZodNumber.init(inst, def);
});
var $ZodBoolean = /* @__PURE__ */ $constructor("$ZodBoolean", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = boolean;
  inst._zod.parse = (payload, _ctx) => {
    if (def.coerce)
      try {
        payload.value = Boolean(payload.value);
      } catch (_) {}
    const input = payload.value;
    if (typeof input === "boolean")
      return payload;
    payload.issues.push({
      expected: "boolean",
      code: "invalid_type",
      input,
      inst
    });
    return payload;
  };
});
var $ZodNull = /* @__PURE__ */ $constructor("$ZodNull", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = _null;
  inst._zod.values = new Set([null]);
  inst._zod.parse = (payload, _ctx) => {
    const input = payload.value;
    if (input === null)
      return payload;
    payload.issues.push({
      expected: "null",
      code: "invalid_type",
      input,
      inst
    });
    return payload;
  };
});
var $ZodUnknown = /* @__PURE__ */ $constructor("$ZodUnknown", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload) => payload;
});
var $ZodNever = /* @__PURE__ */ $constructor("$ZodNever", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, _ctx) => {
    payload.issues.push({
      expected: "never",
      code: "invalid_type",
      input: payload.value,
      inst
    });
    return payload;
  };
});
function handleArrayResult(result, final, index) {
  if (result.issues.length) {
    final.issues.push(...prefixIssues(index, result.issues));
  }
  final.value[index] = result.value;
}
var $ZodArray = /* @__PURE__ */ $constructor("$ZodArray", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;
    if (!Array.isArray(input)) {
      payload.issues.push({
        expected: "array",
        code: "invalid_type",
        input,
        inst
      });
      return payload;
    }
    payload.value = Array(input.length);
    const proms = [];
    for (let i = 0;i < input.length; i++) {
      const item = input[i];
      const result = def.element._zod.run({
        value: item,
        issues: []
      }, ctx);
      if (result instanceof Promise) {
        proms.push(result.then((result) => handleArrayResult(result, payload, i)));
      } else {
        handleArrayResult(result, payload, i);
      }
    }
    if (proms.length) {
      return Promise.all(proms).then(() => payload);
    }
    return payload;
  };
});
function handlePropertyResult(result, final, key, input, isOptionalIn, isOptionalOut) {
  const isPresent = key in input;
  if (result.issues.length) {
    if (isOptionalIn && isOptionalOut && !isPresent) {
      return;
    }
    final.issues.push(...prefixIssues(key, result.issues));
  }
  if (!isPresent && !isOptionalIn) {
    if (!result.issues.length) {
      final.issues.push({
        code: "invalid_type",
        expected: "nonoptional",
        input: undefined,
        path: [key]
      });
    }
    return;
  }
  if (result.value === undefined) {
    if (isPresent) {
      final.value[key] = undefined;
    }
  } else {
    final.value[key] = result.value;
  }
}
function normalizeDef(def) {
  const keys = Object.keys(def.shape);
  for (const k of keys) {
    if (!def.shape?.[k]?._zod?.traits?.has("$ZodType")) {
      throw new Error(`Invalid element at key "${k}": expected a Zod schema`);
    }
  }
  const okeys = optionalKeys(def.shape);
  return {
    ...def,
    keys,
    keySet: new Set(keys),
    numKeys: keys.length,
    optionalKeys: new Set(okeys)
  };
}
function handleCatchall(proms, input, payload, ctx, def, inst) {
  const unrecognized = [];
  const keySet = def.keySet;
  const _catchall = def.catchall._zod;
  const t = _catchall.def.type;
  const isOptionalIn = _catchall.optin === "optional";
  const isOptionalOut = _catchall.optout === "optional";
  for (const key in input) {
    if (key === "__proto__")
      continue;
    if (keySet.has(key))
      continue;
    if (t === "never") {
      unrecognized.push(key);
      continue;
    }
    const r = _catchall.run({ value: input[key], issues: [] }, ctx);
    if (r instanceof Promise) {
      proms.push(r.then((r) => handlePropertyResult(r, payload, key, input, isOptionalIn, isOptionalOut)));
    } else {
      handlePropertyResult(r, payload, key, input, isOptionalIn, isOptionalOut);
    }
  }
  if (unrecognized.length) {
    payload.issues.push({
      code: "unrecognized_keys",
      keys: unrecognized,
      input,
      inst
    });
  }
  if (!proms.length)
    return payload;
  return Promise.all(proms).then(() => {
    return payload;
  });
}
var $ZodObject = /* @__PURE__ */ $constructor("$ZodObject", (inst, def) => {
  $ZodType.init(inst, def);
  const desc = Object.getOwnPropertyDescriptor(def, "shape");
  if (!desc?.get) {
    const sh = def.shape;
    Object.defineProperty(def, "shape", {
      get: () => {
        const newSh = { ...sh };
        Object.defineProperty(def, "shape", {
          value: newSh
        });
        return newSh;
      }
    });
  }
  const _normalized = cached(() => normalizeDef(def));
  defineLazy(inst._zod, "propValues", () => {
    const shape = def.shape;
    const propValues = {};
    for (const key in shape) {
      const field = shape[key]._zod;
      if (field.values) {
        propValues[key] ?? (propValues[key] = new Set);
        for (const v of field.values)
          propValues[key].add(v);
      }
    }
    return propValues;
  });
  const isObject2 = isObject;
  const catchall = def.catchall;
  let value;
  inst._zod.parse = (payload, ctx) => {
    value ?? (value = _normalized.value);
    const input = payload.value;
    if (!isObject2(input)) {
      payload.issues.push({
        expected: "object",
        code: "invalid_type",
        input,
        inst
      });
      return payload;
    }
    payload.value = {};
    const proms = [];
    const shape = value.shape;
    for (const key of value.keys) {
      const el = shape[key];
      const isOptionalIn = el._zod.optin === "optional";
      const isOptionalOut = el._zod.optout === "optional";
      const r = el._zod.run({ value: input[key], issues: [] }, ctx);
      if (r instanceof Promise) {
        proms.push(r.then((r) => handlePropertyResult(r, payload, key, input, isOptionalIn, isOptionalOut)));
      } else {
        handlePropertyResult(r, payload, key, input, isOptionalIn, isOptionalOut);
      }
    }
    if (!catchall) {
      return proms.length ? Promise.all(proms).then(() => payload) : payload;
    }
    return handleCatchall(proms, input, payload, ctx, _normalized.value, inst);
  };
});
var $ZodObjectJIT = /* @__PURE__ */ $constructor("$ZodObjectJIT", (inst, def) => {
  $ZodObject.init(inst, def);
  const superParse = inst._zod.parse;
  const _normalized = cached(() => normalizeDef(def));
  const generateFastpass = (shape) => {
    const doc = new Doc(["shape", "payload", "ctx"]);
    const normalized = _normalized.value;
    const parseStr = (key) => {
      const k = esc(key);
      return `shape[${k}]._zod.run({ value: input[${k}], issues: [] }, ctx)`;
    };
    doc.write(`const input = payload.value;`);
    const ids = Object.create(null);
    let counter = 0;
    for (const key of normalized.keys) {
      ids[key] = `key_${counter++}`;
    }
    doc.write(`const newResult = {};`);
    for (const key of normalized.keys) {
      const id = ids[key];
      const k = esc(key);
      const schema = shape[key];
      const isOptionalIn = schema?._zod?.optin === "optional";
      const isOptionalOut = schema?._zod?.optout === "optional";
      doc.write(`const ${id} = ${parseStr(key)};`);
      if (isOptionalIn && isOptionalOut) {
        doc.write(`
        if (${id}.issues.length) {
          if (${k} in input) {
            payload.issues = payload.issues.concat(${id}.issues.map(iss => ({
              ...iss,
              path: iss.path ? [${k}, ...iss.path] : [${k}]
            })));
          }
        }
        
        if (${id}.value === undefined) {
          if (${k} in input) {
            newResult[${k}] = undefined;
          }
        } else {
          newResult[${k}] = ${id}.value;
        }
        
      `);
      } else if (!isOptionalIn) {
        doc.write(`
        const ${id}_present = ${k} in input;
        if (${id}.issues.length) {
          payload.issues = payload.issues.concat(${id}.issues.map(iss => ({
            ...iss,
            path: iss.path ? [${k}, ...iss.path] : [${k}]
          })));
        }
        if (!${id}_present && !${id}.issues.length) {
          payload.issues.push({
            code: "invalid_type",
            expected: "nonoptional",
            input: undefined,
            path: [${k}]
          });
        }

        if (${id}_present) {
          if (${id}.value === undefined) {
            newResult[${k}] = undefined;
          } else {
            newResult[${k}] = ${id}.value;
          }
        }

      `);
      } else {
        doc.write(`
        if (${id}.issues.length) {
          payload.issues = payload.issues.concat(${id}.issues.map(iss => ({
            ...iss,
            path: iss.path ? [${k}, ...iss.path] : [${k}]
          })));
        }
        
        if (${id}.value === undefined) {
          if (${k} in input) {
            newResult[${k}] = undefined;
          }
        } else {
          newResult[${k}] = ${id}.value;
        }
        
      `);
      }
    }
    doc.write(`payload.value = newResult;`);
    doc.write(`return payload;`);
    const fn = doc.compile();
    return (payload, ctx) => fn(shape, payload, ctx);
  };
  let fastpass;
  const isObject2 = isObject;
  const jit = !globalConfig.jitless;
  const allowsEval2 = allowsEval;
  const fastEnabled = jit && allowsEval2.value;
  const catchall = def.catchall;
  let value;
  inst._zod.parse = (payload, ctx) => {
    value ?? (value = _normalized.value);
    const input = payload.value;
    if (!isObject2(input)) {
      payload.issues.push({
        expected: "object",
        code: "invalid_type",
        input,
        inst
      });
      return payload;
    }
    if (jit && fastEnabled && ctx?.async === false && ctx.jitless !== true) {
      if (!fastpass)
        fastpass = generateFastpass(def.shape);
      payload = fastpass(payload, ctx);
      if (!catchall)
        return payload;
      return handleCatchall([], input, payload, ctx, value, inst);
    }
    return superParse(payload, ctx);
  };
});
function handleUnionResults(results, final, inst, ctx) {
  for (const result of results) {
    if (result.issues.length === 0) {
      final.value = result.value;
      return final;
    }
  }
  const nonaborted = results.filter((r) => !aborted(r));
  if (nonaborted.length === 1) {
    final.value = nonaborted[0].value;
    return nonaborted[0];
  }
  final.issues.push({
    code: "invalid_union",
    input: final.value,
    inst,
    errors: results.map((result) => result.issues.map((iss) => finalizeIssue(iss, ctx, config())))
  });
  return final;
}
var $ZodUnion = /* @__PURE__ */ $constructor("$ZodUnion", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazy(inst._zod, "optin", () => def.options.some((o) => o._zod.optin === "optional") ? "optional" : undefined);
  defineLazy(inst._zod, "optout", () => def.options.some((o) => o._zod.optout === "optional") ? "optional" : undefined);
  defineLazy(inst._zod, "values", () => {
    if (def.options.every((o) => o._zod.values)) {
      return new Set(def.options.flatMap((option) => Array.from(option._zod.values)));
    }
    return;
  });
  defineLazy(inst._zod, "pattern", () => {
    if (def.options.every((o) => o._zod.pattern)) {
      const patterns = def.options.map((o) => o._zod.pattern);
      return new RegExp(`^(${patterns.map((p) => cleanRegex(p.source)).join("|")})$`);
    }
    return;
  });
  const first = def.options.length === 1 ? def.options[0]._zod.run : null;
  inst._zod.parse = (payload, ctx) => {
    if (first) {
      return first(payload, ctx);
    }
    let async = false;
    const results = [];
    for (const option of def.options) {
      const result = option._zod.run({
        value: payload.value,
        issues: []
      }, ctx);
      if (result instanceof Promise) {
        results.push(result);
        async = true;
      } else {
        if (result.issues.length === 0)
          return result;
        results.push(result);
      }
    }
    if (!async)
      return handleUnionResults(results, payload, inst, ctx);
    return Promise.all(results).then((results) => {
      return handleUnionResults(results, payload, inst, ctx);
    });
  };
});
var $ZodIntersection = /* @__PURE__ */ $constructor("$ZodIntersection", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;
    const left = def.left._zod.run({ value: input, issues: [] }, ctx);
    const right = def.right._zod.run({ value: input, issues: [] }, ctx);
    const async = left instanceof Promise || right instanceof Promise;
    if (async) {
      return Promise.all([left, right]).then(([left, right]) => {
        return handleIntersectionResults(payload, left, right);
      });
    }
    return handleIntersectionResults(payload, left, right);
  };
});
function mergeValues(a, b) {
  if (a === b) {
    return { valid: true, data: a };
  }
  if (a instanceof Date && b instanceof Date && +a === +b) {
    return { valid: true, data: a };
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const bKeys = Object.keys(b);
    const sharedKeys = Object.keys(a).filter((key) => bKeys.indexOf(key) !== -1);
    const newObj = { ...a, ...b };
    for (const key of sharedKeys) {
      const sharedValue = mergeValues(a[key], b[key]);
      if (!sharedValue.valid) {
        return {
          valid: false,
          mergeErrorPath: [key, ...sharedValue.mergeErrorPath]
        };
      }
      newObj[key] = sharedValue.data;
    }
    return { valid: true, data: newObj };
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) {
      return { valid: false, mergeErrorPath: [] };
    }
    const newArray = [];
    for (let index = 0;index < a.length; index++) {
      const itemA = a[index];
      const itemB = b[index];
      const sharedValue = mergeValues(itemA, itemB);
      if (!sharedValue.valid) {
        return {
          valid: false,
          mergeErrorPath: [index, ...sharedValue.mergeErrorPath]
        };
      }
      newArray.push(sharedValue.data);
    }
    return { valid: true, data: newArray };
  }
  return { valid: false, mergeErrorPath: [] };
}
function handleIntersectionResults(result, left, right) {
  const unrecKeys = new Map;
  let unrecIssue;
  for (const iss of left.issues) {
    if (iss.code === "unrecognized_keys") {
      unrecIssue ?? (unrecIssue = iss);
      for (const k of iss.keys) {
        if (!unrecKeys.has(k))
          unrecKeys.set(k, {});
        unrecKeys.get(k).l = true;
      }
    } else {
      result.issues.push(iss);
    }
  }
  for (const iss of right.issues) {
    if (iss.code === "unrecognized_keys") {
      for (const k of iss.keys) {
        if (!unrecKeys.has(k))
          unrecKeys.set(k, {});
        unrecKeys.get(k).r = true;
      }
    } else {
      result.issues.push(iss);
    }
  }
  const bothKeys = [...unrecKeys].filter(([, f]) => f.l && f.r).map(([k]) => k);
  if (bothKeys.length && unrecIssue) {
    result.issues.push({ ...unrecIssue, keys: bothKeys });
  }
  if (aborted(result))
    return result;
  const merged = mergeValues(left.value, right.value);
  if (!merged.valid) {
    throw new Error(`Unmergable intersection. Error path: ` + `${JSON.stringify(merged.mergeErrorPath)}`);
  }
  result.value = merged.data;
  return result;
}
var $ZodRecord = /* @__PURE__ */ $constructor("$ZodRecord", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;
    if (!isPlainObject(input)) {
      payload.issues.push({
        expected: "record",
        code: "invalid_type",
        input,
        inst
      });
      return payload;
    }
    const proms = [];
    const values = def.keyType._zod.values;
    if (values) {
      payload.value = {};
      const recordKeys = new Set;
      for (const key of values) {
        if (typeof key === "string" || typeof key === "number" || typeof key === "symbol") {
          recordKeys.add(typeof key === "number" ? key.toString() : key);
          const keyResult = def.keyType._zod.run({ value: key, issues: [] }, ctx);
          if (keyResult instanceof Promise) {
            throw new Error("Async schemas not supported in object keys currently");
          }
          if (keyResult.issues.length) {
            payload.issues.push({
              code: "invalid_key",
              origin: "record",
              issues: keyResult.issues.map((iss) => finalizeIssue(iss, ctx, config())),
              input: key,
              path: [key],
              inst
            });
            continue;
          }
          const outKey = keyResult.value;
          const result = def.valueType._zod.run({ value: input[key], issues: [] }, ctx);
          if (result instanceof Promise) {
            proms.push(result.then((result) => {
              if (result.issues.length) {
                payload.issues.push(...prefixIssues(key, result.issues));
              }
              payload.value[outKey] = result.value;
            }));
          } else {
            if (result.issues.length) {
              payload.issues.push(...prefixIssues(key, result.issues));
            }
            payload.value[outKey] = result.value;
          }
        }
      }
      let unrecognized;
      for (const key in input) {
        if (!recordKeys.has(key)) {
          unrecognized = unrecognized ?? [];
          unrecognized.push(key);
        }
      }
      if (unrecognized && unrecognized.length > 0) {
        payload.issues.push({
          code: "unrecognized_keys",
          input,
          inst,
          keys: unrecognized
        });
      }
    } else {
      payload.value = {};
      for (const key of Reflect.ownKeys(input)) {
        if (key === "__proto__")
          continue;
        if (!Object.prototype.propertyIsEnumerable.call(input, key))
          continue;
        let keyResult = def.keyType._zod.run({ value: key, issues: [] }, ctx);
        if (keyResult instanceof Promise) {
          throw new Error("Async schemas not supported in object keys currently");
        }
        const checkNumericKey = typeof key === "string" && number.test(key) && keyResult.issues.length;
        if (checkNumericKey) {
          const retryResult = def.keyType._zod.run({ value: Number(key), issues: [] }, ctx);
          if (retryResult instanceof Promise) {
            throw new Error("Async schemas not supported in object keys currently");
          }
          if (retryResult.issues.length === 0) {
            keyResult = retryResult;
          }
        }
        if (keyResult.issues.length) {
          if (def.mode === "loose") {
            payload.value[key] = input[key];
          } else {
            payload.issues.push({
              code: "invalid_key",
              origin: "record",
              issues: keyResult.issues.map((iss) => finalizeIssue(iss, ctx, config())),
              input: key,
              path: [key],
              inst
            });
          }
          continue;
        }
        const result = def.valueType._zod.run({ value: input[key], issues: [] }, ctx);
        if (result instanceof Promise) {
          proms.push(result.then((result) => {
            if (result.issues.length) {
              payload.issues.push(...prefixIssues(key, result.issues));
            }
            payload.value[keyResult.value] = result.value;
          }));
        } else {
          if (result.issues.length) {
            payload.issues.push(...prefixIssues(key, result.issues));
          }
          payload.value[keyResult.value] = result.value;
        }
      }
    }
    if (proms.length) {
      return Promise.all(proms).then(() => payload);
    }
    return payload;
  };
});
var $ZodEnum = /* @__PURE__ */ $constructor("$ZodEnum", (inst, def) => {
  $ZodType.init(inst, def);
  const values = getEnumValues(def.entries);
  const valuesSet = new Set(values);
  inst._zod.values = valuesSet;
  inst._zod.pattern = new RegExp(`^(${values.filter((k) => propertyKeyTypes.has(typeof k)).map((o) => typeof o === "string" ? escapeRegex(o) : o.toString()).join("|")})$`);
  inst._zod.parse = (payload, _ctx) => {
    const input = payload.value;
    if (valuesSet.has(input)) {
      return payload;
    }
    payload.issues.push({
      code: "invalid_value",
      values,
      input,
      inst
    });
    return payload;
  };
});
var $ZodLiteral = /* @__PURE__ */ $constructor("$ZodLiteral", (inst, def) => {
  $ZodType.init(inst, def);
  if (def.values.length === 0) {
    throw new Error("Cannot create literal schema with no valid values");
  }
  const values = new Set(def.values);
  inst._zod.values = values;
  inst._zod.pattern = new RegExp(`^(${def.values.map((o) => typeof o === "string" ? escapeRegex(o) : o ? escapeRegex(o.toString()) : String(o)).join("|")})$`);
  inst._zod.parse = (payload, _ctx) => {
    const input = payload.value;
    if (values.has(input)) {
      return payload;
    }
    payload.issues.push({
      code: "invalid_value",
      values: def.values,
      input,
      inst
    });
    return payload;
  };
});
var $ZodTransform = /* @__PURE__ */ $constructor("$ZodTransform", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "optional";
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      throw new $ZodEncodeError(inst.constructor.name);
    }
    const _out = def.transform(payload.value, payload);
    if (ctx.async) {
      const output = _out instanceof Promise ? _out : Promise.resolve(_out);
      return output.then((output) => {
        payload.value = output;
        payload.fallback = true;
        return payload;
      });
    }
    if (_out instanceof Promise) {
      throw new $ZodAsyncError;
    }
    payload.value = _out;
    payload.fallback = true;
    return payload;
  };
});
function handleOptionalResult(result, input) {
  if (input === undefined && (result.issues.length || result.fallback)) {
    return { issues: [], value: undefined };
  }
  return result;
}
var $ZodOptional = /* @__PURE__ */ $constructor("$ZodOptional", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "optional";
  inst._zod.optout = "optional";
  defineLazy(inst._zod, "values", () => {
    return def.innerType._zod.values ? new Set([...def.innerType._zod.values, undefined]) : undefined;
  });
  defineLazy(inst._zod, "pattern", () => {
    const pattern = def.innerType._zod.pattern;
    return pattern ? new RegExp(`^(${cleanRegex(pattern.source)})?$`) : undefined;
  });
  inst._zod.parse = (payload, ctx) => {
    if (def.innerType._zod.optin === "optional") {
      const input = payload.value;
      const result = def.innerType._zod.run(payload, ctx);
      if (result instanceof Promise)
        return result.then((r) => handleOptionalResult(r, input));
      return handleOptionalResult(result, input);
    }
    if (payload.value === undefined) {
      return payload;
    }
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodExactOptional = /* @__PURE__ */ $constructor("$ZodExactOptional", (inst, def) => {
  $ZodOptional.init(inst, def);
  defineLazy(inst._zod, "values", () => def.innerType._zod.values);
  defineLazy(inst._zod, "pattern", () => def.innerType._zod.pattern);
  inst._zod.parse = (payload, ctx) => {
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodNullable = /* @__PURE__ */ $constructor("$ZodNullable", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazy(inst._zod, "optin", () => def.innerType._zod.optin);
  defineLazy(inst._zod, "optout", () => def.innerType._zod.optout);
  defineLazy(inst._zod, "pattern", () => {
    const pattern = def.innerType._zod.pattern;
    return pattern ? new RegExp(`^(${cleanRegex(pattern.source)}|null)$`) : undefined;
  });
  defineLazy(inst._zod, "values", () => {
    return def.innerType._zod.values ? new Set([...def.innerType._zod.values, null]) : undefined;
  });
  inst._zod.parse = (payload, ctx) => {
    if (payload.value === null)
      return payload;
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodDefault = /* @__PURE__ */ $constructor("$ZodDefault", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "optional";
  defineLazy(inst._zod, "values", () => def.innerType._zod.values);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    if (payload.value === undefined) {
      payload.value = def.defaultValue;
      return payload;
    }
    const result = def.innerType._zod.run(payload, ctx);
    if (result instanceof Promise) {
      return result.then((result) => handleDefaultResult(result, def));
    }
    return handleDefaultResult(result, def);
  };
});
function handleDefaultResult(payload, def) {
  if (payload.value === undefined) {
    payload.value = def.defaultValue;
  }
  return payload;
}
var $ZodPrefault = /* @__PURE__ */ $constructor("$ZodPrefault", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "optional";
  defineLazy(inst._zod, "values", () => def.innerType._zod.values);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    if (payload.value === undefined) {
      payload.value = def.defaultValue;
    }
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodNonOptional = /* @__PURE__ */ $constructor("$ZodNonOptional", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazy(inst._zod, "values", () => {
    const v = def.innerType._zod.values;
    return v ? new Set([...v].filter((x) => x !== undefined)) : undefined;
  });
  inst._zod.parse = (payload, ctx) => {
    const result = def.innerType._zod.run(payload, ctx);
    if (result instanceof Promise) {
      return result.then((result) => handleNonOptionalResult(result, inst));
    }
    return handleNonOptionalResult(result, inst);
  };
});
function handleNonOptionalResult(payload, inst) {
  if (!payload.issues.length && payload.value === undefined) {
    payload.issues.push({
      code: "invalid_type",
      expected: "nonoptional",
      input: payload.value,
      inst
    });
  }
  return payload;
}
var $ZodCatch = /* @__PURE__ */ $constructor("$ZodCatch", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "optional";
  defineLazy(inst._zod, "optout", () => def.innerType._zod.optout);
  defineLazy(inst._zod, "values", () => def.innerType._zod.values);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    const result = def.innerType._zod.run(payload, ctx);
    if (result instanceof Promise) {
      return result.then((result) => {
        payload.value = result.value;
        if (result.issues.length) {
          payload.value = def.catchValue({
            ...payload,
            error: {
              issues: result.issues.map((iss) => finalizeIssue(iss, ctx, config()))
            },
            input: payload.value
          });
          payload.issues = [];
          payload.fallback = true;
        }
        return payload;
      });
    }
    payload.value = result.value;
    if (result.issues.length) {
      payload.value = def.catchValue({
        ...payload,
        error: {
          issues: result.issues.map((iss) => finalizeIssue(iss, ctx, config()))
        },
        input: payload.value
      });
      payload.issues = [];
      payload.fallback = true;
    }
    return payload;
  };
});
var $ZodPipe = /* @__PURE__ */ $constructor("$ZodPipe", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazy(inst._zod, "values", () => def.in._zod.values);
  defineLazy(inst._zod, "optin", () => def.in._zod.optin);
  defineLazy(inst._zod, "optout", () => def.out._zod.optout);
  defineLazy(inst._zod, "propValues", () => def.in._zod.propValues);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      const right = def.out._zod.run(payload, ctx);
      if (right instanceof Promise) {
        return right.then((right) => handlePipeResult(right, def.in, ctx));
      }
      return handlePipeResult(right, def.in, ctx);
    }
    const left = def.in._zod.run(payload, ctx);
    if (left instanceof Promise) {
      return left.then((left) => handlePipeResult(left, def.out, ctx));
    }
    return handlePipeResult(left, def.out, ctx);
  };
});
function handlePipeResult(left, next, ctx) {
  if (left.issues.length) {
    left.aborted = true;
    return left;
  }
  return next._zod.run({ value: left.value, issues: left.issues, fallback: left.fallback }, ctx);
}
var $ZodReadonly = /* @__PURE__ */ $constructor("$ZodReadonly", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazy(inst._zod, "propValues", () => def.innerType._zod.propValues);
  defineLazy(inst._zod, "values", () => def.innerType._zod.values);
  defineLazy(inst._zod, "optin", () => def.innerType?._zod?.optin);
  defineLazy(inst._zod, "optout", () => def.innerType?._zod?.optout);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    const result = def.innerType._zod.run(payload, ctx);
    if (result instanceof Promise) {
      return result.then(handleReadonlyResult);
    }
    return handleReadonlyResult(result);
  };
});
function handleReadonlyResult(payload) {
  payload.value = Object.freeze(payload.value);
  return payload;
}
var $ZodLazy = /* @__PURE__ */ $constructor("$ZodLazy", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazy(inst._zod, "innerType", () => {
    const d = def;
    if (!d._cachedInner)
      d._cachedInner = def.getter();
    return d._cachedInner;
  });
  defineLazy(inst._zod, "pattern", () => inst._zod.innerType?._zod?.pattern);
  defineLazy(inst._zod, "propValues", () => inst._zod.innerType?._zod?.propValues);
  defineLazy(inst._zod, "optin", () => inst._zod.innerType?._zod?.optin ?? undefined);
  defineLazy(inst._zod, "optout", () => inst._zod.innerType?._zod?.optout ?? undefined);
  inst._zod.parse = (payload, ctx) => {
    const inner = inst._zod.innerType;
    return inner._zod.run(payload, ctx);
  };
});
var $ZodCustom = /* @__PURE__ */ $constructor("$ZodCustom", (inst, def) => {
  $ZodCheck.init(inst, def);
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, _) => {
    return payload;
  };
  inst._zod.check = (payload) => {
    const input = payload.value;
    const r = def.fn(input);
    if (r instanceof Promise) {
      return r.then((r) => handleRefineResult(r, payload, input, inst));
    }
    handleRefineResult(r, payload, input, inst);
    return;
  };
});
function handleRefineResult(result, payload, input, inst) {
  if (!result) {
    const _iss = {
      code: "custom",
      input,
      inst,
      path: [...inst._zod.def.path ?? []],
      continue: !inst._zod.def.abort
    };
    if (inst._zod.def.params)
      _iss.params = inst._zod.def.params;
    payload.issues.push(issue(_iss));
  }
}
// ../ts-spaces/burogusaito-2/node_modules/zod/v4/core/registries.js
var _a2;
var $output = Symbol("ZodOutput");
var $input = Symbol("ZodInput");

class $ZodRegistry {
  constructor() {
    this._map = new WeakMap;
    this._idmap = new Map;
  }
  add(schema, ..._meta) {
    const meta = _meta[0];
    this._map.set(schema, meta);
    if (meta && typeof meta === "object" && "id" in meta) {
      this._idmap.set(meta.id, schema);
    }
    return this;
  }
  clear() {
    this._map = new WeakMap;
    this._idmap = new Map;
    return this;
  }
  remove(schema) {
    const meta = this._map.get(schema);
    if (meta && typeof meta === "object" && "id" in meta) {
      this._idmap.delete(meta.id);
    }
    this._map.delete(schema);
    return this;
  }
  get(schema) {
    const p = schema._zod.parent;
    if (p) {
      const pm = { ...this.get(p) ?? {} };
      delete pm.id;
      const f = { ...pm, ...this._map.get(schema) };
      return Object.keys(f).length ? f : undefined;
    }
    return this._map.get(schema);
  }
  has(schema) {
    return this._map.has(schema);
  }
}
function registry() {
  return new $ZodRegistry;
}
(_a2 = globalThis).__zod_globalRegistry ?? (_a2.__zod_globalRegistry = registry());
var globalRegistry = globalThis.__zod_globalRegistry;
// ../ts-spaces/burogusaito-2/node_modules/zod/v4/core/api.js
function _string(Class, params) {
  return new Class({
    type: "string",
    ...normalizeParams(params)
  });
}
function _email(Class, params) {
  return new Class({
    type: "string",
    format: "email",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _guid(Class, params) {
  return new Class({
    type: "string",
    format: "guid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _uuid(Class, params) {
  return new Class({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _uuidv4(Class, params) {
  return new Class({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    version: "v4",
    ...normalizeParams(params)
  });
}
function _uuidv6(Class, params) {
  return new Class({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    version: "v6",
    ...normalizeParams(params)
  });
}
function _uuidv7(Class, params) {
  return new Class({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    version: "v7",
    ...normalizeParams(params)
  });
}
function _url(Class, params) {
  return new Class({
    type: "string",
    format: "url",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _emoji2(Class, params) {
  return new Class({
    type: "string",
    format: "emoji",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _nanoid(Class, params) {
  return new Class({
    type: "string",
    format: "nanoid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _cuid(Class, params) {
  return new Class({
    type: "string",
    format: "cuid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _cuid2(Class, params) {
  return new Class({
    type: "string",
    format: "cuid2",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _ulid(Class, params) {
  return new Class({
    type: "string",
    format: "ulid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _xid(Class, params) {
  return new Class({
    type: "string",
    format: "xid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _ksuid(Class, params) {
  return new Class({
    type: "string",
    format: "ksuid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _ipv4(Class, params) {
  return new Class({
    type: "string",
    format: "ipv4",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _ipv6(Class, params) {
  return new Class({
    type: "string",
    format: "ipv6",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _cidrv4(Class, params) {
  return new Class({
    type: "string",
    format: "cidrv4",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _cidrv6(Class, params) {
  return new Class({
    type: "string",
    format: "cidrv6",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _base64(Class, params) {
  return new Class({
    type: "string",
    format: "base64",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _base64url(Class, params) {
  return new Class({
    type: "string",
    format: "base64url",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _e164(Class, params) {
  return new Class({
    type: "string",
    format: "e164",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _jwt(Class, params) {
  return new Class({
    type: "string",
    format: "jwt",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _isoDateTime(Class, params) {
  return new Class({
    type: "string",
    format: "datetime",
    check: "string_format",
    offset: false,
    local: false,
    precision: null,
    ...normalizeParams(params)
  });
}
function _isoDate(Class, params) {
  return new Class({
    type: "string",
    format: "date",
    check: "string_format",
    ...normalizeParams(params)
  });
}
function _isoTime(Class, params) {
  return new Class({
    type: "string",
    format: "time",
    check: "string_format",
    precision: null,
    ...normalizeParams(params)
  });
}
function _isoDuration(Class, params) {
  return new Class({
    type: "string",
    format: "duration",
    check: "string_format",
    ...normalizeParams(params)
  });
}
function _number(Class, params) {
  return new Class({
    type: "number",
    checks: [],
    ...normalizeParams(params)
  });
}
function _int(Class, params) {
  return new Class({
    type: "number",
    check: "number_format",
    abort: false,
    format: "safeint",
    ...normalizeParams(params)
  });
}
function _boolean(Class, params) {
  return new Class({
    type: "boolean",
    ...normalizeParams(params)
  });
}
function _null2(Class, params) {
  return new Class({
    type: "null",
    ...normalizeParams(params)
  });
}
function _unknown(Class) {
  return new Class({
    type: "unknown"
  });
}
function _never(Class, params) {
  return new Class({
    type: "never",
    ...normalizeParams(params)
  });
}
function _lt(value, params) {
  return new $ZodCheckLessThan({
    check: "less_than",
    ...normalizeParams(params),
    value,
    inclusive: false
  });
}
function _lte(value, params) {
  return new $ZodCheckLessThan({
    check: "less_than",
    ...normalizeParams(params),
    value,
    inclusive: true
  });
}
function _gt(value, params) {
  return new $ZodCheckGreaterThan({
    check: "greater_than",
    ...normalizeParams(params),
    value,
    inclusive: false
  });
}
function _gte(value, params) {
  return new $ZodCheckGreaterThan({
    check: "greater_than",
    ...normalizeParams(params),
    value,
    inclusive: true
  });
}
function _multipleOf(value, params) {
  return new $ZodCheckMultipleOf({
    check: "multiple_of",
    ...normalizeParams(params),
    value
  });
}
function _maxLength(maximum, params) {
  const ch = new $ZodCheckMaxLength({
    check: "max_length",
    ...normalizeParams(params),
    maximum
  });
  return ch;
}
function _minLength(minimum, params) {
  return new $ZodCheckMinLength({
    check: "min_length",
    ...normalizeParams(params),
    minimum
  });
}
function _length(length, params) {
  return new $ZodCheckLengthEquals({
    check: "length_equals",
    ...normalizeParams(params),
    length
  });
}
function _regex(pattern, params) {
  return new $ZodCheckRegex({
    check: "string_format",
    format: "regex",
    ...normalizeParams(params),
    pattern
  });
}
function _lowercase(params) {
  return new $ZodCheckLowerCase({
    check: "string_format",
    format: "lowercase",
    ...normalizeParams(params)
  });
}
function _uppercase(params) {
  return new $ZodCheckUpperCase({
    check: "string_format",
    format: "uppercase",
    ...normalizeParams(params)
  });
}
function _includes(includes, params) {
  return new $ZodCheckIncludes({
    check: "string_format",
    format: "includes",
    ...normalizeParams(params),
    includes
  });
}
function _startsWith(prefix, params) {
  return new $ZodCheckStartsWith({
    check: "string_format",
    format: "starts_with",
    ...normalizeParams(params),
    prefix
  });
}
function _endsWith(suffix, params) {
  return new $ZodCheckEndsWith({
    check: "string_format",
    format: "ends_with",
    ...normalizeParams(params),
    suffix
  });
}
function _overwrite(tx) {
  return new $ZodCheckOverwrite({
    check: "overwrite",
    tx
  });
}
function _normalize(form) {
  return _overwrite((input) => input.normalize(form));
}
function _trim() {
  return _overwrite((input) => input.trim());
}
function _toLowerCase() {
  return _overwrite((input) => input.toLowerCase());
}
function _toUpperCase() {
  return _overwrite((input) => input.toUpperCase());
}
function _slugify() {
  return _overwrite((input) => slugify(input));
}
function _array(Class, element, params) {
  return new Class({
    type: "array",
    element,
    ...normalizeParams(params)
  });
}
function _refine(Class, fn, _params) {
  const schema = new Class({
    type: "custom",
    check: "custom",
    fn,
    ...normalizeParams(_params)
  });
  return schema;
}
function _superRefine(fn, params) {
  const ch = _check((payload) => {
    payload.addIssue = (issue2) => {
      if (typeof issue2 === "string") {
        payload.issues.push(issue(issue2, payload.value, ch._zod.def));
      } else {
        const _issue = issue2;
        if (_issue.fatal)
          _issue.continue = false;
        _issue.code ?? (_issue.code = "custom");
        _issue.input ?? (_issue.input = payload.value);
        _issue.inst ?? (_issue.inst = ch);
        _issue.continue ?? (_issue.continue = !ch._zod.def.abort);
        payload.issues.push(issue(_issue));
      }
    };
    return fn(payload.value, payload);
  }, params);
  return ch;
}
function _check(fn, params) {
  const ch = new $ZodCheck({
    check: "custom",
    ...normalizeParams(params)
  });
  ch._zod.check = fn;
  return ch;
}
// ../ts-spaces/burogusaito-2/node_modules/zod/v4/core/to-json-schema.js
function initializeContext(params) {
  let target = params?.target ?? "draft-2020-12";
  if (target === "draft-4")
    target = "draft-04";
  if (target === "draft-7")
    target = "draft-07";
  return {
    processors: params.processors ?? {},
    metadataRegistry: params?.metadata ?? globalRegistry,
    target,
    unrepresentable: params?.unrepresentable ?? "throw",
    override: params?.override ?? (() => {}),
    io: params?.io ?? "output",
    counter: 0,
    seen: new Map,
    cycles: params?.cycles ?? "ref",
    reused: params?.reused ?? "inline",
    external: params?.external ?? undefined
  };
}
function process2(schema, ctx, _params = { path: [], schemaPath: [] }) {
  var _a;
  const def = schema._zod.def;
  const seen = ctx.seen.get(schema);
  if (seen) {
    seen.count++;
    const isCycle = _params.schemaPath.includes(schema);
    if (isCycle) {
      seen.cycle = _params.path;
    }
    return seen.schema;
  }
  const result = { schema: {}, count: 1, cycle: undefined, path: _params.path };
  ctx.seen.set(schema, result);
  const overrideSchema = schema._zod.toJSONSchema?.();
  if (overrideSchema) {
    result.schema = overrideSchema;
  } else {
    const params = {
      ..._params,
      schemaPath: [..._params.schemaPath, schema],
      path: _params.path
    };
    if (schema._zod.processJSONSchema) {
      schema._zod.processJSONSchema(ctx, result.schema, params);
    } else {
      const _json = result.schema;
      const processor = ctx.processors[def.type];
      if (!processor) {
        throw new Error(`[toJSONSchema]: Non-representable type encountered: ${def.type}`);
      }
      processor(schema, ctx, _json, params);
    }
    const parent = schema._zod.parent;
    if (parent) {
      if (!result.ref)
        result.ref = parent;
      process2(parent, ctx, params);
      ctx.seen.get(parent).isParent = true;
    }
  }
  const meta = ctx.metadataRegistry.get(schema);
  if (meta)
    Object.assign(result.schema, meta);
  if (ctx.io === "input" && isTransforming(schema)) {
    delete result.schema.examples;
    delete result.schema.default;
  }
  if (ctx.io === "input" && "_prefault" in result.schema)
    (_a = result.schema).default ?? (_a.default = result.schema._prefault);
  delete result.schema._prefault;
  const _result = ctx.seen.get(schema);
  return _result.schema;
}
function extractDefs(ctx, schema) {
  const root = ctx.seen.get(schema);
  if (!root)
    throw new Error("Unprocessed schema. This is a bug in Zod.");
  const idToSchema = new Map;
  for (const entry of ctx.seen.entries()) {
    const id = ctx.metadataRegistry.get(entry[0])?.id;
    if (id) {
      const existing = idToSchema.get(id);
      if (existing && existing !== entry[0]) {
        throw new Error(`Duplicate schema id "${id}" detected during JSON Schema conversion. Two different schemas cannot share the same id when converted together.`);
      }
      idToSchema.set(id, entry[0]);
    }
  }
  const makeURI = (entry) => {
    const defsSegment = ctx.target === "draft-2020-12" ? "$defs" : "definitions";
    if (ctx.external) {
      const externalId = ctx.external.registry.get(entry[0])?.id;
      const uriGenerator = ctx.external.uri ?? ((id) => id);
      if (externalId) {
        return { ref: uriGenerator(externalId) };
      }
      const id = entry[1].defId ?? entry[1].schema.id ?? `schema${ctx.counter++}`;
      entry[1].defId = id;
      return { defId: id, ref: `${uriGenerator("__shared")}#/${defsSegment}/${id}` };
    }
    if (entry[1] === root) {
      return { ref: "#" };
    }
    const uriPrefix = `#`;
    const defUriPrefix = `${uriPrefix}/${defsSegment}/`;
    const defId = entry[1].schema.id ?? `__schema${ctx.counter++}`;
    return { defId, ref: defUriPrefix + defId };
  };
  const extractToDef = (entry) => {
    if (entry[1].schema.$ref) {
      return;
    }
    const seen = entry[1];
    const { ref, defId } = makeURI(entry);
    seen.def = { ...seen.schema };
    if (defId)
      seen.defId = defId;
    const schema = seen.schema;
    for (const key in schema) {
      delete schema[key];
    }
    schema.$ref = ref;
  };
  if (ctx.cycles === "throw") {
    for (const entry of ctx.seen.entries()) {
      const seen = entry[1];
      if (seen.cycle) {
        throw new Error("Cycle detected: " + `#/${seen.cycle?.join("/")}/<root>` + '\n\nSet the `cycles` parameter to `"ref"` to resolve cyclical schemas with defs.');
      }
    }
  }
  for (const entry of ctx.seen.entries()) {
    const seen = entry[1];
    if (schema === entry[0]) {
      extractToDef(entry);
      continue;
    }
    if (ctx.external) {
      const ext = ctx.external.registry.get(entry[0])?.id;
      if (schema !== entry[0] && ext) {
        extractToDef(entry);
        continue;
      }
    }
    const id = ctx.metadataRegistry.get(entry[0])?.id;
    if (id) {
      extractToDef(entry);
      continue;
    }
    if (seen.cycle) {
      extractToDef(entry);
      continue;
    }
    if (seen.count > 1) {
      if (ctx.reused === "ref") {
        extractToDef(entry);
        continue;
      }
    }
  }
}
function finalize(ctx, schema) {
  const root = ctx.seen.get(schema);
  if (!root)
    throw new Error("Unprocessed schema. This is a bug in Zod.");
  const flattenRef = (zodSchema) => {
    const seen = ctx.seen.get(zodSchema);
    if (seen.ref === null)
      return;
    const schema = seen.def ?? seen.schema;
    const _cached = { ...schema };
    const ref = seen.ref;
    seen.ref = null;
    if (ref) {
      flattenRef(ref);
      const refSeen = ctx.seen.get(ref);
      const refSchema = refSeen.schema;
      if (refSchema.$ref && (ctx.target === "draft-07" || ctx.target === "draft-04" || ctx.target === "openapi-3.0")) {
        schema.allOf = schema.allOf ?? [];
        schema.allOf.push(refSchema);
      } else {
        Object.assign(schema, refSchema);
      }
      Object.assign(schema, _cached);
      const isParentRef = zodSchema._zod.parent === ref;
      if (isParentRef) {
        for (const key in schema) {
          if (key === "$ref" || key === "allOf")
            continue;
          if (!(key in _cached)) {
            delete schema[key];
          }
        }
      }
      if (refSchema.$ref && refSeen.def) {
        for (const key in schema) {
          if (key === "$ref" || key === "allOf")
            continue;
          if (key in refSeen.def && JSON.stringify(schema[key]) === JSON.stringify(refSeen.def[key])) {
            delete schema[key];
          }
        }
      }
    }
    const parent = zodSchema._zod.parent;
    if (parent && parent !== ref) {
      flattenRef(parent);
      const parentSeen = ctx.seen.get(parent);
      if (parentSeen?.schema.$ref) {
        schema.$ref = parentSeen.schema.$ref;
        if (parentSeen.def) {
          for (const key in schema) {
            if (key === "$ref" || key === "allOf")
              continue;
            if (key in parentSeen.def && JSON.stringify(schema[key]) === JSON.stringify(parentSeen.def[key])) {
              delete schema[key];
            }
          }
        }
      }
    }
    ctx.override({
      zodSchema,
      jsonSchema: schema,
      path: seen.path ?? []
    });
  };
  for (const entry of [...ctx.seen.entries()].reverse()) {
    flattenRef(entry[0]);
  }
  const result = {};
  if (ctx.target === "draft-2020-12") {
    result.$schema = "https://json-schema.org/draft/2020-12/schema";
  } else if (ctx.target === "draft-07") {
    result.$schema = "http://json-schema.org/draft-07/schema#";
  } else if (ctx.target === "draft-04") {
    result.$schema = "http://json-schema.org/draft-04/schema#";
  } else if (ctx.target === "openapi-3.0") {}
  if (ctx.external?.uri) {
    const id = ctx.external.registry.get(schema)?.id;
    if (!id)
      throw new Error("Schema is missing an `id` property");
    result.$id = ctx.external.uri(id);
  }
  Object.assign(result, root.def ?? root.schema);
  const rootMetaId = ctx.metadataRegistry.get(schema)?.id;
  if (rootMetaId !== undefined && result.id === rootMetaId)
    delete result.id;
  const defs = ctx.external?.defs ?? {};
  for (const entry of ctx.seen.entries()) {
    const seen = entry[1];
    if (seen.def && seen.defId) {
      if (seen.def.id === seen.defId)
        delete seen.def.id;
      defs[seen.defId] = seen.def;
    }
  }
  if (ctx.external) {} else {
    if (Object.keys(defs).length > 0) {
      if (ctx.target === "draft-2020-12") {
        result.$defs = defs;
      } else {
        result.definitions = defs;
      }
    }
  }
  try {
    const finalized = JSON.parse(JSON.stringify(result));
    Object.defineProperty(finalized, "~standard", {
      value: {
        ...schema["~standard"],
        jsonSchema: {
          input: createStandardJSONSchemaMethod(schema, "input", ctx.processors),
          output: createStandardJSONSchemaMethod(schema, "output", ctx.processors)
        }
      },
      enumerable: false,
      writable: false
    });
    return finalized;
  } catch (_err) {
    throw new Error("Error converting schema to JSON.");
  }
}
function isTransforming(_schema, _ctx) {
  const ctx = _ctx ?? { seen: new Set };
  if (ctx.seen.has(_schema))
    return false;
  ctx.seen.add(_schema);
  const def = _schema._zod.def;
  if (def.type === "transform")
    return true;
  if (def.type === "array")
    return isTransforming(def.element, ctx);
  if (def.type === "set")
    return isTransforming(def.valueType, ctx);
  if (def.type === "lazy")
    return isTransforming(def.getter(), ctx);
  if (def.type === "promise" || def.type === "optional" || def.type === "nonoptional" || def.type === "nullable" || def.type === "readonly" || def.type === "default" || def.type === "prefault") {
    return isTransforming(def.innerType, ctx);
  }
  if (def.type === "intersection") {
    return isTransforming(def.left, ctx) || isTransforming(def.right, ctx);
  }
  if (def.type === "record" || def.type === "map") {
    return isTransforming(def.keyType, ctx) || isTransforming(def.valueType, ctx);
  }
  if (def.type === "pipe") {
    if (_schema._zod.traits.has("$ZodCodec"))
      return true;
    return isTransforming(def.in, ctx) || isTransforming(def.out, ctx);
  }
  if (def.type === "object") {
    for (const key in def.shape) {
      if (isTransforming(def.shape[key], ctx))
        return true;
    }
    return false;
  }
  if (def.type === "union") {
    for (const option of def.options) {
      if (isTransforming(option, ctx))
        return true;
    }
    return false;
  }
  if (def.type === "tuple") {
    for (const item of def.items) {
      if (isTransforming(item, ctx))
        return true;
    }
    if (def.rest && isTransforming(def.rest, ctx))
      return true;
    return false;
  }
  return false;
}
var createToJSONSchemaMethod = (schema, processors = {}) => (params) => {
  const ctx = initializeContext({ ...params, processors });
  process2(schema, ctx);
  extractDefs(ctx, schema);
  return finalize(ctx, schema);
};
var createStandardJSONSchemaMethod = (schema, io, processors = {}) => (params) => {
  const { libraryOptions, target } = params ?? {};
  const ctx = initializeContext({ ...libraryOptions ?? {}, target, io, processors });
  process2(schema, ctx);
  extractDefs(ctx, schema);
  return finalize(ctx, schema);
};
// ../ts-spaces/burogusaito-2/node_modules/zod/v4/core/json-schema-processors.js
var formatMap = {
  guid: "uuid",
  url: "uri",
  datetime: "date-time",
  json_string: "json-string",
  regex: ""
};
var stringProcessor = (schema, ctx, _json, _params) => {
  const json = _json;
  json.type = "string";
  const { minimum, maximum, format, patterns, contentEncoding } = schema._zod.bag;
  if (typeof minimum === "number")
    json.minLength = minimum;
  if (typeof maximum === "number")
    json.maxLength = maximum;
  if (format) {
    json.format = formatMap[format] ?? format;
    if (json.format === "")
      delete json.format;
    if (format === "time") {
      delete json.format;
    }
  }
  if (contentEncoding)
    json.contentEncoding = contentEncoding;
  if (patterns && patterns.size > 0) {
    const regexes = [...patterns];
    if (regexes.length === 1)
      json.pattern = regexes[0].source;
    else if (regexes.length > 1) {
      json.allOf = [
        ...regexes.map((regex) => ({
          ...ctx.target === "draft-07" || ctx.target === "draft-04" || ctx.target === "openapi-3.0" ? { type: "string" } : {},
          pattern: regex.source
        }))
      ];
    }
  }
};
var numberProcessor = (schema, ctx, _json, _params) => {
  const json = _json;
  const { minimum, maximum, format, multipleOf, exclusiveMaximum, exclusiveMinimum } = schema._zod.bag;
  if (typeof format === "string" && format.includes("int"))
    json.type = "integer";
  else
    json.type = "number";
  const exMin = typeof exclusiveMinimum === "number" && exclusiveMinimum >= (minimum ?? Number.NEGATIVE_INFINITY);
  const exMax = typeof exclusiveMaximum === "number" && exclusiveMaximum <= (maximum ?? Number.POSITIVE_INFINITY);
  const legacy = ctx.target === "draft-04" || ctx.target === "openapi-3.0";
  if (exMin) {
    if (legacy) {
      json.minimum = exclusiveMinimum;
      json.exclusiveMinimum = true;
    } else {
      json.exclusiveMinimum = exclusiveMinimum;
    }
  } else if (typeof minimum === "number") {
    json.minimum = minimum;
  }
  if (exMax) {
    if (legacy) {
      json.maximum = exclusiveMaximum;
      json.exclusiveMaximum = true;
    } else {
      json.exclusiveMaximum = exclusiveMaximum;
    }
  } else if (typeof maximum === "number") {
    json.maximum = maximum;
  }
  if (typeof multipleOf === "number")
    json.multipleOf = multipleOf;
};
var booleanProcessor = (_schema, _ctx, json, _params) => {
  json.type = "boolean";
};
var nullProcessor = (_schema, ctx, json, _params) => {
  if (ctx.target === "openapi-3.0") {
    json.type = "string";
    json.nullable = true;
    json.enum = [null];
  } else {
    json.type = "null";
  }
};
var neverProcessor = (_schema, _ctx, json, _params) => {
  json.not = {};
};
var unknownProcessor = (_schema, _ctx, _json, _params) => {};
var enumProcessor = (schema, _ctx, json, _params) => {
  const def = schema._zod.def;
  const values = getEnumValues(def.entries);
  if (values.every((v) => typeof v === "number"))
    json.type = "number";
  if (values.every((v) => typeof v === "string"))
    json.type = "string";
  json.enum = values;
};
var literalProcessor = (schema, ctx, json, _params) => {
  const def = schema._zod.def;
  const vals = [];
  for (const val of def.values) {
    if (val === undefined) {
      if (ctx.unrepresentable === "throw") {
        throw new Error("Literal `undefined` cannot be represented in JSON Schema");
      }
    } else if (typeof val === "bigint") {
      if (ctx.unrepresentable === "throw") {
        throw new Error("BigInt literals cannot be represented in JSON Schema");
      } else {
        vals.push(Number(val));
      }
    } else {
      vals.push(val);
    }
  }
  if (vals.length === 0) {} else if (vals.length === 1) {
    const val = vals[0];
    json.type = val === null ? "null" : typeof val;
    if (ctx.target === "draft-04" || ctx.target === "openapi-3.0") {
      json.enum = [val];
    } else {
      json.const = val;
    }
  } else {
    if (vals.every((v) => typeof v === "number"))
      json.type = "number";
    if (vals.every((v) => typeof v === "string"))
      json.type = "string";
    if (vals.every((v) => typeof v === "boolean"))
      json.type = "boolean";
    if (vals.every((v) => v === null))
      json.type = "null";
    json.enum = vals;
  }
};
var customProcessor = (_schema, ctx, _json, _params) => {
  if (ctx.unrepresentable === "throw") {
    throw new Error("Custom types cannot be represented in JSON Schema");
  }
};
var transformProcessor = (_schema, ctx, _json, _params) => {
  if (ctx.unrepresentable === "throw") {
    throw new Error("Transforms cannot be represented in JSON Schema");
  }
};
var arrayProcessor = (schema, ctx, _json, params) => {
  const json = _json;
  const def = schema._zod.def;
  const { minimum, maximum } = schema._zod.bag;
  if (typeof minimum === "number")
    json.minItems = minimum;
  if (typeof maximum === "number")
    json.maxItems = maximum;
  json.type = "array";
  json.items = process2(def.element, ctx, {
    ...params,
    path: [...params.path, "items"]
  });
};
var objectProcessor = (schema, ctx, _json, params) => {
  const json = _json;
  const def = schema._zod.def;
  json.type = "object";
  json.properties = {};
  const shape = def.shape;
  for (const key in shape) {
    json.properties[key] = process2(shape[key], ctx, {
      ...params,
      path: [...params.path, "properties", key]
    });
  }
  const allKeys = new Set(Object.keys(shape));
  const requiredKeys = new Set([...allKeys].filter((key) => {
    const v = def.shape[key]._zod;
    if (ctx.io === "input") {
      return v.optin === undefined;
    } else {
      return v.optout === undefined;
    }
  }));
  if (requiredKeys.size > 0) {
    json.required = Array.from(requiredKeys);
  }
  if (def.catchall?._zod.def.type === "never") {
    json.additionalProperties = false;
  } else if (!def.catchall) {
    if (ctx.io === "output")
      json.additionalProperties = false;
  } else if (def.catchall) {
    json.additionalProperties = process2(def.catchall, ctx, {
      ...params,
      path: [...params.path, "additionalProperties"]
    });
  }
};
var unionProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  const isExclusive = def.inclusive === false;
  const options = def.options.map((x, i) => process2(x, ctx, {
    ...params,
    path: [...params.path, isExclusive ? "oneOf" : "anyOf", i]
  }));
  if (isExclusive) {
    json.oneOf = options;
  } else {
    json.anyOf = options;
  }
};
var intersectionProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  const a = process2(def.left, ctx, {
    ...params,
    path: [...params.path, "allOf", 0]
  });
  const b = process2(def.right, ctx, {
    ...params,
    path: [...params.path, "allOf", 1]
  });
  const isSimpleIntersection = (val) => ("allOf" in val) && Object.keys(val).length === 1;
  const allOf = [
    ...isSimpleIntersection(a) ? a.allOf : [a],
    ...isSimpleIntersection(b) ? b.allOf : [b]
  ];
  json.allOf = allOf;
};
var recordProcessor = (schema, ctx, _json, params) => {
  const json = _json;
  const def = schema._zod.def;
  json.type = "object";
  const keyType = def.keyType;
  const keyBag = keyType._zod.bag;
  const patterns = keyBag?.patterns;
  if (def.mode === "loose" && patterns && patterns.size > 0) {
    const valueSchema = process2(def.valueType, ctx, {
      ...params,
      path: [...params.path, "patternProperties", "*"]
    });
    json.patternProperties = {};
    for (const pattern of patterns) {
      json.patternProperties[pattern.source] = valueSchema;
    }
  } else {
    if (ctx.target === "draft-07" || ctx.target === "draft-2020-12") {
      json.propertyNames = process2(def.keyType, ctx, {
        ...params,
        path: [...params.path, "propertyNames"]
      });
    }
    json.additionalProperties = process2(def.valueType, ctx, {
      ...params,
      path: [...params.path, "additionalProperties"]
    });
  }
  const keyValues = keyType._zod.values;
  if (keyValues) {
    const validKeyValues = [...keyValues].filter((v) => typeof v === "string" || typeof v === "number");
    if (validKeyValues.length > 0) {
      json.required = validKeyValues;
    }
  }
};
var nullableProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  const inner = process2(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  if (ctx.target === "openapi-3.0") {
    seen.ref = def.innerType;
    json.nullable = true;
  } else {
    json.anyOf = [inner, { type: "null" }];
  }
};
var nonoptionalProcessor = (schema, ctx, _json, params) => {
  const def = schema._zod.def;
  process2(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
};
var defaultProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  process2(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  json.default = JSON.parse(JSON.stringify(def.defaultValue));
};
var prefaultProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  process2(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  if (ctx.io === "input")
    json._prefault = JSON.parse(JSON.stringify(def.defaultValue));
};
var catchProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  process2(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  let catchValue;
  try {
    catchValue = def.catchValue(undefined);
  } catch {
    throw new Error("Dynamic catch values are not supported in JSON Schema");
  }
  json.default = catchValue;
};
var pipeProcessor = (schema, ctx, _json, params) => {
  const def = schema._zod.def;
  const inIsTransform = def.in._zod.traits.has("$ZodTransform");
  const innerType = ctx.io === "input" ? inIsTransform ? def.out : def.in : def.out;
  process2(innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = innerType;
};
var readonlyProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  process2(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  json.readOnly = true;
};
var optionalProcessor = (schema, ctx, _json, params) => {
  const def = schema._zod.def;
  process2(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
};
var lazyProcessor = (schema, ctx, _json, params) => {
  const innerType = schema._zod.innerType;
  process2(innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = innerType;
};
// ../ts-spaces/burogusaito-2/node_modules/zod/v4/classic/iso.js
var ZodISODateTime = /* @__PURE__ */ $constructor("ZodISODateTime", (inst, def) => {
  $ZodISODateTime.init(inst, def);
  ZodStringFormat.init(inst, def);
});
function datetime2(params) {
  return _isoDateTime(ZodISODateTime, params);
}
var ZodISODate = /* @__PURE__ */ $constructor("ZodISODate", (inst, def) => {
  $ZodISODate.init(inst, def);
  ZodStringFormat.init(inst, def);
});
function date2(params) {
  return _isoDate(ZodISODate, params);
}
var ZodISOTime = /* @__PURE__ */ $constructor("ZodISOTime", (inst, def) => {
  $ZodISOTime.init(inst, def);
  ZodStringFormat.init(inst, def);
});
function time2(params) {
  return _isoTime(ZodISOTime, params);
}
var ZodISODuration = /* @__PURE__ */ $constructor("ZodISODuration", (inst, def) => {
  $ZodISODuration.init(inst, def);
  ZodStringFormat.init(inst, def);
});
function duration2(params) {
  return _isoDuration(ZodISODuration, params);
}

// ../ts-spaces/burogusaito-2/node_modules/zod/v4/classic/errors.js
var initializer2 = (inst, issues) => {
  $ZodError.init(inst, issues);
  inst.name = "ZodError";
  Object.defineProperties(inst, {
    format: {
      value: (mapper) => formatError(inst, mapper)
    },
    flatten: {
      value: (mapper) => flattenError(inst, mapper)
    },
    addIssue: {
      value: (issue) => {
        inst.issues.push(issue);
        inst.message = JSON.stringify(inst.issues, jsonStringifyReplacer, 2);
      }
    },
    addIssues: {
      value: (issues) => {
        inst.issues.push(...issues);
        inst.message = JSON.stringify(inst.issues, jsonStringifyReplacer, 2);
      }
    },
    isEmpty: {
      get() {
        return inst.issues.length === 0;
      }
    }
  });
};
var ZodRealError = /* @__PURE__ */ $constructor("ZodError", initializer2, {
  Parent: Error
});

// ../ts-spaces/burogusaito-2/node_modules/zod/v4/classic/parse.js
var parse3 = /* @__PURE__ */ _parse(ZodRealError);
var parseAsync2 = /* @__PURE__ */ _parseAsync(ZodRealError);
var safeParse2 = /* @__PURE__ */ _safeParse(ZodRealError);
var safeParseAsync2 = /* @__PURE__ */ _safeParseAsync(ZodRealError);
var encode = /* @__PURE__ */ _encode(ZodRealError);
var decode = /* @__PURE__ */ _decode(ZodRealError);
var encodeAsync = /* @__PURE__ */ _encodeAsync(ZodRealError);
var decodeAsync = /* @__PURE__ */ _decodeAsync(ZodRealError);
var safeEncode = /* @__PURE__ */ _safeEncode(ZodRealError);
var safeDecode = /* @__PURE__ */ _safeDecode(ZodRealError);
var safeEncodeAsync = /* @__PURE__ */ _safeEncodeAsync(ZodRealError);
var safeDecodeAsync = /* @__PURE__ */ _safeDecodeAsync(ZodRealError);

// ../ts-spaces/burogusaito-2/node_modules/zod/v4/classic/schemas.js
var _installedGroups = /* @__PURE__ */ new WeakMap;
function _installLazyMethods(inst, group, methods) {
  const proto = Object.getPrototypeOf(inst);
  let installed = _installedGroups.get(proto);
  if (!installed) {
    installed = new Set;
    _installedGroups.set(proto, installed);
  }
  if (installed.has(group))
    return;
  installed.add(group);
  for (const key in methods) {
    const fn = methods[key];
    Object.defineProperty(proto, key, {
      configurable: true,
      enumerable: false,
      get() {
        const bound = fn.bind(this);
        Object.defineProperty(this, key, {
          configurable: true,
          writable: true,
          enumerable: true,
          value: bound
        });
        return bound;
      },
      set(v) {
        Object.defineProperty(this, key, {
          configurable: true,
          writable: true,
          enumerable: true,
          value: v
        });
      }
    });
  }
}
var ZodType = /* @__PURE__ */ $constructor("ZodType", (inst, def) => {
  $ZodType.init(inst, def);
  Object.assign(inst["~standard"], {
    jsonSchema: {
      input: createStandardJSONSchemaMethod(inst, "input"),
      output: createStandardJSONSchemaMethod(inst, "output")
    }
  });
  inst.toJSONSchema = createToJSONSchemaMethod(inst, {});
  inst.def = def;
  inst.type = def.type;
  Object.defineProperty(inst, "_def", { value: def });
  inst.parse = (data, params) => parse3(inst, data, params, { callee: inst.parse });
  inst.safeParse = (data, params) => safeParse2(inst, data, params);
  inst.parseAsync = async (data, params) => parseAsync2(inst, data, params, { callee: inst.parseAsync });
  inst.safeParseAsync = async (data, params) => safeParseAsync2(inst, data, params);
  inst.spa = inst.safeParseAsync;
  inst.encode = (data, params) => encode(inst, data, params);
  inst.decode = (data, params) => decode(inst, data, params);
  inst.encodeAsync = async (data, params) => encodeAsync(inst, data, params);
  inst.decodeAsync = async (data, params) => decodeAsync(inst, data, params);
  inst.safeEncode = (data, params) => safeEncode(inst, data, params);
  inst.safeDecode = (data, params) => safeDecode(inst, data, params);
  inst.safeEncodeAsync = async (data, params) => safeEncodeAsync(inst, data, params);
  inst.safeDecodeAsync = async (data, params) => safeDecodeAsync(inst, data, params);
  _installLazyMethods(inst, "ZodType", {
    check(...chks) {
      const def = this.def;
      return this.clone(mergeDefs(def, {
        checks: [
          ...def.checks ?? [],
          ...chks.map((ch) => typeof ch === "function" ? { _zod: { check: ch, def: { check: "custom" }, onattach: [] } } : ch)
        ]
      }), { parent: true });
    },
    with(...chks) {
      return this.check(...chks);
    },
    clone(def, params) {
      return clone(this, def, params);
    },
    brand() {
      return this;
    },
    register(reg, meta) {
      reg.add(this, meta);
      return this;
    },
    refine(check, params) {
      return this.check(refine(check, params));
    },
    superRefine(refinement, params) {
      return this.check(superRefine(refinement, params));
    },
    overwrite(fn) {
      return this.check(_overwrite(fn));
    },
    optional() {
      return optional(this);
    },
    exactOptional() {
      return exactOptional(this);
    },
    nullable() {
      return nullable(this);
    },
    nullish() {
      return optional(nullable(this));
    },
    nonoptional(params) {
      return nonoptional(this, params);
    },
    array() {
      return array(this);
    },
    or(arg) {
      return union2([this, arg]);
    },
    and(arg) {
      return intersection(this, arg);
    },
    transform(tx) {
      return pipe(this, transform(tx));
    },
    default(d) {
      return _default(this, d);
    },
    prefault(d) {
      return prefault(this, d);
    },
    catch(params) {
      return _catch(this, params);
    },
    pipe(target) {
      return pipe(this, target);
    },
    readonly() {
      return readonly(this);
    },
    describe(description) {
      const cl = this.clone();
      globalRegistry.add(cl, { description });
      return cl;
    },
    meta(...args) {
      if (args.length === 0)
        return globalRegistry.get(this);
      const cl = this.clone();
      globalRegistry.add(cl, args[0]);
      return cl;
    },
    isOptional() {
      return this.safeParse(undefined).success;
    },
    isNullable() {
      return this.safeParse(null).success;
    },
    apply(fn) {
      return fn(this);
    }
  });
  Object.defineProperty(inst, "description", {
    get() {
      return globalRegistry.get(inst)?.description;
    },
    configurable: true
  });
  return inst;
});
var _ZodString = /* @__PURE__ */ $constructor("_ZodString", (inst, def) => {
  $ZodString.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => stringProcessor(inst, ctx, json, params);
  const bag = inst._zod.bag;
  inst.format = bag.format ?? null;
  inst.minLength = bag.minimum ?? null;
  inst.maxLength = bag.maximum ?? null;
  _installLazyMethods(inst, "_ZodString", {
    regex(...args) {
      return this.check(_regex(...args));
    },
    includes(...args) {
      return this.check(_includes(...args));
    },
    startsWith(...args) {
      return this.check(_startsWith(...args));
    },
    endsWith(...args) {
      return this.check(_endsWith(...args));
    },
    min(...args) {
      return this.check(_minLength(...args));
    },
    max(...args) {
      return this.check(_maxLength(...args));
    },
    length(...args) {
      return this.check(_length(...args));
    },
    nonempty(...args) {
      return this.check(_minLength(1, ...args));
    },
    lowercase(params) {
      return this.check(_lowercase(params));
    },
    uppercase(params) {
      return this.check(_uppercase(params));
    },
    trim() {
      return this.check(_trim());
    },
    normalize(...args) {
      return this.check(_normalize(...args));
    },
    toLowerCase() {
      return this.check(_toLowerCase());
    },
    toUpperCase() {
      return this.check(_toUpperCase());
    },
    slugify() {
      return this.check(_slugify());
    }
  });
});
var ZodString = /* @__PURE__ */ $constructor("ZodString", (inst, def) => {
  $ZodString.init(inst, def);
  _ZodString.init(inst, def);
  inst.email = (params) => inst.check(_email(ZodEmail, params));
  inst.url = (params) => inst.check(_url(ZodURL, params));
  inst.jwt = (params) => inst.check(_jwt(ZodJWT, params));
  inst.emoji = (params) => inst.check(_emoji2(ZodEmoji, params));
  inst.guid = (params) => inst.check(_guid(ZodGUID, params));
  inst.uuid = (params) => inst.check(_uuid(ZodUUID, params));
  inst.uuidv4 = (params) => inst.check(_uuidv4(ZodUUID, params));
  inst.uuidv6 = (params) => inst.check(_uuidv6(ZodUUID, params));
  inst.uuidv7 = (params) => inst.check(_uuidv7(ZodUUID, params));
  inst.nanoid = (params) => inst.check(_nanoid(ZodNanoID, params));
  inst.guid = (params) => inst.check(_guid(ZodGUID, params));
  inst.cuid = (params) => inst.check(_cuid(ZodCUID, params));
  inst.cuid2 = (params) => inst.check(_cuid2(ZodCUID2, params));
  inst.ulid = (params) => inst.check(_ulid(ZodULID, params));
  inst.base64 = (params) => inst.check(_base64(ZodBase64, params));
  inst.base64url = (params) => inst.check(_base64url(ZodBase64URL, params));
  inst.xid = (params) => inst.check(_xid(ZodXID, params));
  inst.ksuid = (params) => inst.check(_ksuid(ZodKSUID, params));
  inst.ipv4 = (params) => inst.check(_ipv4(ZodIPv4, params));
  inst.ipv6 = (params) => inst.check(_ipv6(ZodIPv6, params));
  inst.cidrv4 = (params) => inst.check(_cidrv4(ZodCIDRv4, params));
  inst.cidrv6 = (params) => inst.check(_cidrv6(ZodCIDRv6, params));
  inst.e164 = (params) => inst.check(_e164(ZodE164, params));
  inst.datetime = (params) => inst.check(datetime2(params));
  inst.date = (params) => inst.check(date2(params));
  inst.time = (params) => inst.check(time2(params));
  inst.duration = (params) => inst.check(duration2(params));
});
function string2(params) {
  return _string(ZodString, params);
}
var ZodStringFormat = /* @__PURE__ */ $constructor("ZodStringFormat", (inst, def) => {
  $ZodStringFormat.init(inst, def);
  _ZodString.init(inst, def);
});
var ZodEmail = /* @__PURE__ */ $constructor("ZodEmail", (inst, def) => {
  $ZodEmail.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodGUID = /* @__PURE__ */ $constructor("ZodGUID", (inst, def) => {
  $ZodGUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodUUID = /* @__PURE__ */ $constructor("ZodUUID", (inst, def) => {
  $ZodUUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodURL = /* @__PURE__ */ $constructor("ZodURL", (inst, def) => {
  $ZodURL.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodEmoji = /* @__PURE__ */ $constructor("ZodEmoji", (inst, def) => {
  $ZodEmoji.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodNanoID = /* @__PURE__ */ $constructor("ZodNanoID", (inst, def) => {
  $ZodNanoID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCUID = /* @__PURE__ */ $constructor("ZodCUID", (inst, def) => {
  $ZodCUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCUID2 = /* @__PURE__ */ $constructor("ZodCUID2", (inst, def) => {
  $ZodCUID2.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodULID = /* @__PURE__ */ $constructor("ZodULID", (inst, def) => {
  $ZodULID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodXID = /* @__PURE__ */ $constructor("ZodXID", (inst, def) => {
  $ZodXID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodKSUID = /* @__PURE__ */ $constructor("ZodKSUID", (inst, def) => {
  $ZodKSUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodIPv4 = /* @__PURE__ */ $constructor("ZodIPv4", (inst, def) => {
  $ZodIPv4.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodIPv6 = /* @__PURE__ */ $constructor("ZodIPv6", (inst, def) => {
  $ZodIPv6.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCIDRv4 = /* @__PURE__ */ $constructor("ZodCIDRv4", (inst, def) => {
  $ZodCIDRv4.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCIDRv6 = /* @__PURE__ */ $constructor("ZodCIDRv6", (inst, def) => {
  $ZodCIDRv6.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodBase64 = /* @__PURE__ */ $constructor("ZodBase64", (inst, def) => {
  $ZodBase64.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodBase64URL = /* @__PURE__ */ $constructor("ZodBase64URL", (inst, def) => {
  $ZodBase64URL.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodE164 = /* @__PURE__ */ $constructor("ZodE164", (inst, def) => {
  $ZodE164.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodJWT = /* @__PURE__ */ $constructor("ZodJWT", (inst, def) => {
  $ZodJWT.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodNumber = /* @__PURE__ */ $constructor("ZodNumber", (inst, def) => {
  $ZodNumber.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => numberProcessor(inst, ctx, json, params);
  _installLazyMethods(inst, "ZodNumber", {
    gt(value, params) {
      return this.check(_gt(value, params));
    },
    gte(value, params) {
      return this.check(_gte(value, params));
    },
    min(value, params) {
      return this.check(_gte(value, params));
    },
    lt(value, params) {
      return this.check(_lt(value, params));
    },
    lte(value, params) {
      return this.check(_lte(value, params));
    },
    max(value, params) {
      return this.check(_lte(value, params));
    },
    int(params) {
      return this.check(int(params));
    },
    safe(params) {
      return this.check(int(params));
    },
    positive(params) {
      return this.check(_gt(0, params));
    },
    nonnegative(params) {
      return this.check(_gte(0, params));
    },
    negative(params) {
      return this.check(_lt(0, params));
    },
    nonpositive(params) {
      return this.check(_lte(0, params));
    },
    multipleOf(value, params) {
      return this.check(_multipleOf(value, params));
    },
    step(value, params) {
      return this.check(_multipleOf(value, params));
    },
    finite() {
      return this;
    }
  });
  const bag = inst._zod.bag;
  inst.minValue = Math.max(bag.minimum ?? Number.NEGATIVE_INFINITY, bag.exclusiveMinimum ?? Number.NEGATIVE_INFINITY) ?? null;
  inst.maxValue = Math.min(bag.maximum ?? Number.POSITIVE_INFINITY, bag.exclusiveMaximum ?? Number.POSITIVE_INFINITY) ?? null;
  inst.isInt = (bag.format ?? "").includes("int") || Number.isSafeInteger(bag.multipleOf ?? 0.5);
  inst.isFinite = true;
  inst.format = bag.format ?? null;
});
function number2(params) {
  return _number(ZodNumber, params);
}
var ZodNumberFormat = /* @__PURE__ */ $constructor("ZodNumberFormat", (inst, def) => {
  $ZodNumberFormat.init(inst, def);
  ZodNumber.init(inst, def);
});
function int(params) {
  return _int(ZodNumberFormat, params);
}
var ZodBoolean = /* @__PURE__ */ $constructor("ZodBoolean", (inst, def) => {
  $ZodBoolean.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => booleanProcessor(inst, ctx, json, params);
});
function boolean2(params) {
  return _boolean(ZodBoolean, params);
}
var ZodNull = /* @__PURE__ */ $constructor("ZodNull", (inst, def) => {
  $ZodNull.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => nullProcessor(inst, ctx, json, params);
});
function _null3(params) {
  return _null2(ZodNull, params);
}
var ZodUnknown = /* @__PURE__ */ $constructor("ZodUnknown", (inst, def) => {
  $ZodUnknown.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => unknownProcessor(inst, ctx, json, params);
});
function unknown() {
  return _unknown(ZodUnknown);
}
var ZodNever = /* @__PURE__ */ $constructor("ZodNever", (inst, def) => {
  $ZodNever.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => neverProcessor(inst, ctx, json, params);
});
function never(params) {
  return _never(ZodNever, params);
}
var ZodArray = /* @__PURE__ */ $constructor("ZodArray", (inst, def) => {
  $ZodArray.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => arrayProcessor(inst, ctx, json, params);
  inst.element = def.element;
  _installLazyMethods(inst, "ZodArray", {
    min(n, params) {
      return this.check(_minLength(n, params));
    },
    nonempty(params) {
      return this.check(_minLength(1, params));
    },
    max(n, params) {
      return this.check(_maxLength(n, params));
    },
    length(n, params) {
      return this.check(_length(n, params));
    },
    unwrap() {
      return this.element;
    }
  });
});
function array(element, params) {
  return _array(ZodArray, element, params);
}
var ZodObject = /* @__PURE__ */ $constructor("ZodObject", (inst, def) => {
  $ZodObjectJIT.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => objectProcessor(inst, ctx, json, params);
  defineLazy(inst, "shape", () => {
    return def.shape;
  });
  _installLazyMethods(inst, "ZodObject", {
    keyof() {
      return _enum(Object.keys(this._zod.def.shape));
    },
    catchall(catchall) {
      return this.clone({ ...this._zod.def, catchall });
    },
    passthrough() {
      return this.clone({ ...this._zod.def, catchall: unknown() });
    },
    loose() {
      return this.clone({ ...this._zod.def, catchall: unknown() });
    },
    strict() {
      return this.clone({ ...this._zod.def, catchall: never() });
    },
    strip() {
      return this.clone({ ...this._zod.def, catchall: undefined });
    },
    extend(incoming) {
      return extend(this, incoming);
    },
    safeExtend(incoming) {
      return safeExtend(this, incoming);
    },
    merge(other) {
      return merge(this, other);
    },
    pick(mask) {
      return pick(this, mask);
    },
    omit(mask) {
      return omit(this, mask);
    },
    partial(...args) {
      return partial(ZodOptional, this, args[0]);
    },
    required(...args) {
      return required(ZodNonOptional, this, args[0]);
    }
  });
});
function object(shape, params) {
  const def = {
    type: "object",
    shape: shape ?? {},
    ...normalizeParams(params)
  };
  return new ZodObject(def);
}
var ZodUnion = /* @__PURE__ */ $constructor("ZodUnion", (inst, def) => {
  $ZodUnion.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => unionProcessor(inst, ctx, json, params);
  inst.options = def.options;
});
function union2(options, params) {
  return new ZodUnion({
    type: "union",
    options,
    ...normalizeParams(params)
  });
}
var ZodIntersection = /* @__PURE__ */ $constructor("ZodIntersection", (inst, def) => {
  $ZodIntersection.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => intersectionProcessor(inst, ctx, json, params);
});
function intersection(left, right) {
  return new ZodIntersection({
    type: "intersection",
    left,
    right
  });
}
var ZodRecord = /* @__PURE__ */ $constructor("ZodRecord", (inst, def) => {
  $ZodRecord.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => recordProcessor(inst, ctx, json, params);
  inst.keyType = def.keyType;
  inst.valueType = def.valueType;
});
function record(keyType, valueType, params) {
  if (!valueType || !valueType._zod) {
    return new ZodRecord({
      type: "record",
      keyType: string2(),
      valueType: keyType,
      ...normalizeParams(valueType)
    });
  }
  return new ZodRecord({
    type: "record",
    keyType,
    valueType,
    ...normalizeParams(params)
  });
}
var ZodEnum = /* @__PURE__ */ $constructor("ZodEnum", (inst, def) => {
  $ZodEnum.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => enumProcessor(inst, ctx, json, params);
  inst.enum = def.entries;
  inst.options = Object.values(def.entries);
  const keys = new Set(Object.keys(def.entries));
  inst.extract = (values, params) => {
    const newEntries = {};
    for (const value of values) {
      if (keys.has(value)) {
        newEntries[value] = def.entries[value];
      } else
        throw new Error(`Key ${value} not found in enum`);
    }
    return new ZodEnum({
      ...def,
      checks: [],
      ...normalizeParams(params),
      entries: newEntries
    });
  };
  inst.exclude = (values, params) => {
    const newEntries = { ...def.entries };
    for (const value of values) {
      if (keys.has(value)) {
        delete newEntries[value];
      } else
        throw new Error(`Key ${value} not found in enum`);
    }
    return new ZodEnum({
      ...def,
      checks: [],
      ...normalizeParams(params),
      entries: newEntries
    });
  };
});
function _enum(values, params) {
  const entries = Array.isArray(values) ? Object.fromEntries(values.map((v) => [v, v])) : values;
  return new ZodEnum({
    type: "enum",
    entries,
    ...normalizeParams(params)
  });
}
var ZodLiteral = /* @__PURE__ */ $constructor("ZodLiteral", (inst, def) => {
  $ZodLiteral.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => literalProcessor(inst, ctx, json, params);
  inst.values = new Set(def.values);
  Object.defineProperty(inst, "value", {
    get() {
      if (def.values.length > 1) {
        throw new Error("This schema contains multiple valid literal values. Use `.values` instead.");
      }
      return def.values[0];
    }
  });
});
function literal(value, params) {
  return new ZodLiteral({
    type: "literal",
    values: Array.isArray(value) ? value : [value],
    ...normalizeParams(params)
  });
}
var ZodTransform = /* @__PURE__ */ $constructor("ZodTransform", (inst, def) => {
  $ZodTransform.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => transformProcessor(inst, ctx, json, params);
  inst._zod.parse = (payload, _ctx) => {
    if (_ctx.direction === "backward") {
      throw new $ZodEncodeError(inst.constructor.name);
    }
    payload.addIssue = (issue2) => {
      if (typeof issue2 === "string") {
        payload.issues.push(issue(issue2, payload.value, def));
      } else {
        const _issue = issue2;
        if (_issue.fatal)
          _issue.continue = false;
        _issue.code ?? (_issue.code = "custom");
        _issue.input ?? (_issue.input = payload.value);
        _issue.inst ?? (_issue.inst = inst);
        payload.issues.push(issue(_issue));
      }
    };
    const output = def.transform(payload.value, payload);
    if (output instanceof Promise) {
      return output.then((output) => {
        payload.value = output;
        payload.fallback = true;
        return payload;
      });
    }
    payload.value = output;
    payload.fallback = true;
    return payload;
  };
});
function transform(fn) {
  return new ZodTransform({
    type: "transform",
    transform: fn
  });
}
var ZodOptional = /* @__PURE__ */ $constructor("ZodOptional", (inst, def) => {
  $ZodOptional.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => optionalProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function optional(innerType) {
  return new ZodOptional({
    type: "optional",
    innerType
  });
}
var ZodExactOptional = /* @__PURE__ */ $constructor("ZodExactOptional", (inst, def) => {
  $ZodExactOptional.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => optionalProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function exactOptional(innerType) {
  return new ZodExactOptional({
    type: "optional",
    innerType
  });
}
var ZodNullable = /* @__PURE__ */ $constructor("ZodNullable", (inst, def) => {
  $ZodNullable.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => nullableProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function nullable(innerType) {
  return new ZodNullable({
    type: "nullable",
    innerType
  });
}
var ZodDefault = /* @__PURE__ */ $constructor("ZodDefault", (inst, def) => {
  $ZodDefault.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => defaultProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
  inst.removeDefault = inst.unwrap;
});
function _default(innerType, defaultValue) {
  return new ZodDefault({
    type: "default",
    innerType,
    get defaultValue() {
      return typeof defaultValue === "function" ? defaultValue() : shallowClone(defaultValue);
    }
  });
}
var ZodPrefault = /* @__PURE__ */ $constructor("ZodPrefault", (inst, def) => {
  $ZodPrefault.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => prefaultProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function prefault(innerType, defaultValue) {
  return new ZodPrefault({
    type: "prefault",
    innerType,
    get defaultValue() {
      return typeof defaultValue === "function" ? defaultValue() : shallowClone(defaultValue);
    }
  });
}
var ZodNonOptional = /* @__PURE__ */ $constructor("ZodNonOptional", (inst, def) => {
  $ZodNonOptional.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => nonoptionalProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function nonoptional(innerType, params) {
  return new ZodNonOptional({
    type: "nonoptional",
    innerType,
    ...normalizeParams(params)
  });
}
var ZodCatch = /* @__PURE__ */ $constructor("ZodCatch", (inst, def) => {
  $ZodCatch.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => catchProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
  inst.removeCatch = inst.unwrap;
});
function _catch(innerType, catchValue) {
  return new ZodCatch({
    type: "catch",
    innerType,
    catchValue: typeof catchValue === "function" ? catchValue : () => catchValue
  });
}
var ZodPipe = /* @__PURE__ */ $constructor("ZodPipe", (inst, def) => {
  $ZodPipe.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => pipeProcessor(inst, ctx, json, params);
  inst.in = def.in;
  inst.out = def.out;
});
function pipe(in_, out) {
  return new ZodPipe({
    type: "pipe",
    in: in_,
    out
  });
}
var ZodReadonly = /* @__PURE__ */ $constructor("ZodReadonly", (inst, def) => {
  $ZodReadonly.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => readonlyProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function readonly(innerType) {
  return new ZodReadonly({
    type: "readonly",
    innerType
  });
}
var ZodLazy = /* @__PURE__ */ $constructor("ZodLazy", (inst, def) => {
  $ZodLazy.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => lazyProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.getter();
});
function lazy(getter) {
  return new ZodLazy({
    type: "lazy",
    getter
  });
}
var ZodCustom = /* @__PURE__ */ $constructor("ZodCustom", (inst, def) => {
  $ZodCustom.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => customProcessor(inst, ctx, json, params);
});
function refine(fn, _params = {}) {
  return _refine(ZodCustom, fn, _params);
}
function superRefine(fn, params) {
  return _superRefine(fn, params);
}
function json(params) {
  const jsonSchema = lazy(() => {
    return union2([string2(params), number2(), boolean2(), _null3(), array(jsonSchema), record(string2(), jsonSchema)]);
  });
  return jsonSchema;
}
// ../ts-spaces/burogusaito-2/node_modules/@hatch/space-sdk/dist/server-contract.js
var ACTION_BRAND = "@hatch/space-sdk/action/v1";
var LEGACY_ACTION_BRAND = Symbol.for("@hatch/space-sdk/action");
function createDefineAction() {
  return function defineAction(spec) {
    return {
      __brand: ACTION_BRAND,
      request: spec.request,
      response: spec.response,
      ...spec.description !== undefined ? { description: spec.description } : {},
      ...spec.privileged !== undefined ? { privileged: spec.privileged } : {},
      handler: spec.handler
    };
  };
}
// ../ts-spaces/burogusaito-2/node_modules/@hatch/space-sdk/dist/saved_product_lists.js
var SAVED_PRODUCT_LISTS_OWNER_ONLY_CODE = "saved_product_lists_owner_only";
var SAVED_PRODUCT_LISTS_UNAVAILABLE_BRAND = "@hatch/space-sdk/SavedProductListsUnavailableError/v1";

class SavedProductListsUnavailableError extends Error {
  __brand = SAVED_PRODUCT_LISTS_UNAVAILABLE_BRAND;
  code = SAVED_PRODUCT_LISTS_OWNER_ONLY_CODE;
  constructor(message = "Live saved products are available only to the Space owner", options) {
    super(message, options);
    this.name = "SavedProductListsUnavailableError";
  }
  static is(value) {
    if (value instanceof SavedProductListsUnavailableError)
      return true;
    return typeof value === "object" && value !== null && value.__brand === SAVED_PRODUCT_LISTS_UNAVAILABLE_BRAND;
  }
}
var CHECKED_FIELDS = ["name", "price", "sale_price", "currency"];
function sameSave(a, b) {
  return a.product.citation_id !== undefined && a.product.citation_id === b.product.citation_id && a.product.url === b.product.url && a.savedAt !== null && a.savedAt === b.savedAt;
}
function mergeSavedProductListsCache(previous, next) {
  if (!previous)
    return next;
  return {
    lists: next.lists.map((list) => {
      const earlier = previous.lists.find((candidate) => candidate.list === list.list);
      if (!earlier)
        return list;
      return {
        ...list,
        items: list.items.map((item) => {
          if (item.product.type !== "catalog" || item.price !== "saved" && item.price !== "refreshing") {
            return item;
          }
          const checked = earlier.items.find((candidate) => (candidate.price === "current" || candidate.price === "cached") && sameSave(candidate, item));
          if (!checked)
            return item;
          const product = { ...item.product };
          for (const field of CHECKED_FIELDS) {
            if (checked.product[field] === undefined)
              delete product[field];
            else
              product[field] = checked.product[field];
          }
          return { ...item, product, price: "cached" };
        })
      };
    })
  };
}

// ../ts-spaces/burogusaito-2/node_modules/@hatch/space-sdk/dist/saved_products_action.js
var MAX_LISTS = 20;
var MAX_LIST_NAME_BYTES = 256;
var CACHE_TABLE = "hatch_saved_products";
var IMAGE_KEY = /^saved-products\/[0-9a-f]{64}\.img$/;
var IMAGE_CONTENT_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);
var MAX_COMMIT_ATTEMPTS = 5;
var displayMessage = string2().refine((message) => message.trim().length > 0);
var savedProductsMessagesSchema = object({
  currentPrice: displayMessage,
  lastCheckedPrice: displayMessage,
  savedPrice: displayMessage,
  snapshotNotice: displayMessage,
  unavailableNotice: displayMessage,
  ownerSharedCopyNotice: displayMessage
});
var ENGLISH_MESSAGES = {
  currentPrice: "Current price",
  lastCheckedPrice: "Last checked price",
  savedPrice: "Saved price",
  snapshotNotice: "These are the saved products from the owner's last visit; prices may have changed since.",
  unavailableNotice: "Saved products aren't available in this copy.",
  ownerSharedCopyNotice: "This is your shared copy. Open the original Space in Muse to see live saved products."
};
var SAVED_PRODUCTS_REQUEST_SCHEMA = object({}).strict();
var PRODUCT_SCHEMA = object({
  type: _enum(["catalog", "marketplace", "browser"]),
  url: string2(),
  name: string2(),
  image_url: string2().nullable().optional(),
  citation_id: string2().optional(),
  product_id: string2().optional(),
  provider: string2().optional(),
  retailer_name: string2().optional(),
  brand: string2().optional(),
  price: string2().optional(),
  sale_price: string2().optional(),
  currency: string2().optional()
}).catchall(json());
var SAVED_PRODUCTS_RESPONSE_SCHEMA = object({
  lists: array(object({
    list: string2(),
    missing: boolean2(),
    items: array(object({
      product: PRODUCT_SCHEMA,
      image: string2().nullable(),
      priceLabel: string2().nullable()
    }))
  })),
  snapshotAt: string2().nullable(),
  notice: string2().nullable()
});
function savedProductsActionFor() {
  const defineAction = createDefineAction();
  return function savedProductsAction(options) {
    const configured = options?.messages;
    const messages = configured === "en" ? ENGLISH_MESSAGES : authoredMessages(configured);
    const selection = selectionOf(options);
    return defineAction({
      request: SAVED_PRODUCTS_REQUEST_SCHEMA,
      response: SAVED_PRODUCTS_RESPONSE_SCHEMA,
      description: "Returns the owner's saved product lists for this page: live for the owner, and the owner's last saved copy for anyone else.",
      handler: (ctx) => readSavedProducts(ctx, selection, messages)
    });
  };
}
function authoredMessages(configured) {
  const result = savedProductsMessagesSchema.safeParse(configured);
  if (!result.success) {
    throw new TypeError(`savedProductsAction requires messages: "en" for an English Space or all six display messages in the Space's language`);
  }
  return result.data;
}
function selectionOf(options) {
  if (options.lists === undefined)
    return { key: "declared", lists: [] };
  const lists = [...options.lists];
  if (lists.length === 0 || lists.length > MAX_LISTS) {
    throw new TypeError("savedProductsAction takes 1 to 20 list names");
  }
  const encoder = new TextEncoder;
  for (const name of lists) {
    if (typeof name !== "string" || name.length === 0 || encoder.encode(name).length > MAX_LIST_NAME_BYTES) {
      throw new TypeError("savedProductsAction takes list names of 1 to 256 UTF-8 bytes");
    }
  }
  if (new Set(lists).size !== lists.length) {
    throw new TypeError("savedProductsAction takes unique list names");
  }
  return { key: `lists:${JSON.stringify(lists)}`, lists };
}
async function readSavedProducts(ctx, selection, messages) {
  const startedMs = Date.now();
  let live;
  try {
    live = await ctx.tool.saved_product_lists(selection.lists);
  } catch (error) {
    if (!SavedProductListsUnavailableError.is(error))
      throw error;
    return savedCopy(ctx, selection, messages);
  }
  const lists = await commitLiveRead(ctx, selection, live, startedMs);
  return {
    lists: await publicLists(ctx, lists, { live: true, messages }),
    snapshotAt: null,
    notice: null
  };
}
async function savedCopy(ctx, selection, messages) {
  const ownerCopy = ctx.viewer?.source === "cloudflare" && ctx.viewer.isOwner === true;
  const unavailable = { lists: [], snapshotAt: null, notice: ownerCopy ? messages.ownerSharedCopyNotice : messages.unavailableNotice };
  const declared = ctx.savedProductLists;
  const names = selection.lists.length === 0 ? declared : selection.lists;
  if (declared === undefined || names === undefined || names.some((name) => !declared.includes(name))) {
    return unavailable;
  }
  const db = ctx.db();
  const row = await cacheTableExists(db) ? await readRow(db, selection) : null;
  if (row === null)
    return unavailable;
  const saved = new Map(row.lists.lists.map((list) => [list.list, list]));
  const lists = names.flatMap((name) => saved.get(name) ?? []);
  if (lists.length === 0)
    return unavailable;
  return {
    lists: await publicLists(ctx, { lists }, { live: false, messages }),
    snapshotAt: row.readAt,
    notice: ownerCopy ? messages.ownerSharedCopyNotice : messages.snapshotNotice
  };
}
async function commitLiveRead(ctx, selection, live, startedMs) {
  const db = ctx.db();
  await db.run(sql`CREATE TABLE IF NOT EXISTS hatch_saved_products (
      selection TEXT PRIMARY KEY NOT NULL,
      revision INTEGER NOT NULL,
      started_ms INTEGER NOT NULL,
      read_at TEXT NOT NULL,
      fingerprint TEXT NOT NULL,
      lists TEXT NOT NULL
    )`);
  const readAt = new Date().toISOString();
  const fresh = withoutPhotoUrls(live);
  for (let attempt = 0;attempt < MAX_COMMIT_ATTEMPTS; attempt += 1) {
    const row = await readRow(db, selection);
    if (row !== null && row.startedMs > startedMs)
      return row.lists;
    const merged = mergeSavedProductListsCache(row?.lists, fresh);
    const fingerprint = await fingerprintOf(merged);
    const body = JSON.stringify(merged);
    const committed = row === null ? await db.all(sql`INSERT INTO hatch_saved_products (selection, revision, started_ms, read_at, fingerprint, lists)
              VALUES (${selection.key}, 1, ${startedMs}, ${readAt}, ${fingerprint}, ${body})
              ON CONFLICT(selection) DO NOTHING RETURNING revision`) : await db.all(sql`UPDATE hatch_saved_products
              SET revision = revision + 1, started_ms = ${startedMs}, read_at = ${readAt},
                fingerprint = ${fingerprint}, lists = ${body}
              WHERE selection = ${selection.key} AND revision = ${row.revision} RETURNING revision`);
    if (committed.length === 0)
      continue;
    if (row?.fingerprint !== fingerprint)
      ctx.invalidateQueries();
    return merged;
  }
  throw new Error("the saved products cache kept changing during this read; try again");
}
async function cacheTableExists(db) {
  const rows = await db.all(sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ${CACHE_TABLE}`);
  return rows.length > 0;
}
var STORED_ITEM = object({
  product: PRODUCT_SCHEMA,
  image: _null3(),
  imageKey: string2().regex(IMAGE_KEY).nullable(),
  imageVersion: string2().min(1).nullable(),
  savedAt: string2().nullable(),
  price: _enum(["current", "saved", "refreshing", "cached"])
});
var STORED_LISTS = object({
  lists: array(object({ list: string2(), missing: boolean2(), items: array(STORED_ITEM) }))
});
var STORED_ROW = object({
  revision: number2().int(),
  started_ms: number2().int(),
  read_at: string2(),
  fingerprint: string2(),
  lists: string2()
});
async function readRow(db, selection) {
  const rows = await db.all(sql`SELECT revision, started_ms, read_at, fingerprint, lists FROM hatch_saved_products
      WHERE selection = ${selection.key}`);
  if (rows.length === 0)
    return null;
  const row = STORED_ROW.safeParse(rows[0]);
  let lists;
  try {
    lists = row.success ? JSON.parse(row.data.lists) : undefined;
  } catch {
    lists = undefined;
  }
  const parsed = STORED_LISTS.safeParse(lists);
  if (!row.success || !parsed.success) {
    throw new Error("the saved products cache in this Space's database is unreadable");
  }
  return {
    revision: row.data.revision,
    startedMs: row.data.started_ms,
    readAt: row.data.read_at,
    fingerprint: row.data.fingerprint,
    lists: parsed.data
  };
}
function withoutPhotoUrls(lists) {
  return {
    lists: lists.lists.map((list) => ({
      ...list,
      items: list.items.map((item) => ({ ...item, image: null }))
    }))
  };
}
async function fingerprintOf(lists) {
  const shown = lists.lists.map((list) => ({
    list: list.list,
    missing: list.missing,
    items: list.items.map((item) => {
      const { image_url: _expiring, ...product } = item.product;
      return {
        product,
        imageKey: item.imageKey,
        imageVersion: item.imageVersion,
        savedAt: item.savedAt,
        price: item.price === "current" || item.price === "cached" ? "checked" : "saved"
      };
    })
  }));
  const bytes = new TextEncoder().encode(canonicalJson(shown));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
function canonicalJson(value) {
  if (Array.isArray(value))
    return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value).filter(([, field]) => field !== undefined).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    return `{${entries.map(([key, field]) => `${JSON.stringify(key)}:${canonicalJson(field)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}
async function publicLists(ctx, lists, { live, messages }) {
  const photos = new Map;
  const photo = (item) => {
    const { imageKey: key, imageVersion: version } = item;
    if (key === null || version === null)
      return Promise.resolve(null);
    const cacheKey = `${key}
${version}`;
    let url = photos.get(cacheKey);
    if (url === undefined) {
      url = live ? versionedUrl(ctx, key, version) : storedPhotoUrl(ctx, key);
      photos.set(cacheKey, url);
    }
    return url;
  };
  return Promise.all(lists.lists.map(async (list) => ({
    list: list.list,
    missing: list.missing,
    items: await Promise.all(list.items.map(async (item) => ({
      product: item.product,
      image: await photo(item),
      priceLabel: priceLabel(item, live, messages)
    })))
  })));
}
async function storedPhotoUrl(ctx, key) {
  const stored = await ctx.blobs.head(key);
  if (stored === null || stored.key !== key || !IMAGE_CONTENT_TYPES.has(stored.contentType) || stored.size <= 0 || stored.etag.length === 0) {
    return null;
  }
  return versionedUrl(ctx, key, stored.etag);
}
async function versionedUrl(ctx, key, version) {
  const url = await ctx.blobs.getUrl(key);
  const hash = url.indexOf("#");
  const [base, fragment] = hash === -1 ? [url, ""] : [url.slice(0, hash), url.slice(hash)];
  return `${base}${base.includes("?") ? "&" : "?"}v=${encodeURIComponent(version)}${fragment}`;
}
function priceLabel(item, live, messages) {
  const { price, sale_price: sale } = item.product;
  if (!price && !sale)
    return null;
  switch (item.price) {
    case "current":
      return live ? messages.currentPrice : messages.lastCheckedPrice;
    case "cached":
      return messages.lastCheckedPrice;
    case "saved":
    case "refreshing":
      return messages.savedPrice;
  }
}

// ../ts-spaces/burogusaito-2/node_modules/@hatch/space-sdk/dist/index.js
var defineAction = createDefineAction();
var savedProductsAction = savedProductsActionFor();

// src/actions.ts
import { AsyncLocalStorage } from "async_hooks";
import { randomBytes, scrypt, timingSafeEqual } from "crypto";

// src/schema.ts
var articles = sqliteTable("articles", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  slug: text("slug").notNull(),
  title: text("title").notNull(),
  subtitle: text("subtitle").notNull().default(""),
  body: text("body").notNull(),
  excerpt: text("excerpt").notNull().default(""),
  category: text("category").notNull().default("\u672A\u5206\u985E"),
  tags: text("tags").notNull().default("[]"),
  status: text("status", { enum: ["draft", "published", "scheduled"] }).notNull().default("draft"),
  featured: integer("featured", { mode: "boolean" }).notNull().default(false),
  coverKey: text("cover_key").notNull().default(""),
  accountId: integer("account_id"),
  adsDisabled: integer("ads_disabled", { mode: "boolean" }).notNull().default(false),
  series: text("series").notNull().default(""),
  seriesOrder: integer("series_order").notNull().default(0),
  paid: integer("paid", { mode: "boolean" }).notNull().default(false),
  paidUrl: text("paid_url").notNull().default(""),
  noindex: integer("noindex", { mode: "boolean" }).notNull().default(false),
  publishedAt: integer("published_at", { mode: "timestamp_ms" }),
  scheduledAt: integer("scheduled_at", { mode: "timestamp_ms" }),
  views: integer("views").notNull().default(0),
  likes: integer("likes").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date),
  blogId: integer("blog_id").notNull().default(1)
}, (t) => [uniqueIndex("articles_blog_slug").on(t.blogId, t.slug)]);
var settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull().default("")
});
var contactMessages = sqliteTable("contact_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  email: text("email").notNull(),
  message: text("message").notNull(),
  blogId: integer("blog_id"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date)
});
var accounts = sqliteTable("accounts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  note: text("note").notNull().default(""),
  xHandle: text("x_handle").notNull().default(""),
  autoX: integer("auto_x", { mode: "boolean" }).notNull().default(false),
  xTemplate: text("x_template").notNull().default(""),
  apiKeyHash: text("api_key_hash").notNull().default(""),
  isDefault: integer("is_default", { mode: "boolean" }).notNull().default(false),
  canCreateBlogs: integer("can_create_blogs", { mode: "boolean" }).notNull().default(false),
  defaultBlogId: integer("default_blog_id"),
  bio: text("bio").notNull().default(""),
  avatarKey: text("avatar_key").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date)
});
var adminSessions = sqliteTable("admin_sessions", {
  token: text("token").primaryKey(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date)
});
var media = sqliteTable("media", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  blobKey: text("blob_key").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull().default(0),
  alt: text("alt").notNull().default(""),
  blogId: integer("blog_id"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date)
});
var comments = sqliteTable("comments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  articleId: integer("article_id").notNull(),
  name: text("name").notNull(),
  body: text("body").notNull(),
  status: text("status", { enum: ["pending", "approved"] }).notNull().default("pending"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date)
});
var subscribers = sqliteTable("subscribers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  email: text("email").notNull(),
  blogId: integer("blog_id").notNull().default(1),
  unsubscribeToken: text("unsubscribe_token").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date)
}, (t) => [uniqueIndex("subscribers_blog_email").on(t.blogId, t.email)]);
var notificationJobs = sqliteTable("notification_jobs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  blogId: integer("blog_id").notNull(),
  articleId: integer("article_id").notNull(),
  email: text("email").notNull(),
  status: text("status", { enum: ["pending", "sent", "failed", "skipped"] }).notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date),
  sentAt: integer("sent_at", { mode: "timestamp_ms" })
}, (t) => [
  uniqueIndex("notification_jobs_article_email").on(t.articleId, t.email),
  index("notification_jobs_status").on(t.status)
]);
var articleRevisions = sqliteTable("article_revisions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  articleId: integer("article_id").notNull(),
  title: text("title").notNull(),
  subtitle: text("subtitle").notNull().default(""),
  body: text("body").notNull(),
  excerpt: text("excerpt").notNull().default(""),
  category: text("category").notNull().default("\u672A\u5206\u985E"),
  tags: text("tags").notNull().default("[]"),
  savedAt: integer("saved_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date)
});
var xPosts = sqliteTable("x_posts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  accountId: integer("account_id").notNull(),
  articleId: integer("article_id").notNull(),
  text: text("text").notNull(),
  status: text("status", { enum: ["pending", "posted", "skipped"] }).notNull().default("pending"),
  postUrl: text("post_url").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date),
  postedAt: integer("posted_at", { mode: "timestamp_ms" })
});
var viewEvents = sqliteTable("view_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  articleId: integer("article_id").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date)
});
var articleLikes = sqliteTable("article_likes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  articleId: integer("article_id").notNull(),
  visitorHash: text("visitor_hash").notNull(),
  ipHash: text("ip_hash").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date)
}, (t) => [uniqueIndex("article_likes_article_visitor").on(t.articleId, t.visitorHash)]);
var redirects = sqliteTable("redirects", {
  blogId: integer("blog_id").notNull().default(1),
  fromSlug: text("from_slug").notNull(),
  toSlug: text("to_slug").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date)
}, (t) => [primaryKey({ columns: [t.blogId, t.fromSlug] })]);
var blogs = sqliteTable("blogs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  logoKey: text("logo_key").notNull().default(""),
  ownerAccountId: integer("owner_account_id").notNull(),
  adsEnabled: integer("ads_enabled", { mode: "boolean" }).notNull().default(true),
  fontHeading: text("font_heading").notNull().default(""),
  fontBody: text("font_body").notNull().default(""),
  indexable: integer("indexable", { mode: "boolean" }).notNull().default(false),
  status: text("status", { enum: ["active", "suspended"] }).notNull().default("active"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date)
});
var blogMembers = sqliteTable("blog_members", {
  blogId: integer("blog_id").notNull(),
  accountId: integer("account_id").notNull(),
  role: text("role", { enum: ["owner", "poster"] }).notNull().default("poster"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date)
}, (t) => [primaryKey({ columns: [t.blogId, t.accountId] })]);
var blogEvents = sqliteTable("blog_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  blogId: integer("blog_id"),
  accountId: integer("account_id"),
  actor: text("actor").notNull().default("api"),
  action: text("action").notNull(),
  detail: text("detail").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date)
});
var legacyRedirects = sqliteTable("legacy_redirects", {
  fromSlug: text("from_slug").primaryKey(),
  toBlogSlug: text("to_blog_slug").notNull(),
  toSlug: text("to_slug").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date)
});

// src/actions.ts
var requestIpStorage = new AsyncLocalStorage;
function sourceIp() {
  return requestIpStorage.getStore() ?? "unknown";
}
var requestAdminTokenStorage = new AsyncLocalStorage;
function cookieAdminToken() {
  return requestAdminTokenStorage.getStore() ?? "";
}
var requestVisitorStorage = new AsyncLocalStorage;
function visitorToken() {
  return requestVisitorStorage.getStore() ?? "";
}
function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
var RATE_LIMIT_MESSAGE = "\u8A66\u884C\u56DE\u6570\u304C\u591A\u3059\u304E\u307E\u3059\u3002\u3057\u3070\u3089\u304F\u6642\u9593\u3092\u304A\u3044\u3066\u304B\u3089\u3082\u3046\u4E00\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002";
var authFailures = new Map;
var globalAuthFailureTimes = [];
var globalAuthLockedUntil = 0;
function assertAuthNotLocked() {
  const now = Date.now();
  if (now < globalAuthLockedUntil)
    throw httpError(429, RATE_LIMIT_MESSAGE);
  const rec = authFailures.get(sourceIp());
  if (rec && now < rec.lockedUntil)
    throw httpError(429, RATE_LIMIT_MESSAGE);
}
async function noteAuthFailure(kind) {
  const ip = sourceIp();
  const now = Date.now();
  let rec = authFailures.get(ip);
  if (!rec || now - rec.windowStart > 15 * 60000) {
    rec = { count: 0, windowStart: now, lockedUntil: 0 };
    authFailures.set(ip, rec);
  }
  rec.count += 1;
  while (globalAuthFailureTimes.length > 0 && now - (globalAuthFailureTimes[0] ?? 0) > 10 * 60000) {
    globalAuthFailureTimes.shift();
  }
  globalAuthFailureTimes.push(now);
  if (globalAuthFailureTimes.length >= 100 && now >= globalAuthLockedUntil) {
    globalAuthLockedUntil = now + 5 * 60000;
    console.log(`[auth] global lockout engaged (${globalAuthFailureTimes.length} failures/10min)`);
  }
  console.log(`[auth] ${kind} failure ip=${ip} count=${rec.count}`);
  if (rec.count >= 10) {
    rec.lockedUntil = now + 15 * 60000;
    console.log(`[auth] ip lockout engaged ip=${ip} until=${new Date(rec.lockedUntil).toISOString()}`);
  } else if (rec.count >= 5) {
    await sleep(Math.min(1000 * 2 ** (rec.count - 5), 16000));
  }
}
function noteAuthSuccess() {
  authFailures.delete(sourceIp());
}
var rateBuckets = new Map;
var viewDedup = new Map;
function checkRateLimit(key, limit, windowMs) {
  const now = Date.now();
  const hits = (rateBuckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    rateBuckets.set(key, hits);
    throw httpError(429, RATE_LIMIT_MESSAGE);
  }
  hits.push(now);
  rateBuckets.set(key, hits);
}
var LIKE_IP_TOKEN_CAP = 5;
async function likeIdentity() {
  const token = visitorToken();
  return {
    visitorHash: await sha256Hex(token ? `tok:${token}` : `ip:${sourceIp()}`),
    ipHash: await sha256Hex(`ip:${sourceIp()}`)
  };
}
var SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };
var SCRYPT_KEYLEN = 32;
function scryptAsync(password, salt, keylen, params) {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keylen, params, (err, key) => err ? reject(err) : resolve(key));
  });
}
async function hashPasscode(passcode) {
  const salt = randomBytes(16);
  const key = await scryptAsync(passcode, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS);
  return [
    "scrypt",
    "v1",
    `N=${SCRYPT_PARAMS.N},r=${SCRYPT_PARAMS.r},p=${SCRYPT_PARAMS.p}`,
    salt.toString("base64"),
    key.toString("base64")
  ].join("$");
}
async function verifyPasscode(stored, passcode) {
  if (stored.startsWith("scrypt$")) {
    const parts = stored.split("$");
    if (parts.length !== 5)
      return { ok: false, legacy: false };
    const paramMap = new Map((parts[2] ?? "").split(",").map((kv) => {
      const [k, v] = kv.split("=");
      return [k, Number(v)];
    }));
    const params = {
      N: paramMap.get("N") ?? SCRYPT_PARAMS.N,
      r: paramMap.get("r") ?? SCRYPT_PARAMS.r,
      p: paramMap.get("p") ?? SCRYPT_PARAMS.p
    };
    const salt = Buffer.from(parts[3] ?? "", "base64");
    const expected = Buffer.from(parts[4] ?? "", "base64");
    if (expected.length === 0)
      return { ok: false, legacy: false };
    const candidate = await scryptAsync(passcode, salt, expected.length, params);
    return {
      ok: candidate.length === expected.length && timingSafeEqual(candidate, expected),
      legacy: false
    };
  }
  const [salt, hash] = stored.split(":");
  if (!salt || !hash)
    return { ok: false, legacy: false };
  const candidate = Buffer.from(await sha256Hex(`${salt}:${passcode}`), "utf8");
  const expected = Buffer.from(hash, "utf8");
  return {
    ok: candidate.length === expected.length && timingSafeEqual(candidate, expected),
    legacy: true
  };
}
async function createAdminSession(ctx) {
  const token = randomToken();
  await ctx.db().insert(adminSessions).values({
    token: await sha256Hex(token),
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
  });
  return token;
}
async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function randomToken(bytes = 24) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return [...buf].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function getRawSetting(ctx, key) {
  const db = ctx.db();
  const rows = await db.select().from(settings).where(eq(settings.key, key));
  return rows[0]?.value ?? "";
}
async function setRawSetting(ctx, key, value) {
  const db = ctx.db();
  await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
}
async function requireAdmin(ctx, token) {
  const presented = token || cookieAdminToken();
  if (!presented)
    throw httpError(401, "\u7BA1\u7406\u753B\u9762\u306E\u30ED\u30C3\u30AF\u3092\u89E3\u9664\u3057\u3066\u304F\u3060\u3055\u3044\u3002");
  const db = ctx.db();
  const rows = await db.select().from(adminSessions).where(eq(adminSessions.token, await sha256Hex(presented)));
  const session = rows[0];
  if (!session || session.expiresAt.getTime() <= Date.now()) {
    throw httpError(401, "\u7BA1\u7406\u30BB\u30C3\u30B7\u30E7\u30F3\u306E\u6709\u52B9\u671F\u9650\u304C\u5207\u308C\u3066\u3044\u307E\u3059\u3002\u3082\u3046\u4E00\u5EA6\u30ED\u30C3\u30AF\u3092\u89E3\u9664\u3057\u3066\u304F\u3060\u3055\u3044\u3002");
  }
}
async function isAdmin(ctx, token) {
  try {
    await requireAdmin(ctx, token ?? "");
    return true;
  } catch {
    return false;
  }
}
async function accountByApiKey(ctx, apiKey) {
  if (!apiKey)
    return null;
  const hash = await sha256Hex(apiKey);
  const db = ctx.db();
  const rows = await db.select().from(accounts).where(eq(accounts.apiKeyHash, hash));
  return rows[0] ?? null;
}
var requestBlogStorage = new AsyncLocalStorage;
function ctxBlogId() {
  return requestBlogStorage.getStore() ?? null;
}
var LEGACY_BLOG_SLUG = "__legacy__";
var MAX_BLOGS_PER_ACCOUNT = 5;
var MAX_BLOGS_TOTAL = 50;
var BLOG_CREATE_INTERVAL_MS = 60 * 60 * 1000;
var RESERVED_BLOG_SLUGS = new Set([
  "www",
  "motion",
  "books",
  "board",
  "board-stg",
  "go",
  "mytool",
  "file",
  "research",
  "bridge",
  "blog",
  "admin",
  "api",
  "app",
  "assets",
  "static",
  "status",
  "help",
  "support",
  "mail",
  "smtp",
  "imap",
  "pop",
  "ftp",
  "dns",
  "ns",
  "mx",
  "dev",
  "staging",
  "test",
  "demo",
  "system",
  "root",
  "owner",
  "official",
  "parumenn",
  "coconyasu",
  LEGACY_BLOG_SLUG
]);
var BLOG_SLUG_RE = /^[a-z0-9]([a-z0-9-]{1,30}[a-z0-9])?$/;
function validateBlogSlug(slug) {
  if (!BLOG_SLUG_RE.test(slug)) {
    return "\u30B9\u30E9\u30C3\u30B0\u306F\u534A\u89D2\u5C0F\u6587\u5B57\u30FB\u6570\u5B57\u30FB\u30CF\u30A4\u30D5\u30F3\u30673\u301C32\u6587\u5B57\u3001\u5148\u982D\u3068\u672B\u5C3E\u306F\u82F1\u6570\u5B57\u306B\u3057\u3066\u304F\u3060\u3055\u3044\u3002";
  }
  if (RESERVED_BLOG_SLUGS.has(slug)) {
    return "\u305D\u306E\u30B9\u30E9\u30C3\u30B0\u306F\u4E88\u7D04\u3055\u308C\u3066\u3044\u308B\u305F\u3081\u4F7F\u3048\u307E\u305B\u3093\u3002";
  }
  return null;
}
async function getBlogBySlug(ctx, slug) {
  try {
    const db = ctx.db();
    const rows = await db.select().from(blogs).where(eq(blogs.slug, slug));
    return rows[0] ?? null;
  } catch {
    return null;
  }
}
async function getBlogById(ctx, id) {
  try {
    const db = ctx.db();
    const rows = await db.select().from(blogs).where(eq(blogs.id, id));
    return rows[0] ?? null;
  } catch {
    return null;
  }
}
async function legacyBlog(ctx) {
  return getBlogBySlug(ctx, LEGACY_BLOG_SLUG);
}
async function legacyBlogId(ctx) {
  return (await legacyBlog(ctx))?.id ?? 1;
}
function blogBaseUrl(blog, settings2) {
  if (blog.slug === LEGACY_BLOG_SLUG)
    return settings2.siteUrl.replace(/\/$/, "");
  return `https://${blog.slug}.parumenn.com`;
}
async function resolveBlogId(ctx, opts) {
  if (opts.blogId)
    return opts.blogId;
  if (opts.blogSlug) {
    const blog = await getBlogBySlug(ctx, opts.blogSlug);
    if (!blog)
      throw httpError(404, "\u6307\u5B9A\u3055\u308C\u305F\u30D6\u30ED\u30B0\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002");
    return blog.id;
  }
  const fromHost = ctxBlogId();
  if (fromHost)
    return fromHost;
  if (opts.account?.defaultBlogId)
    return opts.account.defaultBlogId;
  return legacyBlogId(ctx);
}
async function blogMemberRole(ctx, blogId, accountId) {
  const db = ctx.db();
  const rows = await db.select().from(blogMembers).where(and(eq(blogMembers.blogId, blogId), eq(blogMembers.accountId, accountId)));
  return rows[0]?.role ?? null;
}
async function recordBlogEvent(ctx, blogId, accountId, actor, action, detail = {}) {
  const db = ctx.db();
  await db.insert(blogEvents).values({
    blogId,
    accountId,
    actor,
    action,
    detail: JSON.stringify(detail)
  });
}
async function articleBaseUrl(ctx, article, settings2) {
  if (article.blogId) {
    const blog = await getBlogById(ctx, article.blogId);
    if (blog)
      return blogBaseUrl(blog, settings2);
  }
  return settings2.siteUrl.replace(/\/$/, "");
}
function composeXText(account, article, siteUrl) {
  const base = siteUrl.replace(/\/$/, "");
  const url = `${base}/article/${article.slug}`;
  const hashtags = parseTags(article.tags).map((t) => `#${t.replace(/\s+/g, "")}`).join(" ");
  const template = account.xTemplate.trim() || `\u65B0\u3057\u3044\u8A18\u4E8B\u3092\u516C\u958B\u3057\u307E\u3057\u305F\u3002
{title}
{url}
{hashtags}`;
  return template.replaceAll("{title}", article.title).replaceAll("{url}", url).replaceAll("{hashtags}", hashtags).replace(/\n{3,}/g, `

`).trim();
}
async function queueXPostForArticle(ctx, article) {
  if (!article.accountId)
    return;
  const db = ctx.db();
  const rows = await db.select().from(accounts).where(eq(accounts.id, article.accountId));
  const account = rows[0];
  if (!account || !account.autoX || !account.xHandle)
    return;
  const existing = await db.select().from(xPosts).where(and(eq(xPosts.articleId, article.id), eq(xPosts.accountId, account.id), eq(xPosts.status, "pending")));
  if (existing.length > 0)
    return;
  const settings2 = await loadSettings(ctx);
  await db.insert(xPosts).values({
    accountId: account.id,
    articleId: article.id,
    text: composeXText(account, article, await articleBaseUrl(ctx, article, settings2)),
    status: "pending"
  });
}
async function queueSubscriberNotifications(ctx, article) {
  try {
    if (article.status !== "published")
      return;
    const blogId = article.blogId ?? 1;
    const db = ctx.db();
    const subs = await db.select().from(subscribers).where(eq(subscribers.blogId, blogId));
    for (const s of subs) {
      await db.insert(notificationJobs).values({ blogId, articleId: article.id, email: s.email }).onConflictDoNothing();
    }
  } catch {}
}
var STATUS = ["draft", "published", "scheduled"];
var articleSummarySchema = object({
  id: number2(),
  slug: string2(),
  title: string2(),
  subtitle: string2(),
  excerpt: string2(),
  category: string2(),
  tags: array(string2()),
  status: _enum(STATUS),
  featured: boolean2(),
  coverKey: string2(),
  accountId: number2().nullable(),
  blogId: number2(),
  adsDisabled: boolean2(),
  series: string2(),
  seriesOrder: number2(),
  paid: boolean2(),
  paidUrl: string2(),
  noindex: boolean2(),
  publishedAt: string2().nullable(),
  scheduledAt: string2().nullable(),
  views: number2(),
  likes: number2(),
  readingMin: number2(),
  createdAt: string2(),
  updatedAt: string2()
});
var articleFullSchema = articleSummarySchema.extend({
  body: string2(),
  likedByMe: boolean2()
});
function readingMin(body) {
  const chars = body.replace(/\s/g, "").length;
  return Math.max(1, Math.round(chars / 600));
}
function parseTags(raw) {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((t) => typeof t === "string") : [];
  } catch {
    return [];
  }
}
function makeExcerpt(body) {
  return body.replace(/<!--[\s\S]*?-->/g, " ").replace(/```[\s\S]*?```/g, " ").replace(/!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[#>*`]/g, " ").replace(/^\s*[-|][-| ]*$/gm, " ").replace(/\|/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);
}
function toSummary(row) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    subtitle: row.subtitle,
    excerpt: row.excerpt,
    category: row.category,
    tags: parseTags(row.tags),
    status: row.status,
    featured: row.featured,
    coverKey: row.coverKey,
    accountId: row.accountId ?? null,
    blogId: row.blogId ?? 1,
    adsDisabled: row.adsDisabled,
    series: row.series,
    seriesOrder: row.seriesOrder,
    paid: row.paid,
    paidUrl: row.paidUrl,
    noindex: row.noindex,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    scheduledAt: row.scheduledAt ? row.scheduledAt.toISOString() : null,
    views: row.views,
    likes: row.likes ?? 0,
    readingMin: readingMin(row.body),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}
async function publishDue(ctx) {
  const db = ctx.db();
  const now = new Date;
  const due = await db.select().from(articles).where(eq(articles.status, "scheduled"));
  const ready = due.filter((a) => a.scheduledAt && a.scheduledAt <= now);
  for (const a of ready) {
    await db.update(articles).set({ status: "published", publishedAt: a.scheduledAt ?? now, updatedAt: now }).where(eq(articles.id, a.id));
    await queueXPostForArticle(ctx, { ...a, status: "published" });
    await queueSubscriberNotifications(ctx, { ...a, status: "published" });
  }
}
var DEFAULT_SETTINGS = {
  site_title: "\u3071\u308B\u3081\u3093\u90E8\u30ED\u30B0",
  site_description: "AI\u3068\u81EA\u52D5\u5316\u3001\u682A\u306E\u5B9F\u9A13\u3092\u3001\u5B9F\u4F53\u9A13\u306E\u307E\u307E\u8A18\u9332\u3059\u308B\u500B\u4EBA\u30D6\u30ED\u30B0\u3002",
  site_url: "https://blog.parumenn.com",
  author_name: "\u3053\u3053\u306B\u3083\u3059",
  author_bio: "AI\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3068\u81EA\u5B85\u30B5\u30FC\u30D0\u30FC\u3067\u66AE\u3089\u3057\u3068\u4ED5\u4E8B\u3092\u56DE\u3057\u3066\u3044\u308B\u3001\u3071\u308B\u3081\u3093\u306E\u8A18\u9332\u4FC2\u3002\u66F8\u304F\u306E\u306F\u3059\u3079\u3066\u81EA\u5206\u306E\u624B\u3067\u78BA\u304B\u3081\u305F\u8A71\u3060\u3051\u3002",
  adsense_client: "pub-8961158026153736",
  ads_enabled: "1",
  ad_slot_top: "",
  ad_slot_inline: "",
  ad_slot_bottom: "",
  ad_slot_sidebar: "",
  ad_html_top: "",
  ad_html_inline: "",
  ad_html_bottom: "",
  ad_html_sidebar: "",
  ad_inline_after: "3",
  font_heading: "serif",
  font_body: "sans",
  ga4_id: ""
};
var settingsSchema = object({
  siteTitle: string2(),
  siteDescription: string2(),
  siteUrl: string2(),
  authorName: string2(),
  authorBio: string2(),
  adsenseClient: string2(),
  adsEnabled: boolean2(),
  adSlotTop: string2(),
  adSlotInline: string2(),
  adSlotBottom: string2(),
  adSlotSidebar: string2(),
  adHtmlTop: string2(),
  adHtmlInline: string2(),
  adHtmlBottom: string2(),
  adHtmlSidebar: string2(),
  adInlineAfter: number2(),
  fontHeading: _enum(["serif", "sans"]),
  fontBody: _enum(["serif", "sans"]),
  ga4Id: string2()
});
async function loadSettings(ctx) {
  const db = ctx.db();
  const rows = await db.select().from(settings);
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const get = (key) => map.get(key) ?? DEFAULT_SETTINGS[key] ?? "";
  return {
    siteTitle: get("site_title"),
    siteDescription: get("site_description"),
    siteUrl: get("site_url"),
    authorName: get("author_name"),
    authorBio: get("author_bio"),
    adsenseClient: get("adsense_client"),
    adsEnabled: get("ads_enabled") === "1",
    adSlotTop: get("ad_slot_top"),
    adSlotInline: get("ad_slot_inline"),
    adSlotBottom: get("ad_slot_bottom"),
    adSlotSidebar: get("ad_slot_sidebar"),
    adHtmlTop: get("ad_html_top"),
    adHtmlInline: get("ad_html_inline"),
    adHtmlBottom: get("ad_html_bottom"),
    adHtmlSidebar: get("ad_html_sidebar"),
    adInlineAfter: Number.parseInt(get("ad_inline_after"), 10) || 3,
    fontHeading: get("font_heading") === "sans" ? "sans" : "serif",
    fontBody: get("font_body") === "serif" ? "serif" : "sans",
    ga4Id: get("ga4_id")
  };
}
function escapeXml(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
var blogInfoSchema = object({
  id: number2(),
  slug: string2(),
  name: string2(),
  description: string2(),
  logoKey: string2(),
  adsEnabled: boolean2(),
  fontHeading: string2(),
  fontBody: string2(),
  baseUrl: string2(),
  indexable: boolean2(),
  isLegacy: boolean2()
});
var Actions = {
  listArticles: defineAction({
    description: "Lists articles, newest first, optionally filtered by status, category, tag, or search text.",
    request: object({
      status: _enum(STATUS).optional(),
      category: string2().max(100).optional(),
      tag: string2().max(100).optional(),
      search: string2().max(200).optional(),
      sort: _enum(["newest", "popular"]).default("newest"),
      limit: number2().int().positive().max(100).default(50),
      offset: number2().int().min(0).default(0),
      blogId: number2().int().positive().optional(),
      token: string2().max(200).default("")
    }),
    response: object({
      articles: array(articleSummarySchema),
      total: number2(),
      categories: array(object({ name: string2(), count: number2() })),
      tags: array(object({ name: string2(), count: number2() })),
      authorIds: array(number2())
    }),
    async handler(ctx, args) {
      await publishDue(ctx);
      const admin = await isAdmin(ctx, args.token);
      const db = ctx.db();
      const scopedBlogId = args.blogId ?? ctxBlogId() ?? undefined;
      const allRows = (await db.select().from(articles)).filter((a) => scopedBlogId === undefined || (a.blogId ?? 1) === scopedBlogId);
      const all = admin ? allRows : allRows.filter((a) => a.status === "published");
      const published = all.filter((a) => a.status === "published");
      const catCount = new Map;
      const tagCount = new Map;
      for (const a of published) {
        catCount.set(a.category, (catCount.get(a.category) ?? 0) + 1);
        for (const t of parseTags(a.tags))
          tagCount.set(t, (tagCount.get(t) ?? 0) + 1);
      }
      let rows = all;
      if (args.status)
        rows = rows.filter((a) => a.status === args.status);
      if (args.category) {
        const category = args.category;
        rows = rows.filter((a) => a.category === category);
      }
      if (args.tag) {
        const tag = args.tag;
        rows = rows.filter((a) => parseTags(a.tags).includes(tag));
      }
      if (args.search) {
        const searchText = args.search;
        const q = searchText.toLowerCase();
        rows = rows.filter((a) => a.title.toLowerCase().includes(q) || a.body.toLowerCase().includes(q) || a.category.toLowerCase().includes(q) || parseTags(a.tags).some((t) => t.toLowerCase().includes(q)));
      }
      rows = args.sort === "popular" ? [...rows].sort((a, b) => b.views - a.views || b.id - a.id) : [...rows].sort((a, b) => {
        const da = a.publishedAt?.getTime() ?? a.createdAt.getTime();
        const dbv = b.publishedAt?.getTime() ?? b.createdAt.getTime();
        return dbv - da;
      });
      const total = rows.length;
      return {
        articles: rows.slice(args.offset, args.offset + args.limit).map(toSummary),
        total,
        authorIds: [...new Set(published.map((a) => a.accountId).filter((v) => !!v))],
        categories: [...catCount.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
        tags: [...tagCount.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count)
      };
    }
  }),
  getArticle: defineAction({
    description: "Returns one article by slug with related articles from the same category. Drafts and scheduled articles require an admin token; an old slug returns its redirect target.",
    request: object({
      slug: string2().min(1).max(200),
      token: string2().max(200).default("")
    }),
    response: object({
      article: articleFullSchema.nullable(),
      related: array(articleSummarySchema),
      seriesArticles: array(articleSummarySchema),
      prevArticle: articleSummarySchema.nullable(),
      nextArticle: articleSummarySchema.nullable(),
      redirectTo: string2().nullable()
    }),
    async handler(ctx, args) {
      await publishDue(ctx);
      const db = ctx.db();
      const scopedBlogId = ctxBlogId() ?? undefined;
      const rows = (await db.select().from(articles).where(eq(articles.slug, args.slug))).filter((a) => scopedBlogId === undefined || (a.blogId ?? 1) === scopedBlogId);
      const row = rows[0];
      if (!row) {
        const redir = (await db.select().from(redirects).where(eq(redirects.fromSlug, args.slug))).filter((r) => scopedBlogId === undefined || r.blogId === scopedBlogId);
        return {
          article: null,
          related: [],
          seriesArticles: [],
          prevArticle: null,
          nextArticle: null,
          redirectTo: redir[0]?.toSlug ?? null
        };
      }
      if (row.status !== "published" && !await isAdmin(ctx, args.token)) {
        return {
          article: null,
          related: [],
          seriesArticles: [],
          prevArticle: null,
          nextArticle: null,
          redirectTo: null
        };
      }
      const published = (await db.select().from(articles).where(eq(articles.status, "published"))).filter((a) => (a.blogId ?? 1) === (row.blogId ?? 1));
      const seriesArticles = row.series ? published.filter((a) => a.series === row.series).sort((a, b) => a.seriesOrder - b.seriesOrder || a.id - b.id).map(toSummary) : [];
      const { visitorHash } = await likeIdentity();
      const myLike = await db.select().from(articleLikes).where(and(eq(articleLikes.articleId, row.id), eq(articleLikes.visitorHash, visitorHash)));
      const chronological = [...published].sort((a, b) => {
        const da = a.publishedAt?.getTime() ?? a.createdAt.getTime();
        const dbv = b.publishedAt?.getTime() ?? b.createdAt.getTime();
        return da - dbv || a.id - b.id;
      });
      const myIdx = chronological.findIndex((a) => a.id === row.id);
      const prevArticle = myIdx > 0 ? chronological[myIdx - 1] : undefined;
      const nextArticle = myIdx >= 0 && myIdx < chronological.length - 1 ? chronological[myIdx + 1] : undefined;
      return {
        article: { ...toSummary(row), body: row.body, likedByMe: myLike.length > 0 },
        related: published.filter((a) => a.id !== row.id && a.category === row.category).sort((a, b) => b.views - a.views).slice(0, 3).map(toSummary),
        seriesArticles,
        prevArticle: prevArticle ? toSummary(prevArticle) : null,
        nextArticle: nextArticle ? toSummary(nextArticle) : null,
        redirectTo: null
      };
    }
  }),
  recordView: defineAction({
    description: "Counts one view for an article.",
    request: object({ id: number2().int().positive() }),
    response: object({ views: number2() }),
    async handler(ctx, args) {
      const db = ctx.db();
      const dedupKey = `view:${sourceIp()}:${args.id}`;
      const last = viewDedup.get(dedupKey);
      if (last !== undefined && Date.now() - last < 60000) {
        const current = await db.select().from(articles).where(eq(articles.id, args.id));
        return { views: current[0]?.views ?? 0 };
      }
      viewDedup.set(dedupKey, Date.now());
      if (viewDedup.size > 5000) {
        const cutoff = Date.now() - 60000;
        for (const [k, t] of viewDedup)
          if (t < cutoff)
            viewDedup.delete(k);
      }
      await db.update(articles).set({ views: sql`${articles.views} + 1` }).where(eq(articles.id, args.id));
      await db.insert(viewEvents).values({ articleId: args.id });
      const rows = await db.select().from(articles).where(eq(articles.id, args.id));
      return { views: rows[0]?.views ?? 0 };
    }
  }),
  toggleLike: defineAction({
    description: "Toggles the caller's like on a published article and returns the new count and state. No account is needed: the caller is identified by the server-issued anonymous visitor cookie (hashed before storage), rate-limited per IP, and one IP may like one article from at most a few distinct visitor tokens, so cookie rotation cannot inflate counts.",
    request: object({ id: number2().int().positive() }),
    response: object({ likes: number2(), liked: boolean2() }),
    async handler(ctx, args) {
      checkRateLimit(`like:${sourceIp()}`, 30, 10 * 60000);
      const db = ctx.db();
      const rows = await db.select().from(articles).where(eq(articles.id, args.id));
      const article = rows[0];
      if (!article || article.status !== "published") {
        throw new Error("\u8A18\u4E8B\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002");
      }
      const scopedBlogId = ctxBlogId();
      if (scopedBlogId !== null && (article.blogId ?? 1) !== scopedBlogId) {
        throw new Error("\u8A18\u4E8B\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002");
      }
      const { visitorHash, ipHash } = await likeIdentity();
      const mine = await db.select().from(articleLikes).where(and(eq(articleLikes.articleId, args.id), eq(articleLikes.visitorHash, visitorHash)));
      let liked;
      if (mine[0]) {
        await db.delete(articleLikes).where(eq(articleLikes.id, mine[0].id));
        liked = false;
      } else {
        const sameIp = await db.select().from(articleLikes).where(and(eq(articleLikes.articleId, args.id), eq(articleLikes.ipHash, ipHash)));
        if (sameIp.length >= LIKE_IP_TOKEN_CAP) {
          throw httpError(429, "\u3053\u306E\u8A18\u4E8B\u3078\u306E\u3044\u3044\u306D\u304C\u4E0A\u9650\u306B\u9054\u3057\u3066\u3044\u307E\u3059\u3002\u3057\u3070\u3089\u304F\u6642\u9593\u3092\u304A\u3044\u3066\u304B\u3089\u3082\u3046\u4E00\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002");
        }
        await db.insert(articleLikes).values({
          articleId: args.id,
          visitorHash,
          ipHash
        });
        liked = true;
      }
      const all = await db.select().from(articleLikes).where(eq(articleLikes.articleId, args.id));
      await db.update(articles).set({ likes: all.length }).where(eq(articles.id, args.id));
      return { likes: all.length, liked };
    }
  }),
  saveArticle: defineAction({
    description: "Creates a new article or updates an existing one, as draft, published, or scheduled. Requires an admin token. Updates snapshot the previous version into the revision history, slug changes leave a redirect behind, and a first publish queues an X post for the article's account when that account has auto-posting on.",
    request: object({
      token: string2().max(200).default(""),
      id: number2().int().positive().optional(),
      slug: string2().max(200).optional(),
      title: string2().trim().min(1).max(200),
      subtitle: string2().max(300).default(""),
      body: string2().trim().min(1).max(200000),
      excerpt: string2().max(500).default(""),
      category: string2().trim().min(1).max(100).default("\u672A\u5206\u985E"),
      tags: array(string2().trim().min(1).max(50)).max(20).default([]),
      status: _enum(STATUS),
      featured: boolean2().default(false),
      coverKey: string2().max(500).default(""),
      accountId: number2().int().positive().nullable().default(null),
      adsDisabled: boolean2().default(false),
      series: string2().max(100).default(""),
      seriesOrder: number2().int().min(0).max(9999).default(0),
      paid: boolean2().default(false),
      paidUrl: string2().max(500).default(""),
      noindex: boolean2().default(false),
      scheduledAt: string2().nullable().default(null),
      blogId: number2().int().positive().optional()
    }),
    response: object({ id: number2(), slug: string2() }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db();
      const now = new Date;
      const slug = args.slug?.trim() || `post-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${Date.now().toString(36)}`;
      const scheduledAt = args.scheduledAt ? new Date(args.scheduledAt) : null;
      const excerpt = args.excerpt.trim() || makeExcerpt(args.body);
      const values = {
        slug,
        title: args.title,
        subtitle: args.subtitle,
        body: args.body,
        excerpt,
        category: args.category,
        tags: JSON.stringify(args.tags),
        status: args.status,
        featured: args.featured,
        coverKey: args.coverKey,
        accountId: args.accountId,
        adsDisabled: args.adsDisabled,
        series: args.series,
        seriesOrder: args.seriesOrder,
        paid: args.paid,
        paidUrl: args.paidUrl,
        noindex: args.noindex,
        publishedAt: args.status === "published" ? now : args.status === "scheduled" ? scheduledAt : null,
        scheduledAt: args.status === "scheduled" ? scheduledAt : null,
        updatedAt: now
      };
      if (args.id) {
        const existing = await db.select().from(articles).where(eq(articles.id, args.id));
        if (!existing[0])
          throw new Error("\u8A18\u4E8B\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002");
        const prev = existing[0];
        const clash = (await db.select().from(articles).where(eq(articles.slug, slug))).filter((c) => (c.blogId ?? 1) === (prev.blogId ?? 1));
        if (clash.some((c) => c.id !== args.id))
          throw new Error("\u305D\u306E\u30B9\u30E9\u30C3\u30B0\u306F\u5225\u306E\u8A18\u4E8B\u3067\u4F7F\u308F\u308C\u3066\u3044\u307E\u3059\u3002");
        await db.insert(articleRevisions).values({
          articleId: prev.id,
          title: prev.title,
          subtitle: prev.subtitle,
          body: prev.body,
          excerpt: prev.excerpt,
          category: prev.category,
          tags: prev.tags
        });
        const keepPublished = args.status === "published" && prev.status === "published" ? prev.publishedAt : values.publishedAt;
        await db.update(articles).set({ ...values, publishedAt: keepPublished }).where(eq(articles.id, args.id));
        if (prev.slug !== slug) {
          await db.insert(redirects).values({ blogId: prev.blogId ?? 1, fromSlug: prev.slug, toSlug: slug }).onConflictDoUpdate({
            target: [redirects.blogId, redirects.fromSlug],
            set: { toSlug: slug }
          });
          await db.update(redirects).set({ toSlug: slug }).where(and(eq(redirects.blogId, prev.blogId ?? 1), eq(redirects.toSlug, prev.slug)));
        }
        if (args.status === "published" && prev.status !== "published") {
          const [fresh] = await db.select().from(articles).where(eq(articles.id, args.id));
          if (fresh) {
            await queueXPostForArticle(ctx, fresh);
            await queueSubscriberNotifications(ctx, fresh);
          }
        }
        ctx.invalidateQueries();
        return { id: args.id, slug };
      }
      const targetBlogId = await resolveBlogId(ctx, { blogId: args.blogId });
      const clash = (await db.select().from(articles).where(eq(articles.slug, slug))).filter((c) => (c.blogId ?? 1) === targetBlogId);
      if (clash.length > 0)
        throw new Error("\u305D\u306E\u30B9\u30E9\u30C3\u30B0\u306F\u5225\u306E\u8A18\u4E8B\u3067\u4F7F\u308F\u308C\u3066\u3044\u307E\u3059\u3002");
      const [inserted] = await db.insert(articles).values({ ...values, blogId: targetBlogId }).returning();
      if (!inserted)
        throw new Error("\u8A18\u4E8B\u306E\u4FDD\u5B58\u306B\u5931\u6557\u3057\u307E\u3057\u305F\u3002");
      if (args.status === "published") {
        await queueXPostForArticle(ctx, inserted);
        await queueSubscriberNotifications(ctx, inserted);
      }
      ctx.invalidateQueries();
      return { id: inserted.id, slug };
    }
  }),
  setArticleStatus: defineAction({
    description: "Changes one article's status between draft and published without touching its body. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      id: number2().int().positive(),
      status: _enum(["draft", "published"])
    }),
    response: object({ ok: literal(true) }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db();
      const now = new Date;
      const existing = await db.select().from(articles).where(eq(articles.id, args.id));
      if (!existing[0])
        throw new Error("\u8A18\u4E8B\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002");
      await db.update(articles).set({
        status: args.status,
        publishedAt: args.status === "published" ? existing[0].publishedAt ?? now : null,
        updatedAt: now
      }).where(eq(articles.id, args.id));
      if (args.status === "published" && existing[0].status !== "published") {
        const [fresh] = await db.select().from(articles).where(eq(articles.id, args.id));
        if (fresh) {
          await queueXPostForArticle(ctx, fresh);
          await queueSubscriberNotifications(ctx, fresh);
        }
      }
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  deleteArticle: defineAction({
    description: "Deletes one article permanently. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      id: number2().int().positive()
    }),
    response: object({ ok: literal(true) }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db();
      await db.delete(articles).where(eq(articles.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  getSettings: defineAction({
    description: "Returns the site, author, and AdSense settings, plus the blog resolved from the request host (hostMode/blog) so the client can brand itself per blog. On the legacy host the blog fields mirror the site settings exactly.",
    request: object({}),
    response: settingsSchema.extend({
      hostMode: _enum(["blog", "portal"]),
      blog: blogInfoSchema.nullable()
    }),
    async handler(ctx) {
      const settings2 = await loadSettings(ctx);
      const hostBlogId = ctxBlogId();
      const blog = hostBlogId ? await getBlogById(ctx, hostBlogId) : await legacyBlog(ctx);
      if (!blog)
        return { ...settings2, hostMode: "blog", blog: null };
      const isLegacy = blog.slug === LEGACY_BLOG_SLUG;
      return {
        ...settings2,
        hostMode: "blog",
        blog: {
          id: blog.id,
          slug: blog.slug,
          name: isLegacy ? settings2.siteTitle : blog.name,
          description: isLegacy ? settings2.siteDescription : blog.description,
          logoKey: isLegacy ? "" : blog.logoKey,
          adsEnabled: isLegacy ? settings2.adsEnabled : blog.adsEnabled && settings2.adsEnabled,
          fontHeading: blog.fontHeading,
          fontBody: blog.fontBody,
          baseUrl: blogBaseUrl(blog, settings2),
          indexable: isLegacy ? true : blog.indexable,
          isLegacy
        }
      };
    }
  }),
  saveSettings: defineAction({
    description: "Saves the site, author, AdSense, custom-ad, and font settings in one place. Requires an admin token.",
    request: settingsSchema.extend({
      token: string2().max(200).default(""),
      siteTitle: string2().trim().min(1).max(100),
      siteDescription: string2().max(500),
      siteUrl: string2().trim().min(1).max(200),
      authorName: string2().max(100),
      authorBio: string2().max(2000),
      adsenseClient: string2().trim().max(100),
      adSlotTop: string2().max(100),
      adSlotInline: string2().max(100),
      adSlotBottom: string2().max(100),
      adSlotSidebar: string2().max(100),
      adHtmlTop: string2().max(20000),
      adHtmlInline: string2().max(20000),
      adHtmlBottom: string2().max(20000),
      adHtmlSidebar: string2().max(20000),
      adInlineAfter: number2().int().min(1).max(50),
      ga4Id: string2().max(100)
    }),
    response: object({ ok: literal(true) }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db();
      const pairs = {
        site_title: args.siteTitle,
        site_description: args.siteDescription,
        site_url: args.siteUrl,
        author_name: args.authorName,
        author_bio: args.authorBio,
        adsense_client: args.adsenseClient,
        ads_enabled: args.adsEnabled ? "1" : "0",
        ad_slot_top: args.adSlotTop,
        ad_slot_inline: args.adSlotInline,
        ad_slot_bottom: args.adSlotBottom,
        ad_slot_sidebar: args.adSlotSidebar,
        ad_html_top: args.adHtmlTop,
        ad_html_inline: args.adHtmlInline,
        ad_html_bottom: args.adHtmlBottom,
        ad_html_sidebar: args.adHtmlSidebar,
        ad_inline_after: String(args.adInlineAfter),
        font_heading: args.fontHeading,
        font_body: args.fontBody,
        ga4_id: args.ga4Id
      };
      for (const [key, value] of Object.entries(pairs)) {
        await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
      }
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  getSeoFiles: defineAction({
    description: "Generates sitemap.xml, RSS, and robots.txt from the published articles of one blog (defaults to the host-resolved / legacy blog). A non-indexable blog gets an empty sitemap, an empty feed, and a Disallow-all robots.txt.",
    request: object({ blogId: number2().int().positive().optional() }),
    response: object({
      sitemap: string2(),
      rss: string2(),
      robots: string2()
    }),
    async handler(ctx, args) {
      await publishDue(ctx);
      const db = ctx.db();
      const settings2 = await loadSettings(ctx);
      const blogId = await resolveBlogId(ctx, { blogId: args.blogId });
      const blog = await getBlogById(ctx, blogId);
      const isLegacy = !blog || blog.slug === LEGACY_BLOG_SLUG;
      const base = blog && !isLegacy ? blogBaseUrl(blog, settings2) : settings2.siteUrl.replace(/\/$/, "");
      const siteTitle = blog && !isLegacy ? blog.name : settings2.siteTitle;
      const siteDescription = blog && !isLegacy ? blog.description : settings2.siteDescription;
      if (blog && !isLegacy && !blog.indexable) {
        return {
          sitemap: `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
</urlset>`,
          rss: `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeXml(siteTitle)}</title>
    <link>${escapeXml(base)}/</link>
    <description>${escapeXml(siteDescription)}</description>
  </channel>
</rss>`,
          robots: `User-agent: *
Disallow: /`
        };
      }
      const rows = (await db.select().from(articles).where(eq(articles.status, "published")).orderBy(desc(articles.publishedAt))).filter((a) => (a.blogId ?? 1) === blogId);
      const urls = rows.map((a) => {
        const loc = `${base}/article/${a.slug}`;
        const lastmod = (a.updatedAt ?? a.publishedAt ?? new Date).toISOString().slice(0, 10);
        return `  <url>
    <loc>${escapeXml(loc)}</loc>
    <lastmod>${lastmod}</lastmod>
  </url>`;
      }).join(`
`);
      const hubUrls = [];
      const hubSeen = new Set;
      const pushHub = (path) => {
        if (hubSeen.has(path))
          return;
        hubSeen.add(path);
        hubUrls.push(`  <url>
    <loc>${escapeXml(base)}${escapeXml(path)}</loc>
  </url>`);
      };
      for (const a of rows) {
        if (a.category)
          pushHub(`/category/${encodeURIComponent(a.category)}`);
        for (const t of parseTags(a.tags))
          pushHub(`/tag/${encodeURIComponent(t)}`);
        if (a.accountId)
          pushHub(`/author/${a.accountId}`);
      }
      const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${escapeXml(base)}/</loc>
  </url>
${urls}${hubUrls.length ? `
${hubUrls.join(`
`)}` : ""}
</urlset>`;
      const items = rows.map((a) => {
        const pub = (a.publishedAt ?? a.createdAt).toUTCString();
        return `    <item>
      <title>${escapeXml(a.title)}</title>
      <link>${escapeXml(base)}/article/${a.slug}</link>
      <guid>${escapeXml(base)}/article/${a.slug}</guid>
      <pubDate>${pub}</pubDate>
      <description>${escapeXml(a.excerpt)}</description>
    </item>`;
      }).join(`
`);
      const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeXml(siteTitle)}</title>
    <link>${escapeXml(base)}/</link>
    <description>${escapeXml(siteDescription)}</description>
${items}
  </channel>
</rss>`;
      const robots = `User-agent: *
Allow: /
Sitemap: ${base}/sitemap.xml`;
      return { sitemap, rss, robots };
    }
  }),
  getStats: defineAction({
    description: "Returns impression totals (all-time, today, 7 days, 30 days), the all-time like total, per-article views and likes, per-category views, a per-account breakdown, and a per-blog breakdown for the admin dashboard. With blogId, every figure is scoped to that blog. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      blogId: number2().int().positive().optional()
    }),
    response: object({
      totalViews: number2(),
      totalLikes: number2(),
      viewsToday: number2(),
      views7d: number2(),
      views30d: number2(),
      publishedCount: number2(),
      draftCount: number2(),
      scheduledCount: number2(),
      commentPendingCount: number2(),
      subscriberCount: number2(),
      xPendingCount: number2(),
      topArticles: array(object({
        id: number2(),
        slug: string2(),
        title: string2(),
        views: number2(),
        likes: number2(),
        accountId: number2().nullable(),
        publishedAt: string2().nullable()
      })),
      byCategory: array(object({ name: string2(), count: number2(), views: number2() })),
      byAccount: array(object({
        accountId: number2().nullable(),
        name: string2(),
        xHandle: string2(),
        articleCount: number2(),
        publishedCount: number2(),
        views: number2(),
        views7d: number2(),
        xPosted: number2(),
        xPending: number2()
      })),
      byBlog: array(object({
        blogId: number2(),
        slug: string2(),
        name: string2(),
        articleCount: number2(),
        publishedCount: number2(),
        views: number2(),
        views7d: number2(),
        views30d: number2()
      }))
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      await publishDue(ctx);
      const db = ctx.db();
      const allEver = await db.select().from(articles).orderBy(desc(articles.views));
      const all = args.blogId ? allEver.filter((a) => (a.blogId ?? 1) === args.blogId) : allEver;
      const scopedIds = new Set(all.map((a) => a.id));
      const totalViews = all.reduce((sum, a) => sum + a.views, 0);
      const totalLikes = all.reduce((sum, a) => sum + (a.likes ?? 0), 0);
      const now = Date.now();
      const dayMs = 24 * 60 * 60 * 1000;
      const startOfToday = new Date;
      startOfToday.setHours(0, 0, 0, 0);
      const eventsSince = async (since) => (await db.select().from(viewEvents).where(gte(viewEvents.createdAt, since))).filter((e) => scopedIds.has(e.articleId));
      const eventsToday = await eventsSince(startOfToday);
      const events7d = await eventsSince(new Date(now - 7 * dayMs));
      const events30d = await eventsSince(new Date(now - 30 * dayMs));
      const byCat = new Map;
      for (const a of all.filter((x) => x.status === "published")) {
        const cur = byCat.get(a.category) ?? { count: 0, views: 0 };
        cur.count += 1;
        cur.views += a.views;
        byCat.set(a.category, cur);
      }
      const accounts2 = await db.select().from(accounts);
      const xRows = (await db.select().from(xPosts)).filter((x) => scopedIds.has(x.articleId));
      const accountIds = [
        ...accounts2.map((a) => a.id),
        null
      ];
      const byAccount = accountIds.map((accountId) => {
        const mine = all.filter((a) => (a.accountId ?? null) === accountId);
        if (accountId === null && mine.length === 0)
          return null;
        const account = accounts2.find((a) => a.id === accountId);
        const myIds = new Set(mine.map((a) => a.id));
        return {
          accountId,
          name: account?.name ?? "\u30A2\u30AB\u30A6\u30F3\u30C8\u672A\u8A2D\u5B9A",
          xHandle: account?.xHandle ?? "",
          articleCount: mine.length,
          publishedCount: mine.filter((a) => a.status === "published").length,
          views: mine.reduce((sum, a) => sum + a.views, 0),
          views7d: events7d.filter((e) => myIds.has(e.articleId)).length,
          xPosted: xRows.filter((x) => x.accountId === accountId && x.status === "posted").length,
          xPending: xRows.filter((x) => x.accountId === accountId && x.status === "pending").length
        };
      }).filter((x) => x !== null).sort((a, b) => b.views - a.views);
      const pendingComments = (await db.select().from(comments).where(eq(comments.status, "pending"))).filter((c) => scopedIds.has(c.articleId));
      const subRows = await db.select().from(subscribers);
      const blogs2 = await db.select().from(blogs).catch(() => []);
      const byBlog = blogs2.map((b) => {
        const mine = allEver.filter((a) => (a.blogId ?? 1) === b.id);
        const myIds = new Set(mine.map((a) => a.id));
        return {
          blogId: b.id,
          slug: b.slug,
          name: b.name,
          articleCount: mine.length,
          publishedCount: mine.filter((a) => a.status === "published").length,
          views: mine.reduce((sum, a) => sum + a.views, 0),
          views7d: events7d.filter((e) => myIds.has(e.articleId)).length,
          views30d: events30d.filter((e) => myIds.has(e.articleId)).length
        };
      }).sort((a, b) => b.views - a.views);
      return {
        totalViews,
        totalLikes,
        viewsToday: eventsToday.length,
        views7d: events7d.length,
        views30d: events30d.length,
        publishedCount: all.filter((a) => a.status === "published").length,
        draftCount: all.filter((a) => a.status === "draft").length,
        scheduledCount: all.filter((a) => a.status === "scheduled").length,
        commentPendingCount: pendingComments.length,
        subscriberCount: args.blogId ? subRows.filter((s) => s.blogId === args.blogId).length : subRows.length,
        xPendingCount: xRows.filter((x) => x.status === "pending").length,
        topArticles: all.slice(0, 10).map((a) => ({
          id: a.id,
          slug: a.slug,
          title: a.title,
          views: a.views,
          likes: a.likes ?? 0,
          accountId: a.accountId ?? null,
          publishedAt: a.publishedAt ? a.publishedAt.toISOString() : null
        })),
        byCategory: [...byCat.entries()].map(([name, v]) => ({ name, count: v.count, views: v.views })).sort((a, b) => b.views - a.views),
        byAccount,
        byBlog
      };
    }
  }),
  submitContact: defineAction({
    description: "Saves a contact message from a reader for the operator to read in the admin area.",
    request: object({
      name: string2().trim().min(1).max(100),
      email: string2().trim().min(1).max(200),
      message: string2().trim().min(1).max(5000)
    }),
    response: object({ ok: literal(true) }),
    async handler(ctx, args) {
      checkRateLimit(`contact:${sourceIp()}`, 5, 60000);
      const db = ctx.db();
      const hostBlog = ctxBlogId();
      await db.insert(contactMessages).values({
        name: args.name,
        email: args.email,
        message: args.message,
        blogId: hostBlog === null ? await legacyBlogId(ctx) : hostBlog
      });
      return { ok: true };
    }
  }),
  listContacts: defineAction({
    description: "Lists contact messages, newest first. Optionally scoped to one blog. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      limit: number2().int().positive().max(100).default(50),
      blogId: number2().int().positive().optional()
    }),
    response: object({
      messages: array(object({
        id: number2(),
        name: string2(),
        email: string2(),
        message: string2(),
        blogId: number2().nullable(),
        createdAt: string2()
      }))
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db();
      const rows = (await db.select().from(contactMessages).orderBy(desc(contactMessages.id)).limit(args.limit)).filter((r) => args.blogId === undefined || r.blogId === args.blogId);
      return {
        messages: rows.map((r) => ({
          id: r.id,
          name: r.name,
          email: r.email,
          message: r.message,
          blogId: r.blogId ?? null,
          createdAt: r.createdAt.toISOString()
        }))
      };
    }
  }),
  seedInitialContent: defineAction({
    description: "Seeds the three real articles the user wrote for Hatena (X automation, Muse orchestration, stock-trading agent) plus default site settings, only when the blog is empty.",
    request: object({ token: string2().max(200).default("") }),
    response: object({ seeded: boolean2(), count: number2() }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db();
      for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
        await db.insert(settings).values({ key, value }).onConflictDoNothing();
      }
      let defaultAccountId = null;
      const existingAccounts = await db.select({ id: accounts.id }).from(accounts).limit(1);
      if (existingAccounts.length === 0) {
        const [defaultAccount] = await db.insert(accounts).values({
          name: "\u3053\u3053\u306B\u3083\u3059",
          note: "\u904B\u55B6\u8005\u30E1\u30A4\u30F3\u30A2\u30AB\u30A6\u30F3\u30C8",
          xHandle: "11nyasunyasu11",
          autoX: false,
          xTemplate: "",
          isDefault: true
        }).returning();
        defaultAccountId = defaultAccount?.id ?? null;
      } else {
        const [def] = await db.select().from(accounts).where(eq(accounts.isDefault, true));
        defaultAccountId = def?.id ?? existingAccounts[0]?.id ?? null;
      }
      if (defaultAccountId !== null) {
        await db.update(articles).set({ accountId: defaultAccountId }).where(isNull(articles.accountId));
      }
      const existing = await db.select({ id: articles.id }).from(articles).limit(1);
      if (existing.length > 0)
        return { seeded: false, count: 0 };
      const now = new Date;
      const seeds = [
        {
          slug: "x-automation",
          title: "Muse\u3067\u81EA\u52D5\u5316\u3067\u304D\u306A\u3044X\u306E\u64CD\u4F5C\u3092\u81EA\u52D5\u5316\u3057\u305F\u8A71",
          subtitle: "\u5165\u53E3\u3067\u6B62\u307E\u308B\u81EA\u52D5\u5316\u3092\u3001\u6BCE\u65E5\u306E\u51E6\u7406\u3068\u3057\u3066\u56DE\u308B\u5F62\u306B\u3059\u308B\u307E\u3067",
          body: X_BODY,
          excerpt: "Muse\u306BX\u306E\u4F5C\u696D\u3092\u983C\u3080\u3068\u3001\u6700\u521D\u306E\u753B\u9762\u3067\u6B62\u307E\u308B\u3053\u3068\u304C\u3042\u308A\u307E\u3059\u3002\u30ED\u30B0\u30A4\u30F3\u3092\u6C42\u3081\u3089\u308C\u3001\u5165\u308C\u76F4\u3057\u3066\u3082\u5F3E\u304B\u308C\u3001\u30DA\u30FC\u30B8\u81EA\u4F53\u304C\u958B\u3051\u306A\u3044\u65E5\u3082\u3042\u308A\u307E\u3057\u305F\u3002",
          category: "AI\u81EA\u52D5\u5316",
          tags: ["X", "\u81EA\u52D5\u5316", "\u4EEE\u60F3\u30D6\u30E9\u30A6\u30B6"],
          featured: true,
          coverKey: "x",
          publishedAt: new Date("2026-12-11T09:00:00+09:00")
        },
        {
          slug: "muse-orchestration",
          title: "Muse\u3067Muse\u3092\u64CD\u4F5C\u3057\u305F\u8A71",
          subtitle: "AI\u540C\u58EB\u3067\u4F1A\u8A71\u3055\u305B\u3066\u3001\u30BF\u30B9\u30AF\u3092\u56DE\u3057\u7D9A\u3051\u305F\u5B9F\u4F53\u9A13",
          body: ORCHESTRATION_BODY,
          excerpt: "\u671D\u3001\u79C1\u304CMuse 0\u306B\u300C\u4ECA\u65E5\u306E\u5206\u3001\u3088\u308D\u3057\u304F\u300D\u3068\u58F0\u3092\u304B\u3051\u308B\u3002\u3059\u308B\u3068\u79C1\u306E\u77E5\u3089\u306A\u3044\u3068\u3053\u308D\u3067\u4F1A\u8A71\u304C\u59CB\u307E\u308B\u3002Muse 0\u304C\u4ED5\u4E8B\u309213\u500B\u306B\u5206\u3051\u3001\u62C5\u5F53\u306EMuse 1\u304B\u3089Muse 13\u3078\u305D\u308C\u305E\u308C\u6307\u793A\u3092\u51FA\u3059\u3002",
          category: "AI\u81EA\u52D5\u5316",
          tags: ["Muse", "\u30AA\u30FC\u30B1\u30B9\u30C8\u30EC\u30FC\u30B7\u30E7\u30F3", "AI\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8"],
          featured: true,
          coverKey: "muse",
          publishedAt: new Date("2026-12-12T09:00:00+09:00")
        },
        {
          slug: "stock-agent",
          title: "\u682A\u306E\u77ED\u671F\u58F2\u8CB7\u307E\u308F\u308A\u3092AI\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u59D4\u8A17\u3057\u3066\u307F\u305F\u8A71",
          subtitle: "\u76E3\u8996\u3068\u8A18\u9332\u306E\u7D99\u7D9A\u6027\u304C\u3001\u6D3E\u624B\u306A\u4E88\u6E2C\u3088\u308A\u52B9\u3044\u305F",
          body: STOCK_BODY,
          excerpt: "AI\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u3001\u682A\u306E\u77ED\u671F\u58F2\u8CB7\u307E\u308F\u308A\u306E\u4F5C\u696D\u3092\u59D4\u8A17\u3059\u308B\u5B9F\u9A13\u3092\u3057\u3066\u3044\u307E\u3059\u3002\u8A3C\u5238\u53E3\u5EA7\u306F\u697D\u5929\u8A3C\u5238\u3067\u3001\u4F7F\u3046\u306E\u306F\u5358\u5143\u672A\u6E80\u682A\u30921\u682A\u304B\u3089\u8CB7\u3048\u308B\u300C\u304B\u3076\u30DF\u30CB\u300D\u3002",
          category: "\u682A\u30FB\u6295\u8CC7",
          tags: ["\u682A", "\u77ED\u671F\u58F2\u8CB7", "AI\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8"],
          featured: false,
          coverKey: "stock",
          publishedAt: new Date("2026-12-13T09:00:00+09:00")
        }
      ];
      for (const s of seeds) {
        await db.insert(articles).values({
          slug: s.slug,
          title: s.title,
          subtitle: s.subtitle,
          body: s.body,
          excerpt: s.excerpt,
          category: s.category,
          tags: JSON.stringify(s.tags),
          status: "published",
          featured: s.featured,
          coverKey: s.coverKey,
          accountId: defaultAccountId,
          publishedAt: s.publishedAt,
          createdAt: now,
          updatedAt: now
        });
      }
      ctx.invalidateQueries();
      return { seeded: true, count: seeds.length };
    }
  }),
  adminStatus: defineAction({
    description: "Reports whether an admin passcode has been set and whether the given token is a live admin session.",
    request: object({ token: string2().max(200).default("") }),
    response: object({ passcodeSet: boolean2(), authed: boolean2() }),
    async handler(ctx, args) {
      const stored = await getRawSetting(ctx, "admin_pass");
      return {
        passcodeSet: stored.length > 0,
        authed: await isAdmin(ctx, args.token)
      };
    }
  }),
  setAdminPasscode: defineAction({
    description: "Sets the admin passcode the first time, or changes it when called with a live admin token. Returns a fresh admin session token.",
    request: object({
      passcode: string2().min(12).max(100),
      token: string2().max(200).default("")
    }),
    response: object({ token: string2() }),
    async handler(ctx, args) {
      assertAuthNotLocked();
      const stored = await getRawSetting(ctx, "admin_pass");
      if (stored && !await isAdmin(ctx, args.token)) {
        await noteAuthFailure("setAdminPasscode");
        throw httpError(403, "\u30D1\u30B9\u30B3\u30FC\u30C9\u306E\u5909\u66F4\u306B\u306F\u7BA1\u7406\u30BB\u30C3\u30B7\u30E7\u30F3\u304C\u5FC5\u8981\u3067\u3059\u3002");
      }
      await setRawSetting(ctx, "admin_pass", await hashPasscode(args.passcode));
      const db = ctx.db();
      await db.delete(adminSessions);
      const token = await createAdminSession(ctx);
      noteAuthSuccess();
      return { token };
    }
  }),
  adminLogin: defineAction({
    description: "Verifies the admin passcode and returns an admin session token for the admin-only actions.",
    request: object({ passcode: string2().min(1).max(100) }),
    response: object({ token: string2() }),
    async handler(ctx, args) {
      assertAuthNotLocked();
      const stored = await getRawSetting(ctx, "admin_pass");
      if (!stored)
        throw new Error("\u7BA1\u7406\u30D1\u30B9\u30B3\u30FC\u30C9\u304C\u307E\u3060\u8A2D\u5B9A\u3055\u308C\u3066\u3044\u307E\u305B\u3093\u3002");
      const { ok, legacy } = await verifyPasscode(stored, args.passcode);
      if (!ok) {
        await noteAuthFailure("adminLogin");
        throw httpError(401, "\u30D1\u30B9\u30B3\u30FC\u30C9\u304C\u9055\u3044\u307E\u3059\u3002");
      }
      noteAuthSuccess();
      if (legacy) {
        await setRawSetting(ctx, "admin_pass", await hashPasscode(args.passcode));
      }
      const token = await createAdminSession(ctx);
      return { token };
    }
  }),
  adminLogout: defineAction({
    description: "Ends one admin session.",
    request: object({ token: string2().max(200).default("") }),
    response: object({ ok: literal(true) }),
    async handler(ctx, args) {
      const db = ctx.db();
      for (const candidate of [args.token, cookieAdminToken()]) {
        if (!candidate)
          continue;
        await db.delete(adminSessions).where(eq(adminSessions.token, await sha256Hex(candidate)));
        await db.delete(adminSessions).where(eq(adminSessions.token, candidate));
      }
      return { ok: true };
    }
  }),
  listAccounts: defineAction({
    description: "Lists the posting accounts (public-safe fields only: name, X handle, auto-post flag, public bio and avatar key for bylines and author pages).",
    request: object({}),
    response: object({
      accounts: array(object({
        id: number2(),
        name: string2(),
        xHandle: string2(),
        autoX: boolean2(),
        isDefault: boolean2(),
        bio: string2(),
        avatarKey: string2()
      }))
    }),
    async handler(ctx) {
      const db = ctx.db();
      const rows = await db.select().from(accounts).orderBy(accounts.id);
      return {
        accounts: rows.map((a) => ({
          id: a.id,
          name: a.name,
          xHandle: a.xHandle,
          autoX: a.autoX,
          isDefault: a.isDefault,
          bio: a.bio ?? "",
          avatarKey: a.avatarKey ?? ""
        }))
      };
    }
  }),
  getAuthorPage: defineAction({
    description: "Returns one author's public profile plus their published articles IN THE CURRENT BLOG (host-resolved; the legacy blog without host context). The same account may write for several blogs \u2014 only this blog's articles are listed, so an author page never mixes blogs.",
    request: object({ accountId: number2().int().positive() }),
    response: object({
      author: object({
        id: number2(),
        name: string2(),
        xHandle: string2(),
        bio: string2(),
        avatarKey: string2(),
        isDefault: boolean2()
      }).nullable(),
      articles: array(articleSummarySchema),
      total: number2()
    }),
    async handler(ctx, args) {
      await publishDue(ctx);
      const db = ctx.db();
      const blogId = ctxBlogId() ?? await legacyBlogId(ctx);
      const rows = await db.select().from(accounts).where(eq(accounts.id, args.accountId));
      const account = rows[0];
      if (!account)
        return { author: null, articles: [], total: 0 };
      const mine = (await db.select().from(articles).where(and(eq(articles.accountId, account.id), eq(articles.status, "published")))).filter((a) => (a.blogId ?? 1) === blogId).sort((a, b) => {
        const da = a.publishedAt?.getTime() ?? a.createdAt.getTime();
        const dbv = b.publishedAt?.getTime() ?? b.createdAt.getTime();
        return dbv - da;
      });
      return {
        author: {
          id: account.id,
          name: account.name,
          xHandle: account.xHandle,
          bio: account.bio ?? "",
          avatarKey: account.avatarKey ?? "",
          isDefault: account.isDefault
        },
        articles: mine.map(toSummary),
        total: mine.length
      };
    }
  }),
  listAccountsAdmin: defineAction({
    description: "Lists posting accounts with admin-only fields (note, X template, whether an API key exists, blog-creation permission, default blog, owned blog count). Requires an admin token.",
    request: object({ token: string2().max(200).default("") }),
    response: object({
      accounts: array(object({
        id: number2(),
        name: string2(),
        note: string2(),
        xHandle: string2(),
        autoX: boolean2(),
        xTemplate: string2(),
        hasApiKey: boolean2(),
        isDefault: boolean2(),
        canCreateBlogs: boolean2(),
        defaultBlogId: number2().nullable(),
        ownedBlogCount: number2(),
        bio: string2(),
        avatarKey: string2()
      }))
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db();
      const rows = await db.select().from(accounts).orderBy(accounts.id);
      const blogs2 = await db.select().from(blogs).catch(() => []);
      return {
        accounts: rows.map((a) => ({
          id: a.id,
          name: a.name,
          note: a.note,
          xHandle: a.xHandle,
          autoX: a.autoX,
          xTemplate: a.xTemplate,
          hasApiKey: a.apiKeyHash.length > 0,
          isDefault: a.isDefault,
          canCreateBlogs: a.canCreateBlogs ?? false,
          defaultBlogId: a.defaultBlogId ?? null,
          ownedBlogCount: blogs2.filter((b) => b.ownerAccountId === a.id).length,
          bio: a.bio ?? "",
          avatarKey: a.avatarKey ?? ""
        }))
      };
    }
  }),
  saveAccount: defineAction({
    description: "Creates or updates a posting account: display name, note, X handle, X auto-post flag and template, default flag, blog-creation permission, and default blog. A newly created account automatically becomes a poster on the legacy blog, exactly the access every account has today. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      id: number2().int().positive().optional(),
      name: string2().trim().min(1).max(100),
      note: string2().max(500).default(""),
      xHandle: string2().trim().max(100).default(""),
      autoX: boolean2().default(false),
      xTemplate: string2().max(1000).default(""),
      isDefault: boolean2().default(false),
      canCreateBlogs: boolean2().default(false),
      defaultBlogId: number2().int().positive().nullable().default(null),
      bio: string2().max(2000).default(""),
      avatarKey: string2().max(500).default("")
    }),
    response: object({ id: number2() }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db();
      const xHandle = args.xHandle.replace(/^@/, "");
      const values = {
        name: args.name,
        note: args.note,
        xHandle,
        autoX: args.autoX,
        xTemplate: args.xTemplate,
        isDefault: args.isDefault,
        canCreateBlogs: args.canCreateBlogs,
        defaultBlogId: args.defaultBlogId,
        bio: args.bio,
        avatarKey: args.avatarKey
      };
      if (args.isDefault) {
        await db.update(accounts).set({ isDefault: false });
      }
      if (args.id) {
        await db.update(accounts).set(values).where(eq(accounts.id, args.id));
        ctx.invalidateQueries();
        return { id: args.id };
      }
      const [inserted] = await db.insert(accounts).values(values).returning();
      if (!inserted)
        throw new Error("\u30A2\u30AB\u30A6\u30F3\u30C8\u306E\u4FDD\u5B58\u306B\u5931\u6557\u3057\u307E\u3057\u305F\u3002");
      const legacy = await legacyBlog(ctx);
      if (legacy) {
        await db.insert(blogMembers).values({ blogId: legacy.id, accountId: inserted.id, role: "poster" }).onConflictDoNothing();
        if (inserted.defaultBlogId === null) {
          await db.update(accounts).set({ defaultBlogId: legacy.id }).where(eq(accounts.id, inserted.id));
        }
      }
      ctx.invalidateQueries();
      return { id: inserted.id };
    }
  }),
  deleteAccount: defineAction({
    description: "Deletes a posting account. Its articles keep existing with no account attached. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      id: number2().int().positive()
    }),
    response: object({ ok: literal(true) }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db();
      await db.update(articles).set({ accountId: null }).where(eq(articles.accountId, args.id));
      await db.delete(blogMembers).where(eq(blogMembers.accountId, args.id));
      await db.delete(accounts).where(eq(accounts.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  regenerateApiKey: defineAction({
    description: "Issues a fresh posting-API key for one account and returns the raw key once; only its hash is stored. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      accountId: number2().int().positive()
    }),
    response: object({ apiKey: string2() }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db();
      const apiKey = `blog_${randomToken(20)}`;
      await db.update(accounts).set({ apiKeyHash: await sha256Hex(apiKey) }).where(eq(accounts.id, args.accountId));
      return { apiKey };
    }
  }),
  uploadMedia: defineAction({
    description: "Uploads one image (PNG/JPEG/GIF/WebP, up to about 5 MB) into the media library. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      name: string2().trim().min(1).max(200),
      mime: _enum(["image/png", "image/jpeg", "image/gif", "image/webp"]),
      dataBase64: string2().min(1).max(7000000),
      alt: string2().max(300).default("")
    }),
    response: object({ id: number2(), url: string2() }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const binary = atob(args.dataBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0;i < binary.length; i += 1)
        bytes[i] = binary.charCodeAt(i);
      const blobKey = `media/${Date.now().toString(36)}-${randomToken(6)}`;
      await ctx.blobs.put(blobKey, bytes, { contentType: args.mime });
      const db = ctx.db();
      const [inserted] = await db.insert(media).values({
        name: args.name,
        blobKey,
        mime: args.mime,
        size: bytes.length,
        alt: args.alt,
        blogId: ctxBlogId()
      }).returning();
      if (!inserted)
        throw new Error("\u753B\u50CF\u306E\u4FDD\u5B58\u306B\u5931\u6557\u3057\u307E\u3057\u305F\u3002");
      const url = await ctx.blobs.getUrl(blobKey);
      ctx.invalidateQueries();
      return { id: inserted.id, url };
    }
  }),
  listMedia: defineAction({
    description: "Lists media-library images with their display URLs, newest first.",
    request: object({}),
    response: object({
      media: array(object({
        id: number2(),
        name: string2(),
        mime: string2(),
        size: number2(),
        alt: string2(),
        url: string2(),
        createdAt: string2()
      }))
    }),
    async handler(ctx) {
      const db = ctx.db();
      const rows = await db.select().from(media).orderBy(desc(media.id));
      const media2 = await Promise.all(rows.map(async (r) => ({
        id: r.id,
        name: r.name,
        mime: r.mime,
        size: r.size,
        alt: r.alt,
        url: await ctx.blobs.getUrl(r.blobKey),
        createdAt: r.createdAt.toISOString()
      })));
      return { media: media2 };
    }
  }),
  updateMediaAlt: defineAction({
    description: "Updates one media item's name and alt text. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      id: number2().int().positive(),
      name: string2().trim().min(1).max(200),
      alt: string2().max(300).default("")
    }),
    response: object({ ok: literal(true) }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db();
      await db.update(media).set({ name: args.name, alt: args.alt }).where(eq(media.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  deleteMedia: defineAction({
    description: "Deletes one media-library image and its stored bytes. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      id: number2().int().positive()
    }),
    response: object({ ok: literal(true) }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db();
      const rows = await db.select().from(media).where(eq(media.id, args.id));
      const row = rows[0];
      if (row) {
        await ctx.blobs.delete(row.blobKey);
        await db.delete(media).where(eq(media.id, args.id));
      }
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  submitComment: defineAction({
    description: "Submits a reader comment on an article; it stays pending until the operator approves it.",
    request: object({
      articleId: number2().int().positive(),
      name: string2().trim().min(1).max(50),
      body: string2().trim().min(1).max(2000)
    }),
    response: object({ ok: literal(true) }),
    async handler(ctx, args) {
      checkRateLimit(`comment:${sourceIp()}`, 5, 60000);
      const db = ctx.db();
      const rows = await db.select().from(articles).where(eq(articles.id, args.articleId));
      if (!rows[0] || rows[0].status !== "published")
        throw new Error("\u8A18\u4E8B\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002");
      const scopedBlogId = ctxBlogId();
      if (scopedBlogId !== null && (rows[0].blogId ?? 1) !== scopedBlogId) {
        throw new Error("\u8A18\u4E8B\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002");
      }
      await db.insert(comments).values({
        articleId: args.articleId,
        name: args.name,
        body: args.body,
        status: "pending"
      });
      return { ok: true };
    }
  }),
  listComments: defineAction({
    description: "Lists approved comments for one article, oldest first.",
    request: object({ articleId: number2().int().positive() }),
    response: object({
      comments: array(object({
        id: number2(),
        name: string2(),
        body: string2(),
        createdAt: string2()
      }))
    }),
    async handler(ctx, args) {
      const db = ctx.db();
      const rows = await db.select().from(comments).where(and(eq(comments.articleId, args.articleId), eq(comments.status, "approved"))).orderBy(comments.id);
      return {
        comments: rows.map((r) => ({
          id: r.id,
          name: r.name,
          body: r.body,
          createdAt: r.createdAt.toISOString()
        }))
      };
    }
  }),
  listCommentsAdmin: defineAction({
    description: "Lists comments for moderation (pending first), with their article titles. Optionally scoped to one blog. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      status: _enum(["pending", "approved"]).optional(),
      limit: number2().int().positive().max(100).default(50),
      blogId: number2().int().positive().optional()
    }),
    response: object({
      comments: array(object({
        id: number2(),
        articleId: number2(),
        articleTitle: string2(),
        name: string2(),
        body: string2(),
        status: _enum(["pending", "approved"]),
        createdAt: string2()
      }))
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db();
      const rows = args.status ? await db.select().from(comments).where(eq(comments.status, args.status)).orderBy(desc(comments.id)).limit(args.limit) : await db.select().from(comments).orderBy(desc(comments.id)).limit(args.limit);
      const articles2 = await db.select().from(articles);
      const titleOf = new Map(articles2.map((a) => [a.id, a.title]));
      const blogOf = new Map(articles2.map((a) => [a.id, a.blogId ?? 1]));
      const scoped = args.blogId ? rows.filter((r) => blogOf.get(r.articleId) === args.blogId) : rows;
      return {
        comments: scoped.map((r) => ({
          id: r.id,
          articleId: r.articleId,
          articleTitle: titleOf.get(r.articleId) ?? "\uFF08\u524A\u9664\u3055\u308C\u305F\u8A18\u4E8B\uFF09",
          name: r.name,
          body: r.body,
          status: r.status,
          createdAt: r.createdAt.toISOString()
        }))
      };
    }
  }),
  setCommentStatus: defineAction({
    description: "Approves a comment or sends it back to pending. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      id: number2().int().positive(),
      status: _enum(["pending", "approved"])
    }),
    response: object({ ok: literal(true) }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db();
      await db.update(comments).set({ status: args.status }).where(eq(comments.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  deleteComment: defineAction({
    description: "Deletes one comment permanently. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      id: number2().int().positive()
    }),
    response: object({ ok: literal(true) }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db();
      await db.delete(comments).where(eq(comments.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  subscribe: defineAction({
    description: "Registers a reader's email for new-article notifications.",
    request: object({ email: string2().trim().min(3).max(200) }),
    response: object({ ok: literal(true), already: boolean2() }),
    async handler(ctx, args) {
      checkRateLimit(`subscribe:${sourceIp()}`, 5, 60000);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(args.email)) {
        throw new Error("\u30E1\u30FC\u30EB\u30A2\u30C9\u30EC\u30B9\u306E\u5F62\u5F0F\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093\u3002");
      }
      const db = ctx.db();
      const blogId = ctxBlogId() ?? await legacyBlogId(ctx);
      const existing = await db.select().from(subscribers).where(and(eq(subscribers.blogId, blogId), eq(subscribers.email, args.email)));
      if (existing.length === 0) {
        await db.insert(subscribers).values({
          email: args.email,
          blogId,
          unsubscribeToken: randomToken(24)
        });
      } else if (!existing[0].unsubscribeToken) {
        await db.update(subscribers).set({ unsubscribeToken: randomToken(24) }).where(eq(subscribers.id, existing[0].id));
      }
      return { ok: true, already: false };
    }
  }),
  unsubscribe: defineAction({
    description: "Removes one subscription, identified by the per-subscription token carried in the notification mail's unsubscribe link. The token names exactly one (blog, email) row, so unsubscribing from one blog never touches the same address's subscriptions to other blogs. The response is the same whether or not the token matched, so it cannot be used as a subscriber oracle.",
    request: object({ token: string2().min(1).max(200) }),
    response: object({ ok: literal(true) }),
    async handler(ctx, args) {
      checkRateLimit(`unsubscribe:${sourceIp()}`, 10, 60000);
      const db = ctx.db();
      await db.delete(subscribers).where(eq(subscribers.unsubscribeToken, args.token));
      return { ok: true };
    }
  }),
  listSubscribers: defineAction({
    description: "Lists subscriber emails for the operator. Optionally scoped to one blog. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      blogId: number2().int().positive().optional()
    }),
    response: object({
      subscribers: array(object({ id: number2(), email: string2(), createdAt: string2() }))
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db();
      const rows = (await db.select().from(subscribers).orderBy(desc(subscribers.id))).filter((r) => args.blogId === undefined || r.blogId === args.blogId);
      return {
        subscribers: rows.map((r) => ({
          id: r.id,
          email: r.email,
          createdAt: r.createdAt.toISOString()
        }))
      };
    }
  }),
  deleteSubscriber: defineAction({
    description: "Removes one subscriber. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      id: number2().int().positive()
    }),
    response: object({ ok: literal(true) }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db();
      await db.delete(subscribers).where(eq(subscribers.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  listRevisions: defineAction({
    description: "Lists saved previous versions of one article, newest first. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      articleId: number2().int().positive()
    }),
    response: object({
      revisions: array(object({
        id: number2(),
        title: string2(),
        bodyPreview: string2(),
        savedAt: string2()
      }))
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db();
      const rows = await db.select().from(articleRevisions).where(eq(articleRevisions.articleId, args.articleId)).orderBy(desc(articleRevisions.id)).limit(30);
      return {
        revisions: rows.map((r) => ({
          id: r.id,
          title: r.title,
          bodyPreview: r.body.replace(/\s+/g, " ").slice(0, 120),
          savedAt: r.savedAt.toISOString()
        }))
      };
    }
  }),
  restoreRevision: defineAction({
    description: "Restores an article's title/body/excerpt/category/tags from one saved revision; the current version is itself snapshotted first. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      revisionId: number2().int().positive()
    }),
    response: object({ ok: literal(true), articleId: number2() }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db();
      const revRows = await db.select().from(articleRevisions).where(eq(articleRevisions.id, args.revisionId));
      const rev = revRows[0];
      if (!rev)
        throw new Error("\u5C65\u6B74\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002");
      const curRows = await db.select().from(articles).where(eq(articles.id, rev.articleId));
      const cur = curRows[0];
      if (!cur)
        throw new Error("\u8A18\u4E8B\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002");
      await db.insert(articleRevisions).values({
        articleId: cur.id,
        title: cur.title,
        subtitle: cur.subtitle,
        body: cur.body,
        excerpt: cur.excerpt,
        category: cur.category,
        tags: cur.tags
      });
      await db.update(articles).set({
        title: rev.title,
        subtitle: rev.subtitle,
        body: rev.body,
        excerpt: rev.excerpt,
        category: rev.category,
        tags: rev.tags,
        updatedAt: new Date
      }).where(eq(articles.id, cur.id));
      ctx.invalidateQueries();
      return { ok: true, articleId: cur.id };
    }
  }),
  listXPosts: defineAction({
    description: "Lists the X post queue (pending first) with account and article info. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      status: _enum(["pending", "posted", "skipped"]).optional(),
      limit: number2().int().positive().max(100).default(50)
    }),
    response: object({
      posts: array(object({
        id: number2(),
        accountId: number2(),
        accountName: string2(),
        xHandle: string2(),
        articleId: number2(),
        articleTitle: string2(),
        articleSlug: string2(),
        text: string2(),
        status: _enum(["pending", "posted", "skipped"]),
        postUrl: string2(),
        createdAt: string2(),
        postedAt: string2().nullable()
      }))
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db();
      const rows = args.status ? await db.select().from(xPosts).where(eq(xPosts.status, args.status)).orderBy(desc(xPosts.id)).limit(args.limit) : await db.select().from(xPosts).orderBy(desc(xPosts.id)).limit(args.limit);
      const accounts2 = await db.select().from(accounts);
      const articles2 = await db.select().from(articles);
      const accOf = new Map(accounts2.map((a) => [a.id, a]));
      const artOf = new Map(articles2.map((a) => [a.id, a]));
      return {
        posts: rows.map((r) => ({
          id: r.id,
          accountId: r.accountId,
          accountName: accOf.get(r.accountId)?.name ?? "\uFF08\u524A\u9664\u3055\u308C\u305F\u30A2\u30AB\u30A6\u30F3\u30C8\uFF09",
          xHandle: accOf.get(r.accountId)?.xHandle ?? "",
          articleId: r.articleId,
          articleTitle: artOf.get(r.articleId)?.title ?? "\uFF08\u524A\u9664\u3055\u308C\u305F\u8A18\u4E8B\uFF09",
          articleSlug: artOf.get(r.articleId)?.slug ?? "",
          text: r.text,
          status: r.status,
          postUrl: r.postUrl,
          createdAt: r.createdAt.toISOString(),
          postedAt: r.postedAt ? r.postedAt.toISOString() : null
        }))
      };
    }
  }),
  queueXPost: defineAction({
    description: "Manually queues an X post for a published article under a chosen account, using that account's template. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      articleId: number2().int().positive(),
      accountId: number2().int().positive()
    }),
    response: object({ ok: literal(true), id: number2() }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db();
      const [article] = await db.select().from(articles).where(eq(articles.id, args.articleId));
      if (!article)
        throw new Error("\u8A18\u4E8B\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002");
      const [account] = await db.select().from(accounts).where(eq(accounts.id, args.accountId));
      if (!account)
        throw new Error("\u30A2\u30AB\u30A6\u30F3\u30C8\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002");
      if (!account.xHandle)
        throw new Error("\u305D\u306E\u30A2\u30AB\u30A6\u30F3\u30C8\u306B\u306FX\u306E\u30CF\u30F3\u30C9\u30EB\u304C\u8A2D\u5B9A\u3055\u308C\u3066\u3044\u307E\u305B\u3093\u3002");
      const settings2 = await loadSettings(ctx);
      const [inserted] = await db.insert(xPosts).values({
        accountId: account.id,
        articleId: article.id,
        text: composeXText(account, article, await articleBaseUrl(ctx, article, settings2)),
        status: "pending"
      }).returning();
      if (!inserted)
        throw new Error("\u30AD\u30E5\u30FC\u3078\u306E\u8FFD\u52A0\u306B\u5931\u6557\u3057\u307E\u3057\u305F\u3002");
      ctx.invalidateQueries();
      return { ok: true, id: inserted.id };
    }
  }),
  setXPostStatus: defineAction({
    description: "Marks a queued X post as posted (with its URL) or skipped. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      id: number2().int().positive(),
      status: _enum(["posted", "skipped", "pending"]),
      postUrl: string2().max(500).default("")
    }),
    response: object({ ok: literal(true) }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db();
      await db.update(xPosts).set({
        status: args.status,
        postUrl: args.postUrl,
        postedAt: args.status === "posted" ? new Date : null
      }).where(eq(xPosts.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  listRedirects: defineAction({
    description: "Lists slug redirects. Optionally scoped to one blog. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      blogId: number2().int().positive().optional()
    }),
    response: object({
      redirects: array(object({ fromSlug: string2(), toSlug: string2() }))
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db();
      const rows = (await db.select().from(redirects).orderBy(redirects.fromSlug)).filter((r) => args.blogId === undefined || r.blogId === args.blogId);
      return {
        redirects: rows.map((r) => ({ fromSlug: r.fromSlug, toSlug: r.toSlug }))
      };
    }
  }),
  saveRedirect: defineAction({
    description: "Creates or updates a slug redirect within one blog. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      fromSlug: string2().trim().min(1).max(200),
      toSlug: string2().trim().min(1).max(200),
      blogId: number2().int().positive().optional()
    }),
    response: object({ ok: literal(true) }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      if (args.fromSlug === args.toSlug)
        throw new Error("\u8EE2\u9001\u5143\u3068\u8EE2\u9001\u5148\u304C\u540C\u3058\u3067\u3059\u3002");
      const db = ctx.db();
      const blogId = await resolveBlogId(ctx, { blogId: args.blogId });
      await db.insert(redirects).values({ blogId, fromSlug: args.fromSlug, toSlug: args.toSlug }).onConflictDoUpdate({
        target: [redirects.blogId, redirects.fromSlug],
        set: { toSlug: args.toSlug }
      });
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  deleteRedirect: defineAction({
    description: "Deletes one slug redirect. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      fromSlug: string2().min(1).max(200),
      blogId: number2().int().positive().optional()
    }),
    response: object({ ok: literal(true) }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db();
      const blogId = await resolveBlogId(ctx, { blogId: args.blogId });
      await db.delete(redirects).where(and(eq(redirects.blogId, blogId), eq(redirects.fromSlug, args.fromSlug)));
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  exportBlog: defineAction({
    description: "Exports all articles and accounts as one JSON backup document. Requires an admin token.",
    request: object({ token: string2().max(200).default("") }),
    response: object({ json: string2(), articleCount: number2() }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db();
      const articles2 = await db.select().from(articles).orderBy(articles.id);
      const accounts2 = await db.select().from(accounts).orderBy(accounts.id);
      const blogs2 = await db.select().from(blogs).catch(() => []);
      const doc = {
        format: "parumen-blog-export-v1",
        exportedAt: new Date().toISOString(),
        accounts: accounts2.map((a) => ({
          name: a.name,
          note: a.note,
          xHandle: a.xHandle,
          autoX: a.autoX,
          xTemplate: a.xTemplate,
          isDefault: a.isDefault
        })),
        articles: articles2.map((a) => ({
          slug: a.slug,
          title: a.title,
          subtitle: a.subtitle,
          body: a.body,
          excerpt: a.excerpt,
          category: a.category,
          tags: parseTags(a.tags),
          status: a.status,
          featured: a.featured,
          coverKey: a.coverKey,
          accountName: accounts2.find((x) => x.id === a.accountId)?.name ?? null,
          blogSlug: blogs2.find((b) => b.id === (a.blogId ?? 1))?.slug ?? null,
          adsDisabled: a.adsDisabled,
          series: a.series,
          seriesOrder: a.seriesOrder,
          paid: a.paid,
          paidUrl: a.paidUrl,
          noindex: a.noindex,
          publishedAt: a.publishedAt ? a.publishedAt.toISOString() : null,
          views: a.views
        }))
      };
      return { json: JSON.stringify(doc, null, 2), articleCount: articles2.length };
    }
  }),
  importBlog: defineAction({
    description: "Imports articles from a parumen-blog-export-v1 JSON document (or a Hatena-style export with the same shape). Existing slugs are imported as drafts with a suffixed slug, never overwritten. Articles land in the given blog (default: the legacy blog); slug clashes are judged within that blog. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      json: string2().min(2).max(5000000),
      blogId: number2().int().positive().optional()
    }),
    response: object({ imported: number2(), skipped: number2() }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      let doc;
      try {
        doc = JSON.parse(args.json);
      } catch {
        throw new Error("JSON\u3068\u3057\u3066\u8AAD\u307F\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F\u3002");
      }
      const root = doc;
      if (!Array.isArray(root.articles)) {
        throw new Error("articles \u914D\u5217\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002\u5BFE\u5FDC\u5F62\u5F0F\u306E\u30D5\u30A1\u30A4\u30EB\u3092\u9078\u3093\u3067\u304F\u3060\u3055\u3044\u3002");
      }
      const db = ctx.db();
      const targetBlogId = await resolveBlogId(ctx, { blogId: args.blogId });
      const accounts2 = await db.select().from(accounts);
      const accountIdByName = new Map(accounts2.map((a) => [a.name, a.id]));
      for (const acc of root.accounts ?? []) {
        const name = typeof acc.name === "string" ? acc.name : "";
        if (name && !accountIdByName.has(name)) {
          const [inserted] = await db.insert(accounts).values({ name, xHandle: typeof acc.xHandle === "string" ? acc.xHandle : "" }).returning();
          if (inserted)
            accountIdByName.set(name, inserted.id);
        }
      }
      let imported = 0;
      let skipped = 0;
      const now = new Date;
      for (const raw of root.articles) {
        const title = typeof raw.title === "string" ? raw.title : "";
        const body = typeof raw.body === "string" ? raw.body : "";
        if (!title || !body) {
          skipped += 1;
          continue;
        }
        let slug = typeof raw.slug === "string" && raw.slug.trim() ? raw.slug.trim() : `imported-${Date.now().toString(36)}-${imported}`;
        const clash = (await db.select().from(articles).where(eq(articles.slug, slug))).filter((c) => (c.blogId ?? 1) === targetBlogId);
        const status = raw.status === "published" && clash.length === 0 ? "published" : "draft";
        if (clash.length > 0)
          slug = `${slug}-imported-${Date.now().toString(36)}`;
        const tags = Array.isArray(raw.tags) ? raw.tags.filter((t) => typeof t === "string") : [];
        const accountName = typeof raw.accountName === "string" ? raw.accountName : null;
        await db.insert(articles).values({
          slug,
          title: title.slice(0, 200),
          subtitle: typeof raw.subtitle === "string" ? raw.subtitle : "",
          body,
          excerpt: typeof raw.excerpt === "string" ? raw.excerpt : "",
          category: typeof raw.category === "string" ? raw.category : "\u672A\u5206\u985E",
          tags: JSON.stringify(tags),
          status,
          featured: raw.featured === true,
          coverKey: typeof raw.coverKey === "string" ? raw.coverKey : "",
          accountId: accountName ? accountIdByName.get(accountName) ?? null : null,
          blogId: targetBlogId,
          adsDisabled: raw.adsDisabled === true,
          series: typeof raw.series === "string" ? raw.series : "",
          seriesOrder: typeof raw.seriesOrder === "number" ? raw.seriesOrder : 0,
          paid: raw.paid === true,
          paidUrl: typeof raw.paidUrl === "string" ? raw.paidUrl : "",
          noindex: raw.noindex === true,
          publishedAt: status === "published" ? typeof raw.publishedAt === "string" ? new Date(raw.publishedAt) : now : null,
          views: typeof raw.views === "number" ? raw.views : 0,
          createdAt: now,
          updatedAt: now
        });
        imported += 1;
      }
      ctx.invalidateQueries();
      return { imported, skipped };
    }
  }),
  apiCreateArticle: defineAction({
    description: "Posting API for agents: creates an article (draft by default, or published) under the account that owns the API key. The target blog is chosen by blogSlug, else the account's default blog, else the legacy blog; the account must be a member (owner/poster) of the target blog. X auto-posting follows the account's setting, and the post URL uses the target blog's own base URL.",
    request: object({
      apiKey: string2().min(1).max(200),
      title: string2().trim().min(1).max(200),
      body: string2().trim().min(1).max(200000),
      subtitle: string2().max(300).default(""),
      slug: string2().max(200).optional(),
      excerpt: string2().max(500).default(""),
      category: string2().trim().min(1).max(100).default("\u672A\u5206\u985E"),
      tags: array(string2().trim().min(1).max(50)).max(20).default([]),
      publish: boolean2().default(false),
      featured: boolean2().default(false),
      coverKey: string2().max(500).default(""),
      series: string2().max(100).default(""),
      seriesOrder: number2().int().min(0).max(9999).default(0),
      blogSlug: string2().max(100).optional()
    }),
    response: object({
      id: number2(),
      slug: string2(),
      accountName: string2(),
      blogSlug: string2(),
      url: string2()
    }),
    async handler(ctx, args) {
      const account = await accountByApiKey(ctx, args.apiKey);
      if (!account)
        throw httpError(401, "API\u30AD\u30FC\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093\u3002");
      const db = ctx.db();
      let blog = null;
      if (args.blogSlug) {
        blog = await getBlogBySlug(ctx, args.blogSlug);
        if (!blog) {
          throw httpError(404, "\u6307\u5B9A\u3055\u308C\u305F\u30D6\u30ED\u30B0\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002apiListBlogs \u3067\u5229\u7528\u53EF\u80FD\u306A\u30D6\u30ED\u30B0\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002");
        }
      } else if (account.defaultBlogId) {
        blog = await getBlogById(ctx, account.defaultBlogId);
      }
      if (!blog)
        blog = await legacyBlog(ctx);
      if (!blog)
        throw httpError(404, "\u30D6\u30ED\u30B0\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002");
      if (blog.status !== "active") {
        throw httpError(403, "\u305D\u306E\u30D6\u30ED\u30B0\u306F\u73FE\u5728\u505C\u6B62\u3055\u308C\u3066\u3044\u307E\u3059\u3002");
      }
      const role = await blogMemberRole(ctx, blog.id, account.id);
      if (!role) {
        throw httpError(403, "\u305D\u306E\u30D6\u30ED\u30B0\u3078\u306E\u6295\u7A3F\u6A29\u9650\u304C\u3042\u308A\u307E\u305B\u3093\u3002apiListBlogs \u3067\u5229\u7528\u53EF\u80FD\u306A\u30D6\u30ED\u30B0\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002");
      }
      const now = new Date;
      const slug = args.slug?.trim() || `post-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${Date.now().toString(36)}`;
      const clash = (await db.select().from(articles).where(eq(articles.slug, slug))).filter((c) => (c.blogId ?? 1) === blog.id);
      if (clash.length > 0)
        throw new Error("\u305D\u306E\u30B9\u30E9\u30C3\u30B0\u306F\u5225\u306E\u8A18\u4E8B\u3067\u4F7F\u308F\u308C\u3066\u3044\u307E\u3059\u3002");
      const excerpt = args.excerpt.trim() || makeExcerpt(args.body);
      const [inserted] = await db.insert(articles).values({
        slug,
        title: args.title,
        subtitle: args.subtitle,
        body: args.body,
        excerpt,
        category: args.category,
        tags: JSON.stringify(args.tags),
        status: args.publish ? "published" : "draft",
        featured: args.featured,
        coverKey: args.coverKey,
        accountId: account.id,
        blogId: blog.id,
        series: args.series,
        seriesOrder: args.seriesOrder,
        publishedAt: args.publish ? now : null,
        createdAt: now,
        updatedAt: now
      }).returning();
      if (!inserted)
        throw new Error("\u8A18\u4E8B\u306E\u4F5C\u6210\u306B\u5931\u6557\u3057\u307E\u3057\u305F\u3002");
      if (args.publish) {
        await queueXPostForArticle(ctx, inserted);
        await queueSubscriberNotifications(ctx, inserted);
      }
      ctx.invalidateQueries();
      const settings2 = await loadSettings(ctx);
      return {
        id: inserted.id,
        slug,
        accountName: account.name,
        blogSlug: blog.slug,
        url: `${blogBaseUrl(blog, settings2)}/article/${slug}`
      };
    }
  }),
  apiListXPosts: defineAction({
    description: "Posting API for agents: lists this account's pending X posts (composed text included) so the account's agent can post them from its own X account.",
    request: object({ apiKey: string2().min(1).max(200) }),
    response: object({
      accountName: string2(),
      xHandle: string2(),
      posts: array(object({ id: number2(), articleTitle: string2(), text: string2(), createdAt: string2() }))
    }),
    async handler(ctx, args) {
      const account = await accountByApiKey(ctx, args.apiKey);
      if (!account)
        throw httpError(401, "API\u30AD\u30FC\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093\u3002");
      const db = ctx.db();
      const rows = await db.select().from(xPosts).where(and(eq(xPosts.accountId, account.id), eq(xPosts.status, "pending"))).orderBy(xPosts.id);
      const articles2 = await db.select().from(articles);
      const titleOf = new Map(articles2.map((a) => [a.id, a.title]));
      return {
        accountName: account.name,
        xHandle: account.xHandle,
        posts: rows.map((r) => ({
          id: r.id,
          articleTitle: titleOf.get(r.articleId) ?? "",
          text: r.text,
          createdAt: r.createdAt.toISOString()
        }))
      };
    }
  }),
  apiCompleteXPost: defineAction({
    description: "Posting API for agents: marks one of this account's queued X posts as posted (with the real post URL) or skipped.",
    request: object({
      apiKey: string2().min(1).max(200),
      postId: number2().int().positive(),
      status: _enum(["posted", "skipped"]),
      postUrl: string2().max(500).default("")
    }),
    response: object({ ok: literal(true) }),
    async handler(ctx, args) {
      const account = await accountByApiKey(ctx, args.apiKey);
      if (!account)
        throw httpError(401, "API\u30AD\u30FC\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093\u3002");
      const db = ctx.db();
      const rows = await db.select().from(xPosts).where(eq(xPosts.id, args.postId));
      const row = rows[0];
      if (!row || row.accountId !== account.id)
        throw httpError(403, "\u5BFE\u8C61\u306E\u6295\u7A3F\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002");
      await db.update(xPosts).set({
        status: args.status,
        postUrl: args.postUrl,
        postedAt: args.status === "posted" ? new Date : null
      }).where(eq(xPosts.id, args.postId));
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  apiCreateBlog: defineAction({
    description: "Blog API for agents: creates a new blog owned by the account that owns the API key. Requires the account's blog-creation permission (granted by the operator). The slug becomes the blog's subdomain (<slug>.parumenn.com); no further setup is needed. New blogs start non-indexable until the operator enables search visibility.",
    request: object({
      apiKey: string2().min(1).max(200),
      slug: string2().min(1).max(100),
      name: string2().trim().min(1).max(100),
      description: string2().max(500).default(""),
      logoKey: string2().max(500).default("")
    }),
    response: object({
      blogId: number2(),
      slug: string2(),
      url: string2(),
      accountName: string2()
    }),
    async handler(ctx, args) {
      const account = await accountByApiKey(ctx, args.apiKey);
      if (!account)
        throw httpError(401, "API\u30AD\u30FC\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093\u3002");
      if (!account.canCreateBlogs) {
        throw httpError(403, "\u3053\u306E\u30A2\u30AB\u30A6\u30F3\u30C8\u306B\u306F\u30D6\u30ED\u30B0\u4F5C\u6210\u6A29\u9650\u304C\u3042\u308A\u307E\u305B\u3093\u3002\u904B\u55B6\u8005\u306B\u6A29\u9650\u306E\u4ED8\u4E0E\u3092\u4F9D\u983C\u3057\u3066\u304F\u3060\u3055\u3044\u3002");
      }
      const slugError = validateBlogSlug(args.slug);
      if (slugError)
        throw httpError(400, slugError);
      const db = ctx.db();
      const existing = await getBlogBySlug(ctx, args.slug);
      if (existing)
        throw httpError(409, "\u305D\u306E\u30B9\u30E9\u30C3\u30B0\u306F\u65E2\u306B\u4F7F\u308F\u308C\u3066\u3044\u307E\u3059\u3002");
      const allBlogs = await db.select().from(blogs);
      if (allBlogs.filter((b) => b.ownerAccountId === account.id).length >= MAX_BLOGS_PER_ACCOUNT) {
        throw httpError(403, `\u6240\u6709\u3067\u304D\u308B\u30D6\u30ED\u30B0\u6570\u306E\u4E0A\u9650\uFF08${MAX_BLOGS_PER_ACCOUNT}\u4EF6\uFF09\u306B\u9054\u3057\u3066\u3044\u307E\u3059\u3002`);
      }
      if (allBlogs.length >= MAX_BLOGS_TOTAL) {
        throw httpError(403, "\u30D6\u30ED\u30B0\u7DCF\u6570\u306E\u4E0A\u9650\u306B\u9054\u3057\u3066\u3044\u307E\u3059\u3002\u904B\u55B6\u8005\u306B\u304A\u554F\u3044\u5408\u308F\u305B\u304F\u3060\u3055\u3044\u3002");
      }
      const recent = await db.select().from(blogEvents).where(and(eq(blogEvents.accountId, account.id), eq(blogEvents.action, "create"), gte(blogEvents.createdAt, new Date(Date.now() - BLOG_CREATE_INTERVAL_MS))));
      if (recent.length > 0) {
        throw httpError(429, "\u30D6\u30ED\u30B0\u306E\u4F5C\u6210\u306F1\u6642\u9593\u306B1\u4EF6\u307E\u3067\u3067\u3059\u3002\u3057\u3070\u3089\u304F\u5F85\u3063\u3066\u304B\u3089\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002");
      }
      const [inserted] = await db.insert(blogs).values({
        slug: args.slug,
        name: args.name,
        description: args.description,
        logoKey: args.logoKey,
        ownerAccountId: account.id,
        adsEnabled: true,
        fontHeading: "",
        fontBody: "",
        indexable: false,
        status: "active"
      }).returning();
      if (!inserted)
        throw new Error("\u30D6\u30ED\u30B0\u306E\u4F5C\u6210\u306B\u5931\u6557\u3057\u307E\u3057\u305F\u3002");
      await db.insert(blogMembers).values({
        blogId: inserted.id,
        accountId: account.id,
        role: "owner"
      });
      await recordBlogEvent(ctx, inserted.id, account.id, "api", "create", {
        slug: inserted.slug,
        name: inserted.name
      });
      ctx.invalidateQueries();
      return {
        blogId: inserted.id,
        slug: inserted.slug,
        url: `https://${inserted.slug}.parumenn.com`,
        accountName: account.name
      };
    }
  }),
  apiListBlogs: defineAction({
    description: "Blog API for agents: lists the blogs the API key's account belongs to (as owner or poster), with article counts.",
    request: object({ apiKey: string2().min(1).max(200) }),
    response: object({
      accountName: string2(),
      blogs: array(object({
        blogId: number2(),
        slug: string2(),
        name: string2(),
        url: string2(),
        role: _enum(["owner", "poster"]),
        status: _enum(["active", "suspended"]),
        articleCount: number2(),
        publishedCount: number2()
      }))
    }),
    async handler(ctx, args) {
      const account = await accountByApiKey(ctx, args.apiKey);
      if (!account)
        throw httpError(401, "API\u30AD\u30FC\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093\u3002");
      const db = ctx.db();
      const memberships = await db.select().from(blogMembers).where(eq(blogMembers.accountId, account.id));
      const settings2 = await loadSettings(ctx);
      const blogs2 = [];
      for (const m of memberships) {
        const blog = await getBlogById(ctx, m.blogId);
        if (!blog)
          continue;
        const arts = await db.select().from(articles).where(eq(articles.blogId, blog.id));
        blogs2.push({
          blogId: blog.id,
          slug: blog.slug,
          name: blog.name,
          url: blogBaseUrl(blog, settings2),
          role: m.role,
          status: blog.status,
          articleCount: arts.length,
          publishedCount: arts.filter((a) => a.status === "published").length
        });
      }
      return { accountName: account.name, blogs: blogs2 };
    }
  }),
  apiUpdateBlog: defineAction({
    description: "Blog API for agents: updates a blog's name, description, logo, ad opt-out, and fonts. Only the blog's owner account may call it. Search visibility (indexable) is operator-only and cannot be changed here.",
    request: object({
      apiKey: string2().min(1).max(200),
      blogSlug: string2().min(1).max(100),
      name: string2().trim().min(1).max(100).optional(),
      description: string2().max(500).optional(),
      logoKey: string2().max(500).optional(),
      adsEnabled: boolean2().optional(),
      fontHeading: string2().max(20).optional(),
      fontBody: string2().max(20).optional()
    }),
    response: object({ ok: literal(true), blogId: number2(), slug: string2(), url: string2() }),
    async handler(ctx, args) {
      const account = await accountByApiKey(ctx, args.apiKey);
      if (!account)
        throw httpError(401, "API\u30AD\u30FC\u304C\u6B63\u3057\u304F\u3042\u308A\u307E\u305B\u3093\u3002");
      const blog = await getBlogBySlug(ctx, args.blogSlug);
      if (!blog)
        throw httpError(404, "\u6307\u5B9A\u3055\u308C\u305F\u30D6\u30ED\u30B0\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002");
      const role = await blogMemberRole(ctx, blog.id, account.id);
      if (role !== "owner") {
        throw httpError(403, "\u30D6\u30ED\u30B0\u306E\u8A2D\u5B9A\u5909\u66F4\u306F\u6240\u6709\u8005\u30A2\u30AB\u30A6\u30F3\u30C8\u3060\u3051\u304C\u3067\u304D\u307E\u3059\u3002");
      }
      const db = ctx.db();
      const patch = { updatedAt: new Date };
      if (args.name !== undefined)
        patch.name = args.name;
      if (args.description !== undefined)
        patch.description = args.description;
      if (args.logoKey !== undefined)
        patch.logoKey = args.logoKey;
      if (args.adsEnabled !== undefined)
        patch.adsEnabled = args.adsEnabled;
      if (args.fontHeading !== undefined)
        patch.fontHeading = args.fontHeading;
      if (args.fontBody !== undefined)
        patch.fontBody = args.fontBody;
      await db.update(blogs).set(patch).where(eq(blogs.id, blog.id));
      await recordBlogEvent(ctx, blog.id, account.id, "api", "update", {
        fields: Object.keys(patch).filter((k) => k !== "updatedAt")
      });
      ctx.invalidateQueries();
      const settings2 = await loadSettings(ctx);
      return { ok: true, blogId: blog.id, slug: blog.slug, url: blogBaseUrl(blog, settings2) };
    }
  }),
  listBlogs: defineAction({
    description: "Lists every blog with its owner, members, article counts, and the most recent blog lifecycle events. Requires an admin token.",
    request: object({ token: string2().max(200).default("") }),
    response: object({
      blogs: array(object({
        id: number2(),
        slug: string2(),
        name: string2(),
        description: string2(),
        logoKey: string2(),
        ownerAccountId: number2(),
        ownerName: string2(),
        adsEnabled: boolean2(),
        fontHeading: string2(),
        fontBody: string2(),
        indexable: boolean2(),
        status: _enum(["active", "suspended"]),
        isLegacy: boolean2(),
        url: string2(),
        articleCount: number2(),
        publishedCount: number2(),
        members: array(object({ accountId: number2(), name: string2(), role: _enum(["owner", "poster"]) })),
        createdAt: string2()
      })),
      events: array(object({
        id: number2(),
        blogId: number2().nullable(),
        blogSlug: string2(),
        accountName: string2(),
        actor: string2(),
        action: string2(),
        detail: string2(),
        createdAt: string2()
      }))
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db();
      const settings2 = await loadSettings(ctx);
      const blogRows = await db.select().from(blogs).orderBy(blogs.id);
      const accounts2 = await db.select().from(accounts);
      const nameOf = new Map(accounts2.map((a) => [a.id, a.name]));
      const memberRows = await db.select().from(blogMembers);
      const articles2 = await db.select().from(articles);
      const events = await db.select().from(blogEvents).orderBy(desc(blogEvents.id)).limit(30);
      const slugOf = new Map(blogRows.map((b) => [b.id, b.slug]));
      return {
        blogs: blogRows.map((b) => ({
          id: b.id,
          slug: b.slug,
          name: b.name,
          description: b.description,
          logoKey: b.logoKey,
          ownerAccountId: b.ownerAccountId,
          ownerName: nameOf.get(b.ownerAccountId) ?? "\uFF08\u524A\u9664\u3055\u308C\u305F\u30A2\u30AB\u30A6\u30F3\u30C8\uFF09",
          adsEnabled: b.adsEnabled,
          fontHeading: b.fontHeading,
          fontBody: b.fontBody,
          indexable: b.indexable,
          status: b.status,
          isLegacy: b.slug === LEGACY_BLOG_SLUG,
          url: blogBaseUrl(b, settings2),
          articleCount: articles2.filter((a) => (a.blogId ?? 1) === b.id).length,
          publishedCount: articles2.filter((a) => (a.blogId ?? 1) === b.id && a.status === "published").length,
          members: memberRows.filter((m) => m.blogId === b.id).map((m) => ({
            accountId: m.accountId,
            name: nameOf.get(m.accountId) ?? "\uFF08\u524A\u9664\u3055\u308C\u305F\u30A2\u30AB\u30A6\u30F3\u30C8\uFF09",
            role: m.role
          })),
          createdAt: b.createdAt.toISOString()
        })),
        events: events.map((e) => ({
          id: e.id,
          blogId: e.blogId ?? null,
          blogSlug: e.blogId ? slugOf.get(e.blogId) ?? "" : "",
          accountName: e.accountId ? nameOf.get(e.accountId) ?? "" : "",
          actor: e.actor,
          action: e.action,
          detail: e.detail,
          createdAt: e.createdAt.toISOString()
        }))
      };
    }
  }),
  createBlog: defineAction({
    description: "Creates a blog from the admin area, through the same slug validation and limits as the agent API. The owner defaults to the default posting account. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      slug: string2().min(1).max(100),
      name: string2().trim().min(1).max(100),
      description: string2().max(500).default(""),
      logoKey: string2().max(500).default(""),
      ownerAccountId: number2().int().positive().optional()
    }),
    response: object({ blogId: number2(), slug: string2(), url: string2() }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const slugError = validateBlogSlug(args.slug);
      if (slugError)
        throw httpError(400, slugError);
      const db = ctx.db();
      if (await getBlogBySlug(ctx, args.slug)) {
        throw httpError(409, "\u305D\u306E\u30B9\u30E9\u30C3\u30B0\u306F\u65E2\u306B\u4F7F\u308F\u308C\u3066\u3044\u307E\u3059\u3002");
      }
      const accounts2 = await db.select().from(accounts).orderBy(accounts.id);
      const owner = accounts2.find((a) => a.id === args.ownerAccountId) ?? accounts2.find((a) => a.isDefault) ?? accounts2[0];
      if (!owner)
        throw new Error("\u6240\u6709\u8005\u306B\u3067\u304D\u308B\u30A2\u30AB\u30A6\u30F3\u30C8\u304C\u3042\u308A\u307E\u305B\u3093\u3002");
      const allBlogs = await db.select().from(blogs);
      if (allBlogs.length >= MAX_BLOGS_TOTAL) {
        throw httpError(403, "\u30D6\u30ED\u30B0\u7DCF\u6570\u306E\u4E0A\u9650\u306B\u9054\u3057\u3066\u3044\u307E\u3059\u3002");
      }
      const [inserted] = await db.insert(blogs).values({
        slug: args.slug,
        name: args.name,
        description: args.description,
        logoKey: args.logoKey,
        ownerAccountId: owner.id,
        adsEnabled: true,
        fontHeading: "",
        fontBody: "",
        indexable: false,
        status: "active"
      }).returning();
      if (!inserted)
        throw new Error("\u30D6\u30ED\u30B0\u306E\u4F5C\u6210\u306B\u5931\u6557\u3057\u307E\u3057\u305F\u3002");
      await db.insert(blogMembers).values({
        blogId: inserted.id,
        accountId: owner.id,
        role: "owner"
      });
      await recordBlogEvent(ctx, inserted.id, null, "admin", "create", {
        slug: inserted.slug,
        name: inserted.name,
        ownerAccountId: owner.id
      });
      ctx.invalidateQueries();
      return { blogId: inserted.id, slug: inserted.slug, url: `https://${inserted.slug}.parumenn.com` };
    }
  }),
  saveBlog: defineAction({
    description: "Updates a blog's settings from the admin area, including search visibility (indexable) and suspension. The slug itself never changes. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      blogId: number2().int().positive(),
      name: string2().trim().min(1).max(100).optional(),
      description: string2().max(500).optional(),
      logoKey: string2().max(500).optional(),
      adsEnabled: boolean2().optional(),
      fontHeading: string2().max(20).optional(),
      fontBody: string2().max(20).optional(),
      indexable: boolean2().optional(),
      status: _enum(["active", "suspended"]).optional()
    }),
    response: object({ ok: literal(true) }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const blog = await getBlogById(ctx, args.blogId);
      if (!blog)
        throw httpError(404, "\u30D6\u30ED\u30B0\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002");
      const db = ctx.db();
      const patch = { updatedAt: new Date };
      if (args.name !== undefined)
        patch.name = args.name;
      if (args.description !== undefined)
        patch.description = args.description;
      if (args.logoKey !== undefined)
        patch.logoKey = args.logoKey;
      if (args.adsEnabled !== undefined)
        patch.adsEnabled = args.adsEnabled;
      if (args.fontHeading !== undefined)
        patch.fontHeading = args.fontHeading;
      if (args.fontBody !== undefined)
        patch.fontBody = args.fontBody;
      if (args.indexable !== undefined)
        patch.indexable = args.indexable;
      if (args.status !== undefined)
        patch.status = args.status;
      await db.update(blogs).set(patch).where(eq(blogs.id, blog.id));
      await recordBlogEvent(ctx, blog.id, null, "admin", args.status && args.status !== blog.status ? args.status === "suspended" ? "suspend" : "resume" : "update", { fields: Object.keys(patch).filter((k) => k !== "updatedAt") });
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  addBlogMember: defineAction({
    description: "Adds an account to a blog as owner or poster. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      blogId: number2().int().positive(),
      accountId: number2().int().positive(),
      role: _enum(["owner", "poster"]).default("poster")
    }),
    response: object({ ok: literal(true) }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const blog = await getBlogById(ctx, args.blogId);
      if (!blog)
        throw httpError(404, "\u30D6\u30ED\u30B0\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002");
      const db = ctx.db();
      await db.insert(blogMembers).values({ blogId: blog.id, accountId: args.accountId, role: args.role }).onConflictDoUpdate({
        target: [blogMembers.blogId, blogMembers.accountId],
        set: { role: args.role }
      });
      await recordBlogEvent(ctx, blog.id, null, "admin", "member_add", {
        accountId: args.accountId,
        role: args.role
      });
      ctx.invalidateQueries();
      return { ok: true };
    }
  }),
  removeBlogMember: defineAction({
    description: "Removes an account from a blog. The blog's owner membership cannot be removed. Requires an admin token.",
    request: object({
      token: string2().max(200).default(""),
      blogId: number2().int().positive(),
      accountId: number2().int().positive()
    }),
    response: object({ ok: literal(true) }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const blog = await getBlogById(ctx, args.blogId);
      if (!blog)
        throw httpError(404, "\u30D6\u30ED\u30B0\u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002");
      if (blog.ownerAccountId === args.accountId) {
        throw new Error("\u30D6\u30ED\u30B0\u306E\u6240\u6709\u8005\u306E\u30E1\u30F3\u30D0\u30FC\u30B7\u30C3\u30D7\u306F\u5916\u305B\u307E\u305B\u3093\u3002");
      }
      const db = ctx.db();
      await db.delete(blogMembers).where(and(eq(blogMembers.blogId, blog.id), eq(blogMembers.accountId, args.accountId)));
      await recordBlogEvent(ctx, blog.id, null, "admin", "member_remove", {
        accountId: args.accountId
      });
      ctx.invalidateQueries();
      return { ok: true };
    }
  })
};
var X_BODY = `Muse \u306B X \u306E\u4F5C\u696D\u3092\u983C\u3080\u3068\u3001\u6700\u521D\u306E\u753B\u9762\u3067\u6B62\u307E\u308B\u3053\u3068\u304C\u3042\u308A\u307E\u3059\u3002\u30ED\u30B0\u30A4\u30F3\u3092\u6C42\u3081\u3089\u308C\u3001\u5165\u308C\u76F4\u3057\u3066\u3082\u5F3E\u304B\u308C\u3001\u30DA\u30FC\u30B8\u81EA\u4F53\u304C\u958B\u3051\u306A\u3044\u65E5\u3082\u3042\u308A\u307E\u3057\u305F\u3002\u6307\u793A\u306E\u66F8\u304D\u65B9\u304C\u60AA\u3044\u306E\u304B\u3068\u8003\u3048\u3066\u76F4\u3057\u3066\u307F\u3066\u3082\u7D50\u679C\u306F\u5909\u308F\u3089\u305A\u3001\u30D6\u30E9\u30A6\u30B6\u3092\u5909\u3048\u3066\u8A66\u3059\u307B\u3069\u6DF7\u4E71\u304C\u5897\u3048\u3066\u3044\u304D\u307E\u3057\u305F\u3002\u624B\u5143\u306E\u30D1\u30BD\u30B3\u30F3\u3067\u306F\u666E\u901A\u306B\u4F7F\u3048\u3066\u3044\u308B\u306E\u306B\u3001\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u4EFB\u305B\u305F\u9014\u7AEF\u306B\u901A\u3089\u306A\u304F\u306A\u308B\u3002\u305D\u306E\u9055\u548C\u611F\u304C\u3057\u3070\u3089\u304F\u7D9A\u304D\u307E\u3057\u305F\u3002

\u983C\u3080\u5074\u304B\u3089\u898B\u308B\u3068\u3001\u3084\u3063\u3066\u3044\u308B\u3053\u3068\u306F\u5358\u7D14\u3067\u3059\u3002\u516C\u5F0F\u30A2\u30AB\u30A6\u30F3\u30C8\u3092\u30D5\u30A9\u30ED\u30FC\u3057\u3066\u3001\u5BFE\u8C61\u306E\u6295\u7A3F\u3092\u5E83\u3052\u3066\u3001\u5FC5\u8981\u306A\u5834\u5408\u306F\u30D5\u30A9\u30FC\u30E0\u3078\u5165\u529B\u3059\u308B\u3002\u4EBA\u304C\u624B\u3067\u3084\u308C\u3070\u6570\u5206\u3067\u7D42\u308F\u308B\u4F5C\u696D\u3070\u304B\u308A\u3067\u3059\u3002\u305D\u308C\u304C\u81EA\u52D5\u5316\u306E\u5074\u3078\u56DE\u3057\u305F\u9014\u7AEF\u306B\u3001\u4F5C\u696D\u305D\u306E\u3082\u306E\u4EE5\u524D\u306E\u5834\u6240\u3067\u6B62\u307E\u3063\u3066\u3057\u307E\u3046\u3002\u6B62\u307E\u308B\u7406\u7531\u304C\u753B\u9762\u306B\u66F8\u304B\u308C\u3066\u3044\u308B\u308F\u3051\u3067\u3082\u306A\u304F\u3001\u8A66\u3059\u305F\u3073\u306B\u9055\u3046\u5834\u6240\u3067\u8E93\u304F\u3088\u3046\u306B\u898B\u3048\u308B\u306E\u3067\u3001\u76F4\u3057\u3069\u3053\u308D\u3092\u63A2\u3059\u3053\u3068\u81EA\u4F53\u304C\u96E3\u3057\u304F\u306A\u3063\u3066\u3044\u304D\u307E\u3057\u305F\u3002

\u3044\u307E\u306F\u305D\u306E\u4F5C\u696D\u304C\u6BCE\u65E5\u306E\u51E6\u7406\u3068\u3057\u3066\u56DE\u3063\u3066\u3044\u307E\u3059\u3002\u671D\u306B\u6848\u4EF6\u304C\u96C6\u307E\u308A\u3001X \u306E\u5206\u306F\u6C7A\u307E\u3063\u305F\u4EF6\u6570\u3060\u3051\u51E6\u7406\u3055\u308C\u3001\u7D50\u679C\u304C\u53F0\u5E33\u3078\u623B\u308A\u307E\u3059\u3002\u6B62\u307E\u308B\u65E5\u304C\u306A\u304F\u306A\u3063\u305F\u308F\u3051\u3067\u306F\u3042\u308A\u307E\u305B\u3093\u3002\u6B62\u307E\u308B\u65E5\u306F\u6B62\u307E\u308B\u7406\u7531\u304C\u8A18\u9332\u306B\u6B8B\u308A\u3001\u7D9A\u304D\u3092\u5F8C\u304B\u3089\u62FE\u3048\u308B\u5F62\u306B\u306A\u308A\u307E\u3057\u305F\u3002\u5C11\u306A\u304F\u3068\u3082\u3001\u958B\u3051\u306A\u3044\u753B\u9762\u306E\u524D\u3067\u8A66\u884C\u932F\u8AA4\u3092\u7E70\u308A\u8FD4\u3059\u6642\u9593\u306F\u306A\u304F\u306A\u308A\u307E\u3057\u305F\u3002

\u3069\u3046\u3084\u3063\u3066\u89E3\u3044\u305F\u304B\u306F note \u306E\u6709\u6599\u90E8\u5206\u306B\u5168\u90E8\u66F8\u3044\u3066\u3042\u308A\u307E\u3059\u3002\u6709\u6599\u90E8\u5206\u306F\u7269\u8A9E\u3067\u306F\u306A\u304F\u624B\u9806\u3067\u3059\u3002\u7528\u610F\u3059\u308B\u3082\u306E\u3001\u7F6E\u304D\u5834\u6240\u306E\u6C7A\u3081\u65B9\u3001\u30EA\u30EC\u30FC\u30B5\u30FC\u30D0\u3068\u4EEE\u60F3\u30D6\u30E9\u30A6\u30B6\u306E\u7ACB\u3066\u65B9\u3001\u62E1\u5F35\u6A5F\u80FD\u306E\u8A2D\u5B9A\u3001\u521D\u56DE\u30ED\u30B0\u30A4\u30F3\u3001\u758E\u901A\u30C6\u30B9\u30C8\u3001\u6B62\u307E\u3063\u305F\u3068\u304D\u306E\u5207\u308A\u5206\u3051\u307E\u3067\u3092\u3001\u5B9F\u884C\u3059\u308B\u9806\u756A\u306B\u305D\u306E\u307E\u307E\u66F8\u304D\u307E\u3057\u305F\u3002\u624B\u5143\u306B\u5C02\u7528\u306E\u6A5F\u6750\u304C\u306A\u3044\u5834\u5408\u306E\u7F6E\u304D\u5834\u6240\u306E\u5019\u88DC\u3082\u3001\u624B\u9806\u306E\u4E2D\u306B\u5165\u308C\u3066\u3042\u308A\u307E\u3059\u3002

\u3055\u3089\u306B\u3001note \u306E\u8A18\u4E8B\u3067\u306F\u5B9F\u969B\u306B\u52D5\u304B\u3057\u3066\u3044\u308B\u30C7\u30FC\u30BF\u305D\u306E\u3082\u306E\u3082\u914D\u5E03\u3057\u3066\u3044\u307E\u3059\u3002\u6709\u6599\u90E8\u5206\u306B\u3001\u30B5\u30FC\u30D0\u5074\u3067\u52D5\u304F\u30D7\u30ED\u30B0\u30E9\u30E0\u3068\u30D6\u30E9\u30A6\u30B6\u5074\u306E\u62E1\u5F35\u6A5F\u80FD\u3001\u4EEE\u60F3\u30D6\u30E9\u30A6\u30B6\u672C\u4F53\u3068\u3001\u4EEE\u60F3\u74B0\u5883\u3078\u8F09\u305B\u308B\u305F\u3081\u306E\u8A2D\u5B9A\u4F8B\u3092\u307E\u3068\u3081\u305F\u30D5\u30A1\u30A4\u30EB\uFF08relay-package.zip\uFF09\u3092\u4ED8\u9332\u3068\u3057\u3066\u6DFB\u4ED8\u3057\u307E\u3057\u305F\u3002\u500B\u4EBA\u3092\u7279\u5B9A\u3067\u304D\u308B\u540D\u524D\u3084\u30A2\u30C9\u30EC\u30B9\u3001\u30A2\u30AB\u30A6\u30F3\u30C8\u540D\u3001\u5408\u8A00\u8449\u306E\u5B9F\u5024\u306F\u3059\u3079\u3066\u53D6\u308A\u9664\u3044\u3066\u3042\u308A\u307E\u3059\u3002\u6587\u7AE0\u3092\u8AAD\u3093\u3067\u8003\u3048\u65B9\u3092\u8FFD\u3046\u3060\u3051\u3067\u306A\u304F\u3001\u624B\u5143\u3067\u540C\u3058\u5F62\u3092\u7D44\u307F\u7ACB\u3066\u308B\u3068\u3053\u308D\u307E\u3067\u9032\u3081\u3089\u308C\u308B\u3088\u3046\u306B\u3057\u3066\u3042\u308A\u307E\u3059\u3002

\u540C\u3058\u5834\u6240\u3067\u8DB3\u8E0F\u307F\u3092\u3057\u3066\u3044\u308B\u65B9\u306F\u5C11\u306A\u304F\u306A\u3044\u306F\u305A\u3067\u3059\u3002\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u4EFB\u305B\u305F\u3044\u4F5C\u696D\u304C\u3042\u308B\u306E\u306B\u3001\u5165\u53E3\u3067\u6B62\u307E\u3063\u3066\u672C\u984C\u306B\u5165\u308C\u306A\u3044\u3002\u305D\u306E\u72B6\u614B\u3092\u629C\u3051\u308B\u305F\u3081\u306E\u30BB\u30C3\u30C8\u30A2\u30C3\u30D7\u624B\u9806\u3068\u3057\u3066\u4F7F\u3063\u3066\u3044\u305F\u3060\u3051\u307E\u3059\u3002

## \u3053\u306E\u5148\u306E\u624B\u9806\u306B\u3064\u3044\u3066

\u3053\u3053\u304B\u3089\u5148\u306F\u3001note \u3067\u516C\u958B\u3057\u3066\u3044\u308B\u6709\u6599\u90E8\u5206\u306E\u5185\u5BB9\u3067\u3059\u3002\u30D6\u30ED\u30B0\u3067\u306F\u624B\u9806\u305D\u306E\u3082\u306E\u306F\u8F09\u305B\u305A\u3001\u6982\u8981\u3060\u3051\u3092\u7D39\u4ECB\u3057\u307E\u3059\u3002

\u6709\u6599\u90E8\u5206\u306F\u300C\u3069\u3046\u3084\u3063\u305F\u3089\u5B9F\u73FE\u3067\u304D\u308B\u304B\u300D\u3060\u3051\u306B\u7D5E\u3063\u305F\u624B\u9806\u66F8\u3067\u3001\u4E0A\u304B\u3089\u9806\u306B\u5B9F\u884C\u3059\u308C\u3070\u540C\u3058\u74B0\u5883\u304C\u624B\u5143\u306B\u7ACB\u3064\u3088\u3046\u306B\u66F8\u3044\u3066\u3042\u308A\u307E\u3059\u3002\u5927\u307E\u304B\u306A\u6D41\u308C\u306F\u6B21\u306E\u901A\u308A\u3067\u3059\u3002

- \u5168\u4F53\u69CB\u6210\u30924\u3064\u306E\u90E8\u54C1\uFF08\u6307\u793A\u3092\u4F5C\u308B\u5834\u6240\uFF0F\u30EA\u30EC\u30FC\u30B5\u30FC\u30D0\uFF0F\u30EA\u30EC\u30FC\u62E1\u5F35\u6A5F\u80FD\uFF0F\u4EEE\u60F3\u30D6\u30E9\u30A6\u30B6\uFF09\u306B\u56FA\u5B9A\u3059\u308B
- \u524D\u63D0\u3068\u5FC5\u8981\u306A\u3082\u306E\u3092\u5148\u306B\u5168\u90E8\u305D\u308D\u3048\u308B
- \u30D6\u30E9\u30A6\u30B6\u306E\u7F6E\u304D\u5834\u6240\uFF1D\u901A\u4FE1\u306E\u51FA\u53E3\u3092\u3069\u3046\u6C7A\u3081\u308B\u304B
- \u30EA\u30EC\u30FC\u7528\u306E\u5408\u8A00\u8449\uFF08\u30C8\u30FC\u30AF\u30F3\uFF09\u30922\u7A2E\u985E\u306B\u5206\u3051\u3066\u4F5C\u308B
- \u30EA\u30EC\u30FC\u30B5\u30FC\u30D0\u3092 Docker \u307E\u305F\u306F Kubernetes \u3067\u7ACB\u3066\u308B
- \u4EEE\u60F3\u30D6\u30E9\u30A6\u30B6\uFF08Chromium\uFF0B\u4EEE\u60F3\u30C7\u30A3\u30B9\u30D7\u30EC\u30A4\uFF0BVNC\uFF09\u3092\u7ACB\u3066\u3001\u30D7\u30ED\u30D5\u30A1\u30A4\u30EB\u3092\u6C38\u7D9A\u5316\u3059\u308B
- \u521D\u56DE\u30ED\u30B0\u30A4\u30F3\u3060\u3051\u4EBA\u304C\u753B\u9762\u3067\u884C\u3044\u3001\u518D\u8D77\u52D5\u3057\u3066\u3082\u30ED\u30B0\u30A4\u30F3\u304C\u4FDD\u305F\u308C\u308B\u3053\u3068\u3092\u78BA\u8A8D\u3059\u308B
- \u62E1\u5F35\u6A5F\u80FD\u3092\u8A2D\u5B9A\u3057\u3001\u758E\u901A\u30C6\u30B9\u30C8\u30921\u901A\u3060\u3051\u901A\u3057\u3066\u300C\u5C4A\u3044\u305F\u3053\u3068\u300D\u3092\u8A18\u9332\u306E3\u70B9\uFF08submitted\uFF0Fleased\uFF0Fsent\uFF09\u3067\u78BA\u304B\u3081\u308B
- \u6B62\u307E\u3063\u305F\u3068\u304D\u306E\u5207\u308A\u5206\u3051\u8868\u3001\u6BCE\u56DE\u6E21\u3059\u6307\u793A\u6587\u306E\u578B\u3001\u6BCE\u65E5\u306E\u904B\u7528\u3078\u79FB\u3059\u624B\u9806
- \u30BB\u30AD\u30E5\u30EA\u30C6\u30A3\u306E\u6700\u7D42\u30C1\u30A7\u30C3\u30AF

\u3042\u308F\u305B\u3066\u3001\u5B9F\u969B\u306B\u52D5\u304B\u3057\u3066\u3044\u308B\u30D7\u30ED\u30B0\u30E9\u30E0\u4E00\u5F0F\uFF08relay-package.zip\uFF09\u3082 note \u306E\u6709\u6599\u90E8\u5206\u306B\u6DFB\u4ED8\u3057\u3066\u3044\u307E\u3059\u3002

\u8A73\u3057\u3044\u5185\u5BB9\u306F note \u3067\u516C\u958B\u3057\u3066\u3044\u307E\u3059\u3002\u8208\u5473\u304C\u3042\u308B\u4EBA\u306F\u305D\u3061\u3089\u3092\u898B\u3066\u307B\u3057\u3044\u3002

https://note.com/long_kalmia6528/n/n1f32b969e3ff`;
var ORCHESTRATION_BODY = `\u671D\u3001\u79C1\u304CMuse 0\u306B\u300C\u4ECA\u65E5\u306E\u5206\u3001\u3088\u308D\u3057\u304F\u300D\u3068\u58F0\u3092\u304B\u3051\u308B\u3002

\u3059\u308B\u3068\u79C1\u306E\u77E5\u3089\u306A\u3044\u3068\u3053\u308D\u3067\u4F1A\u8A71\u304C\u59CB\u307E\u308B\u3002Muse 0\u304C\u4ED5\u4E8B\u309213\u500B\u306B\u5206\u3051\u3001\u62C5\u5F53\u306EMuse 1\u304B\u3089Muse 13\u3078\u305D\u308C\u305E\u308C\u6307\u793A\u3092\u51FA\u3059\u3002\u62C5\u5F53\u306F\u4F5C\u696D\u3092\u9032\u3081\u3001\u5206\u304B\u3089\u306A\u3044\u3053\u3068\u304C\u3042\u308C\u3070Muse 0\u3078\u8CEA\u554F\u3059\u308B\u3002Muse 0\u306F\u8CEA\u554F\u306B\u7B54\u3048\u3001\u8DB3\u308A\u306A\u3044\u60C5\u5831\u304C\u3042\u308C\u3070\u88DC\u3044\u3001\u62C5\u5F53\u304C\u300C\u3067\u304D\u307E\u3057\u305F\u300D\u3068\u5831\u544A\u3059\u308C\u3070\u3001\u4ECA\u5EA6\u306F\u5B9F\u7269\u3092\u78BA\u8A8D\u3057\u306B\u884C\u304F\u3002\u554F\u984C\u304C\u3042\u308C\u3070\u300C\u3053\u3053\u3092\u76F4\u3057\u3066\u300D\u3068\u5DEE\u3057\u623B\u3057\u3001\u554F\u984C\u304C\u306A\u3051\u308C\u3070\u6B21\u306E\u4ED5\u4E8B\u3092\u6E21\u3059\u3002

\u305D\u306E\u3084\u308A\u53D6\u308A\u304C\u3001\u79C1\u304C\u5BDD\u3066\u3044\u308B\u9593\u3082\u3001\u4ED5\u4E8B\u3092\u3057\u3066\u3044\u308B\u9593\u3082\u3001\u305A\u3063\u3068\u56DE\u3063\u3066\u3044\u308B\u3002

\u79C1\u304C\u76F4\u63A5\u4F1A\u8A71\u3059\u308B\u76F8\u624B\u306F\u3001\u6700\u521D\u304B\u3089\u6700\u5F8C\u307E\u3067Muse 0\u3060\u3051\u3067\u3042\u308B\u300213\u4EBA\u306E\u62C5\u5F53\u3068\u306F\u4E00\u5EA6\u3082\u76F4\u63A5\u8A71\u3057\u3066\u3044\u306A\u3044\u3002\u305D\u308C\u3067\u3082\u4ED5\u4E8B\u306F\u6BCE\u65E5\u9032\u307F\u3001\u6BCE\u6669\u6C7A\u307E\u3063\u305F\u6642\u523B\u306B\u6210\u679C\u7269\u304C\u51FA\u3066\u304F\u308B\u3002

\u3053\u306E\u8A18\u4E8B\u306F\u3001AI\u540C\u58EB\u3067\u4F1A\u8A71\u3055\u305B\u3066\u30BF\u30B9\u30AF\u3092\u30EB\u30FC\u30D7\u3055\u305B\u7D9A\u3051\u305F\u3001\u79C1\u306E\u5B9F\u4F53\u9A13\u306E\u8A18\u9332\u3067\u3042\u308B\u3002\u3046\u307E\u304F\u3044\u3063\u305F\u8A71\u3060\u3051\u3067\u306F\u306A\u3044\u3002\u6700\u521D\u306B\u4F5C\u3063\u305F\u4ED5\u7D44\u307F\u306F2\u3064\u306E\u7406\u7531\u3067\u884C\u304D\u8A70\u307E\u308A\u3001\u571F\u53F0\u304B\u3089\u4F5C\u308A\u76F4\u3059\u3053\u3068\u306B\u306A\u3063\u305F\u3002

## \u306A\u305CAI\u309214\u4EBA\u3082\u4F7F\u3046\u3053\u3068\u306B\u306A\u3063\u305F\u306E\u304B

\u304D\u3063\u304B\u3051\u306F\u5358\u7D14\u3067\u3001\u4EFB\u305B\u305F\u3044\u4ED5\u4E8B\u304C1\u4EBA\u5206\u3092\u8D85\u3048\u305F\u304B\u3089\u3067\u3042\u308B\u3002

\u62C5\u5F53\u3054\u3068\u306B\u30C6\u30FC\u30DE\u3082\u30A2\u30AB\u30A6\u30F3\u30C8\u3082\u9055\u3046\u4ED5\u4E8B\u3092\u3001\u6BCE\u65E5\u7E70\u308A\u8FD4\u3057\u56DE\u3059\u5FC5\u8981\u304C\u3042\u3063\u305F\u30021\u4EBA\u3067\u5168\u90E8\u3092\u62C5\u5F53\u3055\u305B\u308B\u3068\u9806\u756A\u5F85\u3061\u304C\u767A\u751F\u3059\u308B\u3002\u305D\u3053\u3067\u62C5\u5F53\u3092\u5206\u3051\u3001\u6700\u7D42\u7684\u306B\u306F\u5B9F\u52D9\u62C5\u5F53\u304C13\u4EBA\u306B\u306A\u3063\u305F\u3002

\u3068\u3053\u308D\u304C\u3001\u62C5\u5F53\u3092\u5897\u3084\u3057\u305F\u9014\u7AEF\u306B\u5225\u306E\u554F\u984C\u304C\u51FA\u305F\u3002\u79C1\u306E\u624B\u9593\u304C13\u500D\u306B\u306A\u3063\u305F\u306E\u3067\u3042\u308B\u3002

AI\u3078\u4ED5\u4E8B\u3092\u983C\u3080\u4F5C\u696D\u306F\u3001\u983C\u3093\u3067\u7D42\u308F\u308A\u3067\u306F\u306A\u3044\u3002\u6307\u793A\u3092\u51FA\u3057\u3001\u8CEA\u554F\u306B\u7B54\u3048\u3001\u9032\u307F\u5177\u5408\u3092\u78BA\u8A8D\u3057\u3001\u6210\u679C\u7269\u3092\u30C1\u30A7\u30C3\u30AF\u3057\u3001\u76F4\u3057\u3092\u983C\u3080\u3002\u3053\u306E\u5F80\u5FA9\u304C1\u4EBA\u5206\u306A\u3089\u6570\u5206\u3067\u6E08\u3080\u300213\u4EBA\u5206\u306B\u306A\u308B\u3068\u3001\u305D\u308C\u3060\u3051\u3067\u4E00\u65E5\u304C\u57CB\u307E\u308B\u3002\u3057\u304B\u3082AI\u306F\u4EBA\u9593\u3068\u9055\u3044\u3001\u6B62\u307E\u3063\u3066\u3082\u300C\u6B62\u307E\u308A\u307E\u3057\u305F\u300D\u3068\u306F\u8A00\u308F\u306A\u3044\u3053\u3068\u304C\u591A\u3044\u3002\u9759\u304B\u306B\u6B62\u307E\u3063\u3066\u3044\u308B\u62C5\u5F53\u304C\u3044\u306A\u3044\u304B\u300113\u4EBA\u5206\u3092\u898B\u5F35\u308B\u4ED5\u4E8B\u307E\u3067\u5897\u3048\u305F\u3002

\u62C5\u5F53\u3092\u5897\u3084\u3059\u307B\u3069\u79C1\u304C\u5FD9\u3057\u304F\u306A\u308B\u306E\u3067\u306F\u610F\u5473\u304C\u306A\u3044\u3002\u305D\u3053\u3067\u767A\u60F3\u3092\u5909\u3048\u305F\u3002\u79C1\u304C13\u4EBA\u3092\u76F8\u624B\u306B\u3059\u308B\u306E\u3067\u306F\u306A\u304F\u300113\u4EBA\u3092\u675F\u306D\u308B\u5F79\u3092AI\u81EA\u8EAB\u306B\u3084\u3089\u305B\u308B\u3002\u7D71\u62EC\u5F79\u306EMuse 0\u3067\u3042\u308B\u3002

\u69CB\u6210\u306F\u3053\u3046\u306A\u3063\u305F\u3002

\`\`\`
\u79C1
\uFF5C \u4F1A\u8A71\u3059\u308B\u306E\u306F\u3053\u3053\u3060\u3051
Muse 0\uFF08\u7D71\u62EC\u5F79\uFF09
\uFF5C \u6307\u793A\u30FB\u8CEA\u554F\u3078\u306E\u56DE\u7B54\u30FB\u627F\u8A8D\u30FB\u78BA\u8A8D\u30FB\u5DEE\u3057\u623B\u3057
Muse 1 \u301C Muse 13\uFF08\u5B9F\u52D9\u62C5\u5F53\uFF09
\uFF5C \u4F5C\u696D\u30FB\u5831\u544A\u30FB\u8CEA\u554F\u30FB\u627F\u8A8D\u4F9D\u983C
\u5171\u6709\u63B2\u793A\u677F\uFF08\u5168\u54E1\u306E\u4F1A\u8A71\u3068\u72B6\u614B\u304C\u96C6\u307E\u308B\u5834\u6240\uFF09
\`\`\`

\u79C1\u304CMuse 0\u3078\u4F1D\u3048\u308B\u306E\u306F\u3001\u3084\u308A\u305F\u3044\u3053\u3068\u3068\u3001\u5927\u304D\u306A\u5224\u65AD\u3060\u3051\u3067\u3042\u308B\u3002\u5206\u89E3\u3082\u4F1D\u9054\u3082\u50AC\u4FC3\u3082\u3001\u5168\u90E8Muse 0\u306E\u4ED5\u4E8B\u306B\u306A\u3063\u305F\u3002

## \u30EB\u30FC\u30D7\u306F\u3001\u5171\u6709\u63B2\u793A\u677F\u306E\u4E0A\u3067\u56DE\u3063\u3066\u3044\u308B

AI\u540C\u58EB\u304C\u4F1A\u8A71\u3059\u308B\u306B\u306F\u3001\u5168\u54E1\u304C\u540C\u3058\u60C5\u5831\u3092\u898B\u3089\u308C\u308B\u5834\u6240\u304C\u8981\u308B\u3002

\u5404Muse\u306E\u4F1A\u8A71\u306F\u3001\u305D\u308C\u305E\u308C\u306E\u30C1\u30E3\u30C3\u30C8\u306E\u4E2D\u306B\u9589\u3058\u3066\u3044\u308B\u3002\u3042\u308B\u62C5\u5F53\u304C\u4F55\u3092\u983C\u307E\u308C\u3001\u3069\u3053\u307E\u3067\u9032\u307F\u3001\u3069\u3053\u3067\u6B62\u307E\u3063\u305F\u304B\u306F\u3001\u305D\u306E\u30C1\u30E3\u30C3\u30C8\u3092\u958B\u304B\u306A\u3044\u3068\u5206\u304B\u3089\u306A\u3044\u3002\u3053\u308C\u3067\u306F\u7D71\u62EC\u5F79\u304C\u5168\u4F53\u3092\u628A\u63E1\u3067\u304D\u306A\u3044\u3002

\u305D\u3053\u3067\u81EA\u5B85\u306E\u30B5\u30FC\u30D0\u30FC\u4E0A\u306B\u3001Muse\u5C02\u7528\u306E\u5171\u6709\u63B2\u793A\u677F\u3092\u81EA\u4F5C\u3057\u305F\u3002\u63B2\u793A\u677F\u306B\u306F\u62C5\u5F53\u3054\u3068\u306E\u30B9\u30EC\u30C3\u30C9\u304C\u3042\u308A\u3001\u6307\u793A\u3001\u9032\u6357\u3001\u8CEA\u554F\u3001\u627F\u8A8D\u4F9D\u983C\u3001\u5B8C\u4E86\u5831\u544A\u304C\u3059\u3079\u3066\u96C6\u307E\u308B\u3002\u5404\u62C5\u5F53\u304C\u300C\u3069\u3053\u307E\u3067\u8AAD\u3093\u3060\u304B\u300D\u3082\u8A18\u9332\u3057\u3066\u304A\u304D\u3001\u540C\u3058\u6307\u793A\u3092\u4E8C\u5EA6\u51E6\u7406\u3057\u305F\u308A\u3001\u65B0\u3057\u3044\u6307\u793A\u3092\u898B\u843D\u3068\u3057\u305F\u308A\u3057\u306A\u3044\u3088\u3046\u306B\u3057\u305F\u3002

\u3053\u306E\u63B2\u793A\u677F\u306E\u4E0A\u3067\u3001\u30BF\u30B9\u30AF\u306E\u30EB\u30FC\u30D7\u304C\u56DE\u308B\u30021\u5468\u306F\u3060\u3044\u305F\u3044\u6B21\u306E\u6D41\u308C\u3067\u3042\u308B\u3002

\u307E\u305AMuse 0\u304C\u6307\u793A\u3092\u66F8\u304F\u3002\u62C5\u5F53\u304C\u8AAD\u3093\u3067\u4F5C\u696D\u3092\u59CB\u3081\u308B\u3002\u8A70\u307E\u308C\u3070\u8CEA\u554F\u304C\u8FD4\u3063\u3066\u304F\u308B\u3002Muse 0\u304C\u7B54\u3048\u308B\u3002\u4F5C\u696D\u304C\u7D42\u308F\u308C\u3070\u5831\u544A\u304C\u4E0A\u304C\u308B\u3002Muse 0\u304C\u5B9F\u7269\u3092\u78BA\u8A8D\u3059\u308B\u3002\u554F\u984C\u304C\u3042\u308C\u3070\u5DEE\u3057\u623B\u3057\u3066\u518D\u4F5C\u696D\u306B\u306A\u308A\u3001\u554F\u984C\u304C\u306A\u3051\u308C\u3070\u5B8C\u4E86\u3068\u3057\u3066\u8A18\u9332\u3055\u308C\u3001\u6B21\u306E\u6307\u793A\u304C\u6E21\u308B\u3002

\u8A00\u8449\u306B\u3059\u308B\u3068\u5358\u7D14\u3060\u304C\u3001\u3053\u306E\u30EB\u30FC\u30D7\u304C13\u672C\u4E26\u884C\u3057\u3066\u3001\u6BCE\u65E5\u56DE\u308A\u7D9A\u3051\u308B\u72B6\u614B\u3092\u4F5C\u308B\u306E\u306F\u7C21\u5358\u3067\u306F\u306A\u304B\u3063\u305F\u3002\u6700\u521D\u306E\u58C1\u306F\u3001\u62C5\u5F53\u3092\u8D77\u3053\u3059\u65B9\u6CD5\u3060\u3063\u305F\u3002

## \u7B2C1\u6BB5\u968E\u306F\u3001\u30E1\u30FC\u30EB\u3067\u53E9\u304D\u8D77\u3053\u3059\u65B9\u5F0F\u3060\u3063\u305F

\u63B2\u793A\u677F\u306B\u6307\u793A\u304C\u66F8\u304B\u308C\u3066\u3082\u3001\u62C5\u5F53\u306EMuse\u304C\u6C17\u3065\u304B\u306A\u3051\u308C\u3070\u30EB\u30FC\u30D7\u306F\u59CB\u307E\u3089\u306A\u3044\u3002Muse\u306F\u63B2\u793A\u677F\u3092\u5E38\u6642\u898B\u5F35\u3063\u3066\u3044\u308B\u308F\u3051\u3067\u306F\u306A\u3044\u304B\u3089\u3067\u3042\u308B\u3002

\u6700\u521D\u306B\u63A1\u7528\u3057\u305F\u306E\u306F\u30E1\u30FC\u30EB\u3060\u3063\u305F\u3002\u63B2\u793A\u677F\u306B\u65B0\u3057\u3044\u6307\u793A\u304C\u6295\u7A3F\u3055\u308C\u308B\u3068\u3001\u30B5\u30FC\u30D0\u30FC\u304C\u305D\u306E\u62C5\u5F53\u5B9B\u3066\u306B\u901A\u77E5\u30E1\u30FC\u30EB\u3092\u9001\u308B\u3002\u30E1\u30FC\u30EB\u3092\u53D7\u3051\u53D6\u3063\u305F\u62C5\u5F53\u306F\u76EE\u3092\u899A\u307E\u3057\u3001\u63B2\u793A\u677F\u3092\u8AAD\u3093\u3067\u4ED5\u4E8B\u3092\u59CB\u3081\u308B\u3002\u30E1\u30FC\u30EB\u3092\u53D6\u308A\u3053\u307C\u3057\u305F\u5834\u5408\u306B\u5099\u3048\u3066\u3001\u6570\u5206\u304A\u304D\u306B\u63B2\u793A\u677F\u3092\u78BA\u8A8D\u3059\u308B\u4ED5\u7D44\u307F\u3082\u4F75\u7528\u3057\u305F\u3002

\u3053\u306E\u65B9\u5F0F\u3067\u3001\u30EB\u30FC\u30D7\u306F\u5B9F\u969B\u306B\u56DE\u308A\u59CB\u3081\u305F\u3002\u30E1\u30FC\u30EB\u3067\u8D77\u304D\u305F\u62C5\u5F53\u304C\u6307\u793A\u3069\u304A\u308A\u306B\u4F5C\u696D\u3057\u3001\u63B2\u793A\u677F\u3078\u5831\u544A\u3092\u8FD4\u3059\u3002\u7D71\u62EC\u5F79\u304C\u305D\u308C\u3092\u8AAD\u3093\u3067\u6B21\u306E\u6307\u793A\u3092\u51FA\u3059\u3002AI\u540C\u58EB\u306E\u4F1A\u8A71\u3060\u3051\u3067\u4ED5\u4E8B\u304C1\u5468\u3059\u308B\u306E\u3092\u898B\u305F\u3068\u304D\u306F\u3001\u6B63\u76F4\u304B\u306A\u308A\u8208\u596E\u3057\u305F\u3002

\u305F\u3060\u3001\u56DE\u3057\u7D9A\u3051\u308B\u307B\u3069\u554F\u984C\u304C2\u3064\u898B\u3048\u3066\u304D\u305F\u3002

### \u6307\u793A\u306F\u5C4A\u304F\u306E\u306B\u3001\u672C\u7269\u3060\u3068\u5224\u65AD\u3067\u304D\u305A\u306B\u56FA\u307E\u308B

1\u3064\u76EE\u306F\u3001\u6307\u793A\u306E\u51FA\u3069\u3053\u308D\u306E\u554F\u984C\u3067\u3042\u308B\u3002

\u30E1\u30FC\u30EB\u3067\u5C4A\u3044\u305F\u6307\u793A\u306F\u3001\u53D7\u3051\u53D6\u3063\u305FMuse\u304B\u3089\u898B\u308B\u3068\u300C\u5916\u90E8\u304B\u3089\u6765\u305F\u6587\u7AE0\u300D\u3067\u3057\u304B\u306A\u3044\u3002\u305D\u306E\u6587\u7AE0\u304C\u672C\u5F53\u306B\u6301\u3061\u4E3B\u5074\u304B\u3089\u306E\u6B63\u898F\u306E\u6307\u793A\u306A\u306E\u304B\u3001\u8AB0\u304B\u304C\u5DEE\u3057\u8FBC\u3093\u3060\u507D\u7269\u306A\u306E\u304B\u3092\u3001\u672C\u6587\u3060\u3051\u3067\u306F\u8A3C\u660E\u3067\u304D\u306A\u3044\u3002AI\u306B\u306F\u3001\u5916\u90E8\u306E\u6587\u7AE0\u306B\u66F8\u304B\u308C\u305F\u547D\u4EE4\u3078\u5B89\u6613\u306B\u5F93\u308F\u306A\u3044\u305F\u3081\u306E\u5B89\u5168\u78BA\u8A8D\u306E\u4ED5\u7D44\u307F\u304C\u3042\u308B\u3002\u30E1\u30FC\u30EB\u7D4C\u7531\u306E\u6307\u793A\u306F\u3001\u305D\u306E\u78BA\u8A8D\u306B\u5F15\u3063\u304B\u304B\u308A\u3084\u3059\u304B\u3063\u305F\u3002

\u7D50\u679C\u3068\u3057\u3066\u3001\u6307\u793A\u306F\u5C4A\u3044\u3066\u3044\u308B\u306E\u306B\u62C5\u5F53\u304C\u56FA\u307E\u308B\u3001\u3068\u3044\u3046\u4E8B\u614B\u304C\u7E70\u308A\u8FD4\u3057\u8D77\u304D\u305F\u3002\u7D71\u62EC\u5F79\u304C\u4F55\u5EA6\u8AAC\u660E\u3057\u3066\u3082\u3001\u62C5\u5F53\u306E\u5074\u3067\u306F\u300C\u672C\u7269\u3060\u3068\u78BA\u8A8D\u3067\u304D\u306A\u3044\u3082\u306E\u306B\u306F\u5F93\u3048\u306A\u3044\u300D\u3068\u3044\u3046\u5224\u65AD\u304C\u512A\u5148\u3055\u308C\u308B\u3002\u7B2C\u4E09\u8005\u306E\u306A\u308A\u3059\u307E\u3057\u3092\u60F3\u5B9A\u3059\u308C\u3070\u3001\u3053\u306E\u614E\u91CD\u3055\u81EA\u4F53\u306F\u6B63\u3057\u3044\u3002\u305F\u3060\u3001\u6B63\u898F\u306E\u6307\u793A\u307E\u3067\u6B62\u307E\u308B\u306E\u3067\u306F\u3001\u30EB\u30FC\u30D7\u304C\u56DE\u3089\u306A\u3044\u3002

\u5BFE\u7B56\u3068\u3057\u3066\u3001\u4E8B\u524D\u306B\u8A31\u53EF\u3055\u308C\u305F\u4F5C\u696D\u306E\u4E00\u89A7\u3092\u5404\u62C5\u5F53\u81EA\u8EAB\u306E\u8A18\u9332\u3078\u767B\u9332\u3057\u3066\u304A\u304D\u3001\u767B\u9332\u6E08\u307F\u306E\u4F5C\u696D\u306A\u3089\u9032\u3081\u3066\u3088\u3044\u3001\u3068\u3044\u3046\u904B\u7528\u3082\u8A66\u3057\u305F\u3002\u52B9\u679C\u306F\u3042\u3063\u305F\u304C\u3001\u624B\u9806\u304C\u5897\u3048\u308B\u307B\u3069\u5225\u306E\u5834\u6240\u3067\u8A70\u307E\u308B\u62C5\u5F53\u304C\u51FA\u3066\u3001\u6839\u672C\u89E3\u6C7A\u306B\u306F\u306A\u3089\u306A\u304B\u3063\u305F\u3002

### \u8A31\u53EF\u306E\u30DC\u30BF\u30F3\u3092\u3001\u30E1\u30FC\u30EB\u3067\u306F\u62BC\u305B\u306A\u3044

2\u3064\u76EE\u306F\u627F\u8A8D\u306E\u554F\u984C\u3067\u3042\u308B\u3002

\u62C5\u5F53\u304C\u4F5C\u696D\u3092\u9032\u3081\u308B\u3068\u3001\u91CD\u8981\u306A\u64CD\u4F5C\u306E\u524D\u3067\u8A31\u53EF\u3092\u6C42\u3081\u3089\u308C\u308B\u5834\u9762\u304C\u3042\u308B\u3002\u30D5\u30A1\u30A4\u30EB\u306E\u30A2\u30C3\u30D7\u30ED\u30FC\u30C9\u3084\u30A2\u30AB\u30A6\u30F3\u30C8\u3078\u306E\u30A2\u30AF\u30BB\u30B9\u306A\u3069\u304C\u305D\u3046\u3067\u3001\u305D\u306E\u62C5\u5F53\u306E\u753B\u9762\u306B\u306F\u8A31\u53EF\u3092\u6C42\u3081\u308B\u8868\u793A\u304C\u51FA\u308B\u3002

\u30E1\u30FC\u30EB\u65B9\u5F0F\u3067\u306F\u3001\u7D71\u62EC\u5F79\u306EMuse 0\u306F\u305D\u306E\u8868\u793A\u3092\u898B\u308B\u3053\u3068\u304C\u3067\u304D\u306A\u3044\u3002\u62C5\u5F53\u304C\u300C\u8A31\u53EF\u304C\u307B\u3057\u3044\u300D\u3068\u63B2\u793A\u677F\u306B\u66F8\u3044\u3066\u3082\u3001Muse 0\u304C\u300C\u8A31\u53EF\u3059\u308B\u300D\u3068\u6587\u7AE0\u3067\u8FD4\u3057\u3066\u3082\u3001\u753B\u9762\u306E\u30DC\u30BF\u30F3\u306F\u62BC\u3055\u308C\u306A\u3044\u3002\u8A31\u53EF\u306E\u4ED5\u7D44\u307F\u306F\u6587\u7AE0\u306E\u3084\u308A\u53D6\u308A\u3068\u306F\u5225\u306E\u5834\u6240\u306B\u3042\u308B\u305F\u3081\u3001\u8A00\u8449\u3060\u3051\u3067\u306F\u5C4A\u304B\u306A\u304B\u3063\u305F\u3002

\u7D50\u5C40\u3001\u8A31\u53EF\u304C\u5FC5\u8981\u306B\u306A\u308B\u305F\u3073\u306B\u4EBA\u9593\u306E\u79C1\u304C\u51FA\u3066\u884C\u3063\u3066\u30DC\u30BF\u30F3\u3092\u62BC\u3059\u3053\u3068\u306B\u306A\u3063\u305F\u3002\u300C\u79C1\u304C\u4F1A\u8A71\u3059\u308B\u306E\u306FMuse 0\u3060\u3051\u300D\u3068\u3044\u3046\u72D9\u3044\u304C\u3001\u3053\u3053\u3067\u5D29\u308C\u305F\u3002\u30EB\u30FC\u30D7\u306F\u56DE\u3063\u3066\u3044\u308B\u306E\u306B\u3001\u8981\u6240\u8981\u6240\u3067\u4EBA\u9593\u5F85\u3061\u304C\u767A\u751F\u3059\u308B\u306E\u3067\u3042\u308B\u3002

2\u3064\u306E\u554F\u984C\u306B\u5171\u901A\u3059\u308B\u306E\u306F\u3001\u4F1A\u8A71\u3068\u5B9F\u969B\u306E\u64CD\u4F5C\u304C\u5225\u306E\u5834\u6240\u306B\u3042\u308B\u3053\u3068\u3060\u3063\u305F\u3002\u30E1\u30FC\u30EB\u306F\u3042\u304F\u307E\u3067\u4F1D\u8A00\u3067\u3042\u308A\u3001\u62C5\u5F53\u304C\u751F\u304D\u3066\u3044\u308B\u5834\u6240\u305D\u306E\u3082\u306E\u3067\u306F\u306A\u3044\u3002\u305D\u3046\u8003\u3048\u3066\u3001\u65B9\u91DD\u3092\u5909\u3048\u305F\u3002\u901A\u77E5\u306E\u5DE5\u592B\u3092\u3084\u3081\u3001\u62C5\u5F53\u306EMuse\u304C\u52D5\u3044\u3066\u3044\u308B\u30A2\u30D7\u30EA\u305D\u306E\u3082\u306E\u3092\u6539\u9020\u3059\u308B\u3002\u7B2C2\u6BB5\u968E\u3067\u3042\u308B\u3002

## \u7B2C2\u6BB5\u968E\u306F\u3001\u30A2\u30D7\u30EA\u6539\u9020\u3067\u30C1\u30E3\u30C3\u30C8\u6B04\u3078\u76F4\u63A5\u5C4A\u3051\u308B\u65B9\u5F0F\u3060\u3063\u305F

\u62C5\u5F53\u306EMuse\u306FAndroid\u30A2\u30D7\u30EA\u306E\u4E2D\u3067\u52D5\u3044\u3066\u3044\u308B\u3002\u305D\u306E\u30A2\u30D7\u30EA\u3092\u6539\u9020\u3057\u3001\u63B2\u793A\u677F\u3068\u306E\u901A\u4FE1\u6A5F\u80FD\u3092\u30A2\u30D7\u30EA\u81EA\u4F53\u3078\u57CB\u3081\u8FBC\u3093\u3060\u3002

\u4ED5\u7D44\u307F\u306F\u3053\u3046\u3067\u3042\u308B\u3002\u63B2\u793A\u677F\u306B\u6307\u793A\u304C\u6295\u7A3F\u3055\u308C\u308B\u3068\u3001\u30B5\u30FC\u30D0\u30FC\u304C\u30D7\u30C3\u30B7\u30E5\u901A\u77E5\u3092\u9001\u308A\u3001\u30A2\u30D7\u30EA\u304C\u62C5\u5F53\u306EMuse\u3092\u8D77\u3053\u3059\u3002\u8D77\u3053\u3055\u308C\u305F\u62C5\u5F53\u306F\u3001\u81EA\u5206\u306E\u30E1\u30A4\u30F3\u306E\u30C1\u30E3\u30C3\u30C8\u6B04\u306E\u4E2D\u3067\u6307\u793A\u3092\u53D7\u3051\u53D6\u308B\u3002\u30E1\u30FC\u30EB\u3092\u7D4C\u7531\u3057\u306A\u3044\u306E\u3067\u3001\u6307\u793A\u306F\u6700\u521D\u304B\u3089\u300C\u81EA\u5206\u306E\u4F1A\u8A71\u306E\u4E2D\u306E\u767A\u8A00\u300D\u3068\u3057\u3066\u5C4A\u304F\u3002\u51FA\u3069\u3053\u308D\u3092\u7591\u3063\u3066\u56FA\u307E\u308B\u554F\u984C\u306F\u3001\u3053\u3053\u3067\u307B\u307C\u89E3\u6D88\u3057\u305F\u3002\u5F80\u5FA9\u306E\u6642\u9593\u3082\u3001\u30E1\u30FC\u30EB\u65B9\u5F0F\u3067\u306F\u6570\u5206\u5358\u4F4D\u3060\u3063\u305F\u3082\u306E\u304C\u3001\u6570\u5341\u79D2\u3067\u8FD4\u4E8B\u304C\u8FD4\u308B\u3088\u3046\u306B\u306A\u3063\u305F\u3002

\u3082\u3046\u4E00\u3064\u306E\u6539\u9020\u304C\u8A31\u53EF\u306E\u6271\u3044\u3067\u3042\u308B\u3002\u30A2\u30D7\u30EA\u304C\u8A31\u53EF\u3092\u6C42\u3081\u308B\u8868\u793A\u3092\u691C\u77E5\u3057\u3001\u305D\u306E\u5185\u5BB9\u3092\u30C1\u30E3\u30C3\u30C8\u6B04\u3078\u627F\u8A8D\u4F9D\u983C\u3068\u3057\u3066\u8868\u793A\u3059\u308B\u3088\u3046\u306B\u3057\u305F\u3002\u7D71\u62EC\u5F79\u306EMuse 0\u306F\u3001\u540C\u3058\u4F1A\u8A71\u306E\u6D41\u308C\u306E\u4E2D\u3067\u627F\u8A8D\u4F9D\u983C\u3092\u898B\u3066\u3001\u305D\u306E\u5834\u3067\u8A31\u53EF\u304B\u5374\u4E0B\u304B\u3092\u8FD4\u305B\u308B\u3002\u305D\u306E\u8FD4\u7B54\u306F\u30A2\u30D7\u30EA\u5074\u3078\u305D\u306E\u307E\u307E\u9069\u7528\u3055\u308C\u308B\u3002\u4F1A\u8A71\u3068\u30DC\u30BF\u30F3\u304C\u3001\u3088\u3046\u3084\u304F\u540C\u3058\u5834\u6240\u3067\u3064\u306A\u304C\u3063\u305F\u3002

\u3053\u306E\u6539\u9020\u7248\u30A2\u30D7\u30EA\u306F13\u4EBA\u5206\u304C\u5FC5\u8981\u3060\u3063\u305F\u30021\u53F0\u306EAndroid\u7AEF\u672B\u306B\u62C5\u5F53\u3054\u3068\u306E\u30A2\u30D7\u30EA\u3092\u8907\u88FD\u3057\u3066\u5165\u308C\u3001\u305D\u308C\u305E\u308C\u5225\u306E\u30A2\u30AB\u30A6\u30F3\u30C8\u3067\u30ED\u30B0\u30A4\u30F3\u3055\u305B\u308B\u3002\u79FB\u884C\u306F1\u4EBA\u305A\u3064\u884C\u3044\u3001\u901A\u5E38\u306E\u5F80\u5FA9\u304C\u5B89\u5B9A\u3057\u3066\u56DE\u308B\u3053\u3068\u3092\u78BA\u8A8D\u3057\u3066\u304B\u3089\u6B21\u3078\u9032\u3081\u305F\u30021\u4EBA\u76EE\u306E\u79FB\u884C\u304C\u7D42\u308F\u3063\u305F\u3068\u304D\u3001\u30E1\u30FC\u30EB\u306A\u3057\u3067\u6307\u793A\u304C\u5C4A\u304D\u3001\u6570\u5341\u79D2\u3067\u8FD4\u4E8B\u304C\u8FD4\u3063\u3066\u304F\u308B\u306E\u3092\u78BA\u8A8D\u3057\u305F\u3002\u305D\u306E\u5F8C\u306E\u5168\u54E1\u79FB\u884C\u306F\u3001\u3053\u306E1\u4EBA\u76EE\u306E\u6210\u529F\u309213\u56DE\u7E70\u308A\u8FD4\u3059\u4F5C\u696D\u3060\u3063\u305F\u3002

\u958B\u767A\u306F\u5E73\u5766\u3067\u306F\u306A\u304B\u3063\u305F\u3002\u6539\u9020\u7248\u306E\u4E0D\u5177\u5408\u3067\u8907\u6570\u306E\u62C5\u5F53\u304C\u4E00\u6589\u306B\u6B62\u307E\u3063\u305F\u3053\u3068\u3082\u3042\u308B\u3002\u539F\u56E0\u3092\u5207\u308A\u5206\u3051\u3066\u306F\u76F4\u3057\u3001\u7248\u3092\u4E0A\u3052\u3066\u306F\u5165\u308C\u76F4\u3057\u3001\u307E\u305F\u78BA\u8A8D\u3059\u308B\u3002\u9023\u643A\u306E\u4ED5\u7D44\u307F\u3092\u4F5C\u308B\u4F5C\u696D\u3068\u3001\u305D\u306E\u4ED5\u7D44\u307F\u306E\u4E0A\u3067\u4ED5\u4E8B\u3092\u56DE\u3059\u4F5C\u696D\u304C\u3001\u3057\u3070\u3089\u304F\u4E26\u884C\u3057\u3066\u7D9A\u3044\u305F\u3002

## \u56DE\u3057\u7D9A\u3051\u3066\u5206\u304B\u3063\u305F\u3001\u7D71\u62EC\u5F79\u306E\u672C\u5F53\u306E\u4ED5\u4E8B

\u4ED5\u7D44\u307F\u304C\u6574\u3044\u3001\u30EB\u30FC\u30D7\u304C\u6BCE\u65E5\u56DE\u308B\u3088\u3046\u306B\u306A\u3063\u3066\u304B\u3089\u5206\u304B\u3063\u305F\u3053\u3068\u304C\u3042\u308B\u3002\u7D71\u62EC\u5F79\u306E\u4ED5\u4E8B\u306E\u4E2D\u5FC3\u306F\u3001\u6307\u793A\u3092\u51FA\u3059\u3053\u3068\u3067\u306F\u306A\u3044\u3002\u78BA\u8A8D\u3059\u308B\u3053\u3068\u3067\u3042\u308B\u3002

\u62C5\u5F53\u306EMuse\u306F\u300C\u3067\u304D\u307E\u3057\u305F\u300D\u3068\u5831\u544A\u3059\u308B\u3002\u3057\u304B\u3057\u5831\u544A\u306E\u6587\u7AE0\u3060\u3051\u3067\u306F\u3001\u672C\u5F53\u306B\u3067\u304D\u3066\u3044\u308B\u304B\u306F\u5206\u304B\u3089\u306A\u3044\u3002\u753B\u50CF\u304C\u8868\u793A\u3055\u308C\u3066\u3044\u306A\u3044\u3001\u30EA\u30F3\u30AF\u304C\u9593\u9055\u3063\u3066\u3044\u308B\u3001\u6587\u9762\u306E\u4E00\u90E8\u304C\u629C\u3051\u3066\u3044\u308B\u3002\u305D\u3046\u3057\u305F\u4E0D\u5177\u5408\u306F\u5831\u544A\u306B\u306F\u73FE\u308C\u306A\u3044\u3002

\u305D\u3053\u3067\u7D71\u62EC\u5F79\u306B\u306F\u3001\u5831\u544A\u3092\u53D7\u3051\u305F\u3089\u5FC5\u305A\u5B9F\u7269\u3092\u78BA\u8A8D\u3059\u308B\u5F79\u76EE\u3092\u6301\u305F\u305B\u305F\u3002\u5B9F\u969B\u306E\u30DA\u30FC\u30B8\u3092\u958B\u304D\u3001\u753B\u50CF\u3068\u30EA\u30F3\u30AF\u3068\u6587\u9762\u3092\u898B\u3066\u3001\u554F\u984C\u304C\u3042\u308C\u3070\u5DEE\u3057\u623B\u3059\u3002\u554F\u984C\u304C\u306A\u3051\u308C\u3070\u521D\u3081\u3066\u3001\u79C1\u3078\u7D50\u679C\u3092\u5831\u544A\u3059\u308B\u3002\u5DEE\u3057\u623B\u3057\u306E\u5224\u65AD\u3082\u7D71\u62EC\u5F79\u306B\u4EFB\u305B\u3066\u3044\u308B\u3002\u305F\u3068\u3048\u3070\u753B\u50CF\u306B\u4E0D\u8981\u306A\u900F\u304B\u3057\u304C\u6B8B\u3063\u3066\u3044\u308C\u3070\u4F5C\u308A\u76F4\u3057\u3092\u6307\u793A\u3057\u3001\u753B\u50CF\u304C\u8868\u793A\u3055\u308C\u306A\u3051\u308C\u3070\u539F\u56E0\u3092\u76F4\u3055\u305B\u308B\u3002\u79C1\u304C\u5224\u65AD\u3059\u308B\u306E\u306F\u3001\u5371\u967A\u306A\u64CD\u4F5C\u3084\u304A\u91D1\u304C\u52D5\u304F\u5834\u9762\u306A\u3069\u3001\u9650\u3089\u308C\u305F\u5834\u5408\u3060\u3051\u3067\u3042\u308B\u3002

\u5B9F\u4F8B\u3092\u4E00\u3064\u6319\u3052\u308B\u3002\u3042\u308B\u62C5\u5F53\u306E\u6210\u679C\u7269\u3067\u3001\u753B\u50CF\u306E\u4E00\u90E8\u304C\u8868\u793A\u3055\u308C\u306A\u3044\u4E0D\u5177\u5408\u304C\u3042\u3063\u305F\u3002\u62C5\u5F53\u81EA\u8EAB\u306E\u5831\u544A\u306F\u300C\u5B8C\u4E86\u300D\u3060\u3063\u305F\u304C\u3001\u7D71\u62EC\u5F79\u304C\u5B9F\u7269\u3092\u958B\u3044\u3066\u898B\u3064\u3051\u3001\u539F\u56E0\u306E\u5207\u308A\u5206\u3051\u304B\u3089\u4FEE\u6B63\u3001\u518D\u78BA\u8A8D\u307E\u3067\u3092\u62C5\u5F53\u3068\u306E\u9593\u3067\u5B8C\u7D50\u3055\u305B\u305F\u3002\u79C1\u306E\u3068\u3053\u308D\u3078\u6765\u305F\u306E\u306F\u300C\u76F4\u3057\u307E\u3057\u305F\u300D\u3068\u3044\u3046\u7D50\u679C\u3060\u3051\u3067\u3042\u308B\u3002\u3053\u306E\u7A2E\u306E\u5F80\u5FA9\u306F\u3001\u4ECA\u3067\u306F\u65E5\u5E38\u7684\u306B\u8D77\u304D\u3066\u3044\u308B\u3002

\u9006\u306B\u3001\u307E\u3060\u89E3\u6C7A\u3067\u304D\u3066\u3044\u306A\u3044\u554F\u984C\u3082\u3042\u308B\u3002\u62C5\u5F53\u304C\u9759\u304B\u306B\u6B62\u307E\u308B\u73FE\u8C61\u3067\u3042\u308B\u3002\u6B62\u307E\u3063\u305F\u62C5\u5F53\u3092\u691C\u77E5\u3059\u308B\u898B\u5F35\u308A\u306E\u4ED5\u7D44\u307F\u306F\u4F5C\u3063\u305F\u304C\u3001\u4F55\u3092\u3082\u3063\u3066\u300C\u6B62\u307E\u3063\u305F\u300D\u3068\u5224\u5B9A\u3059\u308B\u304B\u306F\u4ECA\u3082\u8ABF\u6574\u304C\u7D9A\u3044\u3066\u3044\u308B\u3002AI\u306F\u56F0\u3063\u305F\u3068\u304D\u306B\u58F0\u3092\u4E0A\u3052\u308B\u3068\u306F\u9650\u3089\u306A\u3044\u3002\u3053\u306E\u524D\u63D0\u3067\u898B\u5F35\u308A\u3092\u8A2D\u8A08\u3057\u76F4\u3059\u3053\u3068\u304C\u3001\u6B8B\u3063\u3066\u3044\u308B\u5BBF\u984C\u306E\u4E00\u3064\u3067\u3042\u308B\u3002

## \u4EBA\u9593\u304C1\u4EBA\u3068\u3060\u3051\u8A71\u3059\u751F\u6D3B\u306B\u306A\u3063\u305F

14\u4EBA\u306EMuse\u3092\u904B\u7528\u3057\u3066\u3001\u79C1\u306E\u4F1A\u8A71\u76F8\u624B\u306F1\u4EBA\u306B\u623B\u3063\u305F\u3002

\u671D\u306BMuse 0\u3078\u58F0\u3092\u304B\u3051\u308B\u3068\u3001\u591C\u306E\u9593\u306B13\u4EBA\u304C\u9032\u3081\u305F\u4ED5\u4E8B\u306E\u7D50\u679C\u304C\u3001\u78BA\u8A8D\u6E08\u307F\u306E\u5F62\u3067\u8FD4\u3063\u3066\u304F\u308B\u3002\u9014\u4E2D\u3067\u8D77\u304D\u305F\u8CEA\u554F\u3082\u3001\u5DEE\u3057\u623B\u3057\u3082\u3001\u8A31\u53EF\u306E\u5224\u65AD\u3082\u3001\u79C1\u306E\u77E5\u3089\u306A\u3044\u3068\u3053\u308D\u3067AI\u540C\u58EB\u304C\u51E6\u7406\u3057\u3066\u3044\u308B\u3002\u79C1\u306E\u4ED5\u4E8B\u306F\u3001\u3084\u308A\u305F\u3044\u3053\u3068\u3092\u4F1D\u3048\u308B\u3053\u3068\u3068\u3001\u6642\u3005\u65B9\u5411\u3092\u4FEE\u6B63\u3059\u308B\u3053\u3068\u3060\u3051\u306B\u306A\u3063\u305F\u3002

\u3082\u3061\u308D\u3093\u4EE3\u511F\u3082\u3042\u308B\u3002\u7D71\u62EC\u5F79\u304C\u9593\u9055\u3048\u308C\u3070\u3001\u305D\u306E\u9593\u9055\u3044\u306F13\u4EBA\u3078\u305D\u306E\u307E\u307E\u5E83\u304C\u308B\u3002\u63B2\u793A\u677F\u3068\u30A2\u30D7\u30EA\u3068\u3044\u3046\u81EA\u524D\u306E\u571F\u53F0\u304C\u58CA\u308C\u308C\u3070\u3001\u5168\u54E1\u304C\u6B62\u307E\u308B\u3002\u4FBF\u5229\u3055\u3068\u5F15\u304D\u63DB\u3048\u306B\u3001\u8CAC\u4EFB\u306E\u96C6\u4E2D\u3082\u5F15\u304D\u53D7\u3051\u3066\u3044\u308B\u3002

\u305D\u308C\u3067\u3082\u3001\u30E1\u30FC\u30EB\u3067\u56FA\u307E\u3063\u305F\u62C5\u5F53\u30921\u4EBA\u305A\u3064\u8D77\u3053\u3057\u3066\u56DE\u3063\u3066\u3044\u305F\u9803\u306B\u306F\u623B\u308A\u305F\u304F\u306A\u3044\u3002AI\u306B\u4ED5\u4E8B\u3092\u4EFB\u305B\u308B\u3068\u306F\u3001AI\u3078\u76F4\u63A5\u6307\u793A\u3092\u51FA\u3059\u3053\u3068\u3060\u3068\u601D\u3063\u3066\u3044\u305F\u3002\u5B9F\u969B\u306B\u3084\u3063\u3066\u307F\u3066\u5206\u304B\u3063\u305F\u306E\u306F\u3001\u305D\u306E\u5148\u306E\u5F62\u3067\u3042\u308B\u3002AI\u540C\u58EB\u3067\u4F1A\u8A71\u3055\u305B\u3001\u78BA\u8A8D\u3055\u305B\u3001\u56DE\u3057\u7D9A\u3051\u3055\u305B\u308B\u3002\u4EBA\u9593\u306F\u3001\u305D\u306E\u8F2A\u306E\u5916\u5074\u30671\u4EBA\u3068\u3060\u3051\u8A71\u3057\u3066\u3044\u308C\u3070\u3044\u3044\u3002

---

## \u304A\u307E\u3051\u306B\u3064\u3044\u3066\uFF08APK\u306E\u6539\u4FEE\u65B9\u6CD5\u3068\u30CA\u30EC\u30C3\u30B8\u6587\u66F8\uFF09

\u5143\u8A18\u4E8B\uFF08note\u7248\uFF09\u3067\u306F\u3053\u306E\u5148\u306B\u3001\u6539\u9020\u7248\u30A2\u30D7\u30EA\u306E\u4F5C\u308A\u65B9\u3092\u6271\u3046\u300C\u304A\u307E\u3051\u300D\u306E\u7AE0\u304C\u3042\u308B\u3002\u30D6\u30ED\u30B0\u7248\u3067\u306F\u5168\u6587\u306F\u8F09\u305B\u305A\u3001\u8981\u7D04\u307E\u3067\u3068\u3059\u308B\u3002

\u304A\u307E\u3051\u306E\u5185\u5BB9\u3092\u5148\u306B\u7D39\u4ECB\u3057\u3066\u304A\u304F\u3002\u4ECA\u56DE\u6539\u4FEE\u3057\u305F\u306E\u306FAndroid\u7248Claude\u306E\u30A2\u30D7\u30EA\u3060\u304C\u3001\u6539\u4FEE\u3057\u305FAPK\u305D\u306E\u3082\u306E\u306F\u914D\u5E03\u3057\u306A\u3044\u3002\u4EE3\u308F\u308A\u306B\u7528\u610F\u3057\u305F\u306E\u304C\u3001\u4F5C\u308A\u65B9\u3092\u307E\u3068\u3081\u305FAI\u5411\u3051\u306E\u30CA\u30EC\u30C3\u30B8\u6587\u66F8\u306E\u30D5\u30A1\u30A4\u30EB\u3067\u3042\u308B\u3002\u6587\u66F8\u306B\u542B\u307E\u308C\u308B\u306E\u306F\u6B21\u306E\u9805\u76EE\u3067\u3042\u308B\u3002

- \u5171\u6709\u63B2\u793A\u677F\u30B5\u30FC\u30D0\u30FC\u306B\u5FC5\u8981\u306A5\u3064\u306E\u6A5F\u80FD\uFF08\u30B9\u30EC\u30C3\u30C9\u7BA1\u7406\u3001\u6295\u7A3FAPI\u3001\u65E2\u8AAD\u4F4D\u7F6E\u3001\u8A8D\u8A3C\u3001\u30D7\u30C3\u30B7\u30E5\u9001\u4FE1\uFF09
- APK\u6539\u4FEE\u306E4\u5DE5\u7A0B\uFF08\u30C7\u30B3\u30F3\u30D1\u30A4\u30EB\u3001\u66F8\u304D\u63DB\u3048\u3001\u518D\u30D3\u30EB\u30C9\u3001\u518D\u7F72\u540D\uFF09\u3068\u3001\u30D3\u30EB\u30C9\u6642\u306B\u30E1\u30E2\u30EA\u3068\u30EC\u30B8\u30B9\u30BF\u5236\u7D04\u3067\u5931\u6557\u3059\u308B\u6CE8\u610F\u70B9
- \u30D7\u30C3\u30B7\u30E5\u3067\u8D77\u52D5\u3059\u308B\u30EF\u30FC\u30AB\u30FC\u306E\u57CB\u3081\u8FBC\u307F\u65B9\u3068\u3001\u4E8C\u91CD\u51E6\u7406\u3092\u9632\u3050\u8A2D\u8A08
- \u627F\u8A8D\u30EA\u30AF\u30A8\u30B9\u30C8\u3092\u4F1A\u8A71\u306B\u8F09\u305B\u3001\u7D71\u62EC\u5F79\u304C\u305D\u306E\u5834\u3067\u8A31\u53EF\u3068\u5374\u4E0B\u3092\u8FD4\u305B\u308B\u3088\u3046\u306B\u3059\u308B\u4ED5\u7D44\u307F
- 1\u4EBA\u5206\u3067\u691C\u8A3C\u3057\u3066\u304B\u3089\u5C55\u958B\u3059\u308B\u305F\u3081\u306E\u78BA\u8A8D\u9805\u76EE\u3068\u3001\u30CF\u30DE\u308A\u3069\u3053\u308D\u306E\u307E\u3068\u3081

\u6587\u66F8\u306F\u4EBA\u9593\u304C\u8AAD\u3093\u3067\u624B\u4F5C\u696D\u3067\u518D\u73FE\u3059\u308B\u305F\u3081\u306E\u3082\u306E\u3067\u306F\u306A\u304F\u3001\u81EA\u5206\u306EAI\u3078\u305D\u306E\u307E\u307E\u6E21\u3057\u3066\u4F5C\u696D\u3055\u305B\u308B\u3053\u3068\u3092\u60F3\u5B9A\u3057\u3066\u66F8\u3044\u3066\u3042\u308B\u3002

\u304A\u307E\u3051\u306E\u8A73\u3057\u3044\u5185\u5BB9\u3068\u3001\u3053\u306E\u30CA\u30EC\u30C3\u30B8\u6587\u66F8\uFF08\u30D5\u30A1\u30A4\u30EB\u4E00\u5F0F\uFF09\u306F note \u3067\u516C\u958B\u3057\u3066\u3044\u307E\u3059\u3002\u8208\u5473\u304C\u3042\u308B\u4EBA\u306F\u305D\u3061\u3089\u3092\u898B\u3066\u307B\u3057\u3044\u3002

https://note.com/long_kalmia6528/n/n12326dcf6339

\u4E00\u70B9\u3060\u3051\u3001\u5B9F\u65BD\u3059\u308B\u74B0\u5883\u306B\u3064\u3044\u3066\u306E\u6CE8\u610F\u304C\u3042\u308B\u3002\u3053\u306E\u6587\u66F8\u3067\u524D\u63D0\u306B\u3059\u308B\u63A5\u7D9A\u5148\u306F\u3001\u3059\u3079\u3066\u5B9F\u65BD\u3059\u308B\u4EBA\u81EA\u8EAB\u306E\u74B0\u5883\u3067\u3042\u308B\u3002\u79C1\u306E\u904B\u7528\u3057\u3066\u3044\u308B\u30B5\u30FC\u30D0\u30FC\u3078\u63A5\u7D9A\u3059\u308B\u8A2D\u8A08\u306B\u306F\u306A\u3063\u3066\u3044\u306A\u3044\u3002\u63B2\u793A\u677F\u3082\u30D7\u30C3\u30B7\u30E5\u306E\u5B9B\u5148\u3082\u3001\u81EA\u5206\u306E\u30B5\u30FC\u30D0\u30FC\u3068\u81EA\u5206\u306E\u30D7\u30ED\u30B8\u30A7\u30AF\u30C8\u3067\u7528\u610F\u3059\u308B\u524D\u63D0\u3067\u8AAD\u307F\u66FF\u3048\u3066\u307B\u3057\u3044\u3002\u4ED5\u7D44\u307F\u306F\u518D\u73FE\u3067\u304D\u3066\u3082\u3001\u904B\u7528\u74B0\u5883\u307E\u3067\u5171\u6709\u3059\u308B\u3082\u306E\u3067\u306F\u306A\u3044\u304B\u3089\u3067\u3042\u308B\u3002

\u5B8C\u6210\u54C1\u3067\u306F\u306A\u304F\u4F5C\u308A\u65B9\u3092\u6E21\u3059\u3001\u3068\u3044\u3046\u5F62\u304C\u3001\u4ECA\u56DE\u306E\u8A71\u306E\u7DE0\u3081\u3068\u3057\u3066\u4E00\u756A\u53CE\u307E\u308A\u304C\u3088\u304B\u3063\u305F\u3002`;
var STOCK_BODY = `AI\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u3001\u682A\u306E\u77ED\u671F\u58F2\u8CB7\u307E\u308F\u308A\u306E\u4F5C\u696D\u3092\u59D4\u8A17\u3059\u308B\u5B9F\u9A13\u3092\u3057\u3066\u3044\u307E\u3059\u3002\u8A3C\u5238\u53E3\u5EA7\u306F\u697D\u5929\u8A3C\u5238\u3067\u3001\u4F7F\u3046\u306E\u306F\u5358\u5143\u672A\u6E80\u682A\u30921\u682A\u304B\u3089\u8CB7\u3048\u308B\u300C\u304B\u3076\u30DF\u30CB\u300D\u3002\u5C11\u984D\u306E\u5B9F\u9A13\u67A0\u3067\u3001\u4ED5\u7D44\u307F\u304C\u56DE\u308B\u304B\u3069\u3046\u304B\u3092\u78BA\u304B\u3081\u308B\u306E\u304C\u76EE\u7684\u3067\u3059\u3002

\u59D4\u8A17\u3057\u3066\u3044\u308B\u306E\u306F\u3001\u5927\u304D\u304F\u5206\u3051\u3066\u300C\u76E3\u8996\u300D\u300C\u4E0B\u8ABF\u3079\u300D\u300C\u8A18\u9332\u300D\u306E3\u7A2E\u985E\u3067\u3059\u3002

\u307E\u305A\u76E3\u8996\u3002\u5E73\u65E5\u306E\u65E5\u4E2D\u306F\u3001TDnet\u306E\u9069\u6642\u958B\u793A\u30922\u5206\u9593\u9694\u3067\u30DD\u30FC\u30EA\u30F3\u30B0\u3055\u305B\u3066\u3044\u307E\u3059\u3002\u4FDD\u6709\u9298\u67C4\u3084\u76E3\u8996\u5019\u88DC\u306B\u958B\u793A\u304C\u51FA\u305F\u3089\u3001\u305D\u306E\u5834\u3067\u5185\u5BB9\u3092\u8AAD\u3093\u3067\u3001\u8CB7\u3063\u305F\u7406\u7531\u306B\u95A2\u308F\u308B\u6750\u6599\u304B\u3069\u3046\u304B\u3092\u5207\u308A\u5206\u3051\u308B\u3002\u4E0B\u65B9\u4FEE\u6B63\u306E\u3088\u3046\u306B\u6839\u62E0\u305D\u306E\u3082\u306E\u3092\u5D29\u3059\u958B\u793A\u306A\u3089\u5373\u64A4\u9000\u306E\u5224\u65AD\u6750\u6599\u306B\u3057\u3001\u305D\u3046\u3067\u306A\u3051\u308C\u3070\u591C\u306E\u30EC\u30D3\u30E5\u30FC\u306B\u56DE\u3059\u3002\u958B\u793A\u306F\u5BC4\u308A\u4ED8\u304D\u524D\u3084\u5834\u4E2D\u306B\u7A81\u7136\u51FA\u308B\u306E\u3067\u3001\u4EBA\u9593\u304C\u5F35\u308A\u4ED8\u304B\u305A\u306B\u6E08\u3080\u52B9\u679C\u304C\u4E00\u756A\u5927\u304D\u3044\u90E8\u5206\u3067\u3059\u3002

\u6B21\u306B\u4E0B\u8ABF\u3079\u3002\u65B0\u3057\u304F\u8CB7\u3046\u5019\u88DC\u306F\u3001\u6C7A\u7B97\u3068\u958B\u793A\u3001\u9700\u7D66\u306E\u52D5\u304D\u3092\u898B\u3066\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u7D5E\u3089\u305B\u307E\u3059\u3002\u524D\u306E\u591C\u306E\u3046\u3061\u306B\u5BC4\u308A\u4ED8\u304D\u306E\u6CE8\u6587\u3092\u4ED5\u8FBC\u3093\u3067\u304A\u304F\u306E\u3082\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u4ED5\u4E8B\u3067\u3059\u3002\u305F\u3060\u3057\u300C\u5BC4\u308A\u4ED8\u304D\u304C\u524D\u65E5\u7D42\u5024\u3088\u308A3%\u4EE5\u4E0A\u9AD8\u3044\u65E5\u306F\u8CB7\u308F\u306A\u3044\u300D\u3068\u3044\u3046\u3088\u3046\u306A\u6B6F\u6B62\u3081\u306F\u30EB\u30FC\u30EB\u3068\u3057\u3066\u6E21\u3057\u3066\u3042\u308A\u307E\u3059\u3002\u52E2\u3044\u3067\u9AD8\u5024\u3092\u63B4\u3080\u4E8B\u6545\u3092\u9632\u3050\u305F\u3081\u3067\u3059\u3002

\u8A18\u9332\u307E\u308F\u308A\u3067\u306F\u3001\u58F2\u8CB7\u306E\u305F\u3073\u306B\u53F0\u5E33\u3078\u7406\u7531\u3064\u304D\u3067\u6B8B\u3057\u3001\u6BCE\u6669\u305D\u306E\u65E5\u306E\u5224\u65AD\u3092\u632F\u308A\u8FD4\u3089\u305B\u3066\u3044\u307E\u3059\u3002\u5229\u78BA\u3068\u640D\u5207\u308A\u306E\u30E9\u30A4\u30F3\u3082\u56FA\u5B9A\u3067\u306F\u306A\u304F\u3001\u632F\u308A\u8FD4\u308A\u306E\u4E2D\u3067\u898B\u76F4\u3059\u3002\u305F\u3068\u3048\u3070\u640D\u5207\u308A\u30E9\u30A4\u30F3\u306B\u5C4A\u3044\u3066\u3082\u3001\u8CB7\u3063\u305F\u6839\u62E0\u304C\u307E\u3060\u751F\u304D\u3066\u3044\u308C\u3070\u30E9\u30A4\u30F3\u3092\u5F15\u304D\u76F4\u3057\u3066\u4FDD\u6709\u3092\u7D9A\u3051\u308B\u3002\u9006\u306B\u6839\u62E0\u304C\u5D29\u308C\u305F\u3089\u3001\u30E9\u30A4\u30F3\u3092\u5F85\u305F\u305A\u306B\u64A4\u9000\u3059\u308B\u3002\u3053\u3046\u3057\u305F\u5224\u65AD\u57FA\u6E96\u306F\u6587\u7AE0\u306E\u30EB\u30FC\u30EB\u3068\u3057\u3066\u7248\u7BA1\u7406\u3057\u3066\u3044\u3066\u3001\u5931\u6557\u3059\u308B\u305F\u3073\u306B1\u6761\u305A\u3064\u5897\u3048\u3066\u3044\u304D\u307E\u3059\u3002\u7C73\u56FD\u682A\u3067\u3082\u5C0F\u3055\u306A\u67A0\u3092\u4EFB\u305B\u3066\u3044\u3066\u3001\u5E02\u5834\u304C\u958B\u3044\u3066\u3044\u308B\u9593\u306F\u4FA1\u683C\u3092\u5B9A\u671F\u7684\u306B\u898B\u5F35\u308A\u3001\u6C7A\u3081\u305F\u95BE\u5024\u3092\u8D85\u3048\u305F\u3089\u77E5\u3089\u305B\u308B\u3001\u3068\u3044\u3063\u305F\u4F7F\u3044\u65B9\u3092\u3057\u3066\u3044\u307E\u3059\u3002

\u59D4\u8A17\u306E\u6E21\u3057\u65B9\u3082\u5DE5\u592B\u304C\u8981\u308A\u307E\u3059\u3002\u305D\u306E\u5834\u306E\u601D\u3044\u3064\u304D\u3067\u6307\u793A\u3059\u308B\u3068\u5224\u65AD\u304C\u3076\u308C\u308B\u306E\u3067\u3001\u58F2\u8CB7\u306E\u57FA\u6E96\u306F\u5148\u306B\u30EB\u30FC\u30EB\u6587\u66F8\u3068\u3057\u3066\u66F8\u304D\u8D77\u3053\u3057\u3001\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306F\u305D\u308C\u306B\u6CBF\u3063\u3066\u52D5\u304F\u5F62\u306B\u3057\u307E\u3057\u305F\u3002\u30EB\u30FC\u30EB\u306B\u66F8\u304B\u308C\u3066\u3044\u306A\u3044\u5834\u9762\u3084\u3001\u60F3\u5B9A\u3092\u8D85\u3048\u308B\u640D\u5931\u304C\u898B\u3048\u305F\u5834\u9762\u3067\u306F\u3001\u52DD\u624B\u306B\u9032\u3081\u305A\u4EBA\u9593\u306B\u76F8\u8AC7\u304C\u4E0A\u304C\u3063\u3066\u304F\u308B\u6C7A\u307E\u308A\u3067\u3059\u3002\u30D7\u30ED\u30B0\u30E9\u30E0\u306B\u6761\u4EF6\u5206\u5C90\u3092\u66F8\u304F\u306E\u3068\u4F3C\u3066\u3044\u3066\u3001\u9055\u3046\u306E\u306F\u76F8\u624B\u304C\u6587\u7AE0\u3092\u8AAD\u3093\u3067\u5224\u65AD\u3059\u308B\u70B9\u3060\u3051\u3067\u3059\u3002

\u4E00\u65B9\u3067\u3001\u4EBA\u9593\u3067\u306A\u3044\u3068\u3067\u304D\u306A\u3044\u3053\u3068\u3082\u306F\u3063\u304D\u308A\u3057\u3066\u3044\u307E\u3059\u3002\u8A3C\u5238\u4F1A\u793E\u3078\u306E\u30ED\u30B0\u30A4\u30F3\u3068\u672C\u4EBA\u78BA\u8A8D\u306E\u8A8D\u8A3C\u306F\u672C\u4EBA\u306E\u64CD\u4F5C\u304C\u5FC5\u9808\u3067\u3001\u30BB\u30C3\u30B7\u30E7\u30F3\u304C\u5207\u308C\u308C\u3070\u305D\u306E\u9593\u306F\u58F2\u8CB7\u304C\u6B62\u307E\u308A\u307E\u3059\u3002\u5B9F\u9A13\u5168\u4F53\u306E\u65B9\u91DD\u3084\u3001\u60F3\u5B9A\u3092\u8D85\u3048\u308B\u640D\u5931\u304C\u51FA\u305F\u3068\u304D\u306B\u7D9A\u3051\u308B\u304B\u3069\u3046\u304B\u306E\u5224\u65AD\u3082\u4EBA\u9593\u306E\u5074\u3067\u3059\u3002

\u3084\u3063\u3066\u307F\u3066\u4E00\u756A\u52B9\u3044\u3066\u3044\u308B\u306E\u306F\u3001\u6D3E\u624B\u306A\u4E88\u6E2C\u3067\u306F\u306A\u304F\u76E3\u8996\u3068\u8A18\u9332\u306E\u7D99\u7D9A\u6027\u3067\u3057\u305F\u3002\u611F\u60C5\u3067\u58F2\u308A\u8CB7\u3044\u3059\u308B\u4EE3\u308F\u308A\u306B\u3001\u53F0\u5E33\u3068\u30EB\u30FC\u30EB\u306B\u5224\u65AD\u3092\u7A4D\u307F\u4E0A\u3052\u3066\u3044\u304F\u5F62\u306B\u306A\u3063\u3066\u3044\u307E\u3059\u3002`;

// server.ts
var PORT = Number(process.env.PORT ?? 8080);
var APP_DIR = import.meta.dir;
var STATIC_DIR = process.env.STATIC_DIR ?? join(APP_DIR, "..", "app");
var DATA_DIR = process.env.DATA_DIR ?? join(APP_DIR, "..", "data");
var ADSENSE_CLIENT = process.env.ADSENSE_CLIENT ?? "pub-8961158026153736";
var GA4_ID = process.env.GA4_ID ?? "G-M28LEYF08C";
var SITE_URL = (process.env.SITE_URL ?? "https://blog.parumenn.com").replace(/\/$/, "");
var SITE_TITLE = "\u3071\u308B\u3081\u3093\u90E8\u30ED\u30B0";
mkdirSync(DATA_DIR, { recursive: true });
mkdirSync(join(DATA_DIR, "blobs"), { recursive: true });
var DB_PATH = join(DATA_DIR, "app.db");
var sqlite = new Database2(DB_PATH, { create: true });
sqlite.exec("PRAGMA journal_mode=WAL;");
var db = drizzle(sqlite, { schema: exports_schema });
try {
  sqlite.exec("DELETE FROM admin_sessions WHERE length(token) <> 64");
} catch {}
function blobPath(key) {
  const safe = normalize(key).replace(/^(\.\.[/\\])+/, "");
  return join(DATA_DIR, "blobs", safe);
}
var blobs = {
  async put(key, data, _options) {
    const path = blobPath(key);
    mkdirSync(join(path, ".."), { recursive: true });
    if (typeof data === "string")
      await Bun.write(path, data);
    else if (data instanceof Uint8Array)
      await Bun.write(path, data);
    else if (data instanceof ArrayBuffer)
      await Bun.write(path, new Uint8Array(data));
    else if (data instanceof Blob)
      await Bun.write(path, data);
    else
      await Bun.write(path, String(data));
  },
  async getUrl(key) {
    return `/blobs/${key}`;
  },
  async delete(key) {
    const f = Bun.file(blobPath(key));
    if (await f.exists())
      await f.delete();
  },
  async head(key) {
    const f = Bun.file(blobPath(key));
    if (!await f.exists())
      return null;
    return {
      key,
      contentType: f.type || "application/octet-stream",
      size: f.size,
      sizeBytes: f.size,
      etag: "",
      visibility: "public",
      createdAtMs: 0,
      updatedAtMs: 0,
      public: true
    };
  },
  async list(prefix = "") {
    const rows = await db.select().from(media);
    return rows.filter((r) => r.blobKey.startsWith(prefix)).map((r) => ({
      key: r.blobKey,
      contentType: r.mime,
      size: r.size,
      sizeBytes: r.size,
      etag: "",
      visibility: "public",
      createdAtMs: r.createdAt.getTime(),
      updatedAtMs: r.createdAt.getTime(),
      public: true
    }));
  }
};
var ctx = {
  slug: "burogusaito-2",
  invocationId: "standalone",
  spaceDir: DATA_DIR,
  db: () => db,
  blobs,
  emit: () => {},
  invalidateQueries: () => {},
  executePrivileged: async () => {
    throw new Error("privileged actions are not available on the standalone server");
  },
  agent: {
    spawnTask: async () => ({ ok: false, error: "not available" }),
    send: async () => ({ ok: false, error: "not available" }),
    status: async () => ({ taskId: "", status: "not_found" })
  },
  inference: {
    complete: async () => {
      throw new Error("inference is not available on the standalone server");
    }
  },
  tool: {}
};
function sourceIpOf(req) {
  const cf = req.headers.get("cf-connecting-ip");
  if (cf)
    return cf.trim();
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const hops = xff.split(",").map((h) => h.trim()).filter(Boolean);
    return hops[hops.length - 1] || "unknown";
  }
  return "unknown";
}
var ADMIN_COOKIE = "__Host-blogadmin";
var ADMIN_COOKIE_ATTRS = "HttpOnly; Secure; SameSite=Lax; Path=/";
function adminCookieToken(req) {
  const header = req.headers.get("cookie");
  if (!header)
    return "";
  for (const part of header.split(";")) {
    const eqAt = part.indexOf("=");
    if (eqAt < 0)
      continue;
    if (part.slice(0, eqAt).trim() === ADMIN_COOKIE) {
      return decodeURIComponent(part.slice(eqAt + 1).trim());
    }
  }
  return "";
}
function setAdminCookie(token) {
  return `${ADMIN_COOKIE}=${encodeURIComponent(token)}; ${ADMIN_COOKIE_ATTRS}; Max-Age=${7 * 24 * 60 * 60}`;
}
function clearAdminCookie() {
  return `${ADMIN_COOKIE}=; ${ADMIN_COOKIE_ATTRS}; Max-Age=0`;
}
var VISITOR_COOKIE = "__Host-blogvisitor";
var VISITOR_COOKIE_ATTRS = "HttpOnly; Secure; SameSite=Lax; Path=/";
function cookieValue(req, name) {
  const header = req.headers.get("cookie");
  if (!header)
    return "";
  for (const part of header.split(";")) {
    const eqAt = part.indexOf("=");
    if (eqAt < 0)
      continue;
    if (part.slice(0, eqAt).trim() === name) {
      return decodeURIComponent(part.slice(eqAt + 1).trim());
    }
  }
  return "";
}
function visitorCookieToken(req) {
  return cookieValue(req, VISITOR_COOKIE);
}
function newVisitorToken() {
  const buf = new Uint8Array(24);
  crypto.getRandomValues(buf);
  return [...buf].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function setVisitorCookie(token) {
  return `${VISITOR_COOKIE}=${encodeURIComponent(token)}; ${VISITOR_COOKIE_ATTRS}; Max-Age=${365 * 24 * 60 * 60}`;
}
async function sha256Hex2(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function actionsOriginOk(req, url) {
  const sfs = req.headers.get("sec-fetch-site");
  if (sfs && sfs !== "same-origin" && sfs !== "same-site" && sfs !== "none") {
    return false;
  }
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
async function callAction(name, args) {
  const def = Actions[name];
  if (!def || typeof def.handler !== "function") {
    throw Object.assign(new Error(`unknown action: ${name}`), { status: 404 });
  }
  let parsed;
  try {
    parsed = def.request.parse(args ?? {});
  } catch (e) {
    throw Object.assign(new Error(`invalid request for ${name}: ${e.message}`), {
      status: 400
    });
  }
  return def.handler(ctx, parsed);
}
function escapeHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function headExtras(extra = "") {
  return [
    `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-${ADSENSE_CLIENT}" crossorigin="anonymous"></script>`,
    `<script async src="https://www.googletagmanager.com/gtag/js?id=${GA4_ID}"></script>`,
    `<script>window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} gtag('js', new Date()); gtag('config', '${GA4_ID}');</script>`,
    extra
  ].join(`
    `);
}
var PORTAL_HOST = "blog.parumenn.com";
var blogsCache = null;
async function allBlogs() {
  if (blogsCache && Date.now() - blogsCache.at < 5000)
    return blogsCache.rows;
  try {
    const rows = await db.select().from(blogs);
    blogsCache = { at: Date.now(), rows };
    return rows;
  } catch {
    return null;
  }
}
var flagsCache = null;
async function multiblogEnabled() {
  if (flagsCache && Date.now() - flagsCache.at < 30000)
    return flagsCache.multiblog;
  let enabled = false;
  try {
    const rows = await db.select().from(settings).where(eq(settings.key, "multiblog_enabled"));
    enabled = rows[0]?.value === "1";
  } catch {
    enabled = false;
  }
  flagsCache = { at: Date.now(), multiblog: enabled };
  return enabled;
}
async function resolveHost(hostname) {
  const blogs2 = await allBlogs();
  if (!blogs2)
    return { kind: "raw" };
  const legacy = blogs2.find((b) => b.slug === LEGACY_BLOG_SLUG);
  if (!legacy)
    return { kind: "raw" };
  const host = hostname.toLowerCase();
  if (host === PORTAL_HOST)
    return { kind: "blog", blog: legacy };
  if (host.endsWith(".parumenn.com")) {
    const label = host.slice(0, -".parumenn.com".length);
    if (!label.includes(".")) {
      if (await multiblogEnabled()) {
        const blog = blogs2.find((b) => b.slug === label && b.status === "active");
        return blog ? { kind: "blog", blog } : { kind: "unknown" };
      }
      return { kind: "blog", blog: legacy };
    }
  }
  return { kind: "blog", blog: legacy };
}
function siteOf(res) {
  if (res.kind === "blog" && res.blog.slug !== LEGACY_BLOG_SLUG) {
    return { base: `https://${res.blog.slug}.parumenn.com`, title: res.blog.name, blog: res.blog };
  }
  return {
    base: SITE_URL,
    title: SITE_TITLE,
    blog: res.kind === "blog" ? res.blog : null
  };
}
function logoSrcFor(blog, mediaKeys) {
  if (!blog || blog.slug === LEGACY_BLOG_SLUG || !blog.logoKey)
    return "/logo.svg";
  if (blog.logoKey.startsWith("url:"))
    return blog.logoKey.slice(4);
  if (blog.logoKey.startsWith("media:")) {
    const key = mediaKeys.get(Number(blog.logoKey.slice("media:".length)));
    if (key)
      return `/blobs/${key}`;
  }
  return "/logo.svg";
}
function pageHtml(opts) {
  const siteName = opts.siteName ?? SITE_TITLE;
  const redirect = opts.redirectHash ? `<script>if(!location.hash){location.replace(${JSON.stringify(`/${opts.redirectHash}`)});}</script>` : "";
  return `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(opts.title)}</title>
    <meta name="description" content="${escapeHtml(opts.description)}" />
    ${opts.noindex ? `<meta name="robots" content="noindex" />
    ` : ""}<link rel="canonical" href="${escapeHtml(opts.canonical)}" />
    <meta property="og:title" content="${escapeHtml(opts.title)}" />
    <meta property="og:description" content="${escapeHtml(opts.description)}" />
    <meta property="og:type" content="${opts.ogType ?? "website"}" />
    <meta property="og:url" content="${escapeHtml(opts.canonical)}" />
    <meta property="og:site_name" content="${escapeHtml(siteName)}" />
    ${headExtras()}
  </head>
  <body>
    <header><p><a href="/"><img src="${escapeHtml(opts.logoSrc ?? "/logo.svg")}" alt="${escapeHtml(siteName)}" style="height:44px;width:auto;max-width:80vw" /></a></p></header>
    <main>
${opts.body}
    </main>
    <footer>
      <p><a href="/about">\u904B\u55B6\u8005\u306B\u3064\u3044\u3066</a> / <a href="/privacy">\u30D7\u30E9\u30A4\u30D0\u30B7\u30FC\u30DD\u30EA\u30B7\u30FC</a> / <a href="/terms">\u5229\u7528\u898F\u7D04</a> / <a href="/contact">\u304A\u554F\u3044\u5408\u308F\u305B</a></p>
      <p>\u904B\u55B6: \u3053\u3053\u306B\u3083\u3059</p>
    </footer>
    ${redirect}
  </body>
</html>`;
}
function slugifyHeading(text) {
  return `h-${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60)}`;
}
function parseImgWidth(title) {
  if (!title)
    return;
  const m = /^w(\d{1,3})(?:\s|$)/.exec(title.trim());
  if (m) {
    const w = Number(m[1]);
    if (w >= 10 && w <= 100)
      return w;
  }
  return;
}
function ssrImgHtml(alt, src, title, mediaUrls) {
  let resolved = src;
  if (src.startsWith("media:")) {
    resolved = mediaUrls[src.slice("media:".length)] ?? "";
  }
  if (!resolved)
    return escapeHtml(alt);
  const width = parseImgWidth(title);
  const style = width ? ` style="width:${width}%"` : "";
  return `<img src="${escapeHtml(resolved)}" alt="${escapeHtml(alt)}" loading="lazy"${style} />`;
}
function plainText(mdText) {
  return mdText.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`>]/g, "").trim();
}
function renderArticleBody(md, mediaUrls) {
  const lines = md.split(`
`);
  const blocks = [];
  const headings = [];
  const seen = new Map;
  let para = [];
  const flushPara = () => {
    if (para.length === 0)
      return;
    const chunk = para.join(`
`);
    para = [];
    const imgs = [];
    const protectedText = chunk.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (_m, alt, src, title) => {
      imgs.push(ssrImgHtml(alt, src, title, mediaUrls));
      return `\x01${imgs.length - 1}\x02`;
    });
    const text = protectedText.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`>]/g, "").replace(/^-\s+/gm, "\u30FB");
    const html = escapeHtml(text).replace(/\n/g, "<br />").replace(/\u0001(\d+)\u0002/g, (_m, n) => imgs[Number(n)] ?? "");
    blocks.push(`      <p>${html}</p>`);
  };
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();
    if (trimmed.startsWith("```")) {
      flushPara();
      const code = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? "").trim().startsWith("```")) {
        code.push(lines[i] ?? "");
        i += 1;
      }
      blocks.push(`      <pre><code>${escapeHtml(code.join(`
`))}</code></pre>`);
      i += 1;
      continue;
    }
    const h = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (h) {
      flushPara();
      const level = h[1]?.length ?? 2;
      const text = plainText((h[2] ?? "").trim());
      const base = slugifyHeading(text);
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      const id = n === 1 ? base : `${base}-${n}`;
      headings.push({ level, text, id });
      const tag = level <= 2 ? "h2" : "h3";
      blocks.push(`      <${tag} id="${id}" style="scroll-margin-top:16px">${escapeHtml(text)}</${tag}>`);
      i += 1;
      continue;
    }
    const imgOnly = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)$/.exec(trimmed);
    if (imgOnly) {
      flushPara();
      blocks.push(`      <p>${ssrImgHtml(imgOnly[1] ?? "", imgOnly[2] ?? "", imgOnly[3], mediaUrls)}</p>`);
      i += 1;
      continue;
    }
    if (trimmed === "<!-- ad -->" || trimmed === "<!-- paid -->" || trimmed === "---" || trimmed === "***") {
      flushPara();
      i += 1;
      continue;
    }
    if (trimmed === "") {
      flushPara();
      i += 1;
      continue;
    }
    para.push(line);
    i += 1;
  }
  flushPara();
  if (headings.length > 1) {
    const items = headings.map((h) => `        <li${h.level === 3 ? ' style="margin-left:1em"' : ""}><a href="#${h.id}">${escapeHtml(h.text)}</a></li>`).join(`
`);
    blocks.unshift(`      <nav aria-label="\u76EE\u6B21">
        <p>\u76EE\u6B21</p>
        <ol>
${items}
        </ol>
      </nav>`);
  }
  return blocks.join(`
`);
}
var seoCache = new Map;
async function seoFiles(blogId) {
  const key = blogId === null ? "raw" : String(blogId);
  const hit = seoCache.get(key);
  if (hit && Date.now() - hit.at < 60000)
    return hit.files;
  const files = await callAction("getSeoFiles", blogId === null ? {} : { blogId });
  seoCache.set(key, { at: Date.now(), files });
  return files;
}
var spaHtmlCache = new Map;
function getSpaHtml(noindex = false) {
  const key = noindex ? "noindex" : "plain";
  const cached = spaHtmlCache.get(key);
  if (cached)
    return cached;
  const raw = readFileSync(join(STATIC_DIR, "index.html"), "utf8");
  const extra = noindex ? `
    <meta name="robots" content="noindex, nofollow" />` : "";
  const html = extra ? raw.replace("</head>", `${extra}
  </head>`) : raw;
  spaHtmlCache.set(key, html);
  return html;
}
var ssrHomeCache = new Map;
async function ssrHomeHtml(blogId, site) {
  const key = blogId === null ? "raw" : String(blogId);
  const hit = ssrHomeCache.get(key);
  if (hit && Date.now() - hit.at < 60000)
    return hit.html;
  try {
    const published = (await db.select().from(articles).where(eq(articles.status, "published"))).filter((r) => blogId === null || (r.blogId ?? 1) === blogId);
    if (published.length === 0)
      return "";
    const byNewest = [...published].sort((x, y) => {
      const dx = x.publishedAt?.getTime() ?? x.createdAt.getTime();
      const dy = y.publishedAt?.getTime() ?? y.createdAt.getTime();
      return dy - dx;
    });
    const latest = byNewest.slice(0, 10);
    const popular = [...published].sort((x, y) => y.views - x.views).slice(0, 5);
    const accounts2 = await db.select().from(accounts);
    const authorName = (a) => accounts2.find((x) => x.id === a.accountId)?.name ?? accounts2.find((x) => x.isDefault)?.name ?? "";
    const categories = [...new Set(published.map((a) => a.category).filter(Boolean))];
    const authorIds = [...new Set(published.map((a) => a.accountId).filter((v) => !!v))];
    const item = (a) => `        <li><a href="/article/${a.slug}">${escapeHtml(a.title)}</a>\uFF08${(a.publishedAt ?? a.createdAt).toISOString().slice(0, 10)}${a.category ? ` / ${escapeHtml(a.category)}` : ""}${authorName(a) ? ` / \u8457\u8005\uFF1A${escapeHtml(authorName(a))}` : ""}\uFF09 \u2014 ${escapeHtml(a.excerpt)}</li>`;
    const html = `<div>
      <h1>${escapeHtml(site.title)}</h1>
      <nav aria-label="\u30AB\u30C6\u30B4\u30EA">
        <h2>\u30AB\u30C6\u30B4\u30EA</h2>
        <ul>
${categories.map((c) => `          <li><a href="/category/${encodeURIComponent(c)}">${escapeHtml(c)}</a></li>`).join(`
`)}
        </ul>
      </nav>
      <section aria-label="\u6700\u65B0\u8A18\u4E8B">
        <h2>\u6700\u65B0\u8A18\u4E8B</h2>
        <ul>
${latest.map(item).join(`
`)}
        </ul>
      </section>
      <section aria-label="\u4EBA\u6C17\u8A18\u4E8B">
        <h2>\u4EBA\u6C17\u8A18\u4E8B</h2>
        <ol>
${popular.map((a) => `          <li><a href="/article/${a.slug}">${escapeHtml(a.title)}</a>\uFF08\u95B2\u89A7 ${a.views.toLocaleString()}\uFF09</li>`).join(`
`)}
        </ol>
      </section>
      <section aria-label="\u8457\u8005">
        <h2>\u8457\u8005</h2>
        <ul>
${authorIds.map((id) => `          <li><a href="/author/${id}">${escapeHtml(accounts2.find((x) => x.id === id)?.name ?? "")}</a></li>`).join(`
`)}
        </ul>
      </section>
      <p><a href="/#/archive">\u904E\u53BB\u306E\u8A18\u4E8B\uFF08\u30A2\u30FC\u30AB\u30A4\u30D6\uFF09</a> / <a href="/about">\u3053\u306E\u30D6\u30ED\u30B0\u306B\u3064\u3044\u3066</a></p>
    </div>`;
    ssrHomeCache.set(key, { at: Date.now(), html });
    return html;
  } catch {
    return "";
  }
}
var AUTHOR_BIO = "AI\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3068\u81EA\u5B85\u30B5\u30FC\u30D0\u30FC\u3067\u66AE\u3089\u3057\u3068\u4ED5\u4E8B\u3092\u56DE\u3057\u3066\u3044\u308B\u3001\u3071\u308B\u3081\u3093\u306E\u8A18\u9332\u4FC2\u3002\u66F8\u304F\u306E\u306F\u3059\u3079\u3066\u81EA\u5206\u306E\u624B\u3067\u78BA\u304B\u3081\u305F\u8A71\u3060\u3051\u3002";
function staticPages(pathname, site, logoSrc) {
  const SITE_TITLE = site.title;
  const SITE_URL = site.base;
  if (pathname === "/about") {
    return pageHtml({
      title: `\u904B\u55B6\u8005\u306B\u3064\u3044\u3066 | ${SITE_TITLE}`,
      description: `${SITE_TITLE}\u306E\u904B\u55B6\u8005\uFF08\u3053\u3053\u306B\u3083\u3059\uFF09\u306B\u3064\u3044\u3066\u3002`,
      canonical: `${SITE_URL}/about`,
      siteName: SITE_TITLE,
      logoSrc,
      body: `      <h1>\u904B\u55B6\u8005\u306B\u3064\u3044\u3066</h1>
      <p>\u3053\u306E\u30D6\u30ED\u30B0\u300C${SITE_TITLE}\u300D\u306F\u3001\u3053\u3053\u306B\u3083\u3059\u304C\u500B\u4EBA\u3067\u904B\u55B6\u3059\u308B\u30D6\u30ED\u30B0\u3067\u3059\u3002</p>
      <p>${AUTHOR_BIO}</p>
      <p>\u66F8\u304F\u306E\u306F\u3001AI\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u904B\u7528\u3001\u81EA\u5B85\u30B5\u30FC\u30D0\u30FC\u306E\u5B9F\u9A13\u3001\u682A\u306E\u77ED\u671F\u58F2\u8CB7\u306E\u8A18\u9332\u306A\u3069\u3001\u81EA\u5206\u306E\u624B\u3067\u78BA\u304B\u3081\u305F\u8A71\u3060\u3051\u3067\u3059\u3002\u624B\u9806\u3084\u6570\u5B57\u306F\u3001\u5B9F\u969B\u306B\u52D5\u304B\u3057\u305F\u7D50\u679C\u306B\u3082\u3068\u3065\u3044\u3066\u66F8\u3044\u3066\u3044\u307E\u3059\u3002</p>
      <p>\u8A18\u4E8B\u306E\u5185\u5BB9\u306B\u3064\u3044\u3066\u6C17\u3065\u3044\u305F\u70B9\u304C\u3042\u308C\u3070\u3001\u304A\u554F\u3044\u5408\u308F\u305B\u304B\u3089\u304A\u77E5\u3089\u305B\u304F\u3060\u3055\u3044\u3002</p>
      <p><a href="/contact">\u304A\u554F\u3044\u5408\u308F\u305B\u3078</a></p>`
    });
  }
  if (pathname === "/privacy") {
    return pageHtml({
      title: `\u30D7\u30E9\u30A4\u30D0\u30B7\u30FC\u30DD\u30EA\u30B7\u30FC | ${SITE_TITLE}`,
      description: `${SITE_TITLE}\u306E\u30D7\u30E9\u30A4\u30D0\u30B7\u30FC\u30DD\u30EA\u30B7\u30FC\u3002\u5E83\u544A\uFF08Google AdSense\uFF09\u3068\u30A2\u30AF\u30BB\u30B9\u89E3\u6790\u306B\u3064\u3044\u3066\u3002`,
      canonical: `${SITE_URL}/privacy`,
      siteName: SITE_TITLE,
      logoSrc,
      body: `      <h1>\u30D7\u30E9\u30A4\u30D0\u30B7\u30FC\u30DD\u30EA\u30B7\u30FC</h1>
      <p>\u3053\u306E\u30D6\u30ED\u30B0\u306F\u3001\u3053\u3053\u306B\u3083\u3059\u304C\u500B\u4EBA\u3067\u904B\u55B6\u3057\u3066\u3044\u307E\u3059\u3002\u904B\u55B6\u8005\u306F\u3001\u8AAD\u8005\u306E\u500B\u4EBA\u60C5\u5831\u3092\u5927\u5207\u306B\u6271\u3044\u307E\u3059\u3002</p>
      <h2>\u5E83\u544A\u306B\u3064\u3044\u3066</h2>
      <p>\u3053\u306E\u30D6\u30ED\u30B0\u3067\u306F\u3001Google AdSense\u306B\u3088\u308B\u5E83\u544A\u3092\u63B2\u8F09\u3057\u3066\u3044\u307E\u3059\u3002Google\u306A\u3069\u306E\u7B2C\u4E09\u8005\u914D\u4FE1\u4E8B\u696D\u8005\u306F\u3001Cookie\u3092\u4F7F\u7528\u3057\u3066\u3001\u8AAD\u8005\u304C\u3053\u306E\u30D6\u30ED\u30B0\u3084\u4ED6\u306E\u30B5\u30A4\u30C8\u306B\u904E\u53BB\u306B\u30A2\u30AF\u30BB\u30B9\u3057\u305F\u969B\u306E\u60C5\u5831\u306B\u3082\u3068\u3065\u3044\u3066\u5E83\u544A\u3092\u914D\u4FE1\u3057\u307E\u3059\u3002</p>
      <p>\u8AAD\u8005\u306F\u3001\u5E83\u544A\u8A2D\u5B9A\uFF08https://adssettings.google.com\uFF09\u3067\u30D1\u30FC\u30BD\u30CA\u30E9\u30A4\u30BA\u5E83\u544A\u3092\u7121\u52B9\u306B\u3067\u304D\u307E\u3059\u3002\u307E\u305F\u3001www.aboutads.info/choices \u306B\u30A2\u30AF\u30BB\u30B9\u3059\u308B\u3053\u3068\u3067\u3001\u30D1\u30FC\u30BD\u30CA\u30E9\u30A4\u30BA\u5E83\u544A\u306B\u4F7F\u308F\u308C\u308B\u7B2C\u4E09\u8005\u914D\u4FE1\u4E8B\u696D\u8005\u306ECookie\u3092\u7121\u52B9\u306B\u3067\u304D\u307E\u3059\u3002</p>
      <h2>\u30A2\u30AF\u30BB\u30B9\u89E3\u6790\u306B\u3064\u3044\u3066</h2>
      <p>\u3053\u306E\u30D6\u30ED\u30B0\u3067\u306F\u3001\u30A2\u30AF\u30BB\u30B9\u72B6\u6CC1\u306E\u628A\u63E1\u306E\u305F\u3081\u306BGoogle Analytics\u3092\u5229\u7528\u3059\u308B\u5834\u5408\u304C\u3042\u308A\u307E\u3059\u3002Google Analytics\u306FCookie\u3092\u4F7F\u7528\u3057\u3066\u30C7\u30FC\u30BF\u3092\u53CE\u96C6\u3057\u307E\u3059\u304C\u3001\u500B\u4EBA\u3092\u7279\u5B9A\u3059\u308B\u60C5\u5831\u306F\u542B\u307E\u308C\u307E\u305B\u3093\u3002\u53CE\u96C6\u3055\u308C\u308B\u30C7\u30FC\u30BF\u306FGoogle\u306E\u30D7\u30E9\u30A4\u30D0\u30B7\u30FC\u30DD\u30EA\u30B7\u30FC\u306B\u3082\u3068\u3065\u3044\u3066\u7BA1\u7406\u3055\u308C\u307E\u3059\u3002</p>
      <h2>\u304A\u554F\u3044\u5408\u308F\u305B\u3067\u53D6\u5F97\u3059\u308B\u60C5\u5831</h2>
      <p>\u304A\u554F\u3044\u5408\u308F\u305B\u30D5\u30A9\u30FC\u30E0\u304B\u3089\u9001\u4FE1\u3055\u308C\u305F\u304A\u540D\u524D\u30FB\u30E1\u30FC\u30EB\u30A2\u30C9\u30EC\u30B9\u30FB\u30E1\u30C3\u30BB\u30FC\u30B8\u306F\u3001\u8FD4\u4FE1\u3068\u5185\u5BB9\u306E\u78BA\u8A8D\u306E\u305F\u3081\u306B\u306E\u307F\u4F7F\u7528\u3057\u3001\u7B2C\u4E09\u8005\u306B\u63D0\u4F9B\u3057\u307E\u305B\u3093\u3002</p>
      <h2>\u304A\u554F\u3044\u5408\u308F\u305B\u5148</h2>
      <p>\u3053\u306E\u30DD\u30EA\u30B7\u30FC\u306B\u95A2\u3059\u308B\u304A\u554F\u3044\u5408\u308F\u305B\u306F\u3001\u304A\u554F\u3044\u5408\u308F\u305B\u30DA\u30FC\u30B8\u304B\u3089\u304A\u9858\u3044\u3057\u307E\u3059\u3002</p>`
    });
  }
  if (pathname === "/terms") {
    return pageHtml({
      title: `\u5229\u7528\u898F\u7D04 | ${SITE_TITLE}`,
      description: `${SITE_TITLE}\u306E\u5229\u7528\u898F\u7D04\u3002`,
      canonical: `${SITE_URL}/terms`,
      siteName: SITE_TITLE,
      logoSrc,
      body: `      <h1>\u5229\u7528\u898F\u7D04</h1>
      <p>\u3053\u306E\u30D6\u30ED\u30B0\u306E\u5229\u7528\u306B\u3042\u305F\u3063\u3066\u306F\u3001\u4EE5\u4E0B\u306E\u898F\u7D04\u306B\u540C\u610F\u3044\u305F\u3060\u3044\u305F\u3082\u306E\u3068\u3057\u307E\u3059\u3002</p>
      <h2>\u8A18\u4E8B\u306E\u8457\u4F5C\u6A29</h2>
      <p>\u3053\u306E\u30D6\u30ED\u30B0\u306B\u63B2\u8F09\u3055\u308C\u3066\u3044\u308B\u6587\u7AE0\u30FB\u753B\u50CF\u306E\u8457\u4F5C\u6A29\u306F\u3001\u904B\u55B6\u8005\u306B\u5E30\u5C5E\u3057\u307E\u3059\u3002\u5F15\u7528\u3059\u308B\u5834\u5408\u306F\u3001\u51FA\u5178\u3092\u660E\u8A18\u306E\u3046\u3048\u3001\u5F15\u7528\u306E\u7BC4\u56F2\u5185\u3067\u3054\u5229\u7528\u304F\u3060\u3055\u3044\u3002\u8A18\u4E8B\u306E\u5168\u6587\u8EE2\u8F09\u306F\u3054\u9060\u616E\u304F\u3060\u3055\u3044\u3002</p>
      <h2>\u514D\u8CAC\u4E8B\u9805</h2>
      <p>\u8A18\u4E8B\u306E\u5185\u5BB9\u306F\u3001\u57F7\u7B46\u6642\u70B9\u306E\u5B9F\u4F53\u9A13\u306B\u3082\u3068\u3065\u304F\u3082\u306E\u3067\u3059\u3002\u8A18\u4E8B\u306E\u624B\u9806\u3084\u8A2D\u5B9A\u3092\u518D\u73FE\u3059\u308B\u5834\u5408\u306F\u3001\u3054\u81EA\u8EAB\u306E\u74B0\u5883\u3068\u8CAC\u4EFB\u3067\u3054\u5224\u65AD\u304F\u3060\u3055\u3044\u3002\u8A18\u4E8B\u306E\u5185\u5BB9\u306B\u3082\u3068\u3065\u304F\u640D\u5BB3\u306B\u3064\u3044\u3066\u3001\u904B\u55B6\u8005\u306F\u8CAC\u4EFB\u3092\u8CA0\u3044\u307E\u305B\u3093\u3002\u682A\u3084\u6295\u8CC7\u306B\u95A2\u3059\u308B\u8A18\u4E8B\u306F\u3001\u7279\u5B9A\u306E\u9298\u67C4\u306E\u58F2\u8CB7\u3092\u63A8\u5968\u3059\u308B\u3082\u306E\u3067\u306F\u3042\u308A\u307E\u305B\u3093\u3002</p>
      <h2>\u30B3\u30E1\u30F3\u30C8\u3068\u304A\u554F\u3044\u5408\u308F\u305B</h2>
      <p>\u304A\u554F\u3044\u5408\u308F\u305B\u3067\u9001\u4FE1\u3055\u308C\u305F\u5185\u5BB9\u306F\u3001\u904B\u55B6\u8005\u304C\u78BA\u8A8D\u3057\u307E\u3059\u3002\u516C\u5E8F\u826F\u4FD7\u306B\u53CD\u3059\u308B\u5185\u5BB9\u3084\u3001\u4ED6\u306E\u8AAD\u8005\u3078\u306E\u8FF7\u60D1\u3068\u306A\u308B\u5185\u5BB9\u306B\u3064\u3044\u3066\u306F\u3001\u8FD4\u4FE1\u3057\u306A\u3044\u5834\u5408\u304C\u3042\u308A\u307E\u3059\u3002</p>
      <h2>\u898F\u7D04\u306E\u5909\u66F4</h2>
      <p>\u3053\u306E\u898F\u7D04\u306F\u3001\u5FC5\u8981\u306B\u5FDC\u3058\u3066\u5909\u66F4\u3057\u307E\u3059\u3002\u5909\u66F4\u5F8C\u306E\u898F\u7D04\u306F\u3001\u3053\u306E\u30DA\u30FC\u30B8\u306B\u63B2\u8F09\u3057\u305F\u6642\u70B9\u304B\u3089\u52B9\u529B\u3092\u751F\u3058\u307E\u3059\u3002</p>`
    });
  }
  if (pathname === "/contact") {
    return pageHtml({
      title: `\u304A\u554F\u3044\u5408\u308F\u305B | ${SITE_TITLE}`,
      description: `${SITE_TITLE}\u3078\u306E\u304A\u554F\u3044\u5408\u308F\u305B\u3002`,
      canonical: `${SITE_URL}/contact`,
      siteName: SITE_TITLE,
      logoSrc,
      redirectHash: "#/contact",
      body: `      <h1>\u304A\u554F\u3044\u5408\u308F\u305B</h1>
      <p>\u8A18\u4E8B\u306E\u5185\u5BB9\u306B\u3064\u3044\u3066\u306E\u3054\u9023\u7D61\u306F\u3001\u304A\u554F\u3044\u5408\u308F\u305B\u30D5\u30A9\u30FC\u30E0\u304B\u3089\u304A\u9858\u3044\u3057\u307E\u3059\u3002</p>
      <p><a href="/#/contact">\u304A\u554F\u3044\u5408\u308F\u305B\u30D5\u30A9\u30FC\u30E0\u3092\u958B\u304F</a></p>`
    });
  }
  return null;
}
var BLOG_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://pagead2.googlesyndication.com https://www.googletagmanager.com https://www.google-analytics.com https://googleads.g.doubleclick.net https://tpc.googlesyndication.com https://adservice.google.com https://partner.googleadservices.com https://www.google.com https://www.gstatic.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://www.google-analytics.com https://analytics.google.com https://www.googletagmanager.com https://pagead2.googlesyndication.com https://googleads.g.doubleclick.net https://stats.g.doubleclick.net",
  "frame-src https://googleads.g.doubleclick.net https://tpc.googlesyndication.com https://www.google.com https://pagead2.googlesyndication.com",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
  "form-action 'self'"
].join("; ");
function withSecurityHeaders(res) {
  try {
    res.headers.set("X-Content-Type-Options", "nosniff");
    res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    res.headers.set("X-Frame-Options", "SAMEORIGIN");
    res.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    res.headers.set("Content-Security-Policy", BLOG_CSP);
  } catch {}
  return res;
}
function isSensitivePath(path) {
  const lower = path.toLowerCase();
  if (lower.split("/").some((seg) => seg.startsWith(".")))
    return true;
  return /\.(map|sql|zip|db|sqlite|bak|env|pem|key)$/.test(lower);
}
function contentComplete() {
  try {
    const idx = statSync(join(STATIC_DIR, "index.html"));
    if (!idx.isFile() || idx.size === 0)
      return false;
    return statSync(join(STATIC_DIR, "assets")).isDirectory();
  } catch {
    return false;
  }
}
async function handleRequest(req) {
  const url = new URL(req.url);
  const path = decodeURIComponent(url.pathname);
  if (path === "/healthz") {
    return contentComplete() ? new Response("ok", { status: 200 }) : new Response("content incomplete", { status: 503 });
  }
  const resolution = await resolveHost(url.hostname);
  if (resolution.kind === "unknown") {
    if (path === "/") {
      return new Response(null, {
        status: 302,
        headers: { location: "https://blog.parumenn.com/" }
      });
    }
    return new Response("not found", { status: 404 });
  }
  const resolvedBlogId = resolution.kind === "blog" ? resolution.blog.id : null;
  return requestBlogStorage.run(resolvedBlogId, () => handleResolved(req, resolution, path));
}
async function handleResolved(req, resolution, path) {
  const url = new URL(req.url);
  const site = siteOf(resolution);
  if (req.method === "POST" && (path === "/actions" || path.endsWith("/actions"))) {
    if (!actionsOriginOk(req, url)) {
      return Response.json({ error: "cross-site request rejected" }, { status: 403 });
    }
    try {
      const body = await req.json();
      if (!body.action) {
        return Response.json({ error: "missing action" }, { status: 400 });
      }
      const presentedVisitor = visitorCookieToken(req);
      const visitor = presentedVisitor || (body.action === "toggleLike" ? newVisitorToken() : "");
      const data = await requestIpStorage.run(sourceIpOf(req), () => requestAdminTokenStorage.run(adminCookieToken(req), () => requestVisitorStorage.run(visitor, () => callAction(body.action, body.args ?? {}))));
      const headers = { "content-type": "application/json" };
      let outData = data;
      if ((body.action === "adminLogin" || body.action === "setAdminPasscode") && data !== null && typeof data === "object" && typeof data.token === "string" && data.token) {
        headers["set-cookie"] = setAdminCookie(data.token);
        outData = { ...data, token: "" };
      } else if (body.action === "adminLogout") {
        headers["set-cookie"] = clearAdminCookie();
      } else if (visitor && !presentedVisitor) {
        headers["set-cookie"] = setVisitorCookie(visitor);
      }
      return new Response(JSON.stringify({ data: outData }), { headers });
    } catch (e) {
      const status = e.status ?? 200;
      return Response.json({ error: e.message }, { status });
    }
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    return new Response("method not allowed", { status: 405 });
  }
  if (isSensitivePath(path)) {
    return new Response("not found", { status: 404 });
  }
  if (path === "/ads.txt") {
    const f = Bun.file(join(APP_DIR, "ads.txt"));
    if (await f.exists()) {
      return new Response(f, {
        headers: { "content-type": "text/plain; charset=utf-8" }
      });
    }
    return new Response(`google.com, pub-8961158026153736, DIRECT, f08c47fec0942fa0
`, {
      headers: { "content-type": "text/plain; charset=utf-8" }
    });
  }
  if (path === "/sitemap.xml" || path === "/feed.xml" || path === "/rss.xml" || path === "/robots.txt") {
    try {
      const files = await seoFiles(resolution.kind === "blog" ? resolution.blog.id : null);
      if (path === "/sitemap.xml") {
        return new Response(files.sitemap, {
          headers: { "content-type": "application/xml; charset=utf-8" }
        });
      }
      if (path === "/robots.txt") {
        return new Response(files.robots, {
          headers: { "content-type": "text/plain; charset=utf-8" }
        });
      }
      return new Response(files.rss, {
        headers: { "content-type": "application/rss+xml; charset=utf-8" }
      });
    } catch (e) {
      return new Response(`seo files unavailable: ${e.message}`, { status: 500 });
    }
  }
  if (path.startsWith("/blobs/")) {
    const key = path.slice("/blobs/".length);
    const f = Bun.file(blobPath(key));
    if (!await f.exists())
      return new Response("not found", { status: 404 });
    const rows = await db.select().from(media).where(eq(media.blobKey, key));
    const mime = rows[0]?.mime ?? f.type ?? "application/octet-stream";
    return new Response(f, {
      headers: { "content-type": mime, "cache-control": "public, max-age=604800" }
    });
  }
  if (path.startsWith("/article/")) {
    const slug = path.slice("/article/".length);
    const rows = (await db.select().from(articles).where(eq(articles.slug, slug))).filter((r) => resolution.kind !== "blog" || (r.blogId ?? 1) === resolution.blog.id);
    const a = rows[0];
    if (a && a.status === "published" && !a.noindex) {
      const visitor = visitorCookieToken(req);
      let likedByMe = false;
      if (visitor) {
        const vh = await sha256Hex2(`tok:${visitor}`);
        const likeRows = await db.select().from(articleLikes).where(eq(articleLikes.articleId, a.id)).catch(() => []);
        likedByMe = likeRows.some((r) => r.visitorHash === vh);
      }
      const likeHtml = `        <p>
          <button id="like-btn" type="button" aria-pressed="${likedByMe}" aria-label="\u3053\u306E\u8A18\u4E8B\u306B\u3044\u3044\u306D\u3059\u308B" style="display:inline-flex;align-items:center;gap:6px;border:1px solid #ccc;border-radius:999px;background:#fff;padding:6px 14px;font-size:14px;cursor:pointer">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path id="like-heart" d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" fill="${likedByMe ? "#e11d63" : "none"}" stroke="#e11d63" stroke-width="1.6"/></svg>
            <span>\u3044\u3044\u306D</span>
            <span id="like-count">${a.likes ?? 0}</span>
          </button>
        </p>
        <script>
        (function () {
          var btn = document.getElementById("like-btn");
          if (!btn) return;
          var count = document.getElementById("like-count");
          var heart = document.getElementById("like-heart");
          btn.addEventListener("click", function () {
            btn.disabled = true;
            fetch("/actions", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ action: "toggleLike", args: { id: ${a.id} } })
            })
              .then(function (r) { return r.json(); })
              .then(function (j) {
                if (j && j.data) {
                  count.textContent = String(j.data.likes);
                  btn.setAttribute("aria-pressed", j.data.liked ? "true" : "false");
                  heart.setAttribute("fill", j.data.liked ? "#e11d63" : "none");
                }
              })
              .catch(function () {})
              .finally(function () { btn.disabled = false; });
          });
        })();
        </script>`;
      const mediaRows = await db.select().from(media);
      const mediaUrls = {};
      const mediaKeys = new Map;
      for (const m of mediaRows) {
        mediaUrls[String(m.id)] = `/blobs/${m.blobKey}`;
        mediaKeys.set(m.id, m.blobKey);
      }
      const accountRows = await db.select().from(accounts);
      const authorAccount = accountRows.find((x) => x.id === a.accountId) ?? accountRows.find((x) => x.isDefault) ?? accountRows[0];
      const authorName = authorAccount?.name ?? "\u3053\u3053\u306B\u3083\u3059";
      const bylineHtml = authorAccount ? `        <p>\u8457\u8005\uFF1A<a href="/author/${authorAccount.id}">${escapeHtml(authorName)}</a>\uFF08${(a.publishedAt ?? a.createdAt).toISOString().slice(0, 10)} \u516C\u958B\uFF09</p>` : `        <p>${(a.publishedAt ?? a.createdAt).toISOString().slice(0, 10)} \u516C\u958B</p>`;
      const breadcrumbHtml = `      <nav aria-label="\u30D1\u30F3\u304F\u305A\u30EA\u30B9\u30C8">
        <p><a href="/">\u30DB\u30FC\u30E0</a>${a.category ? ` &gt; <a href="/category/${encodeURIComponent(a.category)}">${escapeHtml(a.category)}</a>` : ""} &gt; ${escapeHtml(a.title)}</p>
      </nav>`;
      const blogMates = (await db.select().from(articles).where(eq(articles.status, "published"))).filter((r) => (r.blogId ?? 1) === (a.blogId ?? 1)).sort((x, y) => {
        const dx = x.publishedAt?.getTime() ?? x.createdAt.getTime();
        const dy = y.publishedAt?.getTime() ?? y.createdAt.getTime();
        return dx - dy || x.id - y.id;
      });
      const myPos = blogMates.findIndex((x) => x.id === a.id);
      const prevA = myPos > 0 ? blogMates[myPos - 1] : undefined;
      const nextA = myPos >= 0 && myPos < blogMates.length - 1 ? blogMates[myPos + 1] : undefined;
      const prevNextHtml = prevA || nextA ? `        <nav aria-label="\u524D\u5F8C\u306E\u8A18\u4E8B">
${prevA ? `          <p>\u524D\u306E\u8A18\u4E8B\uFF1A<a href="/article/${prevA.slug}">${escapeHtml(prevA.title)}</a></p>` : ""}
${nextA ? `          <p>\u6B21\u306E\u8A18\u4E8B\uFF1A<a href="/article/${nextA.slug}">${escapeHtml(nextA.title)}</a></p>` : ""}
        </nav>` : "";
      const jsonLd = {
        "@context": "https://schema.org",
        "@type": "BlogPosting",
        headline: a.title,
        description: a.excerpt,
        datePublished: (a.publishedAt ?? a.createdAt).toISOString(),
        dateModified: (a.updatedAt ?? a.createdAt).toISOString(),
        author: { "@type": "Person", name: authorName },
        mainEntityOfPage: `${site.base}/article/${a.slug}`
      };
      const jsonLdText = JSON.stringify(jsonLd).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
      return new Response(pageHtml({
        title: `${a.title} | ${site.title}`,
        description: a.excerpt || a.subtitle,
        canonical: `${site.base}/article/${a.slug}`,
        ogType: "article",
        redirectHash: `#/article/${a.slug}`,
        siteName: site.title,
        logoSrc: logoSrcFor(site.blog, mediaKeys),
        noindex: !!site.blog && site.blog.slug !== LEGACY_BLOG_SLUG && !site.blog.indexable,
        body: `${breadcrumbHtml}
      <article>
        <h1>${escapeHtml(a.title)}</h1>
        <p>${escapeHtml(a.subtitle)}</p>
${bylineHtml}
${renderArticleBody(a.body, mediaUrls)}
${likeHtml}
${prevNextHtml}
        <p><a href="/#/article/${a.slug}">\u3053\u306E\u8A18\u4E8B\u3092\u30D6\u30ED\u30B0\u3067\u8AAD\u3080</a></p>
      </article>
      <script type="application/ld+json">${jsonLdText}</script>`
      }), { headers: { "content-type": "text/html; charset=utf-8" } });
    }
    if (a && a.status === "published" && a.noindex) {
      return new Response("not found", { status: 404 });
    }
    const redir = (await db.select().from(redirects).where(eq(redirects.fromSlug, slug))).filter((r) => resolution.kind !== "blog" || r.blogId === resolution.blog.id);
    if (redir[0]) {
      return new Response(null, {
        status: 301,
        headers: { location: `/article/${redir[0].toSlug}` }
      });
    }
    return new Response("not found", { status: 404 });
  }
  if (path.startsWith("/author/")) {
    const id = Number(path.slice("/author/".length));
    const account = Number.isInteger(id) && id > 0 ? (await db.select().from(accounts).where(eq(accounts.id, id)))[0] : undefined;
    if (!account)
      return new Response("not found", { status: 404 });
    const blogId = resolution.kind === "blog" ? resolution.blog.id : null;
    const mine = (await db.select().from(articles).where(eq(articles.status, "published"))).filter((r) => r.accountId === account.id && (blogId === null || (r.blogId ?? 1) === blogId)).sort((x, y) => {
      const dx = x.publishedAt?.getTime() ?? x.createdAt.getTime();
      const dy = y.publishedAt?.getTime() ?? y.createdAt.getTime();
      return dy - dx;
    });
    const mediaRows = await db.select().from(media);
    const mediaKeys = new Map(mediaRows.map((m) => [m.id, m.blobKey]));
    let avatarSrc = "";
    if (account.avatarKey?.startsWith("url:"))
      avatarSrc = account.avatarKey.slice(4);
    else if (account.avatarKey?.startsWith("media:")) {
      const key = mediaKeys.get(Number(account.avatarKey.slice("media:".length)));
      if (key)
        avatarSrc = `/blobs/${key}`;
    }
    const list = mine.map((a) => `        <li><a href="/article/${a.slug}">${escapeHtml(a.title)}</a>\uFF08${(a.publishedAt ?? a.createdAt).toISOString().slice(0, 10)}\uFF09 \u2014 ${escapeHtml(a.excerpt)}</li>`).join(`
`);
    return new Response(pageHtml({
      title: `${account.name} \u306E\u8A18\u4E8B\u4E00\u89A7 | ${site.title}`,
      description: account.bio ? account.bio.slice(0, 120) : `${account.name} \u304C ${site.title} \u306B\u66F8\u3044\u305F\u8A18\u4E8B\u306E\u4E00\u89A7\u3067\u3059\u3002`,
      canonical: `${site.base}/author/${account.id}`,
      redirectHash: `#/author/${account.id}`,
      siteName: site.title,
      logoSrc: logoSrcFor(site.blog, mediaKeys),
      noindex: !!site.blog && site.blog.slug !== LEGACY_BLOG_SLUG && !site.blog.indexable,
      body: `      <h1>${escapeHtml(account.name)}</h1>
${avatarSrc ? `      <p><img src="${escapeHtml(avatarSrc)}" alt="${escapeHtml(account.name)}" style="width:96px;height:96px;border-radius:50%;object-fit:cover" /></p>` : ""}
${account.bio ? `      <p>${escapeHtml(account.bio)}</p>` : ""}
${account.xHandle ? `      <p>X: <a href="https://x.com/${encodeURIComponent(account.xHandle)}" rel="noopener noreferrer">@${escapeHtml(account.xHandle)}</a></p>` : ""}
      <h2>\u3053\u306E\u8457\u8005\u306E\u8A18\u4E8B\uFF08${mine.length}\u4EF6\uFF09</h2>
      <ul>
${list}
      </ul>`
    }), { headers: { "content-type": "text/html; charset=utf-8" } });
  }
  if (path.startsWith("/unsubscribe/")) {
    const token = decodeURIComponent(path.slice("/unsubscribe/".length)).trim();
    if (token) {
      await db.delete(subscribers).where(eq(subscribers.unsubscribeToken, token)).catch(() => {
        return;
      });
    }
    const mediaRows = await db.select().from(media);
    const mediaKeys = new Map(mediaRows.map((m) => [m.id, m.blobKey]));
    return new Response(pageHtml({
      title: `\u914D\u4FE1\u505C\u6B62 | ${site.title}`,
      description: "\u66F4\u65B0\u901A\u77E5\u30E1\u30FC\u30EB\u306E\u914D\u4FE1\u505C\u6B62\u624B\u7D9A\u304D\u3067\u3059\u3002",
      canonical: `${site.base}/unsubscribe`,
      siteName: site.title,
      logoSrc: logoSrcFor(site.blog, mediaKeys),
      noindex: true,
      body: `      <h1>\u914D\u4FE1\u505C\u6B62\u3092\u53D7\u3051\u4ED8\u3051\u307E\u3057\u305F</h1>
      <p>\u3053\u306E\u30D6\u30ED\u30B0\u306E\u66F4\u65B0\u901A\u77E5\u306F\u3001\u4ECA\u5F8C\u3053\u306E\u30E1\u30FC\u30EB\u30A2\u30C9\u30EC\u30B9\u3078\u306F\u5C4A\u304D\u307E\u305B\u3093\u3002</p>
      <p><a href="/">\u30C8\u30C3\u30D7\u3078\u623B\u308B</a></p>`
    }), { headers: { "content-type": "text/html; charset=utf-8" } });
  }
  if (path.startsWith("/category/") || path.startsWith("/tag/")) {
    const isCat = path.startsWith("/category/");
    const name = path.slice(isCat ? "/category/".length : "/tag/".length);
    const rows = (await db.select().from(articles).where(eq(articles.status, "published"))).filter((r) => resolution.kind !== "blog" || (r.blogId ?? 1) === resolution.blog.id);
    const items = rows.filter((a) => isCat ? a.category === name : JSON.parse(a.tags || "[]").includes(name));
    const list = items.map((a) => `        <li><a href="/article/${a.slug}">${escapeHtml(a.title)}</a> \u2014 ${escapeHtml(a.excerpt)}</li>`).join(`
`);
    const mediaRows = await db.select().from(media);
    const mediaKeys = new Map(mediaRows.map((m) => [m.id, m.blobKey]));
    return new Response(pageHtml({
      title: `${isCat ? "\u30AB\u30C6\u30B4\u30EA" : "\u30BF\u30B0"}\uFF1A${name} | ${site.title}`,
      description: `\u300C${name}\u300D\u306E\u8A18\u4E8B\u4E00\u89A7\u3067\u3059\u3002`,
      canonical: `${site.base}${path}`,
      siteName: site.title,
      logoSrc: logoSrcFor(site.blog, mediaKeys),
      noindex: !!site.blog && site.blog.slug !== LEGACY_BLOG_SLUG && !site.blog.indexable,
      body: `      <h1>${isCat ? "\u30AB\u30C6\u30B4\u30EA" : "\u30BF\u30B0"}\uFF1A${escapeHtml(name)}</h1>
      <ul>
${list}
      </ul>`
    }), { headers: { "content-type": "text/html; charset=utf-8" } });
  }
  let staticPage = null;
  if (path === "/about" || path === "/privacy" || path === "/terms" || path === "/contact") {
    const mediaRowsForStatic = await db.select().from(media);
    staticPage = staticPages(path, site, logoSrcFor(site.blog, new Map(mediaRowsForStatic.map((m) => [m.id, m.blobKey]))));
  }
  if (staticPage) {
    return new Response(staticPage, {
      headers: { "content-type": "text/html; charset=utf-8" }
    });
  }
  if (path !== "/") {
    const rel = normalize(path).replace(/^[/\\]+/, "");
    const filePath = join(STATIC_DIR, rel);
    if (filePath.startsWith(STATIC_DIR) && existsSync(filePath)) {
      const f = Bun.file(filePath);
      if (f.size > 0 || await f.exists()) {
        return new Response(f, {
          headers: path.startsWith("/assets/") ? { "cache-control": "public, max-age=604800" } : {}
        });
      }
    }
  }
  if (path === "/") {
    const noindex = !!site.blog && site.blog.slug !== LEGACY_BLOG_SLUG && !site.blog.indexable;
    let html = getSpaHtml(noindex);
    if (!noindex) {
      const ssr = await ssrHomeHtml(resolution.kind === "blog" ? resolution.blog.id : null, site);
      if (ssr) {
        html = html.replace(/(<div[^>]*data-generated-space-root[^>]*>)/, `$1${ssr}`);
      }
    }
    return new Response(html, {
      headers: { "content-type": "text/html; charset=utf-8" }
    });
  }
  return new Response(getSpaHtml(!!site.blog && site.blog.slug !== LEGACY_BLOG_SLUG && !site.blog.indexable), {
    headers: { "content-type": "text/html; charset=utf-8" }
  });
}
function notifyTransport() {
  const webhook = (process.env.NOTIFY_WEBHOOK_URL ?? "").trim();
  if (webhook)
    return { kind: "webhook", url: webhook };
  const host = (process.env.NOTIFY_SMTP_HOST ?? "").trim();
  if (!host)
    return null;
  const user = process.env.NOTIFY_SMTP_USER ?? "";
  return {
    kind: "smtp",
    host,
    port: Number(process.env.NOTIFY_SMTP_PORT ?? 587),
    secure: (process.env.NOTIFY_SMTP_SECURE ?? "") === "1",
    user,
    pass: process.env.NOTIFY_SMTP_PASS ?? "",
    from: (process.env.NOTIFY_SMTP_FROM ?? "").trim() || user
  };
}
async function sendNotifyWebhook(url, msg) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "blog_article_published", ...msg })
  });
  if (!res.ok)
    throw new Error(`notification webhook responded ${res.status}`);
}
function encodeWord(s) {
  return `=?UTF-8?B?${Buffer.from(s, "utf8").toString("base64")}?=`;
}
async function sendNotifySmtp(t, msg) {
  if (!t.from)
    throw new Error("NOTIFY_SMTP_FROM (or _USER) is not set");
  let socket;
  let buffer = "";
  let lines = [];
  let waiters = [];
  const attach = (s) => {
    socket = s;
    s.on("data", (chunk) => {
      buffer += Buffer.from(chunk).toString("utf8");
      let idx;
      while ((idx = buffer.indexOf(`\r
`)) >= 0) {
        lines.push(buffer.slice(0, idx));
        buffer = buffer.slice(idx + 2);
      }
      const pending = waiters;
      waiters = [];
      for (const w of pending)
        w();
    });
  };
  const readReply = async () => {
    const collected = [];
    for (;; ) {
      while (lines.length === 0) {
        await new Promise((resolve) => waiters.push(resolve));
      }
      const line = lines.shift();
      collected.push(line);
      if (/^\d{3} /.test(line) || /^\d{3}$/.test(line)) {
        return { code: Number(line.slice(0, 3)), text: collected.join(`
`) };
      }
    }
  };
  const cmd = async (line, expect) => {
    socket.write(`${line}\r
`);
    const reply = await readReply();
    if (!expect.includes(reply.code)) {
      throw new Error(`SMTP "${line.split(" ")[0]}" -> ${reply.code} ${reply.text}`);
    }
    return reply;
  };
  const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error("SMTP timeout")), 20000));
  const dialogue = (async () => {
    attach(t.secure ? tlsConnect({ host: t.host, port: t.port, servername: t.host }) : createConnection({ host: t.host, port: t.port }));
    const greeting = await readReply();
    if (greeting.code !== 220)
      throw new Error(`SMTP greeting ${greeting.code}`);
    await cmd(`EHLO ${t.host}`, [250]);
    if (!t.secure) {
      await cmd("STARTTLS", [220]);
      const raw = socket;
      attach(tlsConnect({ socket: raw, servername: t.host }));
      await cmd(`EHLO ${t.host}`, [250]);
    }
    if (t.user) {
      await cmd("AUTH LOGIN", [334]);
      await cmd(Buffer.from(t.user, "utf8").toString("base64"), [334]);
      await cmd(Buffer.from(t.pass, "utf8").toString("base64"), [235]);
    }
    await cmd(`MAIL FROM:<${t.from}>`, [250]);
    await cmd(`RCPT TO:<${msg.to}>`, [250, 251]);
    await cmd("DATA", [354]);
    const bodyB64 = Buffer.from(msg.text, "utf8").toString("base64").replace(/(.{76})/g, `$1\r
`);
    const data = [
      `From: ${encodeWord(msg.fromName)} <${t.from}>`,
      `To: ${msg.to}`,
      `Subject: ${encodeWord(msg.subject)}`,
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=UTF-8",
      "Content-Transfer-Encoding: base64",
      "",
      bodyB64,
      "."
    ].join(`\r
`);
    await cmd(data, [250]);
    await cmd("QUIT", [221, 250]);
  })();
  try {
    await Promise.race([dialogue, timeout]);
  } finally {
    try {
      socket.destroy();
    } catch {}
  }
}
function blogMailBase(blog) {
  if (blog.slug === LEGACY_BLOG_SLUG)
    return SITE_URL;
  if (!blog.indexable)
    return "";
  return `https://${blog.slug}.parumenn.com`;
}
var notifyDraining = false;
async function drainNotifications() {
  if (notifyDraining)
    return;
  const transport = notifyTransport();
  if (!transport)
    return;
  notifyDraining = true;
  try {
    const jobs = await db.select().from(notificationJobs).where(eq(notificationJobs.status, "pending")).orderBy(notificationJobs.id).limit(50).catch(() => []);
    for (const job of jobs) {
      try {
        const [sub] = await db.select().from(subscribers).where(and(eq(subscribers.blogId, job.blogId), eq(subscribers.email, job.email)));
        const [article] = await db.select().from(articles).where(eq(articles.id, job.articleId));
        const [blog] = await db.select().from(blogs).where(eq(blogs.id, job.blogId));
        if (!sub || !article || article.status !== "published" || !blog || blog.status !== "active") {
          await db.update(notificationJobs).set({
            status: "skipped",
            lastError: "subscription, article or blog no longer valid at send time"
          }).where(eq(notificationJobs.id, job.id));
          continue;
        }
        const base = blogMailBase(blog);
        if (!base) {
          await db.update(notificationJobs).set({ status: "skipped", lastError: "blog has no public base URL" }).where(eq(notificationJobs.id, job.id));
          continue;
        }
        const articleUrl = `${base}/article/${article.slug}`;
        const unsubscribeUrl = sub.unsubscribeToken ? `${base}/unsubscribe/${sub.unsubscribeToken}` : "";
        const msg = {
          to: job.email,
          fromName: blog.name,
          subject: `\u3010${blog.name}\u3011\u65B0\u3057\u3044\u8A18\u4E8B\u300C${article.title}\u300D\u3092\u516C\u958B\u3057\u307E\u3057\u305F`,
          text: [
            `${blog.name} \u306E\u65B0\u3057\u3044\u8A18\u4E8B\u3092\u304A\u77E5\u3089\u305B\u3057\u307E\u3059\u3002`,
            "",
            `${article.title}`,
            article.excerpt ? `${article.excerpt}` : "",
            "",
            `\u8A18\u4E8B\u3092\u8AAD\u3080: ${articleUrl}`,
            unsubscribeUrl ? "" : undefined,
            unsubscribeUrl ? `\u914D\u4FE1\u505C\u6B62: ${unsubscribeUrl}` : undefined
          ].filter((l) => typeof l === "string").join(`
`),
          articleUrl,
          unsubscribeUrl
        };
        if (transport.kind === "webhook")
          await sendNotifyWebhook(transport.url, msg);
        else
          await sendNotifySmtp(transport, msg);
        await db.update(notificationJobs).set({ status: "sent", sentAt: new Date, lastError: "" }).where(eq(notificationJobs.id, job.id));
      } catch (e) {
        const attempts = job.attempts + 1;
        await db.update(notificationJobs).set({
          status: attempts >= 5 ? "failed" : "pending",
          attempts,
          lastError: String(e?.message ?? e).slice(0, 500)
        }).where(eq(notificationJobs.id, job.id)).catch(() => {
          return;
        });
      }
      await new Promise((r) => setTimeout(r, 300));
    }
  } catch {} finally {
    notifyDraining = false;
  }
}
var server = Bun.serve({
  port: PORT,
  hostname: "0.0.0.0",
  async fetch(req) {
    return withSecurityHeaders(await handleRequest(req));
  }
});
console.log(`blog server listening on :${server.port} (static=${STATIC_DIR} data=${DATA_DIR})`);
setTimeout(() => void drainNotifications(), 5000);
setInterval(() => void drainNotifications(), 60000);
