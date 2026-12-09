import {type Term, TermSerde, type Concept, ConceptSerde} from '../concepts.mts';
/** Migrated from packages/workbench-native-sdk/src/knowledge_promotion/capture.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";
import {type NewConceptDetails, NewConceptDetailsSerde} from "../concepts.mts";
import {type TermUsage, TermUsageSerde} from "./models.mts";
import {type DefinitionClaim, DefinitionClaimSerde} from "./models.mts";

export type ConceptResolutionDraft =
  {readonly "kind": "create_new"; readonly "concept": NewConceptDetails; readonly "definitionStatement": (string | null)}
  | {readonly "kind": "link_existing"; readonly "conceptId": string; readonly "definitionStatement": (string | null)}
  | {readonly "kind": "unresolved"};

export const ConceptResolutionDraftSerde: Serde<ConceptResolutionDraft> = defineSerde<ConceptResolutionDraft>({kind:'enum',tag:"kind",variants:[
{name:"create_new",shape:{kind:'struct',denyUnknown:false,fields:{
  "concept": {shape: {kind: 'ref', resolve: () => NewConceptDetailsSerde.shape}},
  "definitionStatement": {shape: {kind: 'option', item: {kind: 'string'}}}
}}},
{name:"link_existing",shape:{kind:'struct',denyUnknown:false,fields:{
  "conceptId": {shape: {kind: 'string'}},
  "definitionStatement": {shape: {kind: 'option', item: {kind: 'string'}}}
}}},
{name:"unresolved",shape:{kind:'unit'},unit:true}
]});

export interface ConceptCaptureDraft {
  readonly "termText": string;
  readonly "language": (string | null);
  readonly "anchorId": string;
  readonly "usageText": string;
  readonly "resolution": ConceptResolutionDraft;
}

export const ConceptCaptureDraftSerde: Serde<ConceptCaptureDraft> = defineSerde<ConceptCaptureDraft>({kind:'struct',denyUnknown:false,fields:{
  "termText": {shape: {kind: 'string'}},
  "language": {shape: {kind: 'option', item: {kind: 'string'}}},
  "anchorId": {shape: {kind: 'string'}},
  "usageText": {shape: {kind: 'string'}},
  "resolution": {shape: {kind: 'ref', resolve: () => ConceptResolutionDraftSerde.shape}}
}});

export interface ConceptCaptureResult {
  readonly "term": Term;
  readonly "concept": (Concept | null);
  readonly "usage": TermUsage;
  readonly "definitionClaim": (DefinitionClaim | null);
}

export const ConceptCaptureResultSerde: Serde<ConceptCaptureResult> = defineSerde<ConceptCaptureResult>({kind:'struct',denyUnknown:false,fields:{
  "term": {shape: {kind: 'ref', resolve: () => TermSerde.shape}},
  "concept": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => ConceptSerde.shape}}, skipNone: true},
  "usage": {shape: {kind: 'ref', resolve: () => TermUsageSerde.shape}},
  "definitionClaim": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => DefinitionClaimSerde.shape}}, skipNone: true}
}});

export interface ConceptCapturePlanV1 {
  readonly "usageText": string;
  readonly "resolution": ConceptResolutionDraft;
}

export const ConceptCapturePlanV1Serde: Serde<ConceptCapturePlanV1> = defineSerde<ConceptCapturePlanV1>({kind:'struct',denyUnknown:true,fields:{
  "usageText": {shape: {kind: 'string'}},
  "resolution": {shape: {kind: 'ref', resolve: () => ConceptResolutionDraftSerde.shape}}
}});
