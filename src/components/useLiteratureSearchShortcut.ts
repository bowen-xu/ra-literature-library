import { useEffect, type RefObject } from "react";

const MAC_PLATFORM_PATTERN = /Mac|iPhone|iPad|iPod/u;
const DIALOG_SELECTOR = '[role="dialog"], [aria-modal="true"], dialog[open]';
const MODAL_SELECTOR = '[aria-modal="true"], dialog[open]';
const EDITABLE_SELECTOR = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

export function isMacPlatform(platform = globalThis.navigator?.platform ?? ""): boolean {
  return MAC_PLATFORM_PATTERN.test(platform);
}

export function isLiteratureSearchShortcut(
  event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey" | "defaultPrevented" | "isComposing" | "keyCode">,
  mac = isMacPlatform(),
): boolean {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return false;
  if (event.altKey || event.shiftKey) return false;
  const primaryModifier = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  if (!primaryModifier) return false;
  return event.key.toLocaleLowerCase() === "f";
}

function isEditableElement(element: Element): boolean {
  return element.matches(EDITABLE_SELECTOR) || element.closest('[contenteditable]:not([contenteditable="false"])') !== null;
}

function shouldIgnoreShortcutTarget(
  target: EventTarget | null,
  workspaceRoot: HTMLElement | null,
  searchInput: HTMLInputElement,
): boolean {
  if (typeof document !== "undefined" && document.querySelector(MODAL_SELECTOR) !== null) return true;
  if (!(target instanceof Element)) return false;
  if (target.closest(DIALOG_SELECTOR) !== null) return true;
  if (target === searchInput) return false;
  if (workspaceRoot !== null && !workspaceRoot.contains(target) && isEditableElement(target)) return true;
  return false;
}

export interface LiteratureSearchShortcutOptions {
  readonly enabled: boolean;
  readonly inputRef: RefObject<HTMLInputElement | null>;
  readonly workspaceRef?: RefObject<HTMLElement | null>;
}

/**
 * Focuses and selects the literature list search input on Cmd+F (macOS) or
 * Ctrl+F (Windows/Linux) while the literature list tab is active.
 */
export function useLiteratureSearchShortcut({
  enabled,
  inputRef,
  workspaceRef,
}: LiteratureSearchShortcutOptions): void {
  useEffect(() => {
    if (!enabled) return;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (!isLiteratureSearchShortcut(event)) return;
      const input = inputRef.current;
      if (input === null || !input.isConnected || input.disabled) return;
      if (input.closest("[hidden], [inert]") !== null) return;
      if (shouldIgnoreShortcutTarget(event.target, workspaceRef?.current ?? null, input)) return;
      event.preventDefault();
      input.focus();
      if (input.value.length > 0) input.select();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [enabled, inputRef, workspaceRef]);
}
