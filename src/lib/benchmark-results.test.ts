import { describe, expect, it } from "vitest";
import type { Benchmark, Observation } from "@/data/types";
import type { RankedVariant } from "@/engine";
import type { BenchMetric } from "./benchmark-metrics";
import {
  axisPct,
  buildResults,
  groupModels,
  RANK,
  scoreAxis,
  searchGroups,
  sortGroups,
  type Row,
} from "./benchmark-results";

const bench = (over: Partial<Benchmark> = {}) => ({ id: "t", name: "T", unit: "percent", ...over }) as Benchmark;
const ranked = (model: string, effort: string, score: number, extra: { raw?: number; cost?: number } = {}) =>
  ({
    model: { id: model, name: model.toUpperCase(), labId: "lab" },
    variant: { id: `${model}@${effort}`, modelId: model, effort },
    score,
    costUsd: extra.cost,
    values: extra.raw != null ? [{ raw: extra.raw }] : [],
  }) as unknown as RankedVariant;
const input = (table: RankedVariant[], over: Partial<Parameters<typeof buildResults>[0]> = {}) => ({
  table,
  b: bench(),
  hasCost: false,
  basis: "api" as const,
  apiObs: new Map<string, Observation>(),
  ci: false,
  harness: false,
  standard: [] as BenchMetric[],
  ...over,
});
const metric = (key: string, kind: BenchMetric["kind"], values: [string, number][]) =>
  ({ id: key, key, label: `${key} per task`, kind, better: "lower", values: new Map(values) }) as BenchMetric;

const table = [
  ranked("a", "xhigh", 70, { raw: 70, cost: 4 }),
  ranked("b", "high", 60, { raw: 60, cost: 1 }),
  ranked("a", "high", 58, { raw: 58, cost: 0.5 }),
  ranked("a", "low", 40, { raw: 40 }),
  ranked("b", "low", 59.5, { raw: 59.5, cost: 0.2 }),
];
const model = () =>
  buildResults(
    input(table, {
      hasCost: true,
      standard: [
        metric("steps", "count", [
          ["a@xhigh", 30],
          ["a@high", 22],
          ["b@high", 40],
        ]),
      ],
    }),
  );

describe("buildResults", () => {
  it("prints the published value, one row per variant, and keeps only measures some row has", () => {
    const m = model();
    expect(m.rows.map((r) => r.text)).toEqual(["70.0%", "60.0%", "58.0%", "40.0%", "59.5%"]);
    expect(m.measures.map((x) => x.key)).toEqual(["cost", "steps"]);
    expect(m.rows[0].v).toEqual({ cost: 4, steps: 30 });
    expect(m.rows[3].v).toEqual({});
  });
  it("falls back to the index score where a result has no published value", () => {
    const r = buildResults(input([ranked("a", "high", 41.26)])).rows[0];
    expect([r.score, r.text]).toEqual([41.26, "41.3"]);
  });
  it("splits subscription and API cost only on the subscription basis", () => {
    const obs = new Map([["a@xhigh", { costUsd: 9 } as Observation]]);
    const sub = buildResults(
      input([ranked("a", "xhigh", 1, { cost: 2 })], { hasCost: true, basis: "subscription", apiObs: obs }),
    );
    expect(sub.measures.map((x) => x.label)).toEqual(["Plan cost", "API cost"]);
    expect(sub.rows[0].v).toEqual({ cost: 2, api: 9 });
    const api = buildResults(input([ranked("a", "xhigh", 1, { cost: 2 })], { hasCost: true, apiObs: obs }));
    expect(api.measures.map((x) => x.label)).toEqual(["Cost"]);
  });
  it("flags launch claims, and a harness shared by every row is one constant", () => {
    const obs = new Map([
      ["a@high", { harness: "h", details: { launchClaim: 1 } } as unknown as Observation],
      ["b@high", { harness: "h" } as Observation],
    ]);
    const t = [ranked("a", "high", 2), ranked("b", "high", 1)];
    const m = buildResults(input(t, { apiObs: obs, harness: true }));
    expect(m.rows.map((r) => r.launch)).toEqual([true, false]);
    expect([m.harnessConst, m.harnessVaries]).toEqual(["h", false]);
    const mixed = buildResults(
      input(t, {
        apiObs: new Map([
          ["a@high", { harness: "h" } as Observation],
          ["b@high", { harness: "k" } as Observation],
        ]),
        harness: true,
      }),
    );
    expect([mixed.harnessConst, mixed.harnessVaries]).toEqual([undefined, true]);
  });
});

