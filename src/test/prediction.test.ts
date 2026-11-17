import { describe, expect, it } from "vitest";
import { parsePredictionResponse, PredictionError } from "@/lib/prediction";

describe("prediction response validation", () => {
  it("rejects a response missing a selected task", () => {
    expect(() => parsePredictionResponse({ results: { HIA: { label: "HIA+" } } }, ["HIA", "HOB50"])).toThrow(PredictionError);
  });
  it("rejects a task result without a label", () => {
    expect(() => parsePredictionResponse({ results: { HIA: { probability: 0.9 } } }, ["HIA"])).toThrow(PredictionError);
  });
  it("does not invent confidence when only probability is returned", () => {
    const r = parsePredictionResponse({ results: { HIA: { label: "HIA+", probability: 0.82 } } }, ["HIA"]);
    expect(r.results.HIA?.probability).toBe(0.82);
    expect(r.results.HIA?.confidence).toBeUndefined();
  });
});
