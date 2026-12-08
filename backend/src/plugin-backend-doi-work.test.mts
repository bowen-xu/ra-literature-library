import test, {type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {BackendFailure, type DataValue, type JsonValue, type OperationContext} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {createLiteratureDoiWorkHandlers} from './plugin-backend-doi-work.mts';
import {LITERATURE_STATEMENTS} from './plugin-data-declaration.mts';
import {DOI_ACCEPT, DOI_RESPONSE_LIMIT, HTML_RESPONSE_LIMIT} from './doi-metadata.mts';

const handlers = createLiteratureDoiWorkHandlers(), fingerprint = 'a'.repeat(64);
type Value = {[key: string]: any};
function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'doi-work-')), file = join(root, 'work.sqlite');
  let db = new DatabaseSync(file);
  db.exec(`CREATE TABLE import_jobs(id TEXT PRIMARY KEY,source_kind TEXT,state TEXT,total_count INTEGER,completed_count INTEGER DEFAULT 0,created_at TEXT,updated_at TEXT);
    CREATE TABLE import_results(id TEXT PRIMARY KEY,job_id TEXT,input_label TEXT,state TEXT,raw_input TEXT,error_message TEXT,created_at TEXT,updated_at TEXT);
    CREATE TABLE metadata_candidates(id TEXT PRIMARY KEY,item_id TEXT,source_kind TEXT,source_reference TEXT,draft_json TEXT,raw_payload TEXT,import_result_id TEXT,created_at TEXT);`);
  db.exec(readFileSync(new URL('../data/0001-doi-background.v1.sql', import.meta.url), 'utf8'));
  const sql = (id: string) => {
    const statement = LITERATURE_STATEMENTS.find(value => value.id === id); assert.ok(statement, id);
    return readFileSync(new URL(`../${statement.path}`, import.meta.url), 'utf8');
  };
  const parameters = (args: readonly DataValue[]) => args.map(value => value.kind === 'blob' ? new Uint8Array(value.value) : value.value);
  const value = (input: unknown): DataValue => input === null ? {kind: 'null', value: null}
    : typeof input === 'bigint' ? {kind: 'integer', value: input}
    : typeof input === 'number' ? {kind: 'real', value: input}
    : typeof input === 'string' ? {kind: 'text', value: input}
    : {kind: 'blob', value: [...input as Uint8Array]};
  const invoke = async (name: string, payload: JsonValue): Promise<Value> => {
    const context: OperationContext = {operation: name, access: name === 'inspect_doi_preview' ? 'read' : 'write', payload,
      async read(id, args = []) {const statement = db.prepare(sql(id)); statement.setReadBigInts(true);
        const columns = statement.columns(); return statement.all(...parameters(args)).map(row => columns.map(column => value(row[column.name])));},
      async write(id, args = []) {return BigInt(db.prepare(sql(id)).run(...parameters(args)).changes);},
      async notifyDelete() {throw new Error('unexpected delete');},
      async callParticipant() {throw new Error('HTTP must run outside the plugin transaction');},
    };
    db.exec('BEGIN IMMEDIATE');
    try {const result = await handlers[name]!(context); db.exec('COMMIT'); return result as Value;}
    catch (cause) {db.exec('ROLLBACK'); throw cause;}
  };
  t.after(() => {db.close(); rmSync(root, {recursive: true, force: true});});
  return {invoke, query: (query: string) => db.prepare(query).all(), exec: (query: string) => db.exec(query),
    reopen() {db.close(); db = new DatabaseSync(file);}};
}
const start = (workId = randomUUID(), requestId = 'request', extra: Value = {}) => ({workId, requestId, fingerprint, input: {doi: '10.1000/example'}, ...extra});
const body = (type = 'journal-article') => ({ok: true, contentType: 'application/json', body: JSON.stringify({type, title: 'Synthetic title'}), finalHttps: true});

test('DOI background admission decodes valid URL escapes beside malformed ones', async t => {
  const f = fixture(t), raw = 'https://doi.org/10.1000%2Fx%ZZ';
  const result = await f.invoke('start_doi_preview', start(randomUUID(), 'mixed-escapes', {input:{doi:raw}}));
  assert.equal(result.kind, 'http');
  assert.equal(result.request.url, 'https://doi.org/10.1000/x%zz');
  const rows = f.query('SELECT input_label, raw_input FROM import_results');
  assert.deepEqual({...rows[0]}, {input_label:'10.1000/x%zz',raw_input:raw});
});

test('a DOI attempt commits its header before HTTP and replays one successful preview after cold reopen', async t => {
  const f = fixture(t), input = start(), first = await f.invoke('start_doi_preview', input);
  assert.deepEqual(first, {kind: 'http', workId: input.workId, request: {url: 'https://doi.org/10.1000/example', accept: DOI_ACCEPT, maxBytes: DOI_RESPONSE_LIMIT}});
  assert.equal(f.query('SELECT * FROM import_jobs').length, 1); assert.equal(f.query('SELECT * FROM import_results').length, 1);
  const completed = await f.invoke('advance_doi_preview', {workId: input.workId, phase: 1, response: body()});
  assert.equal(completed.kind, 'done'); assert.equal(completed.value.draft.title, 'Synthetic title');
  f.reopen();
  assert.deepEqual(await f.invoke('start_doi_preview', {...input, workId: randomUUID()}), completed);
  assert.equal((await f.invoke('inspect_doi_preview', {workId: input.workId})).status, 'succeeded');
  assert.equal(f.query('SELECT * FROM import_jobs').length, 1); assert.equal(f.query('SELECT * FROM metadata_candidates').length, 1);
  await assert.rejects(f.invoke('start_doi_preview', {...input, fingerprint: 'b'.repeat(64)}), cause => cause instanceof BackendFailure && cause.code === 'plugin_operation_request_reused');
});

