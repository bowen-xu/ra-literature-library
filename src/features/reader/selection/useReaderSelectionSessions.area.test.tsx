/** @vitest-environment happy-dom */

import { act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isPositionReadingNote, noteBlockId, type ReadingNoteBlock, type ReadingNoteDraft } from "@research-assistant/core/notes";
import type { AttachmentSummary, LiteratureItem } from "../../../domain/literature/literature";
import type { ResearchKnowledgeGateway } from "../../../services/knowledgeGateway";
import type { ReferenceRecordGateway } from "../../../services/referenceRecordGateway";
import type { AnnotationController } from "../annotations/AnnotationController";
import type { ReaderSessionController } from "../session/ReaderSessionController";
import { useReaderSelectionSessions, type ReaderSelectionSessions } from "./useReaderSelectionSessions";

describe("useReaderSelectionSessions area selection flow", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean })
      .IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  it("creates area highlights and area annotations distinct from position notes, and reopens saved area highlights in area mode", async () => {
    const createdNotes: ReadingNoteBlock[] = [];
    const drafts: ReadingNoteDraft[] = [];
    const openEvents: string[] = [];
    const onOpenNote = (event: Event): void => {
      openEvents.push(String((event as CustomEvent).detail));
    };
    window.addEventListener("research-assistant:open-reading-note", onOpenNote);

    const viewController = {
      selection: undefined as unknown,
      getSnapshot() { return { selection: this.selection }; },
      setSelection(next: unknown) { this.selection = next; },
      clearSelection() { this.selection = undefined; },
    };
    const controller = {
      viewController,
      setStatus: vi.fn(),
    } as unknown as ReaderSessionController;
    const annotationController = {
      create: vi.fn(async (draft: ReadingNoteDraft): Promise<ReadingNoteBlock> => {
        drafts.push(draft);
        const note: ReadingNoteBlock = {
          id: noteBlockId(`note-${drafts.length}`),
          pageId: `page-${drafts.length}` as ReadingNoteBlock["pageId"],
          noteType: draft.noteType ?? "highlight",
          body: draft.body,
          color: draft.color ?? "#f4cf65",
          status: "active",
          isFavorite: false,
          revision: 1,
          createdAt: "2026-12-12T00:00:00Z",
          updatedAt: "2026-12-12T00:00:00Z",
          source: {
            sourceId: draft.itemId,
            attachmentId: draft.attachmentId,
            contentSha256: "sha-pdf-1",
            pageIndex: draft.pageIndex,
            ...(draft.pageLabel === undefined ? {} : { pageLabel: draft.pageLabel }),
            rects: draft.rects,
            quoteExact: draft.quoteExact,
            ...(draft.quotePrefix === undefined ? {} : { quotePrefix: draft.quotePrefix }),
            ...(draft.quoteSuffix === undefined ? {} : { quoteSuffix: draft.quoteSuffix }),
            ...(draft.selector === undefined ? {} : { selector: draft.selector }),
            anchorId: `anchor-${drafts.length}`,
            state: "exact",
          },
        };
        createdNotes.push(note);
        return note;
      }),
      getSnapshot: () => ({ annotations: createdNotes, saveState: "saved", error: undefined }),
      update: vi.fn(() => true),
      flush: vi.fn(async () => undefined),
    } as unknown as AnnotationController;
    const setAnnouncement = vi.fn();

    let latestApi: ReaderSelectionSessions | undefined;
    function Harness(): React.JSX.Element {
      const viewerContainerRef = useRef<HTMLDivElement>(null);
      latestApi = useReaderSelectionSessions({
        active: true,
        viewerReady: true,
        characterSelectionAvailable: true,
        pageLabels: ["1", "2"],
        item: { id: "paper-1", title: "Vision by Logic" } as LiteratureItem,
        attachment: { id: "att-1", displayName: "vision.pdf", contentSha256: "sha-pdf-1" } as AttachmentSummary,
        controller,
        annotationController,
        knowledgeGateway: {} as ResearchKnowledgeGateway,
        referenceGateway: {} as ReferenceRecordGateway,
        viewerContainerRef,
        setAnnouncement,
      });
      return <div ref={viewerContainerRef} />;
    }

    try {
      await act(async () => root.render(<Harness />));
      const rect = { x: 0.1, y: 0.2, width: 0.4, height: 0.3 };

      // 1. Area highlight (red)
      await act(async () => {
        latestApi!.completeAreaSelection(0, rect);
      });
      expect(latestApi!.activeSession?.pending.kind).toBe("area");
      await act(async () => {
        await latestApi!.save(latestApi!.activeSession!, "", { color: "#e88484" });
      });
      expect(drafts[0]).toMatchObject({
        noteType: "highlight",
        color: "#e88484",
        quoteExact: "区域框选（第 1 页）",
        rects: [rect],
      });
      expect(isPositionReadingNote(createdNotes[0]!)).toBe(false);
      expect(setAnnouncement).toHaveBeenLastCalledWith("区域高亮已创建");

      // 2. Area annotation (write note)
      await act(async () => {
        latestApi!.completeAreaSelection(1, rect);
      });
      await act(async () => {
        await latestApi!.save(latestApi!.activeSession!, "", { openEditor: true });
      });
      expect(drafts[1]).toMatchObject({
        noteType: "annotation",
        quoteExact: "区域框选（第 2 页）",
        rects: [rect],
      });
      expect(isPositionReadingNote(createdNotes[1]!)).toBe(false);
      expect(openEvents).toEqual(["note-2"]);
      expect(setAnnouncement).toHaveBeenLastCalledWith("区域批注已创建");

      // 3. Reopen saved area highlight preserves kind === "area"
      await act(async () => {
        latestApi!.openSavedHighlight(createdNotes[0]!, 0, rect);
      });
      expect(latestApi!.activeSession?.pending.kind).toBe("area");
      expect(latestApi!.activeSession?.annotationId).toBe(createdNotes[0]!.id);
    } finally {
      window.removeEventListener("research-assistant:open-reading-note", onOpenNote);
    }
  });
});
