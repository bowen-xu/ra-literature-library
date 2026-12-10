import {createHash} from 'node:crypto';
import {BackendFailure, type DataValue, type JsonValue, type OperationContext, type OperationHandler} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {buildPaperContext} from './paper-context.mts';
import type {StatementSpec} from './plugin-data-declaration.mts';

type Row = readonly DataValue[];

const text = {dataType: 'text' as const, nullable: false};
const int = {dataType: 'integer' as const, nullable: false};

export const LITERATURE_PAPER_CONTEXT_STATEMENTS: readonly StatementSpec[] = [
  {id: 'paper-context-attachments-paper-exists', path: 'data/paper-context-attachments-paper-exists.v1.sql', access: 'read', parameters: [text], columns: [int]},
  {id: 'paper-context-attachments-all', path: 'data/paper-context-attachments-all.v1.sql', access: 'read', parameters: [text], columns: [text, text, text]},
  {id: 'paper-context-attachments-exact', path: 'data/paper-context-attachments-exact.v1.sql', access: 'read', parameters: [text, text], columns: [text, text, text]},
];

function rowText(row: Row, index: number, label: string): string {
  const cell = row[index];
  if (cell?.kind !== 'text') throw new BackendFailure('storage_error', `文献上下文行格式无效：${label}[${index}]`);
  return cell.value;
}

function rowPresent(row: Row | undefined): boolean {
  const cell = row?.[0];
  return cell?.kind === 'integer' && cell.value !== 0n;
}

