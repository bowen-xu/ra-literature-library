/** Migrated from packages/workbench-native-sdk/src/reading_units/accepted.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";

export interface AcceptedReadingUnitV1 {
  readonly "projectId": (string | null);
  readonly "paperId": string;
  readonly "unitKind": string;
  readonly "title": string;
  readonly "body": string;
  readonly "provenanceKind": string;
  readonly "epistemicRole": string;
  readonly "anchorIds": readonly (string)[];
  readonly "candidateId": string;
  readonly "candidateRevision": bigint;
}

export const AcceptedReadingUnitV1Serde: Serde<AcceptedReadingUnitV1> = defineSerde<AcceptedReadingUnitV1>({kind:'struct',denyUnknown:true,fields:{
  "projectId": {shape: {kind: 'option', item: {kind: 'string'}}},
  "paperId": {shape: {kind: 'string'}},
  "unitKind": {shape: {kind: 'string'}},
  "title": {shape: {kind: 'string'}},
  "body": {shape: {kind: 'string'}},
  "provenanceKind": {shape: {kind: 'string'}},
  "epistemicRole": {shape: {kind: 'string'}},
  "anchorIds": {shape: {kind: 'array', item: {kind: 'string'}}},
  "candidateId": {shape: {kind: 'string'}},
  "candidateRevision": {shape: {kind: 'i64'}}
}});
