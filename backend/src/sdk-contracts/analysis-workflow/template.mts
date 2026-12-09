import {paperTemplateRefRevision} from '../candidate-contracts/template.mts';
import {rustEqual,rustTrim,jsonField} from '@research-assistant/workbench-backend-sdk/rust-values';
/** Migrated from packages/workbench-native-sdk/src/analysis_workflow/template.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";
import {type PaperTemplateRef, PaperTemplateRefSerde} from "../candidate-contracts/template.mts";
import {type AiOverviewProfileContext, AiOverviewProfileContextSerde} from "../candidate-contracts/template.mts";
import {type AnalysisWorkflowError, AnalysisWorkflowErrorSerde} from "../analysis-workflow.mts";

export type TemplateInputV1 =
  {readonly "kind": "legacyAvailability"; readonly "managedResources": boolean}
  | {readonly "kind": "legacyIdentity"; readonly "reference": PaperTemplateRef; readonly "latest": (readonly [string, bigint] | null)}
  | {readonly "kind": "legacyContent"; readonly "paperId": string; readonly "reference": PaperTemplateRef; readonly "currentRevision": bigint; readonly "evidence": readonly (TemplateEvidenceV1)[]; readonly "revisions": readonly (TemplateRevisionV1)[]}
  | {readonly "kind": "resourceBinding"; readonly "reference": PaperTemplateRef; readonly "selectionRevision": bigint; readonly "binding": (readonly [string, bigint] | null)}
  | {readonly "kind": "resourceContent"; readonly "paperId": string; readonly "reference": PaperTemplateRef; readonly "selectionRevision": bigint; readonly "raw": string};

export const TemplateInputV1Serde: Serde<TemplateInputV1> = defineSerde<TemplateInputV1>({kind:'enum',tag:"kind",variants:[
{name:"legacyAvailability",shape:{kind:'struct',denyUnknown:true,fields:{
  "managedResources": {shape: {kind: 'bool'}}
}}},
{name:"legacyIdentity",shape:{kind:'struct',denyUnknown:true,fields:{
  "reference": {shape: {kind: 'ref', resolve: () => PaperTemplateRefSerde.shape}},
  "latest": {shape: {kind: 'option', item: {kind: 'tuple', items: [{kind: 'string'}, {kind: 'i64'}]}}}
}}},
{name:"legacyContent",shape:{kind:'struct',denyUnknown:true,fields:{
  "paperId": {shape: {kind: 'string'}},
  "reference": {shape: {kind: 'ref', resolve: () => PaperTemplateRefSerde.shape}},
  "currentRevision": {shape: {kind: 'i64'}},
  "evidence": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => TemplateEvidenceV1Serde.shape}}},
  "revisions": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => TemplateRevisionV1Serde.shape}}}
}}},
{name:"resourceBinding",shape:{kind:'struct',denyUnknown:true,fields:{
  "reference": {shape: {kind: 'ref', resolve: () => PaperTemplateRefSerde.shape}},
  "selectionRevision": {shape: {kind: 'i64'}},
  "binding": {shape: {kind: 'option', item: {kind: 'tuple', items: [{kind: 'string'}, {kind: 'i64'}]}}}
}}},
{name:"resourceContent",shape:{kind:'struct',denyUnknown:true,fields:{
  "paperId": {shape: {kind: 'string'}},
  "reference": {shape: {kind: 'ref', resolve: () => PaperTemplateRefSerde.shape}},
  "selectionRevision": {shape: {kind: 'i64'}},
  "raw": {shape: {kind: 'string'}}
}}}
]});

export interface TemplateEvidenceV1 {
  readonly "paperId": string;
  readonly "currentAnchorStatus": string;
}

export const TemplateEvidenceV1Serde: Serde<TemplateEvidenceV1> = defineSerde<TemplateEvidenceV1>({kind:'struct',denyUnknown:true,fields:{
  "paperId": {shape: {kind: 'string'}},
  "currentAnchorStatus": {shape: {kind: 'string'}}
}});

export interface TemplateRevisionV1 {
  readonly "revision": bigint;
  readonly "payload": JsonValue;
}

export const TemplateRevisionV1Serde: Serde<TemplateRevisionV1> = defineSerde<TemplateRevisionV1>({kind:'struct',denyUnknown:true,fields:{
  "revision": {shape: {kind: 'i64'}},
  "payload": {shape: {kind: 'json'}}
}});

export type TemplateDecisionV1 =
  {readonly "kind": "verified"; }
  | {readonly "kind": "resolved"; readonly "profile": AiOverviewProfileContext}
  | {readonly "kind": "rejected"; readonly "error": AnalysisWorkflowError};

export const TemplateDecisionV1Serde: Serde<TemplateDecisionV1> = defineSerde<TemplateDecisionV1>({kind:'enum',tag:"kind",variants:[
{name:"verified",shape:{kind:'struct',denyUnknown:true,fields:{

}}},
{name:"resolved",shape:{kind:'struct',denyUnknown:true,fields:{
  "profile": {shape: {kind: 'ref', resolve: () => AiOverviewProfileContextSerde.shape}}
}}},
{name:"rejected",shape:{kind:'struct',denyUnknown:true,fields:{
  "error": {shape: {kind: 'ref', resolve: () => AnalysisWorkflowErrorSerde.shape}}
}}}
]});


export function templateMatchesDecision(input:TemplateInputV1,decision:TemplateDecisionV1):boolean{
 if(decision.kind==='rejected')return true;
 if(['legacyAvailability','legacyIdentity','resourceBinding'].includes(input.kind))return decision.kind==='verified';
 if(decision.kind!=='resolved')return false;
 if(input.kind==='legacyContent')return decision.profile.paperId===input.paperId&&decision.profile.selectionRevision===paperTemplateRefRevision(input.reference)
   &&decision.profile.paperTemplate!==null&&rustEqual(decision.profile.paperTemplate.reference,input.reference);
 if(input.kind==='resourceContent')return decision.profile.paperId===input.paperId&&decision.profile.selectionRevision===input.selectionRevision
   &&decision.profile.paperTemplate!==null&&rustEqual(decision.profile.paperTemplate.reference,input.reference);
 return false;
}
