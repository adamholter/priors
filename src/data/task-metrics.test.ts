import { describe, expect, it } from "vitest";
import type { Observation, Snapshot } from "./types";
import { costSourceOf, taskMetricData, taskMetricOptions } from "./task-metrics";
import { computeIndex, defaultConfig } from "../engine";
import { decodeIndex, encodeIndex } from "../lib/url";
import { metricPanels } from "../lib/metrics";

const obs = (benchmarkId: string, variantId: string, value: number, extra: Partial<Observation> = {}): Observation => ({
  benchmarkId,
  variantId,
  value,
  observedAt: "2026-09-27",
  sourceUrl: "https://example.com",
  ...extra,
});
const snapshot: Snapshot = {
  version: 1,
  date: "2026-09-27",
  generatedAt: "2026-09-27",
  labs: [],
  series: [],
  sources: [],
  models: ["a", "b"].map((id) => ({ id, name: id, labId: "test", kind: "llm", reasoning: true, aliases: [] })),
  variants: [
    { id: "a@high", modelId: "a", effort: "high" },
    { id: "a@low", modelId: "a", effort: "low" },
    { id: "b@high", modelId: "b", effort: "high" },
  ],
  benchmarks: ["terminalbench-4", "aa-cost-per-task-index", "aa-intelligence-index-v4"].map((id) => ({
    id,
    name: id,
    sourceId: "test",
    url: "",
    description: "",
    unit: "percent",
    higherIsBetter: true,
    category: "agentic",
  })),
  observations: [
    obs("terminalbench-4", "a@high", 90, { costUsd: 8, durationSec: 1200, harness: "Agent A" }),
    obs("terminalbench-4", "a@high", 80, { costUsd: 20, durationSec: 4000, harness: "Agent B" }),
    obs("terminalbench-4", "a@low", 70, { costUsd: 2 }),
    obs("aa-cost-per-task-index", "a@high", 0.1),
    obs("aa-cost-per-task-index", "b@high", 0.2),
    obs("aa-intelligence-index-v4", "a@high", 80, { details: { estimatedDecodeSecondsPerTask: 25 } }),
    obs("aa-intelligence-index-v4", "b@high", 70, { details: { estimatedDecodeSecondsPerTask: 30 } }),
  ],
};
const config = {
  ...defaultConfig(snapshot),
  weights: { "aa-intelligence-index-v4": 1 },
  strictness: 0,
  variants: "all" as const,
  releasedAfter: "",
};

