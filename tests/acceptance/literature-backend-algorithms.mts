/** Operations 36-38 of the literature backend acceptance: the concept
 * algorithms on a real Core store — a concept's evolution timeline over its
 * accepted paper assertions, classified by the package's analysis workflow and
 * stored under a run with the current revision watermarks; the
 * shared-foundations comparison of selected papers; the readback of a stored
 * run; and the original refusals. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {LITERATURE_CONCEPTS_CAPABILITY} from '../../backend/src/plugin-data-declaration.mts';
import {at, callOp, type Runtime} from './literature-backend-harness.mts';

type Reply = Awaited<ReturnType<typeof callOp>>;
interface EvolutionEvent {
  readonly ordinal: number; readonly conceptId: string; readonly conceptRevision: number; readonly conceptLabel: string; readonly paperId: string;
  readonly paperTitle: string; readonly issuedYear?: number; readonly assertionId: string; readonly assertionRevision: number;
  readonly paperFunction: string; readonly noveltyStatus: string; readonly eventKind: string; readonly explanation: string; readonly evidenceAnchorId?: string;
}
interface Similarity {
  readonly ordinal: number; readonly leftPaperId: string; readonly leftPaperTitle: string; readonly rightPaperId: string; readonly rightPaperTitle: string;
  readonly sharedConcepts: readonly {readonly conceptId: string; readonly conceptRevision: number; readonly label: string; readonly weight: number}[];
  readonly weightedJaccard: number; readonly sharedConceptCount: number; readonly leftFoundationCount: number; readonly rightFoundationCount: number;
}
interface Run {
  readonly id: string; readonly algorithmKind: string; readonly algorithmId: string; readonly algorithmVersion: number; readonly parametersHash: string;
  readonly conceptRevisionWatermark: number; readonly relationRevisionWatermark: number; readonly paperScopeHash: string; readonly status: string;
  readonly resultCount: number; readonly createdAt: string; readonly startedAt: string; readonly finishedAt: string;
  readonly evolutionEvents: readonly EvolutionEvent[]; readonly foundationSimilarities: readonly Similarity[];
}

/** The runs phase 1 stored, as its replies answered them; phase 2 reads them back after the cold reopen. */
export const algorithmRuns: {evolution?: Run; foundations?: Run} = {};

const value = <T>(reply: Reply): T => {
  if (!reply.ok) assert.fail(JSON.stringify(reply.error));
  return reply.value as T;
};
/** The refusal carries the given fields; Core adds `operation` and `outcome`. */
const refused = (reply: Reply, error: Readonly<Record<string, unknown>>) => {
  if (reply.ok) assert.fail(`expected a refusal, got ${JSON.stringify(reply.value)}`);
  for (const [key, expected] of Object.entries(error)) assert.deepEqual(reply.error[key], expected, key);
};
const sha = (value: string): string => createHash('sha256').update(value).digest('hex');

