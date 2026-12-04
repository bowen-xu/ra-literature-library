/** Operations 32-33 of the literature backend acceptance: the manual
 * definition-claim and relation-assertion writes on a real Core store — the
 * request-id requirement, canonical revision snapshots, compare-and-set
 * conflicts, original refusal codes and replay of a committed write. */
import assert from 'node:assert/strict';
import {LITERATURE_CONCEPTS_CAPABILITY} from '../../backend/src/plugin-data-declaration.mts';
import {anchorId, callOp, conceptId, itemLeftId, notePageId, projectId, type Runtime} from './literature-backend-harness.mts';

type Reply = Awaited<ReturnType<typeof callOp>>;
interface Claim {
  readonly id: string; readonly conceptId: string; readonly statement: string; readonly scopeNote: string; readonly provenanceKind: string;
  readonly epistemicRole: string; readonly revision: number; readonly evidenceCount: number; readonly createdAt: string; readonly updatedAt: string;
}
interface Revision {
  readonly id: string; readonly objectKind: string; readonly objectId: string; readonly revision: number; readonly snapshot: unknown;
  readonly editorKind: string; readonly changeReason: string; readonly createdAt: string;
}
interface Endpoint {readonly kind: string; readonly id: string; readonly label: string; readonly detail: string}
interface Relation {
  readonly id: string; readonly projectId?: string; readonly projectTitle?: string; readonly subject: Endpoint; readonly predicateKind: string;
  readonly object: Endpoint; readonly scopeNote: string; readonly provenanceKind: string; readonly epistemicRole: string;
  readonly revision: number; readonly evidenceCount: number; readonly createdAt: string; readonly updatedAt: string;
}
interface StoredRevision {readonly revision: number | bigint; readonly snapshot_json: string; readonly editor_kind: string; readonly change_reason: string}

/** The text a revision snapshot must be stored as: keys in sorted order, integers unmarked. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${canonical(record[key])}`).join(',')}}`;
  }
  return String(JSON.stringify(value));
}
const value = <T>(reply: Reply): T => {
  if (!reply.ok) assert.fail(JSON.stringify(reply.error));
  return reply.value as T;
};
/** The refusal carries the given fields; Core adds `operation` and `outcome`.
 * A write the host refuses before starting has no transaction to roll back. */
const refused = (reply: Reply, error: Readonly<Record<string, unknown>>, outcome = 'rolledBack') => {
  if (reply.ok) assert.fail(`expected a refusal, got ${JSON.stringify(reply.value)}`);
  for (const [key, expected] of Object.entries(error)) assert.deepEqual(reply.error[key], expected, key);
  assert.equal(reply.error.outcome, outcome);
};
const absent = '00000000-0000-4000-8000-000000000099';

/** The claim the first definition write created, after a cold reopen. */
export const createdDefinitionStatement = 'Non-local correlations persist.';
/** The scope note of the relation the first relation write created. */
export const createdRelationScopeNote = 'Table 3';

