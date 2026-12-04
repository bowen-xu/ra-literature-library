import {randomUUID} from 'node:crypto';
import {
  BackendFailure,
  type DataValue,
  type JsonValue,
  type OperationContext,
  type OperationHandler,
} from '../../.dependencies/sdk/web/workbench-backend-sdk/lib/plugin-backend.js';
import {prepareCatalogSave} from './catalog-save.mts';
import {
  DOI_ACCEPT,
  DOI_RESPONSE_LIMIT,
  HTML_RESPONSE_LIMIT,
  finishDoi,
  needsPublisher,
  prepareDoi,
  resolverError,
  type DoiHttpError,
  type PublisherOutcome,
} from './doi-metadata.mts';
import {finishImportState} from './import-jobs.mts';
import {diffMetadata, type MetadataItem} from './metadata.mts';
import {decodePdfImportCandidate, preparePdfImportHeader, type PdfImportCandidate} from './pdf-import.mts';
import {
  cleanDoiValue,
  decodeCatalogDraft,
  persistCatalogPlan,
  prepareDoiField,
  readCatalogItem,
  readImportJob,
} from './plugin-backend-catalog.mts';

type Row = readonly DataValue[];
type JsonObject = {readonly [key: string]: JsonValue};

const PDF_MAGIC_BASE64 = Buffer.from('%PDF-').toString('base64');
const MAX_PDF_ATTACHMENT_BYTES = 128 * 1024 * 1024;
const PUBLISHER_ACCEPT = 'text/html,application/xhtml+xml';

const textParam = (value: string): DataValue => ({kind: 'text', value});
const optTextParam = (value: string | null): DataValue =>
  value === null ? {kind: 'null', value: null} : {kind: 'text', value};
const intParam = (value: bigint): DataValue => ({kind: 'integer', value});
const realParam = (value: number): DataValue => ({kind: 'real', value});

const isObj = (v: JsonValue | undefined): v is JsonObject =>
  v !== null && typeof v === 'object' && !Array.isArray(v);
const reqObj = (v: JsonValue | undefined, msg: string): JsonObject => {
  if (!isObj(v)) throw new BackendFailure('invalid_input', msg);
  return v;
};
const reqStr = (r: JsonObject, k: string, msg: string): string => {
  const v = r[k]; if (typeof v !== 'string') throw new BackendFailure('invalid_input', msg); return v;
};
const optStr = (r: JsonObject, k: string, msg: string): string | null => {
  const v = r[k]; if (v === undefined || v === null) return null;
  if (typeof v !== 'string') throw new BackendFailure('invalid_input', msg); return v;
};
const rowText = (row: Row, i: number, g: string): string => {
  const v = row[i]; if (v?.kind !== 'text') throw new BackendFailure('storage_error', `数据行格式无效：${g}[${i}]`); return v.value;
};
const rowInt = (row: Row, i: number, g: string): bigint => {
  const v = row[i]; if (v?.kind !== 'integer') throw new BackendFailure('storage_error', `数据行格式无效：${g}[${i}]`); return v.value;
};
const rowBool = (rows: readonly Row[], g: string): boolean => {
  const row = rows[0]; if (row === undefined) return false; return rowInt(row, 0, g) !== 0n;
};

