import type {ProviderInput} from '@research-assistant/workbench-backend-sdk/generation/provider';
import type {AnalysisWorkflowError} from '../analysis-workflow.mts';
import type {SerdeResult} from '@research-assistant/workbench-backend-sdk/serde';
/** Original WorkflowInputV1::matches_decision from SDK 864a8e5 wire.rs. */
import type {WorkflowInputV1,WorkflowDecisionV1} from './wire.mts';
import {knowledgeValidationMatchesDecision} from '../knowledge-promotion.mts';
import {paperReviewMatchesDecision} from '../candidate-review/paper.mts';
import {itemReviewMatchesDecision} from '../candidate-review/items.mts';
import {reviewMatchesDecision} from '../candidate-review/wire.mts';
import {matrixContextMatchesDecision,matrixEvidenceMatchesDecision} from './matrix.mts';
import {doclingRowMatchesDecision,doclingPromptMatchesResult,DoclingRowInputV1Serde,DoclingPromptInputV1Serde} from './docling.mts';
import {candidateMatchesDecision} from './candidate.mts';
import {templateMatchesDecision} from './template.mts';
import {decodePayload} from '../paper-context-wire/codec.mts';
import {AiTaskSpecDraftSerde} from '@research-assistant/workbench-backend-sdk/generation';
import {PaperTaskPromptSerde} from './prompt.mts';
import {ProviderInputSerde} from '@research-assistant/workbench-backend-sdk/generation/provider';
import {AnalysisWorkflowErrorSerde} from '../analysis-workflow.mts';
import {defineSerde} from '@research-assistant/workbench-backend-sdk/serde';
import {rustEqual} from '@research-assistant/workbench-backend-sdk/rust-values';
const ProviderResultSerde=defineSerde<SerdeResult<ProviderInput, AnalysisWorkflowError>>({kind:'enum',variants:[{name:'Ok',shape:{kind:'ref',resolve:()=>ProviderInputSerde.shape}},{name:'Err',shape:{kind:'ref',resolve:()=>AnalysisWorkflowErrorSerde.shape}}]});
const PromptResultSerde=defineSerde({kind:'enum',variants:[{name:'Ok',shape:{kind:'ref',resolve:()=>PaperTaskPromptSerde.shape}},{name:'Err',shape:{kind:'ref',resolve:()=>AnalysisWorkflowErrorSerde.shape}}]});

