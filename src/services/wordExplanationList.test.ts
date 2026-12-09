import {afterEach, expect, it, vi} from "vitest";
import type {WordExplanationStore} from "@research-assistant/core/dictionary";
import {configureLiteratureServices, runtimeWordExplanationStore} from "./configureLiteratureServices";
import {createRuntimeLiteraturePort} from "./literatureRuntime";
import {createRuntimeWordExplanationList, createRuntimeWordExplanationStore} from "./wordExplanationList";
import {wordListTransport, wordRecord} from "./wordExplanationList.testSupport";

const releases: (() => void)[] = [];
afterEach(() => {for (const release of releases.splice(0).reverse()) release();});
function selectedList(fixture: ReturnType<typeof wordListTransport>) {
  const list = createRuntimeWordExplanationList(fixture.transport);
  if (!list) throw new Error("expected packaged list");
  return list;
}

it("does not select the packaged list without a package identity", () => {
  const {transport, requestExact} = wordListTransport();
  expect(createRuntimeWordExplanationList({...transport, packageKey: undefined})).toBeUndefined();
  expect(requestExact).not.toHaveBeenCalled();
});

it("keeps the original UTF-8 input check ahead of missing exact transport", async () => {
  const fixture = wordListTransport();
  const {requestExact: _exact, ...transport} = fixture.transport;
  const list = createRuntimeWordExplanationList(transport);
  expect(list).toBeDefined();
  for (const [attachment, hash] of [["é".repeat(65), "a".repeat(64)], ["pdf", "é".repeat(33)]])
    await expect(list?.list(attachment!, hash!)).rejects.toEqual({code: "invalid_input", message: "附件身份无效。"});
  await expect(list?.list("pdf", "a".repeat(64))).rejects.toMatchObject({code: "plugin_transport_unavailable"});
  expect(fixture.request).not.toHaveBeenCalled();
});

it("does not trim, require a nonempty attachment, or add a hex-only hash check", async () => {
  const fixture = wordListTransport(), list = selectedList(fixture);
  await expect(list.list("", "é".repeat(32))).resolves.toEqual([]);
  await expect(list.list("é".repeat(64), " ".repeat(64))).resolves.toEqual([]);
  expect(fixture.requestExact).toHaveBeenNthCalledWith(1, {capability: "dictionary.word-explanations",
    operation: "list_runtime_word_explanations_exact", payload: {attachmentId: "", contentSha256: "é".repeat(32)}});
  expect(fixture.request).not.toHaveBeenCalled();
});

it("projects exact integers to the old renderer view while keeping negative zero and unknown fields", async () => {
  const fixture = wordListTransport([{id: wordRecord.id, attachmentId: "pdf", contentSha256: "a".repeat(64),
    context: {word: "sample", before: "a ", after: " result"},
    explanation: {translation: "样本", explanation: "上下文中的样本。", providerId: "provider", modelId: "model"},
    segments: [{pageIndex: 0n, text: "sample", prefix: "a ", suffix: " result",
      rects: [{x: -0, y: 0n, width: 0.1, height: 0.1}]}],
    extension: {integer: 9007199254740993n, items: [-0, 12n, "\uFEFF"]},
  }]);
  const values = await selectedList(fixture).list("pdf", wordRecord.contentSha256);
  expect(values).toMatchObject([{...wordRecord, segments: [{rects: [{x: -0}]}],
    extension: {integer: 9007199254740992, items: [-0, 12, "\uFEFF"]}}]);
  expect(Object.is(values[0]?.segments[0]?.rects[0]?.x, -0)).toBe(true);
});

it("keeps old renderer shape errors and propagates transport failures without an ordinary retry", async () => {
  const fixture = wordListTransport(null), list = selectedList(fixture);
  await expect(list.list("pdf", wordRecord.contentSha256)).rejects.toThrow("词义解释列表格式无效。");
  fixture.requestExact.mockResolvedValueOnce([{}]);
  await expect(list.list("pdf", wordRecord.contentSha256)).rejects.toThrow("词义解释存储格式无效。");
  const failure = {code: "plugin_operation_unavailable", message: "selected operation unavailable"};
  fixture.requestExact.mockRejectedValueOnce(failure);
  await expect(list.list("pdf", wordRecord.contentSha256)).rejects.toBe(failure);
  expect(fixture.request).not.toHaveBeenCalled();
});

