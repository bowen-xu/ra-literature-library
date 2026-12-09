/** Migrated from packages/workbench-native-sdk/src/knowledge_snapshot.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";

export interface KnowledgeTerm {
  readonly "id": string;
  readonly "text": string;
  readonly "normalizedText": string;
  readonly "language": string;
  readonly "provenanceKind": string;
  readonly "revision": bigint;
  readonly "createdAt": string;
  readonly "updatedAt": string;
}

export const KnowledgeTermSerde: Serde<KnowledgeTerm> = defineSerde<KnowledgeTerm>({kind:'struct',denyUnknown:true,fields:{
  "id": {shape: {kind: 'string'}},
  "text": {shape: {kind: 'string'}},
  "normalizedText": {shape: {kind: 'string'}},
  "language": {shape: {kind: 'string'}},
  "provenanceKind": {shape: {kind: 'string'}},
  "revision": {shape: {kind: 'i64'}},
  "createdAt": {shape: {kind: 'string'}},
  "updatedAt": {shape: {kind: 'string'}}
}});

export interface KnowledgeConcept {
  readonly "id": string;
  readonly "preferredTerm": KnowledgeTerm;
  readonly "terms": readonly (KnowledgeTerm)[];
  readonly "label": string;
  readonly "explanation": string;
  readonly "disambiguation": string;
  readonly "domain": string;
  readonly "tradition": string;
  readonly "period": string;
  readonly "provenanceKind": string;
  readonly "revision": bigint;
  readonly "definitionCount": bigint;
  readonly "sourceCount": bigint;
  readonly "createdAt": string;
  readonly "updatedAt": string;
}

export const KnowledgeConceptSerde: Serde<KnowledgeConcept> = defineSerde<KnowledgeConcept>({kind:'struct',denyUnknown:true,fields:{
  "id": {shape: {kind: 'string'}},
  "preferredTerm": {shape: {kind: 'ref', resolve: () => KnowledgeTermSerde.shape}},
  "terms": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => KnowledgeTermSerde.shape}}},
  "label": {shape: {kind: 'string'}},
  "explanation": {shape: {kind: 'string'}},
  "disambiguation": {shape: {kind: 'string'}},
  "domain": {shape: {kind: 'string'}},
  "tradition": {shape: {kind: 'string'}},
  "period": {shape: {kind: 'string'}},
  "provenanceKind": {shape: {kind: 'string'}},
  "revision": {shape: {kind: 'i64'}},
  "definitionCount": {shape: {kind: 'i64'}},
  "sourceCount": {shape: {kind: 'i64'}},
  "createdAt": {shape: {kind: 'string'}},
  "updatedAt": {shape: {kind: 'string'}}
}});
