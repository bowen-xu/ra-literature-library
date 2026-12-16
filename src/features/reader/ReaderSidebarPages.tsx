import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Bot, NotebookPen } from "lucide-react";
import { ControlHint } from "@research-assistant/workbench-sdk/overlay";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@research-assistant/workbench-sdk/ui";
import "./ReaderSidebarPages.css";

type ReaderSidebarPage = "reading" | "notes";

/** Keep both pages mounted so switching preserves editors and each page's scroll position. */
export function ReaderSidebarPages({ reading, notes }: { readonly reading?: ReactNode; readonly notes: ReactNode }): React.JSX.Element {
  const id = useId();
  const [activePage, setActivePage] = useState<ReaderSidebarPage>("reading");
  const readingTabRef = useRef<HTMLButtonElement>(null);
  const notesTabRef = useRef<HTMLButtonElement>(null);

  if (!reading) return <div className="reader-sidebar-page">{notes}</div>;

  const readingTabId = `${id}-tab-reading`;
  const notesTabId = `${id}-tab-notes`;
  const readingPanelId = `${id}-panel-reading`;
  const notesPanelId = `${id}-panel-notes`;

  const handleTabKeyDown = (current: ReaderSidebarPage) => (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const next: ReaderSidebarPage =
      event.key === "Home" ? "reading" : event.key === "End" ? "notes" : current === "reading" ? "notes" : "reading";
    setActivePage(next);
    (next === "reading" ? readingTabRef : notesTabRef).current?.focus();
  };

  return (
    <Tabs
      className="reader-sidebar-pages"
      onValueChange={(value) => {
        if (value === "reading" || value === "notes") setActivePage(value);
      }}
      value={activePage}
    >
      <div className="reader-sidebar-tabs-bar">
        <TabsList aria-label="阅读侧栏" className="reader-sidebar-tabs-list">
          <ControlHint content="辅助阅读">
            <TabsTrigger
              aria-controls={readingPanelId}
              aria-label="辅助阅读"
              aria-selected={activePage === "reading"}
              className="reader-sidebar-tab-trigger"
              id={readingTabId}
              onClick={() => setActivePage("reading")}
              onKeyDown={handleTabKeyDown("reading")}
              ref={readingTabRef}
              value="reading"
            >
              <Bot aria-hidden="true" size={15} />
            </TabsTrigger>
          </ControlHint>
          <ControlHint content="高亮与笔记">
            <TabsTrigger
              aria-controls={notesPanelId}
              aria-label="高亮与笔记"
              aria-selected={activePage === "notes"}
              className="reader-sidebar-tab-trigger"
              id={notesTabId}
              onClick={() => setActivePage("notes")}
              onKeyDown={handleTabKeyDown("notes")}
              ref={notesTabRef}
              value="notes"
            >
              <NotebookPen aria-hidden="true" size={15} />
            </TabsTrigger>
          </ControlHint>
        </TabsList>
      </div>
      <TabsContent
        aria-labelledby={readingTabId}
        className="reader-sidebar-page"
        forceMount
        hidden={activePage !== "reading"}
        id={readingPanelId}
        value="reading"
      >
        {reading}
      </TabsContent>
      <TabsContent
        aria-labelledby={notesTabId}
        className="reader-sidebar-page"
        forceMount
        hidden={activePage !== "notes"}
        id={notesPanelId}
        value="notes"
      >
        {notes}
      </TabsContent>
    </Tabs>
  );
}
