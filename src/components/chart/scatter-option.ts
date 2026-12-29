import { frontierOf } from "../../lib/chart-focus";
import { INDEX_SCORE_AXIS, scoreRange, type ScoreAxis } from "./score-scale";
import type { EChartsOption } from "echarts";
import type { Lab } from "../../data/types";
import { effortRank } from "../../data/columns";
import type { RankedVariant } from "../../engine";
import {
  CONTAIN_AXIS_LABELS,
  dimColor,
  markColor,
  markFill,
  markLabel,
  markSize,
  paretoNameColor,
  SANS_STATIC,
  textSize,
  type ChartPalette,
} from "./theme-tokens";
import { scatterLabelLayout } from "./scatter-label-layout";
import { chartLabel, isEstimated, modelLabel } from "../../lib/metrics";
import { baseModelId, tierModelIds } from "../../data/speed-tiers";
import { labelScale } from "./label-size";
import { logTicks, type ZoomBox } from "./chart-zoom";

export interface ScatterPoint {
  /** Users and turns behind a real-use measurement (T3 Code). */ users?: number;
  turns?: number;
  x: number;
  r: RankedVariant;
  /** untransformed value for tooltips/export when x is transformed */ raw?: number;
  /** Costs nothing: drawn on the "free" line left of the cheapest paid point. */ free?: boolean;
}
/** ECharts deep-clones data on setOption and getOption. A function keeps the full ranked row (including
 * every benchmark value) out of those copies, and points at the exact mark that received the event. */
export function pointOf(data: unknown): ScatterPoint | undefined {
  return (data as { getPoint?: () => ScatterPoint } | null)?.getPoint?.();
}

/** A model name arranged by hand in the screenshot editor. `dx`/`dy`: the name's center from its dot, in plot pixels. */
export interface LabelPlace {
  dx?: number;
  dy?: number;
  hidden?: boolean;
  show?: boolean;
  size?: number;
}
export interface ScatterView {
  /** Screenshot controls count distinct models, independently of the page's effort-weighted density. */
  nameFraction?: number;
  /** Screenshot editor opened from a page that names models best score first: its names slider keeps that order. */
  bestFirst?: boolean;
  zoomBox?: ZoomBox;
  /** Screenshot editor: names placed, hidden, shown or resized by hand, by variant id. */ names?: Record<
    string,
    LabelPlace
  >;
  /** Screenshot editor: no transitions, so a dropped name stays where it was dropped. */ still?: boolean;
  /** Desktop screenshot editor: the text size of a scaled picture, whose chart keeps no empty room to its right. */ text?: number;
  labelScale?: number;
  /** Lab: dot and line size multipliers (1 = default). */ dotScale?: number;
  lineScale?: number;
  scale?: "log" | "linear";
  density: number;
  frontier: boolean;
  links: boolean;
  /** The user explicitly toggled the frontier rather than saving an old default. */ frontierChosen?: boolean;
  /** Screenshot editor, cost and time per task in a tall picture: one panel per leading lab and one for the rest (split-svg.ts). */ split?: boolean;
  /** Dashed axis guides for highlighted efforts (default on). */ guides?: boolean;
  kind?: "scatter" | "bars";
  /** The user picked `kind` (vs. the chart default). */ kindChosen?: boolean;
  /** Advanced: a custom formula that replaces the chart's metric (src/lib/formula.ts), and which direction is better. */ formula?: string;
  formulaBetter?: "higher" | "lower";
  /** Every model on the chart, instead of the frontier and top three lab leaders (src/lib/chart-focus.ts). */ allModels?: boolean;
  /** Advanced: only the points on the Pareto frontier, as the chart's pricing draws it (so API and subscription pricing can differ). */ paretoOnly?: boolean;
  /** Advanced: hide real-use points (T3 Code) resting on fewer users than this. */ minUsers?: number;
}
/**
 * Emphasis for chosen models. `items` are model ids (feature that model's best effort) or variant ids
 * (feature exactly that effort); a model may have several featured efforts. Everything else recedes
 * (desaturated, faint, unlabeled); chosen models keep full color, featured efforts carry name labels
 * (other efforts get effort tags) and — with `guides` — dashed lines to both axes with value badges.
 */
