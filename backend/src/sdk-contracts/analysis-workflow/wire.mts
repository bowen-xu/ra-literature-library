/** Migrated from packages/workbench-native-sdk/src/analysis_workflow/wire.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";
import {type ResearchExportSnapshotV1, ResearchExportSnapshotV1Serde} from "../research-export.mts";
import {type KnowledgeValidationInputV1, KnowledgeValidationInputV1Serde} from "../knowledge-promotion.mts";
import {type PaperReviewInputV1, PaperReviewInputV1Serde} from "../candidate-review/paper.mts";
import {type ItemReviewInputV1, ItemReviewInputV1Serde} from "../candidate-review/items.mts";
import {type MatrixContextInputV1, MatrixContextInputV1Serde} from "./matrix.mts";
import {type MatrixEvidenceInputV1, MatrixEvidenceInputV1Serde} from "./matrix.mts";
import {type ReviewInputV1, ReviewInputV1Serde} from "../candidate-review/wire.mts";
import {type ResearchPromptInputV1, ResearchPromptInputV1Serde} from "./research.mts";
import {type AnchorEvidence, AnchorEvidenceSerde} from "@research-assistant/workbench-backend-sdk/generation/evidence";
import {type AiEvidencePreview, AiEvidencePreviewSerde} from "@research-assistant/workbench-backend-sdk/generation/evidence";
import {type CandidateRecoveryInputV1, CandidateRecoveryInputV1Serde} from "./recovery.mts";
import {type PaperAnalysisMessage, PaperAnalysisMessageSerde} from "../analysis-history/contracts.mts";
import {type AnalysisAttemptWorkflowObservation, AnalysisAttemptWorkflowObservationSerde} from "../analysis-attempt.mts";
import {type CandidateInputV1, CandidateInputV1Serde} from "./candidate.mts";
import {type OverviewTaskInputV1, OverviewTaskInputV1Serde} from "./overview-task.mts";
import {type AttachmentEvidence, AttachmentEvidenceSerde} from "@research-assistant/workbench-backend-sdk/generation/evidence";
import {type TemplateInputV1, TemplateInputV1Serde} from "./template.mts";
import {type PaperAnalysisWorkflow, PaperAnalysisWorkflowSerde} from "../analysis-history/contracts.mts";
import {type PaperAnalysisWorkflowDraft, PaperAnalysisWorkflowDraftSerde} from "../analysis-workflow.mts";
import {type ContextText, ContextTextSerde} from "@research-assistant/workbench-backend-sdk/agent-shapes";
import {type PreparedResearchExportV1, PreparedResearchExportV1Serde} from "../research-export.mts";
import {type ResearchExportRejectionV1, ResearchExportRejectionV1Serde} from "../research-export.mts";
import {type KnowledgeValidationDecisionV1, KnowledgeValidationDecisionV1Serde} from "../knowledge-promotion.mts";
import {type PaperReviewDecisionV1, PaperReviewDecisionV1Serde} from "../candidate-review/paper.mts";
import {type ItemReviewDecisionV1, ItemReviewDecisionV1Serde} from "../candidate-review/items.mts";
import {type MatrixContextDecisionV1, MatrixContextDecisionV1Serde} from "./matrix.mts";
import {type MatrixEvidenceDecisionV1, MatrixEvidenceDecisionV1Serde} from "./matrix.mts";
import {type ReviewDecisionV1, ReviewDecisionV1Serde} from "../candidate-review/wire.mts";
import {type ResearchPromptV1, ResearchPromptV1Serde} from "./research.mts";
import {type AnalysisWorkflowError, AnalysisWorkflowErrorSerde} from "../analysis-workflow.mts";
import {type SuggestionPromptV1, SuggestionPromptV1Serde} from "../analysis-workflow.mts";
import {type PreparedPageEvidence, PreparedPageEvidenceSerde} from "@research-assistant/workbench-backend-sdk/generation/evidence";
import {type CandidateRecoveryPolicyV1, CandidateRecoveryPolicyV1Serde} from "./recovery.mts";
import {type AnalysisAttemptPlan, AnalysisAttemptPlanSerde} from "../analysis-attempt.mts";
import {type DoclingRowDecisionV1, DoclingRowDecisionV1Serde} from "./docling.mts";
import {type CandidateDecisionV1, CandidateDecisionV1Serde} from "./candidate.mts";
import {type TemplateDecisionV1, TemplateDecisionV1Serde} from "./template.mts";
import {type SubmissionScopeV1, SubmissionScopeV1Serde} from "./submission.mts";
import {type FailureStatuses, FailureStatusesSerde} from "../analysis-workflow.mts";

export const CAPABILITY_ID = "literature.analysis-workflow";

export const CAPABILITY_VERSION = 1;

export type WorkflowInputV1 =
  {readonly "kind": "researchExport"; readonly "snapshot": ResearchExportSnapshotV1}
  | {readonly "kind": "knowledgeValidation"; readonly "ordinal": bigint; readonly "input": KnowledgeValidationInputV1}
  | {readonly "kind": "paperConceptReview"; readonly "input": PaperReviewInputV1}
  | {readonly "kind": "suggestionReview"; readonly "input": ItemReviewInputV1}
  | {readonly "kind": "matrixContext"; readonly "input": MatrixContextInputV1}
  | {readonly "kind": "matrixEvidence"; readonly "input": MatrixEvidenceInputV1}
  | {readonly "kind": "candidateReview"; readonly "input": ReviewInputV1}
  | {readonly "kind": "researchEvidence"; readonly "input": ResearchPromptInputV1}
  | {readonly "kind": "researchPrompt"; readonly "input": ResearchPromptInputV1}
  | {readonly "kind": "selectionEvidence"; readonly "source": (AnchorEvidence | null)}
  | {readonly "kind": "suggestionPrompt"; readonly "candidateKind": string; readonly "userGoal": string; readonly "evidence": readonly (AiEvidencePreview)[]}
  | {readonly "kind": "portraitSources"; readonly "statuses": readonly (string)[]; readonly "contextItems": bigint}
  | {readonly "kind": "portraitEvidence"; readonly "status": string; readonly "items": bigint}
  | {readonly "kind": "portraitPaper"; readonly "paperId": string}
  | {readonly "kind": "candidateRecovery"; readonly "input": CandidateRecoveryInputV1}
  | {readonly "kind": "renderAttemptMessages"; readonly "messages": readonly (PaperAnalysisMessage)[]}
  | {readonly "kind": "validateAttemptInput"; readonly "turnKind": string; readonly "contents": readonly (string)[]}
  | {readonly "kind": "planAttempt"; readonly "turnKind": string; readonly "workflow": AnalysisAttemptWorkflowObservation}
  | {readonly "kind": "validateDoclingImages"; readonly "requestedIds": readonly (string)[]; readonly "availableIds": readonly (string)[]}
  | {readonly "kind": "validateDoclingStart"; readonly "revision": bigint; readonly "hasTemplate": boolean}
  | {readonly "kind": "validateDoclingSources"; readonly "statuses": readonly (string)[]; readonly "pictureCount": bigint}
  | {readonly "kind": "doclingRow"; readonly "inputCborBase64": string}
  | {readonly "kind": "doclingPrompt"; readonly "inputCborBase64": string}
  | {readonly "kind": "candidate"; readonly "input": CandidateInputV1}
  | {readonly "kind": "overviewTask"; readonly "input": OverviewTaskInputV1}
  | {readonly "kind": "taskShape"; readonly "draftCborBase64": string}
  | {readonly "kind": "taskScope"; readonly "taskKind": string; readonly "itemKinds": readonly (string)[]}
  | {readonly "kind": "pageAttachment"; readonly "attachment": (AttachmentEvidence | null)}
  | {readonly "kind": "pagePreview"; readonly "attachmentId": string; readonly "attachment": AttachmentEvidence; readonly "pages": readonly (readonly [bigint, string])[]}
  | {readonly "kind": "pageSources"; readonly "attachmentId": string; readonly "attachment": AttachmentEvidence; readonly "pages": readonly (readonly [bigint, string])[]}
  | {readonly "kind": "template"; readonly "input": TemplateInputV1}
  | {readonly "kind": "submissionScope"; readonly "taskKind": string; readonly "paperIds": readonly (string)[]; readonly "attachmentIds": readonly (string)[]}
  | {readonly "kind": "completionProjection"; readonly "inputCborBase64": string}
  | {readonly "kind": "renderPrompt"; readonly "inputCborBase64": string}
  | {readonly "kind": "validateGeneration"; readonly "portraitActive": boolean; readonly "analysisActive": boolean}
  | {readonly "kind": "selectConversation"; readonly "unarchived": (string | null)}
  | {readonly "kind": "validateTurn"; readonly "turnKind": string}
  | {readonly "kind": "validateStart"; readonly "revision": bigint; readonly "hasTemplate": boolean}
  | {readonly "kind": "validateSources"; readonly "statuses": readonly (string)[]; readonly "pictureCount": bigint}
  | {readonly "kind": "validateReuse"; readonly "regenerate": boolean; readonly "templateJson": (string | null); readonly "existing": (PaperAnalysisWorkflow | null)}
  | {readonly "kind": "validateDraft"; readonly "draft": PaperAnalysisWorkflowDraft}
  | {readonly "kind": "overviewMessages"; readonly "workflow": PaperAnalysisWorkflow}
  | {readonly "kind": "runningStatus"; readonly "turnKind": string}
  | {readonly "kind": "completionStatus"; readonly "turnKind": string; readonly "hasConceptTurn": boolean}
  | {readonly "kind": "failureStatuses"; readonly "turnKind": string; readonly "errorCode": string}
  | {readonly "kind": "packSources"; readonly "sources": readonly (ContextText)[]};

export const WorkflowInputV1Serde: Serde<WorkflowInputV1> = defineSerde<WorkflowInputV1>({kind:'enum',tag:"kind",variants:[
{name:"researchExport",shape:{kind:'struct',denyUnknown:true,fields:{
  "snapshot": {shape: {kind: 'ref', resolve: () => ResearchExportSnapshotV1Serde.shape}}
}}},
{name:"knowledgeValidation",shape:{kind:'struct',denyUnknown:true,fields:{
  "ordinal": {shape: {kind: 'usize'}},
  "input": {shape: {kind: 'ref', resolve: () => KnowledgeValidationInputV1Serde.shape}}
}}},
{name:"paperConceptReview",shape:{kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => PaperReviewInputV1Serde.shape}}
}}},
{name:"suggestionReview",shape:{kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => ItemReviewInputV1Serde.shape}}
}}},
{name:"matrixContext",shape:{kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => MatrixContextInputV1Serde.shape}}
}}},
{name:"matrixEvidence",shape:{kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => MatrixEvidenceInputV1Serde.shape}}
}}},
{name:"candidateReview",shape:{kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => ReviewInputV1Serde.shape}}
}}},
{name:"researchEvidence",shape:{kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => ResearchPromptInputV1Serde.shape}}
}}},
{name:"researchPrompt",shape:{kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => ResearchPromptInputV1Serde.shape}}
}}},
{name:"selectionEvidence",shape:{kind:'struct',denyUnknown:true,fields:{
  "source": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => AnchorEvidenceSerde.shape}}}
}}},
{name:"suggestionPrompt",shape:{kind:'struct',denyUnknown:true,fields:{
  "candidateKind": {shape: {kind: 'string'}},
  "userGoal": {shape: {kind: 'string'}},
  "evidence": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => AiEvidencePreviewSerde.shape}}}
}}},
{name:"portraitSources",shape:{kind:'struct',denyUnknown:true,fields:{
  "statuses": {shape: {kind: 'array', item: {kind: 'string'}}},
  "contextItems": {shape: {kind: 'usize'}}
}}},
{name:"portraitEvidence",shape:{kind:'struct',denyUnknown:true,fields:{
  "status": {shape: {kind: 'string'}},
  "items": {shape: {kind: 'usize'}}
}}},
{name:"portraitPaper",shape:{kind:'struct',denyUnknown:true,fields:{
  "paperId": {shape: {kind: 'string'}}
}}},
{name:"candidateRecovery",shape:{kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => CandidateRecoveryInputV1Serde.shape}}
}}},
{name:"renderAttemptMessages",shape:{kind:'struct',denyUnknown:true,fields:{
  "messages": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => PaperAnalysisMessageSerde.shape}}}
}}},
{name:"validateAttemptInput",shape:{kind:'struct',denyUnknown:true,fields:{
  "turnKind": {shape: {kind: 'string'}},
  "contents": {shape: {kind: 'array', item: {kind: 'string'}}}
}}},
{name:"planAttempt",shape:{kind:'struct',denyUnknown:true,fields:{
  "turnKind": {shape: {kind: 'string'}},
  "workflow": {shape: {kind: 'ref', resolve: () => AnalysisAttemptWorkflowObservationSerde.shape}}
}}},
{name:"validateDoclingImages",shape:{kind:'struct',denyUnknown:true,fields:{
  "requestedIds": {shape: {kind: 'array', item: {kind: 'string'}}},
  "availableIds": {shape: {kind: 'array', item: {kind: 'string'}}}
}}},
{name:"validateDoclingStart",shape:{kind:'struct',denyUnknown:true,fields:{
  "revision": {shape: {kind: 'i64'}},
  "hasTemplate": {shape: {kind: 'bool'}}
}}},
{name:"validateDoclingSources",shape:{kind:'struct',denyUnknown:true,fields:{
  "statuses": {shape: {kind: 'array', item: {kind: 'string'}}},
  "pictureCount": {shape: {kind: 'usize'}}
}}},
{name:"doclingRow",shape:{kind:'struct',denyUnknown:true,fields:{
  "inputCborBase64": {shape: {kind: 'string'}}
}}},
{name:"doclingPrompt",shape:{kind:'struct',denyUnknown:true,fields:{
  "inputCborBase64": {shape: {kind: 'string'}}
}}},
{name:"candidate",shape:{kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => CandidateInputV1Serde.shape}}
}}},
{name:"overviewTask",shape:{kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => OverviewTaskInputV1Serde.shape}}
}}},
{name:"taskShape",shape:{kind:'struct',denyUnknown:true,fields:{
  "draftCborBase64": {shape: {kind: 'string'}}
}}},
{name:"taskScope",shape:{kind:'struct',denyUnknown:true,fields:{
  "taskKind": {shape: {kind: 'string'}},
  "itemKinds": {shape: {kind: 'array', item: {kind: 'string'}}}
}}},
{name:"pageAttachment",shape:{kind:'struct',denyUnknown:true,fields:{
  "attachment": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => AttachmentEvidenceSerde.shape}}}
}}},
{name:"pagePreview",shape:{kind:'struct',denyUnknown:true,fields:{
  "attachmentId": {shape: {kind: 'string'}},
  "attachment": {shape: {kind: 'ref', resolve: () => AttachmentEvidenceSerde.shape}},
  "pages": {shape: {kind: 'array', item: {kind: 'tuple', items: [{kind: 'i64'}, {kind: 'string'}]}}}
}}},
{name:"pageSources",shape:{kind:'struct',denyUnknown:true,fields:{
  "attachmentId": {shape: {kind: 'string'}},
  "attachment": {shape: {kind: 'ref', resolve: () => AttachmentEvidenceSerde.shape}},
  "pages": {shape: {kind: 'array', item: {kind: 'tuple', items: [{kind: 'i64'}, {kind: 'string'}]}}}
}}},
{name:"template",shape:{kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => TemplateInputV1Serde.shape}}
}}},
{name:"submissionScope",shape:{kind:'struct',denyUnknown:true,fields:{
  "taskKind": {shape: {kind: 'string'}},
  "paperIds": {shape: {kind: 'array', item: {kind: 'string'}}},
  "attachmentIds": {shape: {kind: 'array', item: {kind: 'string'}}}
}}},
{name:"completionProjection",shape:{kind:'struct',denyUnknown:true,fields:{
  "inputCborBase64": {shape: {kind: 'string'}}
}}},
{name:"renderPrompt",shape:{kind:'struct',denyUnknown:true,fields:{
  "inputCborBase64": {shape: {kind: 'string'}}
}}},
{name:"validateGeneration",shape:{kind:'struct',denyUnknown:true,fields:{
  "portraitActive": {shape: {kind: 'bool'}},
  "analysisActive": {shape: {kind: 'bool'}}
}}},
{name:"selectConversation",shape:{kind:'struct',denyUnknown:true,fields:{
  "unarchived": {shape: {kind: 'option', item: {kind: 'string'}}}
}}},
{name:"validateTurn",shape:{kind:'struct',denyUnknown:true,fields:{
  "turnKind": {shape: {kind: 'string'}}
}}},
{name:"validateStart",shape:{kind:'struct',denyUnknown:true,fields:{
  "revision": {shape: {kind: 'i64'}},
  "hasTemplate": {shape: {kind: 'bool'}}
}}},
{name:"validateSources",shape:{kind:'struct',denyUnknown:true,fields:{
  "statuses": {shape: {kind: 'array', item: {kind: 'string'}}},
  "pictureCount": {shape: {kind: 'usize'}}
}}},
{name:"validateReuse",shape:{kind:'struct',denyUnknown:true,fields:{
  "regenerate": {shape: {kind: 'bool'}},
  "templateJson": {shape: {kind: 'option', item: {kind: 'string'}}},
  "existing": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => PaperAnalysisWorkflowSerde.shape}}}
}}},
{name:"validateDraft",shape:{kind:'struct',denyUnknown:true,fields:{
  "draft": {shape: {kind: 'ref', resolve: () => PaperAnalysisWorkflowDraftSerde.shape}}
}}},
{name:"overviewMessages",shape:{kind:'struct',denyUnknown:true,fields:{
  "workflow": {shape: {kind: 'ref', resolve: () => PaperAnalysisWorkflowSerde.shape}}
}}},
{name:"runningStatus",shape:{kind:'struct',denyUnknown:true,fields:{
  "turnKind": {shape: {kind: 'string'}}
}}},
{name:"completionStatus",shape:{kind:'struct',denyUnknown:true,fields:{
  "turnKind": {shape: {kind: 'string'}},
  "hasConceptTurn": {shape: {kind: 'bool'}}
}}},
{name:"failureStatuses",shape:{kind:'struct',denyUnknown:true,fields:{
  "turnKind": {shape: {kind: 'string'}},
  "errorCode": {shape: {kind: 'string'}}
}}},
{name:"packSources",shape:{kind:'struct',denyUnknown:true,fields:{
  "sources": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => ContextTextSerde.shape}}}
}}}
]});

export type WorkflowDecisionV1 =
  {readonly "kind": "researchExport"; readonly "result": SerdeResult<PreparedResearchExportV1, ResearchExportRejectionV1>}
  | {readonly "kind": "knowledgeValidation"; readonly "decision": KnowledgeValidationDecisionV1}
  | {readonly "kind": "paperConceptReview"; readonly "decision": PaperReviewDecisionV1}
  | {readonly "kind": "suggestionReview"; readonly "decision": ItemReviewDecisionV1}
  | {readonly "kind": "matrixContext"; readonly "decision": MatrixContextDecisionV1}
  | {readonly "kind": "matrixEvidence"; readonly "decision": MatrixEvidenceDecisionV1}
  | {readonly "kind": "candidateReview"; readonly "decision": ReviewDecisionV1}
  | {readonly "kind": "researchPrompt"; readonly "result": SerdeResult<ResearchPromptV1, AnalysisWorkflowError>}
  | {readonly "kind": "selectionEvidence"; readonly "result": SerdeResult<readonly (AiEvidencePreview)[], AnalysisWorkflowError>}
  | {readonly "kind": "suggestionPrompt"; readonly "result": SerdeResult<SuggestionPromptV1, AnalysisWorkflowError>}
  | {readonly "kind": "pageSources"; readonly "result": SerdeResult<readonly (PreparedPageEvidence)[], AnalysisWorkflowError>}
  | {readonly "kind": "candidateRecovery"; readonly "policy": (CandidateRecoveryPolicyV1 | null)}
  | {readonly "kind": "attemptPlan"; readonly "result": SerdeResult<AnalysisAttemptPlan, AnalysisWorkflowError>}
  | {readonly "kind": "doclingRow"; readonly "decision": DoclingRowDecisionV1}
  | {readonly "kind": "doclingPrompt"; readonly "resultCborBase64": string}
  | {readonly "kind": "candidate"; readonly "decision": CandidateDecisionV1}
  | {readonly "kind": "overviewTask"; readonly "draftCborBase64": string}
  | {readonly "kind": "pagePreview"; readonly "result": SerdeResult<readonly (AiEvidencePreview)[], AnalysisWorkflowError>}
  | {readonly "kind": "template"; readonly "decision": TemplateDecisionV1}
  | {readonly "kind": "submissionScope"; readonly "result": SerdeResult<SubmissionScopeV1, AnalysisWorkflowError>}
  | {readonly "kind": "completionProjection"; readonly "result": SerdeResult<string, AnalysisWorkflowError>}
  | {readonly "kind": "prompt"; readonly "resultCborBase64": string}
  | {readonly "kind": "conversation"; readonly "decision": ConversationDecisionV1}
  | {readonly "kind": "validated"; readonly "rejection": (AnalysisWorkflowError | null)}
  | {readonly "kind": "messages"; readonly "messages": readonly (PaperAnalysisMessage)[]}
  | {readonly "kind": "status"; readonly "status": string}
  | {readonly "kind": "failure"; readonly "statuses": FailureStatuses}
  | {readonly "kind": "sources"; readonly "result": SerdeResult<readonly (ContextText)[], AnalysisWorkflowError>};

export const WorkflowDecisionV1Serde: Serde<WorkflowDecisionV1> = defineSerde<WorkflowDecisionV1>({kind:'enum',tag:"kind",variants:[
{name:"researchExport",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'ref', resolve: () => PreparedResearchExportV1Serde.shape}},{name:'Err',shape:{kind: 'ref', resolve: () => ResearchExportRejectionV1Serde.shape}}]}}
}}},
{name:"knowledgeValidation",shape:{kind:'struct',denyUnknown:true,fields:{
  "decision": {shape: {kind: 'ref', resolve: () => KnowledgeValidationDecisionV1Serde.shape}}
}}},
{name:"paperConceptReview",shape:{kind:'struct',denyUnknown:true,fields:{
  "decision": {shape: {kind: 'ref', resolve: () => PaperReviewDecisionV1Serde.shape}}
}}},
{name:"suggestionReview",shape:{kind:'struct',denyUnknown:true,fields:{
  "decision": {shape: {kind: 'ref', resolve: () => ItemReviewDecisionV1Serde.shape}}
}}},
{name:"matrixContext",shape:{kind:'struct',denyUnknown:true,fields:{
  "decision": {shape: {kind: 'ref', resolve: () => MatrixContextDecisionV1Serde.shape}}
}}},
{name:"matrixEvidence",shape:{kind:'struct',denyUnknown:true,fields:{
  "decision": {shape: {kind: 'ref', resolve: () => MatrixEvidenceDecisionV1Serde.shape}}
}}},
{name:"candidateReview",shape:{kind:'struct',denyUnknown:true,fields:{
  "decision": {shape: {kind: 'ref', resolve: () => ReviewDecisionV1Serde.shape}}
}}},
{name:"researchPrompt",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'ref', resolve: () => ResearchPromptV1Serde.shape}},{name:'Err',shape:{kind: 'ref', resolve: () => AnalysisWorkflowErrorSerde.shape}}]}}
}}},
{name:"selectionEvidence",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'array', item: {kind: 'ref', resolve: () => AiEvidencePreviewSerde.shape}}},{name:'Err',shape:{kind: 'ref', resolve: () => AnalysisWorkflowErrorSerde.shape}}]}}
}}},
{name:"suggestionPrompt",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'ref', resolve: () => SuggestionPromptV1Serde.shape}},{name:'Err',shape:{kind: 'ref', resolve: () => AnalysisWorkflowErrorSerde.shape}}]}}
}}},
{name:"pageSources",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'array', item: {kind: 'ref', resolve: () => PreparedPageEvidenceSerde.shape}}},{name:'Err',shape:{kind: 'ref', resolve: () => AnalysisWorkflowErrorSerde.shape}}]}}
}}},
{name:"candidateRecovery",shape:{kind:'struct',denyUnknown:true,fields:{
  "policy": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => CandidateRecoveryPolicyV1Serde.shape}}}
}}},
{name:"attemptPlan",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'ref', resolve: () => AnalysisAttemptPlanSerde.shape}},{name:'Err',shape:{kind: 'ref', resolve: () => AnalysisWorkflowErrorSerde.shape}}]}}
}}},
{name:"doclingRow",shape:{kind:'struct',denyUnknown:true,fields:{
  "decision": {shape: {kind: 'ref', resolve: () => DoclingRowDecisionV1Serde.shape}}
}}},
{name:"doclingPrompt",shape:{kind:'struct',denyUnknown:true,fields:{
  "resultCborBase64": {shape: {kind: 'string'}}
}}},
{name:"candidate",shape:{kind:'struct',denyUnknown:true,fields:{
  "decision": {shape: {kind: 'ref', resolve: () => CandidateDecisionV1Serde.shape}}
}}},
{name:"overviewTask",shape:{kind:'struct',denyUnknown:true,fields:{
  "draftCborBase64": {shape: {kind: 'string'}}
}}},
{name:"pagePreview",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'array', item: {kind: 'ref', resolve: () => AiEvidencePreviewSerde.shape}}},{name:'Err',shape:{kind: 'ref', resolve: () => AnalysisWorkflowErrorSerde.shape}}]}}
}}},
{name:"template",shape:{kind:'struct',denyUnknown:true,fields:{
  "decision": {shape: {kind: 'ref', resolve: () => TemplateDecisionV1Serde.shape}}
}}},
{name:"submissionScope",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'ref', resolve: () => SubmissionScopeV1Serde.shape}},{name:'Err',shape:{kind: 'ref', resolve: () => AnalysisWorkflowErrorSerde.shape}}]}}
}}},
{name:"completionProjection",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'string'}},{name:'Err',shape:{kind: 'ref', resolve: () => AnalysisWorkflowErrorSerde.shape}}]}}
}}},
{name:"prompt",shape:{kind:'struct',denyUnknown:true,fields:{
  "resultCborBase64": {shape: {kind: 'string'}}
}}},
{name:"conversation",shape:{kind:'struct',denyUnknown:true,fields:{
  "decision": {shape: {kind: 'ref', resolve: () => ConversationDecisionV1Serde.shape}}
}}},
{name:"validated",shape:{kind:'struct',denyUnknown:true,fields:{
  "rejection": {shape: {kind: 'option', item: {kind: 'ref', resolve: () => AnalysisWorkflowErrorSerde.shape}}}
}}},
{name:"messages",shape:{kind:'struct',denyUnknown:true,fields:{
  "messages": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => PaperAnalysisMessageSerde.shape}}}
}}},
{name:"status",shape:{kind:'struct',denyUnknown:true,fields:{
  "status": {shape: {kind: 'string'}}
}}},
{name:"failure",shape:{kind:'struct',denyUnknown:true,fields:{
  "statuses": {shape: {kind: 'ref', resolve: () => FailureStatusesSerde.shape}}
}}},
{name:"sources",shape:{kind:'struct',denyUnknown:true,fields:{
  "result": {shape: {kind:'enum',variants:[{name:'Ok',shape:{kind: 'array', item: {kind: 'ref', resolve: () => ContextTextSerde.shape}}},{name:'Err',shape:{kind: 'ref', resolve: () => AnalysisWorkflowErrorSerde.shape}}]}}
}}}
]});

export type ConversationDecisionV1 =
  {readonly "kind": "reuse"; readonly "conversationId": string}
  | {readonly "kind": "create"; }
  | {readonly "kind": "rejected"; readonly "error": AnalysisWorkflowError};

export const ConversationDecisionV1Serde: Serde<ConversationDecisionV1> = defineSerde<ConversationDecisionV1>({kind:'enum',tag:"kind",variants:[
{name:"reuse",shape:{kind:'struct',denyUnknown:true,fields:{
  "conversationId": {shape: {kind: 'uuid'}}
}}},
{name:"create",shape:{kind:'struct',denyUnknown:true,fields:{

}}},
{name:"rejected",shape:{kind:'struct',denyUnknown:true,fields:{
  "error": {shape: {kind: 'ref', resolve: () => AnalysisWorkflowErrorSerde.shape}}
}}}
]});

export interface WorkflowWireInputV1 {
  readonly "cborBase64": string;
}

export const WorkflowWireInputV1Serde: Serde<WorkflowWireInputV1> = defineSerde<WorkflowWireInputV1>({kind:'struct',denyUnknown:true,fields:{
  "cborBase64": {shape: {kind: 'string'}}
}});

export interface WorkflowWireOutcomeV1 {
  readonly "input": WorkflowWireInputV1;
  readonly "decisionCborBase64": string;
}

export const WorkflowWireOutcomeV1Serde: Serde<WorkflowWireOutcomeV1> = defineSerde<WorkflowWireOutcomeV1>({kind:'struct',denyUnknown:true,fields:{
  "input": {shape: {kind: 'ref', resolve: () => WorkflowWireInputV1Serde.shape}},
  "decisionCborBase64": {shape: {kind: 'string'}}
}});


export {workflowMatchesDecision} from './matching.mts';
