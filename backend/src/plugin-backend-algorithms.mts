/** Concept algorithm operations migrated from Core's
 * literature-knowledge-promotion: the evolution timeline of a concept's
 * accepted paper assertions, the shared-foundations comparison of selected
 * papers, and the readback of a stored run. The package's analysis workflow
 * validates and computes; the run row, its results and the readback keep the
 * original statement order. An analysis is one transaction, so a refused or
 * failed analysis leaves no run behind. */
import {createHash, randomUUID} from 'node:crypto';
import {
  BackendFailure,
  type JsonValue,
  type OperationContext,
  type OperationHandler,
} from '../../.dependencies/sdk/web/workbench-backend-sdk/lib/plugin-backend.js';
import {defineSerde} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/serde.js';
import {decodePayload} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/paper-context-wire/codec.js';
import {encodeCanonicalJsonValue, encodeJsonValue} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/json-wire.js';
import type {JsonEncodeValue} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/serde-json.js';
import {
  ConceptEvolutionEventSerde,
  SharedFoundationConceptSerde,
  type ConceptEvolutionEvent,
  type PaperFoundationSimilarity,
  type SharedFoundationConcept,
} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/knowledge-promotion/algorithms.js';
import type {FoundationRejectionV1} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/knowledge-promotion/foundations.js';
import {rustTrim} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/rust-values.js';
import {foundationResultSerde} from './analysis-workflow.mts';
import {
  checked,
  decide,
  exists,
  fieldString,
  intParam,
  invalid,
  isRecord,
  nullParam,
  notFound,
  payloadRecord,
  realParam,
  requiredRow,
  rowInt,
  rowNullableInt,
  rowNullableText,
  rowReal,
  rowText,
  textParam,
  type Row,
} from './knowledge-support.mts';

/** An evolution event on the wire: its 64-bit fields are numbers, absent optional fields omitted. */
type WireEvent = {
  readonly ordinal: number; readonly conceptId: string; readonly conceptRevision: number; readonly conceptLabel: string; readonly paperId: string;
  readonly paperTitle: string; readonly issuedYear?: number; readonly assertionId: string; readonly assertionRevision: number;
  readonly paperFunction: string; readonly noveltyStatus: string; readonly eventKind: string; readonly explanation: string; readonly evidenceAnchorId?: string;
}
type SharedConcept = {readonly conceptId: string; readonly conceptRevision: number; readonly label: string; readonly weight: number};
type Similarity = {
  readonly ordinal: number; readonly leftPaperId: string; readonly leftPaperTitle: string; readonly rightPaperId: string; readonly rightPaperTitle: string;
  readonly sharedConcepts: readonly SharedConcept[]; readonly weightedJaccard: number; readonly sharedConceptCount: number;
  readonly leftFoundationCount: number; readonly rightFoundationCount: number;
}
type Run = {
  readonly id: string; readonly algorithmKind: string; readonly algorithmId: string; readonly algorithmVersion: number; readonly parametersHash: string;
  readonly conceptRevisionWatermark: number; readonly relationRevisionWatermark: number; readonly paperScopeHash: string; readonly status: string;
  readonly resultCount: number; readonly createdAt: string; readonly startedAt: string; readonly finishedAt?: string;
  readonly evolutionEvents: readonly WireEvent[]; readonly foundationSimilarities: readonly Similarity[];
}
interface PreparedRun {
  readonly id: string; readonly parametersJson: string; readonly parametersHash: string; readonly paperScopeJson: string; readonly paperScopeHash: string;
  readonly conceptRevisionWatermark: number; readonly relationRevisionWatermark: number;
}
interface FoundationsDraft {readonly paperIds: readonly string[]}
type FoundationsPaper = {readonly title: string; readonly concepts: Record<string, {readonly revision: bigint; readonly label: string}>};
type DecodedFoundation = {readonly Ok: readonly PaperFoundationSimilarity[]} | {readonly Err: FoundationRejectionV1};

