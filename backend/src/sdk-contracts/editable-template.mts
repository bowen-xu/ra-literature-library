/** Migrated from packages/workbench-native-sdk/src/editable_template.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";

export const CAPABILITY_ID = "literature.editable-template-validation";

export const CAPABILITY_VERSION = 1;

export interface EditableTemplateInputV1 {
  readonly "candidateJson": string;
}

export const EditableTemplateInputV1Serde: Serde<EditableTemplateInputV1> = defineSerde<EditableTemplateInputV1>({kind:'struct',denyUnknown:true,fields:{
  "candidateJson": {shape: {kind: 'string'}}
}});

export interface EditableTemplateOutcomeV1 {
  readonly "input": EditableTemplateInputV1;
  readonly "decision": EditableTemplateDecisionV1;
}

export const EditableTemplateOutcomeV1Serde: Serde<EditableTemplateOutcomeV1> = defineSerde<EditableTemplateOutcomeV1>({kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => EditableTemplateInputV1Serde.shape}},
  "decision": {shape: {kind: 'ref', resolve: () => EditableTemplateDecisionV1Serde.shape}}
}});

export type EditableTemplateDecisionV1 =
  {readonly "status": "validated"; readonly "canonicalJson": string}
  | {readonly "status": "rejected"; readonly "message": string};

export const EditableTemplateDecisionV1Serde: Serde<EditableTemplateDecisionV1> = defineSerde<EditableTemplateDecisionV1>({kind:'enum',tag:"status",variants:[
{name:"validated",shape:{kind:'struct',denyUnknown:true,fields:{
  "canonicalJson": {shape: {kind: 'string'}}
}}},
{name:"rejected",shape:{kind:'struct',denyUnknown:true,fields:{
  "message": {shape: {kind: 'string'}}
}}}
]});
