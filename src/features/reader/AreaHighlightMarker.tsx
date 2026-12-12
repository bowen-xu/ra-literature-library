import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { ReadingNoteBlock } from "@research-assistant/core/notes";
import { notify } from "@research-assistant/workbench-sdk/feedback";
import type { SourceRect } from "../../domain/literature/literature";

interface AreaHighlightMarkerProps {
  readonly note: ReadingNoteBlock;
  readonly rect: SourceRect;
  readonly selected: boolean;
  readonly getPageBounds: () => DOMRect | undefined;
  readonly onSelect: () => boolean;
  readonly onOpenPopover: (rect: SourceRect) => void;
  readonly onOpenEditor: () => void;
  readonly onDragStart?: () => void;
  readonly onDragEnd?: () => void;
  readonly onMove: (nextRect: SourceRect) => Promise<void>;
}

interface ActiveAreaMove {
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  readonly bounds: DOMRect;
  readonly origin: SourceRect;
  moved: boolean;
}

const DRAG_THRESHOLD_PX = 4;

export function computeMovedAreaRect(
  origin: SourceRect,
  deltaX: number,
  deltaY: number,
  bounds: Pick<DOMRect, "width" | "height">,
): SourceRect {
  const width = Math.min(1, Math.max(0, origin.width));
  const height = Math.min(1, Math.max(0, origin.height));
  const maxX = Math.max(0, 1 - width);
  const maxY = Math.max(0, 1 - height);
  let x = Math.max(0, Math.min(maxX, origin.x + deltaX / bounds.width));
  let y = Math.max(0, Math.min(maxY, origin.y + deltaY / bounds.height));
  if (x + width > 1) x = Math.max(0, 1 - width - Number.EPSILON);
  if (y + height > 1) y = Math.max(0, 1 - height - Number.EPSILON);
  return { ...origin, x, y, width, height };
}

export function AreaHighlightMarker({
  note,
  rect,
  selected,
  getPageBounds,
  onSelect,
  onOpenPopover,
  onOpenEditor,
  onDragStart,
  onDragEnd,
  onMove,
}: AreaHighlightMarkerProps): React.JSX.Element {
  const [dragOffset, setDragOffset] = useState<{ readonly x: number; readonly y: number }>();
  const [committedRect, setCommittedRect] = useState<SourceRect>();
  const dragRef = useRef<ActiveAreaMove | undefined>(undefined);
  const suppressClickRef = useRef(false);
  const callbacksRef = useRef({ onMove, onDragStart, onDragEnd });
  callbacksRef.current = { onMove, onDragStart, onDragEnd };

  useEffect(() => {
    setCommittedRect(undefined);
  }, [rect.x, rect.y, rect.width, rect.height]);

  useEffect(() => {
    const handleMove = (event: PointerEvent): void => {
      const current = dragRef.current;
      if (current === undefined || current.pointerId !== event.pointerId) return;
      const dx = event.clientX - current.startX;
      const dy = event.clientY - current.startY;
      if (!current.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
        current.moved = true;
        callbacksRef.current.onDragStart?.();
      }
      if (current.moved) {
        const next = computeMovedAreaRect(current.origin, dx, dy, current.bounds);
        setDragOffset({
          x: (next.x - current.origin.x) * current.bounds.width,
          y: (next.y - current.origin.y) * current.bounds.height,
        });
      }
    };

    const handleEnd = (event: PointerEvent): void => {
      const current = dragRef.current;
      if (current === undefined || current.pointerId !== event.pointerId) return;
      const dx = event.clientX - current.startX;
      const dy = event.clientY - current.startY;
      const next = computeMovedAreaRect(current.origin, dx, dy, current.bounds);
      const wasMoved = current.moved;
      dragRef.current = undefined;
      setDragOffset(undefined);
      suppressClickRef.current = wasMoved;
      const changed = event.type !== "pointercancel"
        && wasMoved
        && (next.x !== current.origin.x || next.y !== current.origin.y);
      if (changed) {
        setCommittedRect(next);
        void callbacksRef.current.onMove(next).catch((reason: unknown) => {
          setCommittedRect(undefined);
          notify.error(reason instanceof Error ? reason.message : String(reason));
        });
      }
      if (wasMoved) {
        callbacksRef.current.onDragEnd?.();
      }
    };

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape" || dragRef.current === undefined) return;
      event.preventDefault();
      event.stopPropagation();
      const wasMoved = dragRef.current.moved;
      dragRef.current = undefined;
      setDragOffset(undefined);
      suppressClickRef.current = true;
      if (wasMoved) {
        callbacksRef.current.onDragEnd?.();
      }
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleEnd);
    window.addEventListener("pointercancel", handleEnd);
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleEnd);
      window.removeEventListener("pointercancel", handleEnd);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, []);

  const displayed = dragOffset !== undefined ? rect : (committedRect ?? rect);
  const dragging = dragOffset !== undefined;

  return (
    <button
      aria-label={note.body || note.source.quoteExact}
      aria-pressed={selected}
      className={`saved-highlight is-area-highlight${dragging ? " is-dragging" : ""}`}
      onMouseDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        const bounds = getPageBounds();
        if (bounds === undefined || bounds.width <= 0 || bounds.height <= 0) return;
        event.preventDefault();
        event.stopPropagation();
        suppressClickRef.current = false;
        dragRef.current = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          bounds,
          origin: committedRect ?? rect,
          moved: false,
        };
      }}
      onClick={(event) => {
        if (suppressClickRef.current) {
          suppressClickRef.current = false;
          return;
        }
        if ((event.metaKey || event.ctrlKey) && event.button === 0) {
          onOpenEditor();
          return;
        }
        if (event.detail >= 2 || event.defaultPrevented) return;
        if (onSelect()) onOpenPopover(committedRect ?? rect);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          onOpenEditor();
        }
      }}
      style={{
        left: `${displayed.x * 100}%`,
        top: `${displayed.y * 100}%`,
        width: `${displayed.width * 100}%`,
        height: `${displayed.height * 100}%`,
        ...(dragOffset !== undefined ? { transform: `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0)` } : {}),
        "--area-highlight-color": note.color,
      } as CSSProperties}
      type="button"
    />
  );
}