test('confirmed HTTP and parse failures commit queryable identities and allow a new same-id attempt', async t => {
  const f = fixture(t);
  for (const response of [{ok: false, error: {kind: 'notFound'}}, {...body(), body: 'invalid response'}]) {
    const input = start(); await f.invoke('start_doi_preview', input);
    const failed = await f.invoke('advance_doi_preview', {workId: input.workId, phase: 1, response});
    assert.equal(failed.kind, 'failed'); assert.equal(failed.error.code, 'connector_error');
    assert.equal(failed.error.details.importJobs.headerCommitted, true);
    assert.equal(failed.error.details.importJobs.completedResultUpdates, 1);
    const job = f.query(`SELECT * FROM import_jobs WHERE id='${failed.error.details.jobId}'`)[0]!;
    assert.equal(job.state, 'failed');
    f.reopen();
    assert.deepEqual((await f.invoke('inspect_doi_preview', {workId: input.workId})).error, failed.error);
  }
  assert.equal(f.query('SELECT * FROM import_jobs').length, 2);
  assert.equal(f.query("SELECT * FROM import_results WHERE state='failed'").length, 2);
  // The old failed call has no successful receipt. A later explicit call may
  // use the same user identity with corrected input, creating another attempt.
  const corrected = start(randomUUID(), 'request', {fingerprint: 'b'.repeat(64), input: {doi: '10.1000/corrected'}});
  const next = await f.invoke('start_doi_preview', corrected);
  assert.equal(next.kind, 'http'); assert.equal(next.request.url, 'https://doi.org/10.1000/corrected');
  assert.equal(f.query('SELECT * FROM import_jobs').length, 3);
});

test('publisher enrichment requests the same URL once more and preserves fallback warnings', async t => {
  const f = fixture(t), input = start(); await f.invoke('start_doi_preview', input);
  const publisher = await f.invoke('advance_doi_preview', {workId: input.workId, phase: 1, response: body('book-chapter')});
  assert.deepEqual(publisher.request, {url: 'https://doi.org/10.1000/example', accept: 'text/html,application/xhtml+xml', maxBytes: HTML_RESPONSE_LIMIT});
  await assert.rejects(f.invoke('advance_doi_preview', {workId: input.workId, phase: 1, response: body()}), cause => cause instanceof BackendFailure && cause.code === 'plugin_background_work_phase_conflict');
  const done = await f.invoke('advance_doi_preview', {workId: input.workId, phase: 2,
    response: {ok: true, body: "<meta name='citation_conference_title' content='Synthetic Conference'>", finalHttps: true}});
  assert.equal(done.value.draft.itemType, 'conferencePaper'); assert.equal(done.value.draft.conferenceName, 'Synthetic Conference');
  const fallback = start(randomUUID(), 'other'); await f.invoke('start_doi_preview', fallback);
  await f.invoke('advance_doi_preview', {workId: fallback.workId, phase: 1, response: body('book-chapter')});
  const failedPublisher = await f.invoke('advance_doi_preview', {workId: fallback.workId, phase: 2, response: {ok: false, error: {kind: 'notFound'}}});
  assert.equal(failedPublisher.kind, 'done'); assert.ok(failedPublisher.value.warnings[0].includes('已保留 DOI 基础元数据'));
});

test('an active or interrupted attempt cannot issue another HTTP and final SQL failure retains its header', async t => {
  const f = fixture(t), input = start(); await f.invoke('start_doi_preview', input);
  assert.deepEqual(await f.invoke('start_doi_preview', {...input, workId: randomUUID()}), {kind: 'active', workId: input.workId});
  f.reopen();
  assert.equal((await f.invoke('inspect_doi_preview', {requestId: input.requestId})).status, 'active');
  assert.deepEqual(await f.invoke('start_doi_preview', {...input, workId: randomUUID()}), {kind: 'active', workId: input.workId});
  f.exec("CREATE TRIGGER deny_candidate BEFORE INSERT ON metadata_candidates BEGIN SELECT RAISE(ABORT,'synthetic final failure'); END");
  await assert.rejects(f.invoke('advance_doi_preview', {workId: input.workId, phase: 1, response: body()}), /synthetic final failure/u);
  f.reopen();
  assert.equal((await f.invoke('inspect_doi_preview', {workId: input.workId})).status, 'active');
  assert.equal(f.query('SELECT * FROM import_jobs').length, 1); assert.equal(f.query('SELECT * FROM metadata_candidates').length, 0);
});

test('invalid input creates no header and a missing failure row cannot become a committed error', async t => {
  const f = fixture(t);
  await assert.rejects(f.invoke('start_doi_preview', start(randomUUID(), 'empty', {input: {doi: '  '}})),
    cause => cause instanceof BackendFailure && cause.code === 'invalid_input' && cause.message === 'DOI 不能为空');
  assert.equal(f.query('SELECT * FROM import_jobs').length, 0);
  const input = start(); await f.invoke('start_doi_preview', input);
  f.exec('DELETE FROM import_results');
  await assert.rejects(f.invoke('advance_doi_preview', {workId: input.workId, phase: 1, response: {ok: false, error: {kind: 'notFound'}}}),
    cause => cause instanceof BackendFailure && cause.code === 'storage_error');
  assert.equal((await f.invoke('inspect_doi_preview', {workId: input.workId})).status, 'active');
  assert.equal(f.query("SELECT * FROM import_jobs WHERE state='failed'").length, 0);
});
