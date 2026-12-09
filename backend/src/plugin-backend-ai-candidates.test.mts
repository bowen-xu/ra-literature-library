import test from 'node:test';
import assert from 'node:assert/strict';
import type {DataValue, JsonValue, OperationContext} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {createLiteratureAiCandidateHandlers} from './plugin-backend-ai-candidates.mts';

const text = (value: string): DataValue => ({kind: 'text', value});
const integer = (value: number | bigint): DataValue => ({kind: 'integer', value: typeof value === 'bigint' ? value : BigInt(value)});
const nil = (): DataValue => ({kind: 'null', value: null});

function sampleOverviewPayload(body = 'Original research question statement.'): JsonValue {
  return {
    kind: 'paper_overview_unit_v1',
    schemaVersion: 1,
    profileId: 'generic_overview_v1',
    fields: [
      {
        field: 'research_question',
        status: 'filled',
        statements: [
          {
            id: 'stmt-1',
            text: body,
            epistemicRole: 'source_paraphrase',
            evidenceItemIds: ['E1'],
            evidenceQuotes: [{evidenceItemId: 'E1', quote: 'original quote'}],
          },
        ],
      },
      {
        field: 'approach',
        status: 'filled',
        statements: [
          {
            id: 'stmt-2',
            text: 'Experimental methodology.',
            epistemicRole: 'source_paraphrase',
            evidenceItemIds: ['E1'],
          },
        ],
      },
      {field: 'key_result', status: 'not_found', statements: []},
      {field: 'conclusion', status: 'not_found', statements: []},
      {field: 'limitation', status: 'not_found', statements: []},
      {field: 'open_question', status: 'not_found', statements: []},
    ],
  };
}

interface MockState {
  reviewState: string;
  currentRevision: number;
  revisions: Array<{id: string; revision: number; payloadJson: string; payloadHash: string; editorKind: string; sourceRunId: string | null; parentRevision: number | null; changeReason: string; createdAt: string}>;
  inspections: Set<string>;
  batches: Map<string, {id: string; candidateId: string; candidateRevision: number; scopeKind: string; paperId: string; projectId: string | null; previousState: string; idempotencyKey: string; createdAt: string}>;
  fieldConfirmations: Array<{id: string; batchId: string; candidateId: string; candidateRevision: number; fieldKind: string; hash: string; decisionKind: string; unitId: string; appliedRevision: number; previousSnapshot: string | null; createdAt: string}>;
  undos: Map<string, {id: string; batchId: string; key: string; createdAt: string}>;
  resets: Map<string, {id: string; fieldId: string; key: string; createdAt: string}>;
  units: Map<string, {id: string; paperId: string; unitKind: string; title: string; body: string; provenanceKind: string; epistemicRole: string; revision: number; reverted: boolean; evidence: Array<{anchorId: string; stance: string; rationale: string}>}>;
  anchors: Map<string, {id: string; quote: string}>;
  participantCalls: Array<{participant: string; action: string; payload: JsonValue}>;
}

function createState(): MockState {
  const initialJson = JSON.stringify(sampleOverviewPayload());
  return {
    reviewState: 'unreviewed',
    currentRevision: 1,
    revisions: [{
      id: 'rev-1',
      revision: 1,
      payloadJson: initialJson,
      payloadHash: 'a'.repeat(64),
      editorKind: 'ai',
      sourceRunId: 'run-1',
      parentRevision: null,
      changeReason: '',
      createdAt: '2026-12-10T00:00:00.000Z',
    }],
    inspections: new Set(),
    batches: new Map(),
    fieldConfirmations: [],
    undos: new Map(),
    resets: new Map(),
    units: new Map(),
    anchors: new Map([['anc-1', {id: 'anc-1', quote: 'This has the original quote inside.'}]]),
    participantCalls: [],
  };
}

