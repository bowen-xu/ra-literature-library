import {
  BackendFailure,
  type DataValue,
  type JsonValue,
  type OperationContext,
  type OperationHandler,
} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {
  attachmentRejectionCode,
  attachmentRejectionMessage,
  prepareAttachment,
} from './attachments.mts';
import {
  finishDuplicateDecision,
  prepareDuplicateDecision,
} from './duplicate-decisions.mts';
import {assertNalCacheV1Safe, decodeNalContent, decodeStoredNalRow, prepareNalSavePlan} from './nal-query-backend.mts';
import {createLiteratureBibliographyHandlers} from './plugin-backend-bibliography.mts';
import {createLiteratureAiCandidateHandlers} from './plugin-backend-ai-candidates.mts';
import {createLiteratureAiTaskHandlers} from './plugin-backend-ai-tasks.mts';
import {createPaperContextOperationHandlers} from './plugin-backend-paper-context.mts';
import {createLiteratureReadingNoteHandlers} from './plugin-backend-reading-notes.mts';
import {createLiteratureStructuredHandlers} from './plugin-backend-structured.mts';
import {createLiteratureAnalysisWorkflowHandlers} from './plugin-backend-analysis-workflow.mts';
import {createLiteratureBrowserCaptureHandlers} from './plugin-backend-browser-capture.mts';
import {createLiteratureContextSourceHandlers} from './plugin-backend-context-source.mts';
import {createLiteratureCatalogHandlers} from './plugin-backend-catalog.mts';
import {createLiteratureEvidenceHandlers} from './plugin-backend-evidence.mts';
import {createLiteratureAlgorithmHandlers} from './plugin-backend-algorithms.mts';
import {createLiteratureIdentityHandlers} from './plugin-backend-identity.mts';
import {createLiteratureIoHandlers} from './plugin-backend-io.mts';
import {createLiteratureDoiWorkHandlers} from './plugin-backend-doi-work.mts';
import {createLiteratureWordModelHandlers} from './plugin-backend-word-model.mts';
import {createLiteratureKnowledgeHandlers} from './plugin-backend-knowledge.mts';
import {createLiteratureMergeAndCaptureHandlers} from './plugin-backend-merge-capture.mts';
import {createLiteratureMetadataHandlers} from './plugin-backend-metadata.mts';
import {createLiteratureNalAndConceptHandlers} from './plugin-backend-nal-concepts.mts';
import {createLiteratureResearchHandlers} from './plugin-backend-research.mts';
import {createLiteratureResearchExportHandlers} from './plugin-backend-research-export.mts';
import {createLiteratureRetrievalHandlers} from './plugin-backend-retrieval.mts';
import {createLiteratureSessionHandlers} from './plugin-backend-session.mts';
import {createLiteratureSubmissionHandlers} from './plugin-backend-submission.mts';

type Row = readonly DataValue[];

const textParam = (value: string): DataValue => ({kind: 'text', value});
const optionalTextParam = (value: string | null): DataValue =>
  value === null ? {kind: 'null', value: null} : {kind: 'text', value};
const integerParam = (value: bigint): DataValue => ({kind: 'integer', value});
const realParam = (value: number): DataValue => ({kind: 'real', value});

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

function requireOptionalString(record: {readonly [key: string]: JsonValue}, field: string, message: string): string | null {
  const value = record[field];
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new BackendFailure('invalid_input', message);
  return value;
}

function requireFiniteNumber(record: {readonly [key: string]: JsonValue}, field: string, message: string): number {
  const value = record[field];
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new BackendFailure('invalid_input', message);
  return value;
}

function requireIntegerNumber(record: {readonly [key: string]: JsonValue}, field: string, message: string): number {
  const value = record[field];
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw new BackendFailure('invalid_input', message);
  return value;
}

function requireI32(record: {readonly [key: string]: JsonValue}, field: string, message: string): number {
  const value = requireIntegerNumber(record, field, message);
  if (value < -2147483648 || value > 2147483647) throw new BackendFailure('invalid_input', message);
  return value;
}

function storageShapeError(detail: string): BackendFailure {
  return new BackendFailure('storage_error', `文献数据库行格式无效：${detail}`);
}

function rowText(row: Row, index: number, group: string): string {
  const value = row[index];
  if (value?.kind !== 'text') throw storageShapeError(`${group}[${index}] requires text`);
  return value.value;
}

