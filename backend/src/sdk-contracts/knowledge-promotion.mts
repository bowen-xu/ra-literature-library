import {FoundationRejectionV1Serde} from './knowledge-promotion/foundations.mts';
import {PaperFoundationSimilaritySerde} from './knowledge-promotion/algorithms.mts';
import {paperConceptPreparationMatchesSource} from './knowledge-promotion/paper.mts';
import {decodePayload} from './paper-context-wire/codec.mts';
/** Migrated from packages/workbench-native-sdk/src/knowledge_promotion.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";
import {type AiPaperConceptPromotion, AiPaperConceptPromotionSerde} from "./knowledge-promotion/paper.mts";
import {type FoundationInputV1, FoundationInputV1Serde} from "./knowledge-promotion/foundations.mts";
import {type AlgorithmIdKindV1, AlgorithmIdKindV1Serde} from "./knowledge-promotion/algorithms.mts";
import {type RelationDraftFactsV1, RelationDraftFactsV1Serde} from "./knowledge-promotion/relation.mts";
import {type ConceptCaptureDraft, ConceptCaptureDraftSerde} from "./knowledge-promotion/capture.mts";
import {type NewConceptDetails, NewConceptDetailsSerde} from "./concepts.mts";
import {type EvolutionEventKindV1, EvolutionEventKindV1Serde} from "./knowledge-promotion/algorithms.mts";
import {type RelationNodeKindV1, RelationNodeKindV1Serde} from "./knowledge-promotion/relation.mts";
import {type RelationRevisionRejectionV1, RelationRevisionRejectionV1Serde} from "./knowledge-promotion/relation.mts";
import {type RelationSearchPlanV1, RelationSearchPlanV1Serde} from "./knowledge-promotion/relation.mts";
import {type DefinitionRevisionRejectionV1, DefinitionRevisionRejectionV1Serde} from "./knowledge-promotion/manual.mts";
import {type ConceptCapturePlanV1, ConceptCapturePlanV1Serde} from "./knowledge-promotion/capture.mts";
import {type PaperConceptPreparationV1, PaperConceptPreparationV1Serde} from "./knowledge-promotion/paper.mts";
import {type ConceptTermPlanV1, ConceptTermPlanV1Serde} from "./concepts.mts";

export type AiConceptResolution =
  "createNew"
  | {readonly "linkExisting": string}
  | "unresolved";

export const AiConceptResolutionSerde: Serde<AiConceptResolution> = defineSerde<AiConceptResolution>({kind:'enum',variants:[
{name:"createNew",shape:{kind:'unit'},unit:true},
{name:"linkExisting",shape:{kind: 'string'}},
{name:"unresolved",shape:{kind:'unit'},unit:true}
]});

export interface AiConceptPromotion {
  readonly "term": string;
  readonly "language": (string | null);
  readonly "explanation": string;
  readonly "disambiguation": (string | null);
  readonly "domain": (string | null);
  readonly "tradition": (string | null);
  readonly "period": (string | null);
  readonly "resolution": AiConceptResolution;
  readonly "anchorIds": readonly (string)[];
}

export const AiConceptPromotionSerde: Serde<AiConceptPromotion> = defineSerde<AiConceptPromotion>({kind:'struct',denyUnknown:false,fields:{
  "term": {shape: {kind: 'string'}},
  "language": {shape: {kind: 'option', item: {kind: 'string'}}},
  "explanation": {shape: {kind: 'string'}},
  "disambiguation": {shape: {kind: 'option', item: {kind: 'string'}}},
  "domain": {shape: {kind: 'option', item: {kind: 'string'}}},
  "tradition": {shape: {kind: 'option', item: {kind: 'string'}}},
  "period": {shape: {kind: 'option', item: {kind: 'string'}}},
  "resolution": {shape: {kind: 'ref', resolve: () => AiConceptResolutionSerde.shape}},
  "anchorIds": {shape: {kind: 'array', item: {kind: 'string'}}}
}});

export interface AiDefinitionPromotion {
  readonly "conceptId": string;
  readonly "statement": string;
  readonly "scopeNote": (string | null);
  readonly "anchorIds": readonly (string)[];
}

export const AiDefinitionPromotionSerde: Serde<AiDefinitionPromotion> = defineSerde<AiDefinitionPromotion>({kind:'struct',denyUnknown:false,fields:{
  "conceptId": {shape: {kind: 'string'}},
  "statement": {shape: {kind: 'string'}},
  "scopeNote": {shape: {kind: 'option', item: {kind: 'string'}}},
  "anchorIds": {shape: {kind: 'array', item: {kind: 'string'}}}
}});

export interface AiRelationPromotion {
  readonly "projectId": (string | null);
  readonly "subjectConceptId": string;
  readonly "predicateKind": string;
  readonly "objectConceptId": string;
  readonly "scopeNote": (string | null);
  readonly "anchorIds": readonly (string)[];
}

export const AiRelationPromotionSerde: Serde<AiRelationPromotion> = defineSerde<AiRelationPromotion>({kind:'struct',denyUnknown:false,fields:{
  "projectId": {shape: {kind: 'option', item: {kind: 'string'}}},
  "subjectConceptId": {shape: {kind: 'string'}},
  "predicateKind": {shape: {kind: 'string'}},
  "objectConceptId": {shape: {kind: 'string'}},
  "scopeNote": {shape: {kind: 'option', item: {kind: 'string'}}},
  "anchorIds": {shape: {kind: 'array', item: {kind: 'string'}}}
}});

export type KnowledgePromotionV1 =
  (AiPaperConceptPromotion & {readonly "kind": "paperConcept"})
  | (AiConceptPromotion & {readonly "kind": "concept"})
  | (AiDefinitionPromotion & {readonly "kind": "definition"})
  | (AiRelationPromotion & {readonly "kind": "relation"});

export const KnowledgePromotionV1Serde: Serde<KnowledgePromotionV1> = defineSerde<KnowledgePromotionV1>({kind:'enum',tag:"kind",variants:[
{name:"paperConcept",shape:{kind: 'ref', resolve: () => AiPaperConceptPromotionSerde.shape}},
{name:"concept",shape:{kind: 'ref', resolve: () => AiConceptPromotionSerde.shape}},
{name:"definition",shape:{kind: 'ref', resolve: () => AiDefinitionPromotionSerde.shape}},
{name:"relation",shape:{kind: 'ref', resolve: () => AiRelationPromotionSerde.shape}}
]});

export type KnowledgeValidationInputV1 =
  {readonly "kind": "foundationScope"; readonly "invalidId": boolean; readonly "uniquePapers": bigint}
  | {readonly "kind": "foundationComparison"; readonly "input": FoundationInputV1}
  | {readonly "kind": "algorithmId"; readonly "purpose": AlgorithmIdKindV1; readonly "isEmpty": boolean; readonly "bytes": bigint}
  | {readonly "kind": "evolutionEvents"; readonly "snapshotSha256": readonly [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number]; readonly "noveltyStatuses": readonly ((string | null))[]}
  | {readonly "kind": "identityMergeRationale"; readonly "characters": bigint}
  | {readonly "kind": "identityMergeShape"; readonly "sourceCount": bigint; readonly "survivorIsEmpty": boolean; readonly "duplicateSources": boolean; readonly "includesSurvivor": boolean}
  | {readonly "kind": "identitySplitShape"; readonly "sourceCount": bigint; readonly "rationaleCharacters": bigint; readonly "duplicateSources": boolean}
  | {readonly "kind": "identityTarget"; readonly "snapshotSha256": readonly [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number]; readonly "mapped": boolean; readonly "hasChildren": boolean}
  | {readonly "kind": "identitySnapshot"; readonly "snapshotSha256": readonly [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number]}
  | {readonly "kind": "identitySplitEvent"; readonly "snapshotSha256": readonly [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number]; readonly "isMerge": boolean; readonly "selectedAreActive": boolean}
  | {readonly "kind": "identityMappingDeleted"; readonly "changed": bigint}
  | {readonly "kind": "relationDraft"; readonly "facts": RelationDraftFactsV1}
  | {readonly "kind": "relationNode"; readonly "nodeKind": string; readonly "idIsEmpty": boolean; readonly "idBytes": bigint}
  | {readonly "kind": "relationEndpoints"; readonly "same": boolean; readonly "subjectSha256": readonly [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number]; readonly "objectSha256": readonly [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number]}
  | {readonly "kind": "relationRevision"; readonly "currentRevision": (bigint | null); readonly "expectedRevision": (bigint | null); readonly "currentSha256": (readonly [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number] | null)}
  | {readonly "kind": "relationSearch"; readonly "queryCharacters": bigint}
  | {readonly "kind": "manualDefinition"; readonly "conceptIdentitySha256": readonly [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number]; readonly "statementIsEmpty": boolean}
  | {readonly "kind": "definitionRevision"; readonly "expectedRevision": (bigint | null); readonly "currentRevision": (bigint | null)}
  | {readonly "kind": "revisionKind"; readonly "objectKind": string}
  | {readonly "kind": "capture"; readonly "draft": ConceptCaptureDraft; readonly "quote": string}
  | {readonly "kind": "paperConcept"; readonly "draft": AiPaperConceptPromotion}
  | {readonly "kind": "origin"; readonly "provenanceKind": string; readonly "anchorIds": readonly (string)[]}
  | {readonly "kind": "uniqueAnchor"; readonly "duplicate": boolean}
  | {readonly "kind": "term"; readonly "text": string; readonly "language": string}
  | {readonly "kind": "details"; readonly "details": NewConceptDetails}
  | {readonly "kind": "nameCollision"; readonly "collision": boolean}
  | {readonly "kind": "definition"; readonly "statement": string; readonly "scopeNote": string}
  | {readonly "kind": "predicate"; readonly "predicateKind": string}
  | {readonly "kind": "differentConcepts"; readonly "same": boolean}
  | {readonly "kind": "node"; readonly "id": string};

export const KnowledgeValidationInputV1Serde: Serde<KnowledgeValidationInputV1> = defineSerde<KnowledgeValidationInputV1>({kind:'enum',tag:"kind",variants:[
{name:"foundationScope",shape:{kind:'struct',denyUnknown:true,fields:{
  "invalidId": {shape: {kind: 'bool'}},
  "uniquePapers": {shape: {kind: 'usize'}}
}}},
{name:"foundationComparison",shape:{kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => FoundationInputV1Serde.shape}}
}}},
{name:"algorithmId",shape:{kind:'struct',denyUnknown:true,fields:{
  "purpose": {shape: {kind: 'ref', resolve: () => AlgorithmIdKindV1Serde.shape}},
  "isEmpty": {shape: {kind: 'bool'}},
  "bytes": {shape: {kind: 'usize'}}
}}},
{name:"evolutionEvents",shape:{kind:'struct',denyUnknown:true,fields:{
  "snapshotSha256": {shape: {kind: 'tuple', items: [{kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}]}},
  "noveltyStatuses": {shape: {kind: 'array', item: {kind: 'option', item: {kind: 'string'}}}}
}}},
{name:"identityMergeRationale",shape:{kind:'struct',denyUnknown:true,fields:{
  "characters": {shape: {kind: 'usize'}}
}}},
{name:"identityMergeShape",shape:{kind:'struct',denyUnknown:true,fields:{
  "sourceCount": {shape: {kind: 'usize'}},
  "survivorIsEmpty": {shape: {kind: 'bool'}},
  "duplicateSources": {shape: {kind: 'bool'}},
  "includesSurvivor": {shape: {kind: 'bool'}}
}}},
{name:"identitySplitShape",shape:{kind:'struct',denyUnknown:true,fields:{
  "sourceCount": {shape: {kind: 'usize'}},
  "rationaleCharacters": {shape: {kind: 'usize'}},
  "duplicateSources": {shape: {kind: 'bool'}}
}}},
{name:"identityTarget",shape:{kind:'struct',denyUnknown:true,fields:{
  "snapshotSha256": {shape: {kind: 'tuple', items: [{kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}]}},
  "mapped": {shape: {kind: 'bool'}},
  "hasChildren": {shape: {kind: 'bool'}}
}}},
{name:"identitySnapshot",shape:{kind:'struct',denyUnknown:true,fields:{
  "snapshotSha256": {shape: {kind: 'tuple', items: [{kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}]}}
}}},
{name:"identitySplitEvent",shape:{kind:'struct',denyUnknown:true,fields:{
  "snapshotSha256": {shape: {kind: 'tuple', items: [{kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}]}},
  "isMerge": {shape: {kind: 'bool'}},
  "selectedAreActive": {shape: {kind: 'bool'}}
}}},
{name:"identityMappingDeleted",shape:{kind:'struct',denyUnknown:true,fields:{
  "changed": {shape: {kind: 'usize'}}
}}},
{name:"relationDraft",shape:{kind:'struct',denyUnknown:true,fields:{
  "facts": {shape: {kind: 'ref', resolve: () => RelationDraftFactsV1Serde.shape}}
}}},
{name:"relationNode",shape:{kind:'struct',denyUnknown:true,fields:{
  "nodeKind": {shape: {kind: 'string'}},
  "idIsEmpty": {shape: {kind: 'bool'}},
  "idBytes": {shape: {kind: 'usize'}}
}}},
{name:"relationEndpoints",shape:{kind:'struct',denyUnknown:true,fields:{
  "same": {shape: {kind: 'bool'}},
  "subjectSha256": {shape: {kind: 'tuple', items: [{kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}]}},
  "objectSha256": {shape: {kind: 'tuple', items: [{kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}]}}
}}},
{name:"relationRevision",shape:{kind:'struct',denyUnknown:true,fields:{
  "currentRevision": {shape: {kind: 'option', item: {kind: 'i64'}}},
  "expectedRevision": {shape: {kind: 'option', item: {kind: 'i64'}}},
  "currentSha256": {shape: {kind: 'option', item: {kind: 'tuple', items: [{kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}]}}}
}}},
{name:"relationSearch",shape:{kind:'struct',denyUnknown:true,fields:{
  "queryCharacters": {shape: {kind: 'usize'}}
}}},
{name:"manualDefinition",shape:{kind:'struct',denyUnknown:true,fields:{
  "conceptIdentitySha256": {shape: {kind: 'tuple', items: [{kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}, {kind: 'u8'}]}},
  "statementIsEmpty": {shape: {kind: 'bool'}}
}}},
{name:"definitionRevision",shape:{kind:'struct',denyUnknown:true,fields:{
  "expectedRevision": {shape: {kind: 'option', item: {kind: 'i64'}}},
  "currentRevision": {shape: {kind: 'option', item: {kind: 'i64'}}}
}}},
{name:"revisionKind",shape:{kind:'struct',denyUnknown:true,fields:{
  "objectKind": {shape: {kind: 'string'}}
}}},
{name:"capture",shape:{kind:'struct',denyUnknown:true,fields:{
  "draft": {shape: {kind: 'ref', resolve: () => ConceptCaptureDraftSerde.shape}},
  "quote": {shape: {kind: 'string'}}
}}},
{name:"paperConcept",shape:{kind:'struct',denyUnknown:true,fields:{
  "draft": {shape: {kind: 'ref', resolve: () => AiPaperConceptPromotionSerde.shape}}
}}},
{name:"origin",shape:{kind:'struct',denyUnknown:true,fields:{
  "provenanceKind": {shape: {kind: 'string'}},
  "anchorIds": {shape: {kind: 'array', item: {kind: 'string'}}}
}}},
{name:"uniqueAnchor",shape:{kind:'struct',denyUnknown:true,fields:{
  "duplicate": {shape: {kind: 'bool'}}
}}},
{name:"term",shape:{kind:'struct',denyUnknown:true,fields:{
  "text": {shape: {kind: 'string'}},
  "language": {shape: {kind: 'string'}}
}}},
{name:"details",shape:{kind:'struct',denyUnknown:true,fields:{
  "details": {shape: {kind: 'ref', resolve: () => NewConceptDetailsSerde.shape}}
}}},
{name:"nameCollision",shape:{kind:'struct',denyUnknown:true,fields:{
  "collision": {shape: {kind: 'bool'}}
}}},
{name:"definition",shape:{kind:'struct',denyUnknown:true,fields:{
  "statement": {shape: {kind: 'string'}},
  "scopeNote": {shape: {kind: 'string'}}
}}},
{name:"predicate",shape:{kind:'struct',denyUnknown:true,fields:{
  "predicateKind": {shape: {kind: 'string'}}
}}},
{name:"differentConcepts",shape:{kind:'struct',denyUnknown:true,fields:{
  "same": {shape: {kind: 'bool'}}
}}},
{name:"node",shape:{kind:'struct',denyUnknown:true,fields:{
  "id": {shape: {kind: 'string'}}
}}}
]});

export type KnowledgeValidationDecisionV1 =
  {readonly "kind": "foundationComparison"; readonly "result": SerdeResult<string, string>}
  | {readonly "kind": "evolutionEvents"; readonly "result": SerdeResult<readonly (EvolutionEventKindV1)[], string>}
  | {readonly "kind": "relationNode"; readonly "result": SerdeResult<RelationNodeKindV1, string>}
  | {readonly "kind": "relationRevision"; readonly "rejection": (RelationRevisionRejectionV1 | null)}
  | {readonly "kind": "relationSearch"; readonly "result": SerdeResult<RelationSearchPlanV1, string>}
  | {readonly "kind": "definitionRevision"; readonly "rejection": (DefinitionRevisionRejectionV1 | null)}
  | {readonly "kind": "capture"; readonly "prepared": ConceptCapturePlanV1}
  | {readonly "kind": "paperConcept"; readonly "result": SerdeResult<PaperConceptPreparationV1, string>}
  | {readonly "kind": "checked"; readonly "rejection": (string | null)}
  | {readonly "kind": "term"; readonly "prepared": ConceptTermPlanV1}
  | {readonly "kind": "details"; readonly "result": SerdeResult<readonly [NewConceptDetails, string], string>}
  | {readonly "kind": "definition"; readonly "result": SerdeResult<readonly [string, string], string>};

export const KnowledgeValidationDecisionV1Serde: Serde<KnowledgeValidationDecisionV1> = defineSerde<KnowledgeValidationDecisionV1>({kind:'enum',tag:"kind",variants:[
{name:"foundationComparison",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'string'}},{name:'Err',shape:{kind: 'string'}}]}}
}}},
{name:"evolutionEvents",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'array', item: {kind: 'ref', resolve: () => EvolutionEventKindV1Serde.shape}}},{name:'Err',shape:{kind: 'string'}}]}}
}}},
{name:"relationNode",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'ref', resolve: () => RelationNodeKindV1Serde.shape}},{name:'Err',shape:{kind: 'string'}}]}}
}}},
{name:"relationRevision",shape:{kind:'struct',denyUnknown:true,fields:{
  "rejection": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => RelationRevisionRejectionV1Serde.shape}}}
}}},
{name:"relationSearch",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'ref', resolve: () => RelationSearchPlanV1Serde.shape}},{name:'Err',shape:{kind: 'string'}}]}}
}}},
{name:"definitionRevision",shape:{kind:'struct',denyUnknown:true,fields:{
  "rejection": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => DefinitionRevisionRejectionV1Serde.shape}}}
}}},
{name:"capture",shape:{kind:'struct',denyUnknown:true,fields:{
  "prepared": {shape: {kind: 'ref', resolve: () => ConceptCapturePlanV1Serde.shape}}
}}},
{name:"paperConcept",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'ref', resolve: () => PaperConceptPreparationV1Serde.shape}},{name:'Err',shape:{kind: 'string'}}]}}
}}},
{name:"checked",shape:{kind:'struct',denyUnknown:true,fields:{
  "rejection": {shape: {kind: 'option', item: {kind: 'string'}}}
}}},
{name:"term",shape:{kind:'struct',denyUnknown:true,fields:{
  "prepared": {shape: {kind: 'ref', resolve: () => ConceptTermPlanV1Serde.shape}}
}}},
{name:"details",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'tuple', items: [{kind: 'ref', resolve: () => NewConceptDetailsSerde.shape}, {kind: 'string'}]}},{name:'Err',shape:{kind: 'string'}}]}}
}}},
{name:"definition",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'tuple', items: [{kind: 'string'}, {kind: 'string'}]}},{name:'Err',shape:{kind: 'string'}}]}}
}}}
]});

export * as algorithms from "./knowledge-promotion/algorithms.mts";
export * as capture from "./knowledge-promotion/capture.mts";
export * as foundations from "./knowledge-promotion/foundations.mts";
export * as identity from "./knowledge-promotion/identity.mts";
export * as manual from "./knowledge-promotion/manual.mts";
export * as models from "./knowledge-promotion/models.mts";
export * as paper from "./knowledge-promotion/paper.mts";
export * as relation from "./knowledge-promotion/relation.mts";

/** Original KnowledgeValidationInputV1::matches_decision. */
export function knowledgeValidationMatchesDecision(input:KnowledgeValidationInputV1,decision:KnowledgeValidationDecisionV1):boolean{
 if(input.kind==='relationNode'&&decision.kind==='relationNode'&&'Ok' in decision.result)return input.nodeKind===decision.result.Ok;
 if(input.kind==='relationRevision'&&decision.kind==='relationRevision'&&decision.rejection?.kind==='conflict')return input.currentRevision===decision.rejection.currentRevision;
 if(input.kind==='paperConcept'&&decision.kind==='paperConcept')return 'Err' in decision.result||paperConceptPreparationMatchesSource(decision.result.Ok,input.draft);
 if(input.kind==='foundationComparison'&&decision.kind==='foundationComparison'){
  if('Err' in decision.result)return true;try{decodePayload(decision.result.Ok,defineSerde({kind:'enum',variants:[{name:'Ok',shape:{kind:'array',item:{kind:'ref',resolve:()=>PaperFoundationSimilaritySerde.shape}}},{name:'Err',shape:{kind:'ref',resolve:()=>FoundationRejectionV1Serde.shape}}]}));return true;}catch{return false;}
 }
 if(input.kind==='evolutionEvents'&&decision.kind==='evolutionEvents')return 'Err' in decision.result||decision.result.Ok.length===input.noveltyStatuses.length;
 if(['relationNode','relationRevision','relationSearch','definitionRevision','capture','term','details','definition'].includes(input.kind))return input.kind===decision.kind;
 return ['foundationScope','algorithmId','identityMergeRationale','identityMergeShape','identitySplitShape','identityTarget','identitySnapshot','identitySplitEvent','identityMappingDeleted','relationDraft','relationEndpoints','manualDefinition','revisionKind','origin','uniqueAnchor','nameCollision','predicate','differentConcepts','node'].includes(input.kind)&&decision.kind==='checked';
}
