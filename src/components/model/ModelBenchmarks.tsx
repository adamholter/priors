"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { EChartsOption } from "echarts";
import { categoriesOf, categoryName, categoryOrder } from "@/data/categories";
import { EFFORT_BASIS } from "@/data/effort-basis";
import type { Benchmark } from "@/data/types";
import type { BenchmarkLink } from "@/lib/benchmark-seo";
import { benchmarkPath } from "@/lib/benchmark-slug";
import { fmtValue } from "@/lib/bench-value";
import {
  benchRows,
  modelPlace,
  type BenchRow as Row,
  type EndBench,
  type ModelView,
  type ViewBenchmark,
  type ViewField,
} from "@/lib/model-view";
import { InfoIcon } from "../BenchmarkInfo";
import { CONTAIN_AXIS_LABELS, insideLabels, useChartPalette, useEChart } from "../chart/echarts";
import { escapeSvg as esc } from "../chart/export-frame";
import { NearView } from "../near-view";
import { BenchMargins } from "./BenchMargins";
import { FieldStrip, type StripPoint } from "./FieldStrip";
import { EffortRows } from "./ModelEfforts";
import { ModelStrengths } from "./ModelStrengths";
import "./every-benchmark.css";

export interface BenchFilter {
  scope: "current" | "mix" | "all";
  cat: string;
  weakest: boolean;
  charts: boolean;
}
export const FIRST_FILTER: BenchFilter = { scope: "current", cat: "all", weakest: false, charts: false };

type Bench = Pick<Benchmark, "unit" | "higherIsBetter" | "name" | "effortBasis">;
const fmt = (b: Pick<Bench, "unit">, v: number) => fmtValue(b.unit, v);
export type Color = { lab: string; name: (id: string) => string };
export type Item = EndBench & { b: ViewBenchmark; field: ViewField; mix: boolean };
const ROWS = 40,
  CARDS = 12;

/** The rest of the model's benchmarks. A page drawn on the server fetches them once the tab that lists them is opened. */
function useOthers(data: ViewField | undefined, url: string, wanted: boolean) {
  const [loaded, setLoaded] = useState<{ url: string; field: ViewField } | null>(null);
  const [failed, setFailed] = useState(false),
    [attempt, setAttempt] = useState(0);
  const have = !!data || loaded?.url === url;
  useEffect(() => {
    if (!wanted || have) return;
    let live = true;
    fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error();
        return r.json() as Promise<ViewField>;
      })
      .then(
        (field) => {
          if (live) {
            setFailed(false);
            setLoaded({ url, field });
          }
        },
        () => {
          if (live) setFailed(true);
        },
      );
    return () => {
      live = false;
    };
  }, [wanted, have, url, attempt]);
  return {
    field: data ?? (loaded?.url === url ? loaded.field : undefined),
    failed,
    retry: () => {
      setFailed(false);
      setAttempt((n) => n + 1);
    },
  };
}

/**
 * The model's benchmarks: its shape across this ranking's (`ModelStrengths`), then every benchmark that measured it, filtered and
 * ordered, as one line each with its gap to the nearest rival (`BenchMargins`) or as charts.
 */
