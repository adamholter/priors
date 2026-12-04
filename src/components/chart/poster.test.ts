import { describe, expect, it } from "vitest";
import { LIGHT_PALETTE } from "./theme-tokens";
import { arrange, posterSvg, type Measure, type PosterRow } from "./poster";
import { scaledLayout } from "./scaled-layout";
import { DESIGN, designSize, plotZoom, decodeEditor, encodeEditor } from "../../lib/export-editor";
import { FRAME_H, FRAME_W, placeGeometry, scaleSvg } from "./export-frame";

/** Close to the real faces: a character is a bit over half the type size wide. */
const measure: Measure = (t, size) => t.length * size * 0.55;
const names = ["Fable 5.2", "GPT-6.2 Astra", "Gemini 4 Neon", "Gemini 4 Carbon", "Opus 5.5", "GPT-6.2 Sol", "Sonnet 5.5", "Gemini 4 Hydrogen", "GPT-6.1 Terra", "Gemini 4 Argon"];
const rows: PosterRow[] = Array.from({ length: 25 }, (_, i) => ({ id: `m${i}`, rank: i + 1, name: names[i % names.length], value: (65 - i).toFixed(1), share: 1 - i / 30, labId: "lab" }));
const draw = (shape: string, count: number) => posterSvg(rows.slice(0, count), { W: DESIGN[shape].w, H: DESIGN[shape].h, title: "Artificial Analysis Index", text: 1, layout: "auto", spot: [], pal: LIGHT_PALETTE, measure });

describe("leaderboard picture", () => {
  it("keeps the models asked for whatever the shape, with whole names", () => {
    for (const shape of Object.keys(DESIGN)) for (const count of [5, 10, 20, 25]) {
      const svg = draw(shape, count);
      expect(svg.match(/data-row=/g), `${shape} ${count}`).toHaveLength(count);
      expect(svg, `${shape} ${count}`).not.toContain("…");
    }
  });
  it("sets type larger in a tall picture with few models, and puts names above their bars there", () => {
    expect(arrange("auto", 540, 960, 800, 10, 1)).toEqual({ mode: "stacked", cols: 1 });
    expect(arrange("auto", 960, 540, 380, 10, 1)).toEqual({ mode: "rows", cols: 1 });
    expect(arrange("auto", 960, 540, 380, 20, 1).cols).toBe(2);
    const size = (svg: string) => Number(svg.match(/font-size="([\d.]+)" font-weight="500"/)![1]);
    expect(size(draw("9:16", 10))).toBeGreaterThan(size(draw("9:16", 25)) * 1.4);
  });
});

describe("leaderboard picture with cost and time per task", () => {
  const withTask = rows.map((r, i) => ({ ...r, extra: [`$0.${10 + i}`, "10m"] }));
  const drawn = (shape: string, layout: "auto" | "columns") => posterSvg(withTask.slice(0, 10), { W: DESIGN[shape].w, H: DESIGN[shape].h, title: "Artificial Analysis Index", text: 1, layout, spot: [], heads: ["$/task", "Time"], note: "Per task at best-scoring effort · T3 Code", pal: LIGHT_PALETTE, measure });
  it("shows both figures for every model, names them once and says where they come from, in every shape", () => {
    for (const shape of Object.keys(DESIGN)) for (const layout of ["auto", "columns"] as const) {
      const svg = drawn(shape, layout);
      expect(svg.match(/>\$0\.\d\d</g), `${shape} ${layout}`).toHaveLength(10);
      expect(svg, shape).toContain("T3 Code");
      expect(svg.includes(">Time<"), shape).toBe(layout === "auto");
    }
  });
  it("keeps a clear gap between the time and the score", () => {
    for (const shape of Object.keys(DESIGN)) {
      const svg = drawn(shape, "auto");
      const texts = [...svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)" text-anchor="end"[^>]*?font-size="([\d.]+)"[^>]*>([^<]*)</g)].map((m) => ({ x: +m[1], y: m[2], size: +m[3], text: m[4] }));
      const time = texts.find((t) => t.text === "10m")!, score = texts.find((t) => t.y === time.y && t.text === "65.0")!;
      expect(score.x - measure(score.text, score.size, "") - time.x, shape).toBeGreaterThan(score.size * 0.5);
    }
  });
});

describe("scaled picture", () => {
  it("gives every shape its ratio, and a link keeps it", () => {
    for (const [id, d] of Object.entries(DESIGN)) {
      const s = designSize(id)!;
      expect([s.w + FRAME_W, s.h + FRAME_H]).toEqual([d.w, d.h]);
      expect(decodeEditor(encodeEditor({ ...s, ratio: id, view: { text: 1.2 } }))).toMatchObject({ ...s, ratio: id, view: { text: 1.2 } });
    }
  });
  it("enlarges the chart with the picture and the text asked for, never past what the chart can lay out", () => {
    const wide = designSize("16:9")!, tall = designSize("9:16")!;
    expect(plotZoom(wide.w, wide.h, 1.4)).toBeGreaterThan(plotZoom(wide.w, wide.h, 1));
    for (const s of [wide, tall]) for (const t of [0.7, 1, 1.8]) expect(s.w / plotZoom(s.w, s.h, t)).toBeGreaterThanOrEqual(329);
  });
  it("fits a long title on two lines and moves the chart below it without changing the picture's size", () => {
    const s = designSize("9:16")!, { heading, place } = scaledLayout(s.w, s.h, 1, "Score vs subscription cost per task across every model", (l, size) => l.length * size * 0.5);
    expect(heading.split("\n")).toHaveLength(2);
    const g = placeGeometry(s.w, s.h + place.ph, place);
    expect([g.W, g.H]).toEqual([540, 960]);
    expect(g.plot.y).toBeGreaterThan(g.title.y + place.ts * 1.14);
  });
  it("shows an SVG at another size without redrawing it", () => {
    expect(scaleSvg(`<svg width="400" height="300" xmlns="x" viewBox="0 0 400 300"><g/></svg>`, 800, 600)).toBe(`<svg xmlns="x" width="800" height="600" viewBox="0 0 400 300"><g/></svg>`);
  });
});

describe("the leaderboard picture's markup", () => {
  it("never lets a theme color or face break out of it", () => {
    const bad = '"><img src=x onerror=1>';
    const pal = { ...LIGHT_PALETTE, ink: bad, bg: bad, grey: bad, fonts: { sans: bad, mono: bad }, labColors: { lab: bad } };
    for (const layout of ["auto", "columns"] as const) expect(posterSvg(rows.slice(0, 5), { W: 640, H: 800, title: "t", text: 1, layout, spot: [], logos: {}, heads: ["$/task", "Time"], note: "n", pal, measure })).not.toContain("<img");
  });
});
