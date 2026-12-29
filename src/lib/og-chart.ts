import { rasterize } from "@/lib/rasterize";
export { rasterize } from "@/lib/rasterize";
import type { EChartsOption } from "echarts";
import type { Lab, Snapshot } from "../data/types";
import { timeSourceOf } from "../data/task-metrics";
import type { RankedVariant, IndexConfig } from "../engine";
import { chartVariantMode, filterEfforts } from "../engine";
import {
  echarts,
  themeFor,
  paletteFor,
  markColor,
  DARK_PALETTE,
  SANS_STATIC,
  MONO_STATIC,
  type ChartPalette,
} from "../components/chart/theme";
import {
  featuredPoints,
  leaderLine,
  scatterOption,
  DEFAULT_VIEW,
  frontierOf,
  guidePoints,
  guideXLabel,
  type Highlight,
  type ScatterPoint,
  type ScatterView,
} from "../components/chart/scatter-option";
import { interWidth, measureText } from "./inter-widths";
import {
  EDITOR_MAX,
  EDITOR_MIN,
  clampSize,
  decodeEditor,
  plotZoom,
  readViewParam,
  type EditorView,
} from "./export-editor";
import { barsOption, defaultBarModels, filterBarModels, selectBars } from "../components/chart/bars-option";
import { FRAME_H, FRAME_W, frameSvg, scaleSvg, previewCanvas, type ImagePlace } from "../components/chart/export-frame";
import { answerHeight, answerOption } from "../components/chart/answer-option";
import type { AnswerChart } from "./answer-chart";
import { effectiveBasis } from "../data/subscription";
import { inBox, padBox } from "../components/chart/chart-zoom";
import { splitSvg } from "../components/chart/split-svg";
import type { LinkedFormula } from "./formula";
import { withSpeedTiers } from "../data/speed-tiers";
import {
  modelLabel,
  formulaChart,
  formulaInputs,
  type FormulaInputs,
  chartKind,
  chartTitle,
  costChart,
  costChartFor,
  pickPoints,
  type MetricChart,
} from "./metrics";
import { presetOf, themeById, type PagePreset } from "./page-presets";
import { EMPTY_HIDDEN, visiblePoints, type ChartHidden } from "../components/chart/chart-visibility";

import { labelScale as normalizeLabelScale } from "../components/chart/label-size";
import { indexScoreAxis, type ScoreAxis } from "../components/chart/score-scale";
import { focusPoints } from "./chart-focus";

echarts.setPlatformAPI({ measureText });

export interface ChartSpec {
  labelScale?: number;
  title: string;
  chart: MetricChart;
  pts: ScatterPoint[];
  /** Vertical bars have separate model defaults from the scatter chart. */
  barPts?: ScatterPoint[];
  hasTitle: boolean;
  custom?: boolean;
  /** Highlighted model ids or exact variant ids from the shared index URL. */
  highlight?: string[];
  /** What the score axis shows: a benchmark page plots the published value (dollars, Elo), not Priors' 0 to 100 score. */
  axis?: ScoreAxis;
}

/**
 * Resolve a `c` chart param to the scatter spec the matching page chart would draw. Points come
 * from the full ranked set via pickPoints: `cm` overrides the index's pareto effort mode, and
 * best mode keeps each model's best *measured* effort rather than dropping the model.
 */
export function scatterSpec(
  snapshot: Snapshot,
  ranked: RankedVariant[],
  index: IndexConfig,
  c: string | undefined,
  cm?: string,
  cs?: string,
  hidden: ChartHidden = EMPTY_HIDDEN,
  labelScale?: number,
  allModels = false,
  estimated: RankedVariant[] = [],
  formula?: LinkedFormula,
): ChartSpec | null {
  // The page draws its cost, time and speed charts from the efforts the index shows; the card must start from the same set.
  // A scoring method other than the average names the score axis, and ECI-style fits it to the data (no 0 to 100 frame).
  const custom = formula && {
    ...formula,
    inputs: formulaInputs(
      snapshot,
      c === "cost" ? ranked : filterEfforts(ranked, index.efforts),
      timeSourceOf(snapshot, index.timeSource, ranked),
    ),
  };
  const from = (chart: MetricChart, title: string, hasTitle: boolean, rows = ranked) =>
    metricSpec(chart, rows, index, title, hasTitle, {
      cm,
      cs,
      hidden,
      labelScale,
      allModels,
      custom,
      axis: indexScoreAxis(index),
    });
  if (c === "cost")
    return from(
      costChartFor(effectiveBasis(index.costBasis)),
      effectiveBasis(index.costBasis) === "subscription"
        ? "Score vs subscription cost per task"
        : "Score vs cost per task",
      true,
      withSpeedTiers(ranked, snapshot, index.speedTiers, index.subscriptionPlans, { chart: "cost" }),
    );
  const ck = chartKind(
    snapshot,
    ranked,
    c,
    timeSourceOf(snapshot, index.timeSource, ranked),
    filterEfforts(estimated, index.efforts),
  );
  if (ck?.kind !== "metric") return null;
  // The same two charts the page gives speed tiers: output speed, and Artificial Analysis' time per task.
  const tiered =
    c === "output-speed" || (c === "time-per-task" && timeSourceOf(snapshot, index.timeSource, ranked) === "aa");
  return from(
    ck.chart,
    chartTitle(c) ?? ck.chart.xName,
    false,
    tiered ? withSpeedTiers(ranked, snapshot, index.speedTiers, index.subscriptionPlans, { chart: "speed" }) : ranked,
  );
}

