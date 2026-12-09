/** Migrated from packages/workbench-native-sdk/src/derived_view.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";
import {type DerivedViewInputRef, DerivedViewInputRefSerde} from "@research-assistant/workbench-backend-sdk/generation";
import {type EvidenceMatrixCellDraft, EvidenceMatrixCellDraftSerde} from "@research-assistant/workbench-backend-sdk/evidence-matrix";

export interface DerivedViewItem {
  readonly "id": string;
  readonly "text": string;
  readonly "epistemicRole": string;
  readonly "evidenceAnchorIds": readonly (string)[];
  readonly "hasConflict": boolean;
}

export const DerivedViewItemSerde: Serde<DerivedViewItem> = defineSerde<DerivedViewItem>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "text": {shape: {kind: 'string'}},
  "epistemicRole": {shape: {kind: 'string'}},
  "evidenceAnchorIds": {shape: {kind: 'array', item: {kind: 'string'}}},
  "hasConflict": {shape: {kind: 'bool'}}
}});

export interface DerivedResearchViewDraft {
  readonly "id": (string | null);
  readonly "projectId": string;
  readonly "viewKind": string;
  readonly "title": string;
  readonly "scopeNote": string;
  readonly "inputs": readonly (DerivedViewInputRef)[];
  readonly "items": readonly (DerivedViewItem)[];
  readonly "reviewState": string;
  readonly "expectedRevision": (bigint | null);
  readonly "changeReason": string;
}

export const DerivedResearchViewDraftSerde: Serde<DerivedResearchViewDraft> = defineSerde<DerivedResearchViewDraft>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'option', item: {kind: 'string'}}},
  "projectId": {shape: {kind: 'string'}},
  "viewKind": {shape: {kind: 'string'}},
  "title": {shape: {kind: 'string'}},
  "scopeNote": {shape: {kind: 'string'}, default: ''},
  "inputs": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => DerivedViewInputRefSerde.shape}}},
  "items": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => DerivedViewItemSerde.shape}}},
  "reviewState": {shape: {kind: 'string'}},
  "expectedRevision": {shape: {kind: 'option', item: {kind: 'i64'}}},
  "changeReason": {shape: {kind: 'string'}}
}});

export interface AcceptedDerivedViewV1 {
  readonly "projectId": string;
  readonly "viewKind": string;
  readonly "title": string;
  readonly "scopeNote": string;
  readonly "inputs": readonly (DerivedViewInputRef)[];
  readonly "items": readonly (DerivedViewItem)[];
  readonly "provenanceKind": string;
  readonly "providerId": string;
  readonly "modelId": string;
  readonly "generatedAt": string;
  readonly "candidateId": string;
  readonly "candidateRevision": bigint;
}

export const AcceptedDerivedViewV1Serde: Serde<AcceptedDerivedViewV1> = defineSerde<AcceptedDerivedViewV1>({kind:'struct',denyUnknown:true,fields:{
  "projectId": {shape: {kind: 'string'}},
  "viewKind": {shape: {kind: 'string'}},
  "title": {shape: {kind: 'string'}},
  "scopeNote": {shape: {kind: 'string'}},
  "inputs": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => DerivedViewInputRefSerde.shape}}},
  "items": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => DerivedViewItemSerde.shape}}},
  "provenanceKind": {shape: {kind: 'string'}},
  "providerId": {shape: {kind: 'string'}},
  "modelId": {shape: {kind: 'string'}},
  "generatedAt": {shape: {kind: 'string'}},
  "candidateId": {shape: {kind: 'string'}},
  "candidateRevision": {shape: {kind: 'i64'}}
}});

export type DerivedValidationInputV1 =
  {readonly "kind": "provenance"; readonly "provenanceKind": string}
  | {readonly "kind": "header"; readonly "draft": DerivedResearchViewDraft}
  | {readonly "kind": "input"; readonly "ordinal": bigint; readonly "input": DerivedViewInputRef}
  | {readonly "kind": "coverage"; readonly "ordinal": bigint; readonly "snapshot": EvidenceMatrixCellDraft}
  | {readonly "kind": "item"; readonly "ordinal": bigint; readonly "viewKind": string; readonly "item": DerivedViewItem; readonly "allowedAnchors": readonly (string)[]};

export const DerivedValidationInputV1Serde: Serde<DerivedValidationInputV1> = defineSerde<DerivedValidationInputV1>({kind:'enum',tag:"kind",variants:[
{name:"provenance",shape:{kind:'struct',denyUnknown:true,fields:{
  "provenanceKind": {shape: {kind: 'string'}}
}}},
{name:"header",shape:{kind:'struct',denyUnknown:true,fields:{
  "draft": {shape: {kind: 'ref', resolve: () => DerivedResearchViewDraftSerde.shape}}
}}},
{name:"input",shape:{kind:'struct',denyUnknown:true,fields:{
  "ordinal": {shape: {kind: 'usize'}},
  "input": {shape: {kind: 'ref', resolve: () => DerivedViewInputRefSerde.shape}}
}}},
{name:"coverage",shape:{kind:'struct',denyUnknown:true,fields:{
  "ordinal": {shape: {kind: 'usize'}},
  "snapshot": {shape: {kind: 'ref', resolve: () => EvidenceMatrixCellDraftSerde.shape}}
}}},
{name:"item",shape:{kind:'struct',denyUnknown:true,fields:{
  "ordinal": {shape: {kind: 'usize'}},
  "viewKind": {shape: {kind: 'string'}},
  "item": {shape: {kind: 'ref', resolve: () => DerivedViewItemSerde.shape}},
  "allowedAnchors": {shape: {kind: 'array', item: {kind: 'string'}}}
}}}
]});

export interface DerivedResearchView {
  readonly "id": string;
  readonly "projectId": string;
  readonly "viewKind": string;
  readonly "title": string;
  readonly "scopeNote": string;
  readonly "inputs": readonly (DerivedViewInputRef)[];
  readonly "items": readonly (DerivedViewItem)[];
  readonly "reviewState": string;
  readonly "provenanceKind": string;
  readonly "providerId": (string | null);
  readonly "modelId": (string | null);
  readonly "generatedAt": string;
  readonly "revision": bigint;
  readonly "createdAt": string;
  readonly "updatedAt": string;
}

export const DerivedResearchViewSerde: Serde<DerivedResearchView> = defineSerde<DerivedResearchView>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "projectId": {shape: {kind: 'string'}},
  "viewKind": {shape: {kind: 'string'}},
  "title": {shape: {kind: 'string'}},
  "scopeNote": {shape: {kind: 'string'}},
  "inputs": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => DerivedViewInputRefSerde.shape}}},
  "items": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => DerivedViewItemSerde.shape}}},
  "reviewState": {shape: {kind: 'string'}},
  "provenanceKind": {shape: {kind: 'string'}},
  "providerId": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "modelId": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "generatedAt": {shape: {kind: 'string'}},
  "revision": {shape: {kind: 'i64'}},
  "createdAt": {shape: {kind: 'string'}},
  "updatedAt": {shape: {kind: 'string'}}
}});


export function derivedValidationSameRule(value: DerivedValidationInputV1, other: DerivedValidationInputV1): boolean {
  if (value.kind !== other.kind) return false;
  if (value.kind === 'provenance' || value.kind === 'header') return true;
  return 'ordinal' in other && value.ordinal === other.ordinal;
}
