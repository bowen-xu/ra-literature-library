import {BackendFailure, type JsonValue} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {decodeJsonValue, type JsonValue as ExactJsonValue} from '@research-assistant/workbench-backend-sdk/json-wire';

type Copula = 'inheritance' | 'implication';
type Pattern =
  | {readonly kind: 'concept'; readonly id: string}
  | {readonly kind: 'paper'; readonly id: string}
  | {readonly kind: 'variable'; readonly name: string}
  | {readonly kind: 'product' | 'conjunction' | 'disjunction'; readonly terms: readonly Pattern[]}
  | {readonly kind: 'statement'; readonly copula: Copula; readonly subject: Pattern; readonly predicate: Pattern};
type StatementCondition = {readonly copula: Copula; readonly subject: Pattern; readonly predicate: Pattern};
type GroupCondition = {readonly kind: 'group'; readonly connector: 'conjunction' | 'disjunction' | 'and' | 'or'; readonly children: readonly Condition[]};
type Condition = StatementCondition | GroupCondition;
interface Definition {
  readonly id: string;
  readonly name: string;
  readonly parentId: string | null;
  readonly conditions: readonly Condition[];
  readonly outputVariables: readonly string[] | null;
  readonly outputMode: 'all' | null;
}
export interface NalQueryContent {
  readonly definitions: readonly Definition[];
  readonly cache: JsonValue | null;
  readonly legacyImported: boolean;
}

const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const isGroup = (c: Condition): c is GroupCondition => 'children' in c;
function invalidStruct(): never {
  throw new BackendFailure('invalid_input', '关系数据结构无效', {queryErrorKind: 'nal_query_invalid_structure'});
}
/** v1 transports plain JSON numbers. Refuse a stored cache before it can be
 * rounded on read and written back; invalid JSON retains its existing handling. */
