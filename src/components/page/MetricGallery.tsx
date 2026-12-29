"use client";
import { hashAnchor } from "@/lib/hash-anchor";
import { useCallback, useEffect, useMemo, useState } from "react";
import { IconArrowDown, IconArrowUp, IconEye, IconEyeOff } from "@tabler/icons-react";
import { T3_MIN_USERS, taskMetricOptions, timeSourceOf, type TaskMetricSource } from "@/data/task-metrics";
import { speedTierLegend } from "@/data/speed-tiers";
import type { Snapshot, Lab } from "@/data/types";
import type { IndexConfig, IndexResult, RankedVariant } from "@/engine";
import {
  formulaInputs,
  metricPanels,
  pickPoints,
  speedChart,
  type FormulaInputs,
  type MetricChart,
} from "@/lib/metrics";
import { linkedFormula, useFormulaChart } from "../chart/formula-chart";
import { useBarModelVisibility } from "../chart/bar-model-visibility";
import { MetricScatter } from "../chart/MetricScatter";
import { SpeedChart } from "../chart/SpeedChart";
import { ChartSettings } from "../chart/ChartSettings";
import { ChartMethod } from "../chart/ChartMethod";
import { toOwnerView, useScatterView, type OwnerView } from "../chart/scatter/view";
import type { GalleryMetric } from "../../../convex/validators";
import { arrangeMetrics } from "@/lib/gallery-layout";
import { MetricBars } from "../chart/MetricBars";
import { radarReady, StrengthsRadar } from "../chart/StrengthsRadar";
import { UsageStream } from "../chart/UsageStream";
import { usageData } from "@/lib/usage-stream";
import { anchorOf, useHashTarget } from "../chart/ChartLink";
import { contendersOf, metricSummary, strengthsSummary, type Summary } from "@/lib/metric-summary";
import { MetricSheet, type MetricRow } from "./MetricSheet";

import { linkedLabelScale } from "../chart/label-size";

type SharedSettings = Omit<
  React.ComponentProps<typeof ChartSettings>,
  "label" | "mode" | "onChange" | "view" | "onView" | "defaultScale" | "anchor"
>;

/** Collapsed-by-default metric charts for a profile page (AA-style gallery).
 *  Panels mount their chart only when first expanded. */
/** `ranked` is the full variant set; each panel picks best-effort or all efforts on its own. */

