/** Wire adapter and pure paper-context projection for the literature host. */
import {createHash} from 'node:crypto';
import {decodePayload, encodePayload, type PaperContextInputV1, type PaperContextDecisionV1} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/paper-context-wire.js';
import {PaperContextBuildInputV1Serde, PreparedPaperContextV1Serde, SnapshotDigestInputV1Serde, SnapshotProjectionInputV1Serde, SnapshotProjectionV1Serde, type PaperAiReadingContextItem, type PaperContextBuildInputV1, type PreparedPaperContextV1, type SnapshotProjectionInputV1} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/paper-context.js';
import {PaperPreparationDecisionV1Serde, PaperPreparationInputV1Serde, type PaperPreparationInputV1} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/paper-context-prepare.js';
import {PaperContextPreviewDecisionV1Serde, PaperContextPreviewInputV1Serde, type PaperContextPreviewInputV1} from '../../../../ra-workbench-sdk/packages/workbench-backend-sdk/lib/paper-context-preview.js';
import {projectPaperContextSnapshot, type SnapshotProjectionInput} from './paper-context-snapshot.mts';
import {evaluatePaperPreparation, type PaperPreparationInput} from './paper-context-prepare.mts';
import {evaluate as evaluatePreview, type PaperContextPreviewInput} from './paper-context-preview.mts';
import {digestSnapshot} from './paper-context-preview.mts';

type JsonRecord = Record<string, any>;
const collections = [['texts', 'text', 'T'], ['tables', 'table', 'TABLE'], ['pictures', 'picture', 'F'], ['groups', 'group', 'G'], ['key_value_items', 'key_value', 'KV'], ['form_items', 'form', 'FORM'], ['field_items', 'field', 'FIELD'], ['field_regions', 'field_region', 'REGION']] as const;
const hashText = (value:string):string => createHash('sha256').update(value).digest('hex');
const object = (value:unknown):JsonRecord => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as JsonRecord : {};
const finite = (value:unknown):value is number => typeof value === 'number' && Number.isFinite(value);
const numberValue = (value:unknown):number|null => typeof value === 'number' ? value : typeof value === 'bigint' ? Number(value) : null;

