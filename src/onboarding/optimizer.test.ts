import { describe, expect, it } from "vitest";
import type { Snapshot } from "../data/types";
import { computeIndex, mixScorer } from "../engine";
import { loadSnapshot } from "../data/load";
import { FINISHED_DAY } from "../data/finished-day";
import { FOCUSES } from "./focus";
import { candidateIds, fitPriors, fitScore, selectedPairAgreement } from "./optimizer";

function snapshot(): Snapshot {
  const models = ["a", "b", "c", "d"].map((id) => ({
    id,
    name: id.toUpperCase(),
    labId: "lab",
    kind: "llm" as const,
    reasoning: false,
    aliases: [],
  }));
  const variants = models.map((m) => ({ id: `${m.id}@default`, modelId: m.id, effort: "default" as const }));
  const benchmarks = [
    { id: "deepswe-1.1", name: "DeepSWE", category: "coding" as const },
    { id: "reverse", name: "Reverse", category: "reasoning" as const },
    { id: "sparse", name: "Sparse", category: "knowledge" as const },
    { id: "aa-cost-per-task-index", name: "Cost", category: "cost" as const },
  ].map((b) => ({ ...b, sourceId: "test", url: "", description: "", unit: "percent" as const, higherIsBetter: true }));
  const row = (benchmarkId: string, modelId: string, value: number) => ({
    benchmarkId,
    variantId: `${modelId}@default`,
    value,
    observedAt: "",
    sourceUrl: "",
  });
  const observations = [
    row("deepswe-1.1", "a", 90),
    row("deepswe-1.1", "b", 70),
    row("deepswe-1.1", "c", 50),
    row("deepswe-1.1", "d", 20),
    row("reverse", "a", 10),
    row("reverse", "b", 30),
    row("reverse", "c", 60),
    row("reverse", "d", 90),
    row("sparse", "a", 80),
    row("aa-cost-per-task-index", "a", 1),
    row("aa-cost-per-task-index", "b", 2),
    row("aa-cost-per-task-index", "c", 3),
    row("aa-cost-per-task-index", "d", 4),
  ];
  return {
    version: 1,
    date: "2026-09-08",
    generatedAt: "",
    labs: [{ id: "lab", name: "Lab", color: "#000" }],
    models,
    variants,
    benchmarks,
    observations,
    series: [],
    sources: [],
  };
}

describe("candidateIds", () => {
  it("keeps measured tests regardless of their descriptions and excludes usage and visitor votes", () => {
    const s = snapshot(),
      target = ["a", "b", "c", "d"];
    s.benchmarks[0].description = "Declining to answer costs nothing.";
    s.benchmarks[1].description = "Identify images of prices and refunds.";
    for (const id of [
      "priorsbench",
      "t3-usage-share",
      "token-price",
      "image-generation",
      "arena-text",
      "output-speed",
    ]) {
      s.benchmarks.push({ ...s.benchmarks[0], id, name: id, description: "" });
      s.observations.push(
        ...s.observations.filter((o) => o.benchmarkId === "reverse").map((o) => ({ ...o, benchmarkId: id })),
      );
    }
    expect(candidateIds(s, target)).toEqual(["deepswe-1.1", "reverse"]);
  });
  it("does not bring excluded tests back through a cached library mix", async () => {
    const s = snapshot(),
      target = ["d", "c", "b", "a"];
    // Only the price column can match this order. The library predates its reclassification.
    s.benchmarks[1].category = "cost";
    const stale = { weights: { reverse: 100 }, ranking: { d: 90, c: 60, b: 30, a: 10 } };
    const library = {
      date: s.date,
      columns: {},
      settingsKey: "",
      mixes: { general: [stale], capabilities: [], knowledge: [], "problem-solving": [] },
    };
    const fit = await fitPriors(
      s,
      target,
      () => {},
      {},
      0,
      {},
      { library, focus: "general", alone: true, budgetMs: { soft: 100, hard: 200 } },
    );
    expect(fit.weights).toEqual({ "deepswe-1.1": 100 });
    expect(fit.exactMatch).toBe(false);
  });
  it("checks a known mix again after a reorder, without reusing the old ranking", async () => {
    const known = {
      lineup: ["d", "b", "c", "a"],
      focus: "general" as const,
      weights: { reverse: 100 },
      settings: { strictness: 50, estimateMissing: true, effortMatching: "calibrated" as const },
      exact: false,
      fitScore: 0,
    };
    const fit = await fitPriors(
      snapshot(),
      ["d", "c", "b", "a"],
      () => {},
      {},
      0,
      {},
      { extraFits: [known], budgetMs: { soft: 0, hard: 0 } },
    );
    expect(fit.exactMatch).toBe(true);
    expect(fit.weights).toEqual({ reverse: 100 });
  });
  it("starts every focus from tests that are still in the data", async () => {
    const ids = new Set((await loadSnapshot(FINISHED_DAY))!.benchmarks.map((b) => b.id));
    expect(FOCUSES.flatMap((f) => Object.keys(f.starter)).filter((id) => !ids.has(id))).toEqual([]);
  });
  it("lists only the tests the search can use for the lineup, so the search panel does not draw the rest", async () => {
    expect(candidateIds(snapshot(), ["a", "b", "c", "d"])).toEqual(["deepswe-1.1", "reverse"]);
    const result = await fitPriors(snapshot(), ["a", "b", "c", "d"], () => {});
    for (const id of Object.keys(result.weights)) expect(candidateIds(snapshot(), ["a", "b", "c", "d"])).toContain(id);
  });
});

