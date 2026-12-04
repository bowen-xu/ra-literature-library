/** The sources of a reading submission, as this package decides them (plan 5.18, third
 * step, third item): the frozen snapshot of the item read from its rows and verified the
 * way the host verifies it, the context text and the images a submission takes from it,
 * and the retrieval trace it consumes. Ported from the host's `paper_preview` reader and
 * its `agent_preview`. Every function takes the statement runner of an operation; none
 * opens a connection, and none commits. */
import {BackendFailure, type DataValue} from '../../.dependencies/sdk/web/workbench-backend-sdk/lib/plugin-backend.js';
import {decodeJsonValue, encodeCanonicalJsonValue, encodeJsonValue} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/json-wire.js';
import type {JsonValue} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/src/json-wire.ts';
import {evaluate, type ContextAttachment, type ContextItem, type PaperContextError, type PaperContextPreview, type PaperContextRequest,
  type SnapshotDigestInput} from './paper-context-preview.mts';
import {decidePaperRetrieval} from './paper-retrieval.mts';
import {ORIGINAL_MARK_SENT} from './retrieval-trace.mts';

type Row = readonly DataValue[];
export type Reader = (statement: string, args: readonly DataValue[]) => Promise<readonly Row[]>;
export type Writer = (statement: string, args: readonly DataValue[]) => Promise<bigint>;
export const textParam = (value: string): DataValue => ({kind: 'text', value});
const text = (value: DataValue | undefined): string | null => value?.kind === 'text' ? value.value : null;
const integer = (value: DataValue | undefined): bigint | null => value?.kind === 'integer' ? value.value : null;
const isText = (value: DataValue | undefined): value is DataValue & {readonly kind: 'text'} => value?.kind === 'text';
const isInteger = (value: DataValue | undefined): value is DataValue & {readonly kind: 'integer'} => value?.kind === 'integer';
const utf8 = (value: string): number => new TextEncoder().encode(value).length;
const blank = (value: string): boolean => !/[^\p{White_Space}]/u.test(value);
const controls = /[\u0000-\u001f\u007f-\u009f]/u;
const string = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);
const U32 = 4294967295n;

/** The classes of the host's SQL operations, as a preparation reports a failure of records. */
const CLASSES = {invalid: 'DATA_SQL_INVALID', conflict: 'DATA_SQL_OPERATION_CONFLICT', corrupt: 'DATA_SQL_CORRUPT', unavailable: 'DATA_SQL_UNAVAILABLE'} as const;
export type SqlClass = keyof typeof CLASSES;
export const isClass = (code: string): code is SqlClass => Object.hasOwn(CLASSES, code);
/** The epoch and the materialized position of the transaction, as the participant states them. */
export interface Fence {readonly epoch: string; readonly sqlFence: string}
/** A failure of the records a preparation reads or settles. It names the class, the step
 * (`phase`), and a cause without private data, and the fence of the transaction once it
 * is known; the operation reports it to Core as it is. */
export function failed(code: SqlClass, phase: string, safeCause: string, fence: Fence | null = null): BackendFailure {
  return new BackendFailure(code, '提交准备的记录未能结算。', {phase, safeCause, epoch: fence?.epoch ?? null, sqlFence: fence?.sqlFence ?? null, sqliteCode: null, sqliteExtendedCode: null});
}
/** The refusal of a scope: Core ends the request as unbound. */
export const unbound = (message: string): BackendFailure => new BackendFailure('unbound', message);
const snapshotInvalid = (phase: string, fence: Fence | null): BackendFailure => failed('corrupt', phase, 'paper_prepare_snapshot_invalid', fence);
const previewUnavailable = (phase: string, fence: Fence | null): BackendFailure => failed('unavailable', phase, 'paper_preparation_unavailable', fence);

