// Core migration 241 on a deployed v240 literature database whose Core run,
// evidence, recovery-audit, browser-capture and parse-run records still refer by
// foreign key to library items, attachments, source anchors, context snapshots
// and analysis workflows. The eight foreign keys to those parents are removed in
// place; rows, columns, indexes, triggers and Core's own references stay as they
// were. The owners keep the former rules with their own statements: attachment
// removal, the take-back of a failed import's item, the expired-trash purge and
// snapshot protection. A note's own anchor is covered by Core's original
// lifecycle test. Runs on Node with the same Core source, SQLite library and
// store startup as the application.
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
import {execute as attachmentRequest} from '../../../../ra-workbench/services/core/src/runtime-plugins/literature-attachments/execute.mts';
import {AttachmentFailure} from '../../../../ra-workbench/services/core/src/runtime-plugins/literature-attachments/failure.mts';
import {AttachmentResources} from '../../../../ra-workbench/services/core/src/runtime-plugins/literature-attachments/resources.mts';
import {snapshotIsProtected} from '../../../../ra-workbench/services/core/src/runtime-plugins/literature-context/integrity.mts';
import {purge} from '../../../../ra-workbench/services/core/src/runtime-plugins/literature-trash-cleanup/execute.mts';
import {checkPreparation} from '../../../../ra-workbench/services/core/src/runtime-plugins/literature-trash-cleanup/plan.mts';
import {TrashCleanupResources} from '../../../../ra-workbench/services/core/src/runtime-plugins/literature-trash-cleanup/resources.mts';
import {prepareTrashCleanup} from '../../backend/src/trash-cleanup.mts';
import {failedImport, ids, importStorage, items, ownerRows, packageOf, parentCounts, seed, type Rows} from './import-takeback-fixture.mts';
import {recordIds as record, recordRows, records, seedRecords} from './record-references-fixture.mts';

const {kept, taken, other, anchor, snapshots, workflow, turn, attempt} = ids;
const deployedVersion = 240;
const migration = MIGRATIONS.find(value => value.version === deployedVersion + 1); assert.ok(migration);
/** What the application's startup brings a deployed database to, migration 241 included. */
const latest = MIGRATIONS.at(-1)?.version; assert.ok(latest !== undefined && latest >= migration.version);
const libraryPath = sqliteLibraryResource(process.platform, process.env.RESEARCH_ASSISTANT_SQLITE_LIBRARY);
/** A cold connection of the application's worker: the application's note projection functions are registered and foreign keys are enabled at startup. */
const projection = await openNoteProjectionRuntime();
const open = async (file: string): Promise<Connection> => {const db = await WorkerConnection.open(file, {libraryPath}); registerProjectionFunctions(db, projection); await db.exec('pragma foreign_keys = on'); return db;};
const keptObjects = ['ai_runs_status_created_idx', 'ai_runs_provider_created_idx', 'ai_evidence_items_anchor_idx', 'ai_candidate_recovery_audits_run_idx',
  'browser_capture_items_item_idx', 'browser_capture_attachments_item_idx', 'browser_capture_attachments_attachment_idx',
  'docling_parse_runs_attachment_created_idx', 'docling_parse_runs_item_created_idx', 'content_object_gc_docling_parse_run_insert', 'content_object_gc_docling_parse_run_delete'];
