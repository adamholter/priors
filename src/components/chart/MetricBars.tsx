"use client";
import { RankingSpotlight } from "./RankingSpotlight";
import { useScoreAxis } from "./score-axis";
import { ChartShare, type ChartShareHandle } from "./ChartShare";
import type { EChartsOption } from "echarts";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Lab } from "@/data/types";
import { DARK_PALETTE, LIGHT_PALETTE, markColor, useChartPalette, useEChart } from "./echarts";
import { useHighlight } from "./highlight";
import { StarList, StarMenu, StarScope } from "./StarMenu";
import { toggleStar } from "./star-state";
import type { ScatterPoint } from "./scatter-option";
import { chartLabel } from "@/lib/metrics";
import { useChartGrid } from "@/lib/chart-grid-pref";
import { barsOption, compact, selectBars } from "./bars-option";
import { barsHtml, unitOf } from "./embed";
import type { ChartLinkParams } from "./ChartLink";
import { useChartExpand } from "./ChartExpand";
import { dimColor } from "./theme-tokens";
import { pointOf, featuredPoints, highlightedModels } from "./scatter-option";
import { ChartContextMenu, useChartContextMenu, useChartVisibility } from "./ChartContextMenu";
import { ChartUndo } from "./ChartKey";

import { labelScale as normalizeLabelScale } from "./label-size";

const value = (p: ScatterPoint) => p.raw ?? p.x;

/**
 * Vertical bars of one metric (Artificial Analysis style), best first. The caller's effort mode
 * applies: best mode shows one bar per model, all mode shows every effort. Capped at `limit`
 * points by index score so the axis stays readable.
 */
