import { Resvg } from "@resvg/resvg-js";
import { describe, expect, it } from "vitest";
import { textWidth } from "./radar-labels";
import { splitGroups, splitSvg, type SplitOptions, type SplitPoint } from "./split-svg";

const point = (model: string, lab: string, x: number, score: number, effort = "high"): SplitPoint => ({
  id: `${model}@${effort}`,
  model,
  name: model,
  lab,
  x,
  score,
  color: `color-${lab}`,
  tip: `${model} ${score}`,
});
const points = [
  point("Fable", "anthropic", 0.2, 70, "max"),
  point("Fable", "anthropic", 0.04, 62, "low"),
  point("Opus", "anthropic", 0.03, 59),
  point("Astra", "openai", 0.3, 64),
  point("Luna", "openai", 0.004, 22),
  point("Neon", "google", 0.05, 61),
  point("GLM", "zhipu", 2.1, 39),
];
const options: SplitOptions = {
  width: 640,
  height: 720,
  better: "lower",
  scale: "log",
  formatX: (x) => `$${x}`,
  xName: "Cost per task ($, log)",
  yName: "Index score",
  links: true,
  frontier: false,
  density: 1,
  labName: (l) => l[0].toUpperCase() + l.slice(1),
  labColor: (l) => `color-${l}`,
  pal: { bg: "bg", ink: "ink", ink2: "ink2", grey: "grey", hair: "hair", sans: "sans", mono: "mono" },
};
const panel = (svg: string, id: string) =>
  svg
    .split("<g data-panel=")
    .find((s) => s.startsWith(`"${id}"`))!
    .split("</g>")[0];

describe("a Pareto split by lab", () => {
  it("gives the two labs with the best models their own panel and puts the rest together", () => {
    expect(splitGroups(points, options.labName, options.labColor).map((g) => [g.title, g.labs])).toEqual([
      ["Anthropic", ["anthropic"]],
      ["Openai", ["openai"]],
      ["Others", ["google", "zhipu"]],
    ]);
    expect(splitGroups(points.slice(0, 5), options.labName, options.labColor)).toHaveLength(2);
  });
  it("draws each lab's models in color and named in its own panel, with the rest of the field faint behind", () => {
    const svg = splitSvg(points, options),
      anthropic = panel(svg, "anthropic"),
      others = panel(svg, "others");
    expect(anthropic.match(/data-v=/g)).toHaveLength(3);
    expect([...anthropic.matchAll(/data-name=""[^>]*>([^<]+)</g)].map((m) => m[1]).sort()).toEqual(["Fable", "Opus"]);
    expect(anthropic.match(/fill="grey" opacity="0.36"/g)).toHaveLength(4);
    expect([...others.matchAll(/data-name=""[^>]*>([^<]+)</g)].map((m) => m[1]).sort()).toEqual(["GLM", "Neon"]);
    expect(svg).not.toContain('data-part="frontier"');
    expect(splitSvg(points, { ...options, frontier: true })).toContain('data-part="frontier"');
  });
  it("varies automatic names across panels and keeps a starred effort without repeating its model", () => {
    const names = (density: number, starred?: Set<string>) =>
      [...splitSvg(points, { ...options, density, starred }).matchAll(/data-name=""[^>]*>([^<]+)</g)].map((m) => m[1]);
    expect([0, 0.25, 0.5, 0.75, 1].map((d) => names(d).length)).toEqual([0, 2, 3, 5, 6]);
    const stars = new Set(["Fable@low"]);
    expect(names(0, stars)).toEqual(["Fable"]);
    expect(names(1, stars).filter((n) => n === "Fable")).toHaveLength(1);
  });

  it("leaves room between the numbers on a narrow cost axis", () => {
    const wide = [point("a", "x", 0.0001, 10), point("b", "y", 2, 60)];
    const svg = splitSvg(wide, { ...options, width: 390, formatX: (x) => `USD${x}` });
    const axis = [
      ...svg.matchAll(/<text x="([\d.]+)" y="[\d.]+" text-anchor="middle"[^>]*?font-size="([\d.]+)"[^>]*>(USD[^<]+)</g),
    ]
      .map((m) => ({ x: Number(m[1]), w: textWidth(m[3], Number(m[2])) }))
      .sort((a, b) => a.x - b.x);
    expect(axis.length).toBeGreaterThan(2);
    axis.slice(1).forEach((t, i) => expect(t.x - t.w / 2).toBeGreaterThan(axis[i].x + axis[i].w / 2 + 3));
  });

  it("is well-formed SVG, so Copy image and Download can make a picture of it", () => {
    expect(new Resvg(splitSvg(points, options)).width).toBe(640);
  });
  it("keeps every name and tick inside the picture, down to a phone", () => {
    for (const [width, height] of [
      [390, 640],
      [640, 720],
      [1200, 630],
    ]) {
      const svg = splitSvg(points, { ...options, width, height });
      for (const m of svg.matchAll(
        /<text(?: data-m="[^"]*" data-name="")? x="([\d.]+)" y="([\d.]+)"( text-anchor="(\w+)")?[^>]*?font-size="([\d.]+)"[^>]*>([^<]*)</g,
      )) {
        const x = +m[1],
          w = textWidth(m[6], +m[5]) * 0.92,
          left = m[4] === "end" ? x - w : m[4] === "middle" ? x - w / 2 : x;
        expect(left, `${width} ${m[6]}`).toBeGreaterThanOrEqual(-1);
        expect(left + w, `${width} ${m[6]}`).toBeLessThanOrEqual(width + 1);
        expect(+m[2]).toBeLessThanOrEqual(height);
      }
    }
  });
});

describe("the split chart's markup", () => {
  it("never lets a name or a theme color break out of the drawing", () => {
    const bad = '"><img src=x onerror=1>';
    const svg = splitSvg([{ ...points[0], name: bad, tip: bad, model: bad, color: bad }], {
      ...options,
      labName: () => bad,
      labColor: () => bad,
      pal: { ...options.pal, ink: bad },
    });
    expect(svg).not.toContain("<img");
  });
});