/** One metric chart (score against `chart`'s measure) as the page draws it from these ranked rows and the link's settings. */
export function metricSpec(
  chart: MetricChart,
  ranked: RankedVariant[],
  index: IndexConfig,
  title: string,
  hasTitle: boolean,
  o: {
    cm?: string;
    cs?: string;
    hidden?: ChartHidden;
    labelScale?: number;
    axis?: ScoreAxis;
    allModels?: boolean;
    custom?: LinkedFormula & { inputs: FormulaInputs };
  } = {},
): ChartSpec {
  // The page draws its cost, time and speed charts from the efforts the index shows; the card must start from the same set.
  ranked = filterEfforts(ranked, index.efforts);
  // The formula may drop rows or reverse which end is best. Apply it before picking efforts and the frontier.
  const custom = o.custom && formulaChart(chart, o.custom.formula, o.custom.formulaBetter, o.custom.inputs, ranked);
  const valid = !!custom && !("error" in custom);
  if (valid) {
    chart = { ...custom, defaultKind: chart.defaultKind };
    title = `${o.axis?.name ?? "Score"} vs ${custom.xName}`;
  }
  const mode = o.cm === "best" || o.cm === "all" ? o.cm : chartVariantMode(index, "pareto"),
    hidden = o.hidden ?? EMPTY_HIDDEN;
  const metricPoints = chart.points(ranked),
    defaults = defaultBarModels(metricPoints, chart.better, ranked);
  // Match the default selection in ScoreScatter (chart-focus.ts).
  const trimmed =
    chart.scale !== "time" && !o.allModels && index.excludeModels === undefined && index.onlyModels === undefined;
  const picked = pickPoints(chart, ranked, mode),
    shown = trimmed ? focusPoints(picked, chart.better, index.highlight ?? []) : picked;
  return {
    title,
    hasTitle,
    custom: valid,
    labelScale: normalizeLabelScale(o.labelScale),
    axis: o.axis,
    chart:
      chart.scale === "log" && o.cs === "linear"
        ? { ...chart, scale: "linear", xName: chart.xName.replace(/, log| \(log\)/g, "") }
        : chart.logOk && o.cs === "log"
          ? { ...chart, scale: "log" }
          : chart,
    pts: visiblePoints(shown, hidden),
    barPts: visiblePoints(filterBarModels(pickPoints(chart, ranked, mode), defaults), hidden),
    highlight: index.highlight?.length ? [...index.highlight] : undefined,
  };
}

/** Chart palette for a share card: the profile's scheme, else the site default. */
/** The page theme a card is drawn in. A requested scheme picks a paired theme's light or dark version; with none, the theme keeps its own mode. */
export function cardPreset(
  theme?: { preset?: string; surface?: "bone" | "white" },
  scheme?: "light" | "dark",
): PagePreset {
  const preset = presetOf(theme);
  if (!scheme || !preset.pair || preset.dark === (scheme === "dark")) return preset;
  return themeById(preset.pair) ?? preset;
}

/** Lookalike themes (Analysis, Slop, the theme library) restyle whole cards. A requested scheme picks that theme's light or dark version. */
export function cardTheme(
  theme?: { preset?: string; surface?: "bone" | "white" },
  scheme?: "light" | "dark",
): PagePreset | null {
  const preset = cardPreset(theme, scheme);
  return preset.family === "aa" || preset.family === "slop" || preset.library ? preset : null;
}

