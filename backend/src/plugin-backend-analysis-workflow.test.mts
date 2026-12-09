import assert from 'node:assert/strict';
import test from 'node:test';
import {BackendFailure, type DataValue, type JsonValue, type OperationContext} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {createLiteratureAnalysisWorkflowHandlers} from './plugin-backend-analysis-workflow.mts';

interface MemoryState {
  readonly snapshots: Map<string, string>;
  readonly workflows: Map<string, {
    id: string; paperId: string; contextSnapshotId: string; status: string; providerId: string; modelId: string;
    reasoningEffort: string | null; promptSetVersion: string; activeTurnKind: string | null; revision: bigint;
    supersedesWorkflowId: string | null; createdAt: string; updatedAt: string; completedAt: string | null;
  }>;
  readonly turns: Map<string, {
    id: string; workflowId: string; ordinal: bigint; kind: string; status: string; candidateId: string | null;
    createdAt: string; finishedAt: string | null;
  }>;
  readonly attempts: Map<string, {
    id: string; turnId: string; attempt: bigint; status: string; messagesJson: string; providerId: string; modelId: string;
    reasoningEffort: string | null; aiRunId: string | null; candidateId: string | null; inputHash: string | null;
    outputHash: string | null; inputTokens: bigint | null; outputTokens: bigint | null; errorCode: string | null;
    errorMessage: string | null; createdAt: string; startedAt: string | null; finishedAt: string | null;
  }>;
  readonly candidates: Map<string, {candidateId: string; inputHash: string; outputHash: string; inputTokens: bigint; outputTokens: bigint}>;
}

function makeState(): MemoryState {
  return {snapshots: new Map(), workflows: new Map(), turns: new Map(), attempts: new Map(), candidates: new Map()};
}

function textVal(v: DataValue | undefined): string {
  assert.equal(v?.kind, 'text');
  return v.value;
}
function optTextVal(v: DataValue | undefined): string | null {
  if (!v || v.kind === 'null') return null;
  assert.equal(v.kind, 'text');
  return v.value;
}
function intVal(v: DataValue | undefined): bigint {
  assert.equal(v?.kind, 'integer');
  return v.value;
}
function optIntVal(v: DataValue | undefined): bigint | null {
  if (!v || v.kind === 'null') return null;
  assert.equal(v.kind, 'integer');
  return v.value;
}

