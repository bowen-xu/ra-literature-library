/** Shared harness of the literature backend acceptance runs: an isolated Core
 * profile with the built literature and writing packages and no native
 * operation service, so every operation runs inside the package's own
 * PluginBackend. Data is synthetic and lives under a fresh directory in
 * `/tmp`. */
import assert from 'node:assert/strict';
import {cp, mkdir, mkdtemp, readFile, writeFile} from 'node:fs/promises';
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
import {attachPluginData, type RuntimePluginPlatform} from '../../../../ra-workbench/services/core/src/app/runtime-plugins.mts';
import {dispatchPluginOperation} from '../../../../ra-workbench/services/core/src/runtime-plugins/host-operations/index.mts';
import {openNoteProjectionRuntime} from '../../../../ra-workbench/services/core/src/notes/catalog/node-runtime.mts';
import {LITERATURE_ADOPTED_TABLES, LITERATURE_BACKEND_OPERATIONS} from '../../backend/src/plugin-data-declaration.mts';

export const literatureRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const writingRoot = path.resolve(literatureRoot, '../ra-writing-projects');
export const uuid = (digit: string) => `${digit.repeat(8)}-0000-4000-8000-${digit.repeat(12)}`;
export const projectId = uuid('0');
export const itemLeftId = uuid('1');
export const itemRightId = uuid('2');
export const itemMergedId = uuid('3');
export const attachmentId = uuid('4');
export const dupCandidateId = uuid('5');
export const mergeOpId = uuid('6');
export const anchorId = uuid('7');
export const matrixId = uuid('8');
export const notePageId = uuid('9');
export const noteBlockId = uuid('a');
export const conceptId = uuid('b');
export const termId = uuid('c');
export const contentSha = 'a'.repeat(64);
export const at = '2026-12-01T00:00:00.000Z';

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

/** Dispatches one operation the way the Workbench gateway does. */
export async function callOp(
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
    if (reply.result.kind === 'bytes') {
      return {ok: true as const, value: new Uint8Array(reply.result.bytes)};
    }
    assert.equal(reply.result.kind, 'json');
    return {ok: true as const, value: JSON.parse(Buffer.from(reply.result.bytes).toString('utf8')) as unknown};
  }
  if (reply.error.kind === 'declared') {
    return {ok: false as const, error: JSON.parse(Buffer.from(reply.error.bytes).toString('utf8')) as Record<string, unknown>};
  }
  throw new Error(`Unexpected runtime error for ${operation}: ${JSON.stringify(reply.error)}`);
}

/** Copies both plugins' last built packages into the profile's plugin directory. */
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
  assert.deepEqual(litManifest.backend, {protocolVersion: 2, entry: 'backend/main.mjs'});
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

/** The rows the acceptance starts from. */
export async function seedFixtureData(store: AppStore): Promise<void> {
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

export interface Profile {
  readonly root: string;
  readonly dataDir: string;
  readonly packagesDir: string;
  /** Every list of files the package asked Core to reveal. */
  readonly revealedPaths: string[][];
}

/** A fresh profile directory with both built packages. */
export async function createProfile(): Promise<Profile> {
const root = await mkdtemp(path.join('/tmp', 'ra-literature-backend-'));
const projection = await openNoteProjectionRuntime();
const dataDir = path.join(root, 'data');
const packagesDir = path.join(root, 'packages');
await mkdir(dataDir, {recursive: true});
await mkdir(packagesDir, {recursive: true});
await stageBothBuiltPlugins(packagesDir);
  return {root, dataDir, packagesDir, revealedPaths: []};
}

export interface Runtime {
  readonly dataService: PluginDataService;
  readonly catalog: RuntimePluginCatalog;
  readonly store: AppStore;
  /** What the composition reported about the packages' Agent sections. */
  readonly reports: readonly string[];
  readonly context: CommandContext;
  /** The literature package's content-addressed key. */
  readonly litKey: string;
  readonly litSchema: ReturnType<AppStore['pluginSchema']>;
  readonly writingSchema: ReturnType<AppStore['pluginSchema']>;
  /** Shuts the store, the plugin backends and the catalog down. The profile stays. */
  close(): Promise<void>;
}

/** Opens the profile's store and plugin data service. Opening the same
 * profile again is a cold reopen. With `compose`, the store is opened with what the
 * application composes from the built packages at start (`attachPluginData`): their
 * data, Agent tools, context sources and kinds of submission. */
export async function openRuntime(profile: Profile, options: {readonly compose?: boolean} = {}): Promise<Runtime> {
  const {root, dataDir, packagesDir, revealedPaths} = profile;
  const projection = await openNoteProjectionRuntime();
  const catalog = new RuntimePluginCatalog(packagesDir);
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
  const reports: string[] = [];
  // The scheme handler of the composition is never asked anything by these runs.
  const platform = {protocol: {handle() {}}, resourceDirectory: async () => path.join(root, 'resources'),
    appDataDirectory: async () => dataDir, resolveAsset: async () => null, configuredHeaders: undefined,
    report(message: string) {reports.push(message);}} as unknown as RuntimePluginPlatform;
  const composed = options.compose === true ? await attachPluginData({platform, catalog, pluginData: dataService}, {...sources(), noteProjectionRuntime: projection}) : undefined;
  const store = await AppStore.openWithPaths(
    {dataDirectory: dataDir, agentConfigurationDirectory: path.join(root, 'configuration')},
    AppStorePorts.withEvents(new RuntimeEvents(() => {}), composed ?? {
      ...sources(),
      noteProjectionRuntime: projection,
      pluginData: [litData, writingData],
      pluginDataSelectionComplete: true,
      pluginDataSelectionConflicts: [],
    }),
  );
  dataService.attach(store);
  const litSchema = store.pluginSchema('literature_library');
  const writingSchema = store.pluginSchema('writing_projects');
  assert.equal(litSchema?.kind, 'ready', litSchema?.kind === 'refused' ? `${litSchema.error.code}: ${JSON.stringify(litSchema.error.details)}` : 'ready');
  assert.equal(writingSchema?.kind, 'ready', writingSchema?.kind === 'refused' ? `${writingSchema.error.code}: ${JSON.stringify(writingSchema.error.details)}` : 'ready');
  assert.ok(litSchema.hostTriggers.length >= 23, `unexpected hostTriggers: ${litSchema.hostTriggers.join(', ')}`);
  const context = buildCommandContext(root, catalog, dataService);
  return {
    dataService, catalog, store, context, reports, litKey: litPkg.packageKey, litSchema, writingSchema,
    close: async () => {
      await dataService.shutdown();
      await store.sharedAgentConnection().close();
      await projection.close();
      // The staged writing preview session belongs to the catalog; without
      // this its owner lock stays open until garbage collection.
      await catalog[Symbol.asyncDispose]();
    },
  };
}
