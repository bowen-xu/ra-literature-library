import {createHash, randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {
  BackendFailure,
  type DataValue,
  type JsonValue,
  type OperationContext,
} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {encodeCanonicalJsonValue, type JsonValue as WireJsonValue} from '@research-assistant/workbench-backend-sdk/json-wire';
import type {EvidenceQuote} from '@research-assistant/workbench-backend-sdk/candidate-contracts';
import {validateEditableTemplate} from './editable-template.mts';
import {selectUnreviewedFields} from './review-selection.mts';
import {validateStructured} from './structured-validation.mts';

export type Row = readonly DataValue[];

export interface ValidationIssue {
  readonly path: string;
  readonly code: string;
  readonly message: string;
}

export interface TemplateRef {
  readonly resourceId: string;
  readonly revision: number;
}

export interface StructuredDraft {
  id: string;
  resourceId: string;
  baseRevision: number;
  revision: number;
  content: string;
  contentHash: string;
  creatorConversationId: string | null;
  errors: ValidationIssue[];
}

export interface StructuredResourceRecord {
  id: string;
  kind: string;
  paperId: string | null;
  sourceUri: string;
  title: string;
  revision: number;
  content: JsonValue;
  reviewBaseline: JsonValue;
  pendingFieldIds: string[];
  reviewedFieldIds: string[];
  templateRef: TemplateRef | null;
  draft: StructuredDraft | null;
}

export interface StructuredReceipt {
  readonly requestId: string;
  readonly resourceId: string;
  readonly revision: number;
  readonly contentHash: string;
}

export interface StructuredWriteResultRecord {
  readonly status: 'applied' | 'invalid' | 'conflict';
  readonly resource: StructuredResourceRecord;
  readonly draft: StructuredDraft | null;
  readonly errors: ValidationIssue[];
  readonly receipt: StructuredReceipt | null;
}

export interface EvidenceItemRecord {
  readonly id: string;
  readonly citationKey: string;
  readonly ordinal: number;
  readonly anchorId: string;
  readonly paperId: string;
  readonly paperTitle: string;
  readonly attachmentId: string;
  readonly contentSha256: string;
  readonly pageIndex: number;
  readonly pageLabel: string | null;
  readonly quoteExact: string;
  readonly quotePrefix: string;
  readonly quoteSuffix: string;
  readonly contextText: string;
  readonly relationKind: string;
  readonly validationStatus: string;
  readonly currentAnchorStatus: string;
  readonly createdAt: string;
}

export interface LegacyPresentation {
  readonly fields: readonly {readonly candidateId: string; readonly fieldId: string}[];
  readonly hiddenUnitIds: readonly string[];
}

const GENERIC_FIELDS = ['research_question', 'approach', 'key_result', 'conclusion', 'limitation', 'open_question'] as const;

export const textParam = (value: string): DataValue => ({kind: 'text', value});
export const nullableTextParam = (value: string | null): DataValue =>
  value === null ? {kind: 'null', value: null} : {kind: 'text', value};
export const intParam = (value: number): DataValue => ({kind: 'integer', value: BigInt(value)});
export const nullableIntParam = (value: number | null): DataValue =>
  value === null ? {kind: 'null', value: null} : {kind: 'integer', value: BigInt(value)};

const compareUtf8 = (left: string, right: string): number => Buffer.compare(Buffer.from(left), Buffer.from(right));
export const sortedStrings = (values: Iterable<string>): string[] => [...values].sort(compareUtf8);

function promoteSafeIntegers(value: JsonValue): WireJsonValue {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && !Object.is(value, -0) ? BigInt(value) : value;
  }
  if (Array.isArray(value)) return value.map(promoteSafeIntegers);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, WireJsonValue> = {};
    for (const [k, v] of Object.entries(value)) out[k] = promoteSafeIntegers(v);
    return out;
  }
  return value;
}

export function canonicalJson(value: JsonValue): string {
  return Buffer.from(encodeCanonicalJsonValue(promoteSafeIntegers(value))).toString('utf8');
}

export function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function parseJson(raw: string): JsonValue {
  try {
    return JSON.parse(raw) as JsonValue;
  } catch {
    throw new BackendFailure('invalid_input', '结构化资源存储格式无效');
  }
}

export function asObject(value: JsonValue | undefined): Record<string, JsonValue> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, JsonValue>
    : null;
}

export function asArray(value: JsonValue | undefined): JsonValue[] | null {
  return Array.isArray(value) ? value : null;
}

export function asString(value: JsonValue | undefined): string | null {
  return typeof value === 'string' ? value : null;
}

export function fieldOf(value: JsonValue | undefined, key: string): JsonValue | undefined {
  const obj = asObject(value);
  return obj === null ? undefined : obj[key];
}

export function rowText(row: Row, index: number, label: string): string {
  const cell = row[index];
  if (cell?.kind !== 'text') throw new BackendFailure('storage_error', `结构化资源列 ${label}[${index}] 类型无效`);
  return cell.value;
}

export function rowOptText(row: Row, index: number, label: string): string | null {
  const cell = row[index];
  if (cell === undefined || cell.kind === 'null') return null;
  if (cell.kind !== 'text') throw new BackendFailure('storage_error', `结构化资源列 ${label}[${index}] 类型无效`);
  return cell.value;
}

export function rowInt(row: Row, index: number, label: string): number {
  const cell = row[index];
  if (cell?.kind !== 'integer') throw new BackendFailure('storage_error', `结构化资源列 ${label}[${index}] 类型无效`);
  return Number(cell.value);
}

export function rowOptInt(row: Row, index: number, label: string): number | null {
  const cell = row[index];
  if (cell === undefined || cell.kind === 'null') return null;
  if (cell.kind !== 'integer') throw new BackendFailure('storage_error', `结构化资源列 ${label}[${index}] 类型无效`);
  return Number(cell.value);
}

export function rowBool(row: Row, index: number, label: string): boolean {
  return rowInt(row, index, label) !== 0;
}

export function resourceUri(paperId: string | null, id: string): string {
  return paperId !== null
    ? `source://library/${encodeURIComponent(paperId)}/${encodeURIComponent(id)}`
    : `source://agents/skills/edit-structured-resources/assets/reading/${encodeURIComponent(`${id}.json`)}`;
}

export function serializeDraft(draft: StructuredDraft): JsonValue {
  return {
    id: draft.id,
    resourceId: draft.resourceId,
    baseRevision: draft.baseRevision,
    revision: draft.revision,
    content: draft.content,
    contentHash: draft.contentHash,
    ...(draft.creatorConversationId !== null ? {creatorConversationId: draft.creatorConversationId} : {}),
    errors: draft.errors.map(issue => ({path: issue.path, code: issue.code, message: issue.message})),
  };
}

export function serializeResource(resource: StructuredResourceRecord): JsonValue {
  return {
    id: resource.id,
    kind: resource.kind,
    ...(resource.paperId !== null ? {paperId: resource.paperId} : {}),
    sourceUri: resource.sourceUri,
    title: resource.title,
    revision: resource.revision,
    content: resource.content,
    reviewBaseline: resource.reviewBaseline,
    pendingFieldIds: [...resource.pendingFieldIds],
    reviewedFieldIds: [...resource.reviewedFieldIds],
    ...(resource.templateRef !== null ? {templateRef: {resourceId: resource.templateRef.resourceId, revision: resource.templateRef.revision}} : {}),
    ...(resource.draft !== null ? {draft: serializeDraft(resource.draft)} : {}),
  };
}

export function serializeWriteResult(result: StructuredWriteResultRecord): JsonValue {
  return {
    status: result.status,
    resource: serializeResource(result.resource),
    ...(result.draft !== null ? {draft: serializeDraft(result.draft)} : {}),
    errors: result.errors.map(issue => ({path: issue.path, code: issue.code, message: issue.message})),
    ...(result.receipt !== null ? {receipt: {
      requestId: result.receipt.requestId,
      resourceId: result.receipt.resourceId,
      revision: result.receipt.revision,
      contentHash: result.receipt.contentHash,
    }} : {}),
  };
}

// --- Content field diffing & replacement (faithful to Core content.mts) ---

function contentEntries(value: JsonValue): JsonValue[] | null {
  const obj = asObject(value);
  if (obj === null) return null;
  const entries = Object.hasOwn(obj, 'fields') ? obj.fields : obj.claims;
  return Array.isArray(entries) ? entries : null;
}

function entryId(value: JsonValue): string | null {
  const obj = asObject(value);
  if (obj === null) return null;
  const identity = Object.hasOwn(obj, 'field') ? obj.field : obj.id;
  return typeof identity === 'string' ? identity : null;
}

export function contentFields(content: JsonValue): Map<string, JsonValue> {
  if (content === null) return new Map();
  const entries = contentEntries(content);
  if (entries === null) return new Map([['content', structuredClone(content)]]);
  const result = new Map<string, JsonValue>();
  for (const entry of entries) {
    const key = entryId(entry);
    if (key !== null) result.set(key, structuredClone(entry));
  }
  const retained = asObject(content)?.retainedFields;
  if (Array.isArray(retained)) {
    for (const entry of retained) {
      const key = entryId(entry);
      if (key !== null) result.set(`$retained:${key}`, structuredClone(entry));
    }
  }
  const metadata = structuredClone(content);
  const metaObj = asObject(metadata);
  if (metaObj !== null) {
    delete metaObj.fields;
    delete metaObj.claims;
    delete metaObj.retainedFields;
  }
  result.set('$metadata', metadata);
  result.set('$order', entries.flatMap(entry => {
    const value = entryId(entry);
    return value === null ? [] : [value];
  }));
  return new Map([...result].sort(([a], [b]) => compareUtf8(a, b)));
}