export interface Highlight {
  items: string[];
  guides: boolean;
  /** `false`: a highlighted model's other efforts show their tag only on hover (many stars, see `starTags`). */ tags?: boolean;
}
/** The featured marks: one per item (a variant id, or a model's best effort), in item order. */
export function featuredPoints(pts: ScatterPoint[], items: string[]): ScatterPoint[] {
  const out: ScatterPoint[] = [],
    seen = new Set<string>();
  for (const it of items) {
    // An item on the standard row still finds a model the chart shows only on a speed tier.
    const p = it.includes("@")
      ? (pts.find((x) => x.r.variant.id === it || x.r.variant.aliases?.includes(it)) ??
        pts.find((x) => x.r.speedTier?.baseVariantId === it))
      : pts
          .filter((x) => x.r.model.id === it || baseModelId(x.r.model.id) === it)
          .sort((a, b) => b.r.score - a.r.score)[0];
    if (p && !seen.has(p.r.variant.id)) {
      seen.add(p.r.variant.id);
      out.push(p);
    }
  }
  return out;
}
/** Models touched by a highlight (a variant item highlights its whole model). */
export const highlightedModels = (items: string[]) => new Set(items.flatMap((it) => tierModelIds(it.split("@")[0])));
/** Dot size and line width multipliers: 0.5 to 3, unset at the default. */
export const markScale = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) && v !== 1 ? Math.max(0.5, Math.min(3, v)) : undefined;
/** The thin line from a name that sits away from its own dot back to it, so a crowded or hand-placed name still says which point it names. */
export function leaderLine(
  dot: number[],
  at: { x: number; y: number; align: "left" | "right"; nearby?: boolean },
  stroke: string,
) {
  if (at.nearby || Math.hypot(at.x - dot[0], at.y - dot[1]) < 15) return null;
  return {
    type: "line" as const,
    shape: {
      x1: Math.round(dot[0]),
      y1: Math.round(dot[1]),
      x2: Math.round(at.x + (at.align === "left" ? -3 : 3)),
      y2: Math.round(at.y),
    },
    style: { stroke, lineWidth: 0.8, opacity: 0.7 },
    z: 3,
    silent: true,
  };
}
export const DEFAULT_VIEW: ScatterView = { density: 1, frontier: true, links: true, kind: "scatter" };

/**
 * The "Model names" slider's value, 0 to 1: the share of the names that fit that the chart shows (1, the default: all
 * that fit). Until 2026-12-19 `density` was a different slider whose default, 0.45, every saved view and link carries,
 * so 0.45 reads as the default.
 */
export function nameShare(density: number | undefined): number {
  return density == null || !Number.isFinite(density) || Math.abs(density - 0.45) < 1e-9
    ? 1
    : Math.max(0, Math.min(1, density));
}
/** The `density` to store for a share of the names: never the old default 0.45, which would read back as all of them. */
export const nameDensity = (share: number) => {
  const v = Math.max(0, Math.min(1, share));
  return Math.abs(v - 0.45) < 1e-9 ? 0.4501 : v;
};

/**
 * The page's naming order: one mark per model (its best score), best score first, starred models left out (they name
 * themselves). The label layout places names in this order and drops a name with no room, so the slider's "All that fit"
 * is every name that fits and a lower setting keeps the first of them.
 */
export function nameOrder(pts: ScatterPoint[], pinned?: ReadonlySet<string>): ScatterPoint[] {
  const best = new Map<string, ScatterPoint>();
  for (const p of pts) {
    if (pinned?.has(p.r.model.id)) continue;
    const cur = best.get(p.r.model.id);
    if (!cur || p.r.score > cur.r.score) best.set(p.r.model.id, p);
  }
  return [...best.values()].sort((a, b) => b.r.score - a.r.score || a.r.model.name.localeCompare(b.r.model.name));
}

/** Each lab's best-scoring model on the chart: with no room by any of its dots, its name sits nearby with a leader line. */
export function labLeaders(pts: ScatterPoint[], pinned?: ReadonlySet<string>): Set<string> {
  const out = new Set<string>(),
    labs = new Set<string>();
  for (const p of nameOrder(pts, pinned))
    if (!labs.has(p.r.model.labId)) {
      labs.add(p.r.model.labId);
      out.add(p.r.model.id);
    }
  return out;
}

