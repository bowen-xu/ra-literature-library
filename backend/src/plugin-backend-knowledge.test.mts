import assert from 'node:assert/strict';
import {test} from 'node:test';
import {BackendFailure, type DataValue, type JsonValue, type OperationContext} from '../../.dependencies/sdk/web/workbench-backend-sdk/lib/plugin-backend.js';
import {createLiteratureKnowledgeHandlers} from './plugin-backend-knowledge.mts';

const text = (value: string): DataValue => ({kind: 'text', value});
const int = (value: bigint): DataValue => ({kind: 'integer', value});
const nil: DataValue = {kind: 'null', value: null};

function context(operation: string, payload: JsonValue, reads: Readonly<Record<string, readonly (readonly DataValue[])[]>> = {}) {
  const calls: {readonly statement: string; readonly args: readonly DataValue[]}[] = [];
  const value: OperationContext = {
    operation, access: 'read', payload,
    async read(statement, args = []) {calls.push({statement, args}); return reads[statement] ?? [];},
    async write() {throw new Error('a read must not write');},
    async notifyDelete() {throw new Error('a read must not notify');},
    async callParticipant() {return null;},
  };
  return {value, calls};
}
const handlers = () => createLiteratureKnowledgeHandlers();
const failure = (code: string, message: string) => (cause: unknown) => {
  assert.ok(cause instanceof Error && 'code' in cause && cause.code === code && cause.message === message, `${code}: ${String(cause)}`);
  return true;
};

const claim = [text('claim-1'), text('concept-2'), text('A claim'), text(''), text('human_original'), text('definition'), int(3n), int(1n), text('2026-12-01T00:00:00.000Z'), text('2026-12-02T00:00:00.000Z')];
const relation = [text('relation-1'), nil, nil, text('concept'), text('c1'), text('Concept'), text('supports'), text('paper'), text('p1'), text('Paper'),
  text('note'), text('human_original'), text('assertion'), int(2n), int(0n), text('2026-12-01T00:00:00.000Z'), text('2026-12-03T00:00:00.000Z')];

test('object revisions validate the kind first and keep each snapshot', async () => {
  const refused = context('list_runtime_research_object_revisions', {objectKind: 'note', objectId: 'n'});
  await assert.rejects(handlers().list_runtime_research_object_revisions!(refused.value), failure('invalid_input', '不支持的研究对象类型'));
  assert.deepEqual(refused.calls, []);
  const noId: JsonValue = {objectKind: 'concept'}, badKind: JsonValue = {objectKind: 1, objectId: 'c'}, notAnObject: JsonValue = 'text';
  for (const [payload, field] of [[noId, 'objectId'], [badKind, 'objectKind'], [notAnObject, 'objectKind']] as const) {
    await assert.rejects(handlers().list_runtime_research_object_revisions!(context('list_runtime_research_object_revisions', payload).value), failure('invalid_input', `${field} 必须是字符串`));
  }
  const run = context('list_runtime_research_object_revisions', {objectKind: 'definition_claim', objectId: 'claim-1'}, {
    'knowledge-manual-revisions': [
      [text('rev-2'), text('definition_claim'), text('claim-1'), int(2n), text('{"statement":"B"}'), text('human'), text('manual_edit'), text('2026-12-02T00:00:00.000Z')],
      [text('rev-1'), text('definition_claim'), text('claim-1'), int(1n), text('{broken'), text('human'), text('manual_create'), text('2026-12-01T00:00:00.000Z')],
    ],
  });
  assert.deepEqual(await handlers().list_runtime_research_object_revisions!(run.value), [
    {id: 'rev-2', objectKind: 'definition_claim', objectId: 'claim-1', revision: 2, snapshot: {statement: 'B'}, editorKind: 'human', changeReason: 'manual_edit', createdAt: '2026-12-02T00:00:00.000Z'},
    {id: 'rev-1', objectKind: 'definition_claim', objectId: 'claim-1', revision: 1, snapshot: {decodeError: true}, editorKind: 'human', changeReason: 'manual_create', createdAt: '2026-12-01T00:00:00.000Z'},
  ]);
  assert.deepEqual(run.calls, [{statement: 'knowledge-manual-revisions', args: [text('definition_claim'), text('claim-1')]}]);
});

