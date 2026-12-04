/** The whole-library export of the literature backend acceptance: the frozen 67
 * datasets are read in one transaction — twenty of them through Core's public views —
 * and published by Core as one new directory. Every stored record is compared with the
 * original SQL run directly on the same store. */
import assert from 'node:assert/strict';
import {mkdtemp, readdir, readFile, rm} from 'node:fs/promises';
import {chmod} from 'node:fs/promises';
import {join} from 'node:path';
import {RESEARCH_EXPORT_DATASETS} from '../../backend/src/plugin-data-export-statements.mts';
import {LITERATURE_ATTACHMENTS_CAPABILITY, LITERATURE_RESEARCH_EXPORT_CAPABILITY} from '../../backend/src/plugin-data-declaration.mts';
import {at, attachmentId, callOp, literatureRoot, type Runtime} from './literature-backend-harness.mts';

interface Report {readonly folderName: string; readonly fileCount: number; readonly objectCount: number; readonly sourceCount: number}
/** The counts of one export, for the cold reopen to match. */
export interface ExportCounts {readonly recordCount: number; readonly objectCount: number; readonly sourceCount: number; readonly datasets: readonly (readonly [string, number])[]}
interface Dataset {readonly name: string; readonly records: readonly unknown[]}

type Reply = Awaited<ReturnType<typeof callOp>>;
const value = <T>(reply: Reply): T => {
  if (!reply.ok) assert.fail(JSON.stringify(reply.error));
  return reply.value as T;
};
const refused = (reply: Reply, error: Readonly<Record<string, unknown>>) => {
  if (reply.ok) assert.fail(`expected a refusal, got ${JSON.stringify(reply.value)}`);
  for (const [key, expected] of Object.entries(error)) assert.deepEqual(reply.error[key], expected, key);
};
const snakeToCamel = (value: string): string => {
  let output = '', uppercase = false;
  for (const character of value) {
    if (character === '_') uppercase = true;
    else if (uppercase) {output += character.toUpperCase(); uppercase = false;}
    else output += character;
  }
  return output;
};
/** A row read directly from the store, in the stored shape of the export: camel-case keys, a `*_json` column parsed. */
const stored = (row: Record<string, unknown>): unknown => Object.fromEntries(Object.entries(row).map(([key, item]) => [
  snakeToCamel(key.endsWith('_json') ? key.slice(0, -5) : key),
  key.endsWith('_json') && typeof item === 'string' ? JSON.parse(item) : typeof item === 'bigint' ? Number(item) : item,
]));

