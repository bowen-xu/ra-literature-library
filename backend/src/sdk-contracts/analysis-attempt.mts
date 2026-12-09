/** Migrated from packages/workbench-native-sdk/src/analysis_attempt.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";

export interface AnalysisAttemptWorkflowObservation {
  readonly "status": string;
  readonly "turns": readonly (AnalysisAttemptTurnObservation)[];
}

export const AnalysisAttemptWorkflowObservationSerde: Serde<AnalysisAttemptWorkflowObservation> = defineSerde<AnalysisAttemptWorkflowObservation>({kind:'struct',denyUnknown:true,fields:{
  "status": {shape: {kind: 'string'}},
  "turns": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => AnalysisAttemptTurnObservationSerde.shape}}}
}});

export interface AnalysisAttemptTurnObservation {
  readonly "id": string;
  readonly "kind": string;
  readonly "status": string;
  readonly "attemptNumbers": readonly (bigint)[];
}

export const AnalysisAttemptTurnObservationSerde: Serde<AnalysisAttemptTurnObservation> = defineSerde<AnalysisAttemptTurnObservation>({kind:'struct',denyUnknown:true,fields:{
  "id": {shape: {kind: 'string'}},
  "kind": {shape: {kind: 'string'}},
  "status": {shape: {kind: 'string'}},
  "attemptNumbers": {shape: {kind: 'array', item: {kind: 'i64'}}}
}});

export interface AnalysisAttemptPlan {
  readonly "turnId": string;
  readonly "nextAttempt": bigint;
}

export const AnalysisAttemptPlanSerde: Serde<AnalysisAttemptPlan> = defineSerde<AnalysisAttemptPlan>({kind:'struct',denyUnknown:true,fields:{
  "turnId": {shape: {kind: 'string'}},
  "nextAttempt": {shape: {kind: 'i64'}}
}});
