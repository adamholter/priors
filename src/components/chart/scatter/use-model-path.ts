import type { ECharts } from "echarts";
import { useId, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import type { Lab } from "@/data/types";
import { chartLabel } from "@/lib/metrics";
import { isPlaced } from "@/lib/model-lineage";
import { gridRect } from "../chart-key-geometry";
import { markColor } from "../echarts";
import type { ScatterPoint } from "../scatter-option";
import type { ChartPalette } from "../theme-tokens";

/** Draws the earlier versions of the model under the cursor as a path into its mark, in an SVG layer (`layer`) over the plot. */
export function useModelPath({
  lineage,
  idle,
  focus,
  shown,
  labs,
  pal,
  chart,
  dragging,
  layout,
}: {
  lineage?: (p: ScatterPoint) => ScatterPoint[];
  /** With nothing under the cursor, keep the top model's path on show. */
  idle?: boolean;
  focus: ScatterPoint | null;
  shown: ScatterPoint[];
  labs: Lab[];
  pal: ChartPalette;
  chart: RefObject<ECharts | null>;
  dragging: boolean;
  /** The plot's size and range: a change redraws the path. */
  layout: string;
}) {
  const layer = useRef<SVGSVGElement>(null),
    pathId = useId().replace(/\W/g, "");
  const idlePath = useMemo(
    () =>
      idle && lineage
        ? ([...shown].sort((a, b) => b.r.score - a.r.score).find((p) => lineage(p).some(isPlaced)) ?? null)
        : null,
    [idle, lineage, shown],
  );
  const pathFocus = focus ?? idlePath;
  const steps = useMemo(() => (pathFocus && lineage ? lineage(pathFocus) : []), [pathFocus, lineage]);
  useLayoutEffect(() => {
    const svg = layer.current,
      c = chart.current;
    if (!svg) return;
    svg.replaceChildren();
    const placed = steps.filter(isPlaced);
    if (!c || !pathFocus || !placed.length || dragging) return;
    const make = (name: string, attrs: Record<string, string | number>) => {
      const n = document.createElementNS("http://www.w3.org/2000/svg", name);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
      return n;
    };
    const at = (p: ScatterPoint) => c.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [p.x, p.r.score]) as number[];
    const line = [...placed, pathFocus],
      px = line.map(at);
    if (px.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) return;
    const color = markColor(labs.find((l) => l.id === pathFocus.r.model.labId)?.color, pal, pathFocus.r.model.labId);
    const box = gridRect(c);
    if (!box) return;
    const clip = make("clipPath", { id: pathId });
    clip.append(make("rect", { x: box.x, y: box.y, width: box.width, height: box.height }));
    const group = make("g", { "clip-path": `url(#${pathId})` });
    group.append(
      make("path", {
        class: "model-path",
        d: `M${px.map(([x, y]) => `${x} ${y}`).join("L")}`,
        pathLength: 1,
        fill: "none",
        stroke: color,
        "stroke-width": 2,
        "stroke-linejoin": "round",
        "stroke-linecap": "round",
      }),
    );
    px.slice(1).forEach(([x, y], i) => {
      const [fx, fy] = px[i],
        a = Math.atan2(y - fy, x - fx),
        length = Math.hypot(x - fx, y - fy);
      if (length < 22) return;
      const tip = [x - Math.cos(a) * 9, y - Math.sin(a) * 9],
        side = (t: number) => `${tip[0] - Math.cos(a + t) * 8} ${tip[1] - Math.sin(a + t) * 8}`;
      group.append(
        make("polygon", {
          class: "model-path-mark",
          points: `${tip[0]} ${tip[1]} ${side(0.5)} ${side(-0.5)}`,
          fill: color,
        }),
      );
    });
    const labels: Element[] = [];
    placed.forEach((p, i) => {
      const [x, y] = px[i];
      group.append(
        make("circle", {
          class: "model-path-mark",
          cx: x,
          cy: y,
          r: 4,
          fill: pal.bg,
          stroke: color,
          "stroke-width": 2,
        }),
      );
      const right = x > box.x + box.width - 110,
        label = make("text", {
          class: "model-path-mark",
          x: x + (right ? -8 : 8),
          y: y - 7,
          "text-anchor": right ? "end" : "start",
          "font-size": 11,
          "font-weight": 600,
          fill: pal.ink,
        });
      label.textContent = chartLabel(p.r);
      group.append(label);
      labels.push(label);
    });
    svg.append(clip, group);
    // A solid backing, so a path label stays readable over the chart's own labels.
    for (const label of labels) {
      const b = (label as SVGGraphicsElement).getBBox();
      label.before(
        make("rect", {
          class: "model-path-mark",
          x: b.x - 3,
          y: b.y - 1,
          width: b.width + 6,
          height: b.height + 2,
          rx: 2,
          fill: pal.bg,
        }),
      );
    }
  }, [pathFocus, steps, dragging, layout, labs, pal, pathId, chart]);
  return { layer, steps };
}
