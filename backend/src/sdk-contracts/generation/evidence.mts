/** Migrated from packages/workbench-native-sdk/src/generation/evidence.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";

export const PAGE_EVIDENCE_CONFIG_VERSION = "paper-overview-pages-v1";

export interface AiEvidencePreview {
  readonly "citationKey": string;
  readonly "anchorId": string;
  readonly "paperTitle": string;
  readonly "attachmentId": string;
  readonly "contentSha256": string;
  readonly "pageIndex": bigint;
  readonly "pageLabel": (string | null);
  readonly "quoteExact": string;
  readonly "contextText": string;
  readonly "relationKind": string;
}

export const AiEvidencePreviewSerde: Serde<AiEvidencePreview> = defineSerde<AiEvidencePreview>({kind:'struct',denyUnknown:false,fields:{
  "citationKey": {shape: {kind: 'string'}},
  "anchorId": {shape: {kind: 'string'}},
  "paperTitle": {shape: {kind: 'string'}},
  "attachmentId": {shape: {kind: 'string'}},
  "contentSha256": {shape: {kind: 'string'}},
  "pageIndex": {shape: {kind: 'i64'}},
  "pageLabel": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "quoteExact": {shape: {kind: 'string'}},
  "contextText": {shape: {kind: 'string'}},
  "relationKind": {shape: {kind: 'string'}}
}});

export interface AttachmentEvidence {
  readonly "paperId": string;
  readonly "paperTitle": string;
  readonly "contentSha256": string;
  readonly "indexState": string;
}

export const AttachmentEvidenceSerde: Serde<AttachmentEvidence> = defineSerde<AttachmentEvidence>({kind:'struct',denyUnknown:true,fields:{
  "paperId": {shape: {kind: 'string'}},
  "paperTitle": {shape: {kind: 'string'}},
  "contentSha256": {shape: {kind: 'string'}},
  "indexState": {shape: {kind: 'string'}}
}});

export interface OverviewPageEvidence {
  readonly "anchorId": string;
  readonly "paperId": string;
  readonly "paperTitle": string;
  readonly "attachmentId": string;
  readonly "contentSha256": string;
  readonly "pageIndex": bigint;
  readonly "quoteExact": string;
  readonly "quotePrefix": string;
  readonly "quoteSuffix": string;
}

export const OverviewPageEvidenceSerde: Serde<OverviewPageEvidence> = defineSerde<OverviewPageEvidence>({kind:'struct',denyUnknown:true,fields:{
  "anchorId": {shape: {kind: 'string'}},
  "paperId": {shape: {kind: 'string'}},
  "paperTitle": {shape: {kind: 'string'}},
  "attachmentId": {shape: {kind: 'string'}},
  "contentSha256": {shape: {kind: 'string'}},
  "pageIndex": {shape: {kind: 'i64'}},
  "quoteExact": {shape: {kind: 'string'}},
  "quotePrefix": {shape: {kind: 'string'}},
  "quoteSuffix": {shape: {kind: 'string'}}
}});

export interface PreparedPageEvidence {
  readonly "source": OverviewPageEvidence;
  readonly "citationKey": string;
  readonly "context": string;
}

export const PreparedPageEvidenceSerde: Serde<PreparedPageEvidence> = defineSerde<PreparedPageEvidence>({kind:'struct',denyUnknown:true,fields:{
  "source": {shape: {kind: 'ref', resolve: () => OverviewPageEvidenceSerde.shape}},
  "citationKey": {shape: {kind: 'string'}},
  "context": {shape: {kind: 'string'}}
}});

export interface AnchorEvidence {
  readonly "anchorId": string;
  readonly "paperId": string;
  readonly "paperTitle": string;
  readonly "attachmentId": string;
  readonly "contentSha256": string;
  readonly "pageIndex": bigint;
  readonly "pageLabel": (string | null);
  readonly "quoteExact": string;
  readonly "quotePrefix": string;
  readonly "quoteSuffix": string;
}

export const AnchorEvidenceSerde: Serde<AnchorEvidence> = defineSerde<AnchorEvidence>({kind:'struct',denyUnknown:true,fields:{
  "anchorId": {shape: {kind: 'string'}},
  "paperId": {shape: {kind: 'string'}},
  "paperTitle": {shape: {kind: 'string'}},
  "attachmentId": {shape: {kind: 'string'}},
  "contentSha256": {shape: {kind: 'string'}},
  "pageIndex": {shape: {kind: 'i64'}},
  "pageLabel": {shape: {kind: 'option', item: {kind: 'string'}}},
  "quoteExact": {shape: {kind: 'string'}},
  "quotePrefix": {shape: {kind: 'string'}},
  "quoteSuffix": {shape: {kind: 'string'}}
}});