/** Card options for a saved page theme, so a profile's link previews look like its page (dark pages get dark cards). */
export function profileCardLook(theme?: { preset?: string; surface?: "bone" | "white"; accent?: string }) {
  const preset = presetOf(theme);
  return {
    theme: theme ? { preset: theme.preset, surface: theme.surface } : undefined,
    accent: theme?.accent,
    surface: preset.dark ? undefined : preset.bg,
  };
}

export function cardPalette(
  theme?: { preset?: string; surface?: "bone" | "white" },
  scheme?: "light" | "dark",
): ChartPalette {
  const themed = cardTheme(theme, scheme);
  if (themed) return paletteFor(themed);
  // A dark card renders a Bone (default) scheme with the site's dark palette; explicit presets keep their own.
  const preset = presetOf(theme);
  return scheme === "dark" && preset.id === "bone" ? DARK_PALETTE : paletteFor(preset);
}

// 1200×630 card: frameSvg wraps the chart with pad 32, a 22px title band, and a 34px footer.
const CHART_W = 1200 - 64,
  CHART_H = 630 - 88;
/** A plain chart link's plot: framed, it fills the 1200×630 canvas above the band X prints its title over (previewCanvas). */
const LINK_W = CHART_W,
  LINK_H = Math.floor(630 * 0.88) - 88;

/** Add the same axis guides and value badges used by ScoreScatter before server-side SVG rendering. */
function addHighlightGuides(
  chart: ReturnType<typeof echarts.init>,
  pts: ScatterPoint[],
  highlight: Highlight | undefined,
  labs: Lab[],
  pal: ChartPalette,
  formatX: (x: number) => string,
  formatY: (y: number) => string = (y) => y.toFixed(1),
) {
  const guides = guidePoints(pts, highlight);
  if (!guides.length) return;

  const grid = (
    chart as unknown as {
      getModel: () => {
        getComponent: (
          type: string,
          index: number,
        ) =>
          { coordinateSystem?: { getRect: () => { x: number; y: number; width: number; height: number } } } | undefined;
      };
    }
  )
    .getModel()
    .getComponent("grid", 0)
    ?.coordinateSystem?.getRect();
  if (!grid) return;

  const colorOf = new Map(labs.map((lab) => [lab.id, markColor(lab.color, pal, lab.id)]));
  const bottom = grid.y + grid.height;
  const placed = guides
    .map((p) => ({
      p,
      px: chart.convertToPixel({ seriesId: "marks" }, [p.x, p.r.score]) as unknown as number[] | undefined,
    }))
    .filter(
      (g): g is { p: ScatterPoint; px: number[] } => !!g.px && Number.isFinite(g.px[0]) && Number.isFinite(g.px[1]),
    );
  if (!placed.length) return;

  const width = chart.getWidth();
  // The server renderer sizes badge boxes wider than the browser does (about 10px a character), so the spread allows for that.
  const xs = placed.map(({ p, px }) => {
    const text = guideXLabel(p, formatX);
    return { text, at: px[0], size: text.length * 10 + 8 };
  });
  const ys = placed.map(({ p, px }) => ({ text: formatY(p.r.score), at: px[1], size: 18 }));
  const spread = (items: { at: number; size: number }[], lo: number, hi: number) => {
    const order = items.map((_, i) => i).sort((i, j) => items[i].at - items[j].at),
      pos = items.map((item) => item.at);
    for (let k = 0; k < order.length; k++) {
      const i = order[k],
        prev = order[k - 1];
      pos[i] = Math.max(
        pos[i],
        lo + items[i].size / 2,
        prev == null ? -Infinity : pos[prev] + (items[prev].size + items[i].size) / 2 + 3,
      );
    }
    for (let k = order.length - 1; k >= 0; k--) {
      const i = order[k],
        next = order[k + 1];
      pos[i] = Math.min(
        pos[i],
        hi - items[i].size / 2,
        next == null ? Infinity : pos[next] - (items[next].size + items[i].size) / 2 - 3,
      );
    }
    return pos;
  };
  const xAt = spread(xs, 2, width - 2),
    yAt = spread(ys, grid.y - 6, bottom + 6);
  const badge = {
    fontSize: 10.5,
    fontFamily: "JetBrains Mono, Menlo, monospace",
    fill: pal.dark ? "#141413" : "#FFFFFF",
    padding: [2, 4],
    borderRadius: 2,
  };
  const children = placed.flatMap(({ p, px }, i) => {
    const color = colorOf.get(p.r.model.labId) ?? pal.ink,
      dash = { stroke: color, lineDash: [4, 3], lineWidth: 1.2, opacity: 0.9 };
    return [
      { type: "line", shape: { x1: px[0], y1: px[1], x2: px[0], y2: bottom }, style: dash, z: 3 },
      { type: "line", shape: { x1: grid.x, y1: px[1], x2: px[0], y2: px[1] }, style: dash, z: 3 },
      {
        type: "text",
        x: xAt[i],
        y: bottom + 5,
        style: { ...badge, text: xs[i].text, backgroundColor: color, align: "center", verticalAlign: "top" },
        z: 20,
      },
      {
        type: "text",
        x: grid.x - 5,
        y: yAt[i],
        style: { ...badge, text: ys[i].text, backgroundColor: color, align: "right", verticalAlign: "middle" },
        z: 20,
      },
    ];
  });
  chart.setOption({ graphic: [{ id: "guides", type: "group", silent: true, z: 3, children }] } as EChartsOption, {
    replaceMerge: ["graphic"],
  });
}

