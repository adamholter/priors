"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { EChartsOption } from "echarts";
import { IconAdjustmentsHorizontal, IconSearch, IconX } from "@tabler/icons-react";
import { LabLogo } from "./LabLogo";
import {
  CONTAIN_AXIS_LABELS,
  insideLabels,
  markColor,
  textSize,
  useChartPalette,
  useEChart,
  type ChartPalette,
} from "./chart/echarts";
import { step } from "./chart/UsageStream";
import type { BoardData, BoardRow, BoardSeries, BoardView, ModelRef } from "@/lib/priorsbench-board";
import { useDragSelect } from "@/lib/useDragSelect";
import {
  beliefGap,
  dailyRanks,
  sliceHistory,
  type ChartTab,
  type HistoryPreset,
  type RangeKey,
} from "@/lib/priorsbench-explore";

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const dayLabel = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** Line colors: each lab's color, with a second or third model from the same lab stepped lighter so lines stay apart. */
export function seriesColors(series: { labId: string; color?: string }[], pal: ChartPalette) {
  const seen = new Map<string, number>();
  return series.map((s) => {
    const k = seen.get(s.labId) ?? 0;
    seen.set(s.labId, k + 1);
    return step(markColor(s.color, pal, s.labId), pal, [0, 0.34, 0.56, 0.72][Math.min(k, 3)]);
  });
}

/** Searchable multi-select model popover, shared by Over time and Head to head. */
export function ModelPicker({
  label,
  models,
  selected,
  max,
  onChange,
  onPreset,
}: {
  label: string;
  models: (ModelRef & { rating?: number })[];
  selected: string[];
  max?: number;
  onChange: (ids: string[]) => void;
  onPreset?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const [q, setQ] = useState("");
  const wrap = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const down = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  const toggleOpen = () => {
    if (!open) {
      const rect = wrap.current?.getBoundingClientRect();
      if (rect) setAlignRight(rect.left + 320 > window.innerWidth - 16);
    }
    setOpen((v) => !v);
  };

  const set = useMemo(() => new Set(selected), [selected]);
  const needle = q.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      needle
        ? models.filter((m) => m.name.toLowerCase().includes(needle) || m.labName.toLowerCase().includes(needle))
        : models,
    [models, needle],
  );
  const pick = (ids: string[], on: boolean) =>
    onChange(on ? [...selected, ...ids].slice(0, max) : selected.filter((x) => !ids.includes(x)));
  const drag = useDragSelect((id) => set.has(id), pick);

  return (
    <div ref={wrap} className="pb-picker-wrap">
      <button
        type="button"
        className="btn-quiet inline-flex items-center gap-1.5 h-[30px] text-[12px]"
        aria-expanded={open}
        onClick={toggleOpen}
      >
        <IconAdjustmentsHorizontal size={14} stroke={1.7} aria-hidden="true" />
        <span>{label}</span>
        <span className="font-mono text-[11px] text-grey">
          {selected.length}/{models.length}
        </span>
      </button>
      {open && (
        <div className="pb-picker" data-align={alignRight ? "right" : "left"} role="dialog" aria-label={label}>
          <div className="relative">
            <IconSearch
              size={14}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-grey pointer-events-none"
              aria-hidden="true"
            />
            <input
              ref={input}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Filter models or labs"
              className="w-full h-8 pl-8 pr-7 text-[12.5px] border hairline rounded-[4px] bg-[var(--bone)] text-ink placeholder:text-grey focus:outline-none focus:border-ink"
            />
            {q && (
              <button
                type="button"
                aria-label="Clear filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-grey hover:text-ink"
                onClick={() => setQ("")}
              >
                <IconX size={13} />
              </button>
            )}
          </div>
          <div className="flex items-center justify-between text-[11.5px] text-grey px-1">
            <span>{max ? `Pick up to ${max} models` : `${selected.length} selected`}</span>
            <span className="flex items-center gap-3">
              {onPreset && (
                <button type="button" className="hover:text-ink underline" onClick={onPreset}>
                  Top 10
                </button>
              )}
              <button type="button" className="hover:text-ink underline" onClick={() => onChange([])}>
                Clear
              </button>
            </span>
          </div>
          <div className="pb-picker-list" {...drag.list}>
            {filtered.map((m) => {
              const checked = set.has(m.id);
              const capped = !checked && !!max && selected.length >= max;
              return (
                <label
                  key={m.id}
                  {...(capped ? {} : drag.row(m.id))}
                  className={`pb-picker-item ${capped ? "opacity-45" : ""}`}
                >
                  <input
                    type="checkbox"
                    data-drag-box
                    checked={drag.on(m.id)}
                    disabled={capped}
                    onChange={() => pick([m.id], !checked)}
                    className="accent-[var(--indigo)]"
                  />
                  <LabLogo lab={m.labId} name={m.labName} color={m.color} size={15} />
                  <span className="truncate">{m.name}</span>
                  {m.rating != null && (
                    <span className="font-mono text-[11.5px] text-grey tabular-nums">{fmt(m.rating)}</span>
                  )}
                </label>
              );
            })}
            {!filtered.length && <p className="cap py-4 text-center">No models match &ldquo;{q}&rdquo;</p>}
          </div>
        </div>
      )}
    </div>
  );
}

