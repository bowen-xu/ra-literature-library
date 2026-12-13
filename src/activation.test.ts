// @vitest-environment happy-dom
import {afterEach, expect, it, vi} from "vitest";
import type {PluginActivationContext, PluginCapabilityContribution, PluginViewContribution} from "@research-assistant/workbench-sdk/activation";
import type {LiteratureInteroperability, SourceCatalogCapability} from "./public/contracts/literatureGateway";
import {emptyLiteratureDraft} from "./domain/literature/literature";
import {activate} from "./index";
import {literatureLibraryManifest} from "./public/manifest";
import {runtimeWordExplanationStore} from "./services/configureLiteratureServices";
import {getLiteratureGateway} from "./services/literatureGateway";
import {fixtureTransport} from "./services/literatureRuntime.testSupport";
import type {WordExplanationStore} from "@research-assistant/core/dictionary";

vi.mock("./public/workspace", () => ({LiteratureWorkspace: () => null}));
vi.mock("./public/research", () => ({ReadingNoteResearchActions: () => null}));
vi.mock("./public/navigation", () => ({ReadingTemplateDialog: () => null, requestPortraitDetail: () => undefined, libraryNavigationRestore: {homeTabId: "home", readActiveTabId: () => "home"}}));
const key = "b".repeat(64), disposers: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  for (const dispose of disposers.splice(0).reverse()) await dispose();
  delete (window as {raDesktop?: unknown}).raDesktop;
});
function start(transport: PluginActivationContext["transport"]) {
  const provided: PluginCapabilityContribution[] = [], views: PluginViewContribution[] = [], dispose = vi.fn(async () => undefined);
  const disposedCapabilities: string[] = [];
  activate({pluginId: "literature_library", apiVersion: 1, transport,
    provideCapability(value) {provided.push(value); return {dispose() {disposedCapabilities.push(value.id);}};},
    registerView(view) {views.push(view); return {open: async () => undefined, dispose};},
    onDispose(value) {disposers.push(value);}});
  return {provided, views, dispose, disposedCapabilities};
}

it("serves the workspace and the citation capability through the host transport", async () => {
  const invoke = vi.fn(async (operation: string): Promise<unknown> => operation === "list_runtime_literature" ? [] : {kind: "item", item: {id: "paper"}});
  const {provided, views} = start(fixtureTransport(key, [{id: "literature.catalog-read", version: 1}, {id: "literature.metadata", version: 1}], () => undefined, invoke));
  expect(views).toHaveLength(1);
  expect(views[0]?.reading).toBeUndefined();
  expect(Object.keys(views[0]?.sourceActions ?? {}).sort()).toEqual(["ObjectActions", "TemplateDialog", "openDetail"]);
  await expect(getLiteratureGateway().list("query")).resolves.toEqual([]);
  expect(provided.map(value => value.id).sort()).toEqual(["source.catalog", "source.citations", "source.readingNotes", "source.retrieval", "source.structuredResources"]);
  for (const {id, version} of provided) expect(literatureLibraryManifest.provides).toContainEqual({id, version});
  const service = provided.find(value => value.id === "source.citations")!.service;
  const citations = service as LiteratureInteroperability;
  expect(Object.keys(citations).sort()).toEqual(["get", "list", "save", "updateMetadataField"]);
  await citations.updateMetadataField("paper", {fieldName: "title", value: "新标题"});
  expect(invoke.mock.calls).toEqual([
    ["list_runtime_literature", {packageKey: key, query: "query"}],
    ["apply_runtime_literature_metadata", {packageKey: key, request: {kind: "update", itemId: "paper", patch: {fieldName: "title", value: "新标题"}}}],
  ]);
});

