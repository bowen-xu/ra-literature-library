import type {AppRuntime} from "@research-assistant/workbench-preview/app-runtime";
import type {LiteratureItem} from "../../../../../src/domain/literature/literature";
import {getAiAssistanceTransport} from "@research-assistant/workbench-preview/ai-assistance-gateway";
import {getDoclingGateway} from "@research-assistant/workbench-preview/docling-gateway";
import {LITERATURE_HOST_PORTS as ports} from "../../../../../src/public/hostPorts.ts";
import type {LiteratureGateway} from "../../../../../src/public/contracts/literatureGateway.ts";
import {getLiteratureGateway} from "../../../../../src/public/literatureGateway.ts";
import {createPreparedPaperGenerationGateway} from "../../../../../src/public/paperPreparation.ts";
import {configureLiteratureServices} from "./configureLiteratureServices";
import {configureResearchExport} from "./electronResearchExportGateway";

export function configureLiteratureWorkbench(runtime: AppRuntime): void {
  if (runtime.mode === "preview" && !runtime.nativeAgentPreview) return;
  configureResearchExport(runtime);
  const selected = runtime.hostPorts ??= {};
  const needsLiterature = runtime.mode !== "preview" && !selected[ports.items];
  configureLiteratureServices(runtime);
  if (needsLiterature) selected[ports.items] = getLiteratureGateway();
  const literature = selected[ports.items] as LiteratureGateway | undefined;
  // Other plugins and Core read the same selected owner.
  if (literature) selected[ports.citations] ??= literature;
  if (literature) runtime.gateways.doclingAttachmentMetadata ??= {
    async describe(itemId, attachmentId) {
      const item = await literature.get(itemId);
      return {sourceTitle: item.title, fileName: item.attachments.find((value: LiteratureItem["attachments"][number]) => value.id === attachmentId)?.displayName ?? "PDF"};
    },
  };
  runtime.gateways.getAiAssistanceGateway ??= createPreparedPaperGenerationGateway(getAiAssistanceTransport(), getDoclingGateway);
}
