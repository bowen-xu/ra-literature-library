import type {NotePage} from "@research-assistant/core/notes";
import type {NoteDocumentSnapshot} from "@research-assistant/data/notes";
import type {NoteResourceAccess} from "@research-assistant/workbench-sdk/note-resources";
import {getAppStorage} from "@research-assistant/workbench-sdk/storage";
import {runtimeLiteratureNotesGateway} from "./configureLiteratureServices";

export interface LiteratureNoteSummary {
  readonly page: NotePage;
  readonly preview: string;
}

export interface LiteratureNotesGateway {
  list(paperId: string): Promise<readonly LiteratureNoteSummary[]>;
  create(paperId: string): Promise<NoteDocumentSnapshot>;
}

const fallbackLinksKey = (paperId: string) => `research-assistant.literature-note-links.v1:${paperId}`;
const fallbackMemoryLinks = new Map<string, Set<string>>();

function readFallbackLinkedPageIds(paperId: string): readonly string[] {
  const memory = fallbackMemoryLinks.get(paperId);
  try {
    const saved: unknown = JSON.parse(getAppStorage().getItem(fallbackLinksKey(paperId)) ?? "[]");
    const persisted = Array.isArray(saved) && saved.every((id): id is string => typeof id === "string") ? saved : [];
    return [...new Set([...persisted, ...(memory ?? [])])];
  } catch {
    return memory ? [...memory] : [];
  }
}

function recordFallbackLinkedPageId(paperId: string, pageId: string): void {
  const next = [...new Set([pageId, ...readFallbackLinkedPageIds(paperId)])];
  let set = fallbackMemoryLinks.get(paperId);
  if (!set) {
    set = new Set<string>();
    fallbackMemoryLinks.set(paperId, set);
  }
  set.add(pageId);
  try {
    getAppStorage().setItem(fallbackLinksKey(paperId), JSON.stringify(next));
  } catch {
    // Keep in-memory association when storage is unavailable.
  }
}

/** Browser-preview fallback when no packaged literature backend is active. */
export function createFallbackLiteratureNotesGateway(notes: NoteResourceAccess): LiteratureNotesGateway {
  return {
    async list(paperId: string): Promise<readonly LiteratureNoteSummary[]> {
      const [links, pages] = await Promise.all([
        notes.links.listBacklinks("paper", paperId),
        notes.gateway.listPages({status: "active"}),
      ]);
      const linkedIds = new Set<string>([
        ...links.filter(link => link.sourceBlockId == null && link.relation === "derived_from").map(link => link.sourcePageId),
        ...readFallbackLinkedPageIds(paperId),
      ]);
      return pages
        .filter(page => linkedIds.has(page.id))
        .map(page => ({page, preview: ""}));
    },
    async create(paperId: string): Promise<NoteDocumentSnapshot> {
      const created = await notes.mutate(gateway => gateway.createPage({title: "文献笔记"}));
      recordFallbackLinkedPageId(paperId, created.page.id);
      return created;
    },
  };
}

export function getLiteratureNotesGateway(fallbackNotes?: NoteResourceAccess): LiteratureNotesGateway {
  const runtime = runtimeLiteratureNotesGateway();
  if (runtime !== undefined) return runtime;
  if (fallbackNotes !== undefined) return createFallbackLiteratureNotesGateway(fallbackNotes);
  throw Object.assign(new Error("literature_gateway_unavailable：当前文献运行时尚未接入文献笔记服务。"), {
    code: "literature_gateway_unavailable",
  });
}