const temporary = (): BackendFailure => new BackendFailure('temporary_unavailable', '知识校验暂不可用');
const EventsSerde = defineSerde<readonly ConceptEvolutionEvent[]>({kind: 'array', item: {kind: 'ref', resolve: () => ConceptEvolutionEventSerde.shape}});
const SharedSerde = defineSerde<readonly SharedFoundationConcept[]>({kind: 'array', item: {kind: 'ref', resolve: () => SharedFoundationConceptSerde.shape}});
const textOf = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);
const hash = (value: string): string => createHash('sha256').update(value).digest('hex');
const big = (value: number | null): bigint | null => value === null ? null : BigInt(value);
/** The original byte order of identifiers. */
const rustOrder = (left: string, right: string): number => Buffer.compare(Buffer.from(left), Buffer.from(right));
const wireEvent = (event: ConceptEvolutionEvent): WireEvent => ({
  ordinal: Number(event.ordinal), conceptId: event.conceptId, conceptRevision: Number(event.conceptRevision), conceptLabel: event.conceptLabel,
  paperId: event.paperId, paperTitle: event.paperTitle, ...(event.issuedYear === null ? {} : {issuedYear: Number(event.issuedYear)}),
  assertionId: event.assertionId, assertionRevision: Number(event.assertionRevision), paperFunction: event.paperFunction, noveltyStatus: event.noveltyStatus,
  eventKind: event.eventKind, explanation: event.explanation, ...(event.evidenceAnchorId === null ? {} : {evidenceAnchorId: event.evidenceAnchorId}),
});

