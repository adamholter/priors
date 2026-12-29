import { describe, expect, it } from "vitest";
import {
  type EditorView,
  EDITOR_MAX,
  EDITOR_MIN,
  decodeEditor,
  designSize,
  encodeEditor,
  clampSize,
  ratioOf,
  readViewParam,
  sizeForRatio,
  splitShown,
  viewParam,
} from "./export-editor";
import { FRAME_H, FRAME_W, previewCanvas } from "../components/chart/export-frame";

it("round-trips a zoomed screenshot with no automatic names and ignores malformed bounds", () => {
  const view: EditorView = {
    pageText: 0.9,
    nameFraction: 0,
    density: 0.45,
    split: false,
    zoomBox: { x: [0.1, 5], y: [40, 60] },
  };
  const state = { w: 1376, h: 650, view };
  expect(decodeEditor(encodeEditor(state))?.view).toEqual(view);
  expect(decodeEditor(btoa(JSON.stringify({ w: 500, h: 700, zb: [2, 1, 0, 50] })))?.view).toEqual({});
});

describe("plain link view", () => {
  const view = { frontier: true, links: false, density: 0.6 };
  it("carries the background grid only when told, and still reads older links", () => {
    expect(viewParam(view)).toBe("101-60");
    expect(readViewParam("101-60")).toEqual({ ...view, guides: true });
    expect(readViewParam(viewParam({ ...view, grid: false }))).toEqual({ ...view, guides: true, grid: false });
    // "Only Pareto-optimal models" rides on the end, with or without the grid part, and older links read as off.
    expect(readViewParam(viewParam({ ...view, grid: true, paretoOnly: true }))).toEqual({
      ...view,
      guides: true,
      grid: true,
      paretoOnly: true,
    });
    expect(readViewParam(viewParam({ ...view, paretoOnly: true }))).toEqual({
      ...view,
      guides: true,
      paretoOnly: true,
    });
    expect(decodeEditor(encodeEditor({ w: 800, h: 500, view: { paretoOnly: true } }))?.view?.paretoOnly).toBe(true);
    expect(readViewParam(viewParam({ ...view, grid: true }))?.grid).toBe(true);
  });

  it("reads the old names default, 45, as all the names that fit, and never writes it", () => {
    // Until 2026-12-19 every link carried the old slider's default; the names slider now starts at all that fit (1).
    expect(readViewParam("101-45")?.density).toBe(1);
    expect(viewParam({ ...view, density: 0.4501 })).toBe("101-46");
    expect(readViewParam(viewParam({ ...view, density: 0.3 }))?.density).toBe(0.3);
    expect(decodeEditor(encodeEditor({ w: 800, h: 500, view: { nameFraction: 0.5, bestFirst: true } }))?.view).toEqual({
      nameFraction: 0.5,
      bestFirst: true,
    });
  });
});

describe("screenshot link", () => {
  it("round-trips size, theme, title and chart settings", () => {
    const s = {
      w: 1200,
      h: 623,
      ratio: "16:9",
      theme: "night",
      title: "Speed vs score — é",
      view: { scale: "linear" as const, frontier: false, links: true, guides: false, density: 0.4, labelScale: 1.25 },
    };
    // The heading as drawn defaults to the title.
    expect(decodeEditor(encodeEditor(s))).toEqual({ ...s, heading: s.title });
    const named = { ...s, title: undefined, heading: "Score vs cost", view: { ...s.view, allModels: true } };
    expect(decodeEditor(encodeEditor(named))).toEqual({ ...named, title: undefined });
  });
  it("ignores mangled links and clamps absurd sizes", () => {
    expect(decodeEditor("%%%")).toBeNull();
    expect(decodeEditor(null)).toBeNull();
    expect(decodeEditor(encodeEditor({ w: 99999, h: 1 }))).toMatchObject(clampSize(99999, 1));
  });
});

