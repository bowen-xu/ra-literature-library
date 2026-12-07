import {serveBackend} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {createLiteratureBackendHandlers} from './plugin-backend-operations.mts';
import {createExactLiteratureBackendHandlers} from './plugin-backend-exact.mts';

await serveBackend(createExactLiteratureBackendHandlers(createLiteratureBackendHandlers()), {
  input: process.stdin,
  write: bytes => {
    process.stdout.write(bytes);
  },
}, {protocolVersion: 2});
