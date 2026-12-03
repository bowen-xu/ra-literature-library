// The package's take-back statements through Core's real import executor on a
// real store. An import that created an item and then failed keeps the item
// while an analysis binding or submission still refers to it; otherwise the
// item goes together with the reading-history migrations, legacy sessions,
// submission scopes and project membership kept only for it. Runs on Node with
// the same Core source, SQLite library and store startup as the application.
import assert from 'node:assert/strict';
import {copyFile, mkdir, mkdtemp, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import type {Connection} from '../../../../ra-workbench/services/core/src/storage/connection.mts';
import {openNoteProjectionRuntime} from '../../../../ra-workbench/services/core/src/notes/catalog/node-runtime.mts';
import {AppStore} from '../../../../ra-workbench/services/core/src/storage/app-store.mts';
import {AppStorePorts} from '../../../../ra-workbench/services/core/src/storage/ports.mts';
import {sources} from '../../../../ra-workbench/services/core/src/app/core-sources.mts';
import {RuntimeEvents} from '../../../../ra-workbench/services/core/src/runtime-events.mts';
import {RuntimePluginCatalog} from '../../../../ra-workbench/services/core/src/runtime-plugins/index.mts';
import {PdfStorage, attach, progress} from '../../../../ra-workbench/services/core/src/runtime-plugins/literature-pdf-import/execute.mts';
import {PackageImportRollback, PdfImportResources} from '../../../../ra-workbench/services/core/src/runtime-plugins/literature-pdf-import/resources.mts';
import {ImportJobsResources} from '../../../../ra-workbench/services/core/src/runtime-plugins/literature-import-jobs/resources.mts';
import {CatalogResources} from '../../../../ra-workbench/services/core/src/runtime-plugins/literature-catalog/data.mts';
import {SaveResources} from '../../../../ra-workbench/services/core/src/runtime-plugins/literature-catalog/save.mts';
import {AttachmentResources} from '../../../../ra-workbench/services/core/src/runtime-plugins/literature-attachments/resources.mts';

const data = fileURLToPath(new URL('../../backend/data/', import.meta.url));
const at = '2026-01-01T00:00:00.000Z';
const uuid = (digit: string) => `${digit.repeat(8)}-0000-4000-8000-${digit.repeat(12)}`;
/** `kept` is referred to by an analysis binding and a submission, `taken` only has rows that follow it, `other` shows that the statements touch nothing else. */
const kept = uuid('1'), taken = uuid('2'), other = uuid('3'), project = uuid('4');
/** `anchor` owns the snapshot that the scopes of `taken` and `other` cite: the schema never lets an item that has its own snapshot be taken back. */
const anchor = uuid('5');
const snapshots = {kept: uuid('6'), cited: uuid('7')} as const;
const workflow = uuid('8'), turn = uuid('9'), attempt = uuid('a');
const conversation = {binding: uuid('b'), history: uuid('c'), session: uuid('d'), takenScope: uuid('e'), otherScope: uuid('f')};
const owners = ['agent_paper_analysis_bindings', 'agent_paper_analysis_submissions', 'agent_paper_reading_history_migrations',
  'agent_paper_reading_legacy_sessions', 'agent_paper_submission_scopes', 'project_items'] as const;
/** The tables the item's take-back must not touch: they belong to the Agent, the analysis and the project, not to the item. */
const parents = ['agent_conversations', 'agent_submissions', 'paper_analysis_workflows', 'paper_analysis_turns', 'paper_analysis_turn_attempts', 'paper_context_snapshots', 'research_projects'] as const;
type Rows = Readonly<Record<string, readonly Record<string, unknown>[]>>;
const rows = async (db: Connection): Promise<Rows> => Object.fromEntries(await Promise.all(owners.map(async table => [table, await db.all<Record<string, unknown>>(`select * from ${table} order by 1, 2`)])));
const counts = async (db: Connection): Promise<Readonly<Record<string, number>>> => Object.fromEntries(await Promise.all(parents.map(async table => [table, Number((await db.get(`select count(*) as count from ${table}`))?.count)])));
const items = async (db: Connection): Promise<readonly string[]> => (await db.all<{id: string}>('select id from bibliographic_items order by id')).map(row => row.id);
const remaining = (...ids: string[]): readonly string[] => [...ids].sort();
const paperOf = (row: Record<string, unknown>): unknown => 'paper_id' in row ? row.paper_id : row.item_id;

async function seed(db: Connection): Promise<void> {
  const run = async (sql: string, parameters: readonly string[] = []): Promise<void> => {
    try {await db.run(sql, parameters);} catch (cause) {throw new Error(`SEED FAILED: ${sql.slice(0, 96)}`, {cause});}
  };
  await run("insert into research_projects(id,title,summary,created_at) values(?1,'Synthetic project','Synthetic project',?2)", [project, at]);
  await run("insert or ignore into ai_provider_settings(provider_id,provider_kind,updated_at) values('fixture-generation','generation',?1)", [at]);
  for (const title of Object.values(conversation)) await run("insert into agent_conversations(id,title) values(?1,'Synthetic conversation')", [title]);
  for (const [item, title] of [[kept, 'Referred to by analysis records'], [taken, "Only followed by its owners' rows"], [other, 'Left untouched']] as const) {
    await run("insert into bibliographic_items(id,item_type,title,created_at,updated_at) values(?1,'document',?2,?3,?3)", [item, title, at]);
    await run("insert into project_items(project_id,item_id,added_at) values(?1,?2,?3)", [project, item, at]);
  }
  await run("insert into bibliographic_items(id,item_type,title,created_at,updated_at) values(?1,'document','Owns the cited snapshot',?2,?2)", [anchor, at]);
  for (const [snapshot, item] of [[snapshots.kept, kept], [snapshots.cited, anchor]] as const)
    await run("insert into paper_context_snapshots(id,paper_id,context_hash,context_schema_version,created_at) values(?1,?2,?3,1,?4)", [snapshot, item, snapshot.replaceAll('-', '').repeat(2), at]);
  await run("insert into paper_analysis_workflows(id,paper_id,context_snapshot_id,status,provider_id,model_id,prompt_set_version,created_at,updated_at) values(?1,?2,?3,'failed','fixture-generation','synthetic-model','v1',?4,?4)", [workflow, kept, snapshots.kept, at]);
  await run("insert into paper_analysis_turns(id,workflow_id,ordinal,turn_kind,status,created_at) values(?1,?2,0,'paper_overview','failed',?3)", [turn, workflow, at]);
  await run("insert into paper_analysis_turn_attempts(id,turn_id,attempt,status,normalized_messages_json,provider_id,model_id,created_at) values(?1,?2,1,'failed','[]','fixture-generation','synthetic-model',?3)", [attempt, turn, at]);
  await run("insert into agent_paper_analysis_bindings(workflow_id,conversation_id,paper_id,context_snapshot_id,created_at) values(?1,?2,?3,?4,?5)", [workflow, conversation.binding, kept, snapshots.kept, at]);
  await run("insert into agent_paper_analysis_submissions(attempt_id,conversation_id,request_id,turn_id,context_snapshot_id,paper_id,created_at) values(?1,?2,'request',?3,?4,?5,?6)", [attempt, conversation.binding, turn, snapshots.kept, kept, at]);
  await run("insert into agent_paper_reading_history_migrations(paper_id,legacy_session_id,conversation_id,expected_event_count,status) values(?1,'legacy-history',?2,0,'complete')", [taken, conversation.history]);
  await run("insert into agent_paper_reading_legacy_sessions(conversation_id,paper_id,legacy_session_id,attachment_ids_json,parse_run_ids_json,bootstrap_kind,bootstrap_messages_json,status,title,created_at,updated_at) values(?1,?2,'legacy-session','[]','[]','fresh_paper','[]','imported','Synthetic session',?3,?3)", [conversation.session, taken, at]);
  for (const [owner, item, request] of [[conversation.takenScope, taken, 'request-taken'], [conversation.otherScope, other, 'request-other']] as const) {
    await run("insert into agent_submissions(conversation_id,request_id,turn_id,context_snapshot_id,schema_version,input_json) values(?1,?2,?3,?4,1,'{}')", [owner, request, request, 'agent-snapshot-' + request]);
    await run("insert into agent_paper_submission_scopes(conversation_id,request_id,turn_id,paper_id,paper_context_snapshot_id,context_hash) values(?1,?2,?3,?4,?5,?6)", [owner, request, request, item, snapshots.cited, '0'.repeat(64)]);
  }
}

const root = await mkdtemp(path.join(tmpdir(), 'ra-literature-import-takeback-'));
const runtime = await openNoteProjectionRuntime();
try {
  const store = await AppStore.openWithPaths({dataDirectory: path.join(root, 'data'), agentConfigurationDirectory: path.join(root, 'configuration')},
    AppStorePorts.withEvents(new RuntimeEvents(() => {}), {...sources(), noteProjectionRuntime: runtime}));
  const packageRoot = path.join(root, 'packages', 'literature'); await mkdir(path.join(packageRoot, 'data'), {recursive: true});
  for (const name of await readdir(data)) if (name.endsWith('.sql')) await copyFile(path.join(data, name), path.join(packageRoot, 'data', name));
  await writeFile(path.join(packageRoot, 'manifest.json'), JSON.stringify({id: 'source_fixture', entry: 'index.js', styles: []}));
  await writeFile(path.join(packageRoot, 'index.js'), 'export {};\n');
  const catalog = new RuntimePluginCatalog(path.join(root, 'packages'));
  try {
    const selected = (await catalog.discover()).packages[0]; assert.ok(selected);
    // The application enables foreign keys at startup; Core grants the five statements by their exact bytes.
    await store.query(async db => {assert.equal(Number((await db.get('pragma foreign_keys'))?.foreign_keys), 1); await seed(db);});
    const storage = new PdfStorage(store, await PdfImportResources.load(catalog, selected), await ImportJobsResources.load(catalog, selected),
      await CatalogResources.load(catalog, selected), await SaveResources.load(catalog, selected), await AttachmentResources.load(catalog, selected),
      await PackageImportRollback.load(catalog, selected));
    const file = path.join(root, 'not-a-pdf.pdf'); await writeFile(file, 'not a PDF');
    const failed = async (item: string): Promise<string> => {const outcome = await attach(storage, item, file, progress('job', 'pdf-attach')); assert.ok('Err' in outcome); return outcome.Err;};
    const before = await store.query(rows), parentsBefore = await store.query(counts);
    assert.deepEqual(Object.fromEntries(owners.map(table => [table, before[table]?.length])), {agent_paper_analysis_bindings: 1, agent_paper_analysis_submissions: 1,
      agent_paper_reading_history_migrations: 1, agent_paper_reading_legacy_sessions: 1, agent_paper_submission_scopes: 2, project_items: 3});

    // 1. An analysis binding or submission keeps the item, and nothing of any owner changes.
    assert.match(await failed(kept), /；条目仍被其他记录引用，未删除$/u);
    assert.deepEqual(await store.query(items), remaining(anchor, kept, taken, other)); assert.deepEqual(await store.query(rows), before);

    // 2. An owner statement that fails takes nothing: the whole take-back returns and the message names no private SQL text.
    await store.query(db => db.exec("create trigger fixture_membership_refusal before delete on project_items begin select raise(abort,'PRIVATE_SYNTHETIC_MEMBERSHIP_REFUSAL'); end;"));
    const refused = await failed(other);
    assert.match(refused, /^文献数据库操作失败：/u); assert.equal(refused.includes('PRIVATE_SYNTHETIC_MEMBERSHIP_REFUSAL'), false); assert.equal(refused.includes('未删除'), false);
    assert.deepEqual(await store.query(items), remaining(anchor, kept, taken, other)); assert.deepEqual(await store.query(rows), before); assert.equal(await store.query(async db => db.inTransaction), false);
    await store.query(db => db.exec('drop trigger fixture_membership_refusal;'));

    // 3. Rows kept only for the item follow it: its membership, history migration, legacy session and scope; every parent stays.
    let expected = before;
    for (const item of [taken, other]) {
      assert.equal((await failed(item)).includes('未删除'), false);
      expected = Object.fromEntries(owners.map(table => [table, (expected[table] ?? []).filter(row => paperOf(row) !== item)]));
      assert.deepEqual(await store.query(rows), expected);
    }
    assert.deepEqual(await store.query(items), remaining(anchor, kept)); assert.deepEqual(await store.query(counts), parentsBefore);

    // 4. Released by its analysis records but still owning a snapshot, the item is held by the schema itself: nothing changes.
    await store.query(db => db.exec('delete from agent_paper_analysis_bindings; delete from agent_paper_analysis_submissions;'));
    const held = await failed(kept);
    assert.match(held, /^文献数据库操作失败：/u); assert.equal(held.includes('未删除'), false);
    const released = {...expected, agent_paper_analysis_bindings: [], agent_paper_analysis_submissions: []};
    assert.deepEqual(await store.query(items), remaining(anchor, kept)); assert.deepEqual(await store.query(rows), released);
    assert.deepEqual(await store.query(counts), parentsBefore); assert.equal(await store.query(async db => db.inTransaction), false);
  } finally {await catalog[Symbol.asyncDispose](); await store.sharedAgentConnection().close();}
} finally {runtime.close(); await rm(root, {recursive: true, force: true});}
console.log(JSON.stringify({status: 'passed', statements: ['referred', 'forget-history', 'forget-sessions', 'forget-scopes', 'forget-membership'],
  referredItemKept: true, failedOwnerStatementTakesNothing: true, ownersRowsFollow: owners.slice(2), parentsStay: parents,
  ownSnapshotStillHolds: true, foreignKeys: 'on'}));
