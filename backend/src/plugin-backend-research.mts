import {randomUUID} from 'node:crypto';
import {
  BackendFailure,
  type DataValue,
  type JsonValue,
  type OperationContext,
  type OperationHandler,
} from '../../.dependencies/sdk/web/workbench-backend-sdk/lib/plugin-backend.js';
import {
  nextDerivedProvenance,
  validateDerived,
  type DerivedResearchViewDraft,
  type DerivedViewInputRef,
  type DerivedViewItem,
} from './derived-view.mts';
import {
  decideEvidenceMatrix,
  type EvidenceMatrix,
  type EvidenceMatrixCellDraft,
  type EvidenceMatrixDimension,
  type EvidenceMatrixStatement,
} from './evidence-matrix.mts';

type Row = readonly DataValue[];

const textParam = (value: string): DataValue => ({kind: 'text', value});
const optionalTextParam = (value: string | null): DataValue =>
  value === null ? {kind: 'null', value: null} : {kind: 'text', value};
const integerParam = (value: bigint): DataValue => ({kind: 'integer', value});

const isRecord = (v: JsonValue | undefined): v is {readonly [key: string]: JsonValue} =>
  v !== null && typeof v === 'object' && !Array.isArray(v);
const reqObj = (v: JsonValue | undefined, msg: string): {readonly [key: string]: JsonValue} => {
  if (!isRecord(v)) throw new BackendFailure('invalid_input', msg);
  return v;
};
const reqStr = (r: {readonly [key: string]: JsonValue}, k: string, msg: string): string => {
  const v = r[k]; if (typeof v !== 'string') throw new BackendFailure('invalid_input', msg); return v;
};
const optStr = (r: {readonly [key: string]: JsonValue}, k: string, msg: string): string | null => {
  const v = r[k]; if (v === undefined || v === null) return null;
  if (typeof v !== 'string') throw new BackendFailure('invalid_input', msg); return v;
};
const reqBool = (r: {readonly [key: string]: JsonValue}, k: string, msg: string): boolean => {
  const v = r[k]; if (typeof v !== 'boolean') throw new BackendFailure('invalid_input', msg); return v;
};
const reqInt = (r: {readonly [key: string]: JsonValue}, k: string, msg: string): bigint => {
  const v = r[k]; if (typeof v !== 'number' || !Number.isSafeInteger(v)) throw new BackendFailure('invalid_input', msg); return BigInt(v);
};
const optInt = (r: {readonly [key: string]: JsonValue}, k: string, msg: string): bigint | null => {
  const v = r[k]; if (v === undefined || v === null) return null;
  if (typeof v !== 'number' || !Number.isSafeInteger(v)) throw new BackendFailure('invalid_input', msg); return BigInt(v);
};
const reqStrArr = (r: {readonly [key: string]: JsonValue}, k: string, msg: string): readonly string[] => {
  const v = r[k]; if (!Array.isArray(v) || v.some(x => typeof x !== 'string')) throw new BackendFailure('invalid_input', msg);
  return v as readonly string[];
};
const shapeErr = (detail: string): BackendFailure => new BackendFailure('storage_error', `研究综合数据行格式无效：${detail}`);
const rowText = (row: Row, i: number, g: string): string => {const v = row[i]; if (v?.kind !== 'text') throw shapeErr(`${g}[${i}]`); return v.value;};
const rowOptText = (row: Row, i: number, g: string): string | null => {const v = row[i]; if (v?.kind === 'null') return null; if (v?.kind !== 'text') throw shapeErr(`${g}[${i}]`); return v.value;};
const rowInt = (row: Row, i: number, g: string): bigint => {const v = row[i]; if (v?.kind !== 'integer') throw shapeErr(`${g}[${i}]`); return v.value;};
const safeNum = (v: bigint, g: string): number => {
  if (v < BigInt(Number.MIN_SAFE_INTEGER) || v > BigInt(Number.MAX_SAFE_INTEGER)) throw shapeErr(`${g} range`);
  return Number(v);
};
const revisionConflict = (current: bigint): BackendFailure =>
  new BackendFailure('revision_conflict', `参考条目版本冲突；当前版本为 v${current}`, {currentRevision: safeNum(current, 'revision')});
