import assert from 'node:assert/strict';
import test from 'node:test';
import type {DataValue, JsonValue, OperationContext} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {createLiteratureRetrievalHandlers} from './plugin-backend-retrieval.mts';

const text = (value: string): DataValue => ({kind: 'text', value});
const int = (value: bigint): DataValue => ({kind: 'integer', value});

test('preview_runtime_concept_retrieval runs lexical + semantic search and persists trace rows', async () => {
  const handlers = createLiteratureRetrievalHandlers();
  const writes: string[] = [];
  const context: OperationContext = {
    operation: 'preview_runtime_concept_retrieval',
    access: 'write',
    payload: {draft: {clientRequestId: 'req-1', scopeId: null, query: 'bayesian inference'}},
    async read(statement) {
      if (statement === 'retrieval-lexical-search') return [[text('concept-1')]];
      if (statement === 'retrieval-concept-identity') return [[int(2n), text('Bayesian Inference'), text('Bayesian inference')]];
      if (statement === 'retrieval-graph') return [];
      if (statement === 'retrieval-definition-sources') {
        return [[
          text('anchor-1'), text('concept-1'), text('Bayesian Inference'), text('paper-1'), text('Paper One'),
          text('def-1'), int(1n), int(3n), text('p. 4'), text('Exact quote'), text('Definition statement'), text(''),
        ]];
      }
      if (statement === 'retrieval-usage-sources') return [];
      if (statement === 'retrieval-trace-expiry') return [[text('2026-12-10T05:00:00.000Z')]];
      return [];
    },
    async write(statement) {
      writes.push(statement);
      return 1n;
    },
    async notifyDelete() { return 0n; },
    async callParticipant(participant, action) {
      if (participant === 'core.semantic-search' && action === 'search') {
        return {
          available: true,
          target: {embeddingSpaceId: 'space-1', indexGenerationId: 'gen-1', relativeDatabasePath: 'idx', dimension: 4, modelId: 'm1'},
          hits: [{subjectId: 'concept-1', subjectRevision: 2, distanceBits: 0x3e800000, valid: true}],
        };
      }
      return null;
    },
  };

  const result = await handlers.preview_runtime_concept_retrieval!(context) as Record<string, JsonValue>;
  assert.equal(typeof result.traceId, 'string');
  assert.equal(result.semanticStatus, 'used');
  assert.deepEqual(result.items, [{id: 'concept-1', label: 'Bayesian Inference'}]);
  assert.equal(result.selectedSourceCount, 1);
  assert.equal(result.externalSourceCount, 1);
  assert.equal(result.expiresAt, '2026-12-10T05:00:00.000Z');
  assert.deepEqual(writes, [
    'retrieval-trace-insert',
    'retrieval-trace-seed-insert',
    'retrieval-trace-source-insert',
  ]);
});
