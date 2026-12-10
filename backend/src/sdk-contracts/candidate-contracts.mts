/** Migrated from packages/workbench-native-sdk/src/candidate_contracts.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {Serde} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";

export type CandidateValidationError =
  {readonly "kind": "invalidInput"; readonly "detail": string}
  | {readonly "kind": "validation"; readonly "detail": {readonly "path": string; readonly "message": string}};

export const CandidateValidationErrorSerde: Serde<CandidateValidationError> = defineSerde<CandidateValidationError>({kind:'enum',denyUnknown:true,tag:"kind",content:"detail",variants:[
{name:"invalidInput",shape:{kind: 'string'}},
{name:"validation",shape:{kind:'struct',denyUnknown:true,fields:{
  "path": {shape: {kind: 'string'}},
  "message": {shape: {kind: 'string'}}
}}}
]});

export interface EvidenceQuote {
  readonly "citationKey": string;
  readonly "quoteExact": string;
}

export const EvidenceQuoteSerde: Serde<EvidenceQuote> = defineSerde<EvidenceQuote>({kind:'struct',denyUnknown:true,fields:{
  "citationKey": {shape: {kind: 'string'}},
  "quoteExact": {shape: {kind: 'string'}}
}});

export type {AiOverviewProfileContext} from "./candidate-contracts/template.mts";
export {AiOverviewProfileContextSerde} from "./candidate-contracts/template.mts";
export type {AiReadingProfileRef} from "./candidate-contracts/template.mts";
export {AiReadingProfileRefSerde} from "./candidate-contracts/template.mts";
export type {PaperTemplateRef} from "./candidate-contracts/template.mts";
export {PaperTemplateRefSerde} from "./candidate-contracts/template.mts";
export type {PaperTemplateSnapshot} from "./candidate-contracts/template.mts";
export {PaperTemplateSnapshotSerde} from "./candidate-contracts/template.mts";

/** Original thiserror Display messages, without platform ownership. */
export function candidateValidationErrorMessage(value:CandidateValidationError):string{
 if(value["kind"]==="invalidInput")return ""+String(value["detail"])+"";
 if(value["kind"]==="validation")return ""+String(value["detail"]["path"])+": "+String(value["detail"]["message"])+"";
 throw new Error('invalid CandidateValidationError');
}

export {templateFieldIdentity, validTemplateColor, validTemplateSnapshot} from './candidate-contracts/template-wire.mts';
export {paperTemplateRefId, paperTemplateRefRevision} from './candidate-contracts/template.mts';