export function workflowMatchesDecision(input:WorkflowInputV1,decision:WorkflowDecisionV1):boolean{
 if(input.kind==='researchExport'&&decision.kind==='researchExport')return 'Err' in decision.result||decision.result.Ok.exportedAt===input.snapshot.exportedAt;
 if(input.kind==='knowledgeValidation'&&decision.kind==='knowledgeValidation')return knowledgeValidationMatchesDecision(input.input,decision.decision);
 if(input.kind==='paperConceptReview'&&decision.kind==='paperConceptReview')return paperReviewMatchesDecision(input.input,decision.decision);
 if(input.kind==='matrixContext'&&decision.kind==='matrixContext')return matrixContextMatchesDecision(input.input,decision.decision);
 if(input.kind==='matrixEvidence'&&decision.kind==='matrixEvidence')return matrixEvidenceMatchesDecision(input.input,decision.decision);
 if(input.kind==='suggestionReview'&&decision.kind==='suggestionReview')return itemReviewMatchesDecision(input.input,decision.decision);
 if(input.kind==='candidateReview'&&decision.kind==='candidateReview')return reviewMatchesDecision(input.input,decision.decision);
 if(input.kind==='doclingRow'&&decision.kind==='doclingRow'){
  try{return doclingRowMatchesDecision(decodePayload(input.inputCborBase64,DoclingRowInputV1Serde),decision.decision);}catch{return false;}
 }
 if(input.kind==='doclingPrompt'&&decision.kind==='doclingPrompt'){
  try{return doclingPromptMatchesResult(decodePayload(input.inputCborBase64,DoclingPromptInputV1Serde),decodePayload(decision.resultCborBase64,ProviderResultSerde));}catch{return false;}
 }
 if(input.kind==='planAttempt'&&decision.kind==='attemptPlan')return 'Err' in decision.result||input.workflow.turns.find(turn=>turn.kind===input.turnKind)?.id===decision.result.Ok.turnId;
 if(input.kind==='candidate'&&decision.kind==='candidate')return candidateMatchesDecision(input.input,decision.decision);
 if(input.kind==='selectionEvidence'&&decision.kind==='selectionEvidence'){
  if('Err' in decision.result)return true;const source=input.source;
  return source!==null&&decision.result.Ok.length===2&&decision.result.Ok.every(item=>item.anchorId===source.anchorId&&item.attachmentId===source.attachmentId&&item.contentSha256===source.contentSha256&&item.paperTitle===source.paperTitle&&item.pageIndex===source.pageIndex&&item.pageLabel===source.pageLabel&&item.quoteExact===source.quoteExact);
 }
 if(input.kind==='overviewTask'&&decision.kind==='overviewTask'){
  try{const draft=decodePayload(decision.draftCborBase64,AiTaskSpecDraftSerde),source=input.input;
   return draft.taskKind==='paper_overview'&&draft.scopeItems.length===source.attachmentIds.length&&draft.baseCandidateId===null&&draft.baseCandidateRevision===null&&draft.overviewFields.length===0&&rustEqual(draft.modelSelection,source.modelSelection)&&rustEqual(draft.paperTemplateRef,source.template)&&draft.overviewProfileSelectionRevision===(source.template!==null?null:source.selectionRevision)&&draft.scopeItems.every((scope,index)=>scope.itemKind==='attachment'&&scope.objectId===source.attachmentIds[index]&&scope.parentObjectId===source.paperId);
  }catch{return false;}
 }
 if(input.kind==='pageSources'&&decision.kind==='pageSources')return 'Err' in decision.result||(decision.result.Ok.length<=10&&decision.result.Ok.every(row=>row.source.attachmentId===input.attachmentId&&row.source.contentSha256===input.attachment.contentSha256&&row.source.paperId===input.attachment.paperId&&row.source.paperTitle===input.attachment.paperTitle));
 if(input.kind==='pagePreview'&&decision.kind==='pagePreview')return 'Err' in decision.result||(decision.result.Ok.length<=10&&decision.result.Ok.every(item=>item.attachmentId===input.attachmentId&&item.contentSha256===input.attachment.contentSha256));
 if(input.kind==='template'&&decision.kind==='template')return templateMatchesDecision(input.input,decision.decision);
 const families:Readonly<Record<string,readonly string[]>>={
  researchPrompt:['researchPrompt'],suggestionPrompt:['suggestionPrompt'],candidateRecovery:['candidateRecovery'],
  validated:['researchEvidence','validateGeneration','taskScope','portraitSources','portraitEvidence','portraitPaper','validateAttemptInput','validateDoclingImages','validateDoclingStart','validateDoclingSources','taskShape','pageAttachment','validateTurn','validateStart','validateSources','validateReuse','validateDraft'],
  messages:['overviewMessages'],status:['runningStatus','completionStatus'],failure:['failureStatuses'],sources:['packSources'],
  prompt:['renderPrompt','renderAttemptMessages'],conversation:['selectConversation'],submissionScope:['submissionScope'],completionProjection:['completionProjection'],
 };
 if(!families[decision.kind]?.includes(input.kind))return false;
 if(input.kind==='submissionScope'&&decision.kind==='submissionScope'&&'Ok' in decision.result){const scope=decision.result.Ok;return input.paperIds[0]===scope.paperId&&rustEqual(scope.attachmentIds,input.attachmentIds)&&['portrait','structuredReading'].includes(scope.kind);}
 if(decision.kind==='prompt'){try{decodePayload(decision.resultCborBase64,PromptResultSerde);return true;}catch{return false;}}
 return true;
}
