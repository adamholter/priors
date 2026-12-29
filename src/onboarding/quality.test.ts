import { describe, expect, it } from "vitest";
import { benchmarkStats } from "../lib/benchmark-leaders";
import type { Benchmark, Snapshot } from "../data/types";
import { BENCHMARK_FACTS } from "../data/benchmark-facts";
import { sizeOf } from "../data/benchmark-size";
import {
  benchmarkQuality,
  pickerQuality,
  QUALITY_WEIGHTS,
  REFRESHED_SCORE,
  sizeScore,
  TEST_SET_SCORE,
} from "./quality";

const benchmark = (id: string, name = id): Benchmark => ({
  id,
  name,
  sourceId: "test",
  url: "https://example.com",
  description: "Test benchmark",
  unit: "percent",
  higherIsBetter: true,
  category: "reasoning",
});

function snapshot(benchmarks: Benchmark[], values: Array<[string, string, number]>, date = "2026-09-08"): Snapshot {
  const modelIds = [...new Set(values.map(([, variantId]) => variantId.split("@")[0]))];
  return {
    version: 1,
    date,
    generatedAt: `${date}T00:00:00Z`,
    labs: [],
    models: modelIds.map((id) => ({ id, name: id, labId: "lab", kind: "llm", reasoning: true, aliases: [] })),
    variants: [...new Set(values.map(([, variantId]) => variantId))].map((id) => ({
      id,
      modelId: id.split("@")[0],
      effort: id.split("@")[1] as "low" | "high",
    })),
    benchmarks,
    observations: values.map(([benchmarkId, variantId, value]) => ({
      benchmarkId,
      variantId,
      value,
      observedAt: date,
      sourceUrl: "https://example.com",
    })),
    series: [],
    sources: [],
  };
}

it("counts each model once across efforts and refreshes the counts and leaders together", () => {
  const boards = [benchmark("a"), { ...benchmark("b"), higherIsBetter: false }];
  const s = snapshot(boards, [
    ["a", "m@low", 60],
    ["a", "m@high", 65],
    ["b", "m@high", 65],
    ["b", "n@low", 70],
  ]);
  const first = benchmarkStats(s);
  expect([...first.counts]).toEqual([
    ["a", 1],
    ["b", 2],
  ]);
  expect(first.leaders.get("b")?.name).toBe("m");
  expect(benchmarkStats(s)).toBe(first);
  const next = benchmarkStats(snapshot(boards, [["b", "n@low", 70]]));
  expect(next.counts.get("b")).toBe(1);
  expect(next.leaders.get("b")?.name).toBe("n");
});

it("a sub-board of only some of the main board's tasks does not claim them all", () => {
  expect(sizeOf({ id: "aa-critpt-v2-hard", variantOf: "aa-critpt-v2" })?.tasks).toBe(40);
  expect(sizeOf({ id: "aa-omniscience-v1-1-law", variantOf: "aa-omniscience-v1-1" })).toBeUndefined();
  expect(sizeOf({ id: "aa-omniscience-v1-1-accuracy", variantOf: "aa-omniscience-v1-1" })?.tasks).toBe(3000); // the same questions, rated another way
});

