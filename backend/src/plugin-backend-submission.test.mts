import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {BackendFailure, type DataValue, type JsonValue, type OperationContext} from '../../.dependencies/sdk/web/workbench-backend-sdk/lib/plugin-backend.js';
import {encodeCanonicalJsonValue, encodeJsonValue} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/json-wire.js';
import {digestSnapshot, type SnapshotDigestInput} from './paper-context-preview.mts';
import {createLiteratureSubmissionHandlers} from './plugin-backend-submission.mts';

// The preparation of a reading submission over a synthetic snapshot: Core's participant and the package's statements are replaced by recorded answers.
const text = (value: string): DataValue => ({kind: 'text', value});
const nil = (): DataValue => ({kind: 'null', value: null});
const integer = (value: bigint): DataValue => ({kind: 'integer', value});
const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');
const bytes = (value: Uint8Array): string => new TextDecoder().decode(value);
const CONVERSATION = '10000000-0000-4000-8000-000000000d01', ITEM = '10000000-0000-4000-8000-000000000d02', OTHER = '10000000-0000-4000-8000-000000000d03';
const REQUEST = '10000000-0000-4000-8000-000000000d04', TURN = '10000000-0000-4000-8000-000000000d05', CONTEXT = '10000000-0000-4000-8000-000000000d06';
const ATTACHMENT = 'attachment-1', PARSE = 'parse-run-1', CONTENT = 'b'.repeat(64), IMAGE = 'c'.repeat(64);
const EPOCH = '10000000-0000-4000-8000-0000000000e1', FENCE = '42', FAMILY = 'agent.submission.prepare';
const USER_INPUT = [{type: 'text', text: 'Explain', textElements: []}];
const QUERY = 'retrieval query';

type Item = ReturnType<typeof item>;
const item = (over: Readonly<Record<string, unknown>> = {}) => ({id: 'P1-T1', attachmentId: ATTACHMENT, contentSha256: CONTENT, parseRunId: PARSE, rawRef: '#/texts/0', kind: 'text', label: null,
  pageIndex: 0, regions: [], charspan: null, sourceTextHash: null, text: '原证据 Ω 🧪', tableJson: null, imageContentSha256: null, ...over});
const picture = item({id: 'P1-F1', rawRef: '#/pictures/0', kind: 'picture', text: null, imageContentSha256: IMAGE});
const snapshotOf = (...items: readonly object[]): SnapshotDigestInput => ({contextSchemaVersion: 1n, paperId: ITEM,
  attachments: [{attachmentId: ATTACHMENT, contentSha256: CONTENT, parseRunId: PARSE, ordinal: 0n}], items: items as SnapshotDigestInput['items']});
const SNAPSHOT = snapshotOf(item()), HASH = digestSnapshot(SNAPSHOT), SNAPSHOT_ID = `paper-context-${HASH}`;
const sourceId = (kind: string, rawRef: string): string => `paper-source:${sha256(JSON.stringify([ITEM, ATTACHMENT, CONTENT, PARSE, kind, rawRef]))}`;
const TEXT_SOURCE_ID = sourceId('text', '#/texts/0'), PICTURE_SOURCE_ID = sourceId('picture', '#/pictures/0');
const anchorOf = (entry: Item, snapshot: SnapshotDigestInput = SNAPSHOT): string => bytes(encodeCanonicalJsonValue({paperId: ITEM, snapshotId: of(snapshot).snapshotId,
  attachmentId: ATTACHMENT, parseRunId: PARSE, kind: entry.kind, rawRef: entry.rawRef, pageIndex: entry.pageIndex === null ? null : BigInt(entry.pageIndex as number)}));

const optional = (value: unknown): DataValue => value === null || value === undefined ? nil() : typeof value === 'number' ? integer(BigInt(value)) : text(String(value));
/** The rows of a snapshot as its statements state them, under a stored hash. */
function rowsOf(snapshot: SnapshotDigestInput, hash: string) {
  return {
    header: [[text(ITEM), text(hash), integer(1n)]],
    budget: {items: [integer(BigInt(snapshot.items.length)), integer(4096n), integer(0n)], attachments: [integer(BigInt(snapshot.attachments.length)), integer(96n)]},
    loadHeader: [text(SNAPSHOT_ID), text(ITEM), text(hash), integer(1n), text('now')],
    attachments: snapshot.attachments.map(attachment => [text(attachment.attachmentId), text(attachment.contentSha256), text(attachment.parseRunId), integer(BigInt(attachment.ordinal))]),
    items: snapshot.items.map(entry => [text(entry.id), text(entry.attachmentId), text(entry.contentSha256), text(entry.parseRunId), text(entry.rawRef), text(entry.kind), optional(entry.label),
      entry.pageIndex === null ? nil() : integer(BigInt(entry.pageIndex)), text(JSON.stringify(entry.regions)), optional(entry.charspan === null ? null : JSON.stringify(entry.charspan)),
      optional(entry.sourceTextHash), optional(entry.text), optional(entry.tableJson == null ? null : bytes(encodeCanonicalJsonValue((entry.tableJson as {some: JsonValue}).some))), optional(entry.imageContentSha256)]),
  };
}