function regions(raw: string): ContextItem['regions'] | null {
  let value: JsonValue;
  try {value = JSON.parse(raw) as JsonValue;} catch {return null;}
  if (!Array.isArray(value)) return null;
  const decoded: {pageIndex: number; rect: {x: number; y: number; width: number; height: number}}[] = [];
  for (const entry of value) {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) return null;
    const region = entry as Readonly<Record<string, JsonValue>>, rect = region.rect;
    if (typeof region.pageIndex !== 'number' || !Number.isInteger(region.pageIndex) || region.pageIndex < 0 || region.pageIndex > 4294967295
      || rect === null || typeof rect !== 'object' || Array.isArray(rect)) return null;
    const box = rect as Readonly<Record<string, JsonValue>>;
    if (![box.x, box.y, box.width, box.height].every(side => typeof side === 'number' && Number.isFinite(side))) return null;
    decoded.push({pageIndex: region.pageIndex, rect: {x: box.x as number, y: box.y as number, width: box.width as number, height: box.height as number}});
  }
  return decoded;
}

/** The snapshot as the host reads it from its rows: every field present and in the order
 * the host's codec states them, because the stored hash was computed over exactly that.
 * A row that does not decode leaves a snapshot whose hash cannot be verified; that is null. */
export function snapshotFromRows(header: Row | undefined, attachments: readonly Row[], items: readonly Row[]): SnapshotDigestInput | null {
  const head = header;
  if (head === undefined || head.length !== 5) return null;
  const paperId = text(head[1]), schema = integer(head[3]);
  if (!isText(head[0]) || paperId === null || !isText(head[2]) || schema === null || !isText(head[4])) return null;
  const decodedAttachments: ContextAttachment[] = [], decodedItems: ContextItem[] = [];
  for (const row of attachments) {
    const ordinal = integer(row[3]);
    if (row.length !== 4 || !isText(row[0]) || !isText(row[1]) || !isText(row[2]) || ordinal === null) return null;
    decodedAttachments.push({attachmentId: row[0].value, contentSha256: row[1].value, parseRunId: row[2].value, ordinal});
  }
  for (const row of items) {
    // The same typed columns, in their original evaluation order.
    if (row.length !== 14 || !isText(row[0]) || !isText(row[1]) || !isText(row[2]) || !isText(row[3]) || !isText(row[4]) || !isText(row[5]) || !isText(row[8])) return null;
    const decodedRegions = regions(row[8].value), spanRaw = text(row[9]), tableRaw = text(row[12]), page = integer(row[7]);
    if (decodedRegions === null) return null;
    let charspan: readonly [number, number] | null = null;
    if (spanRaw !== null) {
      let span: JsonValue;
      try {span = JSON.parse(spanRaw) as JsonValue;} catch {return null;}
      if (!Array.isArray(span) || span.length !== 2 || !span.every(value => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 4294967295)) return null;
      charspan = [span[0] as number, span[1] as number];
    }
    let tableJson: {some: JsonValue} | null = null;
    if (tableRaw !== null) {
      // Decoded the way the host decodes a JSON value: an integer stays an integer, so the text of a table is the text it always was.
      try {tableJson = {some: decodeJsonValue(new TextEncoder().encode(tableRaw))};} catch {return null;}
    }
    decodedItems.push({id: row[0].value, attachmentId: row[1].value, contentSha256: row[2].value, parseRunId: row[3].value, rawRef: row[4].value, kind: row[5].value,
      label: text(row[6]), pageIndex: page !== null && page >= 0n && page <= U32 ? Number(page) : null, regions: decodedRegions, charspan, sourceTextHash: text(row[10]),
      text: text(row[11]), tableJson, imageContentSha256: text(row[13])});
  }
  return {contextSchemaVersion: schema, paperId, attachments: decodedAttachments, items: decodedItems};
}

/** A refusal of the host's pure decision, in the class and with the cause the preparation reports. */
function refused(error: PaperContextError, phase: string, fence: Fence | null): BackendFailure {
  if (error === 'corrupt') return snapshotInvalid(phase, fence);
  const reported = {invalidInput: ['invalid', 'paper_preparation_invalid_input'], conflict: ['conflict', 'paper_preparation_conflict'],
    budget: ['invalid', 'paper_preparation_budget'], unavailable: ['unavailable', 'paper_preparation_unavailable']} as const;
  const [code, cause] = reported[error];
  return failed(code, phase, cause, fence);
}

