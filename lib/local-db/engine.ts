// 手机端本地数据库：用内存表 + IndexedDB 持久化，模拟 Prisma Client 的常用 API。
//
// 为什么这样做：App 不再依赖服务器，所有数据存在手机里。
// 业务代码（评估、引擎、问答…）仍然写 prisma.xxx.findMany(...)，
// 这里把这些调用翻译成对内存表的查询，改动最小。
//
// 支持：findMany / findFirst / findUnique / create / createMany / update / updateMany /
//       upsert / delete / deleteMany / count / groupBy / $transaction
// where：等值、equals/in/notIn/lt/lte/gt/gte/contains/startsWith/endsWith/not、
//       AND/OR/NOT、关系 some/every/none/is/isNot、复合唯一键
// include / select（含嵌套、_count）、orderBy（对象或数组）、take / skip
// 关系写入：connect / set / disconnect / create / connectOrCreate；删除时级联

import SCHEMA_JSON from "./schema.json";

type Row = Record<string, any>;
type FieldDef = {
  name: string;
  kind: string;
  type: string;
  isList: boolean;
  isRequired: boolean;
  isId: boolean;
  isUnique: boolean;
  isUpdatedAt: boolean;
  default?: any;
  relationName?: string;
  relationFromFields?: string[];
  relationToFields?: string[];
  relationOnDelete?: string;
};
type ModelDef = { fields: FieldDef[]; uniqueIndexes: { name: string | null; fields: string[] }[] };

const SCHEMA = SCHEMA_JSON as unknown as Record<string, ModelDef>;

// ─── 存储 ────────────────────────────────────────────────

const DB_NAME = "lydia-study";
const STORE = "tables";
const META_KEY = "__meta";

const tables: Record<string, Row[]> = {};
let readyPromise: Promise<void> | null = null;
const dirty = new Set<string>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetAll(): Promise<Record<string, any>> {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const store = tx.objectStore(STORE);
    const out: Record<string, any> = {};
    const req = store.openCursor();
    req.onsuccess = () => {
      const cur = req.result;
      if (cur) {
        out[String(cur.key)] = cur.value;
        cur.continue();
      } else resolve(out);
    };
    req.onerror = () => reject(req.error);
  });
}

async function idbPutMany(entries: [string, any][]): Promise<void> {
  if (entries.length === 0) return;
  const db = await idb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    for (const [k, v] of entries) store.put(v, k);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** 立即把改动写入 IndexedDB */
export async function flush(): Promise<void> {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  const names = Array.from(dirty);
  dirty.clear();
  await idbPutMany(names.map((n) => [n, tables[n] ?? []]));
}

function markDirty(table: string) {
  dirty.add(table);
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(() => {
    flush().catch((e) => console.error("[local-db] 保存失败", e));
  }, 250);
  notifyChange();
}

let changeTimer: ReturnType<typeof setTimeout> | null = null;
function notifyChange() {
  if (typeof window === "undefined") return;
  if (changeTimer) return;
  changeTimer = setTimeout(() => {
    changeTimer = null;
    window.dispatchEvent(new Event("local-db-change"));
  }, 30);
}

if (typeof window !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush().catch(() => {});
  });
}

/** 把 JSON 里的日期字符串还原成 Date */
function reviveRow(model: string, row: Row): Row {
  const def = SCHEMA[model];
  if (!def) return row;
  for (const f of def.fields) {
    if (f.kind === "scalar" && f.type === "DateTime" && typeof row[f.name] === "string") {
      row[f.name] = new Date(row[f.name]);
    }
  }
  return row;
}

export type DataDump = {
  version: number;
  exportedAt?: string;
  tables: Record<string, Row[]>;
};

