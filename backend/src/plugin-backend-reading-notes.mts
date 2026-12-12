import {randomUUID} from 'node:crypto';
import {
  BackendFailure,
  type DataValue,
  type JsonValue,
  type OperationContext,
  type OperationHandler,
} from '@research-assistant/workbench-backend-sdk/plugin-backend';

type Row = readonly DataValue[];
const text = {dataType: 'text', nullable: false} as const;
const optionalText = {dataType: 'text', nullable: true} as const;
const integer = {dataType: 'integer', nullable: false} as const;

const READING_NOTE_ROW_COLUMNS = [
  text, text, text, text, optionalText,
  text, text, text,
  text, integer, optionalText, text,
  text, text, text, optionalText,
  integer, integer, optionalText,
] as const;

export const LITERATURE_READING_NOTE_STATEMENTS = [
  {id: 'reading-notes-get', path: 'data/reading-notes-get.v1.sql', access: 'read', parameters: [text], columns: READING_NOTE_ROW_COLUMNS},
  {id: 'reading-notes-list', path: 'data/reading-notes-list.v1.sql', access: 'read', parameters: [optionalText, optionalText, text], columns: READING_NOTE_ROW_COLUMNS},
  {id: 'reading-notes-attachment-lookup', path: 'data/reading-notes-attachment-lookup.v1.sql', access: 'read', parameters: [text, text], columns: [text, text, text]},
  {id: 'reading-notes-anchor-lookup', path: 'data/reading-notes-anchor-lookup.v1.sql', access: 'read', parameters: [text, text, text, text, integer], columns: [optionalText, text, text, text, text, optionalText]},
  {id: 'reading-notes-anchor-insert', path: 'data/reading-notes-anchor-insert.v1.sql', access: 'write', parameters: [text, text, text, text, integer, integer, optionalText, text, text, text, text, optionalText], columns: []},
  {id: 'reading-notes-page-map-insert', path: 'data/reading-notes-page-map-insert.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'reading-notes-source-insert', path: 'data/reading-notes-source-insert.v1.sql', access: 'write', parameters: [text, text, text, text, optionalText, text, text, text, text, text, integer, optionalText, text, text, text, text, optionalText, integer], columns: []},
  {id: 'reading-notes-update-color', path: 'data/reading-notes-update-color.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'reading-notes-update-anchor-position', path: 'data/reading-notes-update-anchor-position.v1.sql', access: 'write', parameters: [text, text, optionalText, text, text, integer], columns: []},
  {id: 'reading-notes-update-source-position', path: 'data/reading-notes-update-source-position.v1.sql', access: 'write', parameters: [text, text, optionalText], columns: []},
] as const;

const textParam = (value: string): DataValue => ({kind: 'text', value});
const optionalTextParam = (value: string | null): DataValue =>
  value === null ? {kind: 'null', value: null} : {kind: 'text', value};
const integerParam = (value: bigint): DataValue => ({kind: 'integer', value});

interface SourceRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface SourceSelectorSegment {
  readonly pageIndex: number;
  readonly pageLabel?: string | null;
  readonly rects: readonly SourceRect[];
  readonly exactText: string;
  readonly prefix?: string | null;
  readonly suffix?: string | null;
}

interface SourceSelectorV2 {
  readonly schemaVersion: number;
  readonly anchorId?: string | null;
  readonly attachmentSha256: string;
  readonly segments: readonly SourceSelectorSegment[];
}

interface CorePageRecord {
  readonly id: string;
  readonly title: string;
  readonly status: string;
  readonly isFavorite: boolean;
  readonly revision: number;
  readonly projectIds: readonly string[];
  readonly tagIds: readonly string[];
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly trashedAt: string | null;
  readonly body: string;
}

interface ParsedReadingSourceRow {
  readonly blockId: string;
  readonly pageId: string;
  readonly noteType: string;
  readonly color: string;
  readonly source: {
    readonly anchorId: string | null;
    readonly paperId: string;
    readonly paperTitle: string;
    readonly attachmentId: string;
    readonly contentSha256: string;
    readonly pageIndex: number;
    readonly pageLabel: string | null;
    readonly rects: JsonValue;
    readonly quoteExact: string;
    readonly quotePrefix: string;
    readonly quoteSuffix: string;
    readonly selector: SourceSelectorV2 | null;
    readonly state: string;
  };
}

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

function optionalString(record: {readonly [key: string]: JsonValue}, field: string, message: string): string | null {
  const value = record[field];
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new BackendFailure('invalid_input', message);
  return value;
}

function requireNonNegativeInt(record: {readonly [key: string]: JsonValue}, field: string, message: string): number {
  const value = record[field];
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new BackendFailure('invalid_input', message);
  }
  return value;
}

function rowText(row: Row, index: number, label: string): string {
  const value = row[index];
  if (value?.kind !== 'text') throw new BackendFailure('storage_error', `阅读笔记字段无效：${label}[${index}]`);
  return value.value;
}

function rowOptionalText(row: Row, index: number, label: string): string | null {
  const value = row[index];
  if (value?.kind === 'null') return null;
  if (value?.kind !== 'text') throw new BackendFailure('storage_error', `阅读笔记字段无效：${label}[${index}]`);
  return value.value;
}

function rowInt(row: Row, index: number, label: string): number {
  const value = row[index];
  if (value?.kind !== 'integer') throw new BackendFailure('storage_error', `阅读笔记字段无效：${label}[${index}]`);
  return Number(value.value);
}

function isValidNoteType(noteType: string): boolean {
  return noteType === 'highlight' || noteType === 'annotation' || noteType === 'page_note';
}

function isValidStatus(status: string): boolean {
  return status === 'active' || status === 'archived' || status === 'trashed';
}

function computeSourceState(
  noteType: string,
  anchorId: string | null,
  paperExists: boolean,
  paperTrashed: boolean,
  currentSha256: string | null,
  storedSha256: string,
): string {
  if (!paperExists) return 'unavailable';
  if (paperTrashed) return 'paper_in_trash';
  if (anchorId === null) return 'page_only';
  if (currentSha256 !== null && currentSha256 !== storedSha256) return 'needs_relocation';
  return noteType === 'page_note' ? 'page_only' : 'exact';
}

function parseRect(value: unknown): SourceRect | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const r = value as Record<string, unknown>;
  if (typeof r.x !== 'number' || typeof r.y !== 'number' || typeof r.width !== 'number' || typeof r.height !== 'number') return null;
  if (![r.x, r.y, r.width, r.height].every(Number.isFinite)) return null;
  return {x: r.x, y: r.y, width: r.width, height: r.height};
}

