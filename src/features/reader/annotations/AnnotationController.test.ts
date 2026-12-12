// @vitest-environment happy-dom

import type { ReadingNoteBlock } from "@research-assistant/core/notes";
import { NotesGatewayError, type NotesGateway } from "@research-assistant/data/notes";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AnnotationController } from "./AnnotationController";

const recovered = vi.hoisted(() => vi.fn());
vi.mock("@research-assistant/workbench-sdk/note-resources", () => ({stageRecoveredNoteDocument: recovered}));

function note(overrides: Partial<ReadingNoteBlock> = {}): ReadingNoteBlock {
  return {
    id: "note-1" as ReadingNoteBlock["id"],
    noteType: "annotation",
    body: "before",
    color: "#f4cf65",
    status: "active",
    isFavorite: false,
    revision: 0,
    source: {
      anchorId: "anchor-1",
      paperId: "paper-1",
      paperTitle: "Paper",
      attachmentId: "attachment-1",
      contentSha256: "a".repeat(64),
      pageIndex: 2,
      rects: [],
      quoteExact: "quote",
      quotePrefix: "",
      quoteSuffix: "",
      state: "exact",
    },
    projectIds: [],
    tagIds: [],
    createdAt: "2026-08-05T00:00:00.000Z",
    updatedAt: "2026-08-05T00:00:00.000Z",
    ...overrides,
  };
}

function gateway(initial = note()): NotesGateway {
  return {
    listReadingNotes: vi.fn().mockImplementation(async (query) => initial.status === (query?.status ?? "active") ? [initial] : []),
    getReadingNote: vi.fn().mockResolvedValue(initial),
    createReadingNote: vi.fn().mockImplementation(async () => initial),
    updateReadingNote: vi.fn().mockImplementation(async (request) => note({
      body: initial.body,
      color: request.color ?? initial.color,
      revision: request.expectedRevision + 1,
    })),
    setReadingNoteStatus: vi.fn().mockImplementation(async (request) => note({
      status: request.status,
      revision: request.expectedRevision + 1,
    })),
  } as unknown as NotesGateway;
}

