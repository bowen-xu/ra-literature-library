import {randomUUID} from 'node:crypto';
import {
  BackendFailure,
  type DataValue,
  type JsonValue,
  type OperationContext,
  type OperationHandler,
} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {encodeCanonicalJsonValue} from '@research-assistant/workbench-backend-sdk/json-wire';
import type {
  AiCandidate,
  AiCandidateRevision,
  AiOverviewFieldConfirmation,
} from '../../src/domain/ai/index.ts';
import {confirmedFieldsUnchanged, quotesAndKind, type CandidatePayload} from './candidate-revision.mts';
import {
  fieldPlan,
  prepareUnit,
  qualifyOverview,
  replayKey,
  resetEligibility,
  resetField,
  resetStateFlags,
  selectFields,
  validateConfirmationDraft,
  validateKey,
  wholeBatchKey,
  type AiOverviewConfirmationBatch,
  type AiOverviewFieldConfirmationDraft,
} from './paper-confirmation.mts';

export const LITERATURE_AI_CANDIDATES_CAPABILITY = 'literature.ai-candidates';

type Row = readonly DataValue[];

const textParam = (value: string): DataValue => ({kind: 'text', value});
const optionalTextParam = (value: string | null): DataValue =>
  value === null ? {kind: 'null', value: null} : {kind: 'text', value};
const integerParam = (value: number | bigint): DataValue => ({
  kind: 'integer',
  value: typeof value === 'bigint' ? value : BigInt(value),
});

function trimUnicode(value: string): string {
  return value.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '');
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

function requireSafeInt(record: {readonly [key: string]: JsonValue}, field: string, message: string): number {
  const value = record[field];
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw new BackendFailure('invalid_input', message);
  return value;
}

function requireStringArray(record: {readonly [key: string]: JsonValue}, field: string, message: string): string[] {
  const value = record[field];
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) {
    throw new BackendFailure('invalid_input', message);
  }
  return value as string[];
}

function rowText(row: Row, index: number, group: string): string {
  const value = row[index];
  if (value?.kind !== 'text') throw new BackendFailure('storage_error', `文献数据库行格式无效：${group}[${index}] requires text`);
  return value.value;
}

function rowOptionalText(row: Row, index: number, group: string): string | null {
  const value = row[index];
  if (value?.kind === 'null') return null;
  if (value?.kind !== 'text') throw new BackendFailure('storage_error', `文献数据库行格式无效：${group}[${index}] requires text or null`);
  return value.value;
}

function rowInt(row: Row, index: number, group: string): number {
  const value = row[index];
  if (value?.kind !== 'integer') throw new BackendFailure('storage_error', `文献数据库行格式无效：${group}[${index}] requires integer`);
  return Number(value.value);
}

function rowOptionalInt(row: Row, index: number, group: string): number | null {
  const value = row[index];
  if (value?.kind === 'null') return null;
  if (value?.kind !== 'integer') throw new BackendFailure('storage_error', `文献数据库行格式无效：${group}[${index}] requires integer or null`);
  return Number(value.value);
}

function isTerminalState(state: string): boolean {
  return state === 'accepted_unchanged' || state === 'accepted_after_edit' || state === 'rejected';
}

function canonicalJson(value: JsonValue): string {
  return Buffer.from(encodeCanonicalJsonValue(value)).toString('utf8');
}

function mapOverviewConfirmationRow(row: Row, group: string): AiOverviewFieldConfirmation {
  const undoneAt = rowOptionalText(row, 10, group);
  const reviewResetAt = rowOptionalText(row, 11, group);
  return {
    id: rowText(row, 0, group),
    batchId: rowText(row, 1, group),
    candidateId: rowText(row, 2, group),
    candidateRevision: rowInt(row, 3, group),
    fieldKind: rowText(row, 4, group) as AiOverviewFieldConfirmation['fieldKind'],
    fieldPayloadHash: rowText(row, 5, group),
    decisionKind: rowText(row, 6, group) as AiOverviewFieldConfirmation['decisionKind'],
    targetReadingUnitId: rowText(row, 7, group),
    targetAppliedRevision: rowInt(row, 8, group),
    createdAt: rowText(row, 9, group),
    active: undoneAt === null,
    ...(undoneAt !== null ? {undoneAt} : {}),
    ...(reviewResetAt !== null ? {reviewResetAt} : {}),
  };
}

async function loadOverviewConfirmationsForCandidate(
  context: OperationContext,
  candidateId: string,
): Promise<AiOverviewFieldConfirmation[]> {
  const rows = await context.read('ai-overview-confirmations-for-candidate', [textParam(candidateId)]);
  return rows.map(row => mapOverviewConfirmationRow(row, 'ai-overview-confirmations-for-candidate'));
}

