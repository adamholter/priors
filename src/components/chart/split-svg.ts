import { escapeSvg as esc } from "./export-frame";
import { textWidth } from "./radar-labels";

/**
 * A cost or time per task Pareto split by lab: one panel for each of the two labs with the best models, one for everyone else,
 * stacked on shared axes. Every panel draws the whole field faintly behind its own models. One SVG serves the page, the
 * screenshot editor, the download and the link preview.
 */

export interface SplitPoint {
  id: string;
  model: string;
  name: string;
  lab: string;
  x: number;
  score: number;
  color: string;
  /** What a hover reads. */ tip: string;
}
export interface SplitGroup {
  id: string;
  title: string;
  labs: string[];
  color?: string;
}
export interface SplitPalette {
  bg: string;
  ink: string;
  ink2: string;
  grey: string;
  hair: string;
  sans: string;
  mono: string;
}
export interface SplitOptions {
  width: number;
  height: number;
  better: "lower" | "higher";
  scale: "log" | "linear";
  formatX: (x: number) => string;
  formatY?: (y: number) => string;
  xName: string;
  yName: string;
  links: boolean;
  frontier: boolean;
  /** 0 names only highlighted models; anything above names as many as fit. */ density: number;
  labelScale?: number;
  dotScale?: number;
  lineScale?: number;
  /** Highlighted effort ids: drawn larger and always named. */ starred?: Set<string>;
  labName: (lab: string) => string;
  labColor: (lab: string) => string;
  pal: SplitPalette;
}

const f = (n: number) => +n.toFixed(1);
export const OTHERS = "others";

/** The two labs holding the best-scoring models, each alone, then every other lab together. A group with nothing in it is left out. */
export function splitGroups(
  points: SplitPoint[],
  labName: (lab: string) => string,
  labColor: (lab: string) => string,
): SplitGroup[] {
  const best = new Map<string, number>();
  for (const p of points) best.set(p.lab, Math.max(best.get(p.lab) ?? -Infinity, p.score));
  const order = [...best].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([lab]) => lab);
  const top = order.slice(0, 2).map((lab) => ({ id: lab, title: labName(lab), labs: [lab], color: labColor(lab) }));
  return order.length > 2 ? [...top, { id: OTHERS, title: "Others", labs: order.slice(2) }] : top;
}