/** The run's identity and scope: canonical parameters, the paper scope and the current revision watermarks. */
async function prepare(context: OperationContext, parameters: object, paperIds: readonly string[]): Promise<PreparedRun> {
  const json: JsonEncodeValue = parameters as unknown as JsonEncodeValue;
  const parametersJson = textOf(encodeCanonicalJsonValue(json)), paperScopeJson = textOf(encodeJsonValue(paperIds));
  return {
    id: randomUUID(), parametersJson, parametersHash: hash(parametersJson), paperScopeJson, paperScopeHash: hash(paperScopeJson),
    conceptRevisionWatermark: rowInt(await requiredRow(context, 'concept-algorithm-run-concept-watermark'), 0, 'concept-algorithm-run-concept-watermark'),
    relationRevisionWatermark: rowInt(await requiredRow(context, 'concept-algorithm-run-relation-watermark'), 0, 'concept-algorithm-run-relation-watermark'),
  };
}
async function insertRun(context: OperationContext, algorithmKind: string, algorithmId: string, run: PreparedRun): Promise<void> {
  await context.write('concept-algorithm-run-insert', [textParam(run.id), textParam(algorithmKind), textParam(algorithmId), intParam(1n),
    textParam(run.parametersJson), textParam(run.parametersHash), intParam(BigInt(run.conceptRevisionWatermark)), intParam(BigInt(run.relationRevisionWatermark)),
    textParam(run.paperScopeJson), textParam(run.paperScopeHash)]);
}
async function finish(context: OperationContext, runId: string, count: bigint): Promise<void> {
  await context.write('concept-algorithm-run-finish', [textParam(runId), intParam(count)]);
}
/** A stored evolution event. */
function storedEvent(row: Row, statement: string): ConceptEvolutionEvent {
  return {
    ordinal: BigInt(rowInt(row, 0, statement)), conceptId: rowText(row, 1, statement), conceptRevision: BigInt(rowInt(row, 2, statement)),
    conceptLabel: rowText(row, 3, statement), paperId: rowText(row, 4, statement), paperTitle: rowText(row, 5, statement),
    issuedYear: big(rowNullableInt(row, 6, statement)), assertionId: rowText(row, 7, statement), assertionRevision: BigInt(rowInt(row, 8, statement)),
    paperFunction: rowText(row, 9, statement), noveltyStatus: rowText(row, 10, statement), eventKind: rowText(row, 11, statement),
    explanation: rowText(row, 12, statement), evidenceAnchorId: rowNullableText(row, 13, statement),
  };
}
/** A stored shared-foundations result. Its shared concepts are the original contract encoding. */
function storedSimilarity(row: Row, statement: string): Similarity {
  let shared: readonly SharedFoundationConcept[];
  try {
    shared = SharedSerde.decode(new TextEncoder().encode(rowText(row, 5, statement)));
  } catch {
    throw invalid('共享基础概念结果已损坏');
  }
  return {
    ordinal: rowInt(row, 0, statement), leftPaperId: rowText(row, 1, statement), leftPaperTitle: rowText(row, 2, statement), rightPaperId: rowText(row, 3, statement),
    rightPaperTitle: rowText(row, 4, statement),
    sharedConcepts: shared.map(item => ({conceptId: item.conceptId, conceptRevision: Number(item.conceptRevision), label: item.label, weight: item.weight})),
    weightedJaccard: rowReal(row, 6, statement), sharedConceptCount: rowInt(row, 7, statement), leftFoundationCount: rowInt(row, 8, statement),
    rightFoundationCount: rowInt(row, 9, statement),
  };
}
/** The stored run with its results, in the original read order. */
async function readRun(context: OperationContext, runId: string): Promise<Run> {
  const statement = 'concept-algorithm-run-read', row = await requiredRow(context, statement, [textParam(runId)]);
  const finishedAt = rowNullableText(row, 12, statement), events = 'concept-algorithm-run-evolution', stored = 'concept-algorithm-run-foundations';
  const evolutionEvents = (await context.read(events, [textParam(runId)])).map(row => wireEvent(storedEvent(row, events)));
  const foundationSimilarities = (await context.read(stored, [textParam(runId)])).map(row => storedSimilarity(row, stored));
  return {
    id: rowText(row, 0, statement), algorithmKind: rowText(row, 1, statement), algorithmId: rowText(row, 2, statement), algorithmVersion: rowInt(row, 3, statement),
    parametersHash: rowText(row, 4, statement), conceptRevisionWatermark: rowInt(row, 5, statement), relationRevisionWatermark: rowInt(row, 6, statement),
    paperScopeHash: rowText(row, 7, statement), status: rowText(row, 8, statement), resultCount: rowInt(row, 9, statement), createdAt: rowText(row, 10, statement),
    startedAt: rowText(row, 11, statement), ...(finishedAt === null ? {} : {finishedAt}), evolutionEvents, foundationSimilarities,
  };
}

// The evolution timeline of a concept's accepted paper assertions

function classificationToken(status: string): string | null {
  return Buffer.byteLength(status) <= 64 ? status : null;
}
async function loadEvents(context: OperationContext, conceptId: string): Promise<ConceptEvolutionEvent[]> {
  const statement = 'concept-algorithm-evolution-source';
  return (await context.read(statement, [textParam(conceptId)])).map(row => ({
    ordinal: 0n, conceptId: rowText(row, 0, statement), conceptRevision: BigInt(rowInt(row, 1, statement)), conceptLabel: rowText(row, 2, statement),
    paperId: rowText(row, 3, statement), paperTitle: rowText(row, 4, statement), issuedYear: big(rowNullableInt(row, 5, statement)),
    assertionId: rowText(row, 6, statement), assertionRevision: BigInt(rowInt(row, 7, statement)), paperFunction: rowText(row, 8, statement),
    eventKind: '', noveltyStatus: rowText(row, 9, statement), explanation: rowText(row, 10, statement), evidenceAnchorId: rowNullableText(row, 11, statement),
  }));
}
/** The original classification: each distinct novelty status, in byte order with an overlong one last,
 * is classified in batches of 64, and classifies every event of that status. */
