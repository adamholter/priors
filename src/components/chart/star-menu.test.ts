import { describe, expect, it } from "vitest";
import type { RankedVariant } from "../../engine";
import type { HighlightModel } from "./highlight";
import type { ScatterPoint } from "./scatter-option";
import {
  STAR_CAP,
  addStars,
  allStarred,
  effortsFor,
  fitNames,
  labGroups,
  nameWidth,
  pickable,
  quickPicks,
  removeStars,
  starDelta,
  starPlace,
} from "./star-menu";

const model = (id: string, lab: string, labId = lab.toLowerCase()): HighlightModel => ({
  id,
  name: id.toUpperCase(),
  lab,
  labId,
});
const mark = (
  id: string,
  effort: string,
  x: number,
  score: number,
  labId = "a",
  releaseDate?: string,
): ScatterPoint => ({
  x,
  r: {
    model: { id, name: id, labId, releaseDate },
    variant: { id: `${id}@${effort}`, modelId: id, effort },
    score,
  } as unknown as RankedVariant,
});

describe("lab rows", () => {
  const models = [model("a1", "Alpha"), model("b1", "Beta"), model("a2", "Alpha"), model("c1", "baidu")];
  it("groups models by lab in the order each lab's best model ranks, keeping each model's rank", () => {
    const groups = labGroups(models);
    expect(groups.map((g) => g.name)).toEqual(["Alpha", "Beta", "Baidu"]);
    expect(groups[0].rows.map((r) => [r.m.id, r.rank])).toEqual([
      ["a1", 1],
      ["a2", 3],
    ]);
    expect(groups[2].labId).toBe("baidu");
  });
  it("lists the ranked models plus anything starred beyond them, and everything when no count is known", () => {
    const all = ["m1", "m2", "m3", "m4", "m5"].map((id) => model(id, "L"));
    expect(pickable(all, 3, []).map((m) => m.id)).toEqual(["m1", "m2", "m3"]);
    expect(pickable(all, 3, ["m5@high"]).map((m) => m.id)).toEqual(["m1", "m2", "m3", "m5"]);
    expect(pickable(all, undefined, []).length).toBe(5);
    expect(pickable(all, 9, []).length).toBe(5);
  });
  it("reads the efforts a model is starred at, skipping the default and a tier suffix", () => {
    expect(effortsFor(["a@high", "b@low", "a@xhigh~fast", "a", "a@default"], "a")).toEqual(["high", "xhigh"]);
  });
});

describe("quick picks", () => {
  const models = ["a", "b", "c", "d", "e", "f"].map((id, i) =>
    model(id, i % 2 ? "Beta" : "Alpha", i % 2 ? "beta" : "alpha"),
  );
  const pts = [
    mark("a", "high", 1, 50, "alpha", "2026-01-01"),
    mark("b", "high", 2, 70, "beta", "2026-03-01"),
    mark("c", "high", 3, 60, "alpha", "2026-05-01"),
    mark("d", "high", 4, 90, "beta", "2026-02-01"),
    mark("f", "low", 5, 40, "beta"),
  ];
  it("offers the top five, the cost frontier and the newest model of each lab", () => {
    const q = quickPicks(models, pts, "lower", labGroups(models));
    expect(q.map((k) => k.id)).toEqual(["top", "frontier", "newest"]);
    expect(q[0].ids).toEqual(["a", "b", "c", "d", "e"]);
    expect(q[1].ids).toEqual(["a@high", "b@high", "d@high"]);
    expect(q[2].ids).toEqual(["c", "b"]);
  });
  it("knows when a pick is already starred, by model or by exact effort", () => {
    expect(allStarred(["a", "b@high"], ["a", "b"])).toBe(true);
    expect(allStarred(["a@high"], ["a@high", "b@high"])).toBe(false);
    expect(allStarred(["a"], ["a@high"])).toBe(true);
    expect(allStarred([], [])).toBe(false);
  });
});

describe("starring", () => {
  it("adds new ids once, up to the cap (an exact effort of a starred model is a new star)", () => {
    expect(addStars(["a"], ["a", "b", "b", "c"])).toEqual(["a", "b", "c"]);
    expect(addStars(["a"], ["a@high", "a@high"])).toEqual(["a", "a@high"]);
    const full = Array.from({ length: STAR_CAP - 1 }, (_, i) => `m${i}`);
    expect(addStars(full, ["x", "y"])).toEqual([...full, "x"]);
  });
  it("removes whole models and exact variants", () => {
    expect(removeStars(["a", "b@high", "c@low", "c@high"], ["a", "b@high", "c"])).toEqual([]);
    expect(removeStars(["a@high", "a@low"], ["a@low"])).toEqual(["a@high"]);
  });
});

