import {resolveHostPort} from "@research-assistant/workbench-sdk/host-ports";
import {hasPlatformCapabilities} from "@research-assistant/workbench-sdk/environment";
import type {CollectionGateway} from "../public/contracts/collectionGateway";
import type {NalGateway, NalQueryGateway} from "../public/contracts/nalGateway";
import type {DerivedResearchViewGateway, EvidenceGateway, EvidenceMatrixGateway, LiteratureGateway, ReferenceRecordGateway, ResearchExportGateway, ResearchKnowledgeGateway} from "../public/contracts/domainGateways";
import type {LiteratureAiCandidateGateway} from "./aiCandidateGateway";
import {LITERATURE_HOST_PORTS as ports} from "../public/hostPorts";

/** The application's explicit choice for this run, then the browser's own port.
 * A missing desktop or preview port keeps the domain's unavailable code. */
function resolve<T extends object>(id: string, fallback: T): T {
  try {return resolveHostPort(id, fallback);}
  catch (reason) {
    if (!(reason instanceof Error) || !("code" in reason) || reason.code !== "host_port_unavailable" || !reason.message.startsWith("host_port_unavailable")) throw reason;
    throw Object.assign(new Error(`literature_gateway_unavailable：当前工作台尚未接入 ${id}。`, {cause: reason}), {code: "literature_gateway_unavailable"});
  }
}
export const resolveLiteraturePort = (fallback: LiteratureGateway): LiteratureGateway => resolve(ports.items, fallback);
export const resolveCollectionPort = (fallback: CollectionGateway): CollectionGateway => resolve(ports.collections, fallback);
export const resolveNalPort = (fallback: NalGateway): NalGateway => resolve(ports.nal, fallback);
export const resolveNalQueryPort = (fallback: NalQueryGateway): NalQueryGateway => resolve(ports.nalQueries, fallback);
export const resolveKnowledgePort = (fallback: ResearchKnowledgeGateway): ResearchKnowledgeGateway => resolve(ports.knowledge, fallback);
export const resolveEvidencePort = (fallback: EvidenceGateway): EvidenceGateway => resolve(ports.evidence, fallback);
export const resolveEvidenceMatrixPort = (fallback: EvidenceMatrixGateway): EvidenceMatrixGateway => resolve(ports.evidenceMatrix, fallback);
export const resolveDerivedViewPort = (fallback: DerivedResearchViewGateway): DerivedResearchViewGateway => resolve(ports.derivedViews, fallback);
export const resolveReferenceRecordPort = (fallback: ReferenceRecordGateway): ReferenceRecordGateway => resolve(ports.referenceRecords, fallback);
export const resolveAiCandidatePort = (fallback: LiteratureAiCandidateGateway): LiteratureAiCandidateGateway => resolve(ports.aiCandidates, fallback);

/** Export always keeps the browser's refusal port in a plain browser. */
export function resolveResearchExportPort(browserFallback: ResearchExportGateway): ResearchExportGateway {
  if (!hasPlatformCapabilities()) return browserFallback;
  try {return resolveHostPort(ports.researchExport, browserFallback);}
  catch (reason) {
    throw Object.assign(new Error("research_export_gateway_unavailable：当前工作台尚未接入研究导出适配。", {cause: reason}), {code: "research_export_gateway_unavailable"});
  }
}