describe("benchmarkQuality", () => {
  it("keeps the full lineup and effort coverage when scoring just the visible weights", () => {
    const s = snapshot(
      [benchmark("a"), benchmark("b")],
      [
        ["a", "m@low", 60],
        ["b", "m@high", 65],
        ["b", "n@low", 70],
      ],
    );
    expect(benchmarkQuality(s, undefined, new Set(["a"]))).toEqual([benchmarkQuality(s)[0]]);
  });

  it("reuses picker scores across drawer visits but recomputes them for a refreshed snapshot", () => {
    const boards = [benchmark("a"), benchmark("b")];
    const s = snapshot(boards, [
      ["a", "m@low", 60],
      ["b", "m@high", 65],
      ["b", "n@low", 70],
    ]);
    const [a, b] = benchmarkQuality(s);
    const first = pickerQuality(s, ["a"]);
    expect([...first.values()]).toEqual([a]);
    const both = pickerQuality(s);
    expect(both.get("a")).toBe(first.get("a"));
    expect(both.get("b")).toEqual(b);
    expect(pickerQuality(s, ["b"])).toBe(both);
    const next = snapshot(boards, [["a", "m@low", 95]]);
    expect(pickerQuality(next, ["a"]).get("a")).toEqual(benchmarkQuality(next)[0]);
    expect(pickerQuality(next).get("a")).not.toBe(first.get("a"));
  });

  it("loses more headroom going from 80 to 90 than from 10 to 30 at the same spread", () => {
    const score = (top: number) =>
      benchmarkQuality(
        snapshot(
          [benchmark("test")],
          [
            ["test", "a", top - 10],
            ["test", "b", top],
          ],
        ),
      )[0].saturation;
    expect(score(80) - score(90)).toBeGreaterThan(score(10) - score(30));
    expect([10, 30, 80, 90].map(score)).toEqual([77, 71, 30, 17]);
  });

  it("applies the curve to the mean of the best quarter after normalization", () => {
    const b = { ...benchmark("loss"), higherIsBetter: false };
    const q = benchmarkQuality(
      snapshot(
        [b],
        [10, 30, 40, 50, 50, 60, 65, 70].map((v, i) => [b.id, String(i), v]),
      ),
    )[0];
    // The top two average 80. Room scores 36 and spread scores 60.
    expect(q.saturation).toBe(42);
    expect(q.factors[0].detail).toContain("36");
    expect(benchmarkQuality(snapshot([{ ...b, unit: "elo" }], [[b.id, "a", 1300]]))[0].saturation).toBe(50);
  });

  it("dates TifinaghBench by its public launch and identifies both automated grading steps", () => {
    const q = benchmarkQuality(snapshot([benchmark("tifinaghbench")], [], "2026-12-15"))[0];
    expect(q).toMatchObject({
      releaseDate: "2026-10-24",
      sourceUrl: "https://x.com/ItriCloudLabs/status/2113807147272225224",
      dateConfidence: "verified",
      recency: 100,
      objectivity: 70,
    });
    expect(q.factors.find((f) => f.id === "recency")?.summary).toBe("52 days old");
  });

  it("does not let duplicate effort rows inflate headroom and spread", () => {
    const b = benchmark("simplebench");
    const base = benchmarkQuality(
      snapshot(
        [b],
        [
          [b.id, "a@high", 40],
          [b.id, "b@low", 60],
        ],
      ),
    )[0];
    const duplicate = benchmarkQuality(
      snapshot(
        [b],
        [
          [b.id, "a@low", 20],
          [b.id, "a@high", 40],
          [b.id, "b@low", 60],
        ],
      ),
    )[0];
    expect(duplicate.saturation).toBe(base.saturation);
    expect(duplicate.coverage).toBe(base.coverage);
  });

  it("uses verified dates while holding unknown dates at neutral recency", () => {
    const result = benchmarkQuality(
      snapshot([benchmark("arc-agi-3"), benchmark("aa-humanitys-last-exam"), benchmark("arena-text")], []),
    );
    expect(result.find((x) => x.id === "arc-agi-3")).toMatchObject({
      releaseDate: "2026-03-25",
      dateConfidence: "verified",
    });
    expect(result.find((x) => x.id === "aa-humanitys-last-exam")!.recency).toBeLessThan(
      result.find((x) => x.id === "arc-agi-3")!.recency,
    );
    expect(result.find((x) => x.id === "arena-text")).toMatchObject({ recency: 50, dateConfidence: "unknown" });
  });

  it("penalizes a saturated ceiling and a non-discriminative floor", () => {
    const high = benchmarkQuality(
      snapshot(
        [benchmark("high")],
        [
          ["high", "a@low", 100],
          ["high", "b@low", 100],
        ],
      ),
    )[0];
    const flat = benchmarkQuality(
      snapshot(
        [benchmark("flat")],
        [
          ["flat", "a@low", 0],
          ["flat", "b@low", 0],
        ],
      ),
    )[0];
    const diverse = benchmarkQuality(
      snapshot(
        [benchmark("diverse")],
        [
          ["diverse", "a@low", 0],
          ["diverse", "b@low", 25],
          ["diverse", "c@low", 50],
          ["diverse", "d@low", 75],
        ],
      ),
    )[0];
    expect(high.saturation).toBeLessThan(flat.saturation);
    expect(flat.saturation).toBeLessThan(diverse.saturation);
  });

  it("lowers subjective arena grading regardless of percent unit", () => {
    const arena = benchmark("arena-percent", "Creative Arena");
    arena.description = "Pairwise human judge preference";
    expect(benchmarkQuality(snapshot([arena], []))[0].objectivity).toBe(40);
  });

  it("adds the +15 preferred-benchmark contribution on top of the seven weighted parts", () => {
    const q = benchmarkQuality(
      snapshot(
        [benchmark("simplebench")],
        [
          ["simplebench", "a@low", 40],
          ["simplebench", "b@low", 60],
        ],
      ),
    )[0];
    expect(q.preferred).toBe(true);
    expect(q.factors.map((f) => f.id)).toEqual([
      "saturation",
      "testSet",
      "recency",
      "objectivity",
      "frontier",
      "size",
      "efforts",
      "breadth",
    ]);
    expect(q.factors.reduce((sum, f) => sum + f.weight, 0)).toBeCloseTo(1, 10);
    const base = q.factors.reduce((sum, f) => sum + f.score * f.weight, 0);
    expect(q.adjustments).toEqual([expect.objectContaining({ id: "preferred", points: 15 })]);
    expect(q.score).toBe(Math.min(100, Math.round(base + 15)));
    // What a breakdown shows adds up to the score.
    expect(Math.abs(q.factors.reduce((sum, f) => sum + f.points, 0) + 15 - q.score)).toBeLessThan(1.5);
  });

  it("keeps clipped sentences and research annotations out of test-set explanations", () => {
    const unfinished =
      /\.\.\.$|(?:changed|corrected) from (?:unknown|public|partial|private)|fetched copy|cached page|arena rule applied/i;
    expect(Object.keys(BENCHMARK_FACTS).filter((id) => unfinished.test(BENCHMARK_FACTS[id].testNote ?? ""))).toEqual(
      [],
    );
  });

  it("docks a public test set against a private one, and less when its questions are replaced on a schedule", () => {
    // Facts come from src/data/benchmark-facts.ts: Terminal-Bench 4 is public, CritPt v2 private, AA-Omniscience partly private.
    const ids = [
      "aa-terminalbench-v4-0",
      "aa-critpt-v2",
      "aa-omniscience",
      "penaltybench",
      "hearingbench",
      "no-facts-yet",
    ];
    const result = benchmarkQuality(
      snapshot(
        ids.map((id) => benchmark(id)),
        ids.flatMap(
          (id) =>
            [
              [id, "a@low", 40],
              [id, "b@low", 60],
            ] as Array<[string, string, number]>,
        ),
      ),
    );
    const part = (id: string) => result.find((x) => x.id === id)!;
    expect(part("aa-terminalbench-v4-0")).toMatchObject({ testSet: "public", testSetScore: TEST_SET_SCORE.public });
    expect(part("aa-critpt-v2")).toMatchObject({ testSet: "private", testSetScore: TEST_SET_SCORE.private });
    expect(part("aa-omniscience")).toMatchObject({ testSet: "partial", testSetScore: TEST_SET_SCORE.partial });
    expect(part("penaltybench")).toMatchObject({ testSet: "public", testSetScore: TEST_SET_SCORE.public });
    expect(part("hearingbench")).toMatchObject({ testSet: "partial", testSetScore: TEST_SET_SCORE.partial });
    expect(part("no-facts-yet")).toMatchObject({ testSet: "unknown", testSetScore: TEST_SET_SCORE.unknown });
    expect(
      part("aa-critpt-v2").factors.find((f) => f.id === "testSet")!.points -
        part("aa-terminalbench-v4-0").factors.find((f) => f.id === "testSet")!.points,
    ).toBeCloseTo((TEST_SET_SCORE.private - TEST_SET_SCORE.public) * QUALITY_WEIGHTS.testSet, 5);
    expect(REFRESHED_SCORE.public).toBeGreaterThan(TEST_SET_SCORE.public);
  });

  it("scores how quickly a benchmark adds new models from the snapshot's measurement, else from today's lineup", () => {
    const measured = { ...benchmark("quick"), newModels: { of: 10, added: 9, medianDays: 2, score: 88 } };
    const result = benchmarkQuality(
      snapshot(
        [measured, benchmark("untimed")],
        [
          ["quick", "a@low", 40],
          ["quick", "b@low", 60],
          ["untimed", "a@low", 40],
          ["untimed", "b@low", 60],
        ],
      ),
    );
    const quick = result.find((x) => x.id === "quick")!.factors.find((f) => f.id === "frontier")!;
    expect(quick.score).toBe(88);
    expect(quick.detail).toMatch(/Scored 9 of the 10 notable models .* typically 2 days after release/);
    expect(result.find((x) => x.id === "untimed")!.factors.find((f) => f.id === "frontier")!.detail).not.toMatch(
      /notable models/,
    );
  });

  it("downweights publisher results that predate the September 22 frontier releases", () => {
    const fresh = { ...benchmark("fresh"), lastUpdated: "2026-09-22" };
    const stale = { ...benchmark("stale"), lastUpdated: "2026-09-21" };
    const values: Array<[string, string, number]> = [
      ["fresh", "claude-opus-5.5@max", 20],
      ["fresh", "gpt-6-sol@max", 30],
      ["stale", "claude-opus-5.5@max", 20],
      ["stale", "gpt-6-sol@max", 30],
    ];
    const result = benchmarkQuality(snapshot([fresh, stale], values, "2026-09-23"));
    expect(result.find((q) => q.id === "fresh")?.staleFrontier).toBe(false);
    expect(result.find((q) => q.id === "stale")?.staleFrontier).toBe(true);
    expect(result.find((q) => q.id === "fresh")!.score - result.find((q) => q.id === "stale")!.score).toBe(20);
  });

  it("rewards measured top models rather than only the total row count", () => {
    const full = benchmark("full"),
      gaps = benchmark("gaps");
    const values: Array<[string, string, number]> = [
      ["full", "claude-opus-5.5@max", 20],
      ["full", "gpt-6-sol@max", 40],
      ["full", "gpt-6-luna@max", 60],
      ["gaps", "claude-opus-5.5@max", 20],
      ["gaps", "other-a@max", 40],
      ["gaps", "other-b@max", 60],
    ];
    const cohort = ["claude-opus-5.5", "gpt-6-sol", "gpt-6-luna"];
    const result = benchmarkQuality(snapshot([full, gaps], values, "2026-09-23"), cohort);
    const a = result.find((q) => q.id === "full")!,
      b = result.find((q) => q.id === "gaps")!;
    expect(a.coverage).toBe(b.coverage);
    expect(a.frontierMeasured).toBe(3);
    expect(b.frontierMeasured).toBe(1);
    expect(a.score).toBeGreaterThan(b.score);
  });

  it("scores broader measured coverage higher with other inputs held equal", () => {
    const narrow = benchmark("narrow"),
      broad = benchmark("broad");
    const flat = (benchmarkId: string, n: number): Array<[string, string, number]> =>
      Array.from({ length: n }, (_, i): [string, string, number] => [benchmarkId, `m${i}@low`, 50]);
    const result = benchmarkQuality(snapshot([narrow, broad], [...flat("narrow", 10), ...flat("broad", 60)]));
    const qNarrow = result.find((x) => x.id === "narrow")!,
      qBroad = result.find((x) => x.id === "broad")!;
    expect(qNarrow.coverage).toBe(25);
    expect(qBroad.coverage).toBe(100);
    expect(qNarrow.recency).toBe(qBroad.recency);
    expect(qNarrow.saturation).toBe(qBroad.saturation);
    expect(qNarrow.objectivity).toBe(qBroad.objectivity);
    expect(qNarrow.score).toBeLessThan(qBroad.score);
  });
});

