import assert from 'node:assert/strict';
import test from 'node:test';
import {createPaperContextOperationHandlers} from './plugin-backend-paper-context.mts';

test('prepare_runtime_paper_reading_context reads docling parses and projects items', async () => {
  const handlers = createPaperContextOperationHandlers();
  const result = await handlers.prepare_runtime_paper_reading_context!({
    access: 'read',
    operation: 'prepare_runtime_paper_reading_context',
    payload: {paperId: 'paper-1', attachmentIds: ['att-1', 'att-2']},
    read: async (id, params) => {
      if (id === 'paper-context-attachments-paper-exists') return [[{kind: 'integer', value: 1n}]];
      if (id === 'paper-context-attachments-exact') {
        const attId = params?.[0]?.kind === 'text' ? params[0].value : '';
        if (attId === 'att-1') return [[{kind: 'text', value: 'att-1'}, {kind: 'text', value: 'a.pdf'}, {kind: 'text', value: 'a'.repeat(64)}]];
        if (attId === 'att-2') return [[{kind: 'text', value: 'att-2'}, {kind: 'text', value: 'b.pdf'}, {kind: 'text', value: 'b'.repeat(64)}]];
      }
      return [];
    },
    write: async () => 0n,
    notifyDelete: async () => 0n,
    callParticipant: async (participant, action, payload) => {
      assert.equal(participant, 'core.docling');
      assert.equal(action, 'latestParse');
      const attId = (payload as {attachmentId: string}).attachmentId;
      if (attId === 'att-1') {
        return {
          parse: {
            id: 'run-1',
            jsonContent: {
              pages: {'1': {page_no: 1, size: {width: 100, height: 200}}},
              texts: [{self_ref: '#/texts/0', label: 'text', text: 'Hello world', prov: [{page_no: 1, bbox: {l: 10, t: 20, r: 90, b: 40}}]}],
              pictures: [{self_ref: '#/pictures/0', label: 'figure', prov: [{page_no: 1, bbox: {l: 10, t: 50, r: 90, b: 150}}]}],
            },
          },
          hasStaleParse: false,
        };
      }
      return {parse: null, hasStaleParse: true};
    },
  }) as {
    attachmentStatuses: {attachmentId: string; parseStatus: string; parseRunId?: string}[];
    imageRequests: {contextItemId: string}[];
    textItemCount: number;
    pictureItemCount: number;
  };
  assert.equal(result.attachmentStatuses.length, 2);
  assert.equal(result.attachmentStatuses[0]?.parseStatus, 'available');
  assert.equal(result.attachmentStatuses[0]?.parseRunId, 'run-1');
  assert.equal(result.attachmentStatuses[1]?.parseStatus, 'stale');
  assert.equal(result.textItemCount, 1);
  assert.equal(result.pictureItemCount, 1);
  assert.equal(result.imageRequests.length, 1);
});