function createContext(state: MockState, payload: JsonValue = null): OperationContext {
  const confirmationRow = (f: MockState['fieldConfirmations'][number]): readonly DataValue[] => {
    const undo = [...state.undos.values()].find(u => u.batchId === f.batchId);
    const reset = [...state.resets.values()].find(r => r.fieldId === f.id);
    const undoneAt = undo?.createdAt ?? reset?.createdAt ?? null;
    const resetAt = undo === undefined ? (reset?.createdAt ?? null) : null;
    return [
      text(f.id), text(f.batchId), text(f.candidateId), integer(f.candidateRevision),
      text(f.fieldKind), text(f.hash), text(f.decisionKind), text(f.unitId),
      integer(f.appliedRevision), text(f.createdAt),
      undoneAt === null ? nil() : text(undoneAt),
      resetAt === null ? nil() : text(resetAt),
    ];
  };

  return {
    operation: 'test',
    access: 'write',
    payload,
    async notifyDelete() { return 0n; },
    async read(statementId, params = []) {
      const p0 = params[0]?.kind === 'text' ? params[0].value : null;
      const p1 = params[1]?.kind === 'text' ? params[1].value : null;
      switch (statementId) {
        case 'ai-candidates-list-ids':
          if (p1 !== null && p1 !== 'paper-1') return [];
          return [[text('cand-1')]];
        case 'ai-candidates-get-header':
          if (p0 !== 'cand-1') return [];
          return [[
            text('cand-1'), text('run-1'), text('openai'), text('gpt-5'), text('paper_overview_unit_v1'),
            integer(1), integer(state.currentRevision), text(state.reviewState), text('valid'),
            text('a'.repeat(64)), text('2026-12-10T00:00:00.000Z'), text('2026-12-10T00:00:00.000Z'), text('bundle-1'),
          ]];
        case 'ai-candidates-bundle-header':
          return [[text('bundle-1'), text('run-1'), text('b'.repeat(64)), text('v1'), text('valid'), text('2026-12-10T00:00:00.000Z')]];
        case 'ai-candidates-bundle-items':
          return [[
            text('ev-1'), text('E1'), integer(0), text('anc-1'), text('paper-1'), text('Paper One'),
            text('att-1'), text('c'.repeat(64)), integer(0), text('1'),
            text('This has the original quote inside.'), text('Before '), text(' After'),
            text('Context text'), text('direct_quote'), text('valid'), text('exact'), text('2026-12-10T00:00:00.000Z'),
          ]];
        case 'ai-candidates-revisions':
          return state.revisions.map(r => [
            text(r.id), integer(r.revision), text(r.payloadJson), text(r.payloadHash), text(r.editorKind),
            r.sourceRunId === null ? nil() : text(r.sourceRunId),
            r.parentRevision === null ? nil() : integer(r.parentRevision),
            text(r.changeReason), text(r.createdAt),
          ]);
        case 'ai-candidates-decisions':
        case 'ai-candidates-attention-feedback':
        case 'ai-candidates-suggestion-decisions':
        case 'ai-candidates-citation-assessments':
        case 'ai-candidates-summary-versions':
          return [];
        case 'ai-candidates-evidence-inspections':
          return [...state.inspections].map(id => [text(id)]);
        case 'ai-overview-confirmations-for-candidate':
          return state.fieldConfirmations.filter(f => f.candidateId === p0).map(confirmationRow);
        case 'ai-overview-confirmations-for-batch':
          return state.fieldConfirmations.filter(f => f.batchId === p0).map(confirmationRow);
        case 'ai-overview-batch-get': {
          const batch = p0 !== null ? state.batches.get(p0) : undefined;
          if (batch === undefined) return [];
          const undo = [...state.undos.values()].find(u => u.batchId === batch.id);
          return [[
            text(batch.id), text(batch.candidateId), integer(batch.candidateRevision), text(batch.scopeKind),
            text(batch.paperId), batch.projectId === null ? nil() : text(batch.projectId),
            text(batch.idempotencyKey), text(batch.createdAt), undo === undefined ? nil() : text(undo.createdAt),
          ]];
        }
        case 'ai-overview-batch-for-key': {
          const found = [...state.batches.values()].find(b => b.idempotencyKey === p0);
          return found ? [[text(found.id)]] : [];
        }
        case 'ai-overview-reset-key-exists':
          return [[integer([...state.resets.values()].some(r => r.key === p0) ? 1 : 0)]];
        case 'ai-overview-undo-key-exists':
          return [[integer([...state.undos.values()].some(u => u.key === p0) ? 1 : 0)]];
        case 'ai-overview-undo-for-key': {
          const found = [...state.undos.values()].find(u => u.key === p0);
          return found ? [[text(found.batchId)]] : [];
        }
        case 'ai-overview-reset-for-key': {
          const found = [...state.resets.values()].find(r => r.key === p0);
          return found ? [[text(found.fieldId)]] : [];
        }
        case 'ai-overview-previous-snapshot': {
          const field = state.fieldConfirmations.find(f => f.id === p0);
          return [[field?.previousSnapshot == null ? nil() : text(field.previousSnapshot)]];
        }
        case 'ai-overview-previous-state': {
          const batch = p0 !== null ? state.batches.get(p0) : undefined;
          return [[text(batch?.previousState ?? 'unreviewed')]];
        }
        case 'ai-overview-distinct-active-fields': {
          const active = new Set(state.fieldConfirmations.filter(f =>
            f.candidateId === p0
            && ![...state.undos.values()].some(u => u.batchId === f.batchId)
            && ![...state.resets.values()].some(r => r.fieldId === f.id),
          ).map(f => f.fieldKind));
          return [[integer(active.size)]];
        }
        case 'ai-overview-active-confirmations': {
          const active = state.fieldConfirmations.filter(f =>
            f.candidateId === p0
            && ![...state.undos.values()].some(u => u.batchId === f.batchId)
            && ![...state.resets.values()].some(r => r.fieldId === f.id),
          );
          return [[integer(active.length)]];
        }
        case 'ai-overview-has-human-edit': {
          const has = state.fieldConfirmations.some(f =>
            f.candidateId === p0 && f.decisionKind === 'human_edited'
            && ![...state.undos.values()].some(u => u.batchId === f.batchId)
            && ![...state.resets.values()].some(r => r.fieldId === f.id),
          );
          return [[integer(has ? 1 : 0)]];
        }
        case 'paper-confirmation-unit-ordinary-lookup': {
          const found = [...state.units.values()].find(u => !u.reverted && u.paperId === p0 && u.unitKind === p1);
          return found ? [[text(found.id)]] : [];
        }
        case 'paper-confirmation-unit-template-lookup':
          return [];
        case 'paper-confirmation-unit-current-revision': {
          const unit = p0 !== null ? state.units.get(p0) : undefined;
          return unit && !unit.reverted ? [[integer(unit.revision)]] : [];
        }
        case 'paper-confirmation-unit-snapshot': {
          const unit = p0 !== null ? state.units.get(p0) : undefined;
          if (!unit || unit.reverted) return [];
          return [[nil(), text(unit.paperId), text(unit.unitKind), text(unit.title), text(unit.body), text(unit.provenanceKind), text(unit.epistemicRole), integer(unit.revision)]];
        }
        case 'paper-confirmation-unit-snapshot-evidence': {
          const unit = p0 !== null ? state.units.get(p0) : undefined;
          return (unit?.evidence ?? []).map(e => [text(e.anchorId), text(e.stance), text(e.rationale)]);
        }
        default:
          throw new Error(`Unexpected read statement: ${statementId}`);
      }
    },
    async write(statementId, params = []) {
      const str = (i: number) => (params[i]?.kind === 'text' ? params[i].value : '');
      const optStr = (i: number) => (params[i]?.kind === 'text' ? params[i].value : null);
      const num = (i: number) => (params[i]?.kind === 'integer' ? Number(params[i].value) : 0);
      switch (statementId) {
        case 'ai-candidates-evidence-inspection-insert':
          state.inspections.add(str(3));
          return 1n;
        case 'ai-overview-batch-insert':
          state.batches.set(str(0), {
            id: str(0), candidateId: str(1), candidateRevision: num(2), scopeKind: str(3),
            paperId: str(4), projectId: optStr(5), previousState: str(6), idempotencyKey: str(7),
            createdAt: '2026-12-10T00:01:00.000Z',
          });
          return 1n;
        case 'paper-confirmation-anchor-insert':
          state.anchors.set(str(0), {id: str(0), quote: str(6)});
          return 1n;
        case 'reading-unit-accepted-insert':
          state.units.set(str(0), {
            id: str(0), paperId: str(2), unitKind: str(3), title: str(4), body: str(5),
            provenanceKind: str(6), epistemicRole: str(7), revision: 1, reverted: false, evidence: [],
          });
          return 1n;
        case 'reading-unit-accepted-evidence':
        case 'paper-confirmation-unit-evidence-insert': {
          const u = state.units.get(str(1));
          u?.evidence.push({anchorId: str(2), stance: 'context', rationale: str(3)});
          return 1n;
        }
        case 'paper-confirmation-unit-evidence-delete': {
          const u = state.units.get(str(0));
          if (u) u.evidence = [];
          return 1n;
        }
        case 'paper-confirmation-unit-evidence-restore': {
          const u = state.units.get(str(1));
          u?.evidence.push({anchorId: str(2), stance: str(3), rationale: str(4)});
          return 1n;
        }
        case 'paper-confirmation-unit-update':
        case 'paper-confirmation-unit-restore': {
          const u = state.units.get(str(0));
          if (u) {
            u.title = str(4);
            u.body = str(5);
            u.provenanceKind = str(6);
            u.epistemicRole = str(7);
            u.revision = num(8);
          }
          return 1n;
        }
        case 'paper-confirmation-unit-revert': {
          const u = state.units.get(str(0));
          if (u) {
            u.revision = num(1);
            u.reverted = true;
          }
          return 1n;
        }
        case 'concepts-revision-insert':
        case 'paper-confirmation-unit-template-link':
          return 1n;
        case 'ai-overview-field-insert':
          state.fieldConfirmations.push({
            id: str(0), batchId: str(1), candidateId: str(2), candidateRevision: num(3),
            fieldKind: str(4), hash: str(5), decisionKind: str(6), unitId: str(7),
            appliedRevision: num(8), previousSnapshot: optStr(9), createdAt: '2026-12-10T00:01:00.000Z',
          });
          return 1n;
        case 'ai-overview-undo-insert':
          state.undos.set(str(0), {id: str(0), batchId: str(1), key: str(2), createdAt: '2026-12-10T00:02:00.000Z'});
          return 1n;
        case 'ai-overview-reset-insert':
          state.resets.set(str(0), {id: str(0), fieldId: str(1), key: str(2), createdAt: '2026-12-10T00:02:00.000Z'});
          return 1n;
        default:
          throw new Error(`Unexpected write statement: ${statementId}`);
      }
    },
    async callParticipant(participant, action, participantPayload) {
      state.participantCalls.push({participant, action, payload: participantPayload ?? null});
      const rec = participantPayload as Record<string, JsonValue>;
      if (participant === 'core.ai-artifacts' && action === 'reviseCandidate') {
        state.currentRevision += 1;
        state.reviewState = String(rec.reviewState ?? 'edited');
        state.revisions.push({
          id: `rev-${state.currentRevision}`,
          revision: state.currentRevision,
          payloadJson: JSON.stringify(rec.payload),
          payloadHash: 'd'.repeat(64),
          editorKind: 'human',
          sourceRunId: null,
          parentRevision: state.currentRevision - 1,
          changeReason: String(rec.changeReason ?? ''),
          createdAt: '2026-12-10T00:00:30.000Z',
        });
        return {candidateId: String(rec.candidateId ?? ''), currentRevision: state.currentRevision, reviewState: state.reviewState};
      }
      if (participant === 'core.ai-artifacts' && action === 'setReviewState') {
        state.reviewState = String(rec.reviewState);
        return {candidateId: String(rec.candidateId ?? ''), reviewState: state.reviewState, updatedAt: '2026-12-10T00:01:00.000Z'};
      }
      throw new Error(`Unexpected participant call: ${participant}.${action}`);
    },
  };
}

