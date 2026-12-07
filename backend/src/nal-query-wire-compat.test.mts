import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ContentSerde, StoredSerde, storedRowDecode} from '@research-assistant/workbench-backend-sdk/nal-query';
import {assertNalCacheV1Safe, decodeNalContent, decodeStoredNalRow, prepareNalSavePlan} from './nal-query-backend.mts';

test('legacy JSON wire collapses SQL NULL and JSON null; the new path matches its read and clear', () => {
  const row = {revision: 0n, definitionsJson: '[]', cacheJson: 'null', legacyImported: false};
  const internal = storedRowDecode(row);
  assert.deepEqual(internal.content.cache, {some: null});
  const wire = JSON.parse(Buffer.from(StoredSerde.encode(internal)).toString());
  assert.equal(wire.cache, null);
  assert.deepEqual(decodeStoredNalRow(0n, '[]', 'null', false), wire);
  const request = {definitions: [], cache: null, legacyImported: false};
  assert.equal(ContentSerde.decode(Buffer.from(JSON.stringify(request))).cache, null);
  assert.equal(prepareNalSavePlan(decodeNalContent(request)).cacheJson, null);
});

test('legacy nested condition connectors survive the new backend codec', () => {
  const statement = {copula: 'inheritance', subject: {kind: 'variable', name: 'x'}, predicate: {kind: 'concept', id: 'c1'}};
  const content = {definitions: [{id: 'q1', name: '查询', conditions: [
    {kind: 'group', connector: 'conjunction', children: [statement, {kind: 'group', connector: 'disjunction', children: [statement]}]},
  ], outputVariables: ['x']}], cache: {version: 1, nested: [null, true]}, legacyImported: true};
  const legacy = JSON.parse(Buffer.from(ContentSerde.encode(ContentSerde.decode(Buffer.from(JSON.stringify(content))))).toString());
  const plan = prepareNalSavePlan(decodeNalContent(content));
  assert.deepEqual(decodeStoredNalRow(2n, plan.definitionsJson, plan.cacheJson, plan.legacyImported), {revision: 2, ...legacy});
});

test('v1 refuses precision-losing cache reads without changing ordinary or invalid JSON handling', () => {
  for (const cache of ['{"nested":[9007199254740992]}', '{"n":-9007199254740992}', '{"n":-0.0}', '{"n":-0}']) {
    assert.throws(() => decodeStoredNalRow(0n, '[]', cache, false), {code: 'plugin_backend_value_unsafe'});
  }
  for (const cache of ['{"nested":[9007199254740991,-9007199254740991,0,1.5]}', 'null', '{"text":"你好 😀"}']) {
    assertNalCacheV1Safe(cache);
    assert.deepEqual(decodeStoredNalRow(0n, '[]', cache, false), {revision: 0, definitions: [], cache: JSON.parse(cache), legacyImported: false});
  }
  assert.throws(() => decodeStoredNalRow(0n, '[]', '{', false), {code: 'invalid_input'});
  assert.doesNotThrow(() => assertNalCacheV1Safe('{'));
});

test('exact query read matches the legacy public wire across the signed i64 revision range', async () => {
  const {decodeJsonValue} = await import('@research-assistant/workbench-backend-sdk/json-wire');
  const {createExactLiteratureBackendHandlers} = await import('./plugin-backend-exact.mts');
  const handlers = createExactLiteratureBackendHandlers({});
  for (const revision of [0n, 9007199254740993n, 9223372036854775807n, -1n]) {
    const row = {revision, definitionsJson: '[]', cacheJson: null, legacyImported: false};
    const legacy = decodeJsonValue(StoredSerde.encode(storedRowDecode(row)));
    const actual = await handlers.read_runtime_nal_query_collections_exact!({
      operation: 'read_runtime_nal_query_collections_exact', access: 'read', payload: {},
      async read() {return [[{kind: 'integer', value: revision}, {kind: 'text', value: '[]'}, {kind: 'null', value: null}, {kind: 'integer', value: 0n}]];},
      async write() {throw new Error('read must not write');},
      async notifyDelete() {throw new Error('read must not notify');},
      async callParticipant() {throw new Error('read must not call participants');},
    });
    assert.deepEqual(actual, legacy);
  }
});

test('exact revision accepts integer tokens and rejects floats like the legacy i64 wire', async () => {
  const {StoredRowSerde} = await import('@research-assistant/workbench-backend-sdk/nal-query');
  const {decodeJsonValue} = await import('@research-assistant/workbench-backend-sdk/json-wire');
  const {createExactLiteratureBackendHandlers} = await import('./plugin-backend-exact.mts');
  const handler = createExactLiteratureBackendHandlers({}).save_runtime_nal_query_collections_exact!;
  for (const token of ['1.0', '1e0', '-0.0']) {
    assert.throws(() => StoredRowSerde.decode(Buffer.from(`{"revision":${token},"definitionsJson":"[]","cacheJson":null,"legacyImported":false}`)));
    const revision = decodeJsonValue(Buffer.from(token));
    await assert.rejects(() => handler({operation: 'save_runtime_nal_query_collections_exact', access: 'write',
      payload: {value: {definitions: [], cache: null, legacyImported: true}, expectedRevision: revision},
      async read() {throw new Error('invalid revision must not read');},
      async write() {throw new Error('invalid revision must not write');},
      async notifyDelete() {throw new Error('invalid revision must not notify');},
      async callParticipant() {throw new Error('invalid revision must not call participants');},
    }), {code: 'invalid_input', message: '查询集合修订版本无效。'});
  }
  assert.equal(StoredRowSerde.decode(Buffer.from('{"revision":1,"definitionsJson":"[]","cacheJson":null,"legacyImported":false}')).revision, 1n);
});