/**
 * Rasterize a chart exactly as the site's PNG export draws it: the shared ECharts option rendered
 * SSR→SVG, wrapped in the export frame (serif title top-left; footer moved right because X's title
 * pill covers bottom-left), then resvg → 2400×1260 PNG with the vendored OFL fonts.
 * `cv=bars|scatter` overrides the chart's default view; time-scale charts stay scatter.
 */
export async function renderChartPng(
  spec: ChartSpec,
  labs: Lab[],
  pal: ChartPalette,
  cv?: string,
): Promise<Buffer | null> {
  if (!spec.pts.length) {
    const empty = `<svg xmlns="http://www.w3.org/2000/svg" width="${CHART_W}" height="${CHART_H}"><text x="${CHART_W / 2}" y="${CHART_H / 2}" text-anchor="middle" fill="${pal.grey}" font-family="Inter" font-size="14">No model in this view has this metric.</text></svg>`;
    return rasterize(
      frameSvg(empty, spec.title, undefined, { bg: pal.bg, ink: pal.ink, grey: pal.grey }, { footer: "right" }),
      pal.bg,
    );
  }
  const theme = themeFor(pal, { sans: SANS_STATIC, mono: MONO_STATIC });
  const chart = echarts.init(null, theme, { renderer: "svg", ssr: true, width: CHART_W, height: CHART_H });
  let svg: string;
  const kind = cv === "bars" || cv === "scatter" ? cv : (spec.chart.defaultKind ?? "scatter");
  const highlight = spec.highlight?.length ? spec.highlight : undefined;
  if (kind === "bars" && spec.chart.scale !== "time") {
    const barPts = spec.barPts ?? spec.pts;
    const modelCount = new Set(barPts.map((p) => p.r.model.id)).size;
    const bars = selectBars(barPts, spec.chart.better, Math.max(24, modelCount), highlight);
    if (!bars.length) return null;
    if (spec.custom && spec.chart.better === "higher") bars.reverse();
    const opt = barsOption({
      bars,
      labs,
      axis: spec.axis,
      xName: spec.chart.xName.replace(/, log| \(log\)/g, ""),
      formatValue:
        spec.chart.formatX === costChart.formatX ? costChart.formatX : (spec.chart.formatValue ?? spec.chart.formatX),
      pal,
      narrow: false,
      highlight,
      labelScale: spec.labelScale,
      zoomAxis: spec.chart.zoomAxis,
      width: CHART_W,
      height: CHART_H,
    });
    // Rotated category labels need deep bottom margin; keep them clear of X's bottom-left pill (~y550).
    chart.setOption({ ...opt, animation: false, grid: { ...(opt.grid as Record<string, number>), bottom: 132 } });
    svg = chart.renderToSVGString();
  } else {
    if (!spec.pts.length) return null;
    const emphasis: Highlight | undefined = highlight ? { items: highlight, guides: true } : undefined;
    const opt = scatterOption({
      ...spec.chart,
      axis: spec.axis,
      xUnit: spec.chart.xLabel,
      pts: spec.pts,
      hasTitle: spec.hasTitle,
      labs,
      view: {
        ...DEFAULT_VIEW,
        labelScale: spec.labelScale,
        frontier: spec.chart.defaultFrontier ?? DEFAULT_VIEW.frontier,
      },
      pal,
      narrow: false,
      width: () => CHART_W,
      height: () => CHART_H,
      dots: () => {
        try {
          return spec.pts.map((p) => {
            const [x, y] = chart.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [p.x, p.r.score]) as number[];
            return { x, y };
          });
        } catch {
          return undefined;
        }
      },
      highlight: emphasis,
    });
    // Lift the x-axis so tick labels and the axis name clear X's bottom-left title overlay (~y550).
    chart.setOption({ ...opt, animation: false, grid: { ...(opt.grid as Record<string, number>), bottom: 108 } });
    addHighlightGuides(chart, spec.pts, emphasis, labs, pal, spec.chart.formatX, spec.axis?.format);
    // Browser clipping safely omits labels with no free slot. resvg's clip intersection can panic
    // for a label entirely outside the canvas, so omit those labels from the server SVG as well.
    for (const root of chart.getZr().storage.getRoots())
      root.traverse((el) => {
        const label = el.getTextContent();
        if (label && (label.x < -CHART_W || label.y < -CHART_H)) label.ignore = true;
      });
    svg = chart.renderToSVGString();
  }
  chart.dispose();
  return rasterize(
    frameSvg(svg, spec.title, undefined, { bg: pal.bg, ink: pal.ink, grey: pal.grey }, { footer: "right" }),
    pal.bg,
  );
}

