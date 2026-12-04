// End-to-end acceptance test for literature_library's formatVersion 3 adoption
// of all 125 literature tables (coexisting with writing_projects' 34 adopted
// tables in the same AppStore) and execution of its 10 pure-SQL operations via
// Core's dispatchPluginOperation + PluginDataService WITHOUT PluginNativeOperationService.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {cp, mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import type {CommandContext} from '../../../../ra-workbench/services/core/src/app/command-context.mts';
import {NodeApplicationHandle} from '../../../../ra-workbench/services/core/src/runtime/app-handle.mts';
import {RuntimeEvents} from '../../../../ra-workbench/services/core/src/runtime-events.mts';
import {AppStore} from '../../../../ra-workbench/services/core/src/storage/app-store.mts';
import {AppStorePorts} from '../../../../ra-workbench/services/core/src/storage/ports.mts';
import {sources} from '../../../../ra-workbench/services/core/src/app/core-sources.mts';
import {RuntimePluginCatalog} from '../../../../ra-workbench/services/core/src/runtime-plugins/index.mts';
import {PluginDataService} from '../../../../ra-workbench/services/core/src/plugin-data/service.mts';
import {dispatchPluginOperation} from '../../../../ra-workbench/services/core/src/runtime-plugins/host-operations/index.mts';
import {openNoteProjectionRuntime} from '../../../../ra-workbench/services/core/src/notes/catalog/node-runtime.mts';
import {
  LITERATURE_ADOPTED_TABLES,
  LITERATURE_ATTACHMENTS_CAPABILITY,
  LITERATURE_BACKEND_OPERATIONS,
  LITERATURE_BIBLIOGRAPHY_CAPABILITY,
  LITERATURE_CATALOG_READ_CAPABILITY,
  LITERATURE_CATALOG_SAVE_CAPABILITY,
  LITERATURE_CONCEPTS_CAPABILITY,
  LITERATURE_DERIVED_VIEWS_CAPABILITY,
  LITERATURE_DOI_PREVIEW_CAPABILITY,
  LITERATURE_DUPLICATE_MERGE_CAPABILITY,
  LITERATURE_DUPLICATE_REVIEW_CAPABILITY,
  LITERATURE_DUPLICATE_UNDO_CAPABILITY,
  LITERATURE_EVIDENCE_MATRIX_CAPABILITY,
  LITERATURE_EVIDENCE_READ_CAPABILITY,
  LITERATURE_EVIDENCE_WRITE_CAPABILITY,
  LITERATURE_IMPORT_JOBS_CAPABILITY,
  LITERATURE_LIFECYCLE_CAPABILITY,
  LITERATURE_METADATA_CAPABILITY,
  LITERATURE_NAL_ANNOTATION_CAPABILITY,
  LITERATURE_NAL_BOOTSTRAP_CAPABILITY,
  LITERATURE_NAL_MUTATION_CAPABILITY,
  LITERATURE_NAL_QUERY_CAPABILITY,
  LITERATURE_PDF_IMPORT_CAPABILITY,
  LITERATURE_READING_UNITS_CAPABILITY,
  LITERATURE_REFERENCE_RECORDS_CAPABILITY,
} from '../../backend/src/plugin-data-declaration.mts';

const literatureRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const writingRoot = path.resolve(literatureRoot, '../ra-writing-projects');
const uuid = (digit: string) => `${digit.repeat(8)}-0000-4000-8000-${digit.repeat(12)}`;
const projectId = uuid('0');
const itemLeftId = uuid('1');
const itemRightId = uuid('2');
const itemMergedId = uuid('3');
const attachmentId = uuid('4');
const dupCandidateId = uuid('5');
const mergeOpId = uuid('6');
const anchorId = uuid('7');
const matrixId = uuid('8');
const notePageId = uuid('9');
const noteBlockId = uuid('a');
const conceptId = uuid('b');
const termId = uuid('c');
const contentSha = 'a'.repeat(64);
const at = '2026-12-01T00:00:00.000Z';

function buildCommandContext(root: string, catalog: RuntimePluginCatalog, dataService: PluginDataService): CommandContext {
  const unavailable = (): never => {throw new Error('TEST_UNEXPECTED_PHYSICAL_PORT');};
  const application = new NodeApplicationHandle({
    identifier: 'com.bowenxu.research-assistant',
    version: '0.8.0',
    isDebugBuild: false,
    usesDevelopmentData: false,
    paths: {
      data: path.join(root, 'data'),
      configuration: path.join(root, 'configuration'),
      cache: path.join(root, 'cache'),
      home: root,
      resources: path.join(root, 'resources'),
      development: root,
    },
    runtimeEvents: new RuntimeEvents(() => undefined),
  });
  application.manage('RuntimePluginCatalog', catalog);
  application.manage('PluginDataService', dataService);
  return {
    application,
    webview: {
      resources: {entries: () => new Map<number, object>().entries(), add: unavailable, get: unavailable, take: unavailable},
      windowResources: {entries: () => new Map<number, object>().entries(), add: unavailable, get: unavailable, take: unavailable},
    } as unknown as CommandContext['webview'],
    attachments: {revealItemsInDirectory: unavailable},
    updates: {check: unavailable, emit: unavailable, restart: unavailable},
    dictionary: {get: unavailable},
    download: {downloadDirectory: unavailable},
    noteExport: {assetResolver: unavailable},
    compile: {agentCompileSynctex: unavailable},
    confirmQuit: unavailable,
  };
}

async function callOp(
  context: CommandContext,
  packageKey: string,
  capability: string,
  operation: string,
  payload: Readonly<Record<string, unknown>> = {},
  requestId?: string,
) {
  const reply = await dispatchPluginOperation(
    context,
    `wire-${operation}-${requestId ?? 'read'}`,
    Buffer.from(JSON.stringify({
      packageKey,
      capability,
      operation,
      payload,
      ...(requestId === undefined ? {} : {requestId}),
    })),
  );
  if (reply.ok) {
    assert.equal(reply.result.kind, 'json');
    return {ok: true as const, value: JSON.parse(Buffer.from(reply.result.bytes).toString('utf8')) as unknown};
  }
  if (reply.error.kind === 'declared') {
    return {ok: false as const, error: JSON.parse(Buffer.from(reply.error.bytes).toString('utf8')) as Record<string, unknown>};
  }
  throw new Error(`Unexpected runtime error for ${operation}: ${JSON.stringify(reply.error)}`);
}

async function stageBothBuiltPlugins(packagesDir: string): Promise<void> {
  const litPointer = JSON.parse(await readFile(path.join(literatureRoot, 'artifacts/plugin/latest.json'), 'utf8')) as {package: string};
  const litBuilt = path.resolve(literatureRoot, 'artifacts/plugin', litPointer.package);
  const litManifest = JSON.parse(await readFile(path.join(litBuilt, 'manifest.json'), 'utf8')) as {
    formatVersion: number;
    backend?: {protocolVersion: number; entry: string};
    native?: {operations?: readonly string[]};
    data?: {adopts?: readonly string[]; operations?: readonly {name: string}[]};
  };
  assert.equal(litManifest.formatVersion, 3);
  assert.deepEqual(litManifest.backend, {protocolVersion: 1, entry: 'backend/main.mjs'});
  assert.equal(litManifest.data?.adopts?.length, LITERATURE_ADOPTED_TABLES.length);
  const declaredOps = new Set((litManifest.data?.operations ?? []).map(item => item.name));
  for (const op of LITERATURE_BACKEND_OPERATIONS) {
    assert.equal(declaredOps.has(op.name), true, `missing data.operations entry: ${op.name}`);
    assert.equal((litManifest.native?.operations ?? []).includes(op.name), false, `operation still in native.operations: ${op.name}`);
  }
  await cp(litBuilt, path.join(packagesDir, 'literature_library'), {recursive: true});

  const writingPointer = JSON.parse(await readFile(path.join(writingRoot, 'artifacts/plugin/latest.json'), 'utf8')) as {package: string};
  const writingBuilt = path.resolve(writingRoot, 'artifacts/plugin', writingPointer.package);
  await cp(writingBuilt, path.join(packagesDir, 'writing_projects'), {recursive: true});
}

