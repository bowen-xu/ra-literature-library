// @vitest-environment happy-dom
import { act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LIBRARY_TAB_ID } from "../features/reader/session/ReaderSessionRegistry";
import { isLiteratureSearchShortcut, useLiteratureSearchShortcut } from "./useLiteratureSearchShortcut";

let root: Root | undefined;
let host: HTMLDivElement | undefined;

afterEach(async () => {
  if (root) {
    await act(async () => {
      root!.unmount();
    });
  }
  root = undefined;
  host?.remove();
  host = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function stubPlatform(platform: string): void {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(window.navigator, "platform", "get").mockReturnValue(platform);
}

interface HarnessProps {
  readonly active?: boolean;
  readonly activeTabId?: string;
  readonly initialQuery?: string;
  readonly showDialog?: boolean;
  readonly showModal?: boolean;
  readonly showExternalInput?: boolean;
}

function SearchShortcutHarness({
  active = true,
  activeTabId = LIBRARY_TAB_ID,
  initialQuery = "",
  showDialog = false,
  showModal = false,
  showExternalInput = false,
}: HarnessProps): React.JSX.Element {
  const workspaceRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useLiteratureSearchShortcut({
    enabled: active && activeTabId === LIBRARY_TAB_ID,
    inputRef,
    workspaceRef,
  });

  return (
    <div>
      {showExternalInput && <textarea aria-label="外部聊天输入框" />}
      {showDialog && (
        <div role="dialog" aria-modal="false">
          <input aria-label="导入弹窗输入框" />
        </div>
      )}
      {showModal && (
        <div role="dialog" aria-modal="true">
          <input aria-label="模态弹窗输入框" />
        </div>
      )}
      <section ref={workspaceRef} inert={!active}>
        <div hidden={activeTabId !== LIBRARY_TAB_ID}>
          <input aria-label="搜索文献" defaultValue={initialQuery} ref={inputRef} />
          <button type="button">文献行</button>
        </div>
        {activeTabId !== LIBRARY_TAB_ID && (
          <div>
            <button type="button">PDF 阅读区</button>
          </div>
        )}
      </section>
    </div>
  );
}

async function mountHarness(props: HarnessProps): Promise<{
  rerender: (next: HarnessProps) => Promise<void>;
  searchInput: () => HTMLInputElement;
}> {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(<SearchShortcutHarness {...props} />);
  });
  return {
    rerender: async (next: HarnessProps) => {
      await act(async () => {
        root!.render(<SearchShortcutHarness {...next} />);
      });
    },
    searchInput: () => host!.querySelector<HTMLInputElement>('input[aria-label="搜索文献"]')!,
  };
}