/** 用一份导出的数据替换（mode=replace）或合并（mode=merge，按 id 覆盖）本地数据 */
export function importDump(dump: DataDump, mode: "replace" | "merge" = "replace") {
  for (const [name, rows] of Object.entries(dump.tables || {})) {
    const isModel = !!SCHEMA[name];
    const isJoin = name.startsWith("_rel_");
    if (!isModel && !isJoin) continue;
    const revived = rows.map((r) => (isModel ? reviveRow(name, { ...r }) : { ...r }));
    if (mode === "replace" || !tables[name]) {
      tables[name] = revived;
    } else if (isJoin) {
      const seen = new Set(tables[name].map((r) => r.A + "|" + r.B));
      for (const r of revived) if (!seen.has(r.A + "|" + r.B)) tables[name].push(r);
    } else {
      const byId = new Map(tables[name].map((r, i) => [r.id, i]));
      for (const r of revived) {
        const i = byId.get(r.id);
        if (i === undefined) tables[name].push(r);
        else tables[name][i] = r;
      }
    }
    dirty.add(name);
  }
  notifyChange();
}

/** 导出全部数据（用于备份） */
export function exportDump(): DataDump {
  const out: Record<string, Row[]> = {};
  for (const [k, v] of Object.entries(tables)) out[k] = v;
  return { version: 1, exportedAt: new Date().toISOString(), tables: out };
}

/** 等待数据库就绪：首次启动时导入内置种子数据 */
export function ready(): Promise<void> {
  if (readyPromise) return readyPromise;
  readyPromise = (async () => {
    const stored = await idbGetAll();
    const meta = stored[META_KEY];
    if (meta?.seeded) {
      for (const [k, v] of Object.entries(stored)) {
        if (k !== META_KEY) tables[k] = v as Row[];
      }
    } else {
      try {
        const res = await fetch("/seed/data.json");
        if (res.ok) {
          const dump = (await res.json()) as DataDump;
          importDump(dump, "replace");
        }
      } catch (e) {
        console.error("[local-db] 种子数据加载失败", e);
      }
      for (const name of Object.keys(SCHEMA)) {
        if (!tables[name]) tables[name] = [];
        dirty.add(name);
      }
      await flush();
      await idbPutMany([[META_KEY, { seeded: true, at: new Date().toISOString() }]]);
    }
    for (const name of Object.keys(SCHEMA)) if (!tables[name]) tables[name] = [];
  })();
  return readyPromise;
}

// ─── 工具 ────────────────────────────────────────────────

function cuid(): string {
  const t = Date.now().toString(36);
  const r = Array.from(crypto.getRandomValues(new Uint8Array(10)))
    .map((b) => (b % 36).toString(36))
    .join("");
  return "c" + t + r;
}

function clone<T>(v: T): T {
  if (v === null || typeof v !== "object") return v;
  if (v instanceof Date) return new Date(v.getTime()) as any;
  if (Array.isArray(v)) return v.map(clone) as any;
  const o: Row = {};
  for (const [k, x] of Object.entries(v as Row)) o[k] = clone(x);
  return o as T;
}

function field(model: string, name: string): FieldDef | undefined {
  return SCHEMA[model]?.fields.find((f) => f.name === name);
}

function table(model: string): Row[] {
  if (!tables[model]) tables[model] = [];
  return tables[model];
}

/** 多对多关系的连接表：A = 字母序靠前的模型 */
function joinInfo(model: string, f: FieldDef) {
  const other = f.type;
  const [a] = [model, other].sort();
  const name = "_rel_" + f.relationName;
  const selfCol = model === a && model !== other ? "A" : model === other ? "A" : "B";
  const otherCol = selfCol === "A" ? "B" : "A";
  return { name, selfCol, otherCol, other };
}

function isManyToMany(model: string, f: FieldDef): boolean {
  if (f.kind !== "object" || !f.isList) return false;
  const back = SCHEMA[f.type]?.fields.find(
    (x) => x.kind === "object" && x.relationName === f.relationName && x.type === model
  );
  return !!back && back.isList;
}

/** 关系字段 → 取关联行 */
function relatedRows(model: string, row: Row, f: FieldDef): Row[] {
  const other = f.type;
  if (isManyToMany(model, f)) {
    const j = joinInfo(model, f);
    const ids = new Set(table(j.name).filter((r) => r[j.selfCol] === row.id).map((r) => r[j.otherCol]));
    return table(other).filter((r) => ids.has(r.id));
  }
  if (f.relationFromFields && f.relationFromFields.length > 0) {
    // 本模型持有外键（多对一）
    const from = f.relationFromFields;
    const to = f.relationToFields || ["id"];
    return table(other).filter((r) => from.every((ff, i) => r[to[i]] === row[ff]));
  }
  // 对方持有外键（一对多）
  const back = SCHEMA[other].fields.find(
    (x) => x.kind === "object" && x.relationName === f.relationName && x.type === model && x !== f
  );
  if (!back || !back.relationFromFields) return [];
  const from = back.relationFromFields;
  const to = back.relationToFields || ["id"];
  return table(other).filter((r) => from.every((ff, i) => r[ff] === row[to[i]]));
}

