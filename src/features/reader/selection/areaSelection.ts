import type { PdfSelection } from "@research-assistant/core/pdf-view";
import type { SourceRect } from "../../../domain/literature/literature";

export type PdfSelectionKind = "text" | "position" | "area";

export const MIN_AREA_SELECTION_PX = 8;
export const MIN_AREA_SELECTION_NORMALIZED = 0.004;

export interface AreaSelectionBounds {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface AreaSelectionPoint {
  readonly x: number;
  readonly y: number;
}

export interface AreaSelectionDragMeasurement {
  readonly rect: SourceRect;
  readonly widthPx: number;
  readonly heightPx: number;
}

const AREA_SELECTION_LABEL_PATTERN = /^区域框选（第 .+ 页）$/u;

export function formatAreaSelectionLabel(pageLabel: string): string {
  return `区域框选（第 ${pageLabel} 页）`;
}

export function isAreaSelectionQuote(quoteExact: string): boolean {
  return AREA_SELECTION_LABEL_PATTERN.test(quoteExact.trim());
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function computeNormalizedAreaDrag(
  bounds: AreaSelectionBounds,
  start: AreaSelectionPoint,
  current: AreaSelectionPoint,
): AreaSelectionDragMeasurement | undefined {
  if (
    !Number.isFinite(bounds.width) || !Number.isFinite(bounds.height)
    || bounds.width <= 0 || bounds.height <= 0
  ) {
    return undefined;
  }
  const startX = clamp(start.x, bounds.left, bounds.left + bounds.width);
  const startY = clamp(start.y, bounds.top, bounds.top + bounds.height);
  const endX = clamp(current.x, bounds.left, bounds.left + bounds.width);
  const endY = clamp(current.y, bounds.top, bounds.top + bounds.height);
  const leftPx = Math.min(startX, endX);
  const topPx = Math.min(startY, endY);
  const widthPx = Math.abs(endX - startX);
  const heightPx = Math.abs(endY - startY);
  return {
    rect: {
      x: (leftPx - bounds.left) / bounds.width,
      y: (topPx - bounds.top) / bounds.height,
      width: widthPx / bounds.width,
      height: heightPx / bounds.height,
    },
    widthPx,
    heightPx,
  };
}

export function isValidAreaSelectionDrag(
  measurement: AreaSelectionDragMeasurement | undefined,
): measurement is AreaSelectionDragMeasurement {
  if (measurement === undefined) return false;
  return measurement.widthPx >= MIN_AREA_SELECTION_PX
    && measurement.heightPx >= MIN_AREA_SELECTION_PX
    && measurement.rect.width >= MIN_AREA_SELECTION_NORMALIZED
    && measurement.rect.height >= MIN_AREA_SELECTION_NORMALIZED;
}

export function createAreaSelection(pageIndex: number, rect: SourceRect): PdfSelection {
  return {
    text: "",
    segments: [{ pageIndex, rects: [rect], text: "", prefix: "", suffix: "" }],
    focusPageIndex: pageIndex,
    focusRect: rect,
  };
}

export function dataUrlToPngBlob(pngDataUrl: string): Blob {
  const prefix = "data:image/png;base64,";
  if (!pngDataUrl.startsWith(prefix)) {
    throw new Error("区域截图数据格式无效");
  }
  const binary = globalThis.atob(pngDataUrl.slice(prefix.length));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: "image/png" });
}

export interface ClipboardImageWriter {
  readonly write: (items: ClipboardItem[]) => Promise<void>;
}

export async function copyPdfAreaScreenshot(
  pageIndex: number,
  rect: SourceRect,
  renderPageRegionPng: (pageIndex: number, rect: SourceRect) => Promise<string>,
  clipboard: ClipboardImageWriter | undefined = globalThis.navigator?.clipboard,
  ClipboardItemCtor: typeof ClipboardItem | undefined = globalThis.ClipboardItem,
): Promise<void> {
  if (clipboard === undefined || typeof clipboard.write !== "function" || ClipboardItemCtor === undefined) {
    throw new Error("当前环境不支持复制图片到剪贴板");
  }
  const pngDataUrl = await renderPageRegionPng(pageIndex, rect);
  const blob = dataUrlToPngBlob(pngDataUrl);
  await clipboard.write([new ClipboardItemCtor({ "image/png": blob })]);
}
