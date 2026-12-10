import type {Serde} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";
export interface DerivedViewInputRef {
  readonly "objectKind": string;
  readonly "objectId": string;
  readonly "objectRevision": bigint;
  readonly "selectionReason": string;
}

export const DerivedViewInputRefSerde: Serde<DerivedViewInputRef> = defineSerde<DerivedViewInputRef>({kind:'struct',denyUnknown:false,fields:{
  "objectKind": {shape: {kind: 'string'}},
  "objectId": {shape: {kind: 'string'}},
  "objectRevision": {shape: {kind: 'i64'}},
  "selectionReason": {shape: {kind: 'string'}}
}});
export interface AiMatrixSynthesisContextDraft {
  readonly "projectId": string;
  readonly "matrixId": string;
  readonly "matrixRevision": bigint;
  readonly "viewKind": string;
  readonly "title": string;
  readonly "scopeNote": string;
  readonly "inputs": readonly (DerivedViewInputRef)[];
}

export const AiMatrixSynthesisContextDraftSerde: Serde<AiMatrixSynthesisContextDraft> = defineSerde<AiMatrixSynthesisContextDraft>({kind:'struct',denyUnknown:true,fields:{
  "projectId": {shape: {kind: 'string'}},
  "matrixId": {shape: {kind: 'string'}},
  "matrixRevision": {shape: {kind: 'i64'}},
  "viewKind": {shape: {kind: 'string'}},
  "title": {shape: {kind: 'string'}},
  "scopeNote": {shape: {kind: 'string'}},
  "inputs": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => DerivedViewInputRefSerde.shape}}}
}});

export const SUGGESTION_CANDIDATE_KINDS = ["concept_suggestion_v1" , "definition_suggestion_v1" , "relation_suggestion_v1" , "attention_suggestion_v1" ,];

export interface AiMatrixSynthesisContext {
  readonly "projectId": string;
  readonly "matrixId": string;
  readonly "matrixRevision": bigint;
  readonly "viewKind": string;
  readonly "title": string;
  readonly "scopeNote": string;
  readonly "inputs": readonly (DerivedViewInputRef)[];
  readonly "evidenceAnchorIds": readonly (string)[];
}

export const AiMatrixSynthesisContextSerde: Serde<AiMatrixSynthesisContext> = defineSerde<AiMatrixSynthesisContext>({kind:'struct',denyUnknown:false,fields:{
  "projectId": {shape: {kind: 'string'}},
  "matrixId": {shape: {kind: 'string'}},
  "matrixRevision": {shape: {kind: 'i64'}},
  "viewKind": {shape: {kind: 'string'}},
  "title": {shape: {kind: 'string'}},
  "scopeNote": {shape: {kind: 'string'}},
  "inputs": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => DerivedViewInputRefSerde.shape}}},
  "evidenceAnchorIds": {shape: {kind: 'array', item: {kind: 'string'}}}
}});