test('list, inspect, revise, confirm fields, reset field, and whole-batch undo work end-to-end', async () => {
  const handlers = createLiteratureAiCandidateHandlers();
  const state = createState();

  // 1. List candidates with paperId filter
  const listed = await handlers.list_runtime_ai_candidates!(createContext(state, {paperId: 'paper-1'})) as Array<Record<string, unknown>>;
  assert.equal(listed.length, 1);
  assert.equal(listed[0]?.id, 'cand-1');
  const empty = await handlers.list_runtime_ai_candidates!(createContext(state, {paperId: 'other-paper'})) as Array<unknown>;
  assert.equal(empty.length, 0);

  // 2. Record evidence inspection
  const inspected = await handlers.record_runtime_ai_evidence_inspection!(createContext(state, {
    candidateId: 'cand-1', candidateRevision: 1, evidenceItemId: 'ev-1',
  }));
  assert.equal(inspected, true);
  assert.ok(state.inspections.has('ev-1'));
  await assert.rejects(
    handlers.record_runtime_ai_evidence_inspection!(createContext(state, {
      candidateId: 'cand-1', candidateRevision: 99, evidenceItemId: 'ev-1',
    })),
    /不匹配/,
  );

  // 3. Revise candidate (happy path + stale revision rejection)
  const revised = await handlers.revise_runtime_ai_candidate!(createContext(state, {
    candidateId: 'cand-1',
    expectedRevision: 1,
    payload: sampleOverviewPayload('Human edited research question.'),
    changeReason: 'human_edit',
  })) as {currentRevision: number; reviewState: string};
  assert.equal(revised.currentRevision, 2);
  assert.equal(revised.reviewState, 'edited');
  await assert.rejects(
    handlers.revise_runtime_ai_candidate!(createContext(state, {
      candidateId: 'cand-1', expectedRevision: 1, payload: sampleOverviewPayload('Stale'), changeReason: 'stale',
    })),
    /已产生新版本/,
  );

  // 4. Confirm first field -> partially_accepted, creates reading unit & quoted anchor
  const confirmed1 = await handlers.confirm_runtime_ai_overview_fields!(createContext(state, {
    candidateId: 'cand-1',
    candidateRevision: 2,
    fieldKinds: ['research_question'],
    scopeKind: 'field',
    idempotencyKey: 'confirm-key-1',
  })) as {candidate: {reviewState: string; overviewFieldConfirmations: Array<{fieldKind: string; active: boolean}>}; batch: {id: string; active: boolean}};
  assert.equal(confirmed1.candidate.reviewState, 'partially_accepted');
  assert.equal(confirmed1.batch.active, true);
  assert.equal(state.units.size, 1);
  assert.equal(state.anchors.size, 2);

  // Idempotent replay returns same batch without creating duplicate unit
  const replayed = await handlers.confirm_runtime_ai_overview_fields!(createContext(state, {
    candidateId: 'cand-1', candidateRevision: 2, fieldKinds: ['research_question'], scopeKind: 'field', idempotencyKey: 'confirm-key-1',
  })) as {batch: {id: string}};
  assert.equal(replayed.batch.id, confirmed1.batch.id);
  assert.equal(state.units.size, 1);

  // Trying to edit an already confirmed field is rejected
  await assert.rejects(
    handlers.revise_runtime_ai_candidate!(createContext(state, {
      candidateId: 'cand-1',
      expectedRevision: 2,
      payload: sampleOverviewPayload('Illegal post-confirm edit.'),
      changeReason: 'illegal',
    })),
    /已确认，不能再修改/,
  );

  // 5. Confirm second (final) field -> accepted_after_edit (because research_question was human_edited)
  const confirmed2 = await handlers.confirm_runtime_ai_overview_fields!(createContext(state, {
    candidateId: 'cand-1',
    candidateRevision: 2,
    fieldKinds: ['approach'],
    scopeKind: 'field',
    idempotencyKey: 'confirm-key-2',
  })) as {candidate: {reviewState: string}; batch: {id: string}};
  assert.equal(confirmed2.candidate.reviewState, 'accepted_after_edit');

  // 6. Single-field review reset moves candidate back to partially_accepted (stored: edited)
  const resetRes = await handlers.undo_runtime_ai_overview_confirmation!(createContext(state, {
    batchId: confirmed2.batch.id,
    fieldKind: 'approach',
    idempotencyKey: 'reset-key-1',
  })) as {candidate: {reviewState: string}; batch: {active: boolean}};
  assert.equal(resetRes.batch.active, false);
  assert.equal(resetRes.candidate.reviewState, 'partially_accepted');

  // 7. Whole-batch undo reverts first batch's reading unit & restores stored state ('edited')
  const undone = await handlers.undo_runtime_ai_overview_confirmation!(createContext(state, {
    batchId: confirmed1.batch.id,
    idempotencyKey: 'undo-key-1',
  })) as {candidate: {reviewState: string}; batch: {active: boolean}};
  assert.equal(undone.batch.active, false);
  assert.equal(undone.candidate.reviewState, 'edited');
  const firstUnit = [...state.units.values()][0]!;
  assert.equal(firstUnit.reverted, true);
});
