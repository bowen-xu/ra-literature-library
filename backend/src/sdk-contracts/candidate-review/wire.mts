import {referencePromotionIsBoundTo} from './reference.mts';
import {derivedPromotionIsBoundTo} from './derived.mts';
import {genericPromotionIsBoundTo} from './generic.mts';
/** Migrated from packages/workbench-native-sdk/src/candidate_review/wire.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";
import {type GenericPromotionInputV1, GenericPromotionInputV1Serde} from "./generic.mts";
import {type AcceptedReadingUnitV1, AcceptedReadingUnitV1Serde} from "../reading-units/accepted.mts";
import {type DerivedPromotionInputV1, DerivedPromotionInputV1Serde} from "./derived.mts";
import {type DerivedValidationInputV1, DerivedValidationInputV1Serde} from "../derived-view.mts";
import {type ReferencePromotionInputV1, ReferencePromotionInputV1Serde} from "./reference.mts";
import {type AiReviewDecisionDraft, AiReviewDecisionDraftSerde} from "@research-assistant/workbench-backend-sdk/candidate-review/contracts";
import {type GenericCandidateObservation, GenericCandidateObservationSerde} from "@research-assistant/workbench-backend-sdk/candidate-review/contracts";
import {type GenericPromotionPlanV1, GenericPromotionPlanV1Serde} from "./generic.mts";
import {type CandidateValidationError, CandidateValidationErrorSerde} from "@research-assistant/workbench-backend-sdk/candidate-contracts";
import {type AcceptedDerivedViewV1, AcceptedDerivedViewV1Serde} from "../derived-view.mts";
import {type ReferencePromotionPlanV1, ReferencePromotionPlanV1Serde} from "./reference.mts";

export type ReviewInputV1 =
  {readonly "kind": "genericPromotion"; readonly "input": GenericPromotionInputV1}
  | {readonly "kind": "readingUnitValidation"; readonly "ordinal": bigint; readonly "draft": AcceptedReadingUnitV1}
  | {readonly "kind": "derivedPromotion"; readonly "input": DerivedPromotionInputV1}
  | {readonly "kind": "derivedValidation"; readonly "input": DerivedValidationInputV1}
  | {readonly "kind": "referencePromotion"; readonly "input": ReferencePromotionInputV1}
  | {readonly "kind": "validateDraft"; readonly "draft": AiReviewDecisionDraft}
  | {readonly "kind": "replay"; readonly "draft": AiReviewDecisionDraft; readonly "existing": readonly [string, bigint, string, string]}
  | {readonly "kind": "candidate"; readonly "draft": AiReviewDecisionDraft; readonly "observation": GenericCandidateObservation}
  | {readonly "kind": "inspection"; readonly "inspected": boolean}
  | {readonly "kind": "projectMembership"; readonly "contains": boolean};

export const ReviewInputV1Serde: Serde<ReviewInputV1> = defineSerde<ReviewInputV1>({kind:'enum',tag:"kind",variants:[
{name:"genericPromotion",shape:{kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => GenericPromotionInputV1Serde.shape}}
}}},
{name:"readingUnitValidation",shape:{kind:'struct',denyUnknown:true,fields:{
  "ordinal": {shape: {kind: 'usize'}},
  "draft": {shape: {kind: 'ref', resolve: () => AcceptedReadingUnitV1Serde.shape}}
}}},
{name:"derivedPromotion",shape:{kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => DerivedPromotionInputV1Serde.shape}}
}}},
{name:"derivedValidation",shape:{kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => DerivedValidationInputV1Serde.shape}}
}}},
{name:"referencePromotion",shape:{kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => ReferencePromotionInputV1Serde.shape}}
}}},
{name:"validateDraft",shape:{kind:'struct',denyUnknown:true,fields:{
  "draft": {shape: {kind: 'ref', resolve: () => AiReviewDecisionDraftSerde.shape}}
}}},
{name:"replay",shape:{kind:'struct',denyUnknown:true,fields:{
  "draft": {shape: {kind: 'ref', resolve: () => AiReviewDecisionDraftSerde.shape}},
  "existing": {shape: {kind: 'tuple', items: [{kind: 'string'}, {kind: 'i64'}, {kind: 'string'}, {kind: 'string'}]}}
}}},
{name:"candidate",shape:{kind:'struct',denyUnknown:true,fields:{
  "draft": {shape: {kind: 'ref', resolve: () => AiReviewDecisionDraftSerde.shape}},
  "observation": {shape: {kind: 'ref', resolve: () => GenericCandidateObservationSerde.shape}}
}}},
{name:"inspection",shape:{kind:'struct',denyUnknown:true,fields:{
  "inspected": {shape: {kind: 'bool'}}
}}},
{name:"projectMembership",shape:{kind:'struct',denyUnknown:true,fields:{
  "contains": {shape: {kind: 'bool'}}
}}}
]});

export type ReviewDecisionV1 =
  {readonly "kind": "genericPromotion"; readonly "result": SerdeResult<GenericPromotionPlanV1, CandidateValidationError>}
  | {readonly "kind": "readingUnitValidation"; readonly "rejection": (CandidateValidationError | null)}
  | {readonly "kind": "derivedPromotion"; readonly "result": SerdeResult<AcceptedDerivedViewV1, CandidateValidationError>}
  | {readonly "kind": "derivedValidation"; readonly "rejection": (CandidateValidationError | null)}
  | {readonly "kind": "referencePromotion"; readonly "result": SerdeResult<ReferencePromotionPlanV1, CandidateValidationError>}
  | {readonly "kind": "validated"; readonly "rejection": (CandidateValidationError | null)}
  | {readonly "kind": "candidate"; readonly "result": SerdeResult<GenericReviewSemanticsV1, CandidateValidationError>};

export const ReviewDecisionV1Serde: Serde<ReviewDecisionV1> = defineSerde<ReviewDecisionV1>({kind:'enum',tag:"kind",variants:[
{name:"genericPromotion",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'ref', resolve: () => GenericPromotionPlanV1Serde.shape}},{name:'Err',shape:{kind: 'ref', resolve: () => CandidateValidationErrorSerde.shape}}]}}
}}},
{name:"readingUnitValidation",shape:{kind:'struct',denyUnknown:true,fields:{
  "rejection": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => CandidateValidationErrorSerde.shape}}}
}}},
{name:"derivedPromotion",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'ref', resolve: () => AcceptedDerivedViewV1Serde.shape}},{name:'Err',shape:{kind: 'ref', resolve: () => CandidateValidationErrorSerde.shape}}]}}
}}},
{name:"derivedValidation",shape:{kind:'struct',denyUnknown:true,fields:{
  "rejection": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => CandidateValidationErrorSerde.shape}}}
}}},
{name:"referencePromotion",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'ref', resolve: () => ReferencePromotionPlanV1Serde.shape}},{name:'Err',shape:{kind: 'ref', resolve: () => CandidateValidationErrorSerde.shape}}]}}
}}},
{name:"validated",shape:{kind:'struct',denyUnknown:true,fields:{
  "rejection": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => CandidateValidationErrorSerde.shape}}}
}}},
{name:"candidate",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'ref', resolve: () => GenericReviewSemanticsV1Serde.shape}},{name:'Err',shape:{kind: 'ref', resolve: () => CandidateValidationErrorSerde.shape}}]}}
}}}
]});

export interface GenericReviewSemanticsV1 {
  readonly "reviewState": string;
  readonly "provenance": (string | null);
  readonly "requiresInspection": boolean;
  readonly "requiresCitations": boolean;
}

export const GenericReviewSemanticsV1Serde: Serde<GenericReviewSemanticsV1> = defineSerde<GenericReviewSemanticsV1>({kind:'struct',denyUnknown:true,fields:{
  "reviewState": {shape: {kind: 'string'}},
  "provenance": {shape: {kind: 'option', item: {kind: 'string'}}},
  "requiresInspection": {shape: {kind: 'bool'}},
  "requiresCitations": {shape: {kind: 'bool'}}
}});



/** Original ReviewInputV1::matches_decision. */
export function reviewMatchesDecision(input:ReviewInputV1,decision:ReviewDecisionV1):boolean{
 if(input.kind==='genericPromotion'&&decision.kind==='genericPromotion')return 'Err' in decision.result||genericPromotionIsBoundTo(input.input,decision.result.Ok);
 if(input.kind==='readingUnitValidation'&&decision.kind==='readingUnitValidation')return true;
 if(input.kind==='derivedPromotion'&&decision.kind==='derivedPromotion')return 'Err' in decision.result||derivedPromotionIsBoundTo(input.input,decision.result.Ok);
 if(input.kind==='derivedValidation'&&decision.kind==='derivedValidation')return true;
 if(input.kind==='candidate'&&decision.kind==='candidate'){
  if('Err' in decision.result)return true;const value=decision.result.Ok;
  return(value.reviewState==='accepted_unchanged'&&value.provenance==='ai_accepted_unchanged')||(value.reviewState==='accepted_after_edit'&&value.provenance==='ai_accepted_after_edit')||(['rejected','deferred','needs_more_evidence'].includes(value.reviewState)&&value.provenance===null);
 }
 if(input.kind==='referencePromotion'&&decision.kind==='referencePromotion')return 'Err' in decision.result||referencePromotionIsBoundTo(decision.result.Ok,input.input);
 return ['validateDraft','replay','inspection','projectMembership'].includes(input.kind)&&decision.kind==='validated';
}
