// The scope of a reading session is this package's decision (plan 5.18, third step,
// second item). Core asks the built package's own operation before it restores a
// submission and before the conversation's queue is read or edited. What the package
// answers as unbound ends the request as unbound, and anything else as unavailable;
// Core keeps only the facts of its own records. Real preparation and package, synthetic
// data under `/tmp`; no provider or model is called.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {rm} from 'node:fs/promises';
import * as submission from '../../../../ra-workbench/services/core/src/agent/reading-submission.mts';
import * as queue from '../../../../ra-workbench/services/core/src/agent/paper-queue.mts';
import {CommandError} from '../../../../ra-workbench/services/core/src/agent/queue-contract.mts';
import {createProfile, type Profile} from './literature-backend-harness.mts';
import {observe, openReading, seed, trash, type Item, type ReadingRuntime} from './reading-harness.mts';

let runtime: ReadingRuntime | undefined, profile: Profile | undefined;
try {
  profile = await createProfile();
  runtime = await openReading(profile);
  const item: Item = await seed(runtime);
  // A real preparation of a reading submission over the item's snapshot.
  const record = await runtime.prepare(item, 'Explain 🙂');
  const receipt = {conversationId: item.conversation, requestId: record.request_id, paperId: item.id, paperContextSnapshotId: item.snapshot};
  const request = {conversationId: item.conversation, paperId: item.id};
  /** How Core states the scope to the package: the saved submission and the scope claimed for it — this package's alone to read — for a restore, the binding alone for a queue. */
  const scope = {conversationId: item.conversation, resourceId: item.id, submission: {requestId: record.request_id, scope: {snapshotId: item.snapshot}}};
  const binding = {conversationId: item.conversation, resourceId: item.id, submission: null};
  const restore = () => submission.restore(runtime!.reading, receipt);
  const read = () => queue.read(runtime!.reading, request);
  const unbound = (cause: unknown) => cause instanceof submission.Error && cause.kind === 'Unbound';
  const unavailable = (cause: unknown) => cause instanceof submission.Error && cause.kind === 'Unavailable';
  const closed = (cause: unknown) => cause instanceof CommandError && cause.kind === 'Closed';
  const queueUnavailable = (cause: unknown) => cause instanceof CommandError && cause.kind === 'Unavailable';
  const archive = async (archived: boolean) => {
    const guard = await runtime!.store.connection();
    try {await guard.raw.run('update agent_conversations set archived=?2 where id=?1', [item.conversation, archived ? 1 : 0]);} finally {await guard.close();}
  };
  const asked = observe(runtime);

  // 1. Within the scope: the submission is restored, and the package was asked once, as Core states the scope.
  assert.deepEqual(await restore(), record);
  assert.deepEqual(asked.asked, [scope]);
  //    What a confirmation costs on this run, for the record: reported, not asserted.
  const times: number[] = [];
  for (let index = 0; index < 20; index++) {const started = performance.now(); await restore(); times.push(performance.now() - started);}
  times.sort((left, right) => left - right);
  asked.asked.length = 0;

  // 2. The queue asks about the conversation's binding alone, for reading and for editing.
  assert.equal((await read()).queue.inputs.length, 0);
  await queue.edit(runtime.reading, new queue.EditRequest(item.conversation, item.id, randomUUID(), 0n, null, {type: 'pause'}));
  assert.equal((await read()).queue.paused, true);
  assert.deepEqual(asked.asked, [binding, binding, binding]);

  // 3. A receipt of another snapshot or another item is not the saved submission's scope.
  await assert.rejects(submission.restore(runtime.reading, {...receipt, paperContextSnapshotId: 'another-snapshot'}), unbound);
  await assert.rejects(submission.restore(runtime.reading, {...receipt, paperId: randomUUID()}), unbound);
  await assert.rejects(submission.restore(runtime.reading, {...receipt, requestId: randomUUID()}), unavailable);
  // A conversation bound to nothing at all is Core's own answer; the package is not asked.
  asked.asked.length = 0;
  await assert.rejects(queue.read(runtime.store.withSessionKinds(undefined), request), queueUnavailable);
  assert.deepEqual(asked.asked, []);

  // 4. The item in the trash: unbound for the session, closed for the queue; the scope again once it is back.
  await trash(runtime, item, true);
  await assert.rejects(restore(), unbound);
  await assert.rejects(read(), closed);
  await trash(runtime, item, false);
  assert.deepEqual(await restore(), record);

  // 5. An archived conversation is outside the scope.
  await archive(true);
  await assert.rejects(restore(), unbound);
  await assert.rejects(read(), closed);
  await archive(false);
  assert.deepEqual(await restore(), record);

  // 6. A package that cannot answer is a failure to confirm, not a refusal.
  asked.refuse();
  await assert.rejects(restore(), unavailable);
  asked.refuse();
  await assert.rejects(read(), queueUnavailable);
  assert.deepEqual(await restore(), record);

  // 7. After a cold reopen the package started afresh confirms the scope again.
  await runtime.close();
  runtime = await openReading(profile);
  const again = observe(runtime);
  assert.deepEqual(await submission.restore(runtime.reading, receipt), record);
  assert.deepEqual(again.asked, [scope]);

  console.info(JSON.stringify({status: 'passed', readingScope: true, realPreparation: true, realPackage: true, realBackend: true,
    asksPerRestore: 1, coldReopen: true, syntheticData: true, restoreMsMedian: Math.round(times[10]! * 100) / 100, restoreMsMax: Math.round(times[19]! * 100) / 100}));
} finally {
  await runtime?.close();
  if (profile !== undefined) await rm(profile.root, {recursive: true, force: true});
}
