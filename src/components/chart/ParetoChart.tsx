"use client";
import { startTransition, useEffect, useMemo, useOptimistic, useState, type ReactNode } from "react";
import { ChartMethod } from "./ChartMethod";
import { hashAnchor } from "@/lib/hash-anchor";
import { MetricBars } from "./MetricBars";
import type { Lab } from "@/data/types";
import { subscriptionShare, type RankedVariant } from "@/engine";
import type { ScatterView } from "./scatter-option";
import { ScoreScatter } from "./ScoreScatter";
import { costChartFor, pickPoints, type FormulaInputs } from "@/lib/metrics";
import { linkedFormula, useFormulaChart, type FormulaSettings } from "./formula-chart";
import type { CostBasis } from "@/data/subscription";
import { speedTierLegend } from "@/data/speed-tiers";
import { ChartKeyReading } from "./ChartKey";
import { useBarModelVisibility, type BarModelPicker } from "./bar-model-visibility";

import { linkedLabelScale } from "./label-size";
import { lineageFinder } from "@/lib/model-lineage";
import { useModelPathsOn, useShiftHeld } from "@/lib/model-paths-egg";

export function variantLabel(r: RankedVariant) {
  if (r.variant.configuration && r.variant.sourceModel) return r.variant.sourceModel.name;
  return r.variant.effort === "default" ? r.model.name : `${r.model.name} ${r.variant.effort}`;
}

/** Index score vs measured cost per task (log x), with the Pareto frontier traced in ink. */
/** `actions` receives the bar view's model picker plus what chart settings need for the custom formula. */
export type ParetoSettings = Partial<BarModelPicker> & { formula?: FormulaSettings; defaultScale?: "log" | "linear" };

