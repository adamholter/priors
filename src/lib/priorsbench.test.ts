import { describe, expect, it } from "vitest";
import type { Snapshot } from "@/data/types";
import { dedupe, headToHead, history, rankBands, rate, voteCount, type Ranking } from "./priorsbench";
import { buildBoard } from "./priorsbench-board";
import {
  beliefGap,
  closestPairs,
  dailyRanks,
  eloExpected,
  formatExploreSearch,
  modelOpponents,
  pairLookup,
  parseExploreSearch,
  presetModelIds,
  sliceHistory,
  sortRows,
  upsetPairs,
} from "./priorsbench-explore";

const DAY = 86_400_000,
  now = Date.parse("2026-11-22T00:00:00Z");
const many = (lineup: string[], n: number, start = now - 30 * DAY, focus = "general"): Ranking[] =>
  Array.from({ length: n }, (_, i) => ({ lineup, focus, createdAt: start + i * 3_600_000 * 25 }));

describe("PriorsBench", () => {
  it("rates the model people put first highest, and leaves out models in too few rankings", () => {
    const r = rate([...many(["a", "b", "c"], 20), ...many(["b", "c", "d"], 3)], { asOf: now });
    expect(r.map((x) => x.modelId)).toEqual(["a", "b", "c"]);
    expect(r[0].rating).toBeGreaterThan(r[1].rating);
  });
  it("counts the same lineup saved twice within a day once", () => {
    const one = { lineup: ["a", "b"], focus: "general", createdAt: now - DAY };
    expect(
      dedupe([one, { ...one, createdAt: one.createdAt + 60_000 }, { ...one, createdAt: one.createdAt + 2 * DAY }]),
    ).toHaveLength(2);
  });
  it("lets recent rankings outweigh old ones", () => {
    const old = many(["a", "b"], 20, now - 200 * DAY),
      recent = many(["b", "a"], 20, now - 25 * DAY);
    expect(rate([...old, ...recent], { asOf: now })[0].modelId).toBe("b");
  });
  it("ignores unknown focuses and caps a day flooded with rankings", () => {
    const steady = Array.from({ length: 150 }, (_, i) => ({
      lineup: ["a", "b", `s${i}`],
      focus: "general",
      createdAt: now - (2 + Math.floor(i / 5)) * DAY + i,
    }));
    const flood = Array.from({ length: 2000 }, (_, i) => ({
      lineup: ["b", "a", `x${i}`],
      focus: "general",
      createdAt: now - DAY + i,
    }));
    const junk = Array.from({ length: 2000 }, (_, i) => ({
      lineup: ["b", "a", `y${i}`],
      focus: "spam",
      createdAt: now - 2 * DAY + i,
    }));
    expect(rate([...steady, ...flood, ...junk], { asOf: now })[0].modelId).toBe("a");
  });
  it("gives an interval around each rating and a weekly history", () => {
    const rankings = [...many(["a", "b", "c"], 15), ...many(["a", "c", "b"], 15)];
    const [top] = rate(rankings, { asOf: now, bootstrap: 30 });
    expect(top.ci![0]).toBeLessThanOrEqual(top.rating);
    expect(top.ci![1]).toBeGreaterThanOrEqual(top.rating);
    expect(history(rankings, { now }).at(-1)!.date).toBe("2026-11-22");
  });
  it("keeps published ratings to the decimal: repeats, a busy day, an unknown model, a model named twice", () => {
    const ids = ["a", "b", "c", "d", "e"],
      known = (id: string) => id !== "gone";
    const rankings = Array.from({ length: 170 }, (_, i) => ({
      lineup: [...ids.slice(i % 5), ...ids.slice(0, i % 3), "gone"],
      focus: i % 4 ? "general" : "knowledge",
      createdAt: now - (i < 100 ? 1 : i % 40) * DAY - i * 60_000,
    }));
    expect(
      rate(rankings, { asOf: now, known, bootstrap: 20 }).map((r) => [r.modelId, r.rating, r.ci, r.rankings, r.weight]),
    ).toEqual([
      ["c", 1156.6, [1102.8, 1219.7], 56, 41.6],
      ["d", 1041.9, [1004.1, 1098.8], 76, 56.3],
      ["b", 1024.9, [884.7, 1110.9], 56, 41.4],
      ["a", 892.3, [812.7, 987.4], 70, 51.7],
      ["e", 887.2, [828.8, 949.4], 90, 66.7],
    ]);
    expect(
      history(rankings, { now, known, stepDays: 14 }).map((d) =>
        d.ratings.map((r) => `${r.modelId} ${r.rating}`).join(", "),
      ),
    ).toEqual([
      "",
      "c 1139.7, b 1043.2, d 1028.1, a 901.1, e 889.1",
      "c 1142.2, d 1031.8, b 1028.4, a 909.6, e 890.2",
      "c 1156.6, d 1041.9, b 1024.9, a 892.3, e 887.2",
    ]);
  });
  it("rates until settled: every model's expected wins match its own, even in a long one-sided chain", () => {
    const ids = Array.from({ length: 40 }, (_, i) => `m${i}`);
    const rankings = Array.from({ length: 1500 }, (_, i) => {
      const a = i % 37;
      return {
        lineup: i % 6 ? ids.slice(a, a + 4) : ids.slice(a, a + 4).reverse(),
        focus: "general",
        createdAt: now - (i % 25) * DAY - i,
      };
    });
    const r = rate(rankings, { asOf: now });
    expect(r.map((x) => x.modelId)).toEqual(ids);
    // The virtual games are the only pull toward 1000, so their results have to balance out at half.
    expect(r.reduce((t, x) => t + eloExpected(x.rating, 1000), 0) / r.length).toBeCloseTo(0.5, 3);
  });
  it("counts head-to-head placements, votes and rank bands", () => {
    const rankings = [
      { lineup: ["a", "b", "c"], focus: "general", createdAt: now - DAY },
      { lineup: ["b", "a"], focus: "knowledge", createdAt: now - 2 * DAY },
    ];
    const m = headToHead(rankings, ["a", "b"]);
    expect(m[0][1]).toEqual({ above: 1, both: 2 });
    expect(m[1][0]).toEqual({ above: 1, both: 2 });
    expect(voteCount(rankings)).toBe(4);
    const bands = rankBands([
      { modelId: "a", rating: 1200, ci: [1150, 1250], rankings: 20, weight: 20 },
      { modelId: "b", rating: 1180, ci: [1100, 1220], rankings: 20, weight: 20 },
      { modelId: "c", rating: 900, ci: [880, 920], rankings: 20, weight: 20 },
    ]);
    expect(bands.get("a")).toEqual([1, 2]);
    expect(bands.get("c")).toEqual([3, 3]);
  });

  it("builds full-model history, compact bidirectional h2h, daily activity, and explore helpers", async () => {
    const ids = Array.from({ length: 12 }, (_, i) => `m${i + 1}`);
    const snap = {
      date: "2026-11-22",
      generatedAt: "2026-11-22T00:00:00Z",
      sources: [],
      benchmarks: [],
      variants: [],
      observations: [],
      labs: [
        { id: "alpha", name: "Alpha", color: "#2F4FB0" },
        { id: "beta", name: "Beta", color: "#C2410C" },
      ],
      models: ids.map((id, i) => ({ id, name: `Model ${i + 1}`, labId: i % 2 === 0 ? "alpha" : "beta" })),
    } as unknown as Snapshot;
    const rankings: Ranking[] = [
      ...many(ids, 20, now - 40 * DAY, "capabilities"),
      ...many([...ids].reverse().slice(0, 6).concat(ids.slice(0, 6)), 12, now - 14 * DAY, "capabilities"),
    ];
    const board = await buildBoard(rankings, snap, now);
    const all = board.views[0];
    // Every rated model (all 12, not capped at 10) is in both history and h2h.
    expect(all.rows).toHaveLength(12);
    expect(all.history.series).toHaveLength(12);
    expect(all.h2h.models).toHaveLength(12);
    expect(board.activity.total.reduce((s, n) => s + n, 0)).toBe(board.totals.rankings);

    // Bidirectional lookup agrees and sums to 100%.
    const lookup = pairLookup(all.h2h);
    const ab = lookup("m1", "m2")!;
    const ba = lookup("m2", "m1")!;
    expect(ab.both).toBe(ba.both);
    expect(ab.share + ba.share).toBeCloseTo(1, 6);
    expect(eloExpected(1400, 1000)).toBeCloseTo(10 / 11, 5);

    // Daily ranks place highest-Elo model at #1 on each day.
    const ranks = dailyRanks(all.history.series);
    const lastDay = all.history.dates.length - 1;
    const leaderId = all.rows[0].id;
    expect(ranks.get(leaderId)![lastDay]).toBe(1);

    // Range slicing trims leading all-null days for newer models.
    const sliced = sliceHistory(
      ["2026-11-01", "2026-11-02", "2026-11-03"],
      [{ id: "x", values: [null, 1200, 1250] }],
      "all",
    );
    expect(sliced).toEqual({ dates: ["2026-11-02", "2026-11-03"], start: 1 });

    // Presets, opponents, closest calls, upsets, sort, and URL round-trip.
    expect(presetModelIds(all, "top5")).toHaveLength(5);
    expect(presetModelIds(all, "lab:alpha").every((id) => all.rows.find((r) => r.id === id)?.labId === "alpha")).toBe(
      true,
    );
    expect(modelOpponents(all, "m1").length).toBeGreaterThan(0);
    expect(closestPairs(all).length).toBeGreaterThan(0);
    expect(Array.isArray(upsetPairs(all))).toBe(true);
    expect(beliefGap(2, 5)).toBe(3);
    const rankOf = new Map(all.rows.map((r, i) => [r.id, i + 1]));
    expect(sortRows(all.rows, "rankings", "desc", rankOf)[0].rankings).toBeGreaterThanOrEqual(
      sortRows(all.rows, "rankings", "desc", rankOf).at(-1)!.rankings,
    );

    const qs = formatExploreSearch({
      focus: "capabilities",
      chart: "rank",
      range: "30d",
      preset: "custom",
      models: ["m1", "m12"],
      pair: ["m1", "m2"],
    });
    expect(parseExploreSearch(qs, board.views)).toEqual({
      focus: "capabilities",
      chart: "rank",
      range: "30d",
      preset: "custom",
      models: ["m1", "m12"],
      pair: ["m1", "m2"],
    });
    expect(formatExploreSearch({ focus: "all", chart: "elo", range: "all", preset: "top10", models: [] })).toBe("");
  });
});
