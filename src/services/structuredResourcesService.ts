import {
  decodeStructuredResource,
  decodeStructuredResourceList,
  decodeStructuredWriteResult,
  type StructuredHistoryRequest,
  type StructuredLegacyImport,
  type StructuredResource,
  type StructuredResourceWrite,
  type StructuredReviewRequest,
  type StructuredStartupImport,
  type StructuredStartupImportResult,
  type StructuredTemplateBinding,
  type StructuredWriteResult,
} from "@research-assistant/core/structured-resources";
import type {DocumentCommit} from "@research-assistant/core/hbs";
import type {
  StructuredResourceEvidence,
  StructuredResourceGateway,
} from "@research-assistant/workbench-sdk/structured-resources";
import type {PluginTransport} from "@research-assistant/workbench-sdk/transport";

export interface StructuredHbsPort {
  read(resourceId: string): Promise<unknown>;
  commit(resourceId: string, request: DocumentCommit<unknown>): Promise<unknown>;
  readPreservation(resourceId: string): Promise<unknown>;
  savePreservation(resourceId: string, checkpoint: unknown): Promise<unknown>;
}

export type SourceStructuredResourcesService = StructuredResourceGateway & {
  readonly hbs: StructuredHbsPort;
  readonly supportsTarget: (target: {readonly resourceId: string; readonly path?: string}) => boolean;
};

const CAPABILITY = "literature.structured-resources";
const CHANGE_EVENT = "research-assistant:structured-resource-changed";
const OWNED_TEXT_RESOURCE_PREFIXES = [
  "source://library/",
  "source://agents/skills/edit-structured-resources/assets/reading",
] as const;
const CANONICAL_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

function ownsStructuredTarget(target: {readonly resourceId: string; readonly path?: string}): boolean {
  if (typeof target.path === "string" && target.path.startsWith("source://")) {
    return OWNED_TEXT_RESOURCE_PREFIXES.some(prefix => target.path === prefix || target.path!.startsWith(prefix));
  }
  return CANONICAL_UUID_PATTERN.test(target.resourceId.trim());
}

function mapBackendResource(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const record = raw as Record<string, unknown>;
  if ("paperId" in record && !("ownerId" in record)) {
    const {paperId, ...rest} = record;
    return {...rest, ownerId: paperId};
  }
  return raw;
}

function mapBackendResourceList(raw: unknown): unknown {
  return Array.isArray(raw) ? raw.map(mapBackendResource) : raw;
}

function mapBackendWriteResult(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const record = raw as Record<string, unknown>;
  return {...record, resource: mapBackendResource(record.resource)};
}

function notifyChange(resource: StructuredResource): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, {
    detail: {resourceId: resource.id, ownerId: resource.ownerId ?? null},
  }));
}

function getLocalStorage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

async function callOp<T>(
  transport: PluginTransport,
  operation: string,
  payload: Record<string, unknown>,
  requestId?: string,
): Promise<T> {
  return transport.request<T>({
    capability: CAPABILITY,
    operation,
    payload,
    ...(requestId !== undefined ? {requestId} : {}),
  });
}

async function mutateOp<T extends {readonly requestId: string}>(
  transport: PluginTransport,
  operation: string,
  draft: T,
  target: string,
  flat = false,
): Promise<unknown> {
  const storage = getLocalStorage();
  const key = `research-assistant:structured-request:${operation}:${target}`;
  const dispatch = async (payload: Record<string, unknown>, reqId: string): Promise<unknown> => {
    try {
      return await callOp(transport, operation, payload, reqId);
    } catch (reason) {
      if (
        storage !== null
        && reason && typeof reason === "object" && "code" in reason
        && ["revision_conflict", "invalid_input", "not_found"].includes(String((reason as {code: unknown}).code))
      ) {
        storage.removeItem(key);
      }
      throw reason;
    }
  };
  const pending = storage?.getItem(key) ?? null;
  if (pending !== null) {
    const previous = JSON.parse(pending) as Record<string, unknown>;
    const prevId = typeof previous.requestId === "string" ? previous.requestId : crypto.randomUUID();
    const result = await dispatch(flat ? previous : {draft: previous}, prevId);
    storage?.removeItem(key);
    const withoutId = (value: object): string =>
      JSON.stringify(Object.fromEntries(Object.entries(value).filter(([name]) => name !== "requestId")));
    if (withoutId(previous) === withoutId(draft)) return result;
    throw new Error("上次操作已完成核对，请刷新内容后重新提交当前修改。");
  }
  storage?.setItem(key, JSON.stringify(draft));
  const result = await dispatch(flat ? draft : {draft}, draft.requestId);
  storage?.removeItem(key);
  return result;
}

