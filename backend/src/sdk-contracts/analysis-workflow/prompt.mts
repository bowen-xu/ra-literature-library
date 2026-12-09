/** Migrated from packages/workbench-native-sdk/src/analysis_workflow/prompt.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";
import {type ContextText, ContextTextSerde} from "@research-assistant/workbench-backend-sdk/agent-shapes";
import {type AiOverviewProfileContext, AiOverviewProfileContextSerde} from "../candidate-contracts/template.mts";
import {type UserInput, UserInputSerde} from "@research-assistant/workbench-backend-sdk/agent-shapes";

export type PromptResourceV1 =
  {readonly "paper": {readonly "resourceId": string; readonly "attachmentId": (string | null)}}
  | "templateCatalog"
  | "other";

export const PromptResourceV1Serde: Serde<PromptResourceV1> = defineSerde<PromptResourceV1>({kind:'enum',variants:[
{name:"paper",shape:{kind:'struct',denyUnknown:true,fields:{
  "resourceId": {shape: {kind: 'string'}},
  "attachmentId": {shape: {kind: 'option', item: {kind: 'string'}}}
}}},
{name:"templateCatalog",shape:{kind:'unit'},unit:true},
{name:"other",shape:{kind:'unit'},unit:true}
]});

export interface PromptSourceV1 {
  readonly "source": ContextText;
  readonly "resource": PromptResourceV1;
}

export const PromptSourceV1Serde: Serde<PromptSourceV1> = defineSerde<PromptSourceV1>({kind:'struct',denyUnknown:true,fields:{
  "source": {shape: {kind: 'ref', resolve: () => ContextTextSerde.shape}},
  "resource": {shape: {kind: 'ref', resolve: () => PromptResourceV1Serde.shape}}
}});

export interface TaskPromptInputV1 {
  readonly "taskTemplate": string;
  readonly "readingContract": string;
  readonly "sources": readonly (PromptSourceV1)[];
  readonly "kind": string;
  readonly "profile": (AiOverviewProfileContext | null);
  readonly "preferences": string;
}

export const TaskPromptInputV1Serde: Serde<TaskPromptInputV1> = defineSerde<TaskPromptInputV1>({kind:'struct',denyUnknown:true,fields:{
  "taskTemplate": {shape: {kind: 'string'}},
  "readingContract": {shape: {kind: 'string'}},
  "sources": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => PromptSourceV1Serde.shape}}},
  "kind": {shape: {kind: 'string'}},
  "profile": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => AiOverviewProfileContextSerde.shape}}},
  "preferences": {shape: {kind: 'string'}}
}});


export interface PaperTaskPrompt {readonly text:string;readonly userInput:readonly UserInput[]}
export const PaperTaskPromptSerde: Serde<PaperTaskPrompt> = defineSerde<PaperTaskPrompt>({kind:'mode',human:{kind:'ref',resolve:()=>PromptFieldsSerde.shape},binary:{kind:'transform',shape:{kind:'ref',resolve:()=>BinaryPromptSerde.shape},decode:value=>paperTaskPromptFromBinary(value as BinaryPrompt),encode:value=>paperTaskPromptToBinary(value as PaperTaskPrompt)}});

export interface PromptRef {
  readonly "text": string;
  readonly "userInput": readonly UserInput[];
}

export const PromptRefSerde: Serde<PromptRef> = defineSerde<PromptRef>({kind:'struct',denyUnknown:false,fields:{
  "text": {shape: {kind: 'string'}},
  "userInput": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => UserInputSerde.shape}}}
}});

export interface PromptFields {
  readonly "text": string;
  readonly "userInput": readonly (UserInput)[];
}

export const PromptFieldsSerde: Serde<PromptFields> = defineSerde<PromptFields>({kind:'struct',denyUnknown:true,fields:{
  "text": {shape: {kind: 'string'}},
  "userInput": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => UserInputSerde.shape}}}
}});

export interface BinaryPromptRef {
  readonly "text": string;
  readonly "userInput": readonly UserInput[];
  readonly "fileRevisions": readonly ((string | null))[];
}

export const BinaryPromptRefSerde: Serde<BinaryPromptRef> = defineSerde<BinaryPromptRef>({kind:'struct',denyUnknown:false,fields:{
  "text": {shape: {kind: 'string'}},
  "userInput": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => UserInputSerde.shape}}},
  "fileRevisions": {shape: {kind: 'array', item: {kind: 'option', item: {kind: 'string'}}}}
}});

export interface BinaryPrompt {
  readonly "text": string;
  readonly "userInput": readonly (UserInput)[];
  readonly "fileRevisions": readonly ((string | null))[];
}

export const BinaryPromptSerde: Serde<BinaryPrompt> = defineSerde<BinaryPrompt>({kind:'struct',denyUnknown:true,fields:{
  "text": {shape: {kind: 'string'}},
  "userInput": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => UserInputSerde.shape}}},
  "fileRevisions": {shape: {kind: 'array', item: {kind: 'option', item: {kind: 'string'}}}}
}});

export function paperTaskPromptToBinary(value:PaperTaskPrompt):BinaryPrompt{
 return {text:value.text,userInput:value.userInput,fileRevisions:value.userInput.map(item=>item.type==='mention'&&item.target.kind==='file'?item.target.revision:null)};
}
export function paperTaskPromptFromBinary(value:BinaryPrompt):PaperTaskPrompt{
 if(value.fileRevisions.length!==value.userInput.length)throw new Error('task prompt file revision count mismatch');
 const userInput=value.userInput.map((item,index)=>{const saved=value.fileRevisions[index];
  if(item.type==='mention'&&item.target.kind==='file'){if(saved===null||saved===undefined)throw new Error('task prompt file revision shape mismatch');return {...item,target:{...item.target,revision:saved}};}
  if(saved!==null)throw new Error('task prompt file revision shape mismatch');return item;});
 return {text:value.text,userInput};
}