type Call = {readonly kind: 'read' | 'write' | 'participant'; readonly target: string; readonly args: readonly unknown[]};
type Answers = {
  readonly conversation?: JsonValue | (() => Promise<never>);
  readonly lookup?: JsonValue | (() => Promise<never>);
  readonly submission?: JsonValue | (() => Promise<never>);
  readonly item?: readonly (readonly DataValue[])[];
  readonly scopes?: readonly (readonly DataValue[])[];
  readonly header?: readonly (readonly DataValue[])[];
  readonly snapshot?: SnapshotDigestInput;
  /** The hash the snapshot's header states, when it is not the one its rows yield. */
  readonly hash?: string;
  readonly rawItems?: readonly (readonly DataValue[])[];
  readonly objects?: Readonly<Record<string, readonly (readonly DataValue[])[]>>;
  readonly traces?: Readonly<Record<string, readonly (readonly DataValue[])[]>>;
  /** A statement that cannot be read. */
  readonly failing?: string;
  /** What a write changes. */
  readonly changed?: bigint;
};
/** What Core's participant answers: the fence of the transaction, the receipt, and the facts about its own records. */
const settled = (over: Readonly<Record<string, unknown>> = {}) => ({epoch: EPOCH, sqlFence: FENCE, receipt: false, record: false, orphaned: false, ...over});
const SETTLED_BY_CORE = settled({receipt: true});
/** What each operation answers: the fence and whether the request is prepared. */
const UNSETTLED = {epoch: EPOCH, sqlFence: FENCE, receipt: false}, FOUND = {...UNSETTLED, receipt: true};
/** A preparation answers whether it prepared the request or found it prepared already. */
const SETTLED = {...FOUND, replayed: false}, REPLAYED = {...FOUND, replayed: true};
const saved = (sources: readonly JsonValue[] = [], images: readonly JsonValue[] = []): JsonValue => ({turnId: TURN, contextSnapshotId: CONTEXT, sources, images});
const paperSource = (snapshot: SnapshotDigestInput = SNAPSHOT): JsonValue => ({kind: 'paper', resourceId: ITEM, sourceId: sourceId('text', '#/texts/0'),
  anchor: {paperId: ITEM, snapshotId: of(snapshot).snapshotId, attachmentId: ATTACHMENT, parseRunId: PARSE, kind: 'text', rawRef: '#/texts/0', pageIndex: 0}});
const image = (source: string, ordinal = 0): JsonValue => ({sourceId: source, contentSha256: IMAGE, mediaType: 'image/png', byteSize: '500', ordinal});
/** The identity of a snapshot as the request states it. */
const of = (snapshot: SnapshotDigestInput): {hash: string; snapshotId: string} => {const hash = digestSnapshot(snapshot); return {hash, snapshotId: `paper-context-${hash}`};};
const scopeRow = (snapshot: SnapshotDigestInput = SNAPSHOT, turnId = TURN, hash?: string): readonly (readonly DataValue[])[] =>
  [[text(turnId), text(ITEM), text(of(snapshot).snapshotId), text(hash ?? of(snapshot).hash)]];
const traceRow = (status: string, expired = false, paperId: string | null = ITEM, query = QUERY): readonly (readonly DataValue[])[] =>
  [[paperId === null ? nil() : text(paperId), text(sha256(query.trim())), text(status), text('trace context'), text(sha256('trace context')), integer(expired ? 1n : 0n)]];