/** Preserve explicit choices while letting a changed chart default replace old implicit saves. */
export function restoreScatterView(
  kind: "bars" | "scatter" = "scatter",
  frontier = true,
  saved?: ScatterView | null,
): ScatterView {
  return {
    ...DEFAULT_VIEW,
    ...saved,
    density: nameShare(saved?.density),
    labelScale: saved?.labelScale == null ? undefined : labelScale(saved.labelScale),
    dotScale: markScale(saved?.dotScale),
    lineScale: markScale(saved?.lineScale),
    scale: saved?.scale === "log" || saved?.scale === "linear" ? saved.scale : undefined,
    kind: saved?.kindChosen || saved?.kind === "bars" ? saved.kind : kind,
    frontier: !frontier && !saved?.frontierChosen ? false : (saved?.frontier ?? frontier),
  };
}

/**
 * Rank one representative per model by proximity to the frontier. Set order sets
 * placement priority. Once we know the pixel coordinates, a different effort
 * of a selected model may have the clearest spot for its name.
 */
export function pickLabels(
  pts: ScatterPoint[],
  better: "lower" | "higher",
  density: number,
  nameFraction?: number,
  pinned?: ReadonlySet<string>,
): Set<string> {
  if (!pts.length) return new Set();
  const ys = pts.map((p) => p.r.score),
    range = Math.max(1, Math.max(...ys) - Math.min(...ys));
  const sorted = [...pts].sort((a, b) => (better === "lower" ? a.x - b.x : b.x - a.x));
  let run = -Infinity;
  const level = new Map<string, number>();
  for (let i = 0; i < sorted.length;) {
    let end = i + 1;
    while (end < sorted.length && sorted[end].x === sorted[i].x) end++;
    run = Math.max(run, ...sorted.slice(i, end).map((p) => p.r.score));
    for (; i < end; i++) level.set(sorted[i].r.variant.id, run);
  }
  const gap = (p: ScatterPoint) => (level.get(p.r.variant.id)! - p.r.score) / range;
  const front = new Set(frontierOf(pts, better).map((p) => p.r.variant.id));
  const order = [...pts].sort(
    (a, b) =>
      Number(front.has(b.r.variant.id)) - Number(front.has(a.r.variant.id)) ||
      gap(a) - gap(b) ||
      b.r.score - a.r.score ||
      a.r.variant.id.localeCompare(b.r.variant.id),
  );
  const seen = new Set<string>();
  const firsts = order
    .filter((p) => !seen.has(p.r.model.id) && !!seen.add(p.r.model.id))
    .sort((a, b) => gap(a) - gap(b) || b.r.score - a.r.score || a.r.variant.id.localeCompare(b.r.variant.id));
  if (nameFraction != null) {
    const auto = firsts.filter((p) => !pinned?.has(p.r.model.id));
    return new Set(
      auto.slice(0, Math.round(auto.length * Math.max(0, Math.min(1, nameFraction)))).map((p) => p.r.variant.id),
    );
  }
  const sparse = new Set(pts.filter((p) => front.has(p.r.variant.id)).map((p) => p.r.model.id)).size;
  const d = Math.max(0, Math.min(1, density));
  const budget = Math.round(sparse + d * d * (pts.length - sparse));
  return new Set(firsts.slice(0, budget).map((p) => p.r.variant.id));
}

/** The log axis places free points at a positive x that isn't a price. */
export function guideXLabel(point: ScatterPoint, formatX: (x: number) => string): string {
  return point.free ? "free" : formatX(point.x);
}

/** The marks that get axis guide lines (when the chart's guides setting is on). */
export function guidePoints(pts: ScatterPoint[], highlight?: Highlight): ScatterPoint[] {
  return highlight?.guides && highlight.items.length ? featuredPoints(pts, highlight.items).slice(0, 8) : [];
}

export { frontierOf };

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/**
 * The ECharts option behind ScoreScatter — shared verbatim by the browser chart and the
 * server-side share-card rasterizer. `hasTitle` mirrors the page's title row (gallery
 * panels are untitled and float their controls over the plot's empty top margin).
 */
