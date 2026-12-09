import {createHash, randomUUID} from 'node:crypto';
import {
  BackendFailure,
  type DataValue,
  type JsonValue,
  type OperationContext,
  type OperationHandler,
} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import type {StatementSpec} from './plugin-data-declaration.mts';

type Row = readonly DataValue[];

const text = {dataType: 'text' as const, nullable: false};
const nullableText = {dataType: 'text' as const, nullable: true};
const integer = {dataType: 'integer' as const, nullable: false};
const nullableInteger = {dataType: 'integer' as const, nullable: true};

const textParam = (value: string): DataValue => ({kind: 'text', value});
const optionalTextParam = (value: string | null): DataValue =>
  value === null ? {kind: 'null', value: null} : {kind: 'text', value};
const integerParam = (value: bigint): DataValue => ({kind: 'integer', value});
const optionalIntegerParam = (value: bigint | null): DataValue =>
  value === null ? {kind: 'null', value: null} : {kind: 'integer', value};

export const LITERATURE_ANALYSIS_WORKFLOW_STATEMENTS: readonly StatementSpec[] = [
  {id: 'analysis-history-latest', path: 'data/analysis-history-latest.v1.sql', access: 'read', parameters: [text], columns: [text]},
  {
    id: 'analysis-runtime-workflow',
    path: 'data/analysis-runtime-workflow.v1.sql',
    access: 'read',
    parameters: [text],
    columns: [text, text, text, text, text, text, nullableText, text, nullableText, integer, nullableText, text, text, nullableText],
  },
  {
    id: 'analysis-history-turns',
    path: 'data/analysis-history-turns.v1.sql',
    access: 'read',
    parameters: [text],
    columns: [text, text, integer, text, text, nullableText, text, nullableText],
  },
  {
    id: 'analysis-runtime-attempts',
    path: 'data/analysis-runtime-attempts.v1.sql',
    access: 'read',
    parameters: [text],
    columns: [
      text, text, integer, text, text,
      text, text, nullableText, nullableText, nullableText,
      nullableText, nullableText, nullableInteger, nullableInteger,
      nullableText, nullableText, text, nullableText, nullableText,
    ],
  },
  {
    id: 'analysis-runtime-candidate-outcome',
    path: 'data/analysis-runtime-candidate-outcome.v1.sql',
    access: 'read',
    parameters: [text, text],
    columns: [text, text, text, nullableInteger, nullableInteger],
  },
  {id: 'analysis-workflow-latest-context', path: 'data/analysis-workflow-latest-context.v1.sql', access: 'read', parameters: [text, text], columns: [text]},
  {id: 'analysis-workflow-supersede', path: 'data/analysis-workflow-supersede.v1.sql', access: 'write', parameters: [text], columns: []},
  {
    id: 'analysis-workflow-create',
    path: 'data/analysis-workflow-create.v1.sql',
    access: 'write',
    parameters: [text, text, text, text, text, nullableText, text, nullableText],
    columns: [],
  },
  {
    id: 'analysis-workflow-create-turn',
    path: 'data/analysis-workflow-create-turn.v1.sql',
    access: 'write',
    parameters: [text, text, integer, text],
    columns: [],
  },
  {
    id: 'analysis-attempt-start-workflow',
    path: 'data/analysis-attempt-start-workflow.v1.sql',
    access: 'write',
    parameters: [text, text, text],
    columns: [],
  },
  {id: 'analysis-attempt-start-turn', path: 'data/analysis-attempt-start-turn.v1.sql', access: 'write', parameters: [text], columns: []},
  {
    id: 'analysis-attempt-start-attempt',
    path: 'data/analysis-attempt-start-attempt.v1.sql',
    access: 'write',
    parameters: [text, text, integer, text, text, text, nullableText],
    columns: [],
  },
  {id: 'analysis-workflow-running', path: 'data/analysis-workflow-running.v1.sql', access: 'read', parameters: [text, text], columns: [text, text]},
  {
    id: 'analysis-attempt-complete-attempt',
    path: 'data/analysis-attempt-complete-attempt.v1.sql',
    access: 'write',
    parameters: [text, text, text, nullableText, nullableText, nullableInteger, nullableInteger],
    columns: [],
  },
  {id: 'analysis-attempt-complete-turn', path: 'data/analysis-attempt-complete-turn.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'analysis-attempt-complete-workflow', path: 'data/analysis-attempt-complete-workflow.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {
    id: 'analysis-workflow-fail-attempt',
    path: 'data/analysis-workflow-fail-attempt.v1.sql',
    access: 'write',
    parameters: [text, text, text, text],
    columns: [],
  },
  {id: 'analysis-workflow-fail-turn', path: 'data/analysis-workflow-fail-turn.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'analysis-workflow-fail-workflow', path: 'data/analysis-workflow-fail-workflow.v1.sql', access: 'write', parameters: [text, text], columns: []},
  {id: 'paper-context-snapshot-persist-find-hash', path: 'data/paper-context-snapshot-persist-find-hash.v1.sql', access: 'read', parameters: [text], columns: [text]},
  {
    id: 'paper-context-snapshot-persist-insert-header',
    path: 'data/paper-context-snapshot-persist-insert-header.v1.sql',
    access: 'write',
    parameters: [text, text, text, integer],
    columns: [],
  },
  {
    id: 'paper-context-snapshot-persist-insert-attachment',
    path: 'data/paper-context-snapshot-persist-insert-attachment.v1.sql',
    access: 'write',
    parameters: [text, integer, text, text, text],
    columns: [],
  },
];

function rowText(row: Row, index: number, label: string): string {
  const cell = row[index];
  if (cell?.kind !== 'text') throw new BackendFailure('storage_error', `论文分析工作流行格式无效：${label}[${index}]`);
  return cell.value;
}

function rowOptionalText(row: Row, index: number, label: string): string | null {
  const cell = row[index];
  if (cell?.kind === 'null') return null;
  if (cell?.kind !== 'text') throw new BackendFailure('storage_error', `论文分析工作流行格式无效：${label}[${index}]`);
  return cell.value;
}

function rowInteger(row: Row, index: number, label: string): bigint {
  const cell = row[index];
  if (cell?.kind !== 'integer') throw new BackendFailure('storage_error', `论文分析工作流行格式无效：${label}[${index}]`);
  return cell.value;
}

function rowOptionalInteger(row: Row, index: number, label: string): bigint | null {
  const cell = row[index];
  if (cell?.kind === 'null') return null;
  if (cell?.kind !== 'integer') throw new BackendFailure('storage_error', `论文分析工作流行格式无效：${label}[${index}]`);
  return cell.value;
}

function rowPresent(row: Row | undefined): boolean {
  const cell = row?.[0];
  return cell?.kind === 'integer' && cell.value !== 0n;
}

function requireObject(value: JsonValue | undefined, message: string): Readonly<Record<string, JsonValue>> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new BackendFailure('invalid_input', message);
  }
  return value as Readonly<Record<string, JsonValue>>;
}

