import {randomUUID} from 'node:crypto';
import {
  BackendFailure,
  type DataValue,
  type JsonValue,
  type OperationContext,
  type OperationHandler,
} from '../../.dependencies/sdk/web/workbench-backend-sdk/lib/plugin-backend.js';
import {prepareSearch} from './concepts.mts';
import {
  decideEvidenceMatrix,
  type EvidenceMatrixDimension,
  type EvidenceMatrixDraft,
} from './evidence-matrix.mts';
import {decideEvidenceWrite, evidenceWriteRejectionMessage} from './evidence-write.mts';
import {prepareReadingUnit, type StructuredReadingUnitDraft} from './reading-units.mts';
import {canonicalJson} from './knowledge-support.mts';

type Row = readonly DataValue[];

const textParam = (value: string): DataValue => ({kind: 'text', value});
const optTextParam = (value: string | null): DataValue =>
  value === null ? {kind: 'null', value: null} : {kind: 'text', value};
const intParam = (value: bigint): DataValue => ({kind: 'integer', value});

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
const optInt = (r: {readonly [key: string]: JsonValue}, k: string, msg: string): bigint | null => {
  const v = r[k]; if (v === undefined || v === null) return null;
  if (typeof v !== 'number' || !Number.isSafeInteger(v)) throw new BackendFailure('invalid_input', msg);
  return BigInt(v);
};
const reqStrArr = (r: {readonly [key: string]: JsonValue}, k: string, msg: string): readonly string[] => {
  const v = r[k]; if (!Array.isArray(v) || v.some(x => typeof x !== 'string')) throw new BackendFailure('invalid_input', msg);
  return v as readonly string[];
};
const shapeErr = (detail: string): BackendFailure => new BackendFailure('storage_error', `证据数据行格式无效：${detail}`);
const rowText = (row: Row, i: number, g: string): string => {const v = row[i]; if (v?.kind !== 'text') throw shapeErr(`${g}[${i}]`); return v.value;};
const rowOptText = (row: Row, i: number, g: string): string | null => {const v = row[i]; if (v?.kind === 'null') return null; if (v?.kind !== 'text') throw shapeErr(`${g}[${i}]`); return v.value;};
const rowInt = (row: Row, i: number, g: string): bigint => {const v = row[i]; if (v?.kind !== 'integer') throw shapeErr(`${g}[${i}]`); return v.value;};
const safeNum = (v: bigint, g: string): number => {
  if (v < BigInt(Number.MIN_SAFE_INTEGER) || v > BigInt(Number.MAX_SAFE_INTEGER)) throw shapeErr(`${g} range`);
  return Number(v);
};

function parseJson<T>(raw: string, fallback?: T): T {
  try {return JSON.parse(raw) as T;} catch {
    if (fallback !== undefined) return fallback;
    throw new BackendFailure('invalid_input', '结构化字段存储格式无效');
  }
}

async function scalarBool(context: OperationContext, statement: string, args: readonly DataValue[]): Promise<boolean> {
  const rows = await context.read(statement, args);
  const row = rows[0];
  if (row === undefined || row.length !== 1) throw shapeErr(statement);
  return rowInt(row, 0, statement) !== 0n;
}

// --- Evidence Read & Write ---

function decodeClaimRow(row: Row, g: string): JsonValue {
  return {
    id: rowText(row, 0, g),
    projectId: rowOptText(row, 1, g),
    projectTitle: rowOptText(row, 2, g),
    statement: rowText(row, 3, g),
    origin: rowText(row, 4, g),
    provenanceKind: rowText(row, 5, g),
    epistemicRole: rowText(row, 6, g),
    revision: safeNum(rowInt(row, 7, g), g),
    evidenceCount: safeNum(rowInt(row, 8, g), g),
    createdAt: rowText(row, 9, g),
    updatedAt: rowText(row, 10, g),
  };
}

function decodeSourceRow(row: Row, g: string): JsonValue {
  const rects = parseJson<JsonValue>(rowText(row, 9, g), []);
  return {
    anchorId: rowText(row, 0, g),
    annotationId: rowOptText(row, 1, g),
    itemId: rowText(row, 2, g),
    itemTitle: rowText(row, 3, g),
    attachmentId: rowText(row, 4, g),
    attachmentName: rowText(row, 5, g),
    contentSha256: rowText(row, 6, g),
    pageIndex: safeNum(rowInt(row, 7, g), g),
    pageLabel: rowOptText(row, 8, g),
    rects,
    quoteExact: rowText(row, 10, g),
    quotePrefix: rowText(row, 11, g),
    quoteSuffix: rowText(row, 12, g),
    annotationType: rowOptText(row, 13, g),
    annotationBody: rowText(row, 14, g),
    createdAt: rowText(row, 15, g),
  };
}

