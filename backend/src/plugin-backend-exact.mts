/** Adapt existing plain operations and expose explicitly exact NAL operations. */
import {BackendFailure, PluginBackendProtocolError, type DataValue, type ExactJsonValue, type JsonValue, type OperationContext, type OperationHandler} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {decodeJsonValue, encodeJsonValue} from '@research-assistant/workbench-backend-sdk/json-wire';
import {decodeNalContent, decodeStoredNalRow, prepareNalSavePlan} from './nal-query-backend.mts';
import {createLiteratureWordRecordHandlers} from './plugin-backend-word-records.mts';

const unsafe = () => new BackendFailure('plugin_backend_value_unsafe', '插件协议无法无损传输该数值。');
function legacy(value: ExactJsonValue): JsonValue {
  if (typeof value === 'bigint') {
    if (value < BigInt(Number.MIN_SAFE_INTEGER) || value > BigInt(Number.MAX_SAFE_INTEGER)) throw unsafe();
    return Number(value);
  }
  if (typeof value === 'number' && (!Number.isFinite(value) || Object.is(value, -0))) throw unsafe();
  if (Array.isArray(value)) return value.map(legacy);
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k,v]) => [k,legacy(v)]));
  return value as JsonValue;
}
function result(value: JsonValue): ExactJsonValue {
  // Match the former v1 JSON encoding (including -0 becoming 0), then keep
  // those JS numbers as floats in the v2 wire. Re-decoding integer tokens as
  // bigint would make ordinary pre-existing results fail Core's exact guard.
  try {
    const text = JSON.stringify(value, (_key, item: unknown) => {
      if (typeof item === 'bigint' || typeof item === 'number' && !Number.isFinite(item))
        throw new PluginBackendProtocolError('plugin_backend_value_unsafe');
      return item;
    });
    if (text === undefined) throw new PluginBackendProtocolError('plugin_backend_value_unsafe');
    return JSON.parse(text) as JsonValue;
  } catch (cause) {
    throw cause instanceof PluginBackendProtocolError ? cause : new PluginBackendProtocolError('plugin_backend_value_unsafe');
  }
}
function legacyFailure(cause: unknown): never {
  if (cause instanceof BackendFailure && cause.details !== undefined) throw new BackendFailure(cause.code, cause.message, legacy(cause.details));
  throw cause;
}
function adapt(handler: OperationHandler): OperationHandler<ExactJsonValue> {
  return async context => {
    const wrapped: OperationContext = {
      operation: context.operation, access: context.access, payload: legacy(context.payload),
      read: (statement, args) => context.read(statement, args),
      write: (statement, args) => context.write(statement, args),
      notifyDelete: (entity, id) => context.notifyDelete(entity, id),
      async callParticipant(participant, action, payload) {
        try {return legacy(await context.callParticipant(participant, action, payload));} catch (cause) {return legacyFailure(cause);}
      },
    };
    try {return result(await handler(wrapped));}
    catch (cause) {
      if (cause instanceof BackendFailure && cause.details !== undefined) throw new BackendFailure(cause.code, cause.message, result(cause.details as JsonValue));
      throw cause;
    }
  };
}
const invalid = (message: string) => new BackendFailure('invalid_input', message);
const object = (value: ExactJsonValue, message: string): Readonly<Record<string, ExactJsonValue>> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw invalid(message);
  return value as Readonly<Record<string, ExactJsonValue>>;
};
const rowInteger = (value: DataValue | undefined): bigint => {if (value?.kind !== 'integer') throw new BackendFailure('storage_error', '查询集合结果不符合固定列类型。');return value.value;};
const rowText = (value: DataValue | undefined): string => {if (value?.kind !== 'text') throw new BackendFailure('storage_error', '查询集合结果不符合固定列类型。');return value.value;};
async function readQuery(context: OperationContext<ExactJsonValue>): Promise<ExactJsonValue> {
  const rows = await context.read('nal-query-read'), row = rows[0];
  if (row === undefined || rows.length !== 1 || row.length !== 4) throw new BackendFailure('storage_error', '查询集合结果不符合固定列类型。');
  const revision = rowInteger(row[0]);
  const cache = row[2]?.kind === 'null' ? null : rowText(row[2]);
  let value;
  try {value = cache === null ? null : decodeJsonValue(Buffer.from(cache));} catch {throw new BackendFailure('invalid_input', '关系数据结构无效', {queryErrorKind: 'nal_query_invalid_structure'});}
  // Decode the structure without passing the i64 revision through the plain
  // number-only decoder; the exact wire carries the original SQLite integer.
  const base = decodeStoredNalRow(0n, rowText(row[1]), null, rowInteger(row[3]) !== 0n);
  if (base === null || typeof base !== 'object' || Array.isArray(base)) throw invalid('关系数据结构无效');
  return {...base, revision, cache:value};
}
async function writeQuery(context: OperationContext<ExactJsonValue>): Promise<ExactJsonValue> {
  const request = object(context.payload, '查询集合保存请求无效。');
  const rev = request.expectedRevision;
  const revision = typeof rev === 'bigint' && rev >= -(1n << 63n) && rev <= (1n << 63n) - 1n ? rev : null;
  if (revision === null) throw invalid('查询集合修订版本无效。');
  if (!Object.hasOwn(request, 'value')) throw invalid('关系数据结构无效');
  const input = object(request.value!, '关系数据结构无效');
  const {cache: inputCache, ...other} = input;
  const content = decodeNalContent({...legacy(other) as Record<string, JsonValue>, cache: null});
  const plan = prepareNalSavePlan(content), cache = inputCache ?? null;
  const cacheJson = cache === null ? null : Buffer.from(encodeJsonValue(cache)).toString();
  if (Buffer.byteLength(plan.definitionsJson) + (cacheJson === null ? 0 : Buffer.byteLength(cacheJson)) > 32 * 1024 * 1024) throw invalid('查询缓存过大');
  const affected = await context.write('nal-query-save', [
    {kind:'text',value:plan.definitionsJson},cacheJson === null ? {kind:'null',value:null} : {kind:'text',value:cacheJson},
    {kind:'integer',value:content.legacyImported ? 1n : 0n},{kind:'integer',value:revision},
  ]);
  if (affected !== 1n) throw new BackendFailure('invalid_input','查询集合已变化，请重试', {queryErrorKind:'nal_query_cas_conflict', queryExpectedRevision:revision, queryOutcome:{status:'rolledBack'}});
  return readQuery(context);
}
export function createExactLiteratureBackendHandlers(handlers: Readonly<Record<string, OperationHandler>>): Readonly<Record<string, OperationHandler<ExactJsonValue>>> {
  return {...Object.fromEntries(Object.entries(handlers).map(([name, handler]) => [name,adapt(handler)])),
    read_runtime_nal_query_collections_exact: readQuery, save_runtime_nal_query_collections_exact: writeQuery,
    ...createLiteratureWordRecordHandlers()};
}
