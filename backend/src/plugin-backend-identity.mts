/** Concept identity operations migrated from Core's
 * literature-knowledge-promotion: the merge preview, the merge and split
 * writes with their event, mapping and relation-impact rows, and the event
 * list. Validation is the package's own knowledge decision and the statement
 * order is the original one. A merged concept's semantic records stay with
 * Core's `core.ai` participant, which retires them in this transaction. */
import {createHash, randomUUID} from 'node:crypto';
import {
  BackendFailure,
  type DataValue,
  type JsonValue,
  type OperationContext,
  type OperationHandler,
} from '../../.dependencies/sdk/web/workbench-backend-sdk/lib/plugin-backend.js';
import {ConceptMergeImpactSerde} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/knowledge-promotion/identity.js';
import {ConceptSerde} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/concepts.js';
import {writeShape} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/serde.js';
import {encodeCanonicalJsonValue, encodeJsonValue} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/json-wire.js';
import type {JsonEncodeValue} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/serde-json.js';
import {rustTrim} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/rust-values.js';
import {knowledgeValidation} from './analysis-workflow.mts';
import {readConcept} from './plugin-backend-evidence.mts';
import {indexConceptSemantic} from './plugin-backend-merge-capture.mts';

type Row = readonly DataValue[];
type ObjectValue = {readonly [key: string]: JsonValue};
type Summary = {
  readonly id: string; readonly label: string; readonly revision: number; readonly termCount: number;
  readonly definitionCount: number; readonly sourceCount: number;
}
type Impact = {readonly survivor: Summary; readonly sources: readonly Summary[]; readonly affectedRelationIds: readonly string[]}
type IdentityEvent = {
  readonly id: string; readonly operation: string; readonly survivor: Summary; readonly sources: readonly Summary[];
  readonly affectedRelationIds: readonly string[]; readonly activeSourceIds: readonly string[]; readonly rationale: string; readonly createdAt: string;
}
type MergeDraft = {readonly survivorId: string; readonly survivorExpectedRevision: number; readonly sources: readonly {readonly id: string; readonly expectedRevision: number}[]; readonly rationale: string}
type SplitDraft = {readonly mergeEventId: string; readonly sourceConceptIds: readonly string[]; readonly rationale: string}
type MergeRequest = {readonly kind: 'preview' | 'merge'; readonly draft: MergeDraft}
type SplitRequest = {readonly kind: 'split'; readonly draft: SplitDraft}
type ListRequest = {readonly kind: 'list'}
/** One answer of the package's knowledge decision. */
type Decision = {
  readonly kind: string; readonly rejection?: string | {readonly kind: string; readonly currentRevision?: bigint | number} | null;
  readonly result?: {readonly Ok?: unknown; readonly Err?: string};
}
type SerdeSummary = Parameters<typeof ConceptMergeImpactSerde.encode>[0]['survivor'];

const textParam = (value: string): DataValue => ({kind: 'text', value});
const intParam = (value: bigint): DataValue => ({kind: 'integer', value});
const isRecord = (value: JsonValue | undefined): value is ObjectValue =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const invalid = (message: string): BackendFailure => new BackendFailure('invalid_input', message);
const notFound = (): BackendFailure => new BackendFailure('not_found', '找不到研究对象或来源锚点');
const revisionConflict = (currentRevision: bigint | number | undefined): BackendFailure => new BackendFailure('revision_conflict',
  `对象版本冲突；当前版本为 ${String(currentRevision)}`, currentRevision === undefined ? undefined : {currentRevision: Number(currentRevision)});
/** The package's knowledge decision; only its original answer is accepted. */
const decide = (input: unknown): Decision => {const value: Decision = knowledgeValidation(input); return value;};
function checked(input: unknown): void {
  const decision = decide(input), rejection = decision.rejection ?? null;
  if (decision.kind !== 'checked' || rejection !== null && typeof rejection !== 'string') throw new BackendFailure('temporary_unavailable', '知识校验暂不可用');
  if (rejection !== null) throw invalid(rejection);
}
const rowText = (row: Row, index: number, statement: string): string => {
  const value = row[index];
  if (value?.kind !== 'text') throw new BackendFailure('storage_error', `知识数据库操作失败：Invalid column type: expected TEXT（${statement}[${index}]）`);
  return value.value;
};
const rowInt = (row: Row, index: number, statement: string): number => {
  const value = row[index];
  if (value?.kind !== 'integer') throw new BackendFailure('storage_error', `知识数据库操作失败：Invalid column type: expected INTEGER（${statement}[${index}]）`);
  return Number(value.value);
};
const textOf = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);
/** The original digest input of an identity decision: the value as its contract encodes it. */
const digest = (value: object): string => {
  const json: JsonEncodeValue = value as unknown as JsonEncodeValue;
  return createHash('sha256').update(encodeCanonicalJsonValue(json)).digest('hex');
};
/** The original byte order of relation identifiers. */
const rustOrder = (left: string, right: string): number => Buffer.compare(Buffer.from(left), Buffer.from(right));

