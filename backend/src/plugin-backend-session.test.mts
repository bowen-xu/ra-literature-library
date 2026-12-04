import assert from 'node:assert/strict';
import {test} from 'node:test';
import {BackendFailure, type DataValue, type JsonValue, type OperationContext} from '../../.dependencies/sdk/web/workbench-backend-sdk/lib/plugin-backend.js';
import {createLiteratureSessionHandlers} from './plugin-backend-session.mts';

const text = (value: string | null): DataValue => value === null ? {kind: 'null', value: null} : {kind: 'text', value};
const CONVERSATION = '10000000-0000-4000-8000-000000000d01', ITEM = '10000000-0000-4000-8000-000000000d02', OTHER = '10000000-0000-4000-8000-000000000d03';
const REQUEST = '10000000-0000-4000-8000-000000000d04', TURN = '10000000-0000-4000-8000-000000000d05', SNAPSHOT = '10000000-0000-4000-8000-000000000d06';
const binding = (kind: 'paper' | 'retrieval' = 'paper', overrides: Readonly<Record<string, unknown>> = {}) => ({
  kind, resourceId: ITEM, sourceId: kind === 'paper' ? 'paper-source:one' : 'retrieval:trace-1',
  anchor: kind === 'paper' ? {paperId: ITEM, snapshotId: SNAPSHOT, attachmentId: 'attachment'} : {paperId: ITEM, snapshotId: SNAPSHOT, traceId: 'trace-1'}, ...overrides,
});
const saved = (sources: readonly JsonValue[], images: readonly JsonValue[] = []): JsonValue => ({turnId: TURN, contextSnapshotId: SNAPSHOT, sources, images});
const scope = {conversationId: CONVERSATION, resourceId: ITEM, submission: {requestId: REQUEST, scope: {snapshotId: SNAPSHOT}}};
const bindingOnly = {...scope, submission: null};

type Call = {readonly kind: 'read' | 'participant'; readonly target: string; readonly args: readonly unknown[]};
type Turns = {
  readonly conversation?: JsonValue | (() => Promise<never>);
  readonly submission?: JsonValue | (() => Promise<never>);
  readonly item?: readonly (readonly DataValue[])[];
  readonly scopes?: readonly (readonly DataValue[])[];
};
/** A backend turn: Core's two reads of the Agent records and the package's own two statements, in order. */
function turn(payload: JsonValue, answers: Turns = {}) {
  const calls: Call[] = [];
  const context: OperationContext = {
    operation: 'check_reading_scope', access: 'read', payload,
    async read(statement, args = []) {
      calls.push({kind: 'read', target: statement, args});
      if (statement === 'reading-scope-item') return answers.item ?? [[text(null)]];
      if (statement === 'reading-scope-submission') return answers.scopes ?? [[text(TURN), text(ITEM), text(SNAPSHOT)]];
      throw new Error(`unexpected statement ${statement}`);
    },
    async write() {throw new Error('a read operation writes nothing');},
    async notifyDelete() {throw new Error('a read operation deletes nothing');},
    async callParticipant(participant, action, args) {
      calls.push({kind: 'participant', target: `${participant}.${action}`, args: [args]});
      const answer = action === 'readConversation' ? answers.conversation : answers.submission;
      if (answer === undefined) return action === 'readConversation'
        ? {archived: false, bindings: [{kind: 'paper', resourceId: ITEM}]} : saved([binding()]);
      if (typeof answer === 'function') return answer();
      return answer;
    },
  };
  return {context, calls};
}
async function refusal(operation: Promise<unknown>): Promise<BackendFailure> {
  try {await operation;} catch (cause) {assert.ok(cause instanceof BackendFailure, String(cause)); return cause;}
  assert.fail('expected a refusal');
}
const session = () => createLiteratureSessionHandlers().check_reading_scope!;
/** What Core asks before it binds a conversation to the item: no conversation, the item alone. */
const target = {conversationId: null, resourceId: ITEM, submission: null};

test('without a conversation, a conversation may be bound to an item that exists, in the trash or not', async () => {
  for (const item of [[[text(null)]], [[text('2026-12-05T00:00:00.000Z')]]]) {
    const {context, calls} = turn(target as unknown as JsonValue, {item});
    assert.equal(await session()(context), null);
    assert.deepEqual(calls, [{kind: 'read', target: 'reading-scope-item', args: [text(ITEM)]}], "the Agent records are not read: there is no conversation yet");
  }
});

test('without a conversation, an item that does not exist is unbound, and a submission is not a request', async () => {
  const {context, calls} = turn(target as unknown as JsonValue, {item: []});
  assert.equal((await refusal(session()(context))).code, 'unbound');
  assert.deepEqual(calls, [{kind: 'read', target: 'reading-scope-item', args: [text(ITEM)]}]);
  const asked = turn({...target, submission: {requestId: REQUEST, scope: {snapshotId: SNAPSHOT}}} as unknown as JsonValue);
  assert.equal((await refusal(session()(asked.context))).code, 'invalid_input');
  assert.deepEqual(asked.calls, []);
});

