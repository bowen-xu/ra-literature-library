/** The whole-library export migrated from Core's literature-export. The frozen 67
 * datasets are read in one transaction, prepared by the package's own
 * `prepareResearchExport`, and published through Core's `core.external-files`
 * participant as one new directory: written and synced in a temporary directory
 * beside the target, then renamed, so a refused or failed export leaves nothing.
 * The report and the error codes are the original ones.
 *
 * Two size limits apply. The original one is 100,000 records and 64 MiB. The
 * backend protocol adds one frame of 16 MiB: a dataset's rows travel from Core in
 * one frame (Core refuses a larger result as `plugin_backend_frame_too_large`),
 * and the two files travel to Core in one request, which is checked here. */
import {isAbsolute} from 'node:path';
import {
  BackendFailure,
  MAX_PLUGIN_BACKEND_FRAME_BYTES,
  type DataValue,
  type JsonValue,
  type OperationHandler,
} from '../../.dependencies/sdk/web/workbench-backend-sdk/lib/plugin-backend.js';
import {decodeJsonValue} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/json-wire.js';
import {MAX_EXPORT_BYTES} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/research-export.js';
import {prepareResearchExport, MAX_EXPORT_RECORDS} from './research-export.mts';
import {RESEARCH_EXPORT_DATASETS, RESEARCH_EXPORT_NOW, type ExportDataset} from './plugin-data-export-statements.mts';
import {fieldString, invalid, isRecord, payloadRecord, requiredRow, rowText} from './knowledge-support.mts';

/** A stored row as the original capture converted it: an integer is a BigInt and stays exact,
 * a real is a JavaScript number and is written as a real. */
type StoredValue = string | bigint | number | boolean | null | {readonly [key: string]: StoredValue} | readonly StoredValue[];
type Stored = {readonly [key: string]: StoredValue};
type StoredBuilder = {[key: string]: StoredValue};
type Snapshot = Parameters<typeof prepareResearchExport>[0];
const failureOf = (cause: unknown): BackendFailure =>
  cause instanceof BackendFailure ? cause : new BackendFailure('plugin_backend_operation_failed', cause instanceof Error ? cause.message : String(cause));

const EXPORT_FAILED = '研究知识导出失败；原始资料未改变，请检查目标目录后重试';
const TOO_LARGE = '研究知识导出超过 100,000 条记录或 64 MiB 安全上限';
/** The refusal of a publish, in the original codes. */
const PUBLISH_CODES: Readonly<Record<string, readonly [code: string, message: string]>> = {
  not_found: ['invalid_target', '所选导出目录不可用'],
  unsafe_path: ['invalid_target', '所选导出目录不可用'],
  file_conflict: ['destination_exists', '同名导出目录已存在，不会覆盖'],
  file_too_large: ['too_large', TOO_LARGE],
  operation_cancelled: ['operation_cancelled', '研究知识导出已取消，未生成不完整目录'],
};
const tooLarge = (message: string = TOO_LARGE): BackendFailure => new BackendFailure('too_large', message);
/** The two files reach Core as one request of the backend protocol. Beyond one frame nothing is sent. */
const FRAME_TOO_LARGE = `研究知识导出超过后台传输的单帧上限（${MAX_PLUGIN_BACKEND_FRAME_BYTES / (1024 * 1024)} MiB）；原始资料未改变`;
const failed = (phase: string, cause: BackendFailure): BackendFailure => new BackendFailure('export_failed', EXPORT_FAILED, {phase, cause: cause.code});
const snakeToCamel = (value: string): string => {
  let output = '', uppercase = false;
  for (const character of value) {
    if (character === '_') uppercase = true;
    else if (uppercase) {output += character.toUpperCase(); uppercase = false;}
    else output += character;
  }
  return output;
};
/** One row as the original capture converted it: camel-case keys, a `*_json` column parsed,
 * integers exact, a non-finite real null. A blob column is not exportable. */
