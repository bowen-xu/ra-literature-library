// End-to-end acceptance of the context resource search over the built literature and writing
// packages (plan 6.5, second slice). Core asks each package for the kinds it declares a search
// for — the papers of the literature package, the manuscript files of the writing package —
// before it takes its own connection, and reads only the notes itself. The same store without
// providers runs Core's own SQL, the search as it always was: for every query below the two
// answer the same, before and after a cold reopen.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {readFile, rm} from 'node:fs/promises';
import path from 'node:path';
import type {Connection} from '../../../../ra-workbench/services/core/src/storage/connection.mts';
import type {AppStore} from '../../../../ra-workbench/services/core/src/storage/app-store.mts';
import type {AgentModelResolver} from '../../../../ra-workbench/services/core/src/ai/agent-configuration.mts';
import {prepare as prepareContextSubmission, Error as ContextPrepareError} from '../../../../ra-workbench/services/core/src/agent/context-session/prepare-status.mts';
import {applyChecked} from '../../../../ra-workbench/services/core/src/agent/repository/input-queue.mts';
import {insertIn as insertSubmission, read as readSubmission} from '../../../../ra-workbench/services/core/src/agent/repository/submissions.mts';
import {agentDecideTextPatch as decideUser, decide as decideNote} from '../../../../ra-workbench/services/core/src/agent/text-tools/decisions.mts';
import {agentResolveNoteTextPatch as resolveNote} from '../../../../ra-workbench/services/core/src/agent/text-tools/note-review/index.mts';
import {ResourceTools} from '../../../../ra-workbench/services/core/src/agent/context-session/resource-tools.mts';
import {Flow} from '../../../../ra-workbench/services/core/src/ai/structured-resource-validation/flow.mts';
import {searchResources, prepareContext} from '../../../../ra-workbench/services/core/src/agent/context-session/index.mts';
import {recommend} from '../../../../ra-workbench/services/core/src/agent/context-session/recommendation.mts';
import {labelWithScope, grants} from '../../../../ra-workbench/services/core/src/agent/context-session/resource-grants.mts';
import {StructuredBackend} from '../../../../ra-workbench/services/core/src/agent/text-tools/structured.mts';
import type {NoteTraceBinding} from '../../../../ra-workbench/services/core/src/runtime-plugins/literature-trace/binding.mts';
import {TEMPLATE_CATALOG_ID} from '../../../../ra-workbench/services/core/src/agent/context-session/structured.mts';
import * as structuredResources from '../../../../ra-workbench/services/core/src/structured-resources/index.mts';
import * as hbsSources from '../../../../ra-workbench/services/core/tests/original/hbs-storage/test-sources.mts';
import {NoteBackend} from '../../../../ra-workbench/services/core/src/agent/text-tools/note.mts';
import {insertReadingFixture} from '../../../../ra-workbench/services/core/tests/original/notes/context-fixture.mts';
import {labelIdentity} from '../../../../ra-workbench/services/core/src/agent/context-session/label-questions.mts';
import {observeInventory} from '../../../../ra-workbench/services/core/src/agent/context-session/inventory-questions.mts';
import {authorize as authorizeStructured, attempt as attemptStructured, Cache as StructuredCache} from '../../../../ra-workbench/services/core/src/runtime-plugins/literature-trace/service/structured-source/worker.mts';
import type {PaperContextResources} from '../../../../ra-workbench/services/core/src/runtime-plugins/literature-context.mts';
import {Error as ContextError} from '../../../../ra-workbench/services/core/src/agent/context-session/error.mts';
import {ContextSourceProviders} from '../../../../ra-workbench/services/core/src/agent/context-session/source-providers.mts';
import {saveConfiguration, saveConfigurationProven, readConfigurationEnvironment, readConfigurationSaveStatus, readIn as readConfigurationIn, observeStoredConfiguration} from '../../../../ra-workbench/services/core/src/agent/context-session/configuration.mts';
import {paperGrants} from '../../../../ra-workbench/services/core/src/ai/structured-generation.mts';
import {AiError} from '../../../../ra-workbench/services/core/src/ai/error.mts';
import {PaperContextSnapshot} from '../../../../ra-workbench/services/core/src/ai/paper-reading-contracts.mts';
import type {PaperAnalysisWorkflow} from '../../../../ra-workbench/services/core/src/ai/paper-analysis-contracts.mts';
import {StructuredGenerationFacts} from '../../../../ra-workbench/services/core/src/ai/structured-generation-support.mts';
import {capture as captureAnalysis} from '../../../../ra-workbench/services/core/src/runtime-plugins/literature-trace/service/analysis-workflow/attempt/source.mts';
import {structuredResourceImportStartup} from '../../../../ra-workbench/services/core/src/structured-resources/commands.mts';
import {LiteratureTraceService} from '../../../../ra-workbench/services/core/src/runtime-plugins/literature-trace/service.mts';
import {RuntimePluginCatalog} from '../../../../ra-workbench/services/core/src/runtime-plugins/index.mts';
import {ContextConfigurationFailure, ContextConfigurationIntent} from '../../../../ra-workbench/services/core/src/data-interface/sql-immediate/context-configuration.mts';
import {SqlImmediateFailure} from '../../../../ra-workbench/services/core/src/data-interface/sql-immediate/types.mts';
import {source as writingFixture} from '../../../../ra-workbench/services/core/tests/original/writing-resources/test-sources.mts';
import {fixture as writingBindingFixture} from '../../../../ra-workbench/services/core/tests/contracts/writing-context-orchestration-fixture.mts';
import {fixture as prepareFixture, intent as prepareIntent} from '../../../../ra-workbench/services/core/tests/contracts/context-prepare-replay-fixture.mts';
import {fileMention} from '../../../../ra-workbench/services/core/tests/original/agent/context-session-original/prepare-status-original-fixture.mts';
import {LITERATURE_BACKEND_OPERATIONS, LITERATURE_CATALOG_READ_CAPABILITY} from '../../backend/src/plugin-data-declaration.mts';
import {at, attachmentId, callOp, contentSha, createProfile, itemLeftId, openRuntime, projectId, seedFixtureData} from './literature-backend-harness.mts';

const id = (tag: string) => `${tag.padStart(8, '0')}-0000-4000-8000-${tag.padStart(12, '0')}`;
const DRAFT = id('a6'), NOTE = id('a8'), PREPRINT = id('a1'), WRITING_CONVERSATION = id('bc'), GENERAL_CONVERSATION = id('c0'), GENERAL_OPERATION = id('c1');

/** Rows of the two asked kinds, beside the ones the harness seeds, each next to a state the search keeps out. */
async function seedSearchRows(store: AppStore): Promise<void> {
  const guard = await store.connection();
  try {
    const db = guard.raw;
    const item = (tag: string, title: string, trashed = false) => db.run("insert into bibliographic_items(id,item_type,title,created_at,updated_at,trashed_at) values(?1,'journalArticle',?2,?3,?3,?4)",
      [id(tag), title, at, trashed ? at : null]);
    const attachment = (tag: string, item_: string, name: string, kind = 'pdf') => db.run("insert into attachments(id,item_id,content_sha256,display_name,attachment_kind,created_at) values(?1,?2,?3,?4,?5,?6)",
      [id(tag), item_, contentSha, name, kind, at]);
    // A second PDF of the first item; an item in the trash with a PDF; an item whose only attachment is not a PDF.
    await attachment('a1', itemLeftId, 'left-preprint.pdf');
    await item('a2', 'Trashed Paper', true); await attachment('a3', id('a2'), 'trashed.pdf');
    await item('a4', 'Snapshot Only'); await attachment('a5', id('a4'), 'snapshot.html', 'html');
    const manuscript = (tag: string, title: string, status: string) => db.run("insert into manuscripts(id,project_id,title,status,created_at,updated_at) values(?1,?2,?3,?4,?5,?5)",
      [id(tag), projectId, title, status, at]);
    const file = (manuscript: string, path: string, kind: string) => db.run("insert into manuscript_files(manuscript_id,relative_path,file_kind,byte_size,sha256,modified_at) values(?1,?2,?3,8,?4,?5)",
      [id(manuscript), path, kind, contentSha, at]);
    // A draft with files of several kinds, and an archived draft whose files the search keeps out.
    await manuscript('a6', 'Zephyr Draft', 'active');
    for (const [relativePath, kind] of [['chapters/main.tex', 'tex'], ['draft.sty', 'style'], ['figure.png', 'image'], ['notes.md', 'other'], ['refs.bib', 'bib']] as const) await file('a6', relativePath, kind);
    await manuscript('a7', 'Zephyr Archived Draft', 'archived'); await file('a7', 'main.tex', 'tex');
    await db.run("insert into note_pages(id,title,created_at,updated_at) values(?1,'Zephyr note',?2,?2)", [NOTE, at]);
  } finally {
    await guard.close();
  }
}

/** Every SELECT text Core's connection runs (`all`) or prepares for a package's
 * statement (`prepare`), in order, while this is installed. */
function selects(store: AppStore): {readonly seen: () => readonly string[]; readonly restore: () => void} {
  const seen: string[] = [], connect = store.connection.bind(store), originals = new Map<Connection, {all: Connection['all']; prepare: Connection['prepare']}>();
  store.connection = async () => {
    const guard = await connect(), raw = guard.raw;
    if (!originals.has(raw)) {
      const all = raw.all.bind(raw), prepare = raw.prepare.bind(raw);
      originals.set(raw, {all: raw.all, prepare: raw.prepare});
      raw.all = async <T,>(sql: string, ...values: unknown[]) => {seen.push(sql); return all<T>(sql, ...values);};
      raw.prepare = (sql: string, options?: Parameters<Connection['prepare']>[1]) => {seen.push(sql); return prepare(sql, options);};
    }
    return guard;
  };
  return {seen: () => seen, restore: () => {store.connection = connect; for (const [raw, methods] of originals) {raw.all = methods.all; raw.prepare = methods.prepare;}}};
}

// The notes Core still reads itself, as it always did.
const CORE_NOTES = "select id,title from note_pages where status='active' and instr(lower(title),lower(?1))>0 order by updated_at desc limit 60";
/** The queries the two paths must answer alike: by case, by file name, with SQL wildcard characters, accented, empty, and matching nothing. */
const QUERIES = ['left', 'LEFT', 'paper', 'original.pdf', 'draft', 'main.tex', 'zephyr', 'note', '', '%', '_', 'é', 'nothing matches here'];
/** One row as the search returns it: its kind, identity, and label. */
const shape = (rows: Awaited<ReturnType<typeof searchResources>>) => rows.map(row => {
  const resource = row.resource;
  return [resource.kind, resource.resourceId, 'attachmentId' in resource ? resource.attachmentId : null, 'path' in resource ? resource.path : null, row.label];
});