/** A backend turn over the statements and the participant, each answered as told. */
function turn(payload: JsonValue, answers: Answers = {}) {
  const calls: Call[] = [];
  const snapshot = answers.snapshot ?? SNAPSHOT, rows = rowsOf(snapshot, answers.hash ?? digestSnapshot(snapshot));
  const context: OperationContext = {
    operation: 'prepare_reading_submission', access: 'write', payload,
    async read(statement, args = []) {
      calls.push({kind: 'read', target: statement, args});
      if (statement === answers.failing) throw new BackendFailure('plugin_data_statement_failed', 'cannot read');
      const key = args[0]?.kind === 'text' ? args[0].value : '';
      switch (statement) {
        case 'reading-scope-item': return answers.item ?? [[nil()]];
        case 'reading-preparation-scope': return answers.scopes ?? [];
        case 'paper-context-preview-header': return answers.header ?? rows.header;
        case 'paper-context-preview-items-budget': return [rows.budget.items];
        case 'paper-context-preview-attachments-budget': return [rows.budget.attachments];
        case 'paper-context-snapshot-load-header': return [rows.loadHeader];
        case 'paper-context-snapshot-load-attachments': return rows.attachments;
        case 'paper-context-snapshot-load-items': return answers.rawItems ?? rows.items;
        case 'reading-image-object': return answers.objects?.[key] ?? [];
        case 'trace-read': return answers.traces?.[key] ?? [];
      }
      throw new Error(`unexpected statement ${statement}`);
    },
    async write(statement, args = []) {calls.push({kind: 'write', target: statement, args}); return answers.changed ?? 1n;},
    async notifyDelete() {throw new Error('a preparation deletes nothing');},
    async callParticipant(participant, action, args) {
      calls.push({kind: 'participant', target: `${participant}.${action}`, args: [args]});
      if (action === 'insertSubmission') return {turnId: TURN, contextSnapshotId: CONTEXT};
      if (action === 'recordReceipt') return {epoch: EPOCH, sqlFence: FENCE};
      const answer = action === 'readConversation' ? answers.conversation : action === 'lookupPreparation' ? answers.lookup : answers.submission;
      if (answer === undefined) return action === 'readConversation' ? {archived: false, bindings: [{kind: 'paper', resourceId: ITEM}]} : action === 'lookupPreparation' ? settled() : saved([paperSource()]);
      return typeof answer === 'function' ? answer() : answer;
      throw new Error(`unexpected participant action ${action}`);
    },
  };
  return {context, calls};
}
/** What Core states for a request over a snapshot, with its retrieval selection when it names one: the binding and the scope are this package's to read, and Core carries both unread. */
function stated(snapshot: SnapshotDigestInput = SNAPSHOT, retrieval: {traceId: string; query: string} | null = null, over: Readonly<Record<string, unknown>> = {}): JsonValue {
  const hash = digestSnapshot(snapshot);
  return {
    conversationId: CONVERSATION, requestId: REQUEST, receipt: {kind: FAMILY, version: 1, fingerprint: 'a'.repeat(64)}, expectedEpoch: null,
    request: {conversationId: CONVERSATION, requestId: REQUEST, binding: {kind: 'paper', resourceId: ITEM}, scope: {snapshotId: `paper-context-${hash}`, contextHash: hash, retrieval}, text: 'Explain',
      userInput: USER_INPUT, model: null, sessionConfig: null, turnConfig: null},
    host: {remoteCompactionV2: null, userInput: USER_INPUT, skillInstructions: [], text: 'Explain', model: {providerId: 'sample', modelId: 'synthetic', revision: null},
      reasoningEffort: null, serviceTier: null, context: [], instructions: [], instructionConfigs: [], skills: []},
    ...over,
  } as JsonValue;
}
async function refusal(operation: Promise<unknown>): Promise<BackendFailure> {
  try {await operation;} catch (cause) {assert.ok(cause instanceof BackendFailure, String(cause)); return cause;}
  assert.fail('expected a refusal');
}
/** The refusal of a step, as Core reads it: its class and the fields it reports. */
async function failure(operation: Promise<unknown>, code: string, phase: string, safeCause: string, fence = true): Promise<void> {
  const cause = await refusal(operation);
  assert.equal(cause.code, code, cause.message);
  assert.deepEqual(cause.details, {phase, safeCause, epoch: fence ? EPOCH : null, sqlFence: fence ? FENCE : null, sqliteCode: null, sqliteExtendedCode: null});
}
const handlers = () => createLiteratureSubmissionHandlers();
const prepare = (answers: Answers = {}, payload: JsonValue = stated(answers.snapshot ?? SNAPSHOT)) => handlers().prepare_reading_submission!(turn(payload, answers).context);
const lookup = (answers: Answers = {}, payload: JsonValue = stated(answers.snapshot ?? SNAPSHOT)) => handlers().lookup_reading_submission!(turn(payload, answers).context);
const RUN = (calls: readonly Call[]): string[] => calls.map(call => `${call.kind} ${call.target}`);
const PARTICIPANTS = (...targets: string[]): string[] => targets.map(target => `participant core.agent-sessions.${target}`);
const READS = (...targets: string[]): string[] => targets.map(target => `read ${target}`);
const SCOPE = [...PARTICIPANTS('readConversation'), ...READS('reading-scope-item')];
const SNAPSHOT_READS = READS('paper-context-preview-header', 'paper-context-preview-items-budget', 'paper-context-preview-attachments-budget', 'paper-context-snapshot-load-header',
  'paper-context-snapshot-load-attachments', 'paper-context-snapshot-load-items');