function storedRecord(row: readonly DataValue[], dataset: ExportDataset): Stored {
  const record: StoredBuilder = {};
  dataset.columns.forEach(([name], index) => {
    const value = row[index];
    if (value === undefined) throw new BackendFailure('storage_error', `数据行格式无效：${dataset.id}[${index}]`);
    const key = snakeToCamel(name.endsWith('_json') ? name.slice(0, -5) : name);
    switch (value.kind) {
      case 'null': record[key] = null; break;
      case 'integer': record[key] = value.value; break;
      case 'real': record[key] = Number.isFinite(value.value) ? value.value : null; break;
      case 'text':
        try {
          if (!name.endsWith('_json')) record[key] = value.value;
          else {
            const parsed: unknown = decodeJsonValue(new TextEncoder().encode(value.value));
            record[key] = parsed as StoredValue;
          }
        } catch (cause) {
          throw new BackendFailure('storage_error', `研究知识导出数据库读取失败：${cause instanceof Error ? cause.message : String(cause)}`);
        }
        break;
      case 'blob': throw new BackendFailure('storage_error', '研究知识导出数据库读取失败：blob columns are not exportable');
    }
  });
  return record;
}
/** The original directory name: the capture time with its separators replaced. */
function exportFolderName(exportedAt: string): string {
  return 'research-assistant-knowledge-' + [...exportedAt].map(value => value === ':' || value === '.' ? '-' : value).join('');
}
/** A refused publish keeps the participant's reason in the original code. */
function publishRefused(cause: unknown): BackendFailure {
  if (!(cause instanceof BackendFailure)) return failed('publish', failureOf(cause));
  const mapped = PUBLISH_CODES[cause.code];
  return mapped === undefined ? failed('publish', cause) : new BackendFailure(mapped[0], mapped[1]);
}

export function createLiteratureResearchExportHandlers(): Readonly<Record<string, OperationHandler>> {
  return {
    async export_runtime_research_knowledge(context) {
      const message = '研究知识导出请求无效';
      const request = payloadRecord(payloadRecord(context.payload, message).request, message);
      const targetDirectory = fieldString(request, 'targetDirectory', message);
      // The original resolved the chosen directory first: one that cannot be resolved is an invalid target.
      if (!isAbsolute(targetDirectory) || targetDirectory.includes('\0')) throw new BackendFailure('invalid_target', '所选导出目录不可用');
      let version: JsonValue;
      try {
        version = await context.callParticipant('core.os', 'applicationVersion');
      } catch (cause) {
        throw failed('version', failureOf(cause));
      }
      if (!isRecord(version) || typeof version.version !== 'string') throw new BackendFailure('plugin_backend_response_mismatch', '应用版本读取失败');
      let exportedAt: string;
      const datasets: {name: string; records: Stored[]}[] = [];
      let recordCount = 0;
      try {
        exportedAt = rowText(await requiredRow(context, RESEARCH_EXPORT_NOW.id), 0, RESEARCH_EXPORT_NOW.id);
        for (const dataset of RESEARCH_EXPORT_DATASETS) {
          const rows = await context.read(dataset.id);
          recordCount += rows.length;
          if (recordCount > MAX_EXPORT_RECORDS) throw tooLarge();
          datasets.push({name: dataset.dataset, records: rows.map(row => storedRecord(row, dataset))});
        }
      } catch (cause) {
        if (cause instanceof BackendFailure && cause.code === 'too_large') throw cause;
        throw failed('read', failureOf(cause));
      }
      const snapshot: Snapshot = {applicationVersion: version.version, exportedAt, datasets};
      const prepared = prepareResearchExport(snapshot);
      if ('kind' in prepared) throw prepared.kind === 'tooLarge' ? tooLarge() : new BackendFailure('export_failed', EXPORT_FAILED, {phase: 'prepare', cause: prepared.kind});
      if (Buffer.byteLength(prepared.manifestJson) + Buffer.byteLength(prepared.markdown) > MAX_EXPORT_BYTES) throw tooLarge();
      const folderName = exportFolderName(prepared.exportedAt);
      const publication = {
        targetDirectory, directoryName: folderName,
        files: [{name: 'manifest.json', text: prepared.manifestJson}, {name: 'research-knowledge.md', text: prepared.markdown}],
      };
      if (Buffer.byteLength(JSON.stringify(publication)) >= MAX_PLUGIN_BACKEND_FRAME_BYTES) throw tooLarge(FRAME_TOO_LARGE);
      let published: JsonValue;
      try {
        published = await context.callParticipant('core.external-files', 'publishGeneratedDirectory', publication);
      } catch (cause) {
        throw publishRefused(cause);
      }
      if (!isRecord(published) || published.fileCount !== 2) throw invalid('研究知识导出发布结果无效');
      return {folderName, fileCount: 2, objectCount: Number(prepared.objectCount), sourceCount: Number(prepared.sourceCount)};
    },
  };
}
