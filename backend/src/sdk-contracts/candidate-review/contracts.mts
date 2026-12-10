/** Migrated from packages/workbench-native-sdk/src/candidate_review/contracts.rs at 864a8e559bad8324e60bd030f61c1c7e3c06fc43. */
import type {JsonValue} from "@research-assistant/workbench-backend-sdk/json-wire";
import type {SerdeResult, Serde, Shape} from "@research-assistant/workbench-backend-sdk/serde";
import {defineSerde} from "@research-assistant/workbench-backend-sdk/serde";

export interface AiEvidenceBundle {
  readonly "id": string;
  readonly "runId": string;
  readonly "scopeHash": string;
  readonly "retrievalConfigVersion": string;
  readonly "validationStatus": string;
  readonly "createdAt": string;
  readonly "items": readonly (AiEvidenceItem)[];
}

export const AiEvidenceBundleSerde: Serde<AiEvidenceBundle> = defineSerde<AiEvidenceBundle>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "runId": {shape: {kind: 'string'}},
  "scopeHash": {shape: {kind: 'string'}},
  "retrievalConfigVersion": {shape: {kind: 'string'}},
  "validationStatus": {shape: {kind: 'string'}},
  "createdAt": {shape: {kind: 'string'}},
  "items": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => AiEvidenceItemSerde.shape}}}
}});

export interface AiEvidenceItem {
  readonly "id": string;
  readonly "citationKey": string;
  readonly "ordinal": bigint;
  readonly "anchorId": string;
  readonly "paperId": string;
  readonly "paperTitle": string;
  readonly "attachmentId": string;
  readonly "contentSha256": string;
  readonly "pageIndex": bigint;
  readonly "pageLabel": (string | null);
  readonly "quoteExact": string;
  readonly "quotePrefix": string;
  readonly "quoteSuffix": string;
  readonly "contextText": string;
  readonly "relationKind": string;
  readonly "validationStatus": string;
  readonly "currentAnchorStatus": string;
  readonly "createdAt": string;
}

export const AiEvidenceItemSerde: Serde<AiEvidenceItem> = defineSerde<AiEvidenceItem>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "citationKey": {shape: {kind: 'string'}},
  "ordinal": {shape: {kind: 'i64'}},
  "anchorId": {shape: {kind: 'string'}},
  "paperId": {shape: {kind: 'string'}},
  "paperTitle": {shape: {kind: 'string'}},
  "attachmentId": {shape: {kind: 'string'}},
  "contentSha256": {shape: {kind: 'string'}},
  "pageIndex": {shape: {kind: 'i64'}},
  "pageLabel": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "quoteExact": {shape: {kind: 'string'}},
  "quotePrefix": {shape: {kind: 'string'}},
  "quoteSuffix": {shape: {kind: 'string'}},
  "contextText": {shape: {kind: 'string'}},
  "relationKind": {shape: {kind: 'string'}},
  "validationStatus": {shape: {kind: 'string'}},
  "currentAnchorStatus": {shape: {kind: 'string'}},
  "createdAt": {shape: {kind: 'string'}}
}});

export interface AiCitationAssessment {
  readonly "id": string;
  readonly "candidateId": string;
  readonly "candidateRevision": bigint;
  readonly "statementId": string;
  readonly "evidenceItemId": string;
  readonly "assessmentRevision": bigint;
  readonly "semanticRelation": string;
  readonly "rationale": string;
  readonly "idempotencyKey": string;
  readonly "assessedAt": string;
}

export const AiCitationAssessmentSerde: Serde<AiCitationAssessment> = defineSerde<AiCitationAssessment>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "candidateId": {shape: {kind: 'string'}},
  "candidateRevision": {shape: {kind: 'i64'}},
  "statementId": {shape: {kind: 'string'}},
  "evidenceItemId": {shape: {kind: 'string'}},
  "assessmentRevision": {shape: {kind: 'i64'}},
  "semanticRelation": {shape: {kind: 'string'}},
  "rationale": {shape: {kind: 'string'}},
  "idempotencyKey": {shape: {kind: 'string'}},
  "assessedAt": {shape: {kind: 'string'}}
}});

export interface AiCitationAssessmentDraft {
  readonly "candidateId": string;
  readonly "candidateRevision": bigint;
  readonly "statementId": string;
  readonly "evidenceItemId": string;
  readonly "expectedAssessmentRevision": bigint;
  readonly "semanticRelation": string;
  readonly "rationale": string;
  readonly "idempotencyKey": string;
}

