import {BackendFailure, serveBackend, type JsonValue} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {createExactLiteratureBackendHandlers} from '../src/plugin-backend-exact.mts';

const [, , placement, kind] = process.argv;
const value: unknown = kind === 'infinity' ? Infinity : kind === 'nan' ? NaN : 1n;
const handlers = createExactLiteratureBackendHandlers({
  fail: async () => {
    if (placement === 'details') throw new BackendFailure('synthetic', 'synthetic', {value} as never);
    return {value} as unknown as JsonValue;
  },
  ping: async () => 'unexpected',
});
await serveBackend(handlers, {input: process.stdin, write: bytes => {process.stdout.write(bytes);}}, {protocolVersion: 2});
