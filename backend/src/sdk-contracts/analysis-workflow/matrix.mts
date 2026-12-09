import {rustEqual,rustTrim,jsonField} from '@research-assistant/workbench-backend-sdk/rust-values';
/** Migrated from packages/workbench-native-sdk/src/analysis_workflow/matrix.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";
import {type EvidenceMatrixCellDraft, EvidenceMatrixCellDraftSerde} from "@research-assistant/workbench-backend-sdk/evidence-matrix";
import {type AiMatrixSynthesisContextDraft, AiMatrixSynthesisContextDraftSerde} from "@research-assistant/workbench-backend-sdk/generation";
import {type DerivedViewInputRef, DerivedViewInputRefSerde} from "@research-assistant/workbench-backend-sdk/generation";
import {type AnalysisWorkflowError, AnalysisWorkflowErrorSerde} from "../analysis-workflow.mts";
import {type AiMatrixSynthesisContext, AiMatrixSynthesisContextSerde} from "@research-assistant/workbench-backend-sdk/generation";
import {type AnchorEvidence, AnchorEvidenceSerde} from "@research-assistant/workbench-backend-sdk/generation/evidence";
import {type AiEvidencePreview, AiEvidencePreviewSerde} from "@research-assistant/workbench-backend-sdk/generation/evidence";

export interface MatrixCellObservationV1 {
  readonly "paperId": string;
  readonly "snapshot": EvidenceMatrixCellDraft;
}

export const MatrixCellObservationV1Serde: Serde<MatrixCellObservationV1> = defineSerde<MatrixCellObservationV1>({kind:'struct',denyUnknown:true,fields:{
  "paperId": {shape: {kind: 'string'}},
  "snapshot": {shape: {kind: 'ref', resolve: () => EvidenceMatrixCellDraftSerde.shape}}
}});

export type MatrixContextInputV1 =
  {readonly "kind": "header"; readonly "draft": AiMatrixSynthesisContextDraft}
  | {readonly "kind": "revision"; readonly "matches": boolean}
  | {readonly "kind": "input"; readonly "input": DerivedViewInputRef; readonly "priorCellIds": readonly (string)[]}
  | {readonly "kind": "coverage"; readonly "snapshot": EvidenceMatrixCellDraft}
  | {readonly "kind": "finish"; readonly "draft": AiMatrixSynthesisContextDraft; readonly "cells": readonly (MatrixCellObservationV1)[]; readonly "scope": readonly (readonly [string, string])[]};

export const MatrixContextInputV1Serde: Serde<MatrixContextInputV1> = defineSerde<MatrixContextInputV1>({kind:'enum',tag:"kind",variants:[
{name:"header",shape:{kind:'struct',denyUnknown:true,fields:{
  "draft": {shape: {kind: 'ref', resolve: () => AiMatrixSynthesisContextDraftSerde.shape}}
}}},
{name:"revision",shape:{kind:'struct',denyUnknown:true,fields:{
  "matches": {shape: {kind: 'bool'}}
}}},
{name:"input",shape:{kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => DerivedViewInputRefSerde.shape}},
  "priorCellIds": {shape: {kind: 'array', item: {kind: 'string'}}}
}}},
{name:"coverage",shape:{kind:'struct',denyUnknown:true,fields:{
  "snapshot": {shape: {kind: 'ref', resolve: () => EvidenceMatrixCellDraftSerde.shape}}
}}},
{name:"finish",shape:{kind:'struct',denyUnknown:true,fields:{
  "draft": {shape: {kind: 'ref', resolve: () => AiMatrixSynthesisContextDraftSerde.shape}},
  "cells": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => MatrixCellObservationV1Serde.shape}}},
  "scope": {shape: {kind: 'array', item: {kind: 'tuple', items: [{kind: 'string'}, {kind: 'string'}]}}}
}}}
]});

export type MatrixContextDecisionV1 =
  {readonly "kind": "validated"; readonly "rejection": (AnalysisWorkflowError | null)}
  | {readonly "kind": "resolved"; readonly "result": SerdeResult<AiMatrixSynthesisContext, AnalysisWorkflowError>};

export const MatrixContextDecisionV1Serde: Serde<MatrixContextDecisionV1> = defineSerde<MatrixContextDecisionV1>({kind:'enum',tag:"kind",variants:[
{name:"validated",shape:{kind:'struct',denyUnknown:true,fields:{
  "rejection": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => AnalysisWorkflowErrorSerde.shape}}}
}}},
{name:"resolved",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'ref', resolve: () => AiMatrixSynthesisContextSerde.shape}},{name:'Err',shape:{kind: 'ref', resolve: () => AnalysisWorkflowErrorSerde.shape}}]}}
}}}
]});

export type MatrixEvidenceInputV1 =
  {readonly "kind": "anchor"; readonly "source": (AnchorEvidence | null)}
  | {readonly "kind": "sources"; readonly "sources": readonly (AnchorEvidence)[]}
  | {readonly "kind": "frozenHash"; readonly "expected": (string | null); readonly "actual": string};

export const MatrixEvidenceInputV1Serde: Serde<MatrixEvidenceInputV1> = defineSerde<MatrixEvidenceInputV1>({kind:'enum',tag:"kind",variants:[
{name:"anchor",shape:{kind:'struct',denyUnknown:true,fields:{
  "source": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => AnchorEvidenceSerde.shape}}}
}}},
{name:"sources",shape:{kind:'struct',denyUnknown:true,fields:{
  "sources": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => AnchorEvidenceSerde.shape}}}
}}},
{name:"frozenHash",shape:{kind:'struct',denyUnknown:true,fields:{
  "expected": {shape: {kind: 'option', item: {kind: 'string'}}},
  "actual": {shape: {kind: 'string'}}
}}}
]});

export type MatrixEvidenceDecisionV1 =
  {readonly "kind": "validated"; readonly "rejection": (AnalysisWorkflowError | null)}
  | {readonly "kind": "preview"; readonly "result": SerdeResult<readonly (AiEvidencePreview)[], AnalysisWorkflowError>};

export const MatrixEvidenceDecisionV1Serde: Serde<MatrixEvidenceDecisionV1> = defineSerde<MatrixEvidenceDecisionV1>({kind:'enum',tag:"kind",variants:[
{name:"validated",shape:{kind:'struct',denyUnknown:true,fields:{
  "rejection": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => AnalysisWorkflowErrorSerde.shape}}}
}}},
{name:"preview",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'array', item: {kind: 'ref', resolve: () => AiEvidencePreviewSerde.shape}}},{name:'Err',shape:{kind: 'ref', resolve: () => AnalysisWorkflowErrorSerde.shape}}]}}
}}}
]});


export function matrixContextMatchesDecision(input:MatrixContextInputV1,decision:MatrixContextDecisionV1):boolean{
 if(input.kind==='finish'){
  if(decision.kind!=='resolved')return false;if('Err' in decision.result)return true;const context=decision.result.Ok;
  return context.projectId===input.draft.projectId&&context.matrixId===input.draft.matrixId&&context.matrixRevision===input.draft.matrixRevision
   &&context.viewKind===input.draft.viewKind&&rustEqual(context.inputs,input.draft.inputs)&&context.title===rustTrim(input.draft.title)
   &&context.scopeNote===rustTrim(input.draft.scopeNote)&&rustEqual(context.evidenceAnchorIds,input.scope.map(([,id])=>id));
 }
 return decision.kind==='validated';
}
export function matrixEvidenceMatchesDecision(input:MatrixEvidenceInputV1,decision:MatrixEvidenceDecisionV1):boolean{
 if(input.kind==='sources'){
  if(decision.kind!=='preview')return false;if('Err' in decision.result)return true;const rows=decision.result.Ok;
  return rows.length===input.sources.length&&rows.every((row,index)=>{const source=input.sources[index];return source!==undefined
   &&row.anchorId===source.anchorId&&row.attachmentId===source.attachmentId&&row.contentSha256===source.contentSha256
   &&row.quoteExact===source.quoteExact&&row.paperTitle===source.paperTitle&&row.pageIndex===source.pageIndex&&row.pageLabel===source.pageLabel;});
 }
 return decision.kind==='validated';
}
