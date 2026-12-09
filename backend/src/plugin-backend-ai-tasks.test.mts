import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  BackendFailure,
  type DataValue,
  type JsonValue,
  type OperationContext,
} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {createLiteratureAiTaskHandlers} from './plugin-backend-ai-tasks.mts';

const SHA = 'a'.repeat(64);
const SCOPE_HASH = '1'.repeat(64);

function makeCtx(
  payload: JsonValue,
  handlers: {
    read?: (id: string, params: readonly DataValue[]) => Promise<readonly (readonly DataValue[])[]>;
    write?: (id: string, params: readonly DataValue[]) => Promise<{changes: number}>;
    callParticipant?: (participant: string, action: string, args: JsonValue) => Promise<JsonValue>;
  },
): OperationContext {
  return {
    operation: 'test',
    payload,
    requestId: null,
    read: handlers.read ?? (async () => []),
    write: handlers.write ?? (async () => ({changes: 1})),
    callParticipant: handlers.callParticipant ?? (async () => ({})),
  } as unknown as OperationContext;
}

const text = (value: string): DataValue => ({kind: 'text', value});
const int = (value: bigint): DataValue => ({kind: 'integer', value});

test('reference_extraction prepares prompt and commits evidence + candidate via core.ai-artifacts', async () => {
  const ops = createLiteratureAiTaskHandlers();
  const run = {
    id: 'run-ref-1',
    taskKind: 'reference_extraction',
    userGoal: 'Extract reference fields.',
    scopeHash: SCOPE_HASH,
    scopeItems: [{itemKind: 'anchor', objectId: 'anc-1', parentObjectId: null, contentSha256: null, objectRevision: null}],
  };
  const anchorRow = [
    text('anc-1'), text('paper-1'), text('Paper One'), text('att-1'), text(SHA),
    int(0n), text('1'), text('Smith (2024). Sample reference.'), text('Ref: '), text(' pp. 1-10'),
  ];
  const prepared = await ops.prepare_runtime_literature_ai_task!(makeCtx({run}, {
    read: async (id) => id === 'ai-task-anchor-evidence' ? [anchorRow] : [],
  })) as Record<string, unknown>;
  assert.equal(prepared.responseFormat, 'jsonObject');
  assert.equal(Array.isArray(prepared.messages), true);
  assert.equal((prepared.messages as unknown[]).length, 2);

  const writes: string[] = [];
  const participantCalls: string[] = [];
  const candidateJson = JSON.stringify({
    kind: 'reference_record_candidate_v1',
    schemaVersion: 1,
    rawText: 'Smith (2024). Sample reference.',
    fields: [{name: 'title', value: 'Sample reference', evidenceItemIds: ['ev-quote']}],
    uncertainties: [],
  });
  const committed = await ops.commit_runtime_literature_ai_task!(makeCtx({
    run,
    response: {modelId: 'gpt-5', content: candidateJson},
  }, {
    read: async (id) => id === 'ai-task-anchor-evidence' ? [anchorRow] : [],
    write: async (id) => {writes.push(id); return {changes: 1};},
    callParticipant: async (p, a) => {
      participantCalls.push(`${p}.${a}`);
      if (a === 'saveEvidenceBundle') return {id: 'bundle-1'};
      if (a === 'saveCandidate') return {id: 'cand-1', originalPayloadHash: 'b'.repeat(64)};
      return {};
    },
  })) as Record<string, unknown>;
  assert.equal(committed.status, 'needs_review');
  assert.equal(committed.outputHash, 'b'.repeat(64));
  assert.deepEqual(participantCalls, ['core.ai-artifacts.saveEvidenceBundle', 'core.ai-artifacts.saveCandidate']);
  assert.deepEqual(writes, ['ai-task-insert-evidence-item', 'ai-task-insert-evidence-item']);
});