export function assertNalCacheV1Safe(cacheJson: string | null): void {
  if (cacheJson === null) return;
  try {JSON.parse(cacheJson);} catch {return;}
  let value: ExactJsonValue;
  try {value = decodeJsonValue(Buffer.from(cacheJson));} catch {
    throw new BackendFailure('plugin_backend_value_unsafe', '查询缓存无法无损读取，原数据未修改。');
  }
  const pending: ExactJsonValue[] = [value];
  while (pending.length > 0) {
    const item = pending.pop()!;
    if (typeof item === 'bigint' && (item < BigInt(Number.MIN_SAFE_INTEGER) || item > BigInt(Number.MAX_SAFE_INTEGER))
      || typeof item === 'number' && Object.is(item, -0)) {
      throw new BackendFailure('plugin_backend_value_unsafe', '查询缓存无法无损读取，原数据未修改。');
    }
    if (Array.isArray(item)) for (const child of item) pending.push(child);
    else if (item !== null && typeof item === 'object') for (const child of Object.values(item)) pending.push(child);
  }
}
function assertKeys(obj: Record<string, unknown>, allowed: readonly string[]): void {
  for (const key of Object.keys(obj)) if (!allowed.includes(key)) invalidStruct();
}
function decodeCopula(v: unknown, optional: boolean): Copula {
  if (v === undefined && optional) return 'inheritance';
  if (v === 'inheritance' || v === 'implication') return v;
  return invalidStruct();
}
function decodePattern(v: unknown, depth = 0): Pattern {
  if (depth > 32 || !isObj(v) || typeof v.kind !== 'string') invalidStruct();
  switch (v.kind) {
    case 'concept': case 'paper':
      assertKeys(v, ['kind', 'id']);
      if (typeof v.id !== 'string') invalidStruct();
      return {kind: v.kind, id: v.id};
    case 'variable':
      assertKeys(v, ['kind', 'name']);
      if (typeof v.name !== 'string') invalidStruct();
      return {kind: 'variable', name: v.name};
    case 'product': case 'conjunction': case 'disjunction':
      assertKeys(v, ['kind', 'terms']);
      if (!Array.isArray(v.terms)) invalidStruct();
      return {kind: v.kind, terms: v.terms.map(t => decodePattern(t, depth + 1))};
    case 'statement':
      assertKeys(v, ['kind', 'copula', 'subject', 'predicate']);
      return {kind: 'statement', copula: decodeCopula(v.copula, true), subject: decodePattern(v.subject, depth + 1), predicate: decodePattern(v.predicate, depth + 1)};
    default: return invalidStruct();
  }
}
function decodeCondition(v: unknown, depth = 0): Condition {
  if (depth > 32 || !isObj(v)) invalidStruct();
  if ('children' in v || v.kind === 'group') {
    assertKeys(v, ['kind', 'connector', 'children']);
    if (v.kind !== 'group' || (v.connector !== 'conjunction' && v.connector !== 'disjunction'
      && v.connector !== 'and' && v.connector !== 'or') || !Array.isArray(v.children)) invalidStruct();
    return {kind: 'group', connector: v.connector, children: v.children.map(c => decodeCondition(c, depth + 1))};
  }
  assertKeys(v, ['copula', 'subject', 'predicate']);
  return {copula: decodeCopula(v.copula, true), subject: decodePattern(v.subject), predicate: decodePattern(v.predicate)};
}
function decodeDefinition(v: unknown): Definition {
  if (!isObj(v)) invalidStruct();
  assertKeys(v, ['id', 'name', 'parentId', 'conditions', 'outputVariables', 'outputMode']);
  if (typeof v.id !== 'string' || typeof v.name !== 'string' || !Array.isArray(v.conditions)) invalidStruct();
  const parentId = v.parentId === undefined || v.parentId === null ? null : typeof v.parentId === 'string' ? v.parentId : invalidStruct();
  const outputVariables = v.outputVariables === undefined || v.outputVariables === null ? null
    : Array.isArray(v.outputVariables) && v.outputVariables.every(x => typeof x === 'string') ? [...v.outputVariables as string[]] : invalidStruct();
  const outputMode = v.outputMode === undefined || v.outputMode === null ? null : v.outputMode === 'all' ? 'all' : invalidStruct();
  return {id: v.id, name: v.name, parentId, conditions: v.conditions.map(c => decodeCondition(c)), outputVariables, outputMode};
}
export function decodeNalContent(v: unknown): NalQueryContent {
  if (!isObj(v)) invalidStruct();
  assertKeys(v, ['definitions', 'cache', 'legacyImported']);
  if (!Array.isArray(v.definitions) || typeof v.legacyImported !== 'boolean') invalidStruct();
  return {
    definitions: v.definitions.map(decodeDefinition),
    cache: v.cache === undefined ? null : (v.cache as JsonValue),
    legacyImported: v.legacyImported,
  };
}
function encodeDefinition(d: Definition): JsonValue {
  return {
    id: d.id,
    name: d.name,
    ...(d.parentId === null ? {} : {parentId: d.parentId}),
    conditions: d.conditions as unknown as JsonValue,
    ...(d.outputVariables === null ? {} : {outputVariables: [...d.outputVariables]}),
    ...(d.outputMode === null ? {} : {outputMode: d.outputMode}),
  };
}
export function decodeStoredNalRow(revision: bigint, definitionsJson: string, cacheJson: string | null, legacyImported: boolean): JsonValue {
  if (revision < 0n || revision > BigInt(Number.MAX_SAFE_INTEGER)) invalidStruct();
  let definitions: readonly Definition[];
  let cache: JsonValue | null;
  try {
    const parsed = JSON.parse(definitionsJson) as unknown;
    if (!Array.isArray(parsed)) invalidStruct();
    definitions = parsed.map(decodeDefinition);
    cache = cacheJson === null ? null : (JSON.parse(cacheJson) as JsonValue);
    assertNalCacheV1Safe(cacheJson);
  } catch (cause) {
    if (cause instanceof BackendFailure) throw cause;
    invalidStruct();
  }
  return {
    revision: Number(revision),
    definitions: definitions.map(encodeDefinition),
    cache,
    legacyImported,
  };
}
const utf8Len = (s: string): number => Buffer.byteLength(s, 'utf8');
const validId = (s: string): boolean => s.trim() !== '' && utf8Len(s) <= 800;
function validPattern(p: Pattern, depth: number, budget: {value: number}): boolean {
  if (depth > 12 || budget.value === 0) return false; budget.value--;
  switch (p.kind) {
    case 'concept': case 'paper': return validId(p.id);
    case 'variable': return validId(p.name);
    case 'product': case 'conjunction': case 'disjunction': return p.terms.length >= 2 && p.terms.length <= 16 && p.terms.every(t => validPattern(t, depth + 1, budget));
    case 'statement': return validPattern(p.subject, depth + 1, budget) && validPattern(p.predicate, depth + 1, budget);
  }
}
function collectVars(p: Pattern, names: Set<string>): void {
  if (p.kind === 'variable') names.add(p.name);
  else if ('terms' in p) p.terms.forEach(t => collectVars(t, names));
  else if (p.kind === 'statement') {collectVars(p.subject, names); collectVars(p.predicate, names);}
}
function validCondition(c: Condition, depth: number, budget: {value: number}): boolean {
  if (depth > 12 || budget.value === 0) return false; budget.value--;
  if (isGroup(c)) return c.children.length >= 1 && c.children.length <= 16 && c.children.every(ch => validCondition(ch, depth + 1, budget));
  return validPattern(c.subject, 0, budget) && validPattern(c.predicate, 0, budget);
}
const leaves = (c: Condition): number => isGroup(c) ? c.children.reduce((s, ch) => s + leaves(ch), 0) : 1;
const leafCount = (d: Definition): number => d.conditions.reduce((s, c) => s + leaves(c), 0);
function condVars(c: Condition, names: Set<string>): void {
  if (isGroup(c)) c.children.forEach(ch => condVars(ch, names));
  else {collectVars(c.subject, names); collectVars(c.predicate, names);}
}
export function prepareNalSavePlan(value: NalQueryContent): {readonly definitionsJson: string; readonly cacheJson: string | null; readonly legacyImported: boolean} {
  const {definitions} = value, ids = new Set<string>(), budget = {value: 16_000};
  const encodedDefs = definitions.map(encodeDefinition);
  const definitionsJson = JSON.stringify(encodedDefs);
  const cacheJson = value.cache === null ? null : JSON.stringify(value.cache);
  if (definitions.length > 100 || utf8Len(definitionsJson) + (cacheJson === null ? 0 : utf8Len(cacheJson)) > 32 * 1024 * 1024) {
    throw new BackendFailure('invalid_input', '查询缓存过大');
  }
  for (const def of definitions) {
    if (!validId(def.id) || ids.has(def.id) || def.name.trim() === '' || [...def.name].length > 200
      || def.conditions.length < 1 || def.conditions.length > 16
      || !def.conditions.every(c => validCondition(c, 0, budget)) || leafCount(def) > 16) {
      throw new BackendFailure('invalid_input', '查询集合格式无效');
    }
    ids.add(def.id);
  }
  for (const def of definitions) {
    const seen = new Set<string>(), names = new Set<string>(); let count = 0; let current: Definition | undefined = def;
    while (current !== undefined) {
      current.conditions.forEach(c => condVars(c, names)); count += leafCount(current);
      if (seen.has(current.id) || seen.size >= 16 || count > 16) throw new BackendFailure('invalid_input', '查询目录存在循环或超过 16 个条件');
      seen.add(current.id);
      if (current.parentId === null) break;
      current = definitions.find(item => item.id === current!.parentId);
      if (current === undefined) throw new BackendFailure('invalid_input', '上级查询已不存在');
    }
    if (def.outputVariables !== null && (new Set(def.outputVariables).size !== def.outputVariables.length || def.outputVariables.some(n => !names.has(n)))) {
      throw new BackendFailure('invalid_input', '输出变量无效，请从语句中选择');
    }
  }
  return {definitionsJson, cacheJson, legacyImported: value.legacyImported};
}
