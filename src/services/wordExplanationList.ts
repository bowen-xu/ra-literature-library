import {isStoredWordExplanation, type WordExplanationStore} from "@research-assistant/core/dictionary";
import type {PluginExactJsonValue, PluginTransport} from "@research-assistant/workbench-sdk/transport";

/** Match the existing renderer JSON.parse view, including rounded integers and
 * unknown fields. The old word list does not use the NAL editor's exact guard. */
function rendererValue(value: PluginExactJsonValue): unknown {
  if (typeof value === "bigint") return Number(value);
  if (Array.isArray(value)) return value.map(rendererValue);
  if (value !== null && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, rendererValue(child)]));
  return value;
}

/** Explicit opt-in only. The normal activation still uses its existing store. */
export function createRuntimeWordExplanationList(transport: PluginTransport): Pick<WordExplanationStore, "list"> | undefined {
  if (transport.packageKey === undefined) return undefined;
  return {async list(attachmentId, contentSha256) {
    const utf8 = new TextEncoder();
    if (utf8.encode(attachmentId).byteLength > 128 || utf8.encode(contentSha256).byteLength !== 64)
      throw {code: "invalid_input", message: "附件身份无效。"};
    if (!transport.requestExact)
      throw {code: "plugin_transport_unavailable", message: "当前工作台未接入词义解释列表的精确读取。"};
    const value = rendererValue(await transport.requestExact({
      capability: "dictionary.word-explanations", operation: "list_runtime_word_explanations_exact",
      payload: {attachmentId, contentSha256},
    }));
    if (!Array.isArray(value)) throw new Error("词义解释列表格式无效。");
    return value.map(record => {
      if (!isStoredWordExplanation(record)) throw new Error("词义解释存储格式无效。");
      return record;
    });
  }};
}
