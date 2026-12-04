import {expect, it, vi} from "vitest";
import type {ConceptIdentityEvent, ConceptMergeDraft, ConceptMergeImpact, ConceptSplitDraft} from "@research-assistant/core/knowledge";
import {createRuntimeLiteraturePort} from "./literatureRuntime.testSupport";

const key = "c".repeat(64);
const capabilities = [{id: "literature.concepts", version: 1}];
const survivor = {id: "concept-1", label: "Entanglement", revision: 3n, termCount: 1n, definitionCount: 0n, sourceCount: 2n};
const source = {...survivor, id: "concept-2", label: "Entanglement (old)", revision: 1n};
const draft: ConceptMergeDraft = {survivorId: "concept-1", survivorExpectedRevision: 3n, sources: [{id: "concept-2", expectedRevision: 1n}], rationale: " same notion "};
const split: ConceptSplitDraft = {mergeEventId: "event-1", sourceConceptIds: ["concept-2"], rationale: " undone "};
const impact: ConceptMergeImpact = {survivor, sources: [source], affectedRelationIds: ["relation-1"]};
const event: ConceptIdentityEvent = {
  id: "event-1", operation: "merge", survivor, sources: [source], affectedRelationIds: ["relation-1"], activeSourceIds: ["concept-2"], rationale: "same notion",
  createdAt: "2026-12-04T10:00:00.000Z",
};

it("routes a merge preview and the event list to the read operation, and a merge or a split to the write with a request id", async () => {
  const sent: [string, string | undefined][] = [];
  const invoke = vi.fn(async (operation: string, args: Record<string, unknown>) => {
    const request = args.request as {kind: string};
    if (operation === "read_runtime_concept_identity") return request.kind === "list" ? {kind: "events", events: [event]} : {kind: "impact", impact};
    return {kind: "event", event};
  });
  const port = createRuntimeLiteraturePort(key, capabilities, () => undefined, invoke, (operation, requestId) => sent.push([operation, requestId])).knowledge!;

  expect(await port.previewConceptMerge!(draft)).toEqual(impact);
  expect(await port.mergeConcepts!(draft)).toEqual(event);
  expect(await port.splitConcepts!(split)).toEqual(event);
  expect(await port.listConceptIdentityEvents!()).toEqual([event]);

  expect(sent.map(([operation]) => operation)).toEqual([
    "read_runtime_concept_identity", "apply_runtime_concept_identity", "apply_runtime_concept_identity", "read_runtime_concept_identity",
  ]);
  // Only the two writes carry a request id; each one is its own.
  const ids = sent.map(([, requestId]) => requestId);
  expect(ids.slice(0, 1).concat(ids.slice(3))).toEqual([undefined, undefined]);
  expect(ids[1]).toEqual(expect.stringMatching(/^\S{1,128}$/u));
  expect(ids[2]).toEqual(expect.stringMatching(/^\S{1,128}$/u));
  expect(ids[1]).not.toBe(ids[2]);
  expect(invoke.mock.calls).toEqual([
    ["read_runtime_concept_identity", {packageKey: key, request: {kind: "preview", draft}}],
    ["apply_runtime_concept_identity", {packageKey: key, request: {kind: "merge", draft}}],
    ["apply_runtime_concept_identity", {packageKey: key, request: {kind: "split", draft: split}}],
    ["read_runtime_concept_identity", {packageKey: key, request: {kind: "list"}}],
  ]);
});

it("reports a reply of another kind than the request asked for", async () => {
  const port = createRuntimeLiteraturePort(key, capabilities, () => undefined, async () => ({kind: "events", events: []})).knowledge!;
  await expect(port.previewConceptMerge!(draft)).rejects.toMatchObject({code: "plugin_host_response_mismatch"});
});
