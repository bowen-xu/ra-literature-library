import {type Term, TermSerde} from '../concepts.mts';
/** Migrated from packages/workbench-native-sdk/src/knowledge_promotion/models.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";

export interface TermUsage {
  readonly "id": string;
  readonly "term": Term;
  readonly "conceptId": (string | null);
  readonly "anchorId": string;
  readonly "paperId": string;
  readonly "paperTitle": string;
  readonly "attachmentId": string;
  readonly "contentSha256": string;
  readonly "pageIndex": bigint;
  readonly "pageLabel": (string | null);
  readonly "quoteExact": string;
  readonly "usageText": string;
  readonly "provenanceKind": string;
  readonly "revision": bigint;
  readonly "createdAt": string;
  readonly "updatedAt": string;
}

export const TermUsageSerde: Serde<TermUsage> = defineSerde<TermUsage>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "term": {shape: {kind: 'ref', resolve: () => TermSerde.shape}},
  "conceptId": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "anchorId": {shape: {kind: 'string'}},
  "paperId": {shape: {kind: 'string'}},
  "paperTitle": {shape: {kind: 'string'}},
  "attachmentId": {shape: {kind: 'string'}},
  "contentSha256": {shape: {kind: 'string'}},
  "pageIndex": {shape: {kind: 'i64'}},
  "pageLabel": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "quoteExact": {shape: {kind: 'string'}},
  "usageText": {shape: {kind: 'string'}},
  "provenanceKind": {shape: {kind: 'string'}},
  "revision": {shape: {kind: 'i64'}},
  "createdAt": {shape: {kind: 'string'}},
  "updatedAt": {shape: {kind: 'string'}}
}});

export interface DefinitionClaim {
  readonly "id": string;
  readonly "conceptId": string;
  readonly "statement": string;
  readonly "scopeNote": string;
  readonly "provenanceKind": string;
  readonly "epistemicRole": string;
  readonly "revision": bigint;
  readonly "evidenceCount": bigint;
  readonly "createdAt": string;
  readonly "updatedAt": string;
}

export const DefinitionClaimSerde: Serde<DefinitionClaim> = defineSerde<DefinitionClaim>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "conceptId": {shape: {kind: 'string'}},
  "statement": {shape: {kind: 'string'}},
  "scopeNote": {shape: {kind: 'string'}},
  "provenanceKind": {shape: {kind: 'string'}},
  "epistemicRole": {shape: {kind: 'string'}},
  "revision": {shape: {kind: 'i64'}},
  "evidenceCount": {shape: {kind: 'i64'}},
  "createdAt": {shape: {kind: 'string'}},
  "updatedAt": {shape: {kind: 'string'}}
}});

export interface RelationNodeSummary {
  readonly "kind": string;
  readonly "id": string;
  readonly "label": string;
  readonly "detail": string;
}

export const RelationNodeSummarySerde: Serde<RelationNodeSummary> = defineSerde<RelationNodeSummary>({kind:'struct',denyUnknown:false,fields:{
  "kind": {shape: {kind: 'string'}},
  "id": {shape: {kind: 'string'}},
  "label": {shape: {kind: 'string'}},
  "detail": {shape: {kind: 'string'}}
}});
