/** Manual research knowledge operations migrated from Core's
 * literature-knowledge-promotion: definition claims, object revisions, and
 * relation assertions with their endpoint nodes. Validation is the package's
 * own knowledge decision; reads and writes keep the original statement order. */
import {createHash, randomUUID} from 'node:crypto';
import {
  BackendFailure,
  type DataValue,
  type JsonValue,
  type OperationContext,
  type OperationHandler,
} from '../../.dependencies/sdk/web/workbench-backend-sdk/lib/plugin-backend.js';
import {encodeCanonicalJsonValue} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/json-wire.js';
import type {JsonEncodeValue} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/serde-json.js';
import {rustTrim} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/rust-values.js';
import {knowledgeValidation} from './analysis-workflow.mts';

type Row = readonly DataValue[];
type ObjectValue = {readonly [key: string]: JsonValue};
type Node = {readonly kind: string; readonly id: string; readonly label: string; readonly detail: string}
/** A relation endpoint as its revision snapshot records it. */
type Endpoint = {readonly kind: string; readonly id: string; readonly label: string}
interface NodeRef {readonly kind: string; readonly id: string}
type Claim = {
  readonly id: string; readonly conceptId: string; readonly statement: string; readonly scopeNote: string; readonly provenanceKind: string;
  readonly epistemicRole: string; readonly revision: number; readonly evidenceCount: number; readonly createdAt: string; readonly updatedAt: string;
}
type Relation = {
  readonly id: string; readonly projectId?: string; readonly projectTitle?: string; readonly subject: Node; readonly predicateKind: string;
  readonly object: Node; readonly scopeNote: string; readonly provenanceKind: string; readonly epistemicRole: string; readonly revision: number;
  readonly evidenceCount: number; readonly createdAt: string; readonly updatedAt: string;
}
interface RelationSearchPlan {readonly kinds: readonly string[]; readonly finalLimit: bigint | number}
/** One answer of the package's knowledge decision. */
type Decision = {
  readonly kind: string; readonly rejection?: string | {readonly kind: string; readonly currentRevision?: bigint | number} | null;
  readonly result?: {readonly Ok?: unknown; readonly Err?: string};
}

const textParam = (value: string): DataValue => ({kind: 'text', value});
const optionalTextParam = (value: string | null): DataValue => value === null ? {kind: 'null', value: null} : {kind: 'text', value};
const intParam = (value: bigint): DataValue => ({kind: 'integer', value});
const isRecord = (value: JsonValue | undefined): value is ObjectValue =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** The original argument structs: every named field is required. */
function argument(payload: JsonValue, key: string): string {
  const value = isRecord(payload) ? payload[key] : undefined;
  if (typeof value !== 'string') throw new BackendFailure('invalid_input', `${key} 必须是字符串`);
  return value;
}
function optionalArgument(payload: JsonValue, key: string): string | null {
  const value = isRecord(payload) ? payload[key] : undefined;
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new BackendFailure('invalid_input', `${key} 必须是字符串`);
  return value;
}
/** The drafts arrive as the original serde structs, with absent optional fields read as null. */
function draftOf(payload: JsonValue, message: string): ObjectValue {
  const value = isRecord(payload) ? payload.draft : undefined;
  if (!isRecord(value)) throw new BackendFailure('invalid_input', message);
  return value;
}
function fieldString(record: ObjectValue, key: string, message: string): string {
  const value = record[key];
  if (typeof value !== 'string') throw new BackendFailure('invalid_input', message);
  return value;
}
function fieldOption(record: ObjectValue, key: string, message: string): string | null {
  const value = record[key];
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new BackendFailure('invalid_input', message);
  return value;
}
function fieldRevision(record: ObjectValue, key: string, message: string): bigint | null {
  const value = record[key];
  if (value === undefined || value === null) return null;
  // Any i64 is accepted here; the original revision decision answers a stale or negative one.
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw new BackendFailure('invalid_input', message);
  return BigInt(value);
}
function definitionDraft(payload: JsonValue) {
  const draft = draftOf(payload, '定义请求无效'), message = '定义请求字段无效';
  return {
    id: fieldOption(draft, 'id', message), conceptId: fieldString(draft, 'conceptId', message), statement: fieldString(draft, 'statement', message),
    scopeNote: fieldString(draft, 'scopeNote', message), anchorId: fieldOption(draft, 'anchorId', message),
    expectedRevision: fieldRevision(draft, 'expectedRevision', message), changeReason: fieldOption(draft, 'changeReason', message),
  };
}
function relationDraft(payload: JsonValue) {
  const draft = draftOf(payload, '关系请求无效'), message = '关系请求字段无效';
  const node = (key: string): NodeRef => {
    const value = draft[key];
    if (!isRecord(value)) throw new BackendFailure('invalid_input', message);
    return {kind: fieldString(value, 'kind', message), id: fieldString(value, 'id', message)};
  };
  return {
    id: fieldOption(draft, 'id', message), projectId: fieldOption(draft, 'projectId', message), subject: node('subject'),
    predicateKind: fieldString(draft, 'predicateKind', message), object: node('object'), scopeNote: fieldString(draft, 'scopeNote', message),
    anchorId: fieldOption(draft, 'anchorId', message), evidenceStance: fieldOption(draft, 'evidenceStance', message),
    evidenceRationale: fieldOption(draft, 'evidenceRationale', message), expectedRevision: fieldRevision(draft, 'expectedRevision', message),
    changeReason: fieldOption(draft, 'changeReason', message),
  };
}

