import type {StoredWordExplanation} from "@research-assistant/core/dictionary";
import type {PluginExactJsonValue, PluginTransport, PluginTransportExactRequest, PluginTransportRequest} from "@research-assistant/workbench-sdk/transport";
import {vi} from "vitest";
import {fixtureTransport} from "./literatureRuntime.testSupport";

export const wordRecord: StoredWordExplanation = {
  id: "saved-word", attachmentId: "pdf", contentSha256: "a".repeat(64),
  context: {word: "sample", before: "a ", after: " result"},
  explanation: {translation: "样本", explanation: "上下文中的样本。", providerId: "provider", modelId: "model"},
  segments: [{pageIndex: 0, text: "sample", prefix: "a ", suffix: " result",
    rects: [{x: 0, y: 0, width: 0.1, height: 0.1}]}],
};

export function wordListTransport(value: PluginExactJsonValue = []) {
  const transport = {...fixtureTransport("word-package", [{id: "dictionary.word-explanations", version: 1}], () => undefined),
    async request<T>(_request: PluginTransportRequest): Promise<T> {throw new Error("unexpected ordinary request");},
    async requestExact<T extends PluginExactJsonValue>(_request: PluginTransportExactRequest): Promise<T> {throw new Error("exact fixture not configured");},
  } satisfies PluginTransport;
  const requestExact = vi.spyOn(transport, "requestExact").mockResolvedValue(value);
  const request = vi.spyOn(transport, "request");
  return {transport, requestExact, request};
}