function parseRects(value: unknown): SourceRect[] {
  if (!Array.isArray(value)) throw new BackendFailure('invalid_input', '选区坐标格式无效');
  const out: SourceRect[] = [];
  for (const item of value) {
    const rect = parseRect(item);
    if (rect === null) throw new BackendFailure('invalid_input', '选区坐标格式无效');
    out.push(rect);
  }
  return out;
}

function parseSelectorV2(value: unknown): SourceSelectorV2 | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const obj = value as Record<string, unknown>;
  if (typeof obj.schemaVersion !== 'number' || !Number.isSafeInteger(obj.schemaVersion)) return null;
  if (typeof obj.attachmentSha256 !== 'string' || !Array.isArray(obj.segments)) return null;
  const segments: SourceSelectorSegment[] = [];
  for (const raw of obj.segments) {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const seg = raw as Record<string, unknown>;
    if (typeof seg.pageIndex !== 'number' || !Number.isSafeInteger(seg.pageIndex) || typeof seg.exactText !== 'string' || !Array.isArray(seg.rects)) return null;
    const rects: SourceRect[] = [];
    for (const r of seg.rects) {
      const parsed = parseRect(r);
      if (parsed === null) return null;
      rects.push(parsed);
    }
    segments.push({
      pageIndex: seg.pageIndex,
      ...(seg.pageLabel !== undefined ? {pageLabel: seg.pageLabel === null ? null : String(seg.pageLabel)} : {}),
      rects,
      exactText: seg.exactText,
      ...(seg.prefix !== undefined ? {prefix: seg.prefix === null ? null : String(seg.prefix)} : {}),
      ...(seg.suffix !== undefined ? {suffix: seg.suffix === null ? null : String(seg.suffix)} : {}),
    });
  }
  return {
    schemaVersion: obj.schemaVersion,
    ...(obj.anchorId !== undefined ? {anchorId: obj.anchorId === null ? null : String(obj.anchorId)} : {}),
    attachmentSha256: obj.attachmentSha256,
    segments,
  };
}