function niceStep(span: number, count: number) {
  const raw = span / Math.max(1, count),
    p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw)!;
}
const linearTicks = (lo: number, hi: number, count: number) => {
  const step = niceStep(hi - lo || 1, count),
    out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step) out.push(+v.toPrecision(12));
  return out;
};
function logTicks(lo: number, hi: number, count: number) {
  const decades = Math.log10(hi / lo),
    steps = decades > count ? [1] : decades > count / 2.5 ? [1, 3] : [1, 2, 5],
    out: number[] = [];
  for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++)
    for (const m of steps) {
      const v = +(m * 10 ** e).toPrecision(12);
      if (v >= lo && v <= hi) out.push(v);
    }
  return decades > count ? out.filter((_, i) => i % Math.ceil(out.length / count) === 0) : out;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const meets = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function splitSvg(data: SplitPoint[], o: SplitOptions): string {
  // Colors and faces can come from a visitor's own theme; they are escaped like any other text put into the markup.
  const pal = Object.fromEntries(Object.entries(o.pal).map(([k, v]) => [k, esc(v)])) as unknown as SplitPalette,
    points = data.map((p) => ({ ...p, color: esc(p.color) }));
  const { width: W, height: H } = o,
    scale = o.labelScale ?? 1,
    groups = splitGroups(points, o.labName, (lab) => esc(o.labColor(lab)));
  const k = Math.max(0.9, Math.min(1.5, W / 640)),
    tick = 10.5 * k,
    name = 11.5 * k * scale,
    head = 11.5 * k,
    dot = 3.2 * k * (o.dotScale ?? 1),
    line = k * (o.lineScale ?? 1);
  const formatY = o.formatY ?? ((v: number) => String(+v.toFixed(1)));
  const open = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`;
  if (!points.length)
    return `${open}<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-family="${pal.sans}" font-size="${tick}" fill="${pal.grey}">No data</text></svg>`;
  const ys = points.map((p) => p.score),
    pad = Math.max(2, (Math.max(...ys) - Math.min(...ys)) * 0.08),
    y0 = Math.min(...ys) - pad,
    y1 = Math.max(...ys) + pad;
  const gap = 10 * k,
    headH = head * 1.7,
    footH = tick * 3.4,
    panelH = (H - footH - gap * (groups.length - 1)) / groups.length,
    plotH = Math.max(30, panelH - headH);
  const yTicks = linearTicks(y0, y1, Math.max(2, Math.floor(plotH / (tick * 3.2)))).filter((v) => v > y0 && v < y1);
  const left = Math.ceil(Math.max(...yTicks.map((v) => textWidth(formatY(v), tick)), 0) + 8),
    right = 8,
    plotW = W - left - right;
  const log = o.scale === "log" && points.every((p) => p.x > 0),
    tx = (v: number) => (log ? Math.log10(v) : v);
  const xs = points.map((p) => p.x),
    lo = Math.min(...xs),
    hi = Math.max(...xs);
  const span = tx(hi) - tx(lo) || 1,
    x0 = log ? tx(lo) - span * 0.04 : Math.max(0, lo - span * 0.05),
    x1 = tx(hi) + span * (log ? 0.04 : 0.05);
  const px = (v: number) => left + ((tx(v) - x0) / (x1 - x0)) * plotW;
  // Only ticks whose labels have room: on a log axis the whole decades first, then what fits between them.
  const slot = (v: number) => {
    const half = textWidth(o.formatX(v), tick) / 2 + 4,
      mid = Math.min(W - half + 3, Math.max(half - 3, px(v)));
    return [mid - half, mid + half];
  };
  const every = log
    ? logTicks(10 ** x0, 10 ** x1, Math.floor(plotW / (tick * 6.5)))
    : linearTicks(x0, x1, Math.floor(plotW / (tick * 6.5)));
  const between = (v: number) => (log && Math.abs(Math.log10(v) - Math.round(Math.log10(v))) < 1e-9 ? 0 : 1);
  const xTicks = [...every]
    .sort((a, b) => between(a) - between(b) || a - b)
    .reduce<number[]>((kept, v) => {
      const [a, b] = slot(v);
      if (kept.every((other) => b <= slot(other)[0] || a >= slot(other)[1])) kept.push(v);
      return kept;
    }, [])
    .sort((a, b) => a - b);
  const byModel = new Map<string, SplitPoint[]>();
  for (const p of points) (byModel.get(p.model) ?? byModel.set(p.model, []).get(p.model)!).push(p);
  for (const list of byModel.values()) list.sort((a, b) => a.x - b.x || a.score - b.score);
  let out = `<rect width="${W}" height="${H}" fill="${pal.bg}"/>`;

  const panels = groups.map((g, i) => {
    const top = i * (panelH + gap),
      plotTop = top + headH,
      bottom = plotTop + plotH,
      mine = new Set(g.labs);
    const py = (v: number) => bottom - ((v - y0) / (y1 - y0)) * plotH;
    let panel = `<text x="${left}" y="${f(top + head)}" font-family="${pal.mono}" font-size="${f(head)}" font-weight="600" letter-spacing="0.04em" fill="${g.color ?? pal.ink2}">${esc(g.title.toUpperCase())}</text>`;
    if (i === 0)
      panel += `<text x="${W - right}" y="${f(top + head)}" text-anchor="end" font-family="${pal.mono}" font-size="${f(tick)}" fill="${pal.grey}">${esc(o.yName)}</text>`;
    for (const v of yTicks)
      panel += `<line x1="${left}" y1="${f(py(v))}" x2="${W - right}" y2="${f(py(v))}" stroke="${pal.hair}" stroke-width="1"/><text x="${left - 6}" y="${f(py(v) + tick * 0.35)}" text-anchor="end" font-family="${pal.mono}" font-size="${f(tick)}" fill="${pal.grey}">${esc(formatY(v))}</text>`;
    for (const v of xTicks)
      panel += `<line x1="${f(px(v))}" y1="${f(plotTop)}" x2="${f(px(v))}" y2="${f(bottom)}" stroke="${pal.hair}" stroke-width="1" opacity="0.6"/>`;
    panel += `<line x1="${left}" y1="${f(bottom)}" x2="${W - right}" y2="${f(bottom)}" stroke="${pal.hair}" stroke-width="1"/>`;
    const path = (list: SplitPoint[]) => `M${list.map((p) => `${f(px(p.x))},${f(py(p.score))}`).join("L")}`;
    // The rest of the field, behind.
    for (const [model, list] of byModel)
      if (!mine.has(list[0].lab)) {
        if (o.links && list.length > 1)
          panel += `<path data-m="${esc(model)}" d="${path(list)}" fill="none" stroke="${pal.grey}" stroke-width="${f(line)}" opacity="0.22"/>`;
        for (const p of list)
          panel += `<circle data-m="${esc(model)}" cx="${f(px(p.x))}" cy="${f(py(p.score))}" r="${f(dot * 0.65)}" fill="${pal.grey}" opacity="0.36"><title>${esc(p.tip)}</title></circle>`;
      }
    const own = points.filter((p) => mine.has(p.lab));
    if (o.links)
      for (const [model, list] of byModel)
        if (mine.has(list[0].lab) && list.length > 1)
          panel += `<path data-m="${esc(model)}" d="${path(list)}" fill="none" stroke="${list[0].color}" stroke-width="${f(1.4 * line)}" opacity="0.55"/>`;
    if (o.frontier) {
      const sorted = [...own].sort((a, b) => (o.better === "lower" ? a.x - b.x : b.x - a.x) || b.score - a.score),
        front: SplitPoint[] = [];
      for (const p of sorted) if (p.score > (front.at(-1)?.score ?? -Infinity)) front.push(p);
      if (front.length > 1)
        panel += `<path data-part="frontier" d="${path(front.sort((a, b) => a.x - b.x))}" fill="none" stroke="${pal.ink}" stroke-width="${f(1.4 * line)}" stroke-linejoin="round"/>`;
    }
    const tops = new Map<string, SplitPoint>();
    for (const p of own) if (p.score > (tops.get(p.model)?.score ?? -Infinity)) tops.set(p.model, p);
    const starred = (p: SplitPoint) => !!o.starred?.has(p.id);
    const radius = (p: SplitPoint) => (starred(p) ? dot * 1.8 : tops.get(p.model) === p ? dot * 1.45 : dot);
    for (const p of own)
      panel += `<circle data-m="${esc(p.model)}" data-v="${esc(p.id)}" cx="${f(px(p.x))}" cy="${f(py(p.score))}" r="${f(radius(p))}" fill="${p.color}" stroke="${starred(p) ? pal.ink : pal.bg}" stroke-width="${starred(p) ? 2 : 1}"><title>${esc(p.tip)}</title></circle>`;
    // Names, best first: beside the dot, else above or below it, else a little further with a line back. One that still has no room stays off; its dot answers a hover.
    const taken: Box[] = own.map((p) => ({
      x: px(p.x) - radius(p),
      y: py(p.score) - radius(p),
      w: radius(p) * 2,
      h: radius(p) * 2,
    }));
    const pins = own.filter(starred),
      pinned = new Set(pins.map((p) => p.model));
    const wanted = [
      ...pins,
      ...[...tops.values()].filter((p) => !pinned.has(p.model)).sort((a, b) => b.score - a.score),
    ];
    // Budget the names that fit. Counting blocked names would make the slider stall in crowded panels.
    const automatic: string[] = [];
    for (const p of wanted) {
      const w = textWidth(p.name, name) * 1.02,
        h = name * 1.15,
        cx = px(p.x),
        cy = py(p.score),
        r = radius(p) + 3;
      const tries: [number, number, boolean][] = [
        [cx + r, cy - h / 2, false],
        [cx - r - w, cy - h / 2, false],
        [cx - w / 2, cy - r - h, false],
        [cx - w / 2, cy + r, false],
      ];
      for (const d of [1, 2, 3])
        tries.push(
          [cx + r + 6, cy - h / 2 - d * h, true],
          [cx + r + 6, cy - h / 2 + d * h, true],
          [cx - r - 6 - w, cy - h / 2 - d * h, true],
          [cx - r - 6 - w, cy - h / 2 + d * h, true],
        );
      const spot = tries.find(
        ([x, y]) =>
          x >= left &&
          x + w <= W - right &&
          y >= plotTop - head * 0.3 &&
          y + h <= bottom &&
          !taken.some((t) => meets(t, { x, y, w, h })),
      );
      if (!spot) continue;
      const [x, y, led] = spot;
      taken.push({ x, y, w, h });
      let label = "";
      if (led)
        label += `<line x1="${f(cx)}" y1="${f(cy)}" x2="${f(x > cx ? x - 2 : x + w + 2)}" y2="${f(y + h / 2)}" stroke="${pal.grey}" stroke-width="0.8" opacity="0.7"/>`;
      label += `<text data-m="${esc(p.model)}" data-name="" x="${f(x)}" y="${f(y + h * 0.78)}" font-family="${pal.sans}" font-size="${f(name)}" font-weight="${starred(p) ? 700 : 500}" fill="${pal.ink}" stroke="${pal.bg}" stroke-width="3" paint-order="stroke">${esc(p.name)}</text>`;
      if (starred(p)) panel += label;
      else automatic.push(label);
    }
    return { id: g.id, panel, automatic };
  });
  // One budget for the picture. Interleave the panels so rounding never hides a whole step.
  const ranked = panels.flatMap(({ automatic }) =>
    automatic.map((label, i) => ({ label, rank: (i + 0.5) / automatic.length })),
  );
  ranked.sort((a, b) => a.rank - b.rank);
  const budget = Math.round(ranked.length * Math.max(0, Math.min(1, o.density)));
  const visible = new Set(ranked.slice(0, budget).map(({ label }) => label));
  for (const { id, panel, automatic } of panels) {
    out += `<g data-panel="${esc(id)}">${panel}${automatic.filter((label) => visible.has(label)).join("")}</g>`;
  }
  const axisY = H - footH;
  for (const v of xTicks) {
    const label = o.formatX(v),
      half = textWidth(label, tick) / 2;
    out += `<text x="${f(Math.min(W - half - 1, Math.max(half + 1, px(v))))}" y="${f(axisY + tick * 1.35)}" text-anchor="middle" font-family="${pal.mono}" font-size="${f(tick)}" fill="${pal.grey}">${esc(label)}</text>`;
  }
  out += `<text x="${W - right}" y="${f(axisY + tick * 2.9)}" text-anchor="end" font-family="${pal.mono}" font-size="${f(tick)}" fill="${pal.grey}">${esc(o.xName)}</text>`;
  return `${open}${out}</svg>`;
}
