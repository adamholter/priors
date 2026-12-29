import { describe, expect, it } from "vitest";
import type { RankedVariant } from "../../engine";
import {
  DEFAULT_VIEW,
  frontierOf,
  guideXLabel,
  labLeaders,
  nameDensity,
  nameOrder,
  nameShare,
  pickLabels,
  restoreScatterView,
  scatterOption,
  type ScatterPoint,
} from "./scatter-option";
import { LIGHT_PALETTE } from "./theme";

const point = (id: string, month: number, score: number): ScatterPoint => ({
  x: Date.UTC(2026, month - 1, 1),
  r: { model: { id, name: id, labId: "lab" }, variant: { id: `${id}@high`, effort: "high" }, score } as RankedVariant,
});

it("never prints a free point's log-axis position as a price", () => {
  const p = { ...point("flash", 1, 40.6), x: 0.0006 };
  const money = (x: number) => `$${x}`;
  expect(guideXLabel({ ...p, raw: 0, free: true }, money)).toBe("free");
  expect(guideXLabel(p, money)).toBe("$0.0006");
});

describe("label priorities", () => {
  const effort = (model: string, mode: string, x: number, score: number) =>
    ({
      ...point(model, 1, score),
      x,
      r: { ...point(model, 1, score).r, variant: { id: `${model}@${mode}`, modelId: model, effort: mode } },
    }) as ScatterPoint;

  it("attaches a model name to the best clear visible effort, including after a resize", () => {
    // Projection order is deliberately different from label priority. Sonnet crowds
    // Terra's best effort but has no label of its own at this density.
    const pts = [effort("sonnet", "high", 4, 40), effort("terra", "low", 1, 45), effort("terra", "max", 3, 60)];
    const pixels = [
      { x: 299, y: 101 },
      { x: 90, y: 230 },
      { x: 300, y: 100 },
    ];
    const names = new Map<string, { x: number; y: number; align: "left" | "right" }>();
    const render = (view: typeof DEFAULT_VIEW, originalLabels?: typeof names) => {
      const option = scatterOption({
        pts,
        labs: [],
        better: "lower",
        xName: "Cost",
        formatX: String,
        view,
        narrow: false,
        pal: LIGHT_PALETTE,
        width: () => 550,
        height: () => 360,
        dots: () => pixels,
        onLabel: (id, at) => {
          if (at) names.set(id, at);
          else names.delete(id);
        },
        originalLabels,
      });
      const series = (
        option.series as { id: string; data: { id: string }[]; labelLayout: (p: object) => { x?: number } }[]
      ).find((s) => s.id === "marks")!;
      return () =>
        series.data.flatMap(({ id }, dataIndex) => {
          const { x, y } = pixels[pts.findIndex((p) => p.r.variant.id === id)];
          const at = series.labelLayout({
            dataIndex,
            rect: { x: x - 5, y: y - 5, width: 10, height: 10 },
            labelRect: { x, y, width: 60, height: 14 },
          });
          return at.x != null && at.x > 0 ? [id] : [];
        });
    };
    // The screenshot editor naming one of the two models.
    const view = { ...DEFAULT_VIEW, nameFraction: 0.5 };
    const layout = render(view);
    expect(layout()).toEqual(["terra@low"]);
    expect([...names.keys()]).toEqual(["terra@low"]);
    const page = new Map(names);
    pixels[0] = { x: 450, y: 160 };
    expect(layout()).toEqual(["terra@max"]);
    expect([...names.keys()]).toEqual(["terra@max"]);
    expect(render(view, page)()).toEqual(["terra@low"]);
    expect(names).toEqual(page);
    expect(render({ ...view, names: { "terra@low": { hidden: true } } })()).toEqual([]);
    expect(render({ ...view, names: { "terra@low": { dx: -32, dy: -20 } } })()).toEqual(["terra@low"]);
  });

  it("matches the page on entry, then counts distinct unpinned models in the editor", () => {
    const pts = ["a", "b", "c", "d"].flatMap((id, i) =>
      ["low", "high", "max"].map((mode, j) => effort(id, mode, i + j + 1, 50 - i + j)),
    );
    const page = pickLabels(pts, "lower", 0.45);
    expect(pickLabels(pts, "lower", 0.45, page.size / 4)).toEqual(page);
    expect([0, 0.25, 0.5, 0.75, 1].map((f) => pickLabels(pts, "lower", 0.45, f).size)).toEqual([0, 1, 2, 3, 4]);
    const others = pickLabels(pts, "lower", 0, 1, new Set(["a"]));
    expect(others.size).toBe(3);
    expect([...others].some((id) => id.startsWith("a@"))).toBe(false);
  });

  it("labels an uncovered nearby model before repeating another model's dominated efforts", () => {
    const pts = [
      effort("best", "high", 1, 80),
      effort("muse", "high", 2, 72),
      effort("muse", "medium", 2.1, 71),
      effort("grok", "high", 2.2, 70),
      effort("weak", "high", 3, 20),
    ];
    const labels = pickLabels(pts, "lower", 0.8);
    expect(labels.has("grok@high")).toBe(true);
    expect(labels.has("muse@medium")).toBe(false);
    expect(labels.has("weak@high")).toBe(true);
  });

  it("names each model once, at its effort closest to the frontier, and lets density reach weak models", () => {
    const pts = [
      effort("front", "low", 1, 50),
      effort("front", "high", 2, 80),
      effort("near", "high", 2.1, 78),
      effort("weak", "high", 3, 20),
      effort("weak", "low", 4, 10),
    ];
    expect([...pickLabels(pts, "lower", 0)]).toEqual(["front@high"]);
    expect([...pickLabels(pts, "lower", 0.6)]).toEqual(["front@high", "near@high"]);
    expect([...pickLabels(pts, "lower", 0.9)]).toEqual(["front@high", "near@high", "weak@high"]);
    expect([...pickLabels(pts, "lower", 1)]).toEqual(["front@high", "near@high", "weak@high"]);
  });

  it("adds labels monotonically, remains independent of input order, and treats equal x values together", () => {
    const pts = [
      effort("a", "high", 1, 40),
      effort("b", "high", 1, 60),
      effort("c", "high", 2, 55),
      effort("a", "low", 3, 30),
    ];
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
});

describe("release chronology", () => {
  const points = [
    point("newer-weaker", 5, 55),
    point("oldest", 1, 50),
    point("improved", 2, 60),
    point("dominated", 3, 58),
    point("best", 4, 70),
    point("same-date-weaker", 4, 65),
  ];

  it("keeps score records from oldest to newest without rewarding a later release", () => {
    expect(frontierOf(points, "lower").map((p) => p.r.model.id)).toEqual(["oldest", "improved", "best"]);
    expect(frontierOf(points, "higher").map((p) => p.r.model.id)).toEqual(["best", "newer-weaker"]);
  });

  it("draws the chronology frontier only when enabled", () => {
    const option = (frontier: boolean) =>
      scatterOption({
        pts: points,
        labs: [],
        better: "lower",
        xName: "Release date",
        scale: "time",
        formatX: String,
        view: { ...DEFAULT_VIEW, frontier },
        pal: LIGHT_PALETTE,
        narrow: false,
      });
    const series = (frontier: boolean) => option(frontier).series as { id: string; data: { value: number[] }[] }[];
    expect(series(false).some((s) => s.id === "frontier")).toBe(false);
    expect(
      series(true)
        .find((s) => s.id === "frontier")
        ?.data.map((p) => p.value[1]),
    ).toEqual([50, 60, 70]);
  });

  it("draws an estimated score as a ring, highlighted or not, and says so in its label", () => {
    const est = {
      ...point("old", 2, 40),
      r: {
        ...point("old", 2, 40).r,
        scoreEstimate: { benchmarkId: "aa-progress-index-v1", progress: 300, pairs: 90, r2: 0.98 },
      },
    } as ScatterPoint;
    for (const highlight of [undefined, { items: ["old"], guides: false }, { items: ["best"], guides: false }]) {
      const marks = (
        scatterOption({
          pts: [...points, est],
          labs: [],
          better: "lower",
          xName: "Release date",
          scale: "time",
          formatX: String,
          view: DEFAULT_VIEW,
          pal: LIGHT_PALETTE,
          narrow: false,
          highlight,
        }).series as { id: string; data: { id: string; name: string; itemStyle: { color: string } }[] }[]
      ).find((s) => s.id === "marks")!.data;
      expect(marks.find((m) => m.id === "old@high")!.itemStyle.color).toBe(LIGHT_PALETTE.bg);
      expect(marks.find((m) => m.id === "old@high")!.name).toBe("old high, est.");
      expect(marks.find((m) => m.id === "best@high")!.itemStyle.color).not.toBe(LIGHT_PALETTE.bg);
    }
  });

  it("migrates the old date default without discarding density or effort links", () => {
    const saved = { ...DEFAULT_VIEW, density: 0.8, links: false };
    expect(restoreScatterView("scatter", false, saved)).toMatchObject({ frontier: false, density: 0.8, links: false });
    expect(restoreScatterView("scatter", false, { ...saved, frontierChosen: true })).toMatchObject({ frontier: true });
    expect(restoreScatterView("scatter", true, { ...saved, frontier: false }).frontier).toBe(false);
  });
});

describe("names arranged by hand", () => {
  // "front" is newest and strongest, so with the editor naming one model of three only it is named.
  const pts = [point("front", 3, 80), point("second", 2, 60), point("third", 1, 40)];
  const marks = (names: Record<string, object>) =>
    (
      scatterOption({
        pts,
        labs: [],
        better: "higher",
        xName: "Date",
        formatX: String,
        view: { ...DEFAULT_VIEW, nameFraction: 1 / 3, names },
        pal: LIGHT_PALETTE,
        narrow: true,
      }).series as {
        id: string;
        data: { id: string; label: { show?: boolean; fontSize?: number; formatter?: string } }[];
      }[]
    ).find((x) => x.id === "marks")!.data;
  const of = (names: Record<string, object>, id: string) => marks(names).find((m) => m.id === id)!.label;

  it("hides, shows, places and resizes only the names told to", () => {
    expect(of({}, "front@high").show).toBe(true);
    expect(of({ "front@high": { hidden: true } }, "front@high").show).toBe(false);
    expect(of({}, "third@high").show).toBe(false);
    expect(of({ "third@high": { show: true, size: 2 } }, "third@high")).toMatchObject({
      show: true,
      formatter: "third",
      fontSize: 21,
    });
    expect(of({ "second@high": { dx: 30, dy: -20 } }, "second@high").show).toBe(true);
    expect(of({ "second@high": { dx: 30, dy: -20 } }, "third@high").show).toBe(false);
  });
});

describe("names, best score first", () => {
  const mark = (model: string, lab: string, mode: string, x: number, score: number) =>
    ({
      x,
      r: {
        model: { id: model, name: model, labId: lab },
        variant: { id: `${model}@${mode}`, modelId: model, effort: mode },
        score,
      } as RankedVariant,
    }) as ScatterPoint;
  const pts = [
    mark("c", "y", "high", 1, 40),
    mark("a", "x", "low", 2, 70),
    mark("a", "x", "high", 3, 80),
    mark("b", "x", "high", 4, 60),
  ];
  const pixels = [
    { x: 60, y: 300 },
    { x: 160, y: 120 },
    { x: 260, y: 60 },
    { x: 360, y: 200 },
  ];
  const layout = (density: number, nameLimit?: number) => {
    const stats = { fit: 0 },
      names = new Map<string, { x: number; y: number }>();
    const option = scatterOption({
      pts,
      labs: [],
      better: "lower",
      xName: "Cost",
      formatX: String,
      view: { ...DEFAULT_VIEW, density },
      narrow: false,
      pal: LIGHT_PALETTE,
      width: () => 550,
      height: () => 360,
      dots: () => pixels,
      nameLimit,
      nameStats: stats,
      onLabel: (id, at) => {
        if (at) names.set(id, at);
        else names.delete(id);
      },
    });
    const series = (
      option.series as { id: string; data: { id: string }[]; labelLayout: (p: object) => { x?: number } }[]
    ).find((s) => s.id === "marks")!;
    series.data.forEach(({ id }, dataIndex) => {
      const { x, y } = pixels[pts.findIndex((p) => p.r.variant.id === id)];
      series.labelLayout({
        dataIndex,
        rect: { x: x - 5, y: y - 5, width: 10, height: 10 },
        labelRect: { x, y, width: 40, height: 14 },
      });
    });
    return { fit: stats.fit, names };
  };

  it("offers each model's best mark, best score first, and leaves starred models out", () => {
    expect(nameOrder(pts).map((p) => p.r.variant.id)).toEqual(["a@high", "b@high", "c@high"]);
    expect(nameOrder(pts, new Set(["a"])).map((p) => p.r.variant.id)).toEqual(["b@high", "c@high"]);
    expect([...labLeaders(pts)]).toEqual(["a", "c"]);
  });

  it("shows all that fit by default, and the slider keeps the first names without moving them", () => {
    const all = layout(1);
    expect(all.fit).toBe(3);
    expect([...all.names.keys()].sort()).toEqual(["a@high", "b@high", "c@high"]);
    const two = layout(0.67, 2);
    expect(two.fit).toBe(3);
    expect([...two.names.keys()].sort()).toEqual(["a@high", "b@high"]);
    for (const [id, at] of two.names) expect(at).toEqual(all.names.get(id));
    expect([...layout(0, 0).names.keys()]).toEqual([]);
  });

  it("reads the old slider's default as all the names, and never stores it", () => {
    expect([nameShare(undefined), nameShare(0.45), nameShare(0.3), nameShare(0), nameShare(2)]).toEqual([
      1, 1, 0.3, 0, 1,
    ]);
    expect(restoreScatterView("scatter", true, { ...DEFAULT_VIEW, density: 0.45 }).density).toBe(1);
    expect(nameShare(nameDensity(9 / 20))).toBeCloseTo(0.45, 3);
    expect(nameDensity(0.3)).toBe(0.3);
  });

  it("names a share of the models where the layout cannot count them", () => {
    const shown = (
      scatterOption({
        pts,
        labs: [],
        better: "lower",
        xName: "Cost",
        formatX: String,
        view: { ...DEFAULT_VIEW, density: 0.5 },
        narrow: false,
        pal: LIGHT_PALETTE,
      }).series as { id: string; data: { id: string; label: { show?: boolean } }[] }[]
    )
      .find((s) => s.id === "marks")!
      .data.filter((m) => m.label.show)
      .map((m) => m.id);
    expect(shown.sort()).toEqual(["a@high", "b@high"]);
  });
});