test('paper_suggestions prepares pages, upserts anchors, and rejects mismatched candidate kind', async () => {
  const ops = createLiteratureAiTaskHandlers();
  const run = {
    id: 'run-sug-1',
    taskKind: 'paper_suggestions',
    userGoal: 'Extract concepts.',
    scopeHash: SCOPE_HASH,
    scopeItems: [
      {itemKind: 'attachment', objectId: 'att-1', parentObjectId: null, contentSha256: null, objectRevision: null},
      {itemKind: 'suggestion_kind', objectId: 'concept_suggestion_v1', parentObjectId: null, contentSha256: null, objectRevision: null},
    ],
  };
  const read = async (id: string) => {
    if (id === 'ai-task-attachment-info') return [[text('att-1'), text('paper-1'), text('Paper One'), text(SHA), text('completed')]];
    if (id === 'ai-task-attachment-pages') return [[int(0n), text('Abstract: This paper introduces a novel method for evaluation.')]];
    return [];
  };
  const prepared = await ops.prepare_runtime_literature_ai_task!(makeCtx({run}, {read})) as Record<string, unknown>;
  assert.equal((prepared.messages as unknown[]).length, 2);

  await assert.rejects(
    ops.commit_runtime_literature_ai_task!(makeCtx({
      run,
      response: {
        modelId: 'gpt-5',
        content: JSON.stringify({
          kind: 'reference_record_candidate_v1',
          schemaVersion: 1,
          rawText: 'Wrong kind',
          fields: [],
          uncertainties: [],
        }),
      },
    }, {read})),
    (err: unknown) => err instanceof BackendFailure && err.code === 'invalid_input',
  );
});

test('paper_overview field retry merges target fields and calls reviseCandidate with ai_retry', async () => {
  const ops = createLiteratureAiTaskHandlers();
  const run = {
    id: 'run-ov-retry',
    taskKind: 'paper_overview',
    userGoal: 'Fill missing approach field.',
    scopeHash: SCOPE_HASH,
    scopeItems: [
      {itemKind: 'attachment', objectId: 'att-1', parentObjectId: null, contentSha256: null, objectRevision: null},
      {itemKind: 'base_candidate', objectId: 'cand-ov-1', parentObjectId: null, contentSha256: null, objectRevision: 2},
      {itemKind: 'overview_field', objectId: 'approach', parentObjectId: null, contentSha256: null, objectRevision: null},
    ],
  };
  const read = async (id: string) => {
    if (id === 'ai-task-attachment-info') return [[text('att-1'), text('paper-1'), text('Paper One'), text(SHA), text('completed')]];
    if (id === 'ai-task-attachment-pages') return [[int(0n), text('Methods: We conducted a controlled experiment on 100 samples.')]];
    return [];
  };
  let revisePayload: Record<string, unknown> | undefined;
  const committed = await ops.commit_runtime_literature_ai_task!(makeCtx({
    run,
    response: {
      modelId: 'gpt-5',
      content: JSON.stringify({
        kind: 'paper_overview_unit_v1',
        schemaVersion: 1,
        profileId: 'generic_overview_v1',
        fields: [
          {field: 'research_question', status: 'not_found', statements: []},
          {field: 'approach', status: 'filled', statements: [{id: 'm1', text: 'Controlled experiment.', epistemicRole: 'source_paraphrase', evidenceItemIds: ['ev-page-1']}]},
          {field: 'key_result', status: 'not_found', statements: []},
          {field: 'conclusion', status: 'not_found', statements: []},
          {field: 'limitation', status: 'not_found', statements: []},
          {field: 'open_question', status: 'not_found', statements: []},
        ],
      }),
    },
  }, {
    read,
    callParticipant: async (_p, a, args) => {
      if (a === 'readCandidate') {
        return {
          currentPayload: {
            kind: 'paper_overview_unit_v1',
            schemaVersion: 1,
            profileId: 'generic_overview_v1',
            fields: [
              {field: 'research_question', status: 'filled', statements: [{id: 'q1', text: 'Existing RQ', epistemicRole: 'source_paraphrase', evidenceItemIds: ['ev-page-1']}]},
              {field: 'approach', status: 'not_found', statements: []},
              {field: 'key_result', status: 'not_found', statements: []},
              {field: 'conclusion', status: 'not_found', statements: []},
              {field: 'limitation', status: 'not_found', statements: []},
              {field: 'open_question', status: 'not_found', statements: []},
            ],
          },
        };
      }
      if (a === 'reviseCandidate') {
        revisePayload = args as Record<string, unknown>;
        return {payloadHash: 'c'.repeat(64)};
      }
      return {};
    },
  })) as Record<string, unknown>;
  assert.equal(committed.status, 'needs_review');
  assert.equal(committed.outputHash, 'c'.repeat(64));
  assert.equal(revisePayload?.editorKind, 'ai_retry');
  assert.equal(revisePayload?.sourceRunId, 'run-ov-retry');
  const merged = (revisePayload?.payload as {fields: {field: string; status: string}[]}).fields;
  assert.equal(merged[0]?.status, 'filled');
  assert.equal(merged[1]?.status, 'filled');
});

