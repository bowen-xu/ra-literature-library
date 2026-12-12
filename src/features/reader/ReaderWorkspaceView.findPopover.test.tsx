// @vitest-environment happy-dom
import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import type { EditorSearchBarProps } from "@research-assistant/workbench-sdk/ui";
import { ReaderWorkspaceView } from "./ReaderWorkspaceView";
import { panelItem } from "../ai/paperOverviewTestFixtures";
import type { ReaderSessionController, ReaderSessionSnapshot } from "./session/ReaderSessionController";
import type { AnnotationController, AnnotationControllerSnapshot } from "./annotations/AnnotationController";
import type { ResearchKnowledgeGateway } from "../../services/knowledgeGateway";

vi.mock("@research-assistant/workbench-sdk/agent-ui", () => ({
  useAgentCanvasMessage: () => vi.fn(async () => undefined),
}));
vi.mock("@research-assistant/workbench-sdk/pdf", () => ({
  PdfPageControls: () => <div data-testid="page-controls" />,
  PdfView: () => <div data-testid="pdf-view" />,
}));
vi.mock("@research-assistant/workbench-sdk/ui", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@research-assistant/workbench-sdk/ui")>();
  return {
    ...actual,
    EditorSearchBar: ({
      query,
      onQueryChange,
      searchInputRef,
      searchPlaceholder,
      searchInputAriaLabel,
      caseSensitive,
      wholeWord,
      statusText,
      statusEmpty,
      canNavigate,
      onFindPrevious,
      onFindNext,
      onClose,
      replaceMode = "hidden",
    }: EditorSearchBarProps) => (
      <div
        className="editor-search-bar"
        data-replace-mode={replaceMode}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            onClose();
          }
        }}
      >
        <input
          ref={searchInputRef}
          type="text"
          autoComplete="off"
          aria-label={searchInputAriaLabel ?? "查找内容"}
          placeholder={searchPlaceholder ?? "查找"}
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
        />
        {caseSensitive && (
          <button
            type="button"
            aria-label="区分大小写"
            aria-pressed={caseSensitive.active}
            onClick={caseSensitive.onToggle}
          >
            Aa
          </button>
        )}
        {wholeWord && (
          <button
            type="button"
            aria-label="全词匹配"
            aria-pressed={wholeWord.active}
            onClick={wholeWord.onToggle}
          >
            ab
          </button>
        )}
        <span className="editor-search-status" role="status" data-empty={statusEmpty ? "true" : "false"}>
          {statusText}
        </span>
        <button type="button" aria-label="上一项" disabled={!canNavigate} onClick={onFindPrevious}>
          上一项
        </button>
        <button type="button" aria-label="下一项" disabled={!canNavigate} onClick={onFindNext}>
          下一项
        </button>
        <button type="button" aria-label="关闭查找" onClick={onClose}>
          关闭查找
        </button>
      </div>
    ),
  };
});
vi.mock("./useWordExplanationRecords", () => ({
  useWordExplanationRecords: () => ({ records: [], save: vi.fn(), remove: vi.fn() }),
}));
vi.mock("./LiteratureNotes", () => ({
  LiteratureNotes: () => <div data-testid="literature-notes" />,
}));