export function MetricBars({
  pts: allPoints,
  labs,
  better,
  xName: named,
  formatValue,
  height = 400,
  aria,
  title,
  actions,
  limit = 24,
  exportName,
  anchor,
  linkParams,
  labelScale,
  bestFirst,
  zoomAxis,
}: {
  /** Custom formulas: draw the best value first (descending when higher is better) rather than always ascending. */
  bestFirst?: boolean;
  zoomAxis?: boolean;
  pts: ScatterPoint[];
  labs: Lab[];
  better: "lower" | "higher";
  xName: string;
  formatValue: (x: number) => string;
  labelScale?: number;
  height?: number;
  aria: string;
  title?: ReactNode;
  actions?: ReactNode;
  limit?: number;
  exportName: string;
  anchor?: string;
  linkParams?: ChartLinkParams;
}) {
  // The metric's name may say its scatter is on a log scale; bars are always linear.
  const axis = useScoreAxis(),
    xName = named.replace(/, log| \(log\)/g, "");
  const wrap = useRef<HTMLDivElement>(null);
  const fontScale = normalizeLabelScale(labelScale);
  const effectiveLinkParams = { ...linkParams, ls: Math.round(fontScale * 100) };
  const visibility = useChartVisibility(allPoints, anchor ?? exportName, effectiveLinkParams),
    pts = visibility.points;
  const context = useChartContextMenu();
  const exportControl = useRef<ChartShareHandle>(null);
  const contextPick = useRef(context.pointMenu);
  useEffect(() => {
    contextPick.current = context.pointMenu;
  });
  const [width, setWidth] = useState<number>(),
    narrow = width !== undefined && width < 560;
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width / 8) * 8));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const expand = useChartExpand(exportName);
  const cap = Math.max(
    new Set(pts.map((p) => p.r.model.id)).size,
    expand.expanded ? (narrow ? 20 : Math.max(limit, 40)) : narrow ? Math.min(12, limit) : limit,
  );
  const pal = useChartPalette(),
    grid = useChartGrid(pal);
  const hl = useHighlight();
  const highlight = hl?.items;
  const bars = useMemo(() => {
    const ordered = selectBars(pts, better, cap, highlight);
    return bestFirst && better === "higher" ? ordered.reverse() : ordered;
  }, [pts, better, cap, highlight, bestFirst]);
  const option = useMemo<EChartsOption>(
    () =>
      barsOption({
        axis,
        bars,
        labs,
        xName,
        formatValue,
        pal,
        narrow,
        highlight,
        labelScale: fontScale,
        zoomAxis,
        width,
        height: Math.round(height * (pal.size?.height ?? 1)),
      }),
    [axis, bars, labs, xName, formatValue, narrow, pal, highlight, fontScale, width, height, zoomAxis],
  );
  const slots = useMemo(() => (option.series as { data: unknown[] }[])[0].data.map(pointOf), [option]);
  const pick = useRef<(p: ScatterPoint) => void>(() => {});
  useEffect(() => {
    pick.current = (p) => {
      if (hl) toggleStar(hl, pts, p);
    };
  }, [hl, pts]);
  const { ref, chart } = useEChart(option, [option], (c) => {
    c.on("click", (e) => {
      const d = pointOf(e.data);
      if (d) pick.current(d);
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
  });
  const getHtml = () => {
    const highlightItems = highlight ?? [],
      focusedModels = highlightedModels(highlightItems);
    const featured = new Set(featuredPoints(bars, highlightItems).map((p) => p.r.variant.id));
    return barsHtml({
      title: exportName,
      grid,
      labelScale: fontScale,
      yName: xName,
      yMin: (option.yAxis as { min?: number }).min,
      unit: unitOf(formatValue),
      highlight: highlightItems,
      bars: bars.map((p) => {
        const lab = labs.find((l) => l.id === p.r.model.labId),
          c = markColor(lab?.color, LIGHT_PALETTE, p.r.model.labId),
          d = markColor(lab?.color, DARK_PALETTE, p.r.model.labId);
        return {
          n: chartLabel(p.r),
          v: value(p),
          c,
          d,
          dc: dimColor(c, LIGHT_PALETTE),
          dd: dimColor(d, DARK_PALETTE),
          m: p.r.model.id,
          mn: p.r.model.name,
          id: p.r.variant.id,
          e: p.r.variant.effort,
          h: focusedModels.has(p.r.model.id),
          a: featured.has(p.r.variant.id),
          free: p.free,
          t: `<b>${chartLabel(p.r)}</b><div style="font-family:'JetBrains Mono',monospace;margin-top:4px">${p.free ? "free" : compact(formatValue)(value(p))} · ${axis.fit ? "" : "index "}${axis.format(p.r.score)}</div>`,
        };
      }),
    });
  };
  return (
    <>
      {expand.backdrop}
      <div
        ref={wrap}
        id={anchor}
        className={`max-sm:-mx-4 scroll-mt-20 ${expand.expanded ? "chart-expanded" : ""}`}
        role={expand.expanded ? "dialog" : undefined}
        aria-modal={expand.expanded || undefined}
        aria-label={expand.expanded ? exportName : undefined}
      >
        <StarScope pts={pts} better={better}>
          <div
            className={`chart-toolbar flex flex-wrap items-center justify-end gap-1 max-sm:px-4 min-h-8 ${title || expand.expanded ? "mb-1" : "max-sm:mb-1 sm:-mb-8 relative z-10 sm:pointer-events-none"}`}
          >
            {title || expand.expanded ? (
              <div className="min-w-0 mr-auto">
                {title ?? <h2 className="text-[22px]">{exportName}</h2>}
                <StarList />
              </div>
            ) : (
              <div className="min-w-0 mr-auto">
                <StarList />
              </div>
            )}
            <div className="flex items-center gap-1 pointer-events-auto">
              <StarMenu label={exportName} />
              <ChartUndo visibility={visibility} />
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
                getHtml={getHtml}
                getSvg={() => chart.current?.renderToSVGString()}
                getRows={() =>
                  bars.map((p, i) => ({
                    rank: i + 1,
                    model: p.r.model.name,
                    effort: p.r.variant.effort,
                    [xName]: +value(p).toFixed(4),
                    index_score: +p.r.score.toFixed(2),
                  }))
                }
              />
              {expand.button}
            </div>
          </div>
        </StarScope>
        <div className={expand.expanded ? "relative flex-1 min-h-0" : "relative"}>
          <div
            ref={ref}
            role="img"
            aria-label={aria}
            tabIndex={0}
            onContextMenu={context.onContextMenu}
            onKeyDown={context.onKeyDown}
            style={{
              width: "100%",
              height: expand.expanded ? "100%" : Math.round(height * (pal.size?.height ?? 1)),
              overflow: "hidden",
              position: "relative",
              isolation: "isolate",
            }}
          />
          <RankingSpotlight chart={chart} points={bars} labs={labs} pal={pal} bars={slots} />
        </div>
        <ChartContextMenu
          exportControl={exportControl}
          state={context.menu}
          close={context.close}
          name={exportName}
          points={bars}
          visibility={visibility}
          chart={chart}
          wrap={wrap}
          expanded={expand.expanded}
          anchor={anchor}
        />
      </div>
    </>
  );
}
