import assert from 'node:assert/strict';
import test from 'node:test';
import {ContextMetadataInputV1Serde} from './sdk-contracts/context-metadata.mts';
import {encodePayload} from './sdk-contracts/paper-context-wire.mts';
import {dispatchCatalog} from './catalog-dispatch.mts';

test('catalog dispatcher routes retained operations and rejects unknown ones explicitly', () => {
  assert.throws(() => dispatchCatalog({operation: 'unknown', input: {}}), /literature_catalog_operation_invalid/);
  const context = dispatchCatalog({operation: 'projectContextMetadata', input: {cborBase64: encodePayload({paperId: 'paper', base: null, creators: [], identifiers: []}, ContextMetadataInputV1Serde)}});
  assert.equal(context.operation, 'projectContextMetadata'); assert.deepEqual((context.result as any).decision, {status: 'projected', bodyJson: '{"creators":[],"identifiers":[]}'});
  const tpl = dispatchCatalog({operation: 'validateEditableTemplate', input: {candidateJson: '{}'}});
  assert.equal(tpl.operation, 'validateEditableTemplate');
});