test('definition claims follow one identity mapping and read each listed claim', async () => {
  const mapped = context('list_runtime_definition_claims', {conceptId: 'source'}, {
    'kp-canonical-concept': [[text('canonical')]], 'definition-manual-list': [[text('claim-1')], [text('claim-2')]],
    'kp-definition-read': [claim],
  });
  // The fixture answers every claim read with the same row; each listed id is read.
  const expectedClaim = {
    id: 'claim-1', conceptId: 'concept-2', statement: 'A claim', scopeNote: '', provenanceKind: 'human_original', epistemicRole: 'definition',
    revision: 3, evidenceCount: 1, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-02T00:00:00.000Z',
  };
  assert.deepEqual(await handlers().list_runtime_definition_claims!(mapped.value), [expectedClaim, expectedClaim]);
  assert.deepEqual(mapped.calls.map(call => [call.statement, call.args]), [
    ['kp-canonical-concept', [text('source')]], ['definition-manual-list', [text('canonical')]],
    ['kp-definition-read', [text('claim-1')]], ['kp-definition-read', [text('claim-2')]],
  ]);
  const unmapped = context('list_runtime_definition_claims', {conceptId: 'concept-1'}, {'definition-manual-list': []});
  assert.deepEqual(await handlers().list_runtime_definition_claims!(unmapped.value), []);
  assert.deepEqual(unmapped.calls.map(call => [call.statement, call.args]), [
    ['kp-canonical-concept', [text('concept-1')]], ['definition-manual-list', [text('concept-1')]],
  ]);
  // A listed claim whose row is gone is reported, not skipped.
  const gone = context('list_runtime_definition_claims', {conceptId: 'concept-1'}, {'definition-manual-list': [[text('claim-9')]]});
  await assert.rejects(handlers().list_runtime_definition_claims!(gone.value), failure('not_found', '找不到研究对象或来源锚点'));
});

test('relation assertions list by project or altogether and omit an absent project', async () => {
  const all = context('list_runtime_relation_assertions', {projectId: null}, {'relation-manual-list': [[text('relation-1')]], 'relation-manual-read': [relation]});
  assert.deepEqual(await handlers().list_runtime_relation_assertions!(all.value), [{
    id: 'relation-1', subject: {kind: 'concept', id: 'c1', label: 'Concept', detail: ''}, predicateKind: 'supports',
    object: {kind: 'paper', id: 'p1', label: 'Paper', detail: ''}, scopeNote: 'note', provenanceKind: 'human_original', epistemicRole: 'assertion',
    revision: 2, evidenceCount: 0, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-03T00:00:00.000Z',
  }]);
  assert.deepEqual(all.calls.map(call => [call.statement, call.args]), [
    ['relation-manual-list', [nil]], ['relation-manual-read', [text('relation-1')]],
  ]);
  const scoped = context('list_runtime_relation_assertions', {projectId: 'project-1'}, {
    'relation-manual-list': [[text('relation-1')]],
    'relation-manual-read': [[relation[0]!, text('project-1'), text('Project'), ...relation.slice(3)]],
  });
  const [listed] = await handlers().list_runtime_relation_assertions!(scoped.value) as {projectId?: string; projectTitle?: string}[];
  assert.equal(listed?.projectId, 'project-1'); assert.equal(listed?.projectTitle, 'Project');
  assert.deepEqual(scoped.calls[0]?.args, [text('project-1')]);
  const missing = context('list_runtime_relation_assertions', {projectId: null}, {'relation-manual-list': [[text('relation-9')]]});
  await assert.rejects(handlers().list_runtime_relation_assertions!(missing.value), failure('not_found', '找不到研究对象或来源锚点'));
});

