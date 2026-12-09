import {randomUUID} from 'node:crypto';
import {
  BackendFailure,
  type DataValue,
  type JsonValue,
  type OperationContext,
  type OperationHandler,
} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {
  decodeJsonValue,
  encodeCanonicalJsonValue,
  isJsonObject,
  type JsonValue as WireJsonValue,
} from '@research-assistant/workbench-backend-sdk/json-wire';
import {
  prepareBrowserCapture,
  type BrowserCaptureInput,
  type PreparedCapture,
  type PreparedCaptureAttachment,
  type PreparedStandaloneCapture,
} from './browser-capture.mts';
import {type CatalogSaveOutcome, type CatalogSavePlan, type PreparedDoi} from './catalog-save.mts';
import {persistCatalogPlan, prepareDoiField} from './plugin-backend-catalog.mts';

export const CONNECTOR_CAPTURE_CAPABILITY = 'connector.capture';

type FieldType = 'text' | 'integer' | 'real';
interface FieldSpec {readonly dataType: FieldType; readonly nullable: boolean}
interface StatementSpec {
  readonly id: string;
  readonly path: string;
  readonly access: 'read' | 'write';
  readonly parameters: readonly FieldSpec[];
  readonly columns: readonly FieldSpec[];
}

const textField: FieldSpec = {dataType: 'text', nullable: false};

export const LITERATURE_BROWSER_CAPTURE_STATEMENTS: readonly StatementSpec[] = [
  {id: 'browser-capture-session-receipt', path: 'data/browser-capture-session-receipt.v1.sql', access: 'read', parameters: [textField, textField], columns: [textField, textField]},
  {id: 'browser-capture-session-insert', path: 'data/browser-capture-session-insert.v1.sql', access: 'write', parameters: [textField, textField, textField, textField, textField], columns: []},
  {id: 'browser-capture-session-finish', path: 'data/browser-capture-session-finish.v1.sql', access: 'write', parameters: [textField, textField, textField], columns: []},
  {id: 'browser-capture-status-receipt', path: 'data/browser-capture-status-receipt.v1.sql', access: 'read', parameters: [textField, textField], columns: [textField]},
  {id: 'browser-capture-status-attachments', path: 'data/browser-capture-status-attachments.v1.sql', access: 'read', parameters: [textField, textField], columns: [textField]},
  {id: 'browser-capture-item-insert', path: 'data/browser-capture-item-insert.v1.sql', access: 'write', parameters: [textField, textField, textField, textField, textField, textField], columns: []},
  {id: 'browser-capture-provenance-source', path: 'data/browser-capture-provenance-source.v1.sql', access: 'write', parameters: [textField, textField], columns: []},
  {id: 'browser-capture-identifier-insert', path: 'data/browser-capture-identifier-insert.v1.sql', access: 'write', parameters: [textField, textField, textField, textField, textField], columns: []},
  {id: 'browser-capture-active-parent', path: 'data/browser-capture-active-parent.v1.sql', access: 'read', parameters: [textField, textField, textField], columns: [textField]},
  {id: 'browser-capture-attachment-receipt', path: 'data/browser-capture-attachment-receipt.v1.sql', access: 'read', parameters: [textField, textField, textField], columns: [textField, textField]},
  {id: 'browser-capture-attachment-label', path: 'data/browser-capture-attachment-label.v1.sql', access: 'write', parameters: [textField, textField, textField], columns: []},
  {id: 'browser-capture-attachment-insert', path: 'data/browser-capture-attachment-insert.v1.sql', access: 'write', parameters: [textField, textField, textField, textField, textField, textField, textField, textField, textField], columns: []},
];

type Row = readonly DataValue[];

const textParam = (value: string): DataValue => ({kind: 'text', value});
const realParam = (value: number): DataValue => ({kind: 'real', value});

const isObj = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

const rowText = (row: Row, index: number, label: string): string => {
  const value = row[index];
  if (value?.kind !== 'text') throw new BackendFailure('storage_error', `浏览器采集数据行格式无效：${label}[${index}]`);
  return value.value;
};

const rowBool = (rows: readonly Row[], label: string): boolean => {
  const row = rows[0];
  if (row === undefined) return false;
  const value = row[0];
  if (value?.kind !== 'integer') throw new BackendFailure('storage_error', `浏览器采集计数格式无效：${label}`);
  return value.value !== 0n;
};

