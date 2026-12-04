// The first model request of a reading session Core starts for a paper, recorded before
// the start flows were merged into one (plan 5.18, third step): the instructions and the
// tools must not change, except where a step says so. Since the merge, the tools a
// selected package declares reach a reading session as they reach the other kinds.
// Real store and session service, synthetic transport, synthetic data under `/tmp`.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import type {ModelMessage} from '@research-assistant/agent-core/model';
import {executionProfileForHost} from '../../../../ra-workbench/services/core/src/agent/execution-profile.mts';
import {SessionKindProviders} from '../../../../ra-workbench/services/core/src/agent/session-kinds.mts';
import {decodeSubmissionKinds} from '../../../../ra-workbench/services/core/src/plugin-data/submission-kinds.mts';
import {LITERATURE_AGENT, READING_INSTRUCTIONS} from '../../backend/src/submission-kind.mts';
import * as readingStart from '../../../../ra-workbench/services/core/src/agent/reading-start.mts';
import {pluginToolSource, type PluginToolCall} from '../../../../ra-workbench/services/core/src/agent/plugin-tools.mts';
import {SqliteSubmissionStore} from '../../../../ra-workbench/services/core/src/agent/repository/submissions.mts';
import {readingResponseSource} from '../../../../ra-workbench/services/core/tests/original/agent/paper-migration-original/images-source.mts';
import {fixture, withDb} from '../../../../ra-workbench/services/core/tests/original/agent/note-submission-original/fixture.mts';
import {AgentSessionService as Service, SqliteConversationStore, Transport} from '../../../../ra-workbench/services/core/tests/original/agent/note-submission-original/runner-fixture.mts';
import {carried, digest, names, TOOL, type Carried} from '../../../../ra-workbench/services/core/tests/contracts/session-start-fixture.mts';

/** Recorded on 2026-12-04 at Core `cefa447a`, before the merge. */
const RECORDED = {
  system: ['7122b90e1233039af369e9914f018713ea3f037d3df65d82acc502063fe863a6'],
  tools: '2c67ddf1c5108e646cf59f509682a433cf5971f7f293b6b883bce241a961f0a9',
  names: ['research_list_sources', 'research_read_source', 'research_search_sources'],
  messages: 3,
};
const MODEL = {providerId: 'deepseek', modelId: 'deepseek-v4-pro', revision: null};