// ─── where 匹配 ──────────────────────────────────────────

function cmp(a: any, b: any): number {
  if (a instanceof Date) a = a.getTime();
  if (b instanceof Date) b = b.getTime();
  if (a === b) return 0;
  if (a === null || a === undefined) return -1;
  if (b === null || b === undefined) return 1;
  return a < b ? -1 : 1;
}

function eq(a: any, b: any): boolean {
  if (a instanceof Date || b instanceof Date) {
    if (a == null || b == null) return a == b;
    return new Date(a).getTime() === new Date(b).getTime();
  }
  if (a === undefined) a = null;
  if (b === undefined) b = null;
  return a === b;
}

function matchScalar(value: any, cond: any): boolean {
  if (cond === null || typeof cond !== "object" || cond instanceof Date) return eq(value, cond);
  const mode = cond.mode === "insensitive";
  const s = (x: any) => (mode ? String(x ?? "").toLowerCase() : String(x ?? ""));
  for (const [op, arg] of Object.entries(cond)) {
    switch (op) {
      case "equals":
        if (!eq(value, arg)) return false;
        break;
      case "in":
        if (!(arg as any[]).some((x) => eq(value, x))) return false;
        break;
      case "notIn":
        if ((arg as any[]).some((x) => eq(value, x))) return false;
        break;
      case "lt":
        if (value == null || cmp(value, arg) >= 0) return false;
        break;
      case "lte":
        if (value == null || cmp(value, arg) > 0) return false;
        break;
      case "gt":
        if (value == null || cmp(value, arg) <= 0) return false;
        break;
      case "gte":
        if (value == null || cmp(value, arg) < 0) return false;
        break;
      case "contains":
        if (value == null || !s(value).includes(s(arg))) return false;
        break;
      case "startsWith":
        if (value == null || !s(value).startsWith(s(arg))) return false;
        break;
      case "endsWith":
        if (value == null || !s(value).endsWith(s(arg))) return false;
        break;
      case "not":
        if (arg === null || typeof arg !== "object" || arg instanceof Date) {
          if (eq(value, arg)) return false;
        } else if (matchScalar(value, arg)) return false;
        break;
      case "mode":
        break;
      default:
        break;
    }
  }
  return true;
}

function matchWhere(model: string, row: Row, where: any): boolean {
  if (!where) return true;
  for (const [key, cond] of Object.entries(where)) {
    if (cond === undefined) continue;
    if (key === "AND") {
      const arr = Array.isArray(cond) ? cond : [cond];
      if (!arr.every((w) => matchWhere(model, row, w))) return false;
      continue;
    }
    if (key === "OR") {
      const arr = cond as any[];
      if (arr.length > 0 && !arr.some((w) => matchWhere(model, row, w))) return false;
      continue;
    }
    if (key === "NOT") {
      const arr = Array.isArray(cond) ? cond : [cond];
      if (arr.some((w) => matchWhere(model, row, w))) return false;
      continue;
    }
    const f = field(model, key);
    if (!f) {
      // 复合唯一键，如 category_rank: { category, rank }
      if (cond && typeof cond === "object") {
        if (!matchWhere(model, row, cond)) return false;
      }
      continue;
    }
    if (f.kind === "object") {
      const rel = relatedRows(model, row, f);
      const c = cond as any;
      if (f.isList) {
        if (c.some !== undefined && !rel.some((r) => matchWhere(f.type, r, c.some))) return false;
        if (c.every !== undefined && !rel.every((r) => matchWhere(f.type, r, c.every))) return false;
        if (c.none !== undefined && rel.some((r) => matchWhere(f.type, r, c.none))) return false;
      } else {
        const one = rel[0];
        if (c === null) {
          if (one) return false;
        } else if ("is" in c || "isNot" in c) {
          if (c.is !== undefined) {
            if (c.is === null ? !!one : !one || !matchWhere(f.type, one, c.is)) return false;
          }
          if (c.isNot !== undefined) {
            if (c.isNot === null ? !one : !!one && matchWhere(f.type, one, c.isNot)) return false;
          }
        } else if (!one || !matchWhere(f.type, one, c)) return false;
      }
      continue;
    }
    if (!matchScalar(row[key], cond)) return false;
  }
  return true;
}

