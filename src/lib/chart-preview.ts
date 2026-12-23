import type { Snapshot } from "@/data/types";
import { filterEfforts, type IndexConfig, type IndexResult } from "@/engine";
import { compositeParts } from "@/data/aa-index";
import { RADAR_MIN_AXES } from "@/components/chart/radar-data";
import { metricPanels } from "./metrics";
import { DARK_PALETTE, echarts, LIGHT_PALETTE, themeFor, type ChartPalette } from "@/components/chart/theme";
import { DEFAULT_VIEW, scatterOption } from "@/components/chart/scatter-option";
import { BUILDER_SIZES, PLOT_HEIGHT } from "@/components/chart/builder-sizes";
import { scatterSpec, type ChartSpec } from "./og-chart";

/** The builder's cost chart as the server draws it: `points` says which marks it holds, `tabs` the charts' names above it, `svg` one drawing per window size. */
export interface ChartPreview { title: string; tabs: string[]; points: string; svg: string; css: string }

/** The windows worth an exact drawing (the smallest to use it, then its plot's width): 1024, 1280, 1440 and 1920. Any other window shows the nearest one scaled until the browser draws its own. */
const WINDOWS: [number, number][] = [[1024, 960], [1280, 1216], [1400, 1376], [1700, 1720]];

function draw(spec: ChartSpec, snapshot: Snapshot, pal: ChartPalette, width: number, height: number, id: string): string {
  const chart = echarts.init(null, themeFor(pal), { renderer: "svg", ssr: true, width, height });
  try {
    const { chart: c } = spec;
    chart.setOption({ ...scatterOption({ ...c, axis: spec.axis, xUnit: c.xLabel, pts: spec.pts, labs: snapshot.labs, view: DEFAULT_VIEW, hasTitle: true, pal, narrow: false, width: () => width, height: () => height,
      dots: () => { try { return spec.pts.map((p) => { const [x, y] = chart.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [p.x, p.r.score]) as number[]; return { x, y }; }); } catch { return undefined; } } }), animation: false });
    // Names the layout found no room for are parked far outside the plot.
    for (const root of chart.getZr().storage.getRoots()) root.traverse((el) => { const label = el.getTextContent(); if (label && (label.x < -width || label.y < -height)) label.ignore = true; });
    // Its hover classes are numbered per process and belong to the browser's chart, which can be hovered.
    return chart.renderToSVGString().replace(/<style[^>]*>[\s\S]*?<\/style>/g, "").replace(/ (?:class="zr\d+-cls-\d+"|pointer-events="visible"|ecmeta_\w+="[^"]*"|xmlns(?::xlink)?="[^"]*"|version="1.1"|baseProfile="full")/g, "").replace(/\bzr\d+-/g, `${id}-`).replace(/>\n</g, "><");
  } finally { chart.dispose(); }
}

/** One drawing for both schemes: whatever the dark one paints differently becomes a CSS variable. */
export function mergeSchemes(light: string, dark: string, names: Map<string, string>): string | undefined {
  const split = (s: string) => s.split(/(#[\da-fA-F]{3,8}\b|rgba?\([^)]*\)|(?<=(?:stroke|fill)-opacity=")[\d.]+)/), a = split(light), b = split(dark);
  if (a.length !== b.length) return undefined;
  let out = "";
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) { out += a[i]; continue; }
    if (i % 2 === 0) return undefined;
    const pair = `${a[i]}|${b[i]}`;
    if (!names.has(pair)) names.set(pair, `--cp${names.size}`);
    out += `var(${names.get(pair)})`;
  }
  return out;
}

export function costChartPreview(snapshot: Snapshot, result: IndexResult, mix: IndexConfig): ChartPreview | undefined {
  const spec = scatterSpec(snapshot, result.ranked, mix, "cost");
  if (!spec?.pts.length) return undefined;
  const names = new Map<string, string>(), show: string[] = [];
  let svg = "";
  for (const [i, [from, width]] of WINDOWS.entries()) {
    const size = BUILDER_SIZES.findLast(([w]) => from >= w)![1], height = Math.round(PLOT_HEIGHT.wide * (size.height ?? 1));
    const plot = mergeSchemes(draw(spec, snapshot, { ...LIGHT_PALETTE, size }, width, height, `cp${i}`), draw(spec, snapshot, { ...DARK_PALETTE, size }, width, height, `cp${i}`), names);
    if (!plot) return undefined;
    svg += plot.replace("<svg", `<svg class="cp${i}"`);
    const next = WINDOWS[i + 1]?.[0];
    show.push(`@media (min-width:${from}px)${next ? ` and (max-width:${next - 0.02}px)` : ""}{.chart-preview .cp${i}{display:block;width:100%;height:${height}px}}`);
  }
  const vars = (at: 0 | 1) => [...names].map(([pair, name]) => `${name}:${pair.split("|")[at]}`).join(";");
  const ranked = filterEfforts(result.ranked, mix.efforts), axes = Object.keys(compositeParts(snapshot, mix.weights) ?? result.benchmarks).length;
  // The names ChartTabs will list, in its order.
  const panels = metricPanels(snapshot, ranked, result.timeSource, filterEfforts(result.estimated, mix.efforts)).filter((p) => p.speed || p.chart);
  const tabs = ["Cost per task", ...panels.flatMap((p) => p.id === "tpt" && axes >= RADAR_MIN_AXES ? [p.title, "Strengths"] : [p.title])];
  if (axes >= RADAR_MIN_AXES && !panels.some((p) => p.id === "tpt")) tabs.unshift("Strengths");
  return { title: spec.title, tabs, points: spec.pts.map((p) => p.r.variant.id).sort().join(","), svg, css: `.chart-preview svg{display:none}.chart-preview{${vars(0)}}:root[data-theme="dark"] .chart-preview{${vars(1)}}${show.join("")}` };
}