const PICTURE_SNAPSHOT = snapshotOf(item(), picture);
const WITH_PICTURE = {snapshot: PICTURE_SNAPSHOT, objects: {[IMAGE]: [[text('image/png'), integer(500n)]]}};
const IMAGE_OBJECT = WITH_PICTURE.objects;

test('nothing settled: the lookup answers so and settles nothing; a preparation requires the scope, asks Core, and prepares', async () => {
  const first = turn(stated()), second = turn(stated());
  assert.deepEqual(await handlers().lookup_reading_submission!(first.context), UNSETTLED);
  assert.deepEqual(await handlers().prepare_reading_submission!(second.context), SETTLED);
  // The lookup asks Core first; a preparation requires the scope before it asks.
  assert.deepEqual(RUN(first.calls), PARTICIPANTS('lookupPreparation'));
  assert.deepEqual(RUN(second.calls), [...SCOPE, ...PARTICIPANTS('lookupPreparation'), ...READS('reading-preparation-scope'), ...SNAPSHOT_READS,
    ...PARTICIPANTS('insertSubmission'), 'write reading-preparation-scope-insert', ...PARTICIPANTS('recordReceipt')]);
  assert.deepEqual(first.calls[0]!.args, [{operationId: REQUEST, family: FAMILY, version: 1, fingerprint: 'a'.repeat(64), conversationId: CONVERSATION, requestId: REQUEST,
    expectedEpoch: null, text: 'Explain', userInput: USER_INPUT, phase: 'paper-prepare-status', records: false}]);
  // A preparation asks what Core's records hold; a status does not.
  assert.equal((second.calls.find(call => call.target === 'core.agent-sessions.lookupPreparation')!.args[0] as {records: boolean}).records, true);
  assert.equal((second.calls.find(call => call.target === 'core.agent-sessions.lookupPreparation')!.args[0] as {phase: string}).phase, 'paper-prepare-replay');
});

test('a preparation reads the snapshot, hands Core the sources and the images, writes its scope row, and Core records the receipt', async () => {
  const {context, calls} = turn(stated(PICTURE_SNAPSHOT, {traceId: 'trace-1', query: QUERY}), {...WITH_PICTURE, traces: {'trace-1': traceRow('previewed')}});
  assert.deepEqual(await handlers().prepare_reading_submission!(context), SETTLED);
  assert.deepEqual(RUN(calls), [
    ...SCOPE, ...PARTICIPANTS('lookupPreparation'), ...READS('reading-preparation-scope'), ...SNAPSHOT_READS,
    // The retrieval trace is read and marked, then the images of the snapshot.
    ...READS('trace-read'), 'write trace-mark-sent', ...READS('reading-image-object'),
    ...PARTICIPANTS('insertSubmission'), 'write reading-preparation-scope-insert', ...PARTICIPANTS('recordReceipt'),
  ]);
  const inserted = calls.find(call => call.target === 'core.agent-sessions.insertSubmission')!.args[0] as {host: JsonValue; context: JsonValue[]; images: JsonValue[]; identity: JsonValue};
  assert.deepEqual(inserted.host, (context.payload as {host: JsonValue}).host, 'the host part is the one Core froze');
  assert.deepEqual(inserted.identity, {scope: 'reading', resourceId: ITEM, revision: of(PICTURE_SNAPSHOT).hash});
  assert.deepEqual(inserted.context, [
    {sourceId: TEXT_SOURCE_ID, kind: 'paper', resourceId: ITEM, revision: of(PICTURE_SNAPSHOT).hash, text: '原证据 Ω 🧪',
      anchor: anchorOf(item(), PICTURE_SNAPSHOT)},
    {sourceId: 'retrieval:trace-1', kind: 'retrieval', resourceId: ITEM, revision: 'trace:trace-1', text: 'trace context',
      anchor: bytes(encodeJsonValue({paperId: ITEM, snapshotId: of(PICTURE_SNAPSHOT).snapshotId, traceId: 'trace-1', query: QUERY}))},
  ]);
  assert.deepEqual(inserted.images, [{sourceId: PICTURE_SOURCE_ID, contentSha256: IMAGE}]);
  assert.deepEqual(calls.find(call => call.target === 'reading-preparation-scope-insert')!.args,
    [text(CONVERSATION), text(REQUEST), text(TURN), text(ITEM), text(of(PICTURE_SNAPSHOT).snapshotId), text(of(PICTURE_SNAPSHOT).hash)]);
  assert.deepEqual(calls.at(-1)!.args, [{operationId: REQUEST, family: FAMILY, version: 1, fingerprint: 'a'.repeat(64), phase: 'paper-prepare'}]);
  assert.deepEqual(calls.find(call => call.target === 'trace-read')!.args, [text('trace-1')]);
});

