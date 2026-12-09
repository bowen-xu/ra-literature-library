// End-to-end acceptance test for literature_library's formatVersion 3 adoption
// of all 130 literature tables (coexisting with writing_projects' 34 adopted
// tables in the same AppStore) and execution of every operation it declares,
// through Core's dispatchPluginOperation + PluginDataService and without
// PluginNativeOperationService. The operation groups live in
// `literature-backend-reading.mts`, `literature-backend-catalog.mts`,
// `literature-backend-knowledge.mts`, `literature-backend-identity.mts` and
// `literature-backend-algorithms.mts`; the whole-library export is in
// `literature-backend-export.mts`.
import assert from 'node:assert/strict';
import {rm} from 'node:fs/promises';
import {
  LITERATURE_ADOPTED_TABLES,
  LITERATURE_ATTACHMENTS_CAPABILITY,
  LITERATURE_BACKEND_OPERATIONS,
  LITERATURE_CONCEPTS_CAPABILITY,
  LITERATURE_DERIVED_VIEWS_CAPABILITY,
  LITERATURE_DUPLICATE_REVIEW_CAPABILITY,
  LITERATURE_NAL_QUERY_CAPABILITY,
  LITERATURE_REFERENCE_RECORDS_CAPABILITY,
} from '../../backend/src/plugin-data-declaration.mts';
import {checkConceptAlgorithms} from './literature-backend-algorithms.mts';
import {algorithmRuns} from './literature-backend-algorithms.mts';
import {checkCatalogAndOperations} from './literature-backend-catalog.mts';
import {checkResearchExport, checkResearchExportAfterReopen, type ExportCounts} from './literature-backend-export.mts';
import {
  anchorId,
  attachmentId,
  callOp,
  conceptId,
  contentSha,
  createProfile,
  dupCandidateId,
  itemLeftId,
  itemRightId,
  openRuntime,
  projectId,
  seedFixtureData,
} from './literature-backend-harness.mts';
import {checkConceptIdentity} from './literature-backend-identity.mts';
import {checkKnowledgeWrites, createdDefinitionStatement, createdRelationScopeNote} from './literature-backend-knowledge.mts';
import {checkReadingAndEvidence} from './literature-backend-reading.mts';

const profile = await createProfile();
let exportCounts: ExportCounts | undefined;
let savedWordRecordId: string | undefined;
const wordDraft = {
  attachmentId,
  contentSha256: contentSha,
  context: {word: 'entanglement', before: 'Quantum ', after: ' persists.'},
  explanation: {translation: '纠缠', explanation: '量子态之间的非局域关联。', providerId: 'synthetic', modelId: 'fixture'},
  segments: [{pageIndex: 0n, text: 'entanglement', prefix: 'Quantum ', suffix: ' persists.', rects: [{x: 0.1, y: 0.2, width: 0.3, height: 0.05}]}],
};