const notFound = (): BackendFailure => new BackendFailure('not_found', '找不到参考条目');

function parseJson<T>(raw: string, label: string): T {
  try {return JSON.parse(raw) as T;} catch {throw new BackendFailure('invalid_input', `${label}存储格式无效`);}
}

async function scalarBool(context: OperationContext, statement: string, args: readonly DataValue[]): Promise<boolean> {
  const rows = await context.read(statement, args);
  const row = rows[0];
  if (row === undefined || row.length !== 1) throw shapeErr(statement);
  return rowInt(row, 0, statement) !== 0n;
}

// --- Derived Research Views ---

function decodeDerivedDraft(value: JsonValue | undefined): {readonly draft: DerivedResearchViewDraft; readonly wire: JsonValue} {
  const r = reqObj(value, '派生视图参数无效');
  const rawInputs = r.inputs, rawItems = r.items;
  if (!Array.isArray(rawInputs) || !Array.isArray(rawItems)) throw new BackendFailure('invalid_input', '派生视图参数无效');
  const inputs: DerivedViewInputRef[] = rawInputs.map(entry => {
    const o = reqObj(entry, '派生视图输入无效');
    return {objectKind: reqStr(o, 'objectKind', '派生视图输入无效'), objectId: reqStr(o, 'objectId', '派生视图输入无效'),
      objectRevision: reqInt(o, 'objectRevision', '派生视图输入无效'), selectionReason: reqStr(o, 'selectionReason', '派生视图输入无效')};
  });
  const items: DerivedViewItem[] = rawItems.map(entry => {
    const o = reqObj(entry, '派生视图条目无效');
    return {id: reqStr(o, 'id', '派生视图条目无效'), text: reqStr(o, 'text', '派生视图条目无效'),
      epistemicRole: reqStr(o, 'epistemicRole', '派生视图条目无效'),
      evidenceAnchorIds: reqStrArr(o, 'evidenceAnchorIds', '派生视图条目无效'),
      hasConflict: reqBool(o, 'hasConflict', '派生视图条目无效')};
  });
  const draft: DerivedResearchViewDraft = {
    id: optStr(r, 'id', '派生视图参数无效'), projectId: reqStr(r, 'projectId', '派生视图参数无效'),
    viewKind: reqStr(r, 'viewKind', '派生视图参数无效'), title: reqStr(r, 'title', '派生视图参数无效'),
    scopeNote: reqStr(r, 'scopeNote', '派生视图参数无效'), inputs, items,
    reviewState: reqStr(r, 'reviewState', '派生视图参数无效'),
    expectedRevision: optInt(r, 'expectedRevision', '派生视图参数无效'),
    changeReason: reqStr(r, 'changeReason', '派生视图参数无效'),
  };
  const wire: JsonValue = {
    ...(draft.id === null ? {} : {id: draft.id}), projectId: draft.projectId, viewKind: draft.viewKind,
    title: draft.title, scopeNote: draft.scopeNote,
    inputs: inputs.map(i => ({objectKind: i.objectKind, objectId: i.objectId, objectRevision: Number(i.objectRevision), selectionReason: i.selectionReason})),
    items: items.map(i => ({id: i.id, text: i.text, epistemicRole: i.epistemicRole, evidenceAnchorIds: [...i.evidenceAnchorIds], hasConflict: i.hasConflict})),
    reviewState: draft.reviewState, ...(draft.expectedRevision === null ? {} : {expectedRevision: Number(draft.expectedRevision)}),
    changeReason: draft.changeReason,
  };
  return {draft, wire};
}

