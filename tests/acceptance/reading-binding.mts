// A conversation bound to an item of the literature package's kind, over the built
// package (plan 5.18, third step, fourth item). The kind of a binding is no longer one of
// four names Core knows: migration 245 keeps a stored kind to the shape a package may
// declare, and Core asks the package that provides the kind before it binds a
// conversation to a resource — it does not look the item up in a table of the domain any
// more. The conversation is then Core's own record and is read by its original bytes
// across a restart. Real store, catalog and package backend; synthetic data under `/tmp`.
// No provider is called.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {rm} from 'node:fs/promises';
import {SqliteConversationCatalog} from '../../../../ra-workbench/services/core/src/agent/repository/index.mts';
import {createProfile, type Profile} from './literature-backend-harness.mts';
import {openReading, observe, seed, trash, type ReadingRuntime} from './reading-harness.mts';

let runtime: ReadingRuntime | undefined, profile: Profile | undefined;
try {
  profile = await createProfile();
  runtime = await openReading(profile);
  const item = await seed(runtime);
  const catalog = () => SqliteConversationCatalog.fromAppStore(runtime!.reading);
  /** The binding-target questions Core asked the package: the scope check with no conversation. */
  const targets = (asked: readonly unknown[]) => asked.filter(payload => payload !== null && typeof payload === 'object' && (payload as {conversationId?: unknown}).conversationId === null);
  const binding = {kind: 'paper', resourceId: item.id}, command = () => ({operation_id: randomUUID(), id: randomUUID(), binding});
  /** What Core stored for a conversation: its bindings. */
  const stored = async (conversation: string) => {
    const guard = await runtime!.store.connection();
    try {return await guard.raw.all('select resource_kind,resource_id from agent_conversation_bindings where conversation_id=?1', conversation);} finally {await guard.close();}
  };

  // 1. A conversation is bound by the package's answer, asked before Core's transaction.
  const observer = observe(runtime), request = command();
  const proof = await catalog().createBound(request);
  assert.deepEqual(targets(observer.asked), [{conversationId: null, resourceId: item.id, submission: null}], 'the package was not asked whether a conversation may be bound to the item');
  assert.deepEqual(await stored(request.id), [{resource_kind: 'paper', resource_id: item.id}]);
  assert.equal((await catalog().list({internal: false, binding, archived: false, limit: 10, before: null})).conversations.some(summary => summary.id === request.id), true, 'the conversation is not listed under the binding');

  // The same operation is the same creation.
  const {replayed, ...first} = proof, {replayed: again, ...same} = await catalog().createBound(request);
  assert.deepEqual([first, replayed, same, again], [first, false, first, true]);
  assert.equal(targets(observer.asked).length, 2, 'the package confirms the target again before the transaction, as the lookup inside it did');

  // 2. An item the package does not have is not found; nothing is written.
  const missing = command();
  await assert.rejects(catalog().createBound({...missing, binding: {kind: 'paper', resourceId: randomUUID()}}),
    (cause: unknown) => (cause as {code?: unknown}).code === 'NotFound', 'a conversation was bound to an item that does not exist');
  assert.deepEqual(await stored(missing.id), []);
  const guard = await runtime.store.connection();
  try {assert.equal((await guard.raw.get('select count(*) as n from agent_conversations where id=?1', missing.id))?.n, 0, 'the refused binding left a conversation');} finally {await guard.close();}

  // 3. An item in the trash still exists, and a conversation may be bound to it, as before.
  await trash(runtime, item, true);
  const trashed = command();
  await catalog().createBound(trashed);
  assert.deepEqual(await stored(trashed.id), [{resource_kind: 'paper', resource_id: item.id}]);
  await trash(runtime, item, false);

  // 4. A kind no selected package provides cannot be bound.
  const unknown = command();
  await assert.rejects(catalog().createBound({...unknown, binding: {kind: 'specimen:v2', resourceId: item.id}}),
    (cause: unknown) => (cause as {code?: unknown}).code === 'Unavailable', 'a kind without a provider was bound');
  assert.deepEqual(await stored(unknown.id), []);

  // 5. Rollback authority for the conversation is given by the same answer.
  const before = targets(observer.asked).length;
  await catalog().authorizeRollback(request.id as never, randomUUID(), binding);
  assert.equal(targets(observer.asked).length, before + 1, 'rollback authority did not ask the package');

  // The application stops here and starts again on the same data.
  await runtime.close();
  runtime = await openReading(profile);
  const listed = await catalog().list({internal: false, binding, archived: false, limit: 10, before: null});
  assert.deepEqual(listed.conversations.map(summary => summary.id).filter(id => id === request.id || id === trashed.id).sort(), [request.id, trashed.id].sort(), 'the bound conversations are not read by their original bytes after the restart');
  assert.deepEqual(await stored(request.id), [{resource_kind: 'paper', resource_id: item.id}]);
  const read = await catalog().read(request.id as never, binding);
  assert.deepEqual([read.id, read.archived], [request.id, false], 'the conversation is not read under its binding after the restart');

  console.info(JSON.stringify({status: 'passed', readingBinding: true, realStore: true, realCatalog: true, realPackage: true, askedBeforeCreate: true,
    missingItemNotFound: true, unknownKindRefused: true, trashedItemStillBindable: true, listAcrossRestart: true, syntheticData: true}));
} finally {
  await runtime?.close();
  if (profile !== undefined) await rm(profile.root, {recursive: true, force: true});
}