export function pendingFields(current: JsonValue, baseline: JsonValue): string[] {
  const left = contentFields(current);
  const right = contentFields(baseline);
  return [...new Set([...left.keys(), ...right.keys()])]
    .sort(compareUtf8)
    .filter(key => left.has(key) !== right.has(key) || !isDeepStrictEqual(left.get(key), right.get(key)));
}

export function replaceContentFields(target: JsonValue, source: JsonValue, ids: readonly string[], baseline: boolean): JsonValue {
  if (ids.includes('content')) return structuredClone(source);
  if (target === null) {
    if (source === null) return null;
    target = {[Object.hasOwn(asObject(source) ?? {}, 'claims') ? 'claims' : 'fields']: []};
  }
  let value = structuredClone(target);
  const key = Object.hasOwn(asObject(value) ?? {}, 'claims') ? 'claims' : 'fields';
  if (ids.includes('$metadata')) {
    const previous = asObject(value);
    const entries = structuredClone(previous?.[key] ?? []);
    const retained = previous?.retainedFields;
    const metadata = source === null ? {} : structuredClone(source);
    const current = asObject(metadata);
    if (current !== null) {
      delete current.claims;
      delete current.fields;
      delete current.retainedFields;
      current[key] = entries;
      if (retained !== undefined) current.retainedFields = structuredClone(retained);
    }
    value = metadata;
  }
  const sourceFields = contentFields(source);
  const current = asObject(value);
  for (const field of ids.filter(k => k.startsWith('$retained:')).map(k => k.slice(10))) {
    if (current === null) throw new BackendFailure('invalid_input', '结构化资源必须是对象');
    current.retainedFields ??= [];
    if (!Array.isArray(current.retainedFields)) throw new BackendFailure('invalid_input', 'retainedFields 必须为数组');
    const entries = current.retainedFields;
    const pos = entries.findIndex(entry => entryId(entry) === field);
    const saved = sourceFields.get(`$retained:${field}`);
    if (pos >= 0 && saved !== undefined) entries[pos] = structuredClone(saved);
    else if (pos >= 0) entries.splice(pos, 1);
    else if (saved !== undefined) entries.push(structuredClone(saved));
  }
  const orderValue = sourceFields.get('$order');
  const order = Array.isArray(orderValue) ? orderValue : [];
  const sourceKey = source === null
    ? (key === 'claims' ? 'id' : 'field')
    : (Object.hasOwn(asObject(source) ?? {}, 'claims') ? 'id' : 'field');
  const entries = asObject(value)?.[key];
  if (!Array.isArray(entries)) return value;
  if (ids.includes('$order')) {
    for (const field of order) {
      if (typeof field === 'string' && entries.every(entry => entryId(entry) !== field) && baseline) {
        entries.push({[sourceKey]: field});
      }
    }
    entries.sort((a, b) => {
      const idx = (entry: JsonValue) => {
        const pos = order.findIndex(v => typeof v === 'string' && v === entryId(entry));
        return pos < 0 ? Number.MAX_SAFE_INTEGER : pos;
      };
      return idx(a) - idx(b);
    });
  }
  for (const field of ids.filter(f => !f.startsWith('$'))) {
    const pos = entries.findIndex(entry => entryId(entry) === field);
    const saved = sourceFields.get(field);
    if (pos >= 0 && saved !== undefined) entries[pos] = structuredClone(saved);
    else if (pos >= 0) entries.splice(pos, 1);
    else if (saved !== undefined) {
      const sourcePos = order.findIndex(v => v === field);
      let insertAt = entries.length;
      if (sourcePos >= 0) {
        for (const following of order.slice(sourcePos + 1)) {
          const found = entries.findIndex(entry => entryId(entry) === following);
          if (found >= 0) { insertAt = found; break; }
        }
      }
      entries.splice(insertAt, 0, structuredClone(saved));
    }
  }
  return value;
}

// --- Retention & reframing (faithful to Core retention.mts) ---

function retainedFieldId(value: JsonValue): string {
  const id = asString(fieldOf(value, 'field'));
  if (id === null || id.length === 0) throw '保留字段缺少有效field身份';
  return id;
}

function retainedList(value: JsonValue): JsonValue[] {
  const fields = value === null ? undefined : fieldOf(value, 'retainedFields');
  if (fields === undefined) return [];
  if (!Array.isArray(fields)) throw 'retainedFields必须为字段数组';
  return structuredClone(fields);
}

export function preserveRetained(previous: JsonValue, proposed: JsonValue): void {
  const old = retainedList(previous);
  const existing = new Set(old.map(retainedFieldId));
  const values = retainedList(proposed);
  const ids = new Set<string>();
  for (const value of values) {
    const id = retainedFieldId(value);
    if (!existing.has(id)) throw '不能新建保留字段；字段结构变更必须通过模板确认';
    if (ids.has(id) || !['filled', 'partial', 'not_found'].includes(asString(fieldOf(value, 'status')) ?? '') || !Array.isArray(fieldOf(value, 'statements'))) {
      throw '保留字段身份重复或正文结构无效';
    }
    ids.add(id);
  }
  for (const value of old) {
    const id = retainedFieldId(value);
    if (!ids.has(id)) {
      ids.add(id);
      values.push(value);
    }
  }
  const active = new Set((asArray(fieldOf(proposed, 'fields')) ?? []).flatMap(f => {
    const id = asString(fieldOf(f, 'field'));
    return id === null ? [] : [id];
  }));
  if (values.some(value => active.has(retainedFieldId(value)))) throw '现行字段与保留字段不能使用相同身份';
  if (values.length !== 0 || fieldOf(proposed, 'retainedFields') !== undefined) {
    const obj = asObject(proposed);
    if (obj === null) throw '结构化阅读必须是JSON对象';
    obj.retainedFields = values;
  }
}

export function remapKeys(resource: StructuredResourceRecord, keys: readonly string[]): string[] {
  const value = resource.content;
  const collect = (key: string) => new Set((asArray(fieldOf(value, key)) ?? []).flatMap(item => {
    const id = asString(fieldOf(item, 'field'));
    return id === null ? [] : [id];
  }));
  const active = collect('fields');
  const inactive = collect('retainedFields');
  return keys.map(key => {
    const id = key.startsWith('$retained:') ? key.slice(10) : key;
    return inactive.has(id) ? `$retained:${id}` : active.has(id) ? id : key;
  });
}

export function reframeResource(resource: StructuredResourceRecord, template: StructuredResourceRecord): void {
  const definitions = template.content === null ? null : asArray(fieldOf(template.content, 'fields'));
  if (definitions === null) throw new BackendFailure('invalid_input', '采用的模板缺少字段定义');
  const snapshotFields = structuredClone(definitions);
  for (const fieldDef of snapshotFields) {
    const obj = asObject(fieldDef);
    if (obj === null) throw new BackendFailure('invalid_input', '模板字段定义必须为对象');
    obj.claimIds = [];
  }
  const snapshot: JsonValue = {templateResourceId: template.id, templateResourceRevision: template.revision, fields: snapshotFields};
  const reframeOne = (option: JsonValue): JsonValue => {
    if (option === null) return null;
    const value = structuredClone(option);
    const active = asArray(fieldOf(value, 'fields'));
    if (active === null) throw new BackendFailure('invalid_input', '原结构化阅读字段无效');
    let archived: JsonValue[];
    try { archived = retainedList(value); } catch (cause) { throw new BackendFailure('invalid_input', String(cause)); }
    const byId = new Map<string, JsonValue>();
    try {
      for (const fieldItem of [...archived, ...active]) byId.set(retainedFieldId(fieldItem), structuredClone(fieldItem));
    } catch (cause) { throw new BackendFailure('invalid_input', String(cause)); }
    const nextActive: JsonValue[] = [];
    const nextRetained: JsonValue[] = [];
    for (const def of definitions) {
      const id = asString(fieldOf(def, 'id'));
      if (id === null) throw new BackendFailure('invalid_input', '采用的模板字段身份无效');
      nextActive.push(byId.get(id) ?? {field: id, status: 'not_found', statements: []});
      byId.delete(id);
    }
    for (const fieldItem of [...archived, ...active]) {
      let id: string;
      try { id = retainedFieldId(fieldItem); } catch (cause) { throw new BackendFailure('invalid_input', String(cause)); }
      if (byId.has(id)) { nextRetained.push(byId.get(id)!); byId.delete(id); }
    }
    const row = asObject(value);
    if (row === null) throw new BackendFailure('invalid_input', '原结构化阅读必须是JSON对象');
    row.profileId = 'paper_template_v1';
    delete row.profileRefs;
    row.paperTemplate = structuredClone(snapshot);
    row.fields = nextActive;
    if (nextRetained.length !== 0) row.retainedFields = nextRetained;
    else delete row.retainedFields;
    return value;
  };
  resource.content = reframeOne(resource.content);
  resource.reviewBaseline = reframeOne(resource.reviewBaseline);
  resource.reviewedFieldIds = remapKeys(resource, resource.reviewedFieldIds);
  resource.pendingFieldIds = pendingFields(resource.content, resource.reviewBaseline);
}

export function normalizedTemplateFields(value: JsonValue | undefined): JsonValue {
  const clone = structuredClone(value ?? null);
  for (const item of asArray(clone) ?? []) {
    const obj = asObject(item);
    if (obj !== null) delete obj.claimIds;
  }
  return clone;
}

// --- Repository SQL operations over OperationContext ---

function parseStringArray(raw: string): string[] {
  const parsed = parseJson(raw);
  if (!Array.isArray(parsed) || parsed.some(item => typeof item !== 'string')) {
    throw new BackendFailure('storage_error', '结构化资源字符串数组存储格式无效');
  }
  return parsed as string[];
}

