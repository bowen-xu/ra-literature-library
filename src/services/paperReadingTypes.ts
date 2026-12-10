import type { AgentReferenceInput } from "@research-assistant/core/agent";
import type { LlmModelSelection, LlmProviderId, LlmReasoningEffort } from "@research-assistant/core/ai";
import type { PaperTemplateRef } from "../domain/ai";

export interface PaperAiReadingRegion {
  readonly pageIndex: number;
  readonly rect: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
}

export interface PaperAiReadingContextItem {
  readonly id: string;
  readonly paperId: string;
  readonly attachmentId: string;
  readonly contentSha256: string;
  readonly parseRunId: string;
  readonly rawRef: string;
  readonly kind: "text" | "table" | "picture" | "group" | "key_value" | "form" | "field" | "field_region";
  readonly label?: string;
  readonly pageIndex?: number;
  readonly regions: readonly PaperAiReadingRegion[];
  readonly charspan?: readonly [number, number];
  readonly sourceTextHash?: string;
  readonly text?: string;
  readonly tableJson?: unknown;
}

export type PaperAnalysisWorkflowStatus =
  | "preparing" | "overview_running" | "overview_ready" | "concepts_running"
  | "needs_review" | "partial" | "failed" | "canceled" | "superseded";
export type PaperAnalysisTurnKind = "paper_overview" | "paper_concept_map";
export type PaperAnalysisTurnStatus =
  | "queued" | "running" | "succeeded" | "failed" | "canceled" | "interrupted";
export type PaperAnalysisMessageKind =
  | "system_context" | "task_prompt" | "assistant_candidate" | "transition";

export interface PaperAnalysisMessage {
  readonly kind: PaperAnalysisMessageKind;
  readonly content: string;
  readonly sourceTurnId?: string;
}

export interface PaperAnalysisAttempt {
  readonly id: string;
  readonly turnId: string;
  readonly sharedConversationId?: string;
  readonly sharedRequestId?: string;
  readonly sharedTurnId?: string;
  readonly sharedTurnOutcome?: "completed" | "failed" | "canceled" | "interrupted";
  readonly sharedAiRunId?: string;
  readonly sharedCandidateId?: string;
  readonly sharedTerminalStatus?: string;
  readonly attempt: number;
  readonly status: PaperAnalysisTurnStatus;
  readonly normalizedMessages: readonly PaperAnalysisMessage[];
  readonly providerId: string;
  readonly modelId: string;
  readonly reasoningEffort?: LlmReasoningEffort;
  readonly aiRunId?: string;
  readonly candidateId?: string;
  readonly inputHash?: string;
  readonly outputHash?: string;
  readonly inputTokens?: number;
  readonly outputTokens?: number;
  readonly errorCode?: string;
  readonly errorMessage?: string;
  readonly createdAt: string;
  readonly startedAt?: string;
  readonly finishedAt?: string;
  readonly recoveryReason?: string;
  readonly recoveryVersion?: number;
  readonly recoveredAt?: string;
}

export interface PaperAnalysisTurn {
  readonly id: string;
  readonly workflowId: string;
  readonly ordinal: number;
  readonly kind: PaperAnalysisTurnKind;
  readonly status: PaperAnalysisTurnStatus;
  readonly candidateId?: string;
  readonly createdAt: string;
  readonly finishedAt?: string;
  readonly attempts: readonly PaperAnalysisAttempt[];
}

export interface PaperAnalysisWorkflow {
  readonly id: string;
  readonly conversationId?: string;
  readonly activeClientRequestId?: string;
  readonly paperId: string;
  readonly contextSnapshotId: string;
  readonly status: PaperAnalysisWorkflowStatus;
  readonly providerId: string;
  readonly modelId: string;
  readonly reasoningEffort?: LlmReasoningEffort;
  readonly promptSetVersion: string;
  readonly activeTurnKind?: PaperAnalysisTurnKind;
  readonly revision: number;
  readonly supersedesWorkflowId?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly completedAt?: string;
  readonly turns: readonly PaperAnalysisTurn[];
}