async function importPdfIntoItem(
  context: OperationContext,
  itemId: string,
  sourcePath: string,
): Promise<JsonObject> {
  if (!rowBool(await context.read('attachment-active-parent', [textParam(itemId)]), 'attachment-active-parent')) {
    throw new BackendFailure('not_found', '找不到文献或附件');
  }
  let imported: JsonValue;
  try {
    imported = await context.callParticipant('core.content-objects', 'importExternalFile', {
      sourcePath,
      mimeType: 'application/pdf',
      maxBytes: MAX_PDF_ATTACHMENT_BYTES,
      requirePrefixBase64: PDF_MAGIC_BASE64,
    });
  } catch (cause) {
    if (cause instanceof BackendFailure && cause.code === 'invalid_file_format') {
      throw new BackendFailure('invalid_input', '文件不是有效的 PDF 文档');
    }
    throw cause;
  }
  if (!isObj(imported) || typeof imported.sha256 !== 'string' || typeof imported.byteSize !== 'number' || typeof imported.fileName !== 'string') {
    throw new BackendFailure('storage_error', 'PDF 内容对象导入返回格式无效');
  }
  const sha256 = imported.sha256;
  if (rowBool(await context.read('attachment-same-item-hash', [textParam(itemId), textParam(sha256)]), 'attachment-same-item-hash')) {
    throw new BackendFailure('conflict', '该文献已关联相同的 PDF 附件');
  }
  const attachmentId = randomUUID();
  const displayName = imported.fileName || 'attachment.pdf';
  await context.write('attachment-insert', [
    textParam(attachmentId), textParam(itemId), textParam(sha256), textParam(displayName), textParam(sourcePath),
  ]);
  const otherRows = await context.read('attachment-other-items', [textParam(sha256), textParam(itemId)]);
  for (const row of otherRows) {
    const otherId = rowText(row, 0, 'attachment-other-items');
    await context.write('catalog-save-duplicate-insert', [
      textParam(randomUUID()), textParam(itemId), textParam(otherId), textParam('pdf_sha256'), realParam(1.0),
    ]);
  }
  return {
    id: attachmentId,
    itemId,
    contentSha256: sha256,
    displayName,
    mimeType: 'application/pdf',
    byteSize: imported.byteSize,
    sourcePath,
    createdAt: new Date().toISOString(),
  };
}

