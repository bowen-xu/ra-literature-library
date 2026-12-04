import assert from 'node:assert/strict';
import {test} from 'node:test';
import {BackendFailure, type DataValue, type JsonValue, type OperationContext} from '../../.dependencies/sdk/web/workbench-backend-sdk/lib/plugin-backend.js';
import {createLiteratureIdentityHandlers} from './plugin-backend-identity.mts';

const text = (value: string): DataValue => ({kind: 'text', value});
const int = (value: bigint): DataValue => ({kind: 'integer', value});
type Call = {readonly kind: 'read' | 'write' | 'participant'; readonly target: string; readonly args: readonly unknown[]};
type Answer = readonly (readonly DataValue[])[] | ((args: readonly DataValue[]) => readonly (readonly DataValue[])[]);
/** A backend turn: every statement and participant call in order. */
function run(operation: string, access: 'read' | 'write', payload: JsonValue, reads: Readonly<Record<string, Answer>> = {},
  writes: Readonly<Record<string, bigint>> = {}) {
  const calls: Call[] = [];
  const context: OperationContext = {
    operation, access, payload,
    async read(statement, args = []) {
      calls.push({kind: 'read', target: statement, args});
      const answer = reads[statement];
      return answer === undefined ? [] : typeof answer === 'function' ? answer(args) : answer;
    },
    async write(statement, args = []) {calls.push({kind: 'write', target: statement, args}); return writes[statement] ?? 0n;},
    async notifyDelete() {return 0n;},
    async callParticipant(participant, action, args) {calls.push({kind: 'participant', target: `${participant}.${action}`, args: [args]}); return {canceled: 0, tombstoned: 0};},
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
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gu;
/** Both sides of a call comparison: generated identifiers, 64-bit integers and
 * derived texts (rendered representations, their digests) as markers. */
const shape = (value: unknown): unknown => JSON.parse(JSON.stringify(value, (key, item: unknown) => {
  if (key === 'renderedText') return '<rendered>';
  if (key === 'inputSha256') return '<sha256>';
  if (typeof item === 'bigint') return `${item}n`;
  return typeof item === 'string' ? item.replace(UUID, '<uuid>') : item;
}));
/** The calls of a turn with each stored concept revision text reduced to a marker. */
const marked = (calls: readonly Call[]): Call[] => calls.map(call => call.target === 'research-revision-insert'
  ? {...call, args: call.args.map((arg, index) => index === 4 ? text('<concept revision>') : arg)} : call);
const U = text('<uuid>');
const sameCalls = (calls: readonly Call[], expected: readonly unknown[]) => assert.deepEqual(shape(calls), shape(expected));
const read = (target: string, ...args: readonly DataValue[]) => ({kind: 'read', target, args});
const write = (target: string, ...args: readonly DataValue[]) => ({kind: 'write', target, args});
const participant = (target: string, args: unknown) => ({kind: 'participant', target, args: [args]});
const summaryRow = (summary: {id: string; label: string; revision: bigint; termCount: bigint; definitionCount: bigint; sourceCount: bigint}) =>
  [text(summary.id), text(summary.label), int(summary.revision), int(summary.termCount), int(summary.definitionCount), int(summary.sourceCount)];
const survivor = {id: 'surv', label: 'Survivor', revision: 3n, termCount: 1n, definitionCount: 0n, sourceCount: 2n};
const one = {id: 's1', label: 'One', revision: 1n, termCount: 1n, definitionCount: 1n, sourceCount: 0n};
const two = {id: 's2', label: 'Two', revision: 2n, termCount: 1n, definitionCount: 0n, sourceCount: 1n};
const summaries: Readonly<Record<string, Answer>> = {
  'concept-identity-summary': args => [summaryRow([survivor, one, two].find(item => item.id === (args[0] as {value: string}).value)!)],
  'concept-identity-mapping-exists': [[int(0n)]], 'concept-identity-children-exist': [[int(0n)]],
  // Two relations name the first source; the second shares one of them.
  'concept-identity-relations': args => (args[0] as {value: string}).value === 's1'
    ? [[text('r-b'), text('subject'), text('s1')], [text('r-a'), text('object'), text('s1')]]
    : [[text('r-b'), text('object'), text('s2')]],
};
const wire = (item: {id: string; label: string; revision: bigint; termCount: bigint; definitionCount: bigint; sourceCount: bigint}) => ({
  id: item.id, label: item.label, revision: Number(item.revision), termCount: Number(item.termCount), definitionCount: Number(item.definitionCount), sourceCount: Number(item.sourceCount),
});
const draft = (overrides: Record<string, unknown> = {}) => ({survivorId: 'surv', survivorExpectedRevision: 3, sources: [{id: 's1', expectedRevision: 1}, {id: 's2', expectedRevision: 2}], rationale: '  same notion  ', ...overrides});
const PREVIEW = 'read_runtime_concept_identity', APPLY = 'apply_runtime_concept_identity';
const handlers = () => createLiteratureIdentityHandlers();
/** The reads of a merge preview, before its relations. */
const targetReads = [
  read('concept-identity-summary', text('surv')), read('concept-identity-mapping-exists', text('surv')), read('concept-identity-summary', text('surv')),
  read('concept-identity-summary', text('s1')), read('concept-identity-mapping-exists', text('s1')), read('concept-identity-children-exist', text('s1')), read('concept-identity-summary', text('s1')),
  read('concept-identity-summary', text('s2')), read('concept-identity-mapping-exists', text('s2')), read('concept-identity-children-exist', text('s2')), read('concept-identity-summary', text('s2')),
];
const impactJson = (survivorId: string, sources: readonly {id: string; label: string; revision: bigint; termCount: bigint; definitionCount: bigint; sourceCount: bigint}[], relations: readonly string[]) =>
  `{"survivor":${JSON.stringify(wire([survivor, one, two].find(item => item.id === survivorId)!))},"sources":${JSON.stringify(sources.map(wire))},"affectedRelationIds":${JSON.stringify(relations)}}`;

test('a merge preview checks both targets and revisions and lists each affected relation once', async () => {
  const turn = run(PREVIEW, 'read', {request: {kind: 'preview', draft: draft()}}, summaries);
  assert.deepEqual(await handlers()[PREVIEW]!(turn.context), {kind: 'impact', impact: {
    survivor: wire(survivor), sources: [wire(one), wire(two)], affectedRelationIds: ['r-a', 'r-b'],
  }});
  sameCalls(turn.calls, [...targetReads, read('concept-identity-relations', text('s1')), read('concept-identity-relations', text('s2'))]);
  assert.equal(turn.calls.some(call => call.kind !== 'read'), false);
});

test('a merge preview and a merge refuse as the original: shape, mapped targets, stale revisions, missing concepts', async () => {
  const preview = async (payload: JsonValue, reads: Readonly<Record<string, Answer>> = summaries) =>
    refusal(handlers()[PREVIEW]!(run(PREVIEW, 'read', {request: payload}, reads).context));
  for (const [overrides, message] of [
    [{sources: []}, '概念合并参数无效'], [{sources: new Array(11).fill({id: 'x', expectedRevision: 1})}, '概念合并参数无效'],
    [{survivorId: '  '}, '概念合并参数无效'], [{sources: [{id: 's1', expectedRevision: 1}, {id: 's1', expectedRevision: 1}]}, '概念合并目标重复或包含保留节点'],
    [{sources: [{id: 'surv', expectedRevision: 3}]}, '概念合并目标重复或包含保留节点'],
  ] as const) {
    const cause = await preview({kind: 'preview', draft: draft(overrides)});
    assert.deepEqual([cause.code, cause.message], ['invalid_input', message]);
  }
  const stale = await preview({kind: 'preview', draft: draft({survivorExpectedRevision: 2})});
  assert.deepEqual([stale.code, stale.message, stale.details], ['revision_conflict', '对象版本冲突；当前版本为 3', {currentRevision: 3}]);
  const sourceStale = await preview({kind: 'preview', draft: draft({sources: [{id: 's1', expectedRevision: 2}]})});
  assert.equal(sourceStale.message, '对象版本冲突；当前版本为 1');
  for (const [changes, message, last] of [
    [{'concept-identity-mapping-exists': [[int(1n)]]}, '概念已参与其他活动映射，请先拆回再合并', 'concept-identity-mapping-exists'],
    [{'concept-identity-children-exist': [[int(1n)]]}, '概念已参与其他活动映射，请先拆回再合并', 'concept-identity-children-exist'],
    [{'concept-identity-summary': []}, '找不到研究对象或来源锚点', 'concept-identity-summary'],
  ] as const) {
    const turn = run(PREVIEW, 'read', {request: {kind: 'preview', draft: draft()}}, {...summaries, ...changes});
    const cause = await refusal(handlers()[PREVIEW]!(turn.context));
    assert.equal(cause.code, changes['concept-identity-summary'] ? 'not_found' : 'invalid_input');
    assert.equal(cause.message, message);
    assert.equal(turn.calls.at(-1)?.target, last);
  }
  // A preview without its draft is a malformed merge request rather than an unknown kind.
  const bare = run(PREVIEW, 'read', {request: {kind: 'preview'}});
  // A payload that is not the adapter's request object is refused the same way.
  const loose = run(PREVIEW, 'read', {kind: 'preview', draft: draft()});
  assert.equal((await refusal(handlers()[PREVIEW]!(loose.context))).message, '概念身份请求无效');
  assert.equal((await refusal(handlers()[PREVIEW]!(bare.context))).message, '概念合并请求无效');
  assert.deepEqual(bare.calls, []);
  for (const payload of [{kind: 'merge', draft: draft()}, {kind: 'split', draft: {}}, {kind: 'unknown'}, 'text'] as const) {
    const turn = run(PREVIEW, 'read', {request: payload});
    assert.equal((await refusal(handlers()[PREVIEW]!(turn.context))).message, '概念身份请求无效');
    assert.deepEqual(turn.calls, []);
  }
  for (const bad of [{survivorId: 'surv'}, {survivorId: 'surv', survivorExpectedRevision: '3', sources: [], rationale: ''}, {survivorId: 'surv', survivorExpectedRevision: 1, sources: [{}], rationale: ''}] as const) {
    const turn = run(PREVIEW, 'read', {request: {kind: 'preview', draft: bad}});
    assert.equal((await refusal(handlers()[PREVIEW]!(turn.context))).message, '概念合并请求无效');
    assert.deepEqual(turn.calls, []);
  }
});

test('an applied merge writes its event, mappings and relation impacts, retires the merged concepts and revises the survivor', async () => {
  const eventRow = [text('merge'), text(impactJson('surv', [one, two], ['r-a', 'r-b'])), text('same notion'), text('2026-12-04T10:00:00.000Z')];
  const turn = run(APPLY, 'write', {request: {kind: 'merge', draft: draft()}}, {
    ...summaries,
    'concept-identity-event-read': [eventRow], 'concept-identity-active-sources': [[text('s1')], [text('s2')]], 'concept-identity-event-relations': [[text('r-a')], [text('r-b')]],
    'concepts-main': [[text('Survivor'), text('Why'), text(''), text('Physics'), text(''), text(''), text('human_original'), int(4n), int(0n), int(2n), text('2026-12-01T00:00:00.000Z'), text('2026-12-04T10:00:00.000Z')]],
    'concepts-terms': [[text('t1'), text('preferred')]],
    'concepts-term-read': [[text('t1'), text('Survivor'), text('survivor'), text('en'), text('human_original'), int(1n), text('2026-12-01T00:00:00.000Z'), text('2026-12-01T00:00:00.000Z')]],
  });
  const event = await handlers()[APPLY]!(turn.context);
  assert.deepEqual(shape(event), {kind: 'event', event: {
    id: '<uuid>', operation: 'merge', survivor: wire(survivor), sources: [wire(one), wire(two)], affectedRelationIds: ['r-a', 'r-b'],
    activeSourceIds: ['s1', 's2'], rationale: 'same notion', createdAt: '2026-12-04T10:00:00.000Z',
  }});
  const revisionJson = turn.calls.find(call => call.target === 'research-revision-insert')?.args[4];
  sameCalls(marked(turn.calls), [
    ...targetReads, read('concept-identity-relations', text('s1')), read('concept-identity-relations', text('s2')),
    write('concept-identity-event-insert', U, text('merge'), text('surv'), text('["s1","s2"]'), text(impactJson('surv', [one, two], ['r-a', 'r-b'])), text('same notion')),
    write('concept-identity-mapping-insert', text('s1'), text('surv'), U), write('concept-identity-mapping-insert', text('s2'), text('surv'), U),
    read('concept-identity-relations', text('s1')), read('concept-identity-relations', text('s2')),
    write('concept-identity-impact-insert', U, text('r-b'), text('subject'), text('s1'), text('surv')),
    write('concept-identity-impact-insert', U, text('r-a'), text('object'), text('s1'), text('surv')),
    write('concept-identity-impact-insert', U, text('r-b'), text('object'), text('s2'), text('surv')),
    participant('core.ai.retireSubject', {subjectKind: 'concept', subjectId: 's1', errorCode: 'concept_merged'}),
    participant('core.ai.retireSubject', {subjectId: 's2', subjectKind: 'concept', errorCode: 'concept_merged'}),
    write('kp-concept-revision-update', text('surv')),
    read('concepts-main', text('surv')), read('concepts-terms', text('surv')), read('concepts-term-read', text('t1')), read('concepts-term-read', text('t1')),
    write('research-revision-insert', U, text('concept'), text('surv'), int(4n), text('<concept revision>'), text('human'), text('concept_merge')),
    participant('core.ai.indexRepresentation', {subjectKind: 'concept', subjectId: 'surv', subjectRevision: 4, representationKind: 'concept_identity', namespace: 'accepted_concepts',
      language: 'en', renderVersion: 'concept-identity-v1', renderedText: '<rendered>', inputSha256: '<sha256>', instructionSetVersion: 'concept-identity-v1', dimension: 1024}),
    read('concept-identity-event-read', U), read('concept-identity-active-sources', U), read('concept-identity-event-relations', U),
  ]);
  // One event identifier names the event, each mapping, each impact and the readback.
  const eventId = turn.calls.find(call => call.target === 'concept-identity-event-insert')?.args[0];
  for (const call of turn.calls.filter(item => ['concept-identity-mapping-insert', 'concept-identity-impact-insert'].includes(item.target))) {
    assert.deepEqual(call.args[call.target === 'concept-identity-mapping-insert' ? 2 : 0], eventId);
  }
  for (const call of turn.calls.slice(-3)) assert.deepEqual(call.args, [eventId]);
  // The concept revision is the original canonical JSON of the contract shape.
  assert.equal(typeof revisionJson, 'object');
  const revision = JSON.parse((revisionJson as {value: string}).value) as Record<string, unknown>;
  assert.deepEqual(revision, {
    id: 'surv', preferredTerm: {id: 't1', text: 'Survivor', normalizedText: 'survivor', language: 'en', provenanceKind: 'human_original', revision: 1, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z'},
    terms: [{id: 't1', text: 'Survivor', normalizedText: 'survivor', language: 'en', provenanceKind: 'human_original', revision: 1, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z'}],
    label: 'Survivor', explanation: 'Why', disambiguation: '', domain: 'Physics', tradition: '', period: '', provenanceKind: 'human_original',
    revision: 4, definitionCount: 0, sourceCount: 2, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-04T10:00:00.000Z',
  });
  const revisionText = (revisionJson as {value: string}).value;
  assert.ok(revisionText.startsWith('{"createdAt":"2026-12-01T00:00:00.000Z","definitionCount":0,"disambiguation":"","domain":"Physics","explanation":"Why","id":"surv","label":"Survivor","period":"",'));
  assert.ok(revisionText.includes('"revision":4,"sourceCount":2'));
});

test('a merge refuses a long rationale before any read, and only accepts the merge kind', async () => {
  const long = run(APPLY, 'write', {request: {kind: 'merge', draft: draft({rationale: '长'.repeat(2001)})}}, summaries);
  const cause = await refusal(handlers()[APPLY]!(long.context));
  assert.deepEqual([cause.code, cause.message], ['invalid_input', '概念合并说明过长']);
  assert.deepEqual(long.calls, []);
  for (const payload of [{kind: 'preview', draft: draft()}, {kind: 'list'}, {kind: 'other'}] as const) {
    const turn = run(APPLY, 'write', {request: payload});
    assert.equal((await refusal(handlers()[APPLY]!(turn.context))).message, '概念身份请求无效');
    assert.deepEqual(turn.calls, []);
  }
});

test('a split takes active sources out of a merge event, deletes their mappings and revises both sides', async () => {
  const mergeEvent = [text('merge'), text(impactJson('surv', [one, two], ['r-a', 'r-b'])), text('same notion'), text('2026-12-04T10:00:00.000Z')];
  const splitEvent = [text('split'), text(impactJson('surv', [two], ['r-b'])), text('was wrong'), text('2026-12-04T11:00:00.000Z')];
  const concept = [text('One'), text('Why'), text(''), text(''), text(''), text(''), text('human_original'), int(2n), int(1n), int(0n), text('2026-12-01T00:00:00.000Z'), text('2026-12-04T11:00:00.000Z')];
  const turn = run(APPLY, 'write', {request: {kind: 'split', draft: {mergeEventId: 'event-1', sourceConceptIds: ['s2'], rationale: ' was wrong '}}}, {
    ...summaries,
    'concept-identity-event-read': args => (args[0] as {value: string}).value === 'event-1' ? [mergeEvent] : [splitEvent],
    'concept-identity-active-sources': [[text('s1')], [text('s2')]],
    'concept-identity-event-relations': args => (args[0] as {value: string}).value === 'event-1' ? [[text('r-a')], [text('r-b')]] : [[text('r-b')]],
    'concept-identity-summary': [summaryRow(survivor), summaryRow(two)],
    'concepts-main': () => [concept], 'concepts-terms': [[text('t2'), text('preferred')]],
    'concepts-term-read': [[text('t2'), text('One'), text('one'), text('en'), text('human_original'), int(1n), text('2026-12-01T00:00:00.000Z'), text('2026-12-01T00:00:00.000Z')]],
  }, {'concept-identity-mapping-delete': 1n});
  const event = await handlers()[APPLY]!(turn.context);
  assert.deepEqual(shape(event), {kind: 'event', event: {
    id: '<uuid>', operation: 'split', survivor: wire(survivor), sources: [wire(two)], affectedRelationIds: ['r-b'],
    activeSourceIds: ['s1', 's2'], rationale: 'was wrong', createdAt: '2026-12-04T11:00:00.000Z',
  }});
  const revise = (id: string) => [
    write('kp-concept-revision-update', text(id)), read('concepts-main', text(id)), read('concepts-terms', text(id)), read('concepts-term-read', text('t2')), read('concepts-term-read', text('t2')),
    write('research-revision-insert', U, text('concept'), text(id), int(2n), text('<concept revision>'), text('human'), text('concept_split')),
    participant('core.ai.indexRepresentation', {subjectKind: 'concept', subjectId: id, subjectRevision: 2, representationKind: 'concept_identity', namespace: 'accepted_concepts',
      language: 'en', renderVersion: 'concept-identity-v1', renderedText: '<rendered>', inputSha256: '<sha256>', instructionSetVersion: 'concept-identity-v1', dimension: 1024}),
  ];
  sameCalls(marked(turn.calls), [
    read('concept-identity-event-read', text('event-1')), read('concept-identity-active-sources', text('event-1')), read('concept-identity-event-relations', text('event-1')),
    read('concept-identity-relations', text('s2')),
    write('concept-identity-event-insert', U, text('split'), text('surv'), text('["s2"]'), text(impactJson('surv', [two], ['r-b'])), text('was wrong')),
    write('concept-identity-mapping-delete', text('s2'), text('event-1'), text('surv')),
    read('concept-identity-relations', text('s2')),
    // A split resolves the relation endpoint back to the source concept.
    write('concept-identity-impact-insert', U, text('r-b'), text('object'), text('surv'), text('s2')),
    ...revise('surv'), ...revise('s2'),
    read('concept-identity-event-read', U), read('concept-identity-active-sources', U), read('concept-identity-event-relations', U),
  ]);
});

test('a split refuses a wrong shape, another event kind, inactive sources and a changed mapping', async () => {
  /** A split turn whose stored event is of `stored.operation` (a merge unless said otherwise). */
  const split = async (stored: Readonly<Record<string, unknown>>, writes: Readonly<Record<string, bigint>> = {}) => {
    const {operation, ...draft} = stored;
    return run(APPLY, 'write', {request: {kind: 'split', draft: draft as JsonValue}}, {
      ...summaries,
      'concept-identity-event-read': [[text(String(operation ?? 'merge')), text(impactJson('surv', [one], ['r-a'])), text('why'), text('2026-12-04T10:00:00.000Z')]],
      'concept-identity-active-sources': [[text('s1')]],
    }, writes);
  };
  for (const [draft, message, reads] of [
    [{mergeEventId: 'event-1', sourceConceptIds: [], rationale: ''}, '概念拆回参数无效', 0],
    [{mergeEventId: 'event-1', sourceConceptIds: new Array(11).fill('s1'), rationale: ''}, '概念拆回参数无效', 0],
    [{mergeEventId: 'event-1', sourceConceptIds: ['s1'], rationale: '长'.repeat(2001)}, '概念拆回参数无效', 0],
    [{mergeEventId: 'event-1', sourceConceptIds: ['s1', 's1'], rationale: ''}, '概念拆回目标重复', 0],
    [{mergeEventId: 'event-1', sourceConceptIds: ['s2'], rationale: ''}, '只能拆回仍属于该合并事件的旧概念 ID', 3],
    [{mergeEventId: 'event-1', sourceConceptIds: ['s1'], rationale: '', operation: 'split'}, '只能拆回仍属于该合并事件的旧概念 ID', 3],
  ] as const) {
    const turn = await split(draft);
    const cause = await refusal(handlers()[APPLY]!(turn.context));
    assert.deepEqual([cause.code, cause.message], ['invalid_input', message]);
    assert.deepEqual(turn.calls.map(call => call.kind), Array.from({length: reads}, () => 'read'));
  }
  for (const bad of [{mergeEventId: 'event-1', rationale: ''}, {sourceConceptIds: ['s1'], rationale: ''}, {mergeEventId: 'event-1', sourceConceptIds: ['s1']}, {mergeEventId: 1, sourceConceptIds: ['s1'], rationale: ''}] as const) {
    const turn = run(APPLY, 'write', {request: {kind: 'split', draft: bad}});
    assert.equal((await refusal(handlers()[APPLY]!(turn.context))).message, '概念拆回请求无效');
    assert.deepEqual(turn.calls, []);
  }
  // A mapping that no longer matches is reported after the event row was written; the host rolls the turn back.
  const raced = await split({mergeEventId: 'event-1', sourceConceptIds: ['s1'], rationale: ''}, {'concept-identity-mapping-delete': 0n});
  const changed = await refusal(handlers()[APPLY]!(raced.context));
  assert.deepEqual([changed.code, changed.message], ['invalid_input', '概念映射已变化，请重新预览']);
  assert.deepEqual(raced.calls.at(-1), write('concept-identity-mapping-delete', text('s1'), text('event-1'), text('surv')));
  // A snapshot that is not the stored contract is refused, never dropped.
  const broken = run(APPLY, 'write', {request: {kind: 'split', draft: {mergeEventId: 'event-1', sourceConceptIds: ['s1'], rationale: ''}}}, {
    'concept-identity-event-read': [[text('merge'), text('{"survivor":'), text('why'), text('2026-12-04T10:00:00.000Z')]],
  });
  assert.deepEqual([...await (async () => {const cause = await refusal(handlers()[APPLY]!(broken.context)); return [cause.code, cause.message]; })()],
    ['invalid_input', '概念身份事件快照损坏']);
  const missing = run(APPLY, 'write', {request: {kind: 'split', draft: {mergeEventId: 'event-9', sourceConceptIds: ['s1'], rationale: ''}}});
  assert.equal((await refusal(handlers()[APPLY]!(missing.context))).code, 'not_found');
});

test('the event list reads each stored event with its active sources and affected relations', async () => {
  const turn = run(PREVIEW, 'read', {request: {kind: 'list'}}, {
    'concept-identity-events-list': [[text('event-2')], [text('event-1')]],
    'concept-identity-event-read': args => [[text((args[0] as {value: string}).value === 'event-1' ? 'merge' : 'split'),
      text(impactJson('surv', (args[0] as {value: string}).value === 'event-1' ? [one, two] : [one], ['r-a'])), text('why'), text('2026-12-04T10:00:00.000Z')]],
    'concept-identity-active-sources': args => (args[0] as {value: string}).value === 'event-1' ? [[text('s1')], [text('s2')]] : [],
    'concept-identity-event-relations': [[text('r-a')]],
  });
  const listed = await handlers()[PREVIEW]!(turn.context) as {kind: string; events: {id: string; operation: string; activeSourceIds: string[]}[]};
  assert.equal(listed.kind, 'events');
  assert.deepEqual(listed.events.map(event => [event.id, event.operation, event.activeSourceIds]), [['event-2', 'split', []], ['event-1', 'merge', ['s1', 's2']]]);
  sameCalls(turn.calls, [read('concept-identity-events-list'), ...['event-2', 'event-1'].flatMap(id => [
    read('concept-identity-event-read', text(id)), read('concept-identity-active-sources', text(id)), read('concept-identity-event-relations', text(id)),
  ])]);
});
