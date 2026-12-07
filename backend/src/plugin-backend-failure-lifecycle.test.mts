import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {encodeFrame} from '@research-assistant/workbench-backend-sdk/plugin-backend';

const childFile = fileURLToPath(new URL('../test-fixtures/exact-failure-child.mts', import.meta.url));
for (const placement of ['result', 'details']) for (const value of ['infinity', 'nan', 'bigint']) {
  test(`ordinary ${placement} ${value} terminates the backend as v1 did`, async () => {
    const child = spawn(process.execPath, [...process.execArgv.filter(arg => arg !== '--test'), childFile, placement, value], {stdio: ['pipe', 'pipe', 'pipe']});
    let output = '', diagnostic = '';
    child.stdout.setEncoding('utf8').on('data', part => {output += part;});
    child.stderr.setEncoding('utf8').on('data', part => {diagnostic += part;});
    child.stdin.on('error', () => {});
    child.stdin.end(Buffer.concat([
      encodeFrame({type: 'hello', protocolVersion: 2, pluginId: 'literature_library', packageKey: 'test'}, 2),
      encodeFrame({type: 'operation', id: 'bad', operation: 'fail', access: 'read', payload: {}}, 2),
      encodeFrame({type: 'operation', id: 'next', operation: 'ping', access: 'read', payload: {}}, 2),
    ]));
    const [code, signal] = await once(child, 'exit');
    assert.equal(signal, null); assert.equal(code, 1);
    const frames = output.trim().split('\n').map(line => JSON.parse(line) as {type: string});
    assert.deepEqual(frames.map(frame => frame.type), ['ready']);
    assert.match(diagnostic, /PluginBackendProtocolError: plugin_backend_value_unsafe/u);
  });
}
