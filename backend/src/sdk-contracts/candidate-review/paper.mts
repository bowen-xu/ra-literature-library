import {rustEqual,rustTrim,jsonField,compareUnicode} from '@research-assistant/workbench-backend-sdk/rust-values';
import {writeShape} from '@research-assistant/workbench-backend-sdk/serde';
import {resolutionKind} from './items.mts';
/** Migrated from packages/workbench-native-sdk/src/candidate_review/paper.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";
import {type PaperConceptPayload, PaperConceptPayloadSerde} from "../candidate-contracts/payloads.mts";
import {type PaperConceptRelationPayload, PaperConceptRelationPayloadSerde} from "../candidate-contracts/payloads.mts";
import {type AiSuggestionItemDecisionDraft, AiSuggestionItemDecisionDraftSerde} from "./items.mts";
import {type AiSuggestionResolutionDraft, AiSuggestionResolutionDraftSerde} from "./items.mts";
import {type CandidateValidationError, CandidateValidationErrorSerde} from "@research-assistant/workbench-backend-sdk/candidate-contracts";
import {type SuggestionSemanticsV1, SuggestionSemanticsV1Serde} from "./items.mts";
import {type KnowledgePromotionV1, KnowledgePromotionV1Serde} from "../knowledge-promotion.mts";

export type PaperItemV1 =
  (PaperConceptPayload & {readonly "kind": "concept"})
  | (PaperConceptRelationPayload & {readonly "kind": "relation"});

export const PaperItemV1Serde: Serde<PaperItemV1> = defineSerde<PaperItemV1>({kind:'enum',tag:"kind",variants:[
{name:"concept",shape:{kind: 'ref', resolve: () => PaperConceptPayloadSerde.shape}},
{name:"relation",shape:{kind: 'ref', resolve: () => PaperConceptRelationPayloadSerde.shape}}
]});

export type PaperReviewInputV1 =
  {readonly "kind": "draft"; readonly "draft": AiSuggestionItemDecisionDraft}
  | {readonly "kind": "replay"; readonly "draft": AiSuggestionItemDecisionDraft; readonly "requestHash": string; readonly "existing": readonly [string, string]}
  | {readonly "kind": "candidate"; readonly "revision": bigint; readonly "currentRevision": bigint; readonly "reviewState": string}
  | {readonly "kind": "select"; readonly "payload": JsonValue; readonly "suggestionId": string}
  | {readonly "kind": "action"; readonly "draft": AiSuggestionItemDecisionDraft; readonly "editorKind": string; readonly "item": PaperItemV1}
  | {readonly "kind": "inspection"; readonly "inspected": boolean}
  | {readonly "kind": "paper"; readonly "paperIds": readonly (string)[]}
  | {readonly "kind": "evidence"; readonly "item": PaperItemV1}
  | {readonly "kind": "endpoints"; readonly "conceptIds": readonly (string)[]; readonly "relation": PaperConceptRelationPayload; readonly "subjectId": string; readonly "objectId": string; readonly "accepted": readonly (readonly [string, string])[]}
  | {readonly "kind": "promotion"; readonly "item": PaperItemV1; readonly "resolution": (AiSuggestionResolutionDraft | null); readonly "paperId": string; readonly "candidateId": string; readonly "candidateRevision": bigint; readonly "sources": readonly (readonly [string, string])[]}
  | {readonly "kind": "state"; readonly "total": bigint; readonly "terminal": bigint; readonly "accepted": bigint; readonly "editorKind": string; readonly "action": string};

export const PaperReviewInputV1Serde: Serde<PaperReviewInputV1> = defineSerde<PaperReviewInputV1>({kind:'enum',tag:"kind",variants:[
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
{name:"select",shape:{kind:'struct',denyUnknown:true,fields:{
  "payload": {shape: {kind: 'json'}},
  "suggestionId": {shape: {kind: 'string'}}
}}},
{name:"action",shape:{kind:'struct',denyUnknown:true,fields:{
  "draft": {shape: {kind: 'ref', resolve: () => AiSuggestionItemDecisionDraftSerde.shape}},
  "editorKind": {shape: {kind: 'string'}},
  "item": {shape: {kind: 'ref', resolve: () => PaperItemV1Serde.shape}}
}}},
{name:"inspection",shape:{kind:'struct',denyUnknown:true,fields:{
  "inspected": {shape: {kind: 'bool'}}
}}},
{name:"paper",shape:{kind:'struct',denyUnknown:true,fields:{
  "paperIds": {shape: {kind: 'array', item: {kind: 'string'}}}
}}},
{name:"evidence",shape:{kind:'struct',denyUnknown:true,fields:{
  "item": {shape: {kind: 'ref', resolve: () => PaperItemV1Serde.shape}}
}}},
{name:"endpoints",shape:{kind:'struct',denyUnknown:true,fields:{
  "conceptIds": {shape: {kind: 'array', item: {kind: 'string'}}},
  "relation": {shape: {kind: 'ref', resolve: () => PaperConceptRelationPayloadSerde.shape}},
  "subjectId": {shape: {kind: 'string'}},
  "objectId": {shape: {kind: 'string'}},
  "accepted": {shape: {kind: 'array', item: {kind: 'tuple', items: [{kind: 'string'}, {kind: 'string'}]}}}
}}},
{name:"promotion",shape:{kind:'struct',denyUnknown:true,fields:{
  "item": {shape: {kind: 'ref', resolve: () => PaperItemV1Serde.shape}},
  "resolution": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => AiSuggestionResolutionDraftSerde.shape}}},
  "paperId": {shape: {kind: 'string'}},
  "candidateId": {shape: {kind: 'string'}},
  "candidateRevision": {shape: {kind: 'i64'}},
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

export type PaperReviewDecisionV1 =
  {readonly "kind": "draft"; readonly "result": SerdeResult<string, CandidateValidationError>}
  | {readonly "kind": "checked"; readonly "rejection": (CandidateValidationError | null)}
  | {readonly "kind": "selected"; readonly "result": SerdeResult<PaperItemV1, CandidateValidationError>}
  | {readonly "kind": "action"; readonly "result": SerdeResult<SuggestionSemanticsV1, CandidateValidationError>}
  | {readonly "kind": "paper"; readonly "result": SerdeResult<string, CandidateValidationError>}
  | {readonly "kind": "evidence"; readonly "evidenceIds": readonly (string)[]}
  | {readonly "kind": "promotion"; readonly "result": SerdeResult<KnowledgePromotionV1, CandidateValidationError>}
  | {readonly "kind": "state"; readonly "state": string};

export const PaperReviewDecisionV1Serde: Serde<PaperReviewDecisionV1> = defineSerde<PaperReviewDecisionV1>({kind:'enum',tag:"kind",variants:[
{name:"draft",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'string'}},{name:'Err',shape:{kind: 'ref', resolve: () => CandidateValidationErrorSerde.shape}}]}}
}}},
{name:"checked",shape:{kind:'struct',denyUnknown:true,fields:{
  "rejection": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => CandidateValidationErrorSerde.shape}}}
}}},
{name:"selected",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'ref', resolve: () => PaperItemV1Serde.shape}},{name:'Err',shape:{kind: 'ref', resolve: () => CandidateValidationErrorSerde.shape}}]}}
}}},
{name:"action",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'ref', resolve: () => SuggestionSemanticsV1Serde.shape}},{name:'Err',shape:{kind: 'ref', resolve: () => CandidateValidationErrorSerde.shape}}]}}
}}},
{name:"paper",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'string'}},{name:'Err',shape:{kind: 'ref', resolve: () => CandidateValidationErrorSerde.shape}}]}}
}}},
{name:"evidence",shape:{kind:'struct',denyUnknown:true,fields:{
  "evidenceIds": {shape: {kind: 'array', item: {kind: 'string'}}}
}}},
{name:"promotion",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'ref', resolve: () => KnowledgePromotionV1Serde.shape}},{name:'Err',shape:{kind: 'ref', resolve: () => CandidateValidationErrorSerde.shape}}]}}
}}},
{name:"state",shape:{kind:'struct',denyUnknown:true,fields:{
  "state": {shape: {kind: 'string'}}
}}}
]});



export function paperItemCitationIds(item:PaperItemV1):readonly string[]{return item.kind==='concept'?[item.id,...item.definitionClaims.map(claim=>claim.id)]:[item.id];}
export function paperEvidenceIds(item:PaperItemV1):readonly string[]{
 const values=item.kind==='concept'?[...item.evidenceItemIds,...item.surfaceForms.flatMap(field=>field.evidenceItemIds),...item.definitionClaims.flatMap(field=>field.evidenceItemIds),...item.referenceMentions.flatMap(field=>field.evidenceItemIds)]:item.evidenceItemIds;
 return [...new Set(values)].sort(compareUnicode);
}
function anchors(keys:readonly string[],sources:readonly (readonly [string,string])[]):readonly string[]{return [...new Set(keys.flatMap(key=>{const found=sources.find(([candidate])=>candidate===key);return found?[found[1]]:[];}))].sort(compareUnicode);}
export function paperReviewMatchesDecision(input:PaperReviewInputV1,decision:PaperReviewDecisionV1):boolean{
 if(input.kind==='draft'&&decision.kind==='draft')return 'Err' in decision.result||(decision.result.Ok.length===64&&/^[0-9a-fA-F]{64}$/u.test(decision.result.Ok));
 if(['replay','candidate','inspection','endpoints'].includes(input.kind))return decision.kind==='checked';
 if(input.kind==='select'&&decision.kind==='selected'){
  if('Err' in decision.result)return true;const item=decision.result.Ok,collection=item.kind==='concept'?'concepts':'relations',values=jsonField(input.payload,collection);
  if(!Array.isArray(values)||jsonField(input.payload,'kind')!=='paper_concept_map_v1')return false;const source=values.find(value=>jsonField(value,'id')===input.suggestionId);
  return source!==undefined&&rustEqual(writeShape(item.kind==='concept'?PaperConceptPayloadSerde.shape:PaperConceptRelationPayloadSerde.shape,item),source);
 }
 if(input.kind==='action'&&decision.kind==='action')return 'Err' in decision.result||(decision.result.Ok.isAccept===['accept_unchanged','accept_after_edit'].includes(input.draft.action)
  &&decision.result.Ok.resolutionKind===resolutionKind(input.draft.resolution)&&decision.result.Ok.provenance===(input.draft.action==='accept_after_edit'?'ai_accepted_after_edit':'ai_accepted_unchanged'));
 if(input.kind==='paper'&&decision.kind==='paper'){const result=decision.result;return 'Err' in result||input.paperIds.every(id=>id===result.Ok);}
 if(input.kind==='evidence'&&decision.kind==='evidence')return rustEqual(decision.evidenceIds,paperEvidenceIds(input.item));
 if(input.kind==='state'&&decision.kind==='state')return ['unreviewed','edited','deferred','needs_more_evidence','rejected','accepted_unchanged','accepted_after_edit'].includes(decision.state);
 if(input.kind==='promotion'&&decision.kind==='promotion')return 'Err' in decision.result||paperPromotionBound(input.item,input.resolution,input.paperId,input.candidateId,input.candidateRevision,input.sources,decision.result.Ok);
 return false;
}
function paperPromotionBound(item:PaperItemV1,resolution:AiSuggestionResolutionDraft|null,paperId:string,candidateId:string,revision:bigint,sources:readonly (readonly [string,string])[],plan:KnowledgePromotionV1):boolean{
 if(item.kind==='concept'&&resolution!==null&&plan.kind==='paperConcept'){
  const bound=(resolution.kind==='create_concept'&&plan.resolution==='createNew')||(resolution.kind==='unresolved'&&plan.resolution==='unresolved')
   ||(resolution.kind==='link_concept'&&typeof plan.resolution==='object'&&plan.resolution.linkExisting===resolution.conceptId);
  return bound&&plan.paperId===paperId&&plan.sourceCandidateId===candidateId&&plan.sourceCandidateRevision===revision&&plan.sourceLocalConceptId===item.id
   &&plan.preferredTerm===item.preferredTerm&&plan.preferredLanguage===(item.surfaceForms.find(form=>form.relationKind==='preferred'&&form.text===item.preferredTerm)?.language??null)
   &&rustEqual(plan.anchorIds,anchors(item.evidenceItemIds,sources))&&plan.paperFunction===item.paperFunction&&plan.noveltyStatus===item.noveltyStatus
   &&plan.explanationStatus===item.explanationStatus&&plan.explanation===item.explanation&&plan.disambiguation===item.disambiguation
   &&plan.roleRationale===item.roleRationale&&plan.noveltyRationale===item.noveltyRationale&&plan.surfaceForms.length===item.surfaceForms.length
   &&plan.surfaceForms.every((stored,index)=>{const source=item.surfaceForms[index];return source!==undefined&&stored.text===source.text&&stored.language===source.language
     &&rustEqual(stored.anchorIds,anchors(source.evidenceItemIds.length===0?item.evidenceItemIds:source.evidenceItemIds,sources));})
   &&plan.definitionClaims.length===item.definitionClaims.length&&plan.definitionClaims.every((stored,index)=>{const source=item.definitionClaims[index];return source!==undefined&&stored.statement===source.statement&&stored.scopeNote===source.scopeNote&&rustEqual(stored.anchorIds,anchors(source.evidenceItemIds,sources));});
 }
 if(item.kind==='relation'&&resolution?.kind==='assert_relation'&&plan.kind==='relation')return plan.subjectConceptId===resolution.subjectConceptId&&plan.objectConceptId===resolution.objectConceptId
  &&plan.projectId===resolution.projectId&&plan.predicateKind===item.predicateKind&&plan.scopeNote===(rustTrim(item.scopeNote)===''?null:rustTrim(item.scopeNote))&&rustEqual(plan.anchorIds,anchors(item.evidenceItemIds,sources));return false;
}
