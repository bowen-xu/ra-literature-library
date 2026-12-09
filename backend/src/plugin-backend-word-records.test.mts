import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {BackendFailure, type ExactJsonValue, type OperationContext, type PluginFileResultContext} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {decodeJsonValue, encodeCanonicalJsonValue, encodeJsonValue, isJsonObject} from '@research-assistant/workbench-backend-sdk/json-wire';
import {createExactLiteratureBackendHandlers} from './plugin-backend-exact.mts';
import {WORD_LIST_FILE_RESULT, WORD_LIST_OPERATION, WORD_LIST_STATEMENT} from './plugin-backend-word-records.mts';
import {LITERATURE_PLUGIN_DATA} from './plugin-data-declaration.mts';

const hash = 'a'.repeat(64);
function record(id = 'one'): ExactJsonValue {
  return {id, attachmentId: 'pdf', contentSha256: hash,
    context: {word: 'work', before: 'In this ', after: ', we study vision.'},
    explanation: {translation: '研究', explanation: '这里指研究。', providerId: 'synthetic', modelId: 'fixture'},
    segments: [{pageIndex: 0n, text: 'work', prefix: '', suffix: '', rects: [{x: 0, y: 0.2, width: 0.3, height: 0.1}]}]};
}
function spool(rows: readonly {kind: number; bytes?: Uint8Array}[]): Buffer {
  return Buffer.concat(rows.flatMap(row => {
    const body = row.bytes ?? Buffer.alloc(0), header = Buffer.alloc(9);
    header.writeUInt8(row.kind); header.writeBigUInt64BE(BigInt(body.length), 1); return [header, body];
  }));
}
function fixture(input: Buffer, payload: ExactJsonValue = {attachmentId: 'pdf', contentSha256: hash}, chunkSize = 137, openFailure?: unknown) {
  const calls: string[] = [], output: Uint8Array[] = []; let offset = 0;
  const file: PluginFileResultContext = {
    async open(statement, args = []) {calls.push('open'); assert.equal(statement, WORD_LIST_STATEMENT.id);
      assert.deepEqual(args, [{kind: 'text', value: isJsonObject(payload) ? payload.attachmentId : undefined},
        {kind: 'text', value: isJsonObject(payload) ? payload.contentSha256 : undefined}]);
      if (openFailure !== undefined) throw openFailure;},
    async read() {
      if (offset === input.length) {calls.push('eof'); return null;}
      const end = Math.min(input.length, offset + chunkSize), part = input.subarray(offset, end); offset = end; calls.push('read'); return part;
    },
    async write(bytes) {assert.ok(calls.includes('eof')); assert.ok(bytes.length > 0 && bytes.length <= 65_536); calls.push('write'); output.push(Uint8Array.from(bytes));},
  };
  const forbidden = async (): Promise<never> => {calls.push('ordinary'); assert.fail('file list must not call ordinary SQL or participants');};
  const context: OperationContext<ExactJsonValue> = {operation: WORD_LIST_OPERATION.name, access: 'read', payload, fileResult: file,
    read: forbidden, write: forbidden, notifyDelete: forbidden, callParticipant: forbidden};
  const handler = createExactLiteratureBackendHandlers({})[WORD_LIST_OPERATION.name]; assert.ok(handler);
  return {calls, output, run: () => handler(context), value: () => decodeJsonValue(Buffer.concat(output))};
}
function refusal(code: string, message: string) {
  return (cause: unknown): boolean => cause instanceof BackendFailure && cause.code === code && cause.message === message;
}

test('production data declaration enables the fixed word-list SQL statement, operation, and fileResult', () => {
  assert.equal(readFileSync(new URL('../data/word-explanations-list.v1.sql', import.meta.url), 'utf8'),
    'select payload_json from word_explanations where attachment_id=?1 and content_sha256=?2 order by updated_at,id');
  assert.deepEqual(WORD_LIST_FILE_RESULT, {name: 'dictionary_word_records', capability: 'dictionary.word-explanations',
    operation: 'list_runtime_word_explanations_exact', statement: 'word-explanations-list'});
  assert.ok(LITERATURE_PLUGIN_DATA.statements.some(statement => statement.id === WORD_LIST_STATEMENT.id));
  assert.ok(LITERATURE_PLUGIN_DATA.operations.some(operation => operation.name === WORD_LIST_OPERATION.name));
  assert.deepEqual(LITERATURE_PLUGIN_DATA.fileResults, [WORD_LIST_FILE_RESULT]);
});