const profile = await createProfile();
// The two packages' own statements, as the built packages the profile stages declare them.
const statement = (plugin: string, file: string) => readFile(path.join(profile.packagesDir, plugin, 'data', file), 'utf8');
const PACKAGE_PAPERS = await statement('literature_library', 'catalog-context-search.v1.sql'), PACKAGE_FILES = await statement('writing_projects', 'project-context-file-search.v1.sql');
let contextEpoch = '';
try {
  const runtime = await openRuntime(profile, {compose: true});
  try {
    const {store, context, litKey} = runtime;
    await seedFixtureData(store);
    await seedSearchRows(store);
    const providers = store.contextSourceProviders();
    assert.ok(providers, 'the composition offers the packages for the kinds they declare');
    assert.deepEqual([providers.provider('paper')?.pluginId, providers.provider('paper')?.search, providers.provider('paper')?.operation,
      providers.provider('manuscriptFile')?.pluginId, providers.provider('manuscriptFile')?.operation, providers.provider('manuscriptFile')?.search],
    ['literature_library', 'search_context_papers', undefined, 'writing_projects', 'read_context_source', 'search_context_manuscript_files']);
    // The operation is declared, and is served by the package's backend.
    assert.deepEqual(LITERATURE_BACKEND_OPERATIONS.filter(operation => operation.name === 'search_context_papers'),
      [{name: 'search_context_papers', capability: LITERATURE_CATALOG_READ_CAPABILITY, access: 'read'}]);
    // With the packages offered, Core's own connection reads the notes alone, once per search.
    const own = store.withContextSourceProviders(undefined), asked = new Map<string, Awaited<ReturnType<typeof searchResources>>>();
    const spy = selects(store);
    try {
      for (const query of QUERIES) asked.set(query, await searchResources(store, query));
    } finally {
      spy.restore();
    }
    // Each search asks the literature package once, then the writing package, and only then reads the notes in Core's own connection;
    // Core's own search over the item, attachment and manuscript tables does not run while the packages are offered.
    assert.deepEqual(spy.seen(), QUERIES.flatMap(() => [PACKAGE_PAPERS, PACKAGE_FILES, CORE_NOTES]));
    // For every query the two paths answer the same.
    for (const query of QUERIES) assert.deepEqual(asked.get(query), await searchResources(own, query), query);
    // Papers by the item's recency and the attachment's identity, the note, the files by path; the trash, the non-PDF, the archived draft and the other file kinds are left out.
    assert.deepEqual(shape(await searchResources(store, 'left')), [
      ['paper', itemLeftId, PREPRINT, null, 'Left Paper · left-preprint.pdf'], ['paper', itemLeftId, attachmentId, null, 'Left Paper · original.pdf']]);
    assert.deepEqual(shape(await searchResources(store, 'zephyr')), [
      ['note', NOTE, null, null, '笔记 · Zephyr note'],
      ['manuscriptFile', DRAFT, null, 'chapters/main.tex', 'Zephyr Draft · chapters/main.tex'],
      ['manuscriptFile', DRAFT, null, 'draft.sty', 'Zephyr Draft · draft.sty'],
      ['manuscriptFile', DRAFT, null, 'refs.bib', 'Zephyr Draft · refs.bib']]);
    // The question as Core asks it, answered by the package's operation alone; another kind is not this package's to answer.
    const question = (query: string, kind = 'paper') => ({request: {question: 'search', kind, query}});
    const answered = await callOp(context, litKey, LITERATURE_CATALOG_READ_CAPABILITY, 'search_context_papers', question('left'));
    assert.equal(answered.ok, true);
    assert.deepEqual(answered.ok ? answered.value : null, {candidates: [
      {resource: {kind: 'paper', resourceId: itemLeftId, attachmentId: PREPRINT, pageIndex: null}, label: 'Left Paper · left-preprint.pdf'},
      {resource: {kind: 'paper', resourceId: itemLeftId, attachmentId: attachmentId, pageIndex: null}, label: 'Left Paper · original.pdf'}]});
    const refused = await callOp(context, litKey, LITERATURE_CATALOG_READ_CAPABILITY, 'search_context_papers', question('left', 'manuscriptFile'));
    assert.equal(refused.ok, false);
    assert.equal(refused.ok ? '' : (refused.error.code ?? ''), 'unavailable');
    // A query past its bound is refused by Core before any package is asked.
    await assert.rejects(searchResources(store, 'x'.repeat(513)), (cause: unknown) => cause instanceof Error && (cause as {kind?: string}).kind === 'InvalidInput');
    // Recommendations are labelled by the packages on their own SQL connection.
    // Both candidate and enclosing group are compared with the original route.
    const paper = {label: 'candidate', resource: {kind: 'paper' as const, resourceId: itemLeftId, attachmentId, pageIndex: null}};
    const manuscript = {label: 'candidate', resource: {kind: 'manuscriptFile' as const, resourceId: DRAFT, path: 'chapters/main.tex'}};
    // The uncomposed baseline has no writing resource source, so both routes
    // otherwise refuse the existing dynamic-group validation. The original
    // fixture supplies only that Core validation port, not the package answers.
    store.workspaceResourceSource = () => writingFixture();
    own.workspaceResourceSource = () => writingFixture();
    const baselinePaper = await recommend(own, paper), baselineManuscript = await recommend(own, manuscript);
    // A partial upgrade cannot change error ordering: it keeps the whole old route
    // and must not ask the one available label operation.
    const partial = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
      {kind: 'paper', label: 'label', labelCapability: 'sample.label'},
    ]}], async () => assert.fail('partial label pair must not be asked')).providers;
    assert.ok(partial);
    assert.deepEqual(await recommend(store.withContextSourceProviders(partial), paper), baselinePaper);
    const originalConnection = store.connection.bind(store), seenGets: string[] = [];
    const savedGet = new Map<Connection, Connection['get']>();
    store.connection = async () => {
      const guard = await originalConnection(), db = guard.raw;
      if (!savedGet.has(db)) {
        const get = db.get.bind(db); savedGet.set(db, db.get);
        db.get = async <T,>(statement: string, ...parameters: unknown[]) => {seenGets.push(statement); return get<T>(statement, ...parameters);};
      }
      return guard;
    };
    try {
      assert.deepEqual(await recommend(store, paper), baselinePaper);
      assert.deepEqual(await recommend(store, manuscript), baselineManuscript);
      assert.ok(!seenGets.some(sql => /select (?:a\.display_name|title as label|f\.relative_path as label)/.test(sql)), 'the routed path did not run Core label SQL');
    } finally {
      store.connection = originalConnection;
      for (const [db, get] of savedGet) db.get = get;
    }
    assert.equal((await recommend(store, paper)).label, 'Left Paper');
    assert.deepEqual(await recommend(store, {...paper, resource: {...paper.resource, attachmentId: null}}),
      await recommend(own, {...paper, resource: {...paper.resource, attachmentId: null}}));
    assert.equal((await recommend(store, manuscript)).label, 'Zephyr Draft');
    await assert.rejects(recommend(store, {...paper, resource: {...paper.resource, attachmentId: id('a5')}}),
      cause => cause instanceof ContextError && cause.kind === 'SourceUnavailable');
    await assert.rejects(recommend(store, {...manuscript, resource: {...manuscript.resource, path: '../outside.tex'}}),
      cause => cause instanceof ContextError && cause.kind === 'InvalidInput');
    // A managed configuration save must ask for this leaf before its transaction,
    // then validate and replay without reading the domain label in Core.
    const conversation = id('b1'), operation = id('b2');
    const seedGuard = await store.connection();
    try {await seedGuard.raw.run("insert into agent_conversations(id,title) values(?1,'Context')", [conversation]);} finally {await seedGuard.close();}
    const environment = await readConfigurationEnvironment(store, {operationId: operation, conversationId: conversation});
    contextEpoch = environment.epoch;
    const config = new ContextConfigurationIntent(operation, conversation, environment.epoch, 0n,
      {schemaVersion: 1, persistent: [paper], temporary: []});
    const connection = await store.connection(), raw = connection.raw, originalGet = raw.get.bind(raw), rawGet = raw.get;
    const observed: string[] = [];
    raw.get = async <T,>(sql: string, ...parameters: unknown[]) => {observed.push(sql); return originalGet<T>(sql, ...parameters);};
    await connection.close();
    try {
      assert.equal((await saveConfigurationProven(store, config)).replayed, false);
      assert.equal((await saveConfigurationProven(store, config)).replayed, true);
      assert.ok(!observed.some(sql => sql.includes('a.display_name as label')), 'configuration queried Core label SQL');
    } finally {raw.get = rawGet;}
    // A provider failure is observed before the transaction but delivered at the
    // original label read, after the transaction has checked epoch and conversation.
    const failing = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
      {kind: 'paper', label: 'label', labelCapability: 'sample.label'},
    ]}], async () => {throw new Error('synthetic provider failure');}).providers;
    assert.ok(failing);
    const failingStore = store.withContextSourceProviders(failing);
    const invalidEpoch = new ContextConfigurationIntent(id('b3'), conversation, id('b4'), 0n, config.state);
    await assert.rejects(saveConfigurationProven(failingStore, invalidEpoch), cause => cause instanceof ContextConfigurationFailure
      && cause.original instanceof SqlImmediateFailure && cause.original.kind === 'Conflict' && cause.original.diagnostic()?.safeCause === 'data_epoch_changed');
    const noConversation = new ContextConfigurationIntent(id('b5'), id('b6'), environment.epoch, 0n, config.state);
    await assert.rejects(saveConfigurationProven(failingStore, noConversation), cause => cause instanceof ContextConfigurationFailure
      && cause.original instanceof ContextError && cause.original.kind === 'ConversationUnavailable');
    const providerFailure = new ContextConfigurationIntent(id('b7'), conversation, environment.epoch, 1n, config.state);
    await assert.rejects(saveConfigurationProven(failingStore, providerFailure), cause => cause instanceof ContextConfigurationFailure
      && cause.original instanceof SqlImmediateFailure && cause.original.kind === 'Unavailable');
    assert.equal((await readConfigurationSaveStatus(store, providerFailure)).type, 'noSqlReceipt');
    const afterFailure = await readConfigurationEnvironment(store, {operationId: id('bb'), conversationId: conversation});
    assert.equal(afterFailure.configuration?.revision, 1n);
    assert.deepEqual(afterFailure.configuration?.state, config.state);
    // Replays also revalidate resource existence as the original transaction did.
    await assert.rejects(saveConfigurationProven(failingStore, config), cause => cause instanceof ContextConfigurationFailure
      && cause.original instanceof SqlImmediateFailure && cause.original.kind === 'Unavailable');
    // A caller cannot replace the selected identity while the package is answering.
    let entered!: () => void, release!: () => void;
    const arrived = new Promise<void>(resolve => {entered = resolve;});
    const gate = new Promise<void>(resolve => {release = resolve;});
    const delayed = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'b'.repeat(64), contextSources: [
      {kind: 'paper', label: 'label', labelCapability: 'sample.label'},
    ]}], async input => {entered(); await gate; return {resource: (input.question as {resource: unknown}).resource, label: 'from package'};}).providers;
    assert.ok(delayed);
    const mutableState = {schemaVersion: 1, persistent: [structuredClone(paper)], temporary: []};
    const delayedSave = new ContextConfigurationIntent(id('b8'), conversation, environment.epoch, 1n, mutableState);
    const pending = saveConfigurationProven(store.withContextSourceProviders(delayed), delayedSave);
    await arrived;
    mutableState.persistent[0]!.resource.resourceId = id('a2');
    release();
    assert.equal((await pending).replayed, false);
    const after = await readConfigurationEnvironment(store, {operationId: id('b9'), conversationId: conversation});
    assert.deepEqual(after.configuration?.state, {schemaVersion: 1, persistent: [paper], temporary: []});
    let asks = 0;
    const grouped = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'c'.repeat(64), contextSources: [
      {kind: 'paperGroup', label: 'label', labelCapability: 'sample.label'},
      {kind: 'paper', label: 'label', labelCapability: 'sample.label'},
    ]}], async () => {asks += 1; throw new Error('must keep old group route');}).providers;
    assert.ok(grouped);
    const group = {kind: 'paperGroup', resourceId: itemLeftId, parts: [], newMemberAccess: 'readOnly', groupAccess: 'readOnly'};
    const groupSave = new ContextConfigurationIntent(id('ba'), conversation, environment.epoch, 2n,
      {schemaVersion: 1, persistent: [{label: 'group', resource: group}, paper], temporary: []});
    await assert.rejects(saveConfigurationProven(store.withContextSourceProviders(grouped), groupSave), cause => cause instanceof ContextConfigurationFailure && cause.original instanceof SqlImmediateFailure && cause.original.kind === 'Unavailable');
    assert.equal(asks, 2);
    assert.equal((await saveConfigurationProven(store, groupSave)).replayed, false);
    asks = 0;
    const singleGroupConversation = id('f1');
    const singleGroupGuard = await store.connection();
    try {await singleGroupGuard.raw.run("insert into agent_conversations(id,title) values(?1,'Group context')", [singleGroupConversation]);} finally {await singleGroupGuard.close();}
    const singleGroup = {kind: 'paperGroup' as const, resourceId: itemLeftId, parts: [], newMemberAccess: 'readOnly' as const, groupAccess: 'readOnly' as const};
    const singleGroupState = {schemaVersion: 1, persistent: [{label: 'group', resource: singleGroup}], temporary: []};
    const singleGroupSave = new ContextConfigurationIntent(id('f2'), singleGroupConversation, environment.epoch, 0n, singleGroupState);
    observed.length = 0;
    raw.get = async <T,>(sql: string, ...parameters: unknown[]) => {observed.push(sql); return originalGet<T>(sql, ...parameters);};
    try {
      assert.equal((await saveConfigurationProven(store, singleGroupSave)).replayed, false);
      assert.equal((await saveConfigurationProven(store, singleGroupSave)).replayed, true);
      assert.ok(!observed.some(sql => sql.includes('select title as label from bibliographic_items')), 'dynamic group configuration queried Core label SQL');
    } finally {raw.get = rawGet;}
    await assert.rejects(saveConfigurationProven(store.withContextSourceProviders(grouped), singleGroupSave), cause => cause instanceof ContextConfigurationFailure
      && cause.original instanceof SqlImmediateFailure && cause.original.kind === 'Unavailable');
    assert.deepEqual((await readConfigurationEnvironment(store, {operationId: id('f8'), conversationId: singleGroupConversation})).configuration?.state, singleGroupState);
    const invalidGroup = {...singleGroup, parts: [{label: 'foreign', resource: {kind: 'note' as const, resourceId: NOTE}, selected: true, access: 'readOnly' as const}]};
    const invalidGuard = await store.connection();
    try {
      for (const answers of [undefined, new Map([[labelIdentity(invalidGroup), new ContextError('Unavailable')]])]) {
        await assert.rejects(labelWithScope(invalidGuard.raw, invalidGroup, null, answers), cause => cause instanceof ContextError && cause.kind === 'InvalidInput');
      }
    } finally {await invalidGuard.close();}
    const beforeInvalid = asks;
    await assert.rejects(saveConfiguration(store.withContextSourceProviders(grouped), {conversationId: singleGroupConversation, expectedRevision: 1n,
      state: {schemaVersion: 1, persistent: [{label: 'group', resource: invalidGroup}], temporary: []}}),
      cause => cause instanceof ContextError && cause.kind === 'InvalidInput');
    assert.equal(asks, beforeInvalid + 1, 'the group label is asked without its invalid override');
    asks = 0;
    const writingGroup = {kind: 'manuscript' as const, resourceId: DRAFT, parts: [], newMemberAccess: 'readOnly' as const, groupAccess: 'readOnly' as const};
    const writingGroupConversation = id('f5');
    const writingGroupGuard = await store.connection();
    try {await writingGroupGuard.raw.run("insert into agent_conversations(id,title) values(?1,'Writing group')", [writingGroupConversation]);} finally {await writingGroupGuard.close();}
    observed.length = 0;
    raw.get = async <T,>(sql: string, ...parameters: unknown[]) => {observed.push(sql); return originalGet<T>(sql, ...parameters);};
    try {
      const result = await saveConfiguration(store, {conversationId: writingGroupConversation, expectedRevision: 0n,
        state: {schemaVersion: 1, persistent: [{label: 'group', resource: writingGroup}], temporary: []}});
      assert.equal(result.revision, 1n);
      assert.ok(!observed.some(sql => sql.includes('select title as label from manuscripts')), 'dynamic writing group queried Core label SQL');
    } finally {raw.get = rawGet;}
    const writingGuard = await store.connection();
    try {await writingGuard.raw.run("insert into agent_conversations(id,title) values(?1,'Writing context')", [WRITING_CONVERSATION]);} finally {await writingGuard.close();}
    const writingIntent = new ContextConfigurationIntent(id('bd'), WRITING_CONVERSATION, environment.epoch, 0n,
      {schemaVersion: 1, persistent: [manuscript], temporary: []});
    observed.length = 0;
    raw.get = async <T,>(sql: string, ...parameters: unknown[]) => {observed.push(sql); return originalGet<T>(sql, ...parameters);};
    try {
      assert.equal((await saveConfigurationProven(store, writingIntent)).replayed, false);
      assert.ok(!observed.some(sql => sql.includes('f.relative_path as label')), 'configuration queried Core writing label SQL');
    } finally {raw.get = rawGet;}
    const generalConversation = GENERAL_CONVERSATION, generalOperation = GENERAL_OPERATION;
    const generalGuard = await store.connection();
    try {await generalGuard.raw.run("insert into agent_conversations(id,title) values(?1,'General context')", [generalConversation]);} finally {await generalGuard.close();}
    const models = {prepare: async () => ({identity: () => ({providerId: 'synthetic', modelId: 'fixture', revision: null}), reasoningEffort: () => null, serviceTier: () => null})} as unknown as AgentModelResolver;
    const groupPrepare = {conversationId: singleGroupConversation, requestId: id('f3'), text: 'Review the group', userInput: [], resources: [singleGroup], retrieval: null, model: null, queue: null};
    observed.length = 0;
    raw.get = async <T,>(sql: string, ...parameters: unknown[]) => {observed.push(sql); return originalGet<T>(sql, ...parameters);};
    try {
      const managed = await prepareContextSubmission(store, models, groupPrepare, environment.epoch);
      assert.equal(managed.status.type, 'committed');
      if (managed.status.type !== 'committed') assert.fail('group submission was not committed');
      assert.equal(JSON.parse(managed.status.result.input.context[0]!.text).label, 'Left Paper');
      const unmanaged = await prepareContext(store, models, {...groupPrepare, conversationId: writingGroupConversation, requestId: id('f4'), resources: [writingGroup]});
      assert.equal(JSON.parse(unmanaged.input.context[0]!.text).label, 'Zephyr Draft');
      assert.ok(!observed.some(sql => sql.includes('select title as label from bibliographic_items') || sql.includes('select title as label from manuscripts')),
        'dynamic group preparation queried Core label SQL');
      const fallback = await prepareContext(own, models, {...groupPrepare, requestId: id('f6')});
      assert.deepEqual(fallback.input.context, managed.status.result.input.context);
      assert.ok(observed.some(sql => sql.includes('select title as label from bibliographic_items')), 'group without provider did not use Core label SQL');
    } finally {raw.get = rawGet;}
    const prepareRequest = {conversationId: generalConversation, requestId: generalOperation, text: 'Review the source', userInput: [], resources: [paper.resource], retrieval: null, model: null, queue: null};
    observed.length = 0;
    raw.get = async <T,>(sql: string, ...parameters: unknown[]) => {observed.push(sql); return originalGet<T>(sql, ...parameters);};
    try {
      const legacyGuard = await store.connection();
      try {
        for (const conversation of [id('e1'), id('e2'), id('e3'), id('e4')]) await legacyGuard.raw.run("insert into agent_conversations(id,title) values(?1,'Legacy configuration')", [conversation]);
      } finally {await legacyGuard.close();}
      for (const [conversation, selection] of [[id('e1'), paper], [id('e2'), manuscript]] as const) {
        observed.length = 0;
        const request = {conversationId: conversation, expectedRevision: 0n, state: {schemaVersion: 1, persistent: [selection], temporary: []}};
        assert.equal((await saveConfiguration(store, request)).revision, 1n);
        assert.ok(!observed.some(sql => sql.includes('a.display_name as label') || sql.includes('f.relative_path as label')), 'legacy configuration queried Core label SQL');
      }
      const legacyState = {schemaVersion: 1, persistent: [paper], temporary: []};
      await assert.rejects(saveConfiguration(failingStore, {conversationId: id('e5'), expectedRevision: 0n, state: legacyState}), cause => cause instanceof ContextError && cause.kind === 'ConversationUnavailable');
      await assert.rejects(saveConfiguration(failingStore, {conversationId: id('e1'), expectedRevision: 0n, state: legacyState}), cause => cause instanceof ContextError && cause.kind === 'Unavailable');
      const afterLegacyFailure = await store.connection();
      try {assert.equal(Number((await afterLegacyFailure.raw.get('select revision from agent_context_configurations where conversation_id=?1', [id('e1')]))?.revision), 1);}
      finally {await afterLegacyFailure.close();}
      const legacyGrouped = {schemaVersion: 1, persistent: [{label: 'group', resource: group}, paper], temporary: []};
      await assert.rejects(saveConfiguration(store.withContextSourceProviders(grouped), {conversationId: id('e3'), expectedRevision: 0n, state: legacyGrouped}), cause => cause instanceof ContextError && cause.kind === 'Unavailable');
      assert.equal(asks, 2);
      assert.equal((await saveConfiguration(store, {conversationId: id('e3'), expectedRevision: 0n, state: legacyGrouped})).revision, 1n);
      asks = 0;
      let legacyEntered!: () => void, legacyRelease!: () => void;
      const legacyArrived = new Promise<void>(resolve => {legacyEntered = resolve;});
      const legacyGate = new Promise<void>(resolve => {legacyRelease = resolve;});
      const legacyDelayed = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'paper', label: 'label', labelCapability: 'sample.label'},
      ]}], async input => {legacyEntered(); await legacyGate; return {resource: (input.question as {resource: unknown}).resource, label: 'frozen'};}).providers;
      assert.ok(legacyDelayed);
      const changingLegacy = {schemaVersion: 1, persistent: [structuredClone(paper)], temporary: []};
      const pendingLegacy = saveConfiguration(store.withContextSourceProviders(legacyDelayed), {conversationId: id('e4'), expectedRevision: 0n, state: changingLegacy});
      await legacyArrived;
      changingLegacy.persistent[0]!.resource.resourceId = id('a2');
      legacyRelease();
      assert.deepEqual((await pendingLegacy).state, legacyState);
      observed.length = 0;
      const first = await prepareContextSubmission(store, models, prepareRequest, environment.epoch);
      assert.equal(first.status.type, 'committed');
      assert.equal(first.status.proof.replayed, false);
      assert.ok(!observed.some(sql => sql.includes('a.display_name as label')), 'preparation queried Core label SQL');
      const neverModel = {prepare: async () => {throw new Error('replay must not prepare a model');}} as unknown as AgentModelResolver;
      const replay = await prepareContextSubmission(failingStore, neverModel, prepareRequest, environment.epoch);
      assert.equal(replay.status.type, 'committed');
      assert.equal(replay.status.proof.replayed, true);
      const failureRequest = {...prepareRequest, requestId: id('c2')};
      await assert.rejects(prepareContextSubmission(failingStore, neverModel, failureRequest, id('c8')), cause => cause instanceof ContextPrepareError
        && cause.original instanceof SqlImmediateFailure && cause.original.kind === 'Conflict' && cause.original.diagnostic()?.safeCause === 'data_epoch_changed');
      await assert.rejects(prepareContextSubmission(failingStore, models, failureRequest, environment.epoch), cause => cause instanceof ContextPrepareError
        && cause.kind === 'Storage' && cause.original instanceof SqlImmediateFailure && cause.original.kind === 'Unavailable');
      const checkGuard = await store.connection();
      try {
        assert.equal(Number((await checkGuard.raw.get('select count(*) as n from data_sql_operation_receipts where operation_id=?1', [failureRequest.requestId]))?.n), 0);
        assert.equal(Number((await checkGuard.raw.get('select count(*) as n from agent_submissions where request_id=?1', [failureRequest.requestId]))?.n), 0);
      } finally {await checkGuard.close();}
      let enteredPreparation!: () => void, releasePreparation!: () => void;
      const arrivedPreparation = new Promise<void>(resolve => {enteredPreparation = resolve;});
      const gatePreparation = new Promise<void>(resolve => {releasePreparation = resolve;});
      const slow = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'd'.repeat(64), contextSources: [
        {kind: 'paper', label: 'label', labelCapability: 'sample.label'},
      ]}], async input => {enteredPreparation(); await gatePreparation; return {resource: (input.question as {resource: unknown}).resource, label: 'frozen'};}).providers;
      assert.ok(slow);
      const changing = {...prepareRequest, requestId: id('c3'), resources: [structuredClone(paper.resource)]};
      const pendingPreparation = prepareContextSubmission(store.withContextSourceProviders(slow), models, changing, environment.epoch);
      await arrivedPreparation;
      changing.resources[0]!.resourceId = id('a2');
      releasePreparation();
      const frozen = await pendingPreparation;
      assert.equal(frozen.status.type, 'committed');
      const anchor = JSON.parse(frozen.status.result.input.context[0]!.anchor!);
      assert.equal(anchor.resource.resourceId, itemLeftId);
      const groupRequest = {...prepareRequest, requestId: id('c4'), resources: [{...group, kind: 'paperGroup' as const, newMemberAccess: 'readOnly' as const, groupAccess: 'readOnly' as const}, paper.resource]};
      await assert.rejects(prepareContextSubmission(store.withContextSourceProviders(grouped), models, groupRequest, environment.epoch), cause => cause instanceof ContextPrepareError && cause.original instanceof SqlImmediateFailure && cause.original.kind === 'Unavailable');
      assert.equal(asks, 2);
      const groupedPreparation = await prepareContextSubmission(store, models, groupRequest, environment.epoch);
      assert.equal(groupedPreparation.status.type, 'committed');
      asks = 0;
      const duplicateRequest = {...prepareRequest, requestId: id('c9'), resources: [paper.resource, paper.resource]};
      const duplicate = await prepareContextSubmission(store.withContextSourceProviders(grouped), models, duplicateRequest, environment.epoch);
      assert.equal(duplicate.status.type, 'committed');
      assert.equal(asks, 0);
      const queueInput = id('c5');
      await store.sharedAgentConnection().withGuard(guard => applyChecked(guard.raw, generalConversation, id('c6'), 0n,
        {kind: 'add', input: {id: queueInput, text: prepareRequest.text, userInput: [], origin: null}}, async () => {}));
      const queuedRequest = {...prepareRequest, requestId: id('c7'), queue: {inputId: queueInput, expectedRevision: 1n}};
      const queued = await prepareContextSubmission(store, models, queuedRequest, environment.epoch);
      assert.equal(queued.status.type, 'committed');
      assert.equal(queued.status.result.queue?.expectedRevision, 2n);
      const queuedReplay = await prepareContextSubmission(failingStore, neverModel, queuedRequest, environment.epoch);
      assert.equal(queuedReplay.status.type, 'committed');
      assert.equal(queuedReplay.status.proof.replayed, true);
      assert.equal(queuedReplay.status.result.queue?.expectedRevision, 2n);
      assert.equal(store.nativeWritingContext(), null);
      const writingRequest = {...prepareRequest, requestId: id('ca'), resources: [manuscript.resource]};
      observed.length = 0;
      const writingPrepared = await prepareContextSubmission(store, models, writingRequest, environment.epoch);
      assert.equal(writingPrepared.status.type, 'committed');
      assert.ok(!observed.some(sql => sql.includes('f.relative_path as label')), 'preparation queried Core writing label SQL');
      let writingAsks = 0;
      const unavailableWriting = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'e'.repeat(64), contextSources: [
        {kind: 'manuscriptFile', label: 'label', labelCapability: 'sample.label'},
      ]}], async () => {writingAsks += 1; throw new Error('synthetic writing provider failure');}).providers;
      assert.ok(unavailableWriting);
      const writingStore = store.withContextSourceProviders(unavailableWriting);
      const writingReplay = await prepareContextSubmission(writingStore, neverModel, writingRequest, environment.epoch);
      assert.equal(writingReplay.status.type, 'committed');
      assert.equal(writingReplay.status.proof.replayed, true);
      assert.equal(writingAsks, 0);
      const invalidWriting = {...writingRequest, requestId: id('cb'), resources: [{...manuscript.resource, path: '../outside.tex'}]};
      await assert.rejects(prepareContextSubmission(writingStore, models, invalidWriting, environment.epoch), cause => cause instanceof ContextPrepareError
        && cause.original instanceof SqlImmediateFailure && cause.original.kind === 'Invalid');
      assert.equal(writingAsks, 0);
      const failedWriting = {...writingRequest, requestId: id('cc')};
      await assert.rejects(prepareContextSubmission(writingStore, models, failedWriting, environment.epoch), cause => cause instanceof ContextPrepareError
        && cause.original instanceof SqlImmediateFailure && cause.original.kind === 'Unavailable');
      assert.equal(writingAsks, 1);
      const writingCheck = await store.connection();
      try {
        assert.equal(Number((await writingCheck.raw.get('select count(*) as n from data_sql_operation_receipts where operation_id=?1', [failedWriting.requestId]))?.n), 0);
        assert.equal(Number((await writingCheck.raw.get('select count(*) as n from agent_submissions where request_id=?1', [failedWriting.requestId]))?.n), 0);
      } finally {await writingCheck.close();}
      observed.length = 0;
      const unprovenPaper = {...prepareRequest, requestId: id('ce')};
      const unprovenWriting = {...prepareRequest, requestId: id('cf'), resources: [manuscript.resource]};
      assert.equal((await prepareContext(store, models, unprovenPaper)).requestId, unprovenPaper.requestId);
      assert.equal((await prepareContext(store, models, unprovenWriting)).requestId, unprovenWriting.requestId);
      assert.ok(!observed.some(sql => sql.includes('a.display_name as label') || sql.includes('f.relative_path as label')), 'unmanaged preparation queried Core label SQL');
      for (const [tag, request] of [['e6', unprovenPaper], ['e7', unprovenWriting]] as const) {
        const owner = await store.connection();
        let record;
        try {record = await readSubmission(owner.raw, request.conversationId, request.requestId);} finally {await owner.close();}
        assert.ok(record);
        const tools = new ResourceTools(store, record, null);
        observed.length = 0;
        const list = await tools.evaluate({name: 'research_list_sources', namespace: null, rawArgumentsJson: null, callId: id(tag), arguments: {}});
        assert.equal((list as {total: bigint}).total, 1n);
        const find = await tools.evaluate({name: 'research_find_sources', namespace: null, rawArgumentsJson: null, callId: id(tag), arguments: {resourceType: request.resources[0]!.kind}});
        assert.equal((find as {total: bigint}).total, 1n);
        const output = await tools.authorizeAndExecute({name: 'research_list_sources', namespace: null, rawArgumentsJson: null, callId: id(tag), arguments: {}});
        assert.equal(output.is_error, false);
        assert.equal(JSON.parse(output.content).total, 1);
        assert.ok(!observed.some(sql => sql.includes('a.display_name as label') || sql.includes('f.relative_path as label')), 'direct discovery queried Core label SQL');
      }
      const discoveryGuard = await store.connection();
      let discoveryRecord;
      try {discoveryRecord = await readSubmission(discoveryGuard.raw, generalConversation, unprovenPaper.requestId);} finally {await discoveryGuard.close();}
      assert.ok(discoveryRecord);
      const renamedGuard = await store.connection();
      let previousName;
      try {
        previousName = (await renamedGuard.raw.get('select display_name from attachments where id=?1', [attachmentId]))?.display_name;
        await renamedGuard.raw.run('update attachments set display_name=?2 where id=?1', [attachmentId, 'Renamed current.pdf']);
      } finally {await renamedGuard.close();}
      assert.equal(typeof previousName, 'string');
      try {
        const current = await new ResourceTools(store, discoveryRecord, null).authorizeAndExecute({name: 'research_list_sources', namespace: null, rawArgumentsJson: null, callId: id('e8'), arguments: {}});
        assert.equal(JSON.parse(current.content).sources[0].name, 'Renamed current.pdf');
      } finally {
        const restoreName = await store.connection();
        try {await restoreName.raw.run('update attachments set display_name=?2 where id=?1', [attachmentId, previousName]);} finally {await restoreName.close();}
      }
      const groupDiscoveryGuard = await store.connection();
      let groupDiscoveryRecord;
      try {groupDiscoveryRecord = await readSubmission(groupDiscoveryGuard.raw, generalConversation, groupRequest.requestId);} finally {await groupDiscoveryGuard.close();}
      assert.ok(groupDiscoveryRecord);
      const discoveryCall = {name: 'research_list_sources', namespace: null, rawArgumentsJson: null, callId: id('e8'), arguments: {}};
      const groupRecordGuard = await store.connection();
      let singleGroupRecord;
      try {singleGroupRecord = await readSubmission(groupRecordGuard.raw, singleGroupConversation, groupPrepare.requestId);} finally {await groupRecordGuard.close();}
      assert.ok(singleGroupRecord);
      const inventoryStatement = await statement('literature_library', 'catalog-context-pdf-inventory.v1.sql');
      const coreInventory = "select id,display_name from attachments where item_id=?1 and attachment_kind='pdf' order by created_at,id";
      const inventorySpy = selects(store);
      let packageList;
      try {packageList = await new ResourceTools(store, singleGroupRecord, null).evaluate(discoveryCall);} finally {inventorySpy.restore();}
      assert.ok(inventorySpy.seen().includes(inventoryStatement), 'the package inventory statement did not run');
      assert.ok(!inventorySpy.seen().includes(coreInventory), 'Core read the package inventory');
      assert.deepEqual(packageList, await new ResourceTools(own, singleGroupRecord, null).evaluate(discoveryCall));
      const noteGuard = await store.connection();
      let readingPage, writableContext;
      try {
        readingPage = await insertReadingFixture(noteGuard.raw, id('ab'), 'Inventory note fixture');
        await noteGuard.raw.run('update reading_note_sources set paper_id_snapshot=?2 where page_id=?1', [readingPage, itemLeftId]);
        writableContext = await grants(noteGuard.raw, [{...singleGroup, newMemberAccess: 'readWrite', groupAccess: 'readWrite'}], writingFixture());
      } finally {await noteGuard.close();}
      const writableRecord = {...singleGroupRecord, input: {...singleGroupRecord.input, context: writableContext}};
      const noteBackend = new NoteBackend(store, writableRecord);
      const notePath = `source://notes/${readingPage}`;
      const noteSpy = selects(store);
      let noteSnapshot;
      try {noteSnapshot = await noteBackend.read(notePath, false, false);} finally {noteSpy.restore();}
      assert.ok(noteSnapshot.text.includes('Inventory note fixture'));
      assert.equal(noteSpy.seen().filter(sql => sql === inventoryStatement).length, 1);
      assert.ok(!noteSpy.seen().includes(coreInventory));
      const contractGuard = await store.connection();
      try {await contractGuard.raw.run('insert into agent_text_tool_contracts(conversation_id,request_id,version) values(?1,?2,2) on conflict(conversation_id,request_id) do update set version=2', [writableRecord.conversation_id, writableRecord.request_id]);} finally {await contractGuard.close();}
      const noteTools = new ResourceTools(store, writableRecord, null);
      const noteList = await noteTools.evaluate({...discoveryCall, arguments: {resourceType: 'note'}}) as {sources: {sourceId: string; resourceId: string}[]};
      const noteSource = noteList.sources.find(source => source.resourceId === readingPage);
      assert.ok(noteSource);
      const noteReadCall = {name: 'research_read_source', namespace: null, rawArgumentsJson: null, callId: id('fa'), arguments: {sourceId: noteSource.sourceId}};
      const noteReadSpy = selects(store);
      let noteRead;
      try {noteRead = await noteTools.evaluate(noteReadCall);} finally {noteReadSpy.restore();}
      assert.ok(JSON.stringify(noteRead, (_key, value) => typeof value === 'bigint' ? value.toString() : value).includes('Inventory note fixture'));
      assert.equal(noteReadSpy.seen().filter(sql => sql === inventoryStatement).length, 1);
      assert.ok(!noteReadSpy.seen().includes(coreInventory));
      const preflightSpy = selects(store);
      try {await noteBackend.preflight([{path: notePath, destination: null, before: noteSnapshot, after: noteSnapshot.text, edits: []}]);} finally {preflightSpy.restore();}
      assert.equal(preflightSpy.seen().filter(sql => sql === inventoryStatement).length, 1);
      assert.ok(!preflightSpy.seen().includes(coreInventory));
      const readonlyBackend = new NoteBackend(store, singleGroupRecord);
      const readonlySnapshot = await readonlyBackend.read(notePath, false, false);
      await assert.rejects(readonlyBackend.preflight([{path: notePath, destination: null, before: readonlySnapshot, after: readonlySnapshot.text, edits: []}]));
      let failedNoteQuestions = 0;
      const failingNotes = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'paperGroup', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
      ]}], async () => {failedNoteQuestions += 1; throw new Error('synthetic unavailable');}).providers;
      assert.ok(failingNotes);
      await assert.rejects(new NoteBackend(store.withContextSourceProviders(failingNotes), writableRecord).read(notePath, false, false));
      assert.equal(failedNoteQuestions, 1);
      await assert.rejects(new ResourceTools(store.withContextSourceProviders(failingNotes), writableRecord, null).evaluate(noteReadCall));
      assert.equal(failedNoteQuestions, 2);
      const grantConversation = id('b10'), directNote = {kind: 'note' as const, resourceId: readingPage};
      const grantSetup = await store.connection();
      try {
        for (const conversation of [grantConversation, id('b30'), id('b31'), id('b35'), id('b50'), id('b51'), id('b52'), id('b53'), id('b54'), id('b55')]) await grantSetup.raw.run("insert into agent_conversations(id,title) values(?1,'Note group grants fixture')", [conversation]);
      } finally {await grantSetup.close();}
      const grantState = {schemaVersion: 1, persistent: [{label: 'group', resource: singleGroup}, {label: 'note', resource: directNote}], temporary: []};
      const configurationSpy = selects(store);
      try {
        const saved = await saveConfiguration(store, {conversationId: id('b30'), expectedRevision: 0n, state: grantState});
        assert.equal(saved.revision, 1n);
        assert.deepEqual(saved.state, grantState);
      } finally {configurationSpy.restore();}
      assert.equal(configurationSpy.seen().filter(sql => sql === inventoryStatement).length, 1);
      assert.ok(!configurationSpy.seen().includes(coreInventory));
      const taskConversations = [id('b70'), id('b71'), id('b72')];
      const taskSetup = await store.connection();
      try {for (const conversation of taskConversations) await taskSetup.raw.run("insert into agent_conversations(id,title) values(?1,'Internal task inventory')", [conversation]);} finally {await taskSetup.close();}
      const taskGroupState = {schemaVersion: 1, persistent: [{label: 'group', resource: singleGroup}], temporary: []};
      await saveConfiguration(store, {conversationId: taskConversations[0]!, expectedRevision: 0n, state: taskGroupState});
      await saveConfiguration(store, {conversationId: taskConversations[1]!, expectedRevision: 0n, state: grantState});
      const taskGrants = async (conversation: string, observed: Awaited<ReturnType<typeof observeStoredConfiguration>>) => {
        const owner = await store.connection();
        try {return await paperGrants(owner.raw, itemLeftId, [], conversation, 'portrait', null, writingFixture(), observed);} finally {await owner.close();}
      };
      for (const conversation of taskConversations.slice(0, 2)) {
        const baseline = await taskGrants(conversation, undefined);
        const taskSpy = selects(store);
        let routed;
        try {
          const observation = await observeStoredConfiguration(store, conversation, true);
          routed = await taskGrants(conversation, observation);
        } finally {taskSpy.restore();}
        assert.deepEqual(routed, baseline);
        assert.equal(taskSpy.seen().filter(sql => sql === inventoryStatement).length, 1);
        assert.ok(!taskSpy.seen().includes(coreInventory));
        const failingObservation = await observeStoredConfiguration(store.withContextSourceProviders(failingNotes), conversation, true);
        const failedTaskSpy = selects(store);
        try {await assert.rejects(taskGrants(conversation, failingObservation), cause => cause instanceof AiError && cause.kind === 'TemporaryUnavailable');} finally {failedTaskSpy.restore();}
        assert.ok(!failedTaskSpy.seen().includes(coreInventory));
      }
      const invalidInventory = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'paperGroup', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
      ]}], async () => ({kind: 'paperGroup', resourceId: itemLeftId, members: [{id: 42, label: 'invalid'}]})).providers;
      assert.ok(invalidInventory);
      const invalidObservation = await observeStoredConfiguration(store.withContextSourceProviders(invalidInventory), taskConversations[0]!, true);
      await assert.rejects(taskGrants(taskConversations[0]!, invalidObservation), cause => cause instanceof AiError && cause.kind === 'TemporaryUnavailable');
      const staleObservation = await observeStoredConfiguration(store, taskConversations[0]!, true);
      const taskUpdate = await store.connection();
      try {await taskUpdate.raw.run('update agent_context_configurations set revision=revision+1 where conversation_id=?1', [taskConversations[0]!]);} finally {await taskUpdate.close();}
      await assert.rejects(taskGrants(taskConversations[0]!, staleObservation), cause => cause instanceof AiError && cause.kind === 'TemporaryUnavailable');
      const emptyObservation = await observeStoredConfiguration(store, taskConversations[2]!, true);
      const seeded = await taskGrants(taskConversations[2]!, emptyObservation);
      assert.ok(seeded.length > 0);
      const seededOwner = await store.connection();
      try {assert.ok(await readConfigurationIn(seededOwner.raw, taskConversations[2]!));} finally {await seededOwner.close();}
      const analysisConversation = id('b73'), analysisSetup = await store.connection();
      try {await analysisSetup.raw.run("insert into agent_conversations(id,title) values(?1,'Analysis inventory')", [analysisConversation]);} finally {await analysisSetup.close();}
      const analysisGroup = {...singleGroup, newMemberAccess:'readWrite' as const, groupAccess:'readWrite' as const};
      await saveConfiguration(store, {conversationId:analysisConversation, expectedRevision:0n, state:{schemaVersion:1,persistent:[{label:'group',resource:analysisGroup}],temporary:[]}});
      const analysisWorkflow = {conversationId:analysisConversation,paperId:itemLeftId,contextSnapshotId:'synthetic-snapshot'} as PaperAnalysisWorkflow;
      const analysisSnapshot = new PaperContextSnapshot('synthetic-snapshot',itemLeftId,'synthetic',1n,[],[],'synthetic');
      const analysisContext = {readSnapshot:async()=>[analysisSnapshot,{hashRows:[],header:[],attachments:[],items:[]}] as const} as unknown as PaperContextResources;
      const previousTemplates = StructuredGenerationFacts.prototype.promptTemplates;
      StructuredGenerationFacts.prototype.promptTemplates = async () => ['synthetic task','synthetic contract'] as const;
      try {
        const captureTask = async (observed: Awaited<ReturnType<typeof observeStoredConfiguration>>) => {
          const owner = await store.connection();
          try {return await captureAnalysis(owner.raw,store,analysisContext,analysisWorkflow,[],observed);} finally {await owner.close();}
        };
        const baseline = await captureTask(undefined), analysisSpy = selects(store);
        let first;
        try {first = await captureTask(await observeStoredConfiguration(store,analysisConversation,true));} finally {analysisSpy.restore();}
        assert.deepEqual(first,baseline);
        assert.equal(analysisSpy.seen().filter(sql=>sql===inventoryStatement).length,1);
        assert.ok(!analysisSpy.seen().includes(coreInventory));
        const failed = await observeStoredConfiguration(store.withContextSourceProviders(failingNotes),analysisConversation,true);
        await assert.rejects(captureTask(failed),cause=>cause instanceof AiError && cause.kind==='TemporaryUnavailable');
        const changedAttachment = await store.connection();
        try {await changedAttachment.raw.run('update attachments set display_name=?2 where id=?1',[attachmentId,'Analysis changed.pdf']);} finally {await changedAttachment.close();}
        try {
          const second = await captureTask(await observeStoredConfiguration(store,analysisConversation,true));
          assert.notDeepEqual(second,first);
        } finally {
          const restoredAttachment = await store.connection();
          try {await restoredAttachment.raw.run('update attachments set display_name=?2 where id=?1',[attachmentId,previousName]);} finally {await restoredAttachment.close();}
        }
      } finally {StructuredGenerationFacts.prototype.promptTemplates = previousTemplates;}
      const configurationIntent = new ContextConfigurationIntent(id('b32'), id('b31'), environment.epoch, 0n, grantState);
      const provenConfigurationSpy = selects(store);
      try {assert.equal((await saveConfigurationProven(store, configurationIntent)).replayed, false);} finally {provenConfigurationSpy.restore();}
      assert.equal(provenConfigurationSpy.seen().filter(sql => sql === inventoryStatement).length, 1);
      assert.ok(!provenConfigurationSpy.seen().includes(coreInventory));
      await assert.rejects(saveConfiguration(store.withContextSourceProviders(failingNotes), {conversationId: id('b30'), expectedRevision: 1n, state: grantState}), cause => cause instanceof ContextError && cause.kind === 'Unavailable');
      await assert.rejects(saveConfigurationProven(store.withContextSourceProviders(failingNotes), configurationIntent), cause => cause instanceof ContextConfigurationFailure && cause.original instanceof SqlImmediateFailure && cause.original.kind === 'Unavailable');
      const failedConfiguration = new ContextConfigurationIntent(id('b34'), id('b31'), environment.epoch, 1n, grantState);
      await assert.rejects(saveConfigurationProven(store.withContextSourceProviders(failingNotes), failedConfiguration), cause => cause instanceof ContextConfigurationFailure && cause.original instanceof SqlImmediateFailure && cause.original.kind === 'Unavailable');
      assert.equal((await readConfigurationSaveStatus(store, failedConfiguration)).type, 'noSqlReceipt');
      assert.equal((await readConfigurationEnvironment(store, {operationId: id('b33'), conversationId: id('b31')})).configuration?.revision, 1n);
      const wrongEpoch = new ContextConfigurationIntent(id('b36'), id('b31'), id('b37'), 1n, grantState);
      await assert.rejects(saveConfigurationProven(store.withContextSourceProviders(failingNotes), wrongEpoch), cause => cause instanceof ContextConfigurationFailure && cause.original instanceof SqlImmediateFailure && cause.original.kind === 'Conflict' && cause.original.diagnostic()?.safeCause === 'data_epoch_changed');
      const missingConfigConversation = new ContextConfigurationIntent(id('b38'), id('b39'), environment.epoch, 0n, grantState);
      await assert.rejects(saveConfigurationProven(store.withContextSourceProviders(failingNotes), missingConfigConversation), cause => cause instanceof ContextConfigurationFailure && cause.original instanceof ContextError && cause.original.kind === 'ConversationUnavailable');
      let configInventoryEntered!: () => void, configInventoryRelease!: () => void;
      const configInventoryArrived = new Promise<void>(resolve => {configInventoryEntered = resolve;});
      const configInventoryGate = new Promise<void>(resolve => {configInventoryRelease = resolve;});
      const delayedInventory = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'paperGroup', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
      ]}], async input => {
        configInventoryEntered(); await configInventoryGate;
        return providers.question('paperGroup', 'inventory', input.question!, input.signal);
      }).providers;
      assert.ok(delayedInventory);
      const mutableGrant = structuredClone(grantState), frozenGrant = structuredClone(grantState);
      const delayedGrantIntent = new ContextConfigurationIntent(id('b40'), id('b35'), environment.epoch, 0n, mutableGrant);
      const pendingGrantSave = saveConfigurationProven(store.withContextSourceProviders(delayedInventory), delayedGrantIntent);
      await configInventoryArrived;
      mutableGrant.persistent[0]!.resource.resourceId = id('a2');
      configInventoryRelease();
      assert.equal((await pendingGrantSave).replayed, false);
      assert.deepEqual((await readConfigurationEnvironment(store, {operationId: id('b41'), conversationId: id('b35')})).configuration?.state, frozenGrant);
      const startupService = new LiteratureTraceService(new RuntimePluginCatalog(null));
      try {
        const startupDraft = {catalog: null, presentations: [], contexts: [{conversationId: id('b50'), state: grantState}]};
        const startupSpy = selects(store);
        let startupResult;
        try {startupResult = await structuredResourceImportStartup(store, startupService, startupDraft);} finally {startupSpy.restore();}
        assert.equal(startupResult.importedContextCount, 1n);
        assert.equal(startupSpy.seen().filter(sql => sql === inventoryStatement).length, 1);
        assert.ok(!startupSpy.seen().includes(coreInventory));
        const startupGuard = await store.connection();
        try {assert.deepEqual((await readConfigurationIn(startupGuard.raw, id('b50')))?.state, grantState);} finally {await startupGuard.close();}
        assert.equal((await structuredResourceImportStartup(store.withContextSourceProviders(failingNotes), startupService, startupDraft)).importedContextCount, 0n);
        await assert.rejects(structuredResourceImportStartup(store.withContextSourceProviders(failingNotes), startupService, {...startupDraft, contexts: [{conversationId: id('b51'), state: grantState}]}));
        const failedStartupGuard = await store.connection();
        try {assert.equal(await readConfigurationIn(failedStartupGuard.raw, id('b51')), null);} finally {await failedStartupGuard.close();}
        let staticQuestions = 0;
        const staticProviders = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
          {kind: 'paperGroup', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
        ]}], async input => {staticQuestions += 1; return providers.question('paperGroup', 'inventory', input.question!, input.signal);}).providers;
        assert.ok(staticProviders);
        const staticStartupStore = store.withContextSourceProviders(staticProviders);
        staticStartupStore.paperReadingSource = () => ({} as NonNullable<ReturnType<AppStore['paperReadingSource']>>);
        const staticStartupSpy = selects(staticStartupStore);
        let staticStartupResult;
        try {staticStartupResult = await structuredResourceImportStartup(staticStartupStore, startupService, {...startupDraft, contexts: [{conversationId: id('b52'), state: grantState}]});} finally {staticStartupSpy.restore();}
        assert.equal(staticStartupResult.importedContextCount, 1n);
        assert.equal(staticQuestions, 1);
        assert.ok(!staticStartupSpy.seen().includes(coreInventory));
        const mixedStartupSpy = selects(store);
        let mixedStartupResult;
        try {mixedStartupResult = await structuredResourceImportStartup(store, startupService, {...startupDraft, contexts: [{conversationId: id('b53'), state: {schemaVersion: 1, persistent: [], temporary: []}}, {conversationId: id('b54'), state: grantState}]});} finally {mixedStartupSpy.restore();}
        assert.equal(mixedStartupResult.importedContextCount, 2n);
        assert.equal(mixedStartupSpy.seen().filter(sql => sql === inventoryStatement).length, 1);
        assert.ok(!mixedStartupSpy.seen().includes(coreInventory));
        let startupEntered!: () => void, startupRelease!: () => void;
        const startupArrived = new Promise<void>(resolve => {startupEntered = resolve;});
        const startupGate = new Promise<void>(resolve => {startupRelease = resolve;});
        const delayedStartup = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
          {kind: 'paperGroup', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
        ]}], async input => {startupEntered(); await startupGate; return providers.question('paperGroup', 'inventory', input.question!, input.signal);}).providers;
        assert.ok(delayedStartup);
        const mutableStartupState = structuredClone(grantState);
        const pendingStartup = structuredResourceImportStartup(store.withContextSourceProviders(delayedStartup), startupService, {...startupDraft, contexts: [{conversationId: id('b55'), state: mutableStartupState}]});
        await startupArrived;
        mutableStartupState.persistent[0]!.resource.resourceId = id('a2');
        startupRelease();
        assert.equal((await pendingStartup).importedContextCount, 1n);
        const frozenStartupGuard = await store.connection();
        try {assert.deepEqual((await readConfigurationIn(frozenStartupGuard.raw, id('b55')))?.state, grantState);} finally {await frozenStartupGuard.close();}
      } finally {await startupService.shutdown();}
      const recoveryRequest = 'inventory-structured-recovery', recoveryOperation = 'text:' + createHash('sha256').update(recoveryRequest).digest('hex');
      const recoveryGuard = await store.connection(); let recoveryOutcome;
      try {
        const resource = await structuredResources.createTemplate(recoveryGuard.raw, 'Recovery template', `create:${recoveryOperation}`, id('b50'));
        recoveryOutcome = await hbsSources.write(recoveryGuard.raw, {resourceId: resource.id, expectedRevision: resource.revision, content: '{"kind":"reading_template_v1","schemaVersion":1,"name":"Recovery template","fields":[]}', requestId: recoveryOperation, conversationId: id('b50'), expectedDraftRevision: null, sourceSnapshotId: null, submissionId: null, editorKind: 'agent'});
      } finally {await recoveryGuard.close();}
      assert.equal(recoveryOutcome.status, 'applied');
      const laterGuard = await store.connection(); let laterResource;
      try {
        const later = await hbsSources.write(laterGuard.raw, {resourceId: recoveryOutcome.resource.id, expectedRevision: recoveryOutcome.resource.revision, content: '{"kind":"reading_template_v1","schemaVersion":1,"name":"Later manual edit","fields":[]}', requestId: 'inventory-structured-later', conversationId: id('b50'), expectedDraftRevision: null, sourceSnapshotId: null, submissionId: null, editorKind: 'human'});
        assert.equal(later.status, 'applied'); laterResource = later.resource;
      } finally {await laterGuard.close();}
      const recoveryRecord = {...writableRecord, conversation_id: id('b50')};
      const scopeUnconfirmed = (cause: unknown) => cause instanceof Error && JSON.parse(cause.message).phase === 'structured-scope';
      await assert.rejects(new StructuredBackend(store.withContextSourceProviders(failingNotes), recoveryRecord).query(recoveryRequest), scopeUnconfirmed);
      const beforeRecovery = await store.connection();
      try {assert.deepEqual(await structuredResources.queryOutcome(beforeRecovery.raw, recoveryOperation), recoveryOutcome);} finally {await beforeRecovery.close();}
      let recoveryEntered!: () => void, recoveryRelease!: () => void;
      const recoveryArrived = new Promise<void>(resolve => {recoveryEntered = resolve;});
      const recoveryGate = new Promise<void>(resolve => {recoveryRelease = resolve;});
      const delayedRecovery = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'paperGroup', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
      ]}], async input => {recoveryEntered(); await recoveryGate; return providers.question('paperGroup', 'inventory', input.question!, input.signal);}).providers;
      assert.ok(delayedRecovery);
      const pendingRecovery = new StructuredBackend(store.withContextSourceProviders(delayedRecovery), recoveryRecord).query(recoveryRequest);
      await recoveryArrived;
      const changedRecovery = await store.connection();
      try {await changedRecovery.raw.run('update agent_context_configurations set revision=revision+1 where conversation_id=?1', [id('b50')]);} finally {await changedRecovery.close();}
      recoveryRelease();
      await assert.rejects(pendingRecovery, scopeUnconfirmed);
      const refusedRecovery = await store.connection();
      try {
        const saved = await readConfigurationIn(refusedRecovery.raw, id('b50'));
        assert.ok(saved && !JSON.stringify(saved.state).includes(recoveryOutcome.resource.id));
      } finally {await refusedRecovery.close();}
      const recoverySpy = selects(store);
      try {assert.ok(await new StructuredBackend(store, recoveryRecord).query(recoveryRequest));} finally {recoverySpy.restore();}
      assert.equal(recoverySpy.seen().filter(sql => sql === inventoryStatement).length, 1);
      assert.ok(!recoverySpy.seen().includes(coreInventory));
      const afterRecovery = await store.connection();
      try {
        assert.deepEqual(await structuredResources.queryOutcome(afterRecovery.raw, recoveryOperation), recoveryOutcome);
        assert.deepEqual(await structuredResources.get(afterRecovery.raw, recoveryOutcome.resource.id), laterResource);
        const saved = await readConfigurationIn(afterRecovery.raw, id('b50'));
        assert.ok(saved && JSON.stringify(saved.state).includes(recoveryOutcome.resource.id));
      } finally {await afterRecovery.close();}
      assert.ok(await new StructuredBackend(store.withContextSourceProviders(failingNotes), recoveryRecord).query(recoveryRequest));
      const publicationFixture = async (tag: string) => {
        const conversation = id(tag), setup = await store.connection();
        try {await setup.raw.run("insert into agent_conversations(id,title) values(?1,'Structured publication')", [conversation]);} finally {await setup.close();}
        await saveConfiguration(store, {conversationId: conversation, expectedRevision: 0n, state: grantState});
        const guard = await store.connection();
        try {
          const context = await grants(guard.raw, [{kind: 'templateCatalog', resourceId: TEMPLATE_CATALOG_ID, access: 'readWrite'}], null);
          await guard.raw.exec('BEGIN');
          try {
            const record = await insertSubmission(guard.raw, conversation, id(tag + 'a'), {remoteCompactionV2: null, text: 'Create template', userInput: [], skillInstructions: [], model: {providerId: 'fixture', modelId: 'fixture', revision: null}, reasoningEffort: null, serviceTier: null, context, instructions: [], instructionConfigs: [], skills: []});
            await guard.raw.exec('COMMIT'); return record;
          } catch (cause) {await guard.raw.exec('ROLLBACK'); throw cause;}
        } finally {await guard.close();}
      };
      let nativeWrites = 0;
      const nativeBinding = {packageKey: 'a'.repeat(64), service: {writeTextResource: async (_store: AppStore, draft: Parameters<typeof hbsSources.write>[1]) => {
        nativeWrites += 1; const guard = await store.connection(); try {return await hbsSources.write(guard.raw, draft);} finally {await guard.close();}
      }}} as unknown as NoteTraceBinding;
      const createChange = [{path: 'source://agents/skills/edit-structured-resources/assets/reading', destination: null, before: null, after: '{"kind":"reading_template_v1","schemaVersion":1,"name":"Native publication","fields":[]}', edits: []}];
      const publicationRecord = await publicationFixture('b60'), publicationSpy = selects(store);
      let published;
      try {published = await new StructuredBackend(store, publicationRecord).commitNative('inventory-native-publication', createChange, nativeBinding);} finally {publicationSpy.restore();}
      assert.equal(published[0]?.status, 'applied');
      assert.equal(publicationSpy.seen().filter(sql => sql === inventoryStatement).length, 1);
      assert.ok(!publicationSpy.seen().includes(coreInventory));
      assert.deepEqual(await new StructuredBackend(store.withContextSourceProviders(failingNotes), publicationRecord).commitNative('inventory-native-publication', createChange, nativeBinding), published);
      assert.equal(nativeWrites, 1);
      const failedPublicationRecord = await publicationFixture('b61');
      const failedPublication = await new StructuredBackend(store.withContextSourceProviders(failingNotes), failedPublicationRecord).commitNative('inventory-native-failed', createChange, nativeBinding);
      assert.equal(failedPublication[0]?.status, 'unknown');
      assert.equal(JSON.parse(failedPublication[0]!.message!).phase, 'structured-scope');
      assert.equal(nativeWrites, 2);
      assert.ok(await new StructuredBackend(store, failedPublicationRecord).query('inventory-native-failed'));
      assert.equal(nativeWrites, 2);
      const racingPublicationRecord = await publicationFixture('b62');
      let publicationEntered!: () => void, publicationRelease!: () => void;
      const publicationArrived = new Promise<void>(resolve => {publicationEntered = resolve;});
      const publicationGate = new Promise<void>(resolve => {publicationRelease = resolve;});
      const delayedPublication = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'paperGroup', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
      ]}], async input => {publicationEntered(); await publicationGate; return providers.question('paperGroup', 'inventory', input.question!, input.signal);}).providers;
      assert.ok(delayedPublication);
      const pendingPublication = new StructuredBackend(store.withContextSourceProviders(delayedPublication), racingPublicationRecord).commitNative('inventory-native-race', createChange, nativeBinding);
      await publicationArrived;
      const changedPublication = await store.connection();
      try {await changedPublication.raw.run('update agent_context_configurations set revision=revision+1 where conversation_id=?1', [racingPublicationRecord.conversation_id]);} finally {await changedPublication.close();}
      publicationRelease();
      const racedPublication = await pendingPublication;
      assert.equal(racedPublication[0]?.status, 'unknown');
      assert.equal(JSON.parse(racedPublication[0]!.message!).phase, 'structured-scope');
      assert.equal(nativeWrites, 3);
      assert.ok(await new StructuredBackend(store, racingPublicationRecord).query('inventory-native-race'));
      assert.equal(nativeWrites, 3);
      const staticPolicy = {structured: (_kind: unknown, value: unknown) => value, unreviewedFields: (value: unknown) => value, editableTemplate: (value: unknown) => value} as Parameters<AppStore['withTestGenerationPolicySource']>[0];
      let staticQuestions = 0;
      const staticProviders = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'paperGroup', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
      ]}], async input => {staticQuestions += 1; return providers.question('paperGroup', 'inventory', input.question!, input.signal);}).providers;
      assert.ok(staticProviders);
      const staticStore = store.withTestGenerationPolicySource(staticPolicy).withTestPaperReadingSource({} as Parameters<AppStore['withTestPaperReadingSource']>[0]).withContextSourceProviders(staticProviders);
      assert.equal(staticStore.nativeNoteTrace(), null);
      const staticRecord = await publicationFixture('b63'), staticPublicationSpy = selects(staticStore);
      let staticPublished;
      try {staticPublished = await new StructuredBackend(staticStore, staticRecord).commit('inventory-static-publication', createChange);} finally {staticPublicationSpy.restore();}
      assert.equal(staticPublished[0]?.status, 'applied');
      assert.equal(staticQuestions, 1);
      assert.ok(!staticPublicationSpy.seen().includes(coreInventory));
      assert.deepEqual(await new StructuredBackend(staticStore.withContextSourceProviders(failingNotes), staticRecord).commit('inventory-static-publication', createChange), staticPublished);
      const failedStaticRecord = await publicationFixture('b64');
      const failedStatic = await new StructuredBackend(staticStore.withContextSourceProviders(failingNotes), failedStaticRecord).commit('inventory-static-failed', createChange);
      assert.equal(failedStatic[0]?.status, 'unknown');
      assert.equal(JSON.parse(failedStatic[0]!.message!).phase, 'structured-scope');
      assert.ok(await new StructuredBackend(staticStore, failedStaticRecord).query('inventory-static-failed'));
      const staticRaceRecord = await publicationFixture('b65');
      let staticEntered!: () => void, staticRelease!: () => void;
      const staticArrived = new Promise<void>(resolve => {staticEntered = resolve;});
      const staticGate = new Promise<void>(resolve => {staticRelease = resolve;});
      const delayedStatic = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'paperGroup', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
      ]}], async input => {staticEntered(); await staticGate; return providers.question('paperGroup', 'inventory', input.question!, input.signal);}).providers;
      assert.ok(delayedStatic);
      const mutableStaticChange = structuredClone(createChange);
      const pendingStatic = new StructuredBackend(staticStore.withContextSourceProviders(delayedStatic), staticRaceRecord).commit('inventory-static-race', mutableStaticChange);
      await staticArrived;
      mutableStaticChange[0]!.after = '{"kind":"reading_template_v1","schemaVersion":1,"name":"Changed too late","fields":[]}';
      const changedStatic = await store.connection();
      try {await changedStatic.raw.run('update agent_context_configurations set revision=revision+1 where conversation_id=?1', [staticRaceRecord.conversation_id]);} finally {await changedStatic.close();}
      staticRelease();
      const racedStatic = await pendingStatic;
      assert.equal(racedStatic[0]?.status, 'unknown');
      assert.equal(JSON.parse(racedStatic[0]!.message!).phase, 'structured-scope');
      const staticOperation = 'text:' + createHash('sha256').update('inventory-static-race').digest('hex');
      const staticOutcomeGuard = await store.connection();
      try {
        const outcome = await structuredResources.queryOutcome(staticOutcomeGuard.raw, staticOperation);
        const content = JSON.stringify(outcome?.resource.content, (_key, value) => typeof value === 'bigint' ? value.toString() : value);
        assert.ok(content?.includes('Native publication'));
        assert.ok(!content.includes('Changed too late'));
      } finally {await staticOutcomeGuard.close();}
      assert.ok(await new StructuredBackend(staticStore, staticRaceRecord).query('inventory-static-race'));
      const staticBatchRecord = await publicationFixture('b66'), baselineBatchRecord = await publicationFixture('b67');
      const batchChanges = [structuredClone(createChange[0]!), structuredClone(createChange[0]!)];
      const staticBatch = await new StructuredBackend(staticStore, staticBatchRecord).commit('inventory-static-batch', batchChanges);
      const baselineBatch = await new StructuredBackend(staticStore.withContextSourceProviders(undefined), baselineBatchRecord).commit('inventory-static-baseline-batch', batchChanges);
      assert.deepEqual(staticBatch.map(result => result.status), baselineBatch.map(result => result.status));
      const directRequest = {...groupPrepare, conversationId: grantConversation, requestId: id('b11'), resources: [singleGroup, directNote]};
      const directSpy = selects(store);
      let directPreview;
      try {directPreview = await prepareContext(store, models, directRequest);} finally {directSpy.restore();}
      assert.equal(directSpy.seen().filter(sql => sql === inventoryStatement).length, 1);
      assert.ok(!directSpy.seen().includes(coreInventory));
      const directOriginal = await prepareContext(own, models, {...directRequest, requestId: id('b12')});
      assert.deepEqual(directPreview.input.context, directOriginal.input.context);
      const excludedNoteGroup = {...singleGroup, parts: [{resource: {kind: 'paperNotes' as const, resourceId: itemLeftId, excludedNoteIds: []}, label: 'Excluded notes', selected: false, access: 'readOnly' as const}]};
      const excludedNoteRequest = {...directRequest, requestId: id('b17'), resources: [excludedNoteGroup, directNote]};
      const excludedNoteSpy = selects(store);
      let excludedNotePreview;
      try {excludedNotePreview = await prepareContext(store, models, excludedNoteRequest);} finally {excludedNoteSpy.restore();}
      assert.equal(excludedNoteSpy.seen().filter(sql => sql === inventoryStatement).length, 1);
      assert.ok(!excludedNoteSpy.seen().includes(coreInventory));
      assert.equal(excludedNotePreview.input.context.length, 2);
      assert.deepEqual(excludedNotePreview.input.context, (await prepareContext(own, models, {...excludedNoteRequest, requestId: id('b18')})).input.context);
      const mentionRequest = {...groupPrepare, conversationId: grantConversation, requestId: id('b13'), userInput: fileMention(groupPrepare.text, directNote)};
      const mentionSpy = selects(store);
      let mentionPreview;
      try {mentionPreview = await prepareContext(store, models, mentionRequest);} finally {mentionSpy.restore();}
      assert.equal(mentionSpy.seen().filter(sql => sql === inventoryStatement).length, 1);
      assert.ok(!mentionSpy.seen().includes(coreInventory));
      const mentionOriginal = await prepareContext(own, models, {...mentionRequest, requestId: id('b14')});
      assert.deepEqual(mentionPreview.input.context, mentionOriginal.input.context);
      assert.deepEqual(mentionPreview.input.userInput, mentionOriginal.input.userInput);
      const compactedGroup = {...singleGroup, parts: [{resource: {...paper.resource, attachmentId: PREPRINT}, label: 'Excluded PDF', selected: false, access: 'readOnly' as const}]};
      const compactedRequest = {...mentionRequest, requestId: id('b24'), resources: [compactedGroup]};
      const compactedSpy = selects(store);
      let compactedPreview;
      try {compactedPreview = await prepareContext(store, models, compactedRequest);} finally {compactedSpy.restore();}
      assert.equal(compactedSpy.seen().filter(sql => sql === inventoryStatement).length, 1);
      assert.ok(!compactedSpy.seen().includes(coreInventory));
      const compactedOriginal = await prepareContext(own, models, {...compactedRequest, requestId: id('b25')});
      assert.deepEqual(compactedPreview.input.context, compactedOriginal.input.context);
      assert.deepEqual(compactedPreview.input.userInput, compactedOriginal.input.userInput);
      const compactedManaged = await prepareContextSubmission(store, models, {...compactedRequest, requestId: id('b26')}, environment.epoch);
      assert.equal(compactedManaged.status.type, 'committed');
      if (compactedManaged.status.type !== 'committed') assert.fail('compacted mention was not committed');
      assert.deepEqual(compactedManaged.status.result.input.userInput, compactedOriginal.input.userInput);
      await assert.rejects(prepareContext(store.withContextSourceProviders(failingNotes), models, {...compactedRequest, requestId: id('b27')}));
      let duplicateAsks = 0;
      const duplicateGroups = [compactedGroup, {...compactedGroup, parts: [{...compactedGroup.parts[0]!, label: 'Different label'}]}];
      const duplicateInventory = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'paperGroup', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
      ]}], async input => {
        duplicateAsks += 1;
        if (duplicateAsks === 1) throw new Error('first observation failed');
        const question = input.question as {kind: string; resourceId: string};
        return {kind: question.kind, resourceId: question.resourceId, members: []};
      }).providers;
      assert.ok(duplicateInventory);
      await assert.rejects(prepareContext(store.withContextSourceProviders(duplicateInventory), models, {...compactedRequest, requestId: id('b28'), resources: duplicateGroups}));
      assert.equal(duplicateAsks, 2);
      let laterAsks = 0;
      const laterFailure = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'paperGroup', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
      ]}], async input => {
        laterAsks += 1;
        if (laterAsks === 2) throw new Error('second observation failed');
        const question = input.question as {kind: string; resourceId: string};
        return {kind: question.kind, resourceId: question.resourceId, members: []};
      }).providers;
      assert.ok(laterFailure);
      const firstRetained = await prepareContext(store.withContextSourceProviders(laterFailure), models, {...compactedRequest, requestId: id('b29'), resources: duplicateGroups});
      assert.equal(laterAsks, 2);
      assert.deepEqual(firstRetained.input.userInput, compactedOriginal.input.userInput);
      const managedRequest = {...directRequest, requestId: id('b19')};
      const managedSpy = selects(store);
      let managedGrant;
      try {managedGrant = await prepareContextSubmission(store, models, managedRequest, environment.epoch);} finally {managedSpy.restore();}
      assert.equal(managedGrant.status.type, 'committed');
      if (managedGrant.status.type !== 'committed') assert.fail('managed note grant was not committed');
      assert.equal(managedSpy.seen().filter(sql => sql === inventoryStatement).length, 1);
      assert.ok(!managedSpy.seen().includes(coreInventory));
      assert.deepEqual(managedGrant.status.result.input.context, directOriginal.input.context);
      const managedQuestionsBeforeReplay = failedNoteQuestions;
      const managedReplay = await prepareContextSubmission(store.withContextSourceProviders(failingNotes), neverModel, managedRequest, environment.epoch);
      assert.equal(managedReplay.status.type, 'committed');
      if (managedReplay.status.type !== 'committed') assert.fail('managed note grant was not replayed');
      assert.equal(managedReplay.status.proof.replayed, true);
      assert.equal(failedNoteQuestions, managedQuestionsBeforeReplay);
      const managedMention = await prepareContextSubmission(store, models, {...mentionRequest, requestId: id('b1a')}, environment.epoch);
      assert.equal(managedMention.status.type, 'committed');
      if (managedMention.status.type !== 'committed') assert.fail('managed mention was not committed');
      assert.deepEqual(managedMention.status.result.input.userInput, mentionOriginal.input.userInput);
      await assert.rejects(prepareContextSubmission(store.withContextSourceProviders(failingNotes), models, {...directRequest, requestId: id('b1b')}, environment.epoch));
      await assert.rejects(prepareContext(store.withContextSourceProviders(failingNotes), models, {...directRequest, requestId: id('b15')}));
      await assert.rejects(prepareContext(store.withContextSourceProviders(failingNotes), models, {...mentionRequest, requestId: id('b16')}));
      const failedGrantGuard = await store.connection();
      try {
        assert.equal(await readSubmission(failedGrantGuard.raw, grantConversation, id('b15')), null);
        assert.equal(await readSubmission(failedGrantGuard.raw, grantConversation, id('b16')), null);
        assert.equal(await readSubmission(failedGrantGuard.raw, grantConversation, id('b1b')), null);
      } finally {await failedGrantGuard.close();}
      const removeNoteGuard = await store.connection();
      try {await removeNoteGuard.raw.run("update reading_note_sources set paper_id_snapshot='other' where page_id=?1", [readingPage]);} finally {await removeNoteGuard.close();}
      try {await assert.rejects(noteBackend.read(notePath, false, false));} finally {
        const restoreNoteGuard = await store.connection();
        try {await restoreNoteGuard.raw.run('update reading_note_sources set paper_id_snapshot=?2 where page_id=?1', [readingPage, itemLeftId]);} finally {await restoreNoteGuard.close();}
      }
      const changes = [{path: notePath, destination: null, before: noteSnapshot, after: noteSnapshot.text, edits: []}];
      let commitAsks = 0;
      const changingNotes = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'paperGroup', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
      ]}], async input => {
        commitAsks += 1;
        if (commitAsks === 2) {
          const guard = await store.connection();
          try {await guard.raw.run("update reading_note_sources set paper_id_snapshot='other' where page_id=?1", [readingPage]);} finally {await guard.close();}
        }
        return providers.question('paperGroup', 'inventory', input.question!, input.signal);
      }).providers;
      assert.ok(changingNotes);
      try {
        await assert.rejects(new NoteBackend(store.withContextSourceProviders(changingNotes), writableRecord).commit('inventory-note-race', changes));
        assert.equal(commitAsks, 2);
        assert.equal(await noteBackend.query('inventory-note-race'), null);
      } finally {
        const guard = await store.connection();
        try {await guard.raw.run('update reading_note_sources set paper_id_snapshot=?2 where page_id=?1', [readingPage, itemLeftId]);} finally {await guard.close();}
      }
      const commitSpy = selects(store);
      let committed;
      try {committed = await noteBackend.commit('inventory-note-success', changes);} finally {commitSpy.restore();}
      assert.equal(committed[0]?.status, 'applied');
      assert.equal(commitSpy.seen().filter(sql => sql === inventoryStatement).length, 2);
      assert.ok(!commitSpy.seen().includes(coreInventory));
      const questionsBeforeReplay = failedNoteQuestions;
      assert.deepEqual(await new NoteBackend(store.withContextSourceProviders(failingNotes), writableRecord).commit('inventory-note-success', changes), committed);
      assert.equal(failedNoteQuestions, questionsBeforeReplay);
      const decisionConversation = id('b01'), decisionSubmission = id('b02'), nextSubmission = id('b03');
      const decisionGuard = await store.connection();
      let decisionRecord;
      try {
        await decisionGuard.raw.run("insert into agent_conversations(id,title) values(?1,'Inventory decision fixture')", [decisionConversation]);
        decisionRecord = await insertSubmission(decisionGuard.raw, decisionConversation, decisionSubmission, writableRecord.input);
      } finally {await decisionGuard.close();}
      const decisionBackend = new NoteBackend(store, decisionRecord);
      const decisionBefore = await decisionBackend.read(notePath, false, false);
      const proposal = await decisionBackend.commit('decision-inventory-patch', [{path: notePath, destination: null, before: decisionBefore, after: decisionBefore.text, edits: []}]);
      assert.equal(proposal[0]?.status, 'applied');
      assert.ok(proposal[0].changeId && proposal[0].generation !== null);
      const decisionRequest = {conversationId: decisionConversation, proposalId: proposal[0].changeId, generation: proposal[0].generation, requestId: id('b04'), action: 'accept'};
      let decisionAsks = 0;
      const changingDecision = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'paperGroup', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
      ]}], async input => {
        decisionAsks += 1;
        if (decisionAsks === 1) {
          const guard = await store.connection();
          try {await insertSubmission(guard.raw, decisionConversation, nextSubmission, writableRecord.input);} finally {await guard.close();}
        }
        return providers.question('paperGroup', 'inventory', input.question!, input.signal);
      }).providers;
      assert.ok(changingDecision);
      await assert.rejects(decideUser(store.withContextSourceProviders(changingDecision), {...decisionRequest, requestId: id('b06')}), /authorization changed/);
      const decisionCheck = await store.connection();
      try {assert.equal(Number((await decisionCheck.raw.get('select count(*) as n from agent_note_patch_decisions where request_id=?1', [id('b06')]))?.n), 0);} finally {await decisionCheck.close();}
      const beforeRecordGuard = await store.connection();
      let originalInput;
      try {originalInput = (await beforeRecordGuard.raw.get('select input_json from agent_submissions where conversation_id=?1 and request_id=?2', [decisionConversation, decisionSubmission]))?.input_json;} finally {await beforeRecordGuard.close();}
      assert.equal(typeof originalInput, 'string');
      let recordAsks = 0;
      const changingRecord = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'paperGroup', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
      ]}], async input => {
        recordAsks += 1;
        if (recordAsks === 1) {
          const guard = await store.connection();
          try {await guard.raw.run("update agent_submissions set input_json=json_set(input_json,'$.text','changed authorization fixture') where conversation_id=?1 and request_id=?2", [decisionConversation, decisionSubmission]);} finally {await guard.close();}
        }
        return providers.question('paperGroup', 'inventory', input.question!, input.signal);
      }).providers;
      assert.ok(changingRecord);
      try {await assert.rejects(decideNote(store.withContextSourceProviders(changingRecord), decisionRequest), /authorization changed/);} finally {
        const guard = await store.connection();
        try {await guard.raw.run('update agent_submissions set input_json=?3 where conversation_id=?1 and request_id=?2', [decisionConversation, decisionSubmission, originalInput]);} finally {await guard.close();}
      }
      const failedBeforeDecision = failedNoteQuestions;
      await assert.rejects(decideUser(store.withContextSourceProviders(failingNotes), {...decisionRequest, requestId: id('b07')}));
      assert.equal(failedNoteQuestions - failedBeforeDecision, 2);
      const decisionSpy = selects(store);
      let acceptedDecision;
      try {acceptedDecision = await decideUser(store, decisionRequest);} finally {decisionSpy.restore();}
      assert.equal(acceptedDecision.action, 'accept');
      assert.equal(decisionSpy.seen().filter(sql => sql === inventoryStatement).length, 2);
      assert.ok(!decisionSpy.seen().includes(coreInventory));
      const questionsBeforeDecisionReplay = failedNoteQuestions;
      assert.deepEqual(await decideUser(store.withContextSourceProviders(failingNotes), decisionRequest), acceptedDecision);
      assert.equal(failedNoteQuestions, questionsBeforeDecisionReplay);
      const undoSpy = selects(store);
      let undoneDecision;
      try {undoneDecision = await decideUser(store, {...decisionRequest, requestId: id('b05'), action: 'undo'});} finally {undoSpy.restore();}
      assert.equal(undoneDecision.action, 'undo');
      assert.equal(undoSpy.seen().filter(sql => sql === inventoryStatement).length, 2);
      assert.ok(!undoSpy.seen().includes(coreInventory));
      const rejectConversation = id('b08'), rejectSubmission = id('b09');
      const rejectGuard = await store.connection();
      let rejectRecord;
      try {
        await rejectGuard.raw.run("insert into agent_conversations(id,title) values(?1,'Legacy reject fixture')", [rejectConversation]);
        rejectRecord = await insertSubmission(rejectGuard.raw, rejectConversation, rejectSubmission, writableRecord.input);
      } finally {await rejectGuard.close();}
      const rejectBackend = new NoteBackend(store, rejectRecord);
      const rejectBefore = await rejectBackend.read(notePath, false, false);
      const rejectProposal = await rejectBackend.commit('decision-reject-patch', [{path: notePath, destination: null, before: rejectBefore, after: rejectBefore.text, edits: []}]);
      assert.ok(rejectProposal[0]?.changeId && rejectProposal[0].generation !== null);
      const legacyRejectGuard = await store.connection();
      try {await legacyRejectGuard.raw.run("update agent_note_patch_candidates set candidate_json=json_set(candidate_json,'$.saved',null) where conversation_id=?1", [rejectConversation]);} finally {await legacyRejectGuard.close();}
      const questionsBeforeReject = failedNoteQuestions;
      const rejectedDecision = await decideUser(store.withContextSourceProviders(failingNotes), {conversationId: rejectConversation, proposalId: rejectProposal[0].changeId, generation: rejectProposal[0].generation, requestId: id('b0a'), action: 'reject'});
      assert.equal(rejectedDecision.action, 'reject');
      assert.equal(failedNoteQuestions, questionsBeforeReject);
      const reviewConversation = id('b0b'), reviewSubmission = id('b0c'), reviewNext = id('b0d');
      const reviewGuard = await store.connection();
      let reviewRecord;
      try {
        await reviewGuard.raw.run("insert into agent_conversations(id,title) values(?1,'Inventory review fixture')", [reviewConversation]);
        reviewRecord = await insertSubmission(reviewGuard.raw, reviewConversation, reviewSubmission, writableRecord.input);
      } finally {await reviewGuard.close();}
      const reviewBackend = new NoteBackend(store, reviewRecord);
      const reviewBefore = await reviewBackend.read(notePath, false, false);
      const reviewStartIndex = reviewBefore.text.indexOf('Inventory note fixture');
      assert.ok(reviewStartIndex >= 0);
      const reviewStart = BigInt(Buffer.byteLength(reviewBefore.text.slice(0, reviewStartIndex)));
      const reviewProposal = await reviewBackend.commit('review-inventory-patch', [{path: notePath, destination: null, before: reviewBefore, after: reviewBefore.text.replace('Inventory note fixture', 'Inventory note reviewed'), edits: [{start: reviewStart, end: reviewStart + BigInt(Buffer.byteLength('Inventory note fixture')), replacement: 'Inventory note reviewed'}]}]);
      assert.ok(reviewProposal[0]?.changeId && reviewProposal[0].generation !== null);
      const reviewRequest = {conversationId: reviewConversation, proposalId: reviewProposal[0].changeId, generation: reviewProposal[0].generation, requestId: id('b0e'), pageId: readingPage, action: 'keep', chunkId: null, document: null, historyRequestId: null, direction: null, expectedRevision: null};
      let reviewAsks = 0;
      const changingReview = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'paperGroup', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
      ]}], async input => {
        reviewAsks += 1;
        if (reviewAsks === 1) {
          const guard = await store.connection();
          try {await insertSubmission(guard.raw, reviewConversation, reviewNext, writableRecord.input);} finally {await guard.close();}
        }
        return providers.question('paperGroup', 'inventory', input.question!, input.signal);
      }).providers;
      assert.ok(changingReview);
      await assert.rejects(resolveNote(store.withContextSourceProviders(changingReview), reviewRequest), /authorization changed/);
      const failedBeforeReview = failedNoteQuestions;
      await assert.rejects(resolveNote(store.withContextSourceProviders(failingNotes), reviewRequest));
      assert.equal(failedNoteQuestions - failedBeforeReview, 2);
      const reviewFailureGuard = await store.connection();
      try {
        assert.equal(Number((await reviewFailureGuard.raw.get('select count(*) as n from agent_note_review_receipts where request_id=?1', [reviewRequest.requestId]))?.n), 0);
        assert.equal(BigInt((await reviewFailureGuard.raw.get('select generation from agent_note_patch_candidates where conversation_id=?1 and proposal_id=?2', [reviewConversation, reviewRequest.proposalId]))!.generation as bigint), reviewRequest.generation);
      } finally {await reviewFailureGuard.close();}
      const reviewSpy = selects(store);
      let reviewed;
      try {reviewed = await resolveNote(store, reviewRequest);} finally {reviewSpy.restore();}
      assert.equal(reviewed.action, 'keep');
      assert.equal(reviewed.review?.state, 'accept');
      assert.equal(reviewSpy.seen().filter(sql => sql === inventoryStatement).length, 2);
      assert.ok(!reviewSpy.seen().includes(coreInventory));
      const questionsBeforeReviewReplay = failedNoteQuestions;
      assert.deepEqual(await resolveNote(store.withContextSourceProviders(failingNotes), reviewRequest), reviewed);
      assert.equal(failedNoteQuestions, questionsBeforeReviewReplay);
      const restoreReview = {...reviewRequest, generation: reviewed.generation, requestId: id('b0f'), action: 'restore', historyRequestId: reviewRequest.requestId, direction: 'undo'};
      const restoreReviewSpy = selects(store);
      let restoredReview;
      try {restoredReview = await resolveNote(store, restoreReview);} finally {restoreReviewSpy.restore();}
      assert.equal(restoredReview.review?.state, 'pending');
      assert.equal(restoreReviewSpy.seen().filter(sql => sql === inventoryStatement).length, 2);
      assert.ok(!restoreReviewSpy.seen().includes(coreInventory));
      const pdfSource = (packageList as {sources: {sourceId: string; attachmentId?: string}[]}).sources.find(source => source.attachmentId === attachmentId);
      assert.ok(pdfSource);
      const pdfCall = {name: 'research_read_source', namespace: null, rawArgumentsJson: null, callId: id('fe'), arguments: {sourceId: pdfSource.sourceId}};
      const preparationSpy = selects(store);
      const originalDocling = store.doclingPreparation;
      store.doclingPreparation = () => undefined;
      try {await new ResourceTools(store, singleGroupRecord, null).prepareContent(pdfCall);} finally {preparationSpy.restore(); store.doclingPreparation = originalDocling;}
      assert.equal(preparationSpy.seen().filter(sql => sql === inventoryStatement).length, 2);
      assert.ok(!preparationSpy.seen().includes(coreInventory));
      const searchPreparationSpy = selects(store);
      store.doclingPreparation = () => undefined;
      try {await new ResourceTools(store, singleGroupRecord, null).prepareContent({...pdfCall, name: 'research_search_sources', arguments: {query: 'sample', sourceId: pdfSource.sourceId}});} finally {searchPreparationSpy.restore(); store.doclingPreparation = originalDocling;}
      assert.equal(searchPreparationSpy.seen().filter(sql => sql === inventoryStatement).length, 2);
      assert.ok(!searchPreparationSpy.seen().includes(coreInventory));
      let preparationAsks = 0, startedDocling = false;
      const changingInventory = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'paperGroup', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
      ]}], async input => {
        preparationAsks += 1;
        if (preparationAsks === 2) {
          const changedGuard = await store.connection();
          try {await changedGuard.raw.run("update attachments set attachment_kind='html' where id=?1", [attachmentId]);} finally {await changedGuard.close();}
        }
        return await providers.question('paperGroup', 'inventory', input.question!, input.signal);
      }).providers;
      assert.ok(changingInventory);
      const changingStore = store.withContextSourceProviders(changingInventory);
      changingStore.doclingPreparation = () => ({ensure: async () => {startedDocling = true; throw new Error('must not start');}} as unknown as ReturnType<AppStore['doclingPreparation']>);
      try {
        await assert.rejects(new ResourceTools(changingStore, singleGroupRecord, null).prepareContent(pdfCall),
          cause => cause instanceof ContextError && cause.kind === 'SourceUnavailable');
        assert.equal(preparationAsks, 2);
        assert.equal(startedDocling, false);
      } finally {
        const restoreGuard = await store.connection();
        try {await restoreGuard.raw.run("update attachments set attachment_kind='pdf' where id=?1", [attachmentId]);} finally {await restoreGuard.close();}
      }
      let secondPreparation!: () => void;
      const secondPreparationEntered = new Promise<void>(resolve => {secondPreparation = resolve;});
      let cancelAsks = 0;
      const cancelPreparation = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'paperGroup', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
      ]}], async input => {
        cancelAsks += 1;
        if (cancelAsks === 2) {
          assert.ok(input.signal);
          secondPreparation();
          await new Promise<void>((_resolve, reject) => input.signal!.addEventListener('abort', () => reject(input.signal!.reason), {once: true}));
        }
        return await providers.question('paperGroup', 'inventory', input.question!, input.signal);
      }).providers;
      assert.ok(cancelPreparation);
      const preparationAbort = new AbortController();
      const canceledPreparation = new ResourceTools(store.withContextSourceProviders(cancelPreparation), singleGroupRecord, null).prepareContent(pdfCall, preparationAbort.signal);
      await secondPreparationEntered;
      preparationAbort.abort();
      await assert.rejects(canceledPreparation, cause => typeof cause === 'object' && cause !== null && 'code' in cause && cause.code === 'Canceled');
      const structuredSpy = selects(store);
      store.doclingPreparation = () => undefined;
      try {await new ResourceTools(store, singleGroupRecord, null).prepareContent({...pdfCall, arguments: {...pdfCall.arguments, view: 'structured'}});} finally {structuredSpy.restore(); store.doclingPreparation = originalDocling;}
      assert.equal(structuredSpy.seen().filter(sql => sql === inventoryStatement).length, 3);
      assert.ok(!structuredSpy.seen().includes(coreInventory));
      const staticSpy = selects(store);
      const originalReadingSource = store.requirePaperReadingSource;
      store.requirePaperReadingSource = () => {throw new Error('synthetic missing static source');};
      try {
        await assert.rejects(new ResourceTools(store, singleGroupRecord, null).evaluate({...pdfCall, arguments: {...pdfCall.arguments, view: 'structured'}}),
          cause => cause instanceof ContextError && cause.kind === 'SourceUnavailable');
      } finally {staticSpy.restore(); store.requirePaperReadingSource = originalReadingSource;}
      assert.equal(staticSpy.seen().filter(sql => sql === inventoryStatement).length, 1);
      assert.ok(!staticSpy.seen().includes(coreInventory));
      let structuredAsks = 0;
      const structuredProviders = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'paperGroup', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
      ]}], async input => {structuredAsks += 1; return providers.question('paperGroup', 'inventory', input.question!, input.signal);}).providers;
      assert.ok(structuredProviders);
      const structuredStore = store.withContextSourceProviders(structuredProviders);
      const structuredCall = {...pdfCall, arguments: {...pdfCall.arguments, view: 'structured'}};
      await authorizeStructured(structuredStore, singleGroupRecord, structuredCall);
      const observedCaptures: string[][] = [];
      const resources = {captureBuild: async (_db: Connection, paperId: string, attachments: string[]) => {
        assert.equal(paperId, itemLeftId);
        observedCaptures.push([...attachments]);
        return {attachments: [...attachments]};
      }} as unknown as PaperContextResources;
      const structuredCache = new StructuredCache();
      const [, firstStructured] = await attemptStructured(structuredStore, singleGroupRecord, structuredCall, resources, structuredCache);
      assert.ok(firstStructured.ok && firstStructured.value.kind === 'Build');
      assert.ok(observedCaptures[0]?.includes(PREPRINT));
      const changeStructuredGuard = await store.connection();
      try {await changeStructuredGuard.raw.run("update attachments set attachment_kind='html' where id=?1", [PREPRINT]);} finally {await changeStructuredGuard.close();}
      try {
        const [, retriedStructured] = await attemptStructured(structuredStore, singleGroupRecord, structuredCall, resources, structuredCache);
        assert.ok(retriedStructured.ok && retriedStructured.value.kind === 'Build');
        assert.ok(!observedCaptures[1]?.includes(PREPRINT));
        assert.equal(structuredAsks, 3);
      } finally {
        const restoreStructuredGuard = await store.connection();
        try {await restoreStructuredGuard.raw.run("update attachments set attachment_kind='pdf' where id=?1", [PREPRINT]);} finally {await restoreStructuredGuard.close();}
      }
      const addedAttachment = id('f9');
      const addedGuard = await store.connection();
      try {await addedGuard.raw.run("insert into attachments(id,item_id,content_sha256,display_name,attachment_kind,created_at) values(?1,?2,?3,'new-source.pdf','pdf',?4)", [addedAttachment, itemLeftId, contentSha, at]);} finally {await addedGuard.close();}
      try {
        const current = await new ResourceTools(store, singleGroupRecord, null).evaluate(discoveryCall) as {sources: {attachmentId?: string; access: string}[]};
        assert.ok(current.sources.some(source => source.attachmentId === addedAttachment && source.access === 'readOnly'));
        assert.deepEqual(current, await new ResourceTools(own, singleGroupRecord, null).evaluate(discoveryCall));
        const excludedGroup = {...singleGroup, parts: [{resource: {...paper.resource, attachmentId: PREPRINT}, label: 'Excluded', selected: false, access: 'readOnly' as const}]};
        await prepareContext(store, models, {...groupPrepare, requestId: id('fa'), resources: [excludedGroup]});
        const excludedGuard = await store.connection();
        let excludedRecord;
        try {excludedRecord = await readSubmission(excludedGuard.raw, singleGroupConversation, id('fa'));} finally {await excludedGuard.close();}
        assert.ok(excludedRecord);
        const excluded = await new ResourceTools(store, excludedRecord, null).evaluate(discoveryCall) as {sources: {attachmentId?: string}[]};
        assert.ok(!excluded.sources.some(source => source.attachmentId === PREPRINT));
        assert.deepEqual(excluded, await new ResourceTools(own, excludedRecord, null).evaluate(discoveryCall));
      } finally {
        const removeGuard = await store.connection();
        try {await removeGuard.raw.run('delete from attachments where id=?1', [addedAttachment]);} finally {await removeGuard.close();}
      }
      for (const result of [
        {kind: 'paperGroup', resourceId: id('a2'), members: []},
        {kind: 'paperGroup', resourceId: itemLeftId, members: [{id: attachmentId, label: 'first'}, {id: attachmentId, label: 'duplicate'}]},
        {kind: 'paperGroup', resourceId: itemLeftId, members: [{id: 1, label: 'invalid'}]},
      ]) {
        const malformed = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
          {kind: 'paperGroup', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
        ]}], async () => result).providers;
        assert.ok(malformed);
        const refusedSpy = selects(store);
        try {
          await assert.rejects(new ResourceTools(store.withContextSourceProviders(malformed), singleGroupRecord, null).evaluate(discoveryCall),
            cause => cause instanceof ContextError && cause.kind === 'Unavailable');
          assert.ok(!refusedSpy.seen().includes(coreInventory), 'malformed inventory fell back to Core');
          await assert.rejects(new ResourceTools(store.withContextSourceProviders(malformed), {...singleGroupRecord, conversation_id: id('e9')}, null).evaluate(discoveryCall),
            cause => cause instanceof ContextError && cause.kind === 'ConversationUnavailable');
        } finally {refusedSpy.restore();}
      }
      const foreign = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'paperGroup', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
      ]}], async () => ({kind: 'paperGroup', resourceId: itemLeftId, members: [{id: id('a3'), label: 'foreign.pdf'}]})).providers;
      assert.ok(foreign);
      const foreignResult = await new ResourceTools(store.withContextSourceProviders(foreign), singleGroupRecord, null).evaluate(discoveryCall) as {sources: {attachmentId?: string}[]};
      assert.ok(!foreignResult.sources.some(source => source.attachmentId === id('a3')), 'foreign attachment became authorized');
      let inventoryEntered!: () => void;
      const inventoryArrived = new Promise<void>(resolve => {inventoryEntered = resolve;});
      const cancelInventory = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'paperGroup', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
      ]}], async input => {assert.ok(input.signal); inventoryEntered(); await new Promise<void>((_resolve, reject) => input.signal!.addEventListener('abort', () => reject(input.signal!.reason), {once: true}));}).providers;
      assert.ok(cancelInventory);
      const inventoryAbort = new AbortController();
      const canceledInventory = new ResourceTools(store.withContextSourceProviders(cancelInventory), singleGroupRecord, null).authorizeAndExecute(discoveryCall, inventoryAbort.signal);
      await inventoryArrived;
      inventoryAbort.abort();
      await assert.rejects(canceledInventory, cause => typeof cause === 'object' && cause !== null && 'code' in cause && cause.code === 'Canceled');
      const writingRecordGuard = await store.connection();
      let writingGroupRecord;
      try {writingGroupRecord = await readSubmission(writingRecordGuard.raw, writingGroupConversation, id('f4'));} finally {await writingRecordGuard.close();}
      assert.ok(writingGroupRecord);
      const secondPaperGroup = {...singleGroup, resourceId: id('a4')};
      await prepareContext(store, models, {...groupPrepare, requestId: id('fd'), resources: [singleGroup, secondPaperGroup, writingGroup, paper.resource]});
      const mixedGuard = await store.connection();
      let mixedRecord;
      try {mixedRecord = await readSubmission(mixedGuard.raw, singleGroupConversation, id('fd'));} finally {await mixedGuard.close();}
      assert.ok(mixedRecord);
      const mixedSpy = selects(store);
      const priorWritingSource = store.workspaceResourceSource;
      store.workspaceResourceSource = () => ({...writingFixture(), listTextPaths: async () => assert.fail('Core read the mixed writing inventory')});
      let mixedList;
      try {mixedList = await new ResourceTools(store, mixedRecord, null).evaluate(discoveryCall);} finally {mixedSpy.restore(); store.workspaceResourceSource = priorWritingSource;}
      assert.equal(mixedSpy.seen().filter(sql => sql === inventoryStatement).length, 2);
      assert.ok(mixedSpy.seen().includes(await statement('writing_projects', 'project-context-text-paths.v1.sql')));
      assert.ok(!mixedSpy.seen().includes(coreInventory));
      assert.deepEqual(mixedList, await new ResourceTools(own, mixedRecord, null).evaluate(discoveryCall));
      const mixedFind = {...discoveryCall, name: 'research_find_sources', arguments: {resourceType: 'manuscriptFile'}};
      const findSpy = selects(store);
      let foundMixed;
      try {foundMixed = await new ResourceTools(store, mixedRecord, null).evaluate(mixedFind);} finally {findSpy.restore();}
      assert.equal(findSpy.seen().filter(sql => sql === inventoryStatement).length, 2);
      assert.deepEqual(foundMixed, await new ResourceTools(own, mixedRecord, null).evaluate(mixedFind));
      const historical = {...mixedRecord.input.context[0]!, sourceId: 'historical-fixture', anchor: null, text: '{"label":"Historical"}'};
      const legacyWriting = {...historical, sourceId: 'legacy-writing-fixture', kind: 'manuscript' as const, resourceId: 'chapters/main.tex',
        anchor: JSON.stringify({contextOwner: {kind: 'manuscript', resourceId: DRAFT}, manuscriptId: DRAFT, contextAccess: 'readOnly'})};
      const withHistory = {...mixedRecord, input: {...mixedRecord.input, context: [...mixedRecord.input.context, historical, legacyWriting]}};
      const historySpy = selects(store);
      let historyList;
      try {historyList = await new ResourceTools(store, withHistory, null).evaluate(discoveryCall);} finally {historySpy.restore();}
      assert.equal(historySpy.seen().filter(sql => sql === inventoryStatement).length, 2);
      assert.ok(!historySpy.seen().includes(coreInventory));
      assert.deepEqual(historyList, await new ResourceTools(own, withHistory, null).evaluate(discoveryCall));
      const mixedKinds: string[] = [];
      const failedMixed = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'paperGroup', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
        {kind: 'manuscript', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
      ]}], async input => {
        mixedKinds.push(input.resource.kind);
        if (input.resource.kind === 'manuscript') throw new Error('synthetic failure');
        return await providers.question('paperGroup', 'inventory', input.question!, input.signal);
      }).providers;
      assert.ok(failedMixed);
      const failedMixedStore = store.withContextSourceProviders(failedMixed);
      failedMixedStore.workspaceResourceSource = () => writingFixture();
      await assert.rejects(new ResourceTools(failedMixedStore, mixedRecord, null).evaluate(discoveryCall),
        cause => cause instanceof ContextError && cause.kind === 'Unavailable');
      assert.deepEqual(mixedKinds, ['paperGroup', 'paperGroup', 'manuscript']);
      await assert.rejects(new ResourceTools(failedMixedStore, {...mixedRecord, conversation_id: id('e9')}, null).evaluate(discoveryCall),
        cause => cause instanceof ContextError && cause.kind === 'ConversationUnavailable');
      let boundedAsks = 0;
      const bounded = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'paperGroup', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
      ]}], async () => {boundedAsks += 1; return {kind: 'paperGroup', resourceId: itemLeftId, members: []};}).providers;
      assert.ok(bounded);
      const boundedStore = store.withContextSourceProviders(bounded);
      assert.equal((await observeInventory(boundedStore, [singleGroup, singleGroup])).size, 1);
      assert.equal(boundedAsks, 1);
      assert.equal((await observeInventory(boundedStore, Array(33).fill(singleGroup))).size, 0);
      assert.equal(boundedAsks, 1);
      const atLimit = {...mixedRecord, input: {...mixedRecord.input, context: [mixedRecord.input.context[0]!, ...Array(31).fill(historical)]}};
      const limitSpy = selects(store);
      let limitList;
      try {limitList = await new ResourceTools(store, atLimit, null).evaluate(discoveryCall);} finally {limitSpy.restore();}
      assert.ok(limitSpy.seen().includes(inventoryStatement));
      assert.deepEqual(limitList, await new ResourceTools(own, atLimit, null).evaluate(discoveryCall));
      const oversized = {...mixedRecord, input: {...mixedRecord.input, context: [mixedRecord.input.context[0]!, ...Array(32).fill(historical)]}};
      assert.deepEqual(await new ResourceTools(boundedStore, oversized, null).evaluate(discoveryCall),
        await new ResourceTools(own, oversized, null).evaluate(discoveryCall));
      assert.equal(boundedAsks, 1, 'historical sources must count toward the observation bound');
      const betweenGroupsAbort = new AbortController();
      const betweenGroups = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'paperGroup', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
      ]}], async () => {betweenGroupsAbort.abort(); return {kind: 'paperGroup', resourceId: itemLeftId, members: []};}).providers;
      assert.ok(betweenGroups);
      await assert.rejects(observeInventory(store.withContextSourceProviders(betweenGroups), [singleGroup, secondPaperGroup], betweenGroupsAbort.signal),
        cause => cause === betweenGroupsAbort.signal.reason);
      assert.equal(providers.provider('manuscript')?.inventory, 'inventory_context_group');
      const writingInventorySpy = selects(store);
      const originalWritingSource = store.workspaceResourceSource;
      store.workspaceResourceSource = () => ({...writingFixture(), listTextPaths: async () => assert.fail('Core read the writing inventory')});
      let actualWritingList;
      try {actualWritingList = await new ResourceTools(store, writingGroupRecord, null).evaluate(discoveryCall);} finally {writingInventorySpy.restore(); store.workspaceResourceSource = originalWritingSource;}
      assert.ok(writingInventorySpy.seen().includes(await statement('writing_projects', 'project-context-text-paths.v1.sql')));
      assert.deepEqual(actualWritingList, await new ResourceTools(own, writingGroupRecord, null).evaluate(discoveryCall));
      const excludedWriting = {...writingGroup, parts: [{resource: {kind: 'manuscriptFile' as const, resourceId: DRAFT, path: 'draft.sty'}, label: 'Excluded', selected: false, access: 'readOnly' as const}]};
      await prepareContext(store, models, {...groupPrepare, conversationId: writingGroupConversation, requestId: id('fc'), resources: [excludedWriting]});
      const excludedWritingGuard = await store.connection();
      let excludedWritingRecord;
      try {excludedWritingRecord = await readSubmission(excludedWritingGuard.raw, writingGroupConversation, id('fc'));} finally {await excludedWritingGuard.close();}
      assert.ok(excludedWritingRecord);
      const excludedWritingList = await new ResourceTools(store, excludedWritingRecord, null).evaluate(discoveryCall) as {sources: {name: string}[]};
      assert.ok(!excludedWritingList.sources.some(source => source.name === 'draft.sty'));
      assert.deepEqual(excludedWritingList, await new ResourceTools(own, excludedWritingRecord, null).evaluate(discoveryCall));
      const addedWritingGuard = await store.connection();
      try {await addedWritingGuard.raw.run("insert into manuscript_files(manuscript_id,relative_path,file_kind,byte_size,sha256,modified_at) values(?1,'z-new.tex','tex',8,?2,?3)", [DRAFT, contentSha, at]);} finally {await addedWritingGuard.close();}
      try {
        const current = await new ResourceTools(store, writingGroupRecord, null).evaluate(discoveryCall) as {sources: {name: string; access: string}[]};
        assert.ok(current.sources.some(source => source.name === 'z-new.tex' && source.access === 'readOnly'));
        assert.deepEqual(current, await new ResourceTools(own, writingGroupRecord, null).evaluate(discoveryCall));
      } finally {
        const removeWritingGuard = await store.connection();
        try {await removeWritingGuard.raw.run("delete from manuscript_files where manuscript_id=?1 and relative_path='z-new.tex'", [DRAFT]);} finally {await removeWritingGuard.close();}
      }
      const writingInventory = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'manuscript', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
      ]}], async input => {
        assert.deepEqual(input.question, {question: 'inventory', kind: 'manuscript', resourceId: DRAFT});
        return {kind: 'manuscript', resourceId: DRAFT, members: ['chapters/main.tex', 'draft.sty', 'refs.bib'].map(path => ({id: path, label: path}))};
      }).providers;
      assert.ok(writingInventory);
      const writingInventoryStore = store.withContextSourceProviders(writingInventory);
      writingInventoryStore.workspaceResourceSource = () => writingFixture();
      assert.deepEqual(await new ResourceTools(writingInventoryStore, writingGroupRecord, null).evaluate(discoveryCall),
        await new ResourceTools(own, writingGroupRecord, null).evaluate(discoveryCall));
      const invalidWritingInventory = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'manuscript', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
      ]}], async () => ({kind: 'manuscript', resourceId: DRAFT, members: [{id: '../outside.tex', label: '../outside.tex'}]})).providers;
      assert.ok(invalidWritingInventory);
      const invalidWritingStore = store.withContextSourceProviders(invalidWritingInventory);
      invalidWritingStore.workspaceResourceSource = () => writingFixture();
      await assert.rejects(new ResourceTools(invalidWritingStore, writingGroupRecord, null).evaluate(discoveryCall),
        cause => cause instanceof ContextError && cause.kind === 'Unavailable');
      let unrelatedAsks = 0;
      const withoutLabel = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'paper', operation: 'read', capability: 'sample.read'},
      ]}], async () => {unrelatedAsks += 1; throw new Error('must keep old label route');}).providers;
      assert.ok(withoutLabel);
      observed.length = 0;
      await new ResourceTools(store.withContextSourceProviders(withoutLabel), discoveryRecord, null).evaluate(discoveryCall);
      assert.equal(unrelatedAsks, 0);
      assert.ok(observed.some(sql => sql.includes('a.display_name as label')));
      const malformedLabel = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'paper', label: 'label', labelCapability: 'sample.label'},
      ]}], async () => ({resource: {...paper.resource, resourceId: id('a2')}, label: 'wrong identity'})).providers;
      assert.ok(malformedLabel);
      observed.length = 0;
      await assert.rejects(new ResourceTools(store.withContextSourceProviders(malformedLabel), discoveryRecord, null).evaluate(discoveryCall), cause => cause instanceof ContextError && cause.kind === 'Unavailable');
      assert.ok(!observed.some(sql => sql.includes('a.display_name as label')));
      await new ResourceTools(store.withContextSourceProviders(grouped), groupDiscoveryRecord, null).evaluate(discoveryCall);
      assert.equal(asks, 0);
      await assert.rejects(new ResourceTools(failingStore, discoveryRecord, null).evaluate(discoveryCall), cause => cause instanceof ContextError && cause.kind === 'Unavailable');
      const failedDiscovery = await new ResourceTools(failingStore, discoveryRecord, null).authorizeAndExecute(discoveryCall);
      assert.equal(failedDiscovery.is_error, true);
      assert.equal(JSON.parse(failedDiscovery.content).error, 'context submission unavailable');
      await assert.rejects(new ResourceTools(failingStore, {...discoveryRecord, conversation_id: id('e9')}, null).evaluate(discoveryCall), cause => cause instanceof ContextError && cause.kind === 'ConversationUnavailable');
      let discoveryEntered!: () => void;
      const discoveryArrived = new Promise<void>(resolve => {discoveryEntered = resolve;});
      const cancelProvider = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
        {kind: 'paper', label: 'label', labelCapability: 'sample.label'},
      ]}], async input => {assert.ok(input.signal); discoveryEntered(); await new Promise<void>((_resolve, reject) => input.signal!.addEventListener('abort', () => reject(input.signal!.reason), {once: true}));}).providers;
      assert.ok(cancelProvider);
      const cancellation = new AbortController();
      const canceled = new ResourceTools(store.withContextSourceProviders(cancelProvider), discoveryRecord, null).authorizeAndExecute(discoveryCall, cancellation.signal);
      await discoveryArrived;
      cancellation.abort();
      await assert.rejects(canceled, cause => typeof cause === 'object' && cause !== null && 'code' in cause && cause.code === 'Canceled');
      for (const [tag, managedTag, resource] of [['d9', 'db', paper.resource], ['da', 'dc', manuscript.resource]] as const) {
        observed.length = 0;
        const request = {...prepareRequest, requestId: id(tag), resources: [resource], userInput: fileMention(prepareRequest.text, resource)};
        const prepared = await prepareContext(store, models, request);
        const mention = prepared.input.userInput.find(item => item.type === 'mention');
        assert.ok(mention?.type === 'mention' && mention.target.kind === 'file');
        assert.equal(mention.target.sourceId, prepared.input.context[0]!.sourceId);
        const managed = await prepareContextSubmission(store, models, {...request, requestId: id(managedTag)}, environment.epoch);
        assert.equal(managed.status.type, 'committed');
        const managedMention = managed.status.result.input.userInput.find(item => item.type === 'mention');
        assert.ok(managedMention?.type === 'mention' && managedMention.target.kind === 'file');
        assert.equal(managedMention.target.sourceId, managed.status.result.input.context[0]!.sourceId);
        assert.ok(!observed.some(sql => sql.includes('a.display_name as label') || sql.includes('f.relative_path as label')), 'selected mention queried Core label SQL');
      }
      const otherMention = fileMention(prepareRequest.text, manuscript.resource);
      const unselectedMention = {...prepareRequest, requestId: id('dd'), userInput: otherMention};
      observed.length = 0;
      const unselectedPrepared = await prepareContext(store, models, unselectedMention);
      assert.deepEqual(unselectedPrepared.input.userInput, otherMention);
      assert.ok(observed.some(sql => sql.includes('f.relative_path as label')), 'unselected mention did not retain Core lookup');
      const unprovenFailure = {...prepareRequest, requestId: id('d0')};
      await assert.rejects(prepareContext(failingStore, models, unprovenFailure), cause => cause instanceof ContextError && cause.kind === 'Unavailable');
      const missingConversation = {...unprovenFailure, requestId: id('d1'), conversationId: id('d2')};
      await assert.rejects(prepareContext(failingStore, models, missingConversation), cause => cause instanceof ContextError && cause.kind === 'ConversationUnavailable');
      const unprovenGroup = {...groupRequest, requestId: id('d3')};
      await assert.rejects(prepareContext(store.withContextSourceProviders(grouped), models, unprovenGroup), cause => cause instanceof ContextError && cause.kind === 'Unavailable');
      assert.equal(asks, 2);
      assert.equal((await prepareContext(store, models, unprovenGroup)).requestId, unprovenGroup.requestId);
      asks = 0;
      let reached!: () => void, continuePreparation!: () => void;
      const reachedGate = new Promise<void>(resolve => {reached = resolve;});
      const preparationGate = new Promise<void>(resolve => {continuePreparation = resolve;});
      const delayedUnproven = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'f'.repeat(64), contextSources: [
        {kind: 'paper', label: 'label', labelCapability: 'sample.label'},
      ]}], async input => {reached(); await preparationGate; return {resource: (input.question as {resource: unknown}).resource, label: 'frozen'};}).providers;
      assert.ok(delayedUnproven);
      const unprovenChanging = {...prepareRequest, requestId: id('d4'), resources: [structuredClone(paper.resource)]};
      const unprovenPending = prepareContext(store.withContextSourceProviders(delayedUnproven), models, unprovenChanging);
      await reachedGate;
      unprovenChanging.resources[0]!.resourceId = id('a2');
      continuePreparation();
      const unprovenFrozen = await unprovenPending;
      assert.equal(JSON.parse(unprovenFrozen.input.context[0]!.anchor!).resource.resourceId, itemLeftId);
      const queueConversation = id('d5'), unprovenQueueInput = id('d6');
      const queueGuard = await store.connection();
      try {await queueGuard.raw.run("insert into agent_conversations(id,title) values(?1,'Unmanaged queue')", [queueConversation]);} finally {await queueGuard.close();}
      await store.sharedAgentConnection().withGuard(guard => applyChecked(guard.raw, queueConversation, id('d7'), 0n,
        {kind: 'add', input: {id: unprovenQueueInput, text: prepareRequest.text, userInput: [], origin: null}}, async () => {}));
      const unprovenQueue = {...prepareRequest, conversationId: queueConversation, requestId: id('d8'), queue: {inputId: unprovenQueueInput, expectedRevision: 1n}};
      assert.equal((await prepareContext(store, models, unprovenQueue)).queue?.expectedRevision, 2n);
      const unprovenCheck = await store.connection();
      try {assert.equal(Number((await unprovenCheck.raw.get('select count(*) as n from agent_submissions where request_id=?1', [unprovenFailure.requestId]))?.n), 0);}
      finally {await unprovenCheck.close();}
    } finally {raw.get = rawGet;}
    // A change in the library is the next search's: the first item goes to the trash.
    const guard = await store.connection();
    try {await guard.raw.run('update bibliographic_items set trashed_at=?1 where id=?2', [at, itemLeftId]);} finally {await guard.close();}
    assert.deepEqual(await searchResources(store, 'left'), []);
    assert.deepEqual(await searchResources(own, 'left'), []);
    await assert.rejects(recommend(store, paper), cause => cause instanceof ContextError && cause.kind === 'SourceUnavailable');
  } finally {
    await runtime.close();
  }

  // A cold reopen composes the same providers, and the two paths still answer alike.
  const again = await openRuntime(profile, {compose: true});
  try {
    const providers = again.store.contextSourceProviders();
    assert.deepEqual([providers?.provider('paper')?.search, providers?.provider('manuscriptFile')?.search], ['search_context_papers', 'search_context_manuscript_files']);
    const reopened = await readConfigurationEnvironment(again.store, {operationId: id('be'), conversationId: WRITING_CONVERSATION});
    assert.equal(reopened.configuration?.revision, 1n);
    assert.deepEqual(reopened.configuration?.state, {schemaVersion: 1, persistent: [{label: 'candidate', resource: {kind: 'manuscriptFile', resourceId: DRAFT, path: 'chapters/main.tex'}}], temporary: []});
    const neverModel = {prepare: async () => {throw new Error('cold replay must not prepare a model');}} as unknown as AgentModelResolver;
    const coldReplay = await prepareContextSubmission(again.store, neverModel, {conversationId: GENERAL_CONVERSATION, requestId: GENERAL_OPERATION,
      text: 'Review the source', userInput: [], resources: [{kind: 'paper', resourceId: itemLeftId, attachmentId, pageIndex: null}], retrieval: null, model: null, queue: null}, contextEpoch);
    assert.equal(coldReplay.status.type, 'committed');
    assert.equal(coldReplay.status.proof.replayed, true);
    const coldGuard = await again.store.connection();
    let coldGroup;
    try {coldGroup = await readSubmission(coldGuard.raw, id('f1'), id('f3'));} finally {await coldGuard.close();}
    assert.ok(coldGroup);
    const coldCall = {name: 'research_list_sources', namespace: null, rawArgumentsJson: null, callId: id('fb'), arguments: {}};
    await assert.rejects(new ResourceTools(again.store, coldGroup, null).evaluate(coldCall), cause => cause instanceof ContextError && cause.kind === 'SourceUnavailable');
    const restoreGuard = await again.store.connection();
    try {await restoreGuard.raw.run('update bibliographic_items set trashed_at=null where id=?1', [itemLeftId]);} finally {await restoreGuard.close();}
    try {
      assert.deepEqual(await new ResourceTools(again.store, coldGroup, null).evaluate(coldCall),
        await new ResourceTools(again.store.withContextSourceProviders(undefined), coldGroup, null).evaluate(coldCall));
    } finally {
      const trashGuard = await again.store.connection();
      try {await trashGuard.raw.run('update bibliographic_items set trashed_at=?1 where id=?2', [at, itemLeftId]);} finally {await trashGuard.close();}
    }
    for (const query of QUERIES) assert.deepEqual(await searchResources(again.store, query), await searchResources(again.store.withContextSourceProviders(undefined), query), query);
  } finally {
    await again.close();
  }

  console.log(JSON.stringify({status: 'passed', queries: QUERIES.length, asked: ['paper', 'manuscriptFile'], coreReads: ['note'],
    packages: {literature_library: 'search_context_papers', writing_projects: 'search_context_manuscript_files'},
    recommendationLabelsVerified: true, writingValidationFixture: true, coldReopenVerified: true}));
} finally {
  await rm(profile.root, {recursive: true, force: true});
}

