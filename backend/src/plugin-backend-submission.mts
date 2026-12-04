/** The preparation of a reading submission, in a transaction of this package (plan 5.18,
 * third step, third item). Core states the request and the identity of the receipt it
 * computed, and — when it asks for a preparation — the host's part of the record. This
 * package decides the scope and the sources, and settles Core's records through the
 * `core.agent-sessions` participant: the receipt with its epoch, the submission with its
 * grants, and the scope row of its own. A submission prepared already is found by its
 * receipt and verified against the request; it is not prepared again.
 *
 * A failure of records is reported with the class of the host's SQL operations (`invalid`,
 * `conflict`, `corrupt`, `unavailable`), the phase of its step and a cause without private
 * data; `unbound` ends the request as unbound and `invalid_input` as invalid. */
import {BackendFailure, type DataValue, type JsonValue, type OperationContext, type OperationHandler} from '../../.dependencies/sdk/web/workbench-backend-sdk/lib/plugin-backend.js';
import {requireItemScope} from './plugin-backend-session.mts';
import {contextFromPreview, failed, imagesIn, isClass, previewIn, retrievalIn, textParam, unbound, type Fence, type Image} from './reading-submission.mts';

const SESSIONS = 'core.agent-sessions';
const invalid = (message: string): BackendFailure => new BackendFailure('invalid_input', message);
function isRecord(value: JsonValue | undefined): value is {readonly [key: string]: JsonValue} {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function object(value: JsonValue | undefined, message: string): {readonly [key: string]: JsonValue} {
  if (!isRecord(value)) throw invalid(message);
  return value;
}
function string(record: {readonly [key: string]: JsonValue}, field: string, message: string): string {
  const value = record[field];
  if (typeof value !== 'string') throw invalid(message);
  return value;
}

/** What Core states when it asks for the preparation of a request. */
interface Preparation {
  readonly conversationId: string;
  readonly requestId: string;
  readonly receipt: {readonly kind: string; readonly version: number; readonly fingerprint: string};
  readonly expectedEpoch: string | null;
  /** The request as the flow states it. Core carries the binding and the scope unread;
   * this package alone reads them (plan 5.18, third step, fifth item). */
  readonly request: {
    readonly paperId: string;
    readonly snapshotId: string;
    readonly contextHash: string;
    readonly retrieval: {readonly traceId: string; readonly query: string} | null;
    readonly text: string;
    readonly userInput: readonly JsonValue[];
  };
  readonly host: JsonValue | undefined;
}
function preparation(payload: JsonValue): Preparation {
  const stated = object(payload, '提交准备请求无效。');
  const conversationId = string(stated, 'conversationId', '会话标识无效。'), requestId = string(stated, 'requestId', '提交标识无效。');
  const receipt = object(stated.receipt, '准备标识无效。');
  const kind = string(receipt, 'kind', '准备种类无效。'), fingerprint = string(receipt, 'fingerprint', '准备指纹无效。');
  if (typeof receipt.version !== 'number' || !Number.isInteger(receipt.version) || receipt.version <= 0 || !/^[0-9a-f]{64}$/u.test(fingerprint)) throw invalid('准备标识无效。');
  const request = object(stated.request, '阅读提交请求无效。');
  const binding = object(request.binding, '阅读提交请求无效。'), scope = object(request.scope, '阅读提交请求无效。');
  const retrieval = scope.retrieval == null ? null : {
    traceId: string(object(scope.retrieval, '检索选择无效。'), 'traceId', '检索标识无效。'),
    query: string(object(scope.retrieval, '检索选择无效。'), 'query', '检索问题无效。'),
  };
  if (!Array.isArray(request.userInput)) throw invalid('提交输入无效。');
  if (request.conversationId !== conversationId || request.requestId !== requestId) throw invalid('提交准备请求不一致。');
  return {
    conversationId,
    requestId,
    receipt: {kind, version: receipt.version, fingerprint},
    expectedEpoch: stated.expectedEpoch == null ? null : string(stated, 'expectedEpoch', '纪元标识无效。'),
    request: {
      paperId: string(binding, 'resourceId', '文献标识无效。'),
      snapshotId: string(scope, 'snapshotId', '上下文快照标识无效。'),
      contextHash: string(scope, 'contextHash', '上下文哈希无效。'),
      retrieval,
      text: string(request, 'text', '提交文本无效。'),
      userInput: request.userInput,
    },
    host: stated.host,
  };
}

/** What Core settled for a request: the epoch and the materialized position of the
 * transaction, and whether the receipt of the request is recorded. Asked with `records`,
 * and without the receipt, it also states what Core's own records hold for the request —
 * `record`, a submission, and `orphaned`, an image manifest without one — which this
 * package cannot read and is its to judge. */
interface Settled extends Fence {readonly receipt: boolean; readonly record?: boolean; readonly orphaned?: boolean}
/** A preparation answers whether it found the request prepared already, by its receipt, or prepared it. */
const REPLAYED = {replayed: true} as const, PREPARED = {replayed: false} as const;
/** A saved submission as Core states it to this package. */
interface Saved {
  readonly turnId: string;
  readonly sources: readonly {readonly kind: string; readonly resourceId: string; readonly sourceId: string; readonly anchor: JsonValue | null}[];
  readonly images: readonly JsonValue[];
}

/** Asks Core's participant. A failure Core reported about the records keeps its class and
 * diagnostics; a conversation that is gone, or not this package's to read, is out of scope. */
async function ask<T>(context: OperationContext, action: string, payload: JsonValue, phase: string, fence: Fence | null): Promise<T> {
  try {return await context.callParticipant(SESSIONS, action, payload) as T;}
  catch (cause) {
    if (cause instanceof BackendFailure) {
      if (isClass(cause.code) || cause.code === 'invalid_input') throw cause;
      if (cause.code === 'not_found' || cause.code === 'plugin_participant_scope_denied') throw unbound('会话未绑定这篇文献。');
    }
    throw failed('unavailable', phase, 'paper_preparation_unavailable', fence);
  }
}
/** The scope of the session, or a failure to read it. */
async function scope(context: OperationContext, p: Preparation, phase: string, fence: Fence | null): Promise<void> {
  try {await requireItemScope(context, p.conversationId, p.request.paperId);}
  catch (cause) {throw cause instanceof BackendFailure && cause.code === 'unbound' ? cause : failed('unavailable', phase, 'paper_preparation_unavailable', fence);}
}
/** Rows of a read statement of this package; a statement that cannot be read is a failure to read. */
async function rowsOf(context: OperationContext, statement: string, args: readonly DataValue[], phase: string, fence: Fence | null): Promise<readonly (readonly DataValue[])[]> {
  try {return await context.read(statement, args);}
  catch {throw failed('unavailable', phase, 'sql_registration_failed', fence);}
}
const text = (value: DataValue | undefined): string | null => value?.kind === 'text' ? value.value : null;

/** Core's own answer about the request, in the phase of the step that asks. */
const lookup = (context: OperationContext, p: Preparation, phase: string, records: boolean): Promise<Settled> => ask(context, 'lookupPreparation', {
  operationId: p.requestId, family: p.receipt.kind, version: p.receipt.version, fingerprint: p.receipt.fingerprint,
  conversationId: p.conversationId, requestId: p.requestId, expectedEpoch: p.expectedEpoch, text: p.request.text, userInput: p.request.userInput, phase, records,
}, phase, null);

/** The manifest Core stored is the one the snapshot yields. */
function sameImages(manifest: readonly JsonValue[], expected: readonly Image[]): boolean {
  return manifest.length === expected.length && expected.every((image, ordinal) => {
    const saved = manifest[ordinal];
    if (!isRecord(saved) || saved.sourceId !== image.sourceId || saved.contentSha256 !== image.contentSha256 || saved.mediaType !== image.mediaType || saved.ordinal !== ordinal) return false;
    try {return typeof saved.byteSize === 'string' ? BigInt(saved.byteSize) === image.byteSize : false;} catch {return false;}
  });
}
/** Every source of the submission belongs to the item's snapshot, as the host required of a replayed record. */
function sourcesInScope(saved: Saved, snapshotId: string, paperId: string): boolean {
  if (saved.sources.length === 0 && saved.images.length === 0) return false;
  return saved.sources.every(source => {
    const anchor = source.anchor;
    const same = source.resourceId === paperId && isRecord(anchor) && anchor.paperId === paperId && anchor.snapshotId === snapshotId;
    if (source.kind === 'paper') return same;
    return source.kind === 'retrieval' && same && typeof anchor.traceId === 'string' && source.sourceId === 'retrieval:' + anchor.traceId;
  });
}

/** A submission Core settled for the request is the one the request prepared: its scope
 * row names the request's item, snapshot and hash and its turn, its sources belong to the
 * snapshot, and its image manifest is the one the snapshot yields. */
async function verifySettled(context: OperationContext, p: Preparation, settled: Settled, phase: string): Promise<void> {
  const fence = settled, corrupt = (cause: string) => failed('corrupt', phase, cause, fence);
  await scope(context, p, phase, fence);
  const saved = await ask<Saved | null>(context, 'readSubmission', {conversationId: p.conversationId, requestId: p.requestId}, phase, fence);
  if (saved === null) throw corrupt('paper_prepare_record_missing');
  if (typeof saved?.turnId !== 'string' || !Array.isArray(saved.sources) || !Array.isArray(saved.images)) throw corrupt('paper_prepare_result_invalid');
  const rows = await rowsOf(context, 'reading-preparation-scope', [textParam(p.conversationId), textParam(p.requestId)], 'paper-prepare-scope', fence);
  if (rows.length > 1) throw corrupt('paper_prepare_result_invalid');
  const row = rows[0];
  const scopeRow = row === undefined ? null : row.length === 4 && row.every(value => value.kind === 'text')
    ? {turnId: row[0]!.value, paperId: row[1]!.value, snapshotId: row[2]!.value, contextHash: row[3]!.value} : null;
  if (row !== undefined && scopeRow === null) throw failed('unavailable', 'paper-prepare-scope', 'sql_registration_failed', fence);
  const request = {paperId: p.request.paperId, snapshotId: p.request.snapshotId, expectedContextHash: p.request.contextHash};
  const preview = await previewIn(context.read, request, phase, fence);
  const expected = await imagesIn(preview, context.read, phase, fence);
  if (scopeRow === null || scopeRow.turnId !== saved.turnId || scopeRow.paperId !== request.paperId || scopeRow.snapshotId !== request.snapshotId || scopeRow.contextHash !== request.expectedContextHash
    || !sameImages(saved.images, expected) || !sourcesInScope(saved, request.snapshotId, request.paperId)) throw corrupt('paper_prepare_result_invalid');
}

/** Prepares the submission: the sources are the text of the snapshot, the retrieval trace
 * if the request names one, and its images; Core stores the record with its grants, this
 * package its scope row, and Core then the receipt of the request. */
async function materialize(context: OperationContext, p: Preparation, host: JsonValue, fence: Fence): Promise<{readonly epoch: string; readonly sqlFence: string}> {
  const phase = 'paper-prepare', request = {paperId: p.request.paperId, snapshotId: p.request.snapshotId, expectedContextHash: p.request.contextHash};
  const preview = await previewIn(context.read, request, phase, fence);
  let sources;
  try {sources = contextFromPreview(preview);} catch {throw failed('unavailable', phase, 'paper_preparation_unavailable', fence);}
  if (p.request.retrieval !== null) sources.push(await retrievalIn(context.read, context.write, request, p.request.retrieval, phase, fence));
  const images = await imagesIn(preview, context.read, phase, fence);
  if (sources.length === 0 && images.length === 0) throw failed('invalid', phase, 'paper_preparation_invalid_input', fence);
  const saved = await ask<{readonly turnId?: JsonValue} | null>(context, 'insertSubmission', {
    conversationId: p.conversationId, requestId: p.requestId, host, context: sources,
    images: images.map(image => ({sourceId: image.sourceId, contentSha256: image.contentSha256})),
    identity: {scope: 'reading', resourceId: request.paperId, revision: request.expectedContextHash}, phase,
  }, phase, fence);
  if (saved === null || typeof saved.turnId !== 'string') throw failed('unavailable', phase, 'paper_preparation_unavailable', fence);
  try {await context.write('reading-preparation-scope-insert', [p.conversationId, p.requestId, saved.turnId, request.paperId, request.snapshotId, request.expectedContextHash].map(textParam));}
  catch {throw failed('unavailable', phase, 'paper_preparation_unavailable', fence);}
  const receipt = await ask<Fence>(context, 'recordReceipt', {operationId: p.requestId, family: p.receipt.kind, version: p.receipt.version, fingerprint: p.receipt.fingerprint, phase}, phase, fence);
  return {epoch: receipt.epoch, sqlFence: receipt.sqlFence};
}

export function createLiteratureSubmissionHandlers(): Readonly<Record<string, OperationHandler>> {
  return {
    /** Whether the submission of a request is prepared: the epoch and fence of the
     * transaction with `receipt` false when nothing is settled. A settled record is
     * verified as a replay verified it. The operation only reads. */
    async lookup_reading_submission(context) {
      const p = preparation(context.payload);
      const settled = await lookup(context, p, 'paper-prepare-status', false);
      if (settled.receipt !== true) return {epoch: settled.epoch, sqlFence: settled.sqlFence, receipt: false};
      await verifySettled(context, p, settled, 'paper-prepare');
      return {epoch: settled.epoch, sqlFence: settled.sqlFence, receipt: true};
    },
    /** Prepares the submission of a request in this transaction, or finds it prepared, and
     * answers the epoch and fence of the receipt that settles it. */
    async prepare_reading_submission(context) {
      const p = preparation(context.payload), phase = 'paper-prepare';
      const host = p.host;
      if (host === undefined) throw invalid('提交的宿主部分无效。');
      // The conversation is bound to the item and the item is usable, as the host required before anything else.
      await scope(context, p, phase, null);
      const settled = await lookup(context, p, 'paper-prepare-replay', true);
      if (settled.receipt === true) {
        await verifySettled(context, p, settled, phase);
        return {epoch: settled.epoch, sqlFence: settled.sqlFence, receipt: true, ...REPLAYED};
      }
      // Core's records may hold a submission without its receipt, or images without a
      // submission, and this package a scope row without either: none is a prepared
      // request, and none may be built over.
      const scopes = await rowsOf(context, 'reading-preparation-scope', [textParam(p.conversationId), textParam(p.requestId)], 'paper-prepare-read', settled);
      if (settled.record === true) throw failed('conflict', phase, 'legacy_paper_preparation_without_receipt', settled);
      if (scopes.length > 0 || settled.orphaned === true) throw failed('corrupt', phase, 'paper_prepare_orphaned_data', settled);
      return {...await materialize(context, p, host, settled), receipt: true, ...PREPARED};
    },
  };
}