function rowOptionalText(row: Row, index: number, group: string): string | null {
  const value = row[index];
  if (value?.kind === 'null') return null;
  if (value?.kind !== 'text') throw storageShapeError(`${group}[${index}] requires text or null`);
  return value.value;
}

function rowInteger(row: Row, index: number, group: string): bigint {
  const value = row[index];
  if (value?.kind !== 'integer') throw storageShapeError(`${group}[${index}] requires integer`);
  return value.value;
}

function rowReal(row: Row, index: number, group: string): number {
  const value = row[index];
  if (value?.kind === 'real') return value.value;
  if (value?.kind === 'integer') return Number(value.value);
  throw storageShapeError(`${group}[${index}] requires real`);
}

async function readStoredNalQuery(context: OperationContext): Promise<JsonValue> {
  const rows = await context.read('nal-query-read');
  const row = rows[0];
  if (row === undefined || rows.length !== 1 || row.length !== 4) {
    throw new BackendFailure('storage_error', '查询集合结果不符合固定列类型。');
  }
  return decodeStoredNalRow(
    rowInteger(row, 0, 'nal-query'),
    rowText(row, 1, 'nal-query'),
    rowOptionalText(row, 2, 'nal-query'),
    rowInteger(row, 3, 'nal-query') !== 0n,
  );
}