describe("a benchmark its publisher stopped updating", () => {
  it("loses the same points as a superseded one, so fits stop reaching for it", () => {
    const values: Array<[string, string, number]> = [
      ["a", "m1@high", 10],
      ["a", "m2@high", 50],
      ["a", "m3@high", 90],
      ["b", "m1@high", 10],
      ["b", "m2@high", 50],
      ["b", "m3@high", 90],
    ];
    const [live, ended] = benchmarkQuality(
      snapshot([benchmark("a"), { ...benchmark("b"), stoppedPublishing: "2026-10-08" }], values),
    );
    expect(ended.score).toBeLessThan(live.score);
  });
});

describe("efforts", () => {
  const snap = (rows: [model: string, effort: string][], extra: [model: string, effort: string][] = []): Snapshot =>
    ({
      date: "2026-11-20",
      generatedAt: "2026-11-20T00:00:00Z",
      sources: [],
      labs: [],
      models: ["a", "b", "c", "d"].map((id) => ({ id, name: id, labId: "x", kind: "llm" })),
      variants: [...rows, ...extra].map(([m, e]) => ({ id: `${m}@${e}`, modelId: m, effort: e })),
      benchmarks: [
        {
          id: "bench",
          name: "Bench",
          sourceId: "s",
          url: "",
          description: "",
          unit: "percent",
          higherIsBetter: true,
          category: "coding",
        },
        {
          id: "other",
          name: "Other",
          sourceId: "s",
          url: "",
          description: "",
          unit: "percent",
          higherIsBetter: true,
          category: "coding",
        },
      ],
      observations: [
        ...rows.map(([m, e]) => ({ benchmarkId: "bench", variantId: `${m}@${e}`, value: 50 })),
        ...extra.map(([m, e]) => ({ benchmarkId: "other", variantId: `${m}@${e}`, value: 50 })),
      ],
    }) as unknown as Snapshot;
  const effortsOf = (s: Snapshot) =>
    benchmarkQuality(s, [])
      .find((q) => q.id === "bench")!
      .factors.find((f) => f.id === "efforts")!;

  it("scores the share of multi-effort models measured at two or more efforts, full at half", () => {
    // a and b measured at two efforts here; c and d only at one here, though they have others elsewhere.
    const f = effortsOf(
      snap(
        [
          ["a", "low"],
          ["a", "high"],
          ["b", "low"],
          ["b", "high"],
          ["c", "high"],
          ["d", "high"],
        ],
        [
          ["c", "low"],
          ["d", "low"],
        ],
      ),
    );
    expect(f.score).toBe(100);
    expect(f.summary).toBe("2 of 4 models at 2+ efforts");
    const one = effortsOf(
      snap(
        [
          ["a", "high"],
          ["b", "high"],
          ["c", "high"],
          ["d", "high"],
        ],
        [
          ["a", "low"],
          ["b", "low"],
          ["c", "low"],
          ["d", "low"],
        ],
      ),
    );
    expect(one.score).toBe(0);
  });
  it("gives full credit to a board that publishes each model's average over its efforts", () => {
    const s = snap(
      [
        ["a", "high"],
        ["b", "high"],
        ["c", "high"],
        ["d", "high"],
      ],
      [
        ["a", "low"],
        ["b", "low"],
        ["c", "low"],
        ["d", "low"],
      ],
    );
    s.benchmarks[0].effortBasis = "averaged";
    expect(effortsOf(s).score).toBe(100);
  });
  it("does not count a model's unnamed default setting as a second effort, and holds at 50 with too few models", () => {
    const f = effortsOf(
      snap(
        [
          ["a", "default"],
          ["a", "high"],
          ["b", "default"],
          ["b", "high"],
        ],
        [
          ["a", "low"],
          ["b", "low"],
        ],
      ),
    );
    expect(f.score).toBe(50);
  });
});