const mismatch = (statement: string, column: number, expected: string): BackendFailure =>
  new BackendFailure('storage_error', `知识数据库操作失败：Invalid column type: expected ${expected}（${statement}[${column}]）`);
const rowText = (row: Row, index: number, statement: string): string => {
  const value = row[index];
  if (value?.kind !== 'text') throw mismatch(statement, index, 'TEXT');
  return value.value;
};
const rowNullableText = (row: Row, index: number, statement: string): string | null => {
  const value = row[index];
  if (value?.kind === 'null') return null;
  if (value?.kind !== 'text') throw mismatch(statement, index, 'TEXT');
  return value.value;
};
const rowInt = (row: Row, index: number, statement: string): number => {
  const value = row[index];
  if (value?.kind !== 'integer') throw mismatch(statement, index, 'INTEGER');
  return Number(value.value);
};
const notFound = (): BackendFailure => new BackendFailure('not_found', '找不到研究对象或来源锚点');
const revisionConflict = (currentRevision: bigint | number | undefined): BackendFailure => new BackendFailure('revision_conflict',
  `对象版本冲突；当前版本为 ${String(currentRevision)}`, currentRevision === undefined ? undefined : {currentRevision: Number(currentRevision)});
const decide = (input: unknown): Decision => {const value: Decision = knowledgeValidation(input); return value;};
/** The rejection of a `checked` decision, or null. */
function rejectionOf(decision: Decision): string | null {
  const rejection = decision.rejection ?? null;
  if (decision.kind !== 'checked' || rejection !== null && typeof rejection !== 'string') {
    throw new BackendFailure('temporary_unavailable', '知识校验暂不可用');
  }
  return rejection as string | null;
}
/** The original canonical JSON of a revision snapshot: keys in sorted order,
 * and a 64-bit integer written as the encoder writes it. */
const snapshotOf = (value: object): string => {
  const json: JsonEncodeValue = value as unknown as JsonEncodeValue;
  return new TextDecoder().decode(encodeCanonicalJsonValue(json));
};
const digestOf = (value: object): string => createHash('sha256').update(snapshotOf(value)).digest('hex');
const characters = (value: string | null): bigint | null => value === null ? null : BigInt([...value].length);

/** A revision snapshot that is not JSON is reported, never dropped. */
function decodeSnapshot(json: string): JsonValue {
  try {
    return JSON.parse(json) as JsonValue;
  } catch {
    return {decodeError: true};
  }
}