async function loadConfirmationBatch(
  context: OperationContext,
  batchId: string,
): Promise<AiOverviewConfirmationBatch> {
  const rows = await context.read('ai-overview-batch-get', [textParam(batchId)]);
  const row = rows[0];
  if (row === undefined) throw new BackendFailure('invalid_input', '找不到确认批次');
  const fieldRows = await context.read('ai-overview-confirmations-for-batch', [textParam(batchId)]);
  const fieldConfirmations = fieldRows.map(item => mapOverviewConfirmationRow(item, 'ai-overview-confirmations-for-batch'));
  const projectId = rowOptionalText(row, 5, 'ai-overview-batch-get');
  const undoneAt = rowOptionalText(row, 8, 'ai-overview-batch-get');
  return {
    id: rowText(row, 0, 'ai-overview-batch-get'),
    candidateId: rowText(row, 1, 'ai-overview-batch-get'),
    candidateRevision: rowInt(row, 2, 'ai-overview-batch-get'),
    scopeKind: rowText(row, 3, 'ai-overview-batch-get') as AiOverviewConfirmationBatch['scopeKind'],
    paperId: rowText(row, 4, 'ai-overview-batch-get'),
    ...(projectId !== null ? {projectId} : {}),
    idempotencyKey: rowText(row, 6, 'ai-overview-batch-get'),
    createdAt: rowText(row, 7, 'ai-overview-batch-get'),
    active: fieldConfirmations.some(field => field.active),
    ...(undoneAt !== null ? {undoneAt} : {}),
    fieldConfirmations,
  };
}