async function readDerivedView(context: OperationContext, id: string): Promise<JsonValue> {
  const rows = await context.read('derived-view-view', [textParam(id)]);
  const row = rows[0];
  if (row === undefined) throw notFound();
  if (row.length !== 15) throw shapeErr('derived-view');
  const providerId = rowOptText(row, 9, 'derived-view');
  const modelId = rowOptText(row, 10, 'derived-view');
  return {
    id: rowText(row, 0, 'derived-view'), projectId: rowText(row, 1, 'derived-view'),
    viewKind: rowText(row, 2, 'derived-view'), title: rowText(row, 3, 'derived-view'),
    scopeNote: rowText(row, 4, 'derived-view'),
    inputs: parseJson<JsonValue>(rowText(row, 5, 'derived-view'), '派生视图输入'),
    items: parseJson<JsonValue>(rowText(row, 6, 'derived-view'), '派生视图条目'),
    reviewState: rowText(row, 7, 'derived-view'), provenanceKind: rowText(row, 8, 'derived-view'),
    ...(providerId === null ? {} : {providerId}), ...(modelId === null ? {} : {modelId}),
    generatedAt: rowText(row, 11, 'derived-view'),
    revision: safeNum(rowInt(row, 12, 'derived-view'), 'derived-view revision'),
    createdAt: rowText(row, 13, 'derived-view'), updatedAt: rowText(row, 14, 'derived-view'),
  };
}

// --- Reference Records ---

interface ReferenceField {readonly name: string; readonly value: string; readonly sourceKind: string; readonly confirmedByUser: boolean}
interface ReferenceDraft {
  readonly id: string | null; readonly citingPaperId: string; readonly sourceAnchorId: string;
  readonly rawText: string; readonly fields: readonly ReferenceField[];
  readonly parseState: string; readonly identityState: string; readonly matchedItemId: string | null;
  readonly semanticState: string; readonly usageKind: string | null; readonly usageSummary: string;
  readonly usageAnchorId: string | null; readonly expectedRevision: bigint | null; readonly changeReason: string;
}

function decodeReferenceDraft(value: JsonValue | undefined): {readonly draft: ReferenceDraft; readonly wire: JsonValue} {
  const r = reqObj(value, '参考条目字段无效');
  if (!Array.isArray(r.fields)) throw new BackendFailure('invalid_input', '参考条目解析字段或来源无效');
  const fields: ReferenceField[] = r.fields.map(entry => {
    const o = reqObj(entry, '参考条目解析字段或来源无效');
    return {name: reqStr(o, 'name', '参考条目解析字段或来源无效'), value: reqStr(o, 'value', '参考条目解析字段或来源无效'),
      sourceKind: reqStr(o, 'sourceKind', '参考条目解析字段或来源无效'), confirmedByUser: reqBool(o, 'confirmedByUser', '参考条目解析字段或来源无效')};
  });
  const draft: ReferenceDraft = {
    id: optStr(r, 'id', '参考条目字段无效'), citingPaperId: reqStr(r, 'citingPaperId', '参考条目字段无效'),
    sourceAnchorId: reqStr(r, 'sourceAnchorId', '参考条目字段无效'), rawText: reqStr(r, 'rawText', '参考条目字段无效'),
    fields, parseState: reqStr(r, 'parseState', '参考条目状态组合无效'), identityState: reqStr(r, 'identityState', '参考条目状态组合无效'),
    matchedItemId: optStr(r, 'matchedItemId', '参考条目状态组合无效'), semanticState: reqStr(r, 'semanticState', '参考条目状态组合无效'),
    usageKind: optStr(r, 'usageKind', '参考条目状态组合无效'), usageSummary: reqStr(r, 'usageSummary', '参考条目字段无效'),
    usageAnchorId: optStr(r, 'usageAnchorId', '参考条目状态组合无效'), expectedRevision: optInt(r, 'expectedRevision', '参考条目字段无效'),
    changeReason: reqStr(r, 'changeReason', '参考条目字段无效'),
  };
  const wire: JsonValue = {
    ...(draft.id === null ? {} : {id: draft.id}), citingPaperId: draft.citingPaperId, sourceAnchorId: draft.sourceAnchorId,
    rawText: draft.rawText, fields: fields.map(f => ({name: f.name, value: f.value, sourceKind: f.sourceKind, confirmedByUser: f.confirmedByUser})),
    parseState: draft.parseState, identityState: draft.identityState,
    ...(draft.matchedItemId === null ? {} : {matchedItemId: draft.matchedItemId}),
    semanticState: draft.semanticState, ...(draft.usageKind === null ? {} : {usageKind: draft.usageKind}),
    usageSummary: draft.usageSummary, ...(draft.usageAnchorId === null ? {} : {usageAnchorId: draft.usageAnchorId}),
    ...(draft.expectedRevision === null ? {} : {expectedRevision: Number(draft.expectedRevision)}),
    changeReason: draft.changeReason,
  };
  return {draft, wire};
}

