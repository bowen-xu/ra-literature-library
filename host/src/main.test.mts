import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {test, type TestContext} from 'node:test';
import os from 'node:os';
import path from 'node:path';
import {CatalogInputSerde, type CatalogInput} from '@research-assistant/workbench-backend-sdk/catalog';
import {CatalogOutputSerde, type CatalogOutput} from '@research-assistant/workbench-backend-sdk/catalog';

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

const DEADLINE = {timeout: 20_000};

test('standalone host serves sequential retained catalog operations and shuts down cleanly', DEADLINE, async t => {
  const host = await startHost(t);
  const selected = await host.catalog({kind: 'selectUnreviewedFields', input: {resourceId: 'res-1', resourceRevision: 1n, pendingFieldIds: ['a', 'b'], protectedFieldIds: ['b'], reviewedFieldIds: []}});
  assert.equal(selected.kind, 'unreviewedFields');
  if (selected.kind === 'unreviewedFields') assert.deepEqual(selected.selection.selectedFieldIds, ['a']);
  const validated = await host.catalog({kind: 'validateStructured', input: {target: 'overview', candidateJson: JSON.stringify({kind: 'unknown'}), evidence: []}});
  assert.equal(validated.kind, 'structuredValidation');
  host.send({kind: 'shutdown'}); assert.equal((await host.reply()).body.kind, 'shutdownComplete'); assert.equal(await host.exited, 0);
});

test('standalone host terminates after a failed request instead of holding it open', DEADLINE, async t => {
  // A host that keeps stdin open without answering costs Core the full 60s
  // request deadline while it owns the only literature instance.
  const host = await startHost(t);
  await host.stage('selectUnreviewedFields', new TextEncoder().encode('{"kind":"selectUnreviewedFields","input":{}}'));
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