async function loadCandidateWithRawState(
  context: OperationContext,
  candidateId: string,
): Promise<{readonly candidate: AiCandidate; readonly storedReviewState: string}> {
  const headerRows = await context.read('ai-candidates-get-header', [textParam(candidateId)]);
  const header = headerRows[0];
  if (header === undefined) throw new BackendFailure('invalid_input', '找不到 AI 候选');
  const currentRevision = rowInt(header, 6, 'ai-candidates-get-header');
  const storedReviewState = rowText(header, 7, 'ai-candidates-get-header');
  const bundleId = rowText(header, 12, 'ai-candidates-get-header');

  const bundleHeaderRows = await context.read('ai-candidates-bundle-header', [textParam(bundleId)]);
  const bundleHeader = bundleHeaderRows[0];
  if (bundleHeader === undefined) throw new BackendFailure('invalid_input', '找不到 AI 证据包');
  const bundleItemRows = await context.read('ai-candidates-bundle-items', [textParam(bundleId)]);
  const evidenceItems = bundleItemRows.map(row => {
    const pageLabel = rowOptionalText(row, 9, 'ai-candidates-bundle-items');
    return {
      id: rowText(row, 0, 'ai-candidates-bundle-items'),
      citationKey: rowText(row, 1, 'ai-candidates-bundle-items'),
      ordinal: rowInt(row, 2, 'ai-candidates-bundle-items'),
      anchorId: rowText(row, 3, 'ai-candidates-bundle-items'),
      ownerId: rowText(row, 4, 'ai-candidates-bundle-items'),
      ownerTitle: rowText(row, 5, 'ai-candidates-bundle-items'),
      paperId: rowText(row, 4, 'ai-candidates-bundle-items'),
      paperTitle: rowText(row, 5, 'ai-candidates-bundle-items'),
      attachmentId: rowText(row, 6, 'ai-candidates-bundle-items'),
      contentSha256: rowText(row, 7, 'ai-candidates-bundle-items'),
      pageIndex: rowInt(row, 8, 'ai-candidates-bundle-items'),
      ...(pageLabel !== null ? {pageLabel} : {}),
      quoteExact: rowText(row, 10, 'ai-candidates-bundle-items'),
      quotePrefix: rowText(row, 11, 'ai-candidates-bundle-items'),
      quoteSuffix: rowText(row, 12, 'ai-candidates-bundle-items'),
      contextText: rowText(row, 13, 'ai-candidates-bundle-items'),
      relationKind: rowText(row, 14, 'ai-candidates-bundle-items') as 'direct_quote' | 'context',
      validationStatus: rowText(row, 15, 'ai-candidates-bundle-items') as 'valid' | 'invalid',
      currentAnchorStatus: rowText(row, 16, 'ai-candidates-bundle-items') as 'exact' | 'page_level' | 'stale' | 'missing',
      createdAt: rowText(row, 17, 'ai-candidates-bundle-items'),
    };
  });

  const revisionRows = await context.read('ai-candidates-revisions', [textParam(candidateId)]);
  const revisions: AiCandidateRevision[] = revisionRows.map(row => {
    let payload: unknown;
    try {
      payload = JSON.parse(rowText(row, 2, 'ai-candidates-revisions'));
    } catch {
      throw new BackendFailure('storage_error', '候选修订 JSON 内容已损坏');
    }
    const sourceRunId = rowOptionalText(row, 5, 'ai-candidates-revisions');
    const parentRevision = rowOptionalInt(row, 6, 'ai-candidates-revisions');
    return {
      id: rowText(row, 0, 'ai-candidates-revisions'),
      revision: rowInt(row, 1, 'ai-candidates-revisions'),
      payload: payload as AiCandidateRevision['payload'],
      payloadHash: rowText(row, 3, 'ai-candidates-revisions'),
      editorKind: rowText(row, 4, 'ai-candidates-revisions') as AiCandidateRevision['editorKind'],
      ...(sourceRunId !== null ? {sourceRunId} : {}),
      ...(parentRevision !== null ? {parentRevision} : {}),
      changeReason: rowText(row, 7, 'ai-candidates-revisions'),
      createdAt: rowText(row, 8, 'ai-candidates-revisions'),
    };
  });

  const decisionRows = await context.read('ai-candidates-decisions', [textParam(candidateId)]);
  const decisions = decisionRows.map(row => {
    const targetObjectKind = rowOptionalText(row, 6, 'ai-candidates-decisions');
    const targetObjectId = rowOptionalText(row, 7, 'ai-candidates-decisions');
    const targetObjectRevision = rowOptionalInt(row, 8, 'ai-candidates-decisions');
    return {
      id: rowText(row, 0, 'ai-candidates-decisions'),
      candidateId: rowText(row, 1, 'ai-candidates-decisions'),
      candidateRevision: rowInt(row, 2, 'ai-candidates-decisions'),
      action: rowText(row, 3, 'ai-candidates-decisions') as AiCandidate['decisions'][number]['action'],
      rationale: rowText(row, 4, 'ai-candidates-decisions'),
      idempotencyKey: rowText(row, 5, 'ai-candidates-decisions'),
      ...(targetObjectKind !== null ? {targetObjectKind: targetObjectKind as NonNullable<AiCandidate['decisions'][number]['targetObjectKind']>} : {}),
      ...(targetObjectId !== null ? {targetObjectId} : {}),
      ...(targetObjectRevision !== null ? {targetObjectRevision} : {}),
      createdAt: rowText(row, 9, 'ai-candidates-decisions'),
    };
  });

  const attentionRows = await context.read('ai-candidates-attention-feedback', [textParam(candidateId)]);
  const attentionFeedback = attentionRows.map(row => ({
    id: rowText(row, 0, 'ai-candidates-attention-feedback'),
    candidateId: rowText(row, 1, 'ai-candidates-attention-feedback'),
    candidateRevision: rowInt(row, 2, 'ai-candidates-attention-feedback'),
    suggestionId: rowText(row, 3, 'ai-candidates-attention-feedback'),
    feedbackKind: rowText(row, 4, 'ai-candidates-attention-feedback') as AiCandidate['attentionFeedback'][number]['feedbackKind'],
    note: rowText(row, 5, 'ai-candidates-attention-feedback'),
    idempotencyKey: rowText(row, 6, 'ai-candidates-attention-feedback'),
    createdAt: rowText(row, 7, 'ai-candidates-attention-feedback'),
  }));

  const suggestionRows = await context.read('ai-candidates-suggestion-decisions', [textParam(candidateId)]);
  const suggestionItemDecisions = suggestionRows.map(row => {
    const resolutionKind = rowOptionalText(row, 5, 'ai-candidates-suggestion-decisions');
    const targetObjectKind = rowOptionalText(row, 8, 'ai-candidates-suggestion-decisions');
    const targetObjectId = rowOptionalText(row, 9, 'ai-candidates-suggestion-decisions');
    const targetObjectRevision = rowOptionalInt(row, 10, 'ai-candidates-suggestion-decisions');
    return {
      id: rowText(row, 0, 'ai-candidates-suggestion-decisions'),
      candidateId: rowText(row, 1, 'ai-candidates-suggestion-decisions'),
      candidateRevision: rowInt(row, 2, 'ai-candidates-suggestion-decisions'),
      suggestionId: rowText(row, 3, 'ai-candidates-suggestion-decisions'),
      action: rowText(row, 4, 'ai-candidates-suggestion-decisions') as AiCandidate['suggestionItemDecisions'][number]['action'],
      resolutionKind: (resolutionKind ?? 'none') as AiCandidate['suggestionItemDecisions'][number]['resolutionKind'],
      rationale: rowText(row, 6, 'ai-candidates-suggestion-decisions'),
      idempotencyKey: rowText(row, 7, 'ai-candidates-suggestion-decisions'),
      ...(targetObjectKind !== null ? {targetObjectKind: targetObjectKind as NonNullable<AiCandidate['suggestionItemDecisions'][number]['targetObjectKind']>} : {}),
      ...(targetObjectId !== null ? {targetObjectId} : {}),
      ...(targetObjectRevision !== null ? {targetObjectRevision} : {}),
      createdAt: rowText(row, 11, 'ai-candidates-suggestion-decisions'),
    };
  });

  const citationRows = await context.read('ai-candidates-citation-assessments', [textParam(candidateId)]);
  const citationAssessments = citationRows.map(row => ({
    id: rowText(row, 0, 'ai-candidates-citation-assessments'),
    candidateId: rowText(row, 1, 'ai-candidates-citation-assessments'),
    candidateRevision: rowInt(row, 2, 'ai-candidates-citation-assessments'),
    statementId: rowText(row, 3, 'ai-candidates-citation-assessments'),
    evidenceItemId: rowText(row, 4, 'ai-candidates-citation-assessments'),
    assessmentRevision: rowInt(row, 5, 'ai-candidates-citation-assessments'),
    semanticRelation: rowText(row, 6, 'ai-candidates-citation-assessments') as AiCandidate['citationAssessments'][number]['semanticRelation'],
    rationale: rowText(row, 7, 'ai-candidates-citation-assessments'),
    idempotencyKey: rowText(row, 8, 'ai-candidates-citation-assessments'),
    assessedAt: rowText(row, 9, 'ai-candidates-citation-assessments'),
  }));

  const inspectionRows = await context.read('ai-candidates-evidence-inspections', [
    textParam(candidateId),
    integerParam(currentRevision),
  ]);
  const inspectedEvidenceItemIds = inspectionRows.map(row => rowText(row, 0, 'ai-candidates-evidence-inspections'));

  const overviewFieldConfirmations = await loadOverviewConfirmationsForCandidate(context, candidateId);

  const summaryRows = await context.read('ai-candidates-summary-versions', [textParam(candidateId)]);
  const summaryVersions = summaryRows.map(row => {
    const discardedAt = rowOptionalText(row, 8, 'ai-candidates-summary-versions');
    return {
      id: rowText(row, 0, 'ai-candidates-summary-versions'),
      candidateId: rowText(row, 1, 'ai-candidates-summary-versions'),
      candidateRevision: rowInt(row, 2, 'ai-candidates-summary-versions'),
      version: rowInt(row, 3, 'ai-candidates-summary-versions'),
      summary: rowText(row, 4, 'ai-candidates-summary-versions'),
      sourceKind: rowText(row, 5, 'ai-candidates-summary-versions') as 'local_extractive',
      isSelected: rowInt(row, 6, 'ai-candidates-summary-versions') === 1,
      createdAt: rowText(row, 7, 'ai-candidates-summary-versions'),
      ...(discardedAt !== null ? {discardedAt} : {}),
    };
  });

  let reviewState: AiCandidate['reviewState'] = storedReviewState as AiCandidate['reviewState'];
  if (overviewFieldConfirmations.some(confirmation => confirmation.active) && !isTerminalState(storedReviewState)) {
    reviewState = 'partially_accepted';
  }

  return {
    storedReviewState,
    candidate: {
      id: rowText(header, 0, 'ai-candidates-get-header'),
      runId: rowText(header, 1, 'ai-candidates-get-header'),
      providerId: rowText(header, 2, 'ai-candidates-get-header'),
      modelId: rowText(header, 3, 'ai-candidates-get-header'),
      candidateKind: rowText(header, 4, 'ai-candidates-get-header') as AiCandidate['candidateKind'],
      schemaVersion: rowInt(header, 5, 'ai-candidates-get-header') as 1,
      currentRevision,
      reviewState,
      validationStatus: rowText(header, 8, 'ai-candidates-get-header') as AiCandidate['validationStatus'],
      originalPayloadHash: rowText(header, 9, 'ai-candidates-get-header'),
      createdAt: rowText(header, 10, 'ai-candidates-get-header'),
      updatedAt: rowText(header, 11, 'ai-candidates-get-header'),
      evidenceBundle: {
        id: rowText(bundleHeader, 0, 'ai-candidates-bundle-header'),
        runId: rowText(bundleHeader, 1, 'ai-candidates-bundle-header'),
        scopeHash: rowText(bundleHeader, 2, 'ai-candidates-bundle-header'),
        retrievalConfigVersion: rowText(bundleHeader, 3, 'ai-candidates-bundle-header'),
        validationStatus: rowText(bundleHeader, 4, 'ai-candidates-bundle-header') as 'valid' | 'partial' | 'invalid',
        createdAt: rowText(bundleHeader, 5, 'ai-candidates-bundle-header'),
        items: evidenceItems,
      },
      revisions,
      decisions,
      attentionFeedback,
      suggestionItemDecisions,
      citationAssessments,
      inspectedEvidenceItemIds,
      overviewFieldConfirmations,
      summaryVersions,
    },
  };
}