function requireNonEmptyString(record: Readonly<Record<string, JsonValue>>, field: string, message: string): string {
  const value = record[field];
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new BackendFailure('invalid_input', message);
  }
  return value.trim();
}

function optionalString(record: Readonly<Record<string, JsonValue>>, field: string): string | null {
  const value = record[field];
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new BackendFailure('invalid_input', `字段 ${field} 必须为字符串。`);
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function parseNormalizedMessages(raw: string): JsonValue[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed as JsonValue[] : [];
  } catch {
    return [];
  }
}

async function loadWorkflow(context: OperationContext, workflowId: string): Promise<JsonValue | null> {
  const workflowRows = await context.read('analysis-runtime-workflow', [textParam(workflowId)]);
  const workflowRow = workflowRows[0];
  if (workflowRow === undefined) return null;

  const turnRows = await context.read('analysis-history-turns', [textParam(workflowId)]);
  const turns: JsonValue[] = [];
  for (const turnRow of turnRows) {
    const turnId = rowText(turnRow, 0, 'analysis-history-turns');
    const attemptRows = await context.read('analysis-runtime-attempts', [textParam(turnId)]);
    const attempts: JsonValue[] = attemptRows.map(attemptRow => {
      const reasoningEffort = rowOptionalText(attemptRow, 7, 'analysis-runtime-attempts');
      const aiRunId = rowOptionalText(attemptRow, 8, 'analysis-runtime-attempts');
      const candidateId = rowOptionalText(attemptRow, 9, 'analysis-runtime-attempts');
      const inputHash = rowOptionalText(attemptRow, 10, 'analysis-runtime-attempts');
      const outputHash = rowOptionalText(attemptRow, 11, 'analysis-runtime-attempts');
      const inputTokens = rowOptionalInteger(attemptRow, 12, 'analysis-runtime-attempts');
      const outputTokens = rowOptionalInteger(attemptRow, 13, 'analysis-runtime-attempts');
      const errorCode = rowOptionalText(attemptRow, 14, 'analysis-runtime-attempts');
      const errorMessage = rowOptionalText(attemptRow, 15, 'analysis-runtime-attempts');
      const startedAt = rowOptionalText(attemptRow, 17, 'analysis-runtime-attempts');
      const finishedAt = rowOptionalText(attemptRow, 18, 'analysis-runtime-attempts');
      return {
        id: rowText(attemptRow, 0, 'analysis-runtime-attempts'),
        turnId: rowText(attemptRow, 1, 'analysis-runtime-attempts'),
        attempt: Number(rowInteger(attemptRow, 2, 'analysis-runtime-attempts')),
        status: rowText(attemptRow, 3, 'analysis-runtime-attempts'),
        normalizedMessages: parseNormalizedMessages(rowText(attemptRow, 4, 'analysis-runtime-attempts')),
        providerId: rowText(attemptRow, 5, 'analysis-runtime-attempts'),
        modelId: rowText(attemptRow, 6, 'analysis-runtime-attempts'),
        ...(reasoningEffort === null ? {} : {reasoningEffort}),
        ...(aiRunId === null ? {} : {aiRunId}),
        ...(candidateId === null ? {} : {candidateId}),
        ...(inputHash === null ? {} : {inputHash}),
        ...(outputHash === null ? {} : {outputHash}),
        ...(inputTokens === null ? {} : {inputTokens: Number(inputTokens)}),
        ...(outputTokens === null ? {} : {outputTokens: Number(outputTokens)}),
        ...(errorCode === null ? {} : {errorCode}),
        ...(errorMessage === null ? {} : {errorMessage}),
        createdAt: rowText(attemptRow, 16, 'analysis-runtime-attempts'),
        ...(startedAt === null ? {} : {startedAt}),
        ...(finishedAt === null ? {} : {finishedAt}),
      };
    });

    const turnCandidateId = rowOptionalText(turnRow, 5, 'analysis-history-turns');
    const turnFinishedAt = rowOptionalText(turnRow, 7, 'analysis-history-turns');
    turns.push({
      id: turnId,
      workflowId: rowText(turnRow, 1, 'analysis-history-turns'),
      ordinal: Number(rowInteger(turnRow, 2, 'analysis-history-turns')),
      kind: rowText(turnRow, 3, 'analysis-history-turns'),
      status: rowText(turnRow, 4, 'analysis-history-turns'),
      ...(turnCandidateId === null ? {} : {candidateId: turnCandidateId}),
      createdAt: rowText(turnRow, 6, 'analysis-history-turns'),
      ...(turnFinishedAt === null ? {} : {finishedAt: turnFinishedAt}),
      attempts,
    });
  }

  const reasoningEffort = rowOptionalText(workflowRow, 6, 'analysis-runtime-workflow');
  const activeTurnKind = rowOptionalText(workflowRow, 8, 'analysis-runtime-workflow');
  const supersedesWorkflowId = rowOptionalText(workflowRow, 10, 'analysis-runtime-workflow');
  const completedAt = rowOptionalText(workflowRow, 13, 'analysis-runtime-workflow');
  return {
    id: rowText(workflowRow, 0, 'analysis-runtime-workflow'),
    paperId: rowText(workflowRow, 1, 'analysis-runtime-workflow'),
    contextSnapshotId: rowText(workflowRow, 2, 'analysis-runtime-workflow'),
    status: rowText(workflowRow, 3, 'analysis-runtime-workflow'),
    providerId: rowText(workflowRow, 4, 'analysis-runtime-workflow'),
    modelId: rowText(workflowRow, 5, 'analysis-runtime-workflow'),
    ...(reasoningEffort === null ? {} : {reasoningEffort}),
    promptSetVersion: rowText(workflowRow, 7, 'analysis-runtime-workflow'),
    ...(activeTurnKind === null ? {} : {activeTurnKind}),
    revision: Number(rowInteger(workflowRow, 9, 'analysis-runtime-workflow')),
    ...(supersedesWorkflowId === null ? {} : {supersedesWorkflowId}),
    createdAt: rowText(workflowRow, 11, 'analysis-runtime-workflow'),
    updatedAt: rowText(workflowRow, 12, 'analysis-runtime-workflow'),
    ...(completedAt === null ? {} : {completedAt}),
    turns,
  };
}