test('paper_profile_classification prepares portrait prompt and commits portrait candidate', async () => {
  const ops = createLiteratureAiTaskHandlers();
  const run = {
    id: 'run-prof-1',
    taskKind: 'paper_profile_classification',
    userGoal: 'Classify paper profile.',
    scopeHash: SCOPE_HASH,
    scopeItems: [{itemKind: 'attachment', objectId: 'att-1', parentObjectId: null, contentSha256: null, objectRevision: null}],
  };
  const read = async (id: string) => {
    if (id === 'ai-task-attachment-info') return [[text('att-1'), text('paper-1'), text('Paper One'), text(SHA), text('completed')]];
    if (id === 'ai-task-attachment-pages') return [[int(0n), text('Abstract: We evaluate a randomized trial across three clinical sites.')]];
    return [];
  };
  const prepared = await ops.prepare_runtime_literature_ai_task!(makeCtx({run}, {read})) as Record<string, unknown>;
  assert.equal(prepared.responseFormat, 'jsonObject');
  assert.equal((prepared.messages as unknown[]).length, 2);

  const participantCalls: string[] = [];
  const committed = await ops.commit_runtime_literature_ai_task!(makeCtx({
    run,
    response: {
      modelId: 'gpt-5',
      content: JSON.stringify({
        kind: 'paper_portrait_v1',
        schemaVersion: 1,
        coverage: 'Page 1 abstract covered.',
        claims: [
          {
            id: 'c1',
            dimension: 'genre',
            label: 'Empirical article',
            description: 'Original clinical study.',
            certainty: 'supported',
            evidence: [{evidenceItemId: 'ev-page-1', quote: 'We evaluate a randomized trial'}],
          },
          {
            id: 'c2',
            dimension: 'mode',
            label: 'Experimental',
            description: 'Controlled trial design.',
            certainty: 'supported',
            evidence: [{evidenceItemId: 'ev-page-1', quote: 'randomized trial across three clinical sites'}],
          },
          {
            id: 'c3',
            dimension: 'paradigm',
            label: 'Quantitative',
            description: 'Quantitative clinical evaluation.',
            certainty: 'uncertain',
            evidence: [],
          },
        ],
        template: [
          {id: 'f1', title: 'Trial Design', question: 'How was the trial structured?', claimIds: ['c1', 'c2']},
        ],
      }),
    },
  }, {
    read,
    callParticipant: async (p, a) => {
      participantCalls.push(`${p}.${a}`);
      if (a === 'saveEvidenceBundle') return {id: 'bundle-prof'};
      if (a === 'saveCandidate') return {id: 'cand-prof', originalPayloadHash: 'd'.repeat(64)};
      return {};
    },
  })) as Record<string, unknown>;
  assert.equal(committed.status, 'needs_review');
  assert.equal(committed.outputHash, 'd'.repeat(64));
  assert.deepEqual(participantCalls, ['core.ai-artifacts.saveEvidenceBundle', 'core.ai-artifacts.saveCandidate']);
});

