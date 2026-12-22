import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GAME_AUTORESEARCH_FILES, GAME_AUTORESEARCH_ID, GAME_AUTORESEARCH_VERSION, parseGameAutoresearch, readScale, taskMultipliers } from "./game-autoresearch";
import { normalizeLabel } from "../../../src/data/normalize";
import { factsOf } from "../../../src/data/benchmark-facts";
import { sizeOf } from "../../../src/data/benchmark-size";
import { versionedId } from "../../../src/data/benchmark-versions";

const dir = path.resolve("scripts/scrape/fixtures/game-autoresearch");
const files = Object.fromEntries(GAME_AUTORESEARCH_FILES.map((f) => [f, readFileSync(path.join(dir, f.endsWith(".tsx") ? `${f}.txt` : f), "utf8")])) as Parameters<typeof parseGameAutoresearch>[0];
const id = (label: string) => { const n = normalizeLabel(label); return n.ok ? n.modelId : null; };

describe("Game Autoresearch Bench", () => {
  const { rows, benchmark } = parseGameAutoresearch(files);
  const row = (m: string) => rows.find((r) => r.modelLabel === m)!;
  it("reproduces the article's training-compute advantage (Figure 1, 2026-12-21) from the repo's data", () => {
    // The article: "Astra 6.3 reaches 8.0×, nearly four times ahead of Gemini 4 Neon at 2.2× and Claude Fable 5.2 at 1.9×".
    expect(rows.map((r) => [r.modelLabel, r.value])).toEqual([
      ["GPT-6.3 Astra", 8.05], ["Gemini 4 Neon", 2.16], ["Claude Fable 5.2", 1.92], ["Gemini 4 Carbon", 1.61], ["GPT-6.2 Sol", 1.53], ["GPT-6.2 Astra", 1.38],
      ["GPT-6 Astra", 0.96], ["Claude Opus 5.5", 0.93], ["GPT-6.1 Sol", 0.88], ["DeepSeek V4.1 Flash", 0.35], ["Kimi K3.1 Pro", 0.26],
    ]);
    expect(row("Gemini 4 Neon")).toMatchObject({ benchmarkId: GAME_AUTORESEARCH_ID, rank: 2, harness: "Terminus-2", ci: [1.8, 2.6] });
    const tasks = row("Claude Fable 5.2").details!.tasks as Record<string, { raw: number; multiplier: number }>;
    expect(Object.keys(tasks)).toHaveLength(5);
    expect(tasks["Generals tournament"]).toEqual({ raw: 1353.4, multiplier: 3.389 });
    expect(benchmark).toMatchObject({ unit: "score", defaultWeight: 0, category: "science", version: GAME_AUTORESEARCH_VERSION });
    expect(benchmark.normalization).toBeUndefined();
  });
  it("recomputes the page's frozen anchors from the reference models' data", () => {
    const { scale, recomputed } = taskMultipliers(files);
    for (const [k, v] of Object.entries(scale.anchors)) expect(recomputed[k as keyof typeof recomputed], k).toBeCloseTo(v, 4);
  });
  it("reads the frozen scale from the page's source and fails loudly when it moves", () => {
    const scale = readScale(files["TopScore.tsx"], files["CostMultiplier.tsx"]);
    expect(scale.references).toHaveLength(10);
    expect(scale.slopes).toEqual({ poke: 25.37, generals_t: 140, hex: 164.4 });
    expect(scale.anchors.generals_mean_elo).toBe(1106.85);
    expect(scale.cells["8h"]["$8.70, 4 h limit"]).toBeCloseTo(-0.2929, 4);
    expect(scale.poly13Shared).toEqual({ "starter-65m": -207.9, "starter-200m": 0 });
    expect(scale.crash).toBe(0.5);
    expect(() => readScale(files["TopScore.tsx"].replace("const ANCHORS", "const SCALE"), files["CostMultiplier.tsx"])).toThrow(/no ANCHORS/);
    expect(() => readScale(files["TopScore.tsx"].replace('"hex",\n] as const', '"hex",\n  "clash",\n] as const'), files["CostMultiplier.tsx"])).toThrow(/task list/);
  });
  it("matches every model", () => {
    expect(rows.map((r) => [r.modelLabel, id(r.modelLabel)]).filter(([, m]) => !m)).toEqual([]);
  });
  it("carries its facts: private grading panels, released 2026-11-25; v2 has five tasks", () => {
    expect(factsOf({ id: GAME_AUTORESEARCH_ID })).toMatchObject({ test: "partial", released: "2026-11-25", grading: "automatic" });
    expect(sizeOf({ id: GAME_AUTORESEARCH_ID })).toMatchObject({ tasks: 6, runs: 1 });
    expect(sizeOf({ id: versionedId(GAME_AUTORESEARCH_ID, GAME_AUTORESEARCH_VERSION) })).toMatchObject({ tasks: 5, runs: 1 });
  });
});
