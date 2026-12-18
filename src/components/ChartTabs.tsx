"use client";
import { startTransition, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { track } from "@/lib/analytics";
import { CostChart, type ChartsModel } from "./Builder";
import type { OwnerView } from "./chart/ScoreScatter";
import { ChartMethod } from "./chart/ChartMethod";
import { radarReady, StrengthsRadar } from "./chart/StrengthsRadar";
import { GalleryChart, tierable, UsageGallery } from "./page/MetricGallery";
import { hasSubscriptionPrices, taskMetricOptions } from "@/data/task-metrics";
import { speedTierLegend } from "@/data/speed-tiers";
import { effectiveBasis } from "@/data/subscription";
import { anchorOf, costChartFor, formulaInputs, metricPanels, type MetricPanel } from "@/lib/metrics";
import { contendersOf, metricSummary, strengthsSummary, type Summary } from "@/lib/metric-summary";
import { usageData } from "@/lib/usage-stream";

export interface Entry { id: string; title: string; desc: string; anchor: string; panel?: MetricPanel }

/** Every chart of the data page, cost first: a chart with nothing to summarize has nothing to draw, so it is left out. */
function useCharts(b: ChartsModel, pick?: (entries: Entry[]) => Entry[]) {
  const { snapshot, active, metricRanked, metricEstimated, costRanked, speedRanked, paretoMode, result, strengths } = b;
  const timeSource = result.timeSource;
  const basis = effectiveBasis(active.costBasis, hasSubscriptionPrices(snapshot));
  const panels = useMemo(() => metricPanels(snapshot, metricRanked, timeSource, metricEstimated), [snapshot, metricRanked, timeSource, metricEstimated]);
  const scoring = b.scoring ?? active;
  const radar = useMemo(() => strengths ?? { ranked: metricRanked, benchmarks: result.benchmarks, config: scoring }, [strengths, metricRanked, result.benchmarks, scoring]);
  const hasStrengths = radarReady(radar.benchmarks);
  const strong = useMemo(() => hasStrengths ? strengthsSummary(radar, snapshot) : null, [hasStrengths, radar, snapshot]);
  const summaries = useMemo(() => {
    const contenders = contendersOf(metricRanked), map = new Map<string, Summary>();
    const cost = metricSummary({ id: "cost", title: "Cost per task", chart: costChartFor(basis), rows: costRanked }, paretoMode, snapshot, contenders);
    if (cost) map.set("cost", cost);
    for (const p of panels) {
      const s = metricSummary({ id: p.id, title: p.title, chart: p.chart, speed: p.speed, rows: tierable(p.id, p.speed, timeSource) ? speedRanked : metricRanked }, paretoMode, snapshot, contenders);
      if (s) map.set(p.id, s);
    }
    if (strong) map.set("strengths", strong);
    return map;
  }, [panels, metricRanked, costRanked, speedRanked, basis, timeSource, paretoMode, snapshot, strong]);
  const entries = useMemo(() => {
    const list: Entry[] = [{ id: "cost", title: "Cost per task", desc: "", anchor: "cost" }, ...panels.map((p) => ({ id: p.id, title: p.title, desc: p.desc, anchor: anchorOf(p.title), panel: p }))];
    if (hasStrengths) list.splice(list.findIndex((e) => e.id === "tpt") + 1, 0, { id: "strengths", title: "Strengths", desc: `each model's shape across the ${radar.benchmarks.length} benchmarks in this index`, anchor: "strengths" });
    const drawn = list.filter((e) => e.id === "cost" || summaries.has(e.id));
    return pick ? pick(drawn) : drawn;
  }, [panels, hasStrengths, radar, summaries, pick]);
  return { entries, radar, panels, timeSource };
}
type Charts = ReturnType<typeof useCharts>;

/** The chart a link points at (`?c=latency` or `#latency`), if it is one of these. */
function linkedChart(entries: Entry[], resolve: (c: string) => string = (c) => c) {
  const url = new URL(window.location.href), want = url.searchParams.get("c") ?? decodeURIComponent(url.hash.slice(1));
  return want ? entries.find((e) => e.anchor === want || e.anchor === resolve(want) || e.id === resolve(want))?.id : undefined;
}

const sentence = (s: string) => (s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}${/[.!?]$/.test(s) ? "" : "."}` : "");
const TITLE = "text-[24px] max-sm:text-[22px]";

/**
 * The charts by name in one row, the chosen one drawn under it. A link to a chart (`?c=` or `#anchor`) opens on it, and following
 * one later switches to it. Arrow keys, Home and End move along the names. A profile page keeps the charts its owner shows, in their
 * order (`pick`), maps its older chart links (`resolve`) and opens each chart on the owner's saved view (`owners`).
 */
export function ChartTabs({ b, height, pick, resolve, owners }: { b: ChartsModel; height: number; pick?: (entries: Entry[]) => Entry[]; resolve?: (c: string) => string; owners?: Map<string, OwnerView> }) {
  const charts = useCharts(b, pick), { entries } = charts;
  const [chosen, setChosen] = useState(entries[0]?.id ?? "cost");
  // A link's chart, once the list is known (it depends on the data); then each hash change a link makes.
  const ids = entries.map((e) => e.id).join();
  useEffect(() => {
    const follow = () => { const id = linkedChart(entries, resolve); if (id) setChosen(id); };
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ids` stands for the entries
  }, [ids]);
  const value = entries.some((e) => e.id === chosen) ? chosen : entries[0]?.id;
  // From a laptop up the chosen chart's tools sit at the right end of this row (builder.css): the row keeps their width free.
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = row.current, panel = list?.parentElement?.querySelector("#chart-panel");
    if (!list || !panel) return;
    const sized = new ResizeObserver(() => fit());
    let tools: HTMLElement | null = null;
    const fit = () => { list.style.setProperty("--tools-w", `${tools ? Math.ceil(tools.getBoundingClientRect().width) + 24 : 0}px`); };
    const find = () => { const next = panel.querySelector<HTMLElement>("div:has(> .chart-share)"); if (next !== tools) { if (tools) sized.unobserve(tools); tools = next; if (tools) sized.observe(tools); } fit(); };
    const changed = new MutationObserver(find);
    changed.observe(panel, { childList: true, subtree: true });
    find();
    return () => { changed.disconnect(); sized.disconnect(); };
  }, [value]);
  const selectTab = (id: string) => {
    if (id !== value) track("chart_tab_changed", { tab: id });
    startTransition(() => setChosen(id));
  };
  const keys = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const n = entries.length, to = e.key === "ArrowRight" ? (i + 1) % n : e.key === "ArrowLeft" ? (i + n - 1) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    selectTab(entries[to].id);
    e.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="tab"]')[to]?.focus();
  };
  if (!value) return null;
  return <section className="dp-charts">
    <div ref={row} role="tablist" aria-label="Charts" className="chart-tabs">
      {entries.map((e, i) => <button key={e.id} type="button" role="tab" id={`chart-tab-${e.id}`} aria-selected={e.id === value} aria-controls="chart-panel" tabIndex={e.id === value ? 0 : -1} onClick={() => selectTab(e.id)} onKeyDown={(k) => keys(k, i)}>{e.title}</button>)}
    </div>
    <div id="chart-panel" role="tabpanel" aria-labelledby={`chart-tab-${value}`}><Chart key={value} b={b} charts={charts} entry={entries.find((e) => e.id === value)!} height={height} owner={owners?.get(value)} /></div>
  </section>;
}

/** One chart with its heading, tools and share menu. */
function Chart({ b, charts, entry, height, owner }: { b: ChartsModel; charts: Charts; entry: Entry; height: number; owner?: OwnerView }) {
  const { snapshot, active, update, metricRanked, speedRanked, paretoMode } = b;
  if (entry.id === "cost") return <CostChart b={b} height={height} titleClass={TITLE} />;
  const heading = <div className="flex items-center gap-1.5 min-w-0"><h2 className={TITLE}>{entry.title}</h2>{entry.desc && <ChartMethod name={entry.title.toLowerCase()}><span>{sentence(entry.desc)}</span></ChartMethod>}</div>;
  if (entry.id === "strengths") return <div id="strengths" className="scroll-mt-20"><div className="mb-3">{heading}</div><StrengthsRadar ranked={charts.radar.ranked} benchmarks={charts.radar.benchmarks} labs={snapshot.labs} snapshot={snapshot} config={charts.radar.config} /></div>;
  const panel = entry.panel!, tiered = tierable(panel.id, panel.speed, charts.timeSource);
  const legend = tiered ? speedTierLegend(speedRanked, "speed") : "";
  const chart = <GalleryChart id={panel.id} anchor={entry.anchor} title={entry.title} chart={panel.chart} speed={panel.speed} ranked={metricRanked} tiered={tiered ? speedRanked : undefined} speedTiers={tiered ? b.speedTiers : undefined}
    defaultMode={paretoMode} owner={owner} labs={snapshot.labs} settings={{ ...b.releaseProps, ...b.effortProps, ...b.modelPicker }} inputs={formulaInputs(snapshot, metricRanked, charts.timeSource, charts.panels)} height={height}
    dataSource={panel.id === "tpt" ? { value: charts.timeSource, options: taskMetricOptions(snapshot, "time"), onChange: (timeSource) => update({ ...active, timeSource }) } : undefined}
    heading={entry.id === "usage" ? undefined : <>{heading}{legend && <p className="cap">{legend}</p>}</>} />;
  // Usage opens as daily share over time; the score against usage chart is one click away.
  if (entry.id === "usage" && usageData(snapshot)) return <div><div className="mb-3">{heading}</div><UsageGallery snapshot={snapshot} labs={snapshot.labs} scatter={chart} /></div>;
  return chart;
}