test('the binding alone: the conversation is read through the participant, then the item, and nothing else', async () => {
  const {context, calls} = turn(bindingOnly);
  assert.equal(await session()(context), null);
  assert.deepEqual(calls, [
    {kind: 'participant', target: 'core.agent-sessions.readConversation', args: [{conversationId: CONVERSATION}]},
    {kind: 'read', target: 'reading-scope-item', args: [text(ITEM)]},
  ]);
});

test('a conversation that is archived, bound to another item, not of this kind or missing is unbound', async () => {
  for (const conversation of [
    {archived: true, bindings: [{kind: 'paper', resourceId: ITEM}]},
    {archived: false, bindings: [{kind: 'paper', resourceId: OTHER}]},
    {archived: false, bindings: []},
  ]) {
    const {context, calls} = turn(bindingOnly, {conversation: conversation as JsonValue});
    assert.equal((await refusal(session()(context))).code, 'unbound');
    assert.equal(calls.length, 1, 'the item is not read once the conversation is refused');
  }
  // Core refuses its own records to a package that does not provide the conversation's kind.
  const {context} = turn(bindingOnly, {conversation: () => Promise.reject(new BackendFailure('plugin_participant_scope_denied', 'not yours'))});
  assert.equal((await refusal(session()(context))).code, 'unbound');
});

test('an item in the trash, or one that does not exist, is unbound', async () => {
  for (const item of [[[text('2026-12-05T00:00:00.000Z')]], []]) {
    const {context} = turn(bindingOnly, {item});
    assert.equal((await refusal(session()(context))).code, 'unbound');
  }
  assert.equal(await session()(turn(bindingOnly, {item: [[text(null)]]}).context), null);
});

test('a submission is confirmed by its sources, each bound to the item and its snapshot', async () => {
  const {context, calls} = turn(scope, {submission: saved([binding(), binding('retrieval')])});
  assert.equal(await session()(context), null);
  assert.deepEqual(calls, [
    {kind: 'participant', target: 'core.agent-sessions.readConversation', args: [{conversationId: CONVERSATION}]},
    {kind: 'read', target: 'reading-scope-item', args: [text(ITEM)]},
    {kind: 'participant', target: 'core.agent-sessions.readSubmission', args: [{conversationId: CONVERSATION, requestId: REQUEST}]},
  ]);
  // A source of another item, another snapshot, another kind or another retrieval identity.
  for (const source of [
    binding('paper', {resourceId: OTHER}), binding('paper', {anchor: {paperId: ITEM, snapshotId: OTHER}}),
    binding('paper', {kind: 'note'}), binding('paper', {anchor: {paperId: OTHER, snapshotId: SNAPSHOT}}), binding('paper', {anchor: 'text'}),
    binding('retrieval', {sourceId: 'retrieval:trace-2'}), binding('retrieval', {anchor: {paperId: ITEM, snapshotId: SNAPSHOT}}),
  ]) {
    assert.equal((await refusal(session()(turn(scope, {submission: saved([source as JsonValue])}).context))).code, 'unbound', JSON.stringify(source));
  }
  // A source whose anchor did not decode is a failure to confirm, not a refusal.
  assert.equal((await refusal(session()(turn(scope, {submission: saved([binding('paper', {anchor: null})])}).context))).code, 'unavailable');
});

test('a submission is read through the participant; a missing or unreadable one is unavailable', async () => {
  assert.equal((await refusal(session()(turn(scope, {submission: null}).context))).code, 'unavailable');
  assert.equal((await refusal(session()(turn(scope, {submission: {turnId: 1, sources: [], images: []}}).context))).code, 'unavailable');
  const {context} = turn(scope, {submission: () => Promise.reject(new BackendFailure('storage_error', 'unreadable'))});
  assert.equal((await refusal(session()(context))).code, 'unavailable');
});

test('a submission without sources keeps the scope it was saved with, and still needs an image', async () => {
  assert.equal(await session()(turn(scope, {submission: saved([], [{sourceId: 'picture'}])}).context), null);
  const scopeRow = (turnId: string, itemId: string, snapshotId: string) => [[text(turnId), text(itemId), text(snapshotId)]];
  for (const scopes of [scopeRow(OTHER, ITEM, SNAPSHOT), scopeRow(TURN, OTHER, SNAPSHOT), scopeRow(TURN, ITEM, OTHER), []]) {
    const {context, calls} = turn(scope, {submission: saved([], [{sourceId: 'picture'}]), scopes});
    assert.equal((await refusal(session()(context))).code, 'unbound');
    assert.equal(calls.at(-1)?.target, 'reading-scope-submission');
  }
  // Nothing of the item in the submission at all.
  assert.equal((await refusal(session()(turn(scope, {submission: saved([])}).context))).code, 'unbound');
});

test('the request has to name the conversation, the item and, when given, the submission', async () => {
  for (const payload of [null, {}, {conversationId: CONVERSATION}, {...bindingOnly, resourceId: 1}, {...scope, submission: {requestId: REQUEST}}, {...scope, submission: 'request'}]) {
    assert.equal((await refusal(session()(turn(payload as JsonValue).context))).code, 'invalid_input', JSON.stringify(payload));
  }
});