describe("AnnotationController", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("keeps an optimistic local change dirty until the debounced save commits", async () => {
    const notes = gateway();
    const committed = vi.fn();
    const controller = new AnnotationController({ gateway: notes, onCommitted: committed });
    await controller.load("paper-1", "attachment-1");
    expect(controller.update(note().id, { color: "#123456" })).toBe(true);
    expect(controller.getSnapshot()).toMatchObject({ saveState: "dirty", annotations: [{ color: "#123456" }] });
    vi.advanceTimersByTime(349);
    expect(notes.updateReadingNote).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(notes.updateReadingNote).toHaveBeenCalledWith(expect.objectContaining({ color: "#123456", expectedRevision: 0 }));
    expect(controller.getSnapshot().saveState).toBe("saved");
    expect(committed).toHaveBeenCalledOnce();
  });

  it("forces continuous edits through the maximum wait", async () => {
    const notes = gateway();
    const controller = new AnnotationController({ gateway: notes, debounceMs: 350, maximumWaitMs: 2_000 });
    await controller.load("paper-1", "attachment-1");
    for (let elapsed = 0; elapsed < 2_000; elapsed += 300) {
      controller.update(note().id, { color: `#${elapsed.toString(16).padStart(6, "0")}` });
      await vi.advanceTimersByTimeAsync(300);
    }
    expect(notes.updateReadingNote).toHaveBeenCalled();
  });

  it("rebases edits made during an in-flight save instead of dropping them", async () => {
    let resolveFirst: ((value: ReadingNoteBlock) => void) | undefined;
    const notes = gateway();
    vi.mocked(notes.updateReadingNote)
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockImplementationOnce(async (request) => note({ color: request.color ?? "#f4cf65", revision: request.expectedRevision + 1 }));
    const controller = new AnnotationController({ gateway: notes });
    await controller.load("paper-1", "attachment-1");
    controller.update(note().id, { color: "#111111" });
    const firstFlush = controller.flush();
    await Promise.resolve();
    controller.update(note().id, { color: "#222222" });
    resolveFirst?.(note({ color: "#111111", revision: 1 }));
    await firstFlush;
    expect(controller.getSnapshot()).toMatchObject({ saveState: "dirty", annotations: [{ color: "#222222" }] });
    await vi.advanceTimersByTimeAsync(350);
    expect(notes.updateReadingNote).toHaveBeenLastCalledWith(expect.objectContaining({
      color: "#222222",
      expectedRevision: 1,
    }));
    expect(controller.getSnapshot().saveState).toBe("saved");
  });

  it("keeps failed and conflicted mutations dirty and retryable", async () => {
    const notes = gateway();
    vi.mocked(notes.updateReadingNote)
      .mockRejectedValueOnce(new Error("disk busy"))
      .mockRejectedValueOnce(new NotesGatewayError("revision_conflict", "stale", 3))
      .mockResolvedValueOnce(note({ color: "#123456", revision: 1 }));
    const controller = new AnnotationController({ gateway: notes });
    await controller.load("paper-1", "attachment-1");
    controller.update(note().id, { color: "#123456" });
    await controller.flush();
    expect(controller.getSnapshot()).toMatchObject({ saveState: "failed", error: "disk busy" });
    expect(controller.getSnapshot().dirtyIds.has(note().id)).toBe(true);
    await controller.retry();
    expect(controller.getSnapshot().saveState).toBe("conflict");
    vi.mocked(notes.getReadingNote).mockResolvedValueOnce(note({ color: "#abcdef", revision: 3 }));
    await controller.retry();
    expect(controller.getSnapshot().saveState).toBe("saved");
    expect(notes.updateReadingNote).toHaveBeenLastCalledWith(expect.objectContaining({ expectedRevision: 3 }));
  });

  it("undoes and redoes annotation transactions without rewriting global note history", async () => {
    const notes = gateway();
    const controller = new AnnotationController({ gateway: notes });
    await controller.load("paper-1", "attachment-1");
    controller.update(note().id, { color: "#123456" });
    await controller.flush();
    expect(await controller.undo()).toBe(true);
    expect(controller.getSnapshot().annotations[0]?.color).toBe("#f4cf65");
    expect(await controller.redo()).toBe(true);
    expect(controller.getSnapshot().annotations[0]?.color).toBe("#123456");
  });

  it("makes read-only, unavailable-source, and trash command boundaries explicit", async () => {
    const unavailable = note({ source: { ...note().source, state: "unavailable" } });
    const controller = new AnnotationController({ gateway: gateway(unavailable), readOnly: true });
    await controller.load("paper-1", "attachment-1");
    expect(controller.update(unavailable.id, { color: "#000000" })).toBe(false);
    expect(controller.commandAvailability(unavailable.id)).toEqual({
      canUpdate: false,
      canTrash: false,
      canRestore: false,
      canNavigate: false,
    });
  });

  it("keeps one selected annotation while preserving whether page or sidebar selected it", async () => {
    const controller = new AnnotationController({ gateway: gateway() });
    await controller.load("paper-1", "attachment-1");
    controller.select(note().id, "page");
    expect(controller.getSnapshot().selected).toEqual({ id: note().id, origin: "page" });
    controller.select(note().id, "sidebar");
    expect(controller.getSnapshot().selected).toEqual({ id: note().id, origin: "sidebar" });
  });

  it("keeps a trashed annotation available for local undo and restore", async () => {
    const notes = gateway();
    const controller = new AnnotationController({ gateway: notes });
    await controller.load("paper-1", "attachment-1");
    expect(controller.setStatus(note().id, "trashed")).toBe(true);
    await controller.flush();
    expect(controller.getSnapshot().annotations[0]?.status).toBe("trashed");
    expect(controller.commandAvailability(note().id).canRestore).toBe(true);
    expect(controller.setStatus(note().id, "active")).toBe(true);
    await controller.flush();
    expect(controller.getSnapshot().annotations[0]?.status).toBe("active");
  });

  it("refuses to dispose while dirty mutations still fail to save", async () => {
    const notes = gateway();
    vi.mocked(notes.updateReadingNote).mockRejectedValue(new Error("offline"));
    const controller = new AnnotationController({ gateway: notes });
    await controller.load("paper-1", "attachment-1");
    controller.update(note().id, { color: "#999999" });
    await expect(controller.close()).rejects.toThrow("offline");
    expect(controller.getSnapshot().dirtyIds.has(note().id)).toBe(true);
  });

  it("restores a stashed annotation edit and resumes autosave at the recorded base revision", async () => {
    const notes = gateway();
    const controller = new AnnotationController({ gateway: notes });
    await controller.load("paper-1", "attachment-1");
    expect(controller.restoreRecoveryDrafts([{
      id: note().id,
      baseRevision: 0,
      color: "#123456",
      status: "active",
    }])).toEqual({ restored: 1, conflicts: 0, missing: 0, missingDrafts: [] });
    expect(controller.getSnapshot()).toMatchObject({ saveState: "dirty", annotations: [{ color: "#123456" }] });
    expect(controller.getRecoveryDrafts()).toEqual([expect.objectContaining({ color: "#123456", baseRevision: 0 })]);
    await vi.advanceTimersByTimeAsync(350);
    expect(notes.updateReadingNote).toHaveBeenCalledWith(expect.objectContaining({ color: "#123456", expectedRevision: 0 }));
  });

  it("keeps a recovered edit conflicted when the database revision has moved", async () => {
    const current = note({ revision: 3, color: "#abcdef" });
    const notes = gateway(current);
    const controller = new AnnotationController({ gateway: notes });
    await controller.load("paper-1", "attachment-1");
    expect(controller.restoreRecoveryDrafts([{
      id: current.id,
      baseRevision: 1,
      color: "#fedcba",
      status: "active",
    }])).toEqual({ restored: 1, conflicts: 1, missing: 0, missingDrafts: [] });
    expect(controller.getSnapshot()).toMatchObject({ saveState: "conflict", annotations: [{ color: "#fedcba" }] });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(notes.updateReadingNote).not.toHaveBeenCalled();
  });

  it("converts a legacy annotation body to a Core note document before staging", async () => {
    const current = note({pageId: "page-1" as ReadingNoteBlock["pageId"]});
    const controller = new AnnotationController({gateway: gateway(current)});
    await controller.load("paper-1", "attachment-1");
    controller.restoreRecoveryDrafts([{id: current.id, baseRevision: 2, color: current.color, status: "active", body: "旧正文\n第二行"}]);
    expect(recovered).toHaveBeenCalledWith("page-1", 2, expect.objectContaining({pageId: "page-1", blocks: [
      expect.objectContaining({content: {kind: "inline", items: [{type: "text", text: "旧正文", styles: []}]}}),
      expect.objectContaining({content: {kind: "inline", items: [{type: "text", text: "第二行", styles: []}]}}),
    ]}));
    controller.dispose();
  });
  it("keeps the existing PDF conflict message when the shared recovery slot is occupied", async () => {
    const current = note({pageId: "page-1" as ReadingNoteBlock["pageId"]});
    const controller = new AnnotationController({gateway: gateway(current)});
    await controller.load("paper-1", "attachment-1");
    const conflict = new Error("generic"); conflict.name = "NoteRecoveryConflictError";
    recovered.mockImplementationOnce(() => {throw conflict;});
    expect(() => controller.restoreRecoveryDrafts([{id: current.id, baseRevision: 2, color: current.color, status: "active", body: "正文"}]))
      .toThrow("已有另一份旧批注恢复文档，原 PDF 草稿已保留");
    controller.dispose();
  });
});