/** The size and look a chart link was copied with: the screenshot editor's (`xe`), else the plain link's plot size (`xs`). */
/** `trim`: crop the blank band on the right, as the toolbar PNG export does (the editor's export keeps its exact size). */
export interface LinkFrame {
  w: number;
  h: number;
  view?: EditorView;
  heading?: string;
  theme?: string;
  trim?: boolean;
  place?: ImagePlace;
}
/** A theme's chart fonts as the server can draw them: the bundled file for a font it has (DM Sans, Switzer), else Inter and JetBrains Mono. */
const BUNDLED = ["DM Sans", "Switzer", "Source Serif 4", "JetBrains Mono", "Inter"];
function staticFonts(pal: ChartPalette) {
  const pick = (stack: string | undefined, fallback: string) => {
    const hit = BUNDLED.find((f) => stack?.includes(f));
    return hit ? `'${hit}', ${fallback}` : fallback;
  };
  return { sans: pick(pal.fonts?.sans, SANS_STATIC), mono: pick(pal.fonts?.mono, MONO_STATIC) };
}

/** The preview image's size for a link: the export frame around its plot, on the card-shaped canvas (see previewCanvas), else the 1200×630 card. */
export const framedSize = (f?: LinkFrame) => {
  if (!f) return { width: 1200, height: 630 };
  const { width, height } = previewCanvas(f.w + FRAME_W, f.h + FRAME_H);
  return { width, height };
};
export function linkFrame(q: URLSearchParams): LinkFrame | undefined {
  if (!q.get("c")) return undefined;
  const xe = decodeEditor(q.get("xe"));
  if (xe)
    return {
      w: xe.w,
      h: xe.h,
      view: { ...xe.view, grid: readViewParam(q.get("xv"))?.grid },
      heading: xe.heading ?? xe.title,
      theme: xe.theme,
      place: xe.place,
    };
  // Only the screenshot editor chooses a shape. A plain link is the standard card, whatever screen it was copied on; `xs` is links copied before that.
  const m = q.get("xs")?.match(/^(\d{2,4})x(\d{2,4})$/);
  const view = readViewParam(q.get("xv"));
  if (!m && !view) return undefined;
  const { w, h } = m ? clampSize(Number(m[1]), Number(m[2])) : { w: LINK_W, h: LINK_H };
  return { w, h, trim: true, ...(view ? { view: { ...view, allModels: q.get("cf") === "all" || undefined } } : {}) };
}