function parseIssues(raw: string): ValidationIssue[] {
  const parsed = parseJson(raw);
  if (!Array.isArray(parsed)) throw new BackendFailure('storage_error', '结构化草稿错误列表格式无效');
  return parsed.map(item => {
    const obj = asObject(item);
    if (obj === null || typeof obj.path !== 'string' || typeof obj.code !== 'string' || typeof obj.message !== 'string') {
      throw new BackendFailure('storage_error', '结构化草稿错误条目无效');
    }
    return {path: obj.path, code: obj.code, message: obj.message};
  });
}

export async function ensurePaperResources(context: OperationContext, paperId: string): Promise<void> {
  const activeRows = await context.read('structured-paper-active', [textParam(paperId)]);
  if (activeRows.length === 0 || !rowBool(activeRows[0]!, 0, 'paper-active')) {
    throw new BackendFailure('not_found', '找不到结构化资源');
  }
  for (const [kind, title] of [['portrait', '文献画像'], ['structuredReading', '结构化阅读']] as const) {
    await context.write('structured-ensure-paper-resource', [textParam(randomUUID()), textParam(kind), textParam(paperId), textParam(title)]);
  }
}

export async function getHeader(context: OperationContext, id: string): Promise<StructuredResourceRecord> {
  const rows = await context.read('structured-get-header', [textParam(id)]);
  if (rows.length === 0) throw new BackendFailure('not_found', '找不到结构化资源');
  const row = rows[0]!;
  const paperId = rowOptText(row, 2, 'get-header');
  return {
    id: rowText(row, 0, 'get-header'),
    kind: rowText(row, 1, 'get-header'),
    paperId,
    sourceUri: resourceUri(paperId, rowText(row, 0, 'get-header')),
    title: rowText(row, 3, 'get-header'),
    revision: rowInt(row, 4, 'get-header'),
    content: null,
    reviewBaseline: null,
    pendingFieldIds: [],
    reviewedFieldIds: [],
    templateRef: null,
    draft: null,
  };
}

export async function getResource(context: OperationContext, id: string): Promise<StructuredResourceRecord> {
  const rows = await context.read('structured-get', [textParam(id)]);
  if (rows.length === 0) throw new BackendFailure('not_found', '找不到结构化资源');
  const row = rows[0]!;
  const resourceId = rowText(row, 0, 'get');
  const kind = rowText(row, 1, 'get');
  const paperId = rowOptText(row, 2, 'get');
  const title = rowText(row, 3, 'get');
  const revision = rowInt(row, 4, 'get');
  const rawContent = rowOptText(row, 5, 'get');
  const rawBaseline = rowOptText(row, 6, 'get');
  const reviewedFieldIds = parseStringArray(rowText(row, 7, 'get'));
  const templateId = rowOptText(row, 8, 'get');
  const templateRevision = rowOptInt(row, 9, 'get');
  const content = rawContent === null ? null : parseJson(rawContent);
  const reviewBaseline = rawBaseline === null ? null : parseJson(rawBaseline);
  return {
    id: resourceId,
    kind,
    paperId,
    sourceUri: resourceUri(paperId, resourceId),
    title,
    revision,
    content,
    reviewBaseline,
    pendingFieldIds: pendingFields(content, reviewBaseline),
    reviewedFieldIds,
    templateRef: templateId !== null && templateRevision !== null ? {resourceId: templateId, revision: templateRevision} : null,
    draft: null,
  };
}

export async function findByPaper(context: OperationContext, paperId: string, kind: string): Promise<StructuredResourceRecord> {
  const rows = await context.read('structured-find-by-paper', [textParam(paperId), textParam(kind)]);
  if (rows.length === 0) throw new BackendFailure('not_found', '找不到结构化资源');
  return getResource(context, rowText(rows[0]!, 0, 'find-by-paper'));
}

export async function getVersion(context: OperationContext, id: string, revision: number): Promise<StructuredResourceRecord> {
  const resource = await getHeader(context, id);
  const rows = await context.read('structured-get-version', [textParam(id), intParam(revision)]);
  if (rows.length === 0) throw new BackendFailure('not_found', '找不到结构化资源');
  const row = rows[0]!;
  const rawContent = rowOptText(row, 0, 'get-version');
  const rawBaseline = rowOptText(row, 1, 'get-version');
  const reviewedFieldIds = parseStringArray(rowText(row, 2, 'get-version'));
  const templateId = rowOptText(row, 3, 'get-version');
  const templateRevision = rowOptInt(row, 4, 'get-version');
  resource.revision = revision;
  resource.content = rawContent === null ? null : parseJson(rawContent);
  resource.reviewBaseline = rawBaseline === null ? null : parseJson(rawBaseline);
  resource.reviewedFieldIds = reviewedFieldIds;
  resource.pendingFieldIds = pendingFields(resource.content, resource.reviewBaseline);
  resource.templateRef = templateId !== null && templateRevision !== null ? {resourceId: templateId, revision: templateRevision} : null;
  return resource;
}

export async function getDraft(context: OperationContext, resourceId: string, conversationId: string | null): Promise<StructuredDraft | null> {
  const rows = await context.read('structured-get-draft', [textParam(resourceId), textParam(conversationId ?? 'human')]);
  if (rows.length === 0) return null;
  const row = rows[0]!;
  return {
    id: rowText(row, 0, 'get-draft'),
    resourceId: rowText(row, 1, 'get-draft'),
    baseRevision: rowInt(row, 2, 'get-draft'),
    revision: rowInt(row, 3, 'get-draft'),
    content: rowText(row, 4, 'get-draft'),
    contentHash: rowText(row, 5, 'get-draft'),
    creatorConversationId: rowOptText(row, 6, 'get-draft'),
    errors: parseIssues(rowText(row, 7, 'get-draft')),
  };
}

export async function attachLatestDraft(context: OperationContext, resource: StructuredResourceRecord): Promise<void> {
  const ownerRows = await context.read('structured-latest-draft-owner', [textParam(resource.id)]);
  if (ownerRows.length > 0) {
    resource.draft = await getDraft(context, resource.id, rowOptText(ownerRows[0]!, 0, 'latest-draft-owner'));
  }
}

export async function listResources(context: OperationContext, paperId: string | null): Promise<StructuredResourceRecord[]> {
  const idRows = await context.read('structured-list-ids', [nullableTextParam(paperId)]);
  const out: StructuredResourceRecord[] = [];
  for (const row of idRows) {
    const resource = await getResource(context, rowText(row, 0, 'list-ids'));
    out.push(resource);
  }
  return out;
}

// --- Provenance & Evidence ---

export async function getFieldSources(context: OperationContext, resourceId: string, revision: number, fieldId: string): Promise<string[]> {
  const rows = await context.read('structured-field-sources-list', [textParam(resourceId), intParam(revision), textParam(fieldId)]);
  return rows.map(row => rowText(row, 0, 'field-sources-list'));
}

export async function setFieldSources(context: OperationContext, resourceId: string, revision: number, fieldId: string, sources: readonly string[]): Promise<void> {
  await context.write('structured-field-sources-delete', [textParam(resourceId), intParam(revision), textParam(fieldId)]);
  for (const source of sources) {
    await context.write('structured-field-sources-insert', [textParam(resourceId), intParam(revision), textParam(fieldId), textParam(source)]);
  }
}

function matchingFieldKey(fields: Map<string, JsonValue>, fieldId: string, value: JsonValue): string | null {
  if (fields.has(fieldId) && isDeepStrictEqual(fields.get(fieldId), value)) return fieldId;
  const alias = fieldId.startsWith('$retained:') ? fieldId.slice(10) : `$retained:${fieldId}`;
  return fields.has(alias) && isDeepStrictEqual(fields.get(alias), value) ? alias : null;
}

export async function persistFieldProvenance(
  context: OperationContext,
  resource: StructuredResourceRecord,
  explicit: string | null,
  fallback: string | null,
): Promise<void> {
  if (resource.kind === 'readingTemplate') return;
  const historyRows = await context.read('structured-revisions-before', [textParam(resource.id), intParam(resource.revision)]);
  const history = historyRows.map(row => [rowInt(row, 0, 'rev-before'), rowOptText(row, 1, 'rev-before'), rowOptText(row, 2, 'rev-before')] as const);
  for (const [fieldId, value] of contentFields(resource.content)) {
    let sources: string[] = [];
    for (const [rev, raw, source] of history) {
      const previous = contentFields(raw === null ? null : parseJson(raw));
      const key = matchingFieldKey(previous, fieldId, value);
      if (explicit !== null && key === null) break;
      if (key !== null) {
        sources = await getFieldSources(context, resource.id, rev, key);
        if (sources.length === 0 && source !== null) sources.push(source);
        break;
      }
    }
    if (sources.length === 0 && explicit === null && history.length !== 0) {
      sources = await getFieldSources(context, resource.id, history[0]![0], fieldId);
    }
    if (sources.length === 0 && (explicit ?? fallback) !== null) {
      sources.push((explicit ?? fallback)!);
    }
    await setFieldSources(context, resource.id, resource.revision, fieldId, sources);
  }
}

export async function persistRevision(
  context: OperationContext,
  resource: StructuredResourceRecord,
  editor: string,
  requestedSource: string | null,
  protectedFields: readonly string[],
): Promise<void> {
  const encodedContent = resource.content === null ? null : canonicalJson(resource.content);
  const encodedBaseline = resource.reviewBaseline === null ? null : canonicalJson(resource.reviewBaseline);
  const encodedReviewed = canonicalJson(resource.reviewedFieldIds);
  const encodedProtected = canonicalJson([...protectedFields]);
  let inherited: string | null = null;
  if (requestedSource === null) {
    const rows = await context.read('structured-latest-source-snapshot', [textParam(resource.id)]);
    inherited = rows.length > 0 ? rowOptText(rows[0]!, 0, 'latest-source') : null;
  }
  const source = requestedSource ?? inherited;
  await context.write('structured-update-resource', [
    textParam(resource.id),
    intParam(resource.revision),
    nullableTextParam(encodedContent),
    nullableTextParam(encodedBaseline),
    textParam(encodedReviewed),
    textParam(encodedProtected),
    nullableTextParam(resource.templateRef?.resourceId ?? null),
    nullableIntParam(resource.templateRef?.revision ?? null),
  ]);
  await context.write('structured-insert-revision', [
    textParam(resource.id),
    intParam(resource.revision),
    nullableTextParam(encodedContent),
    nullableTextParam(encodedBaseline),
    textParam(encodedReviewed),
    textParam(encodedProtected),
    textParam(editor),
    nullableTextParam(source),
    nullableTextParam(resource.templateRef?.resourceId ?? null),
    nullableIntParam(resource.templateRef?.revision ?? null),
  ]);
  await persistFieldProvenance(context, resource, requestedSource, source);
}

