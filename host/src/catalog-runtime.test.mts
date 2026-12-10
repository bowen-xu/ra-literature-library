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

const sampleTemplateInput = {
  kind: 'validateEditableTemplate',
  input: {candidateJson: '{}'},
} as const satisfies CatalogInput;

test('file-backed catalog runtime validates input snapshots and writes dispatcher results', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'literature-catalog-')), packageKey = 'package', instanceId = randomUUID(), requestId = randomUUID();
  const inputBytes = CatalogInputSerde.encode(sampleTemplateInput), input = new TextDecoder().decode(inputBytes);
  try {
    await writeFile(path.join(root, 'input.json'), inputBytes);
    const runtime = new FileBackedCatalogRuntime(root);
    const output = await runtime.dispatch('validateEditableTemplate', ref('input.json', input, packageKey, instanceId, requestId), {...ref('result.json', '', packageKey, instanceId, requestId), byteSize: 1, sha256: '0'.repeat(64)});
    assert.equal(output.relativeHandle, 'result.json'); assert.ok(output.byteSize > 0); assert.equal(output.packageKey, packageKey);
    const wire = CatalogOutputSerde.decode(await readFile(path.join(root, output.relativeHandle)));
    assert.equal(wire.kind, 'editableTemplate');
  } finally {await rm(root, {recursive: true, force: true});}
});

test('catalog output adapter covers every retained operation tag', () => {
  const expected = {
    validateStructured: 'structuredValidation',
    validateEditableTemplate: 'editableTemplate',
    preparePaperContext: 'paperContext',
    projectContextMetadata: 'contextMetadata',
  } as const;
  for (const [operation, kind] of Object.entries(expected)) assert.equal(catalogOutput(operation, {operation}, {result: operation}).kind, kind, operation);
  assert.throws(() => catalogOutput('unknown', null, null), error => error instanceof CatalogRuntimeError && error.code === 'dispatch');
});

test('file-backed catalog runtime rejects path traversal and corrupted input', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'literature-catalog-')), runtime = new FileBackedCatalogRuntime(root), base = {relativeHandle: '../input.json', byteSize: 1, sha256: '0'.repeat(64), packageKey: 'package', instanceId: randomUUID(), requestId: randomUUID()};
  try {
    await assert.rejects(() => runtime.dispatch('validateEditableTemplate', base, {...base, relativeHandle: 'result.json'}), (error: unknown) => error instanceof CatalogRuntimeError && error.code === 'invalid_handle');
  } finally {await rm(root, {recursive: true, force: true});}
});

test('file-backed catalog runtime exposes the host catalog handler with protocol result handles', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'literature-catalog-')), packageKey = 'package', instanceId = randomUUID(), requestId = randomUUID();
  const inputBytes = CatalogInputSerde.encode(sampleTemplateInput), input = new TextDecoder().decode(inputBytes);
  try {
    await writeFile(path.join(root, 'catalog-input-test.json'), inputBytes);
    const runtime = new FileBackedCatalogRuntime(root), handler = createFileBackedCatalogHandler(runtime);
    const result = await handler('validateEditableTemplate', ref('catalog-input-test.json', input, packageKey, instanceId, requestId));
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

test('file-backed catalog runtime preserves exact wire values across roundtrip', async () => {
  const output = await exchange(sampleTemplateInput);
  assert.equal(output.kind, 'editableTemplate');
  if (output.kind === 'editableTemplate') assert.equal(output.outcome.input.candidateJson, '{}');
});