async function readSourceAnchor(context: OperationContext, anchorId: string): Promise<JsonValue> {
  const rows = await context.read('evidence-read-source', [textParam(anchorId)]);
  const row = rows[0];
  if (row === undefined) throw new BackendFailure('not_found', '找不到证据来源锚点');
  return decodeSourceRow(row, 'evidence-read-source');
}

async function readClaim(context: OperationContext, id: string): Promise<JsonValue> {
  const rows = await context.read('evidence-write-claim', [textParam(id)]);
  const row = rows[0];
  if (row === undefined) throw new BackendFailure('not_found', '找不到研究观点');
  return decodeClaimRow(row, 'evidence-write-claim');
}

interface ClaimDraftInput {
  readonly id: string | null;
  readonly projectId: string | null;
  readonly statement: string;
  readonly epistemicRole: string;
  readonly expectedRevision: bigint | null;
  readonly changeReason: string | null;
}

function decodeClaimDraft(value: JsonValue | undefined): ClaimDraftInput {
  const r = reqObj(value, '观点草稿无效');
  return {
    id: optStr(r, 'id', '观点标识无效'),
    projectId: optStr(r, 'projectId', '研究项目标识无效'),
    statement: reqStr(r, 'statement', '观点内容无效').trim(),
    epistemicRole: reqStr(r, 'epistemicRole', '认识角色无效'),
    expectedRevision: optInt(r, 'expectedRevision', '预期版本无效'),
    changeReason: optStr(r, 'changeReason', '修改说明无效'),
  };
}

async function saveClaimCore(context: OperationContext, draft: ClaimDraftInput): Promise<JsonValue> {
  const decision = decideEvidenceWrite({kind: 'claim', statement: draft.statement, epistemicRole: draft.epistemicRole});
  if (decision.rejection !== null) {
    throw new BackendFailure('invalid_input', evidenceWriteRejectionMessage(decision.rejection));
  }
  const id = draft.id ?? randomUUID();
  const revRows = await context.read('evidence-write-revision', [textParam(id)]);
  let revision: bigint;
  if (revRows[0] !== undefined) {
    const current = rowInt(revRows[0], 0, 'evidence-write-revision');
    if (draft.expectedRevision !== current) {
      throw new BackendFailure('revision_conflict', `观点版本冲突；当前版本为 v${current}`, {currentRevision: safeNum(current, 'revision')});
    }
    revision = current + 1n;
    await context.write('evidence-write-update', [
      textParam(id), optTextParam(draft.projectId), textParam(draft.statement),
      textParam(draft.epistemicRole), intParam(revision),
    ]);
  } else {
    if (draft.expectedRevision !== null) throw new BackendFailure('not_found', '找不到研究观点');
    revision = 1n;
    await context.write('evidence-write-insert', [
      textParam(id), optTextParam(draft.projectId), textParam(draft.statement), textParam(draft.epistemicRole),
    ]);
  }
  const claim = await readClaim(context, id) as {readonly [k: string]: JsonValue};
  const snapshot = JSON.stringify({
    id: claim.id,
    projectId: claim.projectId,
    statement: claim.statement,
    provenanceKind: claim.provenanceKind,
    epistemicRole: claim.epistemicRole,
    revision: claim.revision,
  });
  await context.write('evidence-write-history', [
    textParam(randomUUID()), textParam(id), intParam(revision), textParam(snapshot), textParam(draft.changeReason ?? 'manual_save'),
  ]);
  return readClaim(context, id);
}

async function linkEvidenceCore(
  context: OperationContext,
  claimId: string,
  anchorId: string,
  stance: string,
  rationale: string,
): Promise<JsonValue> {
  const decision = decideEvidenceWrite({kind: 'stance', stance});
  if (decision.rejection !== null) {
    throw new BackendFailure('invalid_input', evidenceWriteRejectionMessage(decision.rejection));
  }
  const trimmedRationale = rationale.trim();
  await context.write('evidence-write-link-upsert', [
    textParam(randomUUID()), textParam(claimId), textParam(anchorId), textParam(stance), textParam(trimmedRationale),
  ]);
  const rows = await context.read('evidence-write-link-lookup', [textParam(claimId), textParam(anchorId), textParam(stance)]);
  const row = rows[0];
  if (row === undefined) throw new BackendFailure('not_found', '找不到证据关联');
  const source = await readSourceAnchor(context, anchorId);
  return {
    id: rowText(row, 0, 'evidence-write-link-lookup'),
    claimId,
    stance,
    rationale: trimmedRationale,
    source,
    createdAt: rowText(row, 1, 'evidence-write-link-lookup'),
  };
}

