"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { EChartsOption } from "echarts";
import type { ECharts } from "echarts/core";
import { markColor, themeSpec } from "./theme-tokens";
import { useChartPalette } from "./palette-context";
import { useChartGrid } from "@/lib/chart-grid-pref";

export * from "./theme-tokens";

/** The chart library, fetched the first time a chart mounts, so a page that draws no chart never downloads it. */
type Runtime = typeof import("./theme");
let runtime: Runtime | null = null,
  loading: Promise<Runtime> | null = null;
export function loadECharts(): Promise<Runtime> {
  if (!loading) {
    loading = import("./theme").then((m) => (runtime = m));
    loading.catch(() => {
      loading = null;
    });
  }
  return loading;
}

export { ChartPaletteContext, useChartPalette } from "./palette-context";
/** Lab color for DOM marks (bars, dots, swatches) under the current palette. */
export function useLabColor() {
  const pal = useChartPalette();
  return useCallback((labId: string | undefined, color: string | undefined) => markColor(color, pal, labId), [pal]);
}

/** Mounts an ECharts instance and keeps it in sync with `option` (merge mode, so transitions animate). */
export function useEChart(
  option: EChartsOption,
  deps: unknown[] = [],
  onReady?: (chart: ECharts) => void,
  resetSeries = false,
) {
  const ref = useRef<HTMLDivElement>(null);
  const chart = useRef<ECharts | null>(null);
  const pal = useChartPalette(),
    grid = useChartGrid(pal),
    theme = themeSpec(pal, undefined, grid).name;
  // Effects in the calling chart read `chart.current`; a render after the first load lets them see it.
  const [, setLoaded] = useState(false);
  const drawn = useRef(false);
  const latest = useRef(option);
  const mountedOption = useRef<EChartsOption | null>(null);
  useEffect(() => {
    latest.current = option;
  });
  useEffect(() => {
    if (!ref.current) return;
    let undo: (() => void) | undefined,
      live = true;
    const mount = ({ echarts, themeFor }: Runtime) => {
      if (!live || !ref.current) return;
      // Re-created when the page's palette changes: ECharts themes apply at init.
      const c = echarts.init(ref.current, themeFor(pal, undefined, grid), { renderer: "svg" });
      // Reachable before the first setOption: a label layout reads the chart (its marks' pixels) while setOption runs, and
      // on a theme switch the same option is not set again, so a layout that found no chart hid every name (2026-12-19).
      chart.current = c;
      drawn.current = true;
      onReady?.(c);
      c.setOption(
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? { ...latest.current, animation: false }
          : latest.current,
      );
      mountedOption.current = latest.current;
      // The first observation also fires at the size ECharts just measured.
      const ro = new ResizeObserver(([entry]) => {
        const { width, height } = entry.contentRect;
        if (width && height && (Math.round(width) !== c.getWidth() || Math.round(height) !== c.getHeight())) c.resize();
      });
      ro.observe(ref.current);
      undo = () => {
        ro.disconnect();
        c.dispose();
        chart.current = null;
      };
    };
    const el = ref.current;
    let observer: IntersectionObserver | undefined,
      idle: number | undefined,
      started = false;
    const load = () => {
      if (!live || started) return;
      started = true;
      observer?.disconnect();
      loadECharts().then(
        (m) => {
          mount(m);
          if (live) setLoaded(true);
        },
        () => {
          /* a failed download leaves the chart empty; the next chart asks again */
        },
      );
    };
    // Let the ranking paint before drawing distant plots. Once the runtime is warm,
    // a plot can start either on approach or at idle, ahead of a jump down the page.
    if (
      !drawn.current &&
      el.closest("[data-defer-plots]") &&
      !location.hash &&
      !new URLSearchParams(location.search).has("c") &&
      typeof IntersectionObserver !== "undefined"
    ) {
      observer = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) load();
        },
        { rootMargin: runtime ? `${window.innerHeight}px 0px` : "256px 0px" },
      );
      observer.observe(el);
      if (runtime && window.requestIdleCallback) idle = window.requestIdleCallback(load);
    } else if (runtime) mount(runtime);
    else load();
    return () => {
      live = false;
      observer?.disconnect();
      if (idle !== undefined) window.cancelIdleCallback(idle);
      undo?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme]);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const initial = mountedOption.current;
      mountedOption.current = null;
      if (initial === option) return;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const quiet = reduced || option.animation === false;
      chart.current?.setOption(
        { ...option, animation: !quiet, animationDurationUpdate: quiet ? 0 : 350, animationEasingUpdate: "cubicOut" },
        { notMerge: resetSeries, replaceMerge: ["series", "graphic"] },
      );
    });
    return () => cancelAnimationFrame(frame);
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return { ref, chart };
}