describe("fitPriors", () => {
  it("finds and exact-verifies a sparse pairwise fit", async () => {
    const updates: Awaited<ReturnType<typeof fitPriors>>[] = [];
    const result = await fitPriors(snapshot(), ["a", "b", "c", "d"], (u) => updates.push(u), {
      "deepswe-1.1": 88,
      reverse: 10,
    });
    expect(result.phase).toBe("complete");
    expect(result.matchedPairs).toBe(6);
    expect(result.totalPairs).toBe(6);
    expect(result.agreement).toBe(100);
    expect(result.benchmarkCount).toBeLessThanOrEqual(12);
    expect(result.weights).not.toHaveProperty("aa-cost-per-task-index");
    expect(result.quality).toBe(88);
    expect(result.estimatedShare).toBe(0);
    expect(result.config.excludeModels ?? []).toEqual([]);
    expect(result.config.optional).toEqual([]);
    expect(computeIndex(snapshot(), result.config).ranked.map((r) => r.model.id)).toEqual(
      result.ranking.map((r) => r.modelId),
    );
    expect(updates.some((u) => u.phase === "searching")).toBe(true);
  });

  it("never returns or shows a score the engine disagrees with, however wrong the fast scorer is", async () => {
    const quality = { "deepswe-1.1": 88, reverse: 10 },
      target = ["a", "b", "c", "d"],
      plain = await fitPriors(snapshot(), target, () => {}, quality);
    type Rows = NonNullable<ReturnType<ReturnType<typeof mixScorer>>>;
    const lies: [string, (rows: Rows, call: number) => Rows][] = [
      ["the order reversed", (rows) => rows.map((r) => ({ ...r, score: 100 - r.score })).reverse()],
      ["scores a hair off", (rows) => rows.map((r) => ({ ...r, score: r.score + 1e-9 }))],
      ["wide gaps invented", (rows) => rows.map((r) => ({ ...r, score: 100 - 20 * target.indexOf(r.model.id) }))],
      ["a model lost", (rows) => rows.slice(1)],
      [
        "right at first, then wrong",
        (rows, call) => (call < 6 ? rows : rows.map((r) => ({ ...r, score: 100 - 20 * target.indexOf(r.model.id) }))),
      ],
    ];
    for (const [name, lie] of lies) {
      let calls = 0,
        wrong = 0;
      const result = await fitPriors(
        snapshot(),
        target,
        (u) => {
          if (u.provisional) return;
          const real = new Map(computeIndex(snapshot(), u.config).ranked.map((r) => [r.model.id, r.score]));
          if (u.ranking.some((r) => r.score !== real.get(r.modelId))) wrong++;
        },
        quality,
        0,
        {},
        {
          scorer: (...args) => {
            const score = mixScorer(...args);
            return (config) => {
              const rows = score(config);
              return rows && lie(rows, calls++);
            };
          },
        },
      );
      expect(wrong, name).toBe(0);
      expect(calls, name).toBeGreaterThan(0);
      expect(result.exactMatch, name).toBe(plain.exactMatch);
      expect(
        result.ranking.map((r) => r.score),
        name,
      ).toEqual(
        result.ranking.map(
          (r) => computeIndex(snapshot(), result.config).ranked.find((x) => x.model.id === r.modelId)!.score,
        ),
      );
    }
  });

  it("lets a server answer others while it searches, without spending its budget on them", async () => {
    let rests = 0;
    // No mix gives this order, so the search uses its whole budget. Pauses of 60 ms counted inside 400 ms would leave room for five.
    const done = await fitPriors(
      snapshot(),
      ["b", "a", "d", "c"],
      () => {},
      {},
      0,
      {},
      {
        budgetMs: { soft: 300, hard: 400 },
        rest: async () => {
          rests++;
          await new Promise((r) => setTimeout(r, 60));
        },
      },
    );
    expect(done.exactMatch).toBe(false);
    expect(rests).toBeGreaterThan(5);
  });

  it("rejects an unknown target instead of reporting a perfect fit after dropping it", async () => {
    await expect(fitPriors(snapshot(), ["a", "missing"], () => {})).rejects.toThrow(/known LLM/);
  });

  it("does not count tied scores as a matched pair", async () => {
    const s = snapshot();
    for (const o of s.observations) if (o.benchmarkId === "deepswe-1.1" || o.benchmarkId === "reverse") o.value = 50;
    const result = await fitPriors(s, ["a", "b"], () => {});
    expect(result.agreement).toBe(0);
    expect(result.mismatches).toEqual([{ above: "a", below: "b" }]);
  });

  it("ignores outsiders inserted above or between selected models", () => {
    const target = ["a", "b", "c"];
    const selected = new Map([
      ["a", 90],
      ["b", 70],
      ["c", 50],
    ]);
    const expected = selectedPairAgreement(target, selected, { baseline: ["b", "a", "c"] });
    selected.set("outside-top", 100);
    selected.set("outside-middle", 80);
    selected.set("outside-bottom", 55);
    expect(selectedPairAgreement(target, selected, { baseline: ["b", "a", "c"] })).toEqual(expected);
    expect(expected).toMatchObject({ matchedPositions: 3, matched: 3, weightedErrors: 0 });
  });

  it("updates the objective when a model is added to the lineup", async () => {
    const small = await fitPriors(snapshot(), ["a", "b"], () => {});
    expect(small.totalPairs).toBe(1);
    expect(small.ranking.map((r) => r.modelId)).toEqual(["a", "b"]);
    expect(small.config.excludeModels ?? []).toEqual([]);
    const updates: number[] = [];
    const added = await fitPriors(snapshot(), ["a", "b", "c"], (u) => {
      updates.push(u.agreement);
    });
    expect(added.totalPairs).toBe(3);
    expect(added.ranking.map((r) => r.modelId)).toEqual(["a", "b", "c"]);
    expect(updates.every((value, i) => i === 0 || value >= updates[i - 1])).toBe(true);
  });

  it("identifies a changed top ordering and every relation for an added model", () => {
    const target = ["b", "a", "new", "c"];
    const scores = new Map([
      ["a", 100],
      ["b", 90],
      ["new", 110],
      ["c", 10],
      ["outside", 999],
    ]);
    const result = selectedPairAgreement(target, scores, { baseline: ["a", "b", "c"] });
    expect(result.priorityTotal).toBe(4);
    expect(result.priorityMatched).toBe(1);
    expect(result.priorityErrors).toEqual([2, 1, 0, 0]);
    expect(result.total).toBe(6);
    expect(result.matchedPositions).toBe(2);
  });

  it("penalizes mistakes near the top more than the same mistake near the bottom", () => {
    const target = ["a", "b", "c", "d"];
    const top = selectedPairAgreement(
      target,
      new Map([
        ["a", 3],
        ["b", 4],
        ["c", 2],
        ["d", 1],
      ]),
    );
    const bottom = selectedPairAgreement(
      target,
      new Map([
        ["a", 4],
        ["b", 3],
        ["c", 1],
        ["d", 2],
      ]),
    );
    expect(top.matched).toBe(bottom.matched);
    expect(top.weightedErrors).toBeGreaterThan(bottom.weightedErrors);
  });

  it("reports an impossible requested order as an incomplete fit", async () => {
    const s = snapshot();
    s.benchmarks = s.benchmarks.filter((b) => b.id === "deepswe-1.1");
    s.observations = s.observations.filter((o) => o.benchmarkId === "deepswe-1.1");
    const result = await fitPriors(s, ["b", "a", "c"], () => {}, {}, 0, { baseline: ["a", "b", "c"] });
    expect(result.exactMatch).toBe(false);
    expect(result.priorityTotal).toBe(1);
    expect(result.priorityMatched).toBe(0);
    expect(result.log).toMatch(/No matching configuration found/);
  });

  it("keeps an unlisted model out of the top places, even when letting it in would match the order", async () => {
    // b over a is only reachable by leaning on reverse, which puts c first: the fit must give up the order, not the top.
    const s = snapshot(),
      value: Record<string, Record<string, number>> = {
        "deepswe-1.1": { a: 90, b: 80, c: 60, d: 1 },
        reverse: { a: 50, b: 60, c: 95, d: 1 },
      };
    for (const o of s.observations) {
      const v = value[o.benchmarkId]?.[o.variantId.split("@")[0]];
      if (v != null) o.value = v;
    }
    const result = await fitPriors(s, ["b", "a"], () => {});
    expect(result.intruders ?? []).toEqual([]);
    expect(
      computeIndex(s, result.config)
        .ranked.slice(0, 2)
        .map((r) => r.model.id)
        .sort(),
    ).toEqual(["a", "b"]);
    expect(result.exactMatch).toBe(false);
  });
});