async function listCandidates(context: OperationContext): Promise<JsonValue> {
  const record = context.payload === undefined || context.payload === null
    ? {}
    : requireObject(context.payload, 'AI 候选列表参数无效');
  const projectId = optionalString(record, 'projectId', '项目标识无效');
  const paperId = optionalString(record, 'paperId', '文献标识无效');
  const idRows = await context.read('ai-candidates-list-ids', [
    optionalTextParam(projectId),
    optionalTextParam(paperId),
  ]);
  const candidates: AiCandidate[] = [];
  for (const row of idRows) {
    const id = rowText(row, 0, 'ai-candidates-list-ids');
    try {
      candidates.push((await loadCandidateWithRawState(context, id)).candidate);
    } catch (cause) {
      if (cause instanceof BackendFailure && cause.code === 'invalid_input') continue;
      throw cause;
    }
  }
  return candidates as unknown as JsonValue;
}

async function recordEvidenceInspection(context: OperationContext): Promise<JsonValue> {
  const record = requireObject(context.payload, '证据查看参数无效');
  const candidateId = requireString(record, 'candidateId', '候选标识无效');
  const candidateRevision = requireSafeInt(record, 'candidateRevision', '候选版本无效');
  const evidenceItemId = requireString(record, 'evidenceItemId', '证据项标识无效');
  const {candidate} = await loadCandidateWithRawState(context, candidateId);
  if (candidate.currentRevision !== candidateRevision || !candidate.evidenceBundle.items.some(item => item.id === evidenceItemId)) {
    throw new BackendFailure('invalid_input', '证据查看事件与当前候选版本不匹配');
  }
  await context.write('ai-candidates-evidence-inspection-insert', [
    textParam(randomUUID()),
    textParam(candidateId),
    integerParam(candidateRevision),
    textParam(evidenceItemId),
  ]);
  return true;
}