test('relation node search trims the query, searches each planned kind in order and applies the final limit', async () => {
  const refused = context('search_runtime_relation_nodes', {query: '  ' + '关'.repeat(501) + '  '});
  await assert.rejects(handlers().search_runtime_relation_nodes!(refused.value), failure('invalid_input', '关系端点检索词过长'));
  assert.deepEqual(refused.calls, []);
  const concept = Array.from({length: 40}, (_, index) => [text(`c${index}`), text(`Concept ${index}`), text('')]);
  const paper = Array.from({length: 30}, (_, index) => [text(`p${index}`), text(`Paper ${index}`), text('book')]);
  const run = context('search_runtime_relation_nodes', {query: '  概念  '}, {
    'relation-node-search-concept': concept, 'relation-node-search-paper': paper,
  });
  const nodes = await handlers().search_runtime_relation_nodes!(run.value) as {kind: string; id: string}[];
  assert.equal(nodes.length, 60);
  assert.deepEqual(nodes[0], {kind: 'concept', id: 'c0', label: 'Concept 0', detail: ''});
  assert.deepEqual(nodes[39], {kind: 'concept', id: 'c39', label: 'Concept 39', detail: ''});
  assert.deepEqual(nodes[40], {kind: 'paper', id: 'p0', label: 'Paper 0', detail: 'book'});
  assert.deepEqual(nodes[59], {kind: 'paper', id: 'p19', label: 'Paper 19', detail: 'book'});
  assert.deepEqual(run.calls.map(call => [call.statement, call.args]), ['concept', 'definition-claim', 'reading-unit', 'paper', 'note-page']
    .map(kind => [`relation-node-search-${kind}`, [text('概念')]]));
  const long = context('search_runtime_relation_nodes', {query: '  ' + '关'.repeat(500) + '  '});
  await handlers().search_runtime_relation_nodes!(long.value);
  assert.deepEqual(long.calls[0]?.args, [text('关'.repeat(500))]);
  await assert.rejects(handlers().search_runtime_relation_nodes!(context('search_runtime_relation_nodes', {}).value), failure('invalid_input', 'query 必须是字符串'));
});

type Call = {kind: 'read' | 'write'; statement: string; args: readonly DataValue[]};
type Answer = readonly (readonly DataValue[])[] | (() => readonly (readonly DataValue[])[]);
function writeContext(operation: string, payload: JsonValue, reads: Readonly<Record<string, Answer>> = {},
  writes: Readonly<Record<string, bigint>> = {}) {
  const calls: Call[] = [];
  const value: OperationContext = {
    operation, access: 'write', payload,
    async read(statement, args = []) {
      calls.push({kind: 'read', statement, args});
      const answer = reads[statement];
      return answer === undefined ? [] : typeof answer === 'function' ? answer() : answer;
    },
    async write(statement, args = []) {calls.push({kind: 'write', statement, args}); return writes[statement] ?? 0n;},
    async notifyDelete() {return 0n;},
    async callParticipant() {return null;},
  };
  return {value, calls};
}
async function refusal(run: Promise<unknown>): Promise<BackendFailure> {
  try {
    await run;
  } catch (cause) {
    assert.ok(cause instanceof BackendFailure, String(cause));
    return cause;
  }
  assert.fail('expected a refusal');
}
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gu;
/** Both sides of a call comparison: generated identifiers and 64-bit integers as markers. */
const shape = (value: unknown): unknown => JSON.parse(JSON.stringify(value, (_key, item: unknown) => {
  if (typeof item === 'bigint') return `${item}n`;
  return typeof item === 'string' ? item.replace(UUID, '<uuid>') : item;
}));
const U = text('<uuid>');
const sameCalls = (calls: readonly Call[], expected: readonly unknown[]) => assert.deepEqual(shape(calls), shape(expected));
const claimRow = (id: string, conceptId: string, revision: bigint, statement = 'A claim') =>
  [text(id), text(conceptId), text(statement), text(''), text('human_original'), text('definition'), int(revision), int(1n), text('2026-12-01T00:00:00.000Z'), text('2026-12-02T00:00:00.000Z')];
/** The stored text of a claim row's id, or null for another column type. */
const rowId = (row: readonly DataValue[] | undefined): string | null => row?.[0]?.kind === 'text' ? row[0].value : null;
const relationRow = (id: string, revision: bigint, provenance = 'human_original') => [text(id), text('project-1'), text('Project'), text('concept'), text('c1'), text('Concept'),
  text('supports'), text('paper'), text('p1'), text('Paper'), text('note'), text(provenance), text('assertion'), int(revision), int(1n), text('2026-12-01T00:00:00.000Z'), text('2026-12-02T00:00:00.000Z')];