test('a submission Core settled is found by either operation, verified against the request, and not prepared again', async () => {
  const answers = {lookup: SETTLED_BY_CORE, scopes: scopeRow()};
  assert.deepEqual(await lookup(answers), FOUND);
  const status = turn(stated(), answers);
  await handlers().lookup_reading_submission!(status.context);
  assert.deepEqual(RUN(status.calls), [...PARTICIPANTS('lookupPreparation'), ...SCOPE, ...PARTICIPANTS('readSubmission'), ...READS('reading-preparation-scope'), ...SNAPSHOT_READS]);
  const {context, calls} = turn(stated(), answers);
  assert.deepEqual(await handlers().prepare_reading_submission!(context), REPLAYED);
  assert.deepEqual(RUN(calls), [...SCOPE, ...PARTICIPANTS('lookupPreparation'), ...SCOPE, ...PARTICIPANTS('readSubmission'), ...READS('reading-preparation-scope'), ...SNAPSHOT_READS]);
});

test('a settled record that is not what the request prepared is corrupt: its scope row, its sources or its images differ', async () => {
  const foreign = {...paperSource() as object, anchor: {...(paperSource() as {anchor: object}).anchor, snapshotId: OTHER}} as JsonValue;
  const cases: readonly [Answers, string][] = [
    [{scopes: []}, 'paper_prepare_result_invalid'],
    [{scopes: scopeRow(SNAPSHOT, TURN, 'f'.repeat(64))}, 'paper_prepare_result_invalid'],
    [{scopes: scopeRow(SNAPSHOT, OTHER)}, 'paper_prepare_result_invalid'],
    [{submission: saved([foreign])}, 'paper_prepare_result_invalid'],
    [{submission: saved([])}, 'paper_prepare_result_invalid'],
    [{submission: null}, 'paper_prepare_record_missing'],
    [{submission: saved([paperSource()], [image(PICTURE_SOURCE_ID)])}, 'paper_prepare_result_invalid'],
  ];
  for (const [answers, cause] of cases) {
    const settledAnswers = {...answers, lookup: SETTLED_BY_CORE, scopes: answers.scopes ?? scopeRow()};
    await failure(prepare(settledAnswers), 'corrupt', 'paper-prepare', cause);
    await failure(lookup(settledAnswers), 'corrupt', 'paper-prepare', cause);
  }
  // An image manifest that is not the snapshot's: none where the snapshot has a picture, or one out of order.
  const pictureAnswers = {...WITH_PICTURE, lookup: SETTLED_BY_CORE, scopes: scopeRow(PICTURE_SNAPSHOT)};
  await failure(prepare({...pictureAnswers, submission: saved([paperSource()])}), 'corrupt', 'paper-prepare', 'paper_prepare_result_invalid');
  await failure(prepare({...pictureAnswers, submission: saved([paperSource()], [image(PICTURE_SOURCE_ID, 1)])}), 'corrupt', 'paper-prepare', 'paper_prepare_result_invalid');
  assert.deepEqual(await lookup({...pictureAnswers, submission: saved([paperSource(PICTURE_SNAPSHOT)], [image(PICTURE_SOURCE_ID)])}), FOUND);
  // A scope row that is not one is a failure to read.
  await failure(prepare({lookup: SETTLED_BY_CORE, scopes: [[text(TURN), text(ITEM), text(SNAPSHOT_ID), nil()]]}), 'unavailable', 'paper-prepare-scope', 'sql_registration_failed');
});

