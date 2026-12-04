/** Operations 34-35 of the literature backend acceptance: concept identity on
 * a real Core store — the merge preview, a merge with its event, mappings and
 * relation impacts (including the retirement of the merged concept's semantic
 * records through Core's `core.ai` participant), a split that takes a source
 * back out, the event list, and the original refusals. */
import assert from 'node:assert/strict';
import {LITERATURE_CONCEPTS_CAPABILITY} from '../../backend/src/plugin-data-declaration.mts';
import {at, callOp, itemLeftId, projectId, type Runtime} from './literature-backend-harness.mts';

type Reply = Awaited<ReturnType<typeof callOp>>;
interface Summary {readonly id: string; readonly label: string; readonly revision: number; readonly termCount: number; readonly definitionCount: number; readonly sourceCount: number}
interface IdentityEvent {
  readonly id: string; readonly operation: string; readonly survivor: Summary; readonly sources: readonly Summary[]; readonly affectedRelationIds: readonly string[];
  readonly activeSourceIds: readonly string[]; readonly rationale: string; readonly createdAt: string;
}
interface Impact {readonly survivor: Summary; readonly sources: readonly Summary[]; readonly affectedRelationIds: readonly string[]}

const survivor: Summary = {id: 'id-surv', label: 'Identity Survivor', revision: 2, termCount: 1, definitionCount: 0, sourceCount: 0};
const first: Summary = {id: 'id-src-1', label: 'Identity Source One', revision: 1, termCount: 1, definitionCount: 1, sourceCount: 0};
const second: Summary = {id: 'id-src-2', label: 'Identity Source Two', revision: 1, termCount: 1, definitionCount: 0, sourceCount: 0};
const value = <T>(reply: Reply): T => {
  if (!reply.ok) assert.fail(JSON.stringify(reply.error));
  return reply.value as T;
};
/** The refusal carries the given fields; Core adds `operation` and `outcome`. */
const refused = (reply: Reply, error: Readonly<Record<string, unknown>>) => {
  if (reply.ok) assert.fail(`expected a refusal, got ${JSON.stringify(reply.value)}`);
  for (const [key, expected] of Object.entries(error)) assert.deepEqual(reply.error[key], expected, key);
};