// ─── 排序 / 分页 ─────────────────────────────────────────

function applyOrder(model: string, rows: Row[], orderBy: any): Row[] {
  if (!orderBy) return rows;
  const specs: [string, any][] = [];
  for (const o of Array.isArray(orderBy) ? orderBy : [orderBy]) {
    for (const [k, v] of Object.entries(o)) specs.push([k, v]);
  }
  const keyOf = (row: Row, k: string, v: any): any => {
    const f = field(model, k);
    if (f && f.kind === "object") {
      if (v && typeof v === "object" && "_count" in v) return relatedRows(model, row, f).length;
      return null;
    }
    if (k === "_count") return 0;
    return row[k];
  };
  const dirOf = (v: any): number => {
    if (typeof v === "string") return v === "desc" ? -1 : 1;
    if (v && typeof v === "object") {
      if (v.sort) return v.sort === "desc" ? -1 : 1;
      if (v._count) return v._count === "desc" ? -1 : 1;
    }
    return 1;
  };
  return [...rows].sort((a, b) => {
    for (const [k, v] of specs) {
      const d = dirOf(v);
      const c = cmp(keyOf(a, k, v), keyOf(b, k, v));
      if (c !== 0) return c * d;
    }
    return 0;
  });
}

function page(rows: Row[], args: any): Row[] {
  let out = rows;
  if (args?.skip) out = out.slice(args.skip);
  if (typeof args?.take === "number") {
    out = args.take >= 0 ? out.slice(0, args.take) : out.slice(args.take);
  }
  return out;
}

// ─── 结果整形（include / select）────────────────────────

function scalarCopy(model: string, row: Row): Row {
  const out: Row = {};
  for (const f of SCHEMA[model].fields) {
    if (f.kind !== "object") out[f.name] = clone(row[f.name] ?? null);
  }
  return out;
}

function relationResult(model: string, row: Row, f: FieldDef, arg: any): any {
  let rel = relatedRows(model, row, f);
  const sub = arg === true ? {} : arg || {};
  if (f.isList) {
    if (sub.where) rel = rel.filter((r) => matchWhere(f.type, r, sub.where));
    rel = applyOrder(f.type, rel, sub.orderBy);
    rel = page(rel, sub);
    return rel.map((r) => shape(f.type, r, sub));
  }
  const one = rel[0];
  return one ? shape(f.type, one, sub) : null;
}

function countResult(model: string, row: Row, arg: any): Row {
  const out: Row = {};
  const relFields = SCHEMA[model].fields.filter((f) => f.kind === "object" && f.isList);
  const sel = arg === true ? null : arg?.select;
  for (const f of relFields) {
    if (sel && !sel[f.name]) continue;
    let rel = relatedRows(model, row, f);
    const w = sel?.[f.name]?.where;
    if (w) rel = rel.filter((r) => matchWhere(f.type, r, w));
    out[f.name] = rel.length;
  }
  return out;
}

function shape(model: string, row: Row, args: any): Row {
  const sel = args?.select;
  const inc = args?.include;
  let out: Row;
  if (sel) {
    out = {};
    for (const [k, v] of Object.entries(sel)) {
      if (!v) continue;
      if (k === "_count") {
        out._count = countResult(model, row, v);
        continue;
      }
      const f = field(model, k);
      if (!f) continue;
      out[k] = f.kind === "object" ? relationResult(model, row, f, v) : clone(row[k] ?? null);
    }
    return out;
  }
  out = scalarCopy(model, row);
  if (inc) {
    for (const [k, v] of Object.entries(inc)) {
      if (!v) continue;
      if (k === "_count") {
        out._count = countResult(model, row, v);
        continue;
      }
      const f = field(model, k);
      if (f && f.kind === "object") out[k] = relationResult(model, row, f, v);
    }
  }
  return out;
}