describe("ReaderWorkspaceView find popover lifecycle", () => {
  it("renders EditorSearchBar inside #reader-find-popover and hides immediately when inactive", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const item = panelItem();
    const attachment = item.attachments[0]!;
    const reader: ReaderSessionSnapshot = {
      lifecycle: "active",
      ready: true,
      status: "已就绪",
      pageIndex: 0,
      pageCount: 3,
      pageLabels: ["1", "2", "3"],
      scalePercent: 100,
      canNavigateBack: false,
      canNavigateForward: false,
      outline: [],
      pageHosts: [],
      characterSelectionAvailable: true,
      findCurrent: 2,
      findTotal: 5,
      resources: { cachedPageIds: [], canvasCount: 0, resourceApiAvailable: true },
    };
    const annotationState: AnnotationControllerSnapshot = {
      annotations: [],
      selected: undefined,
      saveState: "idle",
      error: undefined,
      readOnly: false,
      canUndo: false,
      canRedo: false,
      dirtyIds: [],
    };
    const executeReaderCommand = vi.fn(() => true);
    const runFind = vi.fn();
    const setSearchCaseSensitive = vi.fn();
    const setSearchEntireWord = vi.fn();
    const searchInputRef = createRef<HTMLInputElement>();
    const render = (active: boolean, searchOpen: boolean) => act(async () => {
      root.render(
        <ReaderWorkspaceView
          item={item}
          attachment={attachment}
          reader={reader}
          controller={{ viewController: {} } as unknown as ReaderSessionController}
          annotationController={{ select: vi.fn(), update: vi.fn(), flush: vi.fn(), setStatus: vi.fn(), retry: vi.fn(), getSnapshot: () => annotationState } as unknown as AnnotationController}
          annotationState={annotationState}
          annotations={[]}
          selectedReadingId={undefined}
          uiSession={{
            navigationSidebar: { open: false, view: "thumbnails", width: 190 },
            notesSidebar: { open: false, width: 300 },
            structuredOverlay: { open: false },
          }}
          active={active}
          documentVersion="v1"
          navigationRequestId={undefined}
          announcement=""
          pageInput="1"
          search="test"
          searchOpen={searchOpen}
          searchCaseSensitive={false}
          searchEntireWord={true}
          pageNote=""
          thumbnailRevisionByPage={new Map()}
          selectionSessions={[]}
          selectionDrafts={[]}
          startSelection={vi.fn()}
          completeSelection={vi.fn()}
          openSavedHighlight={vi.fn()}
          structuredOverlayEnabled={false}
          structuredOverlayPreparing={false}
          knowledgeGateway={{} as ResearchKnowledgeGateway}
          workspaceRef={createRef<HTMLDivElement>()}
          viewerContainerRef={createRef<HTMLDivElement>()}
          viewerElementRef={createRef<HTMLDivElement>()}
          pageInputRef={createRef<HTMLInputElement>()}
          searchInputRef={searchInputRef}
          onFocusTarget={vi.fn()}
          onStructuredOverlayPointerMove={vi.fn()}
          onStructuredOverlayPointerLeave={vi.fn()}
          onToggleStructuredOverlay={vi.fn()}
          setPageInput={vi.fn()}
          setSearch={vi.fn()}
          setSearchCaseSensitive={setSearchCaseSensitive}
          setSearchEntireWord={setSearchEntireWord}
          setPageNote={vi.fn()}
          executeReaderCommand={executeReaderCommand}
          commitPageInput={vi.fn()}
          runFind={runFind}
          startSidebarResize={vi.fn()}
          activateSelectionDraft={vi.fn()}
          discardSelection={vi.fn()}
          updateSelectionDraftState={vi.fn()}
          saveSelection={vi.fn(async () => undefined)}
          ensureAiAnchor={vi.fn(async () => "")}
          aiRunStarted={vi.fn()}
          captureConcept={vi.fn(async () => undefined)}
          captureReference={vi.fn(async () => undefined)}
        />,
      );
    });
    try {
      await render(true, true);
      const popover = document.querySelector("#reader-find-popover");
      expect(popover).not.toBeNull();
      const searchBar = popover?.querySelector(".editor-search-bar");
      expect(searchBar).not.toBeNull();
      expect(searchBar?.getAttribute("data-replace-mode")).toBe("hidden");
      expect(popover?.querySelector('input[type="checkbox"]')).toBeNull();

      const input = popover?.querySelector<HTMLInputElement>('input[aria-label="在文档中查找"]');
      expect(input).not.toBeNull();
      expect(input?.getAttribute("placeholder")).toBe("在文档中查找");
      expect(popover?.querySelector(".editor-search-status")?.textContent).toBe("2 / 5");
      expect(host.querySelector('button[aria-controls="reader-find-popover"]')?.getAttribute("aria-expanded")).toBe("true");

      await act(async () => {
        popover?.querySelector<HTMLButtonElement>('button[aria-label="上一项"]')?.click();
        popover?.querySelector<HTMLButtonElement>('button[aria-label="下一项"]')?.click();
        popover?.querySelector<HTMLButtonElement>('button[aria-label="区分大小写"]')?.click();
        popover?.querySelector<HTMLButtonElement>('button[aria-label="全词匹配"]')?.click();
      });
      expect(executeReaderCommand).toHaveBeenCalledWith("reader.find.previous");
      expect(executeReaderCommand).toHaveBeenCalledWith("reader.find.next");
      expect(setSearchCaseSensitive).toHaveBeenCalledWith(true);
      expect(setSearchEntireWord).toHaveBeenCalledWith(false);

      executeReaderCommand.mockClear();
      await act(async () => {
        input?.dispatchEvent(new KeyboardEvent("keydown", { key: "g", metaKey: true, bubbles: true }));
        input?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      });
      expect(runFind).toHaveBeenCalledWith(false);
      expect(executeReaderCommand).toHaveBeenCalledTimes(1);
      expect(executeReaderCommand).toHaveBeenCalledWith("reader.find.close");

      await render(false, true);
      expect(document.querySelector("#reader-find-popover")).toBeNull();
      expect(host.querySelector('button[aria-controls="reader-find-popover"]')?.getAttribute("aria-expanded")).toBe("false");
    } finally {
      await act(async () => root.unmount());
      host.remove();
      vi.unstubAllGlobals();
    }
  });
});