describe("image shape", () => {
  it("gives the finished image the picked ratio, even when the plot is at its minimum height", () => {
    for (const id of ["16:9", "3:2", "4:3", "1:1", "4:5", "9:16"])
      for (const width of [320, 360, 800, 1200, 2400]) {
        const r = ratioOf(id)!,
          { w, h } = sizeForRatio(width, r);
        expect(Math.abs((w + FRAME_W) / (h + FRAME_H) / r - 1)).toBeLessThan(0.005);
        expect(h).toBeGreaterThanOrEqual(220);
        expect(h).toBeLessThanOrEqual(2400);
      }
  });

  it("fits any image whole on a card-shaped canvas, clear of the title X prints over the bottom", () => {
    for (const [w, h] of [
      [548, 308],
      [424, 308],
      [1264, 711],
      [2464, 880],
      [424, 754],
      [2400, 2400],
    ]) {
      const c = previewCanvas(w, h);
      expect(c.width / c.height).toBeCloseTo(1200 / 630, 2);
      expect(c.width).toBeGreaterThanOrEqual(w);
      expect(c.y).toBeGreaterThanOrEqual(0);
      expect(c.height - c.y - h).toBeGreaterThanOrEqual(c.height * 0.12 - 1);
    }
  });
});

describe("screenshot link limits", () => {
  it("keeps a moved chart's size inside the editor's limits, so a link cannot ask for a larger render", () => {
    const raw = btoa(JSON.stringify({ w: 2400, h: 2400, pl: [0, 0, null, 0, 0, 2400, 2400, 0, 0, null] })).replace(
      /=+$/,
      "",
    );
    const s = decodeEditor(raw)!;
    expect(s.w + s.place!.pw!).toBeLessThanOrEqual(EDITOR_MAX);
    expect(s.h + s.place!.ph!).toBeLessThanOrEqual(EDITOR_MAX);
    const small = decodeEditor(
      btoa(JSON.stringify({ w: 400, h: 300, pl: [0, 0, null, 0, 0, -2400, -2400, 0, 0, null] })).replace(/=+$/, ""),
    )!;
    expect(small.w + small.place!.pw!).toBe(EDITOR_MIN.w);
    expect(small.h + small.place!.ph!).toBe(EDITOR_MIN.h);
  });
});

describe("names arranged by hand", () => {
  const link = (nm: unknown) => btoa(JSON.stringify({ w: 400, h: 480, nm }));
  it("round-trips names placed, hidden, shown and resized", () => {
    const names = {
      "a@high": { dx: -40.2, dy: 18, show: true },
      "b@max": { hidden: true },
      "c@low": { size: 1.3, show: true },
    };
    expect(decodeEditor(encodeEditor({ w: 390, h: 480, view: { names } }))?.view?.names).toEqual(names);
    expect(decodeEditor(encodeEditor({ w: 390, h: 480, view: { names: {} } }))?.view?.names).toBeUndefined();
  });
  it("drops junk, clamps wild numbers and caps how many a link can carry", () => {
    const got = decodeEditor(link([["", 1, 2], [5, 1, 2], "x", ["ok", 999999, "no", 99, 7]]))!.view!.names!;
    expect(got).toEqual({ ok: { dx: EDITOR_MAX, dy: 0, size: 3 } });
    expect(
      Object.keys(decodeEditor(link(Array.from({ length: 100 }, (_, i) => [`m${i}`, 1, 1, null, 0])))!.view!.names!),
    ).toHaveLength(60);
    decodeEditor(link([["__proto__", 1, 1, null, 1]]));
    expect(({} as { dx?: number }).dx).toBeUndefined();
  });
});

describe("split by lab", () => {
  const at = (ratio: string, more: Partial<Parameters<typeof splitShown>[0]> = {}) =>
    splitShown({ splittable: true, ...designSize(ratio)!, ...more });
  it("leaves a reopened link as it was made until its shape changes", () => {
    const linked = designSize("4:5")!;
    expect(at("4:5", { linked })).toBe(false);
    expect(at("9:16", { linked })).toBe(true);
    expect(at("4:5", { linked, picked: true })).toBe(true);
  });
  it("travels in the link, on and off", () => {
    for (const split of [true, false, undefined])
      expect(decodeEditor(encodeEditor({ ...designSize("4:5")!, ratio: "4:5", view: { split } }))?.view?.split).toBe(
        split,
      );
  });
});