test('matrix_synthesis decodes matrixSynthesisContext from userGoal and commits derived_research_view_v1', async () => {
  const ops = createLiteratureAiTaskHandlers();
  const run = {
    id: 'run-mat-1',
    taskKind: 'matrix_synthesis',
    userGoal: JSON.stringify({
      goal: 'Synthesize comparison across 2 papers.',
      matrixSynthesisContext: {
        projectId: 'proj-1',
        matrixId: 'mat-1',
        matrixRevision: 3,
        viewKind: 'comparison',
        title: 'Method Comparison',
        scopeNote: 'Compare trial approaches across two papers.',
        inputs: [
          {objectKind: 'matrix_cell', objectId: 'cell-1', objectRevision: 1, selectionReason: 'Selected'},
          {objectKind: 'matrix_cell', objectId: 'cell-2', objectRevision: 1, selectionReason: 'Selected'},
        ],
      },
    }),
    scopeHash: SCOPE_HASH,
    scopeItems: [
      {itemKind: 'anchor', objectId: 'anc-1', parentObjectId: null, contentSha256: null, objectRevision: null},
      {itemKind: 'anchor', objectId: 'anc-2', parentObjectId: null, contentSha256: null, objectRevision: null},
    ],
  };
  const anchorRows: Record<string, readonly DataValue[]> = {
    'anc-1': [
      text('anc-1'), text('paper-1'), text('Paper One'), text('att-1'), text(SHA),
      int(0n), text('1'), text('Randomized trial with 100 patients.'), text('We ran a '), text(' at 3 sites.'),
    ],
    'anc-2': [
      text('anc-2'), text('paper-2'), text('Paper Two'), text('att-2'), text(SHA),
      int(1n), text('2'), text('Observational cohort of 200 subjects.'), text('We analyzed an '), text(' over 2 years.'),
    ],
  };
  const read = async (id: string, params: readonly DataValue[]) => {
    if (id !== 'ai-task-anchor-evidence') return [];
    const anchorId = params[0]?.kind === 'text' ? params[0].value : '';
    const row = anchorRows[anchorId];
    return row ? [row] : [];
  };
  const prepared = await ops.prepare_runtime_literature_ai_task!(makeCtx({run}, {read})) as Record<string, unknown>;
  assert.equal(prepared.responseFormat, 'jsonObject');
  assert.equal((prepared.messages as unknown[]).length, 2);

  const committed = await ops.commit_runtime_literature_ai_task!(makeCtx({
    run,
    response: {
      modelId: 'gpt-5',
      content: JSON.stringify({
        kind: 'derived_research_view_v1',
        schemaVersion: 1,
        viewKind: 'comparison',
        title: 'Method Comparison Synthesis',
        scopeNote: 'Compare trial approaches across two papers.',
        items: [{
          id: 's1',
          text: 'Paper One runs a randomized trial while Paper Two uses a cohort.',
          epistemicRole: 'synthesis',
          evidenceItemIds: ['ev-source-1', 'ev-source-2'],
        }],
      }),
    },
  }, {
    read,
    callParticipant: async (_p, a) => {
      if (a === 'saveEvidenceBundle') return {id: 'bundle-mat'};
      if (a === 'saveCandidate') return {id: 'cand-mat', originalPayloadHash: 'e'.repeat(64)};
      return {};
    },
  })) as Record<string, unknown>;
  assert.equal(committed.status, 'needs_review');
  assert.equal(committed.outputHash, 'e'.repeat(64));
});

test('selection_explanation prepares anchor prompt and commits selection_explanation_v1', async () => {
  const ops = createLiteratureAiTaskHandlers();
  const run = {
    id: 'run-sel-1',
    taskKind: 'selection_explanation',
    userGoal: 'Explain this quote.',
    scopeHash: SCOPE_HASH,
    scopeItems: [{itemKind: 'anchor', objectId: 'anc-1', parentObjectId: null, contentSha256: null, objectRevision: null}],
  };
  const anchorRow = [
    text('anc-1'), text('paper-1'), text('Paper One'), text('att-1'), text(SHA),
    int(0n), text('1'), text('Attention is all you need.'), text('Title: '), text(' in NLP.'),
  ];
  const read = async (id: string) => id === 'ai-task-anchor-evidence' ? [anchorRow] : [];
  const prepared = await ops.prepare_runtime_literature_ai_task!(makeCtx({run}, {read})) as Record<string, unknown>;
  assert.equal(prepared.responseFormat, 'jsonObject');
  assert.equal((prepared.messages as unknown[]).length, 2);

  const committed = await ops.commit_runtime_literature_ai_task!(makeCtx({
    run,
    response: {
      modelId: 'gpt-5',
      content: JSON.stringify({
        kind: 'selection_explanation_v1',
        schemaVersion: 1,
        statements: [{id: 's1', text: 'Self-attention replaces recurrence.', epistemicRole: 'source_paraphrase', evidenceItemIds: ['ev-quote']}],
        uncertainties: [],
      }),
    },
  }, {
    read,
    callParticipant: async (_p, a) => {
      if (a === 'saveEvidenceBundle') return {id: 'bundle-sel'};
      if (a === 'saveCandidate') return {id: 'cand-sel', originalPayloadHash: 'f'.repeat(64)};
      return {};
    },
  })) as Record<string, unknown>;
  assert.equal(committed.status, 'needs_review');
  assert.equal(committed.outputHash, 'f'.repeat(64));
});
