import type {
  AiCandidate,
  AiCandidateRevisionDraft,
  AiOverviewConfirmationScopeKind,
  AiOverviewFieldConfirmation,
} from "@research-assistant/core/ai";

export interface AiOverviewConfirmationBatch {
  readonly id: string;
  readonly candidateId: string;
  readonly candidateRevision: number;
  readonly scopeKind: AiOverviewConfirmationScopeKind;
  readonly paperId: string;
  readonly projectId?: string;
  readonly idempotencyKey: string;
  readonly createdAt: string;
  readonly fieldConfirmations: readonly AiOverviewFieldConfirmation[];
  readonly active: boolean;
  readonly undoneAt?: string;
}

export interface AiOverviewFieldConfirmationDraft {
  readonly candidateId: string;
  readonly candidateRevision: number;
  readonly fieldKinds: readonly string[];
  readonly scopeKind: AiOverviewConfirmationScopeKind;
  readonly projectId?: string;
  readonly idempotencyKey: string;
}

export interface AiOverviewConfirmationUndoDraft {
  readonly batchId: string;
  readonly idempotencyKey: string;
  readonly fieldKind?: string;
}

export interface AiOverviewConfirmationResult {
  readonly candidate: AiCandidate;
  readonly batch: AiOverviewConfirmationBatch;
}
import {runtimeAiCandidateGateway, runtimeLiteratureGateway} from "./configureLiteratureServices";
import {resolveAiCandidatePort} from "./literatureHostPorts";
import type {
  PaperAiReadingPrepareResult,
  PaperAnalysisStartDraft,
  PaperAnalysisWorkflow,
} from "./paperReadingTypes";

export interface LiteratureAiCandidateGateway {
  listCandidates(projectId?: string, scope?: { readonly paperId: string }): Promise<readonly AiCandidate[]>;
  reviseCandidate(draft: AiCandidateRevisionDraft): Promise<AiCandidate>;
  confirmOverviewFields(draft: AiOverviewFieldConfirmationDraft): Promise<AiOverviewConfirmationResult>;
  undoOverviewConfirmation(draft: AiOverviewConfirmationUndoDraft): Promise<AiOverviewConfirmationResult>;
  recordEvidenceInspection(candidateId: string, candidateRevision: number, evidenceItemId: string): Promise<boolean>;
  preparePaperReadingContext?(paperId: string, attachmentIds: readonly string[]): Promise<PaperAiReadingPrepareResult>;
  startPaperAnalysis?(draft: PaperAnalysisStartDraft): Promise<PaperAnalysisWorkflow>;
  cancelPaperAnalysis?(clientRequestId: string): Promise<boolean>;
  getLatestPaperAnalysisWorkflow?(paperId: string): Promise<PaperAnalysisWorkflow | undefined>;
}

function unavailable(): never {
  throw new Error("AI 候选与概览确认只在桌面应用中可用；浏览器预览不会保存凭据或调用外部服务。");
}

const browserAiCandidateGateway: LiteratureAiCandidateGateway = {
  async listCandidates() { return []; },
  async reviseCandidate() { return unavailable(); },
  async confirmOverviewFields() { return unavailable(); },
  async undoOverviewConfirmation() { return unavailable(); },
  async recordEvidenceInspection() { return unavailable(); },
  async preparePaperReadingContext() { return unavailable(); },
  async startPaperAnalysis() { return unavailable(); },
  async cancelPaperAnalysis() { return unavailable(); },
  async getLatestPaperAnalysisWorkflow() { return undefined; },
};

export function getLiteratureAiCandidateGateway(): LiteratureAiCandidateGateway {
  const runtime = runtimeAiCandidateGateway();
  if (runtime) return runtime;
  try { return resolveAiCandidatePort(browserAiCandidateGateway); }
  catch (reason) {
    if (runtimeLiteratureGateway() === undefined || !(reason instanceof Error)
      || !("code" in reason) || reason.code !== "literature_gateway_unavailable") throw reason;
    return new Proxy(browserAiCandidateGateway, {
      get(target, key) {
        if (typeof key !== "string" || !Object.hasOwn(target, key)) return Reflect.get(target, key);
        return async () => { throw reason; };
      },
    });
  }
}

export function resolveLiteratureAiCandidateGateway(
  override?: Partial<LiteratureAiCandidateGateway>,
): LiteratureAiCandidateGateway {
  if (override !== undefined && (
    typeof override.listCandidates === "function"
    || typeof override.reviseCandidate === "function"
    || typeof override.confirmOverviewFields === "function"
    || typeof override.undoOverviewConfirmation === "function"
    || typeof override.recordEvidenceInspection === "function"
    || typeof override.preparePaperReadingContext === "function"
    || typeof override.startPaperAnalysis === "function"
    || typeof override.cancelPaperAnalysis === "function"
    || typeof override.getLatestPaperAnalysisWorkflow === "function"
  )) {
    const base = getLiteratureAiCandidateGateway();
    return {
      listCandidates: override.listCandidates ?? base.listCandidates,
      reviseCandidate: override.reviseCandidate ?? base.reviseCandidate,
      confirmOverviewFields: override.confirmOverviewFields ?? base.confirmOverviewFields,
      undoOverviewConfirmation: override.undoOverviewConfirmation ?? base.undoOverviewConfirmation,
      recordEvidenceInspection: override.recordEvidenceInspection ?? base.recordEvidenceInspection,
      ...(override.preparePaperReadingContext ?? base.preparePaperReadingContext
        ? {preparePaperReadingContext: (override.preparePaperReadingContext ?? base.preparePaperReadingContext)!}
        : {}),
      ...(override.startPaperAnalysis ?? base.startPaperAnalysis
        ? {startPaperAnalysis: (override.startPaperAnalysis ?? base.startPaperAnalysis)!}
        : {}),
      ...(override.cancelPaperAnalysis ?? base.cancelPaperAnalysis
        ? {cancelPaperAnalysis: (override.cancelPaperAnalysis ?? base.cancelPaperAnalysis)!}
        : {}),
      ...(override.getLatestPaperAnalysisWorkflow ?? base.getLatestPaperAnalysisWorkflow
        ? {getLatestPaperAnalysisWorkflow: (override.getLatestPaperAnalysisWorkflow ?? base.getLatestPaperAnalysisWorkflow)!}
        : {}),
    };
  }
  return getLiteratureAiCandidateGateway();
}