export async function fieldSourcesForValidation(
  context: OperationContext,
  resource: StructuredResourceRecord,
  value: JsonValue,
  explicit: string | null,
): Promise<Map<string, string[]>> {
  const old = contentFields(resource.content);
  const output = new Map<string, string[]>();
  let allVersions: readonly (readonly [number, string | null, string | null])[] | null = null;
  for (const [fieldId, current] of contentFields(value)) {
    const changed = !old.has(fieldId) || !isDeepStrictEqual(old.get(fieldId), current);
    let sources: string[];
    if (explicit !== null && changed) {
      sources = [explicit];
    } else {
      sources = await getFieldSources(context, resource.id, resource.revision, fieldId);
      if (changed) {
        if (allVersions === null) {
          const rows = await context.read('structured-revisions-all', [textParam(resource.id)]);
          allVersions = rows.map(row => [rowInt(row, 0, 'rev-all'), rowOptText(row, 1, 'rev-all'), rowOptText(row, 2, 'rev-all')] as const);
        }
        for (const [rev, raw, source] of allVersions) {
          const key = matchingFieldKey(contentFields(raw === null ? null : parseJson(raw)), fieldId, current);
          if (key !== null) {
            sources = await getFieldSources(context, resource.id, rev, key);
            if (sources.length === 0 && source !== null) sources.push(source);
            break;
          }
        }
      }
      if (sources.length === 0 && explicit !== null) sources.push(explicit);
    }
    output.set(fieldId, sources);
  }
  return output;
}

function anchorStatus(current: string, frozen: string): string {
  return current.length === 0 ? 'missing' : current !== frozen ? 'stale' : 'page_level';
}

function makeEvidenceItem(paperId: string, id: string, attachmentId: string, contentSha256: string, pageIndex: number, quoteExact: string): EvidenceItemRecord {
  return {
    id, citationKey: id, ordinal: 0, anchorId: '', paperId, paperTitle: '',
    attachmentId, contentSha256, pageIndex, pageLabel: null, quoteExact,
    quotePrefix: '', quoteSuffix: '', contextText: '', relationKind: 'context',
    validationStatus: 'valid', currentAnchorStatus: 'page_level', createdAt: '',
  };
}

export async function loadExplicitEvidence(context: OperationContext, paperId: string, source: string): Promise<EvidenceItemRecord[]> {
  if (source.startsWith('anchor:')) {
    const anchor = source.slice('anchor:'.length);
    const rows = await context.read('structured-evidence-anchor', [textParam(anchor), textParam(paperId)]);
    if (rows.length === 0) throw new BackendFailure('invalid_input', '原文锚点不存在或属于其他文献');
    const row = rows[0]!;
    const sha = rowText(row, 1, 'anchor');
    const currentSha = rowText(row, 6, 'anchor');
    return [{
      ...makeEvidenceItem(paperId, anchor, rowText(row, 0, 'anchor'), sha, rowInt(row, 2, 'anchor'), rowText(row, 3, 'anchor')),
      anchorId: anchor,
      quotePrefix: rowText(row, 4, 'anchor'),
      quoteSuffix: rowText(row, 5, 'anchor'),
      currentAnchorStatus: anchorStatus(currentSha, sha),
    }];
  }
  const bundleRows = await context.read('structured-evidence-bundle-find', [textParam(source)]);
  if (bundleRows.length > 0) {
    const bundleId = rowText(bundleRows[0]!, 0, 'bundle');
    const itemRows = await context.read('structured-evidence-bundle-items', [textParam(bundleId)]);
    const items: EvidenceItemRecord[] = itemRows.map(row => ({
      id: rowText(row, 0, 'bundle-item'),
      citationKey: rowText(row, 1, 'bundle-item'),
      ordinal: rowInt(row, 2, 'bundle-item'),
      anchorId: rowText(row, 3, 'bundle-item'),
      paperId: rowText(row, 4, 'bundle-item'),
      paperTitle: rowText(row, 5, 'bundle-item'),
      attachmentId: rowText(row, 6, 'bundle-item'),
      contentSha256: rowText(row, 7, 'bundle-item'),
      pageIndex: rowInt(row, 8, 'bundle-item'),
      pageLabel: rowOptText(row, 9, 'bundle-item'),
      quoteExact: rowText(row, 10, 'bundle-item'),
      quotePrefix: rowText(row, 11, 'bundle-item'),
      quoteSuffix: rowText(row, 12, 'bundle-item'),
      contextText: rowText(row, 13, 'bundle-item'),
      relationKind: rowText(row, 14, 'bundle-item'),
      validationStatus: rowText(row, 15, 'bundle-item'),
      currentAnchorStatus: rowText(row, 16, 'bundle-item'),
      createdAt: rowText(row, 17, 'bundle-item'),
    }));
    if (items.some(item => item.paperId !== paperId)) {
      throw new BackendFailure('invalid_input', '冻结来源属于其他文献');
    }
    return items;
  }
  const hashRows = await context.read('reading-evidence-snapshot-hash', [textParam(source), textParam(paperId)]);
  if (hashRows.length === 0) throw new BackendFailure('invalid_input', '冻结来源不存在或属于其他文献');
  const snapRows = await context.read('reading-evidence-snapshot-rows', [textParam(source)]);
  return snapRows.map(row => {
    const sha = rowText(row, 2, 'snap-row');
    const currentSha = rowText(row, 5, 'snap-row');
    return {
      ...makeEvidenceItem(paperId, rowText(row, 0, 'snap-row'), rowText(row, 1, 'snap-row'), sha, rowInt(row, 3, 'snap-row'), rowText(row, 4, 'snap-row')),
      currentAnchorStatus: anchorStatus(currentSha, sha),
    };
  });
}

async function loadEvidenceForSource(context: OperationContext, paperId: string, source: string | null): Promise<EvidenceItemRecord[]> {
  if (source !== null) return loadExplicitEvidence(context, paperId, source);
  const items: EvidenceItemRecord[] = [];
  const latestRows = await context.read('reading-evidence-validation-latest', [textParam(paperId)]);
  if (latestRows.length > 0) {
    const snapId = rowText(latestRows[0]!, 0, 'latest-snap');
    const snapRows = await context.read('reading-evidence-snapshot-rows', [textParam(snapId)]);
    for (const row of snapRows) {
      const sha = rowText(row, 2, 'snap-row');
      const currentSha = rowText(row, 5, 'snap-row');
      items.push({
        ...makeEvidenceItem(paperId, rowText(row, 0, 'snap-row'), rowText(row, 1, 'snap-row'), sha, rowInt(row, 3, 'snap-row'), rowText(row, 4, 'snap-row')),
        currentAnchorStatus: anchorStatus(currentSha, sha),
      });
    }
  }
  const paperRows = await context.read('structured-evidence-paper-items', [textParam(paperId)]);
  for (const row of paperRows) {
    items.push(makeEvidenceItem(paperId, rowText(row, 0, 'paper-ev'), rowText(row, 1, 'paper-ev'), rowText(row, 2, 'paper-ev'), rowInt(row, 3, 'paper-ev'), rowText(row, 4, 'paper-ev')));
  }
  return items;
}

// --- Validation (faithful to Core validation.mts + validation/evidence.mts) ---

function diagnosticExcerpt(text: string, limit: number): string {
  const encoded = JSON.stringify(text);
  const chars = [...encoded];
  const prefix = chars.slice(0, limit).join('');
  return chars.length > limit ? `${prefix}…（已截断，原行 ${[...text].length} 字符）` : prefix;
}

function validateQuoteText(fieldName: string, quote: JsonValue, originals: readonly string[]): void {
  const displayField = diagnosticExcerpt(fieldName, 64);
  const id = diagnosticExcerpt(asString(fieldOf(quote, 'evidenceItemId')) ?? '<非字符串>', 80);
  if (originals.length === 0) {
    throw `字段${displayField}的证据 ID ${id} 不在当前字段允许的原文证据范围内；请重新读取已授权来源，使用工具返回的 evidenceItemId，不要根据页码猜测 ID。`;
  }
  const text = asString(fieldOf(quote, 'quote'));
  if (text === null || !originals.some(original => original.includes(text))) {
    throw `字段${displayField}的证据 ID ${id} 有效，但 quote 不是该证据 quoteExact 的逐字连续子串。提交引文片段：${diagnosticExcerpt(text ?? '<非字符串>', 200)}；对应原文开头片段（不代表最近匹配）：${diagnosticExcerpt(originals[0]!, 200)}。请读取该 ID 对应的 quoteExact 并直接复制，保留空白、换行、断词和字符；勿改写、拼接或只缩成不能支持判断的单词。`;
  }
}

function jsonSyntaxIssue(raw: string): ValidationIssue {
  let position: number | null = null;
  try { JSON.parse(raw); } catch (cause) {
    const text = cause instanceof Error ? cause.message : '';
    const match = /at position ([0-9]+)/u.exec(text);
    if (match !== null) position = Number(match[1]);
    else if (text.startsWith('Unexpected end of JSON input')) position = raw.length;
  }
  if (position === null) return {path: '$', code: 'invalid_json', message: 'JSON 格式无效'};
  const prefix = raw.slice(0, position);
  const line = prefix.split('\n').length;
  const column = Buffer.byteLength(prefix.slice(prefix.lastIndexOf('\n') + 1)) + 1;
  return {path: `line ${line} column ${column}`, code: 'invalid_json', message: `invalid JSON at line ${line} column ${column}`};
}

