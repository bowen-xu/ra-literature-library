/** Migrated from packages/workbench-native-sdk/src/paper_context_wire.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";

export const CAPABILITY_ID = "literature.paper-context";

export const CAPABILITY_VERSION = 1;

export type PaperContextInputV1 =
  {readonly "operation": "build"; readonly "cborBase64": string}
  | {readonly "operation": "project"; readonly "cborBase64": string}
  | {readonly "operation": "digest"; readonly "cborBase64": string}
  | {readonly "operation": "preview"; readonly "cborBase64": string}
  | {readonly "operation": "prepare"; readonly "cborBase64": string};

export const PaperContextInputV1Serde: Serde<PaperContextInputV1> = defineSerde<PaperContextInputV1>({kind:'enum',tag:"operation",variants:[
{name:"build",shape:{kind:'struct',denyUnknown:true,fields:{
  "cborBase64": {shape: {kind: 'string'}}
}}},
{name:"project",shape:{kind:'struct',denyUnknown:true,fields:{
  "cborBase64": {shape: {kind: 'string'}}
}}},
{name:"digest",shape:{kind:'struct',denyUnknown:true,fields:{
  "cborBase64": {shape: {kind: 'string'}}
}}},
{name:"preview",shape:{kind:'struct',denyUnknown:true,fields:{
  "cborBase64": {shape: {kind: 'string'}}
}}},
{name:"prepare",shape:{kind:'struct',denyUnknown:true,fields:{
  "cborBase64": {shape: {kind: 'string'}}
}}}
]});

export interface PaperContextOutcomeV1 {
  readonly "input": PaperContextInputV1;
  readonly "decision": PaperContextDecisionV1;
}

export const PaperContextOutcomeV1Serde: Serde<PaperContextOutcomeV1> = defineSerde<PaperContextOutcomeV1>({kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => PaperContextInputV1Serde.shape}},
  "decision": {shape: {kind: 'ref', resolve: () => PaperContextDecisionV1Serde.shape}}
}});

export type PaperContextDecisionV1 =
  {readonly "status": "built"; readonly "preparedCborBase64": string}
  | {readonly "status": "projected"; readonly "projectionCborBase64": string}
  | {readonly "status": "digested"; readonly "contextHash": string}
  | {readonly "status": "previewed"; readonly "decisionCborBase64": string}
  | {readonly "status": "prepared"; readonly "decisionCborBase64": string}
  | {readonly "status": "rejected"; readonly "message": string}
  | {readonly "status": "unavailable"; };

export const PaperContextDecisionV1Serde: Serde<PaperContextDecisionV1> = defineSerde<PaperContextDecisionV1>({kind:'enum',tag:"status",variants:[
{name:"built",shape:{kind:'struct',denyUnknown:true,fields:{
  "preparedCborBase64": {shape: {kind: 'string'}}
}}},
{name:"projected",shape:{kind:'struct',denyUnknown:true,fields:{
  "projectionCborBase64": {shape: {kind: 'string'}}
}}},
{name:"digested",shape:{kind:'struct',denyUnknown:true,fields:{
  "contextHash": {shape: {kind: 'string'}}
}}},
{name:"previewed",shape:{kind:'struct',denyUnknown:true,fields:{
  "decisionCborBase64": {shape: {kind: 'string'}}
}}},
{name:"prepared",shape:{kind:'struct',denyUnknown:true,fields:{
  "decisionCborBase64": {shape: {kind: 'string'}}
}}},
{name:"rejected",shape:{kind:'struct',denyUnknown:true,fields:{
  "message": {shape: {kind: 'string'}}
}}},
{name:"unavailable",shape:{kind:'struct',denyUnknown:true,fields:{

}}}
]});


export {PaperContextCodecError,decodePayload,encodePayload,decodePayload as decode_payload,encodePayload as encode_payload} from './paper-context-wire/codec.mts';
export type {PaperContextCodecErrorKind} from './paper-context-wire/codec.mts';
