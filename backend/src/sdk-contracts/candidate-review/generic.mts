import {rustEqual,rustTrim,jsonField} from '@research-assistant/workbench-backend-sdk/rust-values';
/** Migrated from packages/workbench-native-sdk/src/candidate_review/generic.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";
import {type AcceptedReadingUnitV1, AcceptedReadingUnitV1Serde} from "../reading-units/accepted.mts";

export interface GenericPromotionInputV1 {
  readonly "payload": JsonValue;
  readonly "readingUnitTitle": (string | null);
  readonly "projectId": (string | null);
  readonly "paperId": string;
  readonly "anchorIds": readonly (string)[];
  readonly "provenanceKind": string;
  readonly "candidateId": string;
  readonly "candidateRevision": bigint;
}

export const GenericPromotionInputV1Serde: Serde<GenericPromotionInputV1> = defineSerde<GenericPromotionInputV1>({kind:'struct',denyUnknown:true,fields:{
  "payload": {shape: {kind: 'json'}},
  "readingUnitTitle": {shape: {kind: 'option', item: {kind: 'string'}}},
  "projectId": {shape: {kind: 'option', item: {kind: 'string'}}},
  "paperId": {shape: {kind: 'string'}},
  "anchorIds": {shape: {kind: 'array', item: {kind: 'string'}}},
  "provenanceKind": {shape: {kind: 'string'}},
  "candidateId": {shape: {kind: 'string'}},
  "candidateRevision": {shape: {kind: 'i64'}}
}});

export type GenericPromotionPlanV1 =
  {readonly "kind": "portrait"; readonly "candidateId": string; readonly "candidateRevision": bigint}
  | {readonly "kind": "readingUnits"; readonly "units": readonly (AcceptedReadingUnitV1)[]};

export const GenericPromotionPlanV1Serde: Serde<GenericPromotionPlanV1> = defineSerde<GenericPromotionPlanV1>({kind:'enum',tag:"kind",variants:[
{name:"portrait",shape:{kind:'struct',denyUnknown:true,fields:{
  "candidateId": {shape: {kind: 'string'}},
  "candidateRevision": {shape: {kind: 'i64'}}
}}},
{name:"readingUnits",shape:{kind:'struct',denyUnknown:true,fields:{
  "units": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => AcceptedReadingUnitV1Serde.shape}}}
}}}
]});


export function genericPromotionIsBoundTo(input:GenericPromotionInputV1,plan:GenericPromotionPlanV1):boolean{
 const kind=jsonField(input.payload,'kind');
 if(plan.kind==='portrait')return kind==='paper_portrait_v1'&&plan.candidateId===input.candidateId&&plan.candidateRevision===input.candidateRevision;
 let kinds:string[];
 if(kind==='selection_explanation_v1')kinds=['other'];
 else if(kind==='paper_overview_unit_v1'){
  const fields=jsonField(input.payload,'fields');if(!Array.isArray(fields)||jsonField(input.payload,'paperTemplate')!==null)return false;
  kinds=fields.filter(field=>{const statements=jsonField(field,'statements');return Array.isArray(statements)&&statements.length!==0;})
   .map(field=>jsonField(field,'field')).filter((field):field is string=>typeof field==='string');
 }else return false;
 return plan.units.length!==0&&plan.units.length===kinds.length&&plan.units.every((unit,index)=>unit.projectId===input.projectId
  &&unit.paperId===input.paperId&&unit.unitKind===kinds[index]&&rustEqual(unit.anchorIds,input.anchorIds)&&unit.provenanceKind===input.provenanceKind
  &&unit.candidateId===input.candidateId&&unit.candidateRevision===input.candidateRevision);
}
