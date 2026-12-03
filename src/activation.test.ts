// @vitest-environment happy-dom
import {afterEach, expect, it, vi} from "vitest";
import type {PluginActivationContext, PluginCapabilityContribution} from "@research-assistant/workbench-sdk/activation";
import type {LiteratureInteroperability} from "@research-assistant/workbench-sdk/domain-capabilities";
import {activate} from "./index";
import {literatureLibraryManifest} from "./public/manifest";
import {getLiteratureGateway} from "./services/literatureGateway";
import {fixtureTransport} from "./services/literatureRuntime.testSupport";

vi.mock("./public/workspace", () => ({LiteratureWorkspace: () => null}));
vi.mock("./public/research", () => ({ReadingNoteResearchActions: () => null}));
vi.mock("./public/navigation", () => ({ReadingTemplateDialog: () => null, requestPortraitDetail: () => undefined, libraryNavigationRestore: {homeTabId: "home", readActiveTabId: () => "home"}}));
const key = "b".repeat(64), disposers: (() => void | Promise<void>)[] = [];
afterEach(async () => {for (const dispose of disposers.splice(0).reverse()) await dispose();});
function start(transport: PluginActivationContext["transport"]) {
  const provided: PluginCapabilityContribution[] = [], dispose = vi.fn(async () => undefined);
  activate({pluginId: "literature_library", apiVersion: 1, transport,
    provideCapability(value) {provided.push(value); return {dispose() {}};},
    registerView: () => ({open: async () => undefined, dispose}),
    onDispose(value) {disposers.push(value);}});
  return {provided, dispose};
}

it("serves the workspace and the citation capability through the host transport", async () => {
  const invoke = vi.fn(async (operation: string): Promise<unknown> => operation === "list_runtime_literature" ? [] : {kind: "item", item: {id: "paper"}});
  const {provided} = start(fixtureTransport(key, [{id: "literature.catalog-read", version: 1}, {id: "literature.metadata", version: 1}], () => undefined, invoke));
  await expect(getLiteratureGateway().list("query")).resolves.toEqual([]);
  expect(provided.map(value => value.id).sort()).toEqual(["literature.citations", "source.citations"]);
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