async function prepareEvents(context: OperationContext, conceptId: string): Promise<readonly ConceptEvolutionEvent[]> {
  const events = await loadEvents(context, conceptId);
  let snapshotSha256: string;
  try {
    snapshotSha256 = hash(textOf(EventsSerde.encode(events)));
  } catch (cause) {
    throw invalid(String(cause));
  }
  const observations = [...new Set(events.map(event => classificationToken(event.noveltyStatus)))]
    .sort((left, right) => left === null ? (right === null ? 0 : -1) : right === null ? 1 : rustOrder(left, right));
  const classifications = new Map<string | null, string>();
  for (let batch = 0; batch < Math.max(1, Math.ceil(observations.length / 64)); batch++) {
    const chunk = observations.slice(batch * 64, Math.min((batch + 1) * 64, observations.length));
    const decision = decide({kind: 'evolutionEvents', snapshotSha256, noveltyStatuses: chunk});
    const result = decision.result, kinds = result?.Ok;
    if (decision.kind !== 'evolutionEvents' || result === undefined || 'Err' in result || !Array.isArray(kinds) || kinds.length !== chunk.length) throw temporary();
    chunk.forEach((status, index) => classifications.set(status, String(kinds[index])));
  }
  return events.map((event) => {
    const eventKind = classifications.get(classificationToken(event.noveltyStatus));
    if (eventKind === undefined) throw temporary();
    return {...event, eventKind};
  });
}
async function writeEvents(context: OperationContext, runId: string, events: readonly ConceptEvolutionEvent[]): Promise<void> {
  for (const [ordinal, event] of events.entries()) {
    await context.write('concept-algorithm-evolution-insert', [textParam(runId), intParam(BigInt(ordinal)), textParam(event.conceptId), intParam(event.conceptRevision),
      textParam(event.conceptLabel), textParam(event.paperId), textParam(event.paperTitle), event.issuedYear === null ? nullParam : intParam(event.issuedYear),
      textParam(event.assertionId), intParam(event.assertionRevision), textParam(event.paperFunction), textParam(event.noveltyStatus), textParam(event.eventKind),
      textParam(event.explanation), event.evidenceAnchorId === null ? nullParam : textParam(event.evidenceAnchorId)]);
  }
}

// The shared-foundations comparison of selected papers

function foundationsDraft(payload: JsonValue): FoundationsDraft {
  const message = '共同基础分析请求无效', draft = payloadRecord(payload, message).draft;
  if (!isRecord(draft) || !Array.isArray(draft.paperIds) || draft.paperIds.some(id => typeof id !== 'string')) throw invalid(message);
  return {paperIds: draft.paperIds as string[]};
}
function normalizedIds(draft: FoundationsDraft): string[] {
  return [...new Set(draft.paperIds.map(rustTrim))].sort(rustOrder);
}
async function loadFoundations(context: OperationContext, paperIds: readonly string[]): Promise<Record<string, FoundationsPaper>> {
  const idsJson = textOf(encodeJsonValue([...paperIds])), papers: Record<string, FoundationsPaper> = Object.create(null);
  for (const row of await context.read('concept-foundations-papers', [textParam(idsJson)])) {
    papers[rowText(row, 0, 'concept-foundations-papers')] = {title: rowText(row, 1, 'concept-foundations-papers'), concepts: Object.create(null)};
  }
  for (const row of await context.read('concept-foundations-sources', [textParam(idsJson)])) {
    const paper = papers[rowText(row, 0, 'concept-foundations-sources')];
    if (paper !== undefined) {
      paper.concepts[rowText(row, 1, 'concept-foundations-sources')] = {revision: BigInt(rowInt(row, 2, 'concept-foundations-sources')), label: rowText(row, 3, 'concept-foundations-sources')};
    }
  }
  return papers;
}
async function prepareResults(context: OperationContext, draft: FoundationsDraft): Promise<readonly PaperFoundationSimilarity[]> {
  const paperIds = normalizedIds(draft), papers = await loadFoundations(context, paperIds);
  const decision = decide({kind: 'foundationComparison', input: {paperIds, papers}}), result = decision.result;
  if (decision.kind !== 'foundationComparison' || result === undefined || 'Err' in result) throw temporary();
  let decoded: DecodedFoundation;
  try {
    decoded = decodePayload(result.Ok as string, foundationResultSerde) as DecodedFoundation;
  } catch {
    throw temporary();
  }
  if ('Err' in decoded) throw decoded.Err.kind === 'notFound' ? notFound() : invalid(decoded.Err.message);
  return decoded.Ok;
}
async function writeResults(context: OperationContext, runId: string, results: readonly PaperFoundationSimilarity[]): Promise<void> {
  for (const [ordinal, result] of results.entries()) {
    let sharedJson: string;
    try {
      sharedJson = textOf(SharedSerde.encode(result.sharedConcepts));
    } catch {
      throw invalid('共享基础概念无法序列化');
    }
    await context.write('concept-foundations-insert', [textParam(runId), intParam(BigInt(ordinal)), textParam(result.leftPaperId), textParam(result.leftPaperTitle),
      textParam(result.rightPaperId), textParam(result.rightPaperTitle), textParam(sharedJson), realParam(result.weightedJaccard), intParam(result.sharedConceptCount),
      intParam(result.leftFoundationCount), intParam(result.rightFoundationCount)]);
  }
}

