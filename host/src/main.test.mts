import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {test, type TestContext} from 'node:test';
import os from 'node:os';
import path from 'node:path';
import {CatalogInputSerde, type CatalogInput} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/catalog/input.js';
import {CatalogOutputSerde, type CatalogOutput} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/catalog/output.js';
import type {BootstrapSourceV1} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/nal-bootstrap/source.js';

const base = {protocolVersion: 2, pluginId: 'literature_library', packageKey: 'a'.repeat(64), instanceId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'};
interface Frame {readonly requestId: string; readonly body: {readonly kind: string; readonly payload?: {readonly relativeHandle: string; readonly byteSize: number; readonly sha256: string}}}

/** The actual standalone host. Its stdin stays open for the whole test, as Core
 * keeps it open while a request is in flight. */
async function startHost(t: TestContext) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'literature-host-process-'));
  const child = spawn(process.execPath, ['--experimental-strip-types', path.join(import.meta.dirname, 'main.mts')], {cwd: root, stdio: ['pipe', 'pipe', 'pipe']});
  const exited = new Promise<number | null>(resolve => {child.once('exit', code => {resolve(code);});});
  t.after(async () => {if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await exited; await rm(root, {recursive: true, force: true});});
  let output = '', stderr = ''; const frames: Frame[] = []; let notify: () => void = () => undefined;
  child.stdout.on('data', (chunk: Buffer) => {
    output += chunk.toString('utf8');
    for (let end = output.indexOf('\n'); end >= 0; end = output.indexOf('\n')) {frames.push(JSON.parse(output.slice(0, end)) as Frame); output = output.slice(end + 1);}
    notify();
  });
  child.stderr.on('data', (chunk: Buffer) => {stderr += chunk.toString('utf8');});
  let sequence = 0;
  const send = (body: unknown, requestId = `bbbbbbbb-bbbb-4bbb-8bbb-${String(++sequence).padStart(12, '0')}`) => {child.stdin.write(JSON.stringify({...base, requestId, body}) + '\n'); return requestId;};
  const settled = async (): Promise<Frame | {readonly exitCode: number | null}> => {
    const frame = new Promise<Frame>(resolve => {notify = () => {const next = frames.shift(); if (next !== undefined) resolve(next);}; notify();});
    return Promise.race([frame, exited.then(exitCode => ({exitCode}))]);
  };
  const reply = async (): Promise<Frame> => {const result = await settled(); if ('exitCode' in result) assert.fail(`host exited ${result.exitCode}: ${stderr}`); return result;};
  const stage = async (operation: string, bytes: Uint8Array): Promise<string> => {
    const requestId = `cccccccc-cccc-4ccc-8ccc-${String(++sequence).padStart(12, '0')}`, relativeHandle = `catalog-input-${requestId}.json`;
    await writeFile(path.join(root, relativeHandle), bytes);
    return send({kind: 'catalog', operation, snapshot: {relativeHandle, byteSize: bytes.byteLength, sha256: createHash('sha256').update(bytes).digest('hex'),
      packageKey: base.packageKey, instanceId: base.instanceId, requestId}}, requestId);
  };
  const catalog = async (input: CatalogInput): Promise<CatalogOutput> => {
    await stage(input.kind, CatalogInputSerde.encode(input)); const response = await reply(); assert.equal(response.body.kind, 'catalogResult');
    const payload = response.body.payload; assert.ok(payload); return CatalogOutputSerde.decode(await readFile(path.join(root, payload.relativeHandle)));
  };
  send({kind: 'initialize'}); assert.equal((await reply()).body.kind, 'initialized');
  return {send, stage, reply, settled, catalog, exited, stderr: () => stderr};
}

const available = <T,>(value: T) => ({state: 'available', value} as const), skipped = {state: 'skipped'} as const;
/** Exactly what Core captures from a database that has not run the NAL bootstrap. */
const freshSource: BootstrapSourceV1 = {legacyImported: available(false), collections: available([]), relationTypes: skipped, relatedFieldUsed: skipped,
  relations: skipped, memberships: skipped, assignments: skipped, repairVersion: available(0n), repairRecords: available([]), cleanupExists: available(false),
  rawState: available({revision: 1n, concepts: [], statements: [], annotations: [], relationConceptIds: []}), occupiedNameKeys: skipped, configuredEmbedding: skipped};