export function createLiteratureBackendHandlers(): Readonly<Record<string, OperationHandler>> {
  return {
    ...createLiteratureResearchHandlers(),
    ...createLiteratureEvidenceHandlers(),
    ...createLiteratureCatalogHandlers(),
    ...createLiteratureBibliographyHandlers(),
    ...createLiteratureAiCandidateHandlers(),
    ...createLiteratureAiTaskHandlers(),
    ...createPaperContextOperationHandlers(),
    ...createLiteratureReadingNoteHandlers(),
    ...createLiteratureStructuredHandlers(),
    ...createLiteratureBrowserCaptureHandlers(),
    ...createLiteratureContextSourceHandlers(),
    ...createLiteratureMetadataHandlers(),
    ...createLiteratureNalAndConceptHandlers(),
    ...createLiteratureIoHandlers(),
    ...createLiteratureDoiWorkHandlers(),
    ...createLiteratureWordModelHandlers(),
    ...createLiteratureMergeAndCaptureHandlers(),
    ...createLiteratureKnowledgeHandlers(),
    ...createLiteratureIdentityHandlers(),
    ...createLiteratureAlgorithmHandlers(),
    ...createLiteratureResearchExportHandlers(),
    ...createLiteratureRetrievalHandlers(),
    ...createLiteratureAnalysisWorkflowHandlers(),
    ...createLiteratureSessionHandlers(),
    ...createLiteratureSubmissionHandlers(),
    async rename_runtime_literature_attachment(context) {
      const record = requireObject(context.payload, '附件改名请求无效。');
      const itemId = requireString(record, 'itemId', '文献标识无效。');
      const attachmentId = requireString(record, 'attachmentId', '附件标识无效。');
      const displayName = requireString(record, 'displayName', '附件名称无效。');
      const prepared = prepareAttachment({kind: 'rename', request: {itemId, attachmentId, displayName}});
      if (prepared.status === 'rejected') {
        throw new BackendFailure(attachmentRejectionCode(prepared.reason), attachmentRejectionMessage(prepared.reason));
      }
      if (prepared.plan.kind !== 'rename') throw new BackendFailure('storage_error', '附件改名准备缺失。');
      const affected = await context.write('attachment-rename', [
        textParam(itemId),
        textParam(attachmentId),
        textParam(prepared.plan.displayName),
      ]);
      if (affected === 0n) throw new BackendFailure('not_found', '找不到文献或附件');
      return null;
    },

    async save_runtime_reading_state(context) {
      const record = requireObject(context.payload, '阅读位置保存请求无效。');
      const itemId = requireString(record, 'itemId', '文献标识无效。');
      const attachmentId = requireString(record, 'attachmentId', '附件标识无效。');
      const pageIndex = requireI32(record, 'pageIndex', '阅读页码无效。');
      const zoom = requireFiniteNumber(record, 'zoom', '阅读缩放比例无效。');
      const viewStateJson = requireOptionalString(record, 'viewStateJson', '阅读位置不是有效的 ReaderViewStateV2');
      const prepared = prepareAttachment({
        kind: 'saveReadingState',
        request: {itemId, attachmentId, pageIndex, zoom, viewStateJson},
      });
      if (prepared.status === 'rejected') {
        throw new BackendFailure(attachmentRejectionCode(prepared.reason), attachmentRejectionMessage(prepared.reason));
      }
      if (prepared.plan.kind !== 'saveReadingState') throw new BackendFailure('storage_error', '阅读状态准备缺失。');
      await context.write('attachment-reading-state-save', [
        textParam(itemId),
        textParam(attachmentId),
        integerParam(BigInt(pageIndex)),
        realParam(prepared.plan.boundedZoom),
        optionalTextParam(viewStateJson),
      ]);
      return null;
    },

    async get_runtime_reading_state(context) {
      const record = requireObject(context.payload, '阅读位置读取请求无效。');
      const itemId = requireString(record, 'itemId', '文献标识无效。');
      const attachmentId = requireString(record, 'attachmentId', '附件标识无效。');
      const rows = await context.read('attachment-reading-state-get', [textParam(itemId), textParam(attachmentId)]);
      const row = rows[0];
      if (row === undefined) return null;
      if (row.length !== 3) throw storageShapeError('reading-state');
      const rawPage = rowInteger(row, 0, 'reading-state');
      if (rawPage < -2147483648n || rawPage > 2147483647n) throw storageShapeError('reading-state pageIndex i32');
      const zoom = rowReal(row, 1, 'reading-state');
      if (!Number.isFinite(zoom)) throw storageShapeError('reading-state zoom');
      return {
        pageIndex: Number(rawPage),
        zoom,
        viewStateJson: rowOptionalText(row, 2, 'reading-state'),
      };
    },

    async runtime_attachment_is_indexed(context) {
      const record = requireObject(context.payload, '附件索引查询请求无效。');
      const attachmentId = requireString(record, 'attachmentId', '附件标识无效。');
      const rows = await context.read('attachment-is-indexed', [textParam(attachmentId)]);
      const row = rows[0];
      if (row === undefined || row.length !== 1) throw storageShapeError('is-indexed');
      return rowInteger(row, 0, 'is-indexed') !== 0n;
    },

    async index_runtime_attachment_text(context) {
      const record = requireObject(context.payload, '附件全文索引请求无效。');
      const itemId = requireString(record, 'itemId', '文献标识无效。');
      const attachmentId = requireString(record, 'attachmentId', '附件标识无效。');
      const rawPages = record.pages;
      if (!Array.isArray(rawPages)) throw new BackendFailure('invalid_input', '附件页面文本列表无效。');
      const pages: {readonly pageIndex: number; readonly text: string}[] = [];
      for (const entry of rawPages) {
        const page = requireObject(entry, '附件页面文本项无效。');
        pages.push({
          pageIndex: requireI32(page, 'pageIndex', '附件页码无效。'),
          text: requireString(page, 'text', '附件页面文本无效。'),
        });
      }
      await context.write('attachment-index-job-running', [textParam(attachmentId), integerParam(BigInt(pages.length))]);
      await context.write('attachment-index-pages-delete', [textParam(attachmentId)]);
      for (const page of pages) {
        await context.write('attachment-index-page-insert', [
          textParam(attachmentId),
          integerParam(BigInt(page.pageIndex)),
          textParam(page.text),
        ]);
      }
      await context.write('attachment-index-fts', [textParam(itemId)]);
      await context.write('attachment-index-job-completed', [textParam(attachmentId)]);
      return null;
    },

    async read_runtime_nal_query_collections(context) {
      requireObject(context.payload, '查询集合读取请求无效。');
      return readStoredNalQuery(context);
    },

    async save_runtime_nal_query_collections(context) {
      const record = requireObject(context.payload, '查询集合保存请求无效。');
      const expectedRevision = requireIntegerNumber(record, 'expectedRevision', '查询集合修订版本无效。');
      if (expectedRevision < 0) throw new BackendFailure('invalid_input', '查询集合修订版本无效。');
      if (!Object.hasOwn(record, 'value')) throw new BackendFailure('invalid_input', '关系数据结构无效');
      const content = decodeNalContent(record.value);
      const plan = prepareNalSavePlan(content);
      // An omitted preliminary read must not let a direct save overwrite a
      // cache that v1 could not have transported without loss. The revision
      // predicate preserves the existing stale-CAS error precedence.
      const current = await context.read('nal-query-cache-before-save', [integerParam(BigInt(expectedRevision))]);
      if (current[0] !== undefined) assertNalCacheV1Safe(rowOptionalText(current[0], 0, 'nal-query-cache-before-save'));
      const affected = await context.write('nal-query-save', [
        textParam(plan.definitionsJson),
        optionalTextParam(plan.cacheJson),
        integerParam(plan.legacyImported ? 1n : 0n),
        integerParam(BigInt(expectedRevision)),
      ]);
      if (affected !== 1n) {
        throw new BackendFailure('invalid_input', '查询集合已变化，请重试', {
          queryErrorKind: 'nal_query_cas_conflict',
          queryExpectedRevision: expectedRevision,
          queryOutcome: {status: 'rolledBack'},
        });
      }
      return readStoredNalQuery(context);
    },

    async list_runtime_duplicate_candidates(context) {
      requireObject(context.payload, '重复候选列表请求无效。');
      const rows = await context.read('duplicate-candidates-list');
      return rows.map(row => {
        if (row.length !== 7) throw storageShapeError('duplicate-candidates');
        const confidence = rowReal(row, 6, 'duplicate-candidates');
        if (!Number.isFinite(confidence)) throw storageShapeError('duplicate-candidates confidence');
        return {
          id: rowText(row, 0, 'duplicate-candidates'),
          leftItemId: rowText(row, 1, 'duplicate-candidates'),
          leftTitle: rowText(row, 2, 'duplicate-candidates'),
          rightItemId: rowText(row, 3, 'duplicate-candidates'),
          rightTitle: rowText(row, 4, 'duplicate-candidates'),
          reason: rowText(row, 5, 'duplicate-candidates'),
          confidence,
        };
      });
    },

    async list_runtime_merge_operations(context) {
      requireObject(context.payload, '合并历史列表请求无效。');
      const rows = await context.read('duplicate-merge-history');
      return rows.map(row => {
        if (row.length !== 7) throw storageShapeError('merge-operations');
        return {
          id: rowText(row, 0, 'merge-operations'),
          survivorItemId: rowText(row, 1, 'merge-operations'),
          survivorTitle: rowText(row, 2, 'merge-operations'),
          mergedItemId: rowText(row, 3, 'merge-operations'),
          mergedTitle: rowText(row, 4, 'merge-operations'),
          state: rowText(row, 5, 'merge-operations'),
          createdAt: rowText(row, 6, 'merge-operations'),
        };
      });
    },

    async decide_runtime_duplicate_candidate(context) {
      const record = requireObject(context.payload, '重复项审核请求无效。');
      const candidateId = requireString(record, 'candidateId', '重复候选标识无效。');
      const decision = requireString(record, 'decision', '重复审核决定无效。');
      const prepared = prepareDuplicateDecision({candidateId, decision});
      if (prepared.kind === 'rejected') {
        throw new BackendFailure(prepared.error.code, prepared.error.message);
      }
      const affected = await context.write('duplicate-candidate-decide', [
        textParam(candidateId),
        textParam(decision),
      ]);
      const finished = finishDuplicateDecision({request: {candidateId, decision}, affectedRows: affected});
      if (finished.kind === 'rejected') {
        throw new BackendFailure(finished.error.code, finished.error.message);
      }
      return null;
    },

    async list_runtime_literature_notes(context) {
      const record = requireObject(context.payload, '文献笔记列表请求无效。');
      const paperId = requireString(record, 'paperId', '文献标识无效。').trim();
      const excludedRows = await context.read('literature-note-excluded-reading-pages', [textParam(paperId)]);
      const excludePageIds = excludedRows.map(row => rowText(row, 0, 'literature-note-excluded-reading-pages'));
      return context.callParticipant('core.notes', 'listDerivedPages', {
        targetKind: 'paper',
        targetId: paperId,
        excludePageIds,
      });
    },

    async create_runtime_literature_note(context) {
      const record = requireObject(context.payload, '创建文献笔记请求无效。');
      const paperId = requireString(record, 'paperId', '文献标识无效。').trim();
      const rows = await context.read('literature-note-item-title', [textParam(paperId)]);
      const row = rows[0];
      if (row === undefined) {
        throw new BackendFailure('not_found', '找不到对应的文献条目。');
      }
      const title = rowText(row, 0, 'literature-note-item-title');
      return context.callParticipant('core.notes', 'createDerivedPage', {
        targetKind: 'paper',
        targetId: paperId,
        labelSnapshot: title,
        title: '文献笔记',
      });
    },
  };
}