function validateReferenceDraftLocal(draft: ReferenceDraft): void {
  if (draft.rawText.trim().length === 0 || [...draft.rawText].length > 8_000
    || draft.changeReason.trim().length === 0 || [...draft.changeReason].length > 120
    || [...draft.usageSummary].length > 4_000) throw new BackendFailure('invalid_input', '参考条目字段无效');
  const parseValid = ['unparsed', 'parsed', 'failed'].includes(draft.parseState);
  const identityValid = ['unverified', 'matched_existing', 'verified_external', 'ambiguous', 'not_found'].includes(draft.identityState);
  const semanticValid = draft.semanticState === 'unreviewed'
    ? draft.usageKind === null && draft.usageSummary.length === 0 && draft.usageAnchorId === null
    : draft.semanticState === 'reviewed'
      ? ['mentions', 'uses_method', 'supports', 'opposes', 'extends', 'background'].includes(draft.usageKind ?? '')
        && draft.usageSummary.trim().length > 0 && draft.usageAnchorId !== null : false;
  if (!parseValid || !identityValid || !semanticValid || (draft.identityState === 'matched_existing') !== (draft.matchedItemId !== null)) {
    throw new BackendFailure('invalid_input', '参考条目状态组合无效');
  }
  const names = new Set<string>();
  for (const field of draft.fields) {
    if (!['title', 'authors', 'year', 'doi'].includes(field.name)
      || !['reference_text', 'external_metadata', 'ai_inference', 'human'].includes(field.sourceKind)
      || [...field.value].length > 2_000 || names.has(field.name)
      || (field.sourceKind === 'ai_inference' && field.confirmedByUser)) {
      throw new BackendFailure('invalid_input', '参考条目解析字段或来源无效');
    }
    names.add(field.name);
  }
}

async function readReferenceRecord(context: OperationContext, id: string): Promise<JsonValue> {
  const rows = await context.read('reference-records-record', [textParam(id)]);
  const row = rows[0];
  if (row === undefined) throw notFound();
  if (row.length !== 16) throw shapeErr('reference-record');
  const matchedItemId = rowOptText(row, 7, 'reference-record');
  const usageKind = rowOptText(row, 9, 'reference-record');
  const usageAnchorId = rowOptText(row, 11, 'reference-record');
  return {
    id: rowText(row, 0, 'reference-record'), citingPaperId: rowText(row, 1, 'reference-record'),
    sourceAnchorId: rowText(row, 2, 'reference-record'), rawText: rowText(row, 3, 'reference-record'),
    fields: parseJson<JsonValue>(rowText(row, 4, 'reference-record'), '参考字段'),
    parseState: rowText(row, 5, 'reference-record'), identityState: rowText(row, 6, 'reference-record'),
    ...(matchedItemId === null ? {} : {matchedItemId}),
    semanticState: rowText(row, 8, 'reference-record'),
    ...(usageKind === null ? {} : {usageKind}),
    usageSummary: rowText(row, 10, 'reference-record'),
    ...(usageAnchorId === null ? {} : {usageAnchorId}),
    provenanceKind: rowText(row, 12, 'reference-record'),
    revision: safeNum(rowInt(row, 13, 'reference-record'), 'reference-record revision'),
    createdAt: rowText(row, 14, 'reference-record'), updatedAt: rowText(row, 15, 'reference-record'),
  };
}

// --- Evidence Matrix ---