export async function checkConceptAlgorithms(runtime: Runtime): Promise<void> {
  const {context, litKey, store} = runtime;
  const op = (operation: string, payload: Readonly<Record<string, unknown>>, requestId?: string) =>
    callOp(context, litKey, LITERATURE_CONCEPTS_CAPABILITY, operation, payload, requestId);
  const rows = <T>(sql: string, parameters: readonly string[] = []) => store.query(db => db.all<T>(sql, parameters));
  const concept = (id: string, label: string) =>
    `insert into concepts(id,label,explanation,disambiguation,domain,tradition,period,provenance_kind,revision,created_at,updated_at) values('${id}','${label}','','','','','','human_original',1,'${at}','${at}')`;

  // Three concepts and two papers of their own. The papers' accepted assertions hang on
  // the chain an earlier AI run left behind: run, evidence bundle, candidate and its
  // first revision. The first concept is analyzed; the other two give the two papers
  // foundations to share.
  {
    const guard = await store.connection();
    try {
      const db = guard.raw;
      for (const sql of [concept('alg-concept-1', 'First Algorithm Concept'), concept('alg-concept-2', 'Second Algorithm Concept'), concept('alg-concept-3', 'Third Algorithm Concept')]) await db.run(sql);
      await db.run("insert into bibliographic_items(id,item_type,title,issued_year,created_at,updated_at) values('alg-paper-1','journalArticle','Algorithm Paper One',null,?1,?1),('alg-paper-2','journalArticle','Algorithm Paper Two',2020,?1,?1)", [at]);
      await db.run("insert into ai_runs(id,task_kind,status,provider_id,model_id,pipeline_version,prompt_version,output_schema_version,scope_hash,max_input_tokens,max_output_tokens,timeout_ms,created_at,updated_at) values('alg-ai-run','paper_concept_map','failed','fixture-generation','synthetic-model','v1','v1',1,?1,1000,1000,1000,?2,?2)", ['0'.repeat(64), at]);
      await db.run("insert into ai_evidence_bundles(id,run_id,scope_hash,retrieval_config_version,validation_status,created_at) values('alg-ai-bundle','alg-ai-run',?1,'v1','valid',?2)", ['0'.repeat(64), at]);
      await db.run("insert into ai_candidates(id,run_id,evidence_bundle_id,candidate_kind,schema_version,validation_status,original_payload_hash,created_at,updated_at) values('alg-ai-candidate','alg-ai-run','alg-ai-bundle','paper_concept_map_v1',1,'valid',?1,?2,?2)", ['a'.repeat(64), at]);
      await db.run("insert into ai_candidate_revisions(id,candidate_id,revision,payload_json,payload_hash,editor_kind,source_run_id,parent_revision,change_reason,created_at) values('alg-ai-revision','alg-ai-candidate',1,'{}',?1,'ai','alg-ai-run',null,'',?2)", ['b'.repeat(64), at]);
      await db.run("insert into paper_concept_assertions(id,paper_id,concept_id,term_usage_id,current_revision,created_at,updated_at) values('alg-assertion-1','alg-paper-2','alg-concept-1',null,1,?1,?1),('alg-assertion-2','alg-paper-1','alg-concept-1',null,1,?1,?1),('alg-assertion-3','alg-paper-2','alg-concept-1',null,2,?1,?1),('alg-assertion-4','alg-paper-1','alg-concept-2',null,1,?1,?1),('alg-assertion-5','alg-paper-2','alg-concept-2',null,1,?1,?1),('alg-assertion-6','alg-paper-1','alg-concept-3',null,1,?1,?1)", [at]);
      // (assertion, revision, function, novelty, explanation, local concept)
      const revisions: readonly (readonly [string, number, string, string, string, string])[] = [
        ['alg-assertion-1', 1, 'prerequisite', 'pre_existing', 'Used as a prerequisite.', 'local-1'],
        ['alg-assertion-2', 1, 'focal', 'introduced_by_paper', 'Introduced by the paper.', 'local-2'],
        ['alg-assertion-3', 1, 'prerequisite', 'unclear', 'An unclear role.', 'local-3'],
        // The third assertion's current revision replaced that unclear role.
        ['alg-assertion-3', 2, 'foundational', 'adapted_by_paper', 'Adapted by the paper.', 'local-4'],
        ['alg-assertion-4', 1, 'foundational', 'pre_existing', 'A shared foundation.', 'local-5'],
        ['alg-assertion-5', 1, 'foundational', 'introduced_by_paper', 'Introduced as a foundation.', 'local-6'],
        ['alg-assertion-6', 1, 'foundational', 'pre_existing', 'Only the first paper rests on it.', 'local-7'],
      ];
      for (const [index, [assertion, revision, paperFunction, noveltyStatus, explanation, local]] of revisions.entries()) {
        await db.run("insert into paper_concept_assertion_revisions(id,assertion_id,revision,paper_function,novelty_status,explanation_status,explanation,role_rationale,novelty_rationale,source_candidate_id,source_candidate_revision,source_local_concept_id,created_at) values(?1,?2,?3,?4,?5,'explained_in_paper',?6,'Accepted role','Accepted novelty','alg-ai-candidate',1,?7,?8)",
          [`alg-revision-${index + 1}`, assertion, revision, paperFunction, noveltyStatus, explanation, local, at]);
      }
    } finally {
      await guard.close();
    }
  }

  const head = {algorithmKind: 'concept_evolution', algorithmId: 'accepted-paper-concept-timeline', algorithmVersion: 1, status: 'succeeded', resultCount: 3};
  const conceptWatermark = await rows<{c: number | bigint}>('select max(revision) as c from concepts').then(found => Number(found[0]?.c));
  const relationWatermark = await rows<{c: number | bigint}>('select max(revision) as c from relation_assertions').then(found => Number(found[0]?.c));
  const parameters = '{"acceptedCurrentAssertionsOnly":true,"conceptId":"alg-concept-1","ordering":"issued_year_then_paper_id"}', scope = '["alg-paper-1","alg-paper-2"]';
  /** An expected timeline event of the first concept; only the dated paper carries its year. */
  const event = (ordinal: number, paperId: string, paperTitle: string, assertionId: string, assertionRevision: number, paperFunction: string, noveltyStatus: string, eventKind: string, explanation: string): EvolutionEvent =>
    ({ordinal, conceptId: 'alg-concept-1', conceptRevision: 1, conceptLabel: 'First Algorithm Concept', paperId, paperTitle, assertionId, assertionRevision, paperFunction, noveltyStatus, eventKind, explanation,
      ...(paperId === 'alg-paper-2' ? {issuedYear: 2020} : {})});

  // 36. analyze_runtime_concept_evolution
  const required = {code: 'plugin_operation_request_id_required', message: '写入操作需要请求标识。', outcome: 'notStarted'};
  refused(await op('analyze_runtime_concept_evolution', {conceptId: 'alg-concept-1'}), required);
  refused(await op('analyze_runtime_concept_evolution', {conceptId: 'alg-missing'}, 'req-algorithm-refused-1'), {code: 'not_found', message: '找不到研究对象或来源锚点', outcome: 'rolledBack'});
  refused(await op('analyze_runtime_concept_evolution', {conceptId: 'x'.repeat(161)}, 'req-algorithm-refused-2'), {code: 'invalid_input', message: '概念演化分析的 Concept ID 无效', outcome: 'rolledBack'});
  const evolution = value<Run>(await op('analyze_runtime_concept_evolution', {conceptId: ' alg-concept-1 '}, 'req-algorithm-evolution-1'));
  algorithmRuns.evolution = evolution;
  assert.match(evolution.id, /^[0-9a-f-]{36}$/u);
  assert.deepEqual({...evolution, id: 'run', createdAt: 'now', startedAt: 'now', finishedAt: 'now'}, {
    ...head, id: 'run', parametersHash: sha(parameters), conceptRevisionWatermark: conceptWatermark, relationRevisionWatermark: relationWatermark,
    paperScopeHash: sha(scope), createdAt: 'now', startedAt: 'now', finishedAt: 'now',
    // The dated paper comes first; the paper without a year follows. The third assertion
    // counts at its current revision only, and nothing names an anchor: no usage was captured.
    evolutionEvents: [
      event(0, 'alg-paper-2', 'Algorithm Paper Two', 'alg-assertion-1', 1, 'prerequisite', 'pre_existing', 'reused', 'Used as a prerequisite.'),
      event(1, 'alg-paper-2', 'Algorithm Paper Two', 'alg-assertion-3', 2, 'foundational', 'adapted_by_paper', 'adapted', 'Adapted by the paper.'),
      event(2, 'alg-paper-1', 'Algorithm Paper One', 'alg-assertion-2', 1, 'focal', 'introduced_by_paper', 'introduced', 'Introduced by the paper.'),
    ],
    foundationSimilarities: [],
  });
  assert.equal('issuedYear' in evolution.evolutionEvents[2]!, false, 'a paper without a year carries no issuedYear field');
  for (const event of evolution.evolutionEvents) assert.equal('evidenceAnchorId' in event, false);
  // The replay answers the stored run again and leaves the single run and its three results as they are.
  assert.deepEqual(value(await op('analyze_runtime_concept_evolution', {conceptId: ' alg-concept-1 '}, 'req-algorithm-evolution-1')), evolution);
  assert.deepEqual(await rows('select id, algorithm_kind, algorithm_id, algorithm_version, parameters_json, parameters_hash, paper_scope_json, paper_scope_hash, status, result_count, concept_revision_watermark, relation_revision_watermark, finished_at is not null as finished from concept_algorithm_runs'),
    [{id: evolution.id, algorithm_kind: 'concept_evolution', algorithm_id: 'accepted-paper-concept-timeline', algorithm_version: 1, parameters_json: parameters, parameters_hash: sha(parameters),
      paper_scope_json: scope, paper_scope_hash: sha(scope), status: 'succeeded', result_count: 3, concept_revision_watermark: conceptWatermark, relation_revision_watermark: relationWatermark, finished: 1}]);
  assert.deepEqual(await rows('select ordinal, assertion_id, assertion_revision, event_kind, issued_year, evidence_anchor_id from concept_evolution_results where run_id = ?1 order by ordinal', [evolution.id]),
    [{ordinal: 0, assertion_id: 'alg-assertion-1', assertion_revision: 1, event_kind: 'reused', issued_year: 2020, evidence_anchor_id: null},
      {ordinal: 1, assertion_id: 'alg-assertion-3', assertion_revision: 2, event_kind: 'adapted', issued_year: 2020, evidence_anchor_id: null},
      {ordinal: 2, assertion_id: 'alg-assertion-2', assertion_revision: 1, event_kind: 'introduced', issued_year: null, evidence_anchor_id: null}]);
  // 38. get_runtime_concept_algorithm_run
  assert.deepEqual(value(await op('get_runtime_concept_algorithm_run', {runId: ` ${evolution.id} `})), evolution);
  refused(await op('get_runtime_concept_algorithm_run', {runId: 'alg-missing'}), {code: 'not_found', message: '找不到研究对象或来源锚点', outcome: 'rolledBack'});
  refused(await op('get_runtime_concept_algorithm_run', {runId: ''}), {code: 'invalid_input', message: '算法运行 ID 无效', outcome: 'rolledBack'});

  // 37. analyze_runtime_shared_foundations
  const foundationsParameters = '{"acceptedCurrentAssertionsOnly":true,"paperCount":2,"weighting":"inverse_log_document_frequency"}';
  // One concept sits on both papers and the two others on one each: the shared weight against the union.
  const sharedWeight = 1 / (1 + Math.log(2));
  refused(await op('analyze_runtime_shared_foundations', {draft: {paperIds: ['alg-paper-1', 'alg-paper-2']}}), required);
  refused(await op('analyze_runtime_shared_foundations', {draft: {paperIds: ['alg-paper-1']}}, 'req-algorithm-refused-3'), {code: 'invalid_input', message: '共享理论基础分析必须选择 2 至 50 篇不同论文', outcome: 'rolledBack'});
  refused(await op('analyze_runtime_shared_foundations', {draft: {paperIds: ['alg-paper-1', 'alg-missing']}}, 'req-algorithm-refused-4'), {code: 'not_found', message: '找不到研究对象或来源锚点', outcome: 'rolledBack'});
  // A refusal leaves no run behind: an analysis is one transaction.
  assert.deepEqual(await rows('select id from concept_algorithm_runs'), [{id: evolution.id}]);
  const foundations = value<Run>(await op('analyze_runtime_shared_foundations', {draft: {paperIds: [' alg-paper-2 ', 'alg-paper-1', 'alg-paper-1 ']}}, 'req-algorithm-foundations-1'));
  algorithmRuns.foundations = foundations;
  assert.deepEqual({...foundations, id: 'run', createdAt: 'now', startedAt: 'now', finishedAt: 'now'}, {
    id: 'run', algorithmKind: 'shared_foundations', algorithmId: 'foundational-concept-weighted-jaccard', algorithmVersion: 1, parametersHash: sha(foundationsParameters),
    conceptRevisionWatermark: conceptWatermark, relationRevisionWatermark: relationWatermark, paperScopeHash: sha(scope), status: 'succeeded', resultCount: 1,
    createdAt: 'now', startedAt: 'now', finishedAt: 'now', evolutionEvents: [],
    foundationSimilarities: [{ordinal: 0, leftPaperId: 'alg-paper-1', leftPaperTitle: 'Algorithm Paper One', rightPaperId: 'alg-paper-2', rightPaperTitle: 'Algorithm Paper Two',
      sharedConcepts: [{conceptId: 'alg-concept-2', conceptRevision: 1, label: 'Second Algorithm Concept', weight: sharedWeight}],
      weightedJaccard: sharedWeight / (2 + sharedWeight), sharedConceptCount: 1, leftFoundationCount: 2, rightFoundationCount: 2}],
  });
  const stored = await rows<{ordinal: number; left_paper_id: string; right_paper_id: string; shared_concepts_json: string; weighted_jaccard: number; shared_concept_count: number; left_foundation_count: number; right_foundation_count: number}>(
    'select ordinal, left_paper_id, right_paper_id, shared_concepts_json, weighted_jaccard, shared_concept_count, left_foundation_count, right_foundation_count from paper_foundation_similarity_results where run_id = ?1', [foundations.id]);
  assert.equal(stored.length, 1);
  assert.deepEqual({...stored[0], shared_concepts_json: '', weighted_jaccard: 0}, {ordinal: 0, left_paper_id: 'alg-paper-1', right_paper_id: 'alg-paper-2', shared_concepts_json: '',
    weighted_jaccard: 0, shared_concept_count: 1, left_foundation_count: 2, right_foundation_count: 2});
  // The shared concepts keep the original contract encoding: field order, integer revision, float weight.
  assert.ok(stored[0]!.shared_concepts_json.startsWith('[{"conceptId":"alg-concept-2","conceptRevision":1,"label":"Second Algorithm Concept","weight":'), stored[0]!.shared_concepts_json);
  assert.equal(Math.abs(((JSON.parse(stored[0]!.shared_concepts_json) as {weight: number}[])[0]!.weight as number) - sharedWeight) < 1e-15, true);
  assert.ok(Math.abs(stored[0]!.weighted_jaccard - sharedWeight / (2 + sharedWeight)) < 1e-15);
  assert.deepEqual(value(await op('get_runtime_concept_algorithm_run', {runId: foundations.id})), foundations);
}