/** `benchmarks` + `config` (the index's weighted benchmarks and its config) enable the Strengths radar, placed after Time per task by default. */
export function MetricGallery({
  tiers,
  ranked,
  estimated,
  mode = "all",
  snapshot,
  labs,
  settings,
  anchorPrefix = "",
  timeSource: chosenTimeSource,
  onTimeSourceChange,
  benchmarks,
  config,
  strengths,
  layout,
  editing,
  onLayout,
}: {
  /** What Strengths draws when the index itself has too few axes: AA's composite, drawn as its evaluations. */ strengths?: {
    ranked: RankedVariant[];
    benchmarks: NonNullable<typeof benchmarks>;
    config: NonNullable<typeof config>;
  };
  ranked: RankedVariant[];
  /** Unranked models with an estimated score, for the release-date chart (IndexResult.estimated). */ estimated?: RankedVariant[];
  /** Time per task and Output speed: the rows with speed tiers, and the control that picks them. */ tiers?: {
    ranked: RankedVariant[];
    settings?: SharedSettings["speedTiers"];
  };
  mode?: "all" | "best";
  snapshot: Snapshot;
  labs: Lab[];
  settings?: SharedSettings;
  anchorPrefix?: string;
  timeSource?: TaskMetricSource;
  onTimeSourceChange?: (source: TaskMetricSource) => void;
  benchmarks?: IndexResult["benchmarks"];
  config?: IndexConfig;
  /** Owner's saved order/visibility/defaults. */ layout?: GalleryMetric[];
  /** Owner edit mode: every metric listed with controls; changes go to `onLayout`. */ editing?: boolean;
  onLayout?: (layout: GalleryMetric[]) => void;
}) {
  const timeSource = timeSourceOf(snapshot, chosenTimeSource, ranked);
  const metricList = useMemo(
    () => metricPanels(snapshot, ranked, timeSource, estimated),
    [snapshot, ranked, timeSource, estimated],
  );
  const inputs = formulaInputs(snapshot, ranked, timeSource, metricList);
  const radar = useMemo(
      () => strengths ?? (benchmarks && config ? { ranked, benchmarks, config } : undefined),
      [strengths, benchmarks, config, ranked],
    ),
    radarBenchmarks = radar?.benchmarks;
  const hasStrengths = !!(radarBenchmarks && radarReady(radarBenchmarks));
  const all = useMemo(() => {
    const list: { id: string; title: string; desc: string; open?: boolean }[] = metricList.map((p) => ({
      id: p.id,
      title: p.title,
      desc: p.desc,
      open: p.open,
    }));
    if (hasStrengths) {
      const at = list.findIndex((p) => p.id === "tpt") + 1;
      list.splice(at, 0, {
        id: "strengths",
        title: "Strengths",
        desc: `each model's shape across the ${radarBenchmarks!.length} benchmarks in this index`,
      });
    }
    return list;
  }, [metricList, hasStrengths, radarBenchmarks]);
  // What each card shows, from the same points its chart draws: built once per data change, not per render. The owner's edit view lists Panels and needs none.
  const summaries = useMemo(() => {
    if (editing) return null;
    const contenders = contendersOf(ranked),
      map = new Map<string, Summary>();
    for (const m of metricList) {
      const s = metricSummary(
        {
          id: m.id,
          title: m.title,
          chart: m.chart,
          speed: m.speed,
          rows: (tierable(m.id, m.speed, timeSource) && tiers?.ranked) || ranked,
        },
        mode,
        snapshot,
        contenders,
      );
      if (s) map.set(m.id, s);
    }
    const strong = hasStrengths && radar ? strengthsSummary(radar, snapshot) : null;
    if (strong) map.set("strengths", strong);
    return map;
  }, [editing, metricList, ranked, tiers?.ranked, timeSource, mode, snapshot, hasStrengths, radar]);
  const arranged = arrangeMetrics(all, layout);
  if (!arranged.length) return null;
  const current = (): GalleryMetric[] =>
    arranged.map((p) => ({
      id: p.id,
      ...(p.hidden ? { hidden: true } : {}),
      ...(p.entry?.open !== undefined || p.open !== !!all.find((x) => x.id === p.id)?.open ? { open: p.open } : {}),
      ...(p.entry?.view ? { view: p.entry.view } : {}),
    }));
  const patch = (id: string, change: Partial<GalleryMetric>) =>
    onLayout?.(current().map((e) => (e.id === id ? { ...e, ...change } : e)));
  const move = (id: string, d: number) => {
    const l = current(),
      i = l.findIndex((e) => e.id === id),
      j = i + d;
    if (j < 0 || j >= l.length) return;
    [l[i], l[j]] = [l[j], l[i]];
    onLayout?.(l);
  };
  const shown = editing ? arranged : arranged.filter((p) => !p.hidden);
  const rows = shown.map((p, i) => {
    const anchor = `${anchorPrefix}${anchorOf(p.title)}`;
    const chart = metricList.find((m) => m.id === p.id);
    const tools = editing && (
      <span className="metric-tools" onClick={(e) => e.preventDefault()}>
        <button type="button" className="edit-btn" onClick={() => patch(p.id, { hidden: !p.hidden })}>
          {p.hidden ? <IconEye size={15} /> : <IconEyeOff size={15} />}
          {p.hidden ? "Show" : "Hide"}
        </button>
        <button
          type="button"
          className="edit-icon"
          aria-label={`Move ${p.title} up`}
          title="Move up"
          disabled={i === 0}
          onClick={() => move(p.id, -1)}
        >
          <IconArrowUp size={16} />
        </button>
        <button
          type="button"
          className="edit-icon"
          aria-label={`Move ${p.title} down`}
          title="Move down"
          disabled={i === shown.length - 1}
          onClick={() => move(p.id, 1)}
        >
          <IconArrowDown size={16} />
        </button>
      </span>
    );
    const scatterBody =
      p.id === "strengths" ? (
        <div id={anchor} className="scroll-mt-20">
          <StrengthsRadar
            ranked={radar!.ranked}
            benchmarks={radar!.benchmarks}
            labs={labs}
            snapshot={snapshot}
            config={radar!.config}
          />
        </div>
      ) : (
        chart && (
          <GalleryChart
            speedTiers={tierable(p.id, chart.speed, timeSource) ? tiers?.settings : undefined}
            tiered={tierable(p.id, chart.speed, timeSource) ? tiers?.ranked : undefined}
            inputs={inputs}
            id={p.id}
            anchor={anchor}
            title={p.title}
            chart={chart.chart}
            speed={chart.speed}
            ranked={ranked}
            defaultMode={mode}
            labs={labs}
            settings={settings}
            owner={p.entry?.view}
            onOwner={editing ? (view) => patch(p.id, { view }) : undefined}
            dataSource={
              p.id === "tpt" && onTimeSourceChange
                ? {
                    value: timeSource,
                    options: () => taskMetricOptions(snapshot, "time"),
                    onChange: onTimeSourceChange,
                  }
                : undefined
            }
          />
        )
      );
    // Usage opens as daily share over time (the Slopalytics view); the score-against-usage chart stays one click away.
    const body =
      p.id === "usage" && usageData(snapshot) ? (
        <UsageGallery snapshot={snapshot} labs={labs} scatter={scatterBody} />
      ) : (
        scatterBody
      );
    const tierLegend =
      chart && tierable(p.id, chart.speed, timeSource) && tiers ? speedTierLegend(tiers.ranked, "speed") : "";
    return {
      p,
      tools,
      body,
      anchor,
      desc: tierLegend ? `${p.desc}. ${tierLegend}` : p.desc,
      key: `${p.id}-${editing ? "edit" : p.open}`,
    };
  });
  // The owner's edit view stays a list of Panels: each row carries its show, hide, order and starts-open controls.
  if (editing)
    return (
      <div className="border-t hairline">
        <p className="cap py-2.5">
          Choose which metrics show, their order, and which start open. Chart settings you change here become the page
          default.
        </p>
        {rows.map((r) => (
          <Panel
            key={r.key}
            anchor={r.anchor}
            title={r.p.title}
            desc={r.desc}
            defaultOpen={r.p.open && !r.p.hidden}
            dim={r.p.hidden}
            tools={r.tools}
          >
            {r.body}
          </Panel>
        ))}
      </div>
    );
  const sheet: MetricRow[] = rows.map((r) => ({
    key: r.key,
    id: r.p.id,
    title: r.p.title,
    desc: r.desc,
    anchor: r.anchor,
    defaultOpen: !!r.p.open,
    body: r.body,
  }));
  // A metric with no summary has nothing to show (Strengths with too few axes): leave it out rather than hold a skeleton.
  const live = sheet.filter((r) => summaries!.has(r.id));
  if (!live.length) return null;
  return <MetricSheet rows={live} summaries={summaries!} snapshot={snapshot} labs={labs} />;
}