/** A cost or time per task screenshot link split by lab (`xe`): the same panels the editor draws, at the copied shape. */
export async function renderSplitPng(
  spec: ChartSpec,
  labs: Lab[],
  pal: ChartPalette,
  frame: LinkFrame = { w: LINK_W, h: LINK_H },
): Promise<Buffer> {
  const over = frame.view ?? {},
    outW = Math.min(EDITOR_MAX, Math.max(EDITOR_MIN.w, frame.w + (frame.place?.pw ?? 0))),
    outH = Math.min(EDITOR_MAX, Math.max(EDITOR_MIN.h, frame.h + (frame.place?.ph ?? 0)));
  const zoom = over.text ? plotZoom(frame.w, frame.h, over.text) : (over.pageText ?? 1),
    view: ScatterView = {
      ...DEFAULT_VIEW,
      labelScale: spec.labelScale,
      frontier: spec.chart.defaultFrontier ?? DEFAULT_VIEW.frontier,
    };
  for (const [k, v] of Object.entries(over)) if (v !== undefined) (view as unknown as Record<string, unknown>)[k] = v;
  const scale = (over.scale ?? spec.chart.scale) === "log" ? "log" : "linear",
    xName = scale === "linear" ? spec.chart.xName.replace(/, log| \(log\)/g, "") : spec.chart.xName;
  const points = view.paretoOnly ? frontierOf(spec.pts, spec.chart.better) : spec.pts;
  const box = view.zoomBox;
  const shown = box && (scale !== "log" || box.x[0] > 0) ? points.filter((p) => inBox(p.x, p.r.score, box)) : points;
  const color = (id: string) => markColor(labs.find((l) => l.id === id)?.color, pal, id) ?? pal.grey;
  const format = (y: number) => (spec.axis?.format(y) ?? String(+y.toFixed(1))).replace(/\.0(?!\d)/, "");
  let svg = splitSvg(
    shown.map((p) => ({
      id: p.r.variant.id,
      model: p.r.model.id,
      name: modelLabel(p.r),
      lab: p.r.model.labId,
      x: p.x,
      score: p.r.score,
      color: color(p.r.model.labId),
      tip: "",
    })),
    {
      width: Math.round(outW / zoom),
      height: Math.round(outH / zoom),
      better: spec.chart.better,
      scale,
      formatX: spec.chart.formatX,
      formatY: format,
      xName,
      yName: spec.axis?.name ?? "Index score",
      links: view.links,
      frontier: view.frontier,
      density: view.nameFraction ?? view.density,
      labelScale: view.labelScale,
      starred: new Set(featuredPoints(shown, spec.highlight ?? []).map((p) => p.r.variant.id)),
      labName: (id) => labs.find((l) => l.id === id)?.name ?? id,
      labColor: color,
      pal: {
        bg: pal.bg,
        ink: pal.ink,
        ink2: pal.ink2,
        grey: pal.grey,
        hair: pal.hair,
        sans: "Inter, Arial, sans-serif",
        mono: "JetBrains Mono, Menlo, monospace",
      },
    },
  );
  if (zoom !== 1) svg = scaleSvg(svg, outW, outH);
  const framed = frameSvg(
    svg,
    frame.heading ?? spec.title,
    undefined,
    { bg: pal.bg, ink: pal.ink, grey: pal.grey },
    frame.place ? { place: frame.place } : undefined,
  );
  const { width, height, y } = previewCanvas(frame.w + FRAME_W, frame.h + FRAME_H),
    x = (width - Number(framed.match(/width="([\d.]+)/)?.[1] ?? frame.w + FRAME_W)) / 2;
  return rasterize(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="${pal.bg}"/>${framed.replace("<svg", `<svg x="${x}" y="${y}"`)}</svg>`,
    pal.bg,
  );
}

/**
 * A chart exactly as its PNG export draws it: the page's option at the plot's own size and view, in the export frame
 * (title, plot, mypriors.com footer), on a card-shaped canvas so no platform crops it. Link previews use it so the embed is the image that was copied.
 */
export async function renderFramedPng(
  spec: ChartSpec,
  labs: Lab[],
  pal: ChartPalette,
  frame: LinkFrame,
): Promise<Buffer | null> {
  if (!spec.pts.length) return renderChartPng(spec, labs, pal);
  const outW = Math.min(EDITOR_MAX, Math.max(EDITOR_MIN.w, frame.w + (frame.place?.pw ?? 0))),
    outH = Math.min(EDITOR_MAX, Math.max(EDITOR_MIN.h, frame.h + (frame.place?.ph ?? 0))),
    over = frame.view ?? {};
  // A scaled picture from the desktop editor draws the chart small and enlarges it, as the editor does.
  const zoom = over.text ? plotZoom(frame.w, frame.h, over.text) : (over.pageText ?? 1),
    w = Math.round(outW / zoom),
    h = Math.round(outH / zoom);
  // As the page draws it with "Only Pareto-optimal models" on: the frontier of the shown points only.
  if (over.paretoOnly) spec = { ...spec, pts: frontierOf(spec.pts, spec.chart.better) };
  const view: ScatterView = {
    ...DEFAULT_VIEW,
    labelScale: spec.labelScale,
    frontier: spec.chart.defaultFrontier ?? DEFAULT_VIEW.frontier,
  };
  for (const [k, v] of Object.entries(over)) if (v !== undefined) (view as unknown as Record<string, unknown>)[k] = v;
  const chartSpec =
    spec.chart.scale !== "time" && over.scale && !(spec.custom && !spec.chart.logOk)
      ? {
          ...spec.chart,
          scale: over.scale,
          xName: over.scale === "linear" ? spec.chart.xName.replace(/, log| \(log\)/g, "") : spec.chart.xName,
        }
      : spec.chart;
  const box = view.zoomBox,
    context = spec.pts;
  const crop =
    box && (chartSpec.scale !== "log" || box.x[0] > 0) ? { range: padBox(box, chartSpec.scale), context } : undefined;
  if (crop && box) spec = { ...spec, pts: context.filter((p) => inBox(p.x, p.r.score, box)) };
  const placed = crop ? [...spec.pts, ...context.filter((p) => !spec.pts.includes(p))] : spec.pts;
  const theme = themeFor(pal, staticFonts(pal), over.grid);
  const chart = echarts.init(null, theme, { renderer: "svg", ssr: true, width: w, height: h });
  const highlight: Highlight | undefined = spec.highlight?.length
    ? { items: spec.highlight, guides: view.guides !== false }
    : undefined;
  // Names away from their dots carry their leader lines into the preview, as the downloaded image draws them.
  const labelAt = new Map<string, { x: number; y: number; align: "left" | "right" }>();
  const opt = scatterOption({
    ...chartSpec,
    zoom: crop,
    axis: spec.axis,
    xUnit: chartSpec.xLabel,
    pts: spec.pts,
    hasTitle: spec.hasTitle,
    labs,
    view,
    pal,
    narrow: w < 560,
    width: () => w,
    height: () => h,
    measure: interWidth,
    onLabel: (id, at) => {
      if (at) labelAt.set(id, at);
      else labelAt.delete(id);
    },
    dots: () => {
      try {
        return placed.map((p) => {
          const [x, y] = chart.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [p.x, p.r.score]) as number[];
          return { x, y };
        });
      } catch {
        return undefined;
      }
    },
    highlight,
  });
  chart.setOption({ ...opt, animation: false });
  if (highlight?.guides)
    addHighlightGuides(chart, spec.pts, highlight, labs, pal, chartSpec.formatX, spec.axis?.format);
  const leads = [...labelAt].flatMap(([id, at]) => {
    const p = spec.pts.find((q) => q.r.variant.id === id);
    const line =
      p &&
      leaderLine(chart.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [p.x, p.r.score]) as number[], at, pal.grey);
    return line ? [{ ...line, id: `lead-${id}` }] : [];
  }); // with an id each, or ECharts pairs them with the guides
  if (leads.length)
    chart.setOption({
      graphic: [{ id: "name-leads", type: "group", silent: true, z: 3, children: leads }],
    } as EChartsOption);
  for (const root of chart.getZr().storage.getRoots())
    root.traverse((el) => {
      const label = el.getTextContent();
      if (label && (label.x < -w || label.y < -h)) label.ignore = true;
    });
  let svg = chart.renderToSVGString();
  if (frame.trim) {
    // As trimRight does in the browser: the right edge of everything drawn, ignoring full-width backgrounds, plus 10px.
    let right = 0;
    for (const el of chart.getZr().storage.getDisplayList()) {
      if (el.ignore || el.invisible || (el.style as { opacity?: number })?.opacity === 0) continue;
      const r = el.getBoundingRect().clone();
      if (el.transform) r.applyTransform(el.transform);
      if (!r.width && !r.height) continue;
      if (el.type === "rect" && r.width >= w * 0.98) continue;
      right = Math.max(right, r.x + r.width);
    }
    const next = Math.ceil(right + 10);
    if (right && next < w)
      svg = svg.replace(/<svg[^>]*>/, (open) =>
        open.replace(/width="[\d.]+"/, `width="${next}"`).replace(/viewBox="[^"]*"/, `viewBox="0 0 ${next} ${h}"`),
      );
  }
  chart.dispose();
  if (zoom !== 1) svg = scaleSvg(svg, outW, outH);
  const framed = frameSvg(
    svg,
    frame.heading ?? spec.title,
    undefined,
    { bg: pal.bg, ink: pal.ink, grey: pal.grey },
    frame.place ? { place: frame.place } : undefined,
  );
  const { width, height, y } = previewCanvas(frame.w + FRAME_W, frame.h + FRAME_H),
    x = (width - Number(framed.match(/width="([\d.]+)/)?.[1] ?? frame.w + FRAME_W)) / 2;
  return rasterize(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="${pal.bg}"/>${framed.replace("<svg", `<svg x="${x}" y="${y}"`)}</svg>`,
    pal.bg,
  );
}

/** A static radar (radar-view radarSvg) centered in the 1200×630 card frame, rasterized like chart cards. */
export async function renderRadarPng(radar: string, title: string, pal: ChartPalette): Promise<Buffer> {
  const open = radar.match(/<svg[^>]*>/)?.[0] ?? "";
  const w = Number(open.match(/width="([\d.]+)/)?.[1] ?? CHART_W),
    h = Number(open.match(/height="([\d.]+)/)?.[1] ?? CHART_H);
  const scale = Math.min(CHART_W / w, CHART_H / h, 1.25),
    x = (CHART_W - w * scale) / 2,
    y = (CHART_H - h * scale) / 2;
  const inner = radar.replace(
    /<svg[^>]*>/,
    `<svg x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(w * scale).toFixed(1)}" height="${(h * scale).toFixed(1)}" viewBox="0 0 ${w} ${h}">`,
  );
  const canvas = `<svg xmlns="http://www.w3.org/2000/svg" width="${CHART_W}" height="${CHART_H}" viewBox="0 0 ${CHART_W} ${CHART_H}">${inner}</svg>`;
  return rasterize(
    frameSvg(canvas, title, undefined, { bg: pal.bg, ink: pal.ink, grey: pal.grey }, { footer: "right" }),
    pal.bg,
  );
}

/**
 * An assistant chart as a link-preview card: the same option the answer draws (answerOption), in the
 * card's palette, rendered small and scaled up to fill the frame so text stays legible at preview size.
 */
export async function renderAnswerChartPng(chart: AnswerChart, basePal: ChartPalette): Promise<Buffer> {
  const pal: ChartPalette = { ...basePal, fonts: { sans: SANS_STATIC, mono: MONO_STATIC } };
  const ratio = CHART_W / CHART_H,
    key = chart.kind === "grouped" ? 26 : 0;
  const h = Math.max(334, answerHeight(chart) + key),
    w = Math.round(h * ratio);
  const theme = themeFor(pal, { sans: SANS_STATIC, mono: MONO_STATIC });
  const view = echarts.init(null, theme, { renderer: "svg", ssr: true, width: w, height: h });
  const opt = answerOption(chart, pal, () => w, [], 2.2);
  const grid = opt.grid as Record<string, number>;
  // The key for grouped bars (lighter = lower effort), which the page draws beside the title.
  const swatches =
    chart.kind === "grouped"
      ? chart.series
          .slice()
          .reverse()
          .reduce<{ x: number; children: object[] }>(
            (acc, name, n) => {
              const si = chart.series.length - 1 - n,
                width = name.length * 7 + 22;
              acc.children.push(
                {
                  type: "rect",
                  shape: { x: acc.x - width, y: 4, width: 9, height: 9 },
                  style: { fill: pal.ink2, opacity: si === chart.series.length - 1 ? 1 : 0.4 },
                },
                {
                  type: "text",
                  x: acc.x - width + 14,
                  y: 8.5,
                  style: { text: name, fill: pal.ink2, font: `12px ${SANS_STATIC}`, verticalAlign: "middle" },
                },
              );
              acc.x -= width + 8;
              return acc;
            },
            { x: w - 4, children: [] },
          ).children
      : [];
  view.setOption({
    ...opt,
    animation: false,
    grid: { ...grid, top: (grid.top ?? 8) + key },
    graphic: swatches.length ? [{ type: "group", silent: true, children: swatches }] : undefined,
  } as EChartsOption);
  const svg = view.renderToSVGString().replace(
    /<svg([^>]*)>/,
    (_m, attrs: string) =>
      `<svg${attrs
        .replace(/width="[\d.]+"/, `width="${CHART_W}"`)
        .replace(/height="[\d.]+"/, `height="${CHART_H}"`)
        .replace(/\sviewBox="[^"]*"/, "")} viewBox="0 0 ${w} ${h}">`,
  );
  view.dispose();
  return rasterize(
    frameSvg(svg, chart.title, undefined, { bg: pal.bg, ink: pal.ink, grey: pal.grey }, { footer: "right" }),
    pal.bg,
  );
}
