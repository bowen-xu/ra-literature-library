import {serveBackend} from '../../.dependencies/sdk/web/workbench-backend-sdk/lib/plugin-backend.js';
import {createLiteratureBackendHandlers} from './plugin-backend-operations.mts';

await serveBackend(createLiteratureBackendHandlers(), {
  input: process.stdin,
  write: bytes => {
    process.stdout.write(bytes);
  },
});