// ─── 写入 ────────────────────────────────────────────────

function applyDefaults(model: string, data: Row): Row {
  const row: Row = {};
  const now = new Date();
  for (const f of SCHEMA[model].fields) {
    if (f.kind === "object") continue;
    if (data[f.name] !== undefined) {
      row[f.name] = data[f.name];
      continue;
    }
    const d = f.default;
    if (d !== undefined) {
      if (d && typeof d === "object" && "name" in d) {
        if (d.name === "cuid" || d.name === "uuid") row[f.name] = cuid();
        else if (d.name === "now") row[f.name] = now;
        else if (d.name === "autoincrement") {
          const t = table(model);
          row[f.name] = t.reduce((m, r) => Math.max(m, Number(r[f.name]) || 0), 0) + 1;
        } else row[f.name] = null;
      } else row[f.name] = d;
    } else if (f.isUpdatedAt) {
      row[f.name] = now;
    } else {
      row[f.name] = null;
    }
  }
  return row;
}

function normalizeScalars(model: string, row: Row) {
  for (const f of SCHEMA[model].fields) {
    if (f.kind === "scalar" && f.type === "DateTime" && typeof row[f.name] === "string") {
      row[f.name] = new Date(row[f.name]);
    }
  }
}

function checkUnique(model: string, row: Row, selfId?: string) {
  const t = table(model);
  const def = SCHEMA[model];
  const sets: string[][] = [
    ...def.fields.filter((f) => f.isUnique || f.isId).map((f) => [f.name]),
    ...def.uniqueIndexes.map((u) => u.fields),
  ];
  for (const fields of sets) {
    if (fields.some((f) => row[f] === null || row[f] === undefined)) continue;
    const clash = t.find((r) => r.id !== selfId && fields.every((f) => eq(r[f], row[f])));
    if (clash) {
      const err: any = new Error(`唯一约束冲突：${model}.${fields.join("+")}`);
      err.code = "P2002";
      throw err;
    }
  }
}

function findUniqueRow(model: string, where: any): Row | undefined {
  return table(model).find((r) => matchWhere(model, r, where));
}

