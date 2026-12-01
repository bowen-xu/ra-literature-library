import type {PluginTransport} from "@research-assistant/workbench-sdk/transport";
import {createRuntimeLiteraturePort as createPort, type RuntimeLiteraturePort} from "./literatureRuntime";

export interface DeclaredCapability {readonly id: string; readonly version: number}
type Invoke = (operation: string, args: Record<string, unknown>) => Promise<unknown>;
const alsoRequired: Readonly<Record<string, string>> = {list_runtime_trashed_literature: "literature.trash-cleanup"};

/** The host contract the plugin relies on: declared capabilities, admission,
 * the host-owned package key and one settlement after closing. */
export function fixtureTransport(packageKey: string, capabilities: readonly DeclaredCapability[], assertCurrent: () => void, invoke?: Invoke): PluginTransport {
  const failure = (code: string, message: string) => Object.assign(new Error(message), {code, packageKey});
  const declared = (id: string) => capabilities.some(value => value.id === id && value.version === 1);
  const send = async (capability: string, operation: string, payload: Readonly<Record<string, unknown>> = {}): Promise<unknown> => {
    if (!invoke) throw failure("plugin_transport_unavailable", "当前工作台未接入插件数据服务。");
    const other = alsoRequired[operation];
    for (const id of other ? [capability, other] : [capability]) if (!declared(id)) throw failure("plugin_capability_unavailable", `插件未声明 ${id} v1。`);
    return invoke(operation, {packageKey, ...payload});
  };
  return {
    packageKey,
    async request<T>({capability, operation, payload}: {readonly capability: string; readonly operation: string; readonly payload?: Readonly<Record<string, unknown>>}): Promise<T> {
      assertCurrent();
      return await send(capability, operation, payload) as T;
    },
    prepareSettlement({capability, operation}) {
      assertCurrent();
      if (!declared(capability)) throw failure("plugin_capability_unavailable", `插件未声明 ${capability} v1。`);
      let available = true;
      return {
        async settle<T>(payload?: Readonly<Record<string, unknown>>): Promise<T> {
          if (!available) throw failure("plugin_transport_closed", "此收尾操作已使用或放弃。");
          available = false;
          return await send(capability, operation, payload) as T;
        },
        release() {available = false;},
      };
    },
    isActive: () => true,
    onClose: () => () => undefined,
  };
}
export function createRuntimeLiteraturePort(packageKey: string, capabilities: readonly DeclaredCapability[], assertCurrent: () => void, invoke?: Invoke): RuntimeLiteraturePort {
  return createPort(fixtureTransport(packageKey, capabilities, assertCurrent, invoke));
}