export interface PaperAiReadingImageAssetDraft {
  readonly contextItemId: string;
  readonly dataUrl: string;
}

export interface DoclingPaperOverviewDraft {
  readonly paperId: string;
  readonly attachmentIds: readonly string[];
  readonly contextSnapshotId?: string;
  readonly overviewProfileSelectionRevision: number;
  readonly paperTemplateRef?: PaperTemplateRef;
  readonly modelSelection?: LlmModelSelection;
  readonly imageAssets: readonly PaperAiReadingImageAssetDraft[];
}

export interface PaperAnalysisStartDraft {
  /** Explicitly requested new generation; existing candidates and audit records are retained. */
  readonly regenerate?: boolean;
  readonly clientRequestId: string;
  readonly paperId: string;
  readonly attachmentIds: readonly string[];
  readonly overviewProfileSelectionRevision: number;
  readonly paperTemplateRef?: PaperTemplateRef;
  readonly modelSelection?: LlmModelSelection;
  readonly imageAssets: readonly PaperAiReadingImageAssetDraft[];
  /** Explicit application skill source IDs frozen into this analysis submission. */
  readonly skillSourceIds?: readonly string[];
  readonly resourceInputs?: readonly AgentReferenceInput[];
}

export interface PaperAiReadingImageRequest {
  readonly contextItemId: string;
  readonly attachmentId: string;
  readonly pageIndex: number;
  readonly regions: readonly PaperAiReadingRegion[];
  readonly label?: string;
}

export interface PaperAiReadingAttachmentStatus {
  readonly attachmentId: string;
  readonly displayName: string;
  readonly contentSha256: string;
  readonly parseRunId?: string;
  readonly parseStatus: "available" | "missing" | "stale";
}

export type PaperReadingBootstrapKind = "fresh_paper" | "structured_history";

export interface PaperAiReadingSessionSummary {
  readonly id: string;
  readonly paperId: string;
  readonly contextSnapshotId?: string;
  readonly attachmentIds: readonly string[];
  readonly parseRunIds: readonly string[];
  readonly providerId: LlmProviderId;
  readonly modelId: string;
  readonly reasoningEffort?: LlmReasoningEffort;
  readonly bootstrapKind: PaperReadingBootstrapKind;
  readonly sourceWorkflowId?: string;
  readonly sourceWorkflowRevision?: number;
  readonly bootstrapHash?: string;
  readonly conceptRetrievalDefault: boolean;
  readonly title: string;
  readonly status: "active" | "failed" | "archived";
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PaperAiReadingMessage {
  readonly id: string;
  readonly role: "user" | "assistant";
  readonly content: string;
  readonly phase?: "commentary" | "reasoning" | "finalAnswer";
}

export interface PaperAiReadingPrepareResult {
  readonly session?: PaperAiReadingSessionSummary;
  readonly attachmentStatuses: readonly PaperAiReadingAttachmentStatus[];
  readonly contextItems: readonly PaperAiReadingContextItem[];
  readonly imageRequests: readonly PaperAiReadingImageRequest[];
  readonly textItemCount: number;
  readonly tableItemCount: number;
  readonly pictureItemCount: number;
  readonly model?: LlmModelSelection;
}

export interface PaperReadingStructuredHistoryOption {
  readonly workflowId: string;
  readonly workflowRevision: number;
  readonly workflowStatus: PaperAnalysisWorkflowStatus;
  readonly providerId: LlmProviderId;
  readonly modelId: string;
  readonly completedTurns: readonly PaperAnalysisTurnKind[];
  readonly attachmentCount: number;
  readonly updatedAt: string;
}

export interface PaperReadingBootstrapOptions {
  readonly defaultKind: PaperReadingBootstrapKind;
  readonly structuredHistory?: PaperReadingStructuredHistoryOption;
  readonly unavailableReason?: string;
}
