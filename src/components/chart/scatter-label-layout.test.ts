import { afterEach, describe, expect, it, vi } from "vitest";
import { scatterLabelLayout } from "./scatter-label-layout";

const mark = (dataIndex: number, x: number, y = 100) => ({
  dataIndex,
  rect: { x, y, width: 9, height: 9 },
  labelRect: { x: x + 16, y, width: 90, height: 18 },
});

describe("scatter label placement", () => {
  it("keeps page positions through a different traversal order without resurrecting hidden names", () => {
    const at = { x: 64, y: 54, align: "right" as const };
    const layout = scatterLabelLayout(
      () => 320,
      () => 420,
      [true, true, false],
      undefined,
      undefined,
      undefined,
      undefined,
      (i) => (i === 1 ? undefined : at),
    );
    expect(layout(mark(1, 165)).x).toBeLessThan(0);
    expect(layout(mark(0, 160))).toMatchObject(at);
    expect(layout(mark(2, 170)).hideOverlap).toBe(true);
  });

  it("uses the other side of a crowded mark and stays inside the canvas", () => {
    const layout = scatterLabelLayout(
      () => 320,
      () => 420,
      [true, true],
    );
    const first = layout(mark(0, 160));
    const second = layout(mark(1, 165));
    expect(first.align).toBe("left");
    expect(second.align).toBe("right");
    expect(second.x).toBe(158);
  });

  it("resets occupied slots on resize and ignores unlabeled efforts", () => {
    const layout = scatterLabelLayout(
      () => 320,
      () => 420,
      [false, true],
    );
    layout(mark(0, 160));
    const first = layout(mark(1, 160));
    layout(mark(0, 160));
    expect(layout(mark(1, 160))).toEqual(first);
    expect(first.align).toBe("left");
  });

  it("uses nearby vertical space when neither side is free", () => {
    const layout = scatterLabelLayout(
      () => 300,
      () => 420,
      [true, true, true],
    );
    layout(mark(0, 100));
    layout(mark(1, 100));
    const third = layout(mark(2, 100));
    expect(third.hideOverlap).toBe(false);
    expect(Math.abs(third.y! - 104.5)).toBeGreaterThanOrEqual(16);
  });
});

describe("scatter label placement around marks", () => {
  const dotsAt =
    (...pts: [number, number][]) =>
    () =>
      pts.map(([x, y]) => ({ x, y }));
  it("keeps a label off a neighbouring mark when another slot is free", () => {
    // A mark sits right where the label would go (to the right of the mark at x=160, y=104).
    const layout = scatterLabelLayout(
      () => 600,
      () => 420,
      [true],
      dotsAt([160, 104], [200, 104]),
    );
    const placed = layout(mark(0, 160));
    expect(placed.hideOverlap).toBe(false);
    expect(placed.align === "right" || Math.abs(placed.y! - 104.5) >= 16).toBe(true);
  });
  it("still places the label when every slot touches a mark", () => {
    const wall: [number, number][] = [];
    for (let x = 0; x <= 600; x += 6) for (let y = 24; y <= 380; y += 6) wall.push([x, y]);
    const placed = scatterLabelLayout(
      () => 600,
      () => 420,
      [true],
      dotsAt(...wall),
    )(mark(0, 160));
    expect(placed.hideOverlap).toBe(false);
  });
  it("keeps a crowded frontier label when a free slot is beyond the old five-step search", () => {
    const layout = scatterLabelLayout(
      () => 230,
      () => 420,
      Array(6).fill(true),
    );
    const placed = Array.from({ length: 6 }, (_, i) => layout(mark(i, 125)));
    expect(placed.every((p) => p.hideOverlap === false)).toBe(true);
    expect(new Set(placed.map((p) => `${p.x},${p.y}`)).size).toBe(6);
  });
  it("reserves room in proportion to the text, so large labels do not run into each other", () => {
    const layout = scatterLabelLayout(
      () => 800,
      () => 420,
      [true, true],
    );
    const big = (i: number, x: number) => ({
      dataIndex: i,
      rect: { x, y: 100, width: 9, height: 9 },
      labelRect: { x: x + 16, y: 100, width: 220, height: 28 },
    });
    const a = layout(big(0, 100)),
      b = layout(big(1, 300));
    // The first label spans 113 to roughly 376 with the reserve; the second mark's label cannot also sit to its right on that line.
    expect(a.x).toBe(116);
    expect(b.align === "right" ? b.x! < 300 : Math.abs(b.y! - 104.5) >= 16).toBe(true);
  });

  it("puts a hand-placed name where it was dropped, and keeps the automatic ones out of its room", () => {
    const heard = new Map<number, { x: number; y: number; align: string } | null>();
    const natural = scatterLabelLayout(
      () => 320,
      () => 420,
      [true],
    )(mark(0, 160));
    // The pinned name takes the room the other mark's name would have had.
    const layout = scatterLabelLayout(
      () => 320,
      () => 420,
      [true, true],
      undefined,
      undefined,
      (i, at) => heard.set(i, at),
      {
        at: (i) => (i === 1 ? { dx: -90, dy: 60 } : undefined),
        reserved: () => [{ x: natural.x! - 6, y: natural.y! - 12, width: 110, height: 24 }],
      },
    );
    const auto = layout(mark(0, 160)),
      pinned = layout(mark(1, 200, 200));
    expect(auto).not.toEqual(natural);
    expect(pinned).toMatchObject({ x: 114.5, y: 264.5, align: "center", hideOverlap: false });
    // Its leader runs to the side of the name that faces the dot.
    expect(heard.get(1)).toMatchObject({ align: "right", x: 159.5 });
  });
});

