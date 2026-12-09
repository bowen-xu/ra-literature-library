import { describe, expect, it } from "vitest";
import { decodePaperAnalysisWorkflow } from "./paperAnalysisDecoders";

describe("paperAnalysisDecoders", () => {
  it("decodes a two-turn paper analysis workflow and rejects unknown states", () => {
    const attempt = {
      id: "attempt", turnId: "overview-turn", attempt: 1, status: "succeeded",
      normalizedMessages: [{ kind: "task_prompt", content: "Extract overview" }],
      providerId: "qwen", modelId: "qwen-vl", aiRunId: "run",
      candidateId: "candidate", inputHash: "a".repeat(64), outputHash: "b".repeat(64),
      inputTokens: 100, outputTokens: 20, createdAt: "now", startedAt: "now",
      finishedAt: "later", recoveryReason: "local_recovery", recoveryVersion: 1,
      recoveredAt: "later",
    };
    const workflow = {
      id: "workflow", paperId: "paper", contextSnapshotId: "snapshot",
      status: "partial", providerId: "qwen", modelId: "qwen-vl",
      promptSetVersion: "paper-analysis-v1", revision: 4, createdAt: "now",
      updatedAt: "later", completedAt: "later",
      turns: [
        { id: "overview-turn", workflowId: "workflow", ordinal: 0,
          kind: "paper_overview", status: "succeeded", candidateId: "candidate",
          createdAt: "now", finishedAt: "later", attempts: [attempt] },
        { id: "concept-turn", workflowId: "workflow", ordinal: 1,
          kind: "paper_concept_map", status: "failed", createdAt: "now",
          finishedAt: "later", attempts: [{ ...attempt, id: "concept-attempt",
            turnId: "concept-turn", status: "failed", aiRunId: undefined,
            candidateId: undefined, inputHash: undefined, outputHash: undefined,
            inputTokens: undefined, outputTokens: undefined, errorCode: "invalid_response",
            errorMessage: "provider response invalid" }] },
      ],
    };
    const decoded = decodePaperAnalysisWorkflow(workflow);
    expect(decodePaperAnalysisWorkflow({ ...workflow, conversationId: "shared-reading" })?.conversationId).toBe("shared-reading");
    expect(decodePaperAnalysisWorkflow({ ...workflow, conversationId: 123 })).toBeUndefined();
    expect(decoded?.status).toBe("partial");
    expect(decoded?.turns[0]?.attempts[0]?.recoveryVersion).toBe(1);
    expect(decodePaperAnalysisWorkflow({ ...workflow, status: "invented" })).toBeUndefined();
    const singleStage = { ...workflow, status: "overview_running", activeClientRequestId: "request",
      turns: [{ ...workflow.turns[0], status: "running" }] };
    expect(decodePaperAnalysisWorkflow(singleStage)).toMatchObject({
      status: "overview_running", activeClientRequestId: "request", turns: [{ kind: "paper_overview" }],
    });
    for (const turns of [[], [workflow.turns[1]], [workflow.turns[0], workflow.turns[0]], [...workflow.turns].reverse()]) {
      expect(decodePaperAnalysisWorkflow({ ...workflow, turns })).toBeUndefined();
    }
    expect(decodePaperAnalysisWorkflow({ ...singleStage, activeClientRequestId: 123 })).toBeUndefined();
  });
});
