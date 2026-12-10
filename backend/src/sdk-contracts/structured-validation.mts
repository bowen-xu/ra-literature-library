/** Migrated from packages/workbench-native-sdk/src/structured_validation.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";
import {type EvidenceQuote, EvidenceQuoteSerde} from "@research-assistant/workbench-backend-sdk/candidate-contracts";
import {type CandidateValidationError, CandidateValidationErrorSerde} from "@research-assistant/workbench-backend-sdk/candidate-contracts";

export const CAPABILITY_ID = "literature.structured-validation";

export const CAPABILITY_VERSION = 1;

export type StructuredTargetV1 =
  "portrait"
  | "overview";

export const StructuredTargetV1Serde: Serde<StructuredTargetV1> = defineSerde<StructuredTargetV1>({kind:'enum',variants:[
{name:"portrait",shape:{kind:'unit'},unit:true},
{name:"overview",shape:{kind:'unit'},unit:true}
]});

export interface StructuredValidationInputV1 {
  readonly "target": StructuredTargetV1;
  readonly "candidateJson": string;
  readonly "evidence": readonly (EvidenceQuote)[];
}

export const StructuredValidationInputV1Serde: Serde<StructuredValidationInputV1> = defineSerde<StructuredValidationInputV1>({kind:'struct',denyUnknown:true,fields:{
  "target": {shape: {kind: 'ref', resolve: () => StructuredTargetV1Serde.shape}},
  "candidateJson": {shape: {kind: 'string'}},
  "evidence": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => EvidenceQuoteSerde.shape}}}
}});

export type StructuredValidationOutcomeV1 =
  {readonly "status": "validated"; readonly "input": StructuredValidationInputV1; readonly "canonicalJson": string}
  | {readonly "status": "rejected"; readonly "input": StructuredValidationInputV1; readonly "error": CandidateValidationError};

export const StructuredValidationOutcomeV1Serde: Serde<StructuredValidationOutcomeV1> = defineSerde<StructuredValidationOutcomeV1>({kind:'enum',tag:"status",variants:[
{name:"validated",shape:{kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => StructuredValidationInputV1Serde.shape}},
  "canonicalJson": {shape: {kind: 'string'}}
}}},
{name:"rejected",shape:{kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => StructuredValidationInputV1Serde.shape}},
  "error": {shape: {kind: 'ref', resolve: () => CandidateValidationErrorSerde.shape}}
}}}
]});

/** Original StructuredTargetV1::resource_kind literal mapping. */
export function structuredTargetV1ResourceKind(value: StructuredTargetV1): string {
  if (value === "portrait") return "portrait";
  if (value === "overview") return "structuredReading";
  throw new Error('invalid StructuredTargetV1');
}