/** Literature-owned optional `source.structuredResources` capability backed by the plugin backend. */
export function createRuntimeStructuredResourcesService(transport: PluginTransport): SourceStructuredResourcesService {
  return {
    supportsTarget: ownsStructuredTarget,
    hbs: {
      read: (resourceId: string) =>
        callOp(transport, "read_runtime_structured_hbs", {resourceId}),
      commit: (resourceId: string, request: DocumentCommit<unknown>) =>
        callOp(transport, "commit_runtime_structured_hbs", {resourceId, request}, request.id),
      readPreservation: (resourceId: string) =>
        callOp(transport, "read_runtime_structured_hbs_preservation", {resourceId}),
      savePreservation: (resourceId: string, checkpoint: unknown) =>
        callOp(transport, "save_runtime_structured_hbs_preservation", {resourceId, checkpoint}, crypto.randomUUID()),
    },
    subscribeChanges: async changed => {
      if (typeof window === "undefined") return () => {};
      const handler = (event: Event) => {
        const detail = (event as CustomEvent<{resourceId: string; ownerId?: string | null; paperId?: string | null}>).detail;
        if (detail && typeof detail.resourceId === "string") {
          changed({resourceId: detail.resourceId, ownerId: detail.ownerId ?? detail.paperId ?? null});
        }
      };
      window.addEventListener(CHANGE_EVENT, handler);
      return () => window.removeEventListener(CHANGE_EVENT, handler);
    },
    createTemplate: async (title: string, requestId: string) => {
      const resource = decodeStructuredResource(mapBackendResource(await mutateOp(transport, "create_runtime_structured_template", {title, requestId}, "new-template", true)));
      notifyChange(resource);
      return resource;
    },
    list: async (ownerId?: string) =>
      decodeStructuredResourceList(mapBackendResourceList(await callOp(transport, "list_runtime_structured_resources", {paperId: ownerId ?? null}, crypto.randomUUID()))),
    get: async (resourceId: string) =>
      decodeStructuredResource(mapBackendResource(await callOp(transport, "get_runtime_structured_resource", {resourceId}))),
    getVersion: async (resourceId: string, revision: number) =>
      decodeStructuredResource(mapBackendResource(await callOp(transport, "get_runtime_structured_resource_version", {resourceId, revision}))),
    getSources: async (resourceId: string): Promise<readonly StructuredResourceEvidence[]> => {
      const raw = await callOp<unknown>(transport, "get_runtime_structured_resource_sources", {resourceId});
      if (!Array.isArray(raw)) throw new Error("资源来源回执无效");
      return raw as readonly StructuredResourceEvidence[];
    },
    write: async (draft: StructuredResourceWrite): Promise<StructuredWriteResult> => {
      const result = decodeStructuredWriteResult(mapBackendWriteResult(await mutateOp(transport, "write_runtime_structured_resource", draft, draft.resourceId)));
      notifyChange(result.resource);
      return result;
    },
    review: async (draft: StructuredReviewRequest): Promise<StructuredResource> => {
      const resource = decodeStructuredResource(mapBackendResource(await mutateOp(transport, "review_runtime_structured_resource", draft, draft.resourceId)));
      notifyChange(resource);
      return resource;
    },
    restoreHistory: async (draft: StructuredHistoryRequest): Promise<StructuredResource> => {
      const resource = decodeStructuredResource(mapBackendResource(await mutateOp(transport, "restore_runtime_structured_resource_history", draft, draft.resourceId)));
      notifyChange(resource);
      return resource;
    },
    bindTemplate: async (draft: StructuredTemplateBinding): Promise<StructuredResource> => {
      const wireDraft = {...draft, paperId: draft.ownerId};
      const resource = decodeStructuredResource(mapBackendResource(await mutateOp(transport, "bind_runtime_structured_template", wireDraft, draft.ownerId)));
      notifyChange(resource);
      return resource;
    },
    importLegacy: async (draft: StructuredLegacyImport): Promise<readonly StructuredResource[]> =>
      decodeStructuredResourceList(mapBackendResourceList(await callOp(transport, "import_runtime_structured_legacy", {draft: {...draft, paperId: draft.ownerId}}, draft.requestId))),
    importStartup: async (draft: StructuredStartupImport): Promise<StructuredStartupImportResult> => {
      const value = await callOp<Record<string, unknown>>(
        transport,
        "import_runtime_structured_startup",
        {draft: {catalog: draft.catalog, presentations: draft.presentations}},
        crypto.randomUUID(),
      );
      const rawOwnerIds = value?.ownerIds ?? value?.paperIds;
      const rawImportedCount = value?.importedOwnerCount ?? value?.importedPaperCount;
      const rawDeferredIds = value?.deferredOwnerIds ?? value?.deferredPaperIds;
      if (
        !value || typeof value !== "object"
        || !Array.isArray(rawOwnerIds)
        || rawOwnerIds.some(id => typeof id !== "string")
        || !Number.isSafeInteger(rawImportedCount)
        || !Number.isSafeInteger(value.importedTemplateCount)
      ) {
        throw new Error("启动迁移回执无效");
      }
      return {
        ownerIds: rawOwnerIds as readonly string[],
        importedOwnerCount: rawImportedCount as number,
        importedTemplateCount: value.importedTemplateCount as number,
        ...(Array.isArray(rawDeferredIds) ? {deferredOwnerIds: rawDeferredIds as readonly string[]} : {}),
      };
    },
  };
}