function toPlainJson(value: unknown): JsonValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return value;
  if (typeof value === 'bigint') return Number(value);
  if (Array.isArray(value)) return value.map(toPlainJson);
  if (isObj(value)) {
    const out: Record<string, JsonValue> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) out[k] = toPlainJson(v);
    }
    return out;
  }
  return null;
}

function canonicalJsonText(value: unknown): string {
  return Buffer.from(encodeCanonicalJsonValue(value as WireJsonValue)).toString('utf8');
}

function decodeWireJson(raw: string | null): WireJsonValue {
  if (raw === null) return null;
  try {
    return decodeJsonValue(Buffer.from(raw, 'utf8'));
  } catch {
    throw new BackendFailure('invalid_input', 'Invalid browser capture JSON payload');
  }
}

function decodeStoredReceipt(raw: string): JsonValue {
  try {
    return toPlainJson(decodeJsonValue(Buffer.from(raw, 'utf8')));
  } catch {
    throw new BackendFailure('storage_error', 'Stored browser capture receipt JSON is invalid');
  }
}

function field(value: WireJsonValue, key: string): WireJsonValue | undefined {
  return isJsonObject(value) ? value[key] : undefined;
}

function savePlan(outcome: CatalogSaveOutcome): CatalogSavePlan {
  if (outcome.kind === 'planned' && outcome.plan.item.id === null) return outcome.plan;
  if (outcome.kind === 'rejected') throw new BackendFailure('invalid_input', 'Invalid browser capture request');
  throw new BackendFailure('storage_error', 'browser_capture_target_identity_mismatch');
}

function buildCaptureInput(
  route: string,
  scope: string,
  payload: WireJsonValue,
  sessionId: string | null,
  metadata: WireJsonValue,
  binary: {readonly byteSize: number; readonly startsWithPdf: boolean; readonly sha256: string; readonly stagingToken: string} | null,
): BrowserCaptureInput {
  switch (route) {
    case 'saveItems': {
      const items = field(payload, 'items');
      const doi: PreparedDoi[] = [];
      for (const raw of Array.isArray(items) ? items : []) {
        const value = field(raw, 'DOI');
        const rawDoi = typeof value === 'string' ? value : '';
        doi.push(prepareDoiField(rawDoi));
      }
      return {kind: 'items', scope, payload, doi};
    }
    case 'saveSnapshot':
      return {kind: 'snapshot', scope, payload};
    case 'saveAttachment':
    case 'saveStandaloneAttachment': {
      if (binary === null) return {kind: 'unsupported'};
      return {
        kind: route === 'saveAttachment' ? 'attachment' : 'standalone',
        scope,
        sessionId: sessionId ?? '',
        metadata: metadata ?? null,
        pdf: {byteSize: BigInt(binary.byteSize), startsWithPdf: binary.startsWithPdf, sha256: binary.sha256},
      };
    }
    case 'sessionStatus': {
      const id = field(payload, 'sessionID');
      return {kind: 'sessionStatus', scope, sessionId: typeof id === 'string' ? id : ''};
    }
    case 'updateSession':
      return {kind: 'updateSession', scope, payload};
    case 'getRecognizedItem':
      return {kind: 'recognizedItem', scope, payload};
    case 'getSelectedCollection':
      return {kind: 'selectedLibrary'};
    case 'getClientHostnames':
    case 'proxies':
      return {kind: 'clientHostnames'};
    case 'delaySync':
      return {kind: 'delaySync'};
    case 'hasAttachmentResolvers':
      return {kind: 'attachmentResolvers'};
    default:
      return {kind: 'unsupported'};
  }
}

async function readSessionReceipt(
  context: OperationContext,
  scope: string,
  sessionId: string,
  requestSha256: string,
): Promise<JsonValue | undefined> {
  const rows = await context.read('browser-capture-session-receipt', [textParam(scope), textParam(sessionId)]);
  const row = rows[0];
  if (row === undefined) return undefined;
  const storedSha = rowText(row, 0, 'browser-capture-session-receipt');
  if (storedSha !== requestSha256) {
    throw new BackendFailure('capture_conflict', 'Capture identity already contains different data');
  }
  return decodeStoredReceipt(rowText(row, 1, 'browser-capture-session-receipt'));
}

