"use client";
import { RADAR_PARAM_KEYS } from "./chart/radar-view";
import { hashAnchor } from "@/lib/hash-anchor";
import { startTransition, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { track } from "@/lib/analytics";
import { CostChart, type ChartsModel } from "./Builder";
import type { OwnerView } from "./chart/ScoreScatter";
import { ChartMethod } from "./chart/ChartMethod";
import { radarReady, StrengthsRadar } from "./chart/StrengthsRadar";
import { GalleryChart, tierable, UsageGallery } from "./page/MetricGallery";
import { taskMetricOptions } from "@/data/task-metrics";
import { speedTierLegend } from "@/data/speed-tiers";
import { anchorOf, formulaInputs, metricPanels, type MetricPanel } from "@/lib/metrics";
import { usageData } from "@/lib/usage-stream";

export interface Entry {
  id: string;
  title: string;
  desc: string;
  anchor: string;
  panel?: MetricPanel;
}

/** Tabs need the available charts, not a summary of every point in each chart. */
function useCharts(b: ChartsModel, pick?: (entries: Entry[]) => Entry[]) {
  const { snapshot, active, metricRanked, metricEstimated, result, strengths } = b;
  const timeSource = result.timeSource;
  const panels = useMemo(
    () => metricPanels(snapshot, metricRanked, timeSource, metricEstimated),
    [snapshot, metricRanked, timeSource, metricEstimated],
  );
  const scoring = b.scoring ?? active;
  const composite = useMemo(() => strengths?.(), [strengths]);
  const radar = composite ?? { ranked: metricRanked, benchmarks: result.benchmarks, config: scoring };
  // Radar grouping always leaves at least three axes. Sibling scores fill missing values without adding models.
  const hasStrengths = radar.ranked.length > 0 && radarReady(radar.benchmarks);
  const axes = radar.benchmarks.length;
  const entries = useMemo(() => {
    const list: Entry[] = [
      { id: "cost", title: "Cost per task", desc: "", anchor: "cost" },
      ...panels
        .filter((p) => p.speed || p.chart)
        .map((p) => ({ id: p.id, title: p.title, desc: p.desc, anchor: anchorOf(p.title), panel: p })),
    ];
    if (hasStrengths)
      list.splice(list.findIndex((e) => e.id === "tpt") + 1, 0, {
        id: "strengths",
        title: "Strengths",
        desc: `each model's shape across the ${axes} benchmarks in this index`,
        anchor: "strengths",
      });
    return pick ? pick(list) : list;
  }, [panels, hasStrengths, axes, pick]);
  return { entries, radar, panels, timeSource };
}
type Charts = ReturnType<typeof useCharts>;

/** The chart a link points at (`?c=latency` or `#latency`), if it is one of these. */
function linkedChart(entries: Entry[], resolve: (c: string) => string = (c) => c) {
  const url = new URL(window.location.href);
  for (const want of [hashAnchor(url.hash), url.searchParams.get("c")]) {
    if (!want) continue;
    const id = resolve(want),
      hit = entries.find((e) => e.anchor === want || e.anchor === id || e.id === id);
    if (hit) return hit.id;
  }
}

const sentence = (s: string) => (s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}${/[.!?]$/.test(s) ? "" : "."}` : "");
const TITLE = "text-[24px] max-sm:text-[22px]";

/**
 * The charts by name in one row, the chosen one drawn under it. A link to a chart (`?c=` or `#anchor`) opens on it, and following
 * one later switches to it. Arrow keys, Home and End move along the names. A profile page keeps the charts its owner shows, in their
 * order (`pick`), maps its older chart links (`resolve`) and opens each chart on the owner's saved view (`owners`).
 */
export function ChartTabs({
  b,
  height,
  pick,
  resolve,
  owners,
  clientOnly,
}: {
  clientOnly?: boolean;
  b: ChartsModel;
  height: number;
  pick?: (entries: Entry[]) => Entry[];
  resolve?: (c: string) => string;
  owners?: Map<string, OwnerView>;
}) {
  const charts = useCharts(b, pick),
    { entries } = charts;
  // The Builder mounts after hydration. It can go straight to a shared chart. Profiles also render on the server.
  const [chosen, setChosen] = useState(
    () => (clientOnly ? linkedChart(entries, resolve) : undefined) ?? entries[0]?.id ?? "cost",
  );
  // A link's chart, once the list is known (it depends on the data); then each hash change a link makes.
  const ids = entries.map((e) => e.id).join();
  useEffect(() => {
    const follow = () => {
      const id = linkedChart(entries, resolve);
      if (id) setChosen(id);
    };
    follow();
    window.addEventListener("hashchange", follow);
    window.addEventListener("popstate", follow);
    return () => {
      window.removeEventListener("hashchange", follow);
      window.removeEventListener("popstate", follow);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ids` stands for the entries
  }, [ids]);
  const value = entries.some((e) => e.id === chosen) ? chosen : entries[0]?.id;
  // From a laptop up the chosen chart's tools sit at the right end of this row (builder.css): the row keeps their width free.
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = row.current,
      panel = list?.parentElement?.querySelector("#chart-panel");
    if (!list || !panel) return;
    let tools: HTMLElement | null = null;
    const sized = new ResizeObserver(([entry]) => {
      if (entry.target !== tools) return;
      const width = entry.borderBoxSize?.[0]?.inlineSize ?? tools.getBoundingClientRect().width;
      list.style.setProperty("--tools-w", `${Math.ceil(width) + 24}px`);
    });
    const find = () => {
      if (tools && panel.contains(tools)) return; // SVG updates leave the toolbar alone.
      sized.disconnect();
      tools = panel.querySelector<HTMLElement>("div:has(> .chart-share)");
      if (tools) sized.observe(tools, { box: "border-box" });
      else list.style.setProperty("--tools-w", "0px");
    };
    const changed = new MutationObserver(find);
    changed.observe(panel, { childList: true, subtree: true });
    find();
    return () => {
      changed.disconnect();
      sized.disconnect();
    };
  }, [value]);
  // Where the names slide sideways (the phone chart), the chosen one comes into view.
  useEffect(() => {
    const list = row.current,
      tab = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (list && tab && list.scrollWidth > list.clientWidth + 1)
      list.scrollTo({ left: tab.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2, behavior: "smooth" });
  }, [value]);
  // Only a deliberate tab change extends a shared link's history. Let the new chart mount
  // with its own settings first, so it neither inherits the old view nor scrolls like a page load.
  const requested = useRef<string | null>(null);
  useEffect(() => {
    if (requested.current !== value) return;
    requested.current = null;
    const anchor = entries.find((e) => e.id === value)?.anchor;
    if (!anchor) return;
    const url = new URL(window.location.href);
    for (const key of ["cv", "cm", "cs", "ls", "cf", "cb", "fx", "xe", "xs", "xv", ...RADAR_PARAM_KEYS])
      url.searchParams.delete(key);
    url.searchParams.set("c", anchor);
    url.hash = anchor;
    window.history.pushState(null, "", url);
  }, [entries, value]);
  const selectTab = (id: string) => {
    if (id === value) return;
    track("chart_tab_changed", { tab: id });
    requested.current = linkedChart(entries, resolve) ? id : null;
    startTransition(() => setChosen(id));
  };
  const keys = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const n = entries.length,
      to =
        e.key === "ArrowRight"
          ? (i + 1) % n
          : e.key === "ArrowLeft"
            ? (i + n - 1) % n
            : e.key === "Home"
              ? 0
              : e.key === "End"
                ? n - 1
                : -1;
    if (to < 0) return;
    e.preventDefault();
    selectTab(entries[to].id);
    e.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="tab"]')[to]?.focus();
  };
  if (!value) return null;
  return (
    <section className="dp-charts">
      <div ref={row} role="tablist" aria-label="Charts" className="chart-tabs">
        {entries.map((e, i) => (
          <button
            key={e.id}
            type="button"
            role="tab"
            id={`chart-tab-${e.id}`}
            aria-selected={e.id === value}
            aria-controls="chart-panel"
            tabIndex={e.id === value ? 0 : -1}
            onClick={() => selectTab(e.id)}
            onKeyDown={(k) => keys(k, i)}
          >
            {e.title}
          </button>
        ))}
      </div>
      <div id="chart-panel" role="tabpanel" aria-labelledby={`chart-tab-${value}`}>
        <Chart
          key={value}
          b={b}
          charts={charts}
          entry={entries.find((e) => e.id === value)!}
          height={height}
          owner={owners?.get(value)}
        />
      </div>
    </section>
  );
}

/** One chart with its heading, tools and share menu. */
function Chart({
  b,
  charts,
  entry,
  height,
  owner,
}: {
  b: ChartsModel;
  charts: Charts;
  entry: Entry;
  height: number;
  owner?: OwnerView;
}) {
  const { snapshot, active, update, metricRanked, speedRanked, paretoMode } = b;
  if (entry.id === "cost") return <CostChart b={b} height={height} titleClass={TITLE} />;
  const heading = (
    <div className="flex items-center gap-1.5 min-w-0">
      <h2 className={TITLE}>{entry.title}</h2>
      {entry.desc && (
        <ChartMethod name={entry.title.toLowerCase()}>
          <span>{sentence(entry.desc)}</span>
        </ChartMethod>
      )}
    </div>
  );
  if (entry.id === "strengths")
    return (
      <div id="strengths" className="scroll-mt-20">
        <div className="mb-3">{heading}</div>
        <StrengthsRadar
          ranked={charts.radar.ranked}
          benchmarks={charts.radar.benchmarks}
          labs={snapshot.labs}
          snapshot={snapshot}
          config={charts.radar.config}
        />
      </div>
    );
  const panel = entry.panel!,
    tiered = tierable(panel.id, panel.speed, charts.timeSource);
  const legend = tiered ? speedTierLegend(speedRanked, "speed") : "";
  const chart = (
    <GalleryChart
      id={panel.id}
      anchor={entry.anchor}
      title={entry.title}
      chart={panel.chart}
      speed={panel.speed}
      ranked={metricRanked}
      tiered={tiered ? speedRanked : undefined}
      speedTiers={tiered ? b.speedTiers : undefined}
      defaultMode={paretoMode}
      owner={owner}
      labs={snapshot.labs}
      settings={{ ...b.releaseProps, ...b.effortProps, ...b.modelPicker }}
      inputs={formulaInputs(snapshot, metricRanked, charts.timeSource, charts.panels)}
      height={height}
      dataSource={
        panel.id === "tpt"
          ? {
              value: charts.timeSource,
              options: () => taskMetricOptions(snapshot, "time"),
              onChange: (timeSource) => update({ ...active, timeSource }),
            }
          : undefined
      }
      heading={
        entry.id === "usage" ? undefined : (
          <>
            {heading}
            {legend && <p className="cap">{legend}</p>}
          </>
        )
      }
    />
  );
  // Usage opens as daily share over time; the score against usage chart is one click away.
  if (entry.id === "usage" && usageData(snapshot))
    return (
      <div>
        <div className="mb-3">{heading}</div>
        <UsageGallery snapshot={snapshot} labs={snapshot.labs} scatter={chart} />
      </div>
    );
  return chart;
}
