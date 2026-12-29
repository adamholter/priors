import { describe, expect, it } from "vitest";
import { defaultConfig } from "@/engine";
import { loadSnapshot } from "@/data/load";
import { ownRanking, standingIn, whyUnranked } from "./model-ranks";
import { defaultPreset, modelView, presetConfig } from "./model-view";
import { FINISHED_DAY } from "@/data/finished-day";

const mix = (weights: Record<string, number>, extra: object = {}) => ({
  ...defaultConfig(undefined as never),
  weights,
  ...extra,
});

describe("why a ranking leaves a model out", () => {
  const w = { a: 1, b: 1, c: 2 };
  it("counts the share of the mix's weight the model has results on", () => {
    const u = whyUnranked(mix(w, { strictness: 50 }), ["a", "c"], undefined, "2026-11-01");
    expect(u).toMatchObject({ reason: "coverage", floor: 0.5 });
    expect(u.share).toBeCloseTo(0.75);
    expect(whyUnranked(mix(w), ["x"], undefined, "2026-11-01").share).toBe(0);
  });
  it("blames the release date only when the floor is met", () => {
    const m = mix(w, { strictness: 50, releasedAfter: "2026-05-01" });
    expect(whyUnranked(m, ["a", "c"], "2023-05-10", "2026-11-01")).toMatchObject({
      reason: "release",
      cutoff: "2026-05-01",
    });
    expect(whyUnranked(m, ["a"], "2023-05-10", "2026-11-01").reason).toBe("coverage");
    expect(whyUnranked(m, ["a", "c"], "2026-06-01", "2026-11-01").reason).toBe("coverage");
  });
  it("starts the default ranking six months before the snapshot, and no cutoff where the mix has none", () => {
    expect(whyUnranked(mix(w), ["a"], "2020-01-01", "2026-11-01").cutoff).toBe("2026-05-01");
    expect(whyUnranked(mix(w, { releasedAfter: "" }), ["a", "c", "b"], "2020-01-01", "2026-11-01").reason).toBe(
      "coverage",
    );
  });
});

describe("where a model stands, on the committed snapshot", async () => {
  const snap = (await loadSnapshot(FINISHED_DAY))!;
  const config = defaultConfig(snap);
  const first = modelView(snap, snap.models[0].id, config, config);
  const ids = snap.models.map((m) => m.id);
  const placed = (id: string) => standingIn(snap, presetConfig(snap, defaultPreset(snap, id)), id);
  const unplaced = ids.filter((id) => !placed(id));

  it("agrees with the model page's own view", () => {
    for (const id of ids.slice(0, 15)) {
      const key = defaultPreset(snap, id),
        view = modelView(snap, id, presetConfig(snap, key), config),
        st = standingIn(snap, presetConfig(snap, key), id);
      expect(st ? { rank: st.rank, of: st.of, loose: st.loose } : null).toEqual(
        view.mine.length ? { rank: view.place + 1, of: view.models, loose: view.loose } : null,
      );
    }
    expect(first.models).toBeGreaterThan(0);
  });
  it("finds models no standard ranking places, and says why in the view", () => {
    expect(unplaced.length).toBeGreaterThan(0);
    const id = unplaced[0],
      view = modelView(snap, id, presetConfig(snap, "preset:general"), config);
    expect(view.mine).toEqual([]);
    expect(view.unranked).toBeDefined();
    expect(
      modelView(
        snap,
        ids.find((x) => placed(x))!,
        config,
        config,
      ).unranked,
    ).toBeUndefined();
  });

  describe("the ranking made from a model's own benchmarks", () => {
    const withOwn = unplaced.filter((id) => ownRanking(snap, id));
    it("is eight or fewer current benchmarks at equal weight, the most shared first", () => {
      expect(withOwn.length).toBeGreaterThan(0);
      const own = ownRanking(snap, withOwn[0])!;
      expect(own.benchmarks.length).toBeGreaterThanOrEqual(3);
      expect(own.benchmarks.length).toBeLessThanOrEqual(8);
      expect(own.benchmarks.map((b) => b.models)).toEqual(
        [...own.benchmarks.map((b) => b.models)].sort((a, b) => b - a),
      );
      expect(Object.keys(own.config.weights).sort()).toEqual(own.benchmarks.map((b) => b.id).sort());
      expect(Object.values(own.config.weights).every((x) => x === 1)).toBe(true);
      expect(own.config).toMatchObject({ releasedAfter: "", strictness: 50, variants: "all" });
      expect(ownRanking(snap, withOwn[0])).toBe(own);
    });
    it("places a model the standard rankings do not", () => {
      for (const id of withOwn.slice(0, 2)) {
        const st = standingIn(snap, ownRanking(snap, id)!.config, id);
        expect(st).not.toBeNull();
        expect(st!.rank).toBeGreaterThan(0);
        expect(st!.rank).toBeLessThanOrEqual(st!.of);
      }
    });
  });
});