async function readAttachmentReceipt(
  context: OperationContext,
  scope: string,
  plan: PreparedCaptureAttachment,
): Promise<JsonValue | undefined> {
  const rows = await context.read('browser-capture-attachment-receipt', [
    textParam(scope), textParam(plan.sessionId), textParam(plan.externalId),
  ]);
  const row = rows[0];
  if (row === undefined) return undefined;
  if (rowText(row, 0, 'browser-capture-attachment-receipt') !== plan.requestSha256) {
    throw new BackendFailure('capture_conflict', 'Capture identity already contains different data');
  }
  return decodeStoredReceipt(rowText(row, 1, 'browser-capture-attachment-receipt'));
}

async function commitCapturedPdf(
  context: OperationContext,
  itemId: string,
  plan: PreparedCaptureAttachment,
  stagingToken: string,
): Promise<{readonly id: string; readonly contentSha256: string; readonly byteSize: number}> {
  const committed = await context.callParticipant('core.content-objects', 'commitStagedPayload', {
    stagingToken,
    mimeType: 'application/pdf',
  });
  if (!isObj(committed) || typeof committed.sha256 !== 'string' || typeof committed.byteSize !== 'number') {
    throw new BackendFailure('storage_error', 'PDF 内容对象落盘返回格式无效');
  }
  const sha256 = committed.sha256;
  const byteSize = committed.byteSize;
  if (rowBool(await context.read('attachment-same-item-hash', [textParam(itemId), textParam(sha256)]), 'attachment-same-item-hash')) {
    throw new BackendFailure('capture_conflict', '该文献已关联相同的 PDF 附件');
  }
  const attachmentId = randomUUID();
  await context.write('attachment-insert', [
    textParam(attachmentId), textParam(itemId), textParam(sha256), textParam(plan.displayName), textParam(plan.sourceUrl),
  ]);
  await context.write('browser-capture-attachment-label', [
    textParam(attachmentId), textParam(plan.displayName), textParam(plan.sourceUrl),
  ]);
  const otherRows = await context.read('attachment-other-items', [textParam(sha256), textParam(itemId)]);
  for (const row of otherRows) {
    const otherId = rowText(row, 0, 'attachment-other-items');
    await context.write('catalog-save-duplicate-insert', [
      textParam(randomUUID()), textParam(itemId), textParam(otherId), textParam('pdf_sha256'), realParam(1.0),
    ]);
  }
  return {id: attachmentId, contentSha256: sha256, byteSize};
}

async function executeCapturePlan(
  context: OperationContext,
  scope: string,
  plan: PreparedCapture,
): Promise<JsonValue> {
  const existing = await readSessionReceipt(context, scope, plan.sessionId, plan.requestSha256);
  if (existing !== undefined) return existing;
  await context.write('browser-capture-session-insert', [
    textParam(scope), textParam(plan.sessionId), textParam(plan.operation),
    textParam(plan.requestSha256), textParam(plan.payloadJson),
  ]);
  const saved: JsonValue[] = [];
  for (const item of plan.items) {
    const itemId = await persistCatalogPlan(context, savePlan(item.save));
    const originalType = isObj(item.raw) && typeof item.raw.itemType === 'string' ? item.raw.itemType : null;
    if (originalType === null) throw new BackendFailure('invalid_input', 'Invalid browser capture request');
    await context.write('browser-capture-item-insert', [
      textParam(scope), textParam(plan.sessionId), textParam(item.externalId),
      textParam(itemId), textParam(originalType), textParam(canonicalJsonText(item.raw)),
    ]);
    for (const identifier of item.identifiers) {
      if (typeof identifier === 'string') {
        throw new BackendFailure(identifier === 'invalidInput' ? 'invalid_input' : 'unsupported', 'Invalid browser capture request');
      }
      await context.write('browser-capture-identifier-insert', [
        textParam(randomUUID()), textParam(itemId), textParam(identifier.kind),
        textParam(identifier.normalized), textParam(identifier.display),
      ]);
    }
    await context.write('catalog-save-search-delete', [textParam(itemId)]);
    await context.write('catalog-save-search-insert', [textParam(itemId)]);
    await context.write('browser-capture-provenance-source', [
      textParam(itemId), textParam(canonicalJsonText(item.sourceReference)),
    ]);
    saved.push({
      id: toPlainJson(item.receipt.id),
      itemID: itemId,
      itemType: item.receipt.itemType,
      title: item.receipt.title,
      warnings: toPlainJson(item.receipt.warnings),
    });
  }
  const receipt: JsonValue = {sessionID: plan.sessionId, items: saved};
  await context.write('browser-capture-session-finish', [
    textParam(scope), textParam(plan.sessionId), textParam(canonicalJsonText(receipt)),
  ]);
  return receipt;
}

