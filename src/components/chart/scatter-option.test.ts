import { describe, expect, it } from "vitest";
import type { RankedVariant } from "../../engine";
import { DEFAULT_VIEW, frontierOf, guidePoints, leaderLine, pickLabels, restoreScatterView, scatterOption, type ScatterPoint } from "./scatter-option";
import { LIGHT_PALETTE, paletteFor, themeFor } from "./theme";
import { themeById } from "../../lib/page-presets";
import { modelLabel } from "../../lib/metrics";

const point = (id: string, month: number, score: number): ScatterPoint => ({
  x: Date.UTC(2026, month - 1, 1),
  r: { model: { id, name: id, labId: "lab" }, variant: { id: `${id}@high`, effort: "high" }, score } as RankedVariant,
});

describe("label priorities", () => {
  const effort = (model: string, mode: string, x: number, score: number) => ({ ...point(model, 1, score), x, r: { ...point(model, 1, score).r, variant: { id: `${model}@${mode}`, modelId: model, effort: mode } } }) as ScatterPoint;

  it("labels an uncovered nearby model before repeating another model's dominated efforts", () => {
    const pts = [effort("best", "high", 1, 80), effort("muse", "high", 2, 72), effort("muse", "medium", 2.1, 71), effort("grok", "high", 2.2, 70), effort("weak", "high", 3, 20)];
    const labels = pickLabels(pts, "lower", 0.8);
    expect(labels.has("grok@high")).toBe(true);
    expect(labels.has("muse@medium")).toBe(false);
    expect(labels.has("weak@high")).toBe(true);
  });

  it("names each model once, at its effort closest to the frontier, and lets density reach weak models", () => {
    const pts = [effort("front", "low", 1, 50), effort("front", "high", 2, 80), effort("near", "high", 2.1, 78), effort("weak", "high", 3, 20), effort("weak", "low", 4, 10)];
    expect([...pickLabels(pts, "lower", 0)]).toEqual(["front@high"]);
    expect([...pickLabels(pts, "lower", 0.6)]).toEqual(["front@high", "near@high"]);
    expect([...pickLabels(pts, "lower", 0.9)]).toEqual(["front@high", "near@high", "weak@high"]);
    expect([...pickLabels(pts, "lower", 1)]).toEqual(["front@high", "near@high", "weak@high"]);
  });

  it("labels a mark with the model alone and names its effort on hover", () => {
    const pts = [effort("Opus", "max", 1, 80), effort("Opus", "low", 2, 60)];
    pts[0].r = { ...pts[0].r, variant: { ...pts[0].r.variant, sourceModel: { name: "Opus (Max, Default Fallback)" } } } as ScatterPoint["r"];
    const marks = (scatterOption({ pts, labs: [], better: "higher", xName: "Cost", formatX: String, view: { ...DEFAULT_VIEW, density: 1 }, pal: LIGHT_PALETTE, narrow: false }).series as { id: string; emphasis: { label: { formatter: string } }; data: { id: string; name: string; label: { show: boolean; formatter: string } }[] }[]).find(s => s.id === "marks")!;
    const max = marks.data.find(m => m.id === "Opus@max")!;
    expect(max.label).toMatchObject({ show: true, formatter: "Opus" });
    expect(max.name).toBe("Opus max");
    expect(marks.emphasis.label.formatter).toBe("{b}");
    expect(marks.data.filter(m => m.label.show)).toHaveLength(1);
  });

  it("drops an effort the model name carries, and keeps labels clear of the frontier line", () => {
    const named = effort("Muse Wonder (Max)", "max", 1, 80);
    expect(modelLabel(named.r)).toBe("Muse Wonder");
    const pts = [effort("a", "high", 1, 80), effort("b", "high", 2, 60), effort("c", "high", 3, 90)];
    const px = pts.map((p, i) => ({ x: 100 + i * 200, y: 200 }));
    const option = scatterOption({ pts, labs: [], better: "lower", xName: "Cost", formatX: String, view: { ...DEFAULT_VIEW, density: 1 }, pal: LIGHT_PALETTE, narrow: false, width: () => 800, height: () => 500, dots: () => px });
    const marks = (option.series as { id: string; data: { id: string }[]; labelLayout: (p: unknown) => { align: string } }[]).find(s => s.id === "marks")!;
    const i = marks.data.findIndex(m => m.id === "a@high");
    const at = marks.labelLayout({ dataIndex: i, rect: { x: 96, y: 196, width: 8, height: 8 }, labelRect: { x: 110, y: 193, width: 30, height: 14 } });
    expect(at.align).toBe("right");
  });

  it("adds labels monotonically, remains independent of input order, and treats equal x values together", () => {
    const pts = [effort("a", "high", 1, 40), effort("b", "high", 1, 60), effort("c", "high", 2, 55), effort("a", "low", 3, 30)];
    let previous = new Set<string>();
    for (let d = 0; d <= 100; d += 5) {
      const labels = pickLabels(pts, "lower", d / 100);
      expect([...labels]).toEqual([...pickLabels([...pts].reverse(), "lower", d / 100)]);
      for (const id of previous) expect(labels.has(id)).toBe(true);
      previous = labels;
    }
    expect([...pickLabels(pts, "lower", 0)]).toEqual(["b@high"]);
    expect(previous.size).toBe(3);
  });

  it("keeps All labels available on narrow charts too, one per model", () => {
    const pts = [effort("a", "high", 1, 80), effort("a", "low", 2, 70), effort("b", "high", 3, 20)];
    const option = scatterOption({ pts, labs: [], better: "lower", xName: "Cost", formatX: String, view: { ...DEFAULT_VIEW, density: 1 }, pal: LIGHT_PALETTE, narrow: true });
    const marks = (option.series as { id: string; data: { id: string; label: { show: boolean } }[] }[]).find(s => s.id === "marks")!;
    expect(marks.data.filter(p => p.label.show).map(p => p.id).sort()).toEqual(["a@high", "b@high"]);
  });
});