const conceptNode = [text('c1'), text('Concept'), text('Physics')], paperNode = [text('p1'), text('Paper'), text('journalArticle')];
const aDefinition = (overrides: Record<string, unknown> = {}) => ({id: null, conceptId: 'concept-1', statement: 'A claim', scopeNote: '', anchorId: null, expectedRevision: null, changeReason: null, ...overrides});
const aRelation = (overrides: Record<string, unknown> = {}) => ({id: null, projectId: 'project-1', subject: {kind: 'concept', id: 'c1'}, predicateKind: 'supports', object: {kind: 'paper', id: 'p1'},
  scopeNote: 'note', anchorId: null, evidenceStance: null, evidenceRationale: null, expectedRevision: null, changeReason: null, ...overrides});
const DEFINITION = 'save_runtime_definition_claim', RELATION = 'save_runtime_relation_assertion';
/** The original canonical JSON of the claim a fixture row describes: sorted keys and integer i64 fields. */
const claimSnapshot = (row: readonly DataValue[], revision: number) => {
  const words = row.slice(0, 4).map(arg => arg.kind === 'text' ? arg.value : '');
  return `{"conceptId":"${words[1]}","createdAt":"2026-12-01T00:00:00.000Z","epistemicRole":"definition","evidenceCount":1,"id":"${words[0]}","provenanceKind":"human_original","revision":${revision},"scopeNote":"${words[3]}","statement":"${words[2]}","updatedAt":"2026-12-02T00:00:00.000Z"}`;
};
const relationSnapshot = (id: string, provenance: string, revision: bigint) => `{"epistemicRole":"assertion","id":"${id}","object":{"id":"p1","kind":"paper","label":"Paper"},"predicateKind":"supports","projectId":"project-1","provenanceKind":"${provenance}","revision":${revision},"scopeNote":"note","subject":{"id":"c1","kind":"concept","label":"Concept"}}`;

