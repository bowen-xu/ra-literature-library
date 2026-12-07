import {serveBackend} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {createLiteratureBackendHandlers} from './plugin-backend-operations.mts';

await serveBackend(createLiteratureBackendHandlers(), {
  input: process.stdin,
  write: bytes => {
    process.stdout.write(bytes);
  },
});