export function ModelBenchmarks({
  view,
  links,
  othersUrl,
  open,
  filter,
  setFilter,
  color,
  onInfo,
}: {
  view: ModelView;
  /** The whole list as plain links, for a search engine: it does not open the tab, which is what loads the rest. */ links?: BenchmarkLink[];
  othersUrl: string;
  /** The tab has been opened. */ open: boolean;
  filter: BenchFilter;
  setFilter: (f: BenchFilter) => void;
  color: Color;
  onInfo: (id: string) => void;
}) {
  const { field, strengths, model, domains } = view;
  const scored = view.mine[0]?.effort;
  const others = useOthers(view.otherField, othersUrl, open && view.others > 0);
  const items = useMemo(() => {
    const from = (part: ViewField | undefined, mix: boolean) =>
      (part?.benchmarks ?? []).flatMap((b): Item[] => {
        const at = modelPlace(benchRows(part!, b), model.id, scored, b.effortBasis);
        return at ? [{ id: b.id, name: b.name, unit: b.unit, ...at, b, field: part!, mix }] : [];
      });
    return [...from(field, true), ...from(others.field, false)];
  }, [field, others.field, model.id, scored]);
  const { scope, cat, weakest, charts } = filter;
  const inScope = useMemo(
    () => items.filter((x) => scope === "all" || (scope === "mix" ? x.mix : x.mix || !x.b.old)),
    [items, scope],
  );
  const cats = useMemo(
    () =>
      [...new Set<string>([...inScope.flatMap((x) => categoriesOf(x.b)), ...(cat === "all" ? [] : [cat])])].sort(
        (a, b) => categoryOrder(a) - categoryOrder(b),
      ),
    [inScope, cat],
  );
  const inCategory = useCallback((x: Item) => cat === "all" || categoriesOf(x.b).some((c) => c === cat), [cat]);
  const rows = useMemo(
    () =>
      inScope
        .filter(inCategory)
        .sort((a, b) => (weakest ? -1 : 1) * (b.place - a.place || b.of - a.of) || a.name.localeCompare(b.name)),
    [inScope, inCategory, weakest],
  );
  const every = useMemo(() => items.filter(inCategory).length, [items, inCategory]);
  const keyOf = (f: BenchFilter) => `${f.scope}|${f.cat}|${f.weakest}|${f.charts}`,
    key = keyOf(filter);
  const [more, setMore] = useState({ key, n: 0 });
  if (more.key !== key) setMore({ key, n: 0 });
  const step = charts ? CARDS : ROWS,
    shown = rows.slice(0, step + (more.key === key ? more.n : 0));
  const set = (patch: Partial<BenchFilter>) => setFilter({ ...filter, ...patch });
  const at = domains?.axes.findIndex((a) => a.id === `cat:${cat}`) ?? -1;
  const loading = !others.field && view.others > 0 && scope !== "mix";
  const plan = view.costBasis === "subscription";
  return (
    <>
      {strengths && <ModelStrengths data={strengths} labColors={view.labColors} onInfo={onInfo} />}
      <section className="eb" aria-label="Every benchmark">
        <div className="eb-head">
          <h2>Every benchmark</h2>
          {at >= 0 ? (
            <span
              className="cap"
              data-category-standing
              title={`Beats ${(domains!.me[at].value ?? 0).toFixed(0)}% of models on average across ${domains!.rows[at].n} benchmarks`}
            >
              #{domains!.rows[at].rank} of {domains!.rows[at].of} in {categoryName(cat)}
            </span>
          ) : (
            <span className="cap">{loading ? "" : `${rows.length} of ${view.measured}`}</span>
          )}
          <div className="eb-filters">
            <select
              aria-label="Which benchmarks"
              value={scope}
              onChange={(e) => set({ scope: e.target.value as BenchFilter["scope"] })}
            >
              <option value="current">Current</option>
              <option value="mix">In this ranking</option>
              <option value="all">All</option>
            </select>
            <select aria-label="Category" value={cat} onChange={(e) => set({ cat: e.target.value })}>
              <option value="all">Every category</option>
              {cats.map((c) => (
                <option key={c} value={c}>
                  {categoryName(c)}
                </option>
              ))}
            </select>
            <select
              aria-label="Order"
              value={weakest ? "weak" : "best"}
              onChange={(e) => set({ weakest: e.target.value === "weak" })}
            >
              <option value="best">Best first</option>
              <option value="weak">Weakest first</option>
            </select>
            <select
              aria-label="Shown as"
              value={charts ? "charts" : "list"}
              onChange={(e) => set({ charts: e.target.value === "charts" })}
            >
              <option value="list">List</option>
              <option value="charts">Charts</option>
            </select>
          </div>
        </div>
        {charts && plan && (
          <p className="cap">
            Cost per task is what a subscriber pays: the model&rsquo;s plan price, a share of API price. Models no plan
            sells are at API price.
          </p>
        )}
        {charts ? (
          <div className="grid gap-8 lg:grid-cols-2">
            {shown.map((x) => (
              <BenchCard
                key={x.id}
                b={x.b}
                view={x.field}
                modelId={model.id}
                color={color}
                plan={plan}
                onInfo={() => onInfo(x.id)}
              />
            ))}
          </div>
        ) : (
          shown.length > 0 && <BenchMargins rows={shown} modelId={model.id} color={color} />
        )}
        {loading && (
          <p role="status" className="cap">
            {others.failed ? (
              <>
                Could not load the rest.{" "}
                <button type="button" className="underline" onClick={others.retry}>
                  Retry
                </button>
              </>
            ) : (
              "Loading benchmarks…"
            )}
          </p>
        )}
        {links && !others.field && (
          <ul>
            {links.map((x) => (
              <li key={x.id}>
                <Link href={benchmarkPath(x.id) as "/"} prefetch={false}>
                  {x.name}
                </Link>{" "}
                {x.value}
              </li>
            ))}
          </ul>
        )}
        {!loading && !rows.length && <p className="cap">No benchmarks here.</p>}
        {rows.length > shown.length && (
          <button
            type="button"
            className="btn-quiet eb-more"
            onClick={() => setMore({ key, n: (more.key === key ? more.n : 0) + (charts ? step * 2 : rows.length) })}
          >
            {charts ? "Show more" : `Show all ${rows.length}`}
          </button>
        )}
        {/* Sub-scores and older versions start hidden. Without this the only way to them was the first menu. */}
        {!loading && rows.length === shown.length && every > rows.length && (
          <button
            type="button"
            className="btn-quiet eb-more"
            onClick={() => {
              const next: BenchFilter = { ...filter, scope: "all" };
              setMore({ key: keyOf(next), n: charts ? more.n : every });
              setFilter(next);
            }}
          >
            Show all {every}
          </button>
        )}
      </section>
    </>
  );
}

