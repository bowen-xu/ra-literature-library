// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it } from "vitest";
import { decodeStructuredResource } from "@research-assistant/core/structured-resources";
import { decodeReferenceRecords } from "../../src/services/referenceRecordDecoders";
import { createMockStructuredResources } from "../src/app/runtime/mock/mockStructuredResources";
import { assertMockStructuredContent } from "../src/app/runtime/mock/mockStructuredReview";
import { previewLiteratureFixtures, seedPreviewLiterature } from "../src/app/runtime/mock/previewLiteratureFixtures";

function createMemoryStorage(): Storage {
  const entries = new Map<string, string>();
  return {
    get length() { return entries.size; },
    key: index => [...entries.keys()][index] ?? null,
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => { entries.set(key, value); },
    removeItem: key => { entries.delete(key); },
    clear: () => { entries.clear(); },
  };
}

let storage: Storage;
beforeEach(() => { storage = createMemoryStorage(); });
afterEach(() => { storage.clear(); });

it("seeds portrait, structured reading, sources, and references for all preview sample papers", async () => {
  seedPreviewLiterature(storage);
  const gateway = createMockStructuredResources(storage);

  const rawReferences = storage.getItem("research-assistant.reference-records.v1");
  expect(rawReferences).not.toBeNull();
  const decodedReferences = decodeReferenceRecords(JSON.parse(rawReferences!));
  expect(decodedReferences).toBeDefined();

  for (const fixture of previewLiteratureFixtures) {
    const paperId = fixture.item.id;
    const resources = await gateway.list(paperId);
    const portrait = resources.find(resource => resource.kind === "portrait");
    const reading = resources.find(resource => resource.kind === "structuredReading");
    const template = resources.find(resource => resource.kind === "readingTemplate");

    expect(portrait).toBeDefined();
    expect(reading).toBeDefined();
    expect(template).toBeDefined();
    expect(portrait!.revision).toBe(1);
    expect(reading!.revision).toBe(1);
    expect(template!.revision).toBe(1);
    expect(reading!.templateRef).toEqual({ resourceId: template!.id, revision: template!.revision });

    decodeStructuredResource(portrait);
    decodeStructuredResource(reading);
    decodeStructuredResource(template);
    assertMockStructuredContent("portrait", portrait!.content);
    assertMockStructuredContent("structuredReading", reading!.content);
    assertMockStructuredContent("readingTemplate", template!.content);

    const hbsSnapshot = await gateway.hbs.read(reading!.id) as { version: number; saved: unknown; baseline: unknown };
    expect(hbsSnapshot.version).toBe(1);
    expect(hbsSnapshot.saved).toEqual(reading!.content);
    expect(hbsSnapshot.baseline).toEqual(reading!.content);

    const readingSources = await gateway.getSources(reading!.id);
    expect(readingSources.length).toBeGreaterThan(0);
    expect(readingSources.every(source => source.ownerId === paperId && source.attachmentId === fixture.item.attachments[0]!.id)).toBe(true);

    const refsForPaper = decodedReferences!.filter(record => record.citingPaperId === paperId);
    expect(refsForPaper.length).toBeGreaterThanOrEqual(2);
  }
});

it("preserves existing user edits on reload once seeded", async () => {
  seedPreviewLiterature(storage);
  const first = createMockStructuredResources(storage);
  const visionId = previewLiteratureFixtures[0]!.item.id;
  const reading = (await first.list(visionId)).find(resource => resource.kind === "structuredReading")!;

  await first.review({
    resourceId: reading.id,
    expectedRevision: reading.revision,
    action: "clear",
    requestId: "user-clear-1",
  });

  const second = createMockStructuredResources(storage);
  const afterReload = (await second.list(visionId)).find(resource => resource.kind === "structuredReading")!;
  expect(afterReload.content).toBeNull();
  expect(afterReload.revision).toBe(2);
});
