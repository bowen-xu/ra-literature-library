import {randomUUID} from 'node:crypto';
import {BackendFailure, type DataValue, type JsonValue, type OperationContext, type OperationHandler} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {DOI_ACCEPT, DOI_RESPONSE_LIMIT, HTML_RESPONSE_LIMIT, prepareDoi, needsPublisher, finishDoi, resolverError, type DoiHttpError, type PublisherOutcome} from './doi-metadata.mts';
import {cleanDoiValue, readCatalogItem} from './plugin-backend-catalog.mts';
import {diffMetadata, type MetadataItem} from './metadata.mts';
import {finishImportState} from './import-jobs.mts';

type ObjectValue = {readonly [key: string]: JsonValue};
type Work = {workId: string; requestId: string; fingerprint: string; state: string; phase: bigint; input: ObjectValue; resolver: ObjectValue | null; jobId: string; resultId: string; value: JsonValue; error: JsonValue};
const text = (value: string): DataValue => ({kind: 'text', value});
const optional = (value: string | null): DataValue => value === null ? {kind: 'null', value: null} : text(value);
async function writeOne(context: OperationContext, statement: string, args: readonly DataValue[]): Promise<void> {
  if (await context.write(statement, args) !== 1n) throw new BackendFailure('storage_error', 'DOI 阶段记录已变化，结果未确认');
}
const object = (value: JsonValue | undefined): ObjectValue => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new BackendFailure('invalid_input', 'DOI 后台工作请求无效');
  return value as ObjectValue;
};
const string = (value: JsonValue | undefined): string => {
  if (typeof value !== 'string' || value.length === 0) throw new BackendFailure('invalid_input', 'DOI 后台工作身份无效');
  return value;
};
const rowText = (row: readonly DataValue[], index: number): string => {
  const value = row[index]; if (value?.kind !== 'text') throw new BackendFailure('storage_error', 'DOI 工作记录无效'); return value.value;
};
const rowJson = (row: readonly DataValue[], index: number): JsonValue => {
  if (row[index]?.kind === 'null') return null;
  try {return JSON.parse(rowText(row, index)) as JsonValue;} catch {throw new BackendFailure('storage_error', 'DOI 工作记录无效');}
};
async function read(context: OperationContext, by: 'request' | 'id', id: string): Promise<Work | null> {
  const rows = await context.read(`doi-work-by-${by}`, [text(id)]), row = rows[0];
  if (row === undefined) return null;
  const phase = row[4]; if (row.length !== 11 || phase?.kind !== 'integer') throw new BackendFailure('storage_error', 'DOI 工作记录无效');
  return {workId: rowText(row, 0), requestId: rowText(row, 1), fingerprint: rowText(row, 2), state: rowText(row, 3), phase: phase.value,
    input: object(rowJson(row, 5)), resolver: rowJson(row, 6) === null ? null : object(rowJson(row, 6)), jobId: rowText(row, 7), resultId: rowText(row, 8), value: rowJson(row, 9), error: rowJson(row, 10)};
}
const terminal = (work: Work): JsonValue | null => work.state === 'succeeded' ? {kind: 'done', workId: work.workId, value: work.value}
  : work.state === 'failed' ? {kind: 'failed', workId: work.workId, error: work.error} : null;
const http = (work: Work, publisher: boolean): JsonValue => ({kind: 'http', workId: work.workId,
  request: {url: work.input.url!, accept: publisher ? 'text/html,application/xhtml+xml' : DOI_ACCEPT, maxBytes: publisher ? HTML_RESPONSE_LIMIT : DOI_RESPONSE_LIMIT}});