test('word list performs the original byte precheck before opening and retains accepted empty/non-hex inputs', async () => {
  for (const payload of [{attachmentId: '汉'.repeat(43), contentSha256: hash}, {attachmentId: 'pdf', contentSha256: 'a'.repeat(63)}]) {
    const f = fixture(Buffer.alloc(0), payload); await assert.rejects(f.run(), refusal('invalid_input', '附件身份无效。'));
    assert.deepEqual(f.calls, []);
  }
  const accepted = fixture(Buffer.alloc(0), {attachmentId: '', contentSha256: 'é'.repeat(32)});
  assert.equal(await accepted.run(), null); assert.deepEqual(accepted.value(), []); assert.deepEqual(accepted.calls, ['open', 'eof', 'write']);
});

test('the exact registered handler preserves physical row order, unknown fields, integer identity and negative zero', async () => {
  const a = record('z'), b = record('a'); assert.ok(isJsonObject(a));
  const original = {...a, extra: {exact: 9007199254740993n, zero: -0, unicode: '\ufeff中\0😀', ['__proto__']: 'literal'}};
  const f = fixture(spool([{kind: 3, bytes: encodeJsonValue(original)}, {kind: 3, bytes: encodeJsonValue(b)}]), undefined, 1);
  assert.equal(await f.run(), null); assert.deepEqual(f.value(), [original, b]);
});

test('dynamic JSON retains the original last-key-wins parsing and canonical record size rather than raw whitespace size', async () => {
  const original = record(), bytes = Buffer.from(encodeJsonValue(original)).toString();
  const duplicate = bytes.replace('"word":"work"', '"word":null,"word":"work"');
  const raw = Buffer.concat([Buffer.alloc(16 * 1024 * 1024 + 1, 32), Buffer.from(duplicate)]);
  const f = fixture(spool([{kind: 3, bytes: raw}]), undefined, 65_536);
  assert.equal(await f.run(), null); assert.deepEqual(f.value(), [original]);
});

test('a complete list over16MiB is emitted in bounded writes after EOF without changing valid records', async () => {
  const base = record(); assert.ok(isJsonObject(base)); const item = {...base, padding: 'x'.repeat(18_000)};
  assert.ok(encodeCanonicalJsonValue(item).length < 20_000);
  const rows = Array.from({length: 1000}, (_, index) => ({...item, id: String(index)}));
  const f = fixture(spool(rows.map(value => ({kind: 3, bytes: encodeJsonValue(value)}))), undefined, 65_536);
  assert.equal(await f.run(), null); assert.ok(Buffer.concat(f.output).length > 16 * 1024 * 1024);
  assert.deepEqual(f.value(), rows);
});

test('all raw input is consumed before row decoding and any invalid row discards the whole result', async () => {
  const f = fixture(spool([{kind: 3, bytes: Buffer.from('bad-json')}, {kind: 3, bytes: encodeJsonValue(record())}]));
  await assert.rejects(f.run(), refusal('invalid_input', '已保存词义解释格式无效。'));
  assert.ok(f.calls.includes('eof')); assert.equal(f.output.length, 0);
  const validThenBad = fixture(spool([{kind: 3, bytes: encodeJsonValue(record())}, {kind: 3, bytes: Buffer.from('null')}]));
  await assert.rejects(validThenBad.run(), refusal('invalid_input', '词义解释或来源位置无效。')); assert.equal(validThenBad.output.length, 0);
});

test('non-TEXT storage classes keep the original list decode failure and do not reinterpret their values', async () => {
  for (const kind of [1, 2, 4, 5]) {
    const f = fixture(spool([{kind}])); await assert.rejects(f.run(), refusal('invalid_input', '已保存词义解释格式无效。'));
    assert.equal(f.output.length, 0);
  }
});

test('original codepoint, Unicode whitespace, geometry and canonical20k checks still apply', async () => {
  const base = record(); assert.ok(isJsonObject(base));
  const cases: ExactJsonValue[] = [{...base, padding: 'x'.repeat(20_000)}, {...base, context: {word: '\u0085', before: '', after: ''}},
    {...base, explanation: {translation: '😀'.repeat(121), explanation: '有效', providerId: 'p', modelId: 'm'}},
    {...base, segments: [{pageIndex: 0n, text: 'work', prefix: '', suffix: '', rects: [{x: 0.9, y: 0, width: 0.2, height: 0.1}]}]}];
  for (const value of cases) {
    const f = fixture(spool([{kind: 3, bytes: encodeJsonValue(value)}])); await assert.rejects(f.run(), refusal('invalid_input', '词义解释或来源位置无效。'));
    assert.equal(f.output.length, 0);
  }
});

