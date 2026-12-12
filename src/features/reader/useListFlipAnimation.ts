import { useCallback, useLayoutEffect, useRef } from "react";

const FLIP_DURATION_MS = 220;
const FLIP_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined"
    && typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function useListFlipAnimation(
  orderedIds: readonly string[],
): (id: string) => (element: HTMLElement | null) => void {
  const elementsRef = useRef<Map<string, HTMLElement>>(new Map());
  const previousTopsRef = useRef<Map<string, number>>(new Map());
  const orderKey = orderedIds.join("\0");

  const registerItem = useCallback((id: string) => (element: HTMLElement | null): void => {
    if (element === null) {
      elementsRef.current.delete(id);
    } else {
      elementsRef.current.set(id, element);
    }
  }, []);

  useLayoutEffect(() => {
    const elements = elementsRef.current;
    const previousTops = previousTopsRef.current;
    const nextTops = new Map<string, number>();
    const reduceMotion = prefersReducedMotion();
    const moved: { readonly element: HTMLElement; readonly deltaY: number }[] = [];

    for (const id of orderedIds) {
      const element = elements.get(id);
      if (element === undefined) continue;
      const currentTop = element.getBoundingClientRect().top;
      nextTops.set(id, currentTop);
      if (reduceMotion) continue;
      const previousTop = previousTops.get(id);
      if (previousTop !== undefined) {
        const deltaY = previousTop - currentTop;
        if (Math.abs(deltaY) >= 1) {
          moved.push({ element, deltaY });
        }
      }
    }

    previousTopsRef.current = nextTops;
    if (moved.length === 0) return;

    for (const { element, deltaY } of moved) {
      element.style.transition = "none";
      element.style.transform = `translateY(${deltaY}px)`;
    }
    // Force layout flush so the subsequent transform transition starts from deltaY.
    void moved[0]!.element.getBoundingClientRect();

    let cleanupTimer: number | undefined;
    const cleanupListeners: (() => void)[] = [];
    const clearStyles = (element: HTMLElement): void => {
      element.style.transition = "";
      element.style.transform = "";
    };

    const frame = window.requestAnimationFrame(() => {
      for (const { element } of moved) {
        element.style.transition = `transform ${FLIP_DURATION_MS}ms ${FLIP_EASING}`;
        element.style.transform = "translateY(0)";
        const handleTransitionEnd = (event: TransitionEvent): void => {
          if (event.propertyName !== "transform") return;
          clearStyles(element);
          element.removeEventListener("transitionend", handleTransitionEnd);
        };
        element.addEventListener("transitionend", handleTransitionEnd);
        cleanupListeners.push(() => element.removeEventListener("transitionend", handleTransitionEnd));
      }
      cleanupTimer = window.setTimeout(() => {
        for (const { element } of moved) clearStyles(element);
      }, FLIP_DURATION_MS + 40);
    });

    return () => {
      window.cancelAnimationFrame(frame);
      if (cleanupTimer !== undefined) window.clearTimeout(cleanupTimer);
      for (const detach of cleanupListeners) detach();
      for (const { element } of moved) clearStyles(element);
    };
  }, [orderKey]);

  return registerItem;
}
