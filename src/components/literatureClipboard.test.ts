// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { writeLiteratureClipboardText } from "./literatureClipboard";

describe("writeLiteratureClipboardText", () => {
  const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  const originalExecCommand = Object.getOwnPropertyDescriptor(document, "execCommand");

  afterEach(() => {
    if (originalClipboard) Object.defineProperty(navigator, "clipboard", originalClipboard);
    else Reflect.deleteProperty(navigator, "clipboard");
    if (originalExecCommand) Object.defineProperty(document, "execCommand", originalExecCommand);
    else Reflect.deleteProperty(document, "execCommand");
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("writes directly through navigator.clipboard.writeText when permitted", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const execCommand = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    Object.defineProperty(document, "execCommand", { configurable: true, value: execCommand });

    await writeLiteratureClipboardText("(Smith, 2024)");

    expect(writeText).toHaveBeenCalledExactlyOnceWith("(Smith, 2024)");
    expect(execCommand).not.toHaveBeenCalled();
  });

  it("falls back to execCommand copy and restores focus when clipboard.writeText is denied", async () => {
    const writeText = vi.fn().mockRejectedValue(new DOMException("Write permission denied.", "NotAllowedError"));
    let copiedValue = "";
    const execCommand = vi.fn((command: string) => {
      if (command !== "copy") return false;
      const textarea = document.body.querySelector("textarea");
      copiedValue = textarea?.value ?? "";
      return true;
    });
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    Object.defineProperty(document, "execCommand", { configurable: true, value: execCommand });

    const button = document.createElement("button");
    document.body.appendChild(button);
    button.focus();

    await writeLiteratureClipboardText("Smith, A. (2024). Title.");

    expect(writeText).toHaveBeenCalledOnce();
    expect(execCommand).toHaveBeenCalledExactlyOnceWith("copy");
    expect(copiedValue).toBe("Smith, A. (2024). Title.");
    expect(document.body.querySelector("textarea")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("rethrows the original clipboard error when both write paths fail", async () => {
    const permissionError = new DOMException("Failed to execute 'writeText' on 'Clipboard': Write permission denied.", "NotAllowedError");
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn().mockRejectedValue(permissionError) } });
    Object.defineProperty(document, "execCommand", { configurable: true, value: vi.fn().mockReturnValue(false) });

    await expect(writeLiteratureClipboardText("(Smith, 2024)")).rejects.toBe(permissionError);
  });

  it("throws a clear error when neither navigator.clipboard nor execCommand is available", async () => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
    Object.defineProperty(document, "execCommand", { configurable: true, value: undefined });

    await expect(writeLiteratureClipboardText("(Smith, 2024)")).rejects.toThrow("当前环境不支持写入剪贴板");
  });
});
