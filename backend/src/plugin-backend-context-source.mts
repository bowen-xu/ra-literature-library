/** The context source this package provides to Agent sessions (plan 6.5, second slice): the
 * candidates of the context resource search over the library. Core asks with the query, in
 * place of reading the item and attachment tables as it used to, and keeps what is returned:
 * each PDF attachment of an item that is not in the trash whose title or attachment name
 * contains the query, without regard to case, the newest item first and by attachment identity
 * among its equals — the candidates the search always listed, at most sixty. Which items and
 * attachments exist and which are searchable is decided here; the content of a paper is still
 * read by Core. */
import {createHash} from 'node:crypto';
import type {ContextMetadataInputV1} from './sdk-contracts/context-metadata.mts';
import {decodeJsonValue} from '@research-assistant/workbench-backend-sdk/json-wire';
import {
  BackendFailure,
  type DataValue,
  type JsonValue,
  type OperationHandler,
} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {projectContextMetadata} from './context-metadata.mts';
import {contextFromPreview, previewIn} from './reading-submission.mts';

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
function rowNullableText(row: readonly DataValue[], index: number): string | null {
  const value = row[index];
  if (value?.kind === 'null') return null;
  if (value?.kind !== 'text') throw new BackendFailure('storage_error', `文献数据库行格式无效：column[${index}] requires nullable text`);
  return value.value;
}
function rowInteger(row: readonly DataValue[], index: number): bigint {
  const value = row[index];
  if (value?.kind !== 'integer') throw new BackendFailure('storage_error', `文献数据库行格式无效：column[${index}] requires integer`);
  return value.value;
}

