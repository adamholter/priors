import { existsSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import type { Benchmark, Snapshot } from "@/data/types";
import type { HistoryArchive } from "@/lib/history-archive";
import {
  benchmarkLinks,
  benchmarkSearchDescription,
  benchmarkTitle,
  modelTitle,
  primaryBenchmark,
} from "./benchmark-seo";
import { changeDates } from "./sitemap-dates";

const bench = (id: string, name: string, extra: Partial<Benchmark> = {}) =>
  ({
    id,
    name,
    sourceId: "own",
    url: "",
    description: `${name} tests agents. It has many tasks.`,
    unit: "percent",
    higherIsBetter: true,
    category: "coding",
    ...extra,
  }) as Benchmark;
const standing = (rows: [string, number][], models = rows.length, costed = 0) =>
  ({
    models,
    costed: Array(costed),
    best: rows.map(([name, raw]) => ({ model: { name }, values: [{ raw }] })),
  }) as unknown as Parameters<typeof benchmarkSearchDescription>[1];

it("titles a page with what people search, once", () => {
  expect(benchmarkTitle(bench("arc-agi-3", "ARC-AGI-3"))).toBe("ARC-AGI-3 benchmark leaderboard");
  expect(benchmarkTitle(bench("clockbench", "ClockBench"))).toBe("ClockBench leaderboard");
  expect(benchmarkTitle(bench("aa-humanitys-last-exam", "Humanity's Last Exam"))).toBe(
    "Humanity's Last Exam (HLE) leaderboard",
  );
  expect(modelTitle({ id: "claude-opus-5.6", name: "Opus 5.6" })).toBe("Claude Opus 5.6 benchmarks and cost");
  expect(modelTitle({ id: "gpt-6", name: "GPT-6" })).toBe("GPT-6 benchmarks and cost");
});

it("describes a page by who leads it, in 160 characters or fewer", () => {
  const b = bench("arc-agi-3", "ARC-AGI-3");
  expect(
    benchmarkSearchDescription(
      b,
      standing(
        [
          ["GPT-6", 41.2],
          ["Opus 5.6", 39],
          ["Grok 5", 20],
        ],
        30,
        12,
      ),
    ),
  ).toMatch(/^GPT-6 leads the ARC-AGI-3 leaderboard at 41\.2%, ahead of Opus 5\.6 .* 30 AI models ranked/);
  expect(
    benchmarkSearchDescription(
      b,
      standing([
        ["GPT-6", 41],
        ["Opus 5.6", 41],
        ["Grok 5", 20],
      ]),
    ),
  ).toMatch(/^GPT-6 and Opus 5\.6 tie for first/);
  const long = bench("x", "A benchmark with an exceptionally long name for its leaderboard", {
    description: "word ".repeat(80),
  });
  for (const s of [
    undefined,
    standing([
      ["A model with a very long name indeed 9.9 Preview", 1],
      ["Another model with a very long name 9.9 Preview", 0.5],
    ]),
  ])
    expect(benchmarkSearchDescription(long, s as never).length).toBeLessThanOrEqual(160);
});

it("points a dashboard's copy at the original, and nothing else", () => {
  const own = bench("terminal", "Terminal-Bench 4.1"),
    copy = bench("epoch-terminal", "Terminal-Bench 4.1", { sourceId: "boggs" }),
    alone = bench("epoch-x", "Only here", { sourceId: "boggs" });
  const all = [copy, own, alone];
  expect(all.map((b) => primaryBenchmark(all, b).id)).toEqual(["terminal", "terminal", "epoch-x"]);
});

it("links a model to each benchmark it has a published result on, with its best one", () => {
  const snapshot = {
    benchmarks: [bench("b", "B"), bench("c", "C", { higherIsBetter: false }), bench("none", "None")],
    observations: [
      ["b", "m@low", 10],
      ["b", "m@high", 30],
      ["c", "m@low", 5],
      ["c", "m@high", 9],
      ["none", "other@low", 1],
    ].map(([benchmarkId, variantId, value]) => ({ benchmarkId, variantId, value })),
  } as unknown as Snapshot;
  expect(benchmarkLinks(snapshot, "m")).toEqual([
    { id: "b", name: "B", value: "30.0%" },
    { id: "c", name: "C", value: "5.0%" },
  ]);
});

it("dates a page by the day it last gained a result, and leaves an unknown day out", () => {
  const snapshot = {
    date: "2026-12-24",
    benchmarks: [bench("b", "B"), bench("c", "C", { lastUpdated: "2026-11-02" }), bench("d", "D")],
    models: [],
    variants: [],
    observations: [],
  } as unknown as Snapshot;
  const archive = {
    firstSeen: () =>
      new Map([
        [
          "b",
          new Map([
            ["m", "2026-10-01"],
            ["n", "2026-12-01"],
          ]),
        ],
      ]),
  } as unknown as HistoryArchive;
  const { benchmarks, models } = changeDates(snapshot, archive);
  expect([...benchmarks]).toEqual([
    ["b", "2026-12-01"],
    ["c", "2026-11-02"],
  ]);
  expect(models.get("m")).toBe("2026-10-01");
});

it("serves the key IndexNow asks the site for", () => {
  const key = readFileSync("scripts/ops/index-now.mjs", "utf8").match(/KEY = "(\w+)"/)![1];
  expect(existsSync(`public/${key}.txt`) && readFileSync(`public/${key}.txt`, "utf8").trim()).toBe(key);
});