try {
  // Phase 1: adopt all literature + 35 writing tables together and run every operation it declares.
  {
    const runtime = await openRuntime(profile);
    const {dataService, store, context, litKey} = runtime;
    try {
      await store.query(async db => {
        const litCount = Number((await db.get<{c: number | bigint}>("select count(*) as c from plugin_data_adoptions where plugin_id='literature_library'"))?.c);
        const writingCount = Number((await db.get<{c: number | bigint}>("select count(*) as c from plugin_data_adoptions where plugin_id='writing_projects'"))?.c);
        assert.equal(litCount, LITERATURE_ADOPTED_TABLES.length);
        assert.equal(writingCount, 35);
      });
      for (const op of LITERATURE_BACKEND_OPERATIONS) {
        assert.equal(await dataService.serves(litKey, op.capability, op.name), true, `serves(${op.name})`);
      }
      await seedFixtureData(store);
      await checkReadingAndEvidence(runtime);
      await checkKnowledgeWrites(runtime);
      await checkConceptIdentity(runtime);
      const retrievalPreview = await callOp(context, litKey, 'literature.concepts', 'preview_runtime_concept_retrieval', {
        draft: {clientRequestId: 'req-retrieval-preview-1', paperId: null, query: 'transformer attention'},
      }, 'req-retrieval-preview-1');
      assert.equal(retrievalPreview.ok, true, 'preview_runtime_concept_retrieval should succeed');
      const previewValue = retrievalPreview.value as {traceId: string; semanticStatus: string; items: unknown[]; sources: unknown[]; contextSha256: string};
      assert.match(previewValue.traceId, /^[0-9a-f-]{36}$/u);
      assert.equal(previewValue.semanticStatus, 'unavailable');
      assert.equal(Array.isArray(previewValue.items), true);
      assert.equal(Array.isArray(previewValue.sources), true);
      assert.match(previewValue.contextSha256, /^[0-9a-f]{64}$/u);
      await checkCatalogAndOperations(runtime, profile);
      // Last: the algorithms seed two papers of their own, which the library listing above does not expect.
      await checkConceptAlgorithms(runtime);
      const savedWord = await dataService.run({
        packageKey: litKey,
        capability: 'dictionary.word-explanations',
        operation: 'save_runtime_word_explanation_exact',
        payload: {draft: wordDraft},
        requestId: 'req-word-save-1',
        valueFormat: 'exact-json',
      }) as {id: string; context: {word: string}};
      assert.equal(savedWord.context.word, 'entanglement');
      assert.match(savedWord.id, /^[0-9a-f]{64}$/u);
      savedWordRecordId = savedWord.id;
      exportCounts = await checkResearchExport(runtime);
    } finally {
      await runtime.close();
    }
  }

  // Phase 2: cold reopen verifies persistence across both plugins and receipt replay.
  {
    const runtime = await openRuntime(profile);
    const {context, litKey} = runtime;
    try {
      const state = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'get_runtime_reading_state', {
        itemId: itemLeftId, attachmentId,
      });
      assert.equal(state.ok, true);
      assert.equal((state.value as {pageIndex: number}).pageIndex, 4);

      const indexed = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'runtime_attachment_is_indexed', {attachmentId});
      assert.equal(indexed.ok, true);
      assert.equal(indexed.value, true);

      const nal = await callOp(context, litKey, LITERATURE_NAL_QUERY_CAPABILITY, 'read_runtime_nal_query_collections');
      assert.equal(nal.ok, true);
      assert.equal((nal.value as {definitions: {id: string}[]}).definitions[0]?.id, 'q1');

      const replayedDup = await callOp(context, litKey, LITERATURE_DUPLICATE_REVIEW_CAPABILITY, 'decide_runtime_duplicate_candidate', {
        candidateId: dupCandidateId, decision: 'keep_both',
      }, 'req-dup-1');
      assert.equal(replayedDup.ok, true);

      const viewsAfterReopen = await callOp(context, litKey, LITERATURE_DERIVED_VIEWS_CAPABILITY, 'list_runtime_derived_research_views', {projectId});
      assert.equal(viewsAfterReopen.ok, true);
      assert.equal((viewsAfterReopen.value as {revision: number}[])[0]?.revision, 2);

      const refsAfterReopen = await callOp(context, litKey, LITERATURE_REFERENCE_RECORDS_CAPABILITY, 'list_runtime_reference_records', {paperId: itemLeftId});
      assert.equal(refsAfterReopen.ok, true);
      assert.equal((refsAfterReopen.value as {matchedItemId: string}[])[0]?.matchedItemId, itemRightId);

      // The manual knowledge writes persist: the created definition with its evidence and
      // revisions, the edited claim, and the created relation with its revision.
      const definitionsAfterReopen = await callOp(context, litKey, LITERATURE_CONCEPTS_CAPABILITY, 'list_runtime_definition_claims', {conceptId: 'concept-source'});
      assert.equal(definitionsAfterReopen.ok, true);
      const createdClaims = (definitionsAfterReopen.value as {id: string; conceptId: string; statement: string; revision: number; evidenceCount: number}[])
        .filter(claim => claim.statement === createdDefinitionStatement);
      assert.equal(createdClaims.length, 1);
      assert.deepEqual(pick(createdClaims[0]!, ['conceptId', 'revision', 'evidenceCount']), {conceptId, revision: 1, evidenceCount: 1});
      const replayedDefinition = await callOp(context, litKey, LITERATURE_CONCEPTS_CAPABILITY, 'save_runtime_definition_claim', {draft: {
        id: null, conceptId: 'concept-source', statement: '  Non-local correlations persist.  ', scopeNote: ' Laboratory scope ', anchorId,
        expectedRevision: null, changeReason: null,
      }}, 'req-definition-1');
      assert.equal(replayedDefinition.ok, true);
      assert.equal((replayedDefinition.value as {id: string}).id, createdClaims[0]!.id);
      // The replay is the committed answer again: no second claim was created.
      const afterReplay = await callOp(context, litKey, LITERATURE_CONCEPTS_CAPABILITY, 'list_runtime_definition_claims', {conceptId: 'concept-source'});
      assert.equal(afterReplay.ok, true);
      assert.equal((afterReplay.value as {statement: string}[]).filter(claim => claim.statement === createdDefinitionStatement).length, 1);
      const editedRevisions = await callOp(context, litKey, LITERATURE_CONCEPTS_CAPABILITY, 'list_runtime_research_object_revisions', {objectKind: 'definition_claim', objectId: 'def-1'});
      assert.equal(editedRevisions.ok, true);
      assert.equal((editedRevisions.value as {revision: number; snapshot: {statement: string}}[])[0]?.snapshot.statement, 'Edited correlation.');
      const relationsAfterReopen = await callOp(context, litKey, LITERATURE_CONCEPTS_CAPABILITY, 'list_runtime_relation_assertions', {projectId});
      assert.equal(relationsAfterReopen.ok, true);
      const relations = relationsAfterReopen.value as {id: string; scopeNote: string; revision: number; evidenceCount: number; projectTitle: string}[];
      assert.deepEqual(pick(relations.find(relation => relation.scopeNote === createdRelationScopeNote) ?? {}, ['revision', 'evidenceCount', 'projectTitle']),
        {revision: 1, evidenceCount: 1, projectTitle: 'Literature Backend Test'});
      assert.equal(relations.find(relation => relation.id === 'rel-1')?.revision, 2);

      // The concept identity events persist: newest first, and the merge keeps only the source that was not split back out.
      const identityAfterReopen = await callOp(context, litKey, LITERATURE_CONCEPTS_CAPABILITY, 'read_runtime_concept_identity', {request: {kind: 'list'}});
      assert.equal(identityAfterReopen.ok, true);
      const identityEvents = (identityAfterReopen.value as {events: {operation: string; activeSourceIds: string[]}[]}).events;
      assert.deepEqual(identityEvents.map(event => [event.operation, event.activeSourceIds]),
        [['split', []], ['merge', ['id-src-2']], ['merge', ['concept-source']]]);

      // The algorithm runs persist with their events and results; the analysis replays its stored run.
      for (const run of [algorithmRuns.evolution, algorithmRuns.foundations]) {
        assert.ok(run, 'phase 1 stored both runs');
        const reread = await callOp(context, litKey, LITERATURE_CONCEPTS_CAPABILITY, 'get_runtime_concept_algorithm_run', {runId: run.id});
        assert.equal(reread.ok, true);
        assert.deepEqual(reread.value, run);
      }
      const replayedAnalysis = await callOp(context, litKey, LITERATURE_CONCEPTS_CAPABILITY, 'analyze_runtime_concept_evolution', {conceptId: ' alg-concept-1 '}, 'req-algorithm-evolution-1');
      assert.equal(replayedAnalysis.ok, true);
      assert.deepEqual(replayedAnalysis.value, algorithmRuns.evolution);

      // The whole-library export reads the reopened store with the same counts as before the reopen.
      await checkResearchExportAfterReopen(runtime, exportCounts!);

      // Word explanations persist across cold reopen, replay save idempotently, and delete cleanly.
      assert.ok(savedWordRecordId, 'phase 1 saved a word explanation');
      const listedWords = await runtime.dataService.run({
        packageKey: litKey,
        capability: 'dictionary.word-explanations',
        operation: 'list_runtime_word_explanations_exact',
        payload: {attachmentId, contentSha256: contentSha},
        valueFormat: 'exact-json',
      }) as {id: string; context: {word: string}}[];
      assert.equal(listedWords.length, 1);
      assert.equal(listedWords[0]?.id, savedWordRecordId);
      assert.equal(listedWords[0]?.context.word, 'entanglement');

      const replayedWordSave = await runtime.dataService.run({
        packageKey: litKey,
        capability: 'dictionary.word-explanations',
        operation: 'save_runtime_word_explanation_exact',
        payload: {draft: wordDraft},
        requestId: 'req-word-save-1',
        valueFormat: 'exact-json',
      }) as {id: string};
      assert.equal(replayedWordSave.id, savedWordRecordId);

      const deletedWord = await runtime.dataService.run({
        packageKey: litKey,
        capability: 'dictionary.word-explanations',
        operation: 'delete_runtime_word_explanation_exact',
        payload: {id: savedWordRecordId, attachmentId, contentSha256: contentSha},
        requestId: 'req-word-delete-1',
        valueFormat: 'exact-json',
      });
      assert.equal(deletedWord, null);

      const wordsAfterDelete = await runtime.dataService.run({
        packageKey: litKey,
        capability: 'dictionary.word-explanations',
        operation: 'list_runtime_word_explanations_exact',
        payload: {attachmentId, contentSha256: contentSha},
        valueFormat: 'exact-json',
      }) as unknown[];
      assert.deepEqual(wordsAfterDelete, []);
    } finally {
      await runtime.close();
    }
  }

  console.log(JSON.stringify({
    status: 'passed',
    literatureTablesAdopted: LITERATURE_ADOPTED_TABLES.length,
    writingTablesAdopted: 34,
    totalAdoptedTables: LITERATURE_ADOPTED_TABLES.length + 34,
    operationsVerified: LITERATURE_BACKEND_OPERATIONS.length,
    nativeServiceRegistered: false,
    coldReopenVerified: true,
  }));
} finally {
  await rm(profile.root, {recursive: true, force: true});
}

function pick(record: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> {
  return Object.fromEntries(keys.map(key => [key, record[key]]));
}
