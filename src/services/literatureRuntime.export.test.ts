import {expect, it, vi} from "vitest";
import {createRuntimeLiteraturePort} from "./literatureRuntime.testSupport";
import type {ResearchExportReport} from "../public/contracts/domainGateways";

const key = "c".repeat(64);
const capabilities = [{id: "literature.research-export", version: 1}];
const report: ResearchExportReport = {folderName: "research-assistant-knowledge-2026-12-04T10-00-00-123Z", fileCount: 2, objectCount: 12, sourceCount: 3};

it("sends the whole-library export as one read, without a request id, and answers the report", async () => {
  const sent: [string, string | undefined][] = [];
  const invoke = vi.fn(async () => report);
  const port = createRuntimeLiteraturePort(key, capabilities, () => undefined, invoke, (operation, requestId) => sent.push([operation, requestId])).researchExport!;
  expect(await port.exportAll("/tmp/target")).toEqual(report);
  expect(sent).toEqual([["export_runtime_research_knowledge", undefined]]);
  expect(invoke.mock.calls).toEqual([["export_runtime_research_knowledge", {packageKey: key, request: {targetDirectory: "/tmp/target"}}]]);
});

it("admits one export at a time: a second is refused as busy before it reaches the backend", async () => {
  let finish!: (value: ResearchExportReport) => void;
  const invoke = vi.fn(() => new Promise<ResearchExportReport>(resolve => {finish = resolve;}));
  const sent: string[] = [];
  const port = createRuntimeLiteraturePort(key, capabilities, () => undefined, invoke, operation => sent.push(operation)).researchExport!;
  const first = port.exportAll("/tmp/target");
  await expect(port.exportAll("/tmp/other")).rejects.toMatchObject({code: "busy", message: "busy: 已有研究知识导出正在运行"});
  expect(sent).toEqual(["export_runtime_research_knowledge"]);
  finish(report);
  expect(await first).toEqual(report);
  // Once an export has ended the next one is admitted again.
  const second = port.exportAll("/tmp/other");
  expect(invoke).toHaveBeenCalledTimes(2);
  finish(report);
  expect(await second).toEqual(report);
});

it("reports the backend's own refusal, releases the guard after a failed export, and cancels nothing", async () => {
  const invoke = vi.fn(async () => {throw Object.assign(new Error("所选导出目录不可用"), {code: "invalid_target"});});
  const port = createRuntimeLiteraturePort(key, capabilities, () => undefined, invoke).researchExport!;
  await expect(port.exportAll("/tmp/missing")).rejects.toMatchObject({code: "invalid_target", message: "invalid_target: 所选导出目录不可用 · packageKey=" + key});
  expect(invoke).toHaveBeenCalledTimes(1);
  // A plugin operation has no cancel channel: an accepted export is never cancelled.
  expect(await port.cancel()).toBe(false);
  await expect(port.exportAll("/tmp/target")).rejects.toMatchObject({code: "invalid_target"});
  expect(invoke).toHaveBeenCalledTimes(2);
});
