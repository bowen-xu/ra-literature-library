/** Migrated from packages/workbench-native-sdk/src/research_export.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";

export const CAPABILITY_ID = "literature.research-export";

export const CAPABILITY_VERSION = 1;

export const MAX_EXPORT_RECORDS = 100000;

export const MAX_EXPORT_BYTES = 64 * 1024 * 1024;

export interface ResearchExportDatasetV1 {
  readonly "name": string;
  readonly "records": readonly (JsonValue)[];
}

export const ResearchExportDatasetV1Serde: Serde<ResearchExportDatasetV1> = defineSerde<ResearchExportDatasetV1>({kind:'struct',denyUnknown:true,fields:{
  "name": {shape: {kind: 'string'}},
  "records": {shape: {kind: 'array', item: {kind: 'json'}}}
}});

export interface ResearchExportSnapshotV1 {
  readonly "applicationVersion": string;
  readonly "exportedAt": string;
  readonly "datasets": readonly (ResearchExportDatasetV1)[];
}

export const ResearchExportSnapshotV1Serde: Serde<ResearchExportSnapshotV1> = defineSerde<ResearchExportSnapshotV1>({kind:'struct',denyUnknown:true,fields:{
  "applicationVersion": {shape: {kind: 'string'}},
  "exportedAt": {shape: {kind: 'string'}},
  "datasets": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => ResearchExportDatasetV1Serde.shape}}}
}});

export interface PreparedResearchExportV1 {
  readonly "exportedAt": string;
  readonly "manifestJson": string;
  readonly "markdown": string;
  readonly "objectCount": bigint;
  readonly "sourceCount": bigint;
}

export const PreparedResearchExportV1Serde: Serde<PreparedResearchExportV1> = defineSerde<PreparedResearchExportV1>({kind:'struct',denyUnknown:true,fields:{
  "exportedAt": {shape: {kind: 'string'}},
  "manifestJson": {shape: {kind: 'string'}},
  "markdown": {shape: {kind: 'string'}},
  "objectCount": {shape: {kind: 'usize'}},
  "sourceCount": {shape: {kind: 'usize'}}
}});

export type ResearchExportRejectionV1 =
  {readonly "kind": "tooLarge"}
  | {readonly "kind": "invalidSnapshot"}
  | {readonly "kind": "serialization"; readonly "message": string};

export const ResearchExportRejectionV1Serde: Serde<ResearchExportRejectionV1> = defineSerde<ResearchExportRejectionV1>({kind:'enum',tag:"kind",variants:[
{name:"tooLarge",shape:{kind:'unit'},unit:true},
{name:"invalidSnapshot",shape:{kind:'unit'},unit:true},
{name:"serialization",shape:{kind:'struct',denyUnknown:true,fields:{
  "message": {shape: {kind: 'string'}}
}}}
]});