export const AiCitationAssessmentDraftSerde: Serde<AiCitationAssessmentDraft> = defineSerde<AiCitationAssessmentDraft>({kind:'struct',denyUnknown:false,fields:{
  "candidateId": {shape: {kind: 'string'}},
  "candidateRevision": {shape: {kind: 'i64'}},
  "statementId": {shape: {kind: 'string'}},
  "evidenceItemId": {shape: {kind: 'string'}},
  "expectedAssessmentRevision": {shape: {kind: 'i64'}},
  "semanticRelation": {shape: {kind: 'string'}},
  "rationale": {shape: {kind: 'string'}},
  "idempotencyKey": {shape: {kind: 'string'}}
}});

export interface AiCandidateRevision {
  readonly "id": string;
  readonly "revision": bigint;
  readonly "payload": JsonValue;
  readonly "payloadHash": string;
  readonly "editorKind": string;
  readonly "sourceRunId": (string | null);
  readonly "parentRevision": (bigint | null);
  readonly "changeReason": string;
  readonly "createdAt": string;
}

export const AiCandidateRevisionSerde: Serde<AiCandidateRevision> = defineSerde<AiCandidateRevision>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "revision": {shape: {kind: 'i64'}},
  "payload": {shape: {kind: 'json'}},
  "payloadHash": {shape: {kind: 'string'}},
  "editorKind": {shape: {kind: 'string'}},
  "sourceRunId": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "parentRevision": {shape: {kind: 'option', item: {kind: 'i64'}}, skipNone: true},
  "changeReason": {shape: {kind: 'string'}},
  "createdAt": {shape: {kind: 'string'}}
}});

export interface AiReviewDecision {
  readonly "id": string;
  readonly "candidateId": string;
  readonly "candidateRevision": bigint;
  readonly "action": string;
  readonly "rationale": string;
  readonly "idempotencyKey": string;
  readonly "targetObjectKind": (string | null);
  readonly "targetObjectId": (string | null);
  readonly "targetObjectRevision": (bigint | null);
  readonly "createdAt": string;
}

export const AiReviewDecisionSerde: Serde<AiReviewDecision> = defineSerde<AiReviewDecision>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "candidateId": {shape: {kind: 'string'}},
  "candidateRevision": {shape: {kind: 'i64'}},
  "action": {shape: {kind: 'string'}},
  "rationale": {shape: {kind: 'string'}},
  "idempotencyKey": {shape: {kind: 'string'}},
  "targetObjectKind": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "targetObjectId": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "targetObjectRevision": {shape: {kind: 'option', item: {kind: 'i64'}}, skipNone: true},
  "createdAt": {shape: {kind: 'string'}}
}});

export interface AiAttentionFeedback {
  readonly "id": string;
  readonly "candidateId": string;
  readonly "candidateRevision": bigint;
  readonly "suggestionId": string;
  readonly "feedbackKind": string;
  readonly "note": string;
  readonly "idempotencyKey": string;
  readonly "createdAt": string;
}

export const AiAttentionFeedbackSerde: Serde<AiAttentionFeedback> = defineSerde<AiAttentionFeedback>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "candidateId": {shape: {kind: 'string'}},
  "candidateRevision": {shape: {kind: 'i64'}},
  "suggestionId": {shape: {kind: 'string'}},
  "feedbackKind": {shape: {kind: 'string'}},
  "note": {shape: {kind: 'string'}},
  "idempotencyKey": {shape: {kind: 'string'}},
  "createdAt": {shape: {kind: 'string'}}
}});

export interface AiSuggestionItemDecision {
  readonly "id": string;
  readonly "candidateId": string;
  readonly "candidateRevision": bigint;
  readonly "suggestionId": string;
  readonly "action": string;
  readonly "resolutionKind": string;
  readonly "rationale": string;
  readonly "idempotencyKey": string;
  readonly "targetObjectKind": (string | null);
  readonly "targetObjectId": (string | null);
  readonly "targetObjectRevision": (bigint | null);
  readonly "createdAt": string;
}

