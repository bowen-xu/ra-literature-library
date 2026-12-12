import { describe, expect, it } from "vitest";
import { isStoredWordExplanation } from "@research-assistant/core/dictionary";
import {
  createMockDictionaryGateway,
  createMockWordExplanationGateway,
} from "../src/app/runtime/mock/mockDictionaryGateway";

describe("mockDictionaryGateway", () => {
  it("returns curated academic entries with phonetics, translations, definitions, and word forms", async () => {
    const gateway = createMockDictionaryGateway();
    for (const word of ["consciousness", "inference", "logic", "perception", "recognition", "predictive", "interoception", "visual", "concept", "network", "model", "evidence"]) {
      const result = await gateway.lookup(word);
      expect(result.query).toBe(word);
      expect(result.entries.length).toBeGreaterThan(0);
      expect(result.entries[0]!.word).toBe(word);
      expect(result.entries[0]!.phonetic.length).toBeGreaterThan(0);
      expect(result.entries[0]!.translation.length).toBeGreaterThan(0);
      expect(result.entries[0]!.definition.length).toBeGreaterThan(0);
    }
  });

  it("resolves inflected forms back to curated lemmas", async () => {
    const gateway = createMockDictionaryGateway();
    expect((await gateway.lookup("networks")).entries[0]?.word).toBe("network");
    expect((await gateway.lookup("hypotheses")).entries[0]?.word).toBe("hypothesis");
    expect((await gateway.lookup("mapping")).entries[0]?.word).toBe("map");
    expect((await gateway.lookup("“Models,”")).entries[0]?.word).toBe("model");
  });

  it("never fails for arbitrary English words or short phrases and returns a usable fallback gloss", async () => {
    const gateway = createMockDictionaryGateway();
    const unknownWord = await gateway.lookup("epistemology");
    expect(unknownWord.query).toBe("epistemology");
    expect(unknownWord.entries).toHaveLength(1);
    expect(unknownWord.entries[0]!.translation).toContain("epistemology");

    const phrase = await gateway.lookup("predictive coding");
    expect(phrase.query).toBe("predictive coding");
    expect(phrase.entries).toHaveLength(1);
    expect(phrase.entries[0]!.translation).toContain("predictive coding");

    const typo = await gateway.lookup("inferenc");
    expect(typo.entries).toHaveLength(1);
    expect(typo.suggestions?.some(item => item.word === "inference")).toBe(true);
  });

  it("respects AbortSignal cancellation", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(createMockDictionaryGateway().lookup("logic", controller.signal)).rejects.toThrow();
    await expect(
      createMockWordExplanationGateway().explain({ word: "logic", before: "", after: "" }, controller.signal),
    ).rejects.toThrow();
  });

  it("provides contextual word explanations and follow-up replies compatible with WordExplanationStore", async () => {
    const gateway = createMockWordExplanationGateway();
    const context = {
      word: "interoception",
      before: "Embodied agents rely on",
      after: "to maintain homeostasis under uncertainty.",
    };
    const explanation = await gateway.explain(context);
    expect(explanation.translation).toContain("内感受");
    expect(explanation.explanation).toContain("interoception");
    expect(explanation.providerId).toBe("preview-mock");
    expect(explanation.modelId).toBe("preview-reader-v1");

    const storedCandidate = {
      id: "word-exp-1",
      attachmentId: "att-1",
      contentSha256: "a".repeat(64),
      segments: [{ pageIndex: 0, text: "interoception", rects: [{ x: 0.1, y: 0.2, width: 0.1, height: 0.02 }], prefix: "", suffix: "" }],
      context,
      explanation,
    };
    expect(isStoredWordExplanation(storedCandidate)).toBe(true);

    const reply = await gateway.followUp({
      context,
      explanation,
      messages: [{ role: "user", text: "它和外感受有什么区别？" }],
    });
    expect(reply.text).toContain("外感受");
    expect(reply.providerId).toBe("preview-mock");
  });
});
