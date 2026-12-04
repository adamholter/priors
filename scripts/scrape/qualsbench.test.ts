import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizeLabel } from "../../src/data/normalize";
import { parseQuals, parseQualsPost, QUALS_ID, QUALS_TIMEOUTS_ID, qualsBenchmarks } from "./sources/qualsbench";

const read = (name: string) => readFileSync(new URL(`./fixtures/qualsbench/${name}`, import.meta.url), "utf8");
const html = read("post-2026-12-03.html"), board = JSON.parse(read("leaderboard-2026-12-03.json"));

describe("QualsBench", () => {
  const post = parseQualsPost(html);
  const { rows, updated } = parseQuals(board, post);
  const of = (id: string, model: string) => rows.find((r) => r.benchmarkId === id && r.modelLabel === model);

  it("reads both ratings, dollars and time for all eleven models", () => {
    for (const id of [QUALS_ID, QUALS_TIMEOUTS_ID]) {
      const mine = rows.filter((r) => r.benchmarkId === id);
      expect(mine).toHaveLength(11);
      for (const r of mine) expect([r.effort != null, r.costUsd! > 0, r.durationSec! > 0], r.modelLabel).toEqual([true, true, true]);
    }
    expect(of(QUALS_ID, "Gemini 4 Neon")).toMatchObject({ value: 1716, ci: [1667, 1776], effort: "xhigh", costUsd: 15.56, durationSec: 3 * 3600 + 48 * 60 });
    expect(of(QUALS_ID, "Claude Opus 5.5")).toMatchObject({ value: 1463, effort: "max", costUsd: 64.25 });
    expect(updated).toBe("2026-12-03");
  });

  it("keeps the two ratings apart: counting timeouts moves the leader", () => {
    const leader = (id: string) => rows.filter((r) => r.benchmarkId === id).sort((a, b) => b.value - a.value)[0].modelLabel;
    expect([leader(QUALS_ID), leader(QUALS_TIMEOUTS_ID)]).toEqual(["Gemini 4 Neon", "Gemini 4 Hydrogen"]);
    expect(of(QUALS_TIMEOUTS_ID, "Gemini 4 Neon")!.value).toBe(1538);
  });

  it("takes the behavior shares from the post, only for the models it charts", () => {
    expect(of(QUALS_ID, "Gemini 4 Neon")!.details).toEqual({ percentOfTraces: { wroteOwnAnalysisScript: 62.8, diagnosedThenTestedFix: 86 } });
    expect(of(QUALS_ID, "Claude Opus 5.5")!.details).toEqual({ percentOfTraces: { wroteOwnAnalysisScript: 29.9, diagnosedThenTestedFix: 58 } });
    expect(of(QUALS_ID, "GLM-5.3")!.details).toEqual({ percentOfTraces: { wroteOwnAnalysisScript: 20.1, diagnosedThenTestedFix: 41.1 } });
    expect(rows.filter((r) => r.details)).toHaveLength(8);
    expect(of(QUALS_ID, "Gemini 4 Argon")!.details).toBeUndefined();
  });

  it("fails rather than dropping the post's figures", () => {
    expect(() => parseQualsPost(html.replace("Diagnoses a failure, then tests a targeted fix</text>", "Fixes</text>"))).toThrow(/panel is gone/);
    expect(() => parseQualsPost(html.replace(/per attempt"/g, 'each"'))).toThrow(/times/);
  });

  it("files every model under the name Priors already has (Argon keeps the bare Gemini 4 id)", () => {
    const ids = rows.filter((r) => r.benchmarkId === QUALS_ID).map((r) => { const n = normalizeLabel(r.modelLabel, r.effort); return n.ok ? n.modelId : `unknown ${r.modelLabel}`; });
    expect(ids).toEqual(["gemini-4-neon", "gemini-4-hydrogen", "gemini-4-carbon", "gemini-4", "gpt-6.2-astra", "claude-fable-5.1", "claude-opus-5.5", "gpt-6.2-sol", "gpt-6.1-sol", "glm-5.3", "kimi-k3"]);
  });

  it("stays out of default mixes, with the timeouts rating as a view of the main one", () => {
    expect(qualsBenchmarks(updated).map((b) => [b.id, b.variantOf, b.defaultWeight, b.eligibleForDefault])).toEqual([[QUALS_ID, undefined, 0, false], [QUALS_TIMEOUTS_ID, QUALS_ID, 0, false]]);
  });
});