describe("automatic Pareto names", () => {
  const layoutFor = (points: [string, number, number, number][]) => {
    const anchors = points.map(([group, , y, rank], dot) => ({ group, dot, score: 400 - y, radius: 5, rank }));
    return scatterLabelLayout(
      () => 620,
      () => 400,
      points.map(() => true),
      () => points.map(([, x, y]) => ({ x, y })),
      undefined,
      undefined,
      undefined,
      undefined,
      { anchors, font: "Inter" },
    );
  };

  it("prefers the higher effort for equal scores, regardless of which label ECharts visits first", () => {
    const layout = layoutFor([
      ["terra", 120, 100, 1],
      ["terra", 310, 100, 5],
    ]);
    expect(layout(mark(0, 120)).x).toBeLessThan(0);
    expect(layout(mark(1, 310)).x).toBeGreaterThan(310);
    expect(layout(mark(1, 310)).x).toBeGreaterThan(310);
    expect(layout(mark(0, 120)).x).toBeLessThan(0);
  });

  it("leaves coincident dots unnamed when no other effort is available", () => {
    const layout = layoutFor([
      ["sonnet", 300, 100, 1],
      ["terra", 300, 100, 1],
    ]);
    expect(layout(mark(0, 300)).x).toBeLessThan(0);
    expect(layout(mark(1, 300)).x).toBeLessThan(0);
  });

  it("keeps each name and its dot mutually closest by both text edge and center", () => {
    const pts: [string, number, number, number][] = [
      ["opus", 345, 100, 3],
      ["terra", 310, 126, 3],
      ["sonnet", 314, 132, 3],
      ["terra", 240, 165, 2],
      ["sonnet", 176, 212, 2],
      ["opus", 251, 152, 2],
    ];
    const layout = layoutFor(pts);
    const labels = pts.flatMap(([, x, y], i) => {
      const a = layout(mark(i, x, y));
      if (a.x == null || a.x < 0) return [];
      return [{ owner: i, cx: a.x + (a.align === "right" ? -45 : 45), cy: a.y! }];
    });
    expect(labels).toHaveLength(3);
    for (const center of [false, true]) {
      const dist = (index: number, b: (typeof labels)[number]) =>
        Math.hypot(
          Math.max(0, Math.abs(pts[index][1] - b.cx) - (center ? 0 : 45)),
          Math.max(0, Math.abs(pts[index][2] - b.cy) - (center ? 0 : 9)),
        );
      for (const b of labels) {
        const own = dist(b.owner, b);
        for (let i = 0; i < pts.length; i++) if (i !== b.owner) expect(dist(i, b)).toBeGreaterThan(own);
        for (const other of labels) if (other !== b) expect(dist(b.owner, other)).toBeGreaterThan(own);
      }
    }
  });
});

describe("names after the data changes in place", () => {
  afterEach(() => vi.unstubAllGlobals());
  // ECharts visits the marks it already drew first, so a model new to the chart comes last whatever its score (Opus 5.6, 2026-12-21).
  it("places names best first, and keeps the slider's share of them, whatever order ECharts visits the marks in", () => {
    vi.stubGlobal("document", {
      createElement: () => ({
        getContext: () => ({ font: "", measureText: (t: string) => ({ width: t.length * 7 }) }),
      }),
    });
    const pts: [string, number, number][] = [
      ["Opus", 300, 60],
      ["Fable", 312, 78],
      ["Astra", 150, 200],
      ["Sol", 420, 300],
    ];
    const run = (visit: number[], limit?: number) => {
      const layout = scatterLabelLayout(
        () => 620,
        () => 400,
        pts.map(() => true),
        () => pts.map(([, x, y]) => ({ x, y })),
        pts.map(() => 11.5),
        undefined,
        undefined,
        undefined,
        {
          font: "Inter",
          limit,
          anchors: pts.map(([group, , y], dot) => ({ group, text: group, dot, score: 400 - y, radius: 5, rank: 0 })),
        },
      );
      const at = new Map(visit.map((i) => [i, layout({ ...mark(i, pts[i][1], pts[i][2]), text: pts[i][0] })]));
      return pts.map(([name], i) => {
        const p = at.get(i)!;
        return p.x! < 0 ? null : [name, p.x, p.y];
      });
    };
    const fresh = run([0, 1, 2, 3]);
    expect(fresh[0]).not.toBeNull();
    for (const visit of [
      [3, 2, 1, 0],
      [2, 1, 3, 0],
    ]) {
      expect(run(visit)).toEqual(fresh);
      expect(run(visit, 1)).toEqual([fresh[0], null, null, null]);
    }
  });
});
