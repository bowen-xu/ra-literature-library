import {StrictMode} from "react";
import {createRoot} from "react-dom/client";
import {decodePluginManifest, WORKBENCH_UI_RUNTIME} from "@research-assistant/workbench-sdk";
import {resolveBuiltinPlugins} from "@research-assistant/workbench-sdk/composition";
import {PreviewWorkbench} from "@research-assistant/workbench-preview/preview-workbench";
import {coreCapabilities} from "@research-assistant/workbench-preview/core-capabilities";
import {selectAppRuntime, type AppRuntime} from "@research-assistant/workbench-preview/app-runtime";
import {AppRuntimeProvider} from "@research-assistant/workbench-preview/app-runtime-provider";
import {ProductionWorkbenchRoot} from "@research-assistant/workbench-preview/production-workbench-root";
import {DeveloperModeProvider} from "@research-assistant/workbench-preview/developer-mode";
import {ApplicationScrollbars} from "@research-assistant/workbench-preview/application-scrollbars";
import {ApplicationKeyboardPolicy} from "@research-assistant/workbench-preview/application-keyboard-policy";
import {activate, configuration, literatureLibraryManifest} from "../src/index";
import {LITERATURE_HOST_PORTS} from "../src/public/hostPorts";
import {getLiteratureGateway} from "../src/public/literatureGateway";
import {createMockLiteratureGateway} from "./src/app/runtime/mock/mockLiteratureGateway";
import {createMockDoclingGateway} from "./src/app/runtime/mock/mockDoclingGateway";
import {createMockDictionaryGateway, createMockWordExplanationGateway} from "./src/app/runtime/mock/mockDictionaryGateway";
import {createMockStructuredResources} from "./src/app/runtime/mock/mockStructuredResources";
import {mockPaperPortraitGateway} from "./src/app/runtime/mock/mockPaperPortraitGateway";
import {previewLiteratureFixtures, seedPreviewLiterature} from "./src/app/runtime/mock/previewLiteratureFixtures";
import {seedNalMockData} from "./src/app/runtime/mock/seedNalMockData";
import {NalEditorPreview} from "./nal/NalEditorPreview";
import {ReorderExample} from "./src/app/previews/components/ReorderExample";
import "@research-assistant/workbench-preview/styles/global";

const previewMode = new URLSearchParams(window.location.search).get("preview");
const root = createRoot(document.getElementById("root")!);

if (previewMode === "nal-editor") {
  root.render(<StrictMode><NalEditorPreview keyboardPolicy={<ApplicationKeyboardPolicy/>}/></StrictMode>);
} else if (previewMode === "reorder") {
  root.render(<StrictMode><ReorderExample/></StrictMode>);
} else {
  const storage = window.localStorage;
  seedPreviewLiterature(storage);
  const structuredResources = createMockStructuredResources(storage);
  const docling = createMockDoclingGateway(storage);
  const portraitGateway = mockPaperPortraitGateway(storage);
  const dictionaryGateway = createMockDictionaryGateway();
  const wordExplanationGateway = createMockWordExplanationGateway();
  const hostPorts: Record<string, object> = {
    "source.structuredResources": structuredResources,
    [LITERATURE_HOST_PORTS.aiCandidates]: portraitGateway,
  };
  const gateways: AppRuntime["gateways"] & { getDictionaryGateway?: typeof dictionaryGateway } = {
    getDoclingGateway: docling,
    getStructuredResourceGateway: structuredResources,
    getDictionaryGateway: dictionaryGateway,
    getWordExplanationGateway: wordExplanationGateway,
  };
  const runtime: AppRuntime = {
    mode: "browser",
    storage,
    hostPorts,
    gateways,
    dispose() {},
  };
  selectAppRuntime(runtime);
  const baseLiterature = getLiteratureGateway();
  hostPorts[LITERATURE_HOST_PORTS.items] = createMockLiteratureGateway(baseLiterature, storage);
  void seedNalMockData(storage, previewLiteratureFixtures[0]!.item.id);

  const manifest = decodePluginManifest({
    ...literatureLibraryManifest,
    formatVersion: 1,
    version: "0.1.0",
    entry: "index.js",
    styles: [],
    uiRuntime: WORKBENCH_UI_RUNTIME,
  });
  async function loadPlugins() {
    const resolution = resolveBuiltinPlugins([manifest], [manifest.id], coreCapabilities);
    return {
      plugins: [{manifest, module: {activate, configuration}, entryUrl: "/preview-api/literature-library/index.js", styles: []}],
      bindings: resolution.bindings,
      unavailableOptional: resolution.unavailableOptional,
    };
  }
  root.render(
    <AppRuntimeProvider runtime={runtime}>
      <DeveloperModeProvider>
        <ApplicationScrollbars/>
        <ProductionWorkbenchRoot>
          <PreviewWorkbench loadPlugins={loadPlugins} initialLocation={{view: "library"}}/>
        </ProductionWorkbenchRoot>
      </DeveloperModeProvider>
    </AppRuntimeProvider>,
  );
}