describe("fitScore", () => {
  const target = Array.from({ length: 14 }, (_, i) => `m${i}`);
  const perfect = (gap = 3) => new Map(target.map((id, i) => [id, 100 - i * gap]));
  const swap = (scores: Map<string, number>, i: number, j: number) => {
    const s = new Map(scores);
    s.set(target[i], scores.get(target[j])!);
    s.set(target[j], scores.get(target[i])!);
    return s;
  };

  it("scores a perfect well-separated ranking 100", () => {
    expect(fitScore(target, perfect(), 4)).toBe(100);
  });
  it("charges more for swaps near the top than near the bottom", () => {
    const top = fitScore(target, swap(perfect(), 0, 1), 4),
      mid = fitScore(target, swap(perfect(), 6, 7), 4),
      bottom = fitScore(target, swap(perfect(), 12, 13), 4);
    expect(top).toBeLessThan(mid);
    expect(mid).toBeLessThan(bottom);
    expect(bottom).toBeLessThan(100);
    expect(top).toBeGreaterThan(70);
  });
  it("gives partial credit, not zero, when half the lineup is out of place", () => {
    const s = new Map(perfect());
    for (let i = 7; i < 14; i += 2) {
      const a = s.get(target[i])!;
      s.set(target[i], s.get(target[i - 1])!);
      s.set(target[i - 1], a);
    }
    for (const i of [1, 3]) {
      const a = s.get(target[i])!;
      s.set(target[i], s.get(target[i - 1])!);
      s.set(target[i - 1], a);
    }
    const score = fitScore(target, s, 4);
    expect(score).toBeGreaterThan(20);
    expect(score).toBeLessThan(90);
  });
  it("charges 5 for a 12-benchmark mix", () => {
    expect(fitScore(target, perfect(), 12)).toBe(95);
  });
  it("charges ~2.5 when every margin is thin", () => {
    expect(fitScore(target, perfect(1.5), 4)).toBeCloseTo(97.5, 0);
  });
  it("counts a missing model as wrong against every other model", () => {
    const s = perfect();
    s.delete("m0");
    const bottom = perfect();
    bottom.delete("m13");
    expect(fitScore(target, s, 4)).toBeLessThan(fitScore(target, bottom, 4));
    expect(fitScore(target, s, 4)).toBeLessThan(60);
  });
});