/** Foreign keys to Core's own tables stay; the eight to the plugin's parents go. */
const keptForeignKeys: Readonly<Record<string, readonly string[]>> = {
  ai_runs: ['provider_id -> ai_provider_settings(provider_id) RESTRICT'],
  ai_evidence_items: ['bundle_id -> ai_evidence_bundles(id) RESTRICT'],
  ai_candidate_recovery_audits: ['candidate_id -> ai_candidates(id) RESTRICT', 'run_id -> ai_runs(id) RESTRICT'],
  browser_capture_items: ['scope -> browser_capture_sessions(scope) CASCADE', 'session_id -> browser_capture_sessions(session_id) CASCADE'],
  browser_capture_attachments: ['scope -> browser_capture_sessions(scope) CASCADE', 'session_id -> browser_capture_sessions(session_id) CASCADE'],
  docling_parse_runs: ['content_sha256 -> content_objects(sha256) RESTRICT'],
};
const removedForeignKeys: Readonly<Record<string, readonly string[]>> = {
  ai_runs: ['context_snapshot_id -> paper_context_snapshots(id) RESTRICT'],
  ai_evidence_items: ['anchor_id -> source_anchors(id) RESTRICT'],
  ai_candidate_recovery_audits: ['workflow_id -> paper_analysis_workflows(id) RESTRICT'],
  browser_capture_items: ['item_id -> bibliographic_items(id) SET NULL'],
  browser_capture_attachments: ['attachment_id -> attachments(id) SET NULL', 'item_id -> bibliographic_items(id) SET NULL'],
  docling_parse_runs: ['attachment_id -> attachments(id) CASCADE', 'item_id -> bibliographic_items(id) CASCADE'],
};
const of = (current: Rows, table: string) => {const found = current[table]; assert.ok(found, table); return found;};
/** Rows of `table` that name `id` in any column. */
const citing = (current: Rows, table: string, id: string) => of(current, table).filter(row => Object.values(row).includes(id));
const objects = async (db: Connection): Promise<Readonly<Record<string, {type: string; tbl_name: string; sql: string}>>> =>
  Object.fromEntries((await db.all<{name: string; type: string; tbl_name: string; sql: string}>(
    `select type,name,tbl_name,sql from sqlite_master where name in (${keptObjects.map(() => '?').join(',')})`, ...keptObjects)).map(row => [row.name, {type: row.type, tbl_name: row.tbl_name, sql: row.sql}]));
const foreignKeys = async (db: Connection, table: string): Promise<readonly string[]> =>
  (await db.all<{table: string; from: string; to: string; on_delete: string}>(`pragma foreign_key_list(${table})`)).map(row => `${row.from} -> ${row.table}(${row.to}) ${row.on_delete}`).sort();
const columns = async (db: Connection): Promise<Readonly<Record<string, unknown>>> => Object.fromEntries(await Promise.all(records.map(async table => [table, await db.all(`pragma table_info(${table})`)])));
/** A refused reference: the engine's own foreign-key failure, or the same failure under the application's declared message. */
const refused = (...codes: readonly number[]): ((cause: unknown) => boolean) => (cause: unknown) => cause instanceof NativeSqliteError && codes.includes(cause.errno);
/** `count` rows of `table` satisfy `where`, every row when it is omitted. */
const count = (db: Connection, table: string, where = '1=1', parameters: readonly string[] = []) => db.get(`select count(*) as count from ${table} where ${where}`, parameters).then(row => Number(row?.count));
const everything = async (db: Connection): Promise<{owners: Rows; records: Rows}> => ({owners: await ownerRows(db), records: await recordRows(db)});
const remaining = (...ids_: string[]): readonly string[] => [...ids_].sort();
const references: readonly (keyof typeof keptForeignKeys)[] = records;
const keys = async (db: Connection): Promise<Readonly<Record<string, readonly string[]>>> => Object.fromEntries(await Promise.all(references.map(async table => [table, await foreignKeys(db, table)])));

/** A v240 database built with the production migrations 1–240 and synthetic library, Agent, analysis and Core rows. */
async function deployed(): Promise<{root: string; dataDirectory: string; database: string}> {
  const root = await mkdtemp(path.join(tmpdir(), 'ra-literature-core-references-upgrade-')), dataDirectory = path.join(root, 'data'); await mkdir(dataDirectory);
  const database = path.join(dataDirectory, 'research-assistant.sqlite3'), db = await open(database);
  try {await migrateThrough(db, deployedVersion, projection); await backfillMigrationChecksums(db); await seed(db); await seedRecords(db);} finally {await db.close();}
  return {root, dataDirectory, database};
}
const openStore = (database: {dataDirectory: string; root: string}, runtime: Awaited<ReturnType<typeof openNoteProjectionRuntime>>) =>
  AppStore.openWithPaths({dataDirectory: database.dataDirectory, agentConfigurationDirectory: path.join(database.root, 'configuration')},
    AppStorePorts.withEvents(new RuntimeEvents(() => {}), {...sources(), noteProjectionRuntime: runtime}));

