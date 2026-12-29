import type { ECharts, EChartsOption } from "echarts";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import type { Lab } from "@/data/types";
import { modelLabel } from "@/lib/metrics";
import { gridRect } from "../chart-key-geometry";
import { markColor } from "../echarts";
import { labelScale } from "../label-size";
import { guidePoints, guideXLabel, leaderLine, type Highlight, type ScatterPoint } from "../scatter-option";
import type { ScoreAxis } from "../score-axis";
import { starGuides } from "../star-menu";
import { textSize, type ChartPalette } from "../theme-tokens";

/** Where the plot drew its dots and names, in its own pixels: the touch screenshot editor finds and moves names by it. `font`: a name's size at 100%. */
export interface ChartGeometry {
  dots: { id: string; model: string; name: string; score: number; color: string; x: number; y: number }[];
  labels: { id: string; x: number; y: number; align: "left" | "right" }[];
  font: number;
}
/** Where a name landed after the layout ran. */
export type LabelSpot = { x: number; y: number; align: "left" | "right" };

/**
 * Guide lines for highlighted models, drawn in pixel space so they stop exactly at the axes on every
 * scale (log, linear, time) and carry value badges on the axes. Part of the SVG, so exports include them.
 */
export function useGuides({
  axis,
  focus,
  highlight,
  shown,
  labs,
  pal,
  formatX,
  chart,
  option,
  fallen,
  zoomable,
  mounted,
  narrow,
  split,
  nameSize,
  labelAt,
  onGeometry,
}: {
  axis: ScoreAxis;
  focus: ScatterPoint | null;
  highlight?: Highlight;
  shown: ScatterPoint[];
  labs: Lab[];
  pal: ChartPalette;
  formatX: (x: number) => string;
  chart: RefObject<ECharts | null>;
  option: EChartsOption;
  fallen?: Set<string>;
  zoomable: boolean;
  /** Counts the chart library's arrivals, so the guides draw once there is a chart. */
  mounted: number;
  narrow: boolean;
  split: boolean;
  nameSize?: number;
  labelAt: RefObject<Map<string, LabelSpot>>;
  onGeometry: RefObject<((g: ChartGeometry) => void) | undefined>;
}) {
  const hasGuides = useRef(false);
  const guides = useMemo(() => {
    const base = guidePoints(shown, starGuides(highlight));
    return focus && !base.some((p) => p.r.variant.id === focus.r.variant.id) ? [...base, focus] : base;
  }, [shown, highlight, focus]);
  useEffect(() => {
    const c = chart.current;
    if (!c) return;
    const colorOf = new Map(labs.map((l) => [l.id, markColor(l.color, pal, l.id)]));
    const present = () =>
      ((c.getOption().graphic as { elements?: { id?: string }[] }[] | undefined) ?? []).some((g) =>
        g.elements?.some((e) => e.id === "guides"),
      );
    let last = "";
    const draw = () => {
      // A frame queued before the chart was disposed (a page change) finds no model: "e.getModel() is null".
      if (c.isDisposed()) return;
      const grid = gridRect(c);
      if (!grid) return;
      const bottom = grid.y + grid.height,
        on = pal.dark ? "#141413" : "#FFFFFF";
      const badge = {
        fontSize: 10.5 * (pal.size?.text ?? 1),
        fontFamily: "JetBrains Mono, Menlo, monospace",
        fill: on,
        padding: [2, 4],
        borderRadius: 2,
      };
      // Badges that would collide slide apart along their axis (never off the canvas): x badges stay in
      // one row under the axis, y badges in one column left of it, each still tinted like its line.
      const placed = guides
        .map((p) => ({
          p,
          px: c.convertToPixel({ seriesId: "marks" }, [p.x, p.r.score]) as unknown as number[] | undefined,
        }))
        .filter(
          (g): g is { p: ScatterPoint; px: number[] } => !!g.px && Number.isFinite(g.px[0]) && Number.isFinite(g.px[1]),
        );
      const W = c.getWidth();
      const xs = placed.map(({ p, px }) => {
        const text = guideXLabel(p, formatX);
        return { text, at: px[0], size: text.length * 6.6 + 10 };
      });
      const ys = placed.map(({ p, px }) => ({ text: axis.format(p.r.score), at: px[1], size: 16 }));
      const spread = (items: { at: number; size: number }[], lo: number, hi: number) => {
        const order = items.map((it, i) => i).sort((i, j) => items[i].at - items[j].at),
          pos = items.map((it) => it.at);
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
      const xAt = spread(xs, 2, W - 2),
        yAt = spread(ys, grid.y - 6, bottom + 6);
      const children = placed.flatMap(({ p, px }, i) => {
        const col = colorOf.get(p.r.model.labId) ?? pal.ink,
          dash = { stroke: col, lineDash: [4, 3], lineWidth: 1.2, opacity: 0.9 };
        return [
          { type: "line", shape: { x1: px[0], y1: px[1], x2: px[0], y2: bottom }, style: dash, z: 3 },
          { type: "line", shape: { x1: grid.x, y1: px[1], x2: px[0], y2: px[1] }, style: dash, z: 3 },
          {
            type: "text",
            x: xAt[i],
            y: bottom + 5,
            style: { ...badge, text: xs[i].text, backgroundColor: col, align: "center", verticalAlign: "top" },
            z: 20,
          },
          {
            type: "text",
            x: grid.x - 5,
            y: yAt[i],
            style: { ...badge, text: ys[i].text, backgroundColor: col, align: "right", verticalAlign: "middle" },
            z: 20,
          },
        ];
      });
      // A split picture draws over this chart, so it has no names or dots for the editor to take hold of.
      onGeometry.current?.(
        split
          ? { font: 0, dots: [], labels: [] }
          : {
              font: (narrow ? 10.5 : 11.5) * labelScale(nameSize) * textSize(pal),
              dots: shown.flatMap((p) => {
                const at = c.convertToPixel({ seriesId: "marks" }, [p.x, p.r.score]) as unknown as number[] | undefined;
                return at && Number.isFinite(at[0])
                  ? [
                      {
                        id: p.r.variant.id,
                        model: p.r.model.id,
                        name: modelLabel(p.r),
                        score: p.r.score,
                        color: colorOf.get(p.r.model.labId) ?? pal.grey,
                        x: at[0],
                        y: at[1],
                      },
                    ]
                  : [];
              }),
              labels: [...labelAt.current].map(([id, at]) => ({ id, ...at })),
            },
      );
      // A thin leader from each label that sits away from its own dot, so a crowded label still says which point it names.
      const byId = new Map(shown.map((p) => [p.r.variant.id, p]));
      const leaders = [...labelAt.current].flatMap(([id, at]) => {
        const p = byId.get(id);
        if (!p || fallen?.has(id)) return [];
        const px = c.convertToPixel({ seriesId: "marks" }, [p.x, p.r.score]) as unknown as number[] | undefined;
        if (!px || !Number.isFinite(px[0]) || !Number.isFinite(px[1])) return [];
        // A mark off the plot (sliding out while a zoom animates) has no visible dot to lead to.
        if (
          zoomable &&
          (px[0] < grid.x - 1 || px[0] > grid.x + grid.width + 1 || px[1] < grid.y - 1 || px[1] > bottom + 1)
        )
          return [];
        const line = leaderLine(px, at, pal.grey);
        return line ? [line] : [];
      });
      // An empty group still makes ECharts redraw the series. Only send it to clear existing guides.
      if (!children.length && !leaders.length && !hasGuides.current) return;
      const key = JSON.stringify([...children, ...leaders]);
      if (key === last && (present() || !children.length)) return;
      last = key;
      hasGuides.current = !!(children.length || leaders.length);
      // `$action: replace` matters: a merge pairs children by index, so a shorter list leaves the old dashed lines behind.
      // Guides stay behind model labels; only the axis badges draw above the series.
      c.setOption(
        {
          graphic: [
            {
              id: "guides",
              $action: "replace",
              type: "group",
              silent: true,
              z: 3,
              children: [...children, ...leaders],
            },
          ],
        } as EChartsOption,
        { replaceMerge: ["graphic"] },
      );
    };
    let frame = requestAnimationFrame(draw);
    const scheduleDraw = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(draw);
    };
    c.on("finished", scheduleDraw);
    return () => {
      cancelAnimationFrame(frame);
      if (!c.isDisposed()) c.off("finished", scheduleDraw);
    };
  }, [
    axis,
    guides,
    labs,
    pal,
    formatX,
    chart,
    option,
    shown,
    fallen,
    zoomable,
    mounted,
    narrow,
    nameSize,
    split,
    labelAt,
    onGeometry,
  ]);
}
