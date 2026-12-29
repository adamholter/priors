import type { ECharts, EChartsOption } from "echarts";
import { useEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import type { Lab } from "@/data/types";
import type { ScaleMorphProps } from "../ScaleMorphLayer";
import { frontierOf, type Highlight, type ScatterPoint, type ScatterView } from "../scatter-option";
import type { ChartPalette } from "../theme-tokens";
import type { LabelSpot } from "./use-guides";

/** Snapshots the chart's layout whenever it settles, and glides the marks across (ScaleMorphLayer) when its axis flips between log and linear. */
export function useScaleMorph({
  scale,
  bare,
  zoom,
  shown,
  frontier,
  labs,
  pal,
  better,
  xName,
  formatX,
  view,
  highlight,
  narrow,
  chart,
  option,
  labelAt,
}: {
  scale: "linear" | "log" | "time";
  bare?: boolean;
  zoom: { dragging: boolean; zoomed: boolean };
  shown: ScatterPoint[];
  frontier: ScatterPoint[];
  labs: Lab[];
  pal: ChartPalette;
  better: "lower" | "higher";
  xName: string;
  formatX: (x: number) => string;
  view: ScatterView;
  highlight?: Highlight;
  narrow: boolean;
  chart: RefObject<ECharts | null>;
  option: EChartsOption;
  labelAt: RefObject<Map<string, LabelSpot>>;
}) {
  const [scaleMorph, setScaleMorph] = useState<(Omit<ScaleMorphProps, "onDone"> & { run: number }) | null>(null);
  const lastLayout = useRef<{
    scale: "log" | "linear";
    pixels: Map<string, [number, number]>;
    xExtent: [number, number];
    yExtent: [number, number];
    grid: { x: number; y: number; width: number; height: number };
    width: number;
    height: number;
  } | null>(null);
  const prevScaleRef = useRef(scale);
  /** The settled layout on the scale just left, held until the chart has drawn the new one. */
  const pendingMorph = useRef<typeof lastLayout.current>(null);

  useEffect(() => {
    const readChart = (c: ECharts | null) => {
      if (!c || c.isDisposed()) return null;
      try {
        const model = (
          c as unknown as {
            getModel: () => {
              getComponent: (
                t: string,
                i: number,
              ) =>
                | {
                    coordinateSystem?: { getRect: () => { x: number; y: number; width: number; height: number } };
                    axis?: { type?: string; scale?: { getExtent: () => [number, number] } };
                  }
                | undefined;
            };
          }
        ).getModel();
        const rect = model.getComponent("grid", 0)?.coordinateSystem?.getRect();
        const xExtRaw = model.getComponent("xAxis", 0)?.axis?.scale?.getExtent();
        const yExt = model.getComponent("yAxis", 0)?.axis?.scale?.getExtent();
        if (!rect || !xExtRaw || !yExt) return null;
        const leftData = c.convertFromPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [rect.x, rect.y + rect.height / 2]) as
          number[] | undefined;
        const rightData = c.convertFromPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [
          rect.x + rect.width,
          rect.y + rect.height / 2,
        ]) as number[] | undefined;
        const xExt: [number, number] =
          leftData &&
          rightData &&
          Number.isFinite(leftData[0]) &&
          Number.isFinite(rightData[0]) &&
          rightData[0] > leftData[0]
            ? [leftData[0], rightData[0]]
            : [xExtRaw[0], xExtRaw[1]];
        const pixels = new Map<string, [number, number]>();
        for (const p of shown) {
          const px = c.convertToPixel({ seriesId: "marks" }, [p.x, p.r.score]) as unknown as number[] | undefined;
          if (px && Number.isFinite(px[0]) && Number.isFinite(px[1])) pixels.set(p.r.variant.id, [px[0], px[1]]);
        }
        return {
          pixels,
          xExtent: xExt,
          yExtent: [yExt[0], yExt[1]] as [number, number],
          grid: rect,
          width: c.getWidth(),
          height: c.getHeight(),
          onLog: model.getComponent("xAxis", 0)?.axis?.type === "log",
        };
      } catch {
        return null;
      }
    };
    const prevScale = prevScaleRef.current;
    prevScaleRef.current = scale;
    const snap = lastLayout.current;
    if (prevScale !== scale) {
      const able =
        !bare &&
        !zoom.dragging &&
        (prevScale === "log" || prevScale === "linear") &&
        (scale === "log" || scale === "linear") &&
        shown.length > 0;
      // The chart is still on the scale just left (its option lands next frame), so this is where every mark starts. The saved layout
      // is the fallback: it is missing until something redraws the chart after it first loads, which made the first switch jump.
      const live = able ? readChart(chart.current) : null;
      pendingMorph.current = !able
        ? null
        : live && live.pixels.size > 0 && live.onLog === (prevScale === "log")
          ? { scale: prevScale as "log" | "linear", ...live }
          : snap && snap.scale === prevScale
            ? snap
            : null;
    }
    const save = () => {
      if (scale !== "log" && scale !== "linear") return;
      const cur = readChart(chart.current);
      if (cur && cur.pixels.size > 0) lastLayout.current = { scale, ...cur };
    };
    // `useEChart` applies a new option in an animation frame it asks for before this one, so only in this frame is the chart on the
    // new scale. Reading it any earlier gives the old layout as the morph's destination, and the marks end back where they began.
    let waited = 0;
    const settle = () => {
      const from = pendingMorph.current;
      const next =
        from && from.scale !== scale && (scale === "log" || scale === "linear") ? readChart(chart.current) : null;
      // The option can land a frame or two after the scale changes. Until the chart's own axis is on the new scale there is no destination to read.
      if (from && next && next.onLog !== (scale === "log") && waited++ < 30) {
        frame = requestAnimationFrame(settle);
        return;
      }
      pendingMorph.current = null;
      // A destination that matches the origin means the chart has not moved: nothing to glide, and nothing to snap back to.
      const moved =
        !!from &&
        !!next &&
        [...next.pixels].some(([id, to]) => {
          const at = from.pixels.get(id);
          return !!at && Math.abs(at[0] - to[0]) > 0.5;
        });
      if (from && next && moved && next.width > 0 && next.height > 0) {
        const xLog = from.scale === "log" ? from.xExtent : next.xExtent;
        const xLin = from.scale === "linear" ? from.xExtent : next.xExtent;
        const morphFrontier = zoom.zoomed ? frontierOf(shown, better) : frontier;
        // Committed before this frame paints: the layer covers the chart from its first frame, so the chart's own jump never shows.
        flushSync(() =>
          setScaleMorph((cur) => ({
            run: (cur?.run ?? 0) + 1,
            fromScale: from.scale,
            toScale: scale as "log" | "linear",
            pts: shown,
            frontier: morphFrontier,
            labs,
            pal,
            better,
            xName,
            formatX,
            showLinks: view.links,
            showFrontier: view.frontier,
            starred: highlight?.items,
            narrow,
            names: view.labelScale,
            dots: view.dotScale,
            lines: view.lineScale,
            labeledIds: new Set(labelAt.current.keys()),
            width: next.width,
            height: next.height,
            grid: next.grid,
            yMin: next.yExtent[0],
            yMax: next.yExtent[1],
            xMinLog: Math.max(1e-6, xLog[0]),
            xMaxLog: Math.max(1e-5, xLog[1]),
            xMinLin: xLin[0],
            xMaxLin: xLin[1],
            fromPixels: from.pixels,
            toPixels: next.pixels,
          })),
        );
      }
      save();
    };
    let frame = requestAnimationFrame(settle);
    const c = chart.current;
    c?.on("finished", save);
    return () => {
      cancelAnimationFrame(frame);
      if (c && !c.isDisposed()) c.off("finished", save);
    };
  }, [
    scale,
    bare,
    zoom.dragging,
    zoom.zoomed,
    shown,
    frontier,
    labs,
    pal,
    better,
    xName,
    formatX,
    view.links,
    view.frontier,
    view.density,
    view.labelScale,
    view.dotScale,
    view.lineScale,
    highlight,
    narrow,
    chart,
    option,
    labelAt,
  ]);
  return { layer: scaleMorph, done: () => setScaleMorph(null) };
}