test('corrupt framing is a transport failure rather than falsely reporting an old domain rejection', async () => {
  for (const input of [Buffer.alloc(1), spool([{kind: 0}]), spool([{kind: 4, bytes: Buffer.from('x')}])]) {
    const f = fixture(input); await assert.rejects(f.run(), refusal('plugin_file_input_invalid', '词义列表输入流无效。')); assert.equal(f.output.length, 0);
  }
});

function typeMismatchDetails(): Readonly<Record<string, ExactJsonValue>> {
  return {code: 'plugin_data_sql_failed', resourceId: WORD_LIST_STATEMENT.id, resourceVersion: 1,
    phase: 'read', packageKey: 'b'.repeat(64), safeCause: 'TypeMismatch', sqliteCode: 'TypeMismatch', sqliteExtendedCode: 20,
    diagnosticId: 'original-observation'};
}

test('only the demonstrated fixed read TypeMismatch becomes the old storage error while retaining its original diagnostic and cause', async () => {
  const details = typeMismatchDetails(), original = new BackendFailure('plugin_data_sql_failed', 'original SQL diagnostic', details);
  const f = fixture(Buffer.alloc(0), undefined, 137, original);
  await assert.rejects(f.run(), cause => {
    assert.ok(cause instanceof BackendFailure);
    assert.equal(cause.code, 'storage_error');
    assert.equal(cause.message, 'AI 运行数据保存失败，请重试；若持续失败请检查本地存储状态');
    assert.ok(isJsonObject(cause.details));
    assert.strictEqual(cause.details.wordListSqlFailure, details);
    assert.strictEqual(cause.cause, original);
    return true;
  });
  assert.deepEqual(f.calls, ['open']); assert.equal(f.output.length, 0);
});

test('other resources, identities, outcomes and lifecycle failures retain the exact original rejection without SQL or output', async () => {
  const details = typeMismatchDetails();
  const variants: readonly (readonly [string, Readonly<Record<string, ExactJsonValue>>])[] = [
    ['resource', {...details, resourceId: 'other-resource'}],
    ['version', {...details, resourceVersion: 2}],
    ['bigint-version', {...details, resourceVersion: 1n}],
    ['phase', {...details, phase: 'prepare'}],
    ['inner-code', {...details, code: 'plugin_data_storage_error'}],
    ['safe-cause', {...details, safeCause: 'Other'}],
    ['sqlite-code', {...details, sqliteCode: 'Unknown'}],
    ['sqlite-subtype', {...details, sqliteExtendedCode: 21}],
    ['bigint-sqlite-subtype', {...details, sqliteExtendedCode: 20n}],
    ['short-package-key', {...details, packageKey: 'b'.repeat(63)}],
    ['uppercase-package-key', {...details, packageKey: 'B'.repeat(64)}],
    ['missing-package-identity', {...details, packageKey: null}],
    ['unknown-outcome', {...details, outcome: 'unknown'}],
    ['committed-outcome', {...details, outcome: 'committed'}],
    ['rolled-back-outcome', {...details, outcome: 'rolledBack'}],
  ];
  const failures: (readonly [string, unknown])[] = variants.map(([label, value]) =>
    [label, new BackendFailure('plugin_data_sql_failed', 'retained original', value)]);
  for (const code of ['plugin_data_storage_error', 'plugin_backend_cancelled', 'plugin_backend_timeout', 'plugin_file_output_limit', 'plugin_file_budget_invalid'])
    failures.push([code, new BackendFailure(code, 'retained original', details)]);
  failures.push(['ordinary-error', new Error('unknown ordinary failure')],
    ['plain-lookalike', {code: 'plugin_data_sql_failed', message: 'same fields but not a BackendFailure', details}],
    ['null-details', new BackendFailure('plugin_data_sql_failed', 'missing diagnostic', null)]);
  for (const [label, original] of failures) {
    const f = fixture(Buffer.alloc(0), undefined, 137, original);
    await assert.rejects(f.run(), cause => {assert.strictEqual(cause, original, label); return true;}, label);
    assert.deepEqual(f.calls, ['open'], label); assert.equal(f.output.length, 0, label);
  }
});
