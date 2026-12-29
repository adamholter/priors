import { describe, expect, it } from "vitest";
import type { Snapshot } from "../../src/data/types";
import { applyLaunchClaims, LAUNCH_CLAIMS, type LaunchClaim } from "./launch-claims";

const claim: LaunchClaim = {
  model: "Gemini 4 Carbon",
  effort: "high",
  releaseDate: "2026-10-28",
  by: "Google",
  url: "https://example.com",
  published: "2026-10-28",
  scores: { "board-a": 50, "board-b": 70, "board-c": 1 },
};
const snapshot = (): Snapshot => ({
  version: 1,
  date: "2026-10-28",
  generatedAt: "",
  labs: [],
  series: [],
  sources: [],
  models: [{ id: "gemini-4", name: "Gemini 4 Argon", labId: "google", kind: "llm", reasoning: true, aliases: [] }],
  variants: [{ id: "gemini-4@high", modelId: "gemini-4", effort: "high" }],
  benchmarks: ["board-a", "board-b"].map((id) => ({
    id,
    name: id,
    sourceId: id,
    url: "",
    description: "",
    unit: "percent",
    higherIsBetter: true,
    category: "coding",
    defaultWeight: 0,
    eligibleForDefault: true,
  })),
  observations: [{ benchmarkId: "board-a", variantId: "gemini-4@high", value: 40, observedAt: "", sourceUrl: "" }],
});

describe("launch claims", () => {
  it("fills tracked boards for a model nobody has listed, as its own model, never the sibling's", () => {
    const s = snapshot();
    const r = applyLaunchClaims(s, "2026-10-28", [claim]);
    expect(r.added).toEqual(["Gemini 4 Carbon board-a", "Gemini 4 Carbon board-b"]);
    expect(r.untracked).toEqual(["Gemini 4 Carbon board-c"]);
    expect(s.models.find((m) => m.id === "gemini-4-carbon")).toMatchObject({
      name: "Gemini 4 Carbon",
      labId: "google",
      releaseDate: "2026-10-28",
    });
    expect(s.observations.filter((o) => o.variantId === "gemini-4-carbon@high").map((o) => o.value)).toEqual([50, 70]);
    expect(s.observations.find((o) => o.variantId === "gemini-4@high")?.value).toBe(40);
  });
  it("steps aside on any board that lists the model, at any effort", () => {
    const s = snapshot();
    s.variants.push({ id: "gemini-4-carbon@medium", modelId: "gemini-4-carbon", effort: "medium" });
    s.observations.push({
      benchmarkId: "board-b",
      variantId: "gemini-4-carbon@medium",
      value: 66,
      observedAt: "",
      sourceUrl: "",
    });
    const r = applyLaunchClaims(s, "2026-10-28", [claim]);
    expect(r.replaced).toEqual(["Gemini 4 Carbon board-b"]);
    expect(s.observations.filter((o) => o.benchmarkId === "board-b").map((o) => o.value)).toEqual([66]);
  });
  it("labels the figure self-reported, and dates a model another source created without a date", () => {
    const s = snapshot();
    s.models.push({
      id: "gemini-4-carbon",
      name: "Gemini 4 Carbon",
      labId: "google",
      kind: "llm",
      reasoning: true,
      aliases: [],
    });
    applyLaunchClaims(s, "2026-10-28", [claim]);
    expect(s.models.find((m) => m.id === "gemini-4-carbon")!.releaseDate).toBe("2026-10-28");
    expect(s.observations.at(-1)!.note).toContain("self-reported");
  });
  it("says a figure is the board's own when the board posted it before its data did", () => {
    const s = snapshot();
    applyLaunchClaims(s, "2026-10-28", [{ ...claim, by: "Arena", fromBoard: true }]);
    expect(s.observations.at(-1)!.note).toMatch(/^Arena's own launch figure/);
    expect(s.observations.at(-1)!.note).not.toContain("self-reported");
  });
  it("does not double a claim carried from the last snapshot", () => {
    const s = snapshot();
    applyLaunchClaims(s, "2026-10-28", [claim]);
    applyLaunchClaims(s, "2026-10-29", [claim]);
    expect(s.observations.filter((o) => o.variantId === "gemini-4-carbon@high")).toHaveLength(2);
  });
  it("takes a model's figures at every effort the lab charted, and still doesn't double them on the next run", () => {
    const s = snapshot();
    const at = (effort: LaunchClaim["effort"], v: number): LaunchClaim => ({
      ...claim,
      effort,
      scores: { "board-b": v },
    });
    const efforts = [at("low", 40), at("high", 70), at("max", 72)];
    applyLaunchClaims(s, "2026-10-28", efforts);
    applyLaunchClaims(s, "2026-10-29", efforts);
    expect(s.observations.filter((o) => o.benchmarkId === "board-b").map((o) => [o.variantId, o.value])).toEqual([
      ["gemini-4-carbon@low", 40],
      ["gemini-4-carbon@high", 70],
      ["gemini-4-carbon@max", 72],
    ]);
  });
  it("with fillEfforts, fills only the efforts a board hasn't listed yet", () => {
    const s = snapshot();
    // The board has the model at max only (a cost rolled out effort by effort).
    s.observations.push({
      benchmarkId: "board-b",
      variantId: "gemini-4-carbon@max",
      value: 1.01,
      observedAt: "",
      sourceUrl: "",
    });
    s.variants.push({ id: "gemini-4-carbon@max", modelId: "gemini-4-carbon", effort: "max" });
    const at = (effort: LaunchClaim["effort"], v: number, fill?: true): LaunchClaim => ({
      ...claim,
      effort,
      scores: { "board-b": v },
      ...(fill ? { fillEfforts: fill } : {}),
    });
    applyLaunchClaims(s, "2026-10-28", [at("low", 0.18, true), at("max", 1.0, true)]);
    expect(s.observations.filter((o) => o.benchmarkId === "board-b").map((o) => [o.variantId, o.value])).toEqual([
      ["gemini-4-carbon@max", 1.01],
      ["gemini-4-carbon@low", 0.18],
    ]);
    // Without it, any effort on the board sets the whole claim aside.
    const t = snapshot();
    t.observations.push({
      benchmarkId: "board-b",
      variantId: "gemini-4-carbon@max",
      value: 1.01,
      observedAt: "",
      sourceUrl: "",
    });
    t.variants.push({ id: "gemini-4-carbon@max", modelId: "gemini-4-carbon", effort: "max" });
    applyLaunchClaims(t, "2026-10-28", [at("low", 0.18)]);
    expect(t.observations.filter((o) => o.benchmarkId === "board-b")).toHaveLength(1);
  });
  it("every claim names a model Priors recognizes", () => {
    expect(() => applyLaunchClaims(snapshot(), "2026-10-28", LAUNCH_CLAIMS)).not.toThrow();
  });
});
