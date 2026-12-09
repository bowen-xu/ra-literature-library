import type {JsonOption} from '../binary-serde.mts';
/** Migrated from packages/workbench-native-sdk/src/analysis_workflow/submission.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";

export interface SubmissionScopeV1 {
  readonly "paperId": string;
  readonly "kind": string;
  readonly "attachmentIds": readonly (string)[];
  readonly "systemText": string;
}

export const SubmissionScopeV1Serde: Serde<SubmissionScopeV1> = defineSerde<SubmissionScopeV1>({kind:'struct',denyUnknown:true,fields:{
  "paperId": {shape: {kind: 'string'}},
  "kind": {shape: {kind: 'string'}},
  "attachmentIds": {shape: {kind: 'array', item: {kind: 'string'}}},
  "systemText": {shape: {kind: 'string'}}
}});

export interface CompletionProjectionV1 {
  readonly "kind": string;
  readonly "content": JsonValue;
  readonly "template": CompletionTemplateV1;
}

export const CompletionProjectionV1Serde: Serde<CompletionProjectionV1> = defineSerde<CompletionProjectionV1>({kind:'struct',denyUnknown:true,fields:{
  "kind": {shape: {kind: 'string'}},
  "content": {shape: {kind: 'json'}},
  "template": {shape: {kind: 'ref', resolve: () => CompletionTemplateV1Serde.shape}}
}});

export type CompletionTemplateV1 =
  {readonly "kind": "notRequired"}
  | {readonly "kind": "required"; readonly "content": JsonOption};

export const CompletionTemplateV1Serde: Serde<CompletionTemplateV1> = defineSerde<CompletionTemplateV1>({kind:'enum',tag:"kind",variants:[
{name:"notRequired",shape:{kind:'unit'},unit:true},
{name:"required",shape:{kind:'struct',denyUnknown:true,fields:{
  "content": {shape: {kind:'jsonOption',binaryTagged:false}}
}}}
]});
