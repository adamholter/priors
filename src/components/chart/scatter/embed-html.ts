import type { Lab } from "@/data/types";
import { chartLabel, isEstimated, modelLabel } from "@/lib/metrics";
import { DARK_PALETTE, LIGHT_PALETTE, markColor } from "../echarts";
import { scatterHtml, tickTexts, unitOf } from "../embed";
import { labelScale } from "../label-size";
import {
  featuredPoints,
  guidePoints,
  guideXLabel,
  highlightedModels,
  nameOrder,
  type Highlight,
  type ScatterPoint,
  type ScatterView,
} from "../scatter-option";
import { INDEX_SCORE_AXIS, type ScoreAxis } from "../score-axis";
import { scoreRange } from "../score-scale";
import { dimColor } from "../theme-tokens";

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** The chart as a page of its own, for "Copy embed" and the HTML download. */
export function scatterEmbed({
  name,
  pts,
  labs,
  view,
  highlight,
  frontier,
  axis,
  scale,
  xName,
  xUnit,
  formatX,
  formatValue,
  grid,
  placed,
  share,
}: {
  name: string;
  pts: ScatterPoint[];
  labs: Lab[];
  view: ScatterView;
  highlight?: Highlight;
  frontier: ScatterPoint[];
  axis: ScoreAxis;
  scale: "linear" | "log" | "time";
  xName: string;
  xUnit: string;
  formatX: (x: number) => string;
  formatValue?: (x: number) => string;
  grid: Parameters<typeof scatterHtml>[0]["grid"];
  /** The page's names, in the order they were placed. Before the chart has laid them out: `share` of the models. */
  placed?: string[];
  share: number;
}) {
  const onFrontier = new Set(frontier.map((p) => p.r.variant.id));
  const order = nameOrder(pts),
    labeled = new Set(placed ?? order.slice(0, Math.ceil(share * order.length)).map((p) => p.r.variant.id));
  const color = new Map(labs.map((l) => [l.id, l.color])),
    ys = pts.map((p) => p.r.score);
  const labelPriority = new Map([...labeled].map((id, i) => [id, i]));
  const items = highlight?.items ?? [],
    focusedModels = highlightedModels(items),
    featured = new Set(featuredPoints(pts, items).map((p) => p.r.variant.id));
  const guides = new Set(guidePoints(pts, highlight).map((p) => p.r.variant.id));
  const byModel = new Map<string, ScatterPoint[]>();
  for (const p of pts) (byModel.get(p.r.model.id) ?? byModel.set(p.r.model.id, []).get(p.r.model.id)!).push(p);
  // Where the axis plots a stand-in for the value (uptime's nines), only the page's own formatter reads it.
  const xs = pts.map((p) => p.x),
    standIn = pts.some((p) => p.raw != null && !p.free),
    [yMin, yMax] = scoreRange(ys, axis.fit);
  return scatterHtml({
    title: name,
    grid,
    xName,
    scale,
    unit: unitOf(formatX),
    highlight: items,
    guides: view.guides !== false,
    labelScale: labelScale(view.labelScale),
    yMin,
    yMax,
    xTicks: standIn ? tickTexts(formatX, Math.min(...xs), Math.max(...xs)) : undefined,
    yTicks: axis.fit ? tickTexts(axis.tick ?? axis.format, yMin, yMax) : undefined,
    freeX: pts.find((p) => p.free)?.x,
    ...(axis.name !== INDEX_SCORE_AXIS.name ? { yName: axis.name } : {}),
    points: [...pts]
      .sort((a, b) => (labelPriority.get(a.r.variant.id) ?? Infinity) - (labelPriority.get(b.r.variant.id) ?? Infinity))
      .map((p) => {
        const light = markColor(color.get(p.r.model.labId), LIGHT_PALETTE, p.r.model.labId),
          dark = markColor(color.get(p.r.model.labId), DARK_PALETTE, p.r.model.labId);
        return {
          v: [p.x, p.r.score],
          c: light,
          d: dark,
          dc: dimColor(light, LIGHT_PALETTE),
          dd: dimColor(dark, DARK_PALETTE),
          m: p.r.model.id,
          id: p.r.variant.id,
          e: p.r.variant.effort,
          h: focusedModels.has(p.r.model.id),
          a: featured.has(p.r.variant.id),
          g: guides.has(p.r.variant.id),
          gx: guides.has(p.r.variant.id) ? guideXLabel(p, formatX) : undefined,
          gy: guides.has(p.r.variant.id) ? axis.format(p.r.score) : undefined,
          est: isEstimated(p.r) || undefined,
          n: chartLabel(p.r),
          l: modelLabel(p.r),
          s: labeled.has(p.r.variant.id),
          f: view.frontier && onFrontier.has(p.r.variant.id),
          t: `<b>${escapeHtml(p.r.variant.sourceModel?.name ?? chartLabel(p.r))}</b><div style="font-family:'JetBrains Mono',monospace;margin-top:4px">${escapeHtml(axis.format(p.r.score))} · ${escapeHtml((formatValue ?? formatX)(p.raw ?? p.x))}${xUnit ? ` ${escapeHtml(xUnit)}` : ""}</div>`,
        };
      }),
    frontier: view.frontier ? frontier.map((p) => [p.x, p.r.score]) : [],
    links: view.links
      ? [...byModel.values()]
          .filter((v) => v.length > 1)
          .map((v) => {
            const light = markColor(color.get(v[0].r.model.labId), LIGHT_PALETTE, v[0].r.model.labId),
              dark = markColor(color.get(v[0].r.model.labId), DARK_PALETTE, v[0].r.model.labId);
            return {
              m: v[0].r.model.id,
              h: focusedModels.has(v[0].r.model.id),
              c: light,
              d: dark,
              dc: dimColor(light, LIGHT_PALETTE),
              dd: dimColor(dark, DARK_PALETTE),
              p: [...v].sort((a, b) => a.x - b.x).map((p) => [p.x, p.r.score] as [number, number]),
            };
          })
      : [],
  });
}