async function reviseCandidate(context: OperationContext): Promise<JsonValue> {
  const record = requireObject(context.payload, '候选修订参数无效');
  const candidateId = requireString(record, 'candidateId', '候选标识无效');
  const expectedRevision = requireSafeInt(record, 'expectedRevision', '期望修订号无效');
  const changeReason = trimUnicode(requireString(record, 'changeReason', '修订说明无效'));
  if ([...changeReason].length > 500) throw new BackendFailure('invalid_input', '候选修订说明过长');
  const payload = record.payload;
  if (!isRecord(payload)) throw new BackendFailure('invalid_input', '候选修订内容必须是 JSON 对象');

  const {candidate} = await loadCandidateWithRawState(context, candidateId);
  if (isTerminalState(candidate.reviewState)) {
    throw new BackendFailure('invalid_input', '已结束审查的候选不能再修改');
  }
  if (candidate.suggestionItemDecisions.some(decision =>
    decision.action === 'accept_unchanged' || decision.action === 'accept_after_edit' || decision.action === 'reject')) {
    throw new BackendFailure('invalid_input', '候选已开始逐条终态审查，不能再改写整批建议');
  }
  if (candidate.currentRevision !== expectedRevision) {
    throw new BackendFailure('invalid_input', '候选已产生新版本，请重新载入后再修改');
  }

  const candidatePayload = payload as unknown as CandidatePayload;
  const quoteRejection = quotesAndKind(candidatePayload, candidate.candidateKind, candidate.evidenceBundle.items);
  if (quoteRejection !== null) throw new BackendFailure('invalid_input', quoteRejection);
  const activeConfirmed = candidate.overviewFieldConfirmations
    .filter(item => item.active)
    .map(item => [item.fieldKind, item.fieldPayloadHash] as const);
  const confirmedRejection = confirmedFieldsUnchanged(candidatePayload, activeConfirmed);
  if (confirmedRejection !== null) throw new BackendFailure('invalid_input', confirmedRejection);

  await context.callParticipant('core.ai-artifacts', 'reviseCandidate', {
    candidateId,
    expectedRevision,
    payload,
    changeReason,
    reviewState: 'edited',
  });
  return (await loadCandidateWithRawState(context, candidateId)).candidate as unknown as JsonValue;
}

async function readUnitSnapshot(context: OperationContext, unitId: string): Promise<Record<string, JsonValue>> {
  const rows = await context.read('paper-confirmation-unit-snapshot', [textParam(unitId)]);
  const row = rows[0];
  if (row === undefined) throw new BackendFailure('not_found', '找不到待更新的阅读单元');
  const evidenceRows = await context.read('paper-confirmation-unit-snapshot-evidence', [textParam(unitId)]);
  return {
    id: unitId,
    projectId: rowOptionalText(row, 0, 'paper-confirmation-unit-snapshot'),
    paperId: rowOptionalText(row, 1, 'paper-confirmation-unit-snapshot'),
    unitKind: rowText(row, 2, 'paper-confirmation-unit-snapshot'),
    title: rowText(row, 3, 'paper-confirmation-unit-snapshot'),
    body: rowText(row, 4, 'paper-confirmation-unit-snapshot'),
    provenanceKind: rowText(row, 5, 'paper-confirmation-unit-snapshot'),
    epistemicRole: rowText(row, 6, 'paper-confirmation-unit-snapshot'),
    revision: rowInt(row, 7, 'paper-confirmation-unit-snapshot'),
    evidenceLinks: evidenceRows.map(link => ({
      anchorId: rowText(link, 0, 'paper-confirmation-unit-snapshot-evidence'),
      stance: rowText(link, 1, 'paper-confirmation-unit-snapshot-evidence'),
      rationale: rowText(link, 2, 'paper-confirmation-unit-snapshot-evidence'),
    })),
  };
}

async function saveUnitRevision(
  context: OperationContext,
  unitId: string,
  revision: number,
  snapshot: JsonValue,
  editorKind: string,
  reason: string,
): Promise<void> {
  await context.write('concepts-revision-insert', [
    textParam(randomUUID()),
    textParam('reading_unit'),
    textParam(unitId),
    integerParam(revision),
    textParam(canonicalJson(snapshot)),
    textParam(editorKind),
    textParam(reason),
  ]);
}

