/** Word explanation exact-json list (via fileResult), save, and delete handlers
 * and their fixed SQL declarations. */
import {createHash} from 'node:crypto';
import {BackendFailure, type ExactJsonValue, type OperationContext, type OperationHandler} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {decodeJsonValue, encodeCanonicalJsonValue, encodeJsonValue, isJsonObject, type JsonValue} from '@research-assistant/workbench-backend-sdk/json-wire';
import {validateWordExplanationRecord} from './word-explanation-records.mts';

export const WORD_LIST_OPERATION = {name: 'list_runtime_word_explanations_exact', capability: 'dictionary.word-explanations', access: 'read', encoding: 'exact-json'} as const;
export const WORD_SAVE_OPERATION = {name: 'save_runtime_word_explanation_exact', capability: 'dictionary.word-explanations', access: 'write', encoding: 'exact-json'} as const;
export const WORD_DELETE_OPERATION = {name: 'delete_runtime_word_explanation_exact', capability: 'dictionary.word-explanations', access: 'write', encoding: 'exact-json'} as const;
export const WORD_LIST_STATEMENT = {id: 'word-explanations-list', path: 'data/word-explanations-list.v1.sql', access: 'read',
  parameters: [{dataType: 'text', nullable: false}, {dataType: 'text', nullable: false}], columns: [{dataType: 'text', nullable: false}]} as const;
export const WORD_ATTACHMENT_HASH_STATEMENT = {id: 'word-explanations-attachment-hash', path: 'data/word-explanations-attachment-hash.v1.sql', access: 'read',
  parameters: [{dataType: 'text', nullable: false}], columns: [{dataType: 'text', nullable: false}]} as const;
export const WORD_SAVE_STATEMENT = {id: 'word-explanations-save', path: 'data/word-explanations-save.v1.sql', access: 'write',
  parameters: [{dataType: 'text', nullable: false}, {dataType: 'text', nullable: false}, {dataType: 'text', nullable: false}, {dataType: 'text', nullable: false}], columns: []} as const;
export const WORD_DELETE_STATEMENT = {id: 'word-explanations-delete', path: 'data/word-explanations-delete.v1.sql', access: 'write',
  parameters: [{dataType: 'text', nullable: false}, {dataType: 'text', nullable: false}, {dataType: 'text', nullable: false}], columns: []} as const;
export const WORD_LIST_FILE_RESULT = {name: 'dictionary_word_records', capability: WORD_LIST_OPERATION.capability,
  operation: WORD_LIST_OPERATION.name, statement: WORD_LIST_STATEMENT.id} as const;
const CHUNK_BYTES = 65_536;
const broken = (): BackendFailure => new BackendFailure('plugin_file_input_invalid', '词义列表输入流无效。');

function listIdentity(value: ExactJsonValue): readonly [string, string] {
  const attachment = isJsonObject(value) ? value.attachmentId : undefined, hash = isJsonObject(value) ? value.contentSha256 : undefined;
  if (typeof attachment !== 'string' || typeof hash !== 'string' || Buffer.byteLength(attachment) > 128 || Buffer.byteLength(hash) !== 64)
    throw new BackendFailure('invalid_input', '附件身份无效。');
  return [attachment, hash];
}

/** Compatibility for the one demonstrated legacy TEXT conversion failure.
 * Other SQL, file, budget, lifecycle or unconfirmed failures stay unchanged. */
function readFailure(cause: unknown): unknown {
  if (!(cause instanceof BackendFailure) || cause.code !== 'plugin_data_sql_failed' || !isJsonObject(cause.details)) return cause;
  const detail = cause.details;
  if (detail.code !== cause.code || detail.resourceId !== WORD_LIST_STATEMENT.id || detail.resourceVersion !== 1 || detail.phase !== 'read'
    || typeof detail.packageKey !== 'string' || !/^[0-9a-f]{64}$/.test(detail.packageKey) || detail.outcome !== undefined
    || detail.safeCause !== 'TypeMismatch' || detail.sqliteCode !== 'TypeMismatch' || detail.sqliteExtendedCode !== 20) return cause;
  const mapped = new BackendFailure('storage_error', 'AI 运行数据保存失败，请重试；若持续失败请检查本地存储状态', {wordListSqlFailure: detail});
  mapped.cause = cause; return mapped;
}

