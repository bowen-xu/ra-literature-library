/** Migrated from packages/workbench-native-sdk/src/candidate_contracts/template.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";
export interface TemplateField {
  readonly "id": string;
  readonly "title": string;
  readonly "question": string;
  readonly "claimIds": readonly (string)[];
  readonly "color": (string | null);
}

export const TemplateFieldSerde: Serde<TemplateField> = defineSerde<TemplateField>({kind:'struct',denyUnknown:true,fields:{
  "id": {shape: {kind: 'string'}},
  "title": {shape: {kind: 'string'}},
  "question": {shape: {kind: 'string'}},
  "claimIds": {shape: {kind: 'array', item: {kind: 'string'}}},
  "color": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true, default: null}
}});

export type PaperTemplateRef =
  {readonly "portraitCandidateId": string; readonly "portraitRevision": bigint}
  | {readonly "templateResourceId": string; readonly "templateResourceRevision": bigint};

export const PaperTemplateRefSerde: Serde<PaperTemplateRef> = defineSerde<PaperTemplateRef>({kind:'enum',untagged:true,variants:[
{name:"Legacy",shape:{kind:'struct',denyUnknown:true,fields:{
  "portraitCandidateId": {shape: {kind: 'string'}},
  "portraitRevision": {shape: {kind: 'i64'}}
}}},
{name:"Resource",shape:{kind:'struct',denyUnknown:true,fields:{
  "templateResourceId": {shape: {kind: 'string'}},
  "templateResourceRevision": {shape: {kind: 'i64'}}
}}}
]});

export interface PaperTemplateSnapshot {
  readonly "reference": PaperTemplateRef;
  readonly "fields": readonly (TemplateField)[];
}


const templateWire:Shape={kind:'struct',denyUnknown:true,fields:{
 portraitCandidateId:{shape:{kind:'option',item:{kind:'string'}},skipNone:true},portraitRevision:{shape:{kind:'option',item:{kind:'i64'}},skipNone:true},
 templateResourceId:{shape:{kind:'option',item:{kind:'string'}},skipNone:true},templateResourceRevision:{shape:{kind:'option',item:{kind:'i64'}},skipNone:true},
 fields:{shape:{kind:'array',item:{kind:'ref',resolve:()=>TemplateFieldSerde.shape}}}
}};
export const PaperTemplateSnapshotSerde: Serde<PaperTemplateSnapshot> = defineSerde<PaperTemplateSnapshot>({kind:'transform',shape:templateWire,
 decode(value){const v=value as {portraitCandidateId:string|null;portraitRevision:bigint|null;templateResourceId:string|null;templateResourceRevision:bigint|null;fields:readonly TemplateField[]};
  if(v.portraitCandidateId!==null&&v.portraitRevision!==null&&v.templateResourceId===null&&v.templateResourceRevision===null)
   return {reference:{portraitCandidateId:v.portraitCandidateId,portraitRevision:v.portraitRevision},fields:v.fields};
  if(v.portraitCandidateId===null&&v.portraitRevision===null&&v.templateResourceId!==null&&v.templateResourceRevision!==null)
   return {reference:{templateResourceId:v.templateResourceId,templateResourceRevision:v.templateResourceRevision},fields:v.fields};
  throw new Error('template snapshot requires exactly one complete identity');
 },encode(value){const v=value as PaperTemplateSnapshot;return {...v.reference,fields:v.fields};}
});
export function paperTemplateRefId(value:PaperTemplateRef):string{return 'portraitCandidateId' in value?value.portraitCandidateId:value.templateResourceId;}
export function paperTemplateRefRevision(value:PaperTemplateRef):bigint{return 'portraitRevision' in value?value.portraitRevision:value.templateResourceRevision;}

export interface AiReadingProfileRef {
  readonly "profileId": string;
  readonly "profileVersion": bigint;
}

export const AiReadingProfileRefSerde: Serde<AiReadingProfileRef> = defineSerde<AiReadingProfileRef>({kind:'struct',denyUnknown:true,fields:{
  "profileId": {shape: {kind: 'string'}},
  "profileVersion": {shape: {kind: 'i64'}}
}});

export interface AiOverviewProfileContext {
  readonly "paperTemplate": (PaperTemplateSnapshot | null);
  readonly "paperId": string;
  readonly "selectionRevision": bigint;
  readonly "profileRefs": readonly (AiReadingProfileRef)[];
  readonly "fieldKinds": readonly (string)[];
}

export const AiOverviewProfileContextSerde: Serde<AiOverviewProfileContext> = defineSerde<AiOverviewProfileContext>({kind:'struct',denyUnknown:false,fields:{
  "paperTemplate": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => PaperTemplateSnapshotSerde.shape}}, skipNone: true},
  "paperId": {shape: {kind: 'string'}},
  "selectionRevision": {shape: {kind: 'i64'}},
  "profileRefs": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => AiReadingProfileRefSerde.shape}}},
  "fieldKinds": {shape: {kind: 'array', item: {kind: 'string'}}}
}});
