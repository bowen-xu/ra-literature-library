import {jsonField} from '@research-assistant/workbench-backend-sdk/rust-values';
import {decodeJsonValue} from '@research-assistant/workbench-backend-sdk/json-wire';
import {decodePayload} from '../paper-context-wire/codec.mts';
import {CandidatePayloadSerde,candidatePayloadKind} from '../candidate-contracts/payloads.mts';
/** Migrated from packages/workbench-native-sdk/src/analysis_workflow/candidate.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";
import {type EvidenceQuote, EvidenceQuoteSerde} from "@research-assistant/workbench-backend-sdk/candidate-contracts";
import {type AiOverviewProfileContext, AiOverviewProfileContextSerde} from "../candidate-contracts/template.mts";
import {type AiMatrixSynthesisContext, AiMatrixSynthesisContextSerde} from "@research-assistant/workbench-backend-sdk/generation";
import {type CandidateValidationError, CandidateValidationErrorSerde} from "@research-assistant/workbench-backend-sdk/candidate-contracts";

export type CandidateInputV1 =
  {readonly "kind": "decode"; readonly "content": string; readonly "evidenceKeys": readonly (string)[]}
  | {readonly "kind": "kindAndQuotes"; readonly "payloadCborBase64": string; readonly "taskKind": string; readonly "suggestionKind": (string | null); readonly "evidence": readonly (EvidenceQuote)[]}
  | {readonly "kind": "profile"; readonly "payloadCborBase64": string; readonly "profile": (AiOverviewProfileContext | null)}
  | {readonly "kind": "finalize"; readonly "payloadCborBase64": string; readonly "matrix": (AiMatrixSynthesisContext | null)}
  | {readonly "kind": "revisionQuotesAndKind"; readonly "payloadCborBase64": string; readonly "candidateKind": string; readonly "evidence": readonly (EvidenceQuote)[]}
  | {readonly "kind": "revisionMatrix"; readonly "payloadCborBase64": string; readonly "matrix": (AiMatrixSynthesisContext | null)}
  | {readonly "kind": "revisionConfirmedFields"; readonly "payloadCborBase64": string; readonly "activeFields": readonly (readonly [string, string])[]};

export const CandidateInputV1Serde: Serde<CandidateInputV1> = defineSerde<CandidateInputV1>({kind:'enum',tag:"kind",variants:[
{name:"decode",shape:{kind:'struct',denyUnknown:true,fields:{
  "content": {shape: {kind: 'string'}},
  "evidenceKeys": {shape: {kind: 'array', item: {kind: 'string'}}}
}}},
{name:"kindAndQuotes",shape:{kind:'struct',denyUnknown:true,fields:{
  "payloadCborBase64": {shape: {kind: 'string'}},
  "taskKind": {shape: {kind: 'string'}},
  "suggestionKind": {shape: {kind: 'option', item: {kind: 'string'}}},
  "evidence": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => EvidenceQuoteSerde.shape}}}
}}},
{name:"profile",shape:{kind:'struct',denyUnknown:true,fields:{
  "payloadCborBase64": {shape: {kind: 'string'}},
  "profile": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => AiOverviewProfileContextSerde.shape}}}
}}},
{name:"finalize",shape:{kind:'struct',denyUnknown:true,fields:{
  "payloadCborBase64": {shape: {kind: 'string'}},
  "matrix": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => AiMatrixSynthesisContextSerde.shape}}}
}}},
{name:"revisionQuotesAndKind",shape:{kind:'struct',denyUnknown:true,fields:{
  "payloadCborBase64": {shape: {kind: 'string'}},
  "candidateKind": {shape: {kind: 'string'}},
  "evidence": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => EvidenceQuoteSerde.shape}}}
}}},
{name:"revisionMatrix",shape:{kind:'struct',denyUnknown:true,fields:{
  "payloadCborBase64": {shape: {kind: 'string'}},
  "matrix": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => AiMatrixSynthesisContextSerde.shape}}}
}}},
{name:"revisionConfirmedFields",shape:{kind:'struct',denyUnknown:true,fields:{
  "payloadCborBase64": {shape: {kind: 'string'}},
  "activeFields": {shape: {kind: 'array', item: {kind: 'tuple', items: [{kind: 'string'}, {kind: 'string'}]}}}
}}}
]});

export type CandidateDecisionV1 =
  {readonly "kind": "decoded"; readonly "payloadCborBase64": string}
  | {readonly "kind": "validated"; }
  | {readonly "kind": "prepared"; readonly "canonicalJson": string}
  | {readonly "kind": "rejected"; readonly "error": CandidateValidationError};

export const CandidateDecisionV1Serde: Serde<CandidateDecisionV1> = defineSerde<CandidateDecisionV1>({kind:'enum',tag:"kind",variants:[
{name:"decoded",shape:{kind:'struct',denyUnknown:true,fields:{
  "payloadCborBase64": {shape: {kind: 'string'}}
}}},
{name:"validated",shape:{kind:'struct',denyUnknown:true,fields:{

}}},
{name:"prepared",shape:{kind:'struct',denyUnknown:true,fields:{
  "canonicalJson": {shape: {kind: 'string'}}
}}},
{name:"rejected",shape:{kind:'struct',denyUnknown:true,fields:{
  "error": {shape: {kind: 'ref', resolve: () => CandidateValidationErrorSerde.shape}}
}}}
]});



/** Original CandidateInputV1::matches_decision; policy values remain plugin owned. */
export function candidateMatchesDecision(input:CandidateInputV1,decision:CandidateDecisionV1):boolean{
 if(decision.kind==='rejected')return true;
 if(input.kind==='decode'&&decision.kind==='decoded'){try{decodePayload(decision.payloadCborBase64,CandidatePayloadSerde);return true;}catch{return false;}}
 if(['kindAndQuotes','profile','revisionQuotesAndKind','revisionMatrix'].includes(input.kind)&&decision.kind==='validated')return true;
 if((input.kind==='finalize'||input.kind==='revisionConfirmedFields')&&decision.kind==='prepared'){
  try{return jsonField(decodeJsonValue(new TextEncoder().encode(decision.canonicalJson)),'kind')===candidatePayloadKind(decodePayload(input.payloadCborBase64,CandidatePayloadSerde));}catch{return false;}
 }return false;
}
