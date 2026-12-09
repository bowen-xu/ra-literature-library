import {rustEqual,jsonField} from '@research-assistant/workbench-backend-sdk/rust-values';
import {writeShape} from '@research-assistant/workbench-backend-sdk/serde';
import {knowledgeValidationMatchesDecision} from '../knowledge-promotion.mts';
/** Migrated from packages/workbench-native-sdk/src/candidate_review/items.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";
import {type ConceptSuggestion, ConceptSuggestionSerde} from "../candidate-contracts/payloads.mts";
import {type DefinitionSuggestion, DefinitionSuggestionSerde} from "../candidate-contracts/payloads.mts";
import {type RelationSuggestion, RelationSuggestionSerde} from "../candidate-contracts/payloads.mts";
import {type AttentionSuggestion, AttentionSuggestionSerde} from "../candidate-contracts/payloads.mts";
import {type KnowledgeValidationInputV1, KnowledgeValidationInputV1Serde} from "../knowledge-promotion.mts";
import {type KnowledgePromotionV1, KnowledgePromotionV1Serde} from "../knowledge-promotion.mts";
import {type CandidateValidationError, CandidateValidationErrorSerde} from "@research-assistant/workbench-backend-sdk/candidate-contracts";
import {type KnowledgeValidationDecisionV1, KnowledgeValidationDecisionV1Serde} from "../knowledge-promotion.mts";

export type AiSuggestionResolutionDraft =
  {readonly "kind": "create_concept"}
  | {readonly "kind": "link_concept"; readonly "conceptId": string}
  | {readonly "kind": "unresolved"}
  | {readonly "kind": "attach_definition"; readonly "conceptId": string}
  | {readonly "kind": "assert_relation"; readonly "subjectConceptId": string; readonly "objectConceptId": string; readonly "projectId": (string | null)};

export const AiSuggestionResolutionDraftSerde: Serde<AiSuggestionResolutionDraft> = defineSerde<AiSuggestionResolutionDraft>({kind:'enum',tag:"kind",variants:[
{name:"create_concept",shape:{kind:'unit'},unit:true},
{name:"link_concept",shape:{kind:'struct',denyUnknown:false,fields:{
  "conceptId": {shape: {kind: 'string'}}
}}},
{name:"unresolved",shape:{kind:'unit'},unit:true},
{name:"attach_definition",shape:{kind:'struct',denyUnknown:false,fields:{
  "conceptId": {shape: {kind: 'string'}}
}}},
{name:"assert_relation",shape:{kind:'struct',denyUnknown:false,fields:{
  "subjectConceptId": {shape: {kind: 'string'}},
  "objectConceptId": {shape: {kind: 'string'}},
  "projectId": {shape: {kind: 'option', item: {kind: 'string'}}}
}}}
]});

export interface AiSuggestionItemDecisionDraft {
  readonly "candidateId": string;
  readonly "candidateRevision": bigint;
  readonly "suggestionId": string;
  readonly "action": string;
  readonly "rationale": string;
  readonly "idempotencyKey": string;
  readonly "resolution": (AiSuggestionResolutionDraft | null);
}

export const AiSuggestionItemDecisionDraftSerde: Serde<AiSuggestionItemDecisionDraft> = defineSerde<AiSuggestionItemDecisionDraft>({kind:'struct',denyUnknown:false,fields:{
  "candidateId": {shape: {kind: 'string'}},
  "candidateRevision": {shape: {kind: 'i64'}},
  "suggestionId": {shape: {kind: 'string'}},
  "action": {shape: {kind: 'string'}},
  "rationale": {shape: {kind: 'string'}},
  "idempotencyKey": {shape: {kind: 'string'}},
  "resolution": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => AiSuggestionResolutionDraftSerde.shape}}}
}});

export type SuggestionV1 =
  (ConceptSuggestion & {readonly "kind": "concept"})
  | (DefinitionSuggestion & {readonly "kind": "definition"})
  | (RelationSuggestion & {readonly "kind": "relation"})
  | (AttentionSuggestion & {readonly "kind": "attention"});

export const SuggestionV1Serde: Serde<SuggestionV1> = defineSerde<SuggestionV1>({kind:'enum',tag:"kind",variants:[
{name:"concept",shape:{kind: 'ref', resolve: () => ConceptSuggestionSerde.shape}},
{name:"definition",shape:{kind: 'ref', resolve: () => DefinitionSuggestionSerde.shape}},
{name:"relation",shape:{kind: 'ref', resolve: () => RelationSuggestionSerde.shape}},
{name:"attention",shape:{kind: 'ref', resolve: () => AttentionSuggestionSerde.shape}}
]});

export interface SuggestionSemanticsV1 {
  readonly "isAccept": boolean;
  readonly "provenance": string;
  readonly "resolutionKind": string;
}

export const SuggestionSemanticsV1Serde: Serde<SuggestionSemanticsV1> = defineSerde<SuggestionSemanticsV1>({kind:'struct',denyUnknown:true,fields:{
  "isAccept": {shape: {kind: 'bool'}},
  "provenance": {shape: {kind: 'string'}},
  "resolutionKind": {shape: {kind: 'string'}}
}});

export type ItemReviewInputV1 =
  {readonly "kind": "promotion"; readonly "suggestion": SuggestionV1; readonly "resolution": (AiSuggestionResolutionDraft | null); readonly "anchorIds": readonly (string)[]}
  | {readonly "kind": "knowledge"; readonly "ordinal": bigint; readonly "input": KnowledgeValidationInputV1}
  | {readonly "kind": "draft"; readonly "draft": AiSuggestionItemDecisionDraft}
  | {readonly "kind": "replay"; readonly "draft": AiSuggestionItemDecisionDraft; readonly "requestHash": string; readonly "existing": readonly [string, string]}
  | {readonly "kind": "candidate"; readonly "revision": bigint; readonly "currentRevision": bigint; readonly "reviewState": string}
  | {readonly "kind": "terminal"; readonly "hasTerminalDecision": boolean}
  | {readonly "kind": "select"; readonly "payload": JsonValue; readonly "suggestionId": string}
  | {readonly "kind": "action"; readonly "draft": AiSuggestionItemDecisionDraft; readonly "editorKind": string; readonly "suggestion": SuggestionV1}
  | {readonly "kind": "inspection"; readonly "inspected": boolean}
  | {readonly "kind": "anchors"; readonly "evidenceIds": readonly (string)[]; readonly "sources": readonly (readonly [string, string])[]}
  | {readonly "kind": "state"; readonly "total": bigint; readonly "terminal": bigint; readonly "accepted": bigint; readonly "editorKind": string; readonly "action": string};

export const ItemReviewInputV1Serde: Serde<ItemReviewInputV1> = defineSerde<ItemReviewInputV1>({kind:'enum',tag:"kind",variants:[
{name:"promotion",shape:{kind:'struct',denyUnknown:true,fields:{
  "suggestion": {shape: {kind: 'ref', resolve: () => SuggestionV1Serde.shape}},
  "resolution": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => AiSuggestionResolutionDraftSerde.shape}}},
  "anchorIds": {shape: {kind: 'array', item: {kind: 'string'}}}
}}},
{name:"knowledge",shape:{kind:'struct',denyUnknown:true,fields:{
  "ordinal": {shape: {kind: 'usize'}},
  "input": {shape: {kind: 'ref', resolve: () => KnowledgeValidationInputV1Serde.shape}}
}}},
{name:"draft",shape:{kind:'struct',denyUnknown:true,fields:{
  "draft": {shape: {kind: 'ref', resolve: () => AiSuggestionItemDecisionDraftSerde.shape}}
}}},
{name:"replay",shape:{kind:'struct',denyUnknown:true,fields:{
  "draft": {shape: {kind: 'ref', resolve: () => AiSuggestionItemDecisionDraftSerde.shape}},
  "requestHash": {shape: {kind: 'string'}},
  "existing": {shape: {kind: 'tuple', items: [{kind: 'string'}, {kind: 'string'}]}}
}}},
{name:"candidate",shape:{kind:'struct',denyUnknown:true,fields:{
  "revision": {shape: {kind: 'i64'}},
  "currentRevision": {shape: {kind: 'i64'}},
  "reviewState": {shape: {kind: 'string'}}
}}},
{name:"terminal",shape:{kind:'struct',denyUnknown:true,fields:{
  "hasTerminalDecision": {shape: {kind: 'bool'}}
}}},
{name:"select",shape:{kind:'struct',denyUnknown:true,fields:{
  "payload": {shape: {kind: 'json'}},
  "suggestionId": {shape: {kind: 'string'}}
}}},
{name:"action",shape:{kind:'struct',denyUnknown:true,fields:{
  "draft": {shape: {kind: 'ref', resolve: () => AiSuggestionItemDecisionDraftSerde.shape}},
  "editorKind": {shape: {kind: 'string'}},
  "suggestion": {shape: {kind: 'ref', resolve: () => SuggestionV1Serde.shape}}
}}},
{name:"inspection",shape:{kind:'struct',denyUnknown:true,fields:{
  "inspected": {shape: {kind: 'bool'}}
}}},
{name:"anchors",shape:{kind:'struct',denyUnknown:true,fields:{
  "evidenceIds": {shape: {kind: 'array', item: {kind: 'string'}}},
  "sources": {shape: {kind: 'array', item: {kind: 'tuple', items: [{kind: 'string'}, {kind: 'string'}]}}}
}}},
{name:"state",shape:{kind:'struct',denyUnknown:true,fields:{
  "total": {shape: {kind: 'usize'}},
  "terminal": {shape: {kind: 'i64'}},
  "accepted": {shape: {kind: 'i64'}},
  "editorKind": {shape: {kind: 'string'}},
  "action": {shape: {kind: 'string'}}
}}}
]});

export type ItemReviewDecisionV1 =
  {readonly "kind": "promotion"; readonly "result": SerdeResult<KnowledgePromotionV1, CandidateValidationError>}
  | {readonly "kind": "knowledge"; readonly "decision": KnowledgeValidationDecisionV1}
  | {readonly "kind": "draft"; readonly "result": SerdeResult<string, CandidateValidationError>}
  | {readonly "kind": "checked"; readonly "rejection": (CandidateValidationError | null)}
  | {readonly "kind": "selected"; readonly "result": SerdeResult<SuggestionV1, CandidateValidationError>}
  | {readonly "kind": "action"; readonly "result": SerdeResult<SuggestionSemanticsV1, CandidateValidationError>}
  | {readonly "kind": "anchors"; readonly "result": SerdeResult<readonly (string)[], CandidateValidationError>}
  | {readonly "kind": "state"; readonly "state": string};

export const ItemReviewDecisionV1Serde: Serde<ItemReviewDecisionV1> = defineSerde<ItemReviewDecisionV1>({kind:'enum',tag:"kind",variants:[
{name:"promotion",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'ref', resolve: () => KnowledgePromotionV1Serde.shape}},{name:'Err',shape:{kind: 'ref', resolve: () => CandidateValidationErrorSerde.shape}}]}}
}}},
{name:"knowledge",shape:{kind:'struct',denyUnknown:true,fields:{
  "decision": {shape: {kind: 'ref', resolve: () => KnowledgeValidationDecisionV1Serde.shape}}
}}},
{name:"draft",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'string'}},{name:'Err',shape:{kind: 'ref', resolve: () => CandidateValidationErrorSerde.shape}}]}}
}}},
{name:"checked",shape:{kind:'struct',denyUnknown:true,fields:{
  "rejection": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => CandidateValidationErrorSerde.shape}}}
}}},
{name:"selected",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'ref', resolve: () => SuggestionV1Serde.shape}},{name:'Err',shape:{kind: 'ref', resolve: () => CandidateValidationErrorSerde.shape}}]}}
}}},
{name:"action",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'ref', resolve: () => SuggestionSemanticsV1Serde.shape}},{name:'Err',shape:{kind: 'ref', resolve: () => CandidateValidationErrorSerde.shape}}]}}
}}},
{name:"anchors",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'array', item: {kind: 'string'}}},{name:'Err',shape:{kind: 'ref', resolve: () => CandidateValidationErrorSerde.shape}}]}}
}}},
{name:"state",shape:{kind:'struct',denyUnknown:true,fields:{
  "state": {shape: {kind: 'string'}}
}}}
]});



export function suggestionEvidenceIds(value:SuggestionV1):readonly string[]{return value.evidenceItemIds;}
export function resolutionKind(value:AiSuggestionResolutionDraft|null):string{return value===null?'none':value.kind;}
function suggestionMatchesSource(value:SuggestionV1,payload:JsonValue,id:string):boolean{
 const list=jsonField(payload,'suggestions');if(!Array.isArray(list))return false;const source=list.find(item=>jsonField(item,'id')===id);if(source===undefined)return false;
 const kind={concept:'concept_suggestion_v1',definition:'definition_suggestion_v1',relation:'relation_suggestion_v1',attention:'attention_suggestion_v1'}[value.kind];
 const schemas={concept:ConceptSuggestionSerde,definition:DefinitionSuggestionSerde,relation:RelationSuggestionSerde,attention:AttentionSuggestionSerde};
 return jsonField(payload,'kind')===kind&&rustEqual(writeShape(schemas[value.kind].shape,value),source);
}
export function itemReviewMatchesDecision(input:ItemReviewInputV1,decision:ItemReviewDecisionV1):boolean{
 if(input.kind==='promotion'&&decision.kind==='promotion')return 'Err' in decision.result||itemPromotionBound(input.suggestion,input.resolution,input.anchorIds,decision.result.Ok);
 if(input.kind==='knowledge'&&decision.kind==='knowledge')return knowledgeValidationMatchesDecision(input.input,decision.decision);
 if(input.kind==='draft'&&decision.kind==='draft')return 'Err' in decision.result||(decision.result.Ok.length===64&&/^[0-9a-fA-F]{64}$/u.test(decision.result.Ok));
 if(['replay','candidate','terminal','inspection'].includes(input.kind))return decision.kind==='checked';
 if(input.kind==='select'&&decision.kind==='selected')return 'Err' in decision.result||suggestionMatchesSource(decision.result.Ok,input.payload,input.suggestionId);
 if(input.kind==='action'&&decision.kind==='action')return 'Err' in decision.result||(decision.result.Ok.isAccept===['accept_unchanged','accept_after_edit'].includes(input.draft.action)
  &&decision.result.Ok.provenance===(input.draft.action==='accept_after_edit'?'ai_accepted_after_edit':'ai_accepted_unchanged')&&decision.result.Ok.resolutionKind===resolutionKind(input.draft.resolution));
 if(input.kind==='anchors'&&decision.kind==='anchors'){
  if('Err' in decision.result)return true;const expected:string[]=[];for(const key of input.evidenceIds){const found=input.sources.find(([candidate])=>candidate===key);if(found&&!expected.includes(found[1]))expected.push(found[1]);}
  return decision.result.Ok.length!==0&&rustEqual(decision.result.Ok,expected);
 }
 if(input.kind==='state'&&decision.kind==='state')return ['accepted_unchanged','accepted_after_edit','rejected','deferred','needs_more_evidence','edited','unreviewed'].includes(decision.state);return false;
}
function itemPromotionBound(source:SuggestionV1,resolution:AiSuggestionResolutionDraft|null,anchorIds:readonly string[],plan:KnowledgePromotionV1):boolean{
 if(source.kind==='concept'&&resolution!==null&&plan.kind==='concept'){
  const bound=(resolution.kind==='create_concept'&&plan.resolution==='createNew')||(resolution.kind==='unresolved'&&plan.resolution==='unresolved')
   ||(resolution.kind==='link_concept'&&typeof plan.resolution==='object'&&plan.resolution.linkExisting===resolution.conceptId);
  return bound&&rustEqual(plan.anchorIds,anchorIds)&&plan.term===source.term&&plan.language===source.language&&plan.explanation===source.explanation
   &&plan.disambiguation===source.disambiguation&&plan.domain===source.domain&&plan.tradition===source.tradition&&plan.period===source.period;
 }
 if(source.kind==='definition'&&resolution?.kind==='attach_definition'&&plan.kind==='definition')return plan.conceptId===resolution.conceptId&&plan.statement===source.statement&&plan.scopeNote===source.scopeNote&&rustEqual(plan.anchorIds,anchorIds);
 if(source.kind==='relation'&&resolution?.kind==='assert_relation'&&plan.kind==='relation')return plan.subjectConceptId===resolution.subjectConceptId&&plan.objectConceptId===resolution.objectConceptId&&plan.projectId===resolution.projectId&&plan.predicateKind===source.predicateKind&&plan.scopeNote===source.scopeNote&&rustEqual(plan.anchorIds,anchorIds);return false;
}
