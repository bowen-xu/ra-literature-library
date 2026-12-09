/** Migrated from packages/workbench-native-sdk/src/knowledge_promotion/foundations.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";

export interface FoundationIdentity {
  readonly "revision": bigint;
  readonly "label": string;
}

export const FoundationIdentitySerde: Serde<FoundationIdentity> = defineSerde<FoundationIdentity>({kind:'struct',denyUnknown:true,fields:{
  "revision": {shape: {kind: 'i64'}},
  "label": {shape: {kind: 'string'}}
}});

export interface PaperFoundations {
  readonly "title": string;
  readonly "concepts": Readonly<Record<string, FoundationIdentity>>;
}

export const PaperFoundationsSerde: Serde<PaperFoundations> = defineSerde<PaperFoundations>({kind:'struct',denyUnknown:true,fields:{
  "title": {shape: {kind: 'string'}},
  "concepts": {shape: {kind: 'map', item: {kind: 'ref', resolve: () => FoundationIdentitySerde.shape}}}
}});

export interface FoundationInputV1 {
  readonly "paperIds": readonly (string)[];
  readonly "papers": Readonly<Record<string, PaperFoundations>>;
}

export const FoundationInputV1Serde: Serde<FoundationInputV1> = defineSerde<FoundationInputV1>({kind:'struct',denyUnknown:true,fields:{
  "paperIds": {shape: {kind: 'array', item: {kind: 'string'}}},
  "papers": {shape: {kind: 'map', item: {kind: 'ref', resolve: () => PaperFoundationsSerde.shape}}}
}});

export type FoundationRejectionV1 =
  {readonly "kind": "notFound"}
  | {readonly "kind": "invalidInput"; readonly "message": string};

export const FoundationRejectionV1Serde: Serde<FoundationRejectionV1> = defineSerde<FoundationRejectionV1>({kind:'enum',tag:"kind",denyUnknown:true,variants:[
{name:"notFound",shape:{kind:'unit'},unit:true},
{name:"invalidInput",shape:{kind:'struct',denyUnknown:true,fields:{
  "message": {shape: {kind: 'string'}}
}}}
]});