/** 处理关系写入（connect / set / disconnect / create / connectOrCreate） */
function writeRelations(model: string, row: Row, data: Row, isUpdate: boolean) {
  for (const [k, v] of Object.entries(data)) {
    const f = field(model, k);
    if (!f || f.kind !== "object" || v === undefined) continue;
    const ops = v as any;

    if (isManyToMany(model, f)) {
      const j = joinInfo(model, f);
      const jt = table(j.name);
      const link = (otherId: string) => {
        if (!jt.some((r) => r[j.selfCol] === row.id && r[j.otherCol] === otherId)) {
          jt.push({ [j.selfCol]: row.id, [j.otherCol]: otherId });
        }
      };
      const resolveIds = (w: any): string[] => {
        const arr = Array.isArray(w) ? w : [w];
        return arr
          .map((x) => findUniqueRow(f.type, x)?.id)
          .filter((x): x is string => !!x);
      };
      if (ops.set !== undefined) {
        tables[j.name] = jt.filter((r) => r[j.selfCol] !== row.id);
        const ids = resolveIds(ops.set);
        for (const id of ids) table(j.name).push({ [j.selfCol]: row.id, [j.otherCol]: id });
      }
      if (ops.disconnect !== undefined) {
        const ids = new Set(resolveIds(ops.disconnect));
        tables[j.name] = table(j.name).filter(
          (r) => !(r[j.selfCol] === row.id && ids.has(r[j.otherCol]))
        );
      }
      if (ops.connect !== undefined) for (const id of resolveIds(ops.connect)) link(id);
      if (ops.create !== undefined) {
        for (const c of Array.isArray(ops.create) ? ops.create : [ops.create]) {
          link(createRow(f.type, c).id);
        }
      }
      if (ops.connectOrCreate !== undefined) {
        for (const c of Array.isArray(ops.connectOrCreate) ? ops.connectOrCreate : [ops.connectOrCreate]) {
          const found = findUniqueRow(f.type, c.where);
          link(found ? found.id : createRow(f.type, c.create).id);
        }
      }
      markDirty(j.name);
      continue;
    }

    if (f.relationFromFields && f.relationFromFields.length > 0) {
      // 多对一：设置外键
      const to = f.relationToFields || ["id"];
      let target: Row | undefined;
      if (ops.connect) target = findUniqueRow(f.type, ops.connect);
      else if (ops.create) target = createRow(f.type, ops.create);
      else if (ops.connectOrCreate) {
        target = findUniqueRow(f.type, ops.connectOrCreate.where) ?? createRow(f.type, ops.connectOrCreate.create);
      }
      if (ops.disconnect) f.relationFromFields.forEach((ff) => (row[ff] = null));
      if (target) f.relationFromFields.forEach((ff, i) => (row[ff] = target![to[i]]));
      continue;
    }

    // 一对多：在对方表里创建/连接
    const back = SCHEMA[f.type].fields.find(
      (x) => x.kind === "object" && x.relationName === f.relationName && x !== f
    );
    if (!back?.relationFromFields) continue;
    const fk = back.relationFromFields;
    const to = back.relationToFields || ["id"];
    const fkData = (): Row => {
      const o: Row = {};
      fk.forEach((ff, i) => (o[ff] = row[to[i]]));
      return o;
    };
    if (ops.create !== undefined) {
      for (const c of Array.isArray(ops.create) ? ops.create : [ops.create]) {
        createRow(f.type, { ...c, ...fkData() });
      }
    }
    if (ops.createMany?.data) {
      for (const c of ops.createMany.data) createRow(f.type, { ...c, ...fkData() });
    }
    if (ops.connect !== undefined) {
      for (const w of Array.isArray(ops.connect) ? ops.connect : [ops.connect]) {
        const t = findUniqueRow(f.type, w);
        if (t) Object.assign(t, fkData());
      }
      markDirty(f.type);
    }
    if (isUpdate && ops.deleteMany !== undefined) {
      const w = ops.deleteMany === true ? {} : ops.deleteMany;
      const victims = relatedRows(model, row, f).filter((r) => matchWhere(f.type, r, w));
      for (const r of victims) deleteRow(f.type, r);
    }
  }
}

function createRow(model: string, data: Row): Row {
  const scalarData: Row = {};
  for (const [k, v] of Object.entries(data)) {
    const f = field(model, k);
    if (f && f.kind !== "object") scalarData[k] = v;
  }
  const row = applyDefaults(model, scalarData);
  normalizeScalars(model, row);
  // 先处理多对一外键（需要在唯一性检查前）
  const relData: Row = {};
  for (const [k, v] of Object.entries(data)) {
    const f = field(model, k);
    if (f && f.kind === "object") relData[k] = v;
  }
  const manyToOne: Row = {};
  const rest: Row = {};
  for (const [k, v] of Object.entries(relData)) {
    const f = field(model, k)!;
    if (f.relationFromFields && f.relationFromFields.length > 0) manyToOne[k] = v;
    else rest[k] = v;
  }
  writeRelations(model, row, manyToOne, false);
  checkUnique(model, row);
  table(model).push(row);
  markDirty(model);
  writeRelations(model, row, rest, false);
  return row;
}

function applyScalarUpdate(model: string, row: Row, data: Row) {
  for (const [k, v] of Object.entries(data)) {
    const f = field(model, k);
    if (!f || f.kind === "object" || v === undefined) continue;
    if (v !== null && typeof v === "object" && !(v instanceof Date)) {
      const o = v as any;
      if ("set" in o) row[k] = o.set;
      if ("increment" in o) row[k] = (Number(row[k]) || 0) + o.increment;
      if ("decrement" in o) row[k] = (Number(row[k]) || 0) - o.decrement;
      if ("multiply" in o) row[k] = (Number(row[k]) || 0) * o.multiply;
      if ("divide" in o) row[k] = (Number(row[k]) || 0) / o.divide;
    } else {
      row[k] = v;
    }
  }
  const touched = Object.keys(data).some((k) => data[k] !== undefined);
  if (touched) {
    for (const f of SCHEMA[model].fields) {
      if (f.isUpdatedAt && data[f.name] === undefined) row[f.name] = new Date();
    }
  }
  normalizeScalars(model, row);
}