async function seedFixtureData(store: AppStore): Promise<void> {
  const guard = await store.connection();
  try {
    const db = guard.raw;
    await db.run("insert into research_projects(id,title,summary,created_at) values(?1,'Literature Backend Test','synthetic',?2)", [projectId, at]);
    const pdfBytes = Buffer.from('%PDF-1.4\n%literature-fixture\n');
    const objRel = `aa/${contentSha}`;
    await mkdir(path.join(store.contentDirectory(), 'aa'), {recursive: true});
    await writeFile(path.join(store.contentDirectory(), objRel), pdfBytes);
    await db.run("insert into content_objects(sha256,relative_path,mime_type,byte_size,created_at) values(?1,?2,'application/pdf',?3,?4)", [contentSha, objRel, pdfBytes.byteLength, at]);
    await db.run("insert into bibliographic_items(id,item_type,title,created_at,updated_at) values(?1,'journalArticle','Left Paper',?2,?2)", [itemLeftId, at]);
    await db.run("insert into bibliographic_items(id,item_type,title,created_at,updated_at) values(?1,'journalArticle','Right Paper',?2,?2)", [itemRightId, at]);
    await db.run("insert into bibliographic_items(id,item_type,title,created_at,updated_at,archived_at) values(?1,'journalArticle','Merged Paper',?2,?2,?2)", [itemMergedId, at]);
    await db.run("insert into project_items(project_id,item_id,added_at) values(?1,?2,?3),(?1,?4,?3)", [projectId, itemLeftId, at, itemRightId]);
    await db.run("insert into note_pages(id,title,position,status,is_favorite,revision,created_at,updated_at,document_title) values(?1,'Reading Note',0,'active',0,1,?2,?2,'Reading Note')", [notePageId, at]);
    await db.run("insert into note_blocks(id,scope_kind,page_id,position,block_type,props_json,content_json,plain_text,revision,status,is_favorite,created_at,updated_at) values(?1,'page',?2,0,'reading_highlight','{}','[]','Highlighted finding',1,'active',0,?3,?3)", [noteBlockId, notePageId, at]);
    await db.run("insert into literature_search(item_id,title,creators,identifiers,tags,full_text) values(?1,'Left Paper','','','','')", [itemLeftId]);
    await db.run("insert into attachments(id,item_id,content_sha256,display_name,source_path,created_at) values(?1,?2,?3,'original.pdf','/tmp/original.pdf',?4)", [attachmentId, itemLeftId, contentSha, at]);
    await db.run("insert into source_anchors(id,item_id,attachment_id,content_sha256,page_index,quote_exact,created_at) values(?1,?2,?3,?4,0,'Key finding',?5)", [anchorId, itemLeftId, attachmentId, contentSha, at]);
    await db.run("insert into reading_note_sources(block_id,page_id,note_type,color,current_anchor_id,paper_id_snapshot,paper_title_snapshot,attachment_id_snapshot,attachment_name_snapshot,content_sha256,page_index,rects_json,quote_exact,quote_prefix,quote_suffix,locator_version,created_at,updated_at) values(?1,?2,'highlight','yellow',?3,?4,'Left Paper',?5,'original.pdf',?6,0,'[]','Key finding','','',1,?7,?7)", [noteBlockId, notePageId, anchorId, itemLeftId, attachmentId, contentSha, at]);
    await db.run("insert into evidence_matrices(id,project_id,title,paper_ids_json,dimensions_json,current_revision,created_at,updated_at) values(?1,?2,'Method Comparison',?3,?4,1,?5,?5)", [matrixId, projectId, JSON.stringify([itemLeftId, itemRightId]), JSON.stringify([{id: 'dim-1', label: 'Method'}]), at]);
    await db.run("insert into concepts(id,label,explanation,disambiguation,domain,tradition,period,provenance_kind,revision,created_at,updated_at) values(?1,'Entanglement','Non-local correlation','','Physics','','','human_original',1,?2,?2)", [conceptId, at]);
    await db.run("insert into terms(id,text,normalized_text,language,provenance_kind,revision,created_at,updated_at) values(?1,'Quantum Entanglement','quantum entanglement','en','human_original',1,?2,?2)", [termId, at]);
    await db.run("insert into concept_terms(concept_id,term_id,relation_kind,created_at) values(?1,?2,'preferred',?3)", [conceptId, termId, at]);
    await db.run("insert into duplicate_candidates(id,left_item_id,right_item_id,reason,confidence,created_at) values(?1,?2,?3,'doi_match',0.92,?4)", [dupCandidateId, itemLeftId, itemRightId, at]);
    await db.run("insert into merge_operations(id,survivor_item_id,merged_item_id,snapshot_json,state,created_at) values(?1,?2,?3,'{}','applied',?4)", [mergeOpId, itemLeftId, itemMergedId, at]);
  } finally {
    await guard.close();
  }
}

const root = await mkdtemp(path.join('/tmp', 'ra-literature-backend-'));
const projection = await openNoteProjectionRuntime();
const dataDir = path.join(root, 'data');
const packagesDir = path.join(root, 'packages');
await mkdir(dataDir, {recursive: true});
await mkdir(packagesDir, {recursive: true});
await stageBothBuiltPlugins(packagesDir);

const revealedPaths: string[][] = [];
async function openRuntime() {
  const catalog = new RuntimePluginCatalog(packagesDir).withNativeWritingPreview(true);
  const listing = await catalog.discover();
  const litPkg = listing.packages.find(item => item.manifest.id === 'literature_library');
  const writingPkg = listing.packages.find(item => item.manifest.id === 'writing_projects');
  assert.ok(litPkg, 'literature_library package discovered');
  assert.ok(writingPkg, 'writing_projects package discovered');
  const dataService = new PluginDataService(catalog, {
    revealFiles: async (_dir, paths) => {revealedPaths.push([...paths]);},
  });
  const litData = await dataService.declaration(litPkg.packageKey);
  const writingData = await dataService.declaration(writingPkg.packageKey);
  assert.ok(litData && writingData, 'both plugin data declarations loaded');
  const store = await AppStore.openWithPaths(
    {dataDirectory: dataDir, agentConfigurationDirectory: path.join(root, 'configuration')},
    AppStorePorts.withEvents(new RuntimeEvents(() => {}), {
      ...sources(),
      noteProjectionRuntime: projection,
      pluginData: [litData, writingData],
    }),
  );
  dataService.attach(store);
  const litSchema = store.pluginSchema('literature_library');
  const writingSchema = store.pluginSchema('writing_projects');
  assert.equal(litSchema?.kind, 'ready', litSchema?.kind === 'refused' ? `${litSchema.error.code}: ${JSON.stringify(litSchema.error.details)}` : 'ready');
  assert.equal(writingSchema?.kind, 'ready', writingSchema?.kind === 'refused' ? `${writingSchema.error.code}: ${JSON.stringify(writingSchema.error.details)}` : 'ready');
  assert.ok(litSchema.hostTriggers.length >= 23, `unexpected hostTriggers: ${litSchema.hostTriggers.join(', ')}`);
  const context = buildCommandContext(root, catalog, dataService);
  return {catalog, dataService, store, context, litKey: litPkg.packageKey, litSchema, writingSchema};
}