function fieldString(record: ObjectValue, key: string, message: string): string {
  const value = record[key];
  if (typeof value !== 'string') throw invalid(message);
  return value;
}
function fieldRevision(record: ObjectValue, key: string, message: string): number {
  const value = record[key];
  // Any i64 is accepted; the original revision decision answers a stale or negative one.
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw invalid(message);
  return value;
}
/** The request as the adapter sends it: the payload's `request` field. */
function requestOf(payload: JsonValue): ObjectValue {
  const request = isRecord(payload) ? payload.request : undefined;
  if (!isRecord(request)) throw invalid('概念身份请求无效');
  return request;
}
function mergeDraft(request: ObjectValue): MergeDraft {
  const value = request.draft, message = '概念合并请求无效';
  if (!isRecord(value)) throw invalid(message);
  const sources = value.sources;
  if (!Array.isArray(sources)) throw invalid(message);
  return {
    survivorId: fieldString(value, 'survivorId', message), survivorExpectedRevision: fieldRevision(value, 'survivorExpectedRevision', message),
    sources: sources.map((source) => {
      if (!isRecord(source)) throw invalid(message);
      return {id: fieldString(source, 'id', message), expectedRevision: fieldRevision(source, 'expectedRevision', message)};
    }),
    rationale: fieldString(value, 'rationale', message),
  };
}
function splitDraft(request: ObjectValue): SplitDraft {
  const value = request.draft, message = '概念拆回请求无效';
  if (!isRecord(value) || !Array.isArray(value.sourceConceptIds) || value.sourceConceptIds.some(id => typeof id !== 'string')) throw invalid(message);
  return {mergeEventId: fieldString(value, 'mergeEventId', message), sourceConceptIds: value.sourceConceptIds as string[], rationale: fieldString(value, 'rationale', message)};
}