const BOOTSTRAP_DEADLINE = {timeout: 20_000};

test('standalone host answers both NAL bootstrap stages from Core wire payloads', BOOTSTRAP_DEADLINE, async t => {
  const host = await startHost(t);
  const prepared = await host.catalog({kind: 'prepareNalBootstrapProbes', source: freshSource}); assert.equal(prepared.kind, 'nalBootstrapProbes');
  if (prepared.kind !== 'nalBootstrapProbes') return;
  assert.deepEqual(prepared.outcome.terminal, null); assert.equal(prepared.outcome.statementCount, 0n);
  const planned = await host.catalog({kind: 'prepareNalBootstrap', input: {source: freshSource, probes: prepared.outcome,
    facts: {terms: [], generation: skipped, nextGeneration: skipped, concepts: []}, identities: {generationId: 'generation', statementIds: [], concepts: []}}});
  assert.equal(planned.kind, 'nalBootstrapPlan'); if (planned.kind !== 'nalBootstrapPlan') return;
  assert.equal(planned.outcome.terminal, null); assert.equal(planned.outcome.finalProjection.kind, 'prepared');
  // The same instance keeps serving the next request.
  assert.equal((await host.catalog({kind: 'plan', request: {kind: 'list', query: ''}})).kind, 'plan');
  host.send({kind: 'shutdown'}); assert.equal((await host.reply()).body.kind, 'shutdownComplete'); assert.equal(await host.exited, 0);
});

test('standalone host plans a legacy collection import and a mutation from Core wire payloads', BOOTSTRAP_DEADLINE, async t => {
  const host = await startHost(t);
  const source: BootstrapSourceV1 = {...freshSource, collections: available([{id: 'collection', name: 'Collection', description: 'Synthetic', conceptId: null}]),
    relationTypes: available([{id: 'cites', name: 'cites', inverseName: 'cited by', directed: true}]), relations: available([]),
    memberships: available([{itemId: 'paper', collectionId: 'collection'}]), assignments: available([]), occupiedNameKeys: available([]),
    configuredEmbedding: available({region: 'cn', modelId: 'embedding'})};
  const prepared = await host.catalog({kind: 'prepareNalBootstrapProbes', source}); if (prepared.kind !== 'nalBootstrapProbes') return assert.fail(prepared.kind);
  const probes = prepared.outcome; assert.equal(probes.terminal, null); assert.equal(probes.statementCount, 1n); assert.equal(probes.concepts.length, 4);
  const bootstrap = {source, probes, identities: {generationId: 'generation', statementIds: ['statement'], concepts: probes.concepts.map((intent, index) => ({key: intent.key, termId: `term-${index}`,
    termRevisionId: `term-revision-${index}`, conceptId: `concept-${index}`, conceptRevisionId: `concept-revision-${index}`, representationId: `representation-${index}`, recordId: `record-${index}`, jobId: `job-${index}`}))},
  facts: {terms: probes.termKeys.map(key => ({key, result: available(null), failurePhase: null})), generation: available(null), nextGeneration: available(1n),
    concepts: probes.concepts.map(intent => ({key: intent.key, representation: available(null), queueJob: available(null)}))}};
  const planned = await host.catalog({kind: 'prepareNalBootstrap', input: bootstrap}); if (planned.kind !== 'nalBootstrapPlan') return assert.fail(planned.kind);
  assert.equal(planned.outcome.terminal, null); assert.equal(planned.outcome.concepts.length, 4);
  assert.equal(planned.outcome.import.kind, 'prepared'); if (planned.outcome.import.kind === 'prepared') assert.equal(planned.outcome.import.membershipStatements.length, 1);
  const mutated = await host.catalog({kind: 'prepareNalMutation', input: {bootstrap, mutationJson: JSON.stringify({kind: 'delete_statement', id: 'statement'})}});
  if (mutated.kind !== 'nalMutationPreparation') return assert.fail(mutated.kind);
  assert.equal(mutated.outcome.bootstrap.terminal, null); assert.equal(mutated.outcome.decision.kind, 'prepared');
});