function separateManualStatements(value: JsonValue, resource: StructuredResourceRecord, human: boolean): boolean {
  if (resource.kind !== 'structuredReading') return false;
  const old = contentFields(resource.content);
  const fields = asArray(fieldOf(value, 'fields'));
  if (fields === null) return false;
  let hasManual = false;
  for (const fieldItem of fields) {
    const fieldId = asString(fieldOf(fieldItem, 'field')) ?? '';
    const status = fieldOf(fieldItem, 'status');
    const statements = asArray(fieldOf(fieldItem, 'statements'));
    if (statements === null) continue;
    const retained: JsonValue[] = [];
    for (const statement of statements) {
      const role = asString(fieldOf(statement, 'epistemicRole')) ?? '';
      const manual = role === 'working_note' || role === 'hypothesis' || role === 'question';
      const prior = old.get(fieldId) ?? old.get(`$retained:${fieldId}`);
      const unchanged = (asArray(fieldOf(prior, 'statements')) ?? []).some(v => isDeepStrictEqual(v, statement));
      if (manual && (human || unchanged)) {
        const id = asString(fieldOf(statement, 'id'));
        const text = asString(fieldOf(statement, 'text'));
        const body = asObject(statement);
        const evidenceIds = asArray(fieldOf(statement, 'evidenceItemIds'));
        if (
          status !== 'filled'
          || id === null || id.length === 0 || Buffer.byteLength(id) > 80
          || text === null || text.trim() === ''
          || body === null
          || Object.keys(body).some(k => !['id', 'text', 'epistemicRole', 'evidenceItemIds', 'evidenceQuotes'].includes(k))
          || evidenceIds === null
          || evidenceIds.some(eid => typeof eid !== 'string' || eid.length === 0 || Buffer.byteLength(eid) > 80)
        ) {
          throw `人工字段${fieldId}的正文或来源格式无效`;
        }
        hasManual = true;
      } else {
        retained.push(statement);
      }
    }
    const row = asObject(fieldItem);
    if (row === null) throw '字段必须为对象';
    row.statements = retained;
    if (retained.length === 0) row.status = 'not_found';
  }
  return hasManual;
}

function validateDomainPayload(kind: string, value: JsonValue, items: readonly EvidenceItemRecord[]): {ok: true; value: JsonValue} | {ok: false; issue: ValidationIssue} {
  const evidence: EvidenceQuote[] = items.map(item => ({citationKey: item.citationKey, quoteExact: item.quoteExact}));
  const target = kind === 'portrait' ? 'portrait' : 'overview';
  const outcome = validateStructured({
    target,
    candidateJson: JSON.stringify(value),
    evidence,
  });
  if (outcome.status === 'validated') {
    return {ok: true, value: JSON.parse(outcome.canonicalJson) as JsonValue};
  }
  if (outcome.error.kind === 'validation') {
    return {ok: false, issue: {path: outcome.error.detail.path, code: 'invalid_content', message: outcome.error.detail.message}};
  }
  return {ok: false, issue: {path: '$', code: 'invalid_content', message: outcome.error.detail}};
}

export async function validateStructuredContent(
  context: OperationContext,
  resource: StructuredResourceRecord,
  raw: string,
  source: string | null,
  human: boolean,
  preserveInactive: boolean,
): Promise<{ok: true; value: JsonValue} | {ok: false; issues: ValidationIssue[]}> {
  let value: JsonValue;
  try { value = JSON.parse(raw) as JsonValue; } catch { return {ok: false, issues: [jsonSyntaxIssue(raw)]}; }
  if (resource.kind === 'portrait' && typeof fieldOf(value, 'coverage') !== 'string') {
    return {ok: false, issues: [{path: '$.coverage', code: 'invalid_type', message: 'coverage 必须是描述实际阅读范围的字符串，不能是对象、数组或 null'}]};
  }
  if (resource.kind === 'structuredReading') {
    if (resource.templateRef === null && (fieldOf(value, 'profileId') === 'paper_template_v1' || fieldOf(value, 'paperTemplate') !== undefined)) {
      return {ok: false, issues: [{path: '$.fields', code: 'template_mismatch', message: '本文阅读模板尚未确认并采用；不能直接使用画像建议中的模板生成或写入正式阅读记录'}]};
    }
    try {
      preserveRetained(preserveInactive ? structuredClone(resource.content) : structuredClone(value), value);
    } catch (cause) {
      return {ok: false, issues: [{path: '$.fields', code: 'template_mismatch', message: String(cause)}]};
    }
  }

  let validated: JsonValue;
  if (resource.kind === 'readingTemplate') {
    const decision = validateEditableTemplate({candidateJson: JSON.stringify(value)});
    if (decision.status !== 'validated') {
      return {ok: false, issues: [{path: '$', code: 'invalid_content', message: decision.message}]};
    }
    validated = JSON.parse(decision.canonicalJson) as JsonValue;
  } else {
    const paperId = resource.paperId ?? '';
    const fieldSources = await fieldSourcesForValidation(context, resource, value, source);
    // Validate per-field sources & verbatim quotes
    const evidenceCache = new Map<string, EvidenceItemRecord[]>();
    const loadCached = async (src: string | null): Promise<EvidenceItemRecord[]> => {
      const cacheKey = src ?? '__default__';
      let cached = evidenceCache.get(cacheKey);
      if (cached === undefined) {
        cached = await loadEvidenceForSource(context, paperId, src);
        evidenceCache.set(cacheKey, cached);
      }
      return cached;
    };
    for (const [key, fieldValue] of contentFields(value)) {
      const [collection, identity] = resource.kind === 'portrait' ? ['claims', 'id'] : ['fields', 'field'];
      const pos = (asArray(fieldOf(value, collection)) ?? []).findIndex(item => fieldOf(item, identity) === key);
      const basePath = `$.${collection}[${pos < 0 ? 0 : pos}]`;
      let evidence: EvidenceItemRecord[] = [];
      const srcs = fieldSources.get(key) ?? [];
      try {
        for (const src of srcs) evidence.push(...await loadCached(src));
        if (evidence.length === 0 && srcs.length === 0) evidence = [...await loadCached(null)];
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause);
        return {ok: false, issues: [{path: basePath, code: 'invalid_evidence', message}]};
      }
      const statements = asArray(fieldOf(fieldValue, 'statements')) ?? [structuredClone(fieldValue)];
      for (const [stmtIdx, statement] of statements.entries()) {
        const stmtPath = resource.kind === 'portrait' ? basePath : `${basePath}.statements[${stmtIdx}]`;
        const ids = asArray(fieldOf(statement, 'evidenceItemIds'));
        if (ids !== null) {
          for (const eid of ids) {
            if (!evidence.some(item => asString(eid) !== null && item.citationKey === asString(eid))) {
              return {ok: false, issues: [{path: `${stmtPath}.evidenceItemIds`, code: 'invalid_evidence', message: `字段${key}引用了本字段允许范围外的来源${canonicalJson(eid)}`}]};
            }
          }
        }
        const quotes = asArray(fieldOf(statement, 'evidenceQuotes') === undefined ? fieldOf(statement, 'evidence') : fieldOf(statement, 'evidenceQuotes'));
        const quoteKey = fieldOf(statement, 'evidenceQuotes') === undefined ? 'evidence' : 'evidenceQuotes';
        for (const [qIdx, quote] of (quotes ?? []).entries()) {
          const originals = evidence.filter(item => fieldOf(quote, 'evidenceItemId') === item.citationKey).map(item => item.quoteExact);
          try {
            validateQuoteText(key, quote, originals);
          } catch (cause) {
            return {ok: false, issues: [{
              path: `${stmtPath}.${quoteKey}[${qIdx}].${originals.length === 0 ? 'evidenceItemId' : 'quote'}`,
              code: 'invalid_evidence',
              message: String(cause),
            }]};
          }
        }
      }
    }

    const sourceIds = sortedStrings(new Set([...fieldSources.values()].flat()));
    let combinedEvidence: EvidenceItemRecord[] = [];
    try {
      if (sourceIds.length === 0) combinedEvidence = [...await loadCached(null)];
      else {
        for (const src of sourceIds) combinedEvidence.push(...await loadCached(src));
      }
    } catch (cause) {
      return {ok: false, issues: [{path: '$', code: 'invalid_content', message: cause instanceof Error ? cause.message : String(cause)}]};
    }

    const checked = structuredClone(value);
    const checkedObj = asObject(checked);
    const retained = checkedObj?.retainedFields;
    if (checkedObj !== null) delete checkedObj.retainedFields;
    if (retained !== undefined) {
      const retainedBox: JsonValue = {fields: structuredClone(retained)};
      try { separateManualStatements(retainedBox, resource, human); } catch (cause) {
        return {ok: false, issues: [{path: '$.fields', code: 'template_mismatch', message: String(cause)}]};
      }
      for (const original of asArray(fieldOf(retainedBox, 'fields')) ?? []) {
        const copy = asObject(structuredClone(original));
        if (copy === null) return {ok: false, issues: [{path: '$.fields', code: 'template_mismatch', message: '保留字段必须为对象'}]};
        copy.field = 'research_question';
        const synthetic: JsonValue = {
          kind: 'paper_overview_unit_v1',
          schemaVersion: 1,
          profileId: 'generic_overview_v1',
          fields: [copy, ...['approach', 'key_result', 'conclusion', 'limitation', 'open_question'].map(f => ({field: f, status: 'not_found', statements: []}))],
        };
        const r = validateDomainPayload('structuredReading', synthetic, combinedEvidence);
        if (!r.ok) return {ok: false, issues: [{path: '$.fields', code: 'template_mismatch', message: r.issue.message}]};
      }
    }

    let hasManual: boolean;
    try { hasManual = separateManualStatements(checked, resource, human); } catch (cause) {
      return {ok: false, issues: [{path: '$.fields', code: 'invalid_manual_content', message: String(cause)}]};
    }
    const domainResult = validateDomainPayload(resource.kind, checked, combinedEvidence);
    if (!domainResult.ok) return {ok: false, issues: [domainResult.issue]};
    validated = hasManual || retained !== undefined ? value : domainResult.value;
  }

  value = validated;
  if (resource.kind === 'structuredReading' && resource.templateRef !== null) {
    const ref = resource.templateRef;
    const rows = await context.read('structured-revision-content-get', [textParam(ref.resourceId), intParam(ref.revision)]);
    const expected = rows.length > 0 ? rowOptText(rows[0]!, 0, 'template-rev') : null;
    if (expected !== null) {
      let template: JsonValue | undefined;
      try { template = JSON.parse(expected) as JsonValue; } catch { /* ignore invalid stored template */ }
      if (template !== undefined) {
        const ids = (v: JsonValue, k: string) => (asArray(fieldOf(v, 'fields')) ?? []).flatMap(item => {
          const id = asString(fieldOf(item, k));
          return id === null ? [] : [id];
        });
        if (!isDeepStrictEqual(ids(template, 'id'), ids(value, 'field'))) {
          return {ok: false, issues: [{path: '$.fields', code: 'template_mismatch', message: '写入字段或顺序与当前采用的模板不一致'}]};
        }
        const snapshot = fieldOf(value, 'paperTemplate');
        if (snapshot === undefined) {
          return {ok: false, issues: [{path: '$.fields', code: 'template_mismatch', message: '已采用模板的阅读记录必须携带准确模板身份与版本'}]};
        }
        if (!isDeepStrictEqual(normalizedTemplateFields(fieldOf(snapshot, 'fields')), normalizedTemplateFields(fieldOf(template, 'fields')))) {
          return {ok: false, issues: [{path: '$.fields', code: 'template_mismatch', message: '本文模板字段定义与采用的准确模板版本不一致'}]};
        }
        if (asString(fieldOf(snapshot, 'templateResourceId')) !== ref.resourceId || fieldOf(snapshot, 'templateResourceRevision') !== ref.revision) {
          return {ok: false, issues: [{path: '$.fields', code: 'template_mismatch', message: '本文模板身份与采用版本不一致'}]};
        }
      }
    }
  }
  return {ok: true, value};
}

