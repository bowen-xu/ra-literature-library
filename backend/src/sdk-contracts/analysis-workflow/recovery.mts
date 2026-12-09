/** Migrated from packages/workbench-native-sdk/src/analysis_workflow/recovery.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";

export interface CandidateRecoveryInputV1 {
  readonly "taskKind": string;
  readonly "candidateKind": string;
  readonly "originalPayloadHash": string;
  readonly "revisionPayloadHash": string;
  readonly "payloadJson": string;
}

export const CandidateRecoveryInputV1Serde: Serde<CandidateRecoveryInputV1> = defineSerde<CandidateRecoveryInputV1>({kind:'struct',denyUnknown:true,fields:{
  "taskKind": {shape: {kind: 'string'}},
  "candidateKind": {shape: {kind: 'string'}},
  "originalPayloadHash": {shape: {kind: 'string'}},
  "revisionPayloadHash": {shape: {kind: 'string'}},
  "payloadJson": {shape: {kind: 'string'}}
}});

export interface CandidateRecoveryPolicyV1 {
  readonly "expectedWorkflowStatus": string;
  readonly "runningWorkflowStatus": string;
  readonly "completionWithConcept": string;
  readonly "completionWithoutConcept": string;
  readonly "recoveryReasons": readonly [string, string, string];
}

export const CandidateRecoveryPolicyV1Serde: Serde<CandidateRecoveryPolicyV1> = defineSerde<CandidateRecoveryPolicyV1>({kind:'struct',denyUnknown:true,fields:{
  "expectedWorkflowStatus": {shape: {kind: 'string'}},
  "runningWorkflowStatus": {shape: {kind: 'string'}},
  "completionWithConcept": {shape: {kind: 'string'}},
  "completionWithoutConcept": {shape: {kind: 'string'}},
  "recoveryReasons": {shape: {kind: 'tuple', items: [{kind: 'string'}, {kind: 'string'}, {kind: 'string'}]}}
}});