/** Line history (Elo or Rank), Belief vs Benchmarks scatter, and daily Activity stacked bars. */
export function ExploreCharts({
  data,
  view,
  tab,
  onTab,
  range,
  onRange,
  preset,
  selectedIds,
  onPreset,
  onSelectIds,
  highlightId,
  onPickModel,
}: {
  data: BoardData;
  view: BoardView;
  tab: ChartTab;
  onTab: (t: ChartTab) => void;
  range: RangeKey;
  onRange: (r: RangeKey) => void;
  preset: HistoryPreset;
  selectedIds: string[];
  onPreset: (p: Exclude<HistoryPreset, "custom">) => void;
  onSelectIds: (ids: string[]) => void;
  highlightId: string | null;
  onPickModel: (id: string) => void;
}) {
  const pal = useChartPalette();
  const t = textSize(pal);
  const [plotW, setPlotW] = useState(0);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const check = () => setNarrow(window.innerWidth < 560);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  const seriesById = useMemo(() => new Map(view.history.series.map((s) => [s.id, s])), [view.history.series]);
  const ranksById = useMemo(() => dailyRanks(view.history.series), [view.history.series]);
  const activeSeries = useMemo<BoardSeries[]>(
    () =>
      selectedIds.flatMap((id) => {
        const s = seriesById.get(id);
        return s ? [s] : [];
      }),
    [selectedIds, seriesById],
  );
  const colors = useMemo(() => seriesColors(activeSeries, pal), [activeSeries, pal]);
  const labs = useMemo(() => {
    const counts = new Map<string, { id: string; name: string; n: number }>();
    for (const r of view.rows) {
      if (!r.labId) continue;
      const prev = counts.get(r.labId);
      counts.set(r.labId, { id: r.labId, name: r.labName || r.labId, n: (prev?.n ?? 0) + 1 });
    }
    return [...counts.values()].filter((l) => l.n >= 2).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  }, [view.rows]);

  const pickerModels = useMemo(() => {
    const ratingOf = new Map(view.rows.map((r) => [r.id, r.rating]));
    return view.history.series.map((s) => ({
      id: s.id,
      name: s.name,
      labId: s.labId,
      labName: s.labName,
      color: s.color,
      rating: ratingOf.get(s.id),
    }));
  }, [view.history.series, view.rows]);

  const benchRows = useMemo(() => view.rows.filter((r) => r.benchScore != null && r.benchRank != null), [view.rows]);
  const focusSeries = useMemo<[string, string, string][]>(
    () => [
      ["capabilities", "Capabilities", pal.ink2],
      ["general", "General", pal.ink],
      ["problem-solving", "Problem solving", pal.grey],
      ["knowledge", "Knowledge", step(pal.grey, pal, 0.48)],
    ],
    [pal],
  );

  const option = useMemo<EChartsOption>(() => {
    if (tab === "benchmarks") {
      const rankOf = new Map(view.rows.map((r, i) => [r.id, i + 1]));
      const pts = benchRows.map((r) => ({
        row: r,
        priorsRank: rankOf.get(r.id)!,
        gap: beliefGap(rankOf.get(r.id)!, r.benchRank) ?? 0,
        color: markColor(r.color, pal, r.labId),
      }));
      // Ordinary least squares trend line so visitors can spot which models beat or trail benchmarks.
      let lineData: [number, number][] = [];
      if (pts.length >= 3) {
        const mx = pts.reduce((a, p) => a + p.row.benchScore!, 0) / pts.length;
        const my = pts.reduce((a, p) => a + p.row.rating, 0) / pts.length;
        const num = pts.reduce((a, p) => a + (p.row.benchScore! - mx) * (p.row.rating - my), 0);
        const den = pts.reduce((a, p) => a + (p.row.benchScore! - mx) ** 2, 0);
        const slope = den > 0 ? num / den : 0,
          intercept = my - slope * mx;
        const xs = pts.map((p) => p.row.benchScore!),
          x0 = Math.min(...xs),
          x1 = Math.max(...xs);
        lineData = [
          [x0, intercept + slope * x0],
          [x1, intercept + slope * x1],
        ];
      }
      // Label the top 5 and biggest gaps between human belief and benchmarks.
      const labeled = new Set([
        ...pts.slice(0, 5).map((p) => p.row.id),
        ...[...pts]
          .sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap))
          .slice(0, 5)
          .map((p) => p.row.id),
        ...(highlightId ? [highlightId] : []),
      ]);
      return {
        animation: false,
        grid: { left: 56 * t, right: 28, top: 28, bottom: 44 * t, ...CONTAIN_AXIS_LABELS },
        xAxis: {
          type: "value",
          scale: true,
          name: `${data.benchIndexName ?? "Benchmark"} score`,
          nameLocation: "middle",
          nameGap: 26 * t,
          splitNumber: 4,
        },
        yAxis: {
          type: "value",
          scale: true,
          name: "PriorsBench Elo",
          nameGap: 10,
          splitNumber: 4,
          min: (v: { min: number }) =>
            v.min >= 0 ? Math.max(0, Math.floor((v.min - 80) / 100) * 100) : Math.floor((v.min - 80) / 100) * 100,
        },
        tooltip: {
          trigger: "item",
          confine: true,
          formatter: (p: unknown) => {
            const d = (p as { data?: { row?: BoardRow; priorsRank?: number; gap?: number } }).data;
            if (!d?.row) return "";
            const g = d.gap ?? 0;
            const gapLine =
              g === 0
                ? "Same rank as benchmarks"
                : g > 0
                  ? `Rated ${g} place${g === 1 ? "" : "s"} higher here than on benchmarks`
                  : `Rated ${-g} place${g === -1 ? "" : "s"} lower here than on benchmarks`;
            return `<div style="font-weight:500;margin-bottom:3px">${escape(d.row.name)}</div><div>PriorsBench: <b>${fmt(d.row.rating)}</b> (#${d.priorsRank})</div><div>${escape(data.benchIndexName ?? "Benchmarks")}: <b>${d.row.benchScore!.toFixed(1)}</b> (#${d.row.benchRank})</div><div style="margin-top:3px;opacity:.75">${gapLine}</div>`;
          },
        },
        series: [
          ...(lineData.length
            ? [
                {
                  type: "line" as const,
                  data: lineData,
                  symbol: "none",
                  silent: true,
                  lineStyle: { color: pal.grey, width: 1, type: "dashed" as const, opacity: 0.6 },
                  z: 1,
                },
              ]
            : []),
          {
            type: "scatter" as const,
            z: 3,
            data: pts.map((p) => ({
              value: [p.row.benchScore!, p.row.rating],
              row: p.row,
              priorsRank: p.priorsRank,
              gap: p.gap,
              symbolSize: highlightId === p.row.id ? 13 : 9,
              itemStyle: {
                color: p.color,
                opacity: highlightId && highlightId !== p.row.id ? 0.35 : 0.9,
                borderColor: highlightId === p.row.id ? pal.ink : pal.bg,
                borderWidth: highlightId === p.row.id ? 2 : 1,
              },
              label: {
                show: labeled.has(p.row.id),
                formatter: p.row.name,
                position: "right" as const,
                distance: 6,
                fontSize: 11 * t,
                color: pal.ink,
                textBorderColor: pal.bg,
                textBorderWidth: 3,
              },
            })),
            labelLayout: insideLabels(() => plotW || undefined),
          },
        ],
      };
    }

    if (tab === "activity") {
      const a = data.activity;
      const start =
        range === "30d" ? Math.max(0, a.dates.length - 30) : range === "60d" ? Math.max(0, a.dates.length - 60) : 0;
      const dates = a.dates.slice(start);
      const every = narrow ? Math.max(10, Math.ceil(dates.length / 4)) : Math.max(7, Math.ceil(dates.length / 6));
      return {
        animation: false,
        grid: { left: 48 * t, right: 16, top: 28, bottom: 26 * t, ...CONTAIN_AXIS_LABELS },
        xAxis: {
          type: "category",
          data: dates.map(dayLabel),
          axisLabel: {
            interval: (i: number) => i === dates.length - 1 || (dates.length - 1 - i) % every === 0,
            hideOverlap: true,
          },
        },
        yAxis: { type: "value", name: "Rankings / day", nameGap: 10, splitNumber: 4 },
        tooltip: {
          trigger: "axis",
          confine: true,
          axisPointer: { type: "shadow" },
          formatter: (params: unknown) => {
            const list = params as { seriesName: string; value: number; color: string; dataIndex: number }[];
            const total = list.reduce((s, x) => s + (x.value || 0), 0);
            const rows = list
              .filter((x) => x.value > 0)
              .map(
                (x) =>
                  `<div style="display:flex;justify-content:space-between;gap:14px"><span><i style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${x.color};margin-right:6px"></i>${escape(x.seriesName)}</span><b>${fmt(x.value)}</b></div>`,
              );
            return `<div style="margin-bottom:4px">${escape(dayLabel(dates[list[0]?.dataIndex ?? 0]))} · <b>${fmt(total)}</b></div>${rows.join("")}`;
          },
        },
        series: focusSeries.map(([id, name, color]) => ({
          type: "bar" as const,
          stack: "focus",
          name,
          data: (a.byFocus[id] ?? []).slice(start),
          itemStyle: { color, borderColor: pal.bg, borderWidth: 0.5 },
          barMaxWidth: 16,
        })),
      };
    }

    // Over time (Elo) or Rank history
    const isRank = tab === "rank";
    const mapped = activeSeries.map((s) => ({
      ...s,
      plotValues: isRank ? (ranksById.get(s.id) ?? s.values) : s.values,
    }));
    const { dates, start } = sliceHistory(
      view.history.dates,
      mapped.map((s) => ({ id: s.id, values: s.plotValues })),
      range,
    );
    const every = narrow ? Math.max(10, Math.ceil(dates.length / 4)) : Math.max(7, Math.ceil(dates.length / 6));
    const maxRank = isRank
      ? Math.max(10, ...mapped.flatMap((s) => s.plotValues.slice(start).filter((v): v is number => v != null)))
      : undefined;
    const showEnd = !narrow && mapped.length <= 12;

    return {
      animation: false,
      grid: {
        left: (isRank ? 36 : 44) * t,
        right: showEnd ? 132 * t : 16,
        top: 14,
        bottom: 26 * t,
        ...CONTAIN_AXIS_LABELS,
      },
      xAxis: {
        type: "category",
        boundaryGap: false,
        data: dates.map(dayLabel),
        axisLabel: {
          interval: (i: number) => i === dates.length - 1 || (dates.length - 1 - i) % every === 0,
          hideOverlap: true,
        },
      },
      yAxis: isRank
        ? {
            type: "value",
            inverse: true,
            min: 1,
            max: maxRank,
            minInterval: 1,
            axisLabel: { formatter: (v: number) => `#${v}` },
            splitNumber: 5,
          }
        : { type: "value", scale: true, splitNumber: 4 },
      tooltip: {
        trigger: "axis",
        confine: true,
        axisPointer: { type: "line", lineStyle: { color: pal.grey, type: "dashed" } },
        formatter: (params: unknown) => {
          const list = (params as { seriesIndex: number; value: number | null; dataIndex: number }[])
            .filter((p) => p.value != null)
            .sort((a, b) => (isRank ? (a.value ?? 999) - (b.value ?? 999) : (b.value ?? 0) - (a.value ?? 0)));
          if (!list.length) return "";
          const rows = list
            .slice(0, 14)
            .map(
              (p) =>
                `<div style="display:flex;justify-content:space-between;gap:16px"><span><i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${colors[p.seriesIndex]};margin-right:6px"></i>${escape(mapped[p.seriesIndex].name)}</span><b style="font-weight:500">${isRank ? `#${p.value}` : fmt(p.value!)}</b></div>`,
            );
          const extra =
            list.length > 14 ? `<div style="margin-top:3px;opacity:.7">+${list.length - 14} more</div>` : "";
          return `<div style="margin-bottom:4px">${escape(dayLabel(dates[list[0].dataIndex]))}</div>${rows.join("")}${extra}`;
        },
      },
      series: mapped.map((s, n) => {
        const hi = highlightId != null;
        const isHi = highlightId === s.id;
        return {
          type: "line" as const,
          name: s.name,
          data: s.plotValues.slice(start),
          symbol: "none",
          connectNulls: false,
          lineStyle: { width: isHi ? 3 : 2, color: colors[n], opacity: hi && !isHi ? 0.22 : 1 },
          itemStyle: { color: colors[n] },
          z: isHi ? 5 : 2,
          endLabel: showEnd
            ? {
                show: true,
                formatter: "{a}",
                color: pal.ink,
                fontSize: 11 * t,
                distance: 6,
                opacity: hi && !isHi ? 0.25 : 1,
              }
            : { show: false },
          labelLayout: { moveOverlap: "shiftY" as const },
          emphasis: { focus: "series" as const },
        };
      }),
    };
  }, [
    tab,
    view,
    data,
    benchRows,
    focusSeries,
    activeSeries,
    ranksById,
    colors,
    pal,
    t,
    range,
    narrow,
    highlightId,
    plotW,
  ]);

  const onPickRef = useRef(onPickModel);
  useEffect(() => {
    onPickRef.current = onPickModel;
  });

  const { ref } = useEChart(
    option,
    [option],
    (c) => {
      c.off("click");
      c.on("click", (params: unknown) => {
        const id = (params as { data?: { row?: BoardRow } }).data?.row?.id;
        if (id) onPickRef.current(id);
      });
    },
    true,
  );
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setPlotW(Math.round(e.contentRect.width / 4) * 4));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);

  const labValue = preset.startsWith("lab:") ? preset : "";
  const isTime = tab === "elo" || tab === "rank";

  return (
    <section aria-labelledby="explore-chart" className="grid gap-3 min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="explore-chart" className="sr-only">
          PriorsBench charts
        </h2>
        <div className="pb-tabs w-full" role="tablist" aria-label="Chart view">
          {(
            [
              ["elo", "Over time"],
              ["rank", "Rank history"],
              ...(benchRows.length >= 5 ? [["benchmarks", "vs Benchmarks"] as const] : []),
              ["activity", "Activity"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              className="pb-tab"
              onClick={() => onTab(k)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {(isTime || tab === "activity") && (
        <div className="flex flex-wrap items-center gap-1.5">
          {isTime && (
            <>
              <div className="seg" role="group" aria-label="Model preset">
                {(
                  [
                    ["top10", "Top 10"],
                    ["top5", "Top 5"],
                    ["movers", "Movers"],
                  ] as const
                ).map(([k, label]) => (
                  <button key={k} type="button" aria-pressed={preset === k} onClick={() => onPreset(k)}>
                    {label}
                  </button>
                ))}
              </div>
              <select
                aria-label="Filter lines by lab"
                className="h-[30px] pl-2 pr-6 border hairline rounded-[4px] bg-[var(--white)] text-[12px] text-ink-2 max-w-[118px]"
                value={labValue}
                onChange={(e) => {
                  if (e.target.value) onPreset(e.target.value as `lab:${string}`);
                }}
              >
                <option value="">By lab</option>
                {labs.map((l) => (
                  <option key={l.id} value={`lab:${l.id}`}>
                    {l.name} ({l.n})
                  </option>
                ))}
              </select>
              <ModelPicker
                label="Models"
                models={pickerModels}
                selected={selectedIds}
                onChange={onSelectIds}
                onPreset={() => onPreset("top10")}
              />
            </>
          )}
          <div className="seg ml-auto" role="group" aria-label="Time range">
            {(
              [
                ["30d", "30d"],
                ["60d", "60d"],
                ["all", "All"],
              ] as const
            ).map(([k, label]) => (
              <button key={k} type="button" aria-pressed={range === k} onClick={() => onRange(k)}>
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {tab === "benchmarks" && (
        <p className="cap">
          {data.benchIndexName ?? "General frontier"} score against PriorsBench Elo ({benchRows.length} models). Above
          the line: people rate the model higher than benchmarks do. Click a dot to inspect.
        </p>
      )}

      {tab === "activity" && (
        <div className="pb-legend">
          {focusSeries.map(([id, name, color]) => (
            <span key={id} className="pb-legend-item">
              <i className="pb-legend-dot rounded-[2px]" style={{ background: color }} />
              <span>{name}</span>
            </span>
          ))}
        </div>
      )}

      {isTime && (narrow || preset !== "top10" || activeSeries.length > 12) && (
        <div className="pb-legend">
          {activeSeries.map((s, i) => (
            <span key={s.id} className="pb-legend-item">
              <i className="pb-legend-dot" style={{ background: colors[i] }} />
              <span>{s.name}</span>
              <button
                type="button"
                aria-label={`Remove ${s.name}`}
                className="text-grey hover:text-ink"
                onClick={() => onSelectIds(selectedIds.filter((x) => x !== s.id))}
              >
                <IconX size={11} />
              </button>
            </span>
          ))}
          {preset !== "top10" && (
            <button type="button" className="underline text-grey hover:text-ink ml-1" onClick={() => onPreset("top10")}>
              Reset to Top 10
            </button>
          )}
        </div>
      )}

      {/* The chart stays mounted under the message: it is made once, for this element. */}
      <div className="relative">
        {isTime && activeSeries.length === 0 && (
          <div className="absolute inset-0 z-10 bg-[var(--white)] grid place-items-center border hairline rounded-[4px] text-center px-4">
            <div className="grid gap-2">
              <p className="text-[14px] text-ink-2">No models selected.</p>
              <button type="button" className="btn-quiet mx-auto" onClick={() => onPreset("top10")}>
                Show top 10
              </button>
            </div>
          </div>
        )}
        <div
          ref={ref}
          role="img"
          aria-label={
            tab === "elo"
              ? `Ratings by day for ${activeSeries.length} selected models.`
              : tab === "rank"
                ? `Rank history for ${activeSeries.length} selected models.`
                : tab === "benchmarks"
                  ? "PriorsBench Elo compared with benchmark scores."
                  : "Daily rankings submitted to PriorsBench."
          }
          className="w-full h-[340px] sm:h-[420px]"
        />
      </div>
    </section>
  );
}
