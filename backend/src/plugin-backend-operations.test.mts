import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import type {DataValue, JsonValue, OperationContext} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {createLiteratureBackendHandlers} from './plugin-backend-operations.mts';
import {createExactLiteratureBackendHandlers} from './plugin-backend-exact.mts';
import {LITERATURE_ADOPTED_TABLES, LITERATURE_BACKEND_OPERATIONS, LITERATURE_STATEMENTS} from './plugin-data-declaration.mts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const text = (value: string): DataValue => ({kind: 'text', value});
const int = (value: bigint): DataValue => ({kind: 'integer', value});
const real = (value: number): DataValue => ({kind: 'real', value});
const nil: DataValue = {kind: 'null', value: null};

function makeContext(options: {
  readonly operation: string;
  readonly access: 'read' | 'write';
  readonly payload: JsonValue;
  readonly reads?: Readonly<Record<string, readonly (readonly DataValue[])[]>>;
  readonly writes?: Readonly<Record<string, bigint>>;
}) {
  const calls: {readonly kind: 'read' | 'write'; readonly statement: string; readonly args: readonly DataValue[]}[] = [];
  const context: OperationContext = {
    operation: options.operation,
    access: options.access,
    payload: options.payload,
    async read(statement, args = []) {
      calls.push({kind: 'read', statement, args});
      return options.reads?.[statement] ?? [];
    },
    async write(statement, args = []) {
      calls.push({kind: 'write', statement, args});
      return options.writes?.[statement] ?? 0n;
    },
    async notifyDelete() {return 0n;},
    async callParticipant() {return null;},
  };
  return {context, calls};
}

test('literature backend declarations match handlers and SQL parameter counts', () => {
  const handlers = createLiteratureBackendHandlers();
  assert.deepEqual(Object.keys(handlers).sort(), LITERATURE_BACKEND_OPERATIONS.filter(item => item.encoding !== 'exact-json').map(item => item.name).sort());
  assert.deepEqual(Object.keys(createExactLiteratureBackendHandlers(handlers)).sort(), LITERATURE_BACKEND_OPERATIONS.map(item => item.name).sort());
  assert.equal(new Set(LITERATURE_ADOPTED_TABLES).size, 131);
  for (const statement of LITERATURE_STATEMENTS) {
    const sql = readFileSync(path.join(root, 'backend', statement.path), 'utf8');
    const params = new Set(sql.match(/\?\d+/gu) ?? []);
    assert.equal(params.size, statement.parameters.length, `${statement.id} parameter count`);
    if (statement.access === 'write') assert.equal(statement.columns.length, 0);
    else assert.ok(statement.columns.length > 0);
  }
});

test('attachment rename, reading state, and text indexing validate inputs and emit exact SQL', async () => {
  const handlers = createLiteratureBackendHandlers();

  await assert.rejects(
    () => handlers.rename_runtime_literature_attachment!(makeContext({
      operation: 'rename_runtime_literature_attachment', access: 'write',
      payload: {itemId: 'i1', attachmentId: 'a1', displayName: '  \u0000  '},
    }).context),
    {code: 'attachment_name_invalid'},
  );

  await assert.rejects(
    () => handlers.rename_runtime_literature_attachment!(makeContext({
      operation: 'rename_runtime_literature_attachment', access: 'write',
      payload: {itemId: 'i1', attachmentId: 'a1', displayName: 'Clean.pdf'},
      writes: {'attachment-rename': 0n},
    }).context),
    {code: 'not_found', message: '找不到文献或附件'},
  );

  const saveState = makeContext({
    operation: 'save_runtime_reading_state', access: 'write',
    payload: {itemId: 'i1', attachmentId: 'a1', pageIndex: 3, zoom: 10, viewStateJson: null},
    writes: {'attachment-reading-state-save': 1n},
  });
  assert.equal(await handlers.save_runtime_reading_state!(saveState.context), null);
  assert.deepEqual(saveState.calls[0]?.args, [text('i1'), text('a1'), int(3n), real(3), nil]);

  const gotState = makeContext({
    operation: 'get_runtime_reading_state', access: 'read',
    payload: {itemId: 'i1', attachmentId: 'a1'},
    reads: {'attachment-reading-state-get': [[int(3n), real(1.5), nil]]},
  });
  assert.deepEqual(await handlers.get_runtime_reading_state!(gotState.context), {pageIndex: 3, zoom: 1.5, viewStateJson: null});

  const indexed = makeContext({
    operation: 'runtime_attachment_is_indexed', access: 'read',
    payload: {attachmentId: 'a1'},
    reads: {'attachment-is-indexed': [[int(1n)]]},
  });
  assert.equal(await handlers.runtime_attachment_is_indexed!(indexed.context), true);

  const indexCtx = makeContext({
    operation: 'index_runtime_attachment_text', access: 'write',
    payload: {itemId: 'i1', attachmentId: 'a1', pages: [{pageIndex: 0, text: 'hello'}, {pageIndex: 1, text: 'world'}]},
    writes: {
      'attachment-index-job-running': 1n,
      'attachment-index-pages-delete': 0n,
      'attachment-index-page-insert': 1n,
      'attachment-index-fts': 1n,
      'attachment-index-job-completed': 1n,
    },
  });
  assert.equal(await handlers.index_runtime_attachment_text!(indexCtx.context), null);
  assert.deepEqual(indexCtx.calls.map(c => c.statement), [
    'attachment-index-job-running',
    'attachment-index-pages-delete',
    'attachment-index-page-insert',
    'attachment-index-page-insert',
    'attachment-index-fts',
    'attachment-index-job-completed',
  ]);
});