export function createLiteratureContextSourceHandlers(): Readonly<Record<string, OperationHandler>> {
  return {
    async read_context_paper_metadata({payload, read}) {
      const request = requireObject(requireObject(payload, '元数据来源读取请求无效。').request, '元数据来源无效。');
      if (request.kind !== 'paperMetadata') throw new BackendFailure('unavailable', '这个包不提供这类上下文来源。');
      const resourceId = requireString(request, 'resourceId', '条目标识无效。');
      const headerRows = await read('context-metadata-header', [{kind: 'text', value: resourceId}]);
      if (headerRows.length === 0) throw new BackendFailure('not_found', '文献条目不存在或已移入回收站。');
      if (headerRows.length > 1) throw new BackendFailure('storage_error', '文献元数据记录重复。');
      let base: ContextMetadataInputV1['base'];
      try {
        base = decodeJsonValue(new TextEncoder().encode(rowText(headerRows[0]!, 0)));
      } catch {
        throw new BackendFailure('storage_error', '文献元数据基础记录不是有效 JSON。');
      }
      const creatorRows = await read('context-metadata-creators', [{kind: 'text', value: resourceId}]);
      const identifierRows = await read('context-metadata-identifiers', [{kind: 'text', value: resourceId}]);
      const decision = projectContextMetadata({
        paperId: resourceId,
        base,
        creators: creatorRows.map(row => [rowText(row, 0), rowText(row, 1)] as const),
        identifiers: identifierRows.map(row => [rowText(row, 0), rowText(row, 1)] as const),
      });
      if (decision.status !== 'projected') throw new BackendFailure('storage_error', '文献元数据投影无效。');
      return {
        sourceId: `paper:${resourceId}:metadata`,
        kind: 'paper',
        resourceId,
        revision: `sha256:${createHash('sha256').update(decision.bodyJson).digest('hex')}`,
        anchor: '{"content":"metadata"}',
        text: decision.bodyJson,
      };
    },
    async inventory_context_group({payload, read}) {
      const request = requireObject(requireObject(payload, '清单问询无效。').request, '清单问询无效。');
      if (request.question !== 'inventory' || request.kind !== 'paperGroup') throw new BackendFailure('invalid_input', '清单种类无效。');
      const resourceId = requireString(request, 'resourceId', '条目标识无效。');
      const rows = await read('catalog-context-pdf-inventory', [{kind: 'text', value: resourceId}]);
      return {kind: request.kind, resourceId, members: rows.map(row => ({id: rowText(row, 0), label: rowText(row, 1)}))};
    },
    async check_context_member_owner({payload, read}) {
      const request = requireObject(requireObject(payload, '成员归属问询无效。').request, '成员归属问询无效。');
      if (request.question !== 'memberOwner' || request.kind !== 'paperGroup') throw new BackendFailure('invalid_input', '成员归属种类无效。');
      const resourceId = requireString(request, 'resourceId', '条目标识无效。');
      const memberId = requireString(request, 'memberId', '成员标识无效。');
      const rows = await read('catalog-context-attachment-owner', [{kind: 'text', value: memberId}]);
      if (rows.length > 1) throw new BackendFailure('storage_error', '成员归属记录重复。');
      const allowed = rows.length === 0 || rowText(rows[0]!, 0) === resourceId;
      return {kind: request.kind, resourceId, memberId, allowed};
    },
    async read_context_note_owners({payload, read}) {
      const request = requireObject(requireObject(payload, '笔记归属问询无效。').request, '笔记归属问询无效。');
      if (request.question !== 'noteOwners' || request.kind !== 'paperGroup') throw new BackendFailure('invalid_input', '笔记归属种类无效。');
      if (request.blockId !== undefined) {
        const blockId = requireString(request, 'blockId', '块标识无效。');
        if (request.readingSource === true) {
          const rows = await read('catalog-context-reading-source', [{kind: 'text', value: blockId}]);
          if (rows.length > 1) throw new BackendFailure('storage_error', '阅读笔记块记录重复。');
          if (rows.length === 0) return {kind: request.kind, blockId, pageId: null, readingSource: null};
          const row = rows[0]!;
          const pageId = rowText(row, 0);
          return {
            kind: request.kind,
            blockId,
            pageId,
            readingSource: {
              pageId,
              noteType: rowText(row, 1),
              anchorId: rowNullableText(row, 2),
              sourceId: rowText(row, 3),
              sourceTitle: rowText(row, 4),
              paperId: rowText(row, 3),
              paperTitle: rowText(row, 4),
              attachmentId: rowText(row, 5),
              contentSha256: rowText(row, 6),
              pageIndex: rowInteger(row, 7).toString(),
              pageLabel: rowNullableText(row, 8),
              rects: rowText(row, 9),
              quoteExact: rowText(row, 10),
              quotePrefix: rowText(row, 11),
              quoteSuffix: rowText(row, 12),
              selector: rowNullableText(row, 13),
              locatorVersion: rowInteger(row, 14).toString(),
            },
          };
        }
        const rows = await read('catalog-context-block-page', [{kind: 'text', value: blockId}]);
        if (rows.length > 1) throw new BackendFailure('storage_error', '阅读笔记块记录重复。');
        return {kind: request.kind, blockId, pageId: rows.length === 0 ? null : rowText(rows[0]!, 0)};
      }
      if (request.noteIds !== undefined) {
        if (!Array.isArray(request.noteIds) || request.noteIds.length > 256 || !request.noteIds.every(id => typeof id === 'string')) {
          throw new BackendFailure('invalid_input', '笔记标识列表无效。');
        }
        if (request.noteIds.length === 0) return {kind: request.kind, sourcedNoteIds: []};
        const rows = await read('catalog-context-sourced-notes', [{kind: 'text', value: JSON.stringify(request.noteIds)}]);
        return {kind: request.kind, sourcedNoteIds: rows.map(row => rowText(row, 0))};
      }
      const noteId = requireString(request, 'noteId', '笔记标识无效。');
      const rows = await read('catalog-context-note-owners', [{kind: 'text', value: noteId}]);
      return {kind: request.kind, noteId, ownerIds: rows.map(row => rowText(row, 0))};
    },
    async read_context_owner_notes({payload, read}) {
      const request = requireObject(requireObject(payload, '条目笔记问询无效。').request, '条目笔记问询无效。');
      if (request.question !== 'ownerNotes' || request.kind !== 'paperGroup') throw new BackendFailure('invalid_input', '条目笔记种类无效。');
      if (request.resourceIds !== undefined) {
        if (!Array.isArray(request.resourceIds) || request.resourceIds.length > 256 || !request.resourceIds.every(id => typeof id === 'string')) {
          throw new BackendFailure('invalid_input', '条目标识列表无效。');
        }
        const ids = request.resourceIds as readonly string[];
        const grouped = new Map<string, string[]>();
        for (const id of ids) grouped.set(id, []);
        if (ids.length > 0) {
          const rows = await read('catalog-context-batch-owner-notes', [{kind: 'text', value: JSON.stringify(ids)}]);
          for (const row of rows) {
            const ownerId = rowText(row, 0), pageId = rowText(row, 1);
            const bucket = grouped.get(ownerId);
            if (bucket !== undefined) bucket.push(pageId);
          }
        }
        return {kind: request.kind, items: ids.map(resourceId => ({resourceId, noteIds: grouped.get(resourceId) ?? []}))};
      }
      const resourceId = requireString(request, 'resourceId', '条目标识无效。');
      const rows = await read('catalog-context-owner-notes', [{kind: 'text', value: resourceId}]);
      return {kind: request.kind, resourceId, noteIds: rows.map(row => rowText(row, 0))};
    },
    async describe_context_paper({payload, read}) {
      const request = requireObject(requireObject(payload, '描述符问询无效。').request, '描述符问询无效。');
      if (request.question !== 'descriptor' || request.kind !== 'paper') throw new BackendFailure('invalid_input', '描述符种类无效。');
      if (request.claimId !== undefined) {
        const claimId = requireString(request, 'claimId', '命题标识无效。');
        const rows = await read('evidence-write-revision', [{kind: 'text', value: claimId}]);
        return {kind: request.kind, claimId, exists: rows.length > 0};
      }
      if (request.hostResources === true) {
        const resourceId = requireString(request, 'resourceId', '条目标识无效。');
        const latestRows = await read('reading-evidence-validation-latest', [{kind: 'text', value: resourceId}]);
        if (latestRows.length === 0) return {kind: request.kind, resourceId, contexts: []};
        if (latestRows.length > 1) throw new BackendFailure('storage_error', '最新文献快照记录重复。');
        const snapshotId = rowText(latestRows[0]!, 0);
        const headerRows = await read('paper-context-snapshot-load-header', [{kind: 'text', value: snapshotId}]);
        if (headerRows.length !== 1) throw new BackendFailure('storage_error', '文献上下文快照标题缺失。');
        const contextHash = rowText(headerRows[0]!, 2);
        const preview = await previewIn(read, {paperId: resourceId, snapshotId, expectedContextHash: contextHash}, 'paper-host-resources', null);
        return {kind: request.kind, resourceId, contexts: contextFromPreview(preview)};
      }
      if (request.attachmentRecord === true) {
        const memberId = requireString(request, 'memberId', '附件标识无效。');
        const rows = await read('catalog-context-attachment-record', [{kind: 'text', value: memberId}]);
        if (rows.length > 1) throw new BackendFailure('storage_error', '附件记录重复。');
        const record = rows.length === 0
          ? null
          : {
            memberId: rowText(rows[0]!, 0),
            ownerId: rowText(rows[0]!, 1),
            displayName: rowText(rows[0]!, 2),
            contentSha256: rowText(rows[0]!, 3),
          };
        return {kind: request.kind, memberId, record};
      }
      if (request.resourceId === null) {
        const memberId = requireString(request, 'memberId', '附件标识无效。');
        const rows = await read('catalog-context-attachment-descriptor', [{kind: 'text', value: memberId}]);
        if (rows.length > 1) throw new BackendFailure('storage_error', '描述符记录重复。');
        const descriptor = rows.length === 0
          ? null
          : {memberId: rowText(rows[0]!, 0), contentSha256: rowText(rows[0]!, 1), ownerId: rowText(rows[0]!, 2)};
        return {kind: request.kind, resourceId: null, memberId, descriptor};
      }
      const resourceId = requireString(request, 'resourceId', '条目标识无效。');
      const memberId = request.memberId ?? null;
      if (memberId !== null && typeof memberId !== 'string') throw new BackendFailure('invalid_input', '附件标识无效。');
      const rows = await read('catalog-context-pdf-descriptor', [
        {kind: 'text', value: resourceId},
        memberId === null ? {kind: 'null', value: null} : {kind: 'text', value: memberId},
      ]);
      if (rows.length > 1) throw new BackendFailure('storage_error', '描述符记录重复。');
      const descriptor = rows.length === 0
        ? null
        : {memberId: rowText(rows[0]!, 0), contentSha256: rowText(rows[0]!, 1), title: rowText(rows[0]!, 2)};
      return {kind: request.kind, resourceId, memberId, descriptor};
    },
    async label_context_resource({payload, read}) {
      const request = requireObject(requireObject(payload, '标签问询无效。').request, '标签问询无效。');
      const resource = requireObject(request.resource, '资源无效。');
      if (request.question !== 'label' || (resource.kind !== 'paper' && resource.kind !== 'paperGroup')) throw new BackendFailure('invalid_input', '标签种类无效。');
      const id = requireString(resource, 'resourceId', '条目标识无效。');
      const attachment = resource.attachmentId ?? null;
      if (resource.kind === 'paper' && attachment !== null && typeof attachment !== 'string') throw new BackendFailure('invalid_input', '附件标识无效。');
      const rows = resource.kind === 'paper'
        ? await read('catalog-context-pdf-label', [{kind: 'text', value: id}, attachment === null ? {kind: 'null', value: null} : {kind: 'text', value: attachment as string}])
        : await read('catalog-context-label', [{kind: 'text', value: id}]);
      if (rows.length > 1) throw new BackendFailure('storage_error', '标签记录重复。');
      return {resource, label: rows.length === 0 ? null : rowText(rows[0]!, 0)};
    },
    async search_context_papers({payload, read}) {
      const request = requireObject(requireObject(payload, '上下文来源搜索请求无效。').request, '上下文来源无效。');
      if (request.question !== 'search' || (request.kind !== 'paper' && request.kind !== 'paperGroup')) {
        throw new BackendFailure('unavailable', '这个包不回答这类搜索问询。');
      }
      const query = requireString(request, 'query', '搜索词无效');
      if (Buffer.byteLength(query) > 512) throw new BackendFailure('invalid_input', '搜索词超过长度上限。');
      if (request.kind === 'paperGroup') {
        const items = await read('context-catalog-papers', [{kind: 'text', value: query}]);
        const candidates: JsonValue[] = [];
        for (const item of items) {
          const id = rowText(item, 0), title = rowText(item, 1);
          const pdfs = await read('catalog-context-pdf-inventory', [{kind: 'text', value: id}]);
          const parts: JsonValue[] = [
            {resource: {kind: 'paperMetadata', resourceId: id}, label: '元数据', selected: true, access: 'readWrite'},
            ...pdfs.map(pdf => ({
              resource: {kind: 'paper', resourceId: id, attachmentId: rowText(pdf, 0), pageIndex: null},
              label: rowText(pdf, 1),
              selected: true,
              access: 'readOnly',
            })),
            {resource: {kind: 'paperNotes', resourceId: id, excludedNoteIds: []}, label: '阅读笔记', selected: true, access: 'readWrite'},
          ];
          candidates.push({
            label: title,
            resource: {kind: 'paperGroup', resourceId: id, parts, newMemberAccess: 'readWrite', groupAccess: 'readWrite'},
          });
        }
        return {candidates};
      }
      const rows = await read('catalog-context-search', [{kind: 'text', value: query}]);
      return {candidates: rows.map(row => ({
        resource: {kind: 'paper', resourceId: rowText(row, 0), attachmentId: rowText(row, 1), pageIndex: null},
        label: `${rowText(row, 2)} · ${rowText(row, 3)}`,
      }))};
    },
  };
}
