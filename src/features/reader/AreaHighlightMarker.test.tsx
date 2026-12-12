/** @vitest-environment happy-dom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { noteBlockId, type ReadingNoteBlock } from "@research-assistant/core/notes";
import { AreaHighlightMarker, computeMovedAreaRect } from "./AreaHighlightMarker";

function pointerEvent(type: string, init: { clientX: number; clientY: number; button?: number; pointerId?: number }): Event {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: init.clientX,
    clientY: init.clientY,
    button: init.button ?? 0,
  });
  Object.defineProperty(event, "pointerId", { value: init.pointerId ?? 1 });
  return event;
}

function areaNote(): ReadingNoteBlock {
  return {
    id: noteBlockId("area-note-1"),
    pageId: "page-1" as ReadingNoteBlock["pageId"],
    noteType: "highlight",
    body: "",
    color: "#e88484",
    status: "active",
    isFavorite: false,
    revision: 1,
    createdAt: "2026-12-13T00:00:00Z",
    updatedAt: "2026-12-13T00:00:00Z",
    source: {
      sourceId: "paper-1",
      attachmentId: "att-1",
      contentSha256: "sha-1",
      pageIndex: 0,
      pageLabel: "1",
      rects: [{ x: 0.2, y: 0.2, width: 0.3, height: 0.2 }],
      quoteExact: "区域框选（第 1 页）",
      anchorId: "anchor-1",
      state: "exact",
    },
  };
}

describe("AreaHighlightMarker", () => {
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

  it("clamps moved area rects inside [0, 1] page bounds", () => {
    const bounds = { width: 400, height: 500 };
    expect(computeMovedAreaRect({ x: 0.2, y: 0.2, width: 0.3, height: 0.2 }, 80, 100, bounds)).toEqual({
      x: 0.4,
      y: 0.4,
      width: 0.3,
      height: 0.2,
    });
    expect(computeMovedAreaRect({ x: 0.2, y: 0.2, width: 0.3, height: 0.2 }, -500, 900, bounds)).toEqual({
      x: 0,
      y: 0.8,
      width: 0.3,
      height: 0.2,
    });
    const edge = computeMovedAreaRect({ x: 0.3, y: 0.3, width: 0.3, height: 0.7 }, 999, 999, bounds);
    expect(edge.x + edge.width).toBeLessThanOrEqual(1);
    expect(edge.y + edge.height).toBeLessThanOrEqual(1);
  });

  it("selects and opens popover on click without triggering a move, and exposes selected styling state", async () => {
    const note = areaNote();
    const rect = note.source.rects[0]!;
    const onSelect = vi.fn(() => true);
    const onOpenPopover = vi.fn();
    const onOpenEditor = vi.fn();
    const onMove = vi.fn(async () => undefined);

    await act(async () => root.render(
      <AreaHighlightMarker
        note={note}
        rect={rect}
        selected={false}
        getPageBounds={() => new DOMRect(0, 0, 400, 500)}
        onSelect={onSelect}
        onOpenPopover={onOpenPopover}
        onOpenEditor={onOpenEditor}
        onMove={onMove}
      />,
    ));

    const button = container.querySelector<HTMLButtonElement>("button.saved-highlight.is-area-highlight")!;
    expect(button.hasAttribute("data-pdf-text-selection")).toBe(false);
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(button.style.getPropertyValue("--area-highlight-color")).toBe("#e88484");

    const mouseDown = new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 });
    const outerMouseDown = vi.fn();
    document.body.addEventListener("mousedown", outerMouseDown);
    await act(async () => { button.dispatchEvent(mouseDown); });
    document.body.removeEventListener("mousedown", outerMouseDown);
    expect(mouseDown.defaultPrevented).toBe(true);
    expect(outerMouseDown).not.toHaveBeenCalled();

    await act(async () => {
      button.dispatchEvent(pointerEvent("pointerdown", { clientX: 100, clientY: 120 }));
      window.dispatchEvent(pointerEvent("pointerup", { clientX: 101, clientY: 121 }));
      button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(onMove).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledOnce();
    expect(onOpenPopover).toHaveBeenCalledExactlyOnceWith(rect);

    await act(async () => root.render(
      <AreaHighlightMarker
        note={note}
        rect={rect}
        selected
        getPageBounds={() => new DOMRect(0, 0, 400, 500)}
        onSelect={onSelect}
        onOpenPopover={onOpenPopover}
        onOpenEditor={onOpenEditor}
        onMove={onMove}
      />,
    ));
    expect(button.getAttribute("aria-pressed")).toBe("true");
  });

  it("drags smoothly via translate3d, commits without snap-back on release, rolls back on failure, and cancels on Escape", async () => {
    const note = areaNote();
    const rect = note.source.rects[0]!;
    const onSelect = vi.fn(() => true);
    const onOpenPopover = vi.fn();
    const onDragStart = vi.fn();
    const onDragEnd = vi.fn();
    let resolveMove: (() => void) | undefined;
    const onMove = vi.fn(() => new Promise<void>((resolve) => { resolveMove = resolve; }));

    await act(async () => root.render(
      <AreaHighlightMarker
        note={note}
        rect={rect}
        selected
        getPageBounds={() => new DOMRect(0, 0, 400, 500)}
        onSelect={onSelect}
        onOpenPopover={onOpenPopover}
        onOpenEditor={vi.fn()}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onMove={onMove}
      />,
    ));

    const button = container.querySelector<HTMLButtonElement>("button.saved-highlight.is-area-highlight")!;
    await act(async () => {
      button.dispatchEvent(pointerEvent("pointerdown", { clientX: 100, clientY: 120 }));
      window.dispatchEvent(pointerEvent("pointermove", { clientX: 180, clientY: 220 }));
    });
    expect(onDragStart).toHaveBeenCalledOnce();
    expect(button.classList.contains("is-dragging")).toBe(true);
    expect(button.style.left).toBe("20%");
    expect(button.style.top).toBe("20%");
    expect(button.style.transform).toBe("translate3d(80px, 100px, 0)");

    await act(async () => {
      window.dispatchEvent(pointerEvent("pointerup", { clientX: 180, clientY: 220 }));
    });
    // Remains at the committed position even while async persistence is still pending (no snap-back)
    expect(onDragEnd).toHaveBeenCalledOnce();
    expect(button.classList.contains("is-dragging")).toBe(false);
    expect(button.style.transform).toBe("");
    expect(button.style.left).toBe("40%");
    expect(button.style.top).toBe("40%");
    expect(onMove).toHaveBeenCalledExactlyOnceWith({ x: 0.4, y: 0.4, width: 0.3, height: 0.2 });
    await act(async () => { resolveMove?.(); });

    // Failure rolls back to the original rect
    const failingMove = vi.fn(async () => { throw new Error("save failed"); });
    await act(async () => root.render(
      <AreaHighlightMarker
        note={note}
        rect={rect}
        selected
        getPageBounds={() => new DOMRect(0, 0, 400, 500)}
        onSelect={onSelect}
        onOpenPopover={onOpenPopover}
        onOpenEditor={vi.fn()}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onMove={failingMove}
      />,
    ));
    await act(async () => {
      button.dispatchEvent(pointerEvent("pointerdown", { clientX: 100, clientY: 120 }));
      window.dispatchEvent(pointerEvent("pointermove", { clientX: 180, clientY: 220 }));
      window.dispatchEvent(pointerEvent("pointerup", { clientX: 180, clientY: 220 }));
    });
    expect(button.style.left).toBe("20%");
    expect(button.style.top).toBe("20%");

    // Escape cancels an in-progress drag and notifies onDragEnd
    onMove.mockClear();
    onDragEnd.mockClear();
    await act(async () => {
      button.dispatchEvent(pointerEvent("pointerdown", { clientX: 100, clientY: 120 }));
      window.dispatchEvent(pointerEvent("pointermove", { clientX: 200, clientY: 220 }));
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      window.dispatchEvent(pointerEvent("pointerup", { clientX: 200, clientY: 220 }));
    });
    expect(onDragEnd).toHaveBeenCalledOnce();
    expect(button.style.transform).toBe("");
    expect(onMove).not.toHaveBeenCalled();
  });
});
