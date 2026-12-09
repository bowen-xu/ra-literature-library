/** Migrated from packages/workbench-native-sdk/src/analysis_workflow/research.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";
import {type AiMatrixSynthesisContext, AiMatrixSynthesisContextSerde} from "@research-assistant/workbench-backend-sdk/generation";

export interface ResearchPromptInputV1 {
  readonly "taskKind": string;
  readonly "userGoal": string;
  readonly "matrixContext": (AiMatrixSynthesisContext | null);
  readonly "validationStatus": string;
  readonly "items": readonly (ResearchEvidenceItemV1)[];
}

export const ResearchPromptInputV1Serde: Serde<ResearchPromptInputV1> = defineSerde<ResearchPromptInputV1>({kind:'struct',denyUnknown:true,fields:{
  "taskKind": {shape: {kind: 'string'}},
  "userGoal": {shape: {kind: 'string'}},
  "matrixContext": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => AiMatrixSynthesisContextSerde.shape}}},
  "validationStatus": {shape: {kind: 'string'}},
  "items": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => ResearchEvidenceItemV1Serde.shape}}}
}});

export interface ResearchEvidenceItemV1 {
  readonly "citationKey": string;
  readonly "paperId": string;
  readonly "paperTitle": string;
  readonly "quoteExact": string;
  readonly "contextText": string;
  readonly "contentSha256": string;
  readonly "pageIndex": bigint;
  readonly "validationStatus": string;
}

export const ResearchEvidenceItemV1Serde: Serde<ResearchEvidenceItemV1> = defineSerde<ResearchEvidenceItemV1>({kind:'struct',denyUnknown:true,fields:{
  "citationKey": {shape: {kind: 'string'}},
  "paperId": {shape: {kind: 'string'}},
  "paperTitle": {shape: {kind: 'string'}},
  "quoteExact": {shape: {kind: 'string'}},
  "contextText": {shape: {kind: 'string'}},
  "contentSha256": {shape: {kind: 'string'}},
  "pageIndex": {shape: {kind: 'i64'}},
  "validationStatus": {shape: {kind: 'string'}}
}});

export interface ResearchPromptV1 {
  readonly "systemText": string;
  readonly "userText": string;
}

export const ResearchPromptV1Serde: Serde<ResearchPromptV1> = defineSerde<ResearchPromptV1>({kind:'struct',denyUnknown:true,fields:{
  "systemText": {shape: {kind: 'string'}},
  "userText": {shape: {kind: 'string'}}
}});