async function confirmOverviewFields(context: OperationContext): Promise<JsonValue> {
  const record = requireObject(context.payload, '字段确认参数无效');
  const draft: AiOverviewFieldConfirmationDraft = {
    candidateId: requireString(record, 'candidateId', '候选标识无效'),
    candidateRevision: requireSafeInt(record, 'candidateRevision', '候选版本无效'),
    fieldKinds: requireStringArray(record, 'fieldKinds', '确认字段列表无效') as AiOverviewFieldConfirmationDraft['fieldKinds'],
    scopeKind: requireString(record, 'scopeKind', '确认范围无效') as AiOverviewFieldConfirmationDraft['scopeKind'],
    idempotencyKey: requireString(record, 'idempotencyKey', '确认幂等键无效'),
  };
  const draftError = validateConfirmationDraft(draft);
  if (draftError !== null) throw new BackendFailure('invalid_input', draftError.message);

  const existingBatchRows = await context.read('ai-overview-batch-for-key', [textParam(draft.idempotencyKey)]);
  if (existingBatchRows[0] !== undefined) {
    const existingBatchId = rowText(existingBatchRows[0], 0, 'ai-overview-batch-for-key');
    const batch = await loadConfirmationBatch(context, existingBatchId);
    if (batch.candidateId !== draft.candidateId) {
      throw new BackendFailure('invalid_input', '确认幂等键已用于其他候选');
    }
    const {candidate} = await loadCandidateWithRawState(context, draft.candidateId);
    return {candidate, batch} as unknown as JsonValue;
  }

  const {candidate, storedReviewState} = await loadCandidateWithRawState(context, draft.candidateId);
  const qualified = qualifyOverview(candidate, draft);
  if (qualified.status === 'rejected') throw new BackendFailure('invalid_input', qualified.error.message);
  const selected = selectFields(qualified.value.overview, draft.fieldKinds, candidate.overviewFieldConfirmations);
  if (selected.status === 'rejected') throw new BackendFailure('invalid_input', selected.error.message);

  const batchId = randomUUID();
  const paperId = qualified.value.paperId;
  await context.write('ai-overview-batch-insert', [
    textParam(batchId),
    textParam(candidate.id),
    integerParam(candidate.currentRevision),
    textParam(draft.scopeKind),
    textParam(paperId),
    optionalTextParam(null),
    textParam(storedReviewState),
    textParam(draft.idempotencyKey),
  ]);

  for (const field of selected.value) {
    const plan = fieldPlan(candidate, qualified.value.overview, field);
    const anchorIds: string[] = [];
    for (const anchor of plan.anchors) {
      if ('code' in anchor) throw new BackendFailure('invalid_input', anchor.message);
      if (anchor.kind === 'existing') {
        anchorIds.push(anchor.id);
      } else {
        const anchorId = randomUUID();
        await context.write('paper-confirmation-anchor-insert', [
          textParam(anchorId),
          textParam(anchor.paperId),
          textParam(anchor.attachmentId),
          textParam(anchor.contentSha256),
          integerParam(anchor.pageIndex),
          optionalTextParam(anchor.pageLabel),
          textParam(anchor.quote),
          textParam(anchor.prefix),
          textParam(anchor.suffix),
        ]);
        anchorIds.push(anchorId);
      }
    }
    if ('code' in plan.unit) throw new BackendFailure('invalid_input', plan.unit.message);
    if (typeof plan.hash !== 'string') throw new BackendFailure('invalid_input', plan.hash.message);
    const unit = plan.unit;

    const unitValidation = prepareUnit({
      kind: 'validate',
      title: unit.title,
      body: unit.body,
      unitKind: unit.unitKind,
      provenanceKind: unit.provenanceKind,
      epistemicRole: unit.epistemicRole,
      anchorCount: anchorIds.length,
    });
    if (unitValidation.kind === 'validated' && unitValidation.rejection !== null) {
      throw new BackendFailure(
        'invalid_input',
        unitValidation.rejection.kind === 'invalidInput' ? unitValidation.rejection.message : 'AI 确认生成的阅读单元内容无效',
      );
    }

    const existingUnitRows = unit.templateField === null
      ? await context.read('paper-confirmation-unit-ordinary-lookup', [textParam(paperId), textParam(unit.unitKind), optionalTextParam(null)])
      : await context.read('paper-confirmation-unit-template-lookup', [textParam(paperId), textParam(unit.templateField[0]), textParam(unit.templateField[1])]);
    const existingUnitId = existingUnitRows[0] === undefined
      ? null
      : rowText(existingUnitRows[0], 0, 'paper-confirmation-unit-lookup');

    let readingUnitId: string;
    let appliedRevision: number;
    let previousSnapshotJson: string | null = null;
    const title = trimUnicode(unit.title);
    const body = trimUnicode(unit.body);

    if (existingUnitId === null) {
      readingUnitId = randomUUID();
      appliedRevision = 1;
      await context.write('reading-unit-accepted-insert', [
        textParam(readingUnitId),
        optionalTextParam(null),
        textParam(paperId),
        textParam(unit.unitKind),
        textParam(title),
        textParam(body),
        textParam(unit.provenanceKind),
        textParam(unit.epistemicRole),
      ]);
      for (const anchorId of anchorIds) {
        await context.write('reading-unit-accepted-evidence', [
          textParam(randomUUID()),
          textParam(readingUnitId),
          textParam(anchorId),
          textParam(`AI candidate ${candidate.id} revision ${candidate.currentRevision} reviewed by human`),
        ]);
      }
      await saveUnitRevision(
        context,
        readingUnitId,
        1,
        {
          id: readingUnitId,
          projectId: null,
          paperId,
          unitKind: unit.unitKind,
          title,
          body,
          provenanceKind: unit.provenanceKind,
          epistemicRole: unit.epistemicRole,
          revision: 1,
          acceptedFrom: {candidateId: candidate.id, candidateRevision: candidate.currentRevision},
        },
        'ai_review',
        'accepted_ai_candidate',
      );
      if (unit.templateField !== null) {
        await context.write('paper-confirmation-unit-template-link', [
          textParam(readingUnitId),
          textParam(unit.templateField[0]),
          textParam(unit.templateField[1]),
        ]);
      }
    } else {
      readingUnitId = existingUnitId;
      const previous = await readUnitSnapshot(context, existingUnitId);
      const prevRevision = previous.revision;
      if (typeof prevRevision !== 'number' || !Number.isSafeInteger(prevRevision)) {
        throw new BackendFailure('invalid_input', '阅读单元历史快照无效');
      }
      appliedRevision = prevRevision + 1;
      previousSnapshotJson = canonicalJson(previous);
      await context.write('paper-confirmation-unit-update', [
        textParam(existingUnitId),
        optionalTextParam(null),
        textParam(paperId),
        textParam(unit.unitKind),
        textParam(title),
        textParam(body),
        textParam(unit.provenanceKind),
        textParam(unit.epistemicRole),
        integerParam(appliedRevision),
        integerParam(prevRevision),
      ]);
      await context.write('paper-confirmation-unit-evidence-delete', [textParam(existingUnitId)]);
      for (const anchorId of anchorIds) {
        await context.write('paper-confirmation-unit-evidence-insert', [
          textParam(randomUUID()),
          textParam(existingUnitId),
          textParam(anchorId),
          textParam(`AI candidate ${candidate.id} revision ${candidate.currentRevision} field confirmed by human`),
        ]);
      }
      await saveUnitRevision(
        context,
        existingUnitId,
        appliedRevision,
        {
          id: existingUnitId,
          projectId: null,
          paperId,
          unitKind: unit.unitKind,
          title,
          body,
          provenanceKind: unit.provenanceKind,
          epistemicRole: unit.epistemicRole,
          revision: appliedRevision,
          acceptedFrom: {candidateId: candidate.id, candidateRevision: candidate.currentRevision},
        },
        'ai_review',
        'accepted_ai_candidate_field',
      );
    }

    await context.write('ai-overview-field-insert', [
      textParam(randomUUID()),
      textParam(batchId),
      textParam(candidate.id),
      integerParam(candidate.currentRevision),
      textParam(field.field),
      textParam(plan.hash),
      textParam(unit.decisionKind),
      textParam(readingUnitId),
      integerParam(appliedRevision),
      optionalTextParam(previousSnapshotJson),
    ]);
  }

  const distinctRows = await context.read('ai-overview-distinct-active-fields', [textParam(candidate.id)]);
  const confirmedCount = distinctRows[0] === undefined ? 0 : rowInt(distinctRows[0], 0, 'ai-overview-distinct-active-fields');
  if (confirmedCount >= 0 && confirmedCount === qualified.value.populatedFieldCount) {
    const humanRows = await context.read('ai-overview-has-human-edit', [textParam(candidate.id)]);
    const hasHuman = humanRows[0] !== undefined && rowInt(humanRows[0], 0, 'ai-overview-has-human-edit') !== 0;
    await context.callParticipant('core.ai-artifacts', 'setReviewState', {
      candidateId: candidate.id,
      reviewState: hasHuman ? 'accepted_after_edit' : 'accepted_unchanged',
    });
  }

  return {
    candidate: (await loadCandidateWithRawState(context, candidate.id)).candidate,
    batch: await loadConfirmationBatch(context, batchId),
  } as unknown as JsonValue;
}

