import assert from 'node:assert/strict';
import {test} from 'node:test';
import {BackendFailure, type DataValue, type JsonValue, type OperationContext} from '../../.dependencies/sdk/web/workbench-backend-sdk/lib/plugin-backend.js';
import {MAX_EXPORT_RECORDS} from './research-export.mts';
import {RESEARCH_EXPORT_DATASETS, RESEARCH_EXPORT_NOW} from './plugin-data-export-statements.mts';
import {createLiteratureResearchExportHandlers} from './plugin-backend-research-export.mts';

const text = (value: string): DataValue => ({kind: 'text', value});
const int = (value: bigint): DataValue => ({kind: 'integer', value});
const real = (value: number): DataValue => ({kind: 'real', value});
const nil: DataValue = {kind: 'null', value: null};
const blob: DataValue = {kind: 'blob', value: [1]};
type Answer = readonly (readonly DataValue[])[];
interface Options {
  readonly reads?: Readonly<Record<string, Answer | Error>>;
  readonly version?: JsonValue;
  readonly published?: JsonValue;
  /** What a participant call refuses with, by action. */
  readonly failures?: Readonly<Record<string, BackendFailure | Error>>;
}
/** One backend turn of the export: every statement and participant call is recorded. */
function turn(payload: JsonValue, options: Options = {}) {
  const calls: string[] = [];
  const participants: {readonly participant: string; readonly action: string; readonly payload: JsonValue | undefined}[] = [];
  const context: OperationContext = {
    operation: 'export_runtime_research_knowledge', access: 'read', payload,
    async read(statement) {
      calls.push(statement);
      const answer = options.reads?.[statement];
      if (answer instanceof Error) throw answer;
      return answer ?? [];
    },
    async write() {throw new Error('the export never writes');},
    async notifyDelete() {throw new Error('the export never deletes');},
    async callParticipant(participant, action, payload) {
      participants.push({participant, action, payload});
      const failure = options.failures?.[action];
      if (failure) throw failure;
      if (action === 'applicationVersion') return options.version ?? {version: '0.8.0'};
      if (action === 'publishGeneratedDirectory') {
        return 'published' in options ? options.published : {directoryPath: '/tmp/target/published', fileCount: 2, byteSize: 10};
      }
      throw new Error(`unexpected participant call ${participant}.${action}`);
    },
  };
  return {context, calls, participants};
}
async function refusal(turned: ReturnType<typeof turn>): Promise<BackendFailure> {
  try {
    await createLiteratureResearchExportHandlers().export_runtime_research_knowledge!(turned.context);
  } catch (cause) {
    assert.ok(cause instanceof BackendFailure, String(cause));
    return cause;
  }
  assert.fail('expected a refusal');
}
const request = (targetDirectory: unknown): JsonValue => ({request: {targetDirectory}}) as unknown as JsonValue;
const dataset = (name: string): (typeof RESEARCH_EXPORT_DATASETS)[number] => {
  const found = RESEARCH_EXPORT_DATASETS.find(item => item.dataset === name);
  assert.ok(found, name);
  return found;
};
/** A stored row of a dataset: every column in order, the given columns replaced. */
const row = (name: string, values: Readonly<Record<string, DataValue>> = {}): DataValue[] => dataset(name).columns
  .map(([column, type]) => values[column] ?? (type === 'integer' ? int(1n) : text(column.endsWith('_json') ? '{}' : column)));
const EXPORTED_AT = '2026-12-04T10:00:00.123Z';
const FOLDER = 'research-assistant-knowledge-2026-12-04T10-00-00-123Z';
const library = () => ({
  [RESEARCH_EXPORT_NOW.id]: [[text(EXPORTED_AT)]],
  [dataset('projects').id]: [row('projects', {id: text('project-1'), title: text('  Project Ω '), created_at: text('2026-12-01T00:00:00.000Z')})],
  [dataset('papers').id]: [row('papers', {id: text('paper-1'), issued_year: int(2020n), raw_bibtex: nil})],
  [dataset('paperCreators').id]: [row('paperCreators', {position: int(9007199254740993n)})],
  [dataset('sourceAnchors').id]: [row('sourceAnchors', {id: text('anchor-1'), page_index: real(2.5)})],
  [dataset('claims').id]: [row('claims', {id: text('claim-1'), statement: text('A claim')})],
  [dataset('notePageBlocks').id]: [row('notePageBlocks', {id: text('block-1'), page_id: nil, props_json: text('{"b":2,"a":1}'), content_json: text('[{"type":"paragraph"}]')})],
});

