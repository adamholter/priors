import type { ECharts } from "echarts";
import { useEffect, useState, type RefObject } from "react";
import type { Lab } from "@/data/types";
import { gridRect } from "../chart-key-geometry";
import { markColor } from "../echarts";
import type { FallingDot } from "../GravityLayer";
import type { ScatterPoint } from "../scatter-option";
import type { ChartPalette } from "../theme-tokens";

/**
 * Where each dropped mark starts (the Konami code, see GravityLayer), measured from the laid-out chart. The least Pareto-optimal
 * (furthest below the frontier at its position) lets go first.
 */
export function useGravityFall({
  fallen,
  pts,
  frontier,
  better,
  labs,
  pal,
  chart,
  layout,
}: {
  fallen?: Set<string>;
  pts: ScatterPoint[];
  frontier: ScatterPoint[];
  better: "lower" | "higher";
  labs: Lab[];
  pal: ChartPalette;
  chart: RefObject<ECharts | null>;
  /** The plot's size and scale: a change measures again. */
  layout: string;
}) {
  const [fall, setFall] = useState<{
    dots: FallingDot[];
    width: number;
    height: number;
    floor: number;
    left: number;
    right: number;
    run: number;
  } | null>(null);
  useEffect(() => {
    if (!fallen?.size) return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        const c = chart.current;
        if (!c) return;
        // A frame queued before the chart was disposed (a page change) finds no model: "e.getModel() is null".
        if (c.isDisposed()) return;
        const grid = gridRect(c);
        if (!grid) return;
        const colorOf = new Map(labs.map((l) => [l.id, markColor(l.color, pal, l.id)]));
        const gap = (p: ScatterPoint) =>
          Math.max(
            0,
            ...frontier.filter((f) => (better === "lower" ? f.x <= p.x : f.x >= p.x)).map((f) => f.r.score - p.r.score),
          );
        const placed = pts
          .filter((p) => fallen.has(p.r.variant.id))
          .map((p) => ({
            p,
            gap: gap(p),
            px: c.convertToPixel({ seriesId: "marks" }, [p.x, p.r.score]) as unknown as number[] | undefined,
          }))
          .filter(
            (d): d is { p: ScatterPoint; gap: number; px: number[] } =>
              !!d.px && Number.isFinite(d.px[0]) && Number.isFinite(d.px[1]),
          )
          .sort((a, b) => b.gap - a.gap);
        const every = Math.min(45, 1800 / Math.max(1, placed.length));
        setFall((prev) => ({
          dots: placed.map(({ p, px }, i) => ({
            x: px[0],
            y: px[1],
            r: 4.5,
            color: colorOf.get(p.r.model.labId) ?? pal.ink,
            delay: 250 + i * every,
          })),
          width: c.getWidth(),
          height: c.getHeight(),
          floor: grid.y + grid.height,
          left: grid.x,
          right: grid.x + grid.width,
          run: (prev?.run ?? 0) + 1,
        }));
      });
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [fallen, pts, frontier, better, labs, pal, chart, layout]);
  return fall;
}