// --- Legacy guard, profiles & import (faithful to Core legacy*.mts) ---

export async function isLegacyImported(context: OperationContext, key: string): Promise<boolean> {
  const rows = await context.read('structured-legacy-imported', [textParam(key)]);
  return rows.length > 0 && rowBool(rows[0]!, 0, 'legacy-imported');
}

export async function markLegacyImported(context: OperationContext, key: string): Promise<void> {
  await context.write('structured-legacy-mark', [textParam(key)]);
}

export async function hasLegacyData(context: OperationContext, paperId: string): Promise<boolean> {
  const rows = await context.read('structured-legacy-has-data', [textParam(paperId)]);
  return rows.length > 0 && rowBool(rows[0]!, 0, 'legacy-has-data');
}

export async function requireLegacyImported(context: OperationContext, paperId: string): Promise<void> {
  if (!await isLegacyImported(context, `paper:${paperId}`) && await hasLegacyData(context, paperId)) {
    throw new BackendFailure('legacy_import_required', '旧文献内容尚未迁移，请先完成启动数据迁移后重试；编辑草稿已保留');
  }
}

export async function requireLegacyUntouched(context: OperationContext, paperId: string): Promise<void> {
  if (await hasLegacyData(context, paperId)) {
    const rows = await context.read('structured-legacy-touched', [textParam(paperId)]);
    if (rows.length > 0 && rowBool(rows[0]!, 0, 'legacy-touched')) {
      throw new BackendFailure('legacy_import_conflict', '旧文献内容尚未迁移，但正式资源已被修改。为避免遗漏旧正文，迁移已停止，请保留当前及旧版数据后进行恢复');
    }
  }
}

export async function markNoLegacy(context: OperationContext, paperId: string): Promise<void> {
  await requireLegacyImported(context, paperId);
  await markLegacyImported(context, `paper:${paperId}`);
}

function legacyProfileFieldDef(id: string): JsonValue {
  const definitions: Record<string, readonly [string, string]> = {
    research_question: ['研究问题', '论文试图回答的研究问题、目标与需求是什么？'],
    approach: ['方法／论证路径', '论文采用何种方法、系统设计或论证路径来回答研究问题？'],
    key_result: ['关键结果', '论文报告哪些主要结果及其原文证据？'],
    conclusion: ['结论', '作者据现有证据提出哪些结论及其适用范围？'],
    limitation: ['局限', '论文承认或原文证据明确支持哪些局限？'],
    open_question: ['开放问题', '论文提出哪些尚待解决的问题或后续研究方向？'],
    argument: ['核心论证', '论文的核心论题、前提、推论及论证链条是什么？'],
    objection: ['异议／反例', '论文讨论哪些异议、反例及其针对的主张？'],
    response: ['回应', '论文如何回应这些异议或反例？'],
    other: ['其他', '需要保留的其他原文信息与人工研究记录是什么？'],
  };
  const entry = definitions[id];
  if (entry === undefined) throw new BackendFailure('invalid_input', `旧阅读框架含未知字段${id}`);
  return {id, title: entry[0], question: entry[1]};
}

async function importAllLegacyProfiles(context: OperationContext): Promise<void> {
  const rows = await context.read('structured-legacy-profiles-list', []);
  for (const row of rows) {
    const id = rowText(row, 0, 'profile');
    const version = rowInt(row, 1, 'profile');
    const kind = rowText(row, 2, 'profile');
    const label = rowText(row, 3, 'profile');
    const description = rowText(row, 4, 'profile');
    const rawFields = rowText(row, 5, 'profile');
    const key = `reading-profile:${id}`;
    const existsRows = await context.read('structured-legacy-version-exists', [textParam(key), intParam(version)]);
    if (existsRows.length > 0 && rowBool(existsRows[0]!, 0, 'profile-exists')) continue;
    const fieldIds = parseStringArray(rawFields);
    const fields = fieldIds.map(legacyProfileFieldDef);
    const latestRows = await context.read('structured-legacy-version-latest-resource', [textParam(key)]);
    const resourceId = latestRows.length > 0 ? rowText(latestRows[0]!, 0, 'latest-res') : randomUUID();
    await context.write('structured-template-insert-ignore', [textParam(resourceId), textParam(label)]);
    const target = await getResource(context, resourceId);
    target.revision += 1;
    target.content = {kind: 'reading_template_v1', schemaVersion: 1, name: label, fields};
    target.reviewBaseline = structuredClone(target.content);
    target.reviewedFieldIds = [];
    await persistRevision(context, target, 'migration', null, []);
    await context.write('structured-update-title', [textParam(target.id), textParam(label)]);
    const audit: JsonValue = {
      source: {id, version, profileKind: kind, label, description, fieldKinds: fieldIds},
      templateResourceId: target.id,
      templateResourceRevision: target.revision,
      definitionHash: sha256(canonicalJson(target.content)),
    };
    await context.write('structured-legacy-version-insert', [textParam(key), intParam(version), textParam(target.id), textParam(canonicalJson(audit))]);
  }
}

async function resolveLegacyProfile(context: OperationContext, id: string, version: number): Promise<StructuredResourceRecord> {
  const rows = await context.read('structured-legacy-version-payload', [textParam(`reading-profile:${id}`), intParam(version)]);
  if (rows.length === 0) throw new BackendFailure('invalid_input', `旧阅读框架${id}@${version}没有准确版本映射`);
  const audit = parseJson(rowText(rows[0]!, 0, 'profile-payload'));
  const resourceId = asString(fieldOf(audit, 'templateResourceId'));
  const rev = fieldOf(audit, 'templateResourceRevision');
  if (resourceId === null) throw new BackendFailure('invalid_input', '旧框架映射身份无效');
  if (typeof rev !== 'number' || !Number.isSafeInteger(rev)) throw new BackendFailure('invalid_input', '旧框架映射版本无效');
  return getVersion(context, resourceId, rev);
}

export async function importLegacyCatalog(context: OperationContext, catalog: JsonValue | null): Promise<void> {
  await importAllLegacyProfiles(context);
  if (catalog === null) return;
  const templates = asArray(fieldOf(catalog, 'templates'));
  if (templates === null) throw new BackendFailure('invalid_input', '旧模板目录格式无效');
  for (const template of templates) {
    const id = asString(fieldOf(template, 'id'));
    if (id === null) throw new BackendFailure('invalid_input', '旧模板缺少身份');
    const key = `template:catalog:${id}`;
    const priorRows = await context.read('structured-legacy-version-get', [textParam(key)]);
    if (priorRows.length > 0) continue;
    const rawFields = asArray(fieldOf(template, 'fields'));
    if (rawFields === null) throw new BackendFailure('invalid_input', '旧模板字段无效');
    const fields = structuredClone(rawFields);
    for (const f of fields) { const obj = asObject(f); if (obj !== null) delete obj.claimIds; }
    const name = asString(fieldOf(template, 'label')) ?? '迁移模板';
    const value: JsonValue = {kind: 'reading_template_v1', schemaVersion: 1, name, fields};
    const encoded = canonicalJson(value);
    const fingerprint = sha256(encoded);
    const existingRows = await context.read('structured-legacy-version-get', [textParam(`template-content:${fingerprint}`)]);
    if (existingRows.length > 0) {
      await context.write('structured-legacy-version-insert', [textParam(key), intParam(1), textParam(rowText(existingRows[0]!, 0, 'tpl-existing')), textParam(encoded)]);
      continue;
    }
    const newId = randomUUID();
    await context.write('structured-template-insert', [textParam(newId), textParam(name)]);
    const resource = await getResource(context, newId);
    resource.content = structuredClone(value);
    resource.reviewBaseline = structuredClone(value);
    resource.revision = 1;
    await persistRevision(context, resource, 'migration', null, []);
    for (const k of [key, `template-content:${fingerprint}`]) {
      await context.write('structured-legacy-version-insert', [textParam(k), intParam(1), textParam(newId), textParam(encoded)]);
    }
  }
}

