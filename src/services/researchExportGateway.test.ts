import { describe, expect, it, vi } from "vitest";

import {createResearchExportGateway, decodeResearchExportReport, ResearchExportGatewayError} from "./researchExportGateway";

describe("research export IPC decoder", () => {
  it("accepts a complete non-negative report", () => {
    expect(decodeResearchExportReport({
      folderName: "research-knowledge-20260804T120000Z",
      fileCount: 2,
      objectCount: 42,
      sourceCount: 7,
    })).toEqual({
      folderName: "research-knowledge-20260804T120000Z",
      fileCount: 2,
      objectCount: 42,
      sourceCount: 7,
    });
  });

  it("rejects malformed counts and unexpected fields", () => {
    expect(decodeResearchExportReport({
      folderName: "bundle", fileCount: -1, objectCount: 3, sourceCount: 1,
    })).toBeUndefined();
    expect(decodeResearchExportReport({
      folderName: "bundle", fileCount: 2, objectCount: 3, sourceCount: 1, apiKey: "secret",
    })).toBeUndefined();
  });
});

describe("research export domain adapter", () => {
  const report = {folderName: "synthetic-export", fileCount: 2, objectCount: 3, sourceCount: 1};
  it("accepts only a decoded report while preserving the requested directory", async () => {
    const exportAll = vi.fn(async () => report), cancel = vi.fn(async () => true);
    const gateway = createResearchExportGateway({exportAll, cancel});
    await expect(gateway.exportAll("/synthetic/destination")).resolves.toEqual(report);
    expect(exportAll).toHaveBeenCalledExactlyOnceWith("/synthetic/destination");
    await expect(gateway.cancel()).resolves.toBe(true);
    expect(cancel).toHaveBeenCalledExactlyOnceWith();
  });
  it.each(["invalid_target", "destination_exists", "too_large", "busy", "operation_cancelled", "export_failed"] as const)(
    "retains the existing %s failure contract", async code => {
      const failure = {code, message: "safe export failure"};
      const gateway = createResearchExportGateway({exportAll: async () => {throw failure;}, cancel: async () => {throw failure;}});
      for (const call of [() => gateway.exportAll("/synthetic"), () => gateway.cancel()])
        await expect(call()).rejects.toMatchObject({name: "ResearchExportGatewayError", code, message: failure.message});
    });
  it("preserves an existing domain error instance", async () => {
    const failure = new ResearchExportGatewayError("busy", "existing diagnostic");
    const gateway = createResearchExportGateway({exportAll: async () => {throw failure;}, cancel: async () => {throw failure;}});
    await expect(gateway.exportAll("/synthetic")).rejects.toBe(failure);
    await expect(gateway.cancel()).rejects.toBe(failure);
  });
  it("rejects malformed reports and non-boolean cancellation without accepting success", async () => {
    const gateway = createResearchExportGateway({exportAll: async () => ({...report, unrelated: "not accepted"}), cancel: async () => ({ok: true})});
    await expect(gateway.exportAll("/synthetic")).rejects.toMatchObject({code: "export_failed", message: "桌面核心返回了不兼容的导出报告；原始资料未改变"});
    await expect(gateway.cancel()).rejects.toMatchObject({code: "export_failed", message: "桌面核心返回了不兼容的取消结果"});
  });
  it("retains the safe default for unknown wire failures", async () => {
    const gateway = createResearchExportGateway({exportAll: async () => {throw {code: "not-a-domain-code", message: "safe cause"};}, cancel: async () => {throw null;}});
    await expect(gateway.exportAll("/synthetic")).rejects.toMatchObject({code: "export_failed", message: "safe cause"});
    await expect(gateway.cancel()).rejects.toMatchObject({code: "export_failed", message: "研究知识导出失败；原始资料未改变"});
  });
  it("keeps the original message when the plugin runtime port prefixes the code and the package key", async () => {
    const key = "c".repeat(64);
    for (const code of ["invalid_target", "destination_exists", "too_large", "busy", "operation_cancelled", "export_failed"] as const) {
      const message = `导出被拒绝 ${code}`;
      const failure = Object.assign(new Error(`${code}: ${message} · packageKey=${key}`), {code});
      const gateway = createResearchExportGateway({exportAll: async () => {throw failure;}, cancel: async () => {throw failure;}});
      await expect(gateway.exportAll("/synthetic")).rejects.toMatchObject({name: "ResearchExportGatewayError", code, message});
    }
    // A code outside the domain keeps its own text beside the safe default code.
    const foreign = Object.assign(new Error("plugin_transport_aborted: 调用方已停止等待；已接受的操作不会撤销。"), {code: "plugin_transport_aborted"});
    await expect(createResearchExportGateway({exportAll: async () => {throw foreign;}, cancel: async () => {throw foreign;}}).exportAll("/synthetic"))
      .rejects.toMatchObject({code: "export_failed", message: "plugin_transport_aborted: 调用方已停止等待；已接受的操作不会撤销。"});
    // A dataset beyond one backend frame is the size limit of the export.
    const frame = Object.assign(new Error("plugin_backend_frame_too_large: 语句结果超过后台传输的单帧上限（16 MiB）。 · packageKey=" + key), {code: "plugin_backend_frame_too_large"});
    await expect(createResearchExportGateway({exportAll: async () => {throw frame;}, cancel: async () => {throw frame;}}).exportAll("/synthetic"))
      .rejects.toMatchObject({name: "ResearchExportGatewayError", code: "too_large", message: "研究知识导出超过后台传输的单帧上限；原始资料未改变"});
  });
});
