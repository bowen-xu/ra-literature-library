import {expect, it, vi} from "vitest";
import {createNalQueryGateway} from "./nalQueryGateway";

const storage = vi.hoisted(() => new Map<string, string>());
vi.mock("@research-assistant/workbench-sdk/environment", () => ({isDesktopRuntime: () => false}));
vi.mock("@research-assistant/workbench-sdk/storage", () => ({getAppStorage: () => ({
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => {storage.set(key, value);},
})}));

it("keeps preview query data in browser storage without a plugin backend", async () => {
  storage.clear();
  const native = {read: vi.fn(), save: vi.fn()};
  const gateway = createNalQueryGateway(native);
  expect(await gateway.read()).toEqual({revision: 0, definitions: [], cache: null, legacyImported: false});
  await expect(gateway.save({definitions: [], cache: {count: 2}, legacyImported: true}, 0))
    .resolves.toEqual({revision: 1, definitions: [], cache: {count: 2}, legacyImported: true});
  expect((await gateway.read()).revision).toBe(1);
  expect(native.read).not.toHaveBeenCalled();
  expect(native.save).not.toHaveBeenCalled();
});
