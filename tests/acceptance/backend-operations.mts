// End-to-end acceptance test for literature_library's formatVersion 3 adoption
// of all 130 literature tables (coexisting with writing_projects' 34 adopted
// tables in the same AppStore) and execution of every operation it declares,
// through Core's dispatchPluginOperation + PluginDataService and without
// PluginNativeOperationService. The operation groups live in
// `literature-backend-reading.mts` and `literature-backend-catalog.mts`.
import assert from 'node:assert/strict';
import {rm} from 'node:fs/promises';
import {
  LITERATURE_ADOPTED_TABLES,
  LITERATURE_ATTACHMENTS_CAPABILITY,
  LITERATURE_BACKEND_OPERATIONS,
  LITERATURE_DERIVED_VIEWS_CAPABILITY,
  LITERATURE_DUPLICATE_REVIEW_CAPABILITY,
  LITERATURE_NAL_QUERY_CAPABILITY,
  LITERATURE_REFERENCE_RECORDS_CAPABILITY,
} from '../../backend/src/plugin-data-declaration.mts';
import {checkCatalogAndOperations} from './literature-backend-catalog.mts';
import {
  attachmentId,
  callOp,
  createProfile,
  dupCandidateId,
  itemLeftId,
  itemRightId,
  openRuntime,
  projectId,
  seedFixtureData,
} from './literature-backend-harness.mts';
import {checkReadingAndEvidence} from './literature-backend-reading.mts';

const profile = await createProfile();

try {
  // Phase 1: adopt all 130 literature + 34 writing tables together and run every operation it declares.
  {
    const runtime = await openRuntime(profile);
    const {dataService, store, context, litKey} = runtime;
    try {
      await store.query(async db => {
        const litCount = Number((await db.get<{c: number | bigint}>("select count(*) as c from plugin_data_adoptions where plugin_id='literature_library'"))?.c);
        const writingCount = Number((await db.get<{c: number | bigint}>("select count(*) as c from plugin_data_adoptions where plugin_id='writing_projects'"))?.c);
        assert.equal(litCount, LITERATURE_ADOPTED_TABLES.length);
        assert.equal(writingCount, 34);
      });
      for (const op of LITERATURE_BACKEND_OPERATIONS) {
        assert.equal(await dataService.serves(litKey, op.capability, op.name), true, `serves(${op.name})`);
      }
      await seedFixtureData(store);
      await checkReadingAndEvidence(runtime);
      await checkCatalogAndOperations(runtime, profile);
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
