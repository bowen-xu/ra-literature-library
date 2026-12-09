import {rustEqual,rustTrim,jsonField} from '@research-assistant/workbench-backend-sdk/rust-values';
/** Migrated from packages/workbench-native-sdk/src/knowledge_promotion/relation.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";
import {type RelationNodeSummary, RelationNodeSummarySerde} from "./models.mts";

export interface RelationNodeRef {
  readonly "kind": string;
  readonly "id": string;
}

export const RelationNodeRefSerde: Serde<RelationNodeRef> = defineSerde<RelationNodeRef>({kind:'struct',denyUnknown:false,fields:{
  "kind": {shape: {kind: 'string'}},
  "id": {shape: {kind: 'string'}}
}});

export interface RelationAssertionDraft {
  readonly "id": (string | null);
  readonly "projectId": (string | null);
  readonly "subject": RelationNodeRef;
  readonly "predicateKind": string;
  readonly "object": RelationNodeRef;
  readonly "scopeNote": string;
  readonly "anchorId": (string | null);
  readonly "evidenceStance": (string | null);
  readonly "evidenceRationale": (string | null);
  readonly "expectedRevision": (bigint | null);
  readonly "changeReason": (string | null);
}

export const RelationAssertionDraftSerde: Serde<RelationAssertionDraft> = defineSerde<RelationAssertionDraft>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'option', item: {kind: 'string'}}},
  "projectId": {shape: {kind: 'option', item: {kind: 'string'}}},
  "subject": {shape: {kind: 'ref', resolve: () => RelationNodeRefSerde.shape}},
  "predicateKind": {shape: {kind: 'string'}},
  "object": {shape: {kind: 'ref', resolve: () => RelationNodeRefSerde.shape}},
  "scopeNote": {shape: {kind: 'string'}},
  "anchorId": {shape: {kind: 'option', item: {kind: 'string'}}},
  "evidenceStance": {shape: {kind: 'option', item: {kind: 'string'}}},
  "evidenceRationale": {shape: {kind: 'option', item: {kind: 'string'}}},
  "expectedRevision": {shape: {kind: 'option', item: {kind: 'i64'}}},
  "changeReason": {shape: {kind: 'option', item: {kind: 'string'}}}
}});

export interface RelationAssertion {
  readonly "id": string;
  readonly "projectId": (string | null);
  readonly "projectTitle": (string | null);
  readonly "subject": RelationNodeSummary;
  readonly "predicateKind": string;
  readonly "object": RelationNodeSummary;
  readonly "scopeNote": string;
  readonly "provenanceKind": string;
  readonly "epistemicRole": string;
  readonly "revision": bigint;
  readonly "evidenceCount": bigint;
  readonly "createdAt": string;
  readonly "updatedAt": string;
}

export const RelationAssertionSerde: Serde<RelationAssertion> = defineSerde<RelationAssertion>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "projectId": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "projectTitle": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "subject": {shape: {kind: 'ref', resolve: () => RelationNodeSummarySerde.shape}},
  "predicateKind": {shape: {kind: 'string'}},
  "object": {shape: {kind: 'ref', resolve: () => RelationNodeSummarySerde.shape}},
  "scopeNote": {shape: {kind: 'string'}},
  "provenanceKind": {shape: {kind: 'string'}},
  "epistemicRole": {shape: {kind: 'string'}},
  "revision": {shape: {kind: 'i64'}},
  "evidenceCount": {shape: {kind: 'i64'}},
  "createdAt": {shape: {kind: 'string'}},
  "updatedAt": {shape: {kind: 'string'}}
}});

export type RelationNodeKindV1 =
  "concept"
  | "definition_claim"
  | "reading_unit"
  | "paper"
  | "note_page";

export const RelationNodeKindV1Serde: Serde<RelationNodeKindV1> = defineSerde<RelationNodeKindV1>({kind:'enum',variants:[
{name:"concept",shape:{kind:'unit'},unit:true},
{name:"definition_claim",shape:{kind:'unit'},unit:true},
{name:"reading_unit",shape:{kind:'unit'},unit:true},
{name:"paper",shape:{kind:'unit'},unit:true},
{name:"note_page",shape:{kind:'unit'},unit:true}
]});

export interface RelationDraftFactsV1 {
  readonly "predicateKind": string;
  readonly "scopeCharacters": bigint;
  readonly "reasonCharacters": (bigint | null);
  readonly "rationaleCharacters": (bigint | null);
  readonly "anchorPresent": boolean;
  readonly "evidenceStance": (string | null);
  readonly "rationaleIsEmpty": boolean;
}

export const RelationDraftFactsV1Serde: Serde<RelationDraftFactsV1> = defineSerde<RelationDraftFactsV1>({kind:'struct',denyUnknown:true,fields:{
  "predicateKind": {shape: {kind: 'string'}},
  "scopeCharacters": {shape: {kind: 'usize'}},
  "reasonCharacters": {shape: {kind: 'option', item: {kind: 'usize'}}},
  "rationaleCharacters": {shape: {kind: 'option', item: {kind: 'usize'}}},
  "anchorPresent": {shape: {kind: 'bool'}},
  "evidenceStance": {shape: {kind: 'option', item: {kind: 'string'}}},
  "rationaleIsEmpty": {shape: {kind: 'bool'}}
}});

export interface RelationSearchPlanV1 {
  readonly "kinds": readonly [RelationNodeKindV1, RelationNodeKindV1, RelationNodeKindV1, RelationNodeKindV1, RelationNodeKindV1];
  readonly "finalLimit": bigint;
}

export const RelationSearchPlanV1Serde: Serde<RelationSearchPlanV1> = defineSerde<RelationSearchPlanV1>({kind:'struct',denyUnknown:true,fields:{
  "kinds": {shape: {kind: 'tuple', items: [{kind: 'ref', resolve: () => RelationNodeKindV1Serde.shape}, {kind: 'ref', resolve: () => RelationNodeKindV1Serde.shape}, {kind: 'ref', resolve: () => RelationNodeKindV1Serde.shape}, {kind: 'ref', resolve: () => RelationNodeKindV1Serde.shape}, {kind: 'ref', resolve: () => RelationNodeKindV1Serde.shape}]}},
  "finalLimit": {shape: {kind: 'usize'}}
}});

export type RelationRevisionRejectionV1 =
  {readonly "kind": "newExpectedRevision"}
  | {readonly "kind": "missingExpectedRevision"}
  | {readonly "kind": "conflict"; readonly "currentRevision": bigint};

export const RelationRevisionRejectionV1Serde: Serde<RelationRevisionRejectionV1> = defineSerde<RelationRevisionRejectionV1>({kind:'enum',tag:"kind",variants:[
{name:"newExpectedRevision",shape:{kind:'unit'},unit:true},
{name:"missingExpectedRevision",shape:{kind:'unit'},unit:true},
{name:"conflict",shape:{kind:'struct',denyUnknown:true,fields:{
  "currentRevision": {shape: {kind: 'i64'}}
}}}
]});


export function relationNodeKindAsString(kind:RelationNodeKindV1):string{return kind;}
export function observeRelationDraft(draft:RelationAssertionDraft):RelationDraftFactsV1{
 const count=(value:string|null)=>value===null?null:BigInt([...value].length);
 return {predicateKind:[...draft.predicateKind].slice(0,64).join(''),scopeCharacters:BigInt([...draft.scopeNote].length),
  reasonCharacters:count(draft.changeReason),rationaleCharacters:count(draft.evidenceRationale),anchorPresent:draft.anchorId!==null,
  evidenceStance:draft.evidenceStance===null?null:[...draft.evidenceStance].slice(0,64).join(''),rationaleIsEmpty:draft.evidenceRationale===null||rustTrim(draft.evidenceRationale)===''};
}

/** Original RelationNodeKindV1::as_str literal mapping. */
export function relationNodeKindV1AsStr(value: RelationNodeKindV1): string {
  if (value === "concept") return "concept";
  if (value === "definition_claim") return "definition_claim";
  if (value === "reading_unit") return "reading_unit";
  if (value === "paper") return "paper";
  if (value === "note_page") return "note_page";
  throw new Error('invalid RelationNodeKindV1');
}
