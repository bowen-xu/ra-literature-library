import {afterEach, expect, it, vi} from "vitest";
import type {PluginExactJsonValue, PluginTransport} from "@research-assistant/workbench-sdk/transport";
import type {NalState} from "@research-assistant/core/nal";
import {configureLiteratureServices} from "./configureLiteratureServices";
import {createRuntimeLiteraturePort} from "./literatureRuntime";
import {fixtureTransport} from "./literatureRuntime.testSupport";
import {loadNalQueryCollections} from "./nalQueryCollections";

let dispose: (() => void) | undefined;
afterEach(() => {dispose?.(); dispose = undefined;});

it.each([9007199254740993n, -0])("does not rebuild or save an unsafe exact cache %s", async unsafe => {
  const request = vi.fn(async () => {throw new Error("unexpected ordinary request");});
  const requestExact = vi.fn(async () => ({revision: 1n, definitions: [], cache: {nested: [unsafe]}, legacyImported: false}));
  const transport: PluginTransport = {...fixtureTransport("test", [{id: "literature.nal-query-collections", version: 1}], () => undefined),
    request: request as PluginTransport["request"], requestExact: requestExact as NonNullable<PluginTransport["requestExact"]>};
  dispose = configureLiteratureServices(createRuntimeLiteraturePort(transport));
  await expect(loadNalQueryCollections({} as NalState, new Set(), [])).rejects.toMatchObject({code: "plugin_backend_value_unsafe"});
  expect(requestExact).toHaveBeenCalledOnce();
  expect(request).not.toHaveBeenCalled();
});

it("converts safely representable exact integers for the existing editor and keeps ordinary writes", async () => {
  const sent: string[] = [];
  const transport = fixtureTransport("test", [{id: "literature.nal-query-collections", version: 1}], () => undefined,
    async (operation) => {sent.push(operation); return {revision: 2, definitions: [], cache: null, legacyImported: true};});
  const requestExact: NonNullable<PluginTransport["requestExact"]> = async <T extends PluginExactJsonValue>() =>
    ({revision: 1n, definitions: [], cache: {count: 12n}, legacyImported: true}) as unknown as T;
  const port = createRuntimeLiteraturePort({...transport, requestExact});
  expect(await port.queries!.read()).toEqual({revision: 1, definitions: [], cache: {count: 12}, legacyImported: true});
  await port.queries!.save({definitions: [], cache: null, legacyImported: true}, 1);
  expect(sent).toEqual(["save_runtime_nal_query_collections"]);
});

it("uses the guarded ordinary operation for a native preview even when requestExact exists", async () => {
  const sent: string[] = [];
  const transport = fixtureTransport("preview-package", [{id: "literature.nal-query-collections", version: 1}], () => undefined,
    async operation => {sent.push(operation); return {revision: 1, definitions: [], cache: null, legacyImported: true};});
  const requestExact = vi.fn(async () => {throw new Error("preview cannot dispatch exact");});
  const port = createRuntimeLiteraturePort({...transport, requestExact: requestExact as NonNullable<PluginTransport["requestExact"]>}, {exact: false});
  expect((await port.queries!.read()).revision).toBe(1);
  expect(sent).toEqual(["read_runtime_nal_query_collections"]);
  expect(requestExact).not.toHaveBeenCalled();
});