// 1. The deployed database: the schema itself still enforces the eight references.
const first = await deployed();
{
  const db = await open(first.database);
  try {
    assert.equal(Number((await db.get('select max(version) as version from schema_migrations'))?.version), deployedVersion);
    const before = await recordRows(db);
    const expected = await keys(db);
    for (const table of references) assert.deepEqual(expected[table], [...keptForeignKeys[table]!, ...removedForeignKeys[table]!].sort(), table);
    // RESTRICT: an item whose anchor saved evidence cites, that attachment, a snapshot a run names and a workflow an audit names stay.
    await assert.rejects(db.run('delete from bibliographic_items where id=?1', [taken]), refused(787, 1811));
    await assert.rejects(db.run('delete from attachments where id=?1', [record.attachments.taken]), refused(787, 1811));
    await assert.rejects(db.run('delete from paper_context_snapshots where id=?1', [snapshots.cited]), refused(787, 1811));
    await assert.rejects(db.run('delete from paper_analysis_workflows where id=?1', [workflow]), refused(787, 1811));
    // CASCADE and SET NULL: an item takes its parse runs and frees its capture rows; an attachment frees the capture row that names it.
    await db.exec('BEGIN'); await db.run('delete from bibliographic_items where id=?1', [other]);
    assert.equal(await count(db, 'docling_parse_runs', 'item_id=?1', [other]), 0);
    assert.equal(await count(db, 'browser_capture_items', 'external_id=?1 and item_id is null', [record.captures.other]), 1);
    await db.exec('ROLLBACK');
    await db.exec('BEGIN'); await db.run('delete from attachments where id=?1', [record.attachments.other]);
    assert.equal(await count(db, 'docling_parse_runs', 'attachment_id=?1', [record.attachments.other]), 0); assert.equal(await count(db, 'docling_parse_runs'), 2);
    await db.exec('ROLLBACK');
    await db.exec('BEGIN');
    await assert.rejects(db.run('delete from attachments where id=?1', [record.attachments.taken]), refused(787, 1811));
    await db.exec('ROLLBACK');
    assert.deepEqual(await recordRows(db), before); assert.deepEqual(await db.all('pragma foreign_key_check'), []);
  } finally {await db.close();}
}
await rm(first.root, {recursive: true, force: true});

