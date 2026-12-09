import {rustEqual,rustTrim,jsonField} from '@research-assistant/workbench-backend-sdk/rust-values';
/** Migrated from packages/workbench-native-sdk/src/knowledge_promotion/paper.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";
import {type AiConceptResolution, AiConceptResolutionSerde} from "../knowledge-promotion.mts";
import {type AiConceptPromotion, AiConceptPromotionSerde} from "../knowledge-promotion.mts";

export interface AiPaperSurfaceFormPromotion {
  readonly "text": string;
  readonly "language": (string | null);
  readonly "anchorIds": readonly (string)[];
}

export const AiPaperSurfaceFormPromotionSerde: Serde<AiPaperSurfaceFormPromotion> = defineSerde<AiPaperSurfaceFormPromotion>({kind:'struct',denyUnknown:true,fields:{
  "text": {shape: {kind: 'string'}},
  "language": {shape: {kind: 'option', item: {kind: 'string'}}},
  "anchorIds": {shape: {kind: 'array', item: {kind: 'string'}}}
}});

export interface AiPaperDefinitionPromotion {
  readonly "statement": string;
  readonly "scopeNote": string;
  readonly "anchorIds": readonly (string)[];
}

export const AiPaperDefinitionPromotionSerde: Serde<AiPaperDefinitionPromotion> = defineSerde<AiPaperDefinitionPromotion>({kind:'struct',denyUnknown:true,fields:{
  "statement": {shape: {kind: 'string'}},
  "scopeNote": {shape: {kind: 'string'}},
  "anchorIds": {shape: {kind: 'array', item: {kind: 'string'}}}
}});

export interface AiPaperConceptPromotion {
  readonly "paperId": string;
  readonly "sourceCandidateId": string;
  readonly "sourceCandidateRevision": bigint;
  readonly "sourceLocalConceptId": string;
  readonly "preferredTerm": string;
  readonly "preferredLanguage": (string | null);
  readonly "surfaceForms": readonly (AiPaperSurfaceFormPromotion)[];
  readonly "paperFunction": string;
  readonly "noveltyStatus": string;
  readonly "explanationStatus": string;
  readonly "explanation": string;
  readonly "disambiguation": string;
  readonly "roleRationale": string;
  readonly "noveltyRationale": string;
  readonly "definitionClaims": readonly (AiPaperDefinitionPromotion)[];
  readonly "anchorIds": readonly (string)[];
  readonly "resolution": AiConceptResolution;
}

export const AiPaperConceptPromotionSerde: Serde<AiPaperConceptPromotion> = defineSerde<AiPaperConceptPromotion>({kind:'struct',denyUnknown:true,fields:{
  "paperId": {shape: {kind: 'string'}},
  "sourceCandidateId": {shape: {kind: 'string'}},
  "sourceCandidateRevision": {shape: {kind: 'i64'}},
  "sourceLocalConceptId": {shape: {kind: 'string'}},
  "preferredTerm": {shape: {kind: 'string'}},
  "preferredLanguage": {shape: {kind: 'option', item: {kind: 'string'}}},
  "surfaceForms": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => AiPaperSurfaceFormPromotionSerde.shape}}},
  "paperFunction": {shape: {kind: 'string'}},
  "noveltyStatus": {shape: {kind: 'string'}},
  "explanationStatus": {shape: {kind: 'string'}},
  "explanation": {shape: {kind: 'string'}},
  "disambiguation": {shape: {kind: 'string'}},
  "roleRationale": {shape: {kind: 'string'}},
  "noveltyRationale": {shape: {kind: 'string'}},
  "definitionClaims": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => AiPaperDefinitionPromotionSerde.shape}}},
  "anchorIds": {shape: {kind: 'array', item: {kind: 'string'}}},
  "resolution": {shape: {kind: 'ref', resolve: () => AiConceptResolutionSerde.shape}}
}});

export interface PaperConceptPreparationV1 {
  readonly "base": AiConceptPromotion;
  readonly "surfaceForms": readonly (AiPaperSurfaceFormPromotion)[];
  readonly "definitionClaims": readonly (AiPaperDefinitionPromotion)[];
}

export const PaperConceptPreparationV1Serde: Serde<PaperConceptPreparationV1> = defineSerde<PaperConceptPreparationV1>({kind:'struct',denyUnknown:true,fields:{
  "base": {shape: {kind: 'ref', resolve: () => AiConceptPromotionSerde.shape}},
  "surfaceForms": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => AiPaperSurfaceFormPromotionSerde.shape}}},
  "definitionClaims": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => AiPaperDefinitionPromotionSerde.shape}}}
}});


export function paperConceptPreparationMatchesSource(prepared:PaperConceptPreparationV1,draft:AiPaperConceptPromotion):boolean{
 const disambiguation=rustTrim(draft.disambiguation);
 return prepared.base.term===draft.preferredTerm&&prepared.base.language===draft.preferredLanguage&&prepared.base.explanation===draft.explanation
  &&prepared.base.disambiguation===(disambiguation===''?null:disambiguation)&&prepared.base.domain===null&&prepared.base.tradition===null&&prepared.base.period===null
  &&rustEqual(prepared.base.resolution,draft.resolution)&&rustEqual(prepared.base.anchorIds,draft.anchorIds)
  &&rustEqual(prepared.surfaceForms,draft.surfaceForms.filter(form=>!(form.text===draft.preferredTerm&&form.language===draft.preferredLanguage)))
  &&rustEqual(prepared.definitionClaims,draft.definitionClaims);
}
