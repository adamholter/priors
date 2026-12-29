import { describe, expect, it } from "vitest";
import { normalizeLabel } from "../../../src/data/normalize";
import { benchmarkQuality } from "../../../src/onboarding/quality";
import type { Snapshot } from "../../../src/data/types";
import { VOICES_ID, parseVoicesBench } from "./voicesbench";

const POST =
  "Just finished running GPT-6.3 Astra on my own benchmark (VoicesBench 6.3).\n\nGPT-6.3 Astra scored 847.3, beating Claude Fable 5.2 (64.8), while Gemini 4 Neon (61.5), and Opus 5.5 (59.1) are basically flat at the bottom of the chart.";

describe("VoicesBench (meme)", () => {
  it("files the chart's released models, leaves the unreleased GPT-6.3 Astra out, and stays out of every default mix", () => {
    const { rows, benchmarks } = parseVoicesBench(POST);
    expect(rows.map((r) => [r.modelLabel, r.effort, r.value])).toEqual([
      ["Claude Fable 5.2", "max", 64.8],
      ["GPT-6.2 Astra", "max", 62.2],
      ["Gemini 4 Neon", "xhigh", 61.5],
      ["Claude Opus 5.5", "max", 59.1],
      ["Muse Wonder Full", "max", 49.9],
      ["MiniMax M4", "max", 46.7],
      ["Grok 4.7", "xhigh", 35.4],
    ]);
    expect(rows.some((r) => /6\.3/.test(r.modelLabel))).toBe(false);
    expect(rows.every((r) => normalizeLabel(r.modelLabel).ok)).toBe(true);
    expect(benchmarks[0]).toMatchObject({
      id: VOICES_ID,
      name: "VoicesBench 6.3 (meme)",
      eligibleForDefault: false,
      defaultWeight: 0,
    });
    expect(benchmarks[0].description).toMatch(/^Meme benchmark/);
  });
  it("fails when the post no longer states its scores", () => {
    expect(() => parseVoicesBench(POST.replace("64.8", "70.1"))).toThrow(/no longer says 64.8/);
  });
  it("has no quality score, so nothing recommends or picks it", () => {
    const { rows, benchmarks } = parseVoicesBench(POST);
    const snap = {
      date: "2026-12-10",
      models: [],
      labs: [],
      variants: [],
      series: [],
      sources: [],
      benchmarks,
      observations: rows.map((r, i) => ({
        benchmarkId: r.benchmarkId,
        variantId: `m${i}@max`,
        value: r.value,
        observedAt: "t",
        sourceUrl: "u",
      })),
    } as unknown as Snapshot;
    const q = benchmarkQuality(snap, [])[0];
    expect(q.score).toBe(0);
    expect(q.reason).toMatch(/^A meme benchmark/);
  });
});