/** One benchmark: this model's efforts highlighted on score-vs-cost (others ghosted), or on the field's spread when cost is unknown, plus placements. */
function BenchCard({
  b,
  view,
  modelId,
  color: page,
  plan = false,
  onInfo,
}: {
  b: ViewBenchmark;
  view: Pick<ViewField, "variants" | "names">;
  modelId: string;
  color: Color;
  plan?: boolean;
  onInfo: () => void;
}) {
  const rows = useMemo(() => benchRows(view, b), [view, b]);
  const mine = useMemo(() => rows.filter((r) => r.modelId === modelId), [rows, modelId]);
  // Kept: a chart draws again when either changes, and opening one benchmark's popup draws every card.
  const withCost = useMemo(() => rows.filter((r) => r.cost && r.cost > 0), [rows]);
  const color = useMemo<Color>(
    () => ({ lab: page.lab, name: (id) => view.names[id] ?? page.name(id) }),
    [page, view.names],
  );
  return (
    <article className="grid gap-3 content-start min-w-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="cap">{categoryName(b.category)}</p>
          <h3 className="text-[19px] leading-tight flex items-center gap-1.5">
            {b.name}
            <InfoIcon name={b.name} onClick={onInfo} />
          </h3>
        </div>
        <span className="cap shrink-0 pt-4">{rows.length} results</span>
      </div>
      {withCost.length >= 3 && mine.some((r) => r.cost) ? (
        <NearView height={230}>
          <BenchScatter b={b} rows={withCost} modelId={modelId} color={color} plan={plan} />
        </NearView>
      ) : (
        rows.length >= 3 && (
          <NearView height={150}>
            <BenchStrip b={b} rows={rows} modelId={modelId} color={color} />
          </NearView>
        )
      )}
      <EffortRows b={b} mine={mine} of={rows.length} color={color.lab} fmt={fmt} />
      <p className="cap">
        Leader: {rows[0]?.modelId === modelId ? "this model" : color.name(rows[0]?.modelId ?? "")} ·{" "}
        {rows[0] ? fmt(b, rows[0].value) : ""}
      </p>
    </article>
  );
}

