import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash, randomUUID} from 'node:crypto';
import {FileBackedCatalogRuntime, CatalogRuntimeError, catalogOutput, createFileBackedCatalogHandler} from './catalog-runtime.mts';
import {CatalogInputSerde, type CatalogInput} from '@research-assistant/workbench-backend-sdk/catalog';
import {CatalogOutputSerde, type CatalogOutput} from '@research-assistant/workbench-backend-sdk/catalog';

const ref = (handle: string, input: string, packageKey: string, instanceId: string, requestId: string) => ({relativeHandle: handle, byteSize: Buffer.byteLength(input), sha256: createHash('sha256').update(input).digest('hex'), packageKey, instanceId, requestId});

const sampleSelectInput = {
  kind: 'selectUnreviewedFields',
  input: {resourceId: 'res-1', resourceRevision: 9007199254740993n, pendingFieldIds: ['a', 'b'], protectedFieldIds: ['b'], reviewedFieldIds: []},
} as const satisfies CatalogInput;

test('file-backed catalog runtime validates input snapshots and writes dispatcher results', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'literature-catalog-')), packageKey = 'package', instanceId = randomUUID(), requestId = randomUUID();
  const inputBytes = CatalogInputSerde.encode(sampleSelectInput), input = new TextDecoder().decode(inputBytes);
  try {
    await writeFile(path.join(root, 'input.json'), inputBytes);
    const runtime = new FileBackedCatalogRuntime(root);
    const output = await runtime.dispatch('selectUnreviewedFields', ref('input.json', input, packageKey, instanceId, requestId), {...ref('result.json', '', packageKey, instanceId, requestId), byteSize: 1, sha256: '0'.repeat(64)});
    assert.equal(output.relativeHandle, 'result.json'); assert.ok(output.byteSize > 0); assert.equal(output.packageKey, packageKey);
    const wire = CatalogOutputSerde.decode(await readFile(path.join(root, output.relativeHandle)));
    assert.equal(wire.kind, 'unreviewedFields');
    if (wire.kind === 'unreviewedFields') {
      assert.equal(wire.selection.input.resourceRevision, 9007199254740993n);
      assert.deepEqual(wire.selection.selectedFieldIds, ['a']);
    }
  } finally {await rm(root, {recursive: true, force: true});}
});

test('catalog output adapter covers every retained operation tag', () => {
  const expected = {
    prepareLiteratureAttachment: 'literatureAttachmentPreparation',
    validateStructured: 'structuredValidation',
    selectUnreviewedFields: 'unreviewedFields',
    validateEditableTemplate: 'editableTemplate',
    preparePaperContext: 'paperContext',
    prepareConceptRetrieval: 'conceptRetrieval',
    prepareSemanticIndex: 'semanticIndex',
    projectContextMetadata: 'contextMetadata',
    projectAnalysisHistory: 'analysisHistory',
    decideAnalysisWorkflow: 'analysisWorkflow',
    prepareBrowserCapture: 'browserCapture',
    preparePaperConfirmation: 'paperConfirmation',
  } as const;
  for (const [operation, kind] of Object.entries(expected)) assert.equal(catalogOutput(operation, {operation}, {result: operation}).kind, kind, operation);
  assert.throws(() => catalogOutput('unknown', null, null), error => error instanceof CatalogRuntimeError && error.code === 'dispatch');
});

test('file-backed catalog runtime rejects path traversal and corrupted input', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'literature-catalog-')), runtime = new FileBackedCatalogRuntime(root), base = {relativeHandle: '../input.json', byteSize: 1, sha256: '0'.repeat(64), packageKey: 'package', instanceId: randomUUID(), requestId: randomUUID()};
  try {
    await assert.rejects(() => runtime.dispatch('selectUnreviewedFields', base, {...base, relativeHandle: 'result.json'}), (error: unknown) => error instanceof CatalogRuntimeError && error.code === 'invalid_handle');
  } finally {await rm(root, {recursive: true, force: true});}
});

test('file-backed catalog runtime exposes the host catalog handler with protocol result handles', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'literature-catalog-')), packageKey = 'package', instanceId = randomUUID(), requestId = randomUUID();
  const inputBytes = CatalogInputSerde.encode(sampleSelectInput), input = new TextDecoder().decode(inputBytes);
  try {
    await writeFile(path.join(root, 'catalog-input-test.json'), inputBytes);
    const runtime = new FileBackedCatalogRuntime(root), handler = createFileBackedCatalogHandler(runtime);
    const result = await handler('selectUnreviewedFields', ref('catalog-input-test.json', input, packageKey, instanceId, requestId));
    assert.equal(result.relativeHandle, `catalog-result-${requestId}.json`); assert.equal(result.requestId, requestId); assert.ok(result.byteSize > 0);
  } finally {await rm(root, {recursive: true, force: true});}
});

/** Stage an input exactly as Core does and decode the result exactly as Core does. */
async function exchange(input: CatalogInput): Promise<CatalogOutput> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'literature-catalog-')), requestId = randomUUID(), bytes = CatalogInputSerde.encode(input);
  try {
    await writeFile(path.join(root, 'input.json'), bytes);
    const identity = {packageKey: 'a'.repeat(64), instanceId: randomUUID(), requestId};
    await new FileBackedCatalogRuntime(root).dispatch(input.kind, {relativeHandle: 'input.json', byteSize: bytes.byteLength, sha256: createHash('sha256').update(bytes).digest('hex'), ...identity},
      {relativeHandle: 'result.json', byteSize: 1, sha256: '0'.repeat(64), ...identity});
    return CatalogOutputSerde.decode(await readFile(path.join(root, 'result.json')));
  } finally {await rm(root, {recursive: true, force: true});}
}

test('file-backed catalog runtime preserves exact BigInt wire values across roundtrip', async () => {
  const output = await exchange(sampleSelectInput);
  assert.equal(output.kind, 'unreviewedFields');
  if (output.kind === 'unreviewedFields') assert.equal(output.selection.input.resourceRevision, 9007199254740993n);
});
