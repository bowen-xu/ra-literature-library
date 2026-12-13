import {LibraryBig} from "lucide-react";
import {createElement} from "react";
import "./plugin.css";
import {registerSourceReferenceRoot} from "@research-assistant/core/source";
import {registerSystemDocumentPath} from "@research-assistant/core/agent";
import {isDesktopRuntime} from "@research-assistant/workbench-sdk/environment";
import type {PluginActivationContext} from "@research-assistant/workbench-sdk/activation";
import type {AgentDomainExtensionFacets, AgentExtensionRequest} from "@research-assistant/workbench-sdk/agent-extensions";
import type {LiteratureInteroperability, SourceCatalogCapability} from "./public/contracts/literatureGateway";
import type {LiteratureDraft, LiteratureMetadataPatch, PdfImportCandidate} from "./domain/literature/literature";
import {LiteratureWorkspace} from "./public/workspace";
import {ReadingNoteResearchActions} from "./public/research";
import {ReadingTemplateDialog, requestPortraitDetail, libraryNavigationRestore} from "./public/navigation";
import {configureLiteratureServices} from "./services/configureLiteratureServices";
import {createRuntimeLiteraturePort} from "./services/literatureRuntime";
import {createRuntimeReadingNotesService} from "./services/readingNotesService";
import {createRuntimeSourceRetrievalService} from "./services/sourceRetrievalService";
import {createRuntimeStructuredResourcesService} from "./services/structuredResourcesService";
import {createRuntimeWordExplanationStore} from "./services/wordExplanationList";
import {getLiteratureGateway} from "./services/literatureGateway";

export {LiteratureWorkspace};
export {literatureLibraryManifest} from "./public/manifest";
export {literatureConfiguration as configuration} from "./public/configuration";
export type {LiteratureInteroperability, SourceCatalogCapability} from "./public/contracts/literatureGateway";

function literatureAgentExtensions(): AgentDomainExtensionFacets {
  const result = (request: AgentExtensionRequest, payload: unknown) => ({operation: request.operation, payload});
  return {context: {
    list: async request => {
      const payload = request.payload;
      const query = payload !== null && typeof payload === "object" && "query" in payload
        && typeof payload.query === "string" ? payload.query : undefined;
      return result(request, await getLiteratureGateway().list(query));
    },
    read: async request => {
      const payload = request.payload;
      const itemId = payload !== null && typeof payload === "object" && "itemId" in payload
        && typeof payload.itemId === "string" ? payload.itemId : undefined;
      return result(request, itemId === undefined ? null : await getLiteratureGateway().get(itemId));
    },
  }};
}

/** Register the original production tree and source actions in the same owner. */
export function activate(context: PluginActivationContext): void {
  for (const kind of ["paper", "paperGroup", "paperMetadata", "paperNotes"]) registerSourceReferenceRoot(kind, "library");
  registerSystemDocumentPath("generate-paper-portrait", "skills/generate-paper-portrait/SKILL.md");
  // Without a packaged host, browser and preview ports keep their own resolution.
  const {transport} = context;
  const desktop = isDesktopRuntime();
  const wordExplanations = desktop && transport.requestExact ? createRuntimeWordExplanationStore(transport) : undefined;
  const port = transport.packageKey === undefined ? undefined : {
    ...createRuntimeLiteraturePort(transport, {exact: desktop}),
    ...(wordExplanations !== undefined ? {wordExplanations} : {}),
  };
  if (port !== undefined) context.onDispose(configureLiteratureServices(port));
  const citations = {
    list: (query?: string) => getLiteratureGateway().list(query),
    get: (id: string) => getLiteratureGateway().get(id),
    save: (draft: LiteratureDraft) => getLiteratureGateway().save(draft),
    updateMetadataField: (itemId: string, patch: LiteratureMetadataPatch) => getLiteratureGateway().updateMetadataField(itemId, patch),
  } satisfies LiteratureInteroperability;
  const citationsCapability = context.provideCapability({id: "source.citations", version: 1, service: citations});
  const catalog = {
    ...citations,
    importPdfs: (candidates: readonly PdfImportCandidate[]) => getLiteratureGateway().importPdfs(candidates),
    getImportJob: (id: string) => getLiteratureGateway().getImportJob(id),
    attachPdf: (itemId: string, path: string) => getLiteratureGateway().attachPdf(itemId, path),
  } satisfies SourceCatalogCapability;
  const catalogCapability = context.provideCapability({id: "source.catalog", version: 1, service: catalog});
  const retrievalCapability = transport.packageKey === undefined
    ? undefined
    : context.provideCapability({id: "source.retrieval", version: 1, service: createRuntimeSourceRetrievalService(transport)});
  const readingNotesCapability = transport.packageKey === undefined
    ? undefined
    : context.provideCapability({id: "source.readingNotes", version: 1, service: createRuntimeReadingNotesService(transport)});
  const structuredResourcesCapability = transport.packageKey === undefined
    ? undefined
    : context.provideCapability({id: "source.structuredResources", version: 1, service: createRuntimeStructuredResourcesService(transport)});
  const view = context.registerView({
    id: "library", title: "文献", sourceRole: "reader", icon: LibraryBig, priority: 300, restore: libraryNavigationRestore,
    agent: literatureAgentExtensions(),
    sourceActions: {ObjectActions: ReadingNoteResearchActions, TemplateDialog: ReadingTemplateDialog, openDetail: requestPortraitDetail},
    render({active, workspace}) {
      if (!workspace) throw new Error("plugin_workspace_host_unavailable:literature_library/library");
      return createElement(LiteratureWorkspace, {...workspace, active});
    },
  });
  context.onDispose(() => {
    structuredResourcesCapability?.dispose();
    readingNotesCapability?.dispose();
    retrievalCapability?.dispose();
    catalogCapability.dispose();
    citationsCapability.dispose();
    view.dispose();
  });
}
