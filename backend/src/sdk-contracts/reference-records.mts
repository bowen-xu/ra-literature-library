/** Migrated from packages/workbench-native-sdk/src/reference_records.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";

export const CAPABILITY_ID = "literature.reference-records";

export const CAPABILITY_VERSION = 1;

export interface ReferenceMetadataField {
  readonly "name": string;
  readonly "value": string;
  readonly "sourceKind": string;
  readonly "confirmedByUser": boolean;
}

export const ReferenceMetadataFieldSerde: Serde<ReferenceMetadataField> = defineSerde<ReferenceMetadataField>({kind:'struct',denyUnknown:false,fields:{
  "name": {shape: {kind: 'string'}},
  "value": {shape: {kind: 'string'}},
  "sourceKind": {shape: {kind: 'string'}},
  "confirmedByUser": {shape: {kind: 'bool'}}
}});

export interface ReferenceRecordDraft {
  readonly "id": (string | null);
  readonly "citingPaperId": string;
  readonly "sourceAnchorId": string;
  readonly "rawText": string;
  readonly "fields": readonly (ReferenceMetadataField)[];
  readonly "parseState": string;
  readonly "identityState": string;
  readonly "matchedItemId": (string | null);
  readonly "semanticState": string;
  readonly "usageKind": (string | null);
  readonly "usageSummary": string;
  readonly "usageAnchorId": (string | null);
  readonly "expectedRevision": (bigint | null);
  readonly "changeReason": string;
}

export const ReferenceRecordDraftSerde: Serde<ReferenceRecordDraft> = defineSerde<ReferenceRecordDraft>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'option', item: {kind: 'string'}}},
  "citingPaperId": {shape: {kind: 'string'}},
  "sourceAnchorId": {shape: {kind: 'string'}},
  "rawText": {shape: {kind: 'string'}},
  "fields": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => ReferenceMetadataFieldSerde.shape}}, default: []},
  "parseState": {shape: {kind: 'string'}},
  "identityState": {shape: {kind: 'string'}},
  "matchedItemId": {shape: {kind: 'option', item: {kind: 'string'}}},
  "semanticState": {shape: {kind: 'string'}},
  "usageKind": {shape: {kind: 'option', item: {kind: 'string'}}},
  "usageSummary": {shape: {kind: 'string'}, default: ''},
  "usageAnchorId": {shape: {kind: 'option', item: {kind: 'string'}}},
  "expectedRevision": {shape: {kind: 'option', item: {kind: 'i64'}}},
  "changeReason": {shape: {kind: 'string'}}
}});

export interface ReferenceRecord {
  readonly "id": string;
  readonly "citingPaperId": string;
  readonly "sourceAnchorId": string;
  readonly "rawText": string;
  readonly "fields": readonly (ReferenceMetadataField)[];
  readonly "parseState": string;
  readonly "identityState": string;
  readonly "matchedItemId": (string | null);
  readonly "semanticState": string;
  readonly "usageKind": (string | null);
  readonly "usageSummary": string;
  readonly "usageAnchorId": (string | null);
  readonly "provenanceKind": string;
  readonly "revision": bigint;
  readonly "createdAt": string;
  readonly "updatedAt": string;
}

export const ReferenceRecordSerde: Serde<ReferenceRecord> = defineSerde<ReferenceRecord>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "citingPaperId": {shape: {kind: 'string'}},
  "sourceAnchorId": {shape: {kind: 'string'}},
  "rawText": {shape: {kind: 'string'}},
  "fields": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => ReferenceMetadataFieldSerde.shape}}},
  "parseState": {shape: {kind: 'string'}},
  "identityState": {shape: {kind: 'string'}},
  "matchedItemId": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "semanticState": {shape: {kind: 'string'}},
  "usageKind": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "usageSummary": {shape: {kind: 'string'}},
  "usageAnchorId": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "provenanceKind": {shape: {kind: 'string'}},
  "revision": {shape: {kind: 'i64'}},
  "createdAt": {shape: {kind: 'string'}},
  "updatedAt": {shape: {kind: 'string'}}
}});

export interface ReferenceRecordPrepareInputV1 {
  readonly "draft": ReferenceRecordDraft;
}

export const ReferenceRecordPrepareInputV1Serde: Serde<ReferenceRecordPrepareInputV1> = defineSerde<ReferenceRecordPrepareInputV1>({kind:'struct',denyUnknown:true,fields:{
  "draft": {shape: {kind: 'ref', resolve: () => ReferenceRecordDraftSerde.shape}}
}});

export interface ReferenceRecordPlanV1 {
  readonly "draft": ReferenceRecordDraft;
  readonly "rawText": string;
  readonly "usageSummary": string;
  readonly "changeReason": string;
  readonly "fieldsJson": string;
  readonly "snapshotJson": string;
}

export const ReferenceRecordPlanV1Serde: Serde<ReferenceRecordPlanV1> = defineSerde<ReferenceRecordPlanV1>({kind:'struct',denyUnknown:true,fields:{
  "draft": {shape: {kind: 'ref', resolve: () => ReferenceRecordDraftSerde.shape}},
  "rawText": {shape: {kind: 'string'}},
  "usageSummary": {shape: {kind: 'string'}},
  "changeReason": {shape: {kind: 'string'}},
  "fieldsJson": {shape: {kind: 'string'}},
  "snapshotJson": {shape: {kind: 'string'}}
}});

export type ReferenceRecordRejectionV1 =
  "invalidFields"
  | "invalidStates"
  | "invalidMetadataFields"
  | "anchorOwnership"
  | "matchedItemMissing"
  | "newExpectedRevision"
  | "immutableOwner"
  | "fieldsEncoding"
  | "snapshotEncoding"
  | "storedFieldsEncoding";

export const ReferenceRecordRejectionV1Serde: Serde<ReferenceRecordRejectionV1> = defineSerde<ReferenceRecordRejectionV1>({kind:'enum',variants:[
{name:"invalidFields",shape:{kind:'unit'},unit:true},
{name:"invalidStates",shape:{kind:'unit'},unit:true},
{name:"invalidMetadataFields",shape:{kind:'unit'},unit:true},
{name:"anchorOwnership",shape:{kind:'unit'},unit:true},
{name:"matchedItemMissing",shape:{kind:'unit'},unit:true},
{name:"newExpectedRevision",shape:{kind:'unit'},unit:true},
{name:"immutableOwner",shape:{kind:'unit'},unit:true},
{name:"fieldsEncoding",shape:{kind:'unit'},unit:true},
{name:"snapshotEncoding",shape:{kind:'unit'},unit:true},
{name:"storedFieldsEncoding",shape:{kind:'unit'},unit:true}
]});

export type ReferenceRecordPreparationV1 =
  {readonly "status": "ready"; readonly "plan": ReferenceRecordPlanV1}
  | {readonly "status": "rejected"; readonly "reason": ReferenceRecordRejectionV1};

export const ReferenceRecordPreparationV1Serde: Serde<ReferenceRecordPreparationV1> = defineSerde<ReferenceRecordPreparationV1>({kind:'enum',tag:"status",variants:[
{name:"ready",shape:{kind:'struct',denyUnknown:true,fields:{
  "plan": {shape: {kind: 'ref', resolve: () => ReferenceRecordPlanV1Serde.shape}}
}}},
{name:"rejected",shape:{kind:'struct',denyUnknown:true,fields:{
  "reason": {shape: {kind:'stringEnum',shape:{kind: 'ref', resolve: () => ReferenceRecordRejectionV1Serde.shape}}, required: true}
}}}
]});

/** Original ReferenceRecordRejectionV1::message literal mapping. */
export function referenceRecordRejectionV1Message(value: ReferenceRecordRejectionV1): string {
  if (value === "invalidFields") return "参考条目字段无效";
  if (value === "invalidStates") return "参考条目状态组合无效";
  if (value === "invalidMetadataFields") return "参考条目解析字段或来源无效";
  if (value === "anchorOwnership") return "参考条目来源必须属于当前文献";
  if (value === "matchedItemMissing") return "匹配的文献对象不存在";
  if (value === "newExpectedRevision") return "新参考条目不能携带预期版本";
  if (value === "immutableOwner") return "参考条目不能改写所属文献或原始来源";
  if (value === "fieldsEncoding") return "参考字段无法序列化";
  if (value === "snapshotEncoding") return "参考条目版本无法序列化";
  if (value === "storedFieldsEncoding") return "参考字段存储格式无效";
  throw new Error('invalid ReferenceRecordRejectionV1');
}
