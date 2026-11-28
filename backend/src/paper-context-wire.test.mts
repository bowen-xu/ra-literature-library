import assert from 'node:assert/strict';
import test from 'node:test';
import {decodePayload, encodePayload} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/paper-context-wire/codec.js';
import type {PaperContextInputV1} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/paper-context-wire.js';
import {PaperContextBuildInputV1Serde, PreparedPaperContextV1Serde} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/paper-context.js';
import {PaperPreparationDecisionV1Serde, PaperPreparationInputV1Serde} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/paper-context-prepare.js';
import {PaperContextPreviewDecisionV1Serde, PaperContextPreviewInputV1Serde} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/paper-context-preview.js';
import {preparePaperContext} from './paper-context.mts';

test('paper-context wire adapter builds Docling items from a CBOR request', () => {
  const input:PaperContextInputV1 = {operation:'build', cborBase64:encodePayload({paperId:'paper',attachments:[{id:'selected',displayName:'selected.pdf',contentSha256:'a'.repeat(64),hasStaleParse:false,parse:{id:'parse-1',jsonContent:{pages:{'1':{page_no:1,size:{width:200,height:400}}},texts:[{self_ref:'#/texts/0',text:'Research question.',prov:[{page_no:1,bbox:{l:20,t:40,r:120,b:80}}]}]}}}]},PaperContextBuildInputV1Serde)};
  const outcome=preparePaperContext(input), decision=outcome.decision;
  assert.deepEqual(outcome.input,input); assert.equal(decision.status,'built');
  if(decision.status!=='built')return;
  const prepared=decodePayload(decision.preparedCborBase64,PreparedPaperContextV1Serde);
  assert.equal(prepared.attachmentStatuses[0]?.parseStatus,'available'); assert.equal(prepared.contextItems[0]?.id,'P1-T1'); assert.equal(prepared.contextItems[0]?.text,'Research question.'); assert.equal(prepared.textItemCount,1n);
});

test('paper-context wire adapter preserves prepare and preview decision envelopes', () => {
  const prepare:PaperContextInputV1={operation:'prepare',cborBase64:encodePayload({analysisSources:{statuses:['available'],pictureCount:0n}},PaperPreparationInputV1Serde)};
  const prepared=preparePaperContext(prepare).decision; assert.equal(prepared.status,'prepared'); if(prepared.status==='prepared')assert.deepEqual(decodePayload(prepared.decisionCborBase64,PaperPreparationDecisionV1Serde),{validated:{}});
  const preview:PaperContextInputV1={operation:'preview',cborBase64:encodePayload({preflight:{itemCount:1n,itemBytes:1n,invalidPageCount:0n,attachmentCount:1n,attachmentBytes:1n}},PaperContextPreviewInputV1Serde)};
  const previewed=preparePaperContext(preview).decision; assert.equal(previewed.status,'previewed'); if(previewed.status==='previewed')assert.deepEqual(decodePayload(previewed.decisionCborBase64,PaperContextPreviewDecisionV1Serde),{validated:{}});
});