export function createLiteratureIoHandlers(): Readonly<Record<string, OperationHandler>> {
  return {
    async attach_runtime_pdf_path(context) {
      const r = reqObj(context.payload, '附加 PDF 请求无效');
      const itemId = reqStr(r, 'itemId', '文献标识无效').trim();
      const sourcePath = reqStr(r, 'path', 'PDF 文件路径无效').trim();
      if (itemId.length === 0 || sourcePath.length === 0) throw new BackendFailure('invalid_input', '文献标识或文件路径不能为空');
      return importPdfIntoItem(context, itemId, sourcePath);
    },

    async reveal_runtime_attachments_in_file_manager(context) {
      const r = reqObj(context.payload, '定位附件请求无效');
      const rawIds = r.attachmentIds;
      if (!Array.isArray(rawIds) || rawIds.length === 0 || rawIds.length > 50 || rawIds.some(x => typeof x !== 'string')) {
        throw new BackendFailure('invalid_input', '附件标识列表无效');
      }
      const sha256s: string[] = [];
      for (const attachmentId of rawIds as string[]) {
        const rows = await context.read('attachment-content-sha', [textParam(attachmentId)]);
        const row = rows[0];
        if (row === undefined) throw new BackendFailure('not_found', '找不到文献或附件');
        sha256s.push(rowText(row, 0, 'attachment-content-sha'));
      }
      await context.callParticipant('core.os', 'revealContentObjects', {sha256s});
      return null;
    },

    async start_runtime_pdf_import(context) {
      const r = reqObj(context.payload, 'PDF 批量导入请求无效');
      const rawCandidates = r.candidates;
      if (!Array.isArray(rawCandidates)) throw new BackendFailure('invalid_input', 'PDF 候选列表无效');
      const candidates = rawCandidates as unknown as readonly PdfImportCandidate[];
      const header = preparePdfImportHeader(candidates);
      if (header.status === 'rejected') throw new BackendFailure('invalid_input', '未选择任何 PDF 文件');

      const jobId = randomUUID();
      await context.write('pdf-import-create-header', [textParam(jobId), intParam(BigInt(header.entries.length))]);
      const resultEntries: {readonly resultId: string; readonly rawInput: string}[] = [];
      for (const entry of header.entries) {
        const resultId = randomUUID();
        await context.write('import-jobs-insert-pending', [
          textParam(resultId), textParam(jobId), textParam(entry.inputLabel), textParam(entry.rawInput),
        ]);
        resultEntries.push({resultId, rawInput: entry.rawInput});
      }
      await context.write('pdf-import-mark-running', [textParam(jobId)]);

      for (const entry of resultEntries) {
        try {
          const decoded = decodePdfImportCandidate(entry.rawInput);
          const candidatePath = decoded.candidate.path.trim();
          const imported = await context.callParticipant('core.content-objects', 'importExternalFile', {
            sourcePath: candidatePath,
            mimeType: 'application/pdf',
            maxBytes: MAX_PDF_ATTACHMENT_BYTES,
            requirePrefixBase64: PDF_MAGIC_BASE64,
          });
          if (!isObj(imported) || typeof imported.sha256 !== 'string' || typeof imported.fileName !== 'string') {
            throw new BackendFailure('storage_error', 'PDF 内容对象导入返回格式无效');
          }
          const draft = decodeCatalogDraft(decoded.candidate.draft as unknown as JsonValue);
          const outcome = prepareCatalogSave({draft, doi: prepareDoiField(draft.doi)});
          if (outcome.kind === 'rejected') {
            const msg = outcome.reason.kind === 'emptyTitle' ? '标题不能为空' : `不支持的文献类型：${outcome.reason.itemType}`;
            await context.write('import-jobs-result', [textParam(entry.resultId), textParam('failed'), optTextParam(null), optTextParam(msg)]);
          } else {
            const itemId = await persistCatalogPlan(context, outcome.plan);
            const attachmentId = randomUUID();
            await context.write('attachment-insert', [
              textParam(attachmentId), textParam(itemId), textParam(imported.sha256),
              textParam(imported.fileName || 'attachment.pdf'), textParam(candidatePath),
            ]);
            const otherRows = await context.read('attachment-other-items', [textParam(imported.sha256), textParam(itemId)]);
            for (const row of otherRows) {
              await context.write('catalog-save-duplicate-insert', [
                textParam(randomUUID()), textParam(itemId), textParam(rowText(row, 0, 'attachment-other-items')),
                textParam('pdf_sha256'), realParam(1.0),
              ]);
            }
            await context.write('import-jobs-result', [textParam(entry.resultId), textParam('imported'), optTextParam(itemId), optTextParam(null)]);
          }
        } catch (cause) {
          const msg = cause instanceof BackendFailure
            ? (cause.code === 'invalid_file_format' ? '文件不是有效的 PDF 文档' : cause.message)
            : (cause instanceof Error ? cause.message : String(cause));
          await context.write('import-jobs-result', [textParam(entry.resultId), textParam('failed'), optTextParam(null), optTextParam(msg)]);
        }
        await context.write('pdf-import-progress', [textParam(jobId)]);
      }

      const countRows = await context.read('import-jobs-counts', [textParam(jobId)]);
      const counts = countRows[0];
      const importedCount = counts === undefined ? 0 : Number(rowInt(counts, 0, 'import-jobs-counts'));
      const failedCount = counts === undefined ? 0 : Number(rowInt(counts, 1, 'import-jobs-counts'));
      await context.write('import-jobs-finish', [textParam(jobId), textParam(finishImportState(importedCount, failedCount))]);
      return readImportJob(context, jobId);
    },

    async preview_runtime_doi_metadata(context) {
      const r = reqObj(context.payload, 'DOI 元数据预览请求无效');
      const rawDoi = reqStr(r, 'doi', 'DOI 不能为空');
      const itemId = optStr(r, 'itemId', '文献标识无效');
      const resolverBase = optStr(r, 'resolverBaseUrl', '解析服务地址无效');
      if (rawDoi.trim() === '') throw new BackendFailure('invalid_input', 'DOI 不能为空');
      const cleaned = cleanDoiValue(rawDoi);
      if (cleaned === null) throw new BackendFailure('invalid_input', '未识别到有效 DOI，请检查输入内容');
      const normalizedDoi = cleaned.toLowerCase();

      const jobId = randomUUID();
      const resultId = randomUUID();
      await context.write('import-jobs-create-header', [textParam(jobId), textParam('doi'), intParam(1n)]);
      await context.write('import-jobs-insert-pending', [textParam(resultId), textParam(jobId), textParam(normalizedDoi), textParam(rawDoi)]);

      const targetUrl = resolverBase !== null ? `${resolverBase.replace(/\/+$/u, '')}/${normalizedDoi}` : `https://doi.org/${normalizedDoi}`;
      const resolverReply = await context.callParticipant('core.http', 'getMetadata', {
        url: targetUrl, accept: DOI_ACCEPT, maxBytes: DOI_RESPONSE_LIMIT,
      });
      if (!isObj(resolverReply) || resolverReply.ok !== true) {
        const errObj = (isObj(resolverReply) && isObj(resolverReply.error) ? resolverReply.error : {kind: 'send', cause: 'HTTP error'}) as unknown as DoiHttpError;
        const msg = `DOI 元数据请求失败：${resolverError(errObj).message}`;
        await context.write('doi-preview-result-failed', [textParam(resultId), textParam(msg)]);
        await context.write('import-jobs-finish', [textParam(jobId), textParam(finishImportState(0, 1))]);
        throw new BackendFailure('connector_error', msg, {jobId, resultId});
      }

      let prepared;
      try {
        prepared = prepareDoi(normalizedDoi, String(resolverReply.contentType ?? ''), String(resolverReply.body ?? ''));
      } catch (cause) {
        const msg = `DOI 元数据请求失败：${cause instanceof Error ? cause.message : String(cause)}`;
        await context.write('doi-preview-result-failed', [textParam(resultId), textParam(msg)]);
        await context.write('import-jobs-finish', [textParam(jobId), textParam(finishImportState(0, 1))]);
        throw new BackendFailure('connector_error', msg, {jobId, resultId});
      }

      let publisher: PublisherOutcome | null = null;
      if (needsPublisher(prepared)) {
        const pubReply = await context.callParticipant('core.http', 'getMetadata', {
          url: targetUrl, accept: PUBLISHER_ACCEPT, maxBytes: HTML_RESPONSE_LIMIT,
        });
        publisher = isObj(pubReply) && pubReply.ok === true
          ? {kind: 'html', body: String(pubReply.body ?? ''), finalHttps: pubReply.finalHttps === true}
          : {kind: 'failed', error: (isObj(pubReply) && isObj(pubReply.error) ? pubReply.error : {kind: 'send', cause: 'publisher error'}) as unknown as DoiHttpError};
      }
      const translation = finishDoi(prepared, publisher);

      let current: MetadataItem | null = null;
      let currentNormalizedDoi: string | null = null;
      if (itemId !== null) {
        const loaded = await readCatalogItem(context, itemId, false);
        if (loaded === null) throw new BackendFailure('not_found', '找不到文献或附件');
        current = loaded as unknown as MetadataItem;
        currentNormalizedDoi = cleanDoiValue(String((loaded as JsonObject).doi ?? ''))?.toLowerCase() ?? null;
      }
      const candidateId = randomUUID();
      const draft = {...translation.draft, id: itemId};
      const diffs = diffMetadata(current, draft, currentNormalizedDoi, normalizedDoi);
      await context.write('doi-preview-candidate-insert', [
        textParam(candidateId), optTextParam(itemId), textParam(translation.sourceKind),
        textParam(normalizedDoi), textParam(JSON.stringify(draft)), textParam(translation.rawPayload),
        textParam(resultId),
      ]);
      await context.write('doi-preview-job-queued', [textParam(jobId)]);
      return {
        id: candidateId,
        importJobId: jobId,
        itemId,
        sourceKind: translation.sourceKind,
        sourceReference: normalizedDoi,
        draft: draft as unknown as JsonValue,
        diffs: diffs as unknown as JsonValue,
        warnings: translation.warnings as unknown as JsonValue,
      };
    },
  };
}