async function executeAttachmentPlan(
  context: OperationContext,
  scope: string,
  plan: PreparedCaptureAttachment,
  stagingToken: string,
): Promise<JsonValue> {
  const existing = await readAttachmentReceipt(context, scope, plan);
  if (existing !== undefined) return existing;
  const parentRows = await context.read('browser-capture-active-parent', [
    textParam(scope), textParam(plan.sessionId), textParam(plan.parentExternalId),
  ]);
  const parent = parentRows[0];
  if (parent === undefined) {
    throw new BackendFailure('not_found', 'Capture session or active parent item was not found');
  }
  const itemId = rowText(parent, 0, 'browser-capture-active-parent');
  const attachment = await commitCapturedPdf(context, itemId, plan, stagingToken);
  const receipt: JsonValue = {
    id: toPlainJson(plan.originalId),
    itemID: itemId,
    attachmentID: attachment.id,
    contentSha256: attachment.contentSha256,
    byteSize: attachment.byteSize,
  };
  await context.write('browser-capture-attachment-insert', [
    textParam(scope), textParam(plan.sessionId), textParam(plan.externalId), textParam(itemId),
    textParam(attachment.id), textParam(plan.requestSha256), textParam(plan.metadataJson),
    textParam(attachment.contentSha256), textParam(canonicalJsonText(receipt)),
  ]);
  return receipt;
}

async function executeStandalonePlan(
  context: OperationContext,
  scope: string,
  plan: PreparedStandaloneCapture,
  stagingToken: string,
): Promise<JsonValue> {
  const attachmentPlan = plan.attachment;
  const existing = await readSessionReceipt(context, scope, attachmentPlan.sessionId, attachmentPlan.requestSha256);
  if (existing !== undefined) return existing;
  await context.write('browser-capture-session-insert', [
    textParam(scope), textParam(attachmentPlan.sessionId), textParam('standalone'),
    textParam(attachmentPlan.requestSha256), textParam(attachmentPlan.metadataJson),
  ]);
  const itemId = await persistCatalogPlan(context, savePlan(plan.save));
  const originalType = isObj(plan.raw) && typeof plan.raw.itemType === 'string' ? plan.raw.itemType : null;
  if (originalType === null) throw new BackendFailure('invalid_input', 'Invalid browser capture request');
  await context.write('browser-capture-item-insert', [
    textParam(scope), textParam(attachmentPlan.sessionId), textParam('standalone'),
    textParam(itemId), textParam(originalType), textParam(canonicalJsonText(plan.raw)),
  ]);
  await context.write('browser-capture-provenance-source', [
    textParam(itemId), textParam(canonicalJsonText(plan.sourceReference)),
  ]);
  const attachment = await commitCapturedPdf(context, itemId, attachmentPlan, stagingToken);
  const receipt: JsonValue = {
    sessionID: attachmentPlan.sessionId,
    itemID: itemId,
    attachmentID: attachment.id,
    contentSha256: attachment.contentSha256,
    byteSize: attachment.byteSize,
    canRecognize: false,
    metadataPending: true,
  };
  await context.write('browser-capture-attachment-insert', [
    textParam(scope), textParam(attachmentPlan.sessionId), textParam(attachmentPlan.externalId), textParam(itemId),
    textParam(attachment.id), textParam(attachmentPlan.requestSha256), textParam(attachmentPlan.metadataJson),
    textParam(attachment.contentSha256), textParam(canonicalJsonText(receipt)),
  ]);
  await context.write('browser-capture-session-finish', [
    textParam(scope), textParam(attachmentPlan.sessionId), textParam(canonicalJsonText(receipt)),
  ]);
  return receipt;
}