async function readMatrix(context: OperationContext, id: string): Promise<EvidenceMatrix> {
  const rows = await context.read('evidence-matrix-matrix', [textParam(id)]);
  const row = rows[0];
  if (row === undefined) throw notFound();
  if (row.length !== 8) throw shapeErr('evidence-matrix');
  return {
    id: rowText(row, 0, 'evidence-matrix'), projectId: rowText(row, 1, 'evidence-matrix'),
    title: rowText(row, 2, 'evidence-matrix'),
    paperIds: parseJson<readonly string[]>(rowText(row, 3, 'evidence-matrix'), '论文范围'),
    dimensions: parseJson<readonly EvidenceMatrixDimension[]>(rowText(row, 4, 'evidence-matrix'), '比较维度'),
    revision: rowInt(row, 5, 'evidence-matrix'),
    createdAt: rowText(row, 6, 'evidence-matrix'), updatedAt: rowText(row, 7, 'evidence-matrix'),
  };
}

function encodeMatrix(m: EvidenceMatrix): JsonValue {
  return {
    id: m.id, projectId: m.projectId, title: m.title, paperIds: [...m.paperIds],
    dimensions: m.dimensions.map(d => ({id: d.id, label: d.label})),
    revision: safeNum(m.revision, 'matrix revision'), createdAt: m.createdAt, updatedAt: m.updatedAt,
  };
}

async function readMatrixCell(context: OperationContext, id: string, revision: bigint): Promise<JsonValue> {
  const rows = await context.read('evidence-matrix-cell', [textParam(id), integerParam(revision)]);
  const row = rows[0];
  if (row === undefined) throw notFound();
  if (row.length !== 10) throw shapeErr('evidence-matrix-cell');
  return {
    id: rowText(row, 0, 'evidence-matrix-cell'), matrixId: rowText(row, 1, 'evidence-matrix-cell'),
    paperId: rowText(row, 2, 'evidence-matrix-cell'), dimensionId: rowText(row, 3, 'evidence-matrix-cell'),
    coverageState: rowText(row, 4, 'evidence-matrix-cell'), coverageNote: rowText(row, 5, 'evidence-matrix-cell'),
    statements: parseJson<JsonValue>(rowText(row, 6, 'evidence-matrix-cell'), '矩阵单元陈述'),
    provenanceKind: rowText(row, 7, 'evidence-matrix-cell'),
    revision: safeNum(revision, 'cell revision'),
    createdAt: rowText(row, 8, 'evidence-matrix-cell'), updatedAt: rowText(row, 9, 'evidence-matrix-cell'),
  };
}

function decodeCellDraft(value: JsonValue | undefined): {readonly draft: EvidenceMatrixCellDraft; readonly wire: JsonValue} {
  const r = reqObj(value, '证据矩阵单元参数无效');
  if (!Array.isArray(r.statements)) throw new BackendFailure('invalid_input', '矩阵陈述参数无效');
  const statements: EvidenceMatrixStatement[] = r.statements.map(entry => {
    const o = reqObj(entry, '矩阵陈述参数无效');
    return {id: reqStr(o, 'id', '矩阵陈述参数无效'), text: reqStr(o, 'text', '矩阵陈述参数无效'),
      epistemicRole: reqStr(o, 'epistemicRole', '矩阵陈述参数无效'),
      evidenceAnchorIds: reqStrArr(o, 'evidenceAnchorIds', '矩阵陈述参数无效')};
  });
  const draft: EvidenceMatrixCellDraft = {
    matrixId: reqStr(r, 'matrixId', '证据矩阵单元参数无效'), paperId: reqStr(r, 'paperId', '证据矩阵单元参数无效'),
    dimensionId: reqStr(r, 'dimensionId', '证据矩阵单元参数无效'), coverageState: reqStr(r, 'coverageState', '证据矩阵单元参数无效'),
    coverageNote: reqStr(r, 'coverageNote', '证据矩阵单元参数无效'), statements,
    expectedRevision: optInt(r, 'expectedRevision', '证据矩阵单元参数无效'),
    changeReason: reqStr(r, 'changeReason', '证据矩阵单元参数无效'),
  };
  const wire: JsonValue = {
    matrixId: draft.matrixId, paperId: draft.paperId, dimensionId: draft.dimensionId,
    coverageState: draft.coverageState, coverageNote: draft.coverageNote,
    statements: statements.map(s => ({id: s.id, text: s.text, epistemicRole: s.epistemicRole, evidenceAnchorIds: [...s.evidenceAnchorIds]})),
    ...(draft.expectedRevision === null ? {} : {expectedRevision: Number(draft.expectedRevision)}),
    changeReason: draft.changeReason,
  };
  return {draft, wire};
}

