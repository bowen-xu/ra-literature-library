import type {SourceRetrievalPreview, SourceRetrievalPreviewDraft, SourceRetrievalService} from "@research-assistant/core/ai";
import type {PluginTransport} from "@research-assistant/workbench-sdk/transport";

const CAPABILITY = "literature.concepts";
const OPERATION = "preview_runtime_concept_retrieval";

/** Literature-owned optional `source.retrieval` capability backed by the plugin backend. */
export function createRuntimeSourceRetrievalService(transport: PluginTransport): SourceRetrievalService {
  const inflight = new Map<string, AbortController>();
  return {
    async preview(draft: SourceRetrievalPreviewDraft): Promise<SourceRetrievalPreview> {
      const controller = new AbortController();
      inflight.set(draft.clientRequestId, controller);
      try {
        return await transport.request<SourceRetrievalPreview>({
          capability: CAPABILITY,
          operation: OPERATION,
          payload: {
            draft: {
              clientRequestId: draft.clientRequestId,
              paperId: draft.scopeId ?? null,
              query: draft.query,
            },
          },
          requestId: draft.clientRequestId,
          signal: controller.signal,
        });
      } finally {
        if (inflight.get(draft.clientRequestId) === controller) {
          inflight.delete(draft.clientRequestId);
        }
      }
    },
    async cancel(clientRequestId: string): Promise<boolean> {
      const controller = inflight.get(clientRequestId);
      if (controller === undefined) return false;
      inflight.delete(clientRequestId);
      controller.abort();
      return true;
    },
  };
}
