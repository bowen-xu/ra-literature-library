import type {ProviderInput} from '@research-assistant/workbench-backend-sdk/generation/provider';
import type {AnalysisWorkflowError} from '../analysis-workflow.mts';
/** Migrated from packages/workbench-native-sdk/src/analysis_workflow/docling.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";
import {type PaperAiReadingContextItem, PaperAiReadingContextItemSerde} from "@research-assistant/workbench-backend-sdk/paper-context";
import {type StoredImageAsset, StoredImageAssetSerde} from "@research-assistant/workbench-backend-sdk/generation/provider";
import {type AiOverviewProfileContext, AiOverviewProfileContextSerde} from "../candidate-contracts/template.mts";
import {type EvidenceQuote, EvidenceQuoteSerde} from "@research-assistant/workbench-backend-sdk/candidate-contracts";

export interface DoclingEvidenceRow {
  readonly "anchorId": string;
  readonly "pageIndex": bigint;
  readonly "pageLabel": string;
  readonly "rectsJson": string;
  readonly "quote": string;
  readonly "context": string;
}

export const DoclingEvidenceRowSerde: Serde<DoclingEvidenceRow> = defineSerde<DoclingEvidenceRow>({kind:'struct',denyUnknown:true,fields:{
  "anchorId": {shape: {kind: 'string'}},
  "pageIndex": {shape: {kind: 'i64'}},
  "pageLabel": {shape: {kind: 'string'}},
  "rectsJson": {shape: {kind: 'string'}},
  "quote": {shape: {kind: 'string'}},
  "context": {shape: {kind: 'string'}}
}});

export interface DoclingRowInputV1 {
  readonly "runId": string;
  readonly "item": PaperAiReadingContextItem;
}

export const DoclingRowInputV1Serde: Serde<DoclingRowInputV1> = defineSerde<DoclingRowInputV1>({kind:'struct',denyUnknown:true,fields:{
  "runId": {shape: {kind: 'string'}},
  "item": {shape: {kind: 'ref', resolve: () => PaperAiReadingContextItemSerde.shape}}
}});

export type DoclingRowDecisionV1 =
  {readonly "kind": "ready"; readonly "row": DoclingEvidenceRow}
  | {readonly "kind": "skipped"; }
  | {readonly "kind": "unavailable"; };

export const DoclingRowDecisionV1Serde: Serde<DoclingRowDecisionV1> = defineSerde<DoclingRowDecisionV1>({kind:'enum',tag:"kind",variants:[
{name:"ready",shape:{kind:'struct',denyUnknown:true,fields:{
  "row": {shape: {kind: 'ref', resolve: () => DoclingEvidenceRowSerde.shape}}
}}},
{name:"skipped",shape:{kind:'struct',denyUnknown:true,fields:{

}}},
{name:"unavailable",shape:{kind:'struct',denyUnknown:true,fields:{

}}}
]});

export interface DoclingPromptInputV1 {
  readonly "items": readonly (PaperAiReadingContextItem)[];
  readonly "assets": Readonly<Record<string, StoredImageAsset>>;
  readonly "profile": (AiOverviewProfileContext | null);
  readonly "evidence": readonly (EvidenceQuote)[];
}

export const DoclingPromptInputV1Serde: Serde<DoclingPromptInputV1> = defineSerde<DoclingPromptInputV1>({kind:'struct',denyUnknown:true,fields:{
  "items": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => PaperAiReadingContextItemSerde.shape}}},
  "assets": {shape: {kind: 'map', item: {kind: 'ref', resolve: () => StoredImageAssetSerde.shape}}},
  "profile": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => AiOverviewProfileContextSerde.shape}}},
  "evidence": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => EvidenceQuoteSerde.shape}}}
}});


export function doclingRowMatchesDecision(input:DoclingRowInputV1,decision:DoclingRowDecisionV1):boolean{
 const page=input.item.regions[0]?.pageIndex??input.item.pageIndex;
 if(decision.kind==='ready')return decision.row.anchorId==='docling:'+input.runId+':'+input.item.id&&page!==null&&decision.row.pageIndex===BigInt(page);
 if(decision.kind==='skipped')return page===null;
 return true;
}
export function doclingPromptMatchesResult(input:DoclingPromptInputV1,result:SerdeResult<ProviderInput,AnalysisWorkflowError>):boolean{
 if('Err' in result)return true;
 return result.Ok.messages.flatMap(message=>message.images).every(image=>input.items.some(item=>item.kind==='picture'
   &&input.evidence.some(evidence=>evidence.citationKey===item.id)&&input.assets[item.id]?.contextItemId===image.contextItemId
   &&input.assets[item.id]?.dataUrl===image.dataUrl));
}
