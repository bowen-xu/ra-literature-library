import type {AppRuntime} from "@research-assistant/workbench-preview/app-runtime";
import {LITERATURE_HOST_PORTS as ports} from "../../../../../src/public/hostPorts.ts";
import {createCollectionGateway, createNalGateway, createNalQueryGateway} from "../../../../../src/public/runtimeAdapters.ts";
import {electronLiteratureGateway} from "./electronLiteratureGateway";
import {electronKnowledgeGateway, electronEvidenceGateway, electronEvidenceMatrixGateway, electronDerivedViewGateway, electronReferenceRecordGateway} from "./electronResearchGateways";
import {electronCollectionGateway, electronNalGateway, electronNalQueryGateway} from "./electronCollectionNalGateways";

/** Existing full mocks retain their supplied authorities. Native Agent preview
 * receives none of these domain capabilities implicitly. */
export function configureLiteratureServices(runtime: AppRuntime): void {
  if (runtime.mode !== "desktop") return;
  const selected = runtime.hostPorts ??= {};
  selected[ports.items] ??= electronLiteratureGateway;
  selected[ports.collections] ??= createCollectionGateway(electronCollectionGateway);
  selected[ports.nal] ??= createNalGateway(electronNalGateway);
  selected[ports.nalQueries] ??= createNalQueryGateway(electronNalQueryGateway);
  selected[ports.knowledge] ??= electronKnowledgeGateway;
  selected[ports.evidence] ??= electronEvidenceGateway;
  selected[ports.evidenceMatrix] ??= electronEvidenceMatrixGateway;
  selected[ports.derivedViews] ??= electronDerivedViewGateway;
  selected[ports.referenceRecords] ??= electronReferenceRecordGateway;
}
