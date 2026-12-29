import { describe, expect, it } from "vitest";
import type { ZoomBox } from "../chart-zoom";
import { boundsOf, grabCorner, intent, isHome, nearest, pinchBox, pxBox } from "./touch-math";

const g = { x: 40, y: 20, width: 300, height: 300 };
const home: ZoomBox = { x: [0.001, 1], y: [10, 70] };
const near = (a: ZoomBox, b: ZoomBox) => {
  for (const k of ["x", "y"] as const) for (const i of [0, 1] as const) expect(a[k][i]).toBeCloseTo(b[k][i], 6);
};

describe("what a finger means", () => {
  const p = { x: 100, y: 100 };
  it("leaves up and down to the page, and takes a sideways swipe as a box", () => {
    expect(intent(p, { x: 104, y: 105 }, false, false)).toBe("press");
    expect(intent(p, { x: 104, y: 140 }, false, false)).toBe("scroll");
    expect(intent(p, { x: 140, y: 110 }, false, false)).toBe("box");
    expect(intent(p, { x: 130, y: 135 }, false, false)).toBe("box");
    expect(intent(p, { x: 118, y: 140 }, false, false)).toBe("scroll");
  });
  it("draws in any direction once held, or where no page can scroll", () => {
    expect(intent(p, { x: 100, y: 140 }, true, false)).toBe("box");
    expect(intent(p, { x: 100, y: 140 }, false, true)).toBe("box");
  });
  it("snaps a tap to the nearest dot in reach, and to none out of reach", () => {
    expect(nearest(p, [{ x: 120, y: 100 }, { x: 108, y: 96 }, null])).toBe(1);
    expect(nearest(p, [{ x: 160, y: 100 }])).toBe(-1);
  });
  it("keeps a box inside the plot and its far corner still while one is dragged", () => {
    const b = pxBox({ x: 0, y: 50 }, { x: 200, y: 900 }, g);
    expect(b).toEqual({ x0: 40, y0: 50, x1: 200, y1: 320 });
    expect(grabCorner({ x: 195, y: 55 }, b)).toEqual({ x: 40, y: 320 });
    expect(grabCorner({ x: 120, y: 180 }, b)).toBeNull();
  });
});

describe("pinch", () => {
  const mid = { x: 190, y: 170 },
    fingers = (d: number, dx = 0): [{ x: number; y: number }, { x: number; y: number }] => [
      { x: mid.x - d + dx, y: mid.y },
      { x: mid.x + d + dx, y: mid.y },
    ];
  it("halves both axes around the fingers when they spread to twice as far", () => {
    const b = pinchBox(home, fingers(40), fingers(80), g, home, "log");
    near(b, { x: [10 ** -2.25, 10 ** -0.75], y: [25, 55] });
  });
  it("never leaves the whole chart, zooming out or panning", () => {
    near(pinchBox(home, fingers(80), fingers(40), g, home, "log"), home);
    const zoomed: ZoomBox = { x: [0.1, 1], y: [50, 70] },
      b = pinchBox(zoomed, fingers(40), fingers(40, -200), g, home, "log");
    expect(b.x[1]).toBeCloseTo(1, 6);
  });
  it("knows the whole chart from a window of it", () => {
    const b: ZoomBox = { x: [0.01, 0.2], y: [30, 55] };
    expect(isHome(home, home, "log")).toBe(true);
    expect(isHome(b, home, "log")).toBe(false);
  });
  it("frames a set of dots with room around them", () => {
    const b = boundsOf(
      [
        { x: 0.01, y: 40 },
        { x: 0.1, y: 60 },
      ],
      "log",
    )!;
    expect(b.x[0]).toBeLessThan(0.01);
    expect(b.x[1]).toBeGreaterThan(0.1);
    expect(b.y[1]).toBeGreaterThan(60);
    expect(boundsOf([], "log")).toBeNull();
  });
});
