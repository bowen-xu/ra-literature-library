import assert from 'node:assert/strict';
import test from 'node:test';
import {projectContextMetadata} from './context-metadata.mts';
import type {ContextMetadataInputV1} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/context-metadata.js';

test('context metadata projection preserves base shape, compact JSON and duplicate pairs', () => {
  const input: ContextMetadataInputV1 = {paperId: ' unchanged paper ', base: {title: '题录 Ω', nested: {value: '原文'}, creators: ['overwrite'], identifiers: null},
    creators: [['  机构', 'author'], ['B Given ', 'editor']], identifiers: [['doi', 'first'], ['doi', 'second'], ['url', 'url']]};
  const before = structuredClone(input);
  assert.deepEqual(projectContextMetadata(input), {status: 'projected', bodyJson: JSON.stringify({creators: [['  机构', 'author'], ['B Given ', 'editor']], identifiers: [['doi', 'first'], ['doi', 'second'], ['url', 'url']], nested: {value: '原文'}, title: '题录 Ω'})});
  assert.deepEqual(input, before);
  assert.deepEqual(projectContextMetadata({...input, base: null}), {status: 'projected', bodyJson: JSON.stringify({creators: input.creators, identifiers: input.identifiers})});
});

test('context metadata projection rejects non-object non-null bases without leaking body content', () => {
  for (const base of [true, 7n, 'PRIVATE_BODY_901', []]) {
    assert.deepEqual(projectContextMetadata({paperId: 'paper', base, creators: [], identifiers: []}), {status: 'rejected', reason: 'invalidBase'});
  }
});
