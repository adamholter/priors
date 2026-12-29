import { describe, expect, it } from "vitest";
import type { RadarAxis } from "./radar-data";
import { fitBars, fitRadar, labelsTouch } from "./radar-shot";
import { RADAR_PALETTES, type RadarSeries } from "./radar-view";

const names = [
  "FrontierCode 2.0-AA",
  "Terminal-Bench v4.1-AA",
  "AutomationBench-AA",
  "AA-Briefcase v1.1",
  "GDP.pdf",
  "Terminal-Bench-Science-AA",
  "CritPt v2 Hard Subset",
  "AA-Omniscience v1.1 Accuracy",
  "HLE-Diamond",
  "AA-Omniscience v1.1 Non-hallucination",
];
const axes = names.map((name, i) => ({
  id: `b${i}`,
  name,
  label: name,
  share: 10,
  unit: "percent",
})) as unknown as RadarAxis[];
const series: RadarSeries[] = ["Fable 5.2", "GPT-6.2 Astra", "Gemini 4 Neon", "Gemini 4 Carbon"].map((name, k) => ({
  id: name,
  name,
  color: `c${k}`,
  points: names.map((_, i) => ({ value: 40 + ((i * 7 + k * 11) % 50), r: 0.3 + ((i + k) % 7) / 10, estimated: false })),
}));
const pal = RADAR_PALETTES.light;
/** Every text's box in the sheet's own units, after the sheet's scale. */
const texts = (svg: string) => {
  const k = Number(svg.match(/scale\(([\d.]+)\)/)?.[1] ?? 1);
  return [...svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*?font-size="([\d.]+)"[^>]*>([^<]*)/g)].map((m) => ({
    x: +m[1] * k,
    y: +m[2] * k,
    px: +m[3] * k,
    text: m[4],
  }));
};

describe("the strengths chart in the screenshot editor", () => {
  it("lists every benchmark and every model's value inside the room, at a readable size in a tall shape", () => {
    for (const [w, h] of [
      [448, 560],
      [700, 394],
      [390, 690],
    ]) {
      const svg = fitBars(axes, series, pal, w, h),
        all = texts(svg);
      expect(all.filter((t) => t.text === "Fable 5.2")).toHaveLength(names.length);
      expect(svg).toContain("HLE-Diamond");
      for (const t of all) {
        expect(t.y).toBeLessThanOrEqual(h + 0.5);
        expect(t.x).toBeLessThanOrEqual(w);
      }
      if (w === 448) expect(Math.min(...all.map((t) => t.px))).toBeGreaterThan(9);
    }
  });
  it("draws the radar at the room's exact size, with the legend under it in a tall one", () => {
    const svg = fitRadar({ axes, series, norm: "field", pal }, 448, 560);
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="448" height="560"/);
    for (const s of series) expect(svg).toContain(s.name);
  });
  it("never lets the names around the radar run into each other, and keeps the circle a good part of a narrow room", () => {
    for (const [w, h] of [
      [448, 560],
      [390, 690],
      [700, 394],
    ]) {
      const svg = fitRadar({ axes, series, norm: "field", pal }, w, h),
        inner = svg.match(/<svg x="[\d.-]+" y="[\d.-]+" width="([\d.]+)"[^>]*viewBox="0 0 ([\d.]+)/)!,
        k = +inner[1] / +inner[2];
      const r = Math.max(...[...svg.matchAll(/<circle [^>]*r="([\d.]+)" fill="none"/g)].map((m) => +m[1]));
      const maxW = [132, 108, 88].find((m) => !labelsTouch(names, r, m));
      expect(maxW).toBeDefined();
      expect(r * 2 * k).toBeGreaterThan(Math.min(w, h) * 0.42);
      expect(12 * k).toBeGreaterThan(7.5);
    }
  });
  it("knows when names around a small circle would run into each other", () => {
    expect(labelsTouch(names, 60, 132)).toBe(true);
    expect(labelsTouch(names, 220, 132)).toBe(false);
  });
});

describe("the strengths drawing's markup", () => {
  it("never lets a theme color break out of it", () => {
    const bad = '"><img src=x onerror=1>',
      hostile = series.map((s) => ({ ...s, color: bad })),
      paint = { ...pal, ink: bad, grey: bad };
    expect(fitRadar({ axes, series: hostile, norm: "field", pal: paint }, 448, 560)).not.toContain("<img");
    expect(fitBars(axes, hostile, paint, 448, 560)).not.toContain("<img");
  });
});