function updateRow(model: string, row: Row, data: Row): Row {
  const before = { ...row };
  applyScalarUpdate(model, row, data);
  try {
    checkUnique(model, row, row.id);
  } catch (e) {
    Object.assign(row, before);
    throw e;
  }
  writeRelations(model, row, data, true);
  markDirty(model);
  return row;
}

function deleteRow(model: string, row: Row) {
  // 级联：删除外键指向本行且 onDelete=Cascade 的行；SetNull 置空
  for (const [otherModel, def] of Object.entries(SCHEMA)) {
    for (const f of def.fields) {
      if (f.kind !== "object" || f.type !== model || !f.relationFromFields?.length) continue;
      const to = f.relationToFields || ["id"];
      const children = table(otherModel).filter((r) =>
        f.relationFromFields!.every((ff, i) => r[ff] === row[to[i]])
      );
      for (const c of children) {
        if (f.relationOnDelete === "Cascade") deleteRow(otherModel, c);
        else {
          f.relationFromFields!.forEach((ff) => (c[ff] = null));
          markDirty(otherModel);
        }
      }
    }
    // 多对多连接表清理
    for (const f of def.fields) {
      if (f.type === model && isManyToMany(otherModel, f)) {
        const j = joinInfo(otherModel, f);
        const col = j.otherCol;
        const before = table(j.name).length;
        tables[j.name] = table(j.name).filter((r) => r[col] !== row.id);
        if (tables[j.name].length !== before) markDirty(j.name);
      }
    }
  }
  for (const f of SCHEMA[model].fields) {
    if (isManyToMany(model, f)) {
      const j = joinInfo(model, f);
      tables[j.name] = table(j.name).filter((r) => r[j.selfCol] !== row.id);
      markDirty(j.name);
    }
  }
  const t = table(model);
  const i = t.indexOf(row);
  if (i >= 0) t.splice(i, 1);
  markDirty(model);
}

function notFoundError(model: string) {
  const err: any = new Error(`记录不存在（${model}）`);
  err.code = "P2025";
  return err;
}

// ─── 模型代理 ────────────────────────────────────────────

