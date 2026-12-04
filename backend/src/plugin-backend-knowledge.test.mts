import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {DataValue, JsonValue, OperationContext} from '../../.dependencies/sdk/web/workbench-backend-sdk/lib/plugin-backend.js';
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
