import {expect, it, vi} from "vitest";
import {createRuntimeLiteraturePort} from "./literatureRuntime.testSupport";

const key = "c".repeat(64);
const capabilities = [{id: "literature.concepts", version: 1}];
const run = {id: "run-1", algorithmKind: "concept_evolution", resultCount: 3};

it("sends each analysis as its own write with a request id, and reads a stored run without one", async () => {
  const sent: [string, string | undefined][] = [];
  const invoke = vi.fn(async () => run);
  const port = createRuntimeLiteraturePort(key, capabilities, () => undefined, invoke, (operation, requestId) => sent.push([operation, requestId])).knowledge!;

  expect(await port.analyzeConceptEvolution!("concept-1")).toEqual(run);
  expect(await port.analyzeSharedFoundations!({paperIds: ["paper-1", "paper-2"]})).toEqual(run);
  expect(await port.getConceptAlgorithmRun!("run-1")).toEqual(run);

  expect(sent.map(([operation]) => operation)).toEqual([
    "analyze_runtime_concept_evolution", "analyze_runtime_shared_foundations", "get_runtime_concept_algorithm_run",
  ]);
  // The stored run is one reply of the same write; no second request id is spent on its readback.
  const ids = sent.map(([, requestId]) => requestId);
  expect(ids[2]).toBeUndefined();
  expect(ids[0]).toEqual(expect.stringMatching(/^\S{1,128}$/u));
  expect(ids[1]).toEqual(expect.stringMatching(/^\S{1,128}$/u));
  expect(ids[0]).not.toBe(ids[1]);
  expect(invoke.mock.calls).toEqual([
    ["analyze_runtime_concept_evolution", {packageKey: key, conceptId: "concept-1"}],
    ["analyze_runtime_shared_foundations", {packageKey: key, draft: {paperIds: ["paper-1", "paper-2"]}}],
    ["get_runtime_concept_algorithm_run", {packageKey: key, runId: "run-1"}],
  ]);
});
