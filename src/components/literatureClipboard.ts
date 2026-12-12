/** Write plain text to the system clipboard with a DOM fallback for restricted
 * browser preview contexts where `navigator.clipboard.writeText` is unavailable
 * or denied. */
export async function writeLiteratureClipboardText(text: string): Promise<void> {
  let primaryError: unknown;
  if (typeof navigator !== "undefined" && typeof navigator.clipboard?.writeText === "function") {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch (reason) {
      primaryError = reason;
    }
  }
  if (typeof document !== "undefined" && document.body) {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "true");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    textarea.style.pointerEvents = "none";
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const selection = document.getSelection();
    const ranges = selection
      ? Array.from({ length: selection.rangeCount }, (_, index) => selection.getRangeAt(index).cloneRange())
      : [];
    document.body.appendChild(textarea);
    textarea.select();
    let copied = false;
    try {
      copied = typeof document.execCommand === "function" && document.execCommand("copy");
    } catch {
      copied = false;
    } finally {
      textarea.remove();
      active?.focus({ preventScroll: true });
      if (selection) {
        selection.removeAllRanges();
        for (const range of ranges) {
          if (range.commonAncestorContainer.isConnected) {
            selection.addRange(range);
          }
        }
      }
    }
    if (copied) return;
  }
  if (primaryError !== undefined) throw primaryError;
  throw new Error("当前环境不支持写入剪贴板");
}