function pageSize(document:JsonRecord, pageIndex:number):readonly[number,number]|null {
  const pageNo = pageIndex + 1, pages = document.pages;
  let page:JsonRecord|null = null;
  if (pages && typeof pages === 'object' && !Array.isArray(pages)) page = object(pages[String(pageNo)]);
  if (page === null || Object.keys(page).length === 0) {
    const values = Array.isArray(pages) ? pages : pages && typeof pages === 'object' ? Object.values(pages) : [];
    const found = values.find(value => numberValue(object(value).page_no) === pageNo); if (found !== undefined) page = object(found);
  }
  const size = object(page?.size), width = numberValue(size.width), height = numberValue(size.height);
  return width !== null && height !== null ? [width, height] : null;
}
function region(document:JsonRecord, entry:unknown):{pageIndex:number;rect:{x:number;y:number;width:number;height:number}}|null {
  const row = object(entry), pageNo = numberValue(row.page_no), size = pageNo === null ? null : pageSize(document, pageNo - 1), bbox = object(row.bbox);
  if (pageNo === null || pageNo < 1 || size === null) return null;
  const [pageWidth,pageHeight] = size, left=numberValue(bbox.l), top=numberValue(bbox.t), right=numberValue(bbox.r), bottom=numberValue(bbox.b);
  if ([left,top,right,bottom].some(value => value === null || !finite(value)) || pageWidth <= 0 || pageHeight <= 0) return null;
  const x0=Math.min(left!,right!), x1=Math.max(left!,right!), y0=Math.min(top!,bottom!), y1=Math.max(top!,bottom!); if (x1 <= x0 || y1 <= y0) return null;
  const y = row.coord_origin === 'BOTTOMLEFT' ? (pageHeight-y1)/pageHeight : y0/pageHeight;
  const clamp=(value:number)=>Math.max(0,Math.min(1,value)), cx0=clamp(x0/pageWidth), cy0=clamp(y), cx1=clamp(x1/pageWidth), cy1=clamp(y+(y1-y0)/pageHeight);
  return cx1>cx0&&cy1>cy0 ? {pageIndex:pageNo-1,rect:{x:cx0,y:cy0,width:cx1-cx0,height:cy1-cy0}} : null;
}
function textContent(item:JsonRecord):string|null {
  const value = typeof item.text === 'string' ? item.text : typeof item.orig === 'string' ? item.orig : typeof object(item.data).text === 'string' ? object(item.data).text : null;
  if (value === null) return null; const normalized = value.trim().split(/\s+/u).join(' '); return normalized === '' ? null : normalized;
}
function charspan(item:JsonRecord):readonly[number,number]|null {
  const span = Array.isArray(item.prov) ? object(item.prov[0]).charspan : null;
  return Array.isArray(span) && span.length >= 2 && Number.isInteger(span[0]) && Number.isInteger(span[1]) && span[0] >= 0 && span[1] >= 0 ? [span[0],span[1]] : null;
}
function buildItems(paperId:string, attachmentId:string, contentSha256:string, run:{id:string;jsonContent:unknown}, attachmentOrdinal:number):PaperAiReadingContextItem[] {
  const document=object(run.jsonContent), result:PaperAiReadingContextItem[]=[];
  for (const [collectionName,fallbackKind,prefix] of collections) {
    const collection = Array.isArray(document[collectionName]) ? document[collectionName] as unknown[] : []; let ordinal=0;
    for (const [index,value] of collection.entries()) {
      const item=object(value), regions=(Array.isArray(item.prov)?item.prov:[]).map(entry=>region(document,entry)).filter((entry):entry is NonNullable<typeof entry>=>entry!==null); if (regions.length===0) continue;
      ordinal++; const text=textContent(item), sourceHashMaterial=text ?? (item.data === undefined ? null : JSON.stringify(item.data));
      result.push({id:`P${attachmentOrdinal}-${prefix}${ordinal}`,paperId,attachmentId,contentSha256,parseRunId:run.id,rawRef:typeof item.self_ref==='string'?item.self_ref:`#/${collectionName}/${index}`,kind:fallbackKind,label:typeof item.label==='string'?item.label:null,pageIndex:regions[0]!.pageIndex,regions,charspan:charspan(item),sourceTextHash:sourceHashMaterial===null?null:hashText(sourceHashMaterial),text,tableJson:fallbackKind==='table'?{some:item.data===undefined?value:item.data}:null});
    }
  }
  return result;
}
function build(input:PaperContextBuildInputV1) {
  const attachmentStatuses:any[]=[]; const contextItems:PaperAiReadingContextItem[]=[];
  for (const [index,attachment] of input.attachments.entries()) {
    const parse=attachment.parse;
    if (parse===null) attachmentStatuses.push({attachmentId:attachment.id,displayName:attachment.displayName,contentSha256:attachment.contentSha256,parseRunId:null,parseStatus:attachment.hasStaleParse?'stale':'missing'});
    else {attachmentStatuses.push({attachmentId:attachment.id,displayName:attachment.displayName,contentSha256:attachment.contentSha256,parseRunId:parse.id,parseStatus:'available'}); contextItems.push(...buildItems(input.paperId,attachment.id,attachment.contentSha256,{id:parse.id,jsonContent:parse.jsonContent},index+1));}
  }
  const imageRequests=contextItems.filter(item=>item.kind==='picture'&&item.pageIndex!==null).map(item=>({contextItemId:item.id,attachmentId:item.attachmentId,pageIndex:item.pageIndex!,regions:item.regions,label:item.label}));
  return {attachmentStatuses,contextItems,imageRequests,textItemCount:BigInt(contextItems.filter(item=>item.kind==='text').length),tableItemCount:BigInt(contextItems.filter(item=>item.kind==='table').length),pictureItemCount:BigInt(contextItems.filter(item=>item.kind==='picture').length)};
}
const nestedPreparation=(input:PaperPreparationInputV1):PaperPreparationInput => 'analysisSources' in input ? {kind:'analysisSources',statuses:input.analysisSources.statuses,pictureCount:input.analysisSources.pictureCount} : 'session' in input ? {kind:'session',row:input.session.row===null?null:{...input.session.row,attachmentIdsJson:input.session.row.attachmentIdsJson,parseRunIdsJson:input.session.row.parseRunIdsJson}} : 'snapshotReady' in input ? {kind:'snapshotReady',attachmentStatuses:input.snapshotReady.attachmentStatuses} : 'imageIdentity' in input ? {kind:'imageIdentity',contextItemId:input.imageIdentity.contextItemId,existingIds:input.imageIdentity.existingIds} : {kind:'imageSet',requestedIds:input.imageSet.requestedIds,availableIds:input.imageSet.availableIds};
const nestedPreview=(input:PaperContextPreviewInputV1):PaperContextPreviewInput => 'header' in input ? {kind:'header',request:input.header.request,header:input.header.header} : 'preflight' in input ? {kind:'preflight',itemCount:input.preflight.itemCount,itemBytes:input.preflight.itemBytes,invalidPageCount:input.preflight.invalidPageCount,attachmentCount:input.preflight.attachmentCount,attachmentBytes:input.preflight.attachmentBytes} : {kind:'snapshot',request:input.snapshot.request,snapshot:input.snapshot.snapshot};
function wireDecision(input:PaperContextInputV1):PaperContextDecisionV1 {
  if (input.operation==='build') {const prepared=build(decodePayload(input.cborBase64,PaperContextBuildInputV1Serde)) as PreparedPaperContextV1; return {status:'built',preparedCborBase64:encodePayload(prepared,PreparedPaperContextV1Serde)};}
  if (input.operation==='project') {const decoded=decodePayload(input.cborBase64,SnapshotProjectionInputV1Serde); const projected=projectPaperContextSnapshot(decoded as SnapshotProjectionInput); if (typeof projected==='string') return {status:'rejected',message:projected}; const normalized={...projected,contextSchemaVersion:BigInt(projected.contextSchemaVersion),attachments:projected.attachments.map(item=>({...item,ordinal:BigInt(item.ordinal)}))}; return {status:'projected',projectionCborBase64:encodePayload(normalized as any,SnapshotProjectionV1Serde)};}
  if (input.operation==='digest') {const decoded=decodePayload(input.cborBase64,SnapshotDigestInputV1Serde); return {status:'digested',contextHash:digestSnapshot(decoded)};}
  if (input.operation==='preview') {const decoded=decodePayload(input.cborBase64,PaperContextPreviewInputV1Serde), decision=evaluatePreview(nestedPreview(decoded)); const wire=decision.kind==='validated' ? {validated:{}} : decision.kind==='previewed' ? {previewed:{preview:decision.preview}} : {rejected:{error:decision.error}}; return {status:'previewed',decisionCborBase64:encodePayload(wire as any,PaperContextPreviewDecisionV1Serde)};}
  const decoded=decodePayload(input.cborBase64,PaperPreparationInputV1Serde), decision=evaluatePaperPreparation(nestedPreparation(decoded)); const wire=decision.kind==='session' ? {session:{session:decision.session}} : decision.kind==='ready' ? {ready:{available:decision.available}} : decision.kind==='validated' ? {validated:{}} : {rejected:{message:decision.message}}; return {status:'prepared',decisionCborBase64:encodePayload(wire as any,PaperPreparationDecisionV1Serde)};
}
export function preparePaperContext(input:PaperContextInputV1):{readonly input:PaperContextInputV1;readonly decision:PaperContextDecisionV1}{return {input:structuredClone(input),decision:wireDecision(input)};}