function isSelectorValidFor(selector: SourceSelectorV2, pageIndex: number, attachmentSha256: string, quoteExact: string): boolean {
  if (selector.schemaVersion !== 2 || selector.segments.length < 1 || selector.segments.length > 2
    || selector.attachmentSha256 !== attachmentSha256 || selector.segments[0]?.pageIndex !== pageIndex) return false;
  const validSegments = selector.segments.every(segment =>
    segment.pageIndex >= 0
    && segment.rects.every(rect => Number.isFinite(rect.x) && Number.isFinite(rect.y) && Number.isFinite(rect.width) && Number.isFinite(rect.height) && rect.width > 0 && rect.height > 0),
  );
  const first = selector.segments[0], second = selector.segments[1];
  const adjacent = second === undefined || (first !== undefined && Math.abs(first.pageIndex - second.pageIndex) === 1);
  return validSegments && selector.segments.map(s => s.exactText).join('\n') === quoteExact && adjacent;
}

function decodeSourceRow(row: Row): ParsedReadingSourceRow {
  const noteType = rowText(row, 2, 'reading-notes');
  const anchorId = rowOptionalText(row, 4, 'reading-notes');
  const storedSha256 = rowText(row, 8, 'reading-notes');
  const rawRects = rowText(row, 11, 'reading-notes');
  const rawSelector = rowOptionalText(row, 15, 'reading-notes');
  let rects: JsonValue = [];
  try {rects = JSON.parse(rawRects) as JsonValue;} catch {rects = [];}
  let selector: SourceSelectorV2 | null = null;
  if (rawSelector !== null) {
    try {selector = parseSelectorV2(JSON.parse(rawSelector));} catch {selector = null;}
  }
  const paperExists = rowInt(row, 16, 'reading-notes') !== 0;
  const paperTrashed = rowInt(row, 17, 'reading-notes') !== 0;
  const currentSha256 = rowOptionalText(row, 18, 'reading-notes');
  return {
    blockId: rowText(row, 0, 'reading-notes'),
    pageId: rowText(row, 1, 'reading-notes'),
    noteType,
    color: rowText(row, 3, 'reading-notes'),
    source: {
      anchorId,
      paperId: rowText(row, 5, 'reading-notes'),
      paperTitle: rowText(row, 6, 'reading-notes'),
      attachmentId: rowText(row, 7, 'reading-notes'),
      contentSha256: storedSha256,
      pageIndex: rowInt(row, 9, 'reading-notes'),
      pageLabel: rowOptionalText(row, 10, 'reading-notes'),
      rects,
      quoteExact: rowText(row, 12, 'reading-notes'),
      quotePrefix: rowText(row, 13, 'reading-notes'),
      quoteSuffix: rowText(row, 14, 'reading-notes'),
      selector,
      state: computeSourceState(noteType, anchorId, paperExists, paperTrashed, currentSha256, storedSha256),
    },
  };
}

function combineReadingNote(sourceRow: ParsedReadingSourceRow, page: CorePageRecord): JsonValue {
  return {
    id: sourceRow.blockId,
    noteType: sourceRow.noteType,
    pageId: page.id,
    body: page.body,
    color: sourceRow.color,
    status: page.status,
    isFavorite: page.isFavorite,
    revision: page.revision,
    source: sourceRow.source as unknown as JsonValue,
    projectIds: [...page.projectIds],
    tagIds: [...page.tagIds],
    createdAt: page.createdAt,
    updatedAt: page.updatedAt,
    trashedAt: page.trashedAt,
  };
}

async function fetchCorePage(context: OperationContext, pageId: string): Promise<CorePageRecord | null> {
  const raw = await context.callParticipant('core.notes', 'getPageWithBody', {id: pageId});
  if (raw === null) return null;
  if (!isRecord(raw)) throw new BackendFailure('storage_error', '核心笔记页返回格式无效。');
  return raw as unknown as CorePageRecord;
}

async function loadReadingNoteById(context: OperationContext, id: string): Promise<{row: ParsedReadingSourceRow; page: CorePageRecord; value: JsonValue}> {
  const rows = await context.read('reading-notes-get', [textParam(id)]);
  if (rows.length === 0) throw new BackendFailure('not_found', '找不到笔记对象');
  const parsed = decodeSourceRow(rows[0]!);
  const page = await fetchCorePage(context, parsed.pageId);
  if (page === null) throw new BackendFailure('not_found', '找不到笔记对象');
  return {row: parsed, page, value: combineReadingNote(parsed, page)};
}