describe("task metric sources", () => {
  it("uses only the picked source's measurements and preserves selections", () => {
    const source = "deepswe-1.1" as const;
    const s = {
      ...snapshot,
      observations: [
        ...snapshot.observations,
        obs(source, "a@high", 80, { costUsd: 6, durationSec: 900 }),
        obs("deepswe-1", "b@high", 70, { costUsd: 100, durationSec: 500 }),
      ],
    };
    const selected = { ...config, costSource: source, timeSource: source };
    const ranked = computeIndex(s, selected).ranked;
    expect(ranked.find((r) => r.variant.id === "a@high")?.costUsd).toBe(6);
    expect(ranked.find((r) => r.variant.id === "b@high")?.costUsd).toBeUndefined();
    expect(taskMetricData(s, source, "time").get("a@low")).toBeUndefined();
    expect(taskMetricData(s, source, "cost").modelCount).toBe(1);
    expect(
      metricPanels(s, ranked, source)[0]
        .chart?.points(ranked)
        .map((p) => p.x),
    ).toEqual([900]);
    const restored = decodeIndex(encodeIndex(selected), "test")!;
    expect(restored.costSource).toBe(source);
    expect(restored.timeSource).toBe(source);
    expect(taskMetricOptions(s, "cost").some((o) => o.id.startsWith("vals"))).toBe(false);
  });
  it("counts unique models separately by metric, ignoring invalid data", () => {
    const s = {
      ...snapshot,
      observations: [...snapshot.observations, obs("terminalbench-4", "b@high", 60, { costUsd: NaN, durationSec: -1 })],
    };
    expect(taskMetricOptions(s, "cost").map((x) => x.modelCount)).toEqual([2, 1, 0, 0, 0]);
    expect(taskMetricData(s, "terminalbench-4", "time").modelCount).toBe(1);
    expect(taskMetricData(s, "terminalbench-4", "time").get("a@low")).toBeUndefined();
  });
  it("reads T3 Code's cost per effort from its ClickHouse rows once they are priced, and the usage rows before", () => {
    const turnTime = { ...snapshot.benchmarks[0], id: "t3-turn-time" };
    const usage = obs("t3-usage-share", "a@high", 12, { costUsd: 0.6, durationSec: 300 });
    const unpriced = {
      ...snapshot,
      benchmarks: [...snapshot.benchmarks, turnTime],
      observations: [...snapshot.observations, usage, obs("t3-turn-time", "a@low", 2, { durationSec: 120 })],
    };
    expect(taskMetricData(unpriced, "t3-code", "cost").get("a@high")?.value).toBe(0.6);
    expect(taskMetricData(unpriced, "t3-code", "time").get("a@low")?.value).toBe(120);
    const priced = {
      ...unpriced,
      observations: [
        ...snapshot.observations,
        usage,
        obs("t3-turn-time", "a@low", 2, { durationSec: 120, costUsd: 0.25 }),
        obs("t3-turn-time", "b@high", 3, { durationSec: 200, costUsd: 0.4 }),
      ],
    };
    expect(taskMetricData(priced, "t3-code", "cost").get("a@low")?.value).toBe(0.25);
    expect(taskMetricData(priced, "t3-code", "cost").get("a@high")).toBeUndefined();
    expect(taskMetricData(priced, "t3-code", "cost").modelCount).toBe(2);
  });
  it("reads Terminal-Bench 4.1's trials once the snapshot has them, and 4.0's before", () => {
    const tb41 = { ...snapshot.benchmarks[0], id: "terminalbench-4.1" };
    const s = {
      ...snapshot,
      benchmarks: [...snapshot.benchmarks, tb41],
      observations: [
        ...snapshot.observations,
        obs("terminalbench-4.1", "b@high", 61, { costUsd: 5, durationSec: 700 }),
      ],
    };
    expect(taskMetricData(s, "terminalbench-4", "cost").get("b@high")?.value).toBe(5);
    expect(taskMetricData(s, "terminalbench-4", "cost").get("a@high")).toBeUndefined();
    expect(taskMetricData(snapshot, "terminalbench-4", "cost").get("a@high")?.value).toBe(8);
  });
  it("preserves the selected harness and exact effort without source fallback", () => {
    const data = taskMetricData(snapshot, "terminalbench-4", "cost");
    expect(data.get("a@high")?.value).toBe(8);
    expect(data.get("a@high~aa-config")).toBeUndefined();
    expect(data.get("a@max")).toBeUndefined();
    expect(data.get("b@high")).toBeUndefined();
  });
  it("accepts recorded legacy aliases while keeping actual configurations independent", () => {
    const s: Snapshot = {
      ...snapshot,
      variants: [
        { ...snapshot.variants[0], aliases: ["a@high~old-source-id"] },
        ...snapshot.variants.slice(1),
        { id: "a@high~no-fallback", modelId: "a", effort: "high", configuration: "no-fallback" },
      ],
      observations: [...snapshot.observations, obs("terminalbench-4", "a@high~no-fallback", 65, { costUsd: 3 })],
    };
    const data = taskMetricData(s, "terminalbench-4", "cost");
    expect(data.get("a@high~old-source-id")?.value).toBe(8);
    expect(data.get("a@high~no-fallback")?.value).toBe(3);
    expect(data.get("a@high~unmeasured-harness")).toBeUndefined();
  });
  it("switches cost without changing rankings or borrowing AA costs for missing TB models", () => {
    const aa = computeIndex(snapshot, config);
    const tb = computeIndex(snapshot, { ...config, costSource: "terminalbench-4" });
    expect(aa.ranked.map((r) => [r.variant.id, r.score])).toEqual(tb.ranked.map((r) => [r.variant.id, r.score]));
    expect(aa.ranked.find((r) => r.variant.id === "a@high")?.costUsd).toBe(0.1);
    expect(tb.ranked.find((r) => r.variant.id === "a@high")?.costUsd).toBe(8);
    expect(tb.ranked.find((r) => r.variant.id === "b@high")?.costUsd).toBeUndefined();
  });
  it("preserves AA mix-weighted costs without applying them to Terminal-Bench", () => {
    const s = {
      ...snapshot,
      observations: snapshot.observations.map((o) =>
        o.benchmarkId === "aa-intelligence-index-v4" ? { ...o, sourceModelId: "aa-model", costUsd: 3 } : o,
      ),
    };
    expect(computeIndex(s, config).ranked[0].costUsd).toBe(3);
    expect(computeIndex(s, { ...config, costSource: "terminalbench-4" }).ranked[0].costUsd).toBe(8);
  });
  it("uses trial duration for TB and keeps the selector available for empty charts", () => {
    const ranked = computeIndex(snapshot, config).ranked;
    expect(
      metricPanels(snapshot, ranked, "terminalbench-4")[0]
        .chart?.points(ranked)
        .map((p) => p.x),
    ).toEqual([1200]);
    expect(metricPanels(snapshot, [], "terminalbench-4")[0].id).toBe("tpt");
    expect(
      metricPanels(snapshot, ranked)[0]
        .chart?.points(ranked)
        .map((p) => p.x),
    ).toEqual([25, 30]);
  });
  it("round trips independent choices and ignores unknown source IDs", () => {
    const c = { ...config, costSource: "terminalbench-4" as const, timeSource: "aa" as const };
    const restored = decodeIndex(encodeIndex(c), c.id)!;
    expect(restored.costSource).toBe("terminalbench-4");
    expect(restored.timeSource ?? "aa").toBe("aa");
    expect(decodeIndex(encodeIndex(config) + "|costsrc=bad|timesrc=bad", "test")?.costSource).toBeUndefined();
    expect(decodeIndex(encodeIndex({ ...config, timeSource: "terminalbench-4" }), "test")?.timeSource).toBe(
      "terminalbench-4",
    );
  });
  it("defaults cost per task to Artificial Analysis, T3 Code costs or not, and keeps an explicit pick", () => {
    const turnTime = { ...snapshot.benchmarks[0], id: "t3-turn-time" };
    const rows = ["a@high", "b@high", "c@high", "d@high", "e@high"].map((v, i) =>
      obs("t3-turn-time", v, 2, { durationSec: 120, costUsd: 0.5 + i }),
    );
    const variants = [
      ...snapshot.variants,
      ...["c", "d", "e"].map((m) => ({ ...snapshot.variants[0], id: `${m}@high`, modelId: m })),
    ];
    const models = [...snapshot.models, ...["c", "d", "e"].map((id) => ({ ...snapshot.models[0], id, name: id }))];
    const t3 = {
      ...snapshot,
      benchmarks: [...snapshot.benchmarks, turnTime],
      models,
      variants,
      observations: [...snapshot.observations, ...rows],
    };
    expect([costSourceOf(), costSourceOf("t3-code")]).toEqual(["aa", "t3-code"]);
    // The engine prices cost per task from the default source.
    const cfg = { ...config, costBasis: "api" as const };
    expect(computeIndex(t3, cfg).ranked.find((r) => r.variant.id === "a@high")?.costUsd).toBe(0.1);
    expect(
      computeIndex(t3, { ...cfg, costSource: "t3-code" }).ranked.find((r) => r.variant.id === "a@high")?.costUsd,
    ).toBe(0.5);
    // An explicit pick survives a link, so it is not swapped for the default.
    for (const costSource of ["aa", "t3-code"] as const)
      expect(decodeIndex(encodeIndex({ ...cfg, costSource }), "test")?.costSource).toBe(costSource);
    // A lineup T3 Code barely covers reads AA when no source was chosen: T3's only row for f is effort-unstated (`f@default`), which never
    // matches the f@high the view ranks, so T3 alone would draw an empty time chart (request k57fd774).
    const f = {
      ...t3,
      models: [...models, { ...snapshot.models[0], id: "f", name: "f" }],
      variants: [
        ...variants,
        { ...snapshot.variants[0], id: "f@high", modelId: "f" },
        { ...snapshot.variants[0], id: "f@default", modelId: "f", effort: "default" as const },
      ],
      observations: [
        ...t3.observations,
        obs("aa-intelligence-index-v4", "f@high", 60, { details: { estimatedDecodeSecondsPerTask: 40 } }),
        obs("aa-cost-per-task-index", "f@high", 0.3),
        obs("t3-turn-time", "f@default", 2, { durationSec: 90, costUsd: 9 }),
      ],
    };
    const onlyF = computeIndex(f, { ...cfg, onlyModels: ["f"] });
    expect([onlyF.costSource, onlyF.timeSource, onlyF.ranked.map((r) => [r.variant.id, r.costUsd])]).toEqual([
      "aa",
      "aa",
      [["f@high", 0.3]],
    ]);
    const pickedT3 = computeIndex(f, { ...cfg, onlyModels: ["f"], costSource: "t3-code", timeSource: "t3-code" });
    expect([pickedT3.costSource, pickedT3.timeSource, pickedT3.ranked[0].costUsd]).toEqual([
      "t3-code",
      "t3-code",
      undefined,
    ]);
  });
});