async function summary(context: OperationContext, id: string): Promise<Summary> {
  const statement = 'concept-identity-summary', row = (await context.read(statement, [textParam(id)]))[0];
  if (row === undefined) throw notFound();
  return {
    id: rowText(row, 0, statement), label: rowText(row, 1, statement), revision: rowInt(row, 2, statement), termCount: rowInt(row, 3, statement),
    definitionCount: rowInt(row, 4, statement), sourceCount: rowInt(row, 5, statement),
  };
}
async function exists(context: OperationContext, statement: string, id: string): Promise<boolean> {
  const row = (await context.read(statement, [textParam(id)]))[0];
  if (row === undefined) throw new BackendFailure('storage_error', `知识数据库操作失败：Query returned no rows（${statement}）`);
  return rowInt(row, 0, statement) !== 0;
}
/** The revision of a merge target must match; a target already in another active mapping is refused. */
async function target(context: OperationContext, id: string, source: boolean): Promise<void> {
  const snapshot = await summary(context, id);
  const mapped = await exists(context, 'concept-identity-mapping-exists', id);
  const hasChildren = source && await exists(context, 'concept-identity-children-exist', id);
  checked({kind: 'identityTarget', snapshotSha256: digest(snapshot), mapped, hasChildren});
}
function revision(current: number, expected: number): void {
  const rejection = decide({kind: 'definitionRevision', currentRevision: BigInt(current), expectedRevision: BigInt(expected)}).rejection;
  if (rejection === null || rejection === undefined) return;
  if (typeof rejection === 'object' && rejection.kind === 'conflict') throw revisionConflict(rejection.currentRevision);
  throw new BackendFailure('temporary_unavailable', '知识校验暂不可用');
}
async function affectedRelations(context: OperationContext, sourceIds: readonly string[]): Promise<readonly (readonly [string, string, string])[]> {
  const impacts: [string, string, string][] = [];
  for (const sourceId of sourceIds) {
    const statement = 'concept-identity-relations';
    for (const row of await context.read(statement, [textParam(sourceId)])) {
      impacts.push([rowText(row, 0, statement), rowText(row, 1, statement), rowText(row, 2, statement)]);
    }
  }
  return impacts;
}
async function preview(context: OperationContext, draft: MergeDraft): Promise<Impact> {
  const unique = new Set(draft.sources.map(source => source.id));
  checked({kind: 'identityMergeShape', sourceCount: BigInt(draft.sources.length), survivorIsEmpty: rustTrim(draft.survivorId) === '',
    duplicateSources: unique.size !== draft.sources.length, includesSurvivor: unique.has(draft.survivorId)});
  await target(context, draft.survivorId, false);
  const survivor = await summary(context, draft.survivorId);
  revision(survivor.revision, draft.survivorExpectedRevision);
  const sources: Summary[] = [];
  for (const source of draft.sources) {
    await target(context, source.id, true);
    const item = await summary(context, source.id);
    revision(item.revision, source.expectedRevision);
    sources.push(item);
  }
  const affectedRelationIds = [...new Set((await affectedRelations(context, draft.sources.map(source => source.id))).map(([id]) => id))].sort(rustOrder);
  const impact: Impact = {survivor, sources, affectedRelationIds};
  checked({kind: 'identitySnapshot', snapshotSha256: digest(impact)});
  return impact;
}
/** The event snapshot is stored exactly as the original contract encodes it. */
function encodeImpact(impact: Impact): string {
  try {
    return textOf(ConceptMergeImpactSerde.encode(impact as unknown as Parameters<typeof ConceptMergeImpactSerde.encode>[0]));
  } catch {
    throw invalid('概念身份快照无效');
  }
}
function encodeSources(sourceIds: readonly string[]): string {
  return textOf(encodeJsonValue(sourceIds));
}
async function insertEvent(context: OperationContext, eventId: string, operation: string, sourceIds: readonly string[], impact: Impact, rationale: string): Promise<void> {
  await context.write('concept-identity-event-insert', [textParam(eventId), textParam(operation), textParam(impact.survivor.id),
    textParam(encodeSources(sourceIds)), textParam(encodeImpact(impact)), textParam(rustTrim(rationale))]);
}
async function insertRelationImpacts(context: OperationContext, eventId: string, sourceIds: readonly string[], survivorId: string, isMerge: boolean): Promise<void> {
  for (const [relationId, role, sourceId] of await affectedRelations(context, sourceIds)) {
    const original = isMerge ? sourceId : survivorId, resolved = isMerge ? survivorId : sourceId;
    await context.write('concept-identity-impact-insert', [textParam(eventId), textParam(relationId), textParam(role), textParam(original), textParam(resolved)]);
  }
}
async function eventFrom(context: OperationContext, eventId: string): Promise<IdentityEvent> {
  const statement = 'concept-identity-event-read', row = (await context.read(statement, [textParam(eventId)]))[0];
  if (row === undefined) throw notFound();
  let impact: {survivor: SerdeSummary; sources: readonly SerdeSummary[]};
  try {
    impact = ConceptMergeImpactSerde.decode(new TextEncoder().encode(rowText(row, 1, statement)));
  } catch {
    throw invalid('概念身份事件快照损坏');
  }
  const wire = (item: SerdeSummary): Summary => ({
    id: item.id, label: item.label, revision: Number(item.revision), termCount: Number(item.termCount),
    definitionCount: Number(item.definitionCount), sourceCount: Number(item.sourceCount),
  });
  const active = 'concept-identity-active-sources', relations = 'concept-identity-event-relations';
  const activeSourceIds = (await context.read(active, [textParam(eventId)])).map(source => rowText(source, 0, active));
  const affectedRelationIds = (await context.read(relations, [textParam(eventId)])).map(relation => rowText(relation, 0, relations));
  return {
    id: eventId, operation: rowText(row, 0, statement), survivor: wire(impact.survivor), sources: impact.sources.map(wire), affectedRelationIds, activeSourceIds,
    rationale: rowText(row, 2, statement), createdAt: rowText(row, 3, statement),
  };
}
/** The concept advances one revision, records it, and is indexed again. */
async function revise(context: OperationContext, id: string, reason: string): Promise<void> {
  await context.write('kp-concept-revision-update', [textParam(id)]);
  const concept = await readConcept(context, id);
  let snapshot: JsonEncodeValue;
  try {
    snapshot = writeShape(ConceptSerde.shape, concept) as JsonEncodeValue;
  } catch {
    throw invalid('概念快照无效');
  }
  await context.write('research-revision-insert', [textParam(randomUUID()), textParam('concept'), textParam(id), intParam(BigInt((concept as {revision: number}).revision)),
    textParam(textOf(encodeCanonicalJsonValue(snapshot))), textParam('human'), textParam(reason)]);
  await indexConceptSemantic(context, concept as ObjectValue);
}

