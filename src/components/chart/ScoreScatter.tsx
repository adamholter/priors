"use client";
import { RankingSpotlight } from "./RankingSpotlight";
import { useScoreAxis } from "./score-axis";
import { ChartShare, type ExportRow, type ChartShareHandle } from "./ChartShare";
import { ChartKeyEmpty, ChartKeyPlot, ChartKeyProvider, ChartKeyToolbar, type KeyChart } from "./ChartKey";
import { clampSize, decodeEditor, encodeEditor, type EditorState } from "@/lib/export-editor";
import { chartLinkUrl } from "@/lib/highlight-link";
import type { ECharts, EChartsOption } from "echarts";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import type { Lab } from "@/data/types";
import { useChartPalette, useEChart } from "./echarts";
import { useChartGrid } from "@/lib/chart-grid-pref";
import { useHighlight } from "./highlight";
import { StarList, StarMenu, StarScope } from "./StarMenu";
import { hotPick, starTags } from "./star-menu";
import { toggleStar, useHotStar } from "./star-state";
import type { ChartLinkParams } from "./ChartLink";
import { useChartExpand } from "./ChartExpand";
import { speedTierNote } from "@/data/speed-tiers";
import {
  scatterOption,
  frontierOf,
  pointOf,
  featuredPoints,
  nameShare,
  type Highlight,
  type ScatterPoint,
  type ScatterView,
} from "./scatter-option";
import { keptNames, reportChartNames } from "./chart-names";
import { gridRect } from "./chart-key-geometry";
import { textSize } from "./theme-tokens";
import { labelScale } from "./label-size";
import { ChartContextMenu, useChartContextMenu, useChartVisibility } from "./ChartContextMenu";
import { useGravity } from "@/lib/konami";
import { focusPoints } from "@/lib/chart-focus";
import { viewParam } from "@/lib/export-editor";
import ScaleMorphLayer from "./ScaleMorphLayer";
import { useColumnOpen } from "./settings-pin";
import { useChartZoom, type Band } from "./ChartZoom";
import { scatterEmbed } from "./scatter/embed-html";
import { PointCard } from "./scatter/PointCard";
import { useGravityFall } from "./scatter/use-gravity-fall";
import { useGuides, type ChartGeometry, type LabelSpot } from "./scatter/use-guides";
import { useModelPath } from "./scatter/use-model-path";
import { useScaleMorph } from "./scatter/use-scale-morph";
import { TouchDock, TouchLabs, TouchLayer, useTouchChart } from "./touch/TouchChart";
import { inBox, padBox, type ZoomBox } from "./chart-zoom";

const GravityLayer = dynamic(() => import("./GravityLayer"), { ssr: false });
const ExportEditor = dynamic(() => import("./ExportEditor"), { ssr: false });
const SplitPlot = dynamic(() => import("./SplitPlot"), { ssr: false });

type PageLayout = { key: string; labels: ReadonlyMap<string, LabelSpot> };
type ScatterProps = {
  pageLayout?: PageLayout;
  /** Earlier versions of a model, drawn as a path into the point under the cursor. */ lineage?: (
    p: ScatterPoint,
  ) => ScatterPoint[];
  /** With nothing under the cursor, keep the top model's path on show. */ lineageIdle?: boolean;
  /** Add the model's history to its hover card. */ lineageOnCard?: boolean;
  pts: ScatterPoint[];
  labs: Lab[];
  better: "lower" | "higher";
  xName: string;
  xShort?: string;
  xUnit?: string;
  scale?: "linear" | "log" | "time";
  formatX: (x: number) => string;
  formatValue?: (x: number) => string;
  height?: number;
  aria: string;
  title?: ReactNode;
  actions?: ReactNode;
  view: ScatterView;
  exportName: string;
  extraRows?: (p: ScatterPoint) => ExportRow;
  tooltipExtra?: (p: ScatterPoint) => string;
  anchor?: string;
  linkParams?: ChartLinkParams;
  /** The screenshot editor's own copy: the plot only, no toolbar or link, sized by its container. */ bare?: boolean;
  chartRef?: { current: ECharts | null };
  /** The editor's room, where a drawing that is not an ECharts chart leaves its SVG. */ shot?: {
    width: number;
    svg: { current: (() => string | undefined) | null };
  };
  /** Cost and time per task: the screenshot editor can split these by lab (`view.split`, drawn only in its own copy). */ splittable?: boolean;
  /** The chart's own settings control alone (no chart-type switch), for the screenshot editor's bar; `actions` when not given. */ settings?: ReactNode;
  /** The screenshot editor: told where the dots and names are drawn, after each layout. */ onGeometry?: (
    g: ChartGeometry,
  ) => void;
  /** Lets the chart change its own view (show every model) without a trip to settings. */ onView?: (
    view: ScatterView,
    persist?: boolean,
  ) => void;
};

