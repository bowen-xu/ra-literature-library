import { useAgentCanvasMessage } from "@research-assistant/workbench-sdk/agent-ui";
import { prepareSelectionExplanationInput } from "./selection/selectionExplanationMessage";
import { submitSelectionAnnotation } from "./selection/submitSelectionAnnotation";
import { getDoclingParserGateway } from "@research-assistant/workbench-sdk/docling";
import { WorkspaceHeader, type HeaderHint as WorkspaceHeaderHint } from "@research-assistant/common-components/header";
import { createPortal } from "react-dom";
import { useCallback, useMemo, useRef, useState } from "react";
import { Popover } from "@research-assistant/workbench-sdk/overlay";
import { Button, EditorSearchBar, Input, Separator, SidebarMenu, SidebarMenuButton, SidebarMenuItem, Tabs, TabsList, TabsTrigger } from "@research-assistant/workbench-sdk/ui";
import { usePopoverStore } from "@ariakit/react";
import type { ReactNode, CSSProperties, PointerEvent as ReactPointerEvent, RefObject } from "react";
import {
  Blocks,
  ChevronLeft,
  ChevronRight,
  FileText,
  List,
  ListTree,
  LoaderCircle,
  Maximize2,
  PanelRight,
  Redo2,
  Search,
  SquareDashed,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { AiRun } from "@research-assistant/core/ai";
import type { AttachmentSummary, LiteratureItem, SourceRect } from "../../domain/literature/literature";
import type { ReadingNoteBlock } from "@research-assistant/core/notes";
import type { ReaderCommand, ReaderTool, ReaderUiSessionState } from "../../domain/reader/index";

import type { ConceptCaptureValue } from "../knowledge/ConceptCapturePanel";
import { PdfSelectionActions, type PdfSelectionActionDraft } from "../knowledge/PdfSelectionActions";
import type { ReferenceCaptureValue } from "../synthesis/ReferenceCapturePanel";
import type { ResearchKnowledgeGateway } from "../../services/knowledgeGateway";
import { PdfThumbnailList } from "../../components/PdfThumbnailList";
import { PdfSelectionPopover } from "../../components/PdfSelectionPopover";
import { ControlHint } from "@research-assistant/workbench-sdk/overlay";
import { PdfView } from "@research-assistant/workbench-sdk/pdf";
import type { PdfSelection } from "@research-assistant/core/pdf-view";
import type { AnnotationController, AnnotationControllerSnapshot } from "./annotations/AnnotationController";
import type { ReaderCommandPayload } from "./commands/ReaderCommandDispatcher";
import type { ReaderSessionController, ReaderSessionSnapshot } from "./session/ReaderSessionController";
import type { PdfSelectionSession, SaveReadingSelectionOptions } from "./selection/useReaderSelectionSessions";
import { readingNoteSegments } from "./readerWorkspaceModel";
import { ReaderSidebarPages } from "./ReaderSidebarPages";
import { LiteratureNotes } from "./LiteratureNotes";
import { AnnotationSaveFeedback } from "./AnnotationSaveFeedback";
import { PositionNoteMarker } from "./PositionNoteMarker";
import { AreaHighlightMarker } from "./AreaHighlightMarker";
import { WordExplanationMarkers } from "./WordExplanationMarkers";
import { useWordExplanationRecords } from "./useWordExplanationRecords";
import { wordExplanationForSelection } from "@research-assistant/core/dictionary";
import { isPositionNote, positionNoteSelection } from "./positionNotes";
import { formatAreaSelectionLabel, isAreaSelectionQuote } from "./selection/areaSelection";
import type { AreaSelectionPreview } from "./selection/usePdfAreaSelection";
import { orderedReadingAnnotations } from "./readingAnnotationOrder";
import { useListFlipAnimation } from "./useListFlipAnimation";
import "./ReaderWorkspaceView.css";

const HeaderHint: WorkspaceHeaderHint = ({ content, children }) => (
  <ControlHint content={content}>{children}</ControlHint>
);

interface ReaderWorkspaceViewProps {
  readonly readingPanel?: ReactNode;
  readonly item: LiteratureItem;
  readonly attachment: AttachmentSummary;
  readonly reader: ReaderSessionSnapshot;
  readonly controller: ReaderSessionController;
  readonly annotationController: AnnotationController;
  readonly annotationState: AnnotationControllerSnapshot;
  readonly annotations: readonly ReadingNoteBlock[];
  readonly selectedReadingId: string | undefined;
  readonly uiSession: ReaderUiSessionState;
  readonly active: boolean;
  readonly documentVersion: string;
  readonly navigationRequestId: number | undefined;
  readonly announcement: string;
  readonly pageInput: string;
  readonly search: string;
  readonly searchOpen: boolean;
  readonly searchCaseSensitive: boolean;
  readonly searchEntireWord: boolean;
  readonly pageNote: string;
  readonly thumbnailRevisionByPage: ReadonlyMap<number, string>;
  readonly selectionSessions: readonly PdfSelectionSession[];
  readonly selectionDrafts: readonly PdfSelectionSession[];
  readonly startSelection: () => void;
  readonly completeSelection: (selection: PdfSelection) => void;
  readonly openSavedHighlight: (note: ReadingNoteBlock, pageIndex: number, rect: SourceRect) => void;
  readonly tool?: ReaderTool;
  readonly onToggleAreaTool?: () => void;
  readonly areaSelectionPreview?: AreaSelectionPreview | undefined;
  readonly onCaptureAreaScreenshot?: (pageIndex: number, rect: SourceRect) => Promise<void>;
  readonly structuredOverlayEnabled: boolean;
  readonly structuredOverlayPreparing: boolean;
  readonly knowledgeGateway: ResearchKnowledgeGateway;
  readonly workspaceRef: RefObject<HTMLDivElement | null>;
  readonly viewerContainerRef: RefObject<HTMLDivElement | null>;
  readonly viewerElementRef: RefObject<HTMLDivElement | null>;
  readonly pageInputRef: RefObject<HTMLInputElement | null>;
  readonly searchInputRef: RefObject<HTMLInputElement | null>;
  readonly onFocusTarget: (target: EventTarget) => void;
  readonly onStructuredOverlayPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  readonly onStructuredOverlayPointerLeave: () => void;
  readonly onToggleStructuredOverlay: () => void;
  readonly setPageInput: (value: string) => void;
  readonly setSearch: (value: string) => void;
  readonly setSearchCaseSensitive: (value: boolean) => void;
  readonly setSearchEntireWord: (value: boolean) => void;
  readonly setPageNote: (value: string) => void;
  readonly executeReaderCommand: (command: ReaderCommand, payload?: ReaderCommandPayload, target?: EventTarget | null) => boolean;
  readonly commitPageInput: () => void;
  readonly runFind: (findPrevious?: boolean, type?: "find" | "again") => void;
  readonly startSidebarResize: (side: "navigation" | "notes", event: ReactPointerEvent<HTMLDivElement>) => void;
  readonly activateSelectionDraft: (sessionId: string) => void;
  readonly discardSelection: (sessionId: string) => void;
  readonly updateSelectionDraftState: (sessionId: string, draft: PdfSelectionActionDraft, dirty: boolean) => void;
  readonly saveSelection: (session: PdfSelectionSession, body: string, options?: SaveReadingSelectionOptions) => Promise<void>;
  readonly ensureAiAnchor: (session: PdfSelectionSession) => Promise<string>;
  readonly aiRunStarted: (sessionId: string, run: AiRun) => void;
  readonly captureConcept: (session: PdfSelectionSession, value: ConceptCaptureValue) => Promise<void>;
  readonly captureReference: (session: PdfSelectionSession, value: ReferenceCaptureValue) => Promise<void>;
}

export function ReaderWorkspaceView({
  readingPanel,
  item,
  attachment,
  reader,
  controller,
  annotationController,
  annotationState,
  annotations,
  selectedReadingId,
  uiSession,
  active,
  documentVersion,
  navigationRequestId,
  announcement,
  pageInput,
  search,
  searchOpen,
  searchCaseSensitive,
  searchEntireWord,
  thumbnailRevisionByPage,
  selectionSessions,
  selectionDrafts,
  startSelection,
  completeSelection,
  openSavedHighlight,
  tool = "select",
  onToggleAreaTool,
  areaSelectionPreview,
  onCaptureAreaScreenshot,
  structuredOverlayEnabled,
  structuredOverlayPreparing,
  knowledgeGateway,
  workspaceRef,
  viewerContainerRef,
  viewerElementRef,
  pageInputRef,
  searchInputRef,
  onFocusTarget,
  onStructuredOverlayPointerMove,
  onStructuredOverlayPointerLeave,
  onToggleStructuredOverlay,
  setPageInput,
  setSearch,
  setSearchCaseSensitive,
  setSearchEntireWord,
  executeReaderCommand,
  commitPageInput,
  runFind,
  startSidebarResize,
  activateSelectionDraft,
  discardSelection,
  updateSelectionDraftState,
  saveSelection,
  ensureAiAnchor,
  aiRunStarted,
  captureConcept,
  captureReference,
}: ReaderWorkspaceViewProps): React.JSX.Element {
  const searchTrigger = useRef<HTMLButtonElement>(null);
  const [draggingAnnotationId, setDraggingAnnotationId] = useState<string>();
  const searchVisible = active && searchOpen;
  const searchPopover = usePopoverStore({open: searchVisible, placement: "bottom-end"});
  const sendChatMessage = useAgentCanvasMessage();
  async function annotateSelection(session: PdfSelectionSession, comment: string, intent?: "send" | "silent") {
    await submitSelectionAnnotation({paperId:item.id, attachmentId:attachment.id, title:attachment.displayName, pending:session.pending,
      controller, comment, ...(intent ? {intent} : {}), submit:sendChatMessage, discard:()=>discardSelection(session.id)});
  }
  const words = useWordExplanationRecords(attachment.id, attachment.contentSha256);
  const pageNumber = reader.pageIndex + 1;
  const pageCount = reader.pageCount;
  const pageHosts = reader.pageHosts;
  const sidebarOpen = uiSession.navigationSidebar.open;
  const notesOpen = uiSession.notesSidebar.open;
  const sidebarView = uiSession.navigationSidebar.view;
  const orderedAnnotations = useMemo(() => orderedReadingAnnotations(annotations), [annotations]);
  const registerAnnotationItem = useListFlipAnimation(useMemo(() => orderedAnnotations.map((annotation) => annotation.id), [orderedAnnotations]));
  const executeReaderCommandRef = useRef(executeReaderCommand);
  executeReaderCommandRef.current = executeReaderCommand;
  const handleSelectThumbnailPage = useCallback((pageIndex: number) => {
    executeReaderCommandRef.current("reader.navigate", { pageIndex });
  }, []);
  const revisionForThumbnailPage = useCallback((pageIndex: number) => (
    thumbnailRevisionByPage.get(pageIndex) ?? ""
  ), [thumbnailRevisionByPage]);
  const hasSearchQuery = search.trim().length > 0;
  const searchStatusText = !hasSearchQuery ? "" : reader.findTotal > 0 ? `${reader.findCurrent} / ${reader.findTotal}` : "无结果";
  const searchStatusEmpty = hasSearchQuery && reader.findTotal === 0;
  return (
    <div
      aria-label={`${item.title} PDF 阅读器`}
      className="reader-workspace"
      data-cached-pdf-pages={reader.resources.cachedPageIds.length}
      data-pdf-canvases={reader.resources.canvasCount}
      data-reader-lifecycle={reader.lifecycle}
      data-reader-navigation-request={navigationRequestId ?? "initial"}
      data-reader-resource-api={reader.resources.resourceApiAvailable ? "available" : "unavailable"}
      data-reader-save-state={annotationState.saveState}
      data-reader-status={reader.status}
      data-reader-tool={tool}
      onFocusCapture={(event) => onFocusTarget(event.target)}
      ref={workspaceRef}
      role="region"
      style={{
        "--reader-navigation-width": `${uiSession.navigationSidebar.width}px`,
        "--reader-notes-width": `${uiSession.notesSidebar.width}px`,
      } as CSSProperties}
    >
      <div aria-atomic="true" aria-live="polite" className="reader-screen-reader-announcement">{announcement}</div>
      <div className="reader-header-host" data-reader-focus-group="toolbar">
        <WorkspaceHeader
          actionsLabel="PDF 阅读器操作"
          center={
            <div aria-label="页码导航" className="reader-page-controls" role="group">
              <ControlHint content="上一页">
                <Button
                  aria-label="上一页"
                  className="reader-header-btn"
                  disabled={pageNumber <= 1}
                  onClick={() => executeReaderCommand("reader.page.previous")}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <ChevronLeft aria-hidden="true" />
                </Button>
              </ControlHint>
              <Input
                aria-label="页码"
                className="reader-page-input"
                inputMode="numeric"
                onBlur={commitPageInput}
                onChange={(event) => setPageInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.nativeEvent.isComposing) commitPageInput();
                }}
                ref={pageInputRef}
                value={pageInput}
              />
              <span className="reader-page-count">/ {pageCount || "…"}</span>
              <ControlHint content="下一页">
                <Button
                  aria-label="下一页"
                  className="reader-header-btn"
                  disabled={!pageCount || pageNumber >= pageCount}
                  onClick={() => executeReaderCommand("reader.page.next")}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <ChevronRight aria-hidden="true" />
                </Button>
              </ControlHint>
            </div>
          }
          className="reader-header"
          extraActions={
            <>
              <ControlHint content={structuredOverlayPreparing ? "正在解析 PDF…" : structuredOverlayEnabled ? "隐藏结构化块" : "显示结构化块"}>
                <Button
                  aria-busy={structuredOverlayPreparing}
                  aria-label={structuredOverlayPreparing ? "正在解析 PDF 结构化块" : structuredOverlayEnabled ? "隐藏 Docling 结构化块" : "显示 Docling 结构化块"}
                  aria-pressed={structuredOverlayEnabled}
                  className={structuredOverlayEnabled ? "reader-header-btn reader-structured-toggle active" : "reader-header-btn reader-structured-toggle"}
                  disabled={structuredOverlayPreparing}
                  onClick={onToggleStructuredOverlay}
                  size="icon-sm"
                  type="button"
                  variant={structuredOverlayEnabled ? "secondary" : "ghost"}
                >
                  {structuredOverlayPreparing ? <LoaderCircle aria-hidden="true" className="spinning" /> : <Blocks aria-hidden="true" />}
                </Button>
              </ControlHint>
              <div className="reader-find-control">
                <ControlHint content="查找（⌘F）">
                  <Button
                    aria-controls="reader-find-popover"
                    aria-expanded={searchVisible}
                    aria-label="在文档中查找"
                    className={searchVisible ? "reader-header-btn active" : "reader-header-btn"}
                    onClick={() => executeReaderCommand(searchOpen ? "reader.find.close" : "reader.find.open")}
                    ref={searchTrigger}
                    size="icon-sm"
                    type="button"
                    variant={searchVisible ? "secondary" : "ghost"}
                  >
                    <Search aria-hidden="true" />
                  </Button>
                </ControlHint>
                {searchVisible && <Popover store={searchPopover} fixed modal={false} hideOnInteractOutside={false} hideOnEscape={false} autoFocusOnHide={false}
                  initialFocus={searchInputRef} getAnchorRect={() => searchTrigger.current?.getBoundingClientRect() ?? null} gutter={8}
                  onKeyDown={event => {
                    if (event.nativeEvent.isComposing || !(event.metaKey || event.ctrlKey)) return;
                    const key = event.key.toLowerCase();
                    if (key !== "g" && key !== "f") return;
                    event.preventDefault(); event.stopPropagation();
                    if (key === "f") searchInputRef.current?.focus(); else runFind(event.shiftKey);
                  }} data-reader-focus-group="popup" aria-label="文档查找" className="reader-search-popover" id="reader-find-popover" role="search">
                  <EditorSearchBar
                    replaceMode="hidden"
                    query={search}
                    onQueryChange={setSearch}
                    searchInputRef={searchInputRef}
                    searchPlaceholder="在文档中查找"
                    searchInputAriaLabel="在文档中查找"
                    caseSensitive={{ active: searchCaseSensitive, onToggle: () => setSearchCaseSensitive(!searchCaseSensitive) }}
                    wholeWord={{ active: searchEntireWord, onToggle: () => setSearchEntireWord(!searchEntireWord) }}
                    statusText={searchStatusText}
                    statusEmpty={searchStatusEmpty}
                    canNavigate={hasSearchQuery}
                    onFindPrevious={() => executeReaderCommand("reader.find.previous")}
                    onFindNext={() => executeReaderCommand("reader.find.next")}
                    onClose={() => executeReaderCommand("reader.find.close")}
                  />
                </Popover>}
              </div>
            </>
          }
          hint={HeaderHint}
          leading={
            <>
              <ControlHint content="切换导航侧栏">
                <Button
                  aria-label={sidebarOpen ? "隐藏导航侧栏" : "显示导航侧栏"}
                  aria-pressed={sidebarOpen}
                  className={sidebarOpen ? "reader-header-btn active" : "reader-header-btn"}
                  onClick={() => executeReaderCommand("reader.sidebar.toggleNavigation")}
                  size="icon-sm"
                  type="button"
                  variant={sidebarOpen ? "secondary" : "ghost"}
                >
                  <ListTree aria-hidden="true" />
                </Button>
              </ControlHint>
              <Separator className="reader-toolbar-divider" orientation="vertical" />
              <ControlHint content="返回上一阅读位置" shortcut="Cmd/Ctrl+[">
                <Button
                  aria-label="返回上一阅读位置"
                  className="reader-header-btn"
                  disabled={!reader.canNavigateBack}
                  onClick={() => executeReaderCommand("reader.history.back")}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <ChevronLeft aria-hidden="true" />
                </Button>
              </ControlHint>
              <ControlHint content="前进到下一阅读位置" shortcut="Cmd/Ctrl+]">
                <Button
                  aria-label="前进到下一阅读位置"
                  className="reader-header-btn"
                  disabled={!reader.canNavigateForward}
                  onClick={() => executeReaderCommand("reader.history.forward")}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <ChevronRight aria-hidden="true" />
                </Button>
              </ControlHint>
              <Separator className="reader-toolbar-divider" orientation="vertical" />
              <ControlHint content="撤销批注更改" shortcut="Cmd/Ctrl+Z">
                <Button
                  aria-label="撤销批注更改"
                  className="reader-header-btn"
                  disabled={annotationState.readOnly || !annotationState.canUndo}
                  onClick={() => executeReaderCommand("annotation.undo")}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <Undo2 aria-hidden="true" />
                </Button>
              </ControlHint>
              <ControlHint content="重做批注更改" shortcut="Cmd/Ctrl+Shift+Z">
                <Button
                  aria-label="重做批注更改"
                  className="reader-header-btn"
                  disabled={annotationState.readOnly || !annotationState.canRedo}
                  onClick={() => executeReaderCommand("annotation.redo")}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <Redo2 aria-hidden="true" />
                </Button>
              </ControlHint>
              <Separator className="reader-toolbar-divider" orientation="vertical" />
              <ControlHint content="缩小 PDF" shortcut="Cmd/Ctrl+Shift+−">
                <Button
                  aria-label="缩小"
                  className="reader-header-btn"
                  onClick={() => executeReaderCommand("reader.zoom.out")}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <ZoomOut aria-hidden="true" />
                </Button>
              </ControlHint>
              <ControlHint content="放大 PDF" shortcut="Cmd/Ctrl+Shift++">
                <Button
                  aria-label="放大"
                  className="reader-header-btn"
                  onClick={() => executeReaderCommand("reader.zoom.in")}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <ZoomIn aria-hidden="true" />
                </Button>
              </ControlHint>
              <ControlHint content="PDF 适合宽度" shortcut="Cmd/Ctrl+Shift+0">
                <Button
                  aria-label="适合宽度"
                  className="reader-header-btn"
                  onClick={() => executeReaderCommand("reader.zoom.fitWidth")}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <Maximize2 aria-hidden="true" />
                </Button>
              </ControlHint>
              <span className="reader-zoom-label">{reader.scalePercent}%</span>
              {onToggleAreaTool !== undefined && (
                <>
                  <Separator className="reader-toolbar-divider" orientation="vertical" />
                  <ControlHint content="框选区域" shortcut="Esc 退出">
                    <Button
                      aria-label="框选区域"
                      aria-pressed={tool === "area"}
                      className={tool === "area" ? "reader-header-btn active" : "reader-header-btn"}
                      onClick={onToggleAreaTool}
                      size="icon-sm"
                      type="button"
                      variant={tool === "area" ? "secondary" : "ghost"}
                    >
                      <SquareDashed aria-hidden="true" />
                    </Button>
                  </ControlHint>
                </>
              )}
            </>
          }
          leadingActions={
            <ControlHint content={reader.status}>
              <span aria-live="polite" className="reader-status">{reader.status}</span>
            </ControlHint>
          }
          trailingActions={
            <>
              <Separator className="reader-toolbar-divider" orientation="vertical" />
              <ControlHint content="切换笔记侧栏">
                <Button
                  aria-label={notesOpen ? "隐藏笔记侧栏" : "显示笔记侧栏"}
                  aria-pressed={notesOpen}
                  className={notesOpen ? "reader-header-btn active" : "reader-header-btn"}
                  onClick={() => executeReaderCommand("reader.sidebar.toggleNotes")}
                  size="icon-sm"
                  type="button"
                  variant={notesOpen ? "secondary" : "ghost"}
                >
                  <PanelRight aria-hidden="true" />
                </Button>
              </ControlHint>
            </>
          }
        />
      </div>
      <div className={`reader-body${sidebarOpen ? " with-navigation" : ""}${notesOpen ? " with-notes" : ""}`}>
        {sidebarOpen && <aside className="reader-navigation" data-reader-focus-group="navigation-sidebar">
          <div aria-label="调整导航侧栏宽度" aria-orientation="vertical" className="reader-sidebar-resizer end" onPointerDown={(event) => startSidebarResize("navigation", event)} role="separator" tabIndex={0} />
          <div className="reader-nav-header">
            <Tabs
              className="reader-nav-tabs-root"
              onValueChange={(value) => {
                if (value === "thumbnails") executeReaderCommand("reader.sidebar.showThumbnails");
                else if (value === "outline" && reader.outline.length > 0) executeReaderCommand("reader.sidebar.showOutline");
              }}
              value={sidebarView}
            >
              <TabsList aria-label="文档导航" className="reader-nav-tabs">
                <ControlHint content="缩略图">
                  <TabsTrigger
                    aria-label="缩略图"
                    className="reader-nav-tab"
                    onClick={() => executeReaderCommand("reader.sidebar.showThumbnails")}
                    value="thumbnails"
                  >
                    <FileText aria-hidden="true" size={14} />
                    <span>缩略图</span>
                  </TabsTrigger>
                </ControlHint>
                <ControlHint content="目录">
                  <TabsTrigger
                    aria-label="目录"
                    className="reader-nav-tab"
                    disabled={reader.outline.length === 0}
                    onClick={() => executeReaderCommand("reader.sidebar.showOutline")}
                    value="outline"
                  >
                    <List aria-hidden="true" size={14} />
                    <span>目录</span>
                  </TabsTrigger>
                </ControlHint>
              </TabsList>
            </Tabs>
          </div>
          {sidebarView === "outline" && <nav aria-label="PDF 目录"><SidebarMenu>{reader.outline.map((entry, index) => <SidebarMenuItem key={`${entry.pageNumber}-${index}`}><SidebarMenuButton aria-current={entry.pageNumber === pageNumber ? "page" : undefined} isActive={entry.pageNumber === pageNumber} onClick={() => executeReaderCommand("reader.navigate", { pageIndex: entry.pageNumber - 1 })} size="sm" type="button"><span>{entry.title}</span></SidebarMenuButton></SidebarMenuItem>)}</SidebarMenu></nav>}
          {sidebarView === "thumbnails" && reader.pageCount > 0 && <PdfThumbnailList currentPageNumber={pageNumber} onSelectPage={handleSelectThumbnailPage} renderingEnabled={active} revisionForPage={revisionForThumbnailPage} source={controller} />}
        </aside>}
        <main className="pdf-stage" onPointerDownCapture={(event) => {
          if (event.button !== 0 || (event.target instanceof Element && event.target.closest(".saved-highlight, .saved-position-note, .word-explanation-marker"))) return;
          if (selectedReadingId !== undefined) annotationController.select(undefined);
        }}>
          <PdfView controller={controller.viewController} containerRef={viewerContainerRef} viewerRef={viewerElementRef}
            ready={reader.ready} active={active} characterSelectionAvailable={reader.characterSelectionAvailable}
            pageHosts={reader.pageHosts} documentVersion={documentVersion}
            onSelectionStart={() => { annotationController.select(undefined); startSelection(); }} onSelectionComplete={completeSelection}
            onPageContextMenu={(pageIndex, rect) => { annotationController.select(undefined); completeSelection(positionNoteSelection(pageIndex, rect)); }}
            onPointerLeave={onStructuredOverlayPointerLeave} onPointerMove={onStructuredOverlayPointerMove} />
        </main>
        <aside hidden={!notesOpen} className="reader-notes" data-reader-focus-group="notes-sidebar">
          <div aria-label="调整笔记侧栏宽度" aria-orientation="vertical" className="reader-sidebar-resizer start" onPointerDown={(event) => startSidebarResize("notes", event)} role="separator" tabIndex={0} />
          <ReaderSidebarPages reading={readingPanel} notes={<>
          <LiteratureNotes key={item.id} item={item} active={active}
            heading={<strong>高亮与笔记<span>{annotations.length}</span></strong>}
            feedback={<AnnotationSaveFeedback state={annotationState.saveState} error={annotationState.error} onRetry={() => void annotationController.retry()} />} />
          <div className="annotation-list">
            {orderedAnnotations.map((annotation) => <button aria-pressed={annotation.id === selectedReadingId}
              className={annotation.id === selectedReadingId ? "selected" : ""} key={annotation.id}
              ref={registerAnnotationItem(annotation.id)}
              style={{ "--annotation-color": annotation.color } as CSSProperties}
              onClick={() => executeReaderCommand("annotation.select", { id: annotation.id, origin: "sidebar", navigate: true })}
              onDoubleClick={() => executeReaderCommand("annotation.select", { id: annotation.id, origin: "sidebar", openEditor: true })}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  executeReaderCommand("annotation.select", { id: annotation.id, origin: "sidebar", navigate: true, openEditor: true });
                }
              }} type="button"><span>第 {annotation.source.pageLabel ?? annotation.source.pageIndex + 1} 页</span><q>{annotation.source.quoteExact || (isPositionNote(annotation) ? "位置笔记" : "页面笔记")}</q>{annotation.body.length > 0 && <small>{annotation.body}</small>}</button>)}
          </div>

          </>} />
        </aside>
      </div>
      {pageHosts.map((host) => createPortal(<>
        {areaSelectionPreview?.pageIndex === host.pageIndex && areaSelectionPreview.rect.width > 0 && areaSelectionPreview.rect.height > 0 && (
          <span
            aria-hidden="true"
            className="pdf-area-selection-preview"
            style={{
              left: `${areaSelectionPreview.rect.x * 100}%`,
              top: `${areaSelectionPreview.rect.y * 100}%`,
              width: `${areaSelectionPreview.rect.width * 100}%`,
              height: `${areaSelectionPreview.rect.height * 100}%`,
            }}
          />
        )}
        {selectionSessions.filter((session) => !session.active).flatMap((session) => session.pending.segments
          .filter((segment) => segment.pageIndex === host.pageIndex).flatMap((segment) => segment.rects.map((rect, index) =>
            <span aria-hidden="true" className="draft-selection-highlight" key={`${session.id}-${index}`}
              style={{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.width * 100}%`, height: `${rect.height * 100}%` }} />)))}
        {annotations.filter(annotation => !isPositionNote(annotation)).flatMap((annotation) => {
          const isAreaHighlight = isAreaSelectionQuote(annotation.source.quoteExact);
          return readingNoteSegments(annotation.source)
            .filter((segment) => segment.pageIndex === host.pageIndex).flatMap((segment) => segment.rects.map((rect, index) => (
              isAreaHighlight ? (
                <AreaHighlightMarker
                  key={`${annotation.id}-${index}`}
                  note={annotation}
                  rect={rect}
                  selected={annotation.id === selectedReadingId}
                  getPageBounds={() => controller.clientRectForPageRect(host.pageIndex, { x: 0, y: 0, width: 1, height: 1 })}
                  onSelect={() => executeReaderCommand("annotation.select", { id: annotation.id, origin: "page" })}
                  onOpenPopover={(currentRect) => openSavedHighlight(annotation, host.pageIndex, currentRect)}
                  onOpenEditor={() => executeReaderCommand("annotation.select", { id: annotation.id, origin: "page", openEditor: true })}
                  onDragStart={() => setDraggingAnnotationId(annotation.id)}
                  onDragEnd={() => setDraggingAnnotationId((current) => current === annotation.id ? undefined : current)}
                  onMove={async (nextRect) => {
                    if (!annotationController.update(annotation.id, { position: nextRect })) throw new Error("当前区域框选无法移动");
                    const optimistic = annotationController.getSnapshot().annotations.find((item) => item.id === annotation.id);
                    const shouldRepositionPopover = annotation.id === selectedReadingId
                      || selectionSessions.some((session) => session.active && session.annotationId === annotation.id);
                    if (optimistic !== undefined && shouldRepositionPopover) {
                      openSavedHighlight(optimistic, host.pageIndex, nextRect);
                    }
                    await annotationController.flush(annotation.id);
                    if (annotationController.getSnapshot().saveState === "conflict") {
                      await annotationController.retry();
                    }
                    const state = annotationController.getSnapshot();
                    if (state.saveState === "failed" || state.saveState === "conflict") throw new Error(state.error ?? "区域框选位置未保存，请重试");
                  }}
                />
              ) : (
                <button aria-label={annotation.body || annotation.source.quoteExact} aria-pressed={annotation.id === selectedReadingId}
                  className="saved-highlight"
                  data-pdf-text-selection="true"
                  key={`${annotation.id}-${index}`}
                  onClick={(event) => {
                    if (event.metaKey && event.button === 0) {
                      executeReaderCommand("annotation.select", { id: annotation.id, origin: "page", openEditor: true });
                      return;
                    }
                    if (event.detail >= 2 || event.defaultPrevented) return;
                    if (executeReaderCommand("annotation.select", { id: annotation.id, origin: "page" })) openSavedHighlight(annotation, host.pageIndex, rect);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      executeReaderCommand("annotation.select", { id: annotation.id, origin: "page", openEditor: true });
                    }
                  }}
                  style={{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.width * 100}%`, height: `${rect.height * 100}%`, background: annotation.color }} type="button" />
              )
            )));
        })}
      </>, host.element))}
      {pageHosts.map(host => createPortal(<>
        {annotations.filter(annotation => isPositionNote(annotation) && annotation.source.pageIndex === host.pageIndex
          && annotation.source.state === "exact" && annotation.source.contentSha256 === attachment.contentSha256).map(annotation => {
          return <PositionNoteMarker key={annotation.id} note={annotation} selected={annotation.id === selectedReadingId}
            getPageBounds={() => controller.clientRectForPageRect(host.pageIndex, { x: 0, y: 0, width: 1, height: 1 })}
            onSelect={() => executeReaderCommand("annotation.select", { id: annotation.id, origin: "page" })}
            onOpen={() => executeReaderCommand("annotation.select", { id: annotation.id, origin: "page", openEditor: true })}
            onContextMenu={() => { const rect = annotation.source.rects[0]; if (rect) openSavedHighlight(annotation, host.pageIndex, rect); }}
            onMove={async position => {
              if (!annotationController.update(annotation.id, { position })) throw new Error("当前位置笔记无法移动");
              await annotationController.flush(annotation.id);
              if (annotationController.getSnapshot().saveState === "conflict") {
                await annotationController.retry();
              }
              const state = annotationController.getSnapshot();
              if (state.saveState === "failed" || state.saveState === "conflict") throw new Error(state.error ?? "便签位置未保存，请重试");
            }} />;
        })}
      </>, host.interactionElement ?? host.element))}
      {selectionDrafts.length > 0 && <div aria-label="选区草稿" className="selection-draft-tray"><strong>{selectionDrafts.length} 个未完成草稿</strong>{selectionDrafts.map((session) => {
        const draftLabel = session.pending.kind === "area"
          ? formatAreaSelectionLabel(session.pending.pageLabel)
          : session.pending.text;
        return <div key={session.id}><ControlHint content={draftLabel}><button onClick={() => activateSelectionDraft(session.id)} type="button">第 {session.pending.pageLabel}{session.pending.segments.length > 1 ? `–${session.pending.segments.at(-1)?.pageLabel}` : ""} 页 · {draftLabel.slice(0, 24)}</button></ControlHint><button aria-label="丢弃选区草稿" onClick={() => discardSelection(session.id)} type="button"><X /></button></div>;
      })}</div>}
      <WordExplanationMarkers key={`${attachment.id}:${attachment.contentSha256}`} records={words.records} reader={reader} controller={controller}
        onDelete={words.remove}
        boundaryRef={viewerContainerRef} workspaceRef={workspaceRef} active={active}
        onWriteNote={pending => saveSelection({ id: `word-note-${crypto.randomUUID()}`, active: true, dirty: false, pending }, "", { openEditor: false })} />
      {selectionSessions.map((session) => {
        const isArea = session.pending.kind === "area";
        const isPosition = !isArea && session.pending.text === "";
        const selectionKind = isArea ? "area" : isPosition ? "position" : "text";
        const isCompactActions = (session.actionDraft?.mode ?? "actions") === "actions";
        const popoverSizing = isPosition && isCompactActions
          ? { centerOnAnchor: true, anchorControlCenter: session.annotationId === undefined ? 25 : 19 }
          : {};
        const popoverActive = session.active && !(session.annotationId !== undefined && session.annotationId === draggingAnnotationId);
        return <PdfSelectionPopover active={popoverActive} annotation={session.actionDraft?.mode === "annotation"} {...popoverSizing} compact={isCompactActions} anchorElement={pageHosts.find((host) => host.pageIndex === session.pending.popupPageIndex)?.element} boundaryRef={viewerContainerRef} getAnchorClientRect={() => controller.clientRectForPageRect(session.pending.popupPageIndex, session.pending.popupRect)} key={session.id} onRestoreFocus={() => controller.focus()} workspaceRef={workspaceRef}>
          <div onMouseUp={(event) => event.stopPropagation()}>
            {session.active && (session.actionDraft?.mode ?? "actions") !== "actions" && session.actionDraft?.mode !== "annotation" && <ControlHint content="关闭选区操作" shortcut="Esc"><button aria-label="关闭选区操作" className="reader-selection-close" onClick={() => executeReaderCommand("reader.popup.cancel")} type="button"><X /></button></ControlHint>}
            <PdfSelectionActions active={session.active} {...(() => { const existing = wordExplanationForSelection(words.records, session.pending.segments); return existing ? { existingWordExplanation: existing.explanation } : {}; })()}
              onDeleteWordExplanation={async () => { const existing = wordExplanationForSelection(words.records, session.pending.segments); if (existing) await words.remove(existing); }}
              onWordExplanation={result => words.save(session.pending, result)} onDeleteNote={async () => {
              if (!session.annotationId || !annotationController.setStatus(session.annotationId, "trashed")) throw new Error("当前便签无法删除");
              await annotationController.flush(session.annotationId);
              const state = annotationController.getSnapshot();
              if (state.saveState === "failed" || state.saveState === "conflict") throw new Error(state.error ?? "便签删除失败，请重试");
              discardSelection(session.id);
            }} positionOnly={isPosition} selectionKind={selectionKind} {...(isArea && onCaptureAreaScreenshot !== undefined ? { onCaptureScreenshot: () => onCaptureAreaScreenshot(session.pending.popupPageIndex, session.pending.popupRect) } : {})} {...(session.actionDraft === undefined ? {} : { initialDraft: session.actionDraft })} editingNote={session.annotationId !== undefined} {...(session.highlightColor === undefined ? {} : { highlightColor: session.highlightColor })} onClose={() => executeReaderCommand("reader.popup.cancel")} knowledgeGateway={knowledgeGateway} onCaptureConcept={(value) => captureConcept(session, value)} onCaptureReference={(value) => captureReference(session, value)} onExplain={async () => { const input = await prepareSelectionExplanationInput(item, attachment, session.pending, getDoclingParserGateway(), controller); await sendChatMessage(input.text, [{kind:"paper",resourceId:item.id,attachmentId:attachment.id}], {mode:"draft", evidence:input.evidence}); discardSelection(session.id); }} onAnnotate={(comment, intent) => annotateSelection(session, comment, intent)} onEnsureAiAnchor={() => ensureAiAnchor(session)} onAiRunStarted={(run) => aiRunStarted(session.id, run)} onWriteNote={(color) => saveSelection(session, session.actionDraft?.note ?? "", { openEditor: !isPosition, ...(color === undefined ? {} : { color }) })} onHighlight={(color) => saveSelection(session, "", { color })} onDraftChange={(draft, dirty) => updateSelectionDraftState(session.id, draft, dirty)} paperId={item.id} pending={session.pending} />
          </div>
        </PdfSelectionPopover>;
      })}
    </div>
  );
}