function makeContext(state: MemoryState, payload: JsonValue): OperationContext {
  const now = '2026-12-10T06:00:00.000Z';
  const sha = 'a'.repeat(64);
  return {
    operation: 'test',
    access: 'write',
    payload,
    notifyDelete: async () => 0n,
    async read(statementId, params = []) {
      switch (statementId) {
        case 'paper-context-attachments-paper-exists':
          return [[{kind: 'integer', value: textVal(params[0]) === 'paper-1' ? 1n : 0n}]];
        case 'paper-context-attachments-exact':
          return textVal(params[0]) === 'att-1' && textVal(params[1]) === 'paper-1'
            ? [[{kind: 'text', value: 'att-1'}, {kind: 'text', value: 'paper.pdf'}, {kind: 'text', value: sha}]]
            : [];
        case 'paper-context-snapshot-persist-find-hash': {
          const id = state.snapshots.get(textVal(params[0]));
          return id ? [[{kind: 'text', value: id}]] : [];
        }
        case 'analysis-history-latest': {
          const paperId = textVal(params[0]);
          const found = [...state.workflows.values()].filter(w => w.paperId === paperId && w.status !== 'superseded').at(-1);
          return found ? [[{kind: 'text', value: found.id}]] : [];
        }
        case 'analysis-workflow-latest-context': {
          const paperId = textVal(params[0]), snapshotId = textVal(params[1]);
          const found = [...state.workflows.values()].filter(w => w.paperId === paperId && w.contextSnapshotId === snapshotId && w.status !== 'superseded').at(-1);
          return found ? [[{kind: 'text', value: found.id}]] : [];
        }
        case 'analysis-runtime-workflow': {
          const w = state.workflows.get(textVal(params[0]));
          if (!w) return [];
          return [[
            {kind: 'text', value: w.id}, {kind: 'text', value: w.paperId}, {kind: 'text', value: w.contextSnapshotId},
            {kind: 'text', value: w.status}, {kind: 'text', value: w.providerId}, {kind: 'text', value: w.modelId},
            w.reasoningEffort === null ? {kind: 'null', value: null} : {kind: 'text', value: w.reasoningEffort},
            {kind: 'text', value: w.promptSetVersion},
            w.activeTurnKind === null ? {kind: 'null', value: null} : {kind: 'text', value: w.activeTurnKind},
            {kind: 'integer', value: w.revision},
            w.supersedesWorkflowId === null ? {kind: 'null', value: null} : {kind: 'text', value: w.supersedesWorkflowId},
            {kind: 'text', value: w.createdAt}, {kind: 'text', value: w.updatedAt},
            w.completedAt === null ? {kind: 'null', value: null} : {kind: 'text', value: w.completedAt},
          ]];
        }
        case 'analysis-history-turns': {
          const workflowId = textVal(params[0]);
          return [...state.turns.values()].filter(t => t.workflowId === workflowId).map(t => [
            {kind: 'text', value: t.id}, {kind: 'text', value: t.workflowId}, {kind: 'integer', value: t.ordinal},
            {kind: 'text', value: t.kind}, {kind: 'text', value: t.status},
            t.candidateId === null ? {kind: 'null', value: null} : {kind: 'text', value: t.candidateId},
            {kind: 'text', value: t.createdAt},
            t.finishedAt === null ? {kind: 'null', value: null} : {kind: 'text', value: t.finishedAt},
          ]);
        }
        case 'analysis-runtime-attempts': {
          const turnId = textVal(params[0]);
          return [...state.attempts.values()].filter(a => a.turnId === turnId).map(a => [
            {kind: 'text', value: a.id}, {kind: 'text', value: a.turnId}, {kind: 'integer', value: a.attempt},
            {kind: 'text', value: a.status}, {kind: 'text', value: a.messagesJson}, {kind: 'text', value: a.providerId},
            {kind: 'text', value: a.modelId},
            a.reasoningEffort === null ? {kind: 'null', value: null} : {kind: 'text', value: a.reasoningEffort},
            a.aiRunId === null ? {kind: 'null', value: null} : {kind: 'text', value: a.aiRunId},
            a.candidateId === null ? {kind: 'null', value: null} : {kind: 'text', value: a.candidateId},
            a.inputHash === null ? {kind: 'null', value: null} : {kind: 'text', value: a.inputHash},
            a.outputHash === null ? {kind: 'null', value: null} : {kind: 'text', value: a.outputHash},
            a.inputTokens === null ? {kind: 'null', value: null} : {kind: 'integer', value: a.inputTokens},
            a.outputTokens === null ? {kind: 'null', value: null} : {kind: 'integer', value: a.outputTokens},
            a.errorCode === null ? {kind: 'null', value: null} : {kind: 'text', value: a.errorCode},
            a.errorMessage === null ? {kind: 'null', value: null} : {kind: 'text', value: a.errorMessage},
            {kind: 'text', value: a.createdAt},
            a.startedAt === null ? {kind: 'null', value: null} : {kind: 'text', value: a.startedAt},
            a.finishedAt === null ? {kind: 'null', value: null} : {kind: 'text', value: a.finishedAt},
          ]);
        }
        case 'analysis-workflow-running': {
          const workflowId = textVal(params[0]), kind = textVal(params[1]);
          for (const turn of state.turns.values()) {
            if (turn.workflowId === workflowId && turn.kind === kind && turn.status === 'running') {
              const attempt = [...state.attempts.values()].find(a => a.turnId === turn.id && a.status === 'running');
              if (attempt) return [[{kind: 'text', value: turn.id}, {kind: 'text', value: attempt.id}]];
            }
          }
          return [];
        }
        case 'analysis-runtime-candidate-outcome': {
          const found = state.candidates.get(`${textVal(params[0])}:${textVal(params[1])}`);
          return found ? [[
            {kind: 'text', value: found.candidateId}, {kind: 'text', value: found.inputHash}, {kind: 'text', value: found.outputHash},
            {kind: 'integer', value: found.inputTokens}, {kind: 'integer', value: found.outputTokens},
          ]] : [];
        }
        default:
          throw new Error(`unexpected read: ${statementId}`);
      }
    },
    async write(statementId, params = []): Promise<bigint> {
      switch (statementId) {
        case 'paper-context-snapshot-persist-insert-header':
          state.snapshots.set(textVal(params[2]), textVal(params[0]));
          return 1n;
        case 'paper-context-snapshot-persist-insert-attachment':
          return 1n;
        case 'analysis-workflow-supersede': {
          const w = state.workflows.get(textVal(params[0]));
          if (w && w.status !== 'superseded' && w.status !== 'canceled') {
            w.status = 'superseded'; w.activeTurnKind = null; w.revision += 1n; w.completedAt ??= now;
          }
          return 1n;
        }
        case 'analysis-workflow-create':
          state.workflows.set(textVal(params[0]), {
            id: textVal(params[0]), paperId: textVal(params[1]), contextSnapshotId: textVal(params[2]),
            status: 'preparing', providerId: textVal(params[3]), modelId: textVal(params[4]),
            reasoningEffort: optTextVal(params[5]), promptSetVersion: textVal(params[6]),
            activeTurnKind: null, revision: 1n, supersedesWorkflowId: optTextVal(params[7]),
            createdAt: now, updatedAt: now, completedAt: null,
          });
          return 1n;
        case 'analysis-workflow-create-turn':
          state.turns.set(textVal(params[0]), {
            id: textVal(params[0]), workflowId: textVal(params[1]), ordinal: intVal(params[2]),
            kind: textVal(params[3]), status: 'queued', candidateId: null, createdAt: now, finishedAt: null,
          });
          return 1n;
        case 'analysis-attempt-start-workflow': {
          const w = state.workflows.get(textVal(params[0]))!;
          w.status = textVal(params[1]); w.activeTurnKind = textVal(params[2]); w.revision += 1n; w.completedAt = null;
          return 1n;
        }
        case 'analysis-attempt-start-turn': {
          const t = state.turns.get(textVal(params[0]))!;
          t.status = 'running'; t.finishedAt = null;
          return 1n;
        }
        case 'analysis-attempt-start-attempt':
          state.attempts.set(textVal(params[0]), {
            id: textVal(params[0]), turnId: textVal(params[1]), attempt: intVal(params[2]),
            status: 'running', messagesJson: textVal(params[3]), providerId: textVal(params[4]),
            modelId: textVal(params[5]), reasoningEffort: optTextVal(params[6]),
            aiRunId: null, candidateId: null, inputHash: null, outputHash: null, inputTokens: null, outputTokens: null,
            errorCode: null, errorMessage: null, createdAt: now, startedAt: now, finishedAt: null,
          });
          return 1n;
        case 'analysis-attempt-complete-attempt': {
          const a = state.attempts.get(textVal(params[0]))!;
          a.status = 'succeeded'; a.aiRunId = textVal(params[1]); a.candidateId = textVal(params[2]);
          a.inputHash = optTextVal(params[3]); a.outputHash = optTextVal(params[4]);
          a.inputTokens = optIntVal(params[5]); a.outputTokens = optIntVal(params[6]); a.finishedAt = now;
          return 1n;
        }
        case 'analysis-attempt-complete-turn': {
          const t = state.turns.get(textVal(params[0]))!;
          t.status = 'succeeded'; t.candidateId = textVal(params[1]); t.finishedAt = now;
          return 1n;
        }
        case 'analysis-attempt-complete-workflow': {
          const w = state.workflows.get(textVal(params[0]))!;
          w.status = textVal(params[1]); w.activeTurnKind = null; w.revision += 1n;
          w.completedAt = w.status === 'needs_review' ? now : null;
          return 1n;
        }
        case 'analysis-workflow-fail-attempt': {
          const a = state.attempts.get(textVal(params[0]))!;
          a.status = textVal(params[1]); a.errorCode = textVal(params[2]); a.errorMessage = textVal(params[3]); a.finishedAt = now;
          return 1n;
        }
        case 'analysis-workflow-fail-turn': {
          const t = state.turns.get(textVal(params[0]))!;
          t.status = textVal(params[1]); t.finishedAt = now;
          return 1n;
        }
        case 'analysis-workflow-fail-workflow': {
          const w = state.workflows.get(textVal(params[0]))!;
          w.status = textVal(params[1]); w.activeTurnKind = null; w.revision += 1n; w.completedAt = now;
          return 1n;
        }
        default:
          throw new Error(`unexpected write: ${statementId}`);
      }
    },
    async callParticipant(participant, action) {
      assert.equal(participant, 'core.docling');
      assert.equal(action, 'latestParse');
      return {parse: {id: 'parse-run-1'}, hasStaleParse: false};
    },
  };
}