// --- Evidence Matrix Save ---

function decodeMatrixDraft(value: JsonValue | undefined): {readonly draft: EvidenceMatrixDraft; readonly wire: JsonValue} {
  const r = reqObj(value, '证据矩阵参数无效');
  const rawDims = r.dimensions;
  if (!Array.isArray(rawDims)) throw new BackendFailure('invalid_input', '证据矩阵维度无效');
  const dimensions: EvidenceMatrixDimension[] = rawDims.map(entry => {
    const o = reqObj(entry, '证据矩阵维度无效');
    return {id: reqStr(o, 'id', '维度标识无效'), label: reqStr(o, 'label', '维度名称无效')};
  });
  const draft: EvidenceMatrixDraft = {
    id: optStr(r, 'id', '证据矩阵标识无效'),
    projectId: reqStr(r, 'projectId', '研究项目标识无效'),
    title: reqStr(r, 'title', '证据矩阵标题无效'),
    paperIds: reqStrArr(r, 'paperIds', '文献范围无效'),
    dimensions,
    expectedRevision: optInt(r, 'expectedRevision', '预期版本无效'),
    changeReason: reqStr(r, 'changeReason', '修改说明无效'),
  };
  return {draft, wire: r};
}

async function readMatrixWire(context: OperationContext, id: string): Promise<JsonValue> {
  const rows = await context.read('evidence-matrix-matrix', [textParam(id)]);
  const row = rows[0];
  if (row === undefined) throw new BackendFailure('not_found', '找不到证据矩阵');
  return {
    id: rowText(row, 0, 'evidence-matrix-matrix'),
    projectId: rowText(row, 1, 'evidence-matrix-matrix'),
    title: rowText(row, 2, 'evidence-matrix-matrix'),
    paperIds: parseJson<JsonValue>(rowText(row, 3, 'evidence-matrix-matrix')),
    dimensions: parseJson<JsonValue>(rowText(row, 4, 'evidence-matrix-matrix')),
    revision: safeNum(rowInt(row, 5, 'evidence-matrix-matrix'), 'evidence-matrix-matrix'),
    createdAt: rowText(row, 6, 'evidence-matrix-matrix'),
    updatedAt: rowText(row, 7, 'evidence-matrix-matrix'),
  };
}

// --- Structured Reading Units ---

function readingUnitRejectionMessage(reason: string): string {
  switch (reason) {
    case 'emptyBody': return '阅读单元内容不能为空';
    case 'titleTooLong': return '阅读单元标题过长';
    case 'unitKind': return '不支持的阅读单元类型';
    case 'epistemicRole': return '不支持的认识角色';
    case 'evidenceStance': return '不支持的证据关系';
    case 'newExpectedRevision': return '新建阅读单元不能携带预期版本';
    default: return '阅读单元参数无效';
  }
}

async function readStructuredReadingUnit(context: OperationContext, id: string): Promise<JsonValue> {
  const rows = await context.read('reading-units-read', [textParam(id)]);
  const row = rows[0];
  if (row === undefined) throw new BackendFailure('not_found', '找不到结构化阅读单元');
  const templateRows = await context.read('reading-units-template-read', [textParam(id)]);
  const template = templateRows[0];
  return {
    id: rowText(row, 0, 'reading-units-read'),
    projectId: rowOptText(row, 1, 'reading-units-read'),
    projectTitle: rowOptText(row, 2, 'reading-units-read'),
    paperId: rowOptText(row, 3, 'reading-units-read'),
    paperTitle: rowOptText(row, 4, 'reading-units-read'),
    unitKind: rowText(row, 5, 'reading-units-read'),
    title: rowText(row, 6, 'reading-units-read'),
    body: rowText(row, 7, 'reading-units-read'),
    provenanceKind: rowText(row, 8, 'reading-units-read'),
    epistemicRole: rowText(row, 9, 'reading-units-read'),
    revision: safeNum(rowInt(row, 10, 'reading-units-read'), 'reading-units-read'),
    evidenceCount: safeNum(rowInt(row, 11, 'reading-units-read'), 'reading-units-read'),
    createdAt: rowText(row, 12, 'reading-units-read'),
    updatedAt: rowText(row, 13, 'reading-units-read'),
    templateField: template === undefined ? null : {
      portraitCandidateId: rowText(template, 0, 'reading-units-template-read'),
      fieldId: rowText(template, 1, 'reading-units-template-read'),
    },
  };
}