// 2. The migration alone, applied by the production runner to a cold connection.
const second = await deployed(), before = await (async () => {const db = await open(second.database); try {return {rows: await recordRows(db), schema: await objects(db), columns: await columns(db)};} finally {await db.close();}})();
{
  const db = await open(second.database);
  try {
    await applyMigration(db, migration.version, migration.sql);
    assert.deepEqual(await recordRows(db), before.rows);
    const after = await objects(db);
    assert.deepEqual(Object.keys(after).sort(), Object.keys(before.schema).sort());
    for (const name of keptObjects) assert.deepEqual(after[name], before.schema[name], name);
    assert.deepEqual(await columns(db), before.columns);
    for (const table of references) assert.deepEqual(await foreignKeys(db, table), [...keptForeignKeys[table]!].sort(), table);
    assert.deepEqual(await db.all('pragma foreign_key_check'), []);
    assert.equal(Number((await db.get('select version from schema_migrations where version=?1', migration.version))?.version), migration.version);
    assert.equal((await db.get('select sha256 from migration_checksums where version=?1', migration.version))?.sha256, migration.sha256);
    assert.equal(Number((await db.get('select count(*) as count from sqlite_temp_master'))?.count), 0);
    // The schema no longer knows those parents: nothing holds an item, an attachment, a snapshot or a workflow, and nothing follows them.
    await db.exec('BEGIN');
    await db.run('delete from paper_analysis_turn_attempts where id=?1', [attempt]); await db.run('delete from paper_analysis_turns where id=?1', [turn]);
    await db.run('delete from paper_analysis_workflows where id=?1', [workflow]); assert.equal(await count(db, 'ai_candidate_recovery_audits', 'workflow_id=?1', [workflow]), 1);
    await db.run('delete from paper_context_snapshots where id=?1', [snapshots.cited]);
    assert.equal(await count(db, 'ai_runs', 'id=?1 and context_snapshot_id=?2', [record.runs.cited, snapshots.cited]), 1);
    await db.run('delete from bibliographic_items where id=?1', [other]);
    assert.equal(await count(db, 'docling_parse_runs', 'item_id=?1', [other]), 2); assert.equal(await count(db, 'browser_capture_items', 'external_id=?1 and item_id=?2', [record.captures.other, other]), 1);
    await db.run('delete from bibliographic_items where id=?1', [taken]);
    assert.equal(await count(db, 'ai_evidence_items', 'id=?1 and anchor_id=?2', [record.evidence, record.anchors.taken]), 1); assert.equal(await count(db, 'source_anchors'), 0);
    await db.exec('ROLLBACK');
    // Core's own references are still enforced: a capture session takes its rows with it, and an unknown session,
    // content object or record is refused or held.
    await db.exec('BEGIN'); await db.run('delete from browser_capture_sessions where session_id=?1', [record.session]);
    assert.equal(await count(db, 'browser_capture_items'), 0); assert.equal(await count(db, 'browser_capture_attachments'), 0);
    await db.exec('ROLLBACK');
    await assert.rejects(db.exec("insert into browser_capture_items(scope,session_id,external_id,original_item_type,raw_json) values('fixture','unknown-session','x','document','{}')"), refused(787, 1811));
    await assert.rejects(db.run("insert into docling_parse_runs(id,item_id,attachment_id,content_sha256,service_base_url,docling_status,parse_status,raw_response,created_at,finished_at) values('unknown-hash','i','a',?1,'u','ok','success','{}','t','t')", ['f'.repeat(64)]), refused(787, 1811));
    await assert.rejects(db.exec("delete from ai_provider_settings where provider_id='fixture-generation'"), refused(787, 1811));
    await assert.rejects(db.run('delete from ai_runs where id=?1', [record.runs.evidence]), refused(787, 1811));
    await assert.rejects(db.run('delete from ai_candidates where id=?1', [record.candidate]), refused(787, 1811));
    await assert.rejects(db.run('delete from ai_evidence_bundles where id=?1', [record.bundle]), refused(787, 1811));
    // The rebuilt parse-run table keeps both content-object guards.
    const probe = 'f'.repeat(64), insertProbe = "insert into docling_parse_runs(id,item_id,attachment_id,content_sha256,service_base_url,docling_status,parse_status,raw_response,created_at,finished_at) values('probe-run',?1,?2,?3,'u','ok','success','{}','t','t')";
    await db.run("insert into content_objects(sha256,relative_path,mime_type,byte_size,created_at) values(?1,'aa/probe.pdf','application/pdf',1,'t')", [probe]);
    assert.equal(await count(db, 'content_object_gc_candidates', "content_sha256=?1 and reason='never_attached'", [probe]), 1);
    await db.run(insertProbe, [other, record.attachments.other, probe]); assert.equal(await count(db, 'content_object_gc_candidates', 'content_sha256=?1', [probe]), 0);
    await db.exec("delete from docling_parse_runs where id='probe-run'");
    assert.equal(await count(db, 'content_object_gc_candidates', "content_sha256=?1 and reason='live_reference_removed'", [probe]), 1);
    await db.run('delete from content_object_gc_candidates where content_sha256=?1', [probe]); await db.run('delete from content_objects where sha256=?1', [probe]);
    assert.deepEqual(await recordRows(db), before.rows); assert.deepEqual(await db.all('pragma foreign_key_check'), []);
  } finally {await db.close();}
}

