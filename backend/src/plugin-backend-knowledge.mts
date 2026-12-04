/** Manual research knowledge reads migrated from Core's
 * literature-knowledge-promotion: object revisions, definition claims, and
 * relation assertions with their endpoint nodes. Validation is the package's
 * own knowledge decision; the reads keep the original statement order. */
import {
  BackendFailure,
  type DataValue,
  type JsonValue,
  type OperationContext,
  type OperationHandler,
} from '../../.dependencies/sdk/web/workbench-backend-sdk/lib/plugin-backend.js';
import {rustTrim} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/rust-values.js';
import {knowledgeValidation} from './analysis-workflow.mts';

type Row = readonly DataValue[];
type ObjectValue = {readonly [key: string]: JsonValue};

const textParam = (value: string): DataValue => ({kind: 'text', value});
const optionalTextParam = (value: string | null): DataValue => value === null ? {kind: 'null', value: null} : {kind: 'text', value};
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

/** A revision snapshot that is not JSON is reported, never dropped. */
function decodeSnapshot(json: string): JsonValue {
  try {
    return JSON.parse(json) as JsonValue;
  } catch {
    return {decodeError: true};
  }
}

async function readDefinitionClaim(context: OperationContext, id: string): Promise<ObjectValue> {
  const rows = await context.read('kp-definition-read', [textParam(id)]);
  const row = rows[0];
  if (row === undefined) throw new BackendFailure('not_found', '找不到研究对象或来源锚点');
  const statement = 'kp-definition-read';
  return {
    id: rowText(row, 0, statement), conceptId: rowText(row, 1, statement), statement: rowText(row, 2, statement),
    scopeNote: rowText(row, 3, statement), provenanceKind: rowText(row, 4, statement), epistemicRole: rowText(row, 5, statement),
    revision: rowInt(row, 6, statement), evidenceCount: rowInt(row, 7, statement), createdAt: rowText(row, 8, statement),
    updatedAt: rowText(row, 9, statement),
  };
}

async function readRelation(context: OperationContext, id: string): Promise<ObjectValue> {
  const rows = await context.read('relation-manual-read', [textParam(id)]);
  const row = rows[0];
  if (row === undefined) throw new BackendFailure('not_found', '找不到研究对象或来源锚点');
  const statement = 'relation-manual-read';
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

interface RelationSearchPlan {readonly kinds: readonly string[]; readonly finalLimit: bigint | number}

export function createLiteratureKnowledgeHandlers(): Readonly<Record<string, OperationHandler>> {
  return {
    async list_runtime_research_object_revisions(context) {
      const objectKind = argument(context.payload, 'objectKind'), objectId = argument(context.payload, 'objectId');
      const checked = knowledgeValidation({kind: 'revisionKind', objectKind}) as {kind: string; rejection: string | null};
      if (checked.kind !== 'checked' || checked.rejection !== null) throw new BackendFailure('invalid_input', checked.rejection ?? '不支持的研究对象类型');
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
      // A definition read follows one identity mapping, as the original read does.
      const canonical = await context.read('kp-canonical-concept', [textParam(conceptId)]);
      const active = canonical[0] === undefined ? conceptId : rowText(canonical[0], 0, 'kp-canonical-concept');
      const claims: ObjectValue[] = [];
      for (const row of await context.read('definition-manual-list', [textParam(active)])) {
        claims.push(await readDefinitionClaim(context, rowText(row, 0, 'definition-manual-list')));
      }
      return claims;
    },
    async list_runtime_relation_assertions(context) {
      const projectId = optionalArgument(context.payload, 'projectId');
      const relations: ObjectValue[] = [];
      for (const row of await context.read('relation-manual-list', [optionalTextParam(projectId)])) {
        relations.push(await readRelation(context, rowText(row, 0, 'relation-manual-list')));
      }
      return relations;
    },
    async search_runtime_relation_nodes(context) {
      const query = argument(context.payload, 'query');
      const decision = knowledgeValidation({kind: 'relationSearch', queryCharacters: BigInt([...rustTrim(query)].length)}) as
        {kind: string; result: {Ok?: RelationSearchPlan; Err?: string}};
      if (decision.kind !== 'relationSearch' || decision.result.Ok === undefined) {
        throw new BackendFailure('invalid_input', decision.result.Err ?? '关系检索校验失败');
      }
      const plan = decision.result.Ok, nodes: ObjectValue[] = [];
      for (const kind of plan.kinds) {
        const statement = `relation-node-search-${kind.replace(/_/gu, '-')}`;
        for (const row of await context.read(statement, [textParam(rustTrim(query))])) {
          nodes.push({kind, id: rowText(row, 0, statement), label: rowText(row, 1, statement), detail: rowText(row, 2, statement)});
        }
      }
      return nodes.slice(0, Number(plan.finalLimit));
    },
  };
}