test('the export reads the capture time and the 67 datasets in their fixed order, then publishes two files as one new directory', async () => {
  const turned = turn(request('/tmp/target'), {reads: library()});
  const report = await createLiteratureResearchExportHandlers().export_runtime_research_knowledge!(turned.context);
  assert.deepEqual(turned.calls, [RESEARCH_EXPORT_NOW.id, ...RESEARCH_EXPORT_DATASETS.map(item => item.id)]);
  assert.deepEqual(turned.participants.map(call => [call.participant, call.action]),
    [['core.os', 'applicationVersion'], ['core.external-files', 'publishGeneratedDirectory']]);
  assert.deepEqual(report, {folderName: FOLDER, fileCount: 2, objectCount: 1, sourceCount: 1});

  // The stored shape of the original capture: camel-case keys, a `*_json` column parsed under its
  // own name, integers exact, a real kept.
  const published = turned.participants[1]!.payload as unknown as {targetDirectory: string; directoryName: string; files: {name: string; text: string}[]};
  assert.deepEqual([published.targetDirectory, published.directoryName, published.files.map(file => file.name)], ['/tmp/target', FOLDER, ['manifest.json', 'research-knowledge.md']]);
  const manifest = JSON.parse(published.files[0]!.text) as {
    applicationVersion: string; exportedAt: string; recordCount: number; objectCount: number; sourceCount: number; datasets: {name: string; records: Record<string, unknown>[]}[];
  };
  assert.deepEqual([manifest.applicationVersion, manifest.exportedAt, manifest.recordCount, manifest.objectCount, manifest.sourceCount], ['0.8.0', EXPORTED_AT, 6, 1, 1]);
  assert.deepEqual(manifest.datasets.map(item => item.name), RESEARCH_EXPORT_DATASETS.map(item => item.dataset));
  const records = (name: string) => manifest.datasets.find(item => item.name === name)!.records;
  assert.deepEqual(records('projects'), [{id: 'project-1', title: '  Project Ω ', summary: 'summary', createdAt: '2026-12-01T00:00:00.000Z'}]);
  assert.deepEqual(records('creators'), []);
  const pick = (record: Record<string, unknown>, keys: readonly string[]) => Object.fromEntries(keys.map(key => [key, record[key]]));
  assert.deepEqual(pick(records('papers')[0]!, ['id', 'issuedYear', 'rawBibtex']), {id: 'paper-1', issuedYear: 2020, rawBibtex: null});
  assert.deepEqual(pick(records('sourceAnchors')[0]!, ['id', 'pageIndex']), {id: 'anchor-1', pageIndex: 2.5});
  const block = records('notePageBlocks')[0]!;
  assert.deepEqual([block.props, block.content, block.pageId], [{b: 2, a: 1}, [{type: 'paragraph'}], null]);
  assert.equal(Object.keys(block).some(key => key.endsWith('_json') || key.endsWith('Json')), false);
  // An integer beyond the safe range keeps all its digits, as the original serde_json manifest did.
  assert.ok(published.files[0]!.text.includes('"position": 9007199254740993\n'), 'exact integer token');
  assert.ok(published.files[0]!.text.includes('"pageIndex": 2.5,'), 'real token');
  const markdown = published.files[1]!.text;
  assert.ok(markdown.startsWith('# Research Assistant 研究知识导出\n\n- 导出时间：2026-12-04T10:00:00.123Z\n- 长期研究对象：1\n- 原文锚点：1\n- 全部结构化记录：6\n'), markdown.slice(0, 160));
  assert.ok(markdown.includes('## 观点（1）\n\n- A claim `claim-1`'), 'claim section');
});

test('a stored revision snapshot preserves integer and real JSON tokens in the exported manifest', async () => {
  const snapshot = '{"id":"claim-1","positive":18446744073709551615,"negative":-9223372036854775808,"negativeZero":-0.0,"fraction":0.125,"unicode":"Ω"}';
  const turned = turn(request('/tmp/target'), {reads: {...library(), [dataset('researchObjectRevisions').id]: [
    row('researchObjectRevisions', {id: text('revision-1'), snapshot_json: text(snapshot)}),
  ]}});
  await createLiteratureResearchExportHandlers().export_runtime_research_knowledge!(turned.context);
  const published = turned.participants[1]!.payload as unknown as {files: {name: string; text: string}[]};
  const manifest = published.files.find(file => file.name === 'manifest.json')!.text;
  for (const token of ['"positive": 18446744073709551615', '"negative": -9223372036854775808',
    '"negativeZero": -0.0', '"fraction": 0.125', '"unicode": "Ω"']) assert.ok(manifest.includes(token), token);
});

test('an invalid request and a target that cannot be resolved are refused before anything is read', async () => {
  for (const payload of [null, 'export', {}, {request: 'export'}, {request: {}}, {request: {targetDirectory: 7}}]) {
    const turned = turn(payload);
    const cause = await refusal(turned);
    assert.deepEqual([cause.code, cause.message, cause.details], ['invalid_input', '研究知识导出请求无效', undefined]);
    assert.deepEqual(turned.calls, []);
    assert.deepEqual(turned.participants, []);
  }
  // The original resolved the chosen directory first: a relative, empty or NUL path is an invalid target.
  for (const target of ['relative/path', '', '/tmp/\0']) {
    const turned = turn(request(target));
    const cause = await refusal(turned);
    assert.deepEqual([cause.code, cause.message], ['invalid_target', '所选导出目录不可用']);
    assert.deepEqual(turned.calls, []);
  }
});

