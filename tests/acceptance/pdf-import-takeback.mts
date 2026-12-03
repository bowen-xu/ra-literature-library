// The package's take-back statements through Core's real import executor on a
// real store. An import that created an item and then failed keeps the item
// while an analysis binding or submission still refers to it; otherwise the
// item goes together with the reading-history migrations, legacy sessions,
// submission scopes and project membership kept only for it. Parse runs and
// browser capture rows, which Core migration 241 released from the schema, are
// covered by core-record-references-upgrade. Runs on Node with the same Core
// source, SQLite library and store startup as the application.
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {openNoteProjectionRuntime} from '../../../../ra-workbench/services/core/src/notes/catalog/node-runtime.mts';
import {AppStore} from '../../../../ra-workbench/services/core/src/storage/app-store.mts';
import {AppStorePorts} from '../../../../ra-workbench/services/core/src/storage/ports.mts';
import {sources} from '../../../../ra-workbench/services/core/src/app/core-sources.mts';
import {RuntimeEvents} from '../../../../ra-workbench/services/core/src/runtime-events.mts';
import {failedImport, ids, importStorage, items, ownerRows, packageOf, parents, parentCounts, seed, without, owners} from './import-takeback-fixture.mts';

const {kept, taken, other, anchor} = ids;
const remaining = (...items_: string[]): readonly string[] => [...items_].sort();

const root = await mkdtemp(path.join(tmpdir(), 'ra-literature-import-takeback-'));
const runtime = await openNoteProjectionRuntime();
try {
  const store = await AppStore.openWithPaths({dataDirectory: path.join(root, 'data'), agentConfigurationDirectory: path.join(root, 'configuration')},
    AppStorePorts.withEvents(new RuntimeEvents(() => {}), {...sources(), noteProjectionRuntime: runtime}));
  const {catalog, selected} = await packageOf(root);
  try {
    // The application enables foreign keys at startup; Core grants the five statements by their exact bytes.
    await store.query(async db => {assert.equal(Number((await db.get('pragma foreign_keys'))?.foreign_keys), 1); await seed(db);});
    const storage = await importStorage(store, catalog, selected), failed = (item: string) => failedImport(storage, root, item);
    const before = await store.query(ownerRows), parentsBefore = await store.query(parentCounts);
    assert.deepEqual(Object.fromEntries(owners.map(table => [table, before[table]?.length])), {agent_paper_analysis_bindings: 1, agent_paper_analysis_submissions: 1,
      agent_paper_reading_history_migrations: 1, agent_paper_reading_legacy_sessions: 1, agent_paper_submission_scopes: 2, project_items: 3});

    // 1. An analysis binding or submission keeps the item, and nothing of any owner changes.
    assert.match(await failed(kept), /；条目仍被其他记录引用，未删除$/u);
    assert.deepEqual(await store.query(items), remaining(anchor, kept, taken, other)); assert.deepEqual(await store.query(ownerRows), before);

    // 2. An owner statement that fails takes nothing: the whole take-back returns and the message names no private SQL text.
    await store.query(db => db.exec("create trigger fixture_membership_refusal before delete on project_items begin select raise(abort,'PRIVATE_SYNTHETIC_MEMBERSHIP_REFUSAL'); end;"));
    const refused = await failed(other);
    assert.match(refused, /^文献数据库操作失败：/u); assert.equal(refused.includes('PRIVATE_SYNTHETIC_MEMBERSHIP_REFUSAL'), false); assert.equal(refused.includes('未删除'), false);
    assert.deepEqual(await store.query(items), remaining(anchor, kept, taken, other)); assert.deepEqual(await store.query(ownerRows), before); assert.equal(await store.query(async db => db.inTransaction), false);
    await store.query(db => db.exec('drop trigger fixture_membership_refusal;'));

    // 3. Rows kept only for the item follow it: its membership, history migration, legacy session and scope; every parent stays.
    const gone: string[] = [];
    for (const item of [taken, other]) {
      assert.equal((await failed(item)).includes('未删除'), false); gone.push(item);
      assert.deepEqual(await store.query(ownerRows), without(before, ...gone));
    }
    assert.deepEqual(await store.query(items), remaining(anchor, kept)); assert.deepEqual(await store.query(parentCounts), parentsBefore);

    // 4. Released by its analysis records but still owning a snapshot, the item is held by the schema itself: nothing changes.
    await store.query(db => db.exec('delete from agent_paper_analysis_bindings; delete from agent_paper_analysis_submissions;'));
    const held = await failed(kept);
    assert.match(held, /^文献数据库操作失败：/u); assert.equal(held.includes('未删除'), false);
    const released = {...without(before, ...gone), agent_paper_analysis_bindings: [], agent_paper_analysis_submissions: []};
    assert.deepEqual(await store.query(items), remaining(anchor, kept)); assert.deepEqual(await store.query(ownerRows), released);
    assert.deepEqual(await store.query(parentCounts), parentsBefore); assert.equal(await store.query(async db => db.inTransaction), false);
  } finally {await catalog[Symbol.asyncDispose](); await store.sharedAgentConnection().close();}
} finally {runtime.close(); await rm(root, {recursive: true, force: true});}
console.log(JSON.stringify({status: 'passed', statements: ['referred', 'referred-evidence', 'forget-history', 'forget-sessions', 'forget-scopes', 'forget-membership', 'forget-parses', 'detach-captures', 'detach-capture-attachments'],
  referredItemKept: true, failedOwnerStatementTakesNothing: true, ownersRowsFollow: owners.slice(2), parentsStay: parents,
  ownSnapshotStillHolds: true, foreignKeys: 'on'}));