async function executeSessionStatus(
  context: OperationContext,
  scope: string,
  sessionId: string,
): Promise<JsonValue> {
  const rows = await context.read('browser-capture-status-receipt', [textParam(scope), textParam(sessionId)]);
  const row = rows[0];
  if (row === undefined) {
    throw new BackendFailure('not_found', 'Capture session or active parent item was not found');
  }
  const attachmentRows = await context.read('browser-capture-status-attachments', [textParam(scope), textParam(sessionId)]);
  return {
    sessionID: sessionId,
    receipt: decodeStoredReceipt(rowText(row, 0, 'browser-capture-status-receipt')),
    attachments: attachmentRows.map(item => decodeStoredReceipt(rowText(item, 0, 'browser-capture-status-attachments'))),
  };
}

export function createLiteratureBrowserCaptureHandlers(): Readonly<Record<string, OperationHandler>> {
  return {
    async handle_browser_capture(context) {
      if (!isObj(context.payload)) throw new BackendFailure('invalid_input', 'Invalid browser capture request');
      const route = typeof context.payload.route === 'string' ? context.payload.route : '';
      const scope = typeof context.payload.scope === 'string' ? context.payload.scope : '';
      const payloadJson = context.payload.payloadJson === null || context.payload.payloadJson === undefined
        ? null : typeof context.payload.payloadJson === 'string' ? context.payload.payloadJson : (() => {throw new BackendFailure('invalid_input', 'Invalid payloadJson');})();
      const sessionId = context.payload.sessionId === null || context.payload.sessionId === undefined
        ? null : typeof context.payload.sessionId === 'string' ? context.payload.sessionId : (() => {throw new BackendFailure('invalid_input', 'Invalid sessionId');})();
      const metadataJson = context.payload.metadataJson === null || context.payload.metadataJson === undefined
        ? null : typeof context.payload.metadataJson === 'string' ? context.payload.metadataJson : (() => {throw new BackendFailure('invalid_input', 'Invalid metadataJson');})();
      const rawBinary = context.payload.binary;
      let binary: {readonly byteSize: number; readonly startsWithPdf: boolean; readonly sha256: string; readonly stagingToken: string} | null = null;
      if (rawBinary !== null && rawBinary !== undefined) {
        if (
          !isObj(rawBinary)
          || typeof rawBinary.byteSize !== 'number'
          || typeof rawBinary.startsWithPdf !== 'boolean'
          || typeof rawBinary.sha256 !== 'string'
          || typeof rawBinary.stagingToken !== 'string'
        ) {
          throw new BackendFailure('invalid_input', 'Invalid binary capture observation');
        }
        binary = {
          byteSize: rawBinary.byteSize,
          startsWithPdf: rawBinary.startsWithPdf,
          sha256: rawBinary.sha256,
          stagingToken: rawBinary.stagingToken,
        };
      }

      const payload = decodeWireJson(payloadJson);
      const metadata = decodeWireJson(metadataJson);
      const input = buildCaptureInput(route, scope, payload, sessionId, metadata, binary);
      const prepared = prepareBrowserCapture(input);

      switch (prepared.kind) {
        case 'capture':
          return executeCapturePlan(context, scope, prepared.plan);
        case 'attachment':
          if (binary === null) throw new BackendFailure('invalid_input', 'Missing binary attachment payload');
          return executeAttachmentPlan(context, scope, prepared.plan, binary.stagingToken);
        case 'standalone':
          if (binary === null) throw new BackendFailure('invalid_input', 'Missing binary standalone payload');
          return executeStandalonePlan(context, scope, prepared.plan, binary.stagingToken);
        case 'session': {
          const receipt = await executeSessionStatus(context, scope, prepared.sessionId);
          switch (prepared.projection) {
            case 'full': return receipt;
            case 'sessionId': return {sessionID: prepared.sessionId};
            case 'null': return null;
          }
        }
        case 'value':
          return toPlainJson(prepared.value);
        case 'rejected':
          throw new BackendFailure(
            prepared.reason === 'invalidInput' ? 'invalid_input' : 'unsupported',
            prepared.reason === 'invalidInput' ? 'Invalid browser capture request' : 'This connector capability is not supported',
          );
      }
    },
  };
}