/** The frozen snapshot of the item as the host reads it: the header with the item, the
 * budget, then the rows and their hash. A statement that cannot be read is a failure to
 * read, never a decision about the snapshot. */
export async function previewIn(read: Reader, request: PaperContextRequest, phase: string, fence: Fence | null): Promise<PaperContextPreview> {
  const run = async (statement: string): Promise<readonly Row[]> => {
    try {return await read(statement, [textParam(request.snapshotId)]);}
    catch {throw failed('unavailable', phase + '-read', 'paper_preparation_unavailable', fence);}
  };
  const headers = await run('paper-context-preview-header');
  let header: readonly [string, string, bigint] | null = null;
  if (headers.length > 0) {
    const row = headers[0]!;
    if (headers.length !== 1 || row.length !== 3 || !isText(row[0]) || !isText(row[1]) || !isInteger(row[2])) throw previewUnavailable(phase, fence);
    header = [row[0].value, row[1].value, row[2].value];
  }
  const head = evaluate({kind: 'header', request, header});
  if (head.kind === 'rejected') throw refused(head.error, phase, fence);
  const budget = async (statement: string): Promise<Row> => {
    const rows = await run(statement), row = rows[0];
    if (rows.length !== 1 || row === undefined) throw snapshotInvalid(phase, fence);
    return row;
  };
  const items = await budget('paper-context-preview-items-budget'), attachments = await budget('paper-context-preview-attachments-budget');
  if (items.length !== 3 || attachments.length !== 2 || !items.every(isInteger) || !attachments.every(isInteger)) throw snapshotInvalid(phase, fence);
  const preflight = evaluate({kind: 'preflight', itemCount: items[0]!.value, itemBytes: items[1]!.value, invalidPageCount: items[2]!.value,
    attachmentCount: attachments[0]!.value, attachmentBytes: attachments[1]!.value});
  if (preflight.kind === 'rejected') throw refused(preflight.error, phase, fence);
  const snapshot = snapshotFromRows((await run('paper-context-snapshot-load-header'))[0], await run('paper-context-snapshot-load-attachments'), await run('paper-context-snapshot-load-items'));
  if (snapshot === null) throw snapshotInvalid(phase, fence);
  const decided = evaluate({kind: 'snapshot', request, snapshot});
  if (decided.kind === 'rejected') throw refused(decided.error, phase, fence);
  if (decided.kind !== 'previewed') throw snapshotInvalid(phase, fence);
  return decided.preview;
}

/** A source of the context of a submission, as Core freezes it for the model. */
export type Source = {readonly sourceId: string; readonly kind: 'paper' | 'retrieval'; readonly resourceId: string; readonly revision: string; readonly anchor: string; readonly text: string}

/** The text of every item of the snapshot that has text, each bound to the snapshot. */
export function contextFromPreview(preview: PaperContextPreview): Source[] {
  return preview.items.flatMap(entry => {
    const item = entry.item;
    const table = item.tableJson as {some: JsonValue} | null | undefined;
    const body = item.kind === 'text' ? item.text : item.kind === 'table' && table != null ? string(encodeCanonicalJsonValue(table.some)) : null;
    if (body === null) return [];
    return [{sourceId: entry.sourceId, kind: 'paper', resourceId: preview.paperId, revision: preview.contextHash, text: body,
      anchor: string(encodeCanonicalJsonValue({paperId: preview.paperId, snapshotId: preview.snapshotId, attachmentId: item.attachmentId, parseRunId: item.parseRunId,
        kind: item.kind, rawRef: item.rawRef, pageIndex: item.pageIndex === null ? null : BigInt(item.pageIndex)}))}];
  });
}

/** An image of a submission: the snapshot names it by the hash of the object the content store keeps. */
export interface Image {readonly sourceId: string; readonly contentSha256: string; readonly mediaType: string; readonly byteSize: bigint; readonly ordinal: number}
/** The references Core freezes for a submission: few, distinct, PNG objects of at most 20 MiB, in the order of the snapshot. */
export function validImages(images: readonly Image[]): boolean {
  if (images.length > 64) return false;
  const sources = new Set<string>(), hashes = new Set<string>();
  return images.every((image, ordinal) => {
    if (blank(image.sourceId) || utf8(image.sourceId) > 1024 || image.mediaType !== 'image/png' || !/^[0-9a-f]{64}$/u.test(image.contentSha256)
      || image.byteSize <= 0n || image.byteSize > 20n * 1024n * 1024n || image.ordinal !== ordinal || sources.has(image.sourceId) || hashes.has(image.contentSha256)) return false;
    sources.add(image.sourceId); hashes.add(image.contentSha256);
    return true;
  });
}