export function ParetoChart({
  everyVersion,
  ranked,
  mode = "all",
  labs,
  height = 460,
  title,
  actions,
  view: savedView,
  onView,
  anchor,
  description,
  basis = "subscription",
  formulaInputs,
}: {
  /** Every model including older versions a default view hides, for the path drawn on hover. */ everyVersion?: () => RankedVariant[];
  /** Enables the custom formula in Advanced settings. */ formulaInputs?: FormulaInputs;
  basis?: CostBasis;
  ranked: RankedVariant[];
  mode?: "all" | "best";
  labs: Lab[];
  height?: number;
  title?: ReactNode;
  actions?: ReactNode | ((settings?: ParetoSettings) => ReactNode);
  view: ScatterView;
  onView: (view: ScatterView, persist?: boolean) => void;
  anchor?: string;
  description?: string;
}) {
  const [linkedKind, setLinkedKind] = useState<"bars" | "scatter">();
  // Read once: the effect below that mirrors the formula into the URL would otherwise erase a linked one before a remount reads it.
  const [linkedCustom] = useState(() => {
    if (typeof window === "undefined") return;
    const params = new URL(window.location.href).searchParams;
    return { ...linkedFormula(params), ...(params.get("cf") === "all" ? { allModels: true } : {}) };
  });
  useEffect(() => {
    if (!anchor) return;
    const url = new URL(window.location.href);
    if (hashAnchor(url.hash) !== anchor && url.searchParams.get("c") !== anchor) return;
    const kind = url.searchParams.get("cv") === "bars" ? "bars" : "scatter";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- apply chart deep link after hydration
    setLinkedKind(kind);
    const scale = url.searchParams.get("cs"),
      labelScale = linkedLabelScale(url.searchParams);
    onView(
      {
        ...savedView,
        ...linkedCustom,
        kind,
        kindChosen: true,
        ...(labelScale != null ? { labelScale } : {}),
        ...(scale === "log" || scale === "linear" ? { scale } : {}),
      },
      false,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initialize only when the chart anchor changes
  }, [anchor]);
  const bars = (linkedKind ?? savedView.kind) === "bars";
  // The switch answers now; the heavier chart follows when it is ready.
  const [shownBars, showBars] = useOptimistic(bars);
  const changeKind = (kind: "bars" | "scatter") => {
    startTransition(() => {
      showBars(kind === "bars");
      setLinkedKind(kind);
      onView({ ...savedView, kind });
    });
    const url = new URL(window.location.href);
    if (anchor && (hashAnchor(url.hash) === anchor || url.searchParams.get("c") === anchor)) {
      if (kind === "bars") url.searchParams.set("cv", "bars");
      else url.searchParams.delete("cv");
      window.history.replaceState(null, "", url.toString());
    }
  };
  const baseChart = useMemo(() => costChartFor(basis), [basis]),
    subscription = basis === "subscription";
  // Chart settings can swap cost for a custom formula.
  const formula = useFormulaChart(baseChart, savedView, formulaInputs, ranked),
    view = formula.view;
  const costChart = useMemo(
    () => (formula.custom ? { ...formula.custom, xShort: formula.custom.xName, formatValue: undefined } : baseChart),
    [formula.custom, baseChart],
  );
  const custom = !!formula.custom;
  const pathsOn = useModelPathsOn(),
    shiftHeld = useShiftHeld(),
    showPaths = pathsOn || shiftHeld;
  const lineage = useMemo(() => {
    if (!showPaths || !everyVersion || custom) return undefined;
    const chart = costChartFor(basis);
    let find: ReturnType<typeof lineageFinder<ReturnType<typeof chart.points>[number]>> | undefined;
    return (p: ReturnType<typeof chart.points>[number]) => (find ??= lineageFinder(everyVersion(), chart.points))(p);
  }, [showPaths, everyVersion, custom, basis]);
  const allPoints = useMemo(() => costChart.points(ranked), [costChart, ranked]);
  const pts = useMemo(
    () => (mode === "all" ? allPoints : pickPoints(costChart, ranked, mode)),
    [mode, allPoints, costChart, ranked],
  );
  const barVisibility = useBarModelVisibility({
    metricPoints: allPoints,
    points: pts,
    better: costChart.better,
    ranked,
  });
  const formulaSettings = { formula: formula.settings, defaultScale: formula.defaultScale };
  const settings =
    typeof actions === "function"
      ? actions(bars ? { ...barVisibility.picker, ...formulaSettings } : formulaSettings)
      : actions;
  const controls = (
    <>
      <div className="seg" role="group" aria-label="Cost chart type">
        <button type="button" aria-pressed={!shownBars} title="Score vs cost" onClick={() => changeKind("scatter")}>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <circle cx="4" cy="11" r="1.6" />
            <circle cx="8" cy="6" r="1.6" />
            <circle cx="12.5" cy="4" r="1.6" />
            <circle cx="10" cy="10" r="1.6" />
          </svg>
        </button>
        <button type="button" aria-pressed={shownBars} title="Bar chart" onClick={() => changeKind("bars")}>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <rect x="2" y="3" width="3" height="11" />
            <rect x="6.5" y="6" width="3" height="8" />
            <rect x="11" y="9" width="3" height="5" />
          </svg>
        </button>
      </div>
      {settings}
    </>
  );
  const linkParams = {
    cv: bars ? ("bars" as const) : undefined,
    cs: !bars ? view.scale : undefined,
    extra: formula.link,
  };
  useEffect(() => {
    if (!anchor) return;
    const url = new URL(window.location.href);
    if (hashAnchor(url.hash) !== anchor && url.searchParams.get("c") !== anchor) return;
    if (!bars && view.scale) url.searchParams.set("cs", view.scale);
    else if (bars) url.searchParams.delete("cs");
    for (const [key, value] of Object.entries(formula.link)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    window.history.replaceState(null, "", url.toString());
  }, [anchor, bars, view.scale, formula.link.fx, formula.link.cf, formula.link.cb]); // eslint-disable-line react-hooks/exhaustive-deps
  // How to read the chart sits behind the info icon with the method, so the chart itself carries no caption.
  const tierLegend = speedTierLegend(
    pts.map((p) => p.r),
    "cost",
  );
  const reading = !bars && !formula.custom && (
    <>
      <ChartKeyReading />
      {tierLegend && subscription && <span>{tierLegend}</span>}
    </>
  );
  const method = (description || reading) && (
    <ChartMethod name="this cost" href="/benchmarks/methodology#cost">
      {description && <span>{description}.</span>}
      {subscription && (
        <span>
          Each model uses its best common plan until you pick one in this chart&rsquo;s settings. Models with no plan
          data use API price.
        </span>
      )}
      {reading}
    </ChartMethod>
  );
  const heading = (
    <div className="flex items-center gap-1.5 min-w-0">
      {bars ? <h2 className="text-[22px]">{subscription ? "Subscription cost per task" : "Cost per task"}</h2> : title}
      {method}
    </div>
  );
  if (formula.custom) {
    const source = formula.custom.source,
      customHeading = (
        <div>
          <h2 className="text-[22px] break-words">{bars ? source : `Score vs ${source}`}</h2>
          <p className="cap mt-1">{formula.caption}</p>
        </div>
      );
    if (bars)
      return (
        <MetricBars
          bestFirst
          labelScale={view.labelScale}
          pts={barVisibility.points}
          labs={labs}
          better={costChart.better}
          xName={costChart.xName}
          formatValue={costChart.formatX}
          height={height}
          aria={`By model: ${source}`}
          title={customHeading}
          actions={controls}
          anchor={anchor}
          linkParams={linkParams}
          exportName="Custom formula"
        />
      );
    return (
      <ScoreScatter
        pts={pts}
        labs={labs}
        better={costChart.better}
        xName={costChart.xName}
        scale={costChart.scale}
        formatX={costChart.formatX}
        height={height}
        aria={costChart.aria}
        title={customHeading}
        actions={controls}
        settings={settings}
        linkParams={linkParams}
        view={view}
        onView={onView}
        anchor={anchor}
        exportName="Score vs custom formula"
        extraRows={(p) => ({
          cost_per_task_usd: p.r.costUsd ?? null,
          speed_toks: p.r.speed ?? null,
          coverage: p.r.coverage,
        })}
      />
    );
  }
  if (bars)
    return (
      <MetricBars
        labelScale={view.labelScale}
        pts={barVisibility.points}
        labs={labs}
        better={costChart.better}
        xName={subscription ? "Subscription cost per task ($)" : "Cost per task ($)"}
        formatValue={costChart.formatX}
        height={height}
        aria={subscription ? "Subscription cost per task by model" : "Cost per task by model"}
        title={heading}
        actions={controls}
        anchor={anchor}
        linkParams={linkParams}
        exportName={subscription ? "Subscription cost per task" : "Cost per task"}
      />
    );
  return (
    <ScoreScatter
      splittable
      lineage={lineage}
      lineageIdle={pathsOn}
      lineageOnCard={shiftHeld}
      pts={pts}
      labs={labs}
      better={costChart.better}
      xName={costChart.xName}
      xShort={costChart.xShort}
      scale={costChart.scale}
      formatX={costChart.formatX}
      formatValue={costChart.formatValue}
      height={height}
      aria={costChart.aria}
      title={heading}
      actions={controls}
      settings={settings}
      linkParams={linkParams}
      view={view}
      onView={onView}
      anchor={anchor}
      exportName={subscription ? "Score vs subscription cost per task" : "Score vs cost per task"}
      tooltipExtra={(p) =>
        `${p.r.speed ? ` · ${Math.round(p.r.speed)} tok/s` : ""}${subscription ? ` · ${p.r.costPlan ? (p.r.costPlan.ratio === 0 ? p.r.costPlan.plan : `${p.r.costPlan.plan}, ${subscriptionShare(p.r.costPlan.ratio)} of API price${p.r.costPlan.preliminary ? `. ${p.r.costPlan.preliminary.label}: ${p.r.costPlan.preliminary.short}` : ""}`) : p.r.speedTier?.apiRates ? "billed at API rates, no plan covers this tier" : "API price, no plan data"}` : ""}`
      }
      extraRows={(p) => ({
        speed_toks: p.r.speed ?? null,
        coverage: p.r.coverage,
        ...(subscription
          ? { subscription_plan: p.r.costPlan?.plan ?? null, share_of_api_price: p.r.costPlan?.ratio ?? null }
          : {}),
      })}
    />
  );
}
