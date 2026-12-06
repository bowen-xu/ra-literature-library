// End-to-end acceptance of the context resource search over the built literature and writing
// packages (plan 6.5, second slice). Core asks each package for the kinds it declares a search
// for — the papers of the literature package, the manuscript files of the writing package —
// before it takes its own connection, and reads only the notes itself. The same store without
// providers runs Core's own SQL, the search as it always was: for every query below the two
// answer the same, before and after a cold reopen.
import assert from 'node:assert/strict';
import {readFile, rm} from 'node:fs/promises';
import path from 'node:path';
import type {Connection} from '../../../../ra-workbench/services/core/src/storage/connection.mts';
import type {AppStore} from '../../../../ra-workbench/services/core/src/storage/app-store.mts';
import {searchResources} from '../../../../ra-workbench/services/core/src/agent/context-session/index.mts';
import {LITERATURE_BACKEND_OPERATIONS, LITERATURE_CATALOG_READ_CAPABILITY} from '../../backend/src/plugin-data-declaration.mts';
import {at, attachmentId, callOp, contentSha, createProfile, itemLeftId, openRuntime, projectId, seedFixtureData} from './literature-backend-harness.mts';

const id = (tag: string) => `${tag.padStart(8, '0')}-0000-4000-8000-${tag.padStart(12, '0')}`;
const DRAFT = id('a6'), NOTE = id('a8'), PREPRINT = id('a1');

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
    // A change in the library is the next search's: the first item goes to the trash.
    const guard = await store.connection();
    try {await guard.raw.run('update bibliographic_items set trashed_at=?1 where id=?2', [at, itemLeftId]);} finally {await guard.close();}
    assert.deepEqual(await searchResources(store, 'left'), []);
    assert.deepEqual(await searchResources(own, 'left'), []);
  } finally {
    await runtime.close();
  }

  // A cold reopen composes the same providers, and the two paths still answer alike.
  const again = await openRuntime(profile, {compose: true});
  try {
    const providers = again.store.contextSourceProviders();
    assert.deepEqual([providers?.provider('paper')?.search, providers?.provider('manuscriptFile')?.search], ['search_context_papers', 'search_context_manuscript_files']);
    for (const query of QUERIES) assert.deepEqual(await searchResources(again.store, query), await searchResources(again.store.withContextSourceProviders(undefined), query), query);
  } finally {
    await again.close();
  }

  console.log(JSON.stringify({status: 'passed', queries: QUERIES.length, asked: ['paper', 'manuscriptFile'], coreReads: ['note'],
    packages: {literature_library: 'search_context_papers', writing_projects: 'search_context_manuscript_files'}, coldReopenVerified: true}));
} finally {
  await rm(profile.root, {recursive: true, force: true});
}