async function reading(declared: boolean): Promise<{first: Carried; calls: PluginToolCall[]; answers: ModelMessage[]}> {
  const cleanups: (() => Promise<void>)[] = [];
  const t = {after(fn: () => Promise<void>) {cleanups.push(fn);}} as never;
  try {
    const calls: PluginToolCall[] = [];
    const f = await fixture(t, true);
    // The kind of submission this package provides, as its declaration states it: Core assembles the instructions.
    const kinds = SessionKindProviders.new([{pluginId: 'ra-literature-library', packageKey: 'a'.repeat(64), submissionKinds: [...decodeSubmissionKinds(LITERATURE_AGENT.submissionKinds, () => assert.fail('the declaration is refused'))]}]);
    assert.ok(kinds.providers !== null);
    const base = f.store.withTestPaperReadingSource(readingResponseSource()).withSessionKinds(kinds.providers);
    // With a selected package that declares one tool over a read operation of its own.
    const store = declared ? base.withAgentToolSource(pluginToolSource([{pluginId: 'sample-lookup', packageKey: 'a'.repeat(64), agentTools: [{name: 'lookup', description: 'Look up one entry.', parameters: {type: 'object', properties: {}}, operation: 'lookup_entry', capability: 'sample.storage'}]}],
      async call => {calls.push(call); return {entries: [{id: 'a', label: 'Alpha'}]};})) : base;
    // A reading turn materialises its images before the first request, which needs the content directory to exist.
    await mkdir(f.store.contentDirectory(), {recursive: true});
    const paper = randomUUID(), snapshot = randomUUID(), conversation = randomUUID();
    await withDb(f, async db => {
      await db.run("insert into bibliographic_items(id,item_type,title,created_at,updated_at) values(?1,'journalArticle','Fixture','now','now')", [paper]);
      await db.run("insert into paper_context_snapshots(id,paper_id,context_hash,context_schema_version,created_at) values(?1,?2,?3,1,'now')", [snapshot, paper, 'a'.repeat(64)]);
      await db.run("insert into agent_conversations(id,title) values(?1,'Reading')", [conversation]);
      await db.run("insert into agent_conversation_bindings(conversation_id,resource_kind,resource_id) values(?1,'paper',?2)", [conversation, paper]);
    });
    // A saved submission whose context is the paper's snapshot, as the plugin's preparation freezes it.
    const record = await SqliteSubmissionStore.forApp(store).put(conversation, randomUUID(), {remoteCompactionV2: null, text: 'Summarize', userInput: [], skillInstructions: [],
      model: MODEL, reasoningEffort: null, serviceTier: null,
      context: [{sourceId: `paper:${paper}`, kind: 'paper', resourceId: paper, revision: `snapshot:${snapshot}`, anchor: JSON.stringify({paperId: paper, snapshotId: snapshot}), text: 'The frozen abstract.'}],
      instructions: [], instructionConfigs: [], skills: []});
    const profile = executionProfileForHost(MODEL, 'deepSeekNonThinking', 'Reading').withSubmissionCompaction(record.input);
    const model = structuredClone(record.input.model), started = {kind: 'started', responseId: 'first', actualModel: model};
    const transport = new Transport(declared ? [[started, {kind: 'toolCallStarted', callId: 'lookup-1', name: TOOL}, {kind: 'toolArgumentsDelta', callId: 'lookup-1', delta: JSON.stringify({id: 'a'})}, {kind: 'toolCallCompleted', callId: 'lookup-1'}, {kind: 'completed', reason: 'toolCalls', endTurn: null}],
      [{kind: 'started', responseId: 'answer', actualModel: model}, {kind: 'textDelta', text: 'The entry is Alpha.'}, {kind: 'completed', reason: 'stop', endTurn: null}]]
      : [[started, {kind: 'textDelta', text: 'Done.'}, {kind: 'completed', reason: 'stop', endTurn: null}]]);
    const service = new Service(new SqliteConversationStore(store.sharedAgentConnection(), 'session-start-reading'));
    const receipt = {conversationId: conversation, requestId: record.request_id, paperId: paper, paperContextSnapshotId: snapshot};
    const admitted = await readingStart.startTransport(store, f.models, service, {...receipt, contextSnapshotId: record.context_snapshot_id, model: MODEL, mode: 'deepSeekNonThinking'}, receipt, record, profile, transport);
    assert.equal(admitted.kind, 'Started'); if (admitted.kind !== 'Started') assert.fail('the turn must start');
    assert.equal(await admitted.owned.task.wait(), 'Completed');
    assert.equal(transport.requests.length, declared ? 2 : 1);
    return {first: carried(transport.requests[0]!), calls, answers: declared ? transport.requests[1]!.messages : []};
  } finally {for (const fn of cleanups.reverse()) await fn();}
}

const {first} = await reading(false);
const observed = {system: first.system.map(digest), tools: digest(first.tools as never), names: names(first.tools), messages: first.messages};
// The instructions are those of the reading kind, and everything after them is as recorded.
assert.equal(first.system.length, RECORDED.system.length); assert.ok(first.system[0]!.startsWith(READING_INSTRUCTIONS), 'the instructions are not those this package declares');
assert.deepEqual(observed.system, RECORDED.system, `the system message changed: ${JSON.stringify(observed)}`);
assert.deepEqual(observed.names, RECORDED.names, `the tools changed: ${JSON.stringify(observed)}`);
assert.equal(observed.tools, RECORDED.tools, `a tool definition changed: ${JSON.stringify(observed)}`);
assert.equal(observed.messages, RECORDED.messages);
// With a selected package: its tool is offered beside the recorded ones, the model's call reaches the package once,
// and the answer is the tool result of the next request.
const offered = await reading(true);
assert.deepEqual(names(offered.first.tools), [...RECORDED.names, TOOL].sort(), `the declared tool is not offered: ${JSON.stringify(names(offered.first.tools))}`);
assert.deepEqual(offered.calls.map(call => [call.operation, call.payload]), [['lookup_entry', {id: 'a'}]]);
const result = offered.answers.find(message => message.kind === 'toolResult');
assert.ok(result?.kind === 'toolResult'); assert.equal(result.isError, false); assert.ok(result.content.includes('{"entries":[{"id":"a","label":"Alpha"}]}'), result.content);
console.info(JSON.stringify({status: 'passed', readingSessionFirstRequest: true, declaredToolReachesReadingSession: true, realStore: true, syntheticTransport: true, syntheticData: true}));