await test('independent writing binding observes labels again on each retry', async t => {
  const f = await writingBindingFixture(t), p = await prepareFixture(t), command = prepareIntent();
  await p.sql.run("insert into research_projects(id,title,summary,created_at) values('synthetic-writing','Synthetic','','original')");
  await p.sql.run("insert into manuscripts(id,project_id,title,root_path,created_at,updated_at) values(?1,'synthetic-writing','Synthetic','main.tex','original','original')", f.id);
  await p.sql.run("insert into manuscript_files(manuscript_id,relative_path,file_kind,byte_size,sha256,modified_at) values(?1,'main.tex','tex',15,?2,'original')", f.id, 'a'.repeat(64));
  let asks = 0;
  const providers = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
    {kind: 'manuscriptFile', label: 'label', labelCapability: 'sample.label'},
  ]}], async input => {
    asks += 1;
    const guard = await p.store.connection();
    try {
      const row = await guard.raw.get('select modified_at from manuscript_files where manuscript_id=?1 and relative_path=?2', [f.id, 'main.tex']);
      return {resource: (input.question as {resource: unknown}).resource, label: row?.modified_at};
    } finally {await guard.close();}
  }).providers;
  assert.ok(providers);
  command.request.resources = [{kind: 'manuscriptFile', resourceId: f.id, path: 'main.tex'}];
  const actualDecision = f.service.projectDecision.bind(f.service);
  t.mock.method(f.service, 'projectDecision', async (...args) => {
    await p.database.withGuard(guard => guard.raw.run("update manuscript_files set modified_at='changed' where manuscript_id=?1 and relative_path='main.tex'", [f.id]));
    return actualDecision(...args);
  });
  const actualAttempt = p.database.prepareContextWithReader.bind(p.database);
  let attempts = 0;
  const inventoryObservations: unknown[] = [];
  t.mock.method(p.database, 'prepareContextWithReader', async (...args) => {
    attempts += 1;
    if (args[1].inventories !== undefined) inventoryObservations.push([...args[1].inventories.values()]);
    if (attempts === 1) throw Flow.need({kind: 'prepareAgentFileChanges', relativePaths: ['main.tex']});
    return actualAttempt(...args);
  });
  const models = {prepare: async () => ({identity: () => p.source.model[0], reasoningEffort: () => null, serviceTier: () => null})} as unknown as AgentModelResolver;
  const result = await prepareContextSubmission(p.store.withContextSourceProviders(providers).withNativeWritingContext(f.binding), models, command.request, null);
  assert.equal(result.status.type, 'committed');
  assert.equal(attempts, 2);
  assert.equal(asks, 2);
  assert.equal(JSON.parse(result.status.result.input.context[0]!.text).label, 'changed');
  const duplicate = {...command.request, requestId: id('cd'), resources: [command.request.resources[0]!, command.request.resources[0]!]};
  const duplicateResult = await prepareContextSubmission(p.store.withContextSourceProviders(providers).withNativeWritingContext(f.binding), models, duplicate, null);
  assert.equal(duplicateResult.status.type, 'committed');
  assert.equal(asks, 2);
  const paperId = id('b20');
  await p.sql.run("insert into bibliographic_items(id,item_type,title,created_at,updated_at) values(?1,'journalArticle','Retry paper','original','original')", [paperId]);
  const page = await insertReadingFixture(p.sql, id('b21'), 'Retry note');
  await p.sql.run('update reading_note_sources set paper_id_snapshot=?2 where page_id=?1', [page, paperId]);
  let inventoryAsks = 0;
  const retryProviders = ContextSourceProviders.new([{pluginId: 'sample-provider', packageKey: 'a'.repeat(64), contextSources: [
    {kind: 'paperGroup', inventory: 'inventory', inventoryCapability: 'sample.inventory'},
  ]}], async input => {
    inventoryAsks += 1;
    const question = input.question as {kind: string; resourceId: string};
    return {kind: question.kind, resourceId: question.resourceId, members: [{id: id('b22'), label: `Attempt ${inventoryAsks}`}]};
  }).providers;
  assert.ok(retryProviders);
  const retryGroup = {kind: 'paperGroup' as const, resourceId: paperId, parts: [], newMemberAccess: 'readOnly' as const, groupAccess: 'readOnly' as const};
  const retry = {...command.request, requestId: id('b23'), resources: [command.request.resources[0]!, retryGroup, {kind: 'note' as const, resourceId: page}]};
  attempts = 0;
  const retried = await prepareContextSubmission(p.store.withContextSourceProviders(retryProviders).withNativeWritingContext(f.binding), models, retry, null);
  assert.equal(retried.status.type, 'committed');
  assert.equal(attempts, 2);
  assert.equal(inventoryAsks, 2);
  assert.deepEqual(inventoryObservations, [[[{id: id('b22'), label: 'Attempt 1'}]], [[{id: id('b22'), label: 'Attempt 2'}]]]);
});