/**
 * Index score vs one metric. Lab-colored marks, reasoning efforts of one model joined by a thin line,
 * Pareto frontier traced in ink, labels thinned by density. Title, settings and export share one row.
 */
export function ScoreScatter(props: ScatterProps) {
  const axis = useScoreAxis();
  const {
    pts: chartPoints,
    labs,
    better,
    xName: baseXName,
    xShort: baseXShort,
    xUnit = "",
    scale: defaultScale = "linear",
    formatX,
    formatValue,
    height = 420,
    aria,
    title,
    actions,
    view,
    exportName,
    extraRows,
    tooltipExtra,
    anchor,
    linkParams,
    bare,
    chartRef,
  } = props;
  const scale = defaultScale === "time" ? "time" : (view.scale ?? defaultScale);
  const split = !!bare && !!props.splittable && !!view.split && scale !== "time";
  const xName = scale === "linear" ? baseXName.replace(/, log| \(log\)/g, "") : baseXName;
  const xShort = scale === "linear" ? baseXShort?.replace(/, log| \(log\)/g, "") : baseXShort;
  const wrapRef = useRef<HTMLDivElement>(null);
  const [plotW, setPlotW] = useState(0),
    [plotH, setPlotH] = useState(height);
  // Keep all enabled efforts of frontier models and the top model from each of the three leading labs.
  const hl = useHighlight();
  const canTrim = defaultScale !== "time" && !hl?.curated,
    trimmed = canTrim && !view.allModels;
  const keepKey = (hl?.items ?? []).join(",");
  const allPoints = useMemo(
    () => (trimmed ? focusPoints(chartPoints, better, keepKey ? keepKey.split(",") : []) : chartPoints),
    [trimmed, chartPoints, better, keepKey],
  );
  const grid = useChartGrid(useChartPalette());
  const effectiveLinkParams = {
    ...linkParams,
    ls: Math.round(labelScale(view.labelScale) * 100),
    extra: {
      ...linkParams?.extra,
      cf: view.allModels ? "all" : undefined,
      xs: undefined,
      xv: viewParam({ ...view, grid }),
    },
  };
  const visibility = useChartVisibility(allPoints, anchor ?? exportName, effectiveLinkParams);
  // "Only Pareto-optimal models": the frontier of what the chart shows, at its current pricing, and nothing else.
  const pts = useMemo(
    () => (view.paretoOnly ? frontierOf(visibility.points, better) : visibility.points),
    [view.paretoOnly, visibility.points, better],
  );
  const context = useChartContextMenu();
  const exportControl = useRef<ChartShareHandle>(null);
  const contextPick = useRef(context.pointMenu);
  useEffect(() => {
    contextPick.current = context.pointMenu;
  });
  const narrow = plotW > 0 && plotW < 560,
    tight = useColumnOpen() && !bare;
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setPlotW(Math.round(e.contentRect.width / 4) * 4));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const el = wrapRef.current?.querySelector<HTMLElement>('[role="img"]');
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setPlotH(Math.round(e.contentRect.height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const frontier = useMemo(() => frontierOf(pts, better), [pts, better]);
  const pal = useChartPalette();
  // ECharts measures the plot before the first label pass and on resize. Read those dimensions directly
  // so the first ResizeObserver delivery does not rebuild every series at the same size.
  const handle = useRef<ECharts | null>(null);
  const plotWidth = useCallback(() => handle.current?.getWidth(), []);
  const plotHeight = useCallback(() => handle.current?.getHeight(), []);
  // Drag-to-zoom (ChartZoom.tsx). Zoomed, the marks outside the window leave the chart (`shown`);
  // the frontier and effort lines still come from every mark and are clipped at the plot's edge.
  const gestureHint = useId();
  const selection = context.menu?.selection;
  const zoom = useChartZoom({
    handle,
    host: wrapRef,
    scale,
    bare,
    pal,
    selection: selection?.band,
    onSelect: selectPoints,
  });
  const crop = bare && view.zoomBox && (scale !== "log" || view.zoomBox.x[0] > 0) ? view.zoomBox : undefined;
  const zoomFilter = crop ?? zoom.filter;
  const shown = useMemo(
    () => (zoomFilter ? pts.filter((p) => inBox(p.x, p.r.score, zoomFilter)) : pts),
    [pts, zoomFilter],
  );
  function selectPoints(box: ZoomBox, band: Band, x: number, y: number) {
    context.selectionMenu(
      shown.filter((p) => inBox(p.x, p.r.score, box)),
      band,
      x,
      y,
    );
  }
  // The drawn marks first; zoomed, then the ones outside the window (scatterOption steers labels off frontier segments that leave it).
  const placed = useMemo(
    () => (shown === pts ? pts : [...shown, ...pts.filter((p) => !shown.includes(p))]),
    [shown, pts],
  );
  const dots = useCallback(() => {
    const c = handle.current;
    if (!c || c.isDisposed()) return undefined;
    try {
      return placed.map((p) => {
        const [x, y] = c.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [p.x, p.r.score]) as number[];
        return { x, y };
      });
    } catch {
      return undefined;
    }
  }, [placed]);
  const hlItems = hl?.items;
  const highlight = useMemo<Highlight | undefined>(
    () => (hlItems?.length ? starTags({ items: hlItems, guides: view.guides !== false }) : undefined),
    [hlItems, view.guides],
  );
  const starHot = useHotStar();
  // Easter egg (Konami code): marks off the frontier drop to the x-axis. See GravityLayer.
  const gravity = useGravity() && !!view.frontier;
  const fallen = useMemo(() => {
    if (!gravity) return undefined;
    const on = new Set(frontier.map((p) => p.r.variant.id));
    return new Set(pts.filter((p) => !on.has(p.r.variant.id)).map((p) => p.r.variant.id));
  }, [gravity, pts, frontier]);
  // Where each label landed after the layout ran, so draw() can join a label that was nudged off its dot back to it.
  const labelAt = useRef(new Map<string, LabelSpot>());
  const onLabel = useCallback((id: string, at: LabelSpot | null) => {
    if (at) labelAt.current.set(id, at);
    else labelAt.current.delete(id);
  }, []);
  const zoomRange = useMemo(() => (crop ? padBox(crop, scale) : zoom.range), [crop, scale, zoom.range]);
  // ECharts can visit the same marks in a different order after a zoom. Keep the page's
  // collision choices until the editor changes the data, typography, dimensions or label budget.
  const layoutKey = (w: number, h: number, fraction?: number) =>
    JSON.stringify([
      w,
      h,
      fraction,
      scale,
      view.labelScale,
      view.frontier,
      view.links,
      view.text,
      pal.fonts?.sans,
      textSize(pal),
      hlItems,
      shown.map((p) => [p.r.variant.id, p.x, p.r.score]),
    ]);
  const originalLabels =
    props.pageLayout &&
    !view.names &&
    !split &&
    props.pageLayout.key === layoutKey(props.shot?.width ?? plotW, height, view.nameFraction)
      ? props.pageLayout.labels
      : undefined;
  const onGeometry = useRef(props.onGeometry);
  useEffect(() => {
    onGeometry.current = props.onGeometry;
  });
  // Each new option lays its labels out afresh: a label that is no longer shown (or a dot that moved) must not keep its old
  // spot, or a leader line runs from the dot to empty space.
  // `dots` only reads the chart handle later, when ECharts runs the label layout (never while this renders).
  // The "Model names" slider keeps a share of the names that had room, best score first: the layout counts them
  // (`nameStats`), and the chart's settings read the count by anchor.
  const namesKey = bare ? undefined : (anchor ?? exportName),
    share = nameShare(view.density),
    nameStats = useRef({ fit: 0 });
  const [namesFit, setNamesFit] = useState<number>();
  const nameLimit = share < 1 && namesFit !== undefined ? keptNames(share, namesFit) : undefined;
  const hasTitle = !!title;
  const nameGrid = useCallback(() => gridRect(handle.current), []);
  const option = useMemo<EChartsOption>(() => {
    // The layout below writes names as ECharts places them, so it starts from none.
    // eslint-disable-next-line react-hooks/refs
    labelAt.current.clear();
    // eslint-disable-next-line react-hooks/refs
    return scatterOption({
      axis,
      pts: shown,
      labs,
      better,
      xName,
      xShort,
      scale,
      formatX,
      view,
      pal,
      narrow,
      tight,
      hasTitle,
      width: plotWidth,
      height: plotHeight,
      dots,
      onLabel,
      originalLabels,
      highlight,
      fallen,
      nameLimit,
      // eslint-disable-next-line react-hooks/refs
      nameStats: nameStats.current,
      nameGrid,
      zoom: zoomRange ? { range: zoomRange, context: pts } : undefined,
    });
  }, [
    axis,
    shown,
    pts,
    zoomRange,
    labs,
    better,
    view,
    narrow,
    tight,
    xName,
    xShort,
    scale,
    formatX,
    hasTitle,
    pal,
    plotWidth,
    plotHeight,
    dots,
    onLabel,
    originalLabels,
    highlight,
    fallen,
    nameLimit,
    nameGrid,
  ]);
  const [hover, setHover] = useState<ScatterPoint | null>(null),
    [pinned, setPinned] = useState<ScatterPoint | null>(null);
  // Clicking a mark toggles that exact effort's highlight (several efforts per model are allowed).
  const pick = useRef<(p: ScatterPoint) => void>(() => {});
  // A touch screen reads the card on the first tap and stars on the second (or from the card's own star); a mouse click stars at once.
  useEffect(() => {
    pick.current = (p) => {
      setPinned((cur) => (cur?.r.variant.id === p.r.variant.id ? null : p));
      if (hl && (!window.matchMedia("(pointer: coarse)").matches || pinned?.r.variant.id === p.r.variant.id))
        toggleStar(hl, pts, p);
    };
  }, [hl, pts, pinned]);
  // Rebuild series so mark traversal follows the new label priority after slider/filter changes.
  // Merge mode retains the previous graphic order even when the data array is reordered.
  // The chart library arrives after the first render; the label pass below has to run again once it has.
  const [mounted, setMounted] = useState(0);
  const { ref, chart } = useEChart(
    option,
    [option],
    (c) => {
      handle.current = c;
      setMounted((n) => n + 1);
      c.on("click", (e) => {
        const d = pointOf(e.data);
        if (d) pick.current(d);
      });
      c.on("mouseover", (e) => {
        const d = pointOf(e.data);
        if (d) setHover(d);
      });
      c.on("mouseout", () => setHover(null));
      c.getZr().on("click", (e) => {
        if (!e.target) setPinned(null);
      });
      c.on("contextmenu", (e) => {
        const d = pointOf(e.data);
        const event = e.event?.event as MouseEvent | undefined;
        if (d && event) {
          event.preventDefault();
          event.stopPropagation();
          contextPick.current(d, event.clientX, event.clientY);
        }
      });
    },
    true,
  );
  const expand = useChartExpand(exportName);
  // The phone chart (touch/TouchChart.tsx) answers touches itself, from a layer over the plot.
  const { t: touch, surface: touchSurface } = useTouchChart({
    handle,
    host: wrapRef,
    scale,
    bare,
    pal,
    shown,
    zoom,
    visibility,
    hl,
    expand,
    pinned,
    onPin: setPinned,
    formatX,
    layout: `${plotW}|${plotH}|${JSON.stringify(zoomRange)}|${shown.length}`,
  });
  const touching = touch.on;
  // A touch has no mouseout: a tap anywhere outside the plot (page text, the title, another chart) closes the card, and a tap on the card itself or the plot is the chart's own.
  const open = !!(pinned || hover);
  useEffect(() => {
    if (!open || touching) return;
    const away = (e: PointerEvent) => {
      const el = ref.current;
      if (el && e.target instanceof Node && !el.contains(e.target)) {
        setPinned(null);
        setHover(null);
      }
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open, ref, touching]);

  useEffect(() => {
    if (chartRef) chartRef.current = chart.current;
  });
  // After each layout (a new option, a resize, a theme's new chart): how many names had room.
  useEffect(() => {
    const c = chart.current;
    if (!c || c.isDisposed()) return;
    const read = () => {
      // A time axis names models without this layout, so its slider stays a share of the models.
      if (scale === "time") {
        if (namesKey) reportChartNames(namesKey, undefined);
        return;
      }
      // Stars name only the starred models; the count stays as it was.
      if (highlight || view.nameFraction != null) return;
      const { fit } = nameStats.current;
      setNamesFit(fit);
      if (namesKey) reportChartNames(namesKey, fit);
    };
    c.on("finished", read);
    // Without animation the first layout can finish synchronously, before this listener is attached.
    const frame = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? requestAnimationFrame(read)
      : undefined;
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      if (!c.isDisposed()) c.off("finished", read);
    };
  }, [chart, option, mounted, scale, highlight, view.nameFraction, namesKey]);
  // The screenshot editor opens from the toolbar, or from a link (`xe` on this chart's own `c=`), and closing it leaves the page as it was.
  const [editor, setEditor] = useState<(EditorState & { viewOnly?: boolean; pageLayout?: PageLayout }) | null>(null);
  useEffect(() => {
    if (bare || !anchor) return;
    const raf = requestAnimationFrame(() => {
      const url = new URL(window.location.href);
      const state = url.searchParams.get("c") === anchor ? decodeEditor(url.searchParams.get("xe")) : null;
      if (state) setEditor({ ...state, viewOnly: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [bare, anchor]);
  const openEditor = () => {
    // Match the rendered plot, including expanded charts and a drag-zoom. Keep page density unchanged.
    const size = clampSize(chart.current?.getWidth() ?? plotW, chart.current?.getHeight() ?? plotH);
    // The editor's names slider starts at the page's names: the models named, of all on the chart.
    const models = new Set(shown.map((p) => p.r.model.id)).size,
      model = new Map(shown.map((p) => [p.r.variant.id, p.r.model.id]));
    const named = new Set([...labelAt.current.keys()].flatMap((id) => model.get(id) ?? []));
    const nameFraction =
      highlight || !models ? 0 : (labelAt.current.size ? named.size : Math.ceil(share * models)) / models;
    // A tight plot has another right margin than the picture, so its label positions do not carry over.
    const pageLayout =
      labelAt.current.size && !tight
        ? { key: layoutKey(size.w, size.h, nameFraction), labels: new Map(labelAt.current) }
        : undefined;
    setEditor({
      ...size,
      pageLayout,
      view: { split: false, nameFraction, bestFirst: true, zoomBox: zoom.box ?? undefined },
    });
  };
  const closeEditor = () => {
    setEditor(null);
    const url = new URL(window.location.href);
    if (url.searchParams.has("xe")) {
      url.searchParams.delete("xe");
      window.history.replaceState(null, "", url.toString());
    }
  };

  // A long press on a touch screen sends a plain contextmenu event to the wrapper, which ECharts never matches to a mark,
  // so find the dot under (or near, for a fingertip) the press ourselves and open its menu instead of the chart's.
  const onContextMenu = (event: React.MouseEvent) => {
    const c = chart.current,
      box = event.currentTarget.getBoundingClientRect();
    if (c) {
      const x = event.clientX - box.left,
        y = event.clientY - box.top;
      let best: ScatterPoint | undefined,
        bestD = 22;
      for (const p of shown) {
        let px: number[];
        try {
          px = c.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [p.x, p.r.score]) as number[];
        } catch {
          continue;
        }
        const d = Math.hypot(px[0] - x, px[1] - y);
        if (Number.isFinite(d) && d < bestD) {
          best = p;
          bestD = d;
        }
      }
      if (best) {
        event.preventDefault();
        contextPick.current(best, event.clientX, event.clientY);
        return;
      }
    }
    context.onContextMenu(event);
  };

  // The point under the cursor, or the one a click pinned (a tap on touch screens), is drawn with crosshair guides and described in a corner card.
  const focus = useMemo(() => {
    const pick = hover ?? pinned ?? hotPick(shown, starHot);
    return pick ? (shown.find((p) => p.r.variant.id === pick.r.variant.id) ?? null) : null;
  }, [hover, pinned, shown, starHot]);
  const { layer: pathLayer, steps } = useModelPath({
    lineage: props.lineage,
    idle: props.lineageIdle,
    focus,
    shown,
    labs,
    pal,
    chart,
    dragging: zoom.dragging,
    layout: `${plotW}|${plotH}|${JSON.stringify(zoomRange)}`,
  });
  useGuides({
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
    zoomable: zoom.enabled,
    mounted,
    narrow,
    split,
    nameSize: view.labelScale,
    labelAt,
    onGeometry,
  });
  const fall = useGravityFall({
    fallen,
    pts,
    frontier,
    better,
    labs,
    pal,
    chart,
    layout: `${plotW}|${plotH}|${scale}`,
  });
  const morph = useScaleMorph({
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
  });
  const onFrontierIds = useMemo(() => new Set(frontier.map((p) => p.r.variant.id)), [frontier]);
  const getHtml = () =>
    scatterEmbed({
      name: exportName,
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
      placed: labelAt.current.size ? [...labelAt.current.keys()] : undefined,
      share,
    });
  const keyChart: KeyChart = {
    bare: !!bare,
    anchor,
    exportName,
    labs,
    pal,
    better,
    pts,
    shown,
    chartPoints,
    allPoints,
    canTrim,
    trimmed,
    visibility,
    view,
    onView: props.onView,
    hl,
    frontier,
    plotW,
    plotH,
    chart,
    wrap: wrapRef,
    labelAt,
    hover,
    pinned,
  };
  return (
    <ChartKeyProvider chart={keyChart}>
      {expand.backdrop}
      <div
        ref={wrapRef}
        id={bare ? undefined : anchor}
        className={`${bare ? "" : "max-sm:-mx-4 "}scroll-mt-20 ${expand.expanded ? "chart-expanded" : ""}`}
        role={expand.expanded ? "dialog" : undefined}
        aria-modal={expand.expanded || undefined}
        aria-label={expand.expanded ? exportName : undefined}
      >
        {/* Untitled charts (gallery panels) float their controls over the plot's empty top margin. On a phone the controls wrap to two rows, so they take their own room above the plot instead of covering its axis name. */}
        {!bare && (
          <StarScope pts={pts} drawn={shown} better={better} xName={xShort ?? xName}>
            <div
              className={`chart-toolbar flex flex-wrap items-center justify-between gap-x-4 gap-y-1 max-sm:px-4 min-h-8 ${title || expand.expanded ? "mb-1" : "max-sm:mb-1 sm:-mb-8 relative z-10 sm:pointer-events-none"}`}
            >
              <div className="min-w-0">
                {title ?? (expand.expanded && <h2 className="text-[22px]">{exportName}</h2>)}
                <StarList />
              </div>
              <div className="flex items-center gap-1 ml-auto pointer-events-auto">
                <StarMenu label={exportName} />
                <ChartKeyToolbar />
                {actions}
                <ChartShare
                  ref={exportControl}
                  link={
                    anchor
                      ? { id: anchor, name: exportName, params: { ...effectiveLinkParams, hidden: visibility.hidden } }
                      : undefined
                  }
                  name={exportName}
                  frame
                  onEdit={anchor ? openEditor : undefined}
                  getHtml={getHtml}
                  getSvg={() => chart.current?.renderToSVGString()}
                  getRows={() =>
                    pts.map((p) => ({
                      rank: p.r.rank,
                      model: p.r.model.name,
                      effort: p.r.variant.effort,
                      score: +p.r.score.toFixed(2),
                      lab: p.r.model.labId,
                      [xName]: +(p.raw ?? p.x).toFixed(4),
                      on_frontier: onFrontierIds.has(p.r.variant.id),
                      ...extraRows?.(p),
                    }))
                  }
                />
                {expand.button}
              </div>
            </div>
          </StarScope>
        )}
        <div className={`relative ${expand.expanded ? "flex-1 min-h-0" : ""}`} style={zoom.surface}>
          {zoom.enabled && (
            <span id={gestureHint} className="sr-only">
              {touching
                ? "Swipe across the chart to select models. Pinch to zoom."
                : "Drag to zoom. Hold Control, Command or Shift and drag to select models."}
            </span>
          )}
          <div
            ref={ref}
            role="img"
            aria-label={aria}
            aria-describedby={zoom.enabled ? gestureHint : undefined}
            data-points={shown
              .map((p) => p.r.variant.id)
              .sort()
              .join(",")}
            data-zoomed={zoom.enabled ? String(zoom.zoomed) : undefined}
            tabIndex={0}
            onContextMenu={onContextMenu}
            onKeyDown={context.onKeyDown}
            style={{
              width: "100%",
              height: expand.expanded ? "100%" : bare ? height : Math.round(height * (pal.size?.height ?? 1)),
              overflow: "hidden",
              position: "relative",
              isolation: "isolate",
              visibility: split ? "hidden" : undefined,
            }}
          />
          {!bare && !fallen?.size && (
            <RankingSpotlight
              chart={chart}
              points={shown}
              labs={labs}
              pal={pal}
              links={view.links}
              dotScale={view.dotScale}
            />
          )}
          {split && props.shot && (
            <div className="absolute inset-0">
              <SplitPlot
                pts={shown}
                labs={labs}
                better={better}
                scale={scale === "log" ? "log" : "linear"}
                view={view}
                formatX={formatX}
                formatValue={formatValue}
                xName={xName}
                starred={hlItems}
                width={props.shot.width}
                height={height}
                svgRef={props.shot.svg}
              />
            </div>
          )}
          {morph.layer && <ScaleMorphLayer key={morph.layer.run} {...morph.layer} onDone={morph.done} />}
          {fall && !!fallen?.size && (
            <GravityLayer
              key={fall.run}
              dots={fall.dots}
              width={fall.width}
              height={fall.height}
              floor={fall.floor}
              left={fall.left}
              right={fall.right}
              stroke={pal.bg}
            />
          )}
          <ChartKeyEmpty empty={!pts.length} />
          {/* The editor's copy sits inside the page chart's key: its hover legend stays on the page. */}
          {!bare && <ChartKeyPlot corner={!touching} />}
          <svg
            ref={pathLayer}
            aria-hidden="true"
            className="absolute inset-0 z-[5] pointer-events-none"
            width="100%"
            height="100%"
          />
          {zoom.overlay}
          {touching && <TouchLayer t={touch} surface={touchSurface} />}
          {!split && !touching && focus && !zoom.dragging && !selection && (
            <PointCard
              history={props.lineageOnCard ? steps : undefined}
              previous={
                props.lineageOnCard && steps.at(-1)?.r.variant.effort === focus.r.variant.effort
                  ? steps.at(-1)
                  : undefined
              }
              mark={() => {
                try {
                  const [x, y] = chart.current?.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [
                    focus.x,
                    focus.r.score,
                  ]) as number[];
                  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : undefined;
                } catch {
                  return undefined;
                }
              }}
              point={focus}
              labs={labs}
              pal={pal}
              onFrontier={view.frontier && onFrontierIds.has(focus.r.variant.id)}
              format={formatValue ?? formatX}
              unit={xUnit}
              extra={
                [tooltipExtra?.(focus), focus.r.speedTier ? ` · ${speedTierNote(focus.r)}` : ""]
                  .filter(Boolean)
                  .join("") || undefined
              }
              xLabel={xShort ?? xName}
              onClose={pinned && !hover ? () => setPinned(null) : undefined}
            />
          )}
        </div>
        {touching && <TouchLabs t={touch} />}
        {!bare && zoom.box && (
          <div className="mt-1 flex flex-wrap items-baseline gap-x-4 gap-y-0.5 max-sm:px-4 pr-16">
            {zoom.controls}
            <p className="cap" role="status">
              Zoomed to {formatX(zoom.box.x[0])} to {formatX(zoom.box.x[1])}, {axis.name.toLowerCase()}{" "}
              {axis.format(zoom.box.y[0])} to {axis.format(zoom.box.y[1])}:{" "}
              {new Set(shown.map((p) => p.r.model.id)).size} of {new Set(pts.map((p) => p.r.model.id)).size} models.{" "}
              <button type="button" className="underline hover:text-ink" onClick={zoom.reset}>
                Show all
              </button>
            </p>
          </div>
        )}
        {touching && (
          <TouchDock
            t={touch}
            surface={touchSurface}
            facts={
              pinned && (
                <PointCard
                  docked
                  point={pinned}
                  labs={labs}
                  pal={pal}
                  onFrontier={false}
                  format={formatValue ?? formatX}
                  unit={xUnit}
                  extra={tooltipExtra?.(pinned)}
                  xLabel={xShort ?? xName}
                />
              )
            }
          />
        )}
        {!bare && (
          <ChartContextMenu
            selectable
            exportControl={exportControl}
            state={context.menu}
            close={context.close}
            name={exportName}
            points={pts}
            visibility={visibility}
            chart={chart}
            wrap={wrapRef}
            expanded={expand.expanded}
            anchor={anchor}
          />
        )}
        {editor && (
          <ExportEditor
            name={exportName}
            initial={editor}
            viewOnly={editor.viewOnly}
            defaultScale={defaultScale === "log" ? "log" : "linear"}
            base={view}
            showScale={defaultScale !== "time"}
            onClose={closeEditor}
            splittable={!!props.splittable && defaultScale !== "time"}
            link={(xe) =>
              chartLinkUrl(
                window.location.href,
                anchor ?? exportName,
                {
                  ...effectiveLinkParams,
                  hidden: visibility.hidden,
                  extra: { ...effectiveLinkParams.extra, xe: encodeEditor(xe) },
                },
                hl ?? undefined,
              ).toString()
            }
            marks={{
              highlighted: hl ? (id) => featuredPoints(pts, hl.items).some((p) => p.r.variant.id === id) : undefined,
              highlight: hl
                ? (id) => {
                    const p = pts.find((q) => q.r.variant.id === id);
                    if (p) toggleStar(hl, pts, p);
                  }
                : undefined,
              hide: (id, wholeModel) => {
                const p = pts.find((q) => q.r.variant.id === id);
                if (p) visibility.hide(p, wholeModel);
              },
            }}
            tools={
              <>
                <StarScope pts={pts} drawn={shown} better={better} xName={xShort ?? xName}>
                  <StarMenu label={exportName} />
                </StarScope>
                <ChartKeyToolbar />
                {props.settings ?? actions}
              </>
            }
            plot={(v, h, ref, shot) => (
              <ScoreScatter
                {...props}
                bare
                pageLayout={editor.pageLayout}
                view={v}
                height={h}
                chartRef={ref}
                shot={shot}
                onGeometry={shot.onGeometry}
              />
            )}
          />
        )}
      </div>
    </ChartKeyProvider>
  );
}