export const AiSuggestionItemDecisionSerde: Serde<AiSuggestionItemDecision> = defineSerde<AiSuggestionItemDecision>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "candidateId": {shape: {kind: 'string'}},
  "candidateRevision": {shape: {kind: 'i64'}},
  "suggestionId": {shape: {kind: 'string'}},
  "action": {shape: {kind: 'string'}},
  "resolutionKind": {shape: {kind: 'string'}},
  "rationale": {shape: {kind: 'string'}},
  "idempotencyKey": {shape: {kind: 'string'}},
  "targetObjectKind": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "targetObjectId": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "targetObjectRevision": {shape: {kind: 'option', item: {kind: 'i64'}}, skipNone: true},
  "createdAt": {shape: {kind: 'string'}}
}});

export interface AiCandidateSummaryVersion {
  readonly "id": string;
  readonly "candidateId": string;
  readonly "candidateRevision": bigint;
  readonly "version": bigint;
  readonly "summary": string;
  readonly "sourceKind": string;
  readonly "isSelected": boolean;
  readonly "createdAt": string;
  readonly "discardedAt": (string | null);
}

export const AiCandidateSummaryVersionSerde: Serde<AiCandidateSummaryVersion> = defineSerde<AiCandidateSummaryVersion>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "candidateId": {shape: {kind: 'string'}},
  "candidateRevision": {shape: {kind: 'i64'}},
  "version": {shape: {kind: 'i64'}},
  "summary": {shape: {kind: 'string'}},
  "sourceKind": {shape: {kind: 'string'}},
  "isSelected": {shape: {kind: 'bool'}},
  "createdAt": {shape: {kind: 'string'}},
  "discardedAt": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true}
}});

export interface AiCandidate {
  readonly "id": string;
  readonly "runId": string;
  readonly "providerId": string;
  readonly "modelId": string;
  readonly "candidateKind": string;
  readonly "schemaVersion": bigint;
  readonly "currentRevision": bigint;
  readonly "reviewState": string;
  readonly "validationStatus": string;
  readonly "originalPayloadHash": string;
  readonly "createdAt": string;
  readonly "updatedAt": string;
  readonly "evidenceBundle": AiEvidenceBundle;
  readonly "revisions": readonly (AiCandidateRevision)[];
  readonly "decisions": readonly (AiReviewDecision)[];
  readonly "attentionFeedback": readonly (AiAttentionFeedback)[];
  readonly "suggestionItemDecisions": readonly (AiSuggestionItemDecision)[];
  readonly "citationAssessments": readonly (AiCitationAssessment)[];
  readonly "inspectedEvidenceItemIds": readonly (string)[];
  readonly "overviewFieldConfirmations": readonly (AiOverviewFieldConfirmation)[];
  readonly "summaryVersions": readonly (AiCandidateSummaryVersion)[];
}

export const AiCandidateSerde: Serde<AiCandidate> = defineSerde<AiCandidate>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "runId": {shape: {kind: 'string'}},
  "providerId": {shape: {kind: 'string'}},
  "modelId": {shape: {kind: 'string'}},
  "candidateKind": {shape: {kind: 'string'}},
  "schemaVersion": {shape: {kind: 'i64'}},
  "currentRevision": {shape: {kind: 'i64'}},
  "reviewState": {shape: {kind: 'string'}},
  "validationStatus": {shape: {kind: 'string'}},
  "originalPayloadHash": {shape: {kind: 'string'}},
  "createdAt": {shape: {kind: 'string'}},
  "updatedAt": {shape: {kind: 'string'}},
  "evidenceBundle": {shape: {kind: 'ref', resolve: () => AiEvidenceBundleSerde.shape}},
  "revisions": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => AiCandidateRevisionSerde.shape}}},
  "decisions": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => AiReviewDecisionSerde.shape}}},
  "attentionFeedback": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => AiAttentionFeedbackSerde.shape}}},
  "suggestionItemDecisions": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => AiSuggestionItemDecisionSerde.shape}}},
  "citationAssessments": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => AiCitationAssessmentSerde.shape}}},
  "inspectedEvidenceItemIds": {shape: {kind: 'array', item: {kind: 'string'}}},
  "overviewFieldConfirmations": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => AiOverviewFieldConfirmationSerde.shape}}},
  "summaryVersions": {shape: {kind: 'array', item: {kind: 'ref', resolve: () => AiCandidateSummaryVersionSerde.shape}}}
}});