export function createLiteratureResearchHandlers(): Readonly<Record<string, OperationHandler>> {
  return {
    async list_runtime_derived_research_views(context) {
      const record = reqObj(context.payload, '派生视图列表请求无效。');
      const projectId = reqStr(record, 'projectId', '研究项目标识无效。');
      const idRows = await context.read('derived-view-ids', [textParam(projectId)]);
      const views: JsonValue[] = [];
      for (const row of idRows) views.push(await readDerivedView(context, rowText(row, 0, 'derived-view-ids')));
      return views;
    },

    async save_runtime_derived_research_view(context) {
      const record = reqObj(context.payload, '派生视图保存请求无效。');
      const {draft, wire} = decodeDerivedDraft(record.draft);
      if (validateDerived({kind: 'header', draft}) !== null) throw new BackendFailure('invalid_input', '派生视图参数无效');
      const allowedAnchors: string[] = [];
      for (let ordinal = 0; ordinal < draft.inputs.length; ordinal++) {
        const input = draft.inputs[ordinal]!;
        if (validateDerived({kind: 'input', ordinal: BigInt(ordinal), input}) !== null) {
          throw new BackendFailure('invalid_input', '派生视图输入参数无效');
        }
        const snapRows = await context.read('derived-view-input-snapshot', [
          textParam(input.objectId), integerParam(input.objectRevision), textParam(draft.projectId),
        ]);
        const snapRow = snapRows[0];
        if (snapRow === undefined) throw new BackendFailure('invalid_input', '派生视图输入修订不在项目范围内');
        const snapshot = parseJson<{readonly coverageState?: string; readonly statements?: readonly {readonly evidenceAnchorIds?: readonly string[]}[]}>(
          rowText(snapRow, 0, 'derived-view-input-snapshot'), '矩阵单元版本',
        );
        if (typeof snapshot.coverageState !== 'string' || !Array.isArray(snapshot.statements)
          || validateDerived({kind: 'coverage', ordinal: BigInt(ordinal), snapshot: {coverageState: snapshot.coverageState}}) !== null) {
          throw new BackendFailure('invalid_input', '派生视图输入单元尚未包含有效证据');
        }
        for (const stmt of snapshot.statements) {
          if (Array.isArray(stmt.evidenceAnchorIds)) allowedAnchors.push(...stmt.evidenceAnchorIds);
        }
      }
      for (let ordinal = 0; ordinal < draft.items.length; ordinal++) {
        const item = draft.items[ordinal]!;
        if (validateDerived({kind: 'item', ordinal: BigInt(ordinal), viewKind: draft.viewKind, item, allowedAnchors}) !== null) {
          throw new BackendFailure('invalid_input', '派生视图条目或证据来源无效');
        }
      }
      const inputsJson = JSON.stringify((wire as {inputs: JsonValue}).inputs);
      const itemsJson = JSON.stringify((wire as {items: JsonValue}).items);
      const snapshotJson = JSON.stringify(wire);
      let id: string;
      let revision: bigint;
      if (draft.id === null) {
        if (draft.expectedRevision !== null) throw new BackendFailure('invalid_input', '新派生视图不能携带预期版本');
        id = randomUUID();
        revision = 1n;
        await context.write('derived-view-insert', [
          textParam(id), textParam(draft.projectId), textParam(draft.viewKind),
          textParam(draft.title.trim()), textParam(draft.scopeNote.trim()),
          textParam(inputsJson), textParam(itemsJson), textParam(draft.reviewState),
        ]);
      } else {
        id = draft.id;
        const headerRows = await context.read('derived-view-header', [textParam(id)]);
        const header = headerRows[0];
        if (header === undefined) throw notFound();
        const project = rowText(header, 0, 'derived-view-header');
        const current = rowInt(header, 1, 'derived-view-header');
        const provenance = rowText(header, 2, 'derived-view-header');
        if (project !== draft.projectId) throw new BackendFailure('invalid_input', '派生视图不能移动到另一项目');
        if (draft.expectedRevision !== current) throw revisionConflict(current);
        revision = current + 1n;
        const nextProvenance = nextDerivedProvenance(provenance, draft.reviewState);
        const changed = await context.write('derived-view-update', [
          textParam(id), textParam(draft.viewKind), textParam(draft.title.trim()), textParam(draft.scopeNote.trim()),
          textParam(inputsJson), textParam(itemsJson), textParam(draft.reviewState),
          textParam(nextProvenance), integerParam(revision), integerParam(current),
        ]);
        if (changed !== 1n) throw revisionConflict(current);
      }
      await context.write('derived-view-revision', [
        textParam(randomUUID()), textParam(id), integerParam(revision), textParam(snapshotJson), textParam(draft.changeReason.trim()),
      ]);
      return readDerivedView(context, id);
    },

    async list_runtime_reference_records(context) {
      const record = reqObj(context.payload, '参考条目列表请求无效。');
      const paperId = reqStr(record, 'paperId', '文献标识无效。');
      const idRows = await context.read('reference-records-ids', [textParam(paperId)]);
      const records: JsonValue[] = [];
      for (const row of idRows) records.push(await readReferenceRecord(context, rowText(row, 0, 'reference-records-ids')));
      return records;
    },

    async save_runtime_reference_record(context) {
      const record = reqObj(context.payload, '参考条目保存请求无效。');
      const {draft, wire} = decodeReferenceDraft(record.draft);
      validateReferenceDraftLocal(draft);
      if (!await scalarBool(context, 'reference-records-anchor-belongs', [textParam(draft.sourceAnchorId), textParam(draft.citingPaperId)])) {
        throw new BackendFailure('invalid_input', '参考条目来源必须属于当前文献');
      }
      if (draft.usageAnchorId !== null
        && !await scalarBool(context, 'reference-records-anchor-belongs', [textParam(draft.usageAnchorId), textParam(draft.citingPaperId)])) {
        throw new BackendFailure('invalid_input', '参考条目来源必须属于当前文献');
      }
      if (draft.matchedItemId !== null
        && !await scalarBool(context, 'reference-records-matched-exists', [textParam(draft.matchedItemId)])) {
        throw new BackendFailure('invalid_input', '匹配的文献对象不存在');
      }
      const fieldsJson = JSON.stringify((wire as {fields: JsonValue}).fields);
      const snapshotJson = JSON.stringify(wire);
      const baseParams = (id: string): DataValue[] => [
        textParam(id), textParam(draft.citingPaperId), textParam(draft.sourceAnchorId),
        textParam(draft.rawText.trim()), textParam(fieldsJson), textParam(draft.parseState),
        textParam(draft.identityState), optionalTextParam(draft.matchedItemId),
        textParam(draft.semanticState), optionalTextParam(draft.usageKind),
        textParam(draft.usageSummary.trim()), optionalTextParam(draft.usageAnchorId),
      ];
      let id: string;
      let revision: bigint;
      if (draft.id === null) {
        if (draft.expectedRevision !== null) throw new BackendFailure('invalid_input', '新参考条目不能携带预期版本');
        id = randomUUID();
        revision = 1n;
        await context.write('reference-records-insert', baseParams(id));
      } else {
        id = draft.id;
        const headerRows = await context.read('reference-records-header', [textParam(id)]);
        const header = headerRows[0];
        if (header === undefined) throw notFound();
        const current = rowInt(header, 0, 'reference-records-header');
        if (draft.citingPaperId !== rowText(header, 1, 'reference-records-header')
          || draft.sourceAnchorId !== rowText(header, 2, 'reference-records-header')) {
          throw new BackendFailure('invalid_input', '参考条目不能改写所属文献或原始来源');
        }
        if (draft.expectedRevision !== current) throw revisionConflict(current);
        revision = current + 1n;
        const changed = await context.write('reference-records-update', [
          ...baseParams(id), integerParam(revision), integerParam(current),
        ]);
        if (changed !== 1n) throw revisionConflict(current);
      }
      await context.write('reference-records-revision', [
        textParam(randomUUID()), textParam(id), integerParam(revision), textParam(snapshotJson), textParam(draft.changeReason.trim()),
      ]);
      return readReferenceRecord(context, id);
    },

    async list_runtime_evidence_matrices(context) {
      const record = reqObj(context.payload, '证据矩阵列表请求无效。');
      const projectId = reqStr(record, 'projectId', '研究项目标识无效。');
      const idRows = await context.read('evidence-matrix-ids', [textParam(projectId)]);
      const matrices: JsonValue[] = [];
      for (const row of idRows) matrices.push(encodeMatrix(await readMatrix(context, rowText(row, 0, 'evidence-matrix-ids'))));
      return matrices;
    },

    async list_runtime_evidence_matrix_cells(context) {
      const record = reqObj(context.payload, '证据矩阵单元列表请求无效。');
      const matrixId = reqStr(record, 'matrixId', '证据矩阵标识无效。');
      await readMatrix(context, matrixId);
      const keyRows = await context.read('evidence-matrix-cell-keys', [textParam(matrixId)]);
      const cells: JsonValue[] = [];
      for (const row of keyRows) {
        cells.push(await readMatrixCell(context, rowText(row, 0, 'evidence-matrix-cell-keys'), rowInt(row, 1, 'evidence-matrix-cell-keys')));
      }
      return cells;
    },

    async save_runtime_evidence_matrix_cell(context) {
      const record = reqObj(context.payload, '证据矩阵单元保存请求无效。');
      const {draft, wire} = decodeCellDraft(record.draft);
      const matrix = await readMatrix(context, draft.matrixId);
      if (decideEvidenceMatrix({kind: 'cell', draft, matrix}).rejection !== null) {
        throw new BackendFailure('invalid_input', '证据矩阵单元参数无效');
      }
      const prior: string[] = [];
      for (const statement of draft.statements) {
        if (decideEvidenceMatrix({kind: 'statement', statement, priorStatementIds: prior}).rejection !== null) {
          throw new BackendFailure('invalid_input', '矩阵陈述参数无效');
        }
        for (const anchor of statement.evidenceAnchorIds) {
          if (!await scalarBool(context, 'evidence-matrix-anchor-belongs', [textParam(anchor), textParam(draft.paperId)])) {
            throw new BackendFailure('invalid_input', '矩阵陈述证据必须来自当前单元的论文');
          }
        }
        prior.push(statement.id);
      }
      const statementsJson = JSON.stringify((wire as {statements: JsonValue}).statements);
      const snapshotJson = JSON.stringify(wire);
      const headerRows = await context.read('evidence-matrix-cell-header', [
        textParam(draft.matrixId), textParam(draft.paperId), textParam(draft.dimensionId),
      ]);
      const header = headerRows[0];
      let id: string;
      let revision: bigint;
      if (header === undefined) {
        if (draft.expectedRevision !== null) throw new BackendFailure('invalid_input', '新矩阵单元不能携带预期版本');
        id = randomUUID();
        revision = 1n;
        await context.write('evidence-matrix-cell-insert', [
          textParam(id), textParam(draft.matrixId), textParam(draft.paperId), textParam(draft.dimensionId),
          textParam(draft.coverageState), textParam(draft.coverageNote.trim()), textParam(statementsJson),
        ]);
      } else {
        id = rowText(header, 0, 'evidence-matrix-cell-header');
        const current = rowInt(header, 1, 'evidence-matrix-cell-header');
        if (draft.expectedRevision !== current) throw revisionConflict(current);
        revision = current + 1n;
        const changed = await context.write('evidence-matrix-cell-update', [
          textParam(id), textParam(draft.coverageState), textParam(draft.coverageNote.trim()),
          textParam(statementsJson), integerParam(revision), integerParam(current),
        ]);
        if (changed !== 1n) throw revisionConflict(current);
      }
      await context.write('evidence-matrix-cell-revision', [
        textParam(randomUUID()), textParam(id), integerParam(revision), textParam(snapshotJson), textParam(draft.changeReason.trim()),
      ]);
      return readMatrixCell(context, id, revision);
    },
  };
}
