/** Row readers and decision helpers shared by the manual knowledge operations
 * migrated from Core's literature-knowledge-promotion. They keep the original
 * storage, not-found, revision-conflict and validation refusals, with the
 * original messages. */
import {
  BackendFailure,
  type DataValue,
  type JsonValue,
  type OperationContext,
} from '../../.dependencies/sdk/web/workbench-backend-sdk/lib/plugin-backend.js';
import {writeShape, type Shape} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/serde.js';
import {encodeCanonicalJsonValue} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/json-wire.js';
import type {JsonEncodeValue} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/serde-json.js';
import {knowledgeValidation} from './analysis-workflow.mts';

export type Row = readonly DataValue[];
export type ObjectValue = {readonly [key: string]: JsonValue};
/** One answer of the package's knowledge decision. */
export type Decision = {
  readonly kind: string; readonly rejection?: string | {readonly kind: string; readonly currentRevision?: bigint | number} | null;
  readonly result?: {readonly Ok?: unknown; readonly Err?: string};
}

export const textParam = (value: string): DataValue => ({kind: 'text', value});
export const optionalTextParam = (value: string | null): DataValue => value === null ? {kind: 'null', value: null} : {kind: 'text', value};
export const intParam = (value: bigint): DataValue => ({kind: 'integer', value});
export const realParam = (value: number): DataValue => ({kind: 'real', value});
export const nullParam: DataValue = {kind: 'null', value: null};
export const isRecord = (value: JsonValue | undefined): value is ObjectValue =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
export const invalid = (message: string): BackendFailure => new BackendFailure('invalid_input', message);
export const notFound = (): BackendFailure => new BackendFailure('not_found', '找不到研究对象或来源锚点');
export function revisionConflict(currentRevision: bigint | number | undefined): BackendFailure {
  return new BackendFailure('revision_conflict', `对象版本冲突；当前版本为 ${String(currentRevision)}`,
    currentRevision === undefined ? undefined : {currentRevision: Number(currentRevision)});
}
/** The package's knowledge decision; only its original answer is accepted. */
export const decide = (input: unknown): Decision => {const value: Decision = knowledgeValidation(input); return value;};
function decisionOf(decision: Decision): Decision {
  if (decision.kind === 'checked') return decision;
  throw new BackendFailure('temporary_unavailable', '知识校验暂不可用');
}
/** The string rejection of a `checked` decision, or null. */
export function rejectionOf(decision: Decision): string | null {
  const rejection = decisionOf(decision).rejection ?? null;
  if (rejection !== null && typeof rejection !== 'string') throw new BackendFailure('temporary_unavailable', '知识校验暂不可用');
  return rejection;
}
/** A `checked` decision on an input: its rejection is the caller's invalid input. */
export function checked(input: unknown): void {
  const rejection = rejectionOf(decide(input));
  if (rejection !== null) throw invalid(rejection);
}
const mismatch = (statement: string, column: number, expected: string): BackendFailure =>
  new BackendFailure('storage_error', `知识数据库操作失败：Invalid column type: expected ${expected}（${statement}[${column}]）`);
export const rowText = (row: Row, index: number, statement: string): string => {
  const value = row[index];
  if (value?.kind !== 'text') throw mismatch(statement, index, 'TEXT');
  return value.value;
};
export const rowNullableText = (row: Row, index: number, statement: string): string | null => {
  const value = row[index];
  if (value?.kind === 'null') return null;
  if (value?.kind !== 'text') throw mismatch(statement, index, 'TEXT');
  return value.value;
};
export const rowInt = (row: Row, index: number, statement: string): number => {
  const value = row[index];
  if (value?.kind !== 'integer') throw mismatch(statement, index, 'INTEGER');
  return Number(value.value);
};
export const rowNullableInt = (row: Row, index: number, statement: string): number | null => {
  const value = row[index];
  if (value?.kind === 'null') return null;
  if (value?.kind !== 'integer') throw mismatch(statement, index, 'INTEGER');
  return Number(value.value);
};
/** A REAL column; SQLite returns an INTEGER value for a whole number. */
export const rowReal = (row: Row, index: number, statement: string): number => {
  const value = row[index];
  if (value?.kind === 'real') return value.value;
  if (value?.kind === 'integer') return Number(value.value);
  throw mismatch(statement, index, 'REAL');
};
/** The only row of a required read; a missing row is the original not-found. */
export async function requiredRow(context: OperationContext, statement: string, args: readonly DataValue[] = []): Promise<Row> {
  const row = (await context.read(statement, args))[0];
  if (row === undefined) throw notFound();
  return row;
}
/** An `exists` statement. Its missing row is a storage failure, as the original `first` is. */
export async function exists(context: OperationContext, statement: string, id: string): Promise<boolean> {
  const row = (await context.read(statement, [textParam(id)]))[0];
  if (row === undefined) throw new BackendFailure('storage_error', `知识数据库操作失败：Query returned no rows（${statement}）`);
  return rowInt(row, 0, statement) !== 0;
}
/** Canonical JSON, as the original Core writers stored a snapshot: keys sorted,
 * 64-bit integers as integers, an empty option omitted. */
export function canonicalJson(value: object): string {
  try {
    return new TextDecoder().decode(encodeCanonicalJsonValue(value as unknown as JsonEncodeValue));
  } catch (cause) {
    throw invalid(String(cause));
  }
}
/** The original storage encoding of a revision snapshot: its contract shape, then canonical JSON. */
export function snapshotJson(shape: Shape, value: unknown): string {
  let shaped: object;
  try {
    shaped = writeShape(shape, value) as object;
  } catch (cause) {
    throw invalid(String(cause));
  }
  return canonicalJson(shaped);
}
/** The payload as an object, or the original invalid input. */
export function payloadRecord(payload: JsonValue | undefined, message: string): ObjectValue {
  if (!isRecord(payload)) throw invalid(message);
  return payload;
}
export function fieldString(record: ObjectValue, key: string, message: string): string {
  const value = record[key];
  if (typeof value !== 'string') throw invalid(message);
  return value;
}
/** Any i64 is accepted here; the original revision decision answers a stale or negative one. */
export function fieldRevision(record: ObjectValue, key: string, message: string): number {
  const value = record[key];
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw invalid(message);
  return value;
}
