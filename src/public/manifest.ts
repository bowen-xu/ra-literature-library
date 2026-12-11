import type {BuiltinPluginManifest} from "@research-assistant/workbench-sdk";

/** Pure build and application declaration; importing it cannot load the workspace. */
export const literatureLibraryManifest = {
  id: "literature_library",
  nativeRole: "source",
  apiVersion: 1,
  displayName: "文献管理",
  description: "整理文献、阅读 PDF，管理来源与研究证据。",
  contributes: {
    views: [{id: "library", title: "文献", icon: "library-big", priority: 300, sourceRole: "reader", homeTabId: "library"}],
  },
  activationEvents: [
    "onView:library",
    "onSourceRole:reader",
    "onCapability:source.catalog",
    "onCapability:source.citations",
    "onCapability:source.retrieval",
    "onCapability:source.readingNotes",
    "onCapability:source.structuredResources",
  ],
  dependencies: { required: [], optional: [] },
  provides: [
    { id: "source.catalog", version: 1 },
    { id: "source.citations", version: 1 },
    { id: "source.retrieval", version: 1 },
    { id: "source.readingNotes", version: 1 },
    { id: "source.structuredResources", version: 1 },
  ],
  consumes: {
    required: ["core.workbench", "core.workbench.source-workspace-host", "core.sdk.source-shared", "core.structured-resources.write-diagnostics", "core.notes", "core.notes.guarded-page-actions", "core.editor", "core.hbs", "core.agent", "core.agent.tools", "core.resources", "core.pdf", "core.models", "core.docling", "core.platform", "core.platform.confirmation"]
      .map(id => ({ id, version: 1, provider: "core" })),
    optional: ["core.agent.skills", "core.agent.mcp", "core.plugin-transport.exact-json"].map(id => ({id, version: 1, provider: "core"})),
  },
} as const satisfies BuiltinPluginManifest;

/** Only the packaged backend declares background work. Browser previews keep
 * the original frontend-only contract and their explicit local adapters. */
export const literatureLibraryPackageManifest = {...literatureLibraryManifest, consumes: {
  ...literatureLibraryManifest.consumes,
  required: [...literatureLibraryManifest.consumes.required, {id: 'core.plugin-background-work', version: 1, provider: 'core'},
    {id: 'core.plugin-model-transforms', version: 1, provider: 'core'},
    {id: 'core.plugin-file-results', version: 1, provider: 'core'}],
}} as const satisfies BuiltinPluginManifest;