test('a failed version read, dataset read or record keeps the phase and the cause under export_failed, and a large library is too_large', async () => {
  const readFailure = async (options: Options, phase: string, cause: string) => {
    const turned = turn(request('/tmp/target'), options);
    const failure = await refusal(turned);
    assert.deepEqual([failure.code, failure.message, failure.details], ['export_failed', '研究知识导出失败；原始资料未改变，请检查目标目录后重试', {phase, cause}]);
    assert.equal(turned.participants.some(call => call.action === 'publishGeneratedDirectory'), false, 'nothing is published');
  };
  await readFailure({failures: {applicationVersion: new BackendFailure('plugin_participant_unavailable', 'Core 参与者不可用。')}}, 'version', 'plugin_participant_unavailable');
  await readFailure({reads: {...library(), [dataset('tags').id]: new BackendFailure('plugin_data_denied', 'denied')}}, 'read', 'plugin_data_denied');
  await readFailure({reads: {...library(), [dataset('papers').id]: new Error('worker stopped')}}, 'read', 'plugin_backend_operation_failed');
  // A row that is not what its statement declared: a missing column, a blob, a `*_json` column that is not JSON.
  await readFailure({reads: {...library(), [dataset('papers').id]: [[text('paper-1'), text('journalArticle')]]}}, 'read', 'storage_error');
  await readFailure({reads: {...library(), [dataset('papers').id]: [row('papers', {issued_year: blob})]}}, 'read', 'storage_error');
  await readFailure({reads: {...library(), [dataset('notePageBlocks').id]: [row('notePageBlocks', {props_json: text('{')})]}}, 'read', 'storage_error');
  // A non-finite real is not exportable; the original wrote null for it.
  {
    const turned = turn(request('/tmp/target'), {reads: {...library(), [dataset('sourceAnchors').id]: [row('sourceAnchors', {id: text('anchor-1'), page_index: real(Number.NaN)})]}});
    await createLiteratureResearchExportHandlers().export_runtime_research_knowledge!(turned.context);
    const published = turned.participants[1]!.payload as unknown as {files: {name: string; text: string}[]};
    assert.match(published.files[0]!.text, /"pageIndex": null/u);
  }
  const large = turn(request('/tmp/target'), {reads: {...library(), [dataset('projects').id]: Array.from({length: MAX_EXPORT_RECORDS + 1}, () => [])}});
  const tooLarge = await refusal(large);
  assert.deepEqual([tooLarge.code, tooLarge.message], ['too_large', '研究知识导出超过 100,000 条记录或 64 MiB 安全上限']);
  assert.deepEqual(large.participants.map(call => call.action), ['applicationVersion']);
  // The prepared files must also fit the one request that publishes them; nothing is sent.
  const wide = turn(request('/tmp/target'), {reads: {...library(), [dataset('papers').id]: Array.from({length: 300}, (_, index) =>
    row('papers', {id: text(`paper-${String(index).padStart(4, '0')}`), abstract_text: text('x'.repeat(64 * 1024))}))}});
  const frame = await refusal(wide);
  assert.deepEqual([frame.code, frame.message], ['too_large', '研究知识导出超过后台传输的单帧上限（16 MiB）；原始资料未改变']);
  assert.deepEqual(wide.participants.map(call => call.action), ['applicationVersion']);
});

test('the refusals of the publish keep the original codes, and a wrong publish answer is refused', async () => {
  const cases: readonly (readonly [participant: string, code: string, message: string])[] = [
    ['not_found', 'invalid_target', '所选导出目录不可用'],
    ['unsafe_path', 'invalid_target', '所选导出目录不可用'],
    ['file_conflict', 'destination_exists', '同名导出目录已存在，不会覆盖'],
    ['file_too_large', 'too_large', '研究知识导出超过 100,000 条记录或 64 MiB 安全上限'],
    ['operation_cancelled', 'operation_cancelled', '研究知识导出已取消，未生成不完整目录'],
  ];
  for (const [participant, code, message] of cases) {
    const failure = await refusal(turn(request('/tmp/target'), {reads: library(), failures: {publishGeneratedDirectory: new BackendFailure(participant, 'Core refused.')}}));
    assert.deepEqual([failure.code, failure.message, failure.details], [code, message, undefined], participant);
  }
  // Any other failure of the publish is the original export_failed.
  for (const [error, cause] of [[new BackendFailure('storage_error', '发布目录写出失败：EACCES'), 'storage_error'], [new Error('EACCES'), 'plugin_backend_operation_failed']] as const) {
    const failure = await refusal(turn(request('/tmp/target'), {reads: library(), failures: {publishGeneratedDirectory: error}}));
    assert.deepEqual([failure.code, failure.details], ['export_failed', {phase: 'publish', cause}]);
  }
  for (const published of [null, {directoryPath: '/tmp/target/published', fileCount: 1, byteSize: 10}, 'published']) {
    const failure = await refusal(turn(request('/tmp/target'), {reads: library(), published}));
    assert.deepEqual([failure.code, failure.message], ['invalid_input', '研究知识导出发布结果无效']);
  }
});