export function createLiteratureIdentityHandlers(): Readonly<Record<string, OperationHandler>> {
  return {
    async read_runtime_concept_identity(context) {
      const request = requestOf(context.payload);
      if (request.kind === 'list') {
        const statement = 'concept-identity-events-list', events: IdentityEvent[] = [];
        for (const row of await context.read(statement)) events.push(await eventFrom(context, rowText(row, 0, statement)));
        return {kind: 'events', events};
      }
      if (request.kind !== 'preview') throw invalid('概念身份请求无效');
      return {kind: 'impact', impact: await preview(context, mergeDraft(request))};
    },
    async apply_runtime_concept_identity(context) {
      const request = requestOf(context.payload);
      if (request.kind !== 'merge' && request.kind !== 'split') throw invalid('概念身份请求无效');
      if (request.kind === 'merge') {
        const draft = mergeDraft(request);
        checked({kind: 'identityMergeRationale', characters: BigInt([...draft.rationale].length)});
        const impact = await preview(context, draft), eventId = randomUUID(), sourceIds = impact.sources.map(source => source.id);
        await insertEvent(context, eventId, 'merge', sourceIds, impact, draft.rationale);
        for (const source of sourceIds) await context.write('concept-identity-mapping-insert', [textParam(source), textParam(draft.survivorId), textParam(eventId)]);
        await insertRelationImpacts(context, eventId, sourceIds, draft.survivorId, true);
        // The merged concepts stop being indexed on their own.
        for (const source of sourceIds) await context.callParticipant('core.ai', 'retireSubject', {subjectKind: 'concept', subjectId: source, errorCode: 'concept_merged'});
        await revise(context, draft.survivorId, 'concept_merge');
        return {kind: 'event', event: await eventFrom(context, eventId)};
      }
      const draft = splitDraft(request);
      checked({kind: 'identitySplitShape', sourceCount: BigInt(draft.sourceConceptIds.length), rationaleCharacters: BigInt([...draft.rationale].length),
        duplicateSources: new Set(draft.sourceConceptIds).size !== draft.sourceConceptIds.length});
      const event = await eventFrom(context, draft.mergeEventId);
      checked({kind: 'identitySplitEvent', snapshotSha256: digest(event), isMerge: event.operation === 'merge',
        selectedAreActive: draft.sourceConceptIds.every(id => event.activeSourceIds.includes(id))});
      const selected = event.sources.filter(source => draft.sourceConceptIds.includes(source.id));
      const affectedRelationIds = [...new Set((await affectedRelations(context, draft.sourceConceptIds)).map(([id]) => id))].sort(rustOrder);
      const impact: Impact = {survivor: event.survivor, sources: selected, affectedRelationIds};
      checked({kind: 'identitySnapshot', snapshotSha256: digest(impact)});
      const eventId = randomUUID();
      await insertEvent(context, eventId, 'split', draft.sourceConceptIds, impact, draft.rationale);
      for (const source of draft.sourceConceptIds) {
        const changed = await context.write('concept-identity-mapping-delete', [textParam(source), textParam(draft.mergeEventId), textParam(event.survivor.id)]);
        checked({kind: 'identityMappingDeleted', changed});
      }
      await insertRelationImpacts(context, eventId, draft.sourceConceptIds, event.survivor.id, false);
      await revise(context, event.survivor.id, 'concept_split');
      for (const source of draft.sourceConceptIds) await revise(context, source, 'concept_split');
      return {kind: 'event', event: await eventFrom(context, eventId)};
    },
  };
}
