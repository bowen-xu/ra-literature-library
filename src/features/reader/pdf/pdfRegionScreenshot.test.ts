// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  getDocument: vi.fn(),
}));

vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({
  GlobalWorkerOptions: { workerSrc: "" },
  getDocument: fixture.getDocument,
}));

vi.mock("pdfjs-dist/legacy/build/pdf.worker.mjs?url", () => ({
  default: "/assets/pdf.worker.mjs",
}));

import { renderPdfRegionPng } from "./pdfRegionScreenshot";

describe("renderPdfRegionPng", () => {
  it("passes wasmUrl, cMapUrl, cMapPacked, standardFontDataUrl, and iccUrl to pdfjs getDocument", async () => {
    const destroy = vi.fn().mockResolvedValue(undefined);
    const cleanup = vi.fn();
    const render = vi.fn(() => ({ promise: Promise.resolve() }));
    const getViewport = vi.fn(() => ({ width: 200, height: 300 }));
    const getPage = vi.fn().mockResolvedValue({ getViewport, render, cleanup });
    fixture.getDocument.mockReturnValue({
      promise: Promise.resolve({ getPage }),
      destroy,
    });

    const originalCreateElement = document.createElement.bind(document);
    const createElementSpy = vi.spyOn(document, "createElement").mockImplementation(((tagName: string) => {
      const element = originalCreateElement(tagName);
      if (tagName === "canvas") {
        (element as HTMLCanvasElement).getContext = vi.fn(() => ({
          drawImage: vi.fn(),
        })) as never;
        (element as HTMLCanvasElement).toDataURL = vi.fn(() => "data:image/png;base64,ZmFrZQ==");
      }
      return element;
    }) as typeof document.createElement);

    try {
      const dataUrl = await renderPdfRegionPng(new Uint8Array([1, 2, 3]), 0, {
        x: 0.1,
        y: 0.2,
        width: 0.5,
        height: 0.4,
      });
      expect(dataUrl).toBe("data:image/png;base64,ZmFrZQ==");
      expect(fixture.getDocument).toHaveBeenCalledWith(expect.objectContaining({
        wasmUrl: expect.stringMatching(/\/pdfjs\/wasm\/$/u),
        cMapUrl: expect.stringMatching(/\/pdfjs\/cmaps\/$/u),
        cMapPacked: true,
        standardFontDataUrl: expect.stringMatching(/\/pdfjs\/standard_fonts\/$/u),
        iccUrl: expect.stringMatching(/\/pdfjs\/iccs\/$/u),
      }));
      expect(cleanup).toHaveBeenCalledOnce();
      expect(destroy).toHaveBeenCalledOnce();
    } finally {
      createElementSpy.mockRestore();
    }
  });
});
