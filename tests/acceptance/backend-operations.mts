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
      // Waves 11/13/14: literature notes, paper reading context preparation, and paper analysis workflow.
      const createdLitNote = await callOp(context, litKey, 'literature.catalog-save', 'create_runtime_literature_note', {
        paperId: itemLeftId,
      }, 'req-lit-note-1');
      assert.equal(createdLitNote.ok, true, 'create_runtime_literature_note should succeed');
      const createdLitNoteId = (createdLitNote.value as {page: {id: string}}).page.id;
      const listedLitNotes = await callOp(context, litKey, 'literature.catalog-read', 'list_runtime_literature_notes', {
        paperId: itemLeftId,
      });
      assert.equal(listedLitNotes.ok, true);
      assert.equal((listedLitNotes.value as {page: {id: string}}[]).some(note => note.page.id === createdLitNoteId), true);

      const preparedMissing = await callOp(context, litKey, 'literature.ai-candidates', 'prepare_runtime_paper_reading_context', {
        paperId: itemLeftId,
        attachmentIds: [attachmentId],
      });
      assert.equal(preparedMissing.ok, true, 'prepare_runtime_paper_reading_context should succeed');
      assert.equal((preparedMissing.value as {attachmentStatuses: {attachmentId: string; parseStatus: string}[]}).attachmentStatuses[0]?.parseStatus, 'missing');

      const rejectedUnparsed = await callOp(context, litKey, 'literature.ai-candidates', 'create_runtime_paper_analysis_workflow', {
        paperId: itemLeftId,
        attachmentIds: [attachmentId],
        providerId: 'fixture-generation',
        modelId: 'fixture-v1',
      }, 'req-analysis-unparsed-1');
      assert.equal(rejectedUnparsed.ok, false, 'unparsed attachment should reject workflow creation');

      const doclingJson = JSON.stringify({
        pages: {'1': {page_no: 1, size: {width: 600, height: 800}}},
        texts: [{self_ref: '#/texts/0', label: 'text', text: 'Quantum entanglement context.', prov: [{page_no: 1, bbox: {l: 10, t: 20, r: 200, b: 60}}]}],
      });
      await store.query(db => db.run(
        "insert into docling_parse_runs (id, item_id, attachment_id, content_sha256, service_base_url, docling_status, parse_status, json_content, raw_response, created_at, finished_at) values (?1, ?2, ?3, ?4, 'http://127.0.0.1:0', 'success', 'success', ?5, '{}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))",
        ['parse-run-e2e-1', itemLeftId, attachmentId, contentSha, doclingJson],
      ));

      const preparedContext = await callOp(context, litKey, 'literature.ai-candidates', 'prepare_runtime_paper_reading_context', {
        paperId: itemLeftId,
        attachmentIds: [attachmentId],
      });
      assert.equal(preparedContext.ok, true, 'prepare_runtime_paper_reading_context with parse should succeed');
      assert.equal((preparedContext.value as {attachmentStatuses: {parseStatus: string}[]; textItemCount: number}).attachmentStatuses[0]?.parseStatus, 'available');
      assert.equal((preparedContext.value as {textItemCount: number}).textItemCount, 1);

      const initialWorkflow = await callOp(context, litKey, 'literature.ai-candidates', 'get_runtime_latest_paper_analysis_workflow', {
        paperId: itemLeftId,
      });
      assert.equal(initialWorkflow.ok, true);
      assert.equal(initialWorkflow.value, null);
      const createdWorkflow = await callOp(context, litKey, 'literature.ai-candidates', 'create_runtime_paper_analysis_workflow', {
        paperId: itemLeftId,
        attachmentIds: [attachmentId],
        providerId: 'fixture-generation',
        modelId: 'fixture-v1',
      }, 'req-analysis-create-1');
      assert.equal(createdWorkflow.ok, true, `create_runtime_paper_analysis_workflow should succeed: ${JSON.stringify(createdWorkflow)}`);
      const createdWorkflowId = (createdWorkflow.value as {id: string; status: string}).id;
      assert.equal((createdWorkflow.value as {status: string}).status, 'overview_running');
      const canceledWorkflow = await callOp(context, litKey, 'literature.ai-candidates', 'fail_runtime_paper_analysis_workflow', {
        workflowId: createdWorkflowId,
        errorCode: 'canceled',
        errorMessage: '验收取消',
      }, 'req-analysis-fail-1');
      assert.equal(canceledWorkflow.ok, true);
      assert.equal((canceledWorkflow.value as {status: string}).status, 'canceled');

      // Wave 17: real plugin AI task prepare + commit via core.ai-artifacts + adopted ai_evidence_items.
      const aiRunId = 'run-lit-ai-e2e-1';
      await store.query(db => db.run(
        "insert into ai_runs (id, task_kind, status, provider_id, model_id, pipeline_version, prompt_version, output_schema_version, user_goal, scope_hash, input_item_count, max_input_tokens, max_output_tokens, timeout_ms, created_at, updated_at) values (?1, 'selection_explanation', 'generating', 'fixture-generation', 'fixture-v1', 'selection-runtime-v1', 'selection-quote-first-v1', 1, 'Explain anchor.', ?2, 1, 4096, 1024, 5000, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))",
        [aiRunId, 'a'.repeat(64)],
      ));
      const aiTaskRun = {
        id: aiRunId,
        taskKind: 'selection_explanation',
        userGoal: 'Explain anchor.',
        scopeHash: 'a'.repeat(64),
        scopeItems: [{itemKind: 'anchor', objectId: anchorId, parentObjectId: null, contentSha256: null, objectRevision: null}],
      };
      const preparedAiTask = await callOp(context, litKey, 'literature.ai-candidates', 'prepare_runtime_literature_ai_task', {run: aiTaskRun});
      assert.equal(preparedAiTask.ok, true, `prepare_runtime_literature_ai_task should succeed: ${JSON.stringify(preparedAiTask)}`);
      assert.equal((preparedAiTask.value as {messages: unknown[]}).messages.length, 2);
      const committedAiTask = await callOp(context, litKey, 'literature.ai-candidates', 'commit_runtime_literature_ai_task', {
        run: aiTaskRun,
        response: {
          modelId: 'fixture-v1',
          content: JSON.stringify({
            kind: 'selection_explanation_v1',
            schemaVersion: 1,
            statements: [{id: 's1', text: 'Grounded explanation.', epistemicRole: 'source_paraphrase', evidenceItemIds: ['ev-quote']}],
            uncertainties: [],
          }),
        },
      }, 'req-ai-task-commit-1');
      assert.equal(committedAiTask.ok, true, `commit_runtime_literature_ai_task should succeed: ${JSON.stringify(committedAiTask)}`);
      assert.equal((committedAiTask.value as {status: string}).status, 'needs_review');
      assert.match((committedAiTask.value as {outputHash: string}).outputHash, /^[0-9a-f]{64}$/u);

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

      const litNotesAfterReopen = await callOp(context, litKey, 'literature.catalog-read', 'list_runtime_literature_notes', {
        paperId: itemLeftId,
      });
      assert.equal(litNotesAfterReopen.ok, true);
      assert.equal((litNotesAfterReopen.value as unknown[]).length >= 1, true);

      const workflowAfterReopen = await callOp(context, litKey, 'literature.ai-candidates', 'get_runtime_latest_paper_analysis_workflow', {
        paperId: itemLeftId,
      });
      assert.equal(workflowAfterReopen.ok, true);
      assert.equal((workflowAfterReopen.value as {status: string}).status, 'canceled');

      // Reading notes CRUD through literature plugin backend + core.notes participant.
      const createdReadingNote = await callOp(context, litKey, 'literature.catalog-save', 'create_runtime_reading_note', {
        draft: {
          itemId: itemLeftId,
          attachmentId,
          noteType: 'annotation',
          body: 'Synthetic reading note body',
          pageIndex: 0,
          pageLabel: '1',
          rects: [{x: 0.1, y: 0.2, width: 0.2, height: 0.05}],
          quoteExact: '',
          selector: {
            schemaVersion: 2,
            attachmentSha256: contentSha,
            segments: [{pageIndex: 0, rects: [{x: 0.1, y: 0.2, width: 0.2, height: 0.05}], exactText: ''}],
          },
        },
      }, 'req-reading-note-create-1');
      assert.equal(createdReadingNote.ok, true, JSON.stringify(createdReadingNote));
      const readingNote = createdReadingNote.value as {id: string; pageId: string; body: string; revision: number; source: {state: string}};
      assert.equal(readingNote.body, 'Synthetic reading note body');
      assert.equal(readingNote.source.state, 'exact');

      const fetchedReadingNote = await callOp(context, litKey, 'literature.catalog-read', 'get_runtime_reading_note', {id: readingNote.id});
      assert.equal(fetchedReadingNote.ok, true);
      assert.equal((fetchedReadingNote.value as {pageId: string}).pageId, readingNote.pageId);

      const updatedReadingNote = await callOp(context, litKey, 'literature.catalog-save', 'update_runtime_reading_note', {
        request: {
          id: readingNote.id,
          expectedRevision: readingNote.revision,
          color: '#112233',
          position: {x: 0.4, y: 0.5, width: 0.1, height: 0.05},
        },
      }, 'req-reading-note-update-1');
      assert.equal(updatedReadingNote.ok, true);
      assert.equal((updatedReadingNote.value as {color: string; revision: number}).color, '#112233');
      const nextRev = (updatedReadingNote.value as {revision: number}).revision;

      const listedReadingNotes = await callOp(context, litKey, 'literature.catalog-read', 'list_runtime_reading_notes', {
        query: {paperId: itemLeftId, status: 'active'},
      });
      assert.equal(listedReadingNotes.ok, true);
      assert.equal((listedReadingNotes.value as {id: string}[]).some(n => n.id === readingNote.id), true);

      const trashedReadingNote = await callOp(context, litKey, 'literature.catalog-save', 'set_runtime_reading_note_status', {
        request: {id: readingNote.id, status: 'trashed', expectedRevision: nextRev},
      }, 'req-reading-note-trash-1');
      assert.equal(trashedReadingNote.ok, true);
      assert.equal((trashedReadingNote.value as {status: string}).status, 'trashed');

      // Structured resources lifecycle through literature plugin backend against real SQLite.
      const createdTpl = await callOp(context, litKey, 'literature.structured-resources', 'create_runtime_structured_template', {
        title: '验收阅读模板',
        requestId: 'req-struct-create-1',
      }, 'req-struct-create-1');
      assert.equal(createdTpl.ok, true, JSON.stringify(createdTpl));
      const tplId = (createdTpl.value as {id: string}).id;

      const tplContent = JSON.stringify({
        kind: 'reading_template_v1',
        schemaVersion: 1,
        name: '验收阅读模板 v1',
        fields: [
          {id: 'research_question', title: '研究问题', question: '本文的核心研究问题是什么？'},
          {id: 'approach', title: '方法', question: '本文的方法是什么？'},
        ],
      });
      const writtenTpl = await callOp(context, litKey, 'literature.structured-resources', 'write_runtime_structured_resource', {
        draft: {resourceId: tplId, expectedRevision: 0, content: tplContent, requestId: 'req-struct-write-1', editorKind: 'human'},
      }, 'req-struct-write-1');
      assert.equal(writtenTpl.ok, true, JSON.stringify(writtenTpl));
      assert.equal((writtenTpl.value as {status: string}).status, 'applied');

      const listedStruct = await callOp(context, litKey, 'literature.structured-resources', 'list_runtime_structured_resources', {
        paperId: itemLeftId,
      }, 'req-struct-list-1');
      assert.equal(listedStruct.ok, true, JSON.stringify(listedStruct));
      assert.ok((listedStruct.value as {kind: string}[]).some(r => r.kind === 'structuredReading'));

      // Paper already has legacy reading units/candidates from earlier steps: bind before startup import must fail with legacy_import_required.
      const blockedBind = await callOp(context, litKey, 'literature.structured-resources', 'bind_runtime_structured_template', {
        draft: {paperId: itemLeftId, templateId: tplId, templateRevision: 1, expectedRevision: 0, confirmed: true, requestId: 'req-struct-bind-blocked'},
      }, 'req-struct-bind-blocked');
      assert.equal(blockedBind.ok, false);
      assert.equal(blockedBind.error?.code, 'legacy_import_required');

      const startupStruct = await callOp(context, litKey, 'literature.structured-resources', 'import_runtime_structured_startup', {
        draft: {presentations: [], contexts: []},
      }, 'req-struct-startup-1');
      assert.equal(startupStruct.ok, true, JSON.stringify(startupStruct));

      const listedAfterImport = await callOp(context, litKey, 'literature.structured-resources', 'list_runtime_structured_resources', {
        paperId: itemLeftId,
      }, 'req-struct-list-2');
      assert.equal(listedAfterImport.ok, true, JSON.stringify(listedAfterImport));
      const readingAfterImport = (listedAfterImport.value as {kind: string; revision: number}[]).find(r => r.kind === 'structuredReading')!;
      assert.ok(readingAfterImport);

      const boundStruct = await callOp(context, litKey, 'literature.structured-resources', 'bind_runtime_structured_template', {
        draft: {paperId: itemLeftId, templateId: tplId, templateRevision: 1, expectedRevision: readingAfterImport.revision, confirmed: true, requestId: 'req-struct-bind-1'},
      }, 'req-struct-bind-1');
      assert.equal(boundStruct.ok, true, JSON.stringify(boundStruct));
      assert.deepEqual((boundStruct.value as {templateRef: unknown}).templateRef, {resourceId: tplId, revision: 1});

      const agentTplContent = JSON.stringify({
        kind: 'reading_template_v1',
        schemaVersion: 1,
        name: '验收阅读模板 v2',
        fields: [
          {id: 'research_question', title: '研究问题', question: '修订后的研究问题？'},
          {id: 'approach', title: '方法', question: '本文的方法是什么？'},
        ],
      });
      const agentWrite = await callOp(context, litKey, 'literature.structured-resources', 'write_runtime_structured_resource', {
        draft: {resourceId: tplId, expectedRevision: 1, content: agentTplContent, requestId: 'req-struct-agent-1', editorKind: 'agent'},
      }, 'req-struct-agent-1');
      assert.equal(agentWrite.ok, true, JSON.stringify(agentWrite));
      assert.equal((agentWrite.value as {status: string}).status, 'applied');

      const keptTpl = await callOp(context, litKey, 'literature.structured-resources', 'review_runtime_structured_resource', {
        draft: {resourceId: tplId, expectedRevision: 2, requestId: 'req-struct-review-1', action: 'keep', scope: 'all'},
      }, 'req-struct-review-1');
      assert.equal(keptTpl.ok, true, JSON.stringify(keptTpl));
      assert.deepEqual((keptTpl.value as {pendingFieldIds: string[]}).pendingFieldIds, []);

      const restoredTpl = await callOp(context, litKey, 'literature.structured-resources', 'restore_runtime_structured_resource_history', {
        draft: {resourceId: tplId, expectedRevision: 3, operationRevision: 3, direction: 'undo', requestId: 'req-struct-undo-1'},
      }, 'req-struct-undo-1');
      assert.equal(restoredTpl.ok, true, JSON.stringify(restoredTpl));
      assert.equal((restoredTpl.value as {revision: number}).revision, 4);

      // Structured HBS read/commit/preservation through plugin backend + core.hbs participant.
      const hbsReadBefore = await callOp(context, litKey, 'literature.structured-resources', 'read_runtime_structured_hbs', {
        resourceId: tplId,
      });
      assert.equal(hbsReadBefore.ok, true, JSON.stringify(hbsReadBefore));
      const hbsSnap = hbsReadBefore.value as {version: number; saved: unknown; baseline: unknown};
      assert.equal(hbsSnap.version, 4);

      const hbsCommitted = await callOp(context, litKey, 'literature.structured-resources', 'commit_runtime_structured_hbs', {
        resourceId: tplId,
        request: {id: 'hbs-commit-1', expectedVersion: 4, saved: hbsSnap.saved, baseline: hbsSnap.saved},
      }, 'hbs-commit-1');
      assert.equal(hbsCommitted.ok, true, JSON.stringify(hbsCommitted));
      assert.equal((hbsCommitted.value as {type: string; snapshot: {version: number}}).type, 'receipt');
      assert.equal((hbsCommitted.value as {snapshot: {version: number}}).snapshot.version, 5);

      // Replay of same HBS commit id returns exact persisted receipt from core.hbs
      const hbsReplay = await callOp(context, litKey, 'literature.structured-resources', 'commit_runtime_structured_hbs', {
        resourceId: tplId,
        request: {id: 'hbs-commit-1', expectedVersion: 4, saved: hbsSnap.saved, baseline: hbsSnap.saved},
      }, 'hbs-commit-1-replay');
      assert.equal(hbsReplay.ok, true, JSON.stringify(hbsReplay));
      assert.deepEqual(hbsReplay.value, hbsCommitted.value);

      const hbsAfter = (hbsCommitted.value as {snapshot: {version: number; saved: unknown; baseline: unknown}}).snapshot;
      const hbsPresSaved = await callOp(context, litKey, 'literature.structured-resources', 'save_runtime_structured_hbs_preservation', {
        resourceId: tplId,
        checkpoint: {
          format: 1,
          kind: 'structured',
          observed: hbsAfter,
          content: hbsAfter.saved,
          ancestor: hbsAfter.saved,
          baselineAncestor: hbsAfter.baseline,
          ordinary: [],
        },
      }, 'hbs-pres-save-1');
      assert.equal(hbsPresSaved.ok, true, JSON.stringify(hbsPresSaved));

      const hbsPresRead = await callOp(context, litKey, 'literature.structured-resources', 'read_runtime_structured_hbs_preservation', {
        resourceId: tplId,
      });
      assert.equal(hbsPresRead.ok, true, JSON.stringify(hbsPresRead));
      assert.equal((hbsPresRead.value as {kind: string}).kind, 'structured');
    } finally {
      await runtime.close();
    }
  }

  console.log(JSON.stringify({
    status: 'passed',
    literatureTablesAdopted: LITERATURE_ADOPTED_TABLES.length,
    writingTablesAdopted: 35,
    totalAdoptedTables: LITERATURE_ADOPTED_TABLES.length + 35,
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