it("registers source.catalog v1 with catalog and PDF import methods and disposes it cleanly", async () => {
  const draft = {...emptyLiteratureDraft(), title: "Reinforcement Learning"};
  const item = {
    ...draft,
    id: "paper-1",
    readingStatus: "unread",
    attachments: [],
    projectIds: [],
    metadataSources: [],
    createdAt: "2026-12-14T00:00:00.000Z",
    updatedAt: "2026-12-14T00:00:00.000Z",
  };
  const job = {
    id: "job-1",
    state: "completed",
    sourceKind: "pdf",
    totalCount: 1,
    completedCount: 1,
    cancellationRequested: false,
    results: [{inputLabel: "rl.pdf", rawInput: "/tmp/rl.pdf", state: "imported", itemId: "paper-1"}],
    createdAt: "2026-12-14T00:00:00.000Z",
    updatedAt: "2026-12-14T00:00:00.000Z",
  };
  const attachment = {
    id: "att-1",
    displayName: "rl.pdf",
    mimeType: "application/pdf",
    byteSize: 1024,
    contentSha256: "a".repeat(64),
  };
  const invoke = vi.fn(async (operation: string): Promise<unknown> => {
    if (operation === "list_runtime_literature") return [item];
    if (operation === "get_runtime_literature_item") return item;
    if (operation === "save_runtime_literature_item") return item;
    if (operation === "apply_runtime_literature_metadata") return {kind: "item", item};
    if (operation === "start_runtime_pdf_import") return job;
    if (operation === "apply_runtime_literature_import_jobs") return {kind: "job", job};
    if (operation === "attach_runtime_pdf_path") return attachment;
    throw new Error(`unexpected operation: ${operation}`);
  });
  const {provided, disposedCapabilities} = start(fixtureTransport(key, [
    {id: "literature.catalog-read", version: 1},
    {id: "literature.catalog-save", version: 1},
    {id: "literature.metadata", version: 1},
    {id: "literature.pdf-import", version: 1},
    {id: "literature.import-jobs", version: 1},
    {id: "literature.attachments", version: 1},
  ], () => undefined, invoke));
  const entry = provided.find(value => value.id === "source.catalog");
  expect(entry?.version).toBe(1);
  const catalog = entry!.service as SourceCatalogCapability;
  expect(Object.keys(catalog).sort()).toEqual(["attachPdf", "get", "getImportJob", "importPdfs", "list", "save", "updateMetadataField"]);

  await expect(catalog.list("RL")).resolves.toEqual([item]);
  await expect(catalog.get("paper-1")).resolves.toEqual(item);
  await expect(catalog.save(draft)).resolves.toEqual(item);
  await expect(catalog.updateMetadataField("paper-1", {fieldName: "title", value: "RL Intro"})).resolves.toEqual(item);
  await expect(catalog.importPdfs([{path: "/tmp/rl.pdf", draft}])).resolves.toEqual(job);
  await expect(catalog.getImportJob("job-1")).resolves.toEqual(job);
  await expect(catalog.attachPdf("paper-1", "/tmp/rl.pdf")).resolves.toEqual(attachment);
  expect(invoke.mock.calls.map(call => call[0])).toEqual([
    "list_runtime_literature",
    "get_runtime_literature_item",
    "save_runtime_literature_item",
    "apply_runtime_literature_metadata",
    "start_runtime_pdf_import",
    "apply_runtime_literature_import_jobs",
    "attach_runtime_pdf_path",
  ]);

  for (const dispose of disposers.splice(0).reverse()) await dispose();
  expect(disposedCapabilities).toContain("source.catalog");
  expect(disposedCapabilities).toContain("source.citations");
});

it("keeps browser resolution when the host has no packaged data service", async () => {
  const unavailable = {...fixtureTransport(key, [], () => undefined), packageKey: undefined};
  const {provided} = start(unavailable);
  await expect(getLiteratureGateway().list()).resolves.toEqual([]);
  await expect((provided[0]!.service as LiteratureInteroperability).list()).resolves.toEqual([]);
});

it("ends every captured call with its activation", async () => {
  const invoke = vi.fn(async () => []);
  start(fixtureTransport(key, [{id: "literature.catalog-read", version: 1}], () => undefined, invoke));
  const captured = getLiteratureGateway();
  for (const dispose of disposers.splice(0).reverse()) await dispose();
  await expect(captured.list()).rejects.toMatchObject({code: "literature_gateway_unavailable"});
  expect(invoke).not.toHaveBeenCalled();
});

it("wires runtimeWordExplanationStore on desktop when requestExact is provided and leaves browser/non-exact undefined", async () => {
  const legacy: WordExplanationStore = {
    list: async () => [],
    save: vi.fn(async draft => ({
      id: "saved",
      attachmentId: draft.attachmentId,
      contentSha256: draft.contentSha256,
      context: draft.context,
      explanation: draft.explanation,
      segments: draft.segments,
      updatedAt: "2026-12-09T00:00:00.000Z",
    })),
    remove: vi.fn(async () => undefined),
  };
  const hash = "a".repeat(64);
  start(fixtureTransport(key, [], () => undefined));
  expect(runtimeWordExplanationStore(legacy)).toBeUndefined();

  (window as {raDesktop?: unknown}).raDesktop = {};
  const draft = {
    attachmentId: "att-1",
    contentSha256: hash,
    context: {word: "sample", before: "", after: ""},
    explanation: {translation: "样本", explanation: "解释", providerId: "p", modelId: "m"},
    segments: [{pageIndex: 0, text: "sample", prefix: "", suffix: "", rects: [{x: 0, y: 0, width: 0.1, height: 0.1}]}],
  };
  const storedId = "b".repeat(64);
  const stored = {...draft, id: storedId};
  const requestExact = vi.fn(async (req: {operation: string}) => {
    if (req.operation === "list_runtime_word_explanations_exact") return [];
    if (req.operation === "save_runtime_word_explanation_exact") return stored;
    return null;
  });
  start({...fixtureTransport(key, [], () => undefined), requestExact});
  const activeStore = runtimeWordExplanationStore(legacy);
  expect(activeStore).toBeDefined();
  await expect(activeStore!.list("att-1", hash)).resolves.toEqual([]);
  expect(requestExact).toHaveBeenNthCalledWith(1, {
    capability: "dictionary.word-explanations",
    operation: "list_runtime_word_explanations_exact",
    payload: {attachmentId: "att-1", contentSha256: hash},
  });
  await expect(activeStore!.save(draft)).resolves.toEqual(stored);
  expect(requestExact).toHaveBeenNthCalledWith(2, {
    capability: "dictionary.word-explanations",
    operation: "save_runtime_word_explanation_exact",
    payload: {draft},
    requestId: expect.any(String),
  });
  await activeStore!.remove(stored);
  expect(requestExact).toHaveBeenNthCalledWith(3, {
    capability: "dictionary.word-explanations",
    operation: "delete_runtime_word_explanation_exact",
    payload: {id: storedId, attachmentId: "att-1", contentSha256: hash},
    requestId: expect.any(String),
  });
  expect(legacy.save).not.toHaveBeenCalled();
  expect(legacy.remove).not.toHaveBeenCalled();
});
