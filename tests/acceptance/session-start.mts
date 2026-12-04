// The first model request of a reading session Core starts for a paper, recorded before
// the start flows were merged into one (plan 5.18, third step): the instructions and the
// tools must not change, except where a step says so. Since the merge, the tools a
// selected package declares reach a reading session as they reach the other kinds.
// The store is composed from the built packages the way the application composes it, and
// this package's own backend confirms the scope of the saved submission before the turn.
// Real store and session service, synthetic transport, synthetic data under `/tmp`.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir, rm} from 'node:fs/promises';
import type {ModelMessage} from '@research-assistant/agent-core/model';
import {executionProfileForHost} from '../../../../ra-workbench/services/core/src/agent/execution-profile.mts';
import * as readingStart from '../../../../ra-workbench/services/core/src/agent/reading-start.mts';
import {pluginToolSource, type PluginToolCall} from '../../../../ra-workbench/services/core/src/agent/plugin-tools.mts';
import {SqliteSubmissionStore} from '../../../../ra-workbench/services/core/src/agent/repository/submissions.mts';
import {AgentSessionService as Service, SqliteConversationStore, Transport} from '../../../../ra-workbench/services/core/tests/original/agent/note-submission-original/runner-fixture.mts';
import {carried, digest, names, TOOL, type Carried} from '../../../../ra-workbench/services/core/tests/contracts/session-start-fixture.mts';
import {READING_INSTRUCTIONS} from '../../backend/src/submission-kind.mts';
import {createProfile, type Profile} from './literature-backend-harness.mts';
import {MODEL, MODE, openReading, seed, type ReadingRuntime} from './reading-harness.mts';

/** Recorded on 2026-12-04 at Core `cefa447a`, before the merge, on a store migrated
 * through 144 only. A store of the current schema also offers Core's two file tools to
 * a reading session (`research_apply_patch`, `research_read_file`); they are not part of
 * the record, and the recorded tools are compared on their own. */
const RECORDED = {
  system: ['7122b90e1233039af369e9914f018713ea3f037d3df65d82acc502063fe863a6'],
  tools: '2c67ddf1c5108e646cf59f509682a433cf5971f7f293b6b883bce241a961f0a9',
  names: ['research_list_sources', 'research_read_source', 'research_search_sources'],
  messages: 3,
};
/** Core's file tools, which a store of the current schema offers beside the recorded ones. */
const FILE_TOOLS = ['research_apply_patch', 'research_read_file'];

