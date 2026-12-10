import {readShape,writeShape} from '@research-assistant/workbench-backend-sdk/serde';
import {readString,serdeObject} from './serde-json.mts';
import {rustTrim} from '@research-assistant/workbench-backend-sdk/rust-values';
/** Migrated from packages/workbench-native-sdk/src/paper_context_preview.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";
import {type PaperContextAttachment, PaperContextAttachmentSerde} from "./paper-context.mts";
import {type PaperContextItem, PaperContextItemSerde} from "./paper-context.mts";
import {type SnapshotDigestInputV1, SnapshotDigestInputV1Serde} from "./paper-context.mts";

export const CAPABILITY_ID = "literature.paper-context-preview";

export const CAPABILITY_VERSION = 1;

export interface PaperContextRequest {
  readonly "paperId": string;
  readonly "snapshotId": string;
  readonly "expectedContextHash": string;
}

export const PaperContextRequestSerde: Serde<PaperContextRequest> = defineSerde<PaperContextRequest>({kind:'struct',denyUnknown:true,fields:{
  "paperId": {shape: {kind: 'string'}},
  "snapshotId": {shape: {kind: 'string'}},
  "expectedContextHash": {shape: {kind: 'string'}}
}});

export type PaperContextError =
  "invalidInput"
  | "unavailable"
  | "conflict"
  | "corrupt"
  | "budget";

export const PaperContextErrorSerde: Serde<PaperContextError> = defineSerde<PaperContextError>({kind:'enum',variants:[
{name:"invalidInput",shape:{kind:'unit'},unit:true},
{name:"unavailable",shape:{kind:'unit'},unit:true},
{name:"conflict",shape:{kind:'unit'},unit:true},
{name:"corrupt",shape:{kind:'unit'},unit:true},
{name:"budget",shape:{kind:'unit'},unit:true}
]});

export interface PaperContextPreview {
  readonly "schemaVersion": number;
  readonly "paperId": string;
  readonly "snapshotId": string;
  readonly "contextHash": string;
  readonly "attachments": readonly (PaperContextAttachment)[];
  readonly "items": readonly (PaperContextPreviewItem)[];
}

export const PaperContextPreviewSerde: Serde<PaperContextPreview> = defineSerde<PaperContextPreview>({kind:'struct',denyUnknown:false,fields:{
  "schemaVersion": {shape: {kind: 'u8'}},
  "paperId": {shape: {kind: 'string'}},
  "snapshotId": {shape: {kind: 'string'}},
  "contextHash": {shape: {kind: 'string'}},
  "attachments": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => PaperContextAttachmentSerde.shape}}},
  "items": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => PaperContextPreviewItemSerde.shape}}}
}});

export interface PaperContextPreviewItem {
  readonly "sourceId": string;
  readonly "item": PaperContextItem;
}


export const PaperContextPreviewItemSerde: Serde<PaperContextPreviewItem> = defineSerde<PaperContextPreviewItem>({kind:'mode',
 human:{kind:'custom',read(value){const object=serdeObject(value,['sourceId'],['sourceId']);return {sourceId:readString(object.sourceId),item:readShape(PaperContextItemSerde.shape,object)};},
 write(value){const item=value as PaperContextPreviewItem;const body=writeShape(PaperContextItemSerde.shape,item.item) as Record<string,JsonValue>;return {sourceId:item.sourceId,...body};}},
 binary:{kind:'ref',resolve:()=>BinaryPreviewItemSerde(PaperContextItemSerde.shape).shape}
});

export interface JsonPreviewItemRef {
  readonly "sourceId": string;
  readonly "item": PaperContextItem;
}

export const JsonPreviewItemRefSerde: Serde<JsonPreviewItemRef> = defineSerde<JsonPreviewItemRef>({kind:'struct',denyUnknown:false,fields:{
  "sourceId": {shape: {kind: 'string'}},
  "item": {shape: {kind: 'ref', resolve: () => PaperContextItemSerde.shape}, flatten: true}
}});

export interface JsonPreviewItem {
  readonly "sourceId": string;
  readonly "item": PaperContextItem;
}

export const JsonPreviewItemSerde: Serde<JsonPreviewItem> = defineSerde<JsonPreviewItem>({kind:'struct',denyUnknown:false,fields:{
  "sourceId": {shape: {kind: 'string'}},
  "item": {shape: {kind: 'ref', resolve: () => PaperContextItemSerde.shape}, flatten: true}
}});

export interface BinaryPreviewItem<T> {
  readonly "sourceId": string;
  readonly "item": T;
}

export function BinaryPreviewItemSerde<T>(TShape: Shape): Serde<BinaryPreviewItem<T>> {
  return defineSerde<BinaryPreviewItem<T>>({kind:'struct',denyUnknown:false,fields:{
  "sourceId": {shape: {kind: 'string'}},
  "item": {shape: TShape}
}});
}

export type PaperContextPreviewInputV1 =
  {readonly "header": {readonly "request": PaperContextRequest; readonly "header": (readonly [string, string, bigint] | null)}}
  | {readonly "preflight": {readonly "itemCount": bigint; readonly "itemBytes": bigint; readonly "invalidPageCount": bigint; readonly "attachmentCount": bigint; readonly "attachmentBytes": bigint}}
  | {readonly "snapshot": {readonly "request": PaperContextRequest; readonly "snapshot": SnapshotDigestInputV1}};

export const PaperContextPreviewInputV1Serde: Serde<PaperContextPreviewInputV1> = defineSerde<PaperContextPreviewInputV1>({kind:'enum',variants:[
{name:"header",shape:{kind:'struct',denyUnknown:true,fields:{
  "request": {shape: {kind: 'ref', resolve: () => PaperContextRequestSerde.shape}},
  "header": {shape: {kind: 'option', item: {kind: 'tuple', items: [{kind: 'string'}, {kind: 'string'}, {kind: 'i64'}]}}}
}}},
{name:"preflight",shape:{kind:'struct',denyUnknown:true,fields:{
  "itemCount": {shape: {kind: 'usize'}},
  "itemBytes": {shape: {kind: 'usize'}},
  "invalidPageCount": {shape: {kind: 'usize'}},
  "attachmentCount": {shape: {kind: 'usize'}},
  "attachmentBytes": {shape: {kind: 'usize'}}
}}},
{name:"snapshot",shape:{kind:'struct',denyUnknown:true,fields:{
  "request": {shape: {kind: 'ref', resolve: () => PaperContextRequestSerde.shape}},
  "snapshot": {shape: {kind: 'ref', resolve: () => SnapshotDigestInputV1Serde.shape}}
}}}
]});

export type PaperContextPreviewDecisionV1 =
  {readonly "validated": {}}
  | {readonly "previewed": {readonly "preview": PaperContextPreview}}
  | {readonly "rejected": {readonly "error": PaperContextError}};

export const PaperContextPreviewDecisionV1Serde: Serde<PaperContextPreviewDecisionV1> = defineSerde<PaperContextPreviewDecisionV1>({kind:'enum',variants:[
{name:"validated",shape:{kind:'struct',denyUnknown:true,fields:{

}}},
{name:"previewed",shape:{kind:'struct',denyUnknown:true,fields:{
  "preview": {shape: {kind: 'ref', resolve: () => PaperContextPreviewSerde.shape}}
}}},
{name:"rejected",shape:{kind:'struct',denyUnknown:true,fields:{
  "error": {shape: {kind: 'ref', resolve: () => PaperContextErrorSerde.shape}}
}}}
]});

export function hash(value:string):boolean{return value.length===64&&/^[0-9a-f]{64}$/u.test(value);}
export function identity(value:string):boolean{return rustTrim(value)!==''&&new TextEncoder().encode(value).length<=1024&&!/[\u0000-\u001f\u007f-\u009f]/u.test(value);}
export function snapshotIdMatchesHash(snapshotId:string,contextHash:string):boolean{
 const canonical='paper-context-'+contextHash;if(snapshotId===canonical)return true;const prefix=canonical+'-migrated-';
 if(!snapshotId.startsWith(prefix))return false;const suffix=snapshotId.slice(prefix.length);return suffix.length===16&&/^[0-9a-fA-F]{16}$/u.test(suffix);
}
export function validatePaperContextRequest(value:PaperContextRequest):void{if(!identity(value.paperId)||!hash(value.expectedContextHash)||!snapshotIdMatchesHash(value.snapshotId,value.expectedContextHash))throw new Error('invalid paper context request');}


/** Original thiserror Display messages, without platform ownership. */
export function paperContextErrorMessage(value:PaperContextError):string{
 if(value==="invalidInput")return "invalid paper context request";
 if(value==="unavailable")return "paper context unavailable";
 if(value==="conflict")return "paper context identity changed";
 if(value==="corrupt")return "paper context is corrupt or unsupported";
 if(value==="budget")return "paper context exceeds its preview budget";
 throw new Error('invalid PaperContextError');
}