export async function checkResearchExport(runtime: Runtime): Promise<ExportCounts> {
  const {context, litKey, store} = runtime;
  const target = await mkdtemp('/tmp/ra-literature-export-');
  try {
    // The independent capture: the original SQL resources, run on the same store.
    const expected: Dataset[] = [];
    for (const dataset of RESEARCH_EXPORT_DATASETS) {
      const sql = await readFile(join(literatureRoot, 'backend/data', `${dataset.id}.v1.sql`), 'utf8');
      expected.push({name: dataset.dataset, records: (await store.query(db => db.all(sql))).map(stored)});
    }
    const recordCount = expected.reduce((sum, dataset) => sum + dataset.records.length, 0);
    assert.ok(recordCount > 50, `the seeded library has records to export (${recordCount})`);
    const objectKinds = new Set(['claims', 'notePages', 'structuredReadingUnits', 'terms', 'concepts', 'termUsages', 'definitionClaims', 'relationAssertions',
      'referenceRecords', 'evidenceMatrices', 'evidenceMatrixCells', 'derivedResearchViews', 'aiCandidates']);
    const objectCount = expected.filter(dataset => objectKinds.has(dataset.name)).reduce((sum, dataset) => sum + dataset.records.length, 0);
    const sourceCount = expected.find(dataset => dataset.name === 'sourceAnchors')!.records.length;

    // 1. One read, no request id: the report counts the published files, research objects and sources.
    const exported = value<Report>(await callOp(context, litKey, LITERATURE_RESEARCH_EXPORT_CAPABILITY, 'export_runtime_research_knowledge', {request: {targetDirectory: target}}));
    assert.match(exported.folderName, /^research-assistant-knowledge-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/u);
    assert.deepEqual(exported, {folderName: exported.folderName, fileCount: 2, objectCount, sourceCount});
    // The directory holds exactly the two files, and nothing temporary is left beside it.
    assert.deepEqual(await readdir(target), [exported.folderName]);
    assert.deepEqual((await readdir(join(target, exported.folderName))).sort(), ['manifest.json', 'research-knowledge.md']);
    const manifestText = await readFile(join(target, exported.folderName, 'manifest.json'), 'utf8');
    const manifest = JSON.parse(manifestText) as Record<string, unknown>;
    const coreVersion = JSON.parse(await readFile(new URL('../../../../ra-workbench/services/core/package.json', import.meta.url), 'utf8')) as {version: string};
    const exportedAt = exported.folderName.slice('research-assistant-knowledge-'.length)
      .replace(/^(\d{4})-(\d\d)-(\d\d)T(\d\d)-(\d\d)-(\d\d)-(\d{3})Z$/u, '$1-$2-$3T$4:$5:$6.$7Z');
    assert.deepEqual(manifest, {
      schemaVersion: 1, applicationVersion: coreVersion.version, exportedAt, scope: 'all_research_knowledge', containsAiCandidateHistory: true,
      objectCount, sourceCount, recordCount, datasets: expected,
    });
    // The manifest is the original serde_json pretty layout: the counts and every stored integer
    // are integer tokens, a stored real keeps its real form.
    assert.ok(manifestText.startsWith(`{\n  "schemaVersion": 1,\n  "applicationVersion": "${coreVersion.version}",\n  "exportedAt": "${exportedAt}",\n  "scope": "all_research_knowledge",\n  "containsAiCandidateHistory": true,\n  "objectCount": ${objectCount},\n  "sourceCount": ${sourceCount},\n  "recordCount": ${recordCount},\n  "datasets": [\n`), manifestText.slice(0, 320));
    assert.ok(manifestText.endsWith('\n  ]\n}'));
    assert.doesNotMatch(manifestText, /"(?:schemaVersion|objectCount|sourceCount|recordCount|revision|position|pageIndex|ordinal|selectorVersion|attempt)": -?\d+\.0/u);
    const markdown = await readFile(join(target, exported.folderName, 'research-knowledge.md'), 'utf8');
    assert.ok(markdown.startsWith(`# Research Assistant 研究知识导出\n\n- 导出时间：${exportedAt}\n- 长期研究对象：${objectCount}\n- 原文锚点：${sourceCount}\n- 全部结构化记录：${recordCount}\n`), markdown.slice(0, 200));
    // Records the plugin adopted and Core-owned records both went in: papers from its own table, note pages and AI runs through the public views.
    const of = (name: string) => (expected.find(dataset => dataset.name === name)!.records as {id?: string}[]);
    assert.ok(of('papers').some(paper => paper.id === 'alg-paper-1'), 'adopted table');
    assert.ok(of('notePages').length >= 2, 'Core note pages through the public view');
    assert.ok(of('aiRuns').some(run => run.id === 'alg-ai-run'), 'Core AI run through the public view');
    assert.ok(of('notePageBlocks').length >= 1, 'page blocks carry their parsed JSON columns');

    // 2. The original refusals; a refused export writes nothing.
    const required = {code: 'invalid_target', message: '所选导出目录不可用', outcome: 'rolledBack'};
    refused(await callOp(context, litKey, LITERATURE_RESEARCH_EXPORT_CAPABILITY, 'export_runtime_research_knowledge', {request: {targetDirectory: '/tmp/ra-literature-export-missing'}}), required);
    refused(await callOp(context, litKey, LITERATURE_RESEARCH_EXPORT_CAPABILITY, 'export_runtime_research_knowledge', {request: {targetDirectory: join(store.dataDirectory(), 'export-inside-data')}}), required);
    refused(await callOp(context, litKey, LITERATURE_RESEARCH_EXPORT_CAPABILITY, 'export_runtime_research_knowledge', {request: {targetDirectory: 'relative/path'}}), required);
    refused(await callOp(context, litKey, LITERATURE_RESEARCH_EXPORT_CAPABILITY, 'export_runtime_research_knowledge', {}), {code: 'invalid_input', message: '研究知识导出请求无效', outcome: 'rolledBack'});
    refused(await callOp(context, litKey, LITERATURE_RESEARCH_EXPORT_CAPABILITY, 'export_runtime_research_knowledge', {request: {targetDirectory: 1}}), {code: 'invalid_input', message: '研究知识导出请求无效', outcome: 'rolledBack'});
    assert.deepEqual(await readdir(target), [exported.folderName]);
    // 3. A directory the application cannot write to is the original `export_failed`, with the
    //    phase and the cause kept; nothing temporary is left there.
    await chmod(target, 0o500);
    try {
      refused(await callOp(context, litKey, LITERATURE_RESEARCH_EXPORT_CAPABILITY, 'export_runtime_research_knowledge', {request: {targetDirectory: target}}),
        {code: 'export_failed', phase: 'publish', cause: 'storage_error', outcome: 'rolledBack'});
      assert.deepEqual(await readdir(target), [exported.folderName]);
    } finally {
      await chmod(target, 0o700);
    }
    // 4. A dataset whose rows do not fit one backend frame is refused by Core before anything is
    //    published, naming the dataset. The backend that was waiting for that result is replaced,
    //    so the next operation of the same plugin is answered.
    await store.query(async db => {
      for (let index = 0; index < 300; index += 1) {
        await db.run("insert into bibliographic_items(id,item_type,title,abstract_text,created_at,updated_at) values(?1,'journalArticle',?2,?3,?4,?4)",
          [`oversize-${index}`, `Oversize ${index}`, 'x'.repeat(64 * 1024), at]);
      }
    });
    try {
      refused(await callOp(context, litKey, LITERATURE_RESEARCH_EXPORT_CAPABILITY, 'export_runtime_research_knowledge', {request: {targetDirectory: target}}),
        {code: 'plugin_backend_frame_too_large', statement: 'research-export-papers', outcome: 'rolledBack'});
      assert.deepEqual(await readdir(target), [exported.folderName]);
    } finally {
      await store.query(db => db.run("delete from bibliographic_items where id like 'oversize-%'"));
    }
    const indexed = await callOp(context, litKey, LITERATURE_ATTACHMENTS_CAPABILITY, 'runtime_attachment_is_indexed', {attachmentId});
    assert.equal(indexed.ok && indexed.value, true);
    // The published directory stays after the profile's store is closed; the counts are compared after the cold reopen.
    return {recordCount, objectCount, sourceCount, datasets: expected.map(dataset => [dataset.name, dataset.records.length])};
  } finally {
    await rm(target, {recursive: true, force: true});
  }
}

/** After the cold reopen the same library exports with the same counts. */
export async function checkResearchExportAfterReopen(runtime: Runtime, before: ExportCounts): Promise<void> {
  const target = await mkdtemp('/tmp/ra-literature-export-');
  try {
    const exported = value<Report>(await callOp(runtime.context, runtime.litKey, LITERATURE_RESEARCH_EXPORT_CAPABILITY, 'export_runtime_research_knowledge', {request: {targetDirectory: target}}));
    assert.deepEqual([exported.fileCount, exported.objectCount, exported.sourceCount], [2, before.objectCount, before.sourceCount]);
    const manifest = JSON.parse(await readFile(join(target, exported.folderName, 'manifest.json'), 'utf8')) as {recordCount: number; datasets: {name: string; records: unknown[]}[]};
    assert.equal(manifest.recordCount, before.recordCount);
    assert.deepEqual(manifest.datasets.map(dataset => [dataset.name, dataset.records.length]), before.datasets);
    assert.deepEqual((await readdir(target)).length, 1);
  } finally {
    await rm(target, {recursive: true, force: true});
  }
}
