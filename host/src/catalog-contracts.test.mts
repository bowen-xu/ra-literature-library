import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash, randomUUID} from 'node:crypto';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {FileBackedCatalogRuntime} from './catalog-runtime.mts';
import {CatalogInputSerde, type CatalogInput} from '@research-assistant/workbench-backend-sdk/catalog';
import {CatalogOutputSerde, type CatalogOutput} from '@research-assistant/workbench-backend-sdk/catalog';
import {ContextMetadataInputV1Serde, type ContextMetadataInputV1} from '@research-assistant/workbench-backend-sdk/context-metadata';
import {decodePayload, encodePayload} from '@research-assistant/workbench-backend-sdk/paper-context-wire';

/** One Core catalog request: inputs and results cross only the SDK codecs. */
async function exchange<K extends CatalogOutput['kind']>(input: CatalogInput, kind: K): Promise<Extract<CatalogOutput, {readonly kind: K}>> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'literature-contract-')), bytes = CatalogInputSerde.encode(input);
  const identity = {packageKey: 'a'.repeat(64), instanceId: randomUUID(), requestId: randomUUID()};
  try {
    await writeFile(path.join(root, 'input.json'), bytes);
    await new FileBackedCatalogRuntime(root).dispatch(input.kind, {relativeHandle: 'input.json', byteSize: bytes.byteLength, sha256: createHash('sha256').update(bytes).digest('hex'), ...identity},
      {relativeHandle: 'result.json', byteSize: 1, sha256: '0'.repeat(64), ...identity});
    const output = CatalogOutputSerde.decode(await readFile(path.join(root, 'result.json'))); assert.equal(output.kind, kind);
    return output as Extract<CatalogOutput, {readonly kind: K}>;
  } finally {await rm(root, {recursive: true, force: true});}
}

test('context metadata projection binds its CBOR request and emits the original sorted body', async () => {
  const project = async (base: ContextMetadataInputV1['base']) => {
    const cborBase64 = encodePayload({paperId: 'paper', base, creators: [['  机构', 'author']], identifiers: [['doi', 'x'], ['doi', 'x']]}, ContextMetadataInputV1Serde);
    const {outcome} = await exchange({kind: 'projectContextMetadata', input: {cborBase64}}, 'contextMetadata'); assert.equal(outcome.input.cborBase64, cborBase64); return outcome.decision;
  };
  const tail = '"creators":[["  机构","author"]],"identifiers":[["doi","x"],["doi","x"]]';
  assert.deepEqual(await project({title: '题录', year: 9007199254740993n, a: {z: 1n, b: 0.5}}), {status: 'projected', bodyJson: `{"a":{"b":0.5,"z":1},${tail},"title":"题录","year":9007199254740993}`});
  assert.deepEqual(await project(null), {status: 'projected', bodyJson: `{${tail}}`});
  assert.deepEqual(await project([]), {status: 'rejected', reason: 'invalidBase'});
});

test('structured validation returns declared rejections and checks portrait quotes', async () => {
  const validate = async (target: 'portrait' | 'overview', value: unknown, evidence = [{citationKey: 'E1', quoteExact: 'first does not match'}, {citationKey: 'E1', quoteExact: 'prefix 原文🙂 suffix'}]) =>
    (await exchange({kind: 'validateStructured', input: {target, candidateJson: JSON.stringify(value), evidence}}, 'structuredValidation')).outcome;
  const portrait = (quote: string) => ({kind: 'paper_portrait_v1', schemaVersion: 1, coverage: 'Selected excerpts only.', claims: ['genre', 'mode', 'paradigm'].map((dimension, index) => ({id: `claim_${index}`, dimension, label: 'Classification', description: 'Grounded description', certainty: 'supported', evidence: [{evidenceItemId: 'E1', quote}]})),
    template: [{id: 'question', title: 'Question', question: 'Which question?', claimIds: ['claim_0']}]});
  const accepted = await validate('portrait', portrait('原文🙂')); assert.equal(accepted.status, 'validated', JSON.stringify(accepted));
  const mismatch = await validate('overview', portrait('原文🙂')); if (mismatch.status !== 'rejected') return assert.fail();
  assert.deepEqual(mismatch.error, {kind: 'validation', detail: {path: '$.kind', message: '内容类型与目标资源不匹配'}});
  const quote = await validate('portrait', portrait('altered')); if (quote.status !== 'rejected' || quote.error.kind !== 'validation') return assert.fail(JSON.stringify(quote));
  assert.equal(quote.error.detail.path, '$.claims[0].evidence[0].quote');
  const unknown = await validate('overview', {kind: 'unknown'}); if (unknown.status !== 'rejected') return assert.fail(); assert.equal(unknown.error.kind, 'invalidInput');
});
