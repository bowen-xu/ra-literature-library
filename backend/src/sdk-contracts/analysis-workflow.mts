/** Migrated from packages/workbench-native-sdk/src/analysis_workflow.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";

export interface SuggestionPromptV1 {
  readonly "systemText": string;
  readonly "userText": string;
}

export const SuggestionPromptV1Serde: Serde<SuggestionPromptV1> = defineSerde<SuggestionPromptV1>({kind:'struct',denyUnknown:true,fields:{
  "systemText": {shape: {kind: 'string'}},
  "userText": {shape: {kind: 'string'}}
}});

export interface PaperAnalysisWorkflowDraft {
  readonly "paperId": string;
  readonly "contextSnapshotId": string;
  readonly "providerId": string;
  readonly "modelId": string;
  readonly "reasoningEffort": (string | null);
  readonly "promptSetVersion": string;
}

export const PaperAnalysisWorkflowDraftSerde: Serde<PaperAnalysisWorkflowDraft> = defineSerde<PaperAnalysisWorkflowDraft>({kind:'struct',denyUnknown:true,fields:{
  "paperId": {shape: {kind: 'string'}},
  "contextSnapshotId": {shape: {kind: 'string'}},
  "providerId": {shape: {kind: 'string'}},
  "modelId": {shape: {kind: 'string'}},
  "reasoningEffort": {shape: {kind: 'option', item: {kind: 'string'}}},
  "promptSetVersion": {shape: {kind: 'string'}}
}});

export type AnalysisWorkflowError =
  {readonly "kind": "invalidInput"; readonly "message": string}
  | {readonly "kind": "temporaryUnavailable"};

export const AnalysisWorkflowErrorSerde: Serde<AnalysisWorkflowError> = defineSerde<AnalysisWorkflowError>({kind:'enum',tag:"kind",content:"message",variants:[
{name:"invalidInput",shape:{kind: 'string'}},
{name:"temporaryUnavailable",shape:{kind:'unit'},unit:true}
]});

export interface FailureStatuses {
  readonly "attempt": string;
  readonly "turn": string;
  readonly "workflow": string;
}

export const FailureStatusesSerde: Serde<FailureStatuses> = defineSerde<FailureStatuses>({kind:'struct',denyUnknown:true,fields:{
  "attempt": {shape: {kind: 'string'}},
  "turn": {shape: {kind: 'string'}},
  "workflow": {shape: {kind: 'string'}}
}});

export * as candidate from "./analysis-workflow/candidate.mts";
export * as docling from "./analysis-workflow/docling.mts";
export * as matrix from "./analysis-workflow/matrix.mts";
export * as overview_task from "./analysis-workflow/overview-task.mts";
export * as prompt from "./analysis-workflow/prompt.mts";
export * as recovery from "./analysis-workflow/recovery.mts";
export * as research from "./analysis-workflow/research.mts";
export * as submission from "./analysis-workflow/submission.mts";
export * as template from "./analysis-workflow/template.mts";
export * as wire from "./analysis-workflow/wire.mts";


/** Original thiserror Display messages, without platform ownership. */
export function analysisWorkflowErrorMessage(value:AnalysisWorkflowError):string{
 if(value["kind"]==="invalidInput")return ""+String(value["message"])+"";
 if(value["kind"]==="temporaryUnavailable")return "analysis temporarily unavailable";
 throw new Error('invalid AnalysisWorkflowError');
}
