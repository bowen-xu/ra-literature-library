/** @vitest-environment happy-dom */
import {act, useState} from "react";
import {createRoot, type Root} from "react-dom/client";
import {afterEach, describe, expect, it, vi} from "vitest";
vi.mock("@research-assistant/workbench-sdk/workspace-state", () => ({
  useWorkspaceState: <T,>(_key: string, initial: T) => useState(initial),
  workspaceStringSet: (value: unknown) => value instanceof Set ? value : new Set<string>(),
}));
import {emptyNalState} from "../../domain/nal/index";
import type {LiteratureItem} from "../../domain/literature/literature";
import {configureLiteratureServices} from "../../services/configureLiteratureServices";
import type {RuntimeLiteraturePort} from "../../services/literatureRuntime";
import {NalSidebar} from "./NalSidebar";
import {useNal, type NalController} from "./useNal";

const samplePaper: LiteratureItem = {
  id: "paper-1",
  itemType: "journalArticle",
  title: "Sample Paper",
  abstractText: "",
  issuedYear: 2026,
  containerTitle: "",
  conferenceName: "",
  proceedingsTitle: "",
  place: "",
  volume: "",
  issue: "",
  pages: "",
  doi: "",
  url: "",
  language: "",
  bibtexKey: "",
  readingStatus: "unread",
  creators: [],
  tags: [],
  attachments: [],
  projectIds: [],
  metadataSources: [],
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
};

const releases: (() => void)[] = [];
const roots: {readonly host: HTMLDivElement; readonly root: Root}[] = [];
afterEach(async () => {
  while (roots.length > 0) {
    const entry = roots.pop()!;
    await act(async () => entry.root.unmount());
    entry.host.remove();
  }
  while (releases.length > 0) releases.pop()?.();
});

function mount() {
  (globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?: boolean}).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  roots.push({host, root});
  return {host, root};
}

function makeController(overrides: Partial<NalController>): NalController {
  return {
    state: emptyNalState(),
    query: undefined,
    outputVariables: undefined,
    setQuery: vi.fn(),
    ready: false,
    loading: false,
    busy: false,
    refresh: vi.fn(async () => true),
    mutate: vi.fn(async () => true),
    vocabulary: [],
    matches: [],
    allowed: new Set(),
    collections: [],
    selectedCollectionId: undefined,
    selectCollection: vi.fn(),
    saveCollection: vi.fn(async () => true),
    removeCollection: vi.fn(async () => true),
    editCollections: vi.fn(async () => true),
    cacheError: undefined,
    ...overrides,
  };
}

describe("NalSidebar and useNal loading lifecycle", () => {
  it("shows a loading status instead of an error while relations are still loading", async () => {
    const {host, root} = mount();
    await act(async () => root.render(<NalSidebar controller={makeController({ready: false, loading: true})} onAnnotate={vi.fn()} />));
    expect(host.textContent).toContain("正在载入关系…");
    expect(host.textContent).not.toContain("关系尚未载入");
    expect(host.querySelector<HTMLButtonElement>('[aria-label="全部文献"]')?.textContent).toContain("—");
  });

  it("shows an error banner with a working retry button when relation loading failed", async () => {
    const {host, root} = mount();
    const refresh = vi.fn(async () => true);
    await act(async () => root.render(<NalSidebar controller={makeController({ready: false, loading: false, refresh})} onAnnotate={vi.fn()} />));
    expect(host.textContent).toContain("关系尚未载入，请刷新重试。");
    const retry = [...host.querySelectorAll("button")].find(b => b.textContent === "重试");
    expect(retry).toBeTruthy();
    await act(async () => retry?.click());
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("reuses the already-loaded full catalog on initial refresh instead of issuing a redundant list call", async () => {
    const list = vi.fn(async () => [samplePaper]);
    const readNal = vi.fn(async () => emptyNalState());
    const readQueries = vi.fn(async () => ({revision: 1, definitions: [], cache: null, legacyImported: true}));
    const saveQueries = vi.fn(async (value: {definitions: readonly never[]; cache: unknown; legacyImported: boolean}) => ({
      revision: 2,
      ...value,
    }));
    releases.push(configureLiteratureServices({
      literature: {list},
      nal: {read: readNal, mutate: vi.fn(), ensureAnnotation: vi.fn()},
      queries: {read: readQueries, save: saveQueries},
    } as unknown as RuntimeLiteraturePort));

    function Harness({items, catalogReady}: {readonly items: readonly LiteratureItem[]; readonly catalogReady: boolean}) {
      const controller = useNal(items, catalogReady, true);
      return <NalSidebar controller={controller} onAnnotate={vi.fn()} />;
    }

    const {host, root} = mount();
    await act(async () => root.render(<Harness items={[]} catalogReady={false} />));
    expect(host.textContent).toContain("正在载入关系…");
    expect(readNal).not.toHaveBeenCalled();

    await act(async () => root.render(<Harness items={[samplePaper]} catalogReady={true} />));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(host.querySelector<HTMLButtonElement>('[aria-label="全部文献"]')?.textContent).toContain("1");
    expect(host.textContent).not.toContain("正在载入关系…");
    expect(host.textContent).not.toContain("关系尚未载入");
    expect(readNal).toHaveBeenCalledTimes(1);
    expect(list).not.toHaveBeenCalled();
  });
});
