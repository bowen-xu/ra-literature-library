import assert from 'node:assert/strict';
import test from 'node:test';
import {ContextMetadataInputV1Serde} from '@research-assistant/workbench-backend-sdk/context-metadata';
import {encodePayload} from '@research-assistant/workbench-backend-sdk/paper-context-wire';
import {dispatchCatalog} from './catalog-dispatch.mts';

test('catalog dispatcher routes retained operations and rejects unknown ones explicitly', () => {
  assert.throws(() => dispatchCatalog({operation: 'unknown', input: {}}), /literature_catalog_operation_invalid/);
  const context = dispatchCatalog({operation: 'projectContextMetadata', input: {cborBase64: encodePayload({paperId: 'paper', base: null, creators: [], identifiers: []}, ContextMetadataInputV1Serde)}});
  assert.equal(context.operation, 'projectContextMetadata'); assert.deepEqual((context.result as any).decision, {status: 'projected', bodyJson: '{"creators":[],"identifiers":[]}'});
  const selected = dispatchCatalog({operation: 'selectUnreviewedFields', input: {resourceId: 'r', resourceRevision: 1, pendingFieldIds: ['a', 'b', 'a'], protectedFieldIds: ['b'], reviewedFieldIds: []}});
  assert.deepEqual((selected.result as any).selectedFieldIds, ['a', 'a']);
});