try {
  // Phase 1: adopt all 125 literature + 34 writing tables together and run all 10 literature backend ops.
  {
    const {dataService, store, context, litKey} = await openRuntime();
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

      // 1. rename_runtime_literature_attachment (+ requestId enforcement + replay + validation)
      const noReqId = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'rename_runtime_literature_attachment', {
        itemId: itemLeftId, attachmentId, displayName: 'Renamed.pdf',
      });
      assert.equal(noReqId.ok, false);
      assert.equal(noReqId.error.code, 'plugin_operation_request_id_required');

      const badName = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'rename_runtime_literature_attachment', {
        itemId: itemLeftId, attachmentId, displayName: '   ',
      }, 'req-rename-bad');
      assert.equal(badName.ok, false);
      assert.equal(badName.error.code, 'attachment_name_invalid');

      const renamed = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'rename_runtime_literature_attachment', {
        itemId: itemLeftId, attachmentId, displayName: '  Renamed.pdf  ',
      }, 'req-rename-1');
      assert.equal(renamed.ok, true, renamed.ok ? '' : JSON.stringify(renamed.error));
      assert.equal(renamed.value, null);
      const renamedReplay = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'rename_runtime_literature_attachment', {
        itemId: itemLeftId, attachmentId, displayName: '  Renamed.pdf  ',
      }, 'req-rename-1');
      assert.equal(renamedReplay.ok, true);

      // 2-3. get & save reading state
      const state0 = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'get_runtime_reading_state', {
        itemId: itemLeftId, attachmentId,
      });
      assert.equal(state0.ok, true);
      assert.equal(state0.value, null);

      const viewStateJson = JSON.stringify({
        schemaVersion: 2, pageIndex: 4, scale: {kind: 'numeric', value: 1.5}, scrollMode: 'vertical', spreadMode: 'none',
      });
      const savedState = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'save_runtime_reading_state', {
        itemId: itemLeftId, attachmentId, pageIndex: 4, zoom: 5.5, viewStateJson,
      }, 'req-state-1');
      assert.equal(savedState.ok, true, savedState.ok ? '' : JSON.stringify(savedState.error));

      const state1 = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'get_runtime_reading_state', {
        itemId: itemLeftId, attachmentId,
      });
      assert.equal(state1.ok, true);
      assert.deepEqual(state1.value, {pageIndex: 4, zoom: 3, viewStateJson});

      // 4-5. is_indexed & index_runtime_attachment_text
      const indexed0 = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'runtime_attachment_is_indexed', {attachmentId});
      assert.equal(indexed0.ok, true);
      assert.equal(indexed0.value, false);

      const indexedWrite = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'index_runtime_attachment_text', {
        itemId: itemLeftId, attachmentId, pages: [{pageIndex: 0, text: 'Quantum entanglement'}, {pageIndex: 1, text: 'Bell inequality'}],
      }, 'req-index-1');
      assert.equal(indexedWrite.ok, true, indexedWrite.ok ? '' : JSON.stringify(indexedWrite.error));

      const indexed1 = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'runtime_attachment_is_indexed', {attachmentId});
      assert.equal(indexed1.ok, true);
      assert.equal(indexed1.value, true);

      // 6-7. read & save NAL query collections (+ CAS conflict)
      const nal0 = await callOp(context, litKey, LITERATURE_NAL_QUERY_CAPABILITY, 'read_runtime_nal_query_collections');
      assert.equal(nal0.ok, true, nal0.ok ? '' : JSON.stringify(nal0.error));
      const initialRev = (nal0.value as {revision: number}).revision;

      const nalSaved = await callOp(context, litKey, LITERATURE_NAL_QUERY_CAPABILITY, 'save_runtime_nal_query_collections', {
        value: {
          definitions: [{
            id: 'q1',
            name: 'Primary Query',
            conditions: [{copula: 'inheritance', subject: {kind: 'variable', name: '$x'}, predicate: {kind: 'concept', id: 'c1'}}],
          }],
          cache: {version: 1},
          legacyImported: true,
        },
        expectedRevision: initialRev,
      }, 'req-nal-1');
      assert.equal(nalSaved.ok, true, nalSaved.ok ? '' : JSON.stringify(nalSaved.error));
      assert.equal((nalSaved.value as {revision: number}).revision, initialRev + 1);

      const nalConflict = await callOp(context, litKey, LITERATURE_NAL_QUERY_CAPABILITY, 'save_runtime_nal_query_collections', {
        value: {definitions: [], cache: null, legacyImported: true},
        expectedRevision: initialRev,
      }, 'req-nal-conflict');
      assert.equal(nalConflict.ok, false);
      assert.equal(nalConflict.error.code, 'invalid_input');
      assert.equal(nalConflict.error.queryErrorKind, 'nal_query_cas_conflict');

      // 8-10. list duplicates, list merge history, decide duplicate
      const dups0 = await callOp(context, litKey, LITERATURE_DUPLICATE_REVIEW_CAPABILITY, 'list_runtime_duplicate_candidates');
      assert.equal(dups0.ok, true, dups0.ok ? '' : JSON.stringify(dups0.error));
      assert.equal((dups0.value as {id: string; confidence: number}[])[0]?.id, dupCandidateId);
      assert.equal((dups0.value as {id: string; confidence: number}[])[0]?.confidence, 0.92);

      const merges = await callOp(context, litKey, LITERATURE_DUPLICATE_REVIEW_CAPABILITY, 'list_runtime_merge_operations');
      assert.equal(merges.ok, true, merges.ok ? '' : JSON.stringify(merges.error));
      assert.equal((merges.value as {id: string}[])[0]?.id, mergeOpId);

      const decided = await callOp(context, litKey, LITERATURE_DUPLICATE_REVIEW_CAPABILITY, 'decide_runtime_duplicate_candidate', {
        candidateId: dupCandidateId, decision: 'keep_both',
      }, 'req-dup-1');
      assert.equal(decided.ok, true, decided.ok ? '' : JSON.stringify(decided.error));

      const dups1 = await callOp(context, litKey, LITERATURE_DUPLICATE_REVIEW_CAPABILITY, 'list_runtime_duplicate_candidates');
      assert.equal(dups1.ok, true);
      assert.deepEqual(dups1.value, []);

      // 11-13. evidence matrices list, cell save/update/conflict, cell list
      const matrices = await callOp(context, litKey, LITERATURE_EVIDENCE_MATRIX_CAPABILITY, 'list_runtime_evidence_matrices', {projectId});
      assert.equal(matrices.ok, true, matrices.ok ? '' : JSON.stringify(matrices.error));
      assert.equal((matrices.value as {id: string}[])[0]?.id, matrixId);

      const savedCell = await callOp(context, litKey, LITERATURE_EVIDENCE_MATRIX_CAPABILITY, 'save_runtime_evidence_matrix_cell', {
        draft: {
          matrixId, paperId: itemLeftId, dimensionId: 'dim-1',
          coverageState: 'populated', coverageNote: 'Verified',
          statements: [{id: 's1', text: 'Uses randomized protocol', epistemicRole: 'source_paraphrase', evidenceAnchorIds: [anchorId]}],
          expectedRevision: null, changeReason: 'initial extraction',
        },
      }, 'req-cell-1');
      assert.equal(savedCell.ok, true, savedCell.ok ? '' : JSON.stringify(savedCell.error));
      const cellId = (savedCell.value as {id: string; revision: number}).id;
      assert.equal((savedCell.value as {revision: number}).revision, 1);

      const cellConflict = await callOp(context, litKey, LITERATURE_EVIDENCE_MATRIX_CAPABILITY, 'save_runtime_evidence_matrix_cell', {
        draft: {
          matrixId, paperId: itemLeftId, dimensionId: 'dim-1',
          coverageState: 'populated', coverageNote: 'Stale',
          statements: [{id: 's1', text: 'Stale', epistemicRole: 'source_paraphrase', evidenceAnchorIds: [anchorId]}],
          expectedRevision: 99, changeReason: 'stale edit',
        },
      }, 'req-cell-conflict');
      assert.equal(cellConflict.ok, false);
      assert.equal(cellConflict.error.code, 'revision_conflict');
      assert.equal(cellConflict.error.currentRevision, 1);

      const cells = await callOp(context, litKey, LITERATURE_EVIDENCE_MATRIX_CAPABILITY, 'list_runtime_evidence_matrix_cells', {matrixId});
      assert.equal(cells.ok, true);
      assert.equal((cells.value as {id: string}[])[0]?.id, cellId);

      // 14-15. derived research views save/update/conflict/list referencing the saved cell revision
      const savedView = await callOp(context, litKey, LITERATURE_DERIVED_VIEWS_CAPABILITY, 'save_runtime_derived_research_view', {
        draft: {
          id: null, projectId, viewKind: 'taxonomy', title: 'Method Taxonomy', scopeNote: 'Scope',
          inputs: [{objectKind: 'matrix_cell', objectId: cellId, objectRevision: 1, selectionReason: 'core evidence'}],
          items: [{id: 'item-1', text: 'Group A uses randomized protocols', epistemicRole: 'synthesis', evidenceAnchorIds: [anchorId], hasConflict: false}],
          reviewState: 'unreviewed', expectedRevision: null, changeReason: 'initial view',
        },
      }, 'req-view-1');
      assert.equal(savedView.ok, true, savedView.ok ? '' : JSON.stringify(savedView.error));
      const viewId = (savedView.value as {id: string; revision: number}).id;
      assert.equal((savedView.value as {revision: number}).revision, 1);

      const updatedView = await callOp(context, litKey, LITERATURE_DERIVED_VIEWS_CAPABILITY, 'save_runtime_derived_research_view', {
        draft: {
          id: viewId, projectId, viewKind: 'taxonomy', title: 'Method Taxonomy v2', scopeNote: 'Scope',
          inputs: [{objectKind: 'matrix_cell', objectId: cellId, objectRevision: 1, selectionReason: 'core evidence'}],
          items: [{id: 'item-1', text: 'Group A uses randomized protocols', epistemicRole: 'synthesis', evidenceAnchorIds: [anchorId], hasConflict: false}],
          reviewState: 'accepted', expectedRevision: 1, changeReason: 'accept taxonomy',
        },
      }, 'req-view-2');
      assert.equal(updatedView.ok, true, updatedView.ok ? '' : JSON.stringify(updatedView.error));
      assert.equal((updatedView.value as {revision: number}).revision, 2);

      const views = await callOp(context, litKey, LITERATURE_DERIVED_VIEWS_CAPABILITY, 'list_runtime_derived_research_views', {projectId});
      assert.equal(views.ok, true);
      assert.equal((views.value as {title: string}[])[0]?.title, 'Method Taxonomy v2');

      // 16-17. reference records save/update/list
      const savedRef = await callOp(context, litKey, LITERATURE_REFERENCE_RECORDS_CAPABILITY, 'save_runtime_reference_record', {
        draft: {
          id: null, citingPaperId: itemLeftId, sourceAnchorId: anchorId,
          rawText: 'Right Paper (2025)',
          fields: [{name: 'title', value: 'Right Paper', sourceKind: 'human', confirmedByUser: true}],
          parseState: 'parsed', identityState: 'matched_existing', matchedItemId: itemRightId,
          semanticState: 'reviewed', usageKind: 'supports', usageSummary: 'Confirms baseline', usageAnchorId: anchorId,
          expectedRevision: null, changeReason: 'initial citation record',
        },
      }, 'req-ref-1');
      assert.equal(savedRef.ok, true, savedRef.ok ? '' : JSON.stringify(savedRef.error));
      assert.equal((savedRef.value as {revision: number; matchedItemId: string}).matchedItemId, itemRightId);

      const refs = await callOp(context, litKey, LITERATURE_REFERENCE_RECORDS_CAPABILITY, 'list_runtime_reference_records', {paperId: itemLeftId});
      assert.equal(refs.ok, true);
      assert.equal((refs.value as {rawText: string}[])[0]?.rawText, 'Right Paper (2025)');

      // 18-23. evidence read + write (claims, sources via core_note_blocks_v1 + core_project_members_v1, links, create-with-evidence)
      const sourcesList = await callOp(context, litKey, LITERATURE_EVIDENCE_READ_CAPABILITY, 'list_runtime_evidence_sources', {projectId});
      assert.equal(sourcesList.ok, true, sourcesList.ok ? '' : JSON.stringify(sourcesList.error));
      assert.equal((sourcesList.value as {anchorId: string; annotationType: string; annotationBody: string}[])[0]?.anchorId, anchorId);
      assert.equal((sourcesList.value as {annotationType: string; annotationBody: string}[])[0]?.annotationType, 'highlight');
      assert.equal((sourcesList.value as {annotationBody: string}[])[0]?.annotationBody, 'Highlighted finding');

      const createdClaim = await callOp(context, litKey, LITERATURE_EVIDENCE_WRITE_CAPABILITY, 'create_runtime_claim_with_evidence', {
        claim: {id: null, projectId, statement: 'Protocol improves reproducibility', epistemicRole: 'synthesis', expectedRevision: null, changeReason: 'initial claim'},
        evidence: {anchorId, stance: 'supports', rationale: 'Direct benchmark measurement'},
      }, 'req-claim-create-1');
      assert.equal(createdClaim.ok, true, createdClaim.ok ? '' : JSON.stringify(createdClaim.error));
      const claimId = (createdClaim.value as {id: string; projectTitle: string; evidenceCount: number}).id;
      assert.equal((createdClaim.value as {projectTitle: string}).projectTitle, 'Literature Backend Test');
      assert.equal((createdClaim.value as {evidenceCount: number}).evidenceCount, 1);

      const updatedClaim = await callOp(context, litKey, LITERATURE_EVIDENCE_WRITE_CAPABILITY, 'save_runtime_evidence_claim', {
        draft: {id: claimId, projectId, statement: 'Protocol significantly improves reproducibility', epistemicRole: 'synthesis', expectedRevision: 1, changeReason: 'refine'},
      }, 'req-claim-update-1');
      assert.equal(updatedClaim.ok, true, updatedClaim.ok ? '' : JSON.stringify(updatedClaim.error));
      assert.equal((updatedClaim.value as {revision: number}).revision, 2);

      const relinked = await callOp(context, litKey, LITERATURE_EVIDENCE_WRITE_CAPABILITY, 'link_runtime_claim_to_anchor', {
        draft: {claimId, anchorId, stance: 'supports', rationale: 'Updated rationale'},
      }, 'req-claim-link-1');
      assert.equal(relinked.ok, true, relinked.ok ? '' : JSON.stringify(relinked.error));
      assert.equal((relinked.value as {rationale: string}).rationale, 'Updated rationale');

      const claimsList = await callOp(context, litKey, LITERATURE_EVIDENCE_READ_CAPABILITY, 'list_runtime_evidence_claims', {projectId});
      assert.equal(claimsList.ok, true);
      assert.equal((claimsList.value as {id: string; revision: number}[])[0]?.revision, 2);

      const claimEvidence = await callOp(context, litKey, LITERATURE_EVIDENCE_READ_CAPABILITY, 'list_runtime_claim_evidence', {claimId});
      assert.equal(claimEvidence.ok, true);
      assert.equal((claimEvidence.value as {source: {anchorId: string}}[])[0]?.source.anchorId, anchorId);

      // 24. save_runtime_evidence_matrix (create + update using core_project_members_v1)
      const savedMatrix = await callOp(context, litKey, LITERATURE_EVIDENCE_MATRIX_CAPABILITY, 'save_runtime_evidence_matrix', {
        draft: {
          id: null, projectId, title: 'Protocol Matrix', paperIds: [itemLeftId, itemRightId],
          dimensions: [{id: 'd1', label: 'Setup'}, {id: 'd2', label: 'Metrics'}],
          expectedRevision: null, changeReason: 'create matrix',
        },
      }, 'req-matrix-save-1');
      assert.equal(savedMatrix.ok, true, savedMatrix.ok ? '' : JSON.stringify(savedMatrix.error));
      assert.equal((savedMatrix.value as {revision: number; title: string}).title, 'Protocol Matrix');

      // 25-26. save & list structured reading units (uses core_projects_v1)
      const savedUnit = await callOp(context, litKey, LITERATURE_READING_UNITS_CAPABILITY, 'save_runtime_structured_reading_unit', {
        draft: {
          id: null, projectId, paperId: itemLeftId, unitKind: 'key_result', title: 'Main Result',
          body: 'Achieves 95% accuracy across benchmarks.', epistemicRole: 'source_paraphrase',
          anchorId, evidenceStance: 'supports', evidenceRationale: 'Table 2', expectedRevision: null, changeReason: 'manual_save',
        },
      }, 'req-unit-save-1');
      assert.equal(savedUnit.ok, true, savedUnit.ok ? '' : JSON.stringify(savedUnit.error));
      assert.equal((savedUnit.value as {projectTitle: string; paperTitle: string; evidenceCount: number}).projectTitle, 'Literature Backend Test');
      assert.equal((savedUnit.value as {paperTitle: string}).paperTitle, 'Left Paper');
      assert.equal((savedUnit.value as {evidenceCount: number}).evidenceCount, 1);

      const unitsList = await callOp(context, litKey, LITERATURE_READING_UNITS_CAPABILITY, 'list_runtime_structured_reading_units', {projectId, paperId: itemLeftId});
      assert.equal(unitsList.ok, true);
      assert.equal((unitsList.value as {title: string}[])[0]?.title, 'Main Result');

      // 27. search_runtime_research_concepts
      const concepts = await callOp(context, litKey, LITERATURE_CONCEPTS_CAPABILITY, 'search_runtime_research_concepts', {query: 'entangle'});
      assert.equal(concepts.ok, true, concepts.ok ? '' : JSON.stringify(concepts.error));
      assert.equal((concepts.value as {id: string; preferredTerm: {text: string}}[])[0]?.id, conceptId);
      assert.equal((concepts.value as {preferredTerm: {text: string}}[])[0]?.preferredTerm.text, 'Quantum Entanglement');

      // 28-32. catalog save (core.tags), list/get (core_tags_v1 + core_content_objects_v1 + core_project_members_v1),
      // lifecycle (archive/restore/trash/restoreTrash/setProjects via core.project-members), import-jobs (bibtex/list/get)
      const savedItem = await callOp(context, litKey, LITERATURE_CATALOG_SAVE_CAPABILITY, 'save_runtime_literature_item', {
        draft: {
          id: null, itemType: 'journalArticle', title: 'Quantum Information Theory', abstractText: 'Survey',
          issuedYear: 2026, containerTitle: 'Nature Physics', conferenceName: '', proceedingsTitle: '',
          place: '', volume: '22', issue: '1', pages: '1-12', doi: 'https://doi.org/10.1038/s41567-026-0001-x',
          url: '', language: 'en', bibtexKey: 'qit2026', rawBibtex: null,
          creators: [{familyName: 'Bell', givenName: 'John', literalName: '', role: 'author'}],
          tags: ['Quantum', 'Theory'], sourceKind: 'user',
        },
      }, 'req-catalog-save-1');
      assert.equal(savedItem.ok, true, savedItem.ok ? '' : JSON.stringify(savedItem.error));
      const newItemId = (savedItem.value as {id: string; doi: string; tags: string[]}).id;
      assert.equal((savedItem.value as {doi: string}).doi, '10.1038/s41567-026-0001-x');
      assert.deepEqual((savedItem.value as {tags: string[]}).tags, ['Quantum', 'Theory']);

      const setProj = await callOp(context, litKey, LITERATURE_LIFECYCLE_CAPABILITY, 'apply_runtime_literature_lifecycle', {
        request: {kind: 'setProjects', itemId: newItemId, projectIds: [projectId]},
      }, 'req-lifecycle-projects-1');
      assert.equal(setProj.ok, true, setProj.ok ? '' : JSON.stringify(setProj.error));

      const fetchedItem = await callOp(context, litKey, LITERATURE_CATALOG_READ_CAPABILITY, 'get_runtime_literature_item', {id: newItemId});
      assert.equal(fetchedItem.ok, true, fetchedItem.ok ? '' : JSON.stringify(fetchedItem.error));
      assert.deepEqual((fetchedItem.value as {projectIds: string[]}).projectIds, [projectId]);

      const searched = await callOp(context, litKey, LITERATURE_CATALOG_READ_CAPABILITY, 'list_runtime_literature', {query: '2026'});
      assert.equal(searched.ok, true, searched.ok ? '' : JSON.stringify(searched.error));
      assert.equal((searched.value as {id: string}[]).some(item => item.id === newItemId), true);

      // Cross-plugin bibliography reads, consumed by the writing package.
      const bib = (operation: string, payload: Readonly<Record<string, unknown>>, requestId?: string) =>
        callOp(context, litKey, LITERATURE_BIBLIOGRAPHY_CAPABILITY, operation, payload, requestId);
      const bibItem = await bib('read_runtime_bibliography_item', {id: itemLeftId});
      assert.equal(bibItem.ok, true);
      assert.equal((bibItem.value as {title: string}).title, 'Left Paper');
      const archivedItem = await bib('read_runtime_bibliography_item', {id: itemMergedId});
      assert.equal(archivedItem.ok, false);
      assert.equal((archivedItem.error as {code: string}).code, 'not_found');
      const keys = JSON.stringify([{
        literature_item_id: itemRightId, bound_key: 'right2026', first_imported_key: null, imported_keys_search_text: 'right paper 2026',
      }]);
      const hits = await bib('search_runtime_bibliography_citations', {keys, projectOnly: false, project: projectId, query: 'PAPER'});
      assert.equal(hits.ok, true, hits.ok ? '' : JSON.stringify(hits.error));
      // The original projection keeps the two keys apart: the item's own BibTeX
      // key, and the key the writing project bound or first imported.
      assert.deepEqual(hits.value, [{
        literatureItemId: itemRightId, title: 'Right Paper', issuedYear: null, containerTitle: '', importedKey: '',
        firstAuthor: '', hasPdf: false, hasEvidence: false, citationKey: 'right2026',
      }, {
        literatureItemId: itemLeftId, title: 'Left Paper', issuedYear: null, containerTitle: '', importedKey: '',
        firstAuthor: '', hasPdf: true, hasEvidence: true, citationKey: null,
      }]);
      const search = (projectOnly: boolean, project: string, query: string, searchKeys = '[]') =>
        bib('search_runtime_bibliography_citations', {keys: searchKeys, projectOnly, project, query});
      // Both fixture items are members of the fixture project; another project
      // restricts the result through Core's project-members view.
      const otherProject = await search(true, 'dddddddd-0000-4000-8000-dddddddddddd', 'paper');
      assert.equal(otherProject.ok, true, otherProject.ok ? '' : JSON.stringify(otherProject.error));
      assert.deepEqual(otherProject.value, []);
      const memberProject = await search(true, projectId, 'paper');
      assert.deepEqual((memberProject.value as {literatureItemId: string}[]).map(hit => hit.literatureItemId), [itemLeftId, itemRightId]);
      // An imported-keys search text is searched like the title. The item saved
      // above matches by its own title.
      const byImportedText = await search(false, projectId, '2026', keys);
      assert.deepEqual((byImportedText.value as {literatureItemId: string}[]).map(hit => hit.literatureItemId), [itemRightId, newItemId]);
      const absent = await search(false, projectId, 'absent title');
      assert.equal(absent.ok, true, absent.ok ? '' : JSON.stringify(absent.error));
      assert.deepEqual(absent.value, []);
      // The matching plan stays in this package: an exact DOI wins, a title match
      // follows, and an unknown DOI falls back to the title.
      const candidates = (doi: string, title: string) => bib('read_runtime_bibliography_candidates', {doi, title});
      assert.deepEqual((await candidates('10.1038/s41567-026-0001-x', 'Another Title')).value, {ids: [newItemId], exactDoi: true});
      assert.deepEqual((await candidates('', 'Left Paper')).value, {ids: [itemLeftId], exactDoi: false});
      assert.deepEqual((await candidates('10.9999/unknown', ' left paper ')).value, {ids: [itemLeftId], exactDoi: false});
      assert.deepEqual((await candidates('', 'Absent Title')).value, {ids: [], exactDoi: false});
      assert.equal((await candidates('', '')).ok, true);
      assert.equal((await bib('read_runtime_bibliography_candidates', {query: 'doi', parameter: '10.1038/s41567-026-0001-x'})).ok, false);
      assert.equal((await bib('read_runtime_bibliography_imported_key', {id: itemLeftId})).value, null);
      assert.equal((await bib('read_runtime_bibliography_source_exists', {id: itemLeftId})).value, true);
      assert.equal((await bib('read_runtime_bibliography_source_exists', {id: itemMergedId})).value, false);
      assert.equal((await bib('read_runtime_bibliography_source_exists', {id: 'missing'})).value, false);

      const archived = await callOp(context, litKey, LITERATURE_LIFECYCLE_CAPABILITY, 'apply_runtime_literature_lifecycle', {
        request: {kind: 'archive', itemId: newItemId},
      }, 'req-lifecycle-archive-1');
      assert.equal(archived.ok, true);
      const restored = await callOp(context, litKey, LITERATURE_LIFECYCLE_CAPABILITY, 'apply_runtime_literature_lifecycle', {
        request: {kind: 'restore', itemId: newItemId},
      }, 'req-lifecycle-restore-1');
      assert.equal(restored.ok, true);

      const bibJob = await callOp(context, litKey, LITERATURE_IMPORT_JOBS_CAPABILITY, 'apply_runtime_literature_import_jobs', {
        request: {
          kind: 'bibtex',
          drafts: [
            {
              id: null, itemType: 'conferencePaper', title: 'Imported Bib Paper', abstractText: '', issuedYear: 2025,
              containerTitle: '', conferenceName: 'NeurIPS', proceedingsTitle: '', place: '', volume: '', issue: '',
              pages: '', doi: '', url: '', language: 'en', bibtexKey: 'bib2025', rawBibtex: '@inproceedings{bib2025}',
              creators: [], tags: ['Imported'], sourceKind: 'bibtex',
            },
            {
              id: null, itemType: 'journalArticle', title: '   ', abstractText: '', issuedYear: null,
              containerTitle: '', conferenceName: '', proceedingsTitle: '', place: '', volume: '', issue: '',
              pages: '', doi: '', url: '', language: '', bibtexKey: 'bad2025', rawBibtex: null,
              creators: [], tags: [], sourceKind: 'bibtex',
            },
          ],
        },
      }, 'req-bibtex-1');
      assert.equal(bibJob.ok, true, bibJob.ok ? '' : JSON.stringify(bibJob.error));
      const job = (bibJob.value as {kind: string; job: {id: string; state: string; results: {state: string}[]}}).job;
      assert.equal(job.state, 'completed_with_errors');
      assert.deepEqual(job.results.map(x => x.state), ['imported', 'failed']);

      const listedJobs = await callOp(context, litKey, LITERATURE_IMPORT_JOBS_CAPABILITY, 'apply_runtime_literature_import_jobs', {
        request: {kind: 'list'},
      }, 'req-jobs-list-1');
      assert.equal(listedJobs.ok, true);
      assert.equal((listedJobs.value as {kind: string; jobs: {id: string}[]}).jobs[0]?.id, job.id);

      // 33. apply_runtime_literature_metadata (update + tags via core.tags + confirm)
      const patched = await callOp(context, litKey, LITERATURE_METADATA_CAPABILITY, 'apply_runtime_literature_metadata', {
        request: {kind: 'update', itemId: newItemId, patch: {fieldName: 'tags', value: ['Quantum', 'Photonic']}},
      }, 'req-meta-update-1');
      assert.equal(patched.ok, true, patched.ok ? '' : JSON.stringify(patched.error));
      assert.deepEqual((patched.value as {kind: string; item: {tags: string[]}}).item.tags, ['Photonic', 'Quantum']);

      const confirmed = await callOp(context, litKey, LITERATURE_METADATA_CAPABILITY, 'apply_runtime_literature_metadata', {
        request: {kind: 'confirm', itemId: newItemId, fieldNames: ['tags']},
      }, 'req-meta-confirm-1');
      assert.equal(confirmed.ok, true, confirmed.ok ? '' : JSON.stringify(confirmed.error));

      // 34-35. read_runtime_attachment & remove_runtime_literature_attachment (via core.content-objects)
      const readAtt = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'read_runtime_attachment', {attachmentId});
      assert.equal(readAtt.ok, true, readAtt.ok ? '' : JSON.stringify(readAtt.error));
      assert.equal(Buffer.from(readAtt.value as number[]).toString('utf8'), '%PDF-1.4\n%literature-fixture\n');

      // Seed a removable second attachment on itemRightId and delete it.
      const removableId = uuid('d');
      await store.query(db => db.run("insert into attachments(id,item_id,content_sha256,display_name,source_path,created_at) values(?1,?2,?3,'temp.pdf','/tmp/temp.pdf',?4)", [removableId, itemRightId, contentSha, at]));
      const removed = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'remove_runtime_literature_attachment', {
        itemId: itemRightId, attachmentId: removableId,
      }, 'req-att-remove-1');
      assert.equal(removed.ok, true, removed.ok ? '' : JSON.stringify(removed.error));
      assert.deepEqual(removed.value, {fileStatus: 'retained', warning: null});

      // 36. list_runtime_trashed_literature (trash -> listTrash -> restoreTrash)
      const trashed = await callOp(context, litKey, LITERATURE_LIFECYCLE_CAPABILITY, 'apply_runtime_literature_lifecycle', {
        request: {kind: 'trash', itemId: newItemId},
      }, 'req-trash-for-list');
      assert.equal(trashed.ok, true);
      const trashList = await callOp(context, litKey, LITERATURE_CATALOG_READ_CAPABILITY, 'list_runtime_trashed_literature', {query: null});
      assert.equal(trashList.ok, true, trashList.ok ? '' : JSON.stringify(trashList.error));
      assert.equal((trashList.value as {id: string}[]).some(item => item.id === newItemId), true);
      await callOp(context, litKey, LITERATURE_LIFECYCLE_CAPABILITY, 'apply_runtime_literature_lifecycle', {
        request: {kind: 'restoreTrash', itemId: newItemId},
      }, 'req-untrash-after-list');

      // 37. save_runtime_research_concept (create -> update -> revision conflict)
      const createdConcept = await callOp(context, litKey, LITERATURE_CONCEPTS_CAPABILITY, 'save_runtime_research_concept', {
        draft: {
          id: null, label: 'Bell Inequality', explanation: 'Local realism bound.',
          disambiguation: 'Quantum foundations', domain: 'Physics', tradition: 'Copenhagen', period: '1964',
          preferredTerm: 'Bell Inequality', language: 'en', changeReason: 'manual_create', expectedRevision: null,
        },
      }, 'req-concept-create-1');
      assert.equal(createdConcept.ok, true, createdConcept.ok ? '' : JSON.stringify(createdConcept.error));
      const newConceptId = (createdConcept.value as {id: string; revision: number}).id;
      assert.equal((createdConcept.value as {revision: number}).revision, 1);

      const updatedConcept = await callOp(context, litKey, LITERATURE_CONCEPTS_CAPABILITY, 'save_runtime_research_concept', {
        draft: {
          id: newConceptId, label: 'Bell Inequality', explanation: 'Updated local hidden variable bound.',
          disambiguation: 'Quantum foundations', domain: 'Physics', tradition: 'Quantum', period: '1964',
          preferredTerm: 'Bell Inequality', language: 'en', changeReason: 'manual_edit', expectedRevision: 1,
        },
      }, 'req-concept-update-1');
      assert.equal(updatedConcept.ok, true, updatedConcept.ok ? '' : JSON.stringify(updatedConcept.error));
      assert.equal((updatedConcept.value as {revision: number}).revision, 2);

      const staleConcept = await callOp(context, litKey, LITERATURE_CONCEPTS_CAPABILITY, 'save_runtime_research_concept', {
        draft: {
          id: newConceptId, label: 'Bell Inequality', explanation: 'Stale',
          disambiguation: '', domain: '', tradition: '', period: '',
          preferredTerm: 'Bell Inequality', language: 'en', changeReason: null, expectedRevision: 1,
        },
      }, 'req-concept-stale');
      assert.equal(staleConcept.ok, false);
      assert.equal(staleConcept.error.code, 'conflict');

      // 38-40. read_runtime_nal_network, ensure_runtime_nal_annotation (core.notes.createPage), mutate_runtime_nal_network
      const nalNet0 = await callOp(context, litKey, LITERATURE_NAL_BOOTSTRAP_CAPABILITY, 'read_runtime_nal_network');
      assert.equal(nalNet0.ok, true, nalNet0.ok ? '' : JSON.stringify(nalNet0.error));
      const nalRev0 = (nalNet0.value as {revision: number; concepts: {id: string}[]}).revision;
      assert.equal((nalNet0.value as {concepts: {id: string}[]}).concepts.some(c => c.id === newConceptId), true);

      const ann1 = await callOp(context, litKey, LITERATURE_NAL_ANNOTATION_CAPABILITY, 'ensure_runtime_nal_annotation', {
        request: {targetKind: 'concept', targetId: newConceptId, title: 'Bell Note'},
      }, 'req-nal-ann-1');
      assert.equal(ann1.ok, true, ann1.ok ? '' : JSON.stringify(ann1.error));
      const annPageId = (ann1.value as {notePageId: string}).notePageId;
      assert.ok(annPageId.length > 0);
      // Idempotent second call returns same annotation
      const ann2 = await callOp(context, litKey, LITERATURE_NAL_ANNOTATION_CAPABILITY, 'ensure_runtime_nal_annotation', {
        request: {targetKind: 'concept', targetId: newConceptId, title: 'Bell Note'},
      }, 'req-nal-ann-2');
      assert.equal(ann2.ok, true);
      assert.equal((ann2.value as {notePageId: string}).notePageId, annPageId);

      // Mutate NAL: set concept kind -> relation, enable transitivity, add statement, verify revision conflict
      const nalAfterAnn = await callOp(context, litKey, LITERATURE_NAL_BOOTSTRAP_CAPABILITY, 'read_runtime_nal_network');
      const rev1 = (nalAfterAnn.value as {revision: number}).revision;
      assert.equal(rev1, nalRev0 + 1);

      const relKind = await callOp(context, litKey, LITERATURE_NAL_MUTATION_CAPABILITY, 'mutate_runtime_nal_network', {
        mutation: {kind: 'set_concept_kind', conceptId: newConceptId, conceptKind: 'relation'},
        expectedRevision: rev1,
      }, 'req-nal-mut-1');
      assert.equal(relKind.ok, true, relKind.ok ? '' : JSON.stringify(relKind.error));
      const rev2 = (relKind.value as {revision: number}).revision;
      assert.equal(rev2, rev1 + 1);

      const transOn = await callOp(context, litKey, LITERATURE_NAL_MUTATION_CAPABILITY, 'mutate_runtime_nal_network', {
        mutation: {kind: 'set_transitivity', relationConceptId: newConceptId, enabled: true},
        expectedRevision: rev2,
      }, 'req-nal-mut-2');
      assert.equal(transOn.ok, true, transOn.ok ? '' : JSON.stringify(transOn.error));
      assert.equal((transOn.value as {rules: {relationConceptId: string}[]}).rules.some(r => r.relationConceptId === newConceptId), true);
      const rev3 = (transOn.value as {revision: number}).revision;

      const addStmt = await callOp(context, litKey, LITERATURE_NAL_MUTATION_CAPABILITY, 'mutate_runtime_nal_network', {
        mutation: {
          kind: 'add_statements',
          statements: [{
            id: 'stmt-1', origin: 'human',
            subject: {kind: 'paper', id: itemLeftId},
            predicate: {kind: 'concept', id: conceptId},
          }],
        },
        expectedRevision: rev3,
      }, 'req-nal-mut-3');
      assert.equal(addStmt.ok, true, addStmt.ok ? '' : JSON.stringify(addStmt.error));
      assert.equal((addStmt.value as {statements: {id: string}[]}).statements.some(s => s.id === 'stmt-1'), true);

      const staleMut = await callOp(context, litKey, LITERATURE_NAL_MUTATION_CAPABILITY, 'mutate_runtime_nal_network', {
        mutation: {kind: 'delete_statement', id: 'stmt-1'},
        expectedRevision: rev1,
      }, 'req-nal-mut-stale');
      assert.equal(staleMut.ok, false);
      assert.equal(staleMut.error.code, 'conflict');

      // 41-42. attach_runtime_pdf_path & reveal_runtime_attachments_in_file_manager
      const pdfFile1 = path.join(root, 'attached-paper.pdf');
      await writeFile(pdfFile1, '%PDF-1.7\n%real-attached-pdf\n');
      const attached = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'attach_runtime_pdf_path', {
        itemId: newItemId, path: pdfFile1,
      }, 'req-attach-pdf-1');
      assert.equal(attached.ok, true, attached.ok ? '' : JSON.stringify(attached.error));
      const newAttId = (attached.value as {id: string; displayName: string}).id;
      assert.equal((attached.value as {displayName: string}).displayName, 'attached-paper.pdf');

      const dupAttach = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'attach_runtime_pdf_path', {
        itemId: newItemId, path: pdfFile1,
      }, 'req-attach-pdf-dup');
      assert.equal(dupAttach.ok, false);
      assert.equal(dupAttach.error.code, 'conflict');

      const revealed = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'reveal_runtime_attachments_in_file_manager', {
        attachmentIds: [newAttId],
      });
      assert.equal(revealed.ok, true, revealed.ok ? '' : JSON.stringify(revealed.error));
      assert.equal(revealedPaths.length, 1);
      assert.equal(revealedPaths[0]?.length, 1);

      // 43. start_runtime_pdf_import (1 valid PDF + 1 corrupt non-PDF)
      const pdfImportOk = path.join(root, 'batch-good.pdf');
      const pdfImportBad = path.join(root, 'batch-corrupt.pdf');
      await writeFile(pdfImportOk, '%PDF-1.7\n%batch-import-content\n');
      await writeFile(pdfImportBad, 'not a pdf file');
      const pdfJob = await callOp(context, litKey, LITERATURE_PDF_IMPORT_CAPABILITY, 'start_runtime_pdf_import', {
        candidates: [
          {
            path: pdfImportOk,
            draft: {
              id: null, itemType: 'journalArticle', title: 'Batch PDF Paper', abstractText: '', issuedYear: 2026,
              containerTitle: '', conferenceName: '', proceedingsTitle: '', place: '', volume: '', issue: '',
              pages: '', doi: '', url: '', language: 'en', bibtexKey: 'batchpdf2026', rawBibtex: null,
              creators: [], tags: ['PDFBatch'], sourceKind: 'pdf_filename',
            },
          },
          {
            path: pdfImportBad,
            draft: {
              id: null, itemType: 'journalArticle', title: 'Corrupt PDF', abstractText: '', issuedYear: null,
              containerTitle: '', conferenceName: '', proceedingsTitle: '', place: '', volume: '', issue: '',
              pages: '', doi: '', url: '', language: '', bibtexKey: '', rawBibtex: null,
              creators: [], tags: [], sourceKind: 'pdf_filename',
            },
          },
        ],
      }, 'req-pdf-batch-1');
      assert.equal(pdfJob.ok, true, pdfJob.ok ? '' : JSON.stringify(pdfJob.error));
      const pdfJobVal = pdfJob.value as {state: string; results: {state: string; itemId: string | null}[]};
      assert.equal(pdfJobVal.state, 'completed_with_errors');
      assert.deepEqual(pdfJobVal.results.map(x => x.state), ['imported', 'failed']);
      assert.ok(pdfJobVal.results[0]?.itemId);

      // 44. preview_runtime_doi_metadata (via core.http.getMetadata against local loopback CSL-JSON server)
      const doiServer = createServer((_req, res) => {
        res.writeHead(200, {'Content-Type': 'application/vnd.citationstyles.csl+json'});
        res.end(JSON.stringify({
          type: 'article-journal',
          title: 'Loopback DOI Paper',
          author: [{family: 'Aspect', given: 'Alain'}],
          issued: {'date-parts': [[2022]]},
          'container-title': 'Physical Review Letters',
          DOI: '10.1103/physrevlett.129.000001',
        }));
      });
      await new Promise<void>(resolve => doiServer.listen(0, '127.0.0.1', () => resolve()));
      try {
        const addr = doiServer.address();
        assert.ok(addr && typeof addr === 'object');
        const doiPreview = await callOp(context, litKey, LITERATURE_DOI_PREVIEW_CAPABILITY, 'preview_runtime_doi_metadata', {
          doi: '10.1103/PhysRevLett.129.000001',
          itemId: null,
          resolverBaseUrl: `http://127.0.0.1:${addr.port}`,
        }, 'req-doi-preview-1');
        assert.equal(doiPreview.ok, true, doiPreview.ok ? '' : JSON.stringify(doiPreview.error));
        const previewVal = doiPreview.value as {id: string; sourceReference: string; draft: {title: string; issuedYear: number}};
        assert.equal(previewVal.sourceReference, '10.1103/physrevlett.129.000001');
        assert.equal(previewVal.draft.title, 'Loopback DOI Paper');
        assert.equal(previewVal.draft.issuedYear, 2022);
      } finally {
        await new Promise<void>(resolve => doiServer.close(() => resolve()));
      }

      // 45. capture_runtime_research_concept_usage (create_new + definition claim + term usage)
      const captured = await callOp(context, litKey, LITERATURE_CONCEPTS_CAPABILITY, 'capture_runtime_research_concept_usage', {
        draft: {
          anchorId,
          termText: 'Quantum Nonlocality',
          language: 'en',
          usageText: 'Nonlocality violates local hidden variable theories.',
          resolution: {
            kind: 'create_new',
            concept: {
              label: 'Quantum Nonlocality',
              explanation: 'Correlations beyond classical local realism.',
              disambiguation: 'Physics',
              domain: 'Physics',
              tradition: 'Quantum',
              period: '1964',
              changeReason: 'selection_capture',
            },
            definitionStatement: 'Quantum nonlocality refers to correlations violating Bell inequalities.',
          },
        },
      }, 'req-capture-usage-1');
      assert.equal(captured.ok, true, captured.ok ? '' : JSON.stringify(captured.error));
      const capturedVal = captured.value as {term: {text: string}; concept: {label: string}; usage: {anchorId: string}; definitionClaim: {statement: string}};
      assert.equal(capturedVal.term.text, 'Quantum Nonlocality');
      assert.equal(capturedVal.concept.label, 'Quantum Nonlocality');
      assert.equal(capturedVal.usage.anchorId, anchorId);
      assert.ok(capturedVal.definitionClaim.statement.includes('Bell'));

      // 46-47. merge_runtime_duplicate_candidate & undo_runtime_merge_operation (moves attachments/projects/NAL, then restores!)
      const mergeCandId = uuid('e');
      await store.query(async db => {
        await db.run(
          "insert into duplicate_candidates(id,left_item_id,right_item_id,reason,confidence,decision,created_at) values(?1,?2,?3,'title_year',0.95,null,?4)",
          [mergeCandId, itemLeftId, itemRightId, at],
        );
      });
      const mergedOp = await callOp(context, litKey, LITERATURE_DUPLICATE_MERGE_CAPABILITY, 'merge_runtime_duplicate_candidate', {
        candidateId: mergeCandId, survivorItemId: itemLeftId,
      }, 'req-merge-1');
      assert.equal(mergedOp.ok, true, mergedOp.ok ? '' : JSON.stringify(mergedOp.error));
      const newMergeOpId = (mergedOp.value as {id: string; state: string}).id;
      assert.equal((mergedOp.value as {state: string}).state, 'applied');

      const undoneOp = await callOp(context, litKey, LITERATURE_DUPLICATE_UNDO_CAPABILITY, 'undo_runtime_merge_operation', {
        operationId: newMergeOpId,
      }, 'req-undo-merge-1');
      assert.equal(undoneOp.ok, true, undoneOp.ok ? '' : JSON.stringify(undoneOp.error));
      await store.query(async db => {
        const opRow = await db.get<{state: string}>('select state from merge_operations where id = ?1', newMergeOpId);
        assert.equal(opRow?.state, 'undone');
        const candRow = await db.get<{decision: string | null}>('select decision from duplicate_candidates where id = ?1', mergeCandId);
        assert.equal(candRow?.decision, null);
      });
    } finally {
      await dataService.shutdown();
      await store.sharedAgentConnection().close();
    }
  }

  // Phase 2: cold reopen verifies persistence across both plugins and receipt replay.
  {
    const {dataService, store, context, litKey} = await openRuntime();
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
      await dataService.shutdown();
      await store.sharedAgentConnection().close();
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
  await projection.close();
  await rm(root, {recursive: true, force: true});
}
