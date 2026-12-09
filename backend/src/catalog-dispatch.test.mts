import assert from 'node:assert/strict';
import test from 'node:test';
import {IndexDecisionV1Serde, IndexInputV1Serde} from '@research-assistant/workbench-backend-sdk/semantic-index/rules';
import {ContextMetadataInputV1Serde} from '@research-assistant/workbench-backend-sdk/context-metadata';
import {decodePayload, encodePayload} from '@research-assistant/workbench-backend-sdk/paper-context-wire';
import {dispatchCatalog} from './catalog-dispatch.mts';

test('catalog dispatcher routes retained operations and rejects unknown ones explicitly', () => {
  assert.throws(() => dispatchCatalog({operation: 'unknown', input: {}}), /literature_catalog_operation_invalid/);
  const context = dispatchCatalog({operation: 'projectContextMetadata', input: {cborBase64: encodePayload({paperId: 'paper', base: null, creators: [], identifiers: []}, ContextMetadataInputV1Serde)}});
  assert.equal(context.operation, 'projectContextMetadata'); assert.deepEqual((context.result as any).decision, {status: 'projected', bodyJson: '{"creators":[],"identifiers":[]}'});
  const semantic = dispatchCatalog({operation: 'prepareSemanticIndex', input: {stage: 'activate', status: 'building', pending: 0n}});
  assert.equal(semantic.operation, 'prepareSemanticIndex'); assert.deepEqual(semantic.result, {kind: 'flag', value: true});
  const selected = dispatchCatalog({operation: 'selectUnreviewedFields', input: {resourceId: 'r', resourceRevision: 1, pendingFieldIds: ['a', 'b', 'a'], protectedFieldIds: ['b'], reviewedFieldIds: []}});
  assert.deepEqual((selected.result as any).selectedFieldIds, ['a', 'a']);
});

test('catalog dispatcher preserves the semantic-index CBOR wire envelope', () => {
  const cborBase64 = encodePayload({stage: 'status' as const, spaces: []}, IndexInputV1Serde);
  const result = dispatchCatalog({operation: 'prepareSemanticIndex', input: {cborBase64}});
  const outcome = result.result as {input: {cborBase64: string}; decisionCborBase64: string};
  assert.equal(outcome.input.cborBase64, cborBase64);
  assert.deepEqual(decodePayload(outcome.decisionCborBase64, IndexDecisionV1Serde), {kind: 'flag', value: false});
});
