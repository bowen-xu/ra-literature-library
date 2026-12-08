// @vitest-environment happy-dom
import {act} from "react";
import {createRoot, type Root} from "react-dom/client";
import {afterEach, beforeEach, expect, it, vi} from "vitest";
import type {StoredWordExplanation, WordExplanationStore} from "@research-assistant/core/dictionary";
import type {PdfPendingSelection} from "../knowledge/PdfSelectionActions";
import {configureLiteratureServices} from "../../services/configureLiteratureServices";
import {createRuntimeLiteraturePort} from "../../services/literatureRuntime";
import {createRuntimeWordExplanationList} from "../../services/wordExplanationList";
import {wordListTransport, wordRecord} from "../../services/wordExplanationList.testSupport";
import {useWordExplanationRecords} from "./useWordExplanationRecords";

const {getStore, feedback} = vi.hoisted(() => ({getStore: vi.fn<() => WordExplanationStore>(), feedback: vi.fn()}));
vi.mock("@research-assistant/workbench-sdk/dictionary", () => ({getWordExplanationStore: getStore}));
vi.mock("@research-assistant/workbench-sdk/feedback", () => ({notify: {error: feedback}}));

let root: Root, container: HTMLDivElement;
let current: ReturnType<typeof useWordExplanationRecords> | undefined;
let legacy: ReturnType<typeof originalStore>;
const releases: (() => void)[] = [];
function originalStore() {
  return {list: vi.fn<WordExplanationStore["list"]>().mockResolvedValue([wordRecord]),
    save: vi.fn<WordExplanationStore["save"]>().mockResolvedValue(wordRecord),
    remove: vi.fn<WordExplanationStore["remove"]>().mockResolvedValue(undefined)};
}
function Consumer({id = "pdf", supplied}: {readonly id?: string; readonly supplied?: WordExplanationStore}) {
  current = useWordExplanationRecords(id, wordRecord.contentSha256, supplied);
  return <output>{current.records.map(record => record.id).join(",")}</output>;
}
function currentView() {
  if (!current) throw new Error("reader hook not mounted");
  return current;
}
function select(fixture: ReturnType<typeof wordListTransport>) {
  const wordExplanations = createRuntimeWordExplanationList(fixture.transport);
  if (!wordExplanations) throw new Error("expected packaged list");
  releases.push(configureLiteratureServices({...createRuntimeLiteraturePort(fixture.transport), wordExplanations}));
}
beforeEach(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
  current = undefined; legacy = originalStore(); getStore.mockReset().mockReturnValue(legacy); feedback.mockReset();
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount()); container.remove();
  for (const release of releases.splice(0).reverse()) release();
});

it.each(["browser", "preview", "old-package"]) ("keeps the actual Reader hook on its original %s store", async mode => {
  const fixture = wordListTransport();
  if (mode === "preview") {
    const wordExplanations = createRuntimeWordExplanationList({...fixture.transport, packageKey: undefined});
    expect(wordExplanations).toBeUndefined();
    releases.push(configureLiteratureServices(undefined));
  } else if (mode === "old-package") releases.push(configureLiteratureServices(createRuntimeLiteraturePort(fixture.transport)));
  await act(async () => root.render(<Consumer />));
  expect(container.textContent).toBe(wordRecord.id);
  expect(legacy.list).toHaveBeenCalledExactlyOnceWith("pdf", wordRecord.contentSha256);
  expect(fixture.requestExact).not.toHaveBeenCalled();
});

it("uses the explicitly selected list in the actual hook and preserves captured save/remove owners", async () => {
  const fixture = wordListTransport([]); select(fixture);
  await act(async () => root.render(<Consumer />));
  expect(fixture.requestExact).toHaveBeenCalledOnce(); expect(legacy.list).not.toHaveBeenCalled();
  const other = originalStore(); getStore.mockReturnValue(other);
  await act(async () => root.render(<Consumer />));
  expect(fixture.requestExact).toHaveBeenCalledOnce();
  const segment = wordRecord.segments[0];
  if (!segment) throw new Error("expected selection segment");
  const selection: PdfPendingSelection = {...segment, pageLabel: "1", pageIndex: 0,
    segments: [{...segment, pageLabel: "1"}], popupPageIndex: 0, popupRect: {x: 0, y: 0, width: 0.1, height: 0.1}};
  await act(async () => currentView().save(selection, wordRecord.explanation));
  expect(container.textContent).toBe(wordRecord.id);
  await act(async () => currentView().remove(wordRecord));
  expect(container.textContent).toBe("");
  expect(legacy.save).toHaveBeenCalledOnce(); expect(legacy.remove).toHaveBeenCalledExactlyOnceWith(wordRecord);
  expect(other.save).not.toHaveBeenCalled(); expect(other.remove).not.toHaveBeenCalled();
});

it("does not fall back after a selected package fails and still gives an explicitly supplied store priority", async () => {
  const fixture = wordListTransport(), failure = new Error("selected list failed");
  fixture.requestExact.mockRejectedValue(failure); select(fixture);
  await act(async () => root.render(<Consumer />));
  expect(feedback).toHaveBeenCalledExactlyOnceWith(failure.message);
  expect(legacy.list).not.toHaveBeenCalled(); expect(fixture.request).not.toHaveBeenCalled();
  const supplied = originalStore();
  await act(async () => root.render(<Consumer supplied={supplied} />));
  expect(container.textContent).toBe(wordRecord.id);
  expect(supplied.list).toHaveBeenCalledOnce(); expect(fixture.requestExact).toHaveBeenCalledOnce();
});

it("drops an old attachment's delayed list when the production hook changes source identity", async () => {
  let finish: ((records: readonly StoredWordExplanation[]) => void) | undefined;
  legacy.list.mockImplementationOnce(() => new Promise(resolve => {finish = resolve;}));
  legacy.list.mockResolvedValueOnce([{...wordRecord, id: "new-word", attachmentId: "other-pdf"}]);
  await act(async () => root.render(<Consumer />));
  await act(async () => root.render(<Consumer id="other-pdf" />));
  expect(container.textContent).toBe("new-word");
  await act(async () => finish?.([wordRecord]));
  expect(container.textContent).toBe("new-word");
});
