import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {BackendFailure, type DataValue, type JsonValue, type OperationContext} from '../../.dependencies/sdk/web/workbench-backend-sdk/lib/plugin-backend.js';
import {createLiteratureAlgorithmHandlers} from './plugin-backend-algorithms.mts';

const text = (value: string): DataValue => ({kind: 'text', value});
const int = (value: bigint): DataValue => ({kind: 'integer', value});
const real = (value: number): DataValue => ({kind: 'real', value});
const nil: DataValue = {kind: 'null', value: null};
type Call = {readonly kind: 'read' | 'write'; readonly target: string; readonly args: readonly DataValue[]};
type Answer = readonly (readonly DataValue[])[];
/** A backend turn: every statement in order. */
function run(operation: string, access: 'read' | 'write', payload: JsonValue, reads: Readonly<Record<string, Answer>> = {}) {
  const calls: Call[] = [];
  const context: OperationContext = {
    operation, access, payload,
    async read(statement, args = []) {calls.push({kind: 'read', target: statement, args}); return reads[statement] ?? [];},
    async write(statement, args = []) {calls.push({kind: 'write', target: statement, args}); return 1n;},
    async notifyDelete() {return 0n;},
    async callParticipant() {return null;},
  };
  return {context, calls};
}
async function refusal(turn: Promise<unknown>): Promise<BackendFailure> {
  try {
    await turn;
  } catch (cause) {
    assert.ok(cause instanceof BackendFailure, String(cause));
    return cause;
  }
  assert.fail('expected a refusal');
}
/** The code and message of a refusal. */
const refusalOf = async (turn: Promise<unknown>): Promise<[string, string]> => {
  const cause = await refusal(turn);
  return [cause.code, cause.message];
};
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gu;
/** Both sides of a call comparison: generated identifiers and 64-bit integers as markers. */
const shape = (value: unknown): unknown => JSON.parse(JSON.stringify(value, (_key, item: unknown) => {
  if (typeof item === 'bigint') return `${item}n`;
  return typeof item === 'string' ? item.replace(UUID, '<uuid>').replace(/^\[\{"conceptId":.*$/u, '<shared>') : item;
}));
const U = text('<uuid>');
const sameCalls = (calls: readonly Call[], expected: readonly unknown[]) => assert.deepEqual(shape(calls), shape(expected));
const read = (target: string, ...args: readonly DataValue[]) => ({kind: 'read', target, args});
const write = (target: string, ...args: readonly DataValue[]) => ({kind: 'write', target, args});
const sha = (value: string): string => createHash('sha256').update(value).digest('hex');
/** A stored run as the readback statements answer it. */
const storedRun = (algorithmKind: string, algorithmId: string, count: bigint, finishedAt: DataValue = text('2026-12-04T11:00:00.000Z')) => ({
  'concept-algorithm-run-read': [[U, text(algorithmKind), text(algorithmId), int(1n), text('a'.repeat(64)), int(7n), int(3n), text('b'.repeat(64)), text('succeeded'), int(count),
    text('2026-12-04T10:00:00.000Z'), text('2026-12-04T10:00:00.000Z'), finishedAt]],
});
const runHead = {id: '<uuid>', algorithmVersion: 1, parametersHash: 'a'.repeat(64), conceptRevisionWatermark: 7, relationRevisionWatermark: 3, paperScopeHash: 'b'.repeat(64),
  status: 'succeeded', createdAt: '2026-12-04T10:00:00.000Z', startedAt: '2026-12-04T10:00:00.000Z'};
const watermarks = {'concept-algorithm-run-concept-watermark': [[int(7n)]], 'concept-algorithm-run-relation-watermark': [[int(3n)]]};
const source = [
  [text('concept-1'), int(2n), text('Concept One'), text('paper-1'), text('Paper One'), int(2020n), text('assertion-1'), int(1n), text('focal'), text('introduced_by_paper'), text('Introduced here.'), text('anchor-1')],
  [text('concept-1'), int(2n), text('Concept One'), text('paper-2'), text('Paper Two'), nil, text('assertion-2'), int(3n), text('prerequisite'), text('pre_existing'), text('Used before.'), nil],
  [text('concept-1'), int(2n), text('Concept One'), text('paper-2'), text('Paper Two'), int(1999n), text('assertion-3'), int(1n), text('focal'), text('unclear'), text('Unclear.'), nil],
];
const EVOLUTION = 'analyze_runtime_concept_evolution', FOUNDATIONS = 'analyze_runtime_shared_foundations', GET = 'get_runtime_concept_algorithm_run';
const handlers = () => createLiteratureAlgorithmHandlers();

test('a concept evolution analysis stores its run, classifies the accepted assertions and reads the run back', async () => {
    const stored = source.map((row, ordinal) => [int(BigInt(ordinal)), ...row.slice(0, 6), row[6]!, ...row.slice(7, 10), text(['introduced', 'reused', 'unclear'][ordinal]!), row[10]!, row[11]!]);
  const turn = run(EVOLUTION, 'write', {conceptId: '  concept-1  '}, {
    'concept-algorithm-evolution-exists': [[int(1n)]], 'concept-algorithm-evolution-papers': [[text('paper-2')], [text('paper-1')]],
    ...watermarks, 'concept-algorithm-evolution-source': source,
    ...storedRun('concept_evolution', 'accepted-paper-concept-timeline', 3n), 'concept-algorithm-run-evolution': stored,
  });
  const run_ = await handlers()[EVOLUTION]!(turn.context);
  const parameters = '{"acceptedCurrentAssertionsOnly":true,"conceptId":"concept-1","ordering":"issued_year_then_paper_id"}', scope = '["paper-2","paper-1"]';
  sameCalls(turn.calls, [
    read('concept-algorithm-evolution-exists', text('concept-1')), read('concept-algorithm-evolution-papers', text('concept-1')),
    read('concept-algorithm-run-concept-watermark'), read('concept-algorithm-run-relation-watermark'),
    write('concept-algorithm-run-insert', U, text('concept_evolution'), text('accepted-paper-concept-timeline'), int(1n), text(parameters), text(sha(parameters)), int(7n), int(3n), text(scope), text(sha(scope))),
    read('concept-algorithm-evolution-source', text('concept-1')),
    write('concept-algorithm-evolution-insert', U, int(0n), text('concept-1'), int(2n), text('Concept One'), text('paper-1'), text('Paper One'), int(2020n), text('assertion-1'), int(1n), text('focal'), text('introduced_by_paper'), text('introduced'), text('Introduced here.'), text('anchor-1')),
    write('concept-algorithm-evolution-insert', U, int(1n), text('concept-1'), int(2n), text('Concept One'), text('paper-2'), text('Paper Two'), nil, text('assertion-2'), int(3n), text('prerequisite'), text('pre_existing'), text('reused'), text('Used before.'), nil),
    write('concept-algorithm-evolution-insert', U, int(2n), text('concept-1'), int(2n), text('Concept One'), text('paper-2'), text('Paper Two'), int(1999n), text('assertion-3'), int(1n), text('focal'), text('unclear'), text('unclear'), text('Unclear.'), nil),
    write('concept-algorithm-run-finish', U, int(3n)),
    read('concept-algorithm-run-read', U), read('concept-algorithm-run-evolution', U), read('concept-algorithm-run-foundations', U),
  ]);
  const eventId = turn.calls[4]!.args[0];
  // Every later statement belongs to the stored run.
  for (const call of turn.calls.slice(6).filter(call => call.target !== 'concept-algorithm-run-read')) assert.deepEqual(call.args[0], eventId);
  assert.deepEqual(shape(run_), {...runHead, algorithmKind: 'concept_evolution', algorithmId: 'accepted-paper-concept-timeline', resultCount: 3, finishedAt: '2026-12-04T11:00:00.000Z',
    foundationSimilarities: [], evolutionEvents: [
      {ordinal: 0, conceptId: 'concept-1', conceptRevision: 2, conceptLabel: 'Concept One', paperId: 'paper-1', paperTitle: 'Paper One', issuedYear: 2020, assertionId: 'assertion-1', assertionRevision: 1,
        paperFunction: 'focal', noveltyStatus: 'introduced_by_paper', eventKind: 'introduced', explanation: 'Introduced here.', evidenceAnchorId: 'anchor-1'},
      {ordinal: 1, conceptId: 'concept-1', conceptRevision: 2, conceptLabel: 'Concept One', paperId: 'paper-2', paperTitle: 'Paper Two', assertionId: 'assertion-2', assertionRevision: 3,
        paperFunction: 'prerequisite', noveltyStatus: 'pre_existing', eventKind: 'reused', explanation: 'Used before.'},
      {ordinal: 2, conceptId: 'concept-1', conceptRevision: 2, conceptLabel: 'Concept One', paperId: 'paper-2', paperTitle: 'Paper Two', issuedYear: 1999, assertionId: 'assertion-3', assertionRevision: 1,
        paperFunction: 'focal', noveltyStatus: 'unclear', eventKind: 'unclear', explanation: 'Unclear.'},
    ]});
});

test('a concept evolution analysis refuses an invalid or unknown concept and a malformed request before storing anything', async () => {
  for (const conceptId of ['', '   ', 'c'.repeat(161), '概'.repeat(54)]) {
    const turn = run(EVOLUTION, 'write', {conceptId}, {'concept-algorithm-evolution-exists': [[int(1n)]]});
    assert.deepEqual(await refusalOf(handlers()[EVOLUTION]!(turn.context)),
      ['invalid_input', '概念演化分析的 Concept ID 无效']);
    assert.deepEqual(turn.calls, []);
  }
  const unknown = run(EVOLUTION, 'write', {conceptId: 'concept-9'}, {'concept-algorithm-evolution-exists': [[int(0n)]]});
  assert.equal((await refusal(handlers()[EVOLUTION]!(unknown.context))).code, 'not_found');
  assert.deepEqual(unknown.calls, [read('concept-algorithm-evolution-exists', text('concept-9'))]);
  for (const payload of [{}, {conceptId: 1}, 'text'] as const) {
    const turn = run(EVOLUTION, 'write', payload, {'concept-algorithm-evolution-exists': [[int(0n)]], ...watermarks});
    assert.deepEqual(await refusalOf(handlers()[EVOLUTION]!(turn.context)),
      ['invalid_input', '概念演化分析请求无效']);
    assert.deepEqual(turn.calls, []);
  }
  // An identifier of exactly 160 bytes is valid; only its existence is then refused.
  const longest = run(EVOLUTION, 'write', {conceptId: 'c'.repeat(160)}, {'concept-algorithm-evolution-exists': [[int(0n)]]});
  assert.deepEqual(await refusalOf(handlers()[EVOLUTION]!(longest.context)),
    ['not_found', '找不到研究对象或来源锚点']);
  assert.deepEqual(longest.calls, [read('concept-algorithm-evolution-exists', text('c'.repeat(160)))]);
});

test('an overlong novelty status is classified like one that is not a known status', async () => {
  const row = source[0]!;
  const turn = run(EVOLUTION, 'write', {conceptId: 'concept-1'}, {
    'concept-algorithm-evolution-exists': [[int(1n)]], ...watermarks,
    'concept-algorithm-evolution-source': [[...row.slice(0, 9), text('n'.repeat(65)), row[10]!, row[11]!]],
    ...storedRun('concept_evolution', 'accepted-paper-concept-timeline', 1n),
    'concept-algorithm-run-evolution': [[int(0n), ...row.slice(0, 9), text('n'.repeat(65)), text('unclear'), row[10]!, row[11]!]],
  });
  const analyzed = await handlers()[EVOLUTION]!(turn.context) as {evolutionEvents: {eventKind: string; noveltyStatus: string}[]};
  // The stored status is the original one; only its classification falls back.
  assert.deepEqual(analyzed.evolutionEvents.map(event => [event.eventKind, event.noveltyStatus]), [['unclear', 'n'.repeat(65)]]);
});

test('a shared-foundations analysis compares the selected papers and stores each pair in the computed order', async () => {
  const stored = [[int(0n), text('paper-1'), text('Paper One'), text('paper-2'), text('Paper Two'),
    text('[{"conceptId":"concept-1","conceptRevision":2,"label":"C1","weight":0.6}]'), real(0.375), int(1n), int(2n), int(1n)]];
  const turn = run(FOUNDATIONS, 'write', {draft: {paperIds: [' paper-2 ', 'paper-1', 'paper-2 ']}}, {
    ...watermarks, 'concept-foundations-scope': [[int(2n)]],
    'concept-foundations-papers': [[text('paper-1'), text('Paper One')], [text('paper-2'), text('Paper Two')]],
    'concept-foundations-sources': [[text('paper-1'), text('concept-1'), int(2n), text('C1')], [text('paper-1'), text('concept-2'), int(1n), text('C2')], [text('paper-2'), text('concept-1'), int(2n), text('C1')]],
    ...storedRun('shared_foundations', 'foundational-concept-weighted-jaccard', 1n, nil), 'concept-algorithm-run-foundations': stored,
  });
  const analyzed = await handlers()[FOUNDATIONS]!(turn.context);
  assert.ok(analyzed);
  // One concept sits on both papers, so its document frequency is 2; the other only on the first.
  const SHARED_WEIGHT = 1 / (1 + Math.log(2));
  const parameters = '{"acceptedCurrentAssertionsOnly":true,"paperCount":2,"weighting":"inverse_log_document_frequency"}', scope = '["paper-1","paper-2"]';
  sameCalls(turn.calls, [
    read('concept-foundations-scope', text(scope)),
    read('concept-algorithm-run-concept-watermark'), read('concept-algorithm-run-relation-watermark'),
    write('concept-algorithm-run-insert', U, text('shared_foundations'), text('foundational-concept-weighted-jaccard'), int(1n), text(parameters), text(sha(parameters)), int(7n), int(3n), text(scope), text(sha(scope))),
    read('concept-foundations-papers', text(scope)), read('concept-foundations-sources', text(scope)),
    write('concept-foundations-insert', U, int(0n), text('paper-1'), text('Paper One'), text('paper-2'), text('Paper Two'), text('<shared>'), real(SHARED_WEIGHT / (1 + SHARED_WEIGHT)), int(1n), int(2n), int(1n)),
    write('concept-algorithm-run-finish', U, int(1n)),
    read('concept-algorithm-run-read', U), read('concept-algorithm-run-evolution', U), read('concept-algorithm-run-foundations', U),
  ]);
  const shared = turn.calls.find(call => call.target === 'concept-foundations-insert')!.args[6];
  assert.equal(typeof shared, 'object');
  const sharedText = (shared as {value: string}).value;
  // The inverse document frequency weight of a concept both papers rest on, next to one only the first has.
  assert.ok(sharedText.startsWith('[{"conceptId":"concept-1","conceptRevision":2,"label":"C1","weight":'), sharedText);
  assert.equal(Math.abs(((JSON.parse(sharedText) as {weight: number}[])[0]!.weight as number) - SHARED_WEIGHT) < 1e-15, true);
  assert.deepEqual(shape(analyzed), {...runHead, algorithmKind: 'shared_foundations', algorithmId: 'foundational-concept-weighted-jaccard', resultCount: 1,
    evolutionEvents: [], foundationSimilarities: [{ordinal: 0, leftPaperId: 'paper-1', leftPaperTitle: 'Paper One', rightPaperId: 'paper-2', rightPaperTitle: 'Paper Two',
      sharedConcepts: [{conceptId: 'concept-1', conceptRevision: 2, label: 'C1', weight: 0.6}], weightedJaccard: 0.375, sharedConceptCount: 1, leftFoundationCount: 2, rightFoundationCount: 1}]});
  // An unfinished-at value of null is omitted from the wire, not sent as null.
  assert.equal('finishedAt' in (analyzed as object), false);
});

test('a shared-foundations analysis refuses a wrong scope, an unknown paper and a malformed request before storing anything', async () => {
  const scope = (paperIds: readonly string[], message: string) => [paperIds, message] as const;
  for (const [paperIds, message] of [
    scope(['paper-1'], '共享理论基础分析必须选择 2 至 50 篇不同论文'),
    scope(Array.from({length: 51}, (_, index) => `paper-${index}`), '共享理论基础分析必须选择 2 至 50 篇不同论文'),
    scope(['paper-1', 'p'.repeat(161)], '共享理论基础分析包含无效论文 ID'),
    scope(['paper-1', '  '], '共享理论基础分析包含无效论文 ID'),
  ]) {
    const turn = run(FOUNDATIONS, 'write', {draft: {paperIds}});
    assert.deepEqual(await refusalOf(handlers()[FOUNDATIONS]!(turn.context)), ['invalid_input', message]);
    assert.deepEqual(turn.calls, []);
  }
  // Trimmed duplicates count once: two copies of one paper are not two papers.
  const duplicated = run(FOUNDATIONS, 'write', {draft: {paperIds: ['paper-1', ' paper-1 ']}});
  assert.equal((await refusal(handlers()[FOUNDATIONS]!(duplicated.context))).message, '共享理论基础分析必须选择 2 至 50 篇不同论文');
  assert.deepEqual(duplicated.calls, []);
  const unknown = run(FOUNDATIONS, 'write', {draft: {paperIds: ['paper-1', 'paper-9']}}, {'concept-foundations-scope': [[int(1n)]]});
  assert.equal((await refusal(handlers()[FOUNDATIONS]!(unknown.context))).code, 'not_found');
  assert.deepEqual(unknown.calls, [read('concept-foundations-scope', text('["paper-1","paper-9"]'))]);
  for (const payload of [{}, {draft: {}}, {draft: {paperIds: 'paper-1'}}, {draft: {paperIds: ['paper-1', 2]}}, 'text'] as const) {
    const turn = run(FOUNDATIONS, 'write', payload);
    assert.deepEqual(await refusalOf(handlers()[FOUNDATIONS]!(turn.context)),
      ['invalid_input', '共同基础分析请求无效']);
    assert.deepEqual(turn.calls, []);
  }
});

test('a stored run is read with its evolution events and foundation results', async () => {
  const turn = run(GET, 'read', {runId: ' run-1 '}, {
    'concept-algorithm-run-read': [[text('run-1'), text('shared_foundations'), text('foundational-concept-weighted-jaccard'), int(1n), text('a'.repeat(64)), int(7n), int(3n), text('b'.repeat(64)),
      text('succeeded'), int(1n), text('2026-12-04T10:00:00.000Z'), text('2026-12-04T10:00:00.000Z'), text('2026-12-04T11:00:00.000Z')]],
    'concept-algorithm-run-evolution': [],
    'concept-algorithm-run-foundations': [[int(0n), text('paper-1'), text('Paper One'), text('paper-2'), text('Paper Two'),
      text('[{"conceptId":"concept-1","conceptRevision":2,"label":"C1","weight":1.0}]'), int(1n), int(1n), int(1n), int(1n)]],
  });
  assert.deepEqual(await handlers()[GET]!(turn.context), {id: 'run-1', algorithmKind: 'shared_foundations', algorithmId: 'foundational-concept-weighted-jaccard', algorithmVersion: 1,
    parametersHash: 'a'.repeat(64), conceptRevisionWatermark: 7, relationRevisionWatermark: 3, paperScopeHash: 'b'.repeat(64), status: 'succeeded', resultCount: 1,
    createdAt: '2026-12-04T10:00:00.000Z', startedAt: '2026-12-04T10:00:00.000Z', finishedAt: '2026-12-04T11:00:00.000Z', evolutionEvents: [], foundationSimilarities: [
      {ordinal: 0, leftPaperId: 'paper-1', leftPaperTitle: 'Paper One', rightPaperId: 'paper-2', rightPaperTitle: 'Paper Two',
        sharedConcepts: [{conceptId: 'concept-1', conceptRevision: 2, label: 'C1', weight: 1}], weightedJaccard: 1, sharedConceptCount: 1, leftFoundationCount: 1, rightFoundationCount: 1},
    ]});
  sameCalls(turn.calls, [read('concept-algorithm-run-read', text('run-1')), read('concept-algorithm-run-evolution', text('run-1')), read('concept-algorithm-run-foundations', text('run-1'))]);
  // An absent run, an invalid identifier and a result that is not the stored contract are each refused.
  for (const runId of ['', '  ', 'r'.repeat(161)]) {
    const invalid = run(GET, 'read', {runId});
    assert.deepEqual(await refusalOf(handlers()[GET]!(invalid.context)), ['invalid_input', '算法运行 ID 无效']);
    assert.deepEqual(invalid.calls, []);
  }
  assert.equal((await refusal(handlers()[GET]!(run(GET, 'read', {runId: 'run-9'}).context))).code, 'not_found');
  assert.deepEqual(await refusalOf(handlers()[GET]!(run(GET, 'read', {}).context)),
    ['invalid_input', '算法运行请求无效']);
  const broken = run(GET, 'read', {runId: 'run-1'}, {
    'concept-algorithm-run-read': [[text('run-1'), text('shared_foundations'), text('foundational-concept-weighted-jaccard'), int(1n), text('a'.repeat(64)), int(7n), int(3n), text('b'.repeat(64)),
      text('succeeded'), int(1n), text('2026-12-04T10:00:00.000Z'), text('2026-12-04T10:00:00.000Z'), nil]],
    'concept-algorithm-run-foundations': [[int(0n), text('paper-1'), text('Paper One'), text('paper-2'), text('Paper Two'), text('{"conceptId":'), int(1n), int(1n), int(1n), int(1n)]],
  });
  assert.deepEqual(await refusalOf(handlers()[GET]!(broken.context)), ['invalid_input', '共享基础概念结果已损坏']);
});
