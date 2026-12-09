import type {NotePage} from "@research-assistant/core/notes";
import type {NoteDocumentSnapshot} from "@research-assistant/data/notes";
import type {NoteResourceAccess} from "@research-assistant/workbench-sdk/note-resources";
import {runtimeLiteratureNotesGateway} from "./configureLiteratureServices";

export interface LiteratureNoteSummary {
  readonly page: NotePage;
  readonly preview: string;
}

export interface LiteratureNotesGateway {
  list(paperId: string): Promise<readonly LiteratureNoteSummary[]>;
  create(paperId: string): Promise<NoteDocumentSnapshot>;
}

/** Browser-preview fallback when no packaged literature backend is active. */
export function createFallbackLiteratureNotesGateway(notes: NoteResourceAccess): LiteratureNotesGateway {
  return {
    async list(paperId: string): Promise<readonly LiteratureNoteSummary[]> {
      const [links, pages] = await Promise.all([
        notes.links.listBacklinks("paper", paperId),
        notes.gateway.listPages({status: "active"}),
      ]);
      const linkedIds = new Set(links.filter(link => link.sourceBlockId === null && link.relation === "derived_from").map(link => link.sourcePageId));
      return pages
        .filter(page => linkedIds.has(page.id))
        .map(page => ({page, preview: ""}));
    },
    async create(_paperId: string): Promise<NoteDocumentSnapshot> {
      return notes.mutate(gateway => gateway.createPage({title: "文献笔记"}));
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