it("uses the original binding lifecycle and captures stable legacy save/remove methods", async () => {
  const old = wordListTransport(), current = wordListTransport();
  const firstSaved: string[] = [], secondSaved: string[] = [];
  const legacy: WordExplanationStore = {list: async () => [], save: async draft => {firstSaved.push(draft.attachmentId); return wordRecord;},
    remove: async record => {firstSaved.push(record.id);}};
  const replacement: WordExplanationStore = {list: async () => [], save: async () => {secondSaved.push("save"); return wordRecord;},
    remove: async () => {secondSaved.push("remove");}};
  const releaseOld = configureLiteratureServices({...createRuntimeLiteraturePort(old.transport), wordExplanations: selectedList(old)});
  releases.push(releaseOld);
  const oldStore = runtimeWordExplanationStore(legacy);
  expect(oldStore).toBe(runtimeWordExplanationStore(replacement));
  if (!oldStore) throw new Error("expected old store");
  releases.push(configureLiteratureServices({...createRuntimeLiteraturePort(current.transport), wordExplanations: selectedList(current)}));
  const currentStore = runtimeWordExplanationStore(replacement);
  releaseOld();
  expect(runtimeWordExplanationStore(legacy)).toBe(currentStore);
  await expect(oldStore.list("pdf", wordRecord.contentSha256)).rejects.toMatchObject({code: "literature_gateway_unavailable"});
  await expect(currentStore?.list("pdf", wordRecord.contentSha256)).resolves.toEqual([]);
  await oldStore.save(wordRecord); await oldStore.remove(wordRecord);
  expect(firstSaved).toEqual(["pdf", wordRecord.id]); expect(secondSaved).toEqual([]);
  expect(old.requestExact).not.toHaveBeenCalled(); expect(current.requestExact).toHaveBeenCalledOnce();
});

it("keeps the old path when the current activation has no explicit word-list override", () => {
  const fixture = wordListTransport();
  releases.push(configureLiteratureServices(createRuntimeLiteraturePort(fixture.transport)));
  const legacy: WordExplanationStore = {list: async () => [], save: async () => wordRecord, remove: async () => undefined};
  expect(runtimeWordExplanationStore(legacy)).toBeUndefined();
});

it("createRuntimeWordExplanationStore routes save and remove via requestExact with requestId and validates delete inputs", async () => {
  const fixture = wordListTransport();
  const store = createRuntimeWordExplanationStore(fixture.transport);
  expect(store).toBeDefined();
  if (!store) return;

  fixture.requestExact.mockResolvedValueOnce(wordRecord);
  const {id: _id, updatedAt: _updatedAt, ...draft} = wordRecord;
  const saved = await store.save(draft);
  expect(saved).toEqual(wordRecord);
  expect(fixture.requestExact).toHaveBeenCalledWith({
    capability: "dictionary.word-explanations",
    operation: "save_runtime_word_explanation_exact",
    payload: {draft},
    requestId: expect.any(String),
  });

  await expect(store.remove({...wordRecord, id: "too-short"})).rejects.toEqual({
    code: "invalid_input",
    message: "词义解释身份无效。",
  });
  expect(fixture.requestExact).toHaveBeenCalledTimes(1);

  fixture.requestExact.mockResolvedValueOnce(null);
  const validId = "b".repeat(64);
  await store.remove({...wordRecord, id: validId});
  expect(fixture.requestExact).toHaveBeenNthCalledWith(2, {
    capability: "dictionary.word-explanations",
    operation: "delete_runtime_word_explanation_exact",
    payload: {id: validId, attachmentId: wordRecord.attachmentId, contentSha256: wordRecord.contentSha256},
    requestId: expect.any(String),
  });
});

it("configureLiteratureServices wires runtime save/remove when provided and falls back to legacy otherwise", async () => {
  const fixture = wordListTransport();
  const store = createRuntimeWordExplanationStore(fixture.transport)!;
  const legacySave = vi.fn(async () => wordRecord);
  const legacyRemove = vi.fn(async () => undefined);
  const legacy: WordExplanationStore = {list: async () => [], save: legacySave, remove: legacyRemove};

  releases.push(configureLiteratureServices({...createRuntimeLiteraturePort(fixture.transport), wordExplanations: store}));
  const wired = runtimeWordExplanationStore(legacy)!;
  fixture.requestExact.mockResolvedValueOnce(wordRecord);
  fixture.requestExact.mockResolvedValueOnce(null);
  const {id: _id, updatedAt: _updatedAt, ...draft} = wordRecord;
  await wired.save(draft);
  await wired.remove({...wordRecord, id: "b".repeat(64)});
  expect(legacySave).not.toHaveBeenCalled();
  expect(legacyRemove).not.toHaveBeenCalled();
  expect(fixture.requestExact).toHaveBeenCalledTimes(2);
});