async function fail(context: OperationContext, work: Work, message: string): Promise<JsonValue> {
  const error: JsonValue = {code: 'connector_error', message, details: {jobId: work.jobId, resultId: work.resultId,
    importJobs: {phase: 'lookup-failure-recorded', jobId: work.jobId, resultId: work.resultId, headerCommitted: true, completedResultUpdates: 1, outcome: 'returned'}}};
  await writeOne(context, 'doi-preview-result-failed', [text(work.resultId), text(message)]);
  await writeOne(context, 'import-jobs-finish', [text(work.jobId), text(finishImportState(0, 1))]);
  await writeOne(context, 'doi-work-fail', [text(work.workId), text(JSON.stringify(error))]);
  return {kind: 'failed', workId: work.workId, error};
}
async function finish(context: OperationContext, work: Work, response: ObjectValue, publisher: PublisherOutcome | null): Promise<JsonValue> {
  // These are the existing plugin translation and diff rules, read in the final
  // short transaction so the candidate uses the current catalog item.
  const prepared = prepareDoi(string(work.input.normalized), String(response.contentType ?? ''), String(response.body ?? ''));
  const translation = finishDoi(prepared, publisher), itemId = typeof work.input.itemId === 'string' ? work.input.itemId : null;
  const loaded = itemId === null ? null : await readCatalogItem(context, itemId, false);
  if (itemId !== null && loaded === null) throw new BackendFailure('not_found', '找不到文献或附件', {jobId: work.jobId, resultId: work.resultId});
  const current = loaded as unknown as MetadataItem | null, normalized = string(work.input.normalized);
  const currentDoi = loaded === null ? '' : cleanDoiValue(String(object(loaded).doi ?? ''))?.toLowerCase() ?? '';
  const candidateId = randomUUID(), draft = {...translation.draft, id: itemId};
  const value: JsonValue = {id: candidateId, importJobId: work.jobId, itemId, sourceKind: translation.sourceKind, sourceReference: normalized,
    draft: draft as unknown as JsonValue, diffs: diffMetadata(current, draft, currentDoi, normalized) as unknown as JsonValue, warnings: translation.warnings as unknown as JsonValue};
  await writeOne(context, 'doi-preview-candidate-insert', [text(candidateId), optional(itemId), text(translation.sourceKind), text(normalized), text(JSON.stringify(draft)), text(translation.rawPayload), text(work.resultId)]);
  await writeOne(context, 'doi-preview-job-queued', [text(work.jobId)]);
  await writeOne(context, 'doi-work-succeed', [text(work.workId), text(JSON.stringify(value))]);
  return {kind: 'done', workId: work.workId, value};
}
export function createLiteratureDoiWorkHandlers(): Record<string, OperationHandler> {
  return {
    async start_doi_preview(context) {
      const request = object(context.payload), requestId = string(request.requestId), workId = string(request.workId), fingerprint = string(request.fingerprint), input = object(request.input);
      if (requestId.length > 128 || workId.length > 128 || !/^[a-f0-9]{64}$/u.test(fingerprint)) throw new BackendFailure('invalid_input', 'DOI 后台工作身份无效');
      const prior = await read(context, 'request', requestId);
      if (prior?.state === 'active') return {kind: 'active', workId: prior.workId};
      if (prior?.state === 'succeeded') {
        if (prior.fingerprint !== fingerprint) throw new BackendFailure('plugin_operation_request_reused', '同一请求标识已用于其他内容');
        return terminal(prior)!;
      }
      if (typeof input.doi !== 'string' || input.doi.trim() === '') throw new BackendFailure('invalid_input', 'DOI 不能为空');
      const raw = input.doi, normalized = cleanDoiValue(raw)?.toLowerCase() ?? null;
      if (normalized === null) throw new BackendFailure('invalid_input', '未识别到有效 DOI，请检查输入内容');
      const itemId = input.itemId === undefined || input.itemId === null ? null : string(input.itemId);
      const base = input.resolverBaseUrl === undefined || input.resolverBaseUrl === null ? null : string(input.resolverBaseUrl);
      const stored = {doi: raw, normalized, itemId, url: base === null ? `https://doi.org/${normalized}` : `${base.replace(/\/+$/u, '')}/${normalized}`};
      const jobId = randomUUID(), resultId = randomUUID();
      await writeOne(context, 'import-jobs-create-header', [text(jobId), text('doi'), {kind: 'integer', value: 1n}]);
      await writeOne(context, 'import-jobs-insert-pending', [text(resultId), text(jobId), text(normalized), text(raw)]);
      await writeOne(context, 'doi-work-insert', [text(workId), text(requestId), text(fingerprint), text(JSON.stringify(stored)), text(jobId), text(resultId)]);
      return http({workId, requestId, fingerprint, state: 'active', phase: 1n, input: stored, resolver: null, jobId, resultId, value: null, error: null}, false);
    },
    async advance_doi_preview(context) {
      const request = object(context.payload), work = await read(context, 'id', string(request.workId));
      if (work === null) throw new BackendFailure('not_found', '找不到 DOI 后台工作');
      const done = terminal(work); if (done !== null) return done;
      if (request.phase !== Number(work.phase)) throw new BackendFailure('plugin_background_work_phase_conflict', 'DOI 后台工作阶段已变化');
      const response = object(request.response);
      if (work.phase === 1n) {
        if (response.ok !== true) {
          const error = response.error === undefined ? {kind: 'send', cause: 'HTTP error'} : response.error;
          return fail(context, work, `DOI 元数据请求失败：${resolverError(error as unknown as DoiHttpError).message}`);
        }
        let prepared;
        try {prepared = prepareDoi(string(work.input.normalized), String(response.contentType ?? ''), String(response.body ?? ''));}
        catch (cause) {return fail(context, work, `DOI 元数据请求失败：${cause instanceof Error ? cause.message : String(cause)}`);}
        if (needsPublisher(prepared)) {
          await writeOne(context, 'doi-work-publisher', [text(work.workId), text(JSON.stringify(response))]);
          return http(work, true);
        }
        return finish(context, work, response, null);
      }
      if (work.resolver === null) throw new BackendFailure('storage_error', 'DOI 工作缺少原始解析结果');
      const publisher: PublisherOutcome = response.ok === true ? {kind: 'html', body: String(response.body ?? ''), finalHttps: response.finalHttps === true}
        : {kind: 'failed', error: (response.error ?? {kind: 'send', cause: 'publisher error'}) as unknown as DoiHttpError};
      return finish(context, work, work.resolver, publisher);
    },
    async inspect_doi_preview(context) {
      const request = object(context.payload), work = typeof request.workId === 'string' ? await read(context, 'id', request.workId) : await read(context, 'request', string(request.requestId));
      if (work === null) return {status: 'missing'};
      // Active persisted work has no proof whether HTTP was sent. A live Core
      // owner can join it; a fresh owner reports unknown without resending.
      return {status: work.state, workId: work.workId, fingerprint: work.fingerprint,
        ...(work.state === 'succeeded' ? {value: work.value} : work.state === 'failed' ? {error: work.error} : {})};
    },
  };
}
