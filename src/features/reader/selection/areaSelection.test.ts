import { describe, expect, it, vi } from "vitest";
import {
  computeNormalizedAreaDrag,
  copyPdfAreaScreenshot,
  createAreaSelection,
  formatAreaSelectionLabel,
  isAreaSelectionQuote,
  isValidAreaSelectionDrag,
} from "./areaSelection";

const MOCK_IMAGE = {
  mediaType: "image/png",
  assetId: "a".repeat(64),
  captureId: "12345678-1234-1234-1234-1234567890ab",
  byteSize: 1024,
} as const;

vi.mock("@research-assistant/workbench-sdk/agent-ui", () => ({
  captureEvidenceImage: vi.fn(async () => MOCK_IMAGE),
}));

import { selectionAnnotation } from "./selectionAnnotation";

describe("areaSelection geometry and labels", () => {
  const bounds = { left: 100, top: 200, width: 400, height: 500 };

  it("normalizes top-left to bottom-right and reverse drags inside page bounds", () => {
    const forward = computeNormalizedAreaDrag(bounds, { x: 140, y: 250 }, { x: 340, y: 450 });
    expect(forward).toEqual({
      rect: { x: 0.1, y: 0.1, width: 0.5, height: 0.4 },
      widthPx: 200,
      heightPx: 200,
    });
    expect(isValidAreaSelectionDrag(forward)).toBe(true);

    const reverse = computeNormalizedAreaDrag(bounds, { x: 340, y: 450 }, { x: 140, y: 250 });
    expect(reverse).toEqual(forward);
  });

  it("clamps coordinates outside page bounds and rejects tiny clicks", () => {
    const clamped = computeNormalizedAreaDrag(bounds, { x: 50, y: 150 }, { x: 600, y: 800 });
    expect(clamped?.rect).toEqual({ x: 0, y: 0, width: 1, height: 1 });
    expect(isValidAreaSelectionDrag(clamped)).toBe(true);

    const tiny = computeNormalizedAreaDrag(bounds, { x: 150, y: 250 }, { x: 154, y: 253 });
    expect(isValidAreaSelectionDrag(tiny)).toBe(false);
    expect(computeNormalizedAreaDrag({ left: 0, top: 0, width: 0, height: 100 }, { x: 0, y: 0 }, { x: 20, y: 20 })).toBeUndefined();
  });

  it("formats and recognizes area selection quote labels", () => {
    const label = formatAreaSelectionLabel("3");
    expect(label).toBe("区域框选（第 3 页）");
    expect(isAreaSelectionQuote(label)).toBe(true);
    expect(isAreaSelectionQuote("Ordinary quoted sentence")).toBe(false);
    expect(isAreaSelectionQuote("")).toBe(false);
  });

  it("creates an empty-text PdfSelection anchored to the normalized rect", () => {
    const rect = { x: 0.2, y: 0.3, width: 0.4, height: 0.25 };
    expect(createAreaSelection(2, rect)).toEqual({
      text: "",
      segments: [{ pageIndex: 2, rects: [rect], text: "", prefix: "", suffix: "" }],
      focusPageIndex: 2,
      focusRect: rect,
    });
  });

  it("captures a region PNG screenshot for area selections even when label text is present", async () => {
    const renderPageRegionPng = vi.fn(async () => "data:image/png;base64,iVBORw0KGgo=");
    const rect = { x: 0.15, y: 0.2, width: 0.5, height: 0.3 };
    const evidence = await selectionAnnotation(
      "paper-1",
      "file-1",
      "Vision by Logic",
      {
        kind: "area",
        text: "区域框选（第 2 页）",
        rects: [rect],
        prefix: "",
        suffix: "",
        pageIndex: 1,
        pageLabel: "2",
        segments: [{
          pageIndex: 1,
          pageLabel: "2",
          rects: [rect],
          text: "区域框选（第 2 页）",
          prefix: "",
          suffix: "",
        }],
        popupPageIndex: 1,
        popupRect: rect,
      },
      { renderPageRegionPng },
    );

    expect(renderPageRegionPng).toHaveBeenCalledExactlyOnceWith(1, rect);
    expect(evidence).toHaveLength(1);
    expect(evidence[0]?.image).toEqual(MOCK_IMAGE);
    expect(evidence[0]?.displayText).toBe("PDF 第 2 页区域截图");
  });

  it("renders a PNG blob and writes it to the clipboard for area screenshot capture", async () => {
    const renderPageRegionPng = vi.fn(async () => "data:image/png;base64,iVBORw0KGgo=");
    const written: unknown[] = [];
    const clipboard = { write: vi.fn(async (items: ClipboardItem[]) => { written.push(...items); }) };
    class FakeClipboardItem {
      readonly data: Record<string, Blob>;
      constructor(data: Record<string, Blob>) { this.data = data; }
    }
    const rect = { x: 0.1, y: 0.2, width: 0.4, height: 0.3 };

    await copyPdfAreaScreenshot(
      2,
      rect,
      renderPageRegionPng,
      clipboard,
      FakeClipboardItem as unknown as typeof ClipboardItem,
    );

    expect(renderPageRegionPng).toHaveBeenCalledExactlyOnceWith(2, rect);
    expect(clipboard.write).toHaveBeenCalledOnce();
    const item = written[0] as FakeClipboardItem;
    expect(item.data["image/png"]).toBeInstanceOf(Blob);
    expect(item.data["image/png"]?.type).toBe("image/png");

    await expect(copyPdfAreaScreenshot(2, rect, renderPageRegionPng, undefined, undefined))
      .rejects.toThrow("当前环境不支持复制图片到剪贴板");
  });
});
