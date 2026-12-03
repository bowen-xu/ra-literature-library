// Core migration 240 on a deployed v239 literature database whose Agent paper
// records and project membership still refer by foreign key to library items,
// their context snapshots and their analysis workflows. The ten foreign keys
// to those parents are removed in place; rows, columns, indexes, triggers and
// Core's own references stay as they were. The owners keep the former rules
// with their own statements: the expired-trash purge, snapshot protection and
// the take-back of a failed import's item. Runs on Node with the same Core
// source, SQLite library and store startup as the application.
import assert from 'node:assert/strict';
import {mkdir, mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import type {Connection} from '../../../../ra-workbench/services/core/src/storage/connection.mts';
import {WorkerConnection} from '../../../../ra-workbench/services/core/src/storage/native-sqlite/worker-connection.mts';
import {NativeSqliteError} from '../../../../ra-workbench/services/core/src/storage/native-sqlite/types.mts';
import {sqliteLibraryResource} from '../../../../ra-workbench/services/core/src/app/sqlite-library-resource.mts';
import {applyMigration} from '../../../../ra-workbench/services/core/src/storage/migration-execution.mts';
import {MIGRATIONS} from '../../../../ra-workbench/services/core/src/storage/migrations.mts';
import {backfillMigrationChecksums} from '../../../../ra-workbench/services/core/src/storage/integrity.mts';
import {migrateThrough} from '../../../../ra-workbench/tests/integration/data-migration-original-fixture.mts';
import {openNoteProjectionRuntime} from '../../../../ra-workbench/services/core/src/notes/catalog/node-runtime.mts';
import {registerProjectionFunctions} from '../../../../ra-workbench/services/core/src/notes/catalog/text-projection.mts';
import {AppStore} from '../../../../ra-workbench/services/core/src/storage/app-store.mts';
import {AppStorePorts} from '../../../../ra-workbench/services/core/src/storage/ports.mts';
import {sources} from '../../../../ra-workbench/services/core/src/app/core-sources.mts';
import {RuntimeEvents} from '../../../../ra-workbench/services/core/src/runtime-events.mts';
import {snapshotIsProtected} from '../../../../ra-workbench/services/core/src/runtime-plugins/literature-context/integrity.mts';
import {purge} from '../../../../ra-workbench/services/core/src/runtime-plugins/literature-trash-cleanup/execute.mts';
import {checkPreparation} from '../../../../ra-workbench/services/core/src/runtime-plugins/literature-trash-cleanup/plan.mts';
import {TrashCleanupResources} from '../../../../ra-workbench/services/core/src/runtime-plugins/literature-trash-cleanup/resources.mts';
import {prepareTrashCleanup} from '../../backend/src/trash-cleanup.mts';
import {failedImport, ids, importStorage, items, ownerRows, owners, packageOf, parentCounts, seed, without, type Rows} from './import-takeback-fixture.mts';

const {kept, taken, other, anchor, snapshots, workflow, turn, attempt, conversation} = ids;
const deployedVersion = 239;
const migration = MIGRATIONS.find(value => value.version === deployedVersion + 1); assert.ok(migration);
/** What the application's startup brings a deployed database to, migration 240 included. */
const latest = MIGRATIONS.at(-1)?.version; assert.ok(latest !== undefined && latest >= migration.version);
const libraryPath = sqliteLibraryResource(process.platform, process.env.RESEARCH_ASSISTANT_SQLITE_LIBRARY);
/** A cold connection of the application's worker: the application's note projection functions are registered and foreign keys are enabled at startup. */
const projection = await openNoteProjectionRuntime();
const open = async (file: string): Promise<Connection> => {const db = await WorkerConnection.open(file, {libraryPath}); registerProjectionFunctions(db, projection); await db.exec('pragma foreign_keys = on'); return db;};
const rebuilt = [...owners];
const keptObjects = ['agent_paper_analysis_bindings_paper_idx', 'agent_paper_analysis_bindings_conversation_idx', 'agent_paper_analysis_submissions_conversation_idx',
  'agent_paper_analysis_submissions_terminal_idx', 'agent_paper_reading_history_migrations_paper_idx', 'agent_legacy_import_guard_insert',
  'agent_legacy_import_guard_pending_update', 'agent_legacy_import_guard_complete', 'agent_paper_reading_legacy_sessions_paper_idx', 'agent_paper_submission_scopes_paper_idx'];
/** Foreign keys to Core's own tables stay; the ten to the plugin's parents go. */
const keptForeignKeys: Readonly<Record<string, readonly string[]>> = {
  agent_paper_analysis_bindings: ['conversation_id -> agent_conversations(id) CASCADE'],
  agent_paper_analysis_submissions: ['candidate_id -> ai_candidates(id) SET NULL', 'conversation_id -> agent_conversations(id) CASCADE', 'ai_run_id -> ai_runs(id) SET NULL'],
  agent_paper_reading_history_migrations: ['conversation_id -> agent_conversations(id) CASCADE'],
  agent_paper_reading_legacy_sessions: ['conversation_id -> agent_conversations(id) CASCADE'],
  agent_paper_submission_scopes: ['conversation_id -> agent_submissions(conversation_id) CASCADE', 'request_id -> agent_submissions(request_id) CASCADE'],
  project_items: ['project_id -> research_projects(id) CASCADE'],
};
const removedForeignKeys: Readonly<Record<string, readonly string[]>> = {
  agent_paper_analysis_bindings: ['context_snapshot_id -> paper_context_snapshots(id) RESTRICT', 'paper_id -> bibliographic_items(id) RESTRICT', 'workflow_id -> paper_analysis_workflows(id) CASCADE'],
  agent_paper_analysis_submissions: ['attempt_id -> paper_analysis_turn_attempts(id) CASCADE', 'paper_id -> bibliographic_items(id) RESTRICT'],
  agent_paper_reading_history_migrations: ['paper_id -> bibliographic_items(id) CASCADE'],
  agent_paper_reading_legacy_sessions: ['paper_id -> bibliographic_items(id) CASCADE'],
  agent_paper_submission_scopes: ['paper_context_snapshot_id -> paper_context_snapshots(id) NO ACTION', 'paper_id -> bibliographic_items(id) CASCADE'],
  project_items: ['item_id -> bibliographic_items(id) CASCADE'],
};
const of = (current: Rows, table: string) => {const found = current[table]; assert.ok(found, table); return found;};
/** Rows of `table` that name `id` in their paper, item, snapshot, workflow, attempt or conversation column. */
const citing = (current: Rows, table: string, id: string) => of(current, table).filter(row => Object.values(row).includes(id));
const objects = async (db: Connection): Promise<Readonly<Record<string, {type: string; tbl_name: string; sql: string}>>> =>
  Object.fromEntries((await db.all<{name: string; type: string; tbl_name: string; sql: string}>(
    `select type,name,tbl_name,sql from sqlite_master where name in (${keptObjects.map(() => '?').join(',')})`, ...keptObjects)).map(row => [row.name, {type: row.type, tbl_name: row.tbl_name, sql: row.sql}]));
const foreignKeys = async (db: Connection, table: string): Promise<readonly string[]> =>
  (await db.all<{table: string; from: string; to: string; on_delete: string}>(`pragma foreign_key_list(${table})`)).map(row => `${row.from} -> ${row.table}(${row.to}) ${row.on_delete}`).sort();
const columns = async (db: Connection): Promise<Readonly<Record<string, unknown>>> => Object.fromEntries(await Promise.all(rebuilt.map(async table => [table, await db.all(`pragma table_info(${table})`)])));
/** A refused reference: the engine's own foreign-key failure, or the same failure under the application's declared message. */
const refused = (...codes: readonly number[]): ((cause: unknown) => boolean) => (cause: unknown) => cause instanceof NativeSqliteError && codes.includes(cause.errno);
/** `count` rows of `table` satisfy `where`. */
const count = (db: Connection, table: string, where: string, parameters: readonly string[] = []) => db.get(`select count(*) as count from ${table} where ${where}`, parameters).then(row => Number(row?.count));
const uuid = (digit: string) => `${digit.repeat(8)}-0000-4000-8000-${digit.repeat(12)}`;
const remaining = (...ids_: string[]): readonly string[] => [...ids_].sort();

/** A v239 database built with the production migrations 1–239 and synthetic library, Agent and analysis rows. */
async function deployed(): Promise<{root: string; dataDirectory: string; database: string}> {
  const root = await mkdtemp(path.join(tmpdir(), 'ra-literature-owned-records-upgrade-')), dataDirectory = path.join(root, 'data'); await mkdir(dataDirectory);
  const database = path.join(dataDirectory, 'research-assistant.sqlite3'), db = await open(database);
  try {await migrateThrough(db, deployedVersion, projection); await backfillMigrationChecksums(db); await seed(db);} finally {await db.close();}
  return {root, dataDirectory, database};
}
const openStore = (database: {dataDirectory: string; root: string}, runtime: Awaited<ReturnType<typeof openNoteProjectionRuntime>>) =>
  AppStore.openWithPaths({dataDirectory: database.dataDirectory, agentConfigurationDirectory: path.join(database.root, 'configuration')},
    AppStorePorts.withEvents(new RuntimeEvents(() => {}), {...sources(), noteProjectionRuntime: runtime}));

// 1. The deployed database: the schema itself still enforces the ten references.
const first = await deployed();
{
  const db = await open(first.database);
  try {
    assert.equal(Number((await db.get('select max(version) as version from schema_migrations'))?.version), deployedVersion);
    const before = await ownerRows(db);
    for (const table of rebuilt) assert.deepEqual(await foreignKeys(db, table), [...keptForeignKeys[table]!, ...removedForeignKeys[table]!].sort(), table);
    await assert.rejects(db.run('delete from bibliographic_items where id=?1', [kept]), refused(1811));
    await assert.rejects(db.run('delete from paper_context_snapshots where id=?1', [snapshots.cited]), refused(787));
    await db.exec('BEGIN'); await db.run('delete from bibliographic_items where id=?1', [taken]);
    for (const table of ['agent_paper_reading_history_migrations', 'agent_paper_reading_legacy_sessions', 'agent_paper_submission_scopes', 'project_items']) assert.deepEqual(citing(await ownerRows(db), table, taken), [], table);
    await db.exec('ROLLBACK');
    await db.exec('BEGIN'); await db.run('delete from paper_analysis_turn_attempts where id=?1', [attempt]); assert.deepEqual(citing(await ownerRows(db), 'agent_paper_analysis_submissions', attempt), []);
    await db.run('delete from paper_analysis_turns where id=?1', [turn]); await db.run('delete from paper_analysis_workflows where id=?1', [workflow]);
    assert.deepEqual(citing(await ownerRows(db), 'agent_paper_analysis_bindings', workflow), []);
    await db.exec('ROLLBACK');
    assert.deepEqual(await ownerRows(db), before); assert.deepEqual(await db.all('pragma foreign_key_check'), []);
  } finally {await db.close();}
}
await rm(first.root, {recursive: true, force: true});

// 2. The migration alone, applied by the production runner to a cold connection.
const second = await deployed(), before = await (async () => {const db = await open(second.database); try {return {rows: await ownerRows(db), schema: await objects(db), columns: await columns(db)};} finally {await db.close();}})();
{
  const db = await open(second.database);
  try {
    await applyMigration(db, migration.version, migration.sql);
    assert.deepEqual(await ownerRows(db), before.rows);
    const after = await objects(db);
    assert.deepEqual(Object.keys(after).sort(), Object.keys(before.schema).sort());
    for (const name of keptObjects) assert.deepEqual(after[name], before.schema[name], name);
    assert.deepEqual(await columns(db), before.columns);
    for (const table of rebuilt) assert.deepEqual(await foreignKeys(db, table), [...keptForeignKeys[table]!].sort(), table);
    assert.deepEqual(await db.all('pragma foreign_key_check'), []);
    assert.equal(Number((await db.get('select version from schema_migrations where version=?1', migration.version))?.version), migration.version);
    assert.equal((await db.get('select sha256 from migration_checksums where version=?1', migration.version))?.sha256, migration.sha256);
    assert.equal(Number((await db.get('select count(*) as count from sqlite_temp_master'))?.count), 0);
    // The schema no longer knows the item, its snapshot, its workflow or its attempt: nothing follows them or holds them,
    // so only the owners' explicit steps keep those rules. The analysis chain's own foreign keys still order its removal.
    await db.exec('BEGIN');
    await db.run('delete from paper_analysis_turn_attempts where id=?1', [attempt]);
    await db.run('delete from paper_analysis_turns where id=?1', [turn]);
    await db.run('delete from paper_analysis_workflows where id=?1', [workflow]);
    assert.equal(citing(await ownerRows(db), 'agent_paper_analysis_bindings', workflow).length, 1); assert.equal(citing(await ownerRows(db), 'agent_paper_analysis_submissions', attempt).length, 1);
    await db.run('delete from paper_context_snapshots where id=?1', [snapshots.kept]);
    await db.run('delete from bibliographic_items where id=?1', [kept]);
    for (const table of ['agent_paper_analysis_bindings', 'agent_paper_analysis_submissions', 'project_items']) assert.equal(citing(await ownerRows(db), table, kept).length, 1, table);
    await db.run('delete from paper_context_snapshots where id=?1', [snapshots.cited]); assert.equal(citing(await ownerRows(db), 'agent_paper_submission_scopes', snapshots.cited).length, 2);
    await db.exec('ROLLBACK');
    // Core's own references are still enforced: a conversation takes its records with it, a project its membership, and an unknown one is refused.
    await db.exec('BEGIN'); await db.run('delete from agent_conversations where id=?1', [conversation.binding]);
    assert.deepEqual(citing(await ownerRows(db), 'agent_paper_analysis_bindings', conversation.binding), []); assert.deepEqual(citing(await ownerRows(db), 'agent_paper_analysis_submissions', conversation.binding), []);
    await db.run('delete from research_projects where id=?1', [ids.project]); assert.deepEqual(of(await ownerRows(db), 'project_items'), []);
    await db.exec('ROLLBACK');
    await assert.rejects(db.run("insert into agent_paper_analysis_bindings(workflow_id,conversation_id,paper_id,context_snapshot_id,created_at) values('unknown-workflow','unknown-conversation',?1,?2,'2026-01-01T00:00:00.000Z')", [kept, snapshots.kept]), refused(787, 1811));
    // The rebuilt table keeps its three import guards.
    const probe = uuid('0');
    await db.run("insert into agent_conversations(id,title) values(?1,'probe')", [probe]);
    await db.run("insert into agent_paper_reading_history_migrations(paper_id,legacy_session_id,conversation_id,expected_event_count,status) values(?1,'probe',?2,0,'pending')", [anchor, probe]);
    assert.equal(await count(db, 'agent_legacy_import_recovery_guards', 'conversation_id=?1', [probe]), 1);
    await db.run("update agent_paper_reading_history_migrations set status='complete' where conversation_id=?1", [probe]);
    assert.equal(await count(db, 'agent_legacy_import_recovery_guards', 'conversation_id=?1', [probe]), 0);
    await db.run('delete from agent_conversations where id=?1', [probe]); assert.equal(await count(db, 'agent_paper_reading_history_migrations', 'conversation_id=?1', [probe]), 0);
    assert.deepEqual(await ownerRows(db), before.rows); assert.deepEqual(await db.all('pragma foreign_key_check'), []);
  } finally {await db.close();}
}

// 3. The application's own startup on the migrated database, and on a deployed one it upgrades itself;
//    each is then opened cold again: nothing is applied twice and nothing drifts.
const third = await deployed(), thirdBefore = await (async () => {const db = await open(third.database); try {return await ownerRows(db);} finally {await db.close();}})();
const runtime = await openNoteProjectionRuntime();
try {
  for (const [database, expected] of [[second, before.rows], [third, thirdBefore]] as const) {
    let reopened: Rows | undefined;
    for (let generation = 0; generation < 2; generation++) {
      const store = await openStore(database, runtime);
      try {
        await store.query(async db => {
          assert.equal(Number((await db.get('select max(version) as version from schema_migrations'))?.version), latest);
          assert.equal((await db.get('select sha256 from migration_checksums where version=?1', migration.version))?.sha256, migration.sha256);
          for (const table of rebuilt) assert.deepEqual(await foreignKeys(db, table), [...keptForeignKeys[table]!].sort(), table);
          assert.deepEqual(await db.all('pragma foreign_key_check'), []);
          const current = await ownerRows(db);
          if (reopened === undefined) assert.deepEqual(current, expected); else assert.deepEqual(current, reopened);
          reopened = current;
        });
      } finally {await store.sharedAgentConnection().close();}
    }
  }
} finally {runtime.close(); await rm(third.root, {recursive: true, force: true});}

// 4. The owners' paths on the upgraded database with the package's real statements.
{
  const runtime = await openNoteProjectionRuntime();
  const store = await openStore(second, runtime);
  const {catalog, selected} = await packageOf(second.root);
  try {
    const protectedSnapshot = (snapshot: string) => store.query(db => snapshotIsProtected(db, snapshot));
    // A cited snapshot stays protected without its foreign keys.
    assert.equal(await protectedSnapshot(snapshots.kept), true); assert.equal(await protectedSnapshot(snapshots.cited), true);
    // The expired-trash purge removes the item with everything kept for it and leaves Core's own records.
    await store.query(db => db.run("update bibliographic_items set trashed_at='2020-01-01T00:00:00.000Z' where id=?1", [kept]));
    const parentsBefore = await store.query(parentCounts);
    const resources = await TrashCleanupResources.load(catalog, selected), plan = checkPreparation(prepareTrashCleanup());
    const guard = await store.sharedAgentConnection().lock();
    try {assert.deepEqual(await purge(guard, resources, plan), []);} finally {await guard.close();}
    assert.deepEqual(await store.query(items), remaining(anchor, other, taken));
    const purged = await store.query(ownerRows);
    for (const table of rebuilt) for (const id of [kept, snapshots.kept, workflow, attempt]) assert.deepEqual(citing(purged, table, id), [], `${table} ${id}`);
    assert.deepEqual(await store.query(parentCounts), {...parentsBefore, paper_analysis_workflows: 0, paper_analysis_turns: 0, paper_analysis_turn_attempts: 0, paper_context_snapshots: 1});
    assert.deepEqual(await store.query(async db => db.all('pragma foreign_key_check')), []);
    // A failed import's take-back keeps what is still referred to elsewhere and takes the rest with its owners' rows.
    const storage = await importStorage(store, catalog, selected);
    assert.equal((await failedImport(storage, second.root, taken)).includes('未删除'), false);
    assert.equal(await protectedSnapshot(snapshots.cited), true);
    assert.equal((await failedImport(storage, second.root, other)).includes('未删除'), false);
    assert.equal(await protectedSnapshot(snapshots.cited), false);
    assert.deepEqual(await store.query(items), [anchor]);
    assert.deepEqual(await store.query(ownerRows), without(purged, taken, other));
    assert.equal(await store.query(async db => db.inTransaction), false);
  } finally {await catalog[Symbol.asyncDispose](); await store.sharedAgentConnection().close(); runtime.close(); await rm(second.root, {recursive: true, force: true});}
}
projection.close();
console.log(JSON.stringify({status: 'passed', migrationFrom: deployedVersion, migratedTo: migration.version, startupVersion: latest, rebuilt, keptObjects,
  rowsPreserved: rebuilt, columnsIndexesAndTriggersKept: true, foreignKeysRemoved: Object.values(removedForeignKeys).reduce((total, keys) => total + keys.length, 0),
  foreignKeysKept: Object.values(keptForeignKeys).reduce((total, keys) => total + keys.length, 0), startupUpgradesItself: true, coldReopen: 2,
  ownersPaths: ['snapshot protection', 'expired-trash purge', 'failed import take-back']}));