/** The panels a speed tier changes: output speed, and time per task where it is tokens over speed (a harness's measured run also holds tool time). */
export const tierable = (id: string, speed: boolean | undefined, timeSource: TaskMetricSource) =>
  !!speed || (id === "tpt" && timeSource === "aa");

/** Usage: daily share over time by default, with the score-against-usage chart behind a toggle. */
export function UsageGallery({
  snapshot,
  labs,
  scatter,
}: {
  snapshot: Snapshot;
  labs: Lab[];
  scatter: React.ReactNode;
}) {
  const [view, setView] = useState<"time" | "score">("time");
  const toggle = (
    <div className="seg whitespace-nowrap" role="group" aria-label="Usage chart">
      <button type="button" aria-pressed={view === "time"} onClick={() => setView("time")}>
        Over time
      </button>
      <button type="button" aria-pressed={view === "score"} onClick={() => setView("score")}>
        Score vs usage
      </button>
    </div>
  );
  return view === "time" ? (
    <UsageStream snapshot={snapshot} labs={labs} extra={toggle} />
  ) : (
    <div>
      <div className="flex justify-end mb-2 max-sm:px-4">{toggle}</div>
      {scatter}
    </div>
  );
}

/** One gallery chart with its own effort mode and display settings; shared index filters pass through. */
export function GalleryChart({
  id,
  anchor,
  title,
  chart,
  speed,
  ranked: indexRanked,
  tiered,
  speedTiers,
  defaultMode,
  labs,
  settings,
  dataSource,
  owner,
  onOwner,
  inputs,
  height,
  heading,
}: {
  /** The plot's height, where a layout sets it. */ height?: number;
  /** A heading drawn above the chart, beside its tools. */ heading?: React.ReactNode;
  tiered?: RankedVariant[];
  speedTiers?: SharedSettings["speedTiers"];
  inputs: FormulaInputs;
  id: string;
  anchor: string;
  title: string;
  chart?: MetricChart;
  speed?: boolean;
  ranked: RankedVariant[];
  defaultMode: "all" | "best";
  labs: Lab[];
  settings?: SharedSettings;
  dataSource?: React.ComponentProps<typeof ChartSettings>["dataSource"];
  owner?: OwnerView;
  onOwner?: (view: OwnerView) => void;
}) {
  const ranked = tiered ?? indexRanked;
  const [modeState, setModeState] = useState<"all" | "best">(owner?.mode ?? defaultMode);
  const mode = onOwner ? (owner?.mode ?? defaultMode) : modeState;
  const base = speed ? speedChart : chart;
  const defaultKind = base?.scale === "time" ? "scatter" : (base?.defaultKind ?? "scatter");
  const [savedView, setView] = useScatterView(
    `gallery-${id}`,
    defaultKind,
    base?.defaultFrontier ?? true,
    owner,
    onOwner ? (v) => onOwner(toOwnerView(v, owner?.mode)) : undefined,
  );
  // Advanced settings can swap the panel's metric for a custom formula.
  const formula = useFormulaChart(base, savedView, inputs, ranked),
    metric = formula.metric,
    view = formula.view;
  const setMode = (m: "all" | "best") => {
    if (onOwner) onOwner({ ...owner, mode: m });
    else setModeState(m);
  };
  const bars = view.kind === "bars" && metric?.scale !== "time";
  // Time per task can also be read one lab at a time, in a tall screenshot.
  const splittable = id === "tpt" && !formula.custom;
  // Real-use points (T3 Code) carry how many users stand behind them; Advanced can hide thin samples.
  const minUsers = view.minUsers;
  const keepUsers = useCallback(
    <P extends { users?: number }>(list: P[]) =>
      minUsers ? list.filter((p) => p.users == null || p.users >= minUsers) : list,
    [minUsers],
  );
  const rawMetricPoints = useMemo(() => metric?.points(ranked) ?? [], [metric, ranked]);
  const hasUsers = rawMetricPoints.some((p) => p.users != null);
  const allMetricPoints = useMemo(() => keepUsers(rawMetricPoints), [keepUsers, rawMetricPoints]);
  // Deep links carry the chart view (`cv=bars`, `cm=best|all`). Captured once per mount —
  // mirror effects may rewrite the URL before init effects run (and StrictMode mounts twice).
  const linked = useMemo(() => {
    if (typeof window === "undefined")
      return { linked: false } as {
        linked: boolean;
        cv?: string | null;
        cm?: string | null;
        cs?: string | null;
        labelScale?: number;
        allModels?: boolean;
        formula?: ReturnType<typeof linkedFormula>;
      };
    const url = new URL(window.location.href);
    return hashAnchor(url.hash) === anchor || url.searchParams.get("c") === anchor
      ? {
          linked: true,
          cv: url.searchParams.get("cv"),
          cm: url.searchParams.get("cm"),
          cs: url.searchParams.get("cs"),
          labelScale: linkedLabelScale(url.searchParams),
          allModels: url.searchParams.get("cf") === "all",
          formula: linkedFormula(url.searchParams),
        }
      : { linked: false };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Apply the linked view for this session only (localStorage defaults untouched).
  useEffect(() => {
    if (!linked.linked) return;
    const kind = linked.cv === "bars" || linked.cv === "scatter" ? linked.cv : defaultKind;
    setView(
      {
        ...savedView,
        ...linked.formula,
        ...(linked.allModels ? { allModels: true } : {}),
        ...(linked.labelScale != null ? { labelScale: linked.labelScale } : {}),
        kind: kind === "bars" && (linked.formula || base?.scale !== "time") ? "bars" : "scatter",
        kindChosen: true,
        ...((linked.formula || base?.scale === "log" || base?.logOk) && (linked.cs === "log" || linked.cs === "linear")
          ? { scale: linked.cs }
          : {}),
      },
      false,
    );
    // eslint-disable-next-line react-hooks/set-state-in-effect -- URL deep-link init
    if (linked.cm === "best" || linked.cm === "all") setMode(linked.cm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // While this panel is the linked chart, keep cv/cm in the URL in sync with the toggles.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (hashAnchor(url.hash) !== anchor && url.searchParams.get("c") !== anchor) return;
    const kind = bars ? "bars" : "scatter";
    if (kind !== defaultKind) url.searchParams.set("cv", kind);
    else url.searchParams.delete("cv");
    if (mode !== defaultMode) url.searchParams.set("cm", mode);
    else url.searchParams.delete("cm");
    if (!bars && formula.defaultScale && view.scale) url.searchParams.set("cs", view.scale);
    else if (bars || !formula.defaultScale) url.searchParams.delete("cs");
    for (const [key, value] of Object.entries(formula.link)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    window.history.replaceState(null, "", url.toString());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    bars,
    mode,
    anchor,
    defaultMode,
    defaultKind,
    formula.defaultScale,
    view.scale,
    formula.link.fx,
    formula.link.cf,
    formula.link.cb,
  ]);
  const kind = bars ? ("bars" as const) : ("scatter" as const);
  const linkParams = {
    cv: kind !== defaultKind ? kind : undefined,
    cm: mode !== defaultMode ? mode : undefined,
    cs: !bars && formula.defaultScale ? view.scale : undefined,
    extra: formula.link,
  };
  const pts = useMemo(
    () => (metric ? keepUsers(pickPoints(metric, ranked, mode)) : []),
    [metric, ranked, mode, keepUsers],
  );
  const barVisibility = useBarModelVisibility({
    metricPoints: allMetricPoints,
    points: pts,
    better: metric?.better ?? "higher",
    ranked,
    modelOptions: settings?.models,
  });
  const chartModelSettings = bars ? barVisibility.picker : {};
  const toggle = (
    <div className="seg" role="group" aria-label={`${title} chart type`}>
      <button
        type="button"
        aria-pressed={!bars}
        title="Score vs metric"
        onClick={() => setView({ ...savedView, kind: "scatter" })}
      >
        <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <circle cx="4" cy="11" r="1.6" />
          <circle cx="8" cy="6" r="1.6" />
          <circle cx="12.5" cy="4" r="1.6" />
          <circle cx="10" cy="10" r="1.6" />
        </svg>
      </button>
      <button
        type="button"
        aria-pressed={bars}
        title="Bar chart"
        onClick={() => setView({ ...savedView, kind: "bars" })}
      >
        <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <rect x="2" y="3" width="3" height="11" />
          <rect x="6.5" y="6" width="3" height="8" />
          <rect x="11" y="9" width="3" height="5" />
        </svg>
      </button>
    </div>
  );
  const actions = (
    <>
      {metric?.scale !== "time" && toggle}
      <ChartSettings
        anchor={anchor}
        defaultScale={formula.defaultScale}
        formula={formula.settings}
        dataSource={dataSource}
        minUsers={
          hasUsers
            ? { value: minUsers, floor: T3_MIN_USERS, onChange: (v) => setView({ ...savedView, minUsers: v }) }
            : undefined
        }
        label={title}
        mode={mode}
        onChange={setMode}
        view={savedView}
        onView={setView}
        {...settings}
        speedTiers={speedTiers}
        {...chartModelSettings}
      />
    </>
  );
  if (!metric) return null;
  const caption = formula.custom && (
    <p className="cap max-sm:px-4">
      {formula.caption}: <span className="mono text-ink-2">{formula.custom.source}</span>
    </p>
  );
  const head =
    heading || caption ? (
      <div className="min-w-0">
        {heading}
        {caption}
      </div>
    ) : undefined;
  if (formula.custom) {
    const name = `${title} (custom formula)`;
    if (bars)
      return (
        <MetricBars
          bestFirst
          labelScale={view.labelScale}
          pts={barVisibility.points}
          labs={labs}
          better={metric.better}
          xName={metric.xName}
          formatValue={metric.formatX}
          aria={`By model: ${formula.custom.source}`}
          title={head}
          height={height}
          actions={actions}
          exportName={name}
          anchor={anchor}
          linkParams={linkParams}
        />
      );
    return (
      <MetricScatter
        pts={pts}
        labs={labs}
        better={metric.better}
        xLabel=""
        xName={metric.xName}
        scale={metric.scale}
        formatX={metric.formatX}
        aria={metric.aria}
        view={view}
        title={head}
        height={height}
        actions={actions}
        exportName={name}
        anchor={anchor}
        linkParams={linkParams}
      />
    );
  }
  if (bars)
    return (
      <MetricBars
        labelScale={view.labelScale}
        pts={barVisibility.points}
        labs={labs}
        better={metric.better}
        xName={metric.xName}
        formatValue={metric.formatValue ?? metric.formatX}
        zoomAxis={metric.zoomAxis}
        aria={metric.aria.replace("Index score versus", "By model:")}
        title={head}
        height={height}
        actions={actions}
        exportName={title}
        anchor={anchor}
        linkParams={linkParams}
      />
    );
  if (speed)
    return (
      <SpeedChart
        pts={pts}
        labs={labs}
        view={view}
        title={head}
        height={height}
        actions={actions}
        anchor={anchor}
        linkParams={linkParams}
      />
    );
  return (
    <MetricScatter
      splittable={splittable}
      pts={pts}
      labs={labs}
      better={metric.better}
      xLabel={metric.xLabel}
      xName={metric.xName}
      scale={metric.scale}
      formatX={metric.formatX}
      formatValue={metric.formatValue}
      aria={metric.aria}
      view={view}
      title={head}
      height={height}
      actions={actions}
      exportName={title}
      anchor={anchor}
      linkParams={linkParams}
    />
  );
}

export function Panel({
  anchor,
  title,
  desc,
  defaultOpen,
  dim,
  tools,
  children,
}: {
  anchor: string;
  title: string;
  desc: string;
  defaultOpen?: boolean;
  dim?: boolean;
  tools?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(!!defaultOpen);
  const [mounted, setMounted] = useState(!!defaultOpen);
  // A deep link to a collapsed panel opens it.
  useHashTarget(anchor, () => {
    setOpen(true);
    setMounted(true);
  });
  return (
    <details
      className={`gallery-panel border-b hairline ${dim ? "is-dim" : ""}`}
      open={open}
      onToggle={(e) => {
        const o = e.currentTarget.open;
        setOpen(o);
        if (o) setMounted(true);
      }}
    >
      <summary className="disclosure flex flex-wrap items-baseline gap-x-4 gap-y-0.5 py-3.5 pr-6 relative select-none">
        <span className="gallery-title text-[15px] font-medium whitespace-nowrap">{title}</span>
        {/* What the metric is and where it comes from: behind the info icon, so the list reads as titles. The click must not toggle the panel. */}
        {desc && (
          <span className="self-center" onClick={(e) => e.preventDefault()}>
            <ChartMethod name={title.toLowerCase()}>
              <span>
                {desc.charAt(0).toUpperCase() + desc.slice(1)}
                {/[.!?]$/.test(desc) ? "" : "."}
              </span>
            </ChartMethod>
          </span>
        )}
        {tools}
      </summary>
      {mounted && <div className="pb-6">{children}</div>}
    </details>
  );
}