test('standalone host prepares an annotation over the Core bootstrap input', BOOTSTRAP_DEADLINE, async t => {
  const host = await startHost(t);
  const concept = {id: 'concept', label: 'Concept', explanation: '', revision: 1n, conceptKind: 'ordinary'};
  const existing = {id: 'existing', targetKind: 'concept', targetId: 'annotated', notePageId: 'page'};
  const source: BootstrapSourceV1 = {...freshSource, legacyImported: available(true), collections: skipped, repairVersion: available(1n), repairRecords: skipped,
    rawState: available({revision: 1n, concepts: [concept], statements: [], annotations: [existing], relationConceptIds: []})};
  const prepared = await host.catalog({kind: 'prepareNalBootstrapProbes', source}); if (prepared.kind !== 'nalBootstrapProbes') return assert.fail(prepared.kind);
  const bootstrap = {source, probes: prepared.outcome, facts: {terms: [], generation: skipped, nextGeneration: skipped, concepts: []},
    identities: {generationId: 'generation', statementIds: [], concepts: []}};
  const prepare = async (targetId: string) => {
    const output = await host.catalog({kind: 'prepareNalAnnotation', input: {bootstrap, request: {targetKind: 'concept', targetId, title: ' Title '}, identities: {pageId: 'new-page', annotationId: 'new'}}});
    if (output.kind !== 'nalAnnotationPreparation') return assert.fail(output.kind); assert.equal(output.outcome.bootstrap.terminal, null); return output.outcome.decision;
  };
  assert.deepEqual(await prepare('annotated'), {kind: 'existing', annotation: existing});
  assert.deepEqual(await prepare('missing'), {kind: 'targetMissing'});
  const annotation = {id: 'new', targetKind: 'concept', targetId: 'concept', notePageId: 'new-page'};
  assert.deepEqual(await prepare('concept'), {kind: 'create', annotation, rawTitle: ' Title ', link: {kind: 'readActive', annotations: [existing], target: {kind: 'concept', id: 'concept'}}});
});

test('standalone host terminates after a failed request instead of holding it open', BOOTSTRAP_DEADLINE, async t => {
  // A host that keeps stdin open without answering costs Core the full 60s
  // request deadline while it owns the only literature instance.
  const host = await startHost(t);
  await host.stage('prepareNalBootstrapProbes', new TextEncoder().encode('{"kind":"prepareNalBootstrapProbes","source":{}}'));
  assert.deepEqual(await host.settled(), {exitCode: 2}); assert.notEqual(host.stderr(), '');
});

test('standalone Node host initializes and shuts down through the framed protocol', async t => {
  const child = spawn(process.execPath, ['--experimental-strip-types', path.join(process.cwd(), 'host/src/main.mts')], {stdio: ['pipe', 'pipe', 'pipe']});
  t.after(() => {if (child.exitCode === null) child.kill('SIGTERM');});
  let buffer = '';
  const next = (): Promise<{readonly body: {readonly kind: string}}> => new Promise((resolve, reject) => {
    const onData = (chunk: Buffer) => {
      buffer += chunk.toString('utf8'); const index = buffer.indexOf('\n');
      if (index < 0) return;
      const line = buffer.slice(0, index); buffer = buffer.slice(index + 1); child.stdout.off('data', onData);
      try {resolve(JSON.parse(line) as {readonly body: {readonly kind: string}});} catch (cause) {reject(cause);}
    };
    child.stdout.on('data', onData); child.once('error', reject);
  });
  const base = {protocolVersion: 2, pluginId: 'literature_library', packageKey: 'a'.repeat(64), instanceId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'};
  child.stdin.write(JSON.stringify({...base, requestId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', body: {kind: 'initialize'}}) + '\n');
  assert.equal((await next()).body.kind, 'initialized');
  child.stdin.write(JSON.stringify({...base, requestId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', body: {kind: 'shutdown'}}) + '\n');
  assert.equal((await next()).body.kind, 'shutdownComplete');
  await new Promise<void>((resolve, reject) => {child.once('exit', code => code === 0 ? resolve() : reject(new Error(`host exit ${code}`)));});
});