describe("one row per model", () => {
  const rows = model().rows,
    groups = groupModels(rows);
  it("groups by model in order of first appearance, best effort first, with sequential ranks", () => {
    expect(groups.map((g) => [g.id, g.rank, g.best.variant.id, g.rows.length])).toEqual([
      ["a", 1, "a@xhigh", 3],
      ["b", 2, "b@high", 2],
    ]);
  });
  it("ranks a model on its best run, not on a higher score its author estimated", () => {
    const row = (m: string, e: string, score: number, est = false) =>
      ({ ...ranked(m, e, score, { raw: score }), ...(est ? { authorEstimate: true } : {}) }) as RankedVariant;
    const list = groupModels(
      buildResults(
        input([row("a", "xhigh", 9, true), row("b", "max", 8), row("a", "high", 7), row("c", "max", 6, true)]),
      ).rows,
    );
    expect(list.map((g) => [g.rank, g.best.variant.id, g.rows.length])).toEqual([
      [1, "b@max", 1],
      [2, "a@high", 2],
      [3, "c@max", 1],
    ]);
  });
  it("searches names, ids and efforts, every word having to match", () => {
    expect(searchGroups(groups, "").length).toBe(2);
    expect(searchGroups(groups, "A").map((g) => g.id)).toEqual(["a"]);
    expect(searchGroups(groups, "xhigh").map((g) => g.id)).toEqual(["a"]);
    expect(searchGroups(groups, "b low").map((g) => g.id)).toEqual(["b"]);
    expect(searchGroups(groups, "a low zzz")).toEqual([]);
    expect(searchGroups(groups, "default")).toEqual([]);
  });
  it("sorts by a model's lowest value of a measure, models without it last, ties by rank", () => {
    expect(sortGroups(groups, { key: "cost", rev: false }).map((g) => g.id)).toEqual(["b", "a"]); // b's lowest is 0.2, a's 0.5
    expect(sortGroups(groups, { key: "cost", rev: true }).map((g) => g.id)).toEqual(["a", "b"]);
    expect(sortGroups(groups, { key: "steps", rev: false }).map((g) => g.id)).toEqual(["a", "b"]); // a 22, b 40
    expect(sortGroups(groups, { key: "api", rev: false }).map((g) => g.id)).toEqual(["a", "b"]); // nobody has it: rank order
    expect(sortGroups(groups, RANK)).toBe(groups);
    expect(sortGroups(groups, { key: "score", rev: true }).map((g) => g.id)).toEqual(["b", "a"]);
  });
});

describe("the score axis", () => {
  const rowsOf = (scores: number[]) => scores.map((score, i) => ({ id: `${i}`, score }) as Row);
  it("counts percent from zero with round ends", () => {
    const a = scoreAxis(rowsOf([70, 58, 41]), bench(), false);
    expect([a.lo, a.hi]).toEqual([0, 80]);
    expect(a.ticks[0]).toBe(0);
    expect(axisPct(a, 40)).toBe(50);
  });
  it("runs best to the right when lower is better", () => {
    const a = scoreAxis(rowsOf([5, 10, 20]), bench(), true);
    expect(a.pos(5)).toBeGreaterThan(a.pos(20));
  });
});