// --- Concepts Search ---

export async function readTerm(context: OperationContext, id: string): Promise<JsonValue> {
  const rows = await context.read('concepts-term-read', [textParam(id)]);
  const row = rows[0];
  if (row === undefined) throw new BackendFailure('not_found', '找不到术语');
  return {
    id: rowText(row, 0, 'concepts-term-read'),
    text: rowText(row, 1, 'concepts-term-read'),
    normalizedText: rowText(row, 2, 'concepts-term-read'),
    language: rowText(row, 3, 'concepts-term-read'),
    provenanceKind: rowText(row, 4, 'concepts-term-read'),
    revision: safeNum(rowInt(row, 5, 'concepts-term-read'), 'concepts-term-read'),
    createdAt: rowText(row, 6, 'concepts-term-read'),
    updatedAt: rowText(row, 7, 'concepts-term-read'),
  };
}

export async function readConcept(context: OperationContext, id: string): Promise<JsonValue> {
  const mainRows = await context.read('concepts-main', [textParam(id)]);
  const main = mainRows[0];
  if (main === undefined) throw new BackendFailure('not_found', '找不到研究概念');
  const termRows = await context.read('concepts-terms', [textParam(id)]);
  const mappings = termRows.map(row => [rowText(row, 0, 'concepts-terms'), rowText(row, 1, 'concepts-terms')] as const);
  const preferredId = mappings.find(([, relation]) => relation === 'preferred')?.[0] ?? null;
  if (preferredId === null) throw new BackendFailure('invalid_state', '概念缺少首选术语');
  const terms: JsonValue[] = [];
  for (const [termId] of mappings) terms.push(await readTerm(context, termId));
  const preferredTerm = await readTerm(context, preferredId);
  return {
    id,
    preferredTerm,
    terms,
    label: rowText(main, 0, 'concepts-main'),
    explanation: rowText(main, 1, 'concepts-main'),
    disambiguation: rowText(main, 2, 'concepts-main'),
    domain: rowText(main, 3, 'concepts-main'),
    tradition: rowText(main, 4, 'concepts-main'),
    period: rowText(main, 5, 'concepts-main'),
    provenanceKind: rowText(main, 6, 'concepts-main'),
    revision: safeNum(rowInt(main, 7, 'concepts-main'), 'concepts-main'),
    definitionCount: safeNum(rowInt(main, 8, 'concepts-main'), 'concepts-main'),
    sourceCount: safeNum(rowInt(main, 9, 'concepts-main'), 'concepts-main'),
    createdAt: rowText(main, 10, 'concepts-main'),
    updatedAt: rowText(main, 11, 'concepts-main'),
  };
}