async function reading(declared: boolean): Promise<{first: Carried; calls: PluginToolCall[]; answers: ModelMessage[]}> {
  let runtime: ReadingRuntime | undefined, profile: Profile | undefined, service: Service | undefined;
  const calls: PluginToolCall[] = [];
  try {
    profile = await createProfile();
    runtime = await openReading(profile);
    const item = await seed(runtime);
    // With a selected package that declares one tool over a read operation of its own.
    const store = declared ? runtime.reading.withAgentToolSource(pluginToolSource([{pluginId: 'sample-lookup', packageKey: 'a'.repeat(64), agentTools: [{name: 'lookup', description: 'Look up one entry.', parameters: {type: 'object', properties: {}}, operation: 'lookup_entry', capability: 'sample.storage'}]}],
      async call => {calls.push(call); return {entries: [{id: 'a', label: 'Alpha'}]};})) : runtime.reading;
    // A reading turn materialises its images before the first request, which needs the content directory to exist.
    await mkdir(store.contentDirectory(), {recursive: true});
    // A saved submission whose context is the item's snapshot, as the package's preparation freezes it.
    const record = await SqliteSubmissionStore.forApp(store).put(item.conversation, randomUUID(), {remoteCompactionV2: null, text: 'Summarize', userInput: [], skillInstructions: [],
      model: MODEL, reasoningEffort: null, serviceTier: null,
      context: [{sourceId: `paper:${item.id}`, kind: 'paper', resourceId: item.id, revision: `snapshot:${item.snapshot}`, anchor: JSON.stringify({paperId: item.id, snapshotId: item.snapshot}), text: 'The frozen abstract.'}],
      instructions: [], instructionConfigs: [], skills: []});
    const execution = executionProfileForHost(MODEL, MODE, 'Reading').withSubmissionCompaction(record.input);
    const model = structuredClone(record.input.model), started = {kind: 'started', responseId: 'first', actualModel: model};
    const transport = new Transport(declared ? [[started, {kind: 'toolCallStarted', callId: 'lookup-1', name: TOOL}, {kind: 'toolArgumentsDelta', callId: 'lookup-1', delta: JSON.stringify({id: 'a'})}, {kind: 'toolCallCompleted', callId: 'lookup-1'}, {kind: 'completed', reason: 'toolCalls', endTurn: null}],
      [{kind: 'started', responseId: 'answer', actualModel: model}, {kind: 'textDelta', text: 'The entry is Alpha.'}, {kind: 'completed', reason: 'stop', endTurn: null}]]
      : [[started, {kind: 'textDelta', text: 'Done.'}, {kind: 'completed', reason: 'stop', endTurn: null}]]);
    service = new Service(new SqliteConversationStore(store.sharedAgentConnection(), 'session-start-reading'));
    const receipt = {conversationId: item.conversation, requestId: record.request_id, paperId: item.id, paperContextSnapshotId: item.snapshot};
    const admitted = await readingStart.startTransport(store, runtime.models, service, {...receipt, contextSnapshotId: record.context_snapshot_id, model: MODEL, mode: MODE}, receipt, record, execution, transport);
    assert.equal(admitted.kind, 'Started'); if (admitted.kind !== 'Started') assert.fail('the turn must start');
    assert.equal(await admitted.owned.task.wait(), 'Completed');
    assert.equal(transport.requests.length, declared ? 2 : 1);
    return {first: carried(transport.requests[0]!), calls, answers: declared ? transport.requests[1]!.messages : []};
  } finally {
    await service?.shutdown().catch(() => undefined);
    await runtime?.close();
    if (profile !== undefined) await rm(profile.root, {recursive: true, force: true});
  }
}

const {first} = await reading(false);
const recorded = first.tools.filter(tool => RECORDED.names.includes(tool.name));
const observed = {system: first.system.map(digest), tools: digest(recorded as never), names: names(first.tools), messages: first.messages};
// The instructions are those of the reading kind, and everything after them is as recorded.
assert.equal(first.system.length, RECORDED.system.length); assert.ok(first.system[0]!.startsWith(READING_INSTRUCTIONS), 'the instructions are not those this package declares');
assert.deepEqual(observed.system, RECORDED.system, `the system message changed: ${JSON.stringify(observed)}`);
assert.deepEqual(observed.names, [...RECORDED.names, ...FILE_TOOLS].sort(), `the tools changed: ${JSON.stringify(observed.names)}`);
assert.equal(observed.tools, RECORDED.tools, `a recorded tool definition changed: ${JSON.stringify(observed)}`);
assert.equal(observed.messages, RECORDED.messages);
// With a selected package: its tool is offered beside the others, the model's call reaches the package once,
// and the answer is the tool result of the next request.
const offered = await reading(true);
assert.deepEqual(names(offered.first.tools), [...RECORDED.names, ...FILE_TOOLS, TOOL].sort(), `the declared tool is not offered: ${JSON.stringify(names(offered.first.tools))}`);
assert.deepEqual(offered.calls.map(call => [call.operation, call.payload]), [['lookup_entry', {id: 'a'}]]);
const result = offered.answers.find(message => message.kind === 'toolResult');
assert.ok(result?.kind === 'toolResult'); assert.equal(result.isError, false); assert.ok(result.content.includes('{"entries":[{"id":"a","label":"Alpha"}]}'), result.content);
console.info(JSON.stringify({status: 'passed', readingSessionFirstRequest: true, declaredToolReachesReadingSession: true, realStore: true, realPackage: true, syntheticTransport: true, syntheticData: true}));
