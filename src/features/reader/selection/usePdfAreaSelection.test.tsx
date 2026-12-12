/** @vitest-environment happy-dom */

import { act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PdfPageHost } from "@research-assistant/workbench-sdk/pdf";
import type { SourceRect } from "../../../domain/literature/literature";
import { usePdfAreaSelection } from "./usePdfAreaSelection";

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

describe("usePdfAreaSelection", () => {
  let hostContainer: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean })
      .IS_REACT_ACT_ENVIRONMENT = true;
    hostContainer = document.createElement("div");
    document.body.append(hostContainer);
    root = createRoot(hostContainer);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    hostContainer.remove();
  });

  function Harness({
    enabled,
    onStart,
    onComplete,
    pageElRef,
  }: {
    readonly enabled: boolean;
    readonly onStart: () => void;
    readonly onComplete: (pageIndex: number, rect: SourceRect) => void;
    readonly pageElRef: { current: HTMLDivElement | null };
  }): React.JSX.Element {
    const containerRef = useRef<HTMLDivElement>(null);
    const pageHosts: readonly PdfPageHost[] = pageElRef.current
      ? [{ pageIndex: 0, element: pageElRef.current }]
      : [];
    const preview = usePdfAreaSelection({
      enabled,
      containerRef,
      pageHosts,
      onStart,
      onComplete,
    });
    return (
      <div className="pdf-viewer-container" ref={containerRef}>
        <div
          className="page"
          data-page-number="1"
          ref={(node) => { pageElRef.current = node; }}
        />
        {preview && (
          <div
            data-testid="area-preview"
            data-page={preview.pageIndex}
            data-rect={JSON.stringify(preview.rect)}
          />
        )}
      </div>
    );
  }

  it("draws a preview rect during drag and emits a normalized SourceRect on release", async () => {
    const onStart = vi.fn();
    const onComplete = vi.fn();
    const pageElRef: { current: HTMLDivElement | null } = { current: null };

    await act(async () => root.render(
      <Harness enabled onStart={onStart} onComplete={onComplete} pageElRef={pageElRef} />,
    ));
    const page = pageElRef.current!;
    vi.spyOn(page, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 50, 400, 500));

    await act(async () => {
      page.dispatchEvent(pointerEvent("pointerdown", { clientX: 140, clientY: 100 }));
    });
    expect(onStart).toHaveBeenCalledOnce();

    await act(async () => {
      window.dispatchEvent(pointerEvent("pointermove", { clientX: 340, clientY: 300 }));
    });
    const preview = hostContainer.querySelector("[data-testid='area-preview']");
    expect(preview?.getAttribute("data-page")).toBe("0");
    expect(JSON.parse(preview!.getAttribute("data-rect")!)).toEqual({
      x: 0.1,
      y: 0.1,
      width: 0.5,
      height: 0.4,
    });

    await act(async () => {
      window.dispatchEvent(pointerEvent("pointerup", { clientX: 340, clientY: 300 }));
    });
    expect(onComplete).toHaveBeenCalledExactlyOnceWith(0, {
      x: 0.1,
      y: 0.1,
      width: 0.5,
      height: 0.4,
    });
    expect(hostContainer.querySelector("[data-testid='area-preview']")).toBeNull();
  });

  it("cancels an in-progress drag when Escape is pressed", async () => {
    const onStart = vi.fn();
    const onComplete = vi.fn();
    const pageElRef: { current: HTMLDivElement | null } = { current: null };

    await act(async () => root.render(
      <Harness enabled onStart={onStart} onComplete={onComplete} pageElRef={pageElRef} />,
    ));
    const page = pageElRef.current!;
    vi.spyOn(page, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 50, 400, 500));

    await act(async () => {
      page.dispatchEvent(pointerEvent("pointerdown", { clientX: 140, clientY: 100 }));
      window.dispatchEvent(pointerEvent("pointermove", { clientX: 300, clientY: 260 }));
    });
    expect(hostContainer.querySelector("[data-testid='area-preview']")).not.toBeNull();

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    });
    expect(hostContainer.querySelector("[data-testid='area-preview']")).toBeNull();

    await act(async () => {
      window.dispatchEvent(pointerEvent("pointerup", { clientX: 300, clientY: 260 }));
    });
    expect(onComplete).not.toHaveBeenCalled();
  });

  it("ignores clicks smaller than the minimum threshold and does nothing when disabled", async () => {
    const onStart = vi.fn();
    const onComplete = vi.fn();
    const pageElRef: { current: HTMLDivElement | null } = { current: null };

    await act(async () => root.render(
      <Harness enabled onStart={onStart} onComplete={onComplete} pageElRef={pageElRef} />,
    ));
    const page = pageElRef.current!;
    vi.spyOn(page, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 50, 400, 500));

    await act(async () => {
      page.dispatchEvent(pointerEvent("pointerdown", { clientX: 140, clientY: 100 }));
      window.dispatchEvent(pointerEvent("pointerup", { clientX: 143, clientY: 102 }));
    });
    expect(onComplete).not.toHaveBeenCalled();

    onStart.mockClear();
    await act(async () => root.render(
      <Harness enabled={false} onStart={onStart} onComplete={onComplete} pageElRef={pageElRef} />,
    ));
    await act(async () => {
      page.dispatchEvent(pointerEvent("pointerdown", { clientX: 140, clientY: 100 }));
      window.dispatchEvent(pointerEvent("pointerup", { clientX: 300, clientY: 260 }));
    });
    expect(onStart).not.toHaveBeenCalled();
    expect(onComplete).not.toHaveBeenCalled();
  });
});