export function createLiteratureAnalysisWorkflowHandlers(): Readonly<Record<string, OperationHandler>> {
  return {
    async get_runtime_latest_paper_analysis_workflow(context: OperationContext): Promise<JsonValue> {
      const payload = requireObject(context.payload, '查询论文分析工作流请求无效。');
      const paperId = requireNonEmptyString(payload, 'paperId', '论文标识无效。');
      const latestRows = await context.read('analysis-history-latest', [textParam(paperId)]);
      const latestRow = latestRows[0];
      if (latestRow === undefined) return null;
      const workflowId = rowText(latestRow, 0, 'analysis-history-latest');
      return loadWorkflow(context, workflowId);
    },

    async create_runtime_paper_analysis_workflow(context: OperationContext): Promise<JsonValue> {
      const payload = requireObject(context.payload, '创建论文分析工作流请求无效。');
      const paperId = requireNonEmptyString(payload, 'paperId', '论文标识无效。');
      const providerId = requireNonEmptyString(payload, 'providerId', '模型提供商标识无效。');
      const modelId = requireNonEmptyString(payload, 'modelId', '模型标识无效。');
      const reasoningEffort = optionalString(payload, 'reasoningEffort');
      const promptSetVersion = optionalString(payload, 'promptSetVersion') ?? 'paper-analysis-v1';
      const regenerate = payload.regenerate === true;
      const rawAttachments = payload.attachmentIds;
      if (!Array.isArray(rawAttachments) || rawAttachments.length === 0 || rawAttachments.length > 8
        || rawAttachments.some(id => typeof id !== 'string' || id.trim().length === 0)) {
        throw new BackendFailure('invalid_input', '请选择 1–8 个有效的来源附件。');
      }
      const attachmentIds = (rawAttachments as string[]).map(id => id.trim());
      if (new Set(attachmentIds).size !== attachmentIds.length) {
        throw new BackendFailure('invalid_input', '来源附件列表不能重复。');
      }

      const paperRows = await context.read('paper-context-attachments-paper-exists', [textParam(paperId)]);
      if (!rowPresent(paperRows[0])) {
        throw new BackendFailure('not_found', '找不到对应的文献条目。');
      }

      const attachments: {readonly id: string; readonly contentSha256: string; readonly parseRunId: string}[] = [];
      for (const attachmentId of attachmentIds) {
        const rows = await context.read('paper-context-attachments-exact', [textParam(attachmentId), textParam(paperId)]);
        const row = rows[0];
        if (row === undefined) {
          throw new BackendFailure('not_found', `找不到文献附件 ${attachmentId}。`);
        }
        const contentSha256 = rowText(row, 2, 'paper-context-attachments-exact');
        const reply = await context.callParticipant('core.docling', 'latestParse', {
          attachmentId,
          contentSha256,
          includeJson: false,
        });
        const record = reply !== null && typeof reply === 'object' && !Array.isArray(reply)
          ? reply as Readonly<Record<string, JsonValue>>
          : null;
        const parse = record?.parse !== null && record?.parse !== undefined && typeof record.parse === 'object' && !Array.isArray(record.parse)
          ? record.parse as Readonly<Record<string, JsonValue>>
          : null;
        if (typeof parse?.id !== 'string' || parse.id.length === 0) {
          throw new BackendFailure('invalid_input', '部分来源文件尚未完成结构化解析，无法启动论文分析工作流。');
        }
        attachments.push({id: attachmentId, contentSha256, parseRunId: parse.id});
      }

      const canonicalContext = JSON.stringify({
        paperId,
        attachments: [...attachments].sort((a, b) => a.id.localeCompare(b.id)),
      });
      const contextHash = createHash('sha256').update(canonicalContext).digest('hex');
      const existingSnapshotRows = await context.read('paper-context-snapshot-persist-find-hash', [textParam(contextHash)]);
      let contextSnapshotId: string;
      if (existingSnapshotRows[0] !== undefined) {
        contextSnapshotId = rowText(existingSnapshotRows[0], 0, 'paper-context-snapshot-persist-find-hash');
      } else {
        contextSnapshotId = randomUUID();
        await context.write('paper-context-snapshot-persist-insert-header', [
          textParam(contextSnapshotId),
          textParam(paperId),
          textParam(contextHash),
          integerParam(1n),
        ]);
        for (let ordinal = 0; ordinal < attachments.length; ordinal++) {
          const att = attachments[ordinal]!;
          await context.write('paper-context-snapshot-persist-insert-attachment', [
            textParam(contextSnapshotId),
            integerParam(BigInt(ordinal)),
            textParam(att.id),
            textParam(att.contentSha256),
            textParam(att.parseRunId),
          ]);
        }
      }

      let supersedesWorkflowId: string | null = null;
      const existingContextRows = await context.read('analysis-workflow-latest-context', [
        textParam(paperId),
        textParam(contextSnapshotId),
      ]);
      if (existingContextRows[0] !== undefined) {
        const existingId = rowText(existingContextRows[0], 0, 'analysis-workflow-latest-context');
        const existingWorkflow = await loadWorkflow(context, existingId) as Readonly<Record<string, JsonValue>> | null;
        const existingStatus = typeof existingWorkflow?.status === 'string' ? existingWorkflow.status : '';
        if (!regenerate && !['failed', 'canceled', 'superseded'].includes(existingStatus)) {
          throw new BackendFailure('invalid_input', '当前论文上下文已经存在分析工作流');
        }
        if (existingStatus !== 'canceled' && existingStatus !== 'superseded') {
          await context.write('analysis-workflow-supersede', [textParam(existingId)]);
          supersedesWorkflowId = existingId;
        }
      }

      const workflowId = randomUUID();
      const turnId = randomUUID();
      const attemptId = randomUUID();
      const messages: JsonValue[] = [
        {kind: 'system_context', content: `Use immutable paper context snapshot ${contextSnapshotId} for paper ${paperId}.`},
        {kind: 'task_prompt', content: 'Extract only the structured paper overview using the confirmed reading profile and source evidence IDs. Finish after this structured-reading result.'},
      ];

      await context.write('analysis-workflow-create', [
        textParam(workflowId),
        textParam(paperId),
        textParam(contextSnapshotId),
        textParam(providerId),
        textParam(modelId),
        optionalTextParam(reasoningEffort),
        textParam(promptSetVersion),
        optionalTextParam(supersedesWorkflowId),
      ]);
      await context.write('analysis-workflow-create-turn', [
        textParam(turnId),
        textParam(workflowId),
        integerParam(0n),
        textParam('paper_overview'),
      ]);
      await context.write('analysis-attempt-start-workflow', [
        textParam(workflowId),
        textParam('overview_running'),
        textParam('paper_overview'),
      ]);
      await context.write('analysis-attempt-start-turn', [textParam(turnId)]);
      await context.write('analysis-attempt-start-attempt', [
        textParam(attemptId),
        textParam(turnId),
        integerParam(1n),
        textParam(JSON.stringify(messages)),
        textParam(providerId),
        textParam(modelId),
        optionalTextParam(reasoningEffort),
      ]);

      const created = await loadWorkflow(context, workflowId);
      if (created === null) throw new BackendFailure('storage_error', '创建论文分析工作流后无法重新读取。');
      return created;
    },

    async complete_runtime_paper_analysis_workflow(context: OperationContext): Promise<JsonValue> {
      const payload = requireObject(context.payload, '完成论文分析工作流请求无效。');
      const workflowId = requireNonEmptyString(payload, 'workflowId', '工作流标识无效。');
      const aiRunId = requireNonEmptyString(payload, 'aiRunId', 'AI 运行标识无效。');

      const runningRows = await context.read('analysis-workflow-running', [
        textParam(workflowId),
        textParam('paper_overview'),
      ]);
      const running = runningRows[0];
      if (running === undefined) {
        throw new BackendFailure('conflict', '找不到运行中的论文分析阶段。');
      }
      const turnId = rowText(running, 0, 'analysis-workflow-running');
      const attemptId = rowText(running, 1, 'analysis-workflow-running');

      const outcomeRows = await context.read('analysis-runtime-candidate-outcome', [
        textParam(aiRunId),
        textParam('paper_overview_unit_v1'),
      ]);
      const outcome = outcomeRows[0];
      if (outcome === undefined) {
        throw new BackendFailure('invalid_input', 'AI 运行没有生成预期候选');
      }
      const candidateId = rowText(outcome, 0, 'analysis-runtime-candidate-outcome');
      const inputHash = rowText(outcome, 1, 'analysis-runtime-candidate-outcome');
      const outputHash = rowText(outcome, 2, 'analysis-runtime-candidate-outcome');
      const inputTokens = rowOptionalInteger(outcome, 3, 'analysis-runtime-candidate-outcome');
      const outputTokens = rowOptionalInteger(outcome, 4, 'analysis-runtime-candidate-outcome');

      await context.write('analysis-attempt-complete-attempt', [
        textParam(attemptId),
        textParam(aiRunId),
        textParam(candidateId),
        optionalTextParam(inputHash),
        optionalTextParam(outputHash),
        optionalIntegerParam(inputTokens),
        optionalIntegerParam(outputTokens),
      ]);
      await context.write('analysis-attempt-complete-turn', [textParam(turnId), textParam(candidateId)]);
      await context.write('analysis-attempt-complete-workflow', [textParam(workflowId), textParam('needs_review')]);

      const completed = await loadWorkflow(context, workflowId);
      if (completed === null) throw new BackendFailure('storage_error', '完成论文分析工作流后无法重新读取。');
      return completed;
    },

    async fail_runtime_paper_analysis_workflow(context: OperationContext): Promise<JsonValue> {
      const payload = requireObject(context.payload, '记录论文分析失败请求无效。');
      const workflowId = requireNonEmptyString(payload, 'workflowId', '工作流标识无效。');
      const errorCode = optionalString(payload, 'errorCode') ?? 'temporary_unavailable';
      const errorMessage = optionalString(payload, 'errorMessage') ?? '论文分析未完成；请查看错误码后决定是否重试。';
      const status = errorCode === 'canceled' ? 'canceled' : 'failed';

      const runningRows = await context.read('analysis-workflow-running', [
        textParam(workflowId),
        textParam('paper_overview'),
      ]);
      const running = runningRows[0];
      if (running !== undefined) {
        const turnId = rowText(running, 0, 'analysis-workflow-running');
        const attemptId = rowText(running, 1, 'analysis-workflow-running');
        await context.write('analysis-workflow-fail-attempt', [
          textParam(attemptId),
          textParam(status),
          textParam(errorCode),
          textParam(errorMessage),
        ]);
        await context.write('analysis-workflow-fail-turn', [textParam(turnId), textParam(status)]);
      }
      await context.write('analysis-workflow-fail-workflow', [textParam(workflowId), textParam(status)]);

      const updated = await loadWorkflow(context, workflowId);
      if (updated === null) throw new BackendFailure('not_found', '找不到对应的论文分析工作流。');
      return updated;
    },
  };
}