it("PDF undo and redo change metadata without replaying an old document body", async () => {
  let persisted = note();
  const notes = gateway();
  vi.mocked(notes.listReadingNotes).mockImplementation(async query => persisted.status === (query?.status ?? "active") ? [persisted] : []);
  vi.mocked(notes.updateReadingNote).mockImplementation(async request => {
    expect(request).not.toHaveProperty("body");
    persisted = { ...persisted, color: request.color ?? persisted.color, revision: request.expectedRevision + 1 };
    return persisted;
  });
  const controller = new AnnotationController({ gateway: notes });
  await controller.load("paper-1", "attachment-1");
  controller.update(persisted.id, { color: "#123456" }); await controller.flush();
  persisted = { ...persisted, body: "Later document input", revision: persisted.revision + 1 };
  await controller.load("paper-1", "attachment-1");
  await controller.undo(); expect(persisted.body).toBe("Later document input"); expect(persisted.color).toBe(note().color);
  await controller.redo(); expect(persisted.body).toBe("Later document input"); expect(persisted.color).toBe("#123456");
  controller.dispose();
});

it("preserves positional metadata in undo and recovery without copying document content", async () => {
  const { readingNoteSourceAt } = await import("@research-assistant/core/notes");
  vi.useFakeTimers();
  try {
    const origin = { x: .2, y: .3, width: .00001, height: .00001 }, target = { ...origin, x: .6 };
    const initial = note({ source: { ...note().source, quoteExact: "", rects: [origin] } });
    const notes = gateway(initial);
    vi.mocked(notes.updateReadingNote).mockImplementation(async request => ({ ...initial, revision: request.expectedRevision + 1, source: request.position ? readingNoteSourceAt(initial.source, request.position) : initial.source }));
    const controller = new AnnotationController({ gateway: notes }); await controller.load("paper-1", "attachment-1");
    expect(controller.update(initial.id, { position: target })).toBe(true);
    expect(controller.getRecoveryDrafts()[0]).toMatchObject({ position: target });
    expect(controller.getRecoveryDrafts()[0]).not.toHaveProperty("body");
    await controller.flush();
    expect(notes.updateReadingNote).toHaveBeenLastCalledWith({ id: initial.id, color: initial.color, position: target, expectedRevision: 0 });
    await controller.undo(); await controller.flush();
    expect(controller.getSnapshot().annotations[0]?.source.rects).toEqual([origin]);
    const restored = new AnnotationController({ gateway: notes }); await restored.load("paper-1", "attachment-1");
    restored.restoreRecoveryDrafts([{ id: initial.id, color: initial.color, status: "active", baseRevision: 0, position: target }]);
    expect(restored.getSnapshot().annotations[0]?.source.rects).toEqual([target]);
    controller.dispose(); restored.dispose();
  } finally { vi.useRealTimers(); }
});

