import type {AcceptedDerivedViewV1} from '../derived-view.mts';
import {rustEqual,rustTrim,jsonField} from '@research-assistant/workbench-backend-sdk/rust-values';
/** Migrated from packages/workbench-native-sdk/src/candidate_review/derived.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";
import {type DerivedResearchViewCandidatePayload, DerivedResearchViewCandidatePayloadSerde} from "../candidate-contracts/payloads.mts";
import {type AiMatrixSynthesisContext, AiMatrixSynthesisContextSerde} from "@research-assistant/workbench-backend-sdk/generation";

export interface DerivedPromotionInputV1 {
  readonly "view": DerivedResearchViewCandidatePayload;
  readonly "context": (AiMatrixSynthesisContext | null);
  readonly "projectId": (string | null);
  readonly "anchorsByKey": readonly (readonly [string, string])[];
  readonly "provenanceKind": string;
  readonly "providerId": string;
  readonly "modelId": string;
  readonly "generatedAt": string;
  readonly "candidateId": string;
  readonly "candidateRevision": bigint;
}

export const DerivedPromotionInputV1Serde: Serde<DerivedPromotionInputV1> = defineSerde<DerivedPromotionInputV1>({kind:'struct',denyUnknown:true,fields:{
  "view": {shape: {kind: 'ref', resolve: () => DerivedResearchViewCandidatePayloadSerde.shape}},
  "context": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => AiMatrixSynthesisContextSerde.shape}}},
  "projectId": {shape: {kind: 'option', item: {kind: 'string'}}},
  "anchorsByKey": {shape: {kind: 'array', item: {kind: 'tuple', items: [{kind: 'string'}, {kind: 'string'}]}}},
  "provenanceKind": {shape: {kind: 'string'}},
  "providerId": {shape: {kind: 'string'}},
  "modelId": {shape: {kind: 'string'}},
  "generatedAt": {shape: {kind: 'string'}},
  "candidateId": {shape: {kind: 'string'}},
  "candidateRevision": {shape: {kind: 'i64'}}
}});


export function derivedPromotionIsBoundTo(input:DerivedPromotionInputV1,plan:AcceptedDerivedViewV1):boolean{
 return input.context!==null&&plan.projectId===input.context.projectId&&rustEqual(plan.inputs,input.context.inputs)
  &&plan.viewKind===input.view.viewKind&&plan.title===input.view.title&&plan.scopeNote===input.view.scopeNote
  &&plan.providerId===input.providerId&&plan.modelId===input.modelId&&plan.generatedAt===input.generatedAt
  &&plan.candidateId===input.candidateId&&plan.candidateRevision===input.candidateRevision
  &&plan.provenanceKind===(input.provenanceKind==='ai_accepted_after_edit'?'ai_accepted_after_edit':'ai_suggestion')
  &&plan.items.length===input.view.items.length&&plan.items.every((stored,index)=>{const original=input.view.items[index];return original!==undefined
   &&stored.id===original.id&&stored.text===original.text&&stored.epistemicRole===original.epistemicRole&&stored.hasConflict===original.hasConflict
   &&stored.evidenceAnchorIds.length===original.evidenceItemIds.length&&stored.evidenceAnchorIds.every((anchor,ordinal)=>{
    const key=original.evidenceItemIds[ordinal];const bound=[...input.anchorsByKey].reverse().find(([candidate])=>candidate===key);return bound!==undefined&&bound[1]===anchor;});});
}