describe("release chronology", () => {
  const points = [point("newer-weaker", 5, 55), point("oldest", 1, 50), point("improved", 2, 60), point("dominated", 3, 58), point("best", 4, 70), point("same-date-weaker", 4, 65)];

  it("keeps score records from oldest to newest without rewarding a later release", () => {
    expect(frontierOf(points, "lower").map(p => p.r.model.id)).toEqual(["oldest", "improved", "best"]);
    expect(frontierOf(points, "higher").map(p => p.r.model.id)).toEqual(["best", "newer-weaker"]);
  });

  it("draws the chronology frontier only when enabled", () => {
    const option = (frontier: boolean) => scatterOption({ pts: points, labs: [], better: "lower", xName: "Release date", scale: "time", formatX: String, view: { ...DEFAULT_VIEW, frontier }, pal: LIGHT_PALETTE, narrow: false });
    const series = (frontier: boolean) => option(frontier).series as { id: string; data: { value: number[] }[] }[];
    expect(series(false).some(s => s.id === "frontier")).toBe(false);
    expect(series(true).find(s => s.id === "frontier")?.data.map(p => p.value[1])).toEqual([50, 60, 70]);
  });

  it("draws an estimated score as a ring, highlighted or not, and says so in its label", () => {
    const est = { ...point("old", 2, 40), r: { ...point("old", 2, 40).r, scoreEstimate: { benchmarkId: "aa-progress-index-v1", progress: 300, pairs: 90, r2: 0.98 } } } as ScatterPoint;
    for (const highlight of [undefined, { items: ["old"], guides: false }, { items: ["best"], guides: false }]) {
      const marks = (scatterOption({ pts: [...points, est], labs: [], better: "lower", xName: "Release date", scale: "time", formatX: String, view: DEFAULT_VIEW, pal: LIGHT_PALETTE, narrow: false, highlight }).series as { id: string; data: { id: string; name: string; itemStyle: { color: string } }[] }[]).find(s => s.id === "marks")!.data;
      expect(marks.find(m => m.id === "old@high")!.itemStyle.color).toBe(LIGHT_PALETTE.bg);
      expect(marks.find(m => m.id === "old@high")!.name).toBe("old high, est.");
      expect(marks.find(m => m.id === "best@high")!.itemStyle.color).not.toBe(LIGHT_PALETTE.bg);
    }
  });

  it("migrates the old date default without discarding density or effort links", () => {
    const saved = { ...DEFAULT_VIEW, density: 0.8, links: false };
    expect(restoreScatterView("scatter", false, saved)).toMatchObject({ frontier: false, density: 0.8, links: false });
    expect(restoreScatterView("scatter", false, { ...saved, frontierChosen: true })).toMatchObject({ frontier: true });
    expect(restoreScatterView("scatter", true, { ...saved, frontier: false }).frontier).toBe(false);
  });

  it("has no guides without highlights and clears them when selection is removed", () => {
    expect(guidePoints(points, { items: [], guides: true })).toEqual([]);
    expect(guidePoints(points, { items: ["best"], guides: true }).map(p => p.r.model.id)).toEqual(["best"]);
    expect(guidePoints(points, { items: ["best"], guides: false })).toEqual([]);
  });
});

