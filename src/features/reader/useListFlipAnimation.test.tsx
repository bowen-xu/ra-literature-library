/** @vitest-environment happy-dom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useListFlipAnimation } from "./useListFlipAnimation";

describe("useListFlipAnimation", () => {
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
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  function Harness({ ids }: { readonly ids: readonly string[] }): React.JSX.Element {
    const register = useListFlipAnimation(ids);
    return (
      <div>
        {ids.map((id) => (
          <button data-item-id={id} key={id} ref={register(id)} type="button">
            {id}
          </button>
        ))}
      </div>
    );
  }

  it("animates reordered items with FLIP translateY and cleans up inline styles after completion", async () => {
    vi.useFakeTimers();
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      frames.push(cb);
      return frames.length;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => undefined);

    let topById: Record<string, number> = { a: 0, b: 60 };
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function getRect(this: HTMLElement) {
      const id = this.dataset.itemId;
      const top = id !== undefined ? (topById[id] ?? 0) : 0;
      return new DOMRect(0, top, 240, 48);
    });

    await act(async () => root.render(<Harness ids={["a", "b"]} />));
    const itemA = container.querySelector<HTMLButtonElement>("[data-item-id='a']")!;
    const itemB = container.querySelector<HTMLButtonElement>("[data-item-id='b']")!;
    expect(itemA.style.transform).toBe("");

    // Swap order: b moves to top (0), a moves down (60)
    topById = { b: 0, a: 60 };
    await act(async () => root.render(<Harness ids={["b", "a"]} />));
    expect(itemA.style.transform).toBe("translateY(-60px)");
    expect(itemB.style.transform).toBe("translateY(60px)");

    // Next animation frame transitions to translateY(0)
    await act(async () => {
      frames.splice(0).forEach((cb) => cb(16));
    });
    expect(itemA.style.transform).toBe("translateY(0)");
    expect(itemB.style.transform).toBe("translateY(0)");
    expect(itemA.style.transition).toContain("transform 220ms");

    // Inline styles are cleared after transition finishes
    await act(async () => {
      vi.advanceTimersByTime(300);
    });
    expect(itemA.style.transform).toBe("");
    expect(itemA.style.transition).toBe("");
    expect(itemB.style.transform).toBe("");
  });

  it("skips animation when prefers-reduced-motion is enabled", async () => {
    vi.spyOn(window, "matchMedia").mockReturnValue({
      matches: true,
      media: "(prefers-reduced-motion: reduce)",
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    } as MediaQueryList);

    let topById: Record<string, number> = { a: 0, b: 60 };
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function getRect(this: HTMLElement) {
      const id = this.dataset.itemId;
      return new DOMRect(0, id !== undefined ? (topById[id] ?? 0) : 0, 240, 48);
    });

    await act(async () => root.render(<Harness ids={["a", "b"]} />));
    topById = { b: 0, a: 60 };
    await act(async () => root.render(<Harness ids={["b", "a"]} />));
    const itemA = container.querySelector<HTMLButtonElement>("[data-item-id='a']")!;
    expect(itemA.style.transform).toBe("");
  });
});