// 3. The application's own startup on the migrated database, and on a deployed one it upgrades itself;
//    each is then opened cold again: nothing is applied twice and nothing drifts.
const secondRows = await (async () => {const db = await open(second.database); try {return await everything(db);} finally {await db.close();}})();
const third = await deployed(), thirdBefore = await (async () => {const db = await open(third.database); try {return await everything(db);} finally {await db.close();}})();
const runtime = await openNoteProjectionRuntime();
try {
  for (const [database, expected] of [[second, secondRows], [third, thirdBefore]] as const) {
    let reopened: Awaited<ReturnType<typeof everything>> | undefined;
    for (let generation = 0; generation < 2; generation++) {
      const store = await openStore(database, runtime);
      try {
        await store.query(async db => {
          assert.equal(Number((await db.get('select max(version) as version from schema_migrations'))?.version), latest);
          assert.equal((await db.get('select sha256 from migration_checksums where version=?1', migration.version))?.sha256, migration.sha256);
          for (const table of references) assert.deepEqual(await foreignKeys(db, table), [...keptForeignKeys[table]!].sort(), table);
          assert.deepEqual(await db.all('pragma foreign_key_check'), []);
          const current = await everything(db);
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
    const rows = (table: string, where = '1=1', parameters: readonly string[] = []) => store.query(db => count(db, table, where, parameters));
    const protectedSnapshot = (snapshot: string) => store.query(db => snapshotIsProtected(db, snapshot));
    // A snapshot a run names stays protected without its foreign key.
    assert.equal(await protectedSnapshot(snapshots.kept), true); assert.equal(await protectedSnapshot(snapshots.cited), true);
    // The expired-trash purge removes the item with everything kept for it, detaches Core's run and capture rows, and leaves Core's own records.
    await store.query(db => db.run("update bibliographic_items set trashed_at='2020-01-01T00:00:00.000Z' where id=?1", [kept]));
    const parentsBefore = await store.query(parentCounts);
    const resources = await TrashCleanupResources.load(catalog, selected), plan = checkPreparation(prepareTrashCleanup());
    const guard = await store.sharedAgentConnection().lock();
    try {assert.deepEqual(await purge(guard, resources, plan), []);} finally {await guard.close();}
    assert.deepEqual(await store.query(items), remaining(anchor, taken, other));
    const purged = await store.query(recordRows);
    for (const table of references) for (const id of [kept, snapshots.kept, workflow, attempt]) assert.deepEqual(citing(purged, table, id), [], `${table} ${id}`);
    const run = (id: string) => of(purged, 'ai_runs').find(row => row.id === id);
    assert.equal(run(record.runs.kept)?.context_snapshot_id, null); assert.equal(run(record.runs.cited)?.context_snapshot_id, snapshots.cited);
    assert.equal(of(purged, 'ai_candidate_recovery_audits').length, 0);
    assert.deepEqual(of(purged, 'browser_capture_items').map(row => [row.external_id, row.item_id]).sort(), [[record.captures.kept, null], [record.captures.other, other], [record.captures.taken, taken]].sort());
    assert.deepEqual(await store.query(parentCounts), {...parentsBefore, paper_analysis_workflows: 0, paper_analysis_turns: 0, paper_analysis_turn_attempts: 0, paper_context_snapshots: 1});
    assert.deepEqual(await store.query(async db => db.all('pragma foreign_key_check')), []);
    // Attachment removal through Core's executor: saved evidence cites an anchor of the attachment, so the attachment and every row stay.
    const attachments = await AttachmentResources.load(catalog, selected);
    const removal = (item: string, attachment: string) => attachmentRequest(store, attachments, {kind: 'remove', itemId: item, attachmentId: attachment}, null);
    const removed = {kind: 'removed', value: {fileStatus: 'missing', warning: null}};
    const held = async (item: string, attachment: string) => {let failure: unknown = null; try {await removal(item, attachment);} catch (cause) {failure = cause;} assert.ok(failure instanceof AttachmentFailure, 'the removal must be refused'); return failure;};
    const beforeRemoval = await store.query(recordRows);
    assert.equal((await held(taken, record.attachments.taken)).code, 'attachment_in_use');
    assert.deepEqual(await store.query(recordRows), beforeRemoval); assert.equal(await store.query(async db => db.inTransaction), false);
    const storage = await importStorage(store, catalog, selected);
    assert.match(await failedImport(storage, second.root, taken), /；条目仍被其他记录引用，未删除$/u);
    assert.deepEqual(await store.query(recordRows), beforeRemoval); assert.deepEqual(await store.query(items), remaining(anchor, taken, other));
    // Released by its evidence, the attachment goes together with every parse run that names it; the capture row keeps its record without it.
    await store.query(db => db.run('delete from ai_evidence_items where id=?1', [record.evidence]));
    assert.deepEqual(await removal(taken, record.attachments.taken), removed);
    assert.equal(await rows('attachments', 'id=?1', [record.attachments.taken]), 0); assert.equal(await rows('source_anchors'), 0);
    assert.equal(await rows('docling_parse_runs'), 1); assert.equal(await rows('docling_parse_runs', 'id=?1', [record.parses.other]), 1);
    assert.deepEqual(of(await store.query(recordRows), 'browser_capture_attachments').map(row => [row.item_id, row.attachment_id]), [[taken, null]]);
    // A failed import's take-back takes the parse runs that name its item, frees the capture rows that name it, and keeps its attachment's other owners' rows.
    assert.equal((await failedImport(storage, second.root, other)).includes('未删除'), false);
    assert.deepEqual(await store.query(items), remaining(anchor, taken)); assert.equal(await rows('docling_parse_runs'), 0); assert.equal(await rows('attachments'), 0);
    assert.equal(await rows('browser_capture_items', 'external_id=?1 and item_id is null', [record.captures.other]), 1);
    assert.equal((await failedImport(storage, second.root, taken)).includes('未删除'), false);
    assert.deepEqual(await store.query(items), [anchor]);
    const final = await store.query(recordRows);
    assert.deepEqual(of(final, 'browser_capture_items').map(row => row.item_id), [null, null, null]); assert.deepEqual(of(final, 'browser_capture_attachments').map(row => [row.item_id, row.attachment_id]), [[null, null]]);
    // Core's runs stay: the purge only detached the one that named the purged item's snapshot.
    assert.deepEqual(of(final, 'ai_runs').map(row => row.id).sort(), Object.values(record.runs).sort());
    assert.equal(await store.query(async db => db.inTransaction), false); assert.deepEqual(await store.query(async db => db.all('pragma foreign_key_check')), []);
  } finally {await catalog[Symbol.asyncDispose](); await store.sharedAgentConnection().close(); runtime.close(); await rm(second.root, {recursive: true, force: true});}
}
projection.close();
console.log(JSON.stringify({status: 'passed', migrationFrom: deployedVersion, migratedTo: migration.version, startupVersion: latest, rebuilt: records, keptObjects,
  rowsPreserved: records, columnsIndexesAndTriggersKept: true, coreReferencesEnforced: true, contentObjectGuardsKept: true,
  foreignKeysRemoved: Object.values(removedForeignKeys).reduce((total, keys_) => total + keys_.length, 0),
  foreignKeysKept: Object.values(keptForeignKeys).reduce((total, keys_) => total + keys_.length, 0), startupUpgradesItself: true, coldReopen: 2,
  ownersPaths: ['snapshot protection', 'expired-trash purge', 'attachment removal', 'failed import take-back']}));
