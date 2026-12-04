// A reading session across an application restart, over the built literature package.
// Recorded before any part of the reading session moved from Core into this package
// (plan 5.18, third step) and repeated after each part moves. What the application
// stored is read by its original bytes after the restart: an existing conversation, a
// submission that was prepared but not started, and a turn that was waiting on the
// model after a tool call. The store is composed from the built packages the way the
// application composes it, and the package's own backend confirms the scope before each
// restore. Real preparation, store and session service; a synthetic model; synthetic
// data under `/tmp`.
import assert from 'node:assert/strict';
import {mkdir, rm} from 'node:fs/promises';
import {executionProfileForHost} from '../../../../ra-workbench/services/core/src/agent/execution-profile.mts';
import * as readingStart from '../../../../ra-workbench/services/core/src/agent/reading-start.mts';
import * as submission from '../../../../ra-workbench/services/core/src/agent/reading-submission.mts';
import {SqliteConversationStore} from '../../../../ra-workbench/services/core/src/agent/repository/index.mts';
import {AgentSessionService} from '../../../../ra-workbench/services/core/src/agent/service.mts';
import {WaitingTransport} from '../../../../ra-workbench/services/core/tests/contracts/session-start-fixture.mts';
import {createProfile, type Profile} from './literature-backend-harness.mts';
import {MODE, openReading, seed, type Item, type ReadingRuntime} from './reading-harness.mts';

let runtime: ReadingRuntime | undefined, profile: Profile | undefined;
const cleanups: (() => Promise<void>)[] = [];
try {
  profile = await createProfile();
  runtime = await openReading(profile);
  const item = await seed(runtime);
  // A real preparation of a reading submission over the item's snapshot.
  const record = await runtime.prepare(item, 'Explain 🙂');
  const receipt = {conversationId: item.conversation, requestId: record.request_id, paperId: item.id, paperContextSnapshotId: item.snapshot};

  /** What the application stored for the conversation, as text: the frozen parts in full, the history by its items. */
  const stored = async (item: Item) => {
    const current = runtime!, guard = await current.store.connection();
    try {
      const db = guard.raw;
      return {
        submission: await db.all('select * from agent_submissions where conversation_id=?1', item.conversation),
        scope: await db.all('select * from agent_paper_submission_scopes where conversation_id=?1', item.conversation),
        images: await db.all('select * from agent_submission_images where conversation_id=?1', item.conversation),
        grants: await db.all('select * from agent_turn_resource_grants where turn_id in (select turn_id from agent_submissions where conversation_id=?1)', item.conversation),
        binding: await db.all('select * from agent_conversation_bindings where conversation_id=?1', item.conversation),
        adoption: await db.all("select table_name, plugin_id from plugin_data_adoptions where table_name='agent_paper_submission_scopes'"),
        items: await db.all('select ordinal,payload_json from agent_items where conversation_id=?1 order by ordinal', item.conversation),
      };
    } finally {await guard.close();}
  };
  const frozen = (state: Awaited<ReturnType<typeof stored>>) => JSON.stringify({submission: state.submission, scope: state.scope, images: state.images, grants: state.grants, binding: state.binding});

  // 1. Prepared, not started.
  const prepared = await stored(item);
  assert.equal(prepared.scope.length, 1, 'the preparation saved no scope');
  assert.deepEqual(prepared.adoption, [{table_name: 'agent_paper_submission_scopes', plugin_id: 'literature_library'}], 'the scope table is not the package\'s');
  await runtime.close();
  // The application stops here and starts again on the same data.
  runtime = await openReading(profile);
  assert.equal(frozen(await stored(item)), frozen(prepared), 'the prepared submission changed across the restart');
  assert.deepEqual(await submission.restore(runtime.reading, receipt), record, 'the submission is not read by its original bytes');
  assert.equal((await runtime.status(item, record.request_id, 'Explain 🙂')).kind, 'committed');

  // 2. A turn waiting on the model after a tool call.
  await mkdir(runtime.reading.contentDirectory(), {recursive: true});
  const store = runtime.reading, service = new AgentSessionService(new SqliteConversationStore(store.sharedAgentConnection(), 'reading-recovery'));
  const execution = executionProfileForHost(record.input.model, MODE, 'Reading').withSubmissionCompaction(record.input);
  const waiting = new WaitingTransport(record.input.context[0]!.sourceId), request = {...receipt, contextSnapshotId: record.context_snapshot_id, model: record.input.model, mode: MODE};
  const admitted = await readingStart.startTransport(store, runtime.models, service, request, receipt, record, execution, waiting);
  assert.equal(admitted.kind, 'Started'); if (admitted.kind !== 'Started') assert.fail('the turn must start');
  // The turn that was waiting ends when its owner is asked to stop.
  cleanups.push(async () => {await service.shutdown().catch(() => undefined); await admitted.owned.task.wait().catch(() => 'settled');});
  await waiting.waiting;
  assert.equal(waiting.requests.length, 2, 'the tool was called and the model is asked again');
  const beforeRestart = await stored(item);
  assert.ok(beforeRestart.items.length > prepared.items.length, 'the turn stored its items');

  // The application stops here, with the model unanswered.
  await runtime.close();
  runtime = await openReading(profile);
  const afterRestart = await stored(item);
  assert.equal(frozen(afterRestart), frozen(beforeRestart), 'the frozen parts changed across the restart');
  assert.equal(JSON.stringify(afterRestart.items.slice(0, beforeRestart.items.length)), JSON.stringify(beforeRestart.items), 'the stored history is not read by its original bytes');
  assert.deepEqual(await submission.restore(runtime.reading, receipt), record, 'the submission is not read by its original bytes after the restart');
  assert.equal((await runtime.status(item, record.request_id, 'Explain 🙂')).kind, 'committed');

  // A session service started afresh reads the conversation.
  const fresh = new AgentSessionService(new SqliteConversationStore(runtime.reading.sharedAgentConnection(), 'reading-recovery-fresh'));
  cleanups.push(() => fresh.shutdown().then(() => undefined, () => undefined));
  const history = await fresh.open(item.conversation as never);
  assert.ok(history.seq() > 0n, 'the conversation is read');
  assert.equal(JSON.stringify((await stored(item)).items.slice(0, beforeRestart.items.length)), JSON.stringify(beforeRestart.items), 'reading the conversation rewrote its history');

  console.info(JSON.stringify({status: 'passed', readingSessionRestart: true, realPreparation: true, realStore: true, realPackage: true, unfinishedTurn: true,
    syntheticModel: true, syntheticData: true, itemsBeforeRestart: beforeRestart.items.length}));
} finally {
  for (const fn of cleanups.reverse()) await fn();
  await runtime?.close();
  if (profile !== undefined) await rm(profile.root, {recursive: true, force: true});
}