/** The images of the snapshot in its order, each with the object the content store keeps
 * for its hash. A picture without its object cannot be submitted; references Core would
 * not freeze make the snapshot invalid. */
export async function imagesIn(preview: PaperContextPreview, read: Reader, phase: string, fence: Fence | null): Promise<Image[]> {
  const images: Image[] = [];
  for (const entry of preview.items) {
    if (entry.item.kind !== 'picture') continue;
    const hash = entry.item.imageContentSha256;
    if (hash == null) throw previewUnavailable(phase, fence);
    let stored: Row | undefined;
    try {[stored] = await read('reading-image-object', [textParam(hash)]);}
    catch {throw previewUnavailable(phase, fence);}
    const mediaType = stored === undefined ? null : text(stored[0]), byteSize = stored === undefined ? null : integer(stored[1]);
    if (mediaType === null || byteSize === null) throw previewUnavailable(phase, fence);
    images.push({sourceId: entry.sourceId, contentSha256: hash, mediaType, byteSize, ordinal: images.length});
  }
  if (!validImages(images)) throw snapshotInvalid(phase, fence);
  return images;
}

/** A retrieval trace as this package stores it. */
export interface TraceRow {readonly paperId: string | null; readonly querySha256: string; readonly status: string; readonly contextText: string; readonly contextSha256: string; readonly expired: boolean}

/** Consumes the retrieval trace of a submission: the trace must be this item's preview
 * for the query, unused and unexpired, and is then marked sent. Anything else about it —
 * the selection, its row, the mark — refuses the submission as a conflict, as the host
 * refused it. The source is built before the trace is marked, as the host built it. */
export async function retrievalIn(read: Reader, write: Writer, request: PaperContextRequest, selection: {readonly traceId: string; readonly query: string},
  phase: string, fence: Fence | null): Promise<Source> {
  const conflict = (): BackendFailure => failed('conflict', phase, 'paper_preparation_conflict', fence);
  const {traceId, query} = selection;
  if (blank(traceId) || utf8(traceId) > 160 || controls.test(traceId) || blank(query) || utf8(query) > 16_384 || controls.test(query)) throw conflict();
  const mark = async (statement: string): Promise<bigint> => {
    try {return await write(statement, [textParam(traceId)]);}
    catch {throw conflict();}
  };
  let row: TraceRow;
  try {
    const rows = await read('trace-read', [textParam(traceId)]), first = rows[0];
    if (rows.length !== 1 || first === undefined || first.length !== 6 || !(first[0]?.kind === 'null' || first[0]?.kind === 'text')
      || !isText(first[1]) || !isText(first[2]) || !isText(first[3]) || !isText(first[4]) || !isInteger(first[5])) throw conflict();
    row = {paperId: text(first[0]), querySha256: first[1].value, status: first[2].value, contextText: first[3].value, contextSha256: first[4].value, expired: first[5].value !== 0n};
  } catch {throw conflict();}
  const {decision} = decidePaperRetrieval({paperId: request.paperId, query, row});
  if (decision.status === 'rejected') {
    if (decision.reason === 'expired') await mark('trace-expire');
    throw conflict();
  }
  if (blank(request.paperId) || blank('trace:' + traceId)) throw conflict();
  const source: Source = {sourceId: `retrieval:${traceId}`, kind: 'retrieval', resourceId: request.paperId, revision: `trace:${traceId}`, text: row.contextText,
    anchor: string(encodeJsonValue({paperId: request.paperId, snapshotId: request.snapshotId, traceId, query}))};
  if (await mark('trace-mark-sent') !== BigInt(ORIGINAL_MARK_SENT.expectedRows)) throw conflict();
  return source;
}
