import type {PluginTransport} from "@research-assistant/workbench-sdk/transport";
import {createRuntimeLiteraturePort as createPort, type RuntimeLiteraturePort} from "./literatureRuntime";
import {BACKEND_WRITE_OPERATIONS} from "./literatureRuntimeWrites";

export interface DeclaredCapability {readonly id: string; readonly version: number}
type Invoke = (operation: string, args: Record<string, unknown>) => Promise<unknown>;
/** Reports each request's id: present for a write operation, absent for a read. */
export type Sent = (operation: string, requestId: string | undefined) => void;
const alsoRequired: Readonly<Record<string, string>> = {list_runtime_trashed_literature: "literature.trash-cleanup"};

/** The host contract the plugin relies on: declared capabilities, admission,
 * the host-owned package key, one settlement after closing, and the host data
 * service's rule that a declared write is refused without a request id. */
export function fixtureTransport(packageKey: string, capabilities: readonly DeclaredCapability[], assertCurrent: () => void, invoke?: Invoke, sent?: Sent): PluginTransport {
  const failure = (code: string, message: string) => Object.assign(new Error(message), {code, packageKey});
  const declared = (id: string) => capabilities.some(value => value.id === id && value.version === 1);
  const send = async (capability: string, operation: string, payload: Readonly<Record<string, unknown>> = {}, requestId?: string): Promise<unknown> => {
    if (!invoke) throw failure("plugin_transport_unavailable", "当前工作台未接入插件数据服务。");
    if (BACKEND_WRITE_OPERATIONS.has(operation) && requestId === undefined)
      throw failure("plugin_operation_request_id_required", "写入操作需要请求标识。");
    const other = alsoRequired[operation];
    for (const id of other ? [capability, other] : [capability]) if (!declared(id)) throw failure("plugin_capability_unavailable", `插件未声明 ${id} v1。`);
    sent?.(operation, requestId);
    return invoke(operation, {packageKey, ...payload});
  };
  return {
    packageKey,
    async request<T>({capability, operation, payload, requestId}: {readonly capability: string; readonly operation: string; readonly payload?: Readonly<Record<string, unknown>>;
      readonly requestId?: string}): Promise<T> {
      assertCurrent();
      return await send(capability, operation, payload, requestId) as T;
    },
    prepareSettlement({capability, operation, requestId}: {readonly capability: string; readonly operation: string; readonly requestId?: string}) {
      assertCurrent();
      if (!declared(capability)) throw failure("plugin_capability_unavailable", `插件未声明 ${capability} v1。`);
      let available = true;
      return {
        async settle<T>(payload?: Readonly<Record<string, unknown>>): Promise<T> {
          if (!available) throw failure("plugin_transport_closed", "此收尾操作已使用或放弃。");
          available = false;
          return await send(capability, operation, payload, requestId) as T;
        },
        release() {available = false;},
      };
    },
    isActive: () => true,
    onClose: () => () => undefined,
  };
}
export function createRuntimeLiteraturePort(packageKey: string, capabilities: readonly DeclaredCapability[], assertCurrent: () => void, invoke?: Invoke, sent?: Sent): RuntimeLiteraturePort {
  return createPort(fixtureTransport(packageKey, capabilities, assertCurrent, invoke, sent));
}
