import { useEffect, useRef, useState, type RefObject } from "react";
import type { PdfPageHost } from "@research-assistant/workbench-sdk/pdf";
import type { SourceRect } from "../../../domain/literature/literature";
import {
  computeNormalizedAreaDrag,
  isValidAreaSelectionDrag,
  type AreaSelectionBounds,
} from "./areaSelection";

export interface AreaSelectionPreview {
  readonly pageIndex: number;
  readonly rect: SourceRect;
}

interface UsePdfAreaSelectionOptions {
  readonly enabled: boolean;
  readonly containerRef: RefObject<HTMLDivElement | null>;
  readonly pageHosts: readonly PdfPageHost[];
  readonly onStart?: () => void;
  readonly onComplete: (pageIndex: number, rect: SourceRect) => void;
}

interface ActiveAreaDrag {
  readonly pointerId: number;
  readonly pageIndex: number;
  readonly bounds: AreaSelectionBounds;
  readonly startX: number;
  readonly startY: number;
}

function isIgnoredAreaTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return target.closest(
    "input, textarea, select, [contenteditable=true], [role=textbox], .reader-selection-popover, .selection-draft-tray, .saved-position-note, .saved-highlight.is-area-highlight",
  ) !== null;
}

export function usePdfAreaSelection({
  enabled,
  containerRef,
  pageHosts,
  onStart,
  onComplete,
}: UsePdfAreaSelectionOptions): AreaSelectionPreview | undefined {
  const [preview, setPreview] = useState<AreaSelectionPreview>();
  const dragRef = useRef<ActiveAreaDrag | undefined>(undefined);
  const pageHostsRef = useRef(pageHosts);
  const callbacksRef = useRef({ onStart, onComplete });
  pageHostsRef.current = pageHosts;
  callbacksRef.current = { onStart, onComplete };

  useEffect(() => {
    if (!enabled) {
      dragRef.current = undefined;
      setPreview(undefined);
      return;
    }
    const container = containerRef.current;
    if (container === null) return;

    const handlePointerDown = (event: PointerEvent): void => {
      if (event.button !== 0 || isIgnoredAreaTarget(event.target)) return;
      const target = event.target instanceof Element ? event.target : undefined;
      const pageElement = target?.closest<HTMLElement>(".page[data-page-number]");
      const pageNumberValue = Number(pageElement?.dataset.pageNumber);
      if (pageElement === null || pageElement === undefined || !Number.isInteger(pageNumberValue) || pageNumberValue < 1) return;
      const pageIndex = pageNumberValue - 1;
      const host = pageHostsRef.current.find((candidate) => candidate.pageIndex === pageIndex);
      const rect = (host?.element ?? pageElement).getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      event.preventDefault();
      event.stopPropagation();
      callbacksRef.current.onStart?.();
      const bounds: AreaSelectionBounds = {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      };
      dragRef.current = {
        pointerId: event.pointerId,
        pageIndex,
        bounds,
        startX: event.clientX,
        startY: event.clientY,
      };
      setPreview({
        pageIndex,
        rect: {
          x: (Math.max(bounds.left, Math.min(bounds.left + bounds.width, event.clientX)) - bounds.left) / bounds.width,
          y: (Math.max(bounds.top, Math.min(bounds.top + bounds.height, event.clientY)) - bounds.top) / bounds.height,
          width: 0,
          height: 0,
        },
      });
    };

    const handlePointerMove = (event: PointerEvent): void => {
      const activeDrag = dragRef.current;
      if (activeDrag === undefined || activeDrag.pointerId !== event.pointerId) return;
      const measurement = computeNormalizedAreaDrag(
        activeDrag.bounds,
        { x: activeDrag.startX, y: activeDrag.startY },
        { x: event.clientX, y: event.clientY },
      );
      if (measurement === undefined) return;
      setPreview({ pageIndex: activeDrag.pageIndex, rect: measurement.rect });
    };

    const handlePointerEnd = (event: PointerEvent): void => {
      const activeDrag = dragRef.current;
      if (activeDrag === undefined || activeDrag.pointerId !== event.pointerId) return;
      dragRef.current = undefined;
      setPreview(undefined);
      if (event.type === "pointercancel") return;
      const measurement = computeNormalizedAreaDrag(
        activeDrag.bounds,
        { x: activeDrag.startX, y: activeDrag.startY },
        { x: event.clientX, y: event.clientY },
      );
      if (isValidAreaSelectionDrag(measurement)) {
        callbacksRef.current.onComplete(activeDrag.pageIndex, measurement.rect);
      }
    };

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape" || dragRef.current === undefined) return;
      event.preventDefault();
      event.stopPropagation();
      dragRef.current = undefined;
      setPreview(undefined);
    };

    container.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerEnd);
    window.addEventListener("pointercancel", handlePointerEnd);
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      container.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerEnd);
      window.removeEventListener("pointercancel", handlePointerEnd);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [containerRef, enabled]);

  return preview;
}