it("Slop starts with no gridlines and the viewer's choice overrides any theme", () => {
  const slop = paletteFor(themeById("slop")!);
  expect(themeById("slop")!.chart?.gridOff).toBe(true);
  expect(themeById("slop-light")!.chart?.gridOff).toBe(true);
  expect(themeFor(slop)).toBe(themeFor(slop, undefined, false));
  expect(themeFor(slop)).not.toBe(themeFor(slop, undefined, true));
  expect(themeFor(LIGHT_PALETTE)).toBe(themeFor(LIGHT_PALETTE, undefined, true));
});

it("scales ordinary, mobile and highlighted effort labels without changing density", () => {
  const pts = [point("alpha", 1, 80), { ...point("alpha", 2, 60), r: { ...point("alpha", 2, 60).r, variant: { id: "alpha@low", effort: "low" } } } as ScatterPoint];
  for (const narrow of [false, true]) {
    const option = scatterOption({ pts, labs: [], better: "lower", xName: "Cost", formatX: String, view: { ...DEFAULT_VIEW, labelScale: 1.5 }, pal: LIGHT_PALETTE, narrow, highlight: { items: ["alpha"], guides: false } });
    const marks = (option.series as { id: string; label: { fontSize: number }; data: { id: string; label: { fontSize?: number } }[] }[]).find(s => s.id === "marks")!;
    expect(marks.label.fontSize).toBe((narrow ? 10.5 : 11.5) * 1.5);
    expect(marks.data.find(p => p.id === "alpha@low")!.label.fontSize).toBe(13.5);
  }
  expect(restoreScatterView("scatter", true, { ...DEFAULT_VIEW, labelScale: 1.25 }).labelScale).toBe(1.25);
});

it("shows a highlighted model's other efforts as tags, or only on hover when the highlight turns tags off", () => {
  const pts = [point("alpha", 1, 80), { ...point("alpha", 2, 60), r: { ...point("alpha", 2, 60).r, variant: { id: "alpha@low", effort: "low" } } } as ScatterPoint];
  const marks = (tags?: boolean) => (scatterOption({ pts, labs: [], better: "lower", xName: "Cost", formatX: String, view: DEFAULT_VIEW, pal: LIGHT_PALETTE, narrow: false, highlight: { items: ["alpha"], guides: false, tags } }).series as { id: string; data: { id: string; label: { show?: boolean }; emphasis?: { label: { show: boolean } } }[] }[]).find((s) => s.id === "marks")!.data.find((p) => p.id === "alpha@low")!;
  expect(marks().label.show).toBe(true);
  expect(marks(true).label.show).toBe(true);
  expect(marks(false).label.show).toBe(false);
  expect(marks(false).emphasis?.label.show).toBe(true);
  expect(marks().emphasis).toBeUndefined();
});

describe("names arranged by hand", () => {
  // "front" is newest and strongest, so with no extra names asked for only it is named.
  const pts = [point("front", 3, 80), point("second", 2, 60), point("third", 1, 40)];
  const marks = (names: Record<string, object>) => (scatterOption({ pts, labs: [], better: "higher", xName: "Date", formatX: String, view: { ...DEFAULT_VIEW, density: 0, names }, pal: LIGHT_PALETTE, narrow: true }).series as { id: string; data: { id: string; label: { show?: boolean; fontSize?: number; formatter?: string } }[] }[]).find((x) => x.id === "marks")!.data;
  const of = (names: Record<string, object>, id: string) => marks(names).find((m) => m.id === id)!.label;

  it("hides, shows, places and resizes only the names told to", () => {
    expect(of({}, "front@high").show).toBe(true);
    expect(of({ "front@high": { hidden: true } }, "front@high").show).toBe(false);
    expect(of({}, "third@high").show).toBe(false);
    expect(of({ "third@high": { show: true, size: 2 } }, "third@high")).toMatchObject({ show: true, formatter: "third", fontSize: 21 });
    expect(of({ "second@high": { dx: 30, dy: -20 } }, "second@high").show).toBe(true);
    expect(of({ "second@high": { dx: 30, dy: -20 } }, "third@high").show).toBe(false);
  });

  it("joins a name that sits away from its dot back to it, and leaves a name beside its dot alone", () => {
    expect(leaderLine([100, 100], { x: 108, y: 100, align: "left" }, "#000")).toBeNull();
    expect(leaderLine([100, 100], { x: 160, y: 130, align: "left" }, "#000")?.shape).toEqual({ x1: 100, y1: 100, x2: 157, y2: 130 });
  });
});
