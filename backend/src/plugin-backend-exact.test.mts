import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {DataValue, ExactJsonValue, OperationContext} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {createExactLiteratureBackendHandlers} from './plugin-backend-exact.mts';
import {createLiteratureBackendHandlers} from './plugin-backend-operations.mts';

const handlers = createExactLiteratureBackendHandlers(createLiteratureBackendHandlers());
const text = (value: string): DataValue => ({kind: 'text', value});
const integer = (value: bigint): DataValue => ({kind: 'integer', value});
const nil: DataValue = {kind: 'null', value: null};
function context(operation: string, payload: ExactJsonValue, rows: readonly (readonly DataValue[])[], affected = 1n) {
  const writes: {statement: string; args: readonly DataValue[]}[] = [];
  const port: OperationContext<ExactJsonValue> = {operation, payload, access: operation.startsWith('save_') ? 'write' : 'read',
    async read() {return rows;}, async write(statement, args = []) {writes.push({statement, args}); return affected;},
    async notifyDelete() {return 0n;}, async callParticipant() {return null;}};
  return {port, writes};
}

test('exact query reads preserve integer, negative zero, Unicode and SQL NULL', async () => {
  const read = (cache: DataValue) => context('read_runtime_nal_query_collections_exact', {}, [[integer(2n), text('[]'), cache, integer(1n)]]).port;
  assert.deepEqual(await handlers.read_runtime_nal_query_collections_exact!(read(nil)), {revision: 2n, definitions: [], cache: null, legacyImported: true});
  assert.deepEqual(await handlers.read_runtime_nal_query_collections_exact!(read(text('{"a":[9007199254740993,-0.0,"文献"]}'))),
    {revision: 2n, definitions: [], cache: {a: [9007199254740993n, -0, '文献']}, legacyImported: true});
});

test('exact query save sends exact cache bytes and preserves CAS conflict details', async () => {
  const payload = {value: {definitions: [], cache: {a: 9007199254740993n, b: -0}, legacyImported: true}, expectedRevision: 2n};
  const rows = [[integer(3n), text('[]'), text('{"a":9007199254740993,"b":-0.0}'), integer(1n)]];
  const success = context('save_runtime_nal_query_collections_exact', payload, rows);
  assert.deepEqual(await handlers.save_runtime_nal_query_collections_exact!(success.port),
    {revision: 3n, definitions: [], cache: {a: 9007199254740993n, b: -0}, legacyImported: true});
  assert.deepEqual(success.writes[0]?.args[1], text('{"a":9007199254740993,"b":-0.0}'));
  const stale = context('save_runtime_nal_query_collections_exact', payload, rows, 0n);
  await assert.rejects(() => handlers.save_runtime_nal_query_collections_exact!(stale.port),
    (error: unknown) => (error as {details?: {queryErrorKind?: string}}).details?.queryErrorKind === 'nal_query_cas_conflict');
});

test('legacy reading-state handler still receives ordinary page and zoom numbers', async () => {
  const request = context('save_runtime_reading_state', {itemId: 'i', attachmentId: 'a', pageIndex: 3n, zoom: 1.5, viewStateJson: null}, []);
  await handlers.save_runtime_reading_state!(request.port);
  assert.deepEqual(request.writes[0]?.args, [text('i'), text('a'), integer(3n), {kind: 'real', value: 1.5}, nil]);
});

test('ordinary v2 handler preserves former v1 JSON number and error-detail semantics', async () => {
  const {BackendFailure} = await import('@research-assistant/workbench-backend-sdk/plugin-backend');
  const {decodeJsonValue, encodeJsonValue} = await import('@research-assistant/workbench-backend-sdk/json-wire');
  const legacy = createExactLiteratureBackendHandlers({
    result: async () => ({large: 9007199254740992, negativeZero: -0, normal: 3}),
    failure: async () => {throw new BackendFailure('example', 'example', {large: 9007199254740992, negativeZero: -0});},
    invalid: async () => ({nested: Number.POSITIVE_INFINITY}),
    bigint: async () => ({nested: 1n} as never),
  });
  const port = context('result', {}, []).port;
  await assert.rejects(() => legacy.invalid!(port), {name: 'PluginBackendProtocolError', message: 'plugin_backend_value_unsafe'});
  await assert.rejects(() => legacy.bigint!(port), {name: 'PluginBackendProtocolError', message: 'plugin_backend_value_unsafe'});
  const result = await legacy.result!(port);
  assert.deepEqual(decodeJsonValue(encodeJsonValue(result)), {large: 9007199254740992, negativeZero: 0, normal: 3});
  await assert.rejects(() => legacy.failure!(port), (error: unknown) => {
    const details = (error as {details: ExactJsonValue}).details;
    assert.deepEqual(decodeJsonValue(encodeJsonValue(details)), {large: 9007199254740992, negativeZero: 0});
    return true;
  });
});

test('exact query preserves full signed SQLite revision without a number conversion', async () => {
  for (const revision of [-1n, 9007199254740993n, 9223372036854775807n]) {
    const read = context('read_runtime_nal_query_collections_exact', {}, [[integer(revision), text('[]'), nil, integer(0n)]]);
    assert.deepEqual(await handlers.read_runtime_nal_query_collections_exact!(read.port),
      {revision, definitions: [], cache: null, legacyImported: false});
  }
  for (const revision of [-1n, 9007199254740993n]) {
    const save = context('save_runtime_nal_query_collections_exact', {value: {definitions: [], cache: null, legacyImported: true}, expectedRevision: revision},
      [[integer(revision + 1n), text('[]'), nil, integer(1n)]]);
    const result = await handlers.save_runtime_nal_query_collections_exact!(save.port);
    assert.deepEqual(save.writes[0]?.args[3], integer(revision));
    assert.deepEqual(result, {revision: revision + 1n, definitions: [], cache: null, legacyImported: true});
  }
});