function delegate(model: string) {
  const all = () => table(model);
  const filter = (where: any) => all().filter((r) => matchWhere(model, r, where));

  return {
    async findMany(args: any = {}) {
      await ready();
      let rows = filter(args.where);
      rows = applyOrder(model, rows, args.orderBy);
      if (args.distinct) {
        const keys: string[] = Array.isArray(args.distinct) ? args.distinct : [args.distinct];
        const seen = new Set<string>();
        rows = rows.filter((r) => {
          const k = keys.map((x) => String(r[x])).join("|");
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
      }
      rows = page(rows, args);
      return rows.map((r) => shape(model, r, args));
    },
    async findFirst(args: any = {}) {
      await ready();
      const rows = applyOrder(model, filter(args.where), args.orderBy);
      const r = page(rows, args)[0];
      return r ? shape(model, r, args) : null;
    },
    async findFirstOrThrow(args: any = {}) {
      const r = await (this as any).findFirst(args);
      if (!r) throw notFoundError(model);
      return r;
    },
    async findUnique(args: any) {
      await ready();
      const r = findUniqueRow(model, args.where);
      return r ? shape(model, r, args) : null;
    },
    async findUniqueOrThrow(args: any) {
      const r = await (this as any).findUnique(args);
      if (!r) throw notFoundError(model);
      return r;
    },
    async count(args: any = {}) {
      await ready();
      return filter(args.where).length;
    },
    async create(args: any) {
      await ready();
      const row = createRow(model, args.data);
      return shape(model, row, args);
    },
    async createMany(args: any) {
      await ready();
      const list = Array.isArray(args.data) ? args.data : [args.data];
      let count = 0;
      for (const d of list) {
        try {
          createRow(model, d);
          count++;
        } catch (e: any) {
          if (!(args.skipDuplicates && e.code === "P2002")) throw e;
        }
      }
      return { count };
    },
    async update(args: any) {
      await ready();
      const row = findUniqueRow(model, args.where);
      if (!row) throw notFoundError(model);
      updateRow(model, row, args.data);
      return shape(model, row, args);
    },
    async updateMany(args: any) {
      await ready();
      const rows = filter(args.where);
      for (const r of rows) updateRow(model, r, args.data);
      return { count: rows.length };
    },
    async upsert(args: any) {
      await ready();
      const existing = findUniqueRow(model, args.where);
      if (existing) {
        updateRow(model, existing, args.update || {});
        return shape(model, existing, args);
      }
      const row = createRow(model, args.create);
      return shape(model, row, args);
    },
    async delete(args: any) {
      await ready();
      const row = findUniqueRow(model, args.where);
      if (!row) throw notFoundError(model);
      const out = shape(model, row, args);
      deleteRow(model, row);
      return out;
    },
    async deleteMany(args: any = {}) {
      await ready();
      const rows = filter(args.where);
      for (const r of rows) deleteRow(model, r);
      return { count: rows.length };
    },
    async groupBy(args: any) {
      await ready();
      const by: string[] = Array.isArray(args.by) ? args.by : [args.by];
      const groups = new Map<string, Row[]>();
      for (const r of filter(args.where)) {
        const k = JSON.stringify(by.map((b) => r[b] ?? null));
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k)!.push(r);
      }
      let out: Row[] = Array.from(groups.values()).map((rows) => {
        const o: Row = {};
        for (const b of by) o[b] = rows[0][b] ?? null;
        if (args._count) {
          if (args._count === true) o._count = rows.length;
          else {
            o._count = {};
            for (const k of Object.keys(args._count)) {
              o._count[k] = k === "_all" ? rows.length : rows.filter((r) => r[k] != null).length;
            }
          }
        }
        for (const agg of ["_sum", "_avg", "_min", "_max"] as const) {
          if (!args[agg]) continue;
          o[agg] = {};
          for (const k of Object.keys(args[agg])) {
            const vals = rows.map((r) => r[k]).filter((v) => v != null);
            if (agg === "_sum") o[agg][k] = vals.reduce((a, b) => a + b, 0);
            if (agg === "_avg") o[agg][k] = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
            if (agg === "_min") o[agg][k] = vals.length ? vals.reduce((a, b) => (cmp(a, b) <= 0 ? a : b)) : null;
            if (agg === "_max") o[agg][k] = vals.length ? vals.reduce((a, b) => (cmp(a, b) >= 0 ? a : b)) : null;
          }
        }
        return o;
      });
      if (args.orderBy) {
        const specs = Array.isArray(args.orderBy) ? args.orderBy : [args.orderBy];
        out.sort((a, b) => {
          for (const s of specs) {
            for (const [k, v] of Object.entries(s)) {
              if (k === "_count" && v && typeof v === "object") {
                const [ck, dir] = Object.entries(v as Row)[0];
                const av = ck === "_all" ? a._count?._all : a._count?.[ck];
                const bv = ck === "_all" ? b._count?._all : b._count?.[ck];
                const c = cmp(av, bv) * (dir === "desc" ? -1 : 1);
                if (c) return c;
              } else {
                const c = cmp(a[k], b[k]) * (v === "desc" ? -1 : 1);
                if (c) return c;
              }
            }
          }
          return 0;
        });
      }
      out = page(out, args);
      return out;
    },
    async aggregate(args: any) {
      const rows = (await (this as any).groupBy({ ...args, by: [] })) as Row[];
      return rows[0] ?? { _count: 0 };
    },
  };
}

function lowerFirst(s: string) {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

export function createLocalClient() {
  const client: Row = {
    async $transaction(arg: any) {
      if (typeof arg === "function") return arg(client);
      return Promise.all(arg);
    },
    async $disconnect() {
      await flush();
    },
    async $connect() {
      await ready();
    },
  };
  for (const model of Object.keys(SCHEMA)) client[lowerFirst(model)] = delegate(model);
  return client;
}