describe("facts for a new version", () => {
  it("come from the board it supersedes, keeping test set and grading but not the old release date", async () => {
    const { factsOf } = await import("@/data/benchmark-facts");
    const facts = factsOf({ id: "gamefeel-re-v9", versionPolicy: { kind: "fresh", supersedes: "gamefeel-re" } });
    expect(facts).toMatchObject({ test: "private", grading: "automatic" });
    expect(facts.released).toBeUndefined();
    expect(factsOf({ id: "gamefeel-re-v1.5.2" })).toMatchObject({
      test: "private",
      grading: "automatic",
      released: "2026-11-19",
    });
    expect(factsOf({ id: "no-such-board" })).toEqual({});
  });
});

describe("size", () => {
  it("scores the samples a result rests on, on a log scale, with repeat runs worth less than new tasks", () => {
    expect(sizeScore(undefined)).toBe(50);
    expect(sizeScore({ tasks: 10 })).toBe(0);
    expect(sizeScore({ tasks: 100 })).toBe(50);
    expect(sizeScore({ tasks: 1000 })).toBe(100);
    expect(sizeScore({ tasks: 70000 })).toBe(100);
    // Four runs count as twice the tasks, and more runs add nothing: 25 problems run 100 times are still 25 problems.
    expect(sizeScore({ tasks: 50, runs: 4 })).toBe(sizeScore({ tasks: 100 }));
    expect(sizeScore({ tasks: 25, runs: 100 })).toBe(sizeScore({ tasks: 50 }));
    expect(sizeScore({ tasks: 5000, votes: true })).toBe(sizeScore({ tasks: 500 }));
  });

  it("awards MazeBench a +15 bonus for being verified by Epoch AI", () => {
    const ids = ["mazebench", "bg-maze-bench"];
    const all = benchmarkQuality(
      snapshot(
        ids.map((id) => benchmark(id)),
        ids.flatMap(
          (id) =>
            [
              [id, "a@low", 40],
              [id, "b@low", 60],
            ] as Array<[string, string, number]>,
        ),
      ),
    );
    for (const id of ids) {
      const q = all.find((x) => x.id === id)!;
      expect(q.adjustments).toContainEqual({ id: "epochVerified", label: "Verified by Epoch AI", points: 15 });
      const base = q.factors.reduce((sum, f) => sum + f.score * f.weight, 0);
      expect(q.baseScore).toBe(Math.round(base));
      // MazeBench itself is Priors Recommended too, so it gets both bonuses.
      expect(q.score).toBe(Math.min(100, Math.round(base + (id === "mazebench" ? 30 : 15))));
    }
  });

  it("reports baseScore before bonuses and penalties alongside the adjusted score", () => {
    const benches = [
      benchmark("simplebench"),
      benchmark("aa-terminalbench-v2-1"),
      benchmark("plain-bench"),
      benchmark("khalilbench"),
    ];
    const all = benchmarkQuality(
      snapshot(
        benches,
        benches.flatMap(
          (b) =>
            [
              [b.id, "a@low", 40],
              [b.id, "b@low", 60],
            ] as Array<[string, string, number]>,
        ),
      ),
    );
    const byId = (id: string) => all.find((x) => x.id === id)!;
    // Preferred (+15) lifts score above baseScore.
    expect(byId("simplebench").score).toBeGreaterThan(byId("simplebench").baseScore);
    // Superseded (-25) lowers score below baseScore.
    expect(byId("aa-terminalbench-v2-1").score).toBeLessThan(byId("aa-terminalbench-v2-1").baseScore);
    // No adjustments means baseScore equals score.
    expect(byId("plain-bench").adjustments).toEqual([]);
    expect(byId("plain-bench").baseScore).toBe(byId("plain-bench").score);
    // Non-serious benchmarks stay 0 both before and after.
    expect([byId("khalilbench").baseScore, byId("khalilbench").score]).toEqual([0, 0]);
  });
});