export function createLiteratureAlgorithmHandlers(): Readonly<Record<string, OperationHandler>> {
  return {
    async analyze_runtime_concept_evolution(context) {
      const message = '概念演化分析请求无效', id = rustTrim(fieldString(payloadRecord(context.payload, message), 'conceptId', message));
      checked({kind: 'algorithmId', purpose: 'evolution', isEmpty: id === '', bytes: BigInt(Buffer.byteLength(id))});
      if (!(await exists(context, 'concept-algorithm-evolution-exists', id))) throw notFound();
      const papers = 'concept-algorithm-evolution-papers';
      const paperIds = (await context.read(papers, [textParam(id)])).map(row => rowText(row, 0, papers));
      const run = await prepare(context, {conceptId: id, ordering: 'issued_year_then_paper_id', acceptedCurrentAssertionsOnly: true}, paperIds);
      await insertRun(context, 'concept_evolution', 'accepted-paper-concept-timeline', run);
      const events = await prepareEvents(context, id);
      await writeEvents(context, run.id, events);
      await finish(context, run.id, BigInt(events.length));
      return readRun(context, run.id);
    },
    async analyze_runtime_shared_foundations(context) {
      const draft = foundationsDraft(context.payload), ids = normalizedIds(draft);
      checked({kind: 'foundationScope', invalidId: draft.paperIds.some(id => rustTrim(id) === '' || Buffer.byteLength(rustTrim(id)) > 160), uniquePapers: BigInt(ids.length)});
      const scope = 'concept-foundations-scope', idsJson = textOf(encodeJsonValue(ids));
      if (rowInt(await requiredRow(context, scope, [textParam(idsJson)]), 0, scope) !== ids.length) throw notFound();
      const run = await prepare(context, {weighting: 'inverse_log_document_frequency', acceptedCurrentAssertionsOnly: true, paperCount: BigInt(ids.length)}, ids);
      await insertRun(context, 'shared_foundations', 'foundational-concept-weighted-jaccard', run);
      const results = await prepareResults(context, draft);
      await writeResults(context, run.id, results);
      await finish(context, run.id, BigInt(results.length));
      return readRun(context, run.id);
    },
    async get_runtime_concept_algorithm_run(context) {
      const message = '算法运行请求无效', runId = rustTrim(fieldString(payloadRecord(context.payload, message), 'runId', message));
      checked({kind: 'algorithmId', purpose: 'run', isEmpty: runId === '', bytes: BigInt(Buffer.byteLength(runId))});
      return readRun(context, runId);
    },
  };
}
