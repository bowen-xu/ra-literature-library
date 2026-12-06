import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import type {SerdeResult} from '../../../../ra-workbench/node_modules/@research-assistant/workbench-backend-sdk/lib/serde.js';
import type {PaperTaskPrompt} from '../../../../ra-workbench/node_modules/@research-assistant/workbench-backend-sdk/lib/analysis-workflow/prompt.js';
import type {AnalysisWorkflowError} from '../../../../ra-workbench/node_modules/@research-assistant/workbench-backend-sdk/lib/analysis-workflow.js';
import type {SubmissionInput, ContextText} from '../../../../ra-workbench/packages/agent-core/src/submission.mts';
import type {AiRun} from '../../../../ra-workbench/services/core/src/ai/model.mts';
import {StructuredGenerationFacts} from '../../../../ra-workbench/services/core/src/ai/structured-generation-support.mts';
import {prepare} from '../../../../ra-workbench/services/core/src/ai/paper-reading-shared-transport/workflow.mts';
import {ContextSourceProviders} from '../../../../ra-workbench/services/core/src/agent/context-session/source-providers.mts';
import {workflowFixture, workflowReply, workflowRequest} from '../../../../ra-workbench/services/core/tests/contracts/analysis-workflow-test-fixture.mts';

const resolve = createRequire(new URL('../../../../ra-workbench/services/core/package.json', import.meta.url));
const {defineSerde} = await import(pathToFileURL(resolve.resolve('@research-assistant/workbench-backend-sdk/serde')).href) as typeof import('../../../../ra-workbench/node_modules/@research-assistant/workbench-backend-sdk/lib/serde.js');
const {PaperTaskPromptSerde} = await import(pathToFileURL(resolve.resolve('@research-assistant/workbench-backend-sdk/analysis-workflow/prompt')).href) as typeof import('../../../../ra-workbench/node_modules/@research-assistant/workbench-backend-sdk/lib/analysis-workflow/prompt.js');
const {AnalysisWorkflowErrorSerde} = await import(pathToFileURL(resolve.resolve('@research-assistant/workbench-backend-sdk/analysis-workflow')).href) as typeof import('../../../../ra-workbench/node_modules/@research-assistant/workbench-backend-sdk/lib/analysis-workflow.js');
const {encodePayload} = await import(pathToFileURL(resolve.resolve('@research-assistant/workbench-backend-sdk/paper-context-wire')).href) as typeof import('../../../../ra-workbench/node_modules/@research-assistant/workbench-backend-sdk/lib/paper-context-wire.js');
const promptResult = defineSerde<SerdeResult<PaperTaskPrompt, AnalysisWorkflowError>>({kind:'enum',variants:[{name:'Ok',shape:{kind:'ref',resolve:()=>PaperTaskPromptSerde.shape}},{name:'Err',shape:{kind:'ref',resolve:()=>AnalysisWorkflowErrorSerde.shape}}]});
const grant: ContextText = {sourceId:'target-grant',kind:'userResource',resourceId:'target',revision:'grant:v1',anchor:JSON.stringify({content:'resourceGrant',resource:{kind:'structuredObject',resourceId:'target',access:'readWrite'},contextAccess:'readWrite'}),text:'synthetic'};
const submission: SubmissionInput = {text:'frozen',userInput:[{type:'text',text:'frozen',textElements:[]}],model:{providerId:'synthetic',modelId:'synthetic',revision:null},reasoningEffort:null,serviceTier:null,context:[grant],instructions:[],instructionConfigs:[],skills:[],skillInstructions:[],remoteCompactionV2:null};

test('shared reading observes inventory outside the guard and skips frozen submissions', async t => {
  const f = await workflowFixture(t), conversation = '11111111-1111-4111-8111-111111111111', paper = '22222222-2222-4222-8222-222222222222';
  const resource = {kind:'paperGroup',resourceId:paper,parts:[],newMemberAccess:'readOnly',groupAccess:'readOnly'};
  await f.db.exec('CREATE TABLE agent_conversations(id TEXT,archived INTEGER); CREATE TABLE agent_context_configurations(conversation_id TEXT,revision INTEGER,state_json TEXT);');
  await f.db.run('INSERT INTO agent_conversations VALUES(?,0)', [conversation]);
  await f.db.run('INSERT INTO agent_context_configurations VALUES(?,1,?)', [conversation,JSON.stringify({schemaVersion:1,persistent:[{label:'Paper',resource}],temporary:[]})]);
  t.mock.method(StructuredGenerationFacts.prototype,'present',async()=>true);
  t.mock.method(StructuredGenerationFacts.prototype,'run',async()=>({id:'run',taskKind:'paper_overview',scopeItems:[],overviewProfile:null,userGoal:''} as AiRun));
  t.mock.method(StructuredGenerationFacts.prototype,'bundle',async()=>['bundle',{items:[{paperId:paper}]}] as never);
  t.mock.method(StructuredGenerationFacts.prototype,'target',async()=>({id:'target',sourceUri:'source://target'}));
  t.mock.method(StructuredGenerationFacts.prototype,'promptTemplates',async()=>['task','contract'] as const);
  let questions=0, forwarded=0;
  const providers=ContextSourceProviders.new([{pluginId:'sample-provider',packageKey:'a'.repeat(64),contextSources:[{kind:'paperGroup',inventory:'inventory',inventoryCapability:'sample.inventory'}]}],async input=>{
    assert.equal(f.held(),0);questions++;assert.deepEqual(input.question,{question:'inventory',kind:'paperGroup',resourceId:paper});return {kind:'paperGroup',resourceId:paper,members:[{id:'pdf',label:'Synthetic PDF'}]};
  }).providers;assert.ok(providers);
  t.mock.method(StructuredGenerationFacts.prototype,'grants',async(...args:Parameters<StructuredGenerationFacts['grants']>)=>{assert.equal(f.held(),1);const observed=args[5];assert.ok(observed&&!('failure' in observed));assert.deepEqual([...observed.inventories!.values()],[[{id:'pdf',label:'Synthetic PDF'}]]);forwarded++;return [grant];});
  f.respond(async input=>{const request=workflowRequest(input);if(request.kind==='submissionScope')return workflowReply(input,{kind:'submissionScope',result:{Ok:{paperId:paper,kind:'structuredReading',attachmentIds:[],systemText:'synthetic'}}});return workflowReply(input,{kind:'prompt',resultCborBase64:encodePayload({Ok:{text:'rendered',userInput:submission.userInput}},promptResult)});});
  const store=f.store.withNativeNoteTrace({service:f.owner,packageKey:f.key}).withContextSourceProviders(providers);
  assert.ok(await prepare(store,conversation,'request',null));assert.equal(questions,1);assert.equal(forwarded,1);
  assert.ok(await prepare(store,conversation,'request',submission));assert.equal(questions,1);assert.equal(forwarded,1);assert.equal(f.held(),0);
});
