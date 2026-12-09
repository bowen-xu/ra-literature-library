import {decodeJsonValue} from '@research-assistant/workbench-backend-sdk/json-wire';
import {ReferenceMetadataFieldSerde,ReferenceRecordDraftSerde} from '../reference-records.mts';
import {rustEqual,rustTrim} from '@research-assistant/workbench-backend-sdk/rust-values';
import {writeShape} from '@research-assistant/workbench-backend-sdk/serde';
/** Migrated from packages/workbench-native-sdk/src/candidate_review/reference.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";
import {type ReferenceRecordCandidatePayload, ReferenceRecordCandidatePayloadSerde} from "../candidate-contracts/payloads.mts";
import {type ReferenceRecordPlanV1, ReferenceRecordPlanV1Serde} from "../reference-records.mts";

export interface ReferencePromotionSourceV1 {
  readonly "paperId": string;
  readonly "anchorId": string;
  readonly "relationKind": string;
}

export const ReferencePromotionSourceV1Serde: Serde<ReferencePromotionSourceV1> = defineSerde<ReferencePromotionSourceV1>({kind:'struct',denyUnknown:true,fields:{
  "paperId": {shape: {kind: 'string'}},
  "anchorId": {shape: {kind: 'string'}},
  "relationKind": {shape: {kind: 'string'}}
}});

export interface ReferencePromotionInputV1 {
  readonly "reference": ReferenceRecordCandidatePayload;
  readonly "sources": readonly (ReferencePromotionSourceV1)[];
  readonly "provenanceKind": string;
  readonly "candidateId": string;
  readonly "candidateRevision": bigint;
}

export const ReferencePromotionInputV1Serde: Serde<ReferencePromotionInputV1> = defineSerde<ReferencePromotionInputV1>({kind:'struct',denyUnknown:true,fields:{
  "reference": {shape: {kind: 'ref', resolve: () => ReferenceRecordCandidatePayloadSerde.shape}},
  "sources": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => ReferencePromotionSourceV1Serde.shape}}},
  "provenanceKind": {shape: {kind: 'string'}},
  "candidateId": {shape: {kind: 'string'}},
  "candidateRevision": {shape: {kind: 'i64'}}
}});

export interface ReferencePromotionPlanV1 {
  readonly "record": ReferenceRecordPlanV1;
  readonly "provenanceKind": string;
  readonly "candidateId": string;
  readonly "candidateRevision": bigint;
}

export const ReferencePromotionPlanV1Serde: Serde<ReferencePromotionPlanV1> = defineSerde<ReferencePromotionPlanV1>({kind:'struct',denyUnknown:true,fields:{
  "record": {shape: {kind: 'ref', resolve: () => ReferenceRecordPlanV1Serde.shape}},
  "provenanceKind": {shape: {kind: 'string'}},
  "candidateId": {shape: {kind: 'string'}},
  "candidateRevision": {shape: {kind: 'i64'}}
}});

export function referencePromotionIsBoundTo(plan:ReferencePromotionPlanV1,input:ReferencePromotionInputV1):boolean{
 const draft=plan.record.draft,source=input.sources.find(source=>source.relationKind==='direct_quote');
 return plan.candidateId===input.candidateId&&plan.candidateRevision===input.candidateRevision&&plan.provenanceKind===input.provenanceKind
  &&['ai_accepted_unchanged','ai_accepted_after_edit'].includes(plan.provenanceKind)&&source!==undefined
  &&source.paperId===draft.citingPaperId&&source.anchorId===draft.sourceAnchorId&&draft.id===null&&draft.expectedRevision===null
  &&draft.rawText===input.reference.rawText&&['parsed','unparsed'].includes(draft.parseState)
  &&draft.fields.length===input.reference.fields.length&&draft.fields.every((stored,index)=>{const original=input.reference.fields[index];return original!==undefined&&stored.name===original.name&&stored.value===original.value;})
  &&draft.identityState==='unverified'&&draft.matchedItemId===null&&draft.semanticState==='unreviewed'
  &&draft.usageKind===null&&draft.usageAnchorId===null&&draft.usageSummary.length===0&&draft.changeReason==='accepted_ai_candidate'
  &&plan.record.rawText===rustTrim(draft.rawText)&&plan.record.usageSummary.length===0&&plan.record.changeReason===draft.changeReason
  &&referenceStoredFieldsMatch(plan)&&referencePromotionSnapshotMatches(plan);
}
function referenceStoredFieldsMatch(plan:ReferencePromotionPlanV1):boolean{
 try{return rustEqual(defineSerde({kind:'array',item:{kind:'ref',resolve:()=>ReferenceMetadataFieldSerde.shape}}).decode(new TextEncoder().encode(plan.record.fieldsJson)),plan.record.draft.fields);}catch{return false;}
}
export function referencePromotionSnapshotMatches(plan:ReferencePromotionPlanV1):boolean{
 try{return rustEqual(decodeJsonValue(new TextEncoder().encode(plan.record.snapshotJson)),{record:writeShape(ReferenceRecordDraftSerde.shape,plan.record.draft),acceptedFrom:{candidateId:plan.candidateId,candidateRevision:plan.candidateRevision}});}catch{return false;}
}
