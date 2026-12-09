/** Migrated from packages/workbench-native-sdk/src/concepts.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";

export const CAPABILITY_ID = "literature.concepts";

export const CAPABILITY_VERSION = 1;

export interface ConceptDraft {
  readonly "id": (string | null);
  readonly "preferredTerm": string;
  readonly "language": (string | null);
  readonly "label": string;
  readonly "explanation": string;
  readonly "disambiguation": string;
  readonly "domain": string;
  readonly "tradition": string;
  readonly "period": string;
  readonly "expectedRevision": (bigint | null);
  readonly "changeReason": (string | null);
}

export const ConceptDraftSerde: Serde<ConceptDraft> = defineSerde<ConceptDraft>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'option', item: {kind: 'string'}}},
  "preferredTerm": {shape: {kind: 'string'}},
  "language": {shape: {kind: 'option', item: {kind: 'string'}}},
  "label": {shape: {kind: 'string'}},
  "explanation": {shape: {kind: 'string'}},
  "disambiguation": {shape: {kind: 'string'}},
  "domain": {shape: {kind: 'string'}},
  "tradition": {shape: {kind: 'string'}},
  "period": {shape: {kind: 'string'}},
  "expectedRevision": {shape: {kind: 'option', item: {kind: 'i64'}}},
  "changeReason": {shape: {kind: 'option', item: {kind: 'string'}}}
}});

export interface NewConceptDetails {
  readonly "label": string;
  readonly "explanation": string;
  readonly "disambiguation": string;
  readonly "domain": string;
  readonly "tradition": string;
  readonly "period": string;
  readonly "changeReason": (string | null);
}

export const NewConceptDetailsSerde: Serde<NewConceptDetails> = defineSerde<NewConceptDetails>({kind:'struct',denyUnknown:false,fields:{
  "label": {shape: {kind: 'string'}},
  "explanation": {shape: {kind: 'string'}},
  "disambiguation": {shape: {kind: 'string'}},
  "domain": {shape: {kind: 'string'}},
  "tradition": {shape: {kind: 'string'}},
  "period": {shape: {kind: 'string'}},
  "changeReason": {shape: {kind: 'option', item: {kind: 'string'}}}
}});

export type ConceptRequestV1 =
  {readonly "kind": "search"; readonly "query": string}
  | {readonly "kind": "save"; readonly "draft": ConceptDraft};

export const ConceptRequestV1Serde: Serde<ConceptRequestV1> = defineSerde<ConceptRequestV1>({kind:'enum',tag:"kind",variants:[
{name:"search",shape:{kind:'struct',denyUnknown:true,fields:{
  "query": {shape: {kind: 'string'}}
}}},
{name:"save",shape:{kind:'struct',denyUnknown:true,fields:{
  "draft": {shape: {kind: 'ref', resolve: () => ConceptDraftSerde.shape}}
}}}
]});

export type ConceptRejectionV1 =
  "invalidNameLength"
  | "emptyNameContext"
  | "fieldsTooLong"
  | "emptyTerm"
  | "termTooLong"
  | "nameUnavailable"
  | "mergedIdentity"
  | "newExpectedRevision"
  | "missingPreferredTerm";

export const ConceptRejectionV1Serde: Serde<ConceptRejectionV1> = defineSerde<ConceptRejectionV1>({kind:'stringEnum',shape:{kind:'enum',variants:[
{name:"invalidNameLength",shape:{kind:'unit'},unit:true},
{name:"emptyNameContext",shape:{kind:'unit'},unit:true},
{name:"fieldsTooLong",shape:{kind:'unit'},unit:true},
{name:"emptyTerm",shape:{kind:'unit'},unit:true},
{name:"termTooLong",shape:{kind:'unit'},unit:true},
{name:"nameUnavailable",shape:{kind:'unit'},unit:true},
{name:"mergedIdentity",shape:{kind:'unit'},unit:true},
{name:"newExpectedRevision",shape:{kind:'unit'},unit:true},
{name:"missingPreferredTerm",shape:{kind:'unit'},unit:true}
]}});

export interface ConceptTermPlanV1 {
  readonly "text": string;
  readonly "normalizedText": string;
  readonly "language": string;
  readonly "rejection": (ConceptRejectionV1 | null);
}

export const ConceptTermPlanV1Serde: Serde<ConceptTermPlanV1> = defineSerde<ConceptTermPlanV1>({kind:'struct',denyUnknown:true,fields:{
  "text": {shape: {kind: 'string'}},
  "normalizedText": {shape: {kind: 'string'}},
  "language": {shape: {kind: 'string'}},
  "rejection": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => ConceptRejectionV1Serde.shape}}}
}});

export interface ConceptRulesV1 {
  readonly "provenanceKind": string;
  readonly "editorKind": string;
  readonly "initialRevision": bigint;
  readonly "termObjectKind": string;
  readonly "conceptObjectKind": string;
  readonly "termReason": string;
  readonly "conceptReason": string;
  readonly "newExpectedRejection": (ConceptRejectionV1 | null);
}

export const ConceptRulesV1Serde: Serde<ConceptRulesV1> = defineSerde<ConceptRulesV1>({kind:'struct',denyUnknown:true,fields:{
  "provenanceKind": {shape: {kind: 'string'}},
  "editorKind": {shape: {kind: 'string'}},
  "initialRevision": {shape: {kind: 'i64'}},
  "termObjectKind": {shape: {kind: 'string'}},
  "conceptObjectKind": {shape: {kind: 'string'}},
  "termReason": {shape: {kind: 'string'}},
  "conceptReason": {shape: {kind: 'string'}},
  "newExpectedRejection": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => ConceptRejectionV1Serde.shape}}}
}});

export type ConceptPlanV1 =
  {readonly "kind": "search"; readonly "query": string; readonly "normalized": string; readonly "pattern": string}
  | {readonly "kind": "save"; readonly "draft": ConceptDraft; readonly "details": NewConceptDetails; readonly "term": ConceptTermPlanV1; readonly "rules": ConceptRulesV1};

export const ConceptPlanV1Serde: Serde<ConceptPlanV1> = defineSerde<ConceptPlanV1>({kind:'enum',tag:"kind",variants:[
{name:"search",shape:{kind:'struct',denyUnknown:true,fields:{
  "query": {shape: {kind: 'string'}},
  "normalized": {shape: {kind: 'string'}},
  "pattern": {shape: {kind: 'string'}}
}}},
{name:"save",shape:{kind:'struct',denyUnknown:true,fields:{
  "draft": {shape: {kind: 'ref', resolve: () => ConceptDraftSerde.shape}},
  "details": {shape: {kind: 'ref', resolve: () => NewConceptDetailsSerde.shape}},
  "term": {shape: {kind: 'ref', resolve: () => ConceptTermPlanV1Serde.shape}},
  "rules": {shape: {kind: 'ref', resolve: () => ConceptRulesV1Serde.shape}}
}}}
]});

export type ConceptPreparationV1 =
  {readonly "status": "ready"; readonly "plan": ConceptPlanV1}
  | {readonly "status": "rejected"; readonly "input": ConceptRequestV1; readonly "reason": ConceptRejectionV1};

export const ConceptPreparationV1Serde: Serde<ConceptPreparationV1> = defineSerde<ConceptPreparationV1>({kind:'enum',tag:"status",variants:[
{name:"ready",shape:{kind:'struct',denyUnknown:true,fields:{
  "plan": {shape: {kind: 'ref', resolve: () => ConceptPlanV1Serde.shape}}
}}},
{name:"rejected",shape:{kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => ConceptRequestV1Serde.shape}},
  "reason": {shape: {kind: 'ref', resolve: () => ConceptRejectionV1Serde.shape}}
}}}
]});

/** Original ConceptRejectionV1::message literal mapping. */
export function conceptRejectionV1Message(value: ConceptRejectionV1): string {
  if (value === "invalidNameLength") return "概念名称须为 1–500 个字符";
  if (value === "emptyNameContext") return "分隔符前的名称和分隔符后的语境均不能为空";
  if (value === "fieldsTooLong") return "概念字段超过允许长度";
  if (value === "emptyTerm") return "语词不能为空";
  if (value === "termTooLong") return "语词或语言标记过长";
  if (value === "nameUnavailable") return "概念名称已存在，请使用不同名称，或用 ` 添加语境";
  if (value === "mergedIdentity") return "旧概念 ID 已合并；请编辑当前保留节点或先拆回";
  if (value === "newExpectedRevision") return "新建概念不能指定 expectedRevision";
  if (value === "missingPreferredTerm") return "概念缺少首选语词";
  throw new Error('invalid ConceptRejectionV1');
}

export type {KnowledgeConcept as Concept} from "./knowledge-snapshot.mts";
export {KnowledgeConceptSerde as ConceptSerde} from "./knowledge-snapshot.mts";
export type {KnowledgeTerm as Term} from "./knowledge-snapshot.mts";
export {KnowledgeTermSerde as TermSerde} from "./knowledge-snapshot.mts";