it("allows moving area highlights and undoing their position", async () => {
  const { readingNoteSourceAt } = await import("@research-assistant/core/notes");
  const origin = { x: 0.1, y: 0.15, width: 0.3, height: 0.2 };
  const target = { x: 0.45, y: 0.5, width: 0.3, height: 0.2 };
  const initial = note({
    noteType: "highlight",
    source: { ...note().source, quoteExact: "区域框选（第 1 页）", rects: [origin] },
  });
  const notes = gateway(initial);
  vi.mocked(notes.updateReadingNote).mockImplementation(async (request) => ({
    ...initial,
    revision: request.expectedRevision + 1,
    source: request.position ? readingNoteSourceAt(initial.source, request.position) : initial.source,
  }));
  const controller = new AnnotationController({ gateway: notes });
  await controller.load("paper-1", "attachment-1");
  expect(controller.update(initial.id, { position: target })).toBe(true);
  await controller.flush();
  expect(notes.updateReadingNote).toHaveBeenLastCalledWith({
    id: initial.id,
    color: initial.color,
    position: target,
    expectedRevision: 0,
  });
  expect(controller.getSnapshot().annotations[0]?.source.rects).toEqual([target]);
  await controller.undo();
  await controller.flush();
  expect(controller.getSnapshot().annotations[0]?.source.rects).toEqual([origin]);
  controller.dispose();
});