test('create, query, complete, regenerate, and fail paper analysis workflow', async () => {
  const handlers = createLiteratureAnalysisWorkflowHandlers();
  const state = makeState();

  const initial = await handlers.get_runtime_latest_paper_analysis_workflow!(makeContext(state, {paperId: 'paper-1'}));
  assert.equal(initial, null);

  const created = await handlers.create_runtime_paper_analysis_workflow!(makeContext(state, {
    paperId: 'paper-1',
    attachmentIds: ['att-1'],
    providerId: 'openai',
    modelId: 'gpt-5',
  })) as Record<string, unknown>;
  assert.equal(created.status, 'overview_running');
  assert.equal((created.turns as unknown[]).length, 1);

  await assert.rejects(
    () => handlers.create_runtime_paper_analysis_workflow!(makeContext(state, {
      paperId: 'paper-1',
      attachmentIds: ['att-1'],
      providerId: 'openai',
      modelId: 'gpt-5',
    })),
    (error: unknown) => error instanceof BackendFailure && error.code === 'invalid_input',
  );

  state.candidates.set('run-1:paper_overview_unit_v1', {
    candidateId: 'cand-1',
    inputHash: 'b'.repeat(64),
    outputHash: 'c'.repeat(64),
    inputTokens: 120n,
    outputTokens: 80n,
  });

  const completed = await handlers.complete_runtime_paper_analysis_workflow!(makeContext(state, {
    workflowId: created.id as string,
    aiRunId: 'run-1',
  })) as Record<string, unknown>;
  assert.equal(completed.status, 'needs_review');
  const latest = await handlers.get_runtime_latest_paper_analysis_workflow!(makeContext(state, {paperId: 'paper-1'})) as Record<string, unknown>;
  assert.equal(latest.id, created.id);
  assert.equal(latest.status, 'needs_review');

  const regenerated = await handlers.create_runtime_paper_analysis_workflow!(makeContext(state, {
    paperId: 'paper-1',
    attachmentIds: ['att-1'],
    providerId: 'openai',
    modelId: 'gpt-5',
    regenerate: true,
  })) as Record<string, unknown>;
  assert.equal(regenerated.supersedesWorkflowId, created.id);

  const canceled = await handlers.fail_runtime_paper_analysis_workflow!(makeContext(state, {
    workflowId: regenerated.id as string,
    errorCode: 'canceled',
    errorMessage: '用户取消',
  })) as Record<string, unknown>;
  assert.equal(canceled.status, 'canceled');
});