function dispatchKeyDown(target: EventTarget, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

describe("isLiteratureSearchShortcut", () => {
  it("matches Cmd+F on macOS and Ctrl+F on non-macOS", () => {
    expect(isLiteratureSearchShortcut({
      key: "f", metaKey: true, ctrlKey: false, altKey: false, shiftKey: false,
      defaultPrevented: false, isComposing: false, keyCode: 70,
    }, true)).toBe(true);

    expect(isLiteratureSearchShortcut({
      key: "F", metaKey: true, ctrlKey: false, altKey: false, shiftKey: false,
      defaultPrevented: false, isComposing: false, keyCode: 70,
    }, true)).toBe(true);

    expect(isLiteratureSearchShortcut({
      key: "f", metaKey: false, ctrlKey: true, altKey: false, shiftKey: false,
      defaultPrevented: false, isComposing: false, keyCode: 70,
    }, true)).toBe(false);

    expect(isLiteratureSearchShortcut({
      key: "f", metaKey: false, ctrlKey: true, altKey: false, shiftKey: false,
      defaultPrevented: false, isComposing: false, keyCode: 70,
    }, false)).toBe(true);

    expect(isLiteratureSearchShortcut({
      key: "f", metaKey: true, ctrlKey: false, altKey: false, shiftKey: false,
      defaultPrevented: false, isComposing: false, keyCode: 70,
    }, false)).toBe(false);
  });

  it("ignores extra modifiers, prevented events, and IME composition", () => {
    for (const extra of [
      { altKey: true },
      { shiftKey: true },
      { ctrlKey: true },
      { defaultPrevented: true },
      { isComposing: true },
      { keyCode: 229 },
    ]) {
      expect(isLiteratureSearchShortcut({
        key: "f", metaKey: true, ctrlKey: false, altKey: false, shiftKey: false,
        defaultPrevented: false, isComposing: false, keyCode: 70,
        ...extra,
      }, true)).toBe(false);
    }
  });
});

describe("useLiteratureSearchShortcut", () => {
  it("prevents default, focuses, and selects existing query on macOS Cmd+F", async () => {
    stubPlatform("MacIntel");
    const { searchInput } = await mountHarness({ active: true, activeTabId: LIBRARY_TAB_ID, initialQuery: "attention" });
    const rowButton = host!.querySelector<HTMLButtonElement>("button")!;
    rowButton.focus();

    const input = searchInput();
    const selectSpy = vi.spyOn(input, "select");

    const event = dispatchKeyDown(rowButton, { key: "f", metaKey: true });

    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(input);
    expect(selectSpy).toHaveBeenCalledTimes(1);
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe("attention".length);
  });

  it("focuses empty search input without throwing and supports non-macOS Ctrl+F", async () => {
    stubPlatform("Win32");
    const { searchInput } = await mountHarness({ active: true, activeTabId: LIBRARY_TAB_ID, initialQuery: "" });
    const input = searchInput();
    const selectSpy = vi.spyOn(input, "select");

    const macEvent = dispatchKeyDown(window, { key: "f", metaKey: true });
    expect(macEvent.defaultPrevented).toBe(false);
    expect(document.activeElement).not.toBe(input);

    const winEvent = dispatchKeyDown(window, { key: "f", ctrlKey: true });
    expect(winEvent.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(input);
    expect(selectSpy).not.toHaveBeenCalled();
  });

  it("does not intercept Cmd+F when switched to a PDF reader tab or when workspace is inactive", async () => {
    stubPlatform("MacIntel");
    const { rerender, searchInput } = await mountHarness({ active: true, activeTabId: "reader:att-1", initialQuery: "vision" });
    const readerButton = host!.querySelector<HTMLButtonElement>("button")!;
    readerButton.focus();

    const readerEvent = dispatchKeyDown(readerButton, { key: "f", metaKey: true });
    expect(readerEvent.defaultPrevented).toBe(false);
    expect(document.activeElement).not.toBe(searchInput());

    await rerender({ active: false, activeTabId: LIBRARY_TAB_ID, initialQuery: "vision" });
    const inactiveEvent = dispatchKeyDown(window, { key: "f", metaKey: true });
    expect(inactiveEvent.defaultPrevented).toBe(false);
    expect(document.activeElement).not.toBe(searchInput());
  });

  it("does not hijack Cmd+F inside dialogs or external editable inputs, but still handles it inside search input", async () => {
    stubPlatform("MacIntel");
    const { rerender, searchInput } = await mountHarness({
      active: true,
      activeTabId: LIBRARY_TAB_ID,
      initialQuery: "nature",
      showDialog: true,
      showExternalInput: true,
    });

    const dialogInput = host!.querySelector<HTMLInputElement>('input[aria-label="导入弹窗输入框"]')!;
    dialogInput.focus();
    const dialogEvent = dispatchKeyDown(dialogInput, { key: "f", metaKey: true });
    expect(dialogEvent.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(dialogInput);

    const externalInput = host!.querySelector<HTMLTextAreaElement>('textarea[aria-label="外部聊天输入框"]')!;
    externalInput.focus();
    const externalEvent = dispatchKeyDown(externalInput, { key: "f", metaKey: true });
    expect(externalEvent.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(externalInput);

    await rerender({
      active: true,
      activeTabId: LIBRARY_TAB_ID,
      initialQuery: "nature",
      showModal: true,
    });
    const modalEvent = dispatchKeyDown(window, { key: "f", metaKey: true });
    expect(modalEvent.defaultPrevented).toBe(false);

    await rerender({
      active: true,
      activeTabId: LIBRARY_TAB_ID,
      initialQuery: "nature",
    });
    const input = searchInput();
    input.focus();
    input.setSelectionRange(2, 2);
    const selfEvent = dispatchKeyDown(input, { key: "f", metaKey: true });
    expect(selfEvent.defaultPrevented).toBe(true);
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe("nature".length);
  });
});