interface LegacyCandidate {
  readonly id: string;
  readonly kind: string;
  readonly payload: JsonValue;
  readonly state: string;
  readonly bundle: string;
}

function parseProfileRefs(value: JsonValue): [string, number][] {
  const entries = asArray(value);
  if (entries === null) throw new BackendFailure('invalid_input', '旧阅读框架引用无效');
  return entries.map(ref => {
    const id = asString(fieldOf(ref, 'profileId'));
    const version = fieldOf(ref, 'profileVersion');
    if (id === null) throw new BackendFailure('invalid_input', '旧阅读框架身份无效');
    if (typeof version !== 'number' || !Number.isSafeInteger(version) || version <= 0) {
      throw new BackendFailure('invalid_input', '旧阅读框架版本无效');
    }
    return [id, version];
  });
}

function candidateProfileRefs(value: JsonValue): [string, number][] {
  if (fieldOf(value, 'profileId') === 'generic_overview_v1') return [['generic_overview', 1]];
  const refs = fieldOf(value, 'profileRefs');
  return refs === undefined ? [] : parseProfileRefs(refs);
}

async function fillLegacyQuotes(
  context: OperationContext,
  paperId: string,
  content: JsonValue,
  fieldSources: ReadonlyMap<string, readonly string[]>,
): Promise<JsonValue> {
  const candidate = structuredClone(content);
  const cache = new Map<string, readonly (readonly [string, string])[]>();
  const invalid = () => new BackendFailure('invalid_input', '旧结构化阅读引用格式无效；旧数据未改动');
  for (const property of ['fields', 'retainedFields'] as const) {
    const value = fieldOf(candidate, property);
    if (value === undefined) continue;
    const fields = asArray(value);
    if (fields === null) throw invalid();
    for (const fieldItem of fields) {
      const id = asString(fieldOf(fieldItem, 'field'));
      if (id === null) throw invalid();
      const keys = property === 'retainedFields' ? [`$retained:${id}`, id] : [id, `$retained:${id}`];
      const sourceKey = keys.find(k => fieldSources.has(k));
      const sources = sourceKey === undefined ? undefined : fieldSources.get(sourceKey);
      let quotes: Map<string, Set<string>> | null = null;
      const statements = asArray(fieldOf(fieldItem, 'statements'));
      if (statements === null) throw invalid();
      for (const statement of statements) {
        const rawIds = asArray(fieldOf(statement, 'evidenceItemIds'));
        if (rawIds === null) throw invalid();
        const ids = rawIds.map(v => {
          const s = asString(v);
          if (s === null) throw invalid();
          return s;
        });
        if (ids.length === 0) continue;
        if (quotes === null) {
          if (sources === undefined || sources.length === 0) {
            throw new BackendFailure('invalid_input', `字段${id}缺少可恢复引用的冻结来源；旧数据未改动`);
          }
          quotes = new Map();
          for (const src of sources) {
            let loaded = cache.get(src);
            if (loaded === undefined) {
              loaded = (await loadExplicitEvidence(context, paperId, src)).map(item => [item.citationKey, item.quoteExact] as const);
              cache.set(src, loaded);
            }
            for (const [citation, quote] of loaded) {
              if (!quotes.has(citation)) quotes.set(citation, new Set());
              quotes.get(citation)!.add(quote);
            }
          }
        }
        const exact = new Map<string, string>();
        for (const eid of ids) {
          const qs = quotes.get(eid);
          if (qs === undefined) throw new BackendFailure('invalid_input', `引用${eid}不在本字段的冻结来源中；旧数据未改动`);
          const quote = sortedStrings(qs)[0];
          if (quote === undefined || qs.size !== 1 || quote.trim() === '') {
            throw new BackendFailure('invalid_input', `引用${eid}的冻结原文缺失或存在歧义；旧数据未改动`);
          }
          if (exact.has(eid)) throw invalid();
          exact.set(eid, quote);
        }
        const existingVal = fieldOf(statement, 'evidenceQuotes');
        if (existingVal !== undefined && existingVal !== null && !Array.isArray(existingVal)) throw invalid();
        const supplied = Array.isArray(existingVal) ? structuredClone(existingVal) : [];
        const seen = new Set<string>();
        for (const entry of supplied) {
          const eid = asString(fieldOf(entry, 'evidenceItemId'));
          const quote = asString(fieldOf(entry, 'quote'));
          if (eid === null || quote === null) throw invalid();
          if (seen.has(eid) || quote.trim() === '' || !exact.get(eid)?.includes(quote)) {
            throw new BackendFailure('invalid_input', `引用${eid}的摘录不是对应冻结原文的连续片段；旧数据未改动`);
          }
          seen.add(eid);
        }
        for (const eid of ids) if (!seen.has(eid)) supplied.push({evidenceItemId: eid, quote: exact.get(eid)!});
        const stmtObj = asObject(statement);
        if (stmtObj === null) throw invalid();
        stmtObj.evidenceQuotes = supplied;
      }
    }
  }
  return candidate;
}

