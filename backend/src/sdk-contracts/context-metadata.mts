/** Migrated from packages/workbench-native-sdk/src/context_metadata.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";

export const CAPABILITY_ID = "literature.context-metadata";

export const CAPABILITY_VERSION = 1;

export interface ContextMetadataInputV1 {
  readonly "paperId": string;
  readonly "base": JsonValue;
  readonly "creators": readonly (readonly [string, string])[];
  readonly "identifiers": readonly (readonly [string, string])[];
}

export const ContextMetadataInputV1Serde: Serde<ContextMetadataInputV1> = defineSerde<ContextMetadataInputV1>({kind:'struct',denyUnknown:true,fields:{
  "paperId": {shape: {kind: 'string'}},
  "base": {shape: {kind: 'json'}},
  "creators": {shape: {kind: 'array', item: {kind: 'tuple', items: [{kind: 'string'}, {kind: 'string'}]}}},
  "identifiers": {shape: {kind: 'array', item: {kind: 'tuple', items: [{kind: 'string'}, {kind: 'string'}]}}}
}});

export interface ContextMetadataRequestV1 {
  readonly "cborBase64": string;
}

export const ContextMetadataRequestV1Serde: Serde<ContextMetadataRequestV1> = defineSerde<ContextMetadataRequestV1>({kind:'struct',denyUnknown:true,fields:{
  "cborBase64": {shape: {kind: 'string'}}
}});

export interface ContextMetadataOutcomeV1 {
  readonly "input": ContextMetadataRequestV1;
  readonly "decision": ContextMetadataDecisionV1;
}

export const ContextMetadataOutcomeV1Serde: Serde<ContextMetadataOutcomeV1> = defineSerde<ContextMetadataOutcomeV1>({kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => ContextMetadataRequestV1Serde.shape}},
  "decision": {shape: {kind: 'ref', resolve: () => ContextMetadataDecisionV1Serde.shape}}
}});

export type ContextMetadataDecisionV1 =
  {readonly "status": "projected"; readonly "bodyJson": string}
  | {readonly "status": "rejected"; readonly "reason": ContextMetadataRejectionV1};

export const ContextMetadataDecisionV1Serde: Serde<ContextMetadataDecisionV1> = defineSerde<ContextMetadataDecisionV1>({kind:'enum',tag:"status",variants:[
{name:"projected",shape:{kind:'struct',denyUnknown:true,fields:{
  "bodyJson": {shape: {kind: 'string'}}
}}},
{name:"rejected",shape:{kind:'struct',denyUnknown:true,fields:{
  "reason": {shape: {kind: 'ref', resolve: () => ContextMetadataRejectionV1Serde.shape}}
}}}
]});

export type ContextMetadataRejectionV1 =
  "invalidBase";

export const ContextMetadataRejectionV1Serde: Serde<ContextMetadataRejectionV1> = defineSerde<ContextMetadataRejectionV1>({kind:'enum',variants:[
{name:"invalidBase",shape:{kind:'unit'},unit:true}
]});



/** Original thiserror Display messages, without platform ownership. */
export function contextMetadataRejectionV1Message(value:ContextMetadataRejectionV1):string{
 if(value==="invalidBase")return "context_metadata_base_invalid";
 throw new Error('invalid ContextMetadataRejectionV1');
}
