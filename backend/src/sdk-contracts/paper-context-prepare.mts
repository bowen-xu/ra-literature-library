/** Migrated from packages/workbench-native-sdk/src/paper_context_prepare.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";
import {type PaperAiReadingAttachmentStatus, PaperAiReadingAttachmentStatusSerde} from "@research-assistant/workbench-backend-sdk/paper-context";

export const CAPABILITY_ID = "literature.paper-context-prepare";

export const CAPABILITY_VERSION = 1;

export interface PaperAiReadingSessionSummary {
  readonly "id": string;
  readonly "paperId": string;
  readonly "contextSnapshotId": (string | null);
  readonly "attachmentIds": readonly (string)[];
  readonly "parseRunIds": readonly (string)[];
  readonly "providerId": string;
  readonly "modelId": string;
  readonly "reasoningEffort": (string | null);
  readonly "bootstrapKind": string;
  readonly "sourceWorkflowId": (string | null);
  readonly "sourceWorkflowRevision": (bigint | null);
  readonly "bootstrapHash": (string | null);
  readonly "conceptRetrievalDefault": boolean;
  readonly "title": string;
  readonly "status": string;
  readonly "createdAt": string;
  readonly "updatedAt": string;
}

export const PaperAiReadingSessionSummarySerde: Serde<PaperAiReadingSessionSummary> = defineSerde<PaperAiReadingSessionSummary>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "paperId": {shape: {kind: 'string'}},
  "contextSnapshotId": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "attachmentIds": {shape: {kind: 'array', item: {kind: 'string'}}},
  "parseRunIds": {shape: {kind: 'array', item: {kind: 'string'}}},
  "providerId": {shape: {kind: 'string'}},
  "modelId": {shape: {kind: 'string'}},
  "reasoningEffort": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "bootstrapKind": {shape: {kind: 'string'}},
  "sourceWorkflowId": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "sourceWorkflowRevision": {shape: {kind: 'option', item: {kind: 'i64'}}, skipNone: true},
  "bootstrapHash": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "conceptRetrievalDefault": {shape: {kind: 'bool'}},
  "title": {shape: {kind: 'string'}},
  "status": {shape: {kind: 'string'}},
  "createdAt": {shape: {kind: 'string'}},
  "updatedAt": {shape: {kind: 'string'}}
}});

export interface ReadingSessionRowV1 {
  readonly "id": string;
  readonly "paperId": string;
  readonly "contextSnapshotId": (string | null);
  readonly "attachmentIdsJson": string;
  readonly "parseRunIdsJson": string;
  readonly "providerId": string;
  readonly "modelId": string;
  readonly "reasoningEffort": (string | null);
  readonly "bootstrapKind": string;
  readonly "sourceWorkflowId": (string | null);
  readonly "sourceWorkflowRevision": (bigint | null);
  readonly "bootstrapHash": (string | null);
  readonly "conceptRetrievalDefault": boolean;
  readonly "title": string;
  readonly "status": string;
  readonly "createdAt": string;
  readonly "updatedAt": string;
}

export const ReadingSessionRowV1Serde: Serde<ReadingSessionRowV1> = defineSerde<ReadingSessionRowV1>({kind:'struct',denyUnknown:true,fields:{
  "id": {shape: {kind: 'string'}},
  "paperId": {shape: {kind: 'string'}},
  "contextSnapshotId": {shape: {kind: 'option', item: {kind: 'string'}}},
  "attachmentIdsJson": {shape: {kind: 'string'}},
  "parseRunIdsJson": {shape: {kind: 'string'}},
  "providerId": {shape: {kind: 'string'}},
  "modelId": {shape: {kind: 'string'}},
  "reasoningEffort": {shape: {kind: 'option', item: {kind: 'string'}}},
  "bootstrapKind": {shape: {kind: 'string'}},
  "sourceWorkflowId": {shape: {kind: 'option', item: {kind: 'string'}}},
  "sourceWorkflowRevision": {shape: {kind: 'option', item: {kind: 'i64'}}},
  "bootstrapHash": {shape: {kind: 'option', item: {kind: 'string'}}},
  "conceptRetrievalDefault": {shape: {kind: 'bool'}},
  "title": {shape: {kind: 'string'}},
  "status": {shape: {kind: 'string'}},
  "createdAt": {shape: {kind: 'string'}},
  "updatedAt": {shape: {kind: 'string'}}
}});

export type PaperPreparationInputV1 =
  {readonly "analysisSources": {readonly "statuses": readonly (string)[]; readonly "pictureCount": bigint}}
  | {readonly "session": {readonly "row": (ReadingSessionRowV1 | null)}}
  | {readonly "snapshotReady": {readonly "attachmentStatuses": readonly (PaperAiReadingAttachmentStatus)[]}}
  | {readonly "imageIdentity": {readonly "contextItemId": string; readonly "existingIds": readonly (string)[]}}
  | {readonly "imageSet": {readonly "requestedIds": readonly (string)[]; readonly "availableIds": readonly (string)[]}};

export const PaperPreparationInputV1Serde: Serde<PaperPreparationInputV1> = defineSerde<PaperPreparationInputV1>({kind:'enum',variants:[
{name:"analysisSources",shape:{kind:'struct',denyUnknown:true,fields:{
  "statuses": {shape: {kind: 'array', item: {kind: 'string'}}},
  "pictureCount": {shape: {kind: 'usize'}}
}}},
{name:"session",shape:{kind:'struct',denyUnknown:true,fields:{
  "row": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => ReadingSessionRowV1Serde.shape}}}
}}},
{name:"snapshotReady",shape:{kind:'struct',denyUnknown:true,fields:{
  "attachmentStatuses": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => PaperAiReadingAttachmentStatusSerde.shape}}}
}}},
{name:"imageIdentity",shape:{kind:'struct',denyUnknown:true,fields:{
  "contextItemId": {shape: {kind: 'string'}},
  "existingIds": {shape: {kind: 'array', item: {kind: 'string'}}}
}}},
{name:"imageSet",shape:{kind:'struct',denyUnknown:true,fields:{
  "requestedIds": {shape: {kind: 'array', item: {kind: 'string'}}},
  "availableIds": {shape: {kind: 'array', item: {kind: 'string'}}}
}}}
]});

export type PaperPreparationDecisionV1 =
  {readonly "session": {readonly "session": PaperAiReadingSessionSummary}}
  | {readonly "ready": {readonly "available": boolean}}
  | {readonly "validated": {}}
  | {readonly "rejected": {readonly "message": string}};

export const PaperPreparationDecisionV1Serde: Serde<PaperPreparationDecisionV1> = defineSerde<PaperPreparationDecisionV1>({kind:'enum',variants:[
{name:"session",shape:{kind:'struct',denyUnknown:true,fields:{
  "session": {shape: {kind: 'ref', resolve: () => PaperAiReadingSessionSummarySerde.shape}}
}}},
{name:"ready",shape:{kind:'struct',denyUnknown:true,fields:{
  "available": {shape: {kind: 'bool'}}
}}},
{name:"validated",shape:{kind:'struct',denyUnknown:true,fields:{

}}},
{name:"rejected",shape:{kind:'struct',denyUnknown:true,fields:{
  "message": {shape: {kind: 'string'}}
}}}
]});