it("handles consecutive and overlapping area moves without stale revision conflicts or stale load rollbacks", async () => {
  const { readingNoteSourceAt } = await import("@research-assistant/core/notes");
  const rect0 = { x: 0.1, y: 0.1, width: 0.25, height: 0.2 };
  const rect1 = { x: 0.2, y: 0.2, width: 0.25, height: 0.2 };
  const rect2 = { x: 0.35, y: 0.3, width: 0.25, height: 0.2 };
  const rect3 = { x: 0.5, y: 0.4, width: 0.25, height: 0.2 };
  let persisted = note({
    noteType: "highlight",
    revision: 0,
    source: { ...note().source, quoteExact: "区域框选（第 1 页）", rects: [rect0] },
  });
  const notes = gateway(persisted);
  vi.mocked(notes.updateReadingNote).mockImplementation(async (request) => {
    if (request.expectedRevision !== persisted.revision) {
      throw new NotesGatewayError("revision_conflict", `笔记已更新，当前版本为 ${persisted.revision}`, persisted.revision);
    }
    persisted = {
      ...persisted,
      revision: persisted.revision + 1,
      ...(request.color === undefined ? {} : { color: request.color }),
      ...(request.position === undefined ? {} : { source: readingNoteSourceAt(persisted.source, request.position) }),
    };
    return persisted;
  });
  vi.mocked(notes.getReadingNote).mockImplementation(async () => persisted);

  const controller = new AnnotationController({ gateway: notes });
  await controller.load("paper-1", "attachment-1");

  // 1. Change color (rev 0 -> 1), then move twice back-to-back (rev 1 -> 2 -> 3)
  expect(controller.update(persisted.id, { color: "#e88484" })).toBe(true);
  await controller.flush(persisted.id);
  expect(controller.update(persisted.id, { position: rect1 })).toBe(true);
  const firstMove = controller.flush(persisted.id);
  expect(controller.update(persisted.id, { position: rect2 })).toBe(true);
  const secondMove = controller.flush(persisted.id);
  await Promise.all([firstMove, secondMove]);
  expect(controller.getSnapshot().saveState).toBe("saved");
  expect(persisted.revision).toBe(3);
  expect(persisted.source.rects).toEqual([rect2]);

  // 2. Stale in-flight load returning an older revision must not roll back revision 3 -> 1
  let resolveStaleLoad: ((value: readonly ReadingNoteBlock[]) => void) | undefined;
  vi.mocked(notes.listReadingNotes)
    .mockImplementationOnce(() => new Promise((resolve) => { resolveStaleLoad = resolve; }))
    .mockResolvedValueOnce([]);
  const staleLoad = controller.load("paper-1", "attachment-1");
  expect(controller.update(persisted.id, { position: rect3 })).toBe(true);
  await controller.flush(persisted.id);
  expect(persisted.revision).toBe(4);
  resolveStaleLoad?.([{ ...persisted, revision: 1, source: readingNoteSourceAt(persisted.source, rect1) }]);
  await staleLoad;
  expect(controller.getSnapshot().annotations[0]?.revision).toBe(4);
  expect(controller.getSnapshot().annotations[0]?.source.rects).toEqual([rect3]);

  // 3. External edit bumps revision (e.g. note document saved 4 -> 5), retry preserves moved position
  persisted = { ...persisted, revision: 5 };
  expect(controller.update(persisted.id, { position: rect0 })).toBe(true);
  await controller.flush(persisted.id);
  expect(controller.getSnapshot().saveState).toBe("conflict");
  await controller.retry();
  expect(controller.getSnapshot().saveState).toBe("saved");
  expect(persisted.revision).toBe(6);
  expect(persisted.source.rects).toEqual([rect0]);
  controller.dispose();
});