async function undoOverviewConfirmation(context: OperationContext): Promise<JsonValue> {
  const record = requireObject(context.payload, '撤销确认参数无效');
  const batchId = requireString(record, 'batchId', '确认批次标识无效');
  const idempotencyKey = requireString(record, 'idempotencyKey', '撤销幂等键无效');
  const fieldKind = optionalString(record, 'fieldKind', '字段类型无效');

  const keyError = validateKey(idempotencyKey, '撤销幂等键');
  if (keyError !== null) throw new BackendFailure('invalid_input', keyError.message);

  if (fieldKind !== null) {
    const batch = await loadConfirmationBatch(context, batchId);
    const selected = resetField(batch, fieldKind);
    if (selected.status === 'rejected') throw new BackendFailure('invalid_input', selected.error.message);
    const existingResetRows = await context.read('ai-overview-reset-for-key', [textParam(idempotencyKey)]);
    const existingResetId = existingResetRows[0] === undefined ? null : rowText(existingResetRows[0], 0, 'ai-overview-reset-for-key');
    const legacyUndoRows = await context.read('ai-overview-undo-key-exists', [textParam(idempotencyKey)]);
    const legacyKeyExists = legacyUndoRows[0] !== undefined && rowInt(legacyUndoRows[0], 0, 'ai-overview-undo-key-exists') !== 0;
    const eligibility = resetEligibility(selected.value, existingResetId, legacyKeyExists);
    if (eligibility.status === 'rejected') throw new BackendFailure('invalid_input', eligibility.error.message);
    if (eligibility.value) {
      await context.write('ai-overview-reset-insert', [
        textParam(randomUUID()),
        textParam(selected.value.id),
        textParam(idempotencyKey),
      ]);
      const {candidate} = await loadCandidateWithRawState(context, batch.candidateId);
      const nextState = resetStateFlags(
        candidate.overviewFieldConfirmations.map(item => item.active),
        candidate.revisions.map(rev => rev.editorKind),
      );
      await context.callParticipant('core.ai-artifacts', 'setReviewState', {
        candidateId: batch.candidateId,
        reviewState: nextState,
      });
    }
    return {
      candidate: (await loadCandidateWithRawState(context, batch.candidateId)).candidate,
      batch: await loadConfirmationBatch(context, batchId),
    } as unknown as JsonValue;
  }

  const resetKeyRows = await context.read('ai-overview-reset-key-exists', [textParam(idempotencyKey)]);
  const resetKeyExists = resetKeyRows[0] !== undefined && rowInt(resetKeyRows[0], 0, 'ai-overview-reset-key-exists') !== 0;
  const resetKeyError = wholeBatchKey(resetKeyExists);
  if (resetKeyError !== null) throw new BackendFailure('invalid_input', resetKeyError.message);

  const batch = await loadConfirmationBatch(context, batchId);
  if (!batch.active) {
    return {
      candidate: (await loadCandidateWithRawState(context, batch.candidateId)).candidate,
      batch,
    } as unknown as JsonValue;
  }

  const existingUndoRows = await context.read('ai-overview-undo-for-key', [textParam(idempotencyKey)]);
  const existingBatchId = existingUndoRows[0] === undefined ? null : rowText(existingUndoRows[0], 0, 'ai-overview-undo-for-key');
  const replayError = replayKey(existingBatchId, batchId, false);
  if (replayError !== null) throw new BackendFailure('invalid_input', replayError.message);

  for (const field of batch.fieldConfirmations) {
    const prevRows = await context.read('ai-overview-previous-snapshot', [textParam(field.id)]);
    const prevJson = prevRows[0] === undefined ? null : rowOptionalText(prevRows[0], 0, 'ai-overview-previous-snapshot');
    let previousSnapshot: JsonValue | null = null;
    if (prevJson !== null) {
      try {
        previousSnapshot = JSON.parse(prevJson) as JsonValue;
      } catch {
        throw new BackendFailure('invalid_input', '确认前快照已损坏');
      }
    }
    const revRows = await context.read('paper-confirmation-unit-current-revision', [textParam(field.targetReadingUnitId)]);
    const currentRevision = revRows[0] === undefined ? null : rowInt(revRows[0], 0, 'paper-confirmation-unit-current-revision');
    const revDecision = prepareUnit({
      kind: 'revision',
      currentRevision,
      expectedRevision: field.targetAppliedRevision,
    });
    if (revDecision.kind !== 'revision') throw new BackendFailure('invalid_input', '字段确认阅读单元结果种类不匹配');
    if (!revDecision.result.ok) {
      const err = revDecision.result.error;
      if (err.kind === 'notFound') throw new BackendFailure('not_found', '找不到待撤销的阅读单元');
      if (err.kind === 'revisionConflict') {
        throw new BackendFailure('revision_conflict', '阅读单元已产生新版本，无法撤销确认', {currentRevision: Number(err.currentRevision)});
      }
      throw new BackendFailure('invalid_input', err.message);
    }
    const nextRevision = Number(revDecision.result.value);

    if (previousSnapshot === null) {
      await context.write('paper-confirmation-unit-revert', [
        textParam(field.targetReadingUnitId),
        integerParam(nextRevision),
        integerParam(field.targetAppliedRevision),
      ]);
      await saveUnitRevision(
        context,
        field.targetReadingUnitId,
        nextRevision,
        {
          id: field.targetReadingUnitId,
          revision: nextRevision,
          reverted: true,
          confirmationBatchId: batch.id,
        },
        'human',
        'undo_ai_confirmation_created_unit',
      );
    } else {
      const restoreDecision = prepareUnit({kind: 'restore', snapshot: structuredClone(previousSnapshot)});
      if (restoreDecision.kind !== 'restore') throw new BackendFailure('invalid_input', '字段确认阅读单元结果种类不匹配');
      if (!restoreDecision.header.ok) {
        const err = restoreDecision.header.error;
        throw new BackendFailure('invalid_input', err.kind === 'invalidInput' ? err.message : '阅读单元历史快照无效');
      }
      const header = restoreDecision.header.value;
      await context.write('paper-confirmation-unit-restore', [
        textParam(field.targetReadingUnitId),
        optionalTextParam(header.projectId),
        optionalTextParam(header.paperId),
        textParam(header.unitKind),
        textParam(header.title),
        textParam(header.body),
        textParam(header.provenanceKind),
        textParam(header.epistemicRole),
        integerParam(nextRevision),
        integerParam(field.targetAppliedRevision),
      ]);
      await context.write('paper-confirmation-unit-evidence-delete', [textParam(field.targetReadingUnitId)]);
      if (!restoreDecision.links.ok) {
        const err = restoreDecision.links.error;
        throw new BackendFailure('invalid_input', err.kind === 'invalidInput' ? err.message : '阅读单元证据历史快照无效');
      }
      for (const entry of restoreDecision.links.value) {
        if (!entry.ok) {
          const err = entry.error;
          throw new BackendFailure('invalid_input', err.kind === 'invalidInput' ? err.message : '阅读单元历史快照无效');
        }
        await context.write('paper-confirmation-unit-evidence-restore', [
          textParam(randomUUID()),
          textParam(field.targetReadingUnitId),
          textParam(entry.value.anchorId),
          textParam(entry.value.stance),
          textParam(entry.value.rationale),
        ]);
      }
      const retained = structuredClone(previousSnapshot) as Record<string, JsonValue>;
      retained.revision = nextRevision;
      retained.restoredFromConfirmationBatchId = batch.id;
      await saveUnitRevision(
        context,
        field.targetReadingUnitId,
        nextRevision,
        retained,
        'human',
        'undo_ai_confirmation_restore_revision',
      );
    }
  }

  await context.write('ai-overview-undo-insert', [
    textParam(randomUUID()),
    textParam(batch.id),
    textParam(idempotencyKey),
  ]);

  const remainingRows = await context.read('ai-overview-active-confirmations', [textParam(batch.candidateId)]);
  const remaining = remainingRows[0] === undefined ? 0 : rowInt(remainingRows[0], 0, 'ai-overview-active-confirmations');
  let nextState = 'edited';
  if (remaining === 0) {
    const prevStateRows = await context.read('ai-overview-previous-state', [textParam(batch.id)]);
    nextState = prevStateRows[0] === undefined ? 'unreviewed' : rowText(prevStateRows[0], 0, 'ai-overview-previous-state');
  }
  await context.callParticipant('core.ai-artifacts', 'setReviewState', {
    candidateId: batch.candidateId,
    reviewState: nextState,
  });

  return {
    candidate: (await loadCandidateWithRawState(context, batch.candidateId)).candidate,
    batch: await loadConfirmationBatch(context, batch.id),
  } as unknown as JsonValue;
}

export function createLiteratureAiCandidateHandlers(): Readonly<Record<string, OperationHandler>> {
  return {
    list_runtime_ai_candidates: listCandidates,
    record_runtime_ai_evidence_inspection: recordEvidenceInspection,
    revise_runtime_ai_candidate: reviseCandidate,
    confirm_runtime_ai_overview_fields: confirmOverviewFields,
    undo_runtime_ai_overview_confirmation: undoOverviewConfirmation,
  };
}