export function createLiteratureReadingNoteHandlers(): Readonly<Record<string, OperationHandler>> {
  return {
    async list_runtime_reading_notes(context) {
      const record = requireObject(context.payload, '阅读笔记列表请求无效。');
      const rawQuery = record.query;
      const query = rawQuery === undefined || rawQuery === null ? {} : requireObject(rawQuery, '阅读笔记查询参数无效。');
      const status = optionalString(query, 'status', '阅读笔记状态无效') ?? 'active';
      if (!isValidStatus(status)) throw new BackendFailure('invalid_input', '阅读笔记状态无效');
      const noteType = optionalString(query, 'noteType', '阅读笔记类型无效');
      if (noteType !== null && !isValidNoteType(noteType)) throw new BackendFailure('invalid_input', '阅读笔记类型无效');
      const paperId = optionalString(query, 'paperId', '文献标识无效');
      const projectId = optionalString(query, 'projectId', '项目标识无效');
      const tagId = optionalString(query, 'tagId', '标签标识无效');
      const sourceState = optionalString(query, 'sourceState', '来源状态无效');
      const search = (optionalString(query, 'search', '检索词无效') ?? '').trim();
      const cursor = optionalString(query, 'cursor', '游标无效') ?? '';
      const rawLimit = query.limit;
      const requested = typeof rawLimit === 'number' && Number.isSafeInteger(rawLimit) ? rawLimit : 500;
      const limit = Math.max(1, Math.min(1000, requested));

      const sourceRows = (await context.read('reading-notes-list', [
        optionalTextParam(paperId),
        optionalTextParam(noteType),
        textParam(cursor),
      ])).map(decodeSourceRow);

      if (sourceRows.length === 0) return [];
      const filteredRaw = await context.callParticipant('core.notes', 'filterPages', {
        pageIds: sourceRows.map(item => item.pageId),
        status,
        projectId,
        tagId,
        search,
      });
      const matchMap = new Map<string, boolean>();
      if (isRecord(filteredRaw) && Array.isArray(filteredRaw.matches)) {
        for (const item of filteredRaw.matches) {
          if (isRecord(item) && typeof item.pageId === 'string') {
            matchMap.set(item.pageId, item.bodyMatches === true);
          }
        }
      }

      const lowerSearch = search.toLowerCase();
      const results: JsonValue[] = [];
      for (const item of sourceRows) {
        if (results.length >= limit) break;
        const bodyMatches = matchMap.get(item.pageId);
        if (bodyMatches === undefined) continue;
        if (search !== '') {
          const quoteOrTitleMatches = item.source.quoteExact.toLowerCase().includes(lowerSearch)
            || item.source.paperTitle.toLowerCase().includes(lowerSearch);
          if (!bodyMatches && !quoteOrTitleMatches) continue;
        }
        if (sourceState !== null && item.source.state !== sourceState) continue;
        const page = await fetchCorePage(context, item.pageId);
        if (page === null) continue;
        results.push(combineReadingNote(item, page));
      }
      return results;
    },

    async get_runtime_reading_note(context) {
      const record = requireObject(context.payload, '阅读笔记读取请求无效。');
      const id = requireString(record, 'id', '阅读笔记标识无效。');
      return (await loadReadingNoteById(context, id)).value;
    },

    async create_runtime_reading_note(context) {
      const record = requireObject(context.payload, '新建阅读笔记请求无效。');
      const draft = requireObject(record.draft, '阅读笔记草稿无效。');
      const noteType = requireString(draft, 'noteType', '阅读笔记类型无效');
      if (!isValidNoteType(noteType)) throw new BackendFailure('invalid_input', '阅读笔记类型无效');
      const pageIndex = requireNonNegativeInt(draft, 'pageIndex', 'PDF 页码无效');
      const itemId = requireString(draft, 'itemId', '文献标识无效');
      const attachmentId = requireString(draft, 'attachmentId', '附件标识无效');
      const body = optionalString(draft, 'body', '阅读笔记正文无效') ?? '';
      const quoteExact = optionalString(draft, 'quoteExact', '引文无效') ?? '';
      const quotePrefix = optionalString(draft, 'quotePrefix', '引文前缀无效') ?? '';
      const quoteSuffix = optionalString(draft, 'quoteSuffix', '引文后缀无效') ?? '';
      const pageLabel = optionalString(draft, 'pageLabel', '页码标签无效');
      const color = optionalString(draft, 'color', '高亮颜色无效') ?? '#f4cf65';
      const sourceAnchorId = optionalString(draft, 'sourceAnchorId', '来源锚点标识无效');
      const requestedId = optionalString(draft, 'id', '阅读笔记标识无效');
      const draftRectsList = parseRects(draft.rects ?? []);
      const draftRects = JSON.stringify(draftRectsList);

      const attachmentRows = await context.read('reading-notes-attachment-lookup', [textParam(attachmentId), textParam(itemId)]);
      if (attachmentRows.length === 0) throw new BackendFailure('not_found', '找不到笔记对象');
      const sha256 = rowText(attachmentRows[0]!, 0, 'attachment-lookup');
      const paperTitle = rowText(attachmentRows[0]!, 1, 'attachment-lookup');
      const attachmentName = rowText(attachmentRows[0]!, 2, 'attachment-lookup');

      let draftSelectorJson: string | null = null;
      if (draft.selector !== undefined && draft.selector !== null) {
        const parsedSelector = parseSelectorV2(draft.selector);
        if (parsedSelector === null || !isSelectorValidFor(parsedSelector, pageIndex, sha256, quoteExact)) {
          throw new BackendFailure('invalid_input', 'SourceSelectorV2 与当前附件或页范围不匹配');
        }
        draftSelectorJson = JSON.stringify(parsedSelector);
      }

      let anchorId: string;
      let finalPageLabel: string | null;
      let finalRects: string;
      let finalQuoteExact: string;
      let finalQuotePrefix: string;
      let finalQuoteSuffix: string;
      let finalSelectorJson: string | null;

      if (sourceAnchorId !== null) {
        const anchorRows = await context.read('reading-notes-anchor-lookup', [
          textParam(sourceAnchorId), textParam(itemId), textParam(attachmentId), textParam(sha256), integerParam(BigInt(pageIndex)),
        ]);
        if (anchorRows.length === 0) {
          throw new BackendFailure('invalid_input', '所选来源锚点与当前附件版本或页码不匹配');
        }
        anchorId = sourceAnchorId;
        finalPageLabel = rowOptionalText(anchorRows[0]!, 0, 'anchor-lookup');
        finalRects = rowText(anchorRows[0]!, 1, 'anchor-lookup');
        finalQuoteExact = rowText(anchorRows[0]!, 2, 'anchor-lookup');
        finalQuotePrefix = rowText(anchorRows[0]!, 3, 'anchor-lookup');
        finalQuoteSuffix = rowText(anchorRows[0]!, 4, 'anchor-lookup');
        finalSelectorJson = rowOptionalText(anchorRows[0]!, 5, 'anchor-lookup');
      } else {
        anchorId = randomUUID();
        finalPageLabel = pageLabel;
        finalRects = draftRects;
        finalQuoteExact = quoteExact;
        finalQuotePrefix = quotePrefix;
        finalQuoteSuffix = quoteSuffix;
        finalSelectorJson = draftSelectorJson;
        await context.write('reading-notes-anchor-insert', [
          textParam(anchorId), textParam(itemId), textParam(attachmentId), textParam(sha256),
          integerParam(finalSelectorJson === null ? 1n : 2n), integerParam(BigInt(pageIndex)),
          optionalTextParam(finalPageLabel), textParam(finalRects), textParam(finalQuoteExact),
          textParam(finalQuotePrefix), textParam(finalQuoteSuffix), optionalTextParam(finalSelectorJson),
        ]);
      }

      const blockId = requestedId ?? randomUUID();
      const createdPage = await context.callParticipant('core.notes', 'createPageWithBody', {
        title: [...paperTitle].slice(0, 240).join('') || '阅读笔记',
        body,
      });
      if (!isRecord(createdPage) || typeof createdPage.id !== 'string') {
        throw new BackendFailure('storage_error', '创建核心笔记页失败。');
      }
      const pageId = createdPage.id;

      await context.write('reading-notes-page-map-insert', [textParam(blockId), textParam(pageId)]);
      await context.write('reading-notes-source-insert', [
        textParam(blockId), textParam(pageId), textParam(noteType), textParam(color), optionalTextParam(anchorId),
        textParam(itemId), textParam(paperTitle), textParam(attachmentId), textParam(attachmentName),
        textParam(sha256), integerParam(BigInt(pageIndex)), optionalTextParam(finalPageLabel),
        textParam(finalRects), textParam(finalQuoteExact), textParam(finalQuotePrefix), textParam(finalQuoteSuffix),
        optionalTextParam(finalSelectorJson), integerParam(finalSelectorJson === null ? 1n : 2n),
      ]);

      return (await loadReadingNoteById(context, blockId)).value;
    },

    async update_runtime_reading_note(context) {
      const record = requireObject(context.payload, '更新阅读笔记请求无效。');
      const request = requireObject(record.request, '更新阅读笔记参数无效。');
      const id = requireString(request, 'id', '阅读笔记标识无效');
      const expectedRevision = requireNonNegativeInt(request, 'expectedRevision', '期望版本号无效');
      const color = optionalString(request, 'color', '高亮颜色无效');
      const isFavorite = request.isFavorite === undefined || request.isFavorite === null
        ? null
        : typeof request.isFavorite === 'boolean' ? request.isFavorite : (() => {throw new BackendFailure('invalid_input', '收藏标记无效');})();
      const parseStringArray = (field: string): string[] | null => {
        const val = request[field];
        if (val === undefined || val === null) return null;
        if (!Array.isArray(val) || val.some(item => typeof item !== 'string')) {
          throw new BackendFailure('invalid_input', `${field} 列表无效`);
        }
        return val as string[];
      };
      const projectIds = parseStringArray('projectIds');
      const tagIds = parseStringArray('tagIds');
      const position = request.position === undefined || request.position === null ? null : parseRect(request.position);
      if (request.position !== undefined && request.position !== null && position === null) {
        throw new BackendFailure('invalid_input', '只能移动当前附件中有效的位置笔记');
      }

      const current = await loadReadingNoteById(context, id);
      await context.callParticipant('core.notes', 'updatePage', {
        pageId: current.row.pageId,
        title: null,
        isFavorite,
        projectIds,
        tagIds,
        expectedRevision,
      });

      if (position !== null) {
        const src = current.row.source;
        const isPosition = current.row.noteType === 'annotation' && src.quoteExact === '';
        const isArea = (current.row.noteType === 'highlight' || current.row.noteType === 'annotation')
          && /^区域框选（第 .+ 页）$/u.test(src.quoteExact.trim());
        if ((!isPosition && !isArea)
          || !Array.isArray(src.rects) || src.rects.length !== 1 || src.state !== 'exact'
          || position.x < 0 || position.y < 0 || position.width <= 0 || position.height <= 0
          || position.x + position.width > 1 || position.y + position.height > 1) {
          throw new BackendFailure('invalid_input', '只能移动当前附件中有效的位置笔记或区域框选');
        }
        const rectsJson = JSON.stringify([position]);
        const nextSelector = src.selector === null ? null : {
          ...src.selector,
          segments: src.selector.segments.map(seg =>
            seg.pageIndex === src.pageIndex ? {...seg, rects: [{...position}]} : seg),
        };
        const selectorJson = nextSelector === null ? null : JSON.stringify(nextSelector);
        const changed = await context.write('reading-notes-update-anchor-position', [
          textParam(src.anchorId ?? ''), textParam(rectsJson), optionalTextParam(selectorJson),
          textParam(src.attachmentId), textParam(src.contentSha256), integerParam(BigInt(src.pageIndex)),
        ]);
        if (changed !== 1n) {
          throw new BackendFailure('invalid_input', '位置笔记的来源锚点已失效');
        }
        await context.write('reading-notes-update-source-position', [
          textParam(current.row.pageId), textParam(rectsJson), optionalTextParam(selectorJson),
        ]);
      }

      if (color !== null) {
        await context.write('reading-notes-update-color', [textParam(current.row.pageId), textParam(color)]);
      }

      return (await loadReadingNoteById(context, id)).value;
    },

    async set_runtime_reading_note_status(context) {
      const record = requireObject(context.payload, '更新阅读笔记状态请求无效。');
      const request = requireObject(record.request, '更新阅读笔记状态参数无效。');
      const id = requireString(request, 'id', '阅读笔记标识无效');
      const status = requireString(request, 'status', '阅读笔记状态无效');
      const expectedRevision = requireNonNegativeInt(request, 'expectedRevision', '期望版本号无效');
      const current = await loadReadingNoteById(context, id);
      await context.callParticipant('core.notes', 'setPageStatus', {
        id: current.row.pageId,
        status,
        expectedRevision,
      });
      return (await loadReadingNoteById(context, id)).value;
    },
  };
}