/** The "most attractive quadrant": from the better axis edge to the median metric, and from the median score up. */
function quadrantArea(pts: ScatterPoint[], better: "lower" | "higher", scale: "linear" | "log" | "time") {
  const median = (v: number[]) => {
    const s = [...v].sort((a, b) => a - b),
      m = s.length >> 1;
    return s.length % 2 ? s[m] : scale === "log" ? Math.sqrt(s[m - 1] * s[m]) : (s[m - 1] + s[m]) / 2;
  };
  // "min"/"max" mean the data extent, but the axis pads beyond it; overshoot so the area is clipped at the grid edges.
  const edge = scale === "log" ? [1e-12, 1e12] : [-1e12, 1e12];
  const mx = median(pts.map((p) => p.x)),
    my = median(pts.map((p) => p.r.score));
  return [
    { xAxis: better === "lower" ? edge[0] : mx, yAxis: my },
    { xAxis: better === "lower" ? mx : edge[1], yAxis: 1e9 },
  ] as [{ xAxis: number | string; yAxis: number | string }, { xAxis: number | string; yAxis: number | string }];
}

const COMPACT = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
/** A phone's x axis has no room for a bare count with six or more digits ("100,000,000" ran into "1,000,000,000"): it reads 100M. */
const tickText = (text: string, v: number, narrow?: boolean) =>
  narrow && /^[\d,]{6,}$/.test(text) ? COMPACT.format(v) : text;