function BenchScatter({
  b,
  rows,
  modelId,
  color,
  plan,
}: {
  b: Bench;
  rows: Row[];
  modelId: string;
  color: Color;
  plan: boolean;
}) {
  const pal = useChartPalette();
  const [plotW, setPlotW] = useState(0);
  const option = useMemo<EChartsOption>(() => {
    const mine = rows.filter((r) => r.modelId === modelId).sort((a, c) => a.cost! - c.cost!),
      rest = rows.filter((r) => r.modelId !== modelId);
    const labColor = color.lab;
    return {
      grid: { left: 44, right: 70, top: 14, bottom: 34, ...CONTAIN_AXIS_LABELS },
      xAxis: {
        type: "log",
        name: plan ? "plan $ / task" : "$ / task",
        nameLocation: "end",
        nameGap: 6,
        nameTextStyle: { color: pal.grey, fontSize: 10, align: "right", verticalAlign: "top", padding: [22, 0, 0, 0] },
        axisLabel: {
          formatter: (v: number) => `$${v >= 1 ? Math.round(v) : v >= 0.01 ? v.toFixed(2) : +v.toPrecision(1)}`,
          hideOverlap: true,
          showMinLabel: false,
          showMaxLabel: false,
        },
        min: (e: { min: number }) => e.min / 1.5,
        max: (e: { max: number }) => e.max * 1.5,
      },
      yAxis: {
        type: "value",
        scale: true,
        axisLabel: { formatter: (v: number) => (b.unit === "percent" ? `${v}%` : `${v}`) },
      },
      tooltip: {
        trigger: "item",
        confine: true,
        formatter: (p: unknown) => {
          const d = (p as { data?: { r?: Row } }).data?.r;
          return d
            ? `<b>${esc(color.name(d.modelId))} ${esc(d.effort)}</b><br/><span style="font-family:var(--font-jetbrains)">${fmt(b, d.value)} · ${fmtValue("usd", d.cost!)}/task${plan ? " on plan" : ""} · #${d.rank}</span>`
            : "";
        },
      },
      series: [
        {
          type: "scatter",
          id: "ghost",
          symbolSize: 7,
          data: rest.map((r) => ({ value: [r.cost, r.value], r })),
          itemStyle: { color: pal.dark ? "#8C8B83" : "#A3A39B", opacity: pal.dark ? 0.32 : 0.28 },
          emphasis: { itemStyle: { opacity: 0.9 } },
          z: 1,
        },
        {
          type: "line",
          id: "mine-line",
          data: mine.map((r) => [r.cost, r.value]),
          showSymbol: false,
          lineStyle: { color: labColor, width: 1.2, opacity: 0.6 },
          silent: true,
          z: 2,
        },
        {
          type: "scatter",
          id: "mine",
          symbolSize: 11,
          data: mine.map((r) => ({ value: [r.cost, r.value], r, name: r.effort })),
          itemStyle: { color: labColor, borderColor: pal.ink, borderWidth: 1.2 },
          label: {
            show: true,
            position: "right",
            formatter: "{b}",
            fontSize: 11,
            color: pal.ink,
            distance: 6,
            textBorderColor: pal.bg,
            textBorderWidth: 3,
          },
          labelLayout: insideLabels(() => plotW || undefined),
          z: 3,
        },
      ],
    };
  }, [b, rows, modelId, color, pal, plotW, plan]);
  const { ref } = useEChart(option, [option]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setPlotW(Math.round(e.contentRect.width / 4) * 4));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return (
    <div
      ref={ref}
      role="img"
      aria-label={`${b.name} score versus cost per task`}
      style={{ width: "100%", height: 230 }}
    />
  );
}

/** Every result on the benchmark spread along its score (best to the right); this model, the leader and the median marked. */
function BenchStrip({ b, rows, modelId, color }: { b: Bench; rows: Row[]; modelId: string; color: Color }) {
  const { field, mine, lead } = useMemo(() => {
    const setting = (r: Row) => (b.effortBasis ? EFFORT_BASIS[b.effortBasis].row : r.effort);
    const point = (r: Row): StripPoint => ({
      key: r.variantId,
      value: r.value,
      label: b.effortBasis || r.effort === "default" ? "" : r.effort,
      tip: `<b>${esc(color.name(r.modelId))} ${esc(setting(r))}</b><br/><span style="font-family:var(--font-jetbrains)">${fmt(b, r.value)} · #${r.rank} of ${rows.length}</span>`,
    });
    const top = rows[0];
    return {
      field: rows.filter((r) => r.modelId !== modelId).map(point),
      mine: rows.filter((r) => r.modelId === modelId).map(point),
      lead: top && top.modelId !== modelId ? { ...point(top), label: color.name(top.modelId) } : undefined,
    };
  }, [b, rows, modelId, color]);
  const format = useCallback((v: number) => fmt(b, v).replace(/\.0(?=%|$)/, ""), [b]);
  return (
    <FieldStrip
      field={field}
      mine={mine}
      lead={lead}
      color={color.lab}
      fmt={format}
      inverse={b.higherIsBetter === false}
      aria={`${b.name}: where this model sits among ${rows.length} results`}
    />
  );
}