test('records left without a receipt are neither prepared nor built over; a status only reports that nothing is settled', async () => {
  await failure(prepare({scopes: scopeRow()}), 'corrupt', 'paper-prepare', 'paper_prepare_orphaned_data');
  await failure(prepare({lookup: settled({orphaned: true})}), 'corrupt', 'paper-prepare', 'paper_prepare_orphaned_data');
  await failure(prepare({lookup: settled({record: true})}), 'conflict', 'paper-prepare', 'legacy_paper_preparation_without_receipt');
  assert.deepEqual(await lookup({scopes: scopeRow(), lookup: settled({record: true, orphaned: true})}), UNSETTLED);
});

test('the scope comes first: a conversation not bound to the item, or an item in the trash, is unbound before Core is asked about the request', async () => {
  for (const [answers, asked] of [
    [{conversation: {archived: true, bindings: [{kind: 'paper', resourceId: ITEM}]} as JsonValue}, 1],
    [{conversation: {archived: false, bindings: [{kind: 'paper', resourceId: OTHER}]} as JsonValue}, 1],
    [{conversation: () => Promise.reject(new BackendFailure('not_found', 'gone'))}, 1],
    [{conversation: () => Promise.reject(new BackendFailure('plugin_participant_scope_denied', 'not yours'))}, 1],
    [{item: [[text('2026-12-05T00:00:00.000Z')]]}, 2],
    [{item: []}, 2],
  ] as const) {
    const {context, calls} = turn(stated(), answers);
    assert.equal((await refusal(handlers().prepare_reading_submission!(context))).code, 'unbound');
    assert.equal(calls.length, asked, 'nothing else is read once the scope is refused');
  }
  // A statement of the scope that cannot be read is a failure to read, and a settled record is verified against the scope too.
  await failure(prepare({failing: 'reading-scope-item'}), 'unavailable', 'paper-prepare', 'paper_preparation_unavailable', false);
  assert.equal((await refusal(lookup({lookup: SETTLED_BY_CORE, item: []}))).code, 'unbound');
});

test('what Core reports about its records is the answer: its classes and diagnostics, an unknown conversation as unbound, anything else as unavailable', async () => {
  // What Core's participant reported reaches Core again as it was.
  const declared = {code: 'DATA_SQL_CORRUPT', operationId: REQUEST, epoch: EPOCH, sqlFence: FENCE, phase: 'paper-prepare-replay', safeCause: 'sql_pair_or_fence_mismatch', sqliteCode: null, sqliteExtendedCode: null};
  for (const [code, details] of [
    ['corrupt', declared],
    ['conflict', {...declared, code: 'DATA_SQL_OPERATION_CONFLICT', phase: 'paper-prepare-replay-epoch', safeCause: 'data_epoch_changed'}],
    ['invalid', {...declared, code: 'DATA_SQL_INVALID', phase: 'paper-prepare-replay', safeCause: 'submission_context_invalid'}],
  ] as const) {
    const cause = await refusal(prepare({lookup: () => Promise.reject(new BackendFailure(code, 'refused', details))}));
    assert.equal(cause.code, code); assert.deepEqual(cause.details, details);
  }
  await failure(prepare({lookup: () => Promise.reject(new BackendFailure('storage_error', 'unreadable'))}), 'unavailable', 'paper-prepare-replay', 'paper_preparation_unavailable', false);
  await failure(prepare({lookup: () => Promise.reject(new BackendFailure('data_unmanaged', 'no log'))}), 'unavailable', 'paper-prepare-replay', 'paper_preparation_unavailable', false);
  assert.equal((await refusal(prepare({lookup: () => Promise.reject(new BackendFailure('invalid_input', 'shape'))}))).code, 'invalid_input');
});

