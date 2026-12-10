import type {JsonOption} from './binary-serde.mts';
/** Migrated from packages/workbench-native-sdk/src/paper_context.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";

export interface PaperContextBuildInputV1 {
  readonly "paperId": string;
  readonly "attachments": readonly (ContextAttachmentV1)[];
}

export const PaperContextBuildInputV1Serde: Serde<PaperContextBuildInputV1> = defineSerde<PaperContextBuildInputV1>({kind:'struct',denyUnknown:true,fields:{
  "paperId": {shape: {kind: 'string'}},
  "attachments": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => ContextAttachmentV1Serde.shape}}}
}});

export interface ContextAttachmentV1 {
  readonly "id": string;
  readonly "displayName": string;
  readonly "contentSha256": string;
  readonly "parse": (ContextParseRunV1 | null);
  readonly "hasStaleParse": boolean;
}

export const ContextAttachmentV1Serde: Serde<ContextAttachmentV1> = defineSerde<ContextAttachmentV1>({kind:'struct',denyUnknown:true,fields:{
  "id": {shape: {kind: 'string'}},
  "displayName": {shape: {kind: 'string'}},
  "contentSha256": {shape: {kind: 'string'}},
  "parse": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => ContextParseRunV1Serde.shape}}},
  "hasStaleParse": {shape: {kind: 'bool'}}
}});

export interface ContextParseRunV1 {
  readonly "id": string;
  readonly "jsonContent": JsonValue;
}

export const ContextParseRunV1Serde: Serde<ContextParseRunV1> = defineSerde<ContextParseRunV1>({kind:'struct',denyUnknown:true,fields:{
  "id": {shape: {kind: 'string'}},
  "jsonContent": {shape: {kind: 'json'}}
}});

export interface PreparedPaperContextV1 {
  readonly "attachmentStatuses": readonly (PaperAiReadingAttachmentStatus)[];
  readonly "contextItems": readonly (PaperAiReadingContextItem)[];
  readonly "imageRequests": readonly (PaperAiReadingImageRequest)[];
  readonly "textItemCount": bigint;
  readonly "tableItemCount": bigint;
  readonly "pictureItemCount": bigint;
}

export const PreparedPaperContextV1Serde: Serde<PreparedPaperContextV1> = defineSerde<PreparedPaperContextV1>({kind:'struct',denyUnknown:true,fields:{
  "attachmentStatuses": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => PaperAiReadingAttachmentStatusSerde.shape}}},
  "contextItems": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => PaperAiReadingContextItemSerde.shape}}},
  "imageRequests": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => PaperAiReadingImageRequestSerde.shape}}},
  "textItemCount": {shape: {kind: 'usize'}},
  "tableItemCount": {shape: {kind: 'usize'}},
  "pictureItemCount": {shape: {kind: 'usize'}}
}});

export interface SnapshotProjectionInputV1 {
  readonly "paperId": string;
  readonly "attachmentStatuses": readonly (PaperAiReadingAttachmentStatus)[];
  readonly "contextItems": readonly (PaperAiReadingContextItem)[];
  readonly "imageHashes": Readonly<Record<string, string>>;
}

export const SnapshotProjectionInputV1Serde: Serde<SnapshotProjectionInputV1> = defineSerde<SnapshotProjectionInputV1>({kind:'struct',denyUnknown:true,fields:{
  "paperId": {shape: {kind: 'string'}},
  "attachmentStatuses": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => PaperAiReadingAttachmentStatusSerde.shape}}},
  "contextItems": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => PaperAiReadingContextItemSerde.shape}}},
  "imageHashes": {shape: {kind: 'map', item: {kind: 'string'}}}
}});

export interface SnapshotProjectionV1 {
  readonly "contextSchemaVersion": bigint;
  readonly "attachments": readonly (PaperContextAttachment)[];
  readonly "items": readonly (PaperContextItem)[];
  readonly "contextHash": string;
  readonly "snapshotId": string;
}

export const SnapshotProjectionV1Serde: Serde<SnapshotProjectionV1> = defineSerde<SnapshotProjectionV1>({kind:'struct',denyUnknown:true,fields:{
  "contextSchemaVersion": {shape: {kind: 'i64'}},
  "attachments": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => PaperContextAttachmentSerde.shape}}},
  "items": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => PaperContextItemSerde.shape}}},
  "contextHash": {shape: {kind: 'string'}},
  "snapshotId": {shape: {kind: 'string'}}
}});

export interface SnapshotDigestInputV1 {
  readonly "contextSchemaVersion": bigint;
  readonly "paperId": string;
  readonly "attachments": readonly (PaperContextAttachment)[];
  readonly "items": readonly (PaperContextItem)[];
}

export const SnapshotDigestInputV1Serde: Serde<SnapshotDigestInputV1> = defineSerde<SnapshotDigestInputV1>({kind:'struct',denyUnknown:true,fields:{
  "contextSchemaVersion": {shape: {kind: 'i64'}},
  "paperId": {shape: {kind: 'string'}},
  "attachments": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => PaperContextAttachmentSerde.shape}}},
  "items": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => PaperContextItemSerde.shape}}}
}});

export interface PaperAiReadingRect {
  readonly "x": number;
  readonly "y": number;
  readonly "width": number;
  readonly "height": number;
}

export const PaperAiReadingRectSerde: Serde<PaperAiReadingRect> = defineSerde<PaperAiReadingRect>({kind:'struct',denyUnknown:false,fields:{
  "x": {shape: {kind: 'f64'}},
  "y": {shape: {kind: 'f64'}},
  "width": {shape: {kind: 'f64'}},
  "height": {shape: {kind: 'f64'}}
}});

export interface PaperAiReadingRegion {
  readonly "pageIndex": number;
  readonly "rect": PaperAiReadingRect;
}

export const PaperAiReadingRegionSerde: Serde<PaperAiReadingRegion> = defineSerde<PaperAiReadingRegion>({kind:'struct',denyUnknown:false,fields:{
  "pageIndex": {shape: {kind: 'u32'}},
  "rect": {shape: {kind: 'ref', resolve: () => PaperAiReadingRectSerde.shape}}
}});

export interface PaperAiReadingContextItem {
  readonly "id": string;
  readonly "paperId": string;
  readonly "attachmentId": string;
  readonly "contentSha256": string;
  readonly "parseRunId": string;
  readonly "rawRef": string;
  readonly "kind": string;
  readonly "label": (string | null);
  readonly "pageIndex": (number | null);
  readonly "regions": readonly (PaperAiReadingRegion)[];
  readonly "charspan": (readonly [number, number] | null);
  readonly "sourceTextHash": (string | null);
  readonly "text": (string | null);
  readonly "tableJson": JsonOption;
}

export const PaperAiReadingContextItemSerde: Serde<PaperAiReadingContextItem> = defineSerde<PaperAiReadingContextItem>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "paperId": {shape: {kind: 'string'}},
  "attachmentId": {shape: {kind: 'string'}},
  "contentSha256": {shape: {kind: 'string'}},
  "parseRunId": {shape: {kind: 'string'}},
  "rawRef": {shape: {kind: 'string'}},
  "kind": {shape: {kind: 'string'}},
  "label": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "pageIndex": {shape: {kind: 'option', item: {kind: 'u32'}}, skipNone: true},
  "regions": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => PaperAiReadingRegionSerde.shape}}},
  "charspan": {shape: {kind: 'option', item: {kind: 'tuple', items: [{kind: 'u32'}, {kind: 'u32'}]}}, skipNone: true},
  "sourceTextHash": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "text": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "tableJson": {shape: {kind:'jsonOption',binaryTagged:true}, skipNone: true, default: null}
}});

export interface PaperAiReadingImageRequest {
  readonly "contextItemId": string;
  readonly "attachmentId": string;
  readonly "pageIndex": number;
  readonly "regions": readonly (PaperAiReadingRegion)[];
  readonly "label": (string | null);
}

export const PaperAiReadingImageRequestSerde: Serde<PaperAiReadingImageRequest> = defineSerde<PaperAiReadingImageRequest>({kind:'struct',denyUnknown:false,fields:{
  "contextItemId": {shape: {kind: 'string'}},
  "attachmentId": {shape: {kind: 'string'}},
  "pageIndex": {shape: {kind: 'u32'}},
  "regions": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => PaperAiReadingRegionSerde.shape}}},
  "label": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true}
}});

export interface PaperAiReadingAttachmentStatus {
  readonly "attachmentId": string;
  readonly "displayName": string;
  readonly "contentSha256": string;
  readonly "parseRunId": (string | null);
  readonly "parseStatus": string;
}

export const PaperAiReadingAttachmentStatusSerde: Serde<PaperAiReadingAttachmentStatus> = defineSerde<PaperAiReadingAttachmentStatus>({kind:'struct',denyUnknown:false,fields:{
  "attachmentId": {shape: {kind: 'string'}},
  "displayName": {shape: {kind: 'string'}},
  "contentSha256": {shape: {kind: 'string'}},
  "parseRunId": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "parseStatus": {shape: {kind: 'string'}}
}});

export interface PaperContextAttachment {
  readonly "attachmentId": string;
  readonly "contentSha256": string;
  readonly "parseRunId": string;
  readonly "ordinal": bigint;
}

export const PaperContextAttachmentSerde: Serde<PaperContextAttachment> = defineSerde<PaperContextAttachment>({kind:'struct',denyUnknown:false,fields:{
  "attachmentId": {shape: {kind: 'string'}},
  "contentSha256": {shape: {kind: 'string'}},
  "parseRunId": {shape: {kind: 'string'}},
  "ordinal": {shape: {kind: 'i64'}}
}});

export interface PaperContextItem {
  readonly "id": string;
  readonly "attachmentId": string;
  readonly "contentSha256": string;
  readonly "parseRunId": string;
  readonly "rawRef": string;
  readonly "kind": string;
  readonly "label": (string | null);
  readonly "pageIndex": (number | null);
  readonly "regions": readonly (PaperAiReadingRegion)[];
  readonly "charspan": (readonly [number, number] | null);
  readonly "sourceTextHash": (string | null);
  readonly "text": (string | null);
  readonly "tableJson": JsonOption;
  readonly "imageContentSha256": (string | null);
}

export const PaperContextItemSerde: Serde<PaperContextItem> = defineSerde<PaperContextItem>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "attachmentId": {shape: {kind: 'string'}},
  "contentSha256": {shape: {kind: 'string'}},
  "parseRunId": {shape: {kind: 'string'}},
  "rawRef": {shape: {kind: 'string'}},
  "kind": {shape: {kind: 'string'}},
  "label": {shape: {kind: 'option', item: {kind: 'string'}}},
  "pageIndex": {shape: {kind: 'option', item: {kind: 'u32'}}},
  "regions": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => PaperAiReadingRegionSerde.shape}}},
  "charspan": {shape: {kind: 'option', item: {kind: 'tuple', items: [{kind: 'u32'}, {kind: 'u32'}]}}},
  "sourceTextHash": {shape: {kind: 'option', item: {kind: 'string'}}},
  "text": {shape: {kind: 'option', item: {kind: 'string'}}},
  "tableJson": {shape: {kind:'jsonOption',binaryTagged:true}, default: null},
  "imageContentSha256": {shape: {kind: 'option', item: {kind: 'string'}}}
}});