describe("where a star sits", () => {
  const list = [model("best", "Alpha"), model("cheap", "Beta"), model("gone", "Gamma")];
  const all = [mark("best", "high", 4, 75), mark("cheap", "low", 1, 50)],
    zoomed = [all[0]];
  it("gives a drawn star its rank among the picker's models", () => {
    expect(starPlace("best", list, zoomed, all)).toEqual({ rank: 1, where: "on" });
    expect(starPlace("best@high", list, zoomed, all)).toEqual({ rank: 1, where: "on" });
  });
  it("says a star on the chart but outside the zoom is outside the zoom", () => {
    const p = starPlace("cheap", list, zoomed, all);
    expect(p).toEqual({ rank: 2, where: "zoom" });
  });
  it("says a star the chart does not draw at all is not on this chart, zoomed or not", () => {
    const p = starPlace("gone", list, zoomed, all);
    expect(p).toEqual({ rank: 3, where: "off" });
    expect(starPlace("gone", list, undefined, all).where).toBe("off");
    expect(starPlace("cheap@xhigh", list, all, all).where).toBe("off");
  });
  it("knows only the rank without a chart", () => {
    expect(starPlace("cheap", list)).toEqual({ rank: 2 });
    expect(starPlace("unknown", list)).toEqual({ rank: undefined });
  });
});

describe("the names line", () => {
  const w = nameWidth(80);
  it("keeps whole names that fit with room for +N, and folds the rest", () => {
    expect(fitNames([w, w, w, 0], 3, w * 2 + 40).fit).toBe(2);
    expect(fitNames([w, w, w], 3, w * 3).fit).toBe(3);
    expect(fitNames([w, w, w, 0], 3, w * 3).fit).toBe(2);
  });
});

describe("two stars", () => {
  const pts = [mark("fast", "high", 2, 60), mark("best", "high", 4, 75)];
  const label = (it: string) => it.split("@")[0];
  it("compares the leader's score and cost against the other", () => {
    const d = starDelta(["fast", "best"], pts, "Cost per task ($)", label)!;
    expect(d.lead).toBe("best");
    expect(d.d).toBe(15);
    expect(d.x).toBe(2);
    expect(d.word).toBe("cost");
    expect(d.text).toBe("best scores 15.0 higher at 2.0 times the cost");
  });
  it("says nothing for other counts, a mark that is not drawn, or no axis", () => {
    expect(starDelta(["fast"], pts, "Cost", label)).toBeNull();
    expect(starDelta(["fast", "best", "x"], pts, "Cost", label)).toBeNull();
    expect(starDelta(["fast", "gone"], pts, "Cost", label)).toBeNull();
    expect(starDelta(["fast", "best"], undefined, "Cost", label)).toBeNull();
    expect(starDelta(["fast", "best"], pts, undefined, label)).toBeNull();
  });
  it("drops the multiple when the other star has no cost to divide by", () => {
    const d = starDelta(["free", "best"], [mark("free", "high", 0, 60), mark("best", "high", 4, 75)], "Cost", label)!;
    expect(d.x).toBeNull();
    expect(d.text).toBe("best scores 15.0 higher");
  });
  it("gives no multiple of a date or of a stand-in position, and calls tokens per second speed", () => {
    const text = (xName: string, ps = pts) => starDelta(["fast", "best"], ps, xName, label)!.text;
    expect(text("Release date")).toBe("best scores 15.0 higher");
    expect(text("$ / task (log)", [{ ...pts[0], raw: 0, free: true }, pts[1]])).toBe("best scores 15.0 higher");
    expect(
      text(
        "Uptime (%)",
        pts.map((p) => ({ ...p, raw: 99 })),
      ),
    ).toBe("best scores 15.0 higher");
    expect(text("tok/s")).toBe("best scores 15.0 higher at 2.0 times the speed");
    expect(text("Time to first token (s)")).toBe("best scores 15.0 higher at 2.0 times the time");
  });
});