export function createPaperContextOperationHandlers(): Readonly<Record<string, OperationHandler>> {
  return {
    async prepare_runtime_paper_reading_context(context: OperationContext): Promise<JsonValue> {
      const rawPayload = context.payload;
      if (rawPayload === null || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) {
        throw new BackendFailure('invalid_input', '文献阅读上下文准备请求无效。');
      }
      const payload = rawPayload as Readonly<Record<string, JsonValue>>;
      const paperId = typeof payload.paperId === 'string' ? payload.paperId.trim() : '';
      if (paperId.length === 0) throw new BackendFailure('invalid_input', '文献标识无效。');
      const rawIds = payload.attachmentIds;
      if (!Array.isArray(rawIds) || rawIds.some(id => typeof id !== 'string')) {
        throw new BackendFailure('invalid_input', '附件标识列表无效。');
      }
      const attachmentIds = (rawIds as string[]).map(id => id.trim());
      if (attachmentIds.length > 8 || attachmentIds.some(id => id.length === 0) || new Set(attachmentIds).size !== attachmentIds.length) {
        throw new BackendFailure('invalid_input', '请选择 1–8 个不同的来源文件。');
      }
      const existsRows = await context.read('paper-context-attachments-paper-exists', [{kind: 'text', value: paperId}]);
      if (!rowPresent(existsRows[0])) {
        throw new BackendFailure('not_found', '找不到对应的文献条目。');
      }
      const selected: {id: string; displayName: string; contentSha256: string}[] = [];
      if (attachmentIds.length === 0) {
        const rows = await context.read('paper-context-attachments-all', [{kind: 'text', value: paperId}]);
        for (const row of rows.slice(0, 8)) {
          selected.push({
            id: rowText(row, 0, 'paper-context-attachments-all'),
            displayName: rowText(row, 1, 'paper-context-attachments-all'),
            contentSha256: rowText(row, 2, 'paper-context-attachments-all'),
          });
        }
      } else {
        for (const attachmentId of attachmentIds) {
          const rows = await context.read('paper-context-attachments-exact', [
            {kind: 'text', value: attachmentId},
            {kind: 'text', value: paperId},
          ]);
          const row = rows[0];
          if (row === undefined) {
            throw new BackendFailure('not_found', `找不到文献附件 ${attachmentId}。`);
          }
          selected.push({
            id: rowText(row, 0, 'paper-context-attachments-exact'),
            displayName: rowText(row, 1, 'paper-context-attachments-exact'),
            contentSha256: rowText(row, 2, 'paper-context-attachments-exact'),
          });
        }
      }

      const attachmentsWithParse: {
        readonly id: string;
        readonly displayName: string;
        readonly contentSha256: string;
        readonly parse: {readonly id: string; readonly jsonContent: unknown} | null;
        readonly hasStaleParse: boolean;
      }[] = [];

      for (const att of selected) {
        const reply = await context.callParticipant('core.docling', 'latestParse', {
          attachmentId: att.id,
          contentSha256: att.contentSha256,
          includeJson: true,
        });
        const record = reply !== null && typeof reply === 'object' && !Array.isArray(reply)
          ? reply as Readonly<Record<string, JsonValue>>
          : null;
        const rawParse = record?.parse;
        const parseRecord = rawParse !== null && rawParse !== undefined && typeof rawParse === 'object' && !Array.isArray(rawParse)
          ? rawParse as Readonly<Record<string, JsonValue>>
          : null;
        const parse = parseRecord !== null && typeof parseRecord.id === 'string'
          ? {id: parseRecord.id, jsonContent: parseRecord.jsonContent ?? null}
          : null;
        attachmentsWithParse.push({
          id: att.id,
          displayName: att.displayName,
          contentSha256: att.contentSha256,
          parse,
          hasStaleParse: record?.hasStaleParse === true,
        });
      }

      const built = buildPaperContext({paperId, attachments: attachmentsWithParse as never});
      return {
        attachmentStatuses: built.attachmentStatuses.map((status: {
          readonly attachmentId: string;
          readonly displayName: string;
          readonly contentSha256: string;
          readonly parseRunId: string | null;
          readonly parseStatus: string;
        }) => ({
          attachmentId: status.attachmentId,
          displayName: status.displayName,
          contentSha256: status.contentSha256,
          ...(status.parseRunId === null ? {} : {parseRunId: status.parseRunId}),
          parseStatus: status.parseStatus,
        })),
        contextItems: built.contextItems.map(item => ({
          id: item.id,
          paperId: item.paperId,
          attachmentId: item.attachmentId,
          contentSha256: item.contentSha256,
          parseRunId: item.parseRunId,
          rawRef: item.rawRef,
          kind: item.kind,
          ...(item.label === null ? {} : {label: item.label}),
          ...(item.pageIndex === null ? {} : {pageIndex: item.pageIndex}),
          regions: item.regions,
          ...(item.charspan === null ? {} : {charspan: [...item.charspan]}),
          ...(item.sourceTextHash === null ? {} : {sourceTextHash: item.sourceTextHash}),
          ...(item.text === null ? {} : {text: item.text}),
          ...(item.tableJson !== null && typeof item.tableJson === 'object' && 'some' in item.tableJson
            ? {tableJson: item.tableJson.some as JsonValue}
            : {}),
        })),
        imageRequests: built.imageRequests.map(req => ({
          contextItemId: req.contextItemId,
          attachmentId: req.attachmentId,
          pageIndex: req.pageIndex,
          regions: req.regions,
          ...(req.label === null ? {} : {label: req.label}),
        })),
        textItemCount: Number(built.textItemCount),
        tableItemCount: Number(built.tableItemCount),
        pictureItemCount: Number(built.pictureItemCount),
      } as unknown as JsonValue;
    },
    async read_context_structured_source(context: OperationContext): Promise<JsonValue> {
      const raw = context.payload;
      const body = raw !== null && typeof raw === 'object' && !Array.isArray(raw) && 'request' in raw
        ? (raw as Readonly<Record<string, JsonValue>>).request : raw;
      if (body === null || typeof body !== 'object' || Array.isArray(body)) {
        throw new BackendFailure('invalid_input', '结构化来源读取请求无效。');
      }
      const req = body as Readonly<Record<string, JsonValue>>;
      const rawId = typeof req.ownerId === 'string' ? req.ownerId : typeof req.paperId === 'string' ? req.paperId : '';
      const paperId = rawId.trim();
      const attachmentId = typeof req.attachmentId === 'string' ? req.attachmentId.trim() : '';
      const pageIndex = typeof req.pageIndex === 'number' && Number.isSafeInteger(req.pageIndex) && req.pageIndex >= 0
        ? req.pageIndex : null;
      if (!paperId || !attachmentId) throw new BackendFailure('invalid_input', '文献或附件标识无效。');
      const rows = await context.read('paper-context-attachments-exact', [
        {kind: 'text', value: attachmentId},
        {kind: 'text', value: paperId},
      ]);
      const row = rows[0];
      if (row === undefined) throw new BackendFailure('not_found', `找不到文献附件 ${attachmentId}。`);
      const displayName = rowText(row, 1, 'paper-context-attachments-exact');
      const contentSha256 = rowText(row, 2, 'paper-context-attachments-exact');
      const reply = await context.callParticipant('core.docling', 'latestParse', {
        attachmentId, contentSha256, includeJson: true,
      });
      const record = reply !== null && typeof reply === 'object' && !Array.isArray(reply)
        ? reply as Readonly<Record<string, JsonValue>> : null;
      const rawParse = record?.parse;
      const parseRecord = rawParse !== null && rawParse !== undefined && typeof rawParse === 'object' && !Array.isArray(rawParse)
        ? rawParse as Readonly<Record<string, JsonValue>> : null;
      if (parseRecord === null || typeof parseRecord.id !== 'string') {
        throw new BackendFailure('unavailable', '当前 PDF 尚未完成结构化解析。');
      }
      const built = buildPaperContext({
        paperId,
        attachments: [{id: attachmentId, displayName, contentSha256, parse: {id: parseRecord.id, jsonContent: parseRecord.jsonContent ?? null}, hasStaleParse: record?.hasStaleParse === true}] as never,
      });
      const items = built.contextItems.filter(item => pageIndex === null || item.pageIndex === pageIndex);
      const snapshotId = createHash('sha256').update(`${paperId}\0${attachmentId}\0${parseRecord.id}\0${contentSha256}`).digest('hex');
      return {
        snapshotId,
        value: {
          paperId,
          attachmentId,
          pageIndex,
          snapshotId,
          evidence: items.map(item => ({
            evidenceItemId: item.id,
            kind: item.kind,
            ...(item.label === null ? {} : {label: item.label}),
            ...(item.pageIndex === null ? {} : {pageIndex: item.pageIndex}),
            quoteExact: item.text ?? '',
          })),
        },
      } as unknown as JsonValue;
    },
  };
}
