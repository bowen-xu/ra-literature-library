/** The context source this package provides to Agent sessions (plan 6.5, second slice): the
 * candidates of the context resource search over the library. Core asks with the query, in
 * place of reading the item and attachment tables as it used to, and keeps what is returned:
 * each PDF attachment of an item that is not in the trash whose title or attachment name
 * contains the query, without regard to case, the newest item first and by attachment identity
 * among its equals — the candidates the search always listed, at most sixty. Which items and
 * attachments exist and which are searchable is decided here; the content of a paper is still
 * read by Core. */
import {
  BackendFailure,
  type DataValue,
  type JsonValue,
  type OperationHandler,
} from '../../.dependencies/sdk/web/workbench-backend-sdk/lib/plugin-backend.js';

function isRecord(value: JsonValue | undefined): value is {readonly [key: string]: JsonValue} {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function requireObject(value: JsonValue | undefined, message: string): {readonly [key: string]: JsonValue} {
  if (!isRecord(value)) throw new BackendFailure('invalid_input', message);
  return value;
}
function requireString(record: {readonly [key: string]: JsonValue}, field: string, message: string): string {
  const value = record[field];
  if (typeof value !== 'string') throw new BackendFailure('invalid_input', message);
  return value;
}
/** One text column of a row the search statement returns. */
function rowText(row: readonly DataValue[], index: number): string {
  const value = row[index];
  if (value?.kind !== 'text') throw new BackendFailure('storage_error', `文献数据库行格式无效：catalog-context-search[${index}] requires text`);
  return value.value;
}

export function createLiteratureContextSourceHandlers(): Readonly<Record<string, OperationHandler>> {
  return {
    async search_context_papers({payload, read}) {
      const request = requireObject(requireObject(payload, '上下文来源搜索请求无效。').request, '上下文来源无效。');
      if (request.question !== 'search' || request.kind !== 'paper') throw new BackendFailure('unavailable', '这个包不回答这类搜索问询。');
      const query = requireString(request, 'query', '搜索词无效');
      if (Buffer.byteLength(query) > 512) throw new BackendFailure('invalid_input', '搜索词超过长度上限。');
      const rows = await read('catalog-context-search', [{kind: 'text', value: query}]);
      return {candidates: rows.map(row => ({
        resource: {kind: 'paper', resourceId: rowText(row, 0), attachmentId: rowText(row, 1), pageIndex: null},
        label: `${rowText(row, 2)} · ${rowText(row, 3)}`,
      }))};
    },
  };
}