export async function checkConceptIdentity(runtime: Runtime): Promise<void> {
  const {context, litKey, store} = runtime;
  const read = (request: Readonly<Record<string, unknown>>) => callOp(context, litKey, LITERATURE_CONCEPTS_CAPABILITY, 'read_runtime_concept_identity', {request});
  const apply = (request: Readonly<Record<string, unknown>>, requestId: string) => callOp(context, litKey, LITERATURE_CONCEPTS_CAPABILITY, 'apply_runtime_concept_identity', {request}, requestId);
  const knowledge = (operation: string, payload: Readonly<Record<string, unknown>>) => callOp(context, litKey, LITERATURE_CONCEPTS_CAPABILITY, operation, payload);
  const rows = <T>(sql: string, parameters: readonly string[] = []) => store.query(db => db.all<T>(sql, parameters));
  const concept = (id: string, label: string, explanation: string, revision: number) =>
    `insert into concepts(id,label,explanation,disambiguation,domain,tradition,period,provenance_kind,revision,created_at,updated_at) values('${id}','${label}','${explanation}','','','','','human_original',${revision},'${at}','${at}')`;

  // Three concepts of their own: none is mapped yet. The first source carries a definition, a
  // relation and a queued semantic record; a relation that only names the survivor stays apart.
  {
    const guard = await store.connection();
    try {
      const db = guard.raw;
      for (const sql of [concept('id-surv', 'Identity Survivor', 'The concept that survives', 2), concept('id-src-1', 'Identity Source One', 'First source', 1), concept('id-src-2', 'Identity Source Two', 'Second source', 1)]) await db.run(sql);
      await db.run("insert into terms(id,text,normalized_text,language,provenance_kind,revision,created_at,updated_at) values('id-term-s','Survivor Term','survivor term','en','human_original',1,?1,?1),('id-term-1','Source One Term','source one term','en','human_original',1,?1,?1),('id-term-2','Source Two Term','source two term','en','human_original',1,?1,?1)", [at]);
      await db.run("insert into concept_terms(concept_id,term_id,relation_kind,created_at) values('id-surv','id-term-s','preferred',?1),('id-src-1','id-term-1','preferred',?1),('id-src-2','id-term-2','preferred',?1)", [at]);
      await db.run("insert into definition_claims(id,concept_id,statement,scope_note,provenance_kind,epistemic_role,revision,created_at,updated_at) values('id-def-1','id-src-1','A source definition.','','human_original','definition',1,?1,?1)", [at]);
      await db.run("insert into relation_assertions(id,project_id,subject_kind,subject_id,subject_label_snapshot,predicate_kind,object_kind,object_id,object_label_snapshot,scope_note,provenance_kind,epistemic_role,revision,created_at,updated_at) values('id-rel-1',?1,'concept','id-src-1','Identity Source One','supports','paper',?2,'Left Paper','','human_original','assertion',1,?3,?3),('id-rel-2',null,'concept','id-src-2','Identity Source Two','contrasts_with','paper',?2,'Left Paper','','human_original','assertion',1,?3,?3),('id-rel-3',null,'paper',?2,'Left Paper','discusses','concept','id-surv','Identity Survivor','','human_original','assertion',1,?3,?3)", [projectId, itemLeftId, at]);
      // A queued semantic record and job for the first source, as an earlier indexing left them.
      await db.run("insert into embedding_spaces (id, provider_id, region, model_id, model_revision, dimension, scalar_type, distance_metric, normalization, document_input_role, query_input_role, instruction_set_version, created_at) values ('id-space', 'qwen-embedding', '', 'model', 'model', 1024, 'float32', 'cosine', 'l2', 'document', 'query', 'v1', ?1)", [at]);
      await db.run("insert into embedding_index_generations (id, namespace, embedding_space_id, backend_kind, generation, status, relative_database_path, lance_table, index_kind, config_json, created_at, activated_at) values ('id-gen', 'accepted_concepts', 'id-space', 'lancedb', 1, 'active', 'id-space/generation-000001', 'accepted_concepts', 'exact', '{}', ?1, ?1)", [at]);
      await db.run("insert into semantic_representations (id, subject_kind, subject_id, subject_revision, representation_kind, namespace, language, render_version, rendered_text, input_sha256, created_at) values ('id-rep-1', 'concept', 'id-src-1', 1, 'concept_identity', 'accepted_concepts', 'en', 'concept-identity-v1', 'text of the first source', ?1, ?2)", ['b'.repeat(64), at]);
      await db.run("insert into embedding_records (id, representation_id, embedding_space_id, index_generation_id, lance_table, lance_row_id, vector_encoding, status, created_at, updated_at) values ('id-rec-1', 'id-rep-1', 'id-space', 'id-gen', 'accepted_concepts', 'row-src-1', 'float32', 'queued', ?1, ?1)", [at]);
      await db.run("insert into embedding_outbox_jobs (id, embedding_record_id, attempt, status, idempotency_key, created_at) values ('id-job-1', 'id-rec-1', 1, 'queued', 'embedding:id-rec-1:1', ?1)", [at]);
    } finally {
      await guard.close();
    }
  }

  const mergeDraft = (overrides: Readonly<Record<string, unknown>> = {}) => ({
    survivorId: 'id-surv', survivorExpectedRevision: 2, sources: [{id: 'id-src-1', expectedRevision: 1}, {id: 'id-src-2', expectedRevision: 1}], rationale: '  first merge  ', ...overrides,
  });

  // 34. read_runtime_concept_identity (preview and list)
  const previewed = value<{kind: string; impact: Impact}>(await read({kind: 'preview', draft: mergeDraft()}));
  assert.deepEqual(previewed, {kind: 'impact', impact: {survivor, sources: [first, second], affectedRelationIds: ['id-rel-1', 'id-rel-2']}});
  const before = await rows<{id: string}>('select id from concept_identity_events');
  assert.equal(before.length, 1, 'a preview writes nothing');
  refused(await read({kind: 'preview', draft: mergeDraft({survivorExpectedRevision: 1})}), {code: 'revision_conflict', message: '对象版本冲突；当前版本为 2', currentRevision: 2, outcome: 'rolledBack'});
  refused(await read({kind: 'preview', draft: mergeDraft({sources: [{id: 'id-src-1', expectedRevision: 7}, {id: 'id-src-2', expectedRevision: 1}]})}), {code: 'revision_conflict', message: '对象版本冲突；当前版本为 1', currentRevision: 1});
  refused(await read({kind: 'preview', draft: mergeDraft({survivorId: 'id-missing'})}), {code: 'not_found', message: '找不到研究对象或来源锚点'});
  refused(await read({kind: 'preview', draft: mergeDraft({sources: [{id: 'id-surv', expectedRevision: 2}, {id: 'id-src-2', expectedRevision: 1}]})}), {code: 'invalid_input', message: '概念合并目标重复或包含保留节点'});
  refused(await read({kind: 'preview', draft: mergeDraft({sources: []})}), {code: 'invalid_input', message: '概念合并参数无效'});
  refused(await read({kind: 'merge', draft: mergeDraft()}), {code: 'invalid_input', message: '概念身份请求无效'});
  refused(await apply({kind: 'list'}, 'req-identity-list'), {code: 'invalid_input', message: '概念身份请求无效'});
  // The event the reading group seeded is listed with its own active source.
  const seeded = await rows<{id: string}>('select id from concept_identity_events');
  const initial = value<{kind: string; events: IdentityEvent[]}>(await read({kind: 'list'}));
  assert.equal(initial.kind, 'events');
  assert.deepEqual(initial.events.map(event => [event.id, event.operation, event.activeSourceIds, event.survivor.id, event.sources.map(source => source.id)]),
    [['identity-1', 'merge', ['concept-source'], 'bbbbbbbb-0000-4000-8000-bbbbbbbbbbbb', ['concept-source']]]);
  assert.equal(seeded.length, 1);

  // 35. apply_runtime_concept_identity (merge)
  const required = {code: 'plugin_operation_request_id_required', message: '写入操作需要请求标识。', outcome: 'notStarted'};
  refused(await knowledge('apply_runtime_concept_identity', {request: {kind: 'merge', draft: mergeDraft()}}), required);
  const merged = value<{kind: string; event: IdentityEvent}>(await apply({kind: 'merge', draft: mergeDraft()}, 'req-identity-merge-1'));
  const mergeEvent = merged.event;
  assert.equal(merged.kind, 'event');
  assert.match(mergeEvent.id, /^[0-9a-f-]{36}$/u);
  assert.deepEqual({...mergeEvent, id: 'event', createdAt: 'now'}, {
    id: 'event', operation: 'merge', survivor, sources: [first, second], affectedRelationIds: ['id-rel-1', 'id-rel-2'],
    activeSourceIds: ['id-src-1', 'id-src-2'], rationale: 'first merge', createdAt: 'now',
  });
  // The replay answers the committed event and writes nothing else.
  assert.deepEqual(value<{kind: string; event: IdentityEvent}>(await apply({kind: 'merge', draft: mergeDraft()}, 'req-identity-merge-1')), merged);
  assert.equal((await rows<{id: string}>('select id from concept_identity_events')).length, 2);
  const stored = await rows<{operation: string; survivor_concept_id: string; source_concept_ids_json: string; snapshot_json: string; rationale: string}>(
    'select operation, survivor_concept_id, source_concept_ids_json, snapshot_json, rationale from concept_identity_events where id = ?1', [mergeEvent.id]);
  assert.equal(stored.length, 1);
  // The stored snapshot is the original contract encoding of the preview's impact.
  assert.deepEqual({...stored[0], snapshot_json: ''}, {operation: 'merge', survivor_concept_id: 'id-surv', source_concept_ids_json: '["id-src-1","id-src-2"]', snapshot_json: '', rationale: 'first merge'});
  assert.equal(stored[0]?.snapshot_json, JSON.stringify({survivor, sources: [first, second], affectedRelationIds: ['id-rel-1', 'id-rel-2']}));
  assert.deepEqual(await rows<{source_concept_id: string; canonical_concept_id: string}>('select source_concept_id, canonical_concept_id from concept_identity_mappings where merge_event_id = ?1 order by source_concept_id', [mergeEvent.id]),
    [{source_concept_id: 'id-src-1', canonical_concept_id: 'id-surv'}, {source_concept_id: 'id-src-2', canonical_concept_id: 'id-surv'}]);
  assert.deepEqual(await rows('select relation_assertion_id, endpoint_role, original_concept_id, resolved_concept_id from concept_identity_relation_impacts where event_id = ?1 order by relation_assertion_id', [mergeEvent.id]),
    [{relation_assertion_id: 'id-rel-1', endpoint_role: 'subject', original_concept_id: 'id-src-1', resolved_concept_id: 'id-surv'},
      {relation_assertion_id: 'id-rel-2', endpoint_role: 'subject', original_concept_id: 'id-src-2', resolved_concept_id: 'id-surv'}]);
  // The merged concept's queued job is canceled and its record tombstoned by Core, in the same transaction.
  assert.deepEqual(await rows('select id, status, error_code, lease_owner from embedding_outbox_jobs where id = ?1', ['id-job-1']), [{id: 'id-job-1', status: 'canceled', error_code: 'concept_merged', lease_owner: null}]);
  assert.deepEqual(await rows('select id, status, error_code from embedding_records where id = ?1', ['id-rec-1']), [{id: 'id-rec-1', status: 'tombstoned', error_code: 'concept_merged'}]);
  // The survivor advanced one revision, recorded it, and is indexed again at that revision.
  assert.deepEqual(await rows('select id, revision from concepts where id in (\'id-surv\', \'id-src-1\', \'id-src-2\') order by id'),
    [{id: 'id-src-1', revision: 1}, {id: 'id-src-2', revision: 1}, {id: 'id-surv', revision: 3}]);
  assert.deepEqual(await rows('select object_kind, object_id, revision, editor_kind, change_reason from research_object_revisions where object_kind = \'concept\' and object_id = ?1', ['id-surv']),
    [{object_kind: 'concept', object_id: 'id-surv', revision: 3, editor_kind: 'human', change_reason: 'concept_merge'}]);
  assert.deepEqual(await rows('select subject_id, subject_revision from semantic_representations where subject_kind = \'concept\' and subject_id in (\'id-surv\', \'id-src-1\') order by subject_id, subject_revision'),
    [{subject_id: 'id-src-1', subject_revision: 1}, {subject_id: 'id-surv', subject_revision: 3}]);
  // The survivor lists the definitions of every concept merged into it, under either request; a merged
  // source is refused as a target.
  for (const conceptId of ['id-surv', 'id-src-1', 'id-src-2']) {
    assert.deepEqual(value<{id: string; conceptId: string}[]>(await knowledge('list_runtime_definition_claims', {conceptId})).map(claim => [claim.id, claim.conceptId]), [['id-def-1', 'id-src-1']]);
  }
  refused(await read({kind: 'preview', draft: mergeDraft()}), {code: 'revision_conflict', message: '对象版本冲突；当前版本为 3', currentRevision: 3});
  refused(await read({kind: 'preview', draft: mergeDraft({survivorExpectedRevision: 3})}), {code: 'invalid_input', message: '概念已参与其他活动映射，请先拆回再合并'});
  // The survivor is found through the term of the concept merged into it.
  assert.deepEqual(value(await knowledge('search_runtime_relation_nodes', {query: 'Source One Term'})),
    [{kind: 'concept', id: 'id-surv', label: 'Identity Survivor', detail: ''}]);
  assert.equal((await rows('select id from concept_identity_events')).length, 2);

  // A split takes the first source back out of the merge event.
  const splitDraft = (overrides: Readonly<Record<string, unknown>> = {}) => ({mergeEventId: mergeEvent.id, sourceConceptIds: ['id-src-1'], rationale: '  undo first  ', ...overrides});
  refused(await apply({kind: 'split', draft: splitDraft({sourceConceptIds: ['id-surv']})}, 'req-identity-split-refused-1'), {code: 'invalid_input', message: '只能拆回仍属于该合并事件的旧概念 ID'});
  refused(await apply({kind: 'split', draft: splitDraft({sourceConceptIds: []})}, 'req-identity-split-refused-2'), {code: 'invalid_input', message: '概念拆回参数无效'});
  refused(await apply({kind: 'split', draft: splitDraft({mergeEventId: '00000000-0000-4000-8000-000000000099'})}, 'req-identity-split-refused-3'), {code: 'not_found', message: '找不到研究对象或来源锚点'});
  refused(await apply({kind: 'merge', draft: mergeDraft({rationale: '长'.repeat(2001)})}, 'req-identity-merge-refused'), {code: 'invalid_input', message: '概念合并说明过长'});
  const split = value<{kind: string; event: IdentityEvent}>(await apply({kind: 'split', draft: splitDraft()}, 'req-identity-split-1'));
  assert.equal(split.kind, 'event');
  const splitEvent = split.event;
  assert.deepEqual({...splitEvent, id: 'event', createdAt: 'now'}, {
    id: 'event', operation: 'split', survivor, sources: [first], affectedRelationIds: ['id-rel-1'], activeSourceIds: [], rationale: 'undo first', createdAt: 'now',
  });
  // The first source is no longer mapped; the second and the reading group's source still are.
  assert.deepEqual(await rows('select source_concept_id from concept_identity_mappings order by source_concept_id'),
    [{source_concept_id: 'concept-source'}, {source_concept_id: 'id-src-2'}]);
  // A split resolves the relation endpoint back to the source concept.
  assert.deepEqual(await rows('select relation_assertion_id, endpoint_role, original_concept_id, resolved_concept_id from concept_identity_relation_impacts where event_id = ?1', [splitEvent.id]),
    [{relation_assertion_id: 'id-rel-1', endpoint_role: 'subject', original_concept_id: 'id-surv', resolved_concept_id: 'id-src-1'}]);
  assert.deepEqual(await rows('select id, revision from concepts where id in (\'id-surv\', \'id-src-1\') order by id'), [{id: 'id-src-1', revision: 2}, {id: 'id-surv', revision: 4}]);
  assert.deepEqual(await rows('select object_id, revision, change_reason from research_object_revisions where object_kind = \'concept\' and object_id in (\'id-surv\', \'id-src-1\') and revision > 1 order by object_id, revision'),
    [{object_id: 'id-src-1', revision: 2, change_reason: 'concept_split'}, {object_id: 'id-surv', revision: 3, change_reason: 'concept_merge'}, {object_id: 'id-surv', revision: 4, change_reason: 'concept_split'}]);
  assert.deepEqual(value(await knowledge('list_runtime_definition_claims', {conceptId: 'id-src-2'})), []);
  assert.deepEqual(value(await knowledge('list_runtime_definition_claims', {conceptId: 'id-surv'})), []);
  assert.deepEqual(value<{id: string}[]>(await knowledge('list_runtime_definition_claims', {conceptId: 'id-src-1'})).map(claim => claim.id), ['id-def-1']);
  // Split back out, the source is a node of its own again.
  assert.deepEqual(value(await knowledge('search_runtime_relation_nodes', {query: 'Source One Term'})),
    [{kind: 'concept', id: 'id-src-1', label: 'Identity Source One', detail: ''}]);
  // The relation rows themselves are unchanged; the impacts record how their endpoints resolve.
  assert.deepEqual(await rows('select id, subject_id from relation_assertions where id in (\'id-rel-1\', \'id-rel-2\', \'id-rel-3\') order by id'),
    [{id: 'id-rel-1', subject_id: 'id-src-1'}, {id: 'id-rel-2', subject_id: 'id-src-2'}, {id: 'id-rel-3', subject_id: itemLeftId}]);
  const listed = value<{kind: string; events: IdentityEvent[]}>(await read({kind: 'list'}));
  assert.equal(listed.kind, 'events');
  // Newest first: the split no longer names the first source in the merge event's active sources.
  assert.deepEqual(listed.events.map(event => [event.id === splitEvent.id, event.id === mergeEvent.id, event.operation, event.activeSourceIds]),
    [[true, false, 'split', []], [false, true, 'merge', ['id-src-2']], [false, false, 'merge', ['concept-source']]]);
}
