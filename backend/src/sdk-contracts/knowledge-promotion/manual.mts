/** Migrated from packages/workbench-native-sdk/src/knowledge_promotion/manual.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";

export interface DefinitionClaimDraft {
  readonly "id": (string | null);
  readonly "conceptId": string;
  readonly "statement": string;
  readonly "scopeNote": string;
  readonly "anchorId": (string | null);
  readonly "expectedRevision": (bigint | null);
  readonly "changeReason": (string | null);
}

export const DefinitionClaimDraftSerde: Serde<DefinitionClaimDraft> = defineSerde<DefinitionClaimDraft>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'option', item: {kind: 'string'}}},
  "conceptId": {shape: {kind: 'string'}},
  "statement": {shape: {kind: 'string'}},
  "scopeNote": {shape: {kind: 'string'}},
  "anchorId": {shape: {kind: 'option', item: {kind: 'string'}}},
  "expectedRevision": {shape: {kind: 'option', item: {kind: 'i64'}}},
  "changeReason": {shape: {kind: 'option', item: {kind: 'string'}}}
}});

export interface ResearchObjectRevision {
  readonly "id": string;
  readonly "objectKind": string;
  readonly "objectId": string;
  readonly "revision": bigint;
  readonly "snapshot": JsonValue;
  readonly "editorKind": string;
  readonly "changeReason": string;
  readonly "createdAt": string;
}

export const ResearchObjectRevisionSerde: Serde<ResearchObjectRevision> = defineSerde<ResearchObjectRevision>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "objectKind": {shape: {kind: 'string'}},
  "objectId": {shape: {kind: 'string'}},
  "revision": {shape: {kind: 'i64'}},
  "snapshot": {shape: {kind: 'json'}},
  "editorKind": {shape: {kind: 'string'}},
  "changeReason": {shape: {kind: 'string'}},
  "createdAt": {shape: {kind: 'string'}}
}});

export type DefinitionRevisionRejectionV1 =
  {readonly "kind": "newExpectedRevision"}
  | {readonly "kind": "conflict"; readonly "currentRevision": bigint};

export const DefinitionRevisionRejectionV1Serde: Serde<DefinitionRevisionRejectionV1> = defineSerde<DefinitionRevisionRejectionV1>({kind:'enum',tag:"kind",variants:[
{name:"newExpectedRevision",shape:{kind:'unit'},unit:true},
{name:"conflict",shape:{kind:'struct',denyUnknown:true,fields:{
  "currentRevision": {shape: {kind: 'i64'}}
}}}
]});
