/** Migrated from packages/workbench-native-sdk/src/knowledge_promotion/identity.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";

export interface ConceptIdentitySummary {
  readonly "id": string;
  readonly "label": string;
  readonly "revision": bigint;
  readonly "termCount": bigint;
  readonly "definitionCount": bigint;
  readonly "sourceCount": bigint;
}

export const ConceptIdentitySummarySerde: Serde<ConceptIdentitySummary> = defineSerde<ConceptIdentitySummary>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "label": {shape: {kind: 'string'}},
  "revision": {shape: {kind: 'i64'}},
  "termCount": {shape: {kind: 'i64'}},
  "definitionCount": {shape: {kind: 'i64'}},
  "sourceCount": {shape: {kind: 'i64'}}
}});

export interface ConceptMergeImpact {
  readonly "survivor": ConceptIdentitySummary;
  readonly "sources": readonly (ConceptIdentitySummary)[];
  readonly "affectedRelationIds": readonly (string)[];
}

export const ConceptMergeImpactSerde: Serde<ConceptMergeImpact> = defineSerde<ConceptMergeImpact>({kind:'struct',denyUnknown:false,fields:{
  "survivor": {shape: {kind: 'ref', resolve: () => ConceptIdentitySummarySerde.shape}},
  "sources": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => ConceptIdentitySummarySerde.shape}}},
  "affectedRelationIds": {shape: {kind: 'array', item: {kind: 'string'}}}
}});

export interface ConceptMergeSourceDraft {
  readonly "id": string;
  readonly "expectedRevision": bigint;
}

export const ConceptMergeSourceDraftSerde: Serde<ConceptMergeSourceDraft> = defineSerde<ConceptMergeSourceDraft>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "expectedRevision": {shape: {kind: 'i64'}}
}});

export interface ConceptMergeDraft {
  readonly "survivorId": string;
  readonly "survivorExpectedRevision": bigint;
  readonly "sources": readonly (ConceptMergeSourceDraft)[];
  readonly "rationale": string;
}

export const ConceptMergeDraftSerde: Serde<ConceptMergeDraft> = defineSerde<ConceptMergeDraft>({kind:'struct',denyUnknown:false,fields:{
  "survivorId": {shape: {kind: 'string'}},
  "survivorExpectedRevision": {shape: {kind: 'i64'}},
  "sources": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => ConceptMergeSourceDraftSerde.shape}}},
  "rationale": {shape: {kind: 'string'}}
}});

export interface ConceptSplitDraft {
  readonly "mergeEventId": string;
  readonly "sourceConceptIds": readonly (string)[];
  readonly "rationale": string;
}

export const ConceptSplitDraftSerde: Serde<ConceptSplitDraft> = defineSerde<ConceptSplitDraft>({kind:'struct',denyUnknown:false,fields:{
  "mergeEventId": {shape: {kind: 'string'}},
  "sourceConceptIds": {shape: {kind: 'array', item: {kind: 'string'}}},
  "rationale": {shape: {kind: 'string'}}
}});

export interface ConceptIdentityEvent {
  readonly "id": string;
  readonly "operation": string;
  readonly "survivor": ConceptIdentitySummary;
  readonly "sources": readonly (ConceptIdentitySummary)[];
  readonly "affectedRelationIds": readonly (string)[];
  readonly "activeSourceIds": readonly (string)[];
  readonly "rationale": string;
  readonly "createdAt": string;
}

export const ConceptIdentityEventSerde: Serde<ConceptIdentityEvent> = defineSerde<ConceptIdentityEvent>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "operation": {shape: {kind: 'string'}},
  "survivor": {shape: {kind: 'ref', resolve: () => ConceptIdentitySummarySerde.shape}},
  "sources": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => ConceptIdentitySummarySerde.shape}}},
  "affectedRelationIds": {shape: {kind: 'array', item: {kind: 'string'}}},
  "activeSourceIds": {shape: {kind: 'array', item: {kind: 'string'}}},
  "rationale": {shape: {kind: 'string'}},
  "createdAt": {shape: {kind: 'string'}}
}});

export type IdentityRequestV1 =
  {readonly "kind": "preview"; readonly "draft": ConceptMergeDraft}
  | {readonly "kind": "merge"; readonly "draft": ConceptMergeDraft}
  | {readonly "kind": "split"; readonly "draft": ConceptSplitDraft}
  | {readonly "kind": "list"; };

export const IdentityRequestV1Serde: Serde<IdentityRequestV1> = defineSerde<IdentityRequestV1>({kind:'enum',tag:"kind",variants:[
{name:"preview",shape:{kind:'struct',denyUnknown:true,fields:{
  "draft": {shape: {kind: 'ref', resolve: () => ConceptMergeDraftSerde.shape}}
}}},
{name:"merge",shape:{kind:'struct',denyUnknown:true,fields:{
  "draft": {shape: {kind: 'ref', resolve: () => ConceptMergeDraftSerde.shape}}
}}},
{name:"split",shape:{kind:'struct',denyUnknown:true,fields:{
  "draft": {shape: {kind: 'ref', resolve: () => ConceptSplitDraftSerde.shape}}
}}},
{name:"list",shape:{kind:'struct',denyUnknown:true,fields:{

}}}
]});

export type IdentityOutputV1 =
  {readonly "kind": "impact"; readonly "impact": ConceptMergeImpact}
  | {readonly "kind": "event"; readonly "event": ConceptIdentityEvent}
  | {readonly "kind": "events"; readonly "events": readonly (ConceptIdentityEvent)[]};

export const IdentityOutputV1Serde: Serde<IdentityOutputV1> = defineSerde<IdentityOutputV1>({kind:'enum',tag:"kind",variants:[
{name:"impact",shape:{kind:'struct',denyUnknown:true,fields:{
  "impact": {shape: {kind: 'ref', resolve: () => ConceptMergeImpactSerde.shape}}
}}},
{name:"event",shape:{kind:'struct',denyUnknown:true,fields:{
  "event": {shape: {kind: 'ref', resolve: () => ConceptIdentityEventSerde.shape}}
}}},
{name:"events",shape:{kind:'struct',denyUnknown:true,fields:{
  "events": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => ConceptIdentityEventSerde.shape}}}
}}}
]});