export function createLiteratureEvidenceHandlers(): Readonly<Record<string, OperationHandler>> {
  return {
    async list_runtime_evidence_claims(context) {
      const r = reqObj(context.payload, '观点列表请求无效');
      const projectId = optStr(r, 'projectId', '研究项目标识无效');
      const rows = await context.read('evidence-read-claims', [optTextParam(projectId)]);
      return rows.map(row => decodeClaimRow(row, 'evidence-read-claims'));
    },

    async list_runtime_evidence_sources(context) {
      const r = reqObj(context.payload, '证据来源列表请求无效');
      const projectId = optStr(r, 'projectId', '研究项目标识无效');
      const rows = await context.read('evidence-read-sources', [optTextParam(projectId)]);
      return rows.map(row => decodeSourceRow(row, 'evidence-read-sources'));
    },

    async list_runtime_claim_evidence(context) {
      const r = reqObj(context.payload, '观点证据列表请求无效');
      const claimId = reqStr(r, 'claimId', '观点标识无效');
      const rows = await context.read('evidence-read-links', [textParam(claimId)]);
      const links: JsonValue[] = [];
      for (const row of rows) {
        const anchorId = rowText(row, 1, 'evidence-read-links');
        links.push({
          id: rowText(row, 0, 'evidence-read-links'),
          claimId,
          stance: rowText(row, 2, 'evidence-read-links'),
          rationale: rowText(row, 3, 'evidence-read-links'),
          source: await readSourceAnchor(context, anchorId),
          createdAt: rowText(row, 4, 'evidence-read-links'),
        });
      }
      return links;
    },

    async save_runtime_evidence_claim(context) {
      const r = reqObj(context.payload, '观点保存请求无效');
      return saveClaimCore(context, decodeClaimDraft(r.draft));
    },

    async link_runtime_claim_to_anchor(context) {
      const r = reqObj(context.payload, '证据关联请求无效');
      const draft = reqObj(r.draft, '证据关联草稿无效');
      return linkEvidenceCore(
        context,
        reqStr(draft, 'claimId', '观点标识无效'),
        reqStr(draft, 'anchorId', '来源锚点标识无效'),
        reqStr(draft, 'stance', '证据关系无效'),
        reqStr(draft, 'rationale', '关联理由无效'),
      );
    },

    async create_runtime_claim_with_evidence(context) {
      const r = reqObj(context.payload, '带证据观点创建请求无效');
      const claimDraft = decodeClaimDraft(r.claim);
      const evidence = reqObj(r.evidence, '证据草稿无效');
      const anchorId = reqStr(evidence, 'anchorId', '来源锚点标识无效');
      const stance = reqStr(evidence, 'stance', '证据关系无效');
      const rationale = reqStr(evidence, 'rationale', '关联理由无效');
      const saved = await saveClaimCore(context, claimDraft) as {readonly id: string};
      await linkEvidenceCore(context, saved.id, anchorId, stance, rationale);
      return readClaim(context, saved.id);
    },

    async save_runtime_evidence_matrix(context) {
      const r = reqObj(context.payload, '证据矩阵保存请求无效');
      const {draft, wire} = decodeMatrixDraft(r.draft);
      if (decideEvidenceMatrix({kind: 'matrix', draft}).rejection !== null) {
        throw new BackendFailure('invalid_input', '证据矩阵参数无效');
      }
      for (const paperId of draft.paperIds) {
        if (!await scalarBool(context, 'evidence-matrix-project-belongs', [textParam(draft.projectId), textParam(paperId)])) {
          throw new BackendFailure('invalid_input', '证据矩阵只能选择当前项目中的文献');
        }
      }
      const papersJson = JSON.stringify(draft.paperIds);
      const dimsJson = JSON.stringify(draft.dimensions);
      const snapshotJson = JSON.stringify(wire);
      let id: string;
      let revision: bigint;
      if (draft.id === null) {
        if (draft.expectedRevision !== null) throw new BackendFailure('invalid_input', '新证据矩阵不能携带预期版本');
        id = randomUUID();
        revision = 1n;
        await context.write('evidence-matrix-insert', [
          textParam(id), textParam(draft.projectId), textParam(draft.title.trim()), textParam(papersJson), textParam(dimsJson),
        ]);
      } else {
        id = draft.id;
        const headerRows = await context.read('evidence-matrix-header', [textParam(id)]);
        const header = headerRows[0];
        if (header === undefined) throw new BackendFailure('not_found', '找不到证据矩阵');
        if (rowText(header, 0, 'evidence-matrix-header') !== draft.projectId) {
          throw new BackendFailure('invalid_input', '证据矩阵不能移动到另一项目');
        }
        const current = rowInt(header, 1, 'evidence-matrix-header');
        if (draft.expectedRevision !== current) {
          throw new BackendFailure('revision_conflict', `证据矩阵版本冲突；当前版本为 v${current}`, {currentRevision: safeNum(current, 'revision')});
        }
        revision = current + 1n;
        const changed = await context.write('evidence-matrix-update', [
          textParam(id), textParam(draft.title.trim()), textParam(papersJson), textParam(dimsJson),
          intParam(revision), intParam(current),
        ]);
        if (changed !== 1n) {
          throw new BackendFailure('revision_conflict', `证据矩阵版本冲突；当前版本为 v${current}`, {currentRevision: safeNum(current, 'revision')});
        }
      }
      await context.write('evidence-matrix-revision', [
        textParam(randomUUID()), textParam(id), intParam(revision), textParam(snapshotJson), textParam(draft.changeReason.trim()),
      ]);
      return readMatrixWire(context, id);
    },

    async list_runtime_structured_reading_units(context) {
      const r = reqObj(context.payload, '阅读单元列表请求无效');
      const projectId = optStr(r, 'projectId', '研究项目标识无效');
      const paperId = optStr(r, 'paperId', '文献标识无效');
      const idRows = await context.read('reading-units-list', [optTextParam(projectId), optTextParam(paperId)]);
      const units: JsonValue[] = [];
      for (const row of idRows) units.push(await readStructuredReadingUnit(context, rowText(row, 0, 'reading-units-list')));
      return units;
    },

    async save_runtime_structured_reading_unit(context) {
      const r = reqObj(context.payload, '阅读单元保存请求无效');
      const d = reqObj(r.draft, '阅读单元草稿无效');
      const draft: StructuredReadingUnitDraft = {
        id: optStr(d, 'id', '阅读单元标识无效'),
        projectId: optStr(d, 'projectId', '研究项目标识无效'),
        paperId: optStr(d, 'paperId', '文献标识无效'),
        unitKind: reqStr(d, 'unitKind', '阅读单元类型无效'),
        title: reqStr(d, 'title', '阅读单元标题无效'),
        body: reqStr(d, 'body', '阅读单元内容无效'),
        epistemicRole: reqStr(d, 'epistemicRole', '认识角色无效'),
        anchorId: optStr(d, 'anchorId', '来源锚点标识无效'),
        evidenceStance: optStr(d, 'evidenceStance', '证据关系无效'),
        evidenceRationale: optStr(d, 'evidenceRationale', '关联理由无效'),
        expectedRevision: optInt(d, 'expectedRevision', '预期版本无效'),
        changeReason: optStr(d, 'changeReason', '修改说明无效'),
      };
      const prep = prepareReadingUnit({kind: 'save', draft});
      if (prep.status === 'rejected') {
        throw new BackendFailure('invalid_input', readingUnitRejectionMessage(prep.reason));
      }
      const plan = prep.plan;
      if (plan.kind !== 'save') throw new BackendFailure('invalid_state', '阅读单元计划类型无效');
      let id: string;
      let revision: bigint;
      if (draft.id !== null) {
        id = draft.id;
        const revRows = await context.read('reading-units-current-revision', [textParam(id)]);
        const revRow = revRows[0];
        if (revRow === undefined) throw new BackendFailure('not_found', '找不到结构化阅读单元');
        const current = rowInt(revRow, 0, 'reading-units-current-revision');
        if (draft.expectedRevision !== current) {
          throw new BackendFailure('revision_conflict', `阅读单元版本冲突；当前版本为 v${current}`, {currentRevision: safeNum(current, 'revision')});
        }
        revision = current + 1n;
        await context.write('reading-units-update', [
          textParam(id), optTextParam(draft.projectId), optTextParam(draft.paperId),
          textParam(draft.unitKind), textParam(plan.title), textParam(plan.body),
          textParam(draft.epistemicRole), intParam(revision),
        ]);
      } else {
        if (plan.rules.newExpectedRejection !== null) {
          throw new BackendFailure('invalid_input', readingUnitRejectionMessage(plan.rules.newExpectedRejection));
        }
        id = randomUUID();
        revision = plan.rules.initialRevision;
        await context.write('reading-units-insert', [
          textParam(id), optTextParam(draft.projectId), optTextParam(draft.paperId),
          textParam(draft.unitKind), textParam(plan.title), textParam(plan.body),
          textParam(draft.epistemicRole),
        ]);
      }
      const snapshot = canonicalJson({
        id,
        projectId: draft.projectId,
        paperId: draft.paperId,
        unitKind: draft.unitKind,
        title: plan.title,
        body: plan.body,
        provenanceKind: plan.rules.provenanceKind,
        epistemicRole: draft.epistemicRole,
        // The original snapshot carries the revision as a 64-bit integer.
        revision,
      });
      await context.write('research-revision-insert', [
        textParam(randomUUID()), textParam(plan.rules.objectKind), textParam(id),
        intParam(revision), textParam(snapshot), textParam(plan.rules.editorKind), textParam(plan.rules.changeReason),
      ]);
      if (draft.anchorId !== null) {
        await context.write('reading-units-evidence-upsert', [
          textParam(randomUUID()), textParam(id), textParam(draft.anchorId),
          textParam(plan.evidenceStance), textParam(plan.evidenceRationale),
        ]);
      }
      return readStructuredReadingUnit(context, id);
    },

    async search_runtime_research_concepts(context) {
      const r = reqObj(context.payload, '概念搜索请求无效');
      const query = reqStr(r, 'query', '搜索词无效');
      const search = prepareSearch(query);
      const idRows = await context.read('concepts-search', [textParam(search.normalized), textParam(search.pattern)]);
      const concepts: JsonValue[] = [];
      for (const row of idRows) concepts.push(await readConcept(context, rowText(row, 0, 'concepts-search')));
      return concepts;
    },
  };
}