test('NAL query collections and duplicate review enforce validation and CAS conflicts', async () => {
  const handlers = createLiteratureBackendHandlers();

  const readNal = makeContext({
    operation: 'read_runtime_nal_query_collections', access: 'read', payload: {},
    reads: {'nal-query-read': [[int(4n), text('[]'), nil, int(1n)]]},
  });
  assert.deepEqual(await handlers.read_runtime_nal_query_collections!(readNal.context), {
    revision: 4, definitions: [], cache: null, legacyImported: true,
  });

  await assert.rejects(
    () => handlers.save_runtime_nal_query_collections!(makeContext({
      operation: 'save_runtime_nal_query_collections', access: 'write',
      payload: {value: {definitions: [], cache: null, legacyImported: true}, expectedRevision: 3},
      writes: {'nal-query-save': 0n},
    }).context),
    (cause: unknown) => {
      const err = cause as {code?: string; details?: {queryErrorKind?: string}};
      return err.code === 'invalid_input' && err.details?.queryErrorKind === 'nal_query_cas_conflict';
    },
  );

  const dupList = makeContext({
    operation: 'list_runtime_duplicate_candidates', access: 'read', payload: {},
    reads: {'duplicate-candidates-list': [[text('c1'), text('l1'), text('Left'), text('r1'), text('Right'), text('doi'), real(0.95)]]},
  });
  assert.deepEqual(await handlers.list_runtime_duplicate_candidates!(dupList.context), [{
    id: 'c1', leftItemId: 'l1', leftTitle: 'Left', rightItemId: 'r1', rightTitle: 'Right', reason: 'doi', confidence: 0.95,
  }]);

  await assert.rejects(
    () => handlers.decide_runtime_duplicate_candidate!(makeContext({
      operation: 'decide_runtime_duplicate_candidate', access: 'write',
      payload: {candidateId: 'c1', decision: 'bogus'},
    }).context),
    {code: 'invalid_input'},
  );
});

test('NAL query saves cannot overwrite an unsafe cache; stale revisions still conflict', async () => {
  const handlers = createLiteratureBackendHandlers();
  const payload = {value: {definitions: [], cache: null, legacyImported: true}, expectedRevision: 3};
  for (const cache of ['{"value":9007199254740993}', '{"value":-0.0}']) {
    const save = makeContext({operation: 'save_runtime_nal_query_collections', access: 'write', payload,
      reads: {'nal-query-cache-before-save': [[text(cache)]]}, writes: {'nal-query-save': 1n}});
    await assert.rejects(() => handlers.save_runtime_nal_query_collections!(save.context), {code: 'plugin_backend_value_unsafe'});
    assert.deepEqual(save.calls.map(call => call.statement), ['nal-query-cache-before-save']);
  }
  const stale = makeContext({operation: 'save_runtime_nal_query_collections', access: 'write', payload,
    writes: {'nal-query-save': 0n}});
  await assert.rejects(() => handlers.save_runtime_nal_query_collections!(stale.context),
    (cause: unknown) => (cause as {details?: {queryErrorKind?: string}}).details?.queryErrorKind === 'nal_query_cas_conflict');
});

test('list_runtime_literature_notes excludes all reading_note_sources including position notes', async () => {
  const sql = readFileSync(path.join(root, 'backend/data/literature-note-excluded-reading-pages.v1.sql'), 'utf8').trim();
  assert.doesNotMatch(sql, /quote_exact|note_type/u, 'position notes and page notes in reading_note_sources must also be excluded from literature notes');

  const handlers = createLiteratureBackendHandlers();
  const participantCalls: {participant: string; action: string; payload: unknown}[] = [];
  const base = makeContext({
    operation: 'list_runtime_literature_notes',
    access: 'read',
    payload: {paperId: 'paper-1'},
    reads: {'literature-note-excluded-reading-pages': [[text('page-highlight')], [text('page-position-note')]]},
  });
  const context: OperationContext = {
    ...base.context,
    async callParticipant(participant, action, payload) {
      participantCalls.push({participant, action, payload});
      return [];
    },
  };
  await handlers.list_runtime_literature_notes!(context);
  assert.deepEqual(base.calls, [{kind: 'read', statement: 'literature-note-excluded-reading-pages', args: [text('paper-1')]}]);
  assert.deepEqual(participantCalls, [{
    participant: 'core.notes',
    action: 'listDerivedPages',
    payload: {targetKind: 'paper', targetId: 'paper-1', excludePageIds: ['page-highlight', 'page-position-note']},
  }]);
});
