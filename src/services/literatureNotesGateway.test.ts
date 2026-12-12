import { describe, expect, it, vi } from "vitest";
import { noteLinkId, notePageId, type NoteLink, type NotePage } from "@research-assistant/core/notes";
import type { NoteDocumentSnapshot, NotePageDraft } from "@research-assistant/data/notes";
import type { NoteResourceAccess } from "@research-assistant/workbench-sdk/note-resources";
import { createFallbackLiteratureNotesGateway } from "./literatureNotesGateway";

describe("createFallbackLiteratureNotesGateway", () => {
  it("lists newly created literature notes for the paper and merges derived_from backlinks with undefined sourceBlockId", async () => {
    const seededPage: NotePage = {
      id: notePageId("page-seeded"),
      title: "已有关联文献笔记",
      position: 0,
      status: "active",
      isFavorite: false,
      revision: 0,
      schemaVersion: 1,
      projectIds: [],
      tagIds: [],
      createdAt: "2026-12-13T00:00:00.000Z",
      updatedAt: "2026-12-13T00:00:00.000Z",
    };
    const pages: NotePage[] = [seededPage];
    const links: NoteLink[] = [{
      id: noteLinkId("link-seeded"),
      sourcePageId: seededPage.id,
      target: { kind: "paper", id: "paper-1", labelSnapshot: "Paper 1" },
      relation: "derived_from",
      isBroken: false,
      createdAt: "2026-12-13T00:00:00.000Z",
    }];

    const gateway = {
      async listPages() {
        return pages.filter(page => page.status === "active");
      },
      async createPage(draft: NotePageDraft): Promise<NoteDocumentSnapshot> {
        const page: NotePage = {
          id: notePageId(`page-${pages.length + 1}`),
          title: draft.title,
          position: pages.length,
          status: "active",
          isFavorite: false,
          revision: 0,
          schemaVersion: 1,
          projectIds: [],
          tagIds: [],
          createdAt: "2026-12-13T00:00:00.000Z",
          updatedAt: "2026-12-13T00:00:00.000Z",
        };
        pages.push(page);
        return {
          page,
          document: { pageId: page.id, title: page.title, schemaVersion: 1, blocks: [] },
        };
      },
    };

    const notes = {
      gateway,
      links: {
        async listBacklinks(targetKind: string, targetId: string) {
          return links.filter(link => link.target.kind === targetKind && link.target.id === targetId);
        },
        invalidate: vi.fn(),
      },
      async mutate<T>(operation: (g: typeof gateway) => Promise<T>): Promise<T> {
        return operation(gateway);
      },
    } as unknown as NoteResourceAccess;

    const literatureNotes = createFallbackLiteratureNotesGateway(notes);
    expect((await literatureNotes.list("paper-1")).map(entry => entry.page.id)).toEqual([seededPage.id]);

    const created = await literatureNotes.create("paper-1");
    expect((await literatureNotes.list("paper-1")).map(entry => entry.page.id)).toEqual([seededPage.id, created.page.id]);
    expect(await literatureNotes.list("paper-2")).toEqual([]);

    // Once trashed, the note is filtered out by active page status.
    const index = pages.findIndex(page => page.id === created.page.id);
    pages[index] = { ...pages[index]!, status: "trashed" };
    expect((await literatureNotes.list("paper-1")).map(entry => entry.page.id)).toEqual([seededPage.id]);
  });
});