async function activeConceptId(context: OperationContext, id: string): Promise<string> {
  // A definition read or save follows one identity mapping, as the original read does.
  const canonical = await context.read('kp-canonical-concept', [textParam(id)]);
  return canonical[0] === undefined ? id : rowText(canonical[0], 0, 'kp-canonical-concept');
}
async function readDefinitionClaim(context: OperationContext, id: string): Promise<Claim> {
  const statement = 'kp-definition-read', rows = await context.read(statement, [textParam(id)]);
  const row = rows[0];
  if (row === undefined) throw notFound();
  return {
    id: rowText(row, 0, statement), conceptId: rowText(row, 1, statement), statement: rowText(row, 2, statement),
    scopeNote: rowText(row, 3, statement), provenanceKind: rowText(row, 4, statement), epistemicRole: rowText(row, 5, statement),
    revision: rowInt(row, 6, statement), evidenceCount: rowInt(row, 7, statement), createdAt: rowText(row, 8, statement),
    updatedAt: rowText(row, 9, statement),
  };
}
async function readRelation(context: OperationContext, id: string): Promise<Relation> {
  const statement = 'relation-manual-read', rows = await context.read(statement, [textParam(id)]);
  const row = rows[0];
  if (row === undefined) throw notFound();
  const projectId = rowNullableText(row, 1, statement), projectTitle = rowNullableText(row, 2, statement);
  return {
    id: rowText(row, 0, statement), ...(projectId === null ? {} : {projectId}), ...(projectTitle === null ? {} : {projectTitle}),
    subject: {kind: rowText(row, 3, statement), id: rowText(row, 4, statement), label: rowText(row, 5, statement), detail: ''},
    predicateKind: rowText(row, 6, statement),
    object: {kind: rowText(row, 7, statement), id: rowText(row, 8, statement), label: rowText(row, 9, statement), detail: ''},
    scopeNote: rowText(row, 10, statement), provenanceKind: rowText(row, 11, statement), epistemicRole: rowText(row, 12, statement),
    revision: rowInt(row, 13, statement), evidenceCount: rowInt(row, 14, statement), createdAt: rowText(row, 15, statement),
    updatedAt: rowText(row, 16, statement),
  };
}
async function exists(context: OperationContext, statement: string, id: string): Promise<boolean> {
  const row = (await context.read(statement, [textParam(id)]))[0];
  if (row === undefined) throw mismatch(statement, 0, 'INTEGER');
  return rowInt(row, 0, statement) !== 0;
}
async function saveRevision(context: OperationContext, objectKind: string, objectId: string, revision: bigint, snapshot: object,
  editorKind: string, changeReason: string): Promise<void> {
  await context.write('research-revision-insert', [textParam(randomUUID()), textParam(objectKind), textParam(objectId), intParam(revision),
    textParam(snapshotOf(snapshot)), textParam(editorKind), textParam(changeReason)]);
}
/** A relation endpoint: its kind and id are validated before the node is read. */
async function resolveNode(context: OperationContext, node: NodeRef): Promise<Node> {
  const decision = decide({kind: 'relationNode', nodeKind: [...node.kind].slice(0, 64).join(''), idIsEmpty: rustTrim(node.id) === '',
    idBytes: BigInt(Buffer.byteLength(node.id))});
  const result = decision.result;
  if (decision.kind !== 'relationNode' || result?.Ok === undefined) throw new BackendFailure('invalid_input', result?.Err ?? '关系端点无效');
  const kind = String(result.Ok), statement = `relation-node-read-${kind.replace(/_/gu, '-')}`;
  const row = (await context.read(statement, [textParam(node.id)]))[0];
  if (row === undefined) throw notFound();
  return {kind, id: rowText(row, 0, statement), label: rowText(row, 1, statement), detail: rowText(row, 2, statement)};
}