export function scatterOption({
  pts,
  labs,
  better,
  xName,
  xShort,
  xUnit = "",
  scale = "linear",
  formatX,
  formatValue,
  view,
  pal,
  narrow,
  tight,
  hasTitle = false,
  tooltipExtra,
  width,
  height,
  dots,
  highlight,
  fallen,
  onLabel,
  originalLabels,
  axis = INDEX_SCORE_AXIS,
  zoom,
  nameLimit,
  nameStats,
  nameGrid,
  measure,
}: {
  /** A name's width where there is no canvas to measure it (link cards), so they place names as the page does. */
  measure?: (text: string, px: number) => number;
  /** How many names the page shows, from the slider (`view.density`) and how many fit; undefined shows all that fit. */
  nameLimit?: number;
  /** The label layout writes here how many names had room. */
  nameStats?: { fit: number };
  /** The plot's rectangle, read when names are laid out, so a name moved away from its dot keeps out of the lab color key. */
  nameGrid?: () => { x: number; y: number; width: number; height: number } | undefined;
  /** The vertical axis: index score unless a benchmark page plots its own published value. */
  axis?: ScoreAxis;
  pts: ScatterPoint[];
  labs: Lab[];
  better: "lower" | "higher";
  xName: string;
  xShort?: string;
  xUnit?: string;
  scale?: "linear" | "log" | "time";
  formatX: (x: number) => string;
  formatValue?: (x: number) => string;
  view: ScatterView;
  pal: ChartPalette;
  narrow: boolean;
  tight?: boolean;
  hasTitle?: boolean;
  tooltipExtra?: (p: ScatterPoint) => string;
  /** Canvas width at layout time, so point labels near the right edge flip inward instead of clipping. */
  width?: () => number | undefined;
  height?: () => number | undefined;
  /** Pixel positions of every mark, once the chart can say (labels steer around them). */
  dots?: () => { x: number; y: number }[] | undefined;
  /** Hears where each mark's label landed (by variant id; null when hidden), for leader lines from label to dot. */
  onLabel?: (id: string, at: { x: number; y: number; align: "left" | "right" } | null) => void;
  originalLabels?: ReadonlyMap<string, { x: number; y: number; align: "left" | "right" }>;
  highlight?: Highlight;
  /** Marks the gravity easter egg has dropped: kept in the data so the axes hold still, drawn by GravityLayer instead. */
  fallen?: Set<string>;
  /** Drag-to-zoom: the axes draw exactly `range`, and `pts` are only the marks inside it. The frontier and effort lines
   * still come from every mark (`context`), clipped at the plot's edge, so the frontier is the chart's, not the window's. */
  zoom?: { range: ZoomBox; context: ScatterPoint[] };
}): EChartsOption {
  const frontier = frontierOf(zoom?.context ?? pts, better);
  const t = textSize(pal),
    m = markSize(pal) * (markScale(view.dotScale) ?? 1),
    lw = markScale(view.lineScale) ?? 1,
    fontScale = labelScale(view.labelScale) * t;
  const color = new Map(labs.map((l) => [l.id, markColor(l.color, pal, l.id)]));
  const onFrontier = new Set(frontier.map((p) => p.r.variant.id));
  // An enlarged picture holds as few names as a narrow chart, whatever its shape.
  const hl = highlightedModels(highlight?.items ?? []),
    on = hl.size > 0;
  // The page names models best score first, as many as fit, then as many as the slider keeps. The screenshot editor
  // (`nameFraction`) offers its slider's share of the models, in the same order when it was opened from such a page
  // (`bestFirst`; older editor links keep their picks). Without the label layout (share cards, server renders, a time
  // axis) the slider's share of the models stands in for its share of the names that fit.
  const page = view.nameFraction == null,
    share = nameShare(view.density),
    pareto = scale !== "time";
  const order = page || view.bestFirst ? nameOrder(pts, hl) : [];
  const labeled =
    !page && !view.bestFirst
      ? pickLabels(pts, better, narrow || view.text ? view.density ** 2 : view.density, view.nameFraction, hl)
      : new Set(
          (page
            ? (dots && pareto) || share >= 1
              ? order
              : order.slice(0, Math.ceil(share * order.length))
            : order.slice(0, Math.round(order.length * Math.max(0, Math.min(1, view.nameFraction!))))
          ).map((p) => p.r.variant.id),
        );
  const byModel = new Map<string, ScatterPoint[]>();
  for (const p of pts) (byModel.get(p.r.model.id) ?? byModel.set(p.r.model.id, []).get(p.r.model.id)!).push(p);
  // The label budget selects models. Give each eligible effort a candidate so
  // ECharts attaches hover, click and screenshot editing to the winning dot.
  const candidates = new Set<string>();
  if (pareto && dots)
    for (const group of byModel.values()) {
      if (hl.has(group[0].r.model.id)) continue;
      // Opened from the page, the editor starts with exactly the page's names.
      const chosen =
        group.find((p) => labeled.has(p.r.variant.id)) ??
        (originalLabels && group.find((p) => originalLabels.has(p.r.variant.id)));
      if (!chosen) continue;
      const saved = group.find((p) => originalLabels?.has(p.r.variant.id) || view.names?.[p.r.variant.id]);
      if (saved || originalLabels) {
        labeled.delete(chosen.r.variant.id);
        if (saved) labeled.add(saved.r.variant.id);
        continue;
      }
      for (const p of group)
        if (!fallen?.has(p.r.variant.id) && modelLabel(p.r) === modelLabel(chosen.r)) candidates.add(p.r.variant.id);
    }
  // Zoomed, a model's effort line keeps its efforts outside the window, so it runs off the edge instead of stopping short.
  if (zoom)
    for (const p of zoom.context) {
      const v = byModel.get(p.r.model.id);
      if (v && !v.includes(p)) v.push(p);
    }
  const links =
    view.links && !fallen?.size
      ? [...byModel.values()].filter((v) => v.length > 1).map((v) => [...v].sort((a, b) => a.x - b.x))
      : [];
  const ys = pts.map((p) => p.r.score);
  const [yMin, yMax] = zoom ? zoom.range.y : scoreRange(ys, axis.fit);
  // ECharts resolves equal-sized overlapping labels in data order. Give the chosen labels their
  // selection priority so a repeat effort cannot hide a model's only label.
  const priority = new Map([...labeled].map((id, i) => [id, i]));
  const ordered = [...pts].sort(
    (a, b) => (priority.get(a.r.variant.id) ?? Infinity) - (priority.get(b.r.variant.id) ?? Infinity),
  );
  const featured = new Set(featuredPoints(pts, highlight?.items ?? []).map((p) => p.r.variant.id));
  const baseFont = (narrow ? 10.5 : 11.5) * fontScale;
  const byHand = <M extends { label: object; emphasis?: object }>(p: ScatterPoint, mark: M) => {
    const o = view.names?.[p.r.variant.id];
    if (!o) return mark;
    if (o.hidden) return { ...mark, label: { show: false }, emphasis: { label: { show: false } } };
    const placed = o.dx != null,
      label = mark.label as { show?: boolean; formatter?: string; fontSize?: number };
    return {
      ...mark,
      label: {
        ...label,
        ...(placed || o.show ? { show: true, formatter: label.formatter ?? modelLabel(p.r) } : {}),
        ...(o.size && o.size !== 1 ? { fontSize: (label.fontSize ?? baseFont) * o.size } : {}),
      },
    };
  };
  const markOf = (p: ScatterPoint) => {
    const id = p.r.variant.id,
      c = color.get(p.r.model.labId),
      front = view.frontier && onFrontier.has(id);
    if (fallen?.has(id)) return { itemStyle: { opacity: 0 }, symbolSize: 0, label: { show: false }, silent: true };
    // An estimated score draws as a ring: placed, not measured.
    const est = isEstimated(p.r);
    const nameColor = pareto ? paretoNameColor(c, pal) : pal.ink;
    if (!on) {
      const show = labeled.has(id);
      return {
        itemStyle: {
          color: est ? pal.bg : c && markFill(c, pal, "dot"),
          borderColor: est ? c : front ? pal.ink : pal.bg,
          borderWidth: est ? 1.6 : 1.5,
          opacity: show || front ? 1 : 0.8,
        },
        symbolSize: (front ? 11 : 9) * m,
        label: { show: show || candidates.has(id), formatter: modelLabel(p.r), color: nameColor },
      };
    }
    if (!hl.has(p.r.model.id))
      return {
        itemStyle: {
          color: est ? pal.bg : dimColor(c, pal),
          borderColor: est ? dimColor(c, pal) : pal.bg,
          borderWidth: est ? 1.2 : 1,
          opacity: pal.dark ? 0.55 : 0.6,
        },
        symbolSize: 7 * m,
        label: {
          show: view.nameFraction != null && (labeled.has(id) || candidates.has(id)),
          formatter: modelLabel(p.r),
          color: nameColor,
        },
        emphasis: { label: { show: true } },
      };
    const isBest = featured.has(p.r.variant.id);
    const label = isBest
      ? { show: true, fontWeight: 600, color: pal.ink }
      : {
          show: highlight?.tags !== false && p.r.variant.effort !== "default",
          formatter: p.r.variant.effort.toUpperCase(),
          fontSize: 9 * fontScale,
          color: pal.grey,
          backgroundColor: "transparent",
          textBorderColor: pal.bg,
          textBorderWidth: 3,
          distance: 5,
        };
    return {
      itemStyle: {
        color: est ? pal.bg : c && markFill(c, pal, "dot"),
        borderColor: est ? c : pal.ink,
        borderWidth: est ? 2.2 : isBest ? 1.8 : 1.2,
        opacity: 1,
      },
      symbolSize: (isBest ? 12 : 9) * m,
      label,
      z: 10,
      ...(!isBest && highlight?.tags === false && p.r.variant.effort !== "default"
        ? { emphasis: { label: { show: true } } }
        : {}),
    };
  };
  // Chosen marks draw last so they sit on top and win label overlap.
  const drawOrder = on
    ? [...ordered].sort((a, b) => Number(hl.has(a.r.model.id)) - Number(hl.has(b.r.model.id)))
    : ordered;
  // Labels steer around the frontier line where a clear slot exists: points along it count as marks.
  // Zoomed, `dots` also places the marks outside the window (after the drawn ones), so the frontier's segments that cross the edge are steered around too.
  const placedOrder = zoom ? [...pts, ...zoom.context.filter((p) => !pts.includes(p))] : pts;
  const line =
    dots && view.frontier && frontier.length > 1
      ? () => {
          const all = dots();
          if (!all) return all;
          const at = new Map(placedOrder.map((p, i) => [p.r.variant.id, all[i]])),
            path = frontier.map((p) => at.get(p.r.variant.id));
          return [
            ...all,
            ...path.slice(1).flatMap((b, i) => {
              const a = path[i];
              if (!a || !b) return [];
              // At deep zoom, offscreen endpoints can be millions of pixels apart.
              const n = Math.min(1024, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 6));
              return Array.from({ length: n }, (_, k) => ({
                x: a.x + ((b.x - a.x) * k) / n,
                y: a.y + ((b.y - a.y) * k) / n,
              }));
            }),
          ];
        }
      : dots;
  const marks = drawOrder.map((p) => ({
    name: chartLabel(p.r),
    value: [p.x, p.r.score],
    id: p.r.variant.id,
    getPoint: () => p,
    ...byHand(p, markOf(p)),
  }));
  const fontOf = (i: number) => (marks[i].label as { fontSize?: number }).fontSize ?? baseFont;
  const pinAt = (i: number) => {
    const o = view.names?.[marks[i]?.id];
    return o && !o.hidden && o.dx != null ? { dx: o.dx, dy: o.dy ?? 0 } : undefined;
  };
  // The room the hand-placed names take, so the automatic ones keep out of it.
  const pins = view.names
    ? {
        at: pinAt,
        reserved: () => {
          const all = dots?.();
          if (!all) return [];
          const at = new Map(placedOrder.map((p, i) => [p.r.variant.id, all[i]]));
          return marks.flatMap((m, i) => {
            const o = pinAt(i),
              d = at.get(m.id);
            if (!o || !d) return [];
            const w = ((m.label as { formatter?: string }).formatter ?? m.name).length * fontOf(i) * 0.6 + 8,
              h = fontOf(i) + 8;
            return [{ x: d.x + o.dx - w / 2, y: d.y + o.dy - h / 2, width: w, height: h }];
          });
        },
      }
    : undefined;
  const visible = marks.map((p) => !!(p.label as { show?: boolean }).show);
  const dotIndex = new Map(pts.map((p, i) => [p, i]));
  const leaders = page || view.bestFirst ? labLeaders(pts, hl) : undefined;
  const anchors =
    pareto && dots && !originalLabels
      ? drawOrder.map((p, i) => ({
          dot: dotIndex.get(p)!,
          score: p.r.score,
          rank: effortRank(p.r.variant.effort),
          radius: marks[i].symbolSize / 2,
          group: candidates.has(p.r.variant.id) ? p.r.model.id : undefined,
          reach: leaders?.has(p.r.model.id),
          text: modelLabel(p.r),
        }))
      : undefined;
  const tint = pareto && !pal.style?.frontierColor;
  const series: EChartsOption["series"] = [
    ...links.map((v) => {
      const mine = hl.has(v[0].r.model.id),
        c = color.get(v[0].r.model.labId);
      return {
        type: "line" as const,
        id: `link-${v[0].r.model.id}`,
        data: v.map((p) => ({ id: p.r.variant.id, value: [p.x, p.r.score] })),
        showSymbol: false,
        lineStyle: {
          color: on && !mine ? dimColor(c, pal) : c,
          width: (mine ? 2 : 1) * lw,
          opacity: mine ? 1 : on ? 0.25 : pal.dark ? 0.45 : 0.35,
        },
        silent: true,
        animationDuration: 500,
        z: mine ? 4 : 1,
      };
    }),
    ...(view.frontier && frontier.length > 1
      ? [
          {
            type: "line" as const,
            id: "frontier",
            data: frontier.map((p) => ({ id: p.r.variant.id, value: [p.x, p.r.score] })),
            showSymbol: false,
            lineStyle: {
              color: tint ? pal.ink2 : (pal.style?.frontierColor ?? pal.ink),
              width: (pal.style?.frontier === "dotted" ? 1.6 : 1.4) * lw,
              type: (pal.style?.frontier === "dotted" ? [2, 3] : "solid") as number[] | "solid",
              opacity: on ? 0.3 : tint ? 0.72 : 1,
            },
            silent: true,
            animationDuration: 500,
            z: 2,
          },
        ]
      : []),
    {
      // Keep marks and their label backgrounds above highlighted effort links (z: 4).
      type: "scatter",
      id: "marks",
      z: 5,
      data: marks,
      label: { ...markLabel(pal), fontSize: (narrow ? 10.5 : 11.5) * fontScale },
      labelLayout: scatterLabelLayout(
        width ?? (() => undefined),
        height ?? (() => undefined),
        visible,
        line,
        marks.map((_, i) => fontOf(i)),
        onLabel && ((i, at) => onLabel(marks[i].id, at)),
        pins,
        originalLabels && ((i) => originalLabels.get(marks[i].id)),
        anchors && {
          anchors,
          font: pal.fonts?.sans ?? SANS_STATIC,
          measure,
          ...(page
            ? {
                limit: share < 1 ? nameLimit : undefined,
                stats: nameStats,
                key: nameGrid && { rows: Math.min(8, new Set(pts.map((p) => p.r.model.labId)).size), grid: nameGrid },
              }
            : {}),
        },
        (narrow ? 38 : 48) * t,
      ),
      emphasis: { scale: 1.4, label: { show: true, fontWeight: 600, formatter: "{b}" } },
      clip: true,
      universalTransition: { enabled: false },
      // AA-style themes shade the better corner: better-than-median metric and above-median score.
      ...(pal.style?.quadrant && scale !== "time" && pts.length >= 4
        ? {
            markArea: {
              silent: true,
              z: -1,
              itemStyle: { color: pal.style.quadrant },
              label: { show: false },
              data: [quadrantArea(pts, better, scale)],
            },
          }
        : {}),
      animationDurationUpdate: 350,
      animationEasingUpdate: "cubicOut",
    },
  ];
  const name = narrow && xShort ? xShort : xName;
  // Free models sit on one x left of every paid point (MetricPoint.free); a dashed line names it.
  // A two-point line: ECharts drops a lone { xAxis } mark line on a log axis.
  const free = pts.find((p) => p.free);
  if (free)
    (series[series.length - 1] as { markLine?: unknown }).markLine = {
      silent: true,
      symbol: "none",
      z: 0,
      animation: false,
      lineStyle: { color: pal.grey, type: "dashed", width: 1, opacity: 0.7 },
      label: {
        show: true,
        position: "insideEndBottom",
        rotate: 0,
        align: "left",
        padding: [0, 0, 0, 6],
        formatter: "free",
        color: pal.grey,
        fontSize: 10.5 * t,
      },
      data: [
        [
          { xAxis: free.x, yAxis: yMin },
          { xAxis: free.x, yAxis: yMax },
        ],
      ],
    };
  return {
    animation: !view.still,
    grid: {
      ...(narrow
        ? { left: 38 * t, right: 12, top: hasTitle ? 24 : 48, bottom: 40 * t }
        : {
            left: 48 * t,
            right: view.text ? 20 : (tight ? 24 : 130) * t,
            top: hasTitle ? 24 * t : 48,
            bottom: 44 * t,
          }),
      ...CONTAIN_AXIS_LABELS,
    },
    xAxis: {
      type: scale === "linear" ? "value" : scale,
      name,
      nameLocation: "end",
      nameGap: 8,
      scale: scale === "linear",
      nameTextStyle: {
        color: pal.grey,
        fontSize: 11 * t,
        align: "right",
        verticalAlign: "top",
        padding: [26 * t, 0, 0, 0],
      },
      // Log/time axes otherwise print odd extent values ($0.007, 12.78s) that collide with round ticks.
      axisLabel:
        scale === "time"
          ? { hideOverlap: true, showMinLabel: false, showMaxLabel: false }
          : {
              formatter: (v: number) => tickText(formatX(v), v, narrow),
              hideOverlap: true,
              showMinLabel: zoom ? scale === "log" : scale !== "log",
              showMaxLabel: zoom ? scale === "log" : scale !== "log",
              ...(zoom && scale === "log" ? { customValues: logTicks(zoom.range.x[0], zoom.range.x[1]) } : {}),
            },
      // Zoomed, the axis draws exactly the window; a log axis also gets its own ticks, since ECharts ticks one only at powers of ten.
      // The axis stays on the plot's bottom edge (a window holding score 0 would otherwise lift it to 0), and its name stays put below the labels.
      ...(zoom
        ? {
            nameMoveOverlap: false,
            axisLine: { onZero: false },
            min: zoom.range.x[0],
            max: zoom.range.x[1],
            ...(scale === "log" ? { axisTick: { customValues: logTicks(zoom.range.x[0], zoom.range.x[1]) } } : {}),
          }
        : scale === "log"
          ? { min: (e: { min: number }) => e.min / 1.5, max: (e: { max: number }) => e.max * 1.8 }
          : {}),
    } as EChartsOption["xAxis"],
    // A zoomed window's edges are not round numbers, so their labels are left off and the round ticks inside carry the scale.
    yAxis: {
      type: "value",
      name: axis.name,
      ...(axis.fit || zoom
        ? {
            axisLabel: {
              ...(axis.fit ? { formatter: (v: number) => (axis.tick ?? axis.format)(v) } : {}),
              ...(zoom ? { showMinLabel: false, showMaxLabel: false } : {}),
            },
          }
        : {}),
      nameTextStyle: { color: pal.grey, fontSize: 11 * t, align: "left", padding: [0, 0, 0, (narrow ? -22 : -30) * t] },
      min: yMin,
      max: yMax,
    },
    // The point's details are a card in the chart's corner (ScoreScatter), so nothing floats beside the mark and covers its neighbours.
    tooltip: { show: false },
    series,
  };
}