test('the snapshot is verified as the host verified it: its item, its hash, its budget and its rows', async () => {
  // Rows that do not yield the hash the header states.
  await failure(prepare({snapshot: snapshotOf(item({text: 'changed'})), hash: HASH}, stated()), 'corrupt', 'paper-prepare', 'paper_prepare_snapshot_invalid');
  await failure(prepare({rawItems: rowsOf(SNAPSHOT, HASH).items.map(row => row.slice(0, 13))}), 'corrupt', 'paper-prepare', 'paper_prepare_snapshot_invalid');
  await failure(prepare({rawItems: rowsOf(SNAPSHOT, HASH).items.map(row => row.map((value, index) => index === 8 ? text('not json') : value))}), 'corrupt', 'paper-prepare', 'paper_prepare_snapshot_invalid');
  // The header: another item's snapshot, another hash, or another schema.
  await failure(prepare({header: [[text(OTHER), text(HASH), integer(1n)]]}), 'conflict', 'paper-prepare', 'paper_preparation_conflict');
  await failure(prepare({header: [[text(ITEM), text('f'.repeat(64)), integer(1n)]]}), 'conflict', 'paper-prepare', 'paper_preparation_conflict');
  await failure(prepare({header: [[text(ITEM), text(HASH), integer(2n)]]}), 'corrupt', 'paper-prepare', 'paper_prepare_snapshot_invalid');
  // No header row at all, or one of another shape: the snapshot cannot be read.
  await failure(prepare({header: []}), 'unavailable', 'paper-prepare', 'paper_preparation_unavailable');
  await failure(prepare({header: [[text(ITEM), text(HASH)]]}), 'unavailable', 'paper-prepare', 'paper_preparation_unavailable');
  // A statement that cannot be read is a failure to read.
  // The snapshot's own reads, and the package's read of its scope row, each with the cause the host reported.
  for (const statement of SNAPSHOT_READS.map(call => call.slice('read '.length))) {
    await failure(prepare({failing: statement}), 'unavailable', 'paper-prepare-read', 'paper_preparation_unavailable');
  }
  await failure(prepare({failing: 'reading-preparation-scope'}), 'unavailable', 'paper-prepare-read', 'sql_registration_failed');
  // Regions, a charspan and a table are the item's text as the host reads them.
  const rich = snapshotOf(
    item({id: 'P1-T1', regions: [{pageIndex: 0, rect: {x: 0.1, y: 0.1, width: 0.5, height: 0.5}}], charspan: [3, 9], sourceTextHash: sha256('source')}),
    item({id: 'P1-TABLE1', rawRef: '#/tables/0', kind: 'table', pageIndex: null, text: null, tableJson: {some: {rows: 1n}}}));
  const {context, calls} = turn(stated(rich), {snapshot: rich});
  assert.deepEqual(await handlers().prepare_reading_submission!(context), SETTLED);
  const inserted = calls.find(call => call.target === 'core.agent-sessions.insertSubmission')!.args[0] as {context: {sourceId: string; anchor: string; text: string}[]};
  assert.deepEqual(inserted.context.map(source => source.sourceId), [sourceId('text', '#/texts/0'), sourceId('table', '#/tables/0')]);
  assert.equal(inserted.context[1]!.text, '{"rows":1}');
  assert.equal(inserted.context[1]!.anchor, bytes(encodeCanonicalJsonValue({paperId: ITEM, snapshotId: `paper-context-${digestSnapshot(rich)}`, attachmentId: ATTACHMENT, parseRunId: PARSE,
    kind: 'table', rawRef: '#/tables/0', pageIndex: null})));
});

test('images are objects of the content store; a picture without its object cannot be submitted, and references Core would not freeze make the snapshot invalid', async () => {
  assert.deepEqual(await prepare(WITH_PICTURE), SETTLED);
  await failure(prepare({...WITH_PICTURE, objects: {}}), 'unavailable', 'paper-prepare', 'paper_preparation_unavailable');
  await failure(prepare({...WITH_PICTURE, objects: {[IMAGE]: [[text('image/jpeg'), integer(500n)]]}}), 'corrupt', 'paper-prepare', 'paper_prepare_snapshot_invalid');
  await failure(prepare({...WITH_PICTURE, objects: {[IMAGE]: [[text('image/png'), integer(0n)]]}}), 'corrupt', 'paper-prepare', 'paper_prepare_snapshot_invalid');
  await failure(prepare({...WITH_PICTURE, failing: 'reading-image-object'}), 'unavailable', 'paper-prepare', 'paper_preparation_unavailable');
  // Two pictures of one object are one image twice.
  const twice = snapshotOf(item(), picture, item({id: 'P1-F2', rawRef: '#/pictures/1', kind: 'picture', text: null, imageContentSha256: IMAGE}));
  await failure(prepare({snapshot: twice, objects: IMAGE_OBJECT}), 'corrupt', 'paper-prepare', 'paper_prepare_snapshot_invalid');
  // A snapshot with nothing to submit: no text, and a picture without its image.
  const nothing = snapshotOf(item({text: null}), item({id: 'P1-F2', rawRef: '#/pictures/1', kind: 'picture', text: null, imageContentSha256: null}));
  await failure(prepare({snapshot: nothing}), 'unavailable', 'paper-prepare', 'paper_preparation_unavailable');
  const empty = snapshotOf(item({text: null}));
  await failure(prepare({snapshot: empty}), 'invalid', 'paper-prepare', 'paper_preparation_invalid_input');
});