export function createLiteratureKnowledgeHandlers(): Readonly<Record<string, OperationHandler>> {
  return {
    async list_runtime_research_object_revisions(context) {
      const objectKind = argument(context.payload, 'objectKind'), objectId = argument(context.payload, 'objectId');
      const rejection = rejectionOf(decide({kind: 'revisionKind', objectKind}));
      if (rejection !== null) throw new BackendFailure('invalid_input', rejection);
      const statement = 'knowledge-manual-revisions';
      const rows = await context.read(statement, [textParam(objectKind), textParam(objectId)]);
      return rows.map((row) => ({
        id: rowText(row, 0, statement), objectKind: rowText(row, 1, statement), objectId: rowText(row, 2, statement),
        revision: rowInt(row, 3, statement), snapshot: decodeSnapshot(rowText(row, 4, statement)), editorKind: rowText(row, 5, statement),
        changeReason: rowText(row, 6, statement), createdAt: rowText(row, 7, statement),
      }));
    },
    async list_runtime_definition_claims(context) {
      const conceptId = argument(context.payload, 'conceptId');
      const active = await activeConceptId(context, conceptId);
      const claims: Claim[] = [];
      for (const row of await context.read('definition-manual-list', [textParam(active)])) {
        claims.push(await readDefinitionClaim(context, rowText(row, 0, 'definition-manual-list')));
      }
      return claims;
    },
    async list_runtime_relation_assertions(context) {
      const projectId = optionalArgument(context.payload, 'projectId');
      const relations: Relation[] = [];
      for (const row of await context.read('relation-manual-list', [optionalTextParam(projectId)])) {
        relations.push(await readRelation(context, rowText(row, 0, 'relation-manual-list')));
      }
      return relations;
    },
    async search_runtime_relation_nodes(context) {
      const query = argument(context.payload, 'query');
      const decision = decide({kind: 'relationSearch', queryCharacters: BigInt([...rustTrim(query)].length)});
      const plan = decision.result?.Ok as RelationSearchPlan | undefined;
      if (decision.kind !== 'relationSearch' || plan === undefined) throw new BackendFailure('invalid_input', decision.result?.Err ?? '关系检索校验失败');
      const nodes: Node[] = [];
      for (const kind of plan.kinds) {
        const statement = `relation-node-search-${kind.replace(/_/gu, '-')}`;
        for (const row of await context.read(statement, [textParam(rustTrim(query))])) {
          nodes.push({kind, id: rowText(row, 0, statement), label: rowText(row, 1, statement), detail: rowText(row, 2, statement)});
        }
      }
      return nodes.slice(0, Number(plan.finalLimit));
    },
    async save_runtime_definition_claim(context) {
      const draft = definitionDraft(context.payload);
      let currentRevision: bigint | null = null;
      if (draft.id !== null) {
        const statement = 'definition-manual-current-revision', row = (await context.read(statement, [textParam(draft.id)]))[0];
        if (row === undefined) throw notFound();
        currentRevision = BigInt(rowInt(row, 0, statement));
      }
      const revision = decide({kind: 'definitionRevision', expectedRevision: draft.expectedRevision, currentRevision}).rejection;
      if (revision && typeof revision === 'object' && revision.kind === 'newExpectedRevision') throw new BackendFailure('invalid_input', '新建定义不能指定 expectedRevision');
      if (revision && typeof revision === 'object' && revision.kind === 'conflict') throw revisionConflict(revision.currentRevision);
      const conceptId = draft.id === null ? await activeConceptId(context, draft.conceptId) : draft.conceptId;
      const statement = rustTrim(draft.statement), scopeNote = rustTrim(draft.scopeNote);
      const empty = rejectionOf(decide({kind: 'manualDefinition', conceptIdentitySha256: createHash('sha256').update(conceptId).digest('hex'),
        statementIsEmpty: statement === ''}));
      if (empty !== null) throw new BackendFailure('invalid_input', empty);
      const id = draft.id ?? randomUUID();
      if (draft.id === null) {
        await context.write('kp-definition-insert', [textParam(id), textParam(conceptId), textParam(statement), textParam(scopeNote), textParam('human_original')]);
      } else {
        await context.write('definition-manual-update', [textParam(id), textParam(conceptId), textParam(statement), textParam(scopeNote),
          intParam((currentRevision ?? 0n) + 1n)]);
      }
      if (draft.anchorId !== null) await context.write('kp-definition-evidence-insert', [textParam(randomUUID()), textParam(id), textParam(draft.anchorId)]);
      const claim = await readDefinitionClaim(context, id);
      // The original snapshot is written through the claim's i64 fields: integers, not floats.
      await saveRevision(context, 'definition_claim', id, BigInt(claim.revision), {
        ...claim, revision: BigInt(claim.revision), evidenceCount: BigInt(claim.evidenceCount),
      }, 'human', draft.changeReason ?? (draft.id === null ? 'manual_create' : 'manual_edit'));
      return claim;
    },
    async save_runtime_relation_assertion(context) {
      const draft = relationDraft(context.payload);
      // The observed facts of a relation draft, as the original observation reports them.
      const facts = {
        predicateKind: [...draft.predicateKind].slice(0, 64).join(''), scopeCharacters: BigInt([...draft.scopeNote].length),
        reasonCharacters: characters(draft.changeReason), rationaleCharacters: characters(draft.evidenceRationale), anchorPresent: draft.anchorId !== null,
        evidenceStance: draft.evidenceStance === null ? null : [...draft.evidenceStance].slice(0, 64).join(''),
        rationaleIsEmpty: draft.evidenceRationale === null || rustTrim(draft.evidenceRationale) === '',
      };
      const invalid = rejectionOf(decide({kind: 'relationDraft', facts}));
      if (invalid !== null) throw new BackendFailure('invalid_input', invalid);
      const subject = await resolveNode(context, draft.subject), object = await resolveNode(context, draft.object);
      const same = rejectionOf(decide({kind: 'relationEndpoints', same: subject.kind === object.kind && subject.id === object.id,
        subjectSha256: digestOf(subject), objectSha256: digestOf(object)}));
      if (same !== null) throw new BackendFailure('invalid_input', same);
      if (draft.projectId !== null && !(await exists(context, 'kp-project-exists', draft.projectId))) throw notFound();
      if (draft.anchorId !== null && !(await exists(context, 'kp-anchor-exists', draft.anchorId))) throw notFound();
      const current = draft.id === null ? null : await readRelation(context, draft.id);
      const revision = decide({kind: 'relationRevision', currentRevision: current === null ? null : BigInt(current.revision),
        expectedRevision: draft.expectedRevision, currentSha256: current === null ? null : digestOf(current)}).rejection;
      if (revision && typeof revision === 'object' && revision.kind === 'newExpectedRevision') throw new BackendFailure('invalid_input', '新建关系不能指定现有 revision');
      if (revision && typeof revision === 'object' && revision.kind === 'missingExpectedRevision') throw new BackendFailure('invalid_input', '修改关系必须提供 expectedRevision');
      if (revision && typeof revision === 'object' && revision.kind === 'conflict') throw revisionConflict(revision.currentRevision);

      const id = draft.id ?? randomUUID(), next = current === null ? 1n : BigInt(current.revision) + 1n, scopeNote = rustTrim(draft.scopeNote);
      const args = [textParam(id), optionalTextParam(draft.projectId), textParam(subject.kind), textParam(subject.id), textParam(subject.label),
        textParam(draft.predicateKind), textParam(object.kind), textParam(object.id), textParam(object.label), textParam(scopeNote)];
      if (current === null) await context.write('relation-manual-insert', args);
      else if (await context.write('relation-manual-update', [...args, intParam(next), intParam(BigInt(current.revision))]) !== 1n) {
        throw revisionConflict((await readRelation(context, id)).revision);
      }
      const provenanceKind = current?.provenanceKind ?? 'human_original', endpoint = (node: Node): Endpoint => ({kind: node.kind, id: node.id, label: node.label});
      await saveRevision(context, 'relation_assertion', id, next, {
        id, projectId: draft.projectId, subject: endpoint(subject), predicateKind: draft.predicateKind, object: endpoint(object), scopeNote,
        provenanceKind, epistemicRole: 'assertion', revision: next,
      }, 'human', draft.changeReason ?? (current === null ? 'manual_create' : 'manual_edit'));
      if (draft.anchorId !== null && draft.evidenceStance !== null) {
        await context.write('relation-manual-evidence-insert', [textParam(randomUUID()), textParam(id), textParam(draft.anchorId),
          textParam(draft.evidenceStance), textParam(rustTrim(draft.evidenceRationale ?? ''))]);
      }
      return await readRelation(context, id);
    },
  };
}