async function list(context: OperationContext<ExactJsonValue>): Promise<ExactJsonValue> {
  const [attachment, hash] = listIdentity(context.payload), file = context.fileResult;
  if (file === undefined) throw new BackendFailure('plugin_file_mode_required', '词义列表需要已声明的文件结果通道。');
  try {await file.open(WORD_LIST_STATEMENT.id, [{kind: 'text', value: attachment}, {kind: 'text', value: hash}]);}
  catch (cause) {throw readFailure(cause);}
  // Core has already completed the one SQL statement and fatal UTF-8 checks
  // before open returns. Observe its full EOF before parsing any record.
  const chunks: Uint8Array[] = [];
  for (let chunk = await file.read(); chunk !== null; chunk = await file.read()) chunks.push(chunk);
  const input = Buffer.concat(chunks), result: JsonValue[] = [];
  for (let offset = 0; offset < input.length;) {
    if (input.length - offset < 9) throw broken();
    const kind = input.readUInt8(offset), length = input.readBigUInt64BE(offset + 1); offset += 9;
    if (kind < 1 || kind > 5 || length > BigInt(input.length - offset) || (kind !== 3 && length !== 0n)) throw broken();
    const size = Number(length); let value: JsonValue;
    try {
      if (kind !== 3) throw new Error('original list requires TEXT');
      value = decodeJsonValue(input.subarray(offset, offset + size));
    } catch {throw new BackendFailure('invalid_input', '已保存词义解释格式无效。');}
    validateWordExplanationRecord(value); result.push(value); offset += size;
  }
  // One bounded complete value, as in the original list. Chunking bypasses a
  // frame ceiling, not the memory needed for the complete decoded result.
  const output = encodeJsonValue(result);
  for (let offset = 0; offset < output.length; offset += CHUNK_BYTES) await file.write(output.subarray(offset, offset + CHUNK_BYTES));
  return null;
}

async function save(context: OperationContext<ExactJsonValue>): Promise<ExactJsonValue> {
  if (!isJsonObject(context.payload) || !isJsonObject(context.payload.draft)) {
    throw new BackendFailure('invalid_input', '词义解释或来源位置无效。');
  }
  const draft = context.payload.draft;
  validateWordExplanationRecord(draft as JsonValue);
  const attachment = draft.attachmentId as string;
  const hash = draft.contentSha256 as string;
  const rows = await context.read(WORD_ATTACHMENT_HASH_STATEMENT.id, [{kind: 'text', value: attachment}]);
  if (rows.length === 0 || rows[0]?.[0]?.kind !== 'text' || rows[0][0].value !== hash) {
    throw new BackendFailure('invalid_input', 'PDF 版本已改变，未将解释保存到其他附件。');
  }
  const segmentsJson = Buffer.from(encodeCanonicalJsonValue((draft.segments ?? null) as JsonValue)).toString();
  const id = createHash('sha256').update(`${attachment}:${hash}:${segmentsJson}`).digest('hex');
  const result: ExactJsonValue = {...draft, id};
  const payloadJson = Buffer.from(encodeCanonicalJsonValue(result as JsonValue)).toString();
  await context.write(WORD_SAVE_STATEMENT.id, [
    {kind: 'text', value: id},
    {kind: 'text', value: attachment},
    {kind: 'text', value: hash},
    {kind: 'text', value: payloadJson},
  ]);
  return result;
}

async function remove(context: OperationContext<ExactJsonValue>): Promise<ExactJsonValue> {
  const payload = context.payload;
  const id = isJsonObject(payload) ? payload.id : undefined;
  const attachmentId = isJsonObject(payload) ? payload.attachmentId : undefined;
  const contentSha256 = isJsonObject(payload) ? payload.contentSha256 : undefined;
  if (typeof id !== 'string' || typeof attachmentId !== 'string' || typeof contentSha256 !== 'string'
    || Buffer.byteLength(id) !== 64 || attachmentId === '' || Buffer.byteLength(attachmentId) > 128
    || Buffer.byteLength(contentSha256) !== 64) {
    throw new BackendFailure('invalid_input', '词义解释身份无效。');
  }
  await context.write(WORD_DELETE_STATEMENT.id, [
    {kind: 'text', value: id},
    {kind: 'text', value: attachmentId},
    {kind: 'text', value: contentSha256},
  ]);
  return null;
}

export function createLiteratureWordRecordHandlers(): Readonly<Record<string, OperationHandler<ExactJsonValue>>> {
  return {
    [WORD_LIST_OPERATION.name]: list,
    [WORD_SAVE_OPERATION.name]: save,
    [WORD_DELETE_OPERATION.name]: remove,
  };
}