test('a retrieval trace is consumed only when it is this item\'s unused preview for the query; anything else is a conflict', async () => {
  const ask = (traces: NonNullable<Answers['traces']>, extra: Answers = {}) => turn(stated(SNAPSHOT, {traceId: 'trace-1', query: QUERY}), {traces, ...extra});
  assert.deepEqual(await handlers().prepare_reading_submission!(ask({'trace-1': traceRow('previewed')}).context), SETTLED);
  for (const traces of [{'trace-1': traceRow('sent')}, {'trace-1': traceRow('expired')}, {'trace-1': traceRow('previewed', false, OTHER)}, {'trace-1': traceRow('previewed', false, null)},
    {'trace-1': traceRow('previewed', false, ITEM, 'another query')}, {}]) {
    const {context, calls} = ask(traces);
    await failure(handlers().prepare_reading_submission!(context), 'conflict', 'paper-prepare', 'paper_preparation_conflict');
    assert.equal(calls.some(call => call.kind === 'write'), false, 'nothing is marked');
  }
  // A row of another shape, or a trace that cannot be read.
  const unreadable = turn(stated(SNAPSHOT, {traceId: 'trace-1', query: QUERY}), {traces: {'trace-1': [[text(ITEM), text('sha'), text('previewed')]]}});
  await failure(handlers().prepare_reading_submission!(unreadable.context), 'conflict', 'paper-prepare', 'paper_preparation_conflict');
  await failure(prepare({failing: 'trace-read'}, stated(SNAPSHOT, {traceId: 'trace-1', query: QUERY})), 'conflict', 'paper-prepare', 'paper_preparation_conflict');
  // A preview whose time has passed is expired by the preparation, then refused.
  const expired = ask({'trace-1': traceRow('previewed', true)});
  await failure(handlers().prepare_reading_submission!(expired.context), 'conflict', 'paper-prepare', 'paper_preparation_conflict');
  assert.deepEqual(expired.calls.filter(call => call.kind === 'write').map(call => call.target), ['trace-expire']);
  // A mark that changed nothing means the trace was consumed meanwhile.
  await failure(handlers().prepare_reading_submission!(ask({'trace-1': traceRow('previewed')}, {changed: 0n}).context), 'conflict', 'paper-prepare', 'paper_preparation_conflict');
  // A selection the host would not have stated.
  await failure(prepare({}, stated(SNAPSHOT, {traceId: '', query: QUERY})), 'conflict', 'paper-prepare', 'paper_preparation_conflict');
});

test('the request has to be well formed, and a preparation needs the host part of the record', async () => {
  const base = stated() as {request: Record<string, unknown>};
  for (const payload of [null, {}, stated(SNAPSHOT, null, {receipt: {kind: FAMILY, version: 1, fingerprint: 'short'}}), stated(SNAPSHOT, null, {receipt: {kind: FAMILY, version: 0, fingerprint: 'a'.repeat(64)}}),
    stated(SNAPSHOT, null, {expectedEpoch: 7}), stated(SNAPSHOT, null, {request: {paperId: ITEM}}), stated(SNAPSHOT, null, {request: {...base.request, requestId: OTHER}}),
    stated(SNAPSHOT, null, {request: {...base.request, userInput: 'none'}})]) {
    assert.equal((await refusal(prepare({}, payload))).code, 'invalid_input', JSON.stringify(payload));
    assert.equal((await refusal(lookup({}, payload))).code, 'invalid_input', JSON.stringify(payload));
  }
  assert.equal((await refusal(prepare({}, stated(SNAPSHOT, null, {host: undefined})))).code, 'invalid_input');
  // The lookup needs no host part.
  assert.deepEqual(await lookup({}, stated(SNAPSHOT, null, {host: undefined})), UNSETTLED);
});