test('a new definition claim follows one identity mapping, is inserted with its evidence and its first revision', async () => {
  const inserted = claimRow('<uuid>', 'concept-2', 1n);
  const run = writeContext(DEFINITION, {draft: aDefinition({statement: '  A claim  ', scopeNote: ' note ', anchorId: 'anchor-1'})}, {
    'kp-canonical-concept': [[text('concept-2')]],
    // The stored row answers with the identifier the insert just generated.
    'kp-definition-read': () => [claimRow(String(rowId([run.calls[1]!.args[0]!])), 'concept-2', 1n)],
  });
  const saved = await handlers()[DEFINITION]!(run.value) as {id: string} & Record<string, unknown>;
  assert.match(saved.id, UUID);
  const {id, ...fields} = saved;
  assert.deepEqual(fields, {conceptId: 'concept-2', statement: 'A claim', scopeNote: '', provenanceKind: 'human_original', epistemicRole: 'definition',
    revision: 1, evidenceCount: 1, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-02T00:00:00.000Z'});
  sameCalls(run.calls, [
    {kind: 'read', statement: 'kp-canonical-concept', args: [text('concept-1')]},
    {kind: 'write', statement: 'kp-definition-insert', args: [U, text('concept-2'), text('A claim'), text('note'), text('human_original')]},
    {kind: 'write', statement: 'kp-definition-evidence-insert', args: [U, U, text('anchor-1')]},
    {kind: 'read', statement: 'kp-definition-read', args: [U]},
    {kind: 'write', statement: 'research-revision-insert', args: [U, text('definition_claim'), U, int(1n), text(claimSnapshot(inserted, 1)), text('human'), text('manual_create')]},
  ]);
  // One generated identifier names the claim in the row, its evidence, its revision and the answer.
  const [first] = run.calls[1]!.args, evidence = run.calls[2]!.args[1]!, revision = run.calls[4]!.args[2]!;
  assert.ok(first?.kind === 'text' && evidence?.kind === 'text' && revision?.kind === 'text');
  assert.deepEqual([first, evidence, revision].map(arg => arg.kind === 'text' ? arg.value : null), [id, id, id]);
});

test('an existing definition claim is updated against its revision and records the edited revision', async () => {
  const run = writeContext(DEFINITION, {draft: aDefinition({id: 'claim-1', conceptId: 'concept-9', statement: 'Edited', expectedRevision: 3, changeReason: 'manual edit'})}, {
    'definition-manual-current-revision': [[int(3n)]], 'kp-definition-read': [claimRow('claim-1', 'concept-9', 4n, 'Edited')],
  });
  assert.equal(((await handlers()[DEFINITION]!(run.value)) as {revision: number}).revision, 4);
  sameCalls(run.calls, [
    {kind: 'read', statement: 'definition-manual-current-revision', args: [text('claim-1')]},
    {kind: 'write', statement: 'definition-manual-update', args: [text('claim-1'), text('concept-9'), text('Edited'), text(''), int(4n)]},
    {kind: 'read', statement: 'kp-definition-read', args: [text('claim-1')]},
    {kind: 'write', statement: 'research-revision-insert', args: [U, text('definition_claim'), text('claim-1'), int(4n), text(claimSnapshot(claimRow('claim-1', 'concept-9', 4n, 'Edited'), 4)), text('human'), text('manual edit')]},
  ]);
  // As the original decision, an edit names its expected revision: without one the edit is a conflict.
  const unnamed = writeContext(DEFINITION, {draft: aDefinition({id: 'claim-1', statement: 'Again'})}, {
    'definition-manual-current-revision': [[int(7n)]],
  });
  assert.equal((await refusal(handlers()[DEFINITION]!(unnamed.value))).message, '对象版本冲突；当前版本为 7');
  assert.deepEqual(unnamed.calls.map(call => call.statement), ['definition-manual-current-revision']);
});

test('definition claim saves refuse with the original codes and write nothing', async () => {
  const save = (draft: JsonValue, reads: Record<string, Answer> = {}) => writeContext(DEFINITION, {draft}, reads);
  const stale = save(aDefinition({id: 'claim-1', expectedRevision: 1}), {'definition-manual-current-revision': [[int(3n)]]});
  const conflict = await refusal(handlers()[DEFINITION]!(stale.value));
  assert.equal(conflict.code, 'revision_conflict'); assert.equal(conflict.message, '对象版本冲突；当前版本为 3');
  assert.deepEqual(conflict.details, {currentRevision: 3});
  assert.deepEqual(stale.calls.map(call => call.statement), ['definition-manual-current-revision']);
  const expected: readonly [ReturnType<typeof save>, string, string, readonly string[]][] = [
    [save(aDefinition({expectedRevision: 1})), 'invalid_input', '新建定义不能指定 expectedRevision', []],
    [save(aDefinition({statement: '   '})), 'invalid_input', '定义陈述不能为空', ['kp-canonical-concept']],
    [save(aDefinition({id: 'claim-9', expectedRevision: 1})), 'not_found', '找不到研究对象或来源锚点', ['definition-manual-current-revision']],
    [save('not a draft'), 'invalid_input', '定义请求无效', []],
    [save({id: 'claim-1'}), 'invalid_input', '定义请求字段无效', []],
    [save(aDefinition({expectedRevision: '3'})), 'invalid_input', '定义请求字段无效', []],
  ];
  for (const [run, code, message, reads] of expected) {
    const cause = await refusal(handlers()[DEFINITION]!(run.value));
    assert.deepEqual([cause.code, cause.message], [code, message]);
    assert.deepEqual(run.calls.map(call => call.statement), reads);
  }
  for (const run of [stale, ...expected.map(([run]) => run)]) assert.equal(run.calls.some(call => call.kind === 'write'), false);
});

test('a new relation assertion resolves both endpoints, is inserted with its evidence and its first revision', async () => {
  const run = writeContext(RELATION, {draft: aRelation({scopeNote: '  note  ', anchorId: 'anchor-1', evidenceStance: 'supports', evidenceRationale: ' why '})}, {
    'relation-node-read-concept': [conceptNode], 'relation-node-read-paper': [paperNode],
    'kp-project-exists': [[int(1n)]], 'kp-anchor-exists': [[int(1n)]], 'relation-manual-read': [relationRow('relation-1', 1n)],
  }, {'relation-manual-insert': 1n});
  const saved = await handlers()[RELATION]!(run.value);
  assert.deepEqual(saved, {id: 'relation-1', projectId: 'project-1', projectTitle: 'Project', subject: {kind: 'concept', id: 'c1', label: 'Concept', detail: ''},
    predicateKind: 'supports', object: {kind: 'paper', id: 'p1', label: 'Paper', detail: ''}, scopeNote: 'note', provenanceKind: 'human_original', epistemicRole: 'assertion',
    revision: 1, evidenceCount: 1, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-02T00:00:00.000Z'});
  sameCalls(run.calls, [
    {kind: 'read', statement: 'relation-node-read-concept', args: [text('c1')]},
    {kind: 'read', statement: 'relation-node-read-paper', args: [text('p1')]},
    {kind: 'read', statement: 'kp-project-exists', args: [text('project-1')]},
    {kind: 'read', statement: 'kp-anchor-exists', args: [text('anchor-1')]},
    {kind: 'write', statement: 'relation-manual-insert', args: [U, text('project-1'), text('concept'), text('c1'), text('Concept'), text('supports'), text('paper'), text('p1'), text('Paper'), text('note')]},
    {kind: 'write', statement: 'research-revision-insert', args: [U, text('relation_assertion'), U, int(1n), text(relationSnapshot('<uuid>', 'human_original', 1n)), text('human'), text('manual_create')]},
    {kind: 'write', statement: 'relation-manual-evidence-insert', args: [U, U, text('anchor-1'), text('supports'), text('why')]},
    {kind: 'read', statement: 'relation-manual-read', args: [U]},
  ]);
});

test('an existing relation assertion is updated under its revision, keeps its provenance and adds no unrequested evidence', async () => {
  const current = relationRow('relation-1', 2n, 'ai_candidate');
  const run = writeContext(RELATION, {draft: aRelation({id: 'relation-1', expectedRevision: 2, changeReason: 'revised'})}, {
    'relation-node-read-concept': [conceptNode], 'relation-node-read-paper': [paperNode], 'kp-project-exists': [[int(1n)]],
    'relation-manual-read': () => [current],
  }, {'relation-manual-update': 1n});
  await handlers()[RELATION]!(run.value);
  sameCalls(run.calls, [
    {kind: 'read', statement: 'relation-node-read-concept', args: [text('c1')]},
    {kind: 'read', statement: 'relation-node-read-paper', args: [text('p1')]},
    {kind: 'read', statement: 'kp-project-exists', args: [text('project-1')]},
    {kind: 'read', statement: 'relation-manual-read', args: [text('relation-1')]},
    {kind: 'write', statement: 'relation-manual-update', args: [text('relation-1'), text('project-1'), text('concept'), text('c1'), text('Concept'), text('supports'),
      text('paper'), text('p1'), text('Paper'), text('note'), int(3n), int(2n)]},
    {kind: 'write', statement: 'research-revision-insert', args: [U, text('relation_assertion'), text('relation-1'), int(3n), text(relationSnapshot('relation-1', 'ai_candidate', 3n)), text('human'), text('revised')]},
    {kind: 'read', statement: 'relation-manual-read', args: [text('relation-1')]},
  ]);
  // A relation without a project stores a null project and its revision snapshot keeps the null.
  const loose = writeContext(RELATION, {draft: aRelation({projectId: null})}, {
    'relation-node-read-concept': [conceptNode], 'relation-node-read-paper': [paperNode], 'relation-manual-read': [[relationRow('relation-2', 1n)[0]!, nil, nil, ...relationRow('relation-2', 1n).slice(3)]],
  });
  await handlers()[RELATION]!(loose.value);
  const inserted = shape(loose.calls.find(call => call.statement === 'relation-manual-insert')?.args) as DataValue[];
  assert.deepEqual(inserted?.[1], {kind: 'null', value: null});
  const snapshot = shape(loose.calls.find(call => call.statement === 'research-revision-insert')?.args[4]) as {value?: string};
  assert.equal(typeof snapshot, 'object');
  assert.ok(snapshot.value?.includes('"projectId":null'));
});

test('relation assertion saves refuse with the original codes and write nothing', async () => {
  const nodes = {'relation-node-read-concept': [conceptNode], 'relation-node-read-paper': [paperNode], 'kp-project-exists': [[int(1n)]], 'kp-anchor-exists': [[int(1n)]]};
  const save = (draft: JsonValue, reads: Record<string, Answer> = {}, writes: Record<string, bigint> = {}) => writeContext(RELATION, {draft}, {...nodes, ...reads}, writes);
  const same = aRelation({subject: {kind: 'paper', id: 'p1'}});
  const stale = save(aRelation({id: 'relation-1', expectedRevision: 4}), {'relation-manual-read': [relationRow('relation-1', 5n)]});
  const conflict = await refusal(handlers()[RELATION]!(stale.value));
  assert.equal(conflict.code, 'revision_conflict'); assert.equal(conflict.message, '对象版本冲突；当前版本为 5');
  assert.deepEqual(conflict.details, {currentRevision: 5});
  const expected: readonly [ReturnType<typeof save>, string, string, readonly string[]][] = [
    [save(aRelation({predicateKind: 'invalidates'})), 'invalid_input', '关系断言参数无效', []],
    [save(aRelation({anchorId: 'anchor-1'})), 'invalid_input', '关系证据必须同时提供锚点和立场', []],
    [save(same), 'invalid_input', '关系的起点和终点不能是同一对象', ['relation-node-read-paper', 'relation-node-read-paper']],
    [save(aRelation({subject: {kind: 'author', id: 'a1'}})), 'invalid_input', '关系端点无效', []],
    [save(aRelation({object: {kind: 'paper', id: 'p9'}}), {'relation-node-read-paper': []}), 'not_found', '找不到研究对象或来源锚点', ['relation-node-read-concept', 'relation-node-read-paper']],
    [save(aRelation({projectId: 'project-9'}), {'kp-project-exists': [[int(0n)]]}), 'not_found', '找不到研究对象或来源锚点', ['relation-node-read-concept', 'relation-node-read-paper', 'kp-project-exists']],
    [save(aRelation({anchorId: 'anchor-9', evidenceStance: 'opposes'}), {'kp-anchor-exists': [[int(0n)]]}), 'not_found', '找不到研究对象或来源锚点',
      ['relation-node-read-concept', 'relation-node-read-paper', 'kp-project-exists', 'kp-anchor-exists']],
    [save(aRelation({id: 'relation-1'}), {'relation-manual-read': [relationRow('relation-1', 2n)]}), 'invalid_input', '修改关系必须提供 expectedRevision',
      ['relation-node-read-concept', 'relation-node-read-paper', 'kp-project-exists', 'relation-manual-read']],
    [save(aRelation({expectedRevision: 1})), 'invalid_input', '新建关系不能指定现有 revision', ['relation-node-read-concept', 'relation-node-read-paper', 'kp-project-exists']],
    [save({id: null}), 'invalid_input', '关系请求字段无效', []],
  ];
  for (const [run, code, message, reads] of expected) {
    const cause = await refusal(handlers()[RELATION]!(run.value));
    assert.deepEqual([cause.code, cause.message], [code, message]);
    assert.deepEqual(run.calls.map(call => call.statement), reads);
  }
  for (const run of [stale, ...expected.map(([run]) => run)]) assert.equal(run.calls.some(call => call.kind === 'write'), false);
  // A lost compare-and-set answers with the revision now stored, and records no revision.
  let reads = 0;
  const raced = save(aRelation({id: 'relation-1', expectedRevision: 2}), {
    'relation-manual-read': () => [relationRow('relation-1', ++reads === 1 ? 2n : 6n)],
  }, {'relation-manual-update': 0n});
  const lost = await refusal(handlers()[RELATION]!(raced.value));
  assert.equal(lost.code, 'revision_conflict'); assert.equal(lost.message, '对象版本冲突；当前版本为 6');
  assert.deepEqual(raced.calls.map(call => [call.kind, call.statement]).slice(-2), [['write', 'relation-manual-update'], ['read', 'relation-manual-read']]);
  assert.equal(raced.calls.some(call => call.statement === 'research-revision-insert' || call.statement === 'relation-manual-evidence-insert'), false);
});