export async function checkKnowledgeWrites(runtime: Runtime): Promise<void> {
  const {context, litKey, store} = runtime;
  const call = (operation: string, payload: Readonly<Record<string, unknown>>, requestId?: string) =>
    callOp(context, litKey, LITERATURE_CONCEPTS_CAPABILITY, operation, payload, requestId);
  const revisionsOf = async (objectKind: string, objectId: string) =>
    value<Revision[]>(await call('list_runtime_research_object_revisions', {objectKind, objectId}));
  const storedRows = (objectKind: string, objectId: string) => store.query(db =>
    db.all<StoredRevision>('select revision, snapshot_json, editor_kind, change_reason from research_object_revisions where object_kind = ?1 and object_id = ?2 order by revision',
      [objectKind, objectId]));
  const required = {code: 'plugin_operation_request_id_required', message: '写入操作需要请求标识。'};
  const notFound = {code: 'not_found', message: '找不到研究对象或来源锚点'};

  // 32. save_runtime_definition_claim
  const definition = (overrides: Readonly<Record<string, unknown>>) => ({
    id: null, conceptId: 'concept-source', statement: createdDefinitionStatement, scopeNote: 'Laboratory scope',
    anchorId: null, expectedRevision: null, changeReason: null, ...overrides,
  });
  const saveDefinition = (draft: Readonly<Record<string, unknown>>, requestId?: string) =>
    call('save_runtime_definition_claim', {draft}, requestId);
  refused(await saveDefinition(definition({})), required, 'notStarted');
  const refusedDefinitions: readonly [Readonly<Record<string, unknown>>, Readonly<Record<string, unknown>>][] = [
    [{expectedRevision: 1}, {code: 'invalid_input', message: '新建定义不能指定 expectedRevision'}],
    [{statement: '   '}, {code: 'invalid_input', message: '定义陈述不能为空'}],
    [{id: 'def-unknown', expectedRevision: 1}, notFound],
  ];
  for (const [index, [overrides, error]] of refusedDefinitions.entries()) {
    refused(await saveDefinition(definition(overrides), `req-definition-refused-${index}`), error);
  }
  // A merged source concept is saved under its canonical concept, trimmed, with its anchor as evidence.
  const newDefinition = definition({statement: '  Non-local correlations persist.  ', scopeNote: ' Laboratory scope ', anchorId});
  const claim = value<Claim>(await saveDefinition(newDefinition, 'req-definition-1'));
  assert.deepEqual(claim, {
    id: claim.id, conceptId, statement: createdDefinitionStatement, scopeNote: 'Laboratory scope', provenanceKind: 'human_original',
    epistemicRole: 'definition', revision: 1, evidenceCount: 1, createdAt: claim.createdAt, updatedAt: claim.updatedAt,
  });
  assert.match(claim.id, /^[0-9a-f-]{36}$/u);
  // The replay answers the first result and creates nothing else.
  assert.deepEqual(value<Claim>(await saveDefinition(newDefinition, 'req-definition-1')), claim);
  const createdRevisions = await revisionsOf('definition_claim', claim.id);
  assert.equal(createdRevisions.length, 1);
  assert.deepEqual({...createdRevisions[0], id: 'revision', createdAt: 'now'}, {
    id: 'revision', objectKind: 'definition_claim', objectId: claim.id, revision: 1, snapshot: claim, editorKind: 'human', changeReason: 'manual_create', createdAt: 'now',
  });
  const createdRows = await storedRows('definition_claim', claim.id);
  assert.equal(createdRows.length, 1);
  assert.equal(createdRows[0]?.snapshot_json, canonical(claim));
  assert.equal(createdRows[0]?.editor_kind, 'human');
  assert.equal(createdRows[0]?.change_reason, 'manual_create');
  assert.deepEqual(await store.query(db => db.all('select anchor_id, stance, rationale from definition_claim_evidence_links where definition_claim_id = ?1', [claim.id])),
    [{anchor_id: anchorId, stance: 'supports', rationale: ''}]);
  const listed = value<{id: string; conceptId: string; evidenceCount: number}[]>(await call('list_runtime_definition_claims', {conceptId: 'concept-source'}));
  assert.deepEqual(listed.map(item => [item.id, item.conceptId, item.evidenceCount]), [[claim.id, conceptId, 1], ['def-2', 'concept-source', 0], ['def-1', conceptId, 0]]);
  // A definition naming an anchor that does not exist fails inside its transaction and leaves nothing behind.
  const dangling = await saveDefinition(definition({anchorId: absent}), 'req-definition-dangling');
  if (dangling.ok) assert.fail('a definition with an unknown anchor was saved');
  assert.equal(dangling.error.outcome, 'rolledBack');
  assert.deepEqual(value<{id: string}[]>(await call('list_runtime_definition_claims', {conceptId: 'concept-source'})).map(item => item.id),
    [claim.id, 'def-2', 'def-1']);
  assert.equal((await revisionsOf('definition_claim', claim.id)).length, 1);

  // An existing claim is edited against its revision; a stale or missing revision changes nothing.
  const edit = (expectedRevision: number | null) => ({
    id: 'def-1', conceptId, statement: 'Edited correlation.', scopeNote: 'Revised', anchorId: null, expectedRevision, changeReason: 'manual revision',
  });
  refused(await saveDefinition(edit(1), 'req-definition-stale'), {code: 'revision_conflict', message: '对象版本冲突；当前版本为 2', currentRevision: 2});
  assert.equal((await revisionsOf('definition_claim', 'def-1')).length, 2);
  const edited = value<Claim>(await saveDefinition(edit(2), 'req-definition-2'));
  assert.deepEqual(pick(edited, ['id', 'conceptId', 'statement', 'scopeNote', 'revision', 'evidenceCount', 'provenanceKind', 'epistemicRole']),
    {id: 'def-1', conceptId, statement: 'Edited correlation.', scopeNote: 'Revised', revision: 3, evidenceCount: 0, provenanceKind: 'human_original', epistemicRole: 'definition'});
  assert.deepEqual((await revisionsOf('definition_claim', 'def-1')).map(revision =>
    [revision.revision, (revision.snapshot as Claim).statement, revision.editorKind, revision.changeReason]),
  [[3, 'Edited correlation.', 'human', 'manual revision'], [2, 'Non-local correlation.', 'human', 'manual_edit'], [1, 'Draft', 'human', 'manual_create']]);
  const editedRows = await storedRows('definition_claim', 'def-1');
  assert.equal(editedRows.length, 3);
  assert.equal(editedRows[2]?.snapshot_json, canonical(edited));
  refused(await saveDefinition(edit(null), 'req-definition-unnamed'), {code: 'revision_conflict', message: '对象版本冲突；当前版本为 3', currentRevision: 3});

  // 33. save_runtime_relation_assertion
  const relation = (overrides: Readonly<Record<string, unknown>>) => ({
    id: null, projectId, subject: {kind: 'concept', id: conceptId}, predicateKind: 'contrasts_with', object: {kind: 'paper', id: itemLeftId},
    scopeNote: createdRelationScopeNote, anchorId: null, evidenceStance: null, evidenceRationale: null, expectedRevision: null, changeReason: null, ...overrides,
  });
  const saveRelation = (draft: Readonly<Record<string, unknown>>, requestId?: string) =>
    call('save_runtime_relation_assertion', {draft}, requestId);
  refused(await saveRelation(relation({})), required, 'notStarted');
  const invalid = (message: string) => ({code: 'invalid_input', message});
  const refusedRelations: readonly [Readonly<Record<string, unknown>>, Readonly<Record<string, unknown>>][] = [
    [{predicateKind: 'invalidates'}, invalid('关系断言参数无效')],
    [{anchorId}, invalid('关系证据必须同时提供锚点和立场')],
    [{object: {kind: 'concept', id: conceptId}}, invalid('关系的起点和终点不能是同一对象')],
    [{object: {kind: 'author', id: 'x'}}, invalid('关系端点无效')],
    [{object: {kind: 'paper', id: absent}}, notFound],
    [{subject: {kind: 'note_page', id: absent}}, notFound],
    [{projectId: absent}, notFound],
    [{anchorId: absent, evidenceStance: 'opposes'}, notFound],
    [{expectedRevision: 1}, invalid('新建关系不能指定现有 revision')],
    [{id: 'rel-1'}, invalid('修改关系必须提供 expectedRevision')],
    [{id: 'rel-unknown', expectedRevision: 1}, notFound],
  ];
  for (const [index, [overrides, error]] of refusedRelations.entries()) {
    refused(await saveRelation(relation(overrides), `req-relation-refused-${index}`), error);
  }
  // A new relation stores trimmed text, its evidence with the trimmed rationale, and its revision snapshot.
  const newRelation = relation({scopeNote: '  Table 3  ', anchorId, evidenceStance: 'opposes', evidenceRationale: ' Weak link '});
  const saved = value<Relation>(await saveRelation(newRelation, 'req-relation-1'));
  assert.deepEqual(saved, {
    id: saved.id, projectId, projectTitle: 'Literature Backend Test', subject: {kind: 'concept', id: conceptId, label: 'Entanglement', detail: ''},
    predicateKind: 'contrasts_with', object: {kind: 'paper', id: itemLeftId, label: 'Left Paper', detail: ''}, scopeNote: createdRelationScopeNote,
    provenanceKind: 'human_original', epistemicRole: 'assertion', revision: 1, evidenceCount: 1, createdAt: saved.createdAt, updatedAt: saved.updatedAt,
  });
  assert.deepEqual(value<Relation>(await saveRelation(newRelation, 'req-relation-1')), saved);
  assert.deepEqual(await store.query(db => db.all('select anchor_id, stance, rationale from relation_assertion_evidence_links where relation_assertion_id = ?1', [saved.id])),
    [{anchor_id: anchorId, stance: 'opposes', rationale: 'Weak link'}]);
  const relationSnapshot = {
    id: saved.id, projectId, subject: {kind: 'concept', id: conceptId, label: 'Entanglement'}, predicateKind: 'contrasts_with',
    object: {kind: 'paper', id: itemLeftId, label: 'Left Paper'}, scopeNote: createdRelationScopeNote, provenanceKind: 'human_original',
    epistemicRole: 'assertion', revision: 1,
  };
  assert.deepEqual((await revisionsOf('relation_assertion', saved.id)).map(revision => [revision.revision, revision.snapshot, revision.changeReason]),
    [[1, relationSnapshot, 'manual_create']]);
  assert.equal((await storedRows('relation_assertion', saved.id))[0]?.snapshot_json, canonical(relationSnapshot));

  // An existing relation advances under its revision, keeps its provenance and gains no unrequested evidence.
  const seededEdit = (expectedRevision: number | null) => relation({id: 'rel-1', expectedRevision, predicateKind: 'supports', scopeNote: 'Table 2, revised', changeReason: 'manual revision'});
  const reEdited = value<Relation>(await saveRelation(seededEdit(1), 'req-relation-2'));
  assert.deepEqual(pick(reEdited, ['id', 'projectId', 'projectTitle', 'predicateKind', 'scopeNote', 'provenanceKind', 'revision', 'evidenceCount']),
    {id: 'rel-1', projectId, projectTitle: 'Literature Backend Test', predicateKind: 'supports', scopeNote: 'Table 2, revised', provenanceKind: 'human_original', revision: 2, evidenceCount: 0});
  assert.deepEqual((await revisionsOf('relation_assertion', 'rel-1')).map(revision => [revision.revision, revision.changeReason, (revision.snapshot as {scopeNote: string}).scopeNote]),
    [[2, 'manual revision', 'Table 2, revised']]);
  refused(await saveRelation(seededEdit(1), 'req-relation-stale'), {code: 'revision_conflict', message: '对象版本冲突；当前版本为 2', currentRevision: 2});
  assert.equal(await store.query(db => db.get('select count(*) as c from relation_assertion_evidence_links where relation_assertion_id = ?1', [saved.id]).then(row => Number(row?.c))), 1);

  // A definition claim and a note page are endpoints too; a relation without a project keeps no project.
  const unscoped = value<Relation>(await saveRelation(relation({
    projectId: null, subject: {kind: 'definition_claim', id: 'def-2'}, predicateKind: 'discusses', object: {kind: 'note_page', id: notePageId}, scopeNote: '  ', anchorId: null,
  }), 'req-relation-3'));
  assert.equal('projectId' in unscoped, false);
  assert.equal('projectTitle' in unscoped, false);
  assert.deepEqual(pick(unscoped.subject, ['kind', 'id', 'label']), {kind: 'definition_claim', id: 'def-2', label: 'Former statement.'});
  assert.deepEqual(pick(unscoped.object, ['kind', 'id', 'label']), {kind: 'note_page', id: notePageId, label: 'Reading Note'});
  assert.equal(unscoped.scopeNote, '');
  const unscopedSnapshot = (await revisionsOf('relation_assertion', unscoped.id))[0]?.snapshot;
  assert.equal(canonical(unscopedSnapshot), canonical({...relationSnapshot, id: unscoped.id, projectId: null, predicateKind: 'discusses', scopeNote: '',
    subject: {kind: 'definition_claim', id: 'def-2', label: 'Former statement.'}, object: {kind: 'note_page', id: notePageId, label: 'Reading Note'}}));
  assert.equal((await storedRows('relation_assertion', unscoped.id))[0]?.snapshot_json?.includes('"projectId":null'), true);
  const byProject = value<{id: string; revision: number}[]>(await call('list_runtime_relation_assertions', {projectId}));
  assert.deepEqual(byProject.map(item => [item.id, item.revision]).sort(), [[saved.id, 1], ['rel-1', 2]].sort());
  // The most recently written relation is listed first; the rest keep the seeded order.
  const every = value<{id: string}[]>(await call('list_runtime_relation_assertions', {projectId: null})).map(item => item.id);
  assert.equal(every[0], unscoped.id);
  assert.deepEqual(every.slice(1).sort(), ['rel-1', 'rel-2', saved.id].sort());
}

function pick<T>(record: T, keys: readonly string[]): Record<string, unknown> {
  const source = record as Record<string, unknown>;
  return Object.fromEntries(keys.map(key => [key, source[key]]));
}