export interface AiOverviewFieldConfirmation {
  readonly "id": string;
  readonly "batchId": string;
  readonly "candidateId": string;
  readonly "candidateRevision": bigint;
  readonly "fieldKind": string;
  readonly "fieldPayloadHash": string;
  readonly "decisionKind": string;
  readonly "targetReadingUnitId": string;
  readonly "targetAppliedRevision": bigint;
  readonly "active": boolean;
  readonly "createdAt": string;
  readonly "undoneAt": (string | null);
  readonly "reviewResetAt": (string | null);
}

export const AiOverviewFieldConfirmationSerde: Serde<AiOverviewFieldConfirmation> = defineSerde<AiOverviewFieldConfirmation>({kind:'struct',denyUnknown:false,fields:{
  "id": {shape: {kind: 'string'}},
  "batchId": {shape: {kind: 'string'}},
  "candidateId": {shape: {kind: 'string'}},
  "candidateRevision": {shape: {kind: 'i64'}},
  "fieldKind": {shape: {kind: 'string'}},
  "fieldPayloadHash": {shape: {kind: 'string'}},
  "decisionKind": {shape: {kind: 'string'}},
  "targetReadingUnitId": {shape: {kind: 'string'}},
  "targetAppliedRevision": {shape: {kind: 'i64'}},
  "active": {shape: {kind: 'bool'}},
  "createdAt": {shape: {kind: 'string'}},
  "undoneAt": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true},
  "reviewResetAt": {shape: {kind: 'option', item: {kind: 'string'}}, skipNone: true}
}});

export interface AiCandidateRevisionDraft {
  readonly "candidateId": string;
  readonly "expectedRevision": bigint;
  readonly "payload": JsonValue;
  readonly "changeReason": string;
}

export const AiCandidateRevisionDraftSerde: Serde<AiCandidateRevisionDraft> = defineSerde<AiCandidateRevisionDraft>({kind:'struct',denyUnknown:false,fields:{
  "candidateId": {shape: {kind: 'string'}},
  "expectedRevision": {shape: {kind: 'i64'}},
  "payload": {shape: {kind: 'json'}},
  "changeReason": {shape: {kind: 'string'}}
}});

export interface AiReviewDecisionDraft {
  readonly "candidateId": string;
  readonly "candidateRevision": bigint;
  readonly "action": string;
  readonly "rationale": string;
  readonly "idempotencyKey": string;
  readonly "readingUnitTitle": (string | null);
  readonly "projectId": (string | null);
}

export const AiReviewDecisionDraftSerde: Serde<AiReviewDecisionDraft> = defineSerde<AiReviewDecisionDraft>({kind:'struct',denyUnknown:false,fields:{
  "candidateId": {shape: {kind: 'string'}},
  "candidateRevision": {shape: {kind: 'i64'}},
  "action": {shape: {kind: 'string'}},
  "rationale": {shape: {kind: 'string'}},
  "idempotencyKey": {shape: {kind: 'string'}},
  "readingUnitTitle": {shape: {kind: 'option', item: {kind: 'string'}}},
  "projectId": {shape: {kind: 'option', item: {kind: 'string'}}}
}});

export interface GenericCandidateObservation {
  readonly "candidateKind": string;
  readonly "currentRevision": bigint;
  readonly "reviewState": string;
  readonly "hasActiveConfirmations": boolean;
  readonly "hasRevisionItemDecisions": boolean;
  readonly "currentEditorKind": (string | null);
}

export const GenericCandidateObservationSerde: Serde<GenericCandidateObservation> = defineSerde<GenericCandidateObservation>({kind:'struct',denyUnknown:true,fields:{
  "candidateKind": {shape: {kind: 'string'}},
  "currentRevision": {shape: {kind: 'i64'}},
  "reviewState": {shape: {kind: 'string'}},
  "hasActiveConfirmations": {shape: {kind: 'bool'}},
  "hasRevisionItemDecisions": {shape: {kind: 'bool'}},
  "currentEditorKind": {shape: {kind: 'option', item: {kind: 'string'}}}
}});


export function candidateReviewObservation(candidate:AiCandidate,requestedRevision:bigint):GenericCandidateObservation{
 return {candidateKind:candidate.candidateKind,currentRevision:candidate.currentRevision,reviewState:candidate.reviewState,
 hasActiveConfirmations:candidate.overviewFieldConfirmations.some(item=>item.active),hasRevisionItemDecisions:candidate.suggestionItemDecisions.some(item=>item.candidateRevision===requestedRevision),
 currentEditorKind:candidate.revisions.find(item=>item.revision===candidate.currentRevision)?.editorKind??null};
}
