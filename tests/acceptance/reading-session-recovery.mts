// A reading session across an application restart, recorded before any part of the
// reading session moves from Core into this package (plan 5.18, third step). What the
// application stored is read by its original bytes after the restart: an existing
// conversation, a submission that was prepared but not started, and a turn that was
// waiting on the model after a tool call. Real preparation, store and session service;
// a synthetic model; synthetic data under `/tmp`.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {JsonCredentialStore} from '../../../../ra-workbench/services/core/src/ai/credential.mts';
import {SessionKindProviders} from '../../../../ra-workbench/services/core/src/agent/session-kinds.mts';
import {LITERATURE_AGENT} from '../../backend/src/submission-kind.mts';
import {PaperPrepareIntent} from '../../../../ra-workbench/services/core/src/data-interface/sql-immediate/paper-prepare.mts';
import {executionProfileForHost} from '../../../../ra-workbench/services/core/src/agent/execution-profile.mts';
import {AgentModelResolver} from '../../../../ra-workbench/services/core/src/agent/model.mts';
import * as readingStart from '../../../../ra-workbench/services/core/src/agent/reading-start.mts';
import * as submission from '../../../../ra-workbench/services/core/src/agent/reading-submission.mts';
import {SqliteConversationStore} from '../../../../ra-workbench/services/core/src/agent/repository/index.mts';
import {AgentSessionService} from '../../../../ra-workbench/services/core/src/agent/service.mts';
import {WaitingTransport} from '../../../../ra-workbench/services/core/tests/contracts/session-start-fixture.mts';
import {contextHash, conversation, fixture, paper, snapshot} from '../../../../ra-workbench/services/core/tests/contracts/paper-prepare-replay-fixture.mts';

const MODEL = {providerId: 'deepseek', modelId: 'deepseek-v4-pro', revision: null};
const MODE = 'deepSeekNonThinking';

// The fixture writes its database under `.tmp/tests` of the working directory.
process.chdir(tmpdir());
const cleanups: (() => Promise<void>)[] = [];
try {
  const f = await fixture({after(fn: () => Promise<void>) {cleanups.push(fn);}} as never);
  // A real preparation of a reading submission over the fixture's paper snapshot.
  const command = new PaperPrepareIntent({conversationId: conversation, requestId: randomUUID(), paperId: paper, paperContextSnapshotId: snapshot, expectedContextHash: contextHash,
    retrieval: null, text: 'Explain 🙂', userInput: [{type: 'text', text: 'Explain 🙂', textElements: []}],
    model: {provider_id: MODEL.providerId, model_id: MODEL.modelId, reasoning_effort: null, service_tier: null}, sessionConfig: null, turnConfig: null}, null);
  const [record] = await f.database.preparePaperWithReader(command, {store: f.store, model: [MODEL, null, null]}, f.reader);
  assert.ok(record !== undefined);

  /** What the application stored for the conversation, as text: the frozen parts in full, the history by its items. */
  const stored = async () => ({
    submission: await f.sql.all('select * from agent_submissions where conversation_id=?1', conversation),
    scope: await f.sql.all('select * from agent_paper_submission_scopes where conversation_id=?1', conversation),
    images: await f.sql.all('select * from agent_submission_images where conversation_id=?1', conversation),
    grants: await f.sql.all('select * from agent_turn_resource_grants where turn_id in (select turn_id from agent_submissions where conversation_id=?1)', conversation),
    binding: await f.sql.all('select * from agent_conversation_bindings where conversation_id=?1', conversation),
    items: await f.sql.all('select ordinal,payload_json from agent_items where conversation_id=?1 order by ordinal', conversation),
  });
  const frozen = (state: Awaited<ReturnType<typeof stored>>) => JSON.stringify({submission: state.submission, scope: state.scope, images: state.images, grants: state.grants, binding: state.binding});
  const receipt = {conversationId: conversation, requestId: record.request_id, paperId: paper, paperContextSnapshotId: snapshot};
  // The kind of submission this package provides; Core assembles the instructions from its declaration.
  const kinds = SessionKindProviders.new([{pluginId: 'ra-literature-library', packageKey: 'a'.repeat(64), submissionKinds: [...LITERATURE_AGENT.submissionKinds]}]);
  const readingStore = () => f.store.withTestPaperReadingSource(f.selected).withSessionKinds(kinds.providers ?? undefined);

  // 1. Prepared, not started.
  const prepared = await stored();
  await f.reopen();
  assert.equal(frozen(await stored()), frozen(prepared), 'the prepared submission changed across the restart');
  assert.deepEqual(await submission.restore(readingStore(), receipt), record, 'the submission is not read by its original bytes');

  // 2. A turn waiting on the model after a tool call.
  await mkdir(readingStore().contentDirectory(), {recursive: true});
  const store = readingStore(), models = AgentModelResolver.fromAppStore(store, JsonCredentialStore.fromExplicitDevelopmentPath(`${tmpdir()}/ra-reading-recovery-credentials.json`));
  const service = new AgentSessionService(new SqliteConversationStore(store.sharedAgentConnection(), 'reading-recovery'));
  const profile = executionProfileForHost(record.input.model, MODE, 'Reading').withSubmissionCompaction(record.input);
  const waiting = new WaitingTransport(record.input.context[0]!.sourceId), request = {...receipt, contextSnapshotId: record.context_snapshot_id, model: record.input.model, mode: MODE};
  const admitted = await readingStart.startTransport(store, models, service, request, receipt, record, profile, waiting);
  assert.equal(admitted.kind, 'Started'); if (admitted.kind !== 'Started') assert.fail('the turn must start');
  await waiting.waiting;
  assert.equal(waiting.requests.length, 2, 'the tool was called and the model is asked again');
  const beforeRestart = await stored();
  assert.ok(beforeRestart.items.length > prepared.items.length, 'the turn stored its items');

  // The application stops here, with the model unanswered.
  await f.reopen();
  const afterRestart = await stored();
  assert.equal(frozen(afterRestart), frozen(beforeRestart), 'the frozen parts changed across the restart');
  assert.equal(JSON.stringify(afterRestart.items.slice(0, beforeRestart.items.length)), JSON.stringify(beforeRestart.items), 'the stored history is not read by its original bytes');
  assert.deepEqual(await submission.restore(readingStore(), receipt), record, 'the submission is not read by its original bytes after the restart');
  assert.equal((await f.database.paperPrepareStatusWithReader(command, f.reader)).kind, 'committed');

  // A session service started afresh reads the conversation.
  const fresh = new AgentSessionService(new SqliteConversationStore(readingStore().sharedAgentConnection(), 'reading-recovery-fresh'));
  cleanups.push(() => fresh.shutdown().then(() => undefined, () => undefined));
  const history = await fresh.open(conversation as never);
  assert.ok(history.seq() > 0n, 'the conversation is read');
  assert.equal(JSON.stringify((await stored()).items.slice(0, beforeRestart.items.length)), JSON.stringify(beforeRestart.items), 'reading the conversation rewrote its history');

  // The turn that was waiting ends when its owner is asked to stop.
  cleanups.push(async () => {await service.shutdown().catch(() => undefined); await admitted.owned.task.wait().catch(() => 'settled');});
  console.info(JSON.stringify({status: 'passed', readingSessionRestart: true, realPreparation: true, realStore: true, unfinishedTurn: true, syntheticModel: true, syntheticData: true,
    itemsBeforeRestart: beforeRestart.items.length}));
} finally {for (const fn of cleanups.reverse()) await fn();}
