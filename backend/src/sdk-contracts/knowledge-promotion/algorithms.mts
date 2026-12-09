/** Migrated from packages/workbench-native-sdk/src/knowledge_promotion/algorithms.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";

export interface SharedFoundationsDraft {
  readonly "paperIds": readonly (string)[];
}

export const SharedFoundationsDraftSerde: Serde<SharedFoundationsDraft> = defineSerde<SharedFoundationsDraft>({kind:'struct',denyUnknown:true,fields:{
  "paperIds": {shape: {kind: 'array', item: {kind: 'string'}}}
}});

export interface ConceptEvolutionEvent {
  readonly "ordinal": bigint;
  readonly "conceptId": string;
  readonly "conceptRevision": bigint;
  readonly "conceptLabel": string;
  readonly "paperId": string;
  readonly "paperTitle": string;
  readonly "issuedYear": (bigint | null);
  readonly "assertionId": string;
  readonly "assertionRevision": bigint;
  readonly "paperFunction": string;
  readonly "noveltyStatus": string;
  readonly "eventKind": string;
  readonly "explanation": string;
  readonly "evidenceAnchorId": (string | null);
}

export const ConceptEvolutionEventSerde: Serde<ConceptEvolutionEvent> = defineSerde<ConceptEvolutionEvent>({kind:'struct',denyUnknown:false,fields:{
  "ordinal": {shape: {kind: 'i64'}},
  "conceptId": {shape: {kind: 'string'}},
  "conceptRevision": {shape: {kind: 'i64'}},
  "conceptLabel": {shape: {kind: 'string'}},
  "paperId": {shape: {kind: 'string'}},
  "paperTitle": {shape: {kind: 'string'}},
  "issuedYear": {shape: {kind: 'option', item: {kind: 'i64'}}, skipNone: true},
  "assertionId": {shape: {kind: 'string'}},
  "assertionRevision": {shape: {kind: 'i64'}},
  "paperFunction": {shape: {kind: 'string'}},
  "noveltyStatus": {shape: {kind: 'string'}},
  "eventKind": {shape: {kind: 'string'}},
  "explanation": {shape: {kind: 'string'}},
  "evidenceAnchorId": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true}
}});

export interface SharedFoundationConcept {
  readonly "conceptId": string;
  readonly "conceptRevision": bigint;
  readonly "label": string;
  readonly "weight": number;
}

export const SharedFoundationConceptSerde: Serde<SharedFoundationConcept> = defineSerde<SharedFoundationConcept>({kind:'struct',denyUnknown:false,fields:{
  "conceptId": {shape: {kind: 'string'}},
  "conceptRevision": {shape: {kind: 'i64'}},
  "label": {shape: {kind: 'string'}},
  "weight": {shape: {kind: 'f64'}}
}});

export interface PaperFoundationSimilarity {
  readonly "ordinal": bigint;
  readonly "leftPaperId": string;
  readonly "leftPaperTitle": string;
  readonly "rightPaperId": string;
  readonly "rightPaperTitle": string;
  readonly "sharedConcepts": readonly (SharedFoundationConcept)[];
  readonly "weightedJaccard": number;
  readonly "sharedConceptCount": bigint;
  readonly "leftFoundationCount": bigint;
  readonly "rightFoundationCount": bigint;
}

export const PaperFoundationSimilaritySerde: Serde<PaperFoundationSimilarity> = defineSerde<PaperFoundationSimilarity>({kind:'struct',denyUnknown:false,fields:{
  "ordinal": {shape: {kind: 'i64'}},
  "leftPaperId": {shape: {kind: 'string'}},
  "leftPaperTitle": {shape: {kind: 'string'}},
  "rightPaperId": {shape: {kind: 'string'}},
  "rightPaperTitle": {shape: {kind: 'string'}},
  "sharedConcepts": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => SharedFoundationConceptSerde.shape}}},
  "weightedJaccard": {shape: {kind: 'f64'}},
  "sharedConceptCount": {shape: {kind: 'i64'}},
  "leftFoundationCount": {shape: {kind: 'i64'}},
  "rightFoundationCount": {shape: {kind: 'i64'}}
}});

export interface ConceptAlgorithmRun {
  readonly "id": string;
  readonly "algorithmKind": string;
  readonly "algorithmId": string;
  readonly "algorithmVersion": bigint;
  readonly "parametersHash": string;
  readonly "conceptRevisionWatermark": bigint;
  readonly "relationRevisionWatermark": bigint;
  readonly "paperScopeHash": string;
  readonly "status": string;
  readonly "resultCount": bigint;
  readonly "createdAt": string;
  readonly "startedAt": string;
  readonly "finishedAt": (string | null);
  readonly "evolutionEvents": readonly (ConceptEvolutionEvent)[];
  readonly "foundationSimilarities": readonly (PaperFoundationSimilarity)[];
}

export const ConceptAlgorithmRunSerde: Serde<ConceptAlgorithmRun> = defineSerde<ConceptAlgorithmRun>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "algorithmKind": {shape: {kind: 'string'}},
  "algorithmId": {shape: {kind: 'string'}},
  "algorithmVersion": {shape: {kind: 'i64'}},
  "parametersHash": {shape: {kind: 'string'}},
  "conceptRevisionWatermark": {shape: {kind: 'i64'}},
  "relationRevisionWatermark": {shape: {kind: 'i64'}},
  "paperScopeHash": {shape: {kind: 'string'}},
  "status": {shape: {kind: 'string'}},
  "resultCount": {shape: {kind: 'i64'}},
  "createdAt": {shape: {kind: 'string'}},
  "startedAt": {shape: {kind: 'string'}},
  "finishedAt": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "evolutionEvents": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => ConceptEvolutionEventSerde.shape}}},
  "foundationSimilarities": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => PaperFoundationSimilaritySerde.shape}}}
}});

export type AlgorithmIdKindV1 =
  "evolution"
  | "run";

export const AlgorithmIdKindV1Serde: Serde<AlgorithmIdKindV1> = defineSerde<AlgorithmIdKindV1>({kind:'enum',variants:[
{name:"evolution",shape:{kind:'unit'},unit:true},
{name:"run",shape:{kind:'unit'},unit:true}
]});

export type EvolutionEventKindV1 =
  "introduced"
  | "adapted"
  | "reused"
  | "unclear";

export const EvolutionEventKindV1Serde: Serde<EvolutionEventKindV1> = defineSerde<EvolutionEventKindV1>({kind:'enum',variants:[
{name:"introduced",shape:{kind:'unit'},unit:true},
{name:"adapted",shape:{kind:'unit'},unit:true},
{name:"reused",shape:{kind:'unit'},unit:true},
{name:"unclear",shape:{kind:'unit'},unit:true}
]});

/** Original EvolutionEventKindV1::as_str literal mapping. */
export function evolutionEventKindV1AsStr(value: EvolutionEventKindV1): string {
  if (value === "introduced") return "introduced";
  if (value === "adapted") return "adapted";
  if (value === "reused") return "reused";
  if (value === "unclear") return "unclear";
  throw new Error('invalid EvolutionEventKindV1');
}
