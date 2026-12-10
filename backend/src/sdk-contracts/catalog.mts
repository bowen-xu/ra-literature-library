/** Migrated from packages/workbench-native-sdk/src/catalog.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";
import {type DataRows, DataRowsSerde} from "@research-assistant/workbench-backend-sdk/data";

export const CAPABILITY_ID = "literature.catalog-read";

export const CAPABILITY_VERSION = 1;

export type CatalogOperation =
  "validateStructured"
  | "validateEditableTemplate"
  | "preparePaperContext"
  | "projectContextMetadata";

export const CatalogOperationSerde: Serde<CatalogOperation> = defineSerde<CatalogOperation>({kind:'enum',variants:[
{name:"validateStructured",shape:{kind:'unit'},unit:true},
{name:"validateEditableTemplate",shape:{kind:'unit'},unit:true},
{name:"preparePaperContext",shape:{kind:'unit'},unit:true},
{name:"projectContextMetadata",shape:{kind:'unit'},unit:true}
]});

export type CatalogRequest =
  {readonly "kind": "list"; readonly "query": (string | null)}
  | {readonly "kind": "get"; readonly "id": string};

export const CatalogRequestSerde: Serde<CatalogRequest> = defineSerde<CatalogRequest>({kind:'enum',tag:"kind",variants:[
{name:"list",shape:{kind:'struct',denyUnknown:true,fields:{
  "query": {shape: {kind: 'option', item: {kind: 'string'}}}
}}},
{name:"get",shape:{kind:'struct',denyUnknown:true,fields:{
  "id": {shape: {kind: 'string'}}
}}}
]});

export type CatalogQueryPlan =
  {readonly "kind": "all"}
  | {readonly "kind": "search"; readonly "ftsQuery": string; readonly "year": (number | null)}
  | {readonly "kind": "get"; readonly "id": string};

export const CatalogQueryPlanSerde: Serde<CatalogQueryPlan> = defineSerde<CatalogQueryPlan>({kind:'enum',tag:"kind",variants:[
{name:"all",shape:{kind:'struct',denyUnknown:true,fields:{}}},
{name:"search",shape:{kind:'struct',denyUnknown:true,fields:{
  "ftsQuery": {shape: {kind: 'string'}},
  "year": {shape: {kind: 'option', item: {kind: 'i32'}}}
}}},
{name:"get",shape:{kind:'struct',denyUnknown:true,fields:{
  "id": {shape: {kind: 'string'}}
}}}
]});

export interface CatalogSelectionRows {
  readonly "primary": DataRows;
  readonly "year": (DataRows | null);
}

export const CatalogSelectionRowsSerde: Serde<CatalogSelectionRows> = defineSerde<CatalogSelectionRows>({kind:'struct',denyUnknown:true,fields:{
  "primary": {shape: {kind: 'ref', resolve: () => DataRowsSerde.shape}},
  "year": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => DataRowsSerde.shape}}}
}});

export interface CatalogRelatedRows {
  readonly "creators": DataRows;
  readonly "tags": DataRows;
  readonly "attachments": DataRows;
  readonly "projectIds": DataRows;
  readonly "metadataSources": DataRows;
}

export const CatalogRelatedRowsSerde: Serde<CatalogRelatedRows> = defineSerde<CatalogRelatedRows>({kind:'struct',denyUnknown:true,fields:{
  "creators": {shape: {kind: 'ref', resolve: () => DataRowsSerde.shape}},
  "tags": {shape: {kind: 'ref', resolve: () => DataRowsSerde.shape}},
  "attachments": {shape: {kind: 'ref', resolve: () => DataRowsSerde.shape}},
  "projectIds": {shape: {kind: 'ref', resolve: () => DataRowsSerde.shape}},
  "metadataSources": {shape: {kind: 'ref', resolve: () => DataRowsSerde.shape}}
}});

export interface CatalogItemRows {
  readonly "main": DataRows;
  readonly "related": (CatalogRelatedRows | null);
}

export const CatalogItemRowsSerde: Serde<CatalogItemRows> = defineSerde<CatalogItemRows>({kind:'struct',denyUnknown:true,fields:{
  "main": {shape: {kind: 'ref', resolve: () => DataRowsSerde.shape}},
  "related": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => CatalogRelatedRowsSerde.shape}}}
}});

export interface CatalogProjectionInput {
  readonly "request": CatalogRequest;
  readonly "items": readonly (CatalogItemRows)[];
}

export const CatalogProjectionInputSerde: Serde<CatalogProjectionInput> = defineSerde<CatalogProjectionInput>({kind:'struct',denyUnknown:true,fields:{
  "request": {shape: {kind: 'ref', resolve: () => CatalogRequestSerde.shape}},
  "items": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => CatalogItemRowsSerde.shape}}}
}});

export interface CatalogCreator {
  readonly "familyName": string;
  readonly "givenName": string;
  readonly "literalName": string;
  readonly "role": string;
}

export const CatalogCreatorSerde: Serde<CatalogCreator> = defineSerde<CatalogCreator>({kind:'struct',denyUnknown:false,fields:{
  "familyName": {shape: {kind: 'string'}},
  "givenName": {shape: {kind: 'string'}},
  "literalName": {shape: {kind: 'string'}, default: ''},
  "role": {shape: {kind: 'string'}, default: 'author'}
}});

export interface CatalogAttachment {
  readonly "id": string;
  readonly "displayName": string;
  readonly "mimeType": string;
  readonly "byteSize": bigint;
  readonly "contentSha256": string;
}

export const CatalogAttachmentSerde: Serde<CatalogAttachment> = defineSerde<CatalogAttachment>({kind:'struct',denyUnknown:true,fields:{
  "id": {shape: {kind: 'string'}},
  "displayName": {shape: {kind: 'string'}},
  "mimeType": {shape: {kind: 'string'}},
  "byteSize": {shape: {kind: 'u64'}},
  "contentSha256": {shape: {kind: 'string'}}
}});

export interface CatalogMetadataSource {
  readonly "fieldName": string;
  readonly "sourceKind": string;
  readonly "confirmedByUser": boolean;
}

export const CatalogMetadataSourceSerde: Serde<CatalogMetadataSource> = defineSerde<CatalogMetadataSource>({kind:'struct',denyUnknown:true,fields:{
  "fieldName": {shape: {kind: 'string'}},
  "sourceKind": {shape: {kind: 'string'}},
  "confirmedByUser": {shape: {kind: 'bool'}}
}});

export interface CatalogItem {
  readonly "id": string;
  readonly "itemType": string;
  readonly "title": string;
  readonly "abstractText": string;
  readonly "issuedYear": (number | null);
  readonly "containerTitle": string;
  readonly "conferenceName": string;
  readonly "proceedingsTitle": string;
  readonly "place": string;
  readonly "volume": string;
  readonly "issue": string;
  readonly "pages": string;
  readonly "doi": string;
  readonly "url": string;
  readonly "language": string;
  readonly "bibtexKey": string;
  readonly "rawBibtex": (string | null);
  readonly "readingStatus": string;
  readonly "creators": readonly (CatalogCreator)[];
  readonly "tags": readonly (string)[];
  readonly "attachments": readonly (CatalogAttachment)[];
  readonly "projectIds": readonly (string)[];
  readonly "metadataSources": readonly (CatalogMetadataSource)[];
  readonly "trashedAt": (string | null);
  readonly "createdAt": string;
  readonly "updatedAt": string;
}

export const CatalogItemSerde: Serde<CatalogItem> = defineSerde<CatalogItem>({kind:'struct',denyUnknown:true,fields:{
  "id": {shape: {kind: 'string'}},
  "itemType": {shape: {kind: 'string'}},
  "title": {shape: {kind: 'string'}},
  "abstractText": {shape: {kind: 'string'}},
  "issuedYear": {shape: {kind: 'option', item: {kind: 'i32'}}},
  "containerTitle": {shape: {kind: 'string'}},
  "conferenceName": {shape: {kind: 'string'}},
  "proceedingsTitle": {shape: {kind: 'string'}},
  "place": {shape: {kind: 'string'}},
  "volume": {shape: {kind: 'string'}},
  "issue": {shape: {kind: 'string'}},
  "pages": {shape: {kind: 'string'}},
  "doi": {shape: {kind: 'string'}},
  "url": {shape: {kind: 'string'}},
  "language": {shape: {kind: 'string'}},
  "bibtexKey": {shape: {kind: 'string'}},
  "rawBibtex": {shape: {kind: 'option', item: {kind: 'string'}}},
  "readingStatus": {shape: {kind: 'string'}},
  "creators": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => CatalogCreatorSerde.shape}}},
  "tags": {shape: {kind: 'array', item: {kind: 'string'}}},
  "attachments": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => CatalogAttachmentSerde.shape}}},
  "projectIds": {shape: {kind: 'array', item: {kind: 'string'}}},
  "metadataSources": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => CatalogMetadataSourceSerde.shape}}},
  "trashedAt": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "createdAt": {shape: {kind: 'string'}},
  "updatedAt": {shape: {kind: 'string'}}
}});

export type CatalogProjectionOutcome =
  {readonly "kind": "success"; readonly "items": readonly (CatalogItem)[]}
  | {readonly "kind": "notFound"};

export const CatalogProjectionOutcomeSerde: Serde<CatalogProjectionOutcome> = defineSerde<CatalogProjectionOutcome>({kind:'enum',tag:"kind",variants:[
{name:"success",shape:{kind:'struct',denyUnknown:true,fields:{
  "items": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => CatalogItemSerde.shape}}}
}}},
{name:"notFound",shape:{kind:'struct',denyUnknown:true,fields:{}}}
]});

export type {CatalogInput} from "./catalog/input.mts";
export {CatalogInputSerde} from "./catalog/input.mts";
export type {CatalogOutput} from "./catalog/output.mts";
export {CatalogOutputSerde} from "./catalog/output.mts";

export {catalogInputOperation} from './catalog/input.mts';
export {catalogOutputOperation} from './catalog/output.mts';