function disambiguateStatementIds(value: JsonValue): void {
  const counts = new Map<string, number>();
  for (const key of ['fields', 'retainedFields'] as const) {
    for (const f of asArray(fieldOf(value, key)) ?? []) {
      for (const s of asArray(fieldOf(f, 'statements')) ?? []) {
        const id = asString(fieldOf(s, 'id'));
        if (id !== null) counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    }
  }
  for (const key of ['fields', 'retainedFields'] as const) {
    for (const f of asArray(fieldOf(value, key)) ?? []) {
      const fieldId = asString(fieldOf(f, 'field')) ?? '';
      for (const [index, s] of (asArray(fieldOf(f, 'statements')) ?? []).entries()) {
        const id = asString(fieldOf(s, 'id'));
        if (id !== null && (counts.get(id) ?? 0) > 1) {
          const obj = asObject(s);
          if (obj !== null) obj.id = `legacy-${sha256(`${key}:${fieldId}:${id}:${index}`)}`;
        }
      }
    }
  }
}

export async function importLegacyPaper(
  context: OperationContext,
  paperId: string,
  presentation: LegacyPresentation | null,
): Promise<void> {
  const candRows = await context.read('structured-legacy-paper-candidates', [textParam(paperId)]);
  const candidates: LegacyCandidate[] = candRows.map(row => ({
    id: rowText(row, 0, 'cand'),
    kind: rowText(row, 2, 'cand'),
    payload: parseJson(rowText(row, 3, 'cand')),
    state: rowText(row, 4, 'cand'),
    bundle: rowText(row, 5, 'cand'),
  }));
  for (const candidate of candidates) {
    const target = await findByPaper(context, paperId, candidate.kind === 'paper_portrait_v1' ? 'portrait' : 'structuredReading');
    await context.write('structured-legacy-version-insert-candidates', [textParam(candidate.id), textParam(target.id)]);
  }
  const adoptedRows = await context.read('structured-legacy-adopted-portrait', [textParam(paperId)]);
  const adopted = adoptedRows.length > 0 ? rowText(adoptedRows[0]!, 0, 'adopted') : null;
  const portrait = candidates.find(c => c.id === adopted)
    ?? candidates.find(c => c.kind === 'paper_portrait_v1' && c.state !== 'rejected')
    ?? null;
  const latest = candidates.find(c => c.kind === 'paper_overview_unit_v1' && c.state !== 'rejected') ?? null;

  // Resolve formal template
  const selected: [LegacyCandidate, string][] = [];
  if (presentation !== null) {
    for (const item of presentation.fields) {
      const cand = candidates.find(c => c.id === item.candidateId);
      if (cand !== undefined) selected.push([cand, item.fieldId]);
    }
  } else if (latest !== null) {
    for (const item of asArray(fieldOf(latest.payload, 'fields')) ?? []) {
      const fid = asString(fieldOf(item, 'field'));
      if (fid !== null) selected.push([latest, fid]);
    }
  }
  const custom = selected.some(([cand]) => asArray(fieldOf(fieldOf(cand.payload, 'paperTemplate'), 'fields')) !== null);
  const refs: [string, number][] = [];
  for (const [cand] of selected) {
    for (const ref of candidateProfileRefs(cand.payload)) {
      if (!refs.some(r => isDeepStrictEqual(r, ref))) refs.push(ref);
    }
  }
  if (selected.length === 0) {
    const selRows = await context.read('structured-legacy-profile-selection', [textParam(paperId)]);
    if (selRows.length > 0) {
      const parsed = parseJson(rowText(selRows[0]!, 0, 'prof-sel'));
      refs.push(...parseProfileRefs(parsed));
    }
    if (refs.length === 0) {
      const hasUnitsRows = await context.read('structured-legacy-has-reading-units', [textParam(paperId)]);
      if (hasUnitsRows.length > 0 && rowBool(hasUnitsRows[0]!, 0, 'has-units')) refs.push(['generic_overview', 1]);
    }
  }

  let template: StructuredResourceRecord | null = null;
  if (custom || refs.length > 0) {
    const definitions: JsonValue[] = [];
    const seen = new Set<string>();
    for (const [cand, fid] of selected) {
      if (seen.has(fid)) continue;
      seen.add(fid);
      const saved = (asArray(fieldOf(fieldOf(cand.payload, 'paperTemplate'), 'fields')) ?? []).find(v => fieldOf(v, 'id') === fid);
      if (saved !== undefined) {
        definitions.push((normalizedTemplateFields([saved]) as JsonValue[])[0]!);
      } else {
        let foundDef: JsonValue | undefined;
        for (const [pid, pver] of candidateProfileRefs(cand.payload)) {
          const tpl = await resolveLegacyProfile(context, pid, pver);
          const def = (asArray(fieldOf(tpl.content, 'fields')) ?? []).find(v => fieldOf(v, 'id') === fid);
          if (def !== undefined) { foundDef = structuredClone(def); break; }
        }
        if (foundDef === undefined) throw new BackendFailure('invalid_input', `旧字段${fid}没有对应冻结框架版本中的定义`);
        definitions.push(foundDef);
      }
    }
    if (selected.length === 0) {
      for (const [pid, pver] of refs) {
        const tpl = await resolveLegacyProfile(context, pid, pver);
        for (const item of asArray(fieldOf(tpl.content, 'fields')) ?? []) {
          const key = asString(fieldOf(item, 'id'));
          if (key !== null && !seen.has(key)) { seen.add(key); definitions.push(structuredClone(item)); }
        }
      }
    }
    if (!custom && refs.length === 1) {
      template = await resolveLegacyProfile(context, refs[0]![0], refs[0]![1]);
    } else if (definitions.length > 0) {
      if (definitions.length > 20) {
        throw new BackendFailure('invalid_input', '旧混合阅读模板超过20字段，无法安全迁移；原候选与正文已保留，请先恢复该展示配置');
      }
      template = await findByPaper(context, paperId, 'readingTemplate');
      if (template.revision === 0) {
        template.content = {kind: 'reading_template_v1', schemaVersion: 1, name: '本文阅读模板', fields: structuredClone(definitions)};
        template.reviewBaseline = structuredClone(template.content);
        template.revision = 1;
        await persistRevision(context, template, 'migration', null, []);
      }
    }
    if (template !== null) {
      const audit: JsonValue = {
        profileRefs: refs.map(([profileId, profileVersion]) => ({profileId, profileVersion})),
        fields: definitions,
        templateResourceId: template.id,
        templateResourceRevision: template.revision,
      };
      await context.write('structured-legacy-version-insert-ignore', [
        textParam(`paper-profile-adoption:${paperId}`),
        intParam(1),
        textParam(template.id),
        textParam(canonicalJson(audit)),
      ]);
    }
  }

  if (portrait !== null) {
    const portraitRes = await findByPaper(context, paperId, 'portrait');
    if (portraitRes.revision === 0) {
      portraitRes.content = structuredClone(portrait.payload);
      portraitRes.revision = 1;
      if (portrait.state.startsWith('accepted_')) {
        portraitRes.reviewBaseline = structuredClone(portraitRes.content);
        portraitRes.reviewedFieldIds = [...contentFields(portraitRes.content).keys()];
      }
      portraitRes.templateRef = template === null ? null : {resourceId: template.id, revision: template.revision};
      await persistRevision(context, portraitRes, 'migration', portrait.bundle, []);
    }
  }

  const readingRes = await findByPaper(context, paperId, 'structuredReading');
  if (readingRes.revision > 0) return;

  const payload: JsonValue = latest === null
    ? {kind: 'paper_overview_unit_v1', schemaVersion: 1, profileId: 'generic_overview_v1', fields: GENERIC_FIELDS.map(f => ({field: f, status: 'not_found', statements: []}))}
    : structuredClone(latest.payload);
  let fields: JsonValue[];
  if (presentation !== null) {
    fields = [];
    for (const sel of presentation.fields) {
      const cand = candidates.find(c => c.id === sel.candidateId);
      const val = (asArray(fieldOf(cand?.payload, 'fields')) ?? []).find(v => fieldOf(v, 'field') === sel.fieldId);
      if (val !== undefined) fields.push(structuredClone(val));
    }
  } else {
    fields = structuredClone(asArray(fieldOf(payload, 'fields')) ?? []);
  }
  const fieldSources = new Map<string, string[]>();
  for (const fieldItem of fields) {
    const fid = asString(fieldOf(fieldItem, 'field')) ?? '';
    const sel = presentation?.fields.find(s => s.fieldId === fid);
    const cand = (sel === undefined ? undefined : candidates.find(c => c.id === sel.candidateId)) ?? latest;
    if (cand !== null && cand !== undefined) fieldSources.set(fid, [cand.bundle]);
  }
  const unitRows = await context.read('structured-legacy-reading-units', [textParam(paperId)]);
  let hasBody = latest !== null && fields.length !== 0;
  for (const row of unitRows) {
    const uid = rowText(row, 0, 'unit');
    const body = rowText(row, 1, 'unit');
    const ukind = rowText(row, 2, 'unit');
    const urev = rowInt(row, 3, 'unit');
    const selectedField = rowOptText(row, 4, 'unit');
    await context.write('structured-legacy-version-insert-ignore', [
      textParam(`reading-unit:${uid}`),
      intParam(urev),
      textParam(readingRes.id),
      textParam(canonicalJson({id: uid, body, unitKind: ukind, revision: urev})),
    ]);
    if (presentation?.hiddenUnitIds.includes(uid)) continue;
    hasBody = true;
    const fieldId = selectedField ?? ukind;
    const targetIdx = fields.findIndex(v => fieldOf(v, 'field') === fieldId);
    const anchorRows = await context.read('structured-legacy-unit-anchors', [textParam(uid)]);
    const anchors = anchorRows.map(ar => [rowText(ar, 0, 'uanchor'), rowText(ar, 1, 'uanchor')] as const);
    const statement: Record<string, JsonValue> = {
      id: `legacy-${uid}`,
      text: body,
      epistemicRole: 'working_note',
      evidenceItemIds: anchors.map(([aid]) => aid),
    };
    if (anchors.length !== 0) {
      statement.evidenceQuotes = anchors.map(([evidenceItemId, quote]) => ({evidenceItemId, quote}));
      fieldSources.set(fieldId, anchors.map(([aid]) => `anchor:${aid}`));
    } else if (targetIdx >= 0) {
      const oldStmts = asArray(fieldOf(fields[targetIdx], 'statements'));
      if (oldStmts !== null) {
        statement.evidenceItemIds = oldStmts.flatMap(s => structuredClone(asArray(fieldOf(s, 'evidenceItemIds')) ?? []));
        const oldQuotes = oldStmts.flatMap(s => structuredClone(asArray(fieldOf(s, 'evidenceQuotes')) ?? []));
        if (oldQuotes.length !== 0) statement.evidenceQuotes = oldQuotes;
      }
    }
    if (targetIdx >= 0) {
      const obj = asObject(fields[targetIdx]);
      if (obj !== null) { obj.statements = [statement]; obj.status = 'filled'; }
    } else {
      fields.push({field: fieldId, status: 'filled', statements: [statement]});
    }
    const confRows = await context.read('structured-legacy-unit-confirmed', [textParam(uid), intParam(urev)]);
    if (confRows.length > 0 && rowBool(confRows[0]!, 0, 'confirmed')) readingRes.reviewedFieldIds.push(fieldId);
  }
  if (hasBody) {
    const obj = asObject(payload);
    if (obj === null) throw new BackendFailure('invalid_input', '旧结构化阅读必须是对象');
    if (template === null && fieldOf(payload, 'profileId') === 'generic_overview_v1') {
      const byId = new Map(fields.map(v => [asString(fieldOf(v, 'field')) ?? '', v]));
      fields = GENERIC_FIELDS.map(fid => {
        const v = byId.get(fid) ?? {field: fid, status: 'not_found', statements: []};
        byId.delete(fid);
        return v;
      });
      const retained = structuredClone(asArray(fieldOf(payload, 'retainedFields')) ?? []);
      for (const fid of sortedStrings(byId.keys())) retained.push(byId.get(fid)!);
      if (retained.length !== 0) obj.retainedFields = retained;
    }
    obj.fields = fields;
    disambiguateStatementIds(payload);
    readingRes.content = payload;
    readingRes.revision = 1;
    if (template !== null) {
      readingRes.content = await fillLegacyQuotes(context, paperId, readingRes.content, fieldSources);
    }
    readingRes.reviewedFieldIds = remapKeys(readingRes, readingRes.reviewedFieldIds);
    if (readingRes.reviewedFieldIds.length !== 0) {
      readingRes.reviewBaseline = replaceContentFields(null, readingRes.content, readingRes.reviewedFieldIds, true);
    }
    readingRes.templateRef = template === null ? null : {resourceId: template.id, revision: template.revision};
    if (template !== null) reframeResource(readingRes, template);
    await persistRevision(context, readingRes, 'migration', latest?.bundle ?? null, []);
    for (const fid of sortedStrings(fieldSources.keys())) {
      await setFieldSources(context, readingRes.id, readingRes.revision, remapKeys(readingRes, [fid])[0]!, fieldSources.get(fid)!);
    }
  } else if (template !== null) {
    readingRes.templateRef = {resourceId: template.id, revision: template.revision};
    readingRes.revision = 1;
    await persistRevision(context, readingRes, 'migration', null, []);
  }
  if (template === null && portrait !== null) {
    const paperTpl = await findByPaper(context, paperId, 'readingTemplate');
    if (paperTpl.revision === 0) {
      const raw = canonicalJson({kind: 'reading_template_v1', schemaVersion: 1, name: '本文阅读模板', fields: normalizedTemplateFields(fieldOf(portrait.payload, 'template'))});
      await context.write('structured-legacy-proposal-draft', [
        textParam(randomUUID()),
        textParam(paperTpl.id),
        textParam(raw),
        textParam(sha256(raw)),
        textParam(portrait.bundle),
      ]);
    }
  }
}

export {selectUnreviewedFields};
