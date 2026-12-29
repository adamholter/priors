"use client";
import Link from "next/link";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import {
  IconCaretDownFilled,
  IconCaretUpFilled,
  IconChartLine,
  IconChevronDown,
  IconChevronRight,
  IconSearch,
  IconX,
} from "@tabler/icons-react";
import { LabLogo } from "./LabLogo";
import { track } from "@/lib/analytics";
import { useLabColor } from "./chart/echarts";
import { leaving } from "./nav-progress";
import { ExploreCharts, ModelPicker } from "./PriorsBenchCharts";
import type { BoardData, BoardRow, BoardView, ModelRef } from "@/lib/priorsbench-board";
import {
  beliefGap,
  closestPairs,
  eloExpected,
  formatExploreSearch,
  modelOpponents,
  pairLookup,
  presetModelIds,
  sortRows,
  upsetPairs,
  type ChartTab,
  type ExploreState,
  type HistoryPreset,
  type RangeKey,
  type SortKey,
} from "@/lib/priorsbench-explore";
import "./priorsbench.css";

const SHOWN = 15;
const H2H_CAP = 12;
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const shortDate = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function Move({ row }: { row: BoardRow }) {
  if (row.move == null) return <span className="text-[10px] font-mono text-indigo">new</span>;
  if (row.move === 0) return null;
  const up = row.move > 0;
  return (
    <span
      className={`inline-flex items-center font-mono text-[11px] ${up ? "text-[var(--good)]" : "text-[var(--danger)]"}`}
      title={`${up ? "Up" : "Down"} ${Math.abs(row.move)} since a week ago`}
    >
      {up ? <IconCaretUpFilled size={11} /> : <IconCaretDownFilled size={11} />}
      {Math.abs(row.move)}
    </span>
  );
}

/** The top three, bars scaled with clear step separation so #1 stands visibly above #2 and #3. */
function Podium({ rows, floor }: { rows: BoardRow[]; floor: number }) {
  const labColor = useLabColor();
  const [first, second, third] = rows;
  if (!third) return null;
  const top = first.rating;
  // Tighter baseline than the full-board minimum gives clear visual height steps on desktop and phone.
  const base = Math.min(third.rating - 140, Math.max(floor, third.rating - 260));
  const height = (r: BoardRow) => Math.max(36, Math.round(((r.rating - base) / Math.max(1, top - base)) * 164));
  return (
    <ol className="grid grid-cols-3 items-end gap-3 sm:gap-5 w-full" aria-label="Top three">
      {[second, first, third].map((r) => {
        const place = rows.indexOf(r) + 1;
        return (
          <li
            key={r.id}
            className={`grid gap-2 min-w-0 ${place === 1 ? "order-2" : place === 2 ? "order-1" : "order-3"}`}
          >
            <div className="grid gap-1 min-w-0 content-end">
              <span className="font-serif text-[28px] sm:text-[34px] leading-none text-ink">{place}</span>
              <Link
                href={`/models/${r.id}`}
                className="flex items-start gap-2 min-w-0 text-[13.5px] sm:text-[15px] text-ink hover:underline min-h-[2.6em] sm:min-h-[1.4em]"
              >
                <LabLogo lab={r.labId} name={r.labName || r.labId} color={r.color} size={18} />
                <span className="line-clamp-2 leading-snug">{r.name}</span>
              </Link>
              <span className="font-mono text-[17px] sm:text-[22px] tabular-nums text-ink">
                {fmt(r.rating)}
                {r.ci && <span className="text-[11px] text-grey ml-1">&plusmn;{fmt((r.ci[1] - r.ci[0]) / 2)}</span>}
              </span>
            </div>
            <div
              className="rounded-t-[3px] podium-rise"
              style={{ height: height(r), background: labColor(r.labId, r.color) }}
            />
          </li>
        );
      })}
    </ol>
  );
}

/** Inline detail panel under an expanded leaderboard row: focus splits, peak Elo, and head-to-head highlights. */
function RowDetail({
  data,
  view,
  row,
  rank,
  onPlotWithRivals,
  onInspectPair,
}: {
  data: BoardData;
  view: BoardView;
  row: BoardRow;
  rank: number;
  onPlotWithRivals: (ids: string[]) => void;
  onInspectPair: (a: string, b: string) => void;
}) {
  const opps = useMemo(() => modelOpponents(view, row.id, 5), [view, row.id]);
  const focusPlaces = useMemo(
    () =>
      data.views
        .map((v) => {
          const idx = v.rows.findIndex((r) => r.id === row.id);
          return idx >= 0 ? { key: v.key, label: v.label, rank: idx + 1, rating: v.rows[idx].rating } : null;
        })
        .filter((x): x is NonNullable<typeof x> => x != null),
    [data.views, row.id],
  );

  const closest = useMemo(
    () => [...opps].sort((a, b) => Math.abs(a.share - 0.5) - Math.abs(b.share - 0.5) || b.both - a.both).slice(0, 3),
    [opps],
  );
  const bestWin = useMemo(
    () => [...opps].filter((o) => o.share >= 0.5).sort((a, b) => b.opponent.rating - a.opponent.rating)[0],
    [opps],
  );
  const worstLoss = useMemo(
    () => [...opps].filter((o) => o.share < 0.5).sort((a, b) => a.opponent.rating - b.opponent.rating)[0],
    [opps],
  );
  const gap = beliefGap(rank, row.benchRank);
  const rivalIds = useMemo(() => [row.id, ...closest.map((c) => c.opponent.id)], [row.id, closest]);

  return (
    <div className="pb-expand">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12px] text-ink-2">
        {row.ci && (
          <span>
            95% CI{" "}
            <b className="font-mono font-medium text-ink">
              {fmt(row.ci[0])} to {fmt(row.ci[1])}
            </b>
          </span>
        )}
        {row.peak && (
          <span>
            Peak <b className="font-mono font-medium text-ink">{fmt(row.peak.rating)}</b>{" "}
            <span className="text-grey">({shortDate(row.peak.date)})</span>
          </span>
        )}
        <span>
          Rank range{" "}
          <b className="font-mono font-medium text-ink">
            {row.band[0] === row.band[1] ? `#${row.band[0]}` : `#${row.band[0]}-${row.band[1]}`}
          </b>
        </span>
        <span>
          <b className="font-mono font-medium text-ink">{fmt(row.rankings)}</b> rankings
        </span>
        {row.benchRank != null && (
          <span>
            {data.benchIndexName ?? "Benchmarks"} <b className="font-mono font-medium text-ink">#{row.benchRank}</b>
            {gap != null && gap !== 0 && (
              <span className={`ml-1 font-mono ${gap > 0 ? "text-indigo" : "text-grey"}`}>
                ({gap > 0 ? `+${gap}` : gap})
              </span>
            )}
          </span>
        )}
      </div>

      {focusPlaces.length > 1 && (
        <div className="grid gap-1.5">
          <span className="cap">By focus</span>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-[12.5px]">
            {focusPlaces.map((fp) => (
              <span key={fp.key} className={fp.key === view.key ? "text-ink font-medium" : "text-ink-2"}>
                {fp.label}: <span className="font-mono">#{fp.rank}</span>{" "}
                <span className="font-mono text-grey">({fmt(fp.rating)})</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {opps.length > 0 && (
        <div className="grid sm:grid-cols-2 gap-4 text-[12.5px]">
          <div className="grid gap-1 content-start">
            <span className="cap">Closest head-to-head rivals</span>
            {closest.map((o) => (
              <button
                key={o.opponent.id}
                type="button"
                className="flex items-center gap-2 text-left text-ink-2 hover:text-ink py-0.5"
                onClick={() => onInspectPair(row.id, o.opponent.id)}
              >
                <LabLogo
                  lab={o.opponent.labId}
                  name={o.opponent.labName || o.opponent.labId}
                  color={o.opponent.color}
                  size={14}
                />
                <span className="truncate">{o.opponent.name}</span>
                <span className="ml-auto font-mono text-[11.5px] tabular-nums shrink-0">
                  {Math.round(o.share * 100)}% <span className="text-grey">({fmt(o.both)})</span>
                </span>
              </button>
            ))}
          </div>
          <div className="grid gap-1 content-start">
            <span className="cap">Notable matchups</span>
            {bestWin && (
              <button
                type="button"
                className="flex items-center gap-2 text-left text-ink-2 hover:text-ink py-0.5"
                onClick={() => onInspectPair(row.id, bestWin.opponent.id)}
              >
                <span className="text-[var(--good)] font-mono text-[11px] shrink-0">Win</span>
                <span className="truncate">{bestWin.opponent.name}</span>
                <span className="ml-auto font-mono text-[11.5px] tabular-nums shrink-0">
                  {Math.round(bestWin.share * 100)}%
                </span>
              </button>
            )}
            {worstLoss && (
              <button
                type="button"
                className="flex items-center gap-2 text-left text-ink-2 hover:text-ink py-0.5"
                onClick={() => onInspectPair(row.id, worstLoss.opponent.id)}
              >
                <span className="text-[var(--danger)] font-mono text-[11px] shrink-0">Loss</span>
                <span className="truncate">{worstLoss.opponent.name}</span>
                <span className="ml-auto font-mono text-[11.5px] tabular-nums shrink-0">
                  {Math.round(worstLoss.share * 100)}%
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-4 pt-1 border-t border-hair-2 text-[12px]">
        {closest.length > 0 && (
          <button type="button" className="text-indigo hover:underline" onClick={() => onPlotWithRivals(rivalIds)}>
            Plot with rivals
          </button>
        )}
        {closest[0] && (
          <button
            type="button"
            className="text-ink-2 hover:text-ink underline"
            onClick={() => onInspectPair(row.id, closest[0].opponent.id)}
          >
            Open in 1v1 lookup
          </button>
        )}
        <Link href={`/models/${row.id}`} className="text-ink-2 hover:text-ink underline ml-auto">
          Model page
        </Link>
      </div>
    </div>
  );
}

function Board({
  data,
  view,
  plottedSet,
  onTogglePlot,
  onHover,
  expandedId,
  onExpand,
  onPlotWithRivals,
  onInspectPair,
}: {
  data: BoardData;
  view: BoardView;
  plottedSet: Set<string>;
  onTogglePlot: (id: string) => void;
  onHover: (id: string | null) => void;
  expandedId: string | null;
  onExpand: (id: string | null) => void;
  onPlotWithRivals: (ids: string[]) => void;
  onInspectPair: (a: string, b: string) => void;
}) {
  const labColor = useLabColor();
  const [all, setAll] = useState(false);
  const [q, setQ] = useState("");
  const [lab, setLab] = useState("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "rating", dir: "desc" });

  const rankOf = useMemo(() => new Map(view.rows.map((r, i) => [r.id, i + 1])), [view.rows]);
  const labs = useMemo(() => {
    const counts = new Map<string, { id: string; name: string; n: number }>();
    for (const r of view.rows) {
      if (!r.labId) continue;
      const prev = counts.get(r.labId);
      counts.set(r.labId, { id: r.labId, name: r.labName || r.labId, n: (prev?.n ?? 0) + 1 });
    }
    return [...counts.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  }, [view.rows]);

  const max = Math.max(1, ...view.rows.map((r) => r.ci?.[1] ?? r.rating));
  const pct = (v: number) => `${Math.max(0, (v / max) * 100)}%`;

  const needle = q.trim().toLowerCase();
  const filtering = !!needle || lab !== "all";
  const sorted = useMemo(() => {
    const base = view.rows.filter(
      (r) =>
        (lab === "all" || r.labId === lab) &&
        (!needle || r.name.toLowerCase().includes(needle) || r.labName.toLowerCase().includes(needle)),
    );
    return sortRows(base, sort.key, sort.dir, rankOf);
  }, [view.rows, lab, needle, sort, rankOf]);

  const showAll = all || filtering || (!!expandedId && sorted.findIndex((r) => r.id === expandedId) >= SHOWN);
  const rows = showAll ? sorted : sorted.slice(0, SHOWN);
  const toggleSort = (key: SortKey) =>
    setSort((cur) => (cur.key === key ? { key, dir: cur.dir === "desc" ? "asc" : "desc" } : { key, dir: "desc" }));
  const arrow = (key: SortKey) => (sort.key === key ? (sort.dir === "desc" ? "↓" : "↑") : "");

  return (
    <section aria-labelledby="leaderboard" className="grid gap-3 min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <h2 id="leaderboard" className="font-serif text-[26px] leading-tight text-ink">
          Leaderboard
        </h2>
        <span className="cap">
          {filtering
            ? `${sorted.length} of ${view.rows.length} models`
            : `${view.rows.length} models · click chart icon to plot`}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[160px]">
          <IconSearch
            size={14}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-grey pointer-events-none"
            aria-hidden="true"
          />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter models or labs"
            aria-label="Filter models or labs"
            className="w-full h-8 pl-8 pr-7 text-[13px] border hairline rounded-[4px] bg-[var(--white)] text-ink placeholder:text-grey focus:outline-none focus:border-ink"
          />
          {q && (
            <button
              type="button"
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-grey hover:text-ink"
              onClick={() => setQ("")}
            >
              <IconX size={13} />
            </button>
          )}
        </div>
        <select
          aria-label="Filter by lab"
          value={lab}
          onChange={(e) => setLab(e.target.value)}
          className="h-8 pl-2.5 pr-7 border hairline rounded-[4px] bg-[var(--white)] text-[12.5px] text-ink-2"
        >
          <option value="all">All labs</option>
          {labs.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name} ({l.n})
            </option>
          ))}
        </select>
      </div>

      <div className="pb-board grid text-[13.5px]" onMouseLeave={() => onHover(null)}>
        <div className="pb-row cap pb-1.5 border-b hairline items-center">
          <span className="text-right">#</span>
          <span />
          <span>Model</span>
          <span className="pb-col-bar" />
          <button
            type="button"
            className="pb-sort"
            data-active={sort.key === "rating"}
            onClick={() => toggleSort("rating")}
          >
            Rating{arrow("rating")}
          </button>
          <button
            type="button"
            className="pb-sort pb-col-delta"
            data-active={sort.key === "delta"}
            title="7-day Elo change"
            onClick={() => toggleSort("delta")}
          >
            7d{arrow("delta")}
          </button>
          <button
            type="button"
            className="pb-sort pb-col-gap"
            data-active={sort.key === "gap"}
            title={`PriorsBench rank vs ${data.benchIndexName ?? "benchmark"} rank (+ means rated higher here)`}
            onClick={() => toggleSort("gap")}
          >
            Bench{arrow("gap")}
          </button>
          <button
            type="button"
            className="pb-sort pb-col-ranks"
            data-active={sort.key === "rankings"}
            onClick={() => toggleSort("rankings")}
          >
            Votes{arrow("rankings")}
          </button>
          <span className="text-right">Plot</span>
        </div>

        {rows.map((r) => {
          const c = labColor(r.labId, r.color);
          const rank = rankOf.get(r.id) ?? 0;
          const plotted = plottedSet.has(r.id);
          const expanded = expandedId === r.id;
          const gap = beliefGap(rank, r.benchRank);
          return (
            <Fragment key={`${view.key}-${r.id}`}>
              <div className="pb-row-wrap">
                <div className="pb-row items-center h-[36px]" onMouseEnter={() => onHover(r.id)}>
                  <span className="text-right font-mono text-[12px] text-grey tabular-nums">{rank}</span>
                  <span className="flex justify-center">
                    <Move row={r} />
                  </span>
                  <Link href={`/models/${r.id}`} className="flex items-center gap-2 min-w-0 text-ink hover:underline">
                    <LabLogo lab={r.labId} name={r.labName || r.labId} color={r.color} size={16} />
                    <span className="truncate">{r.name}</span>
                  </Link>
                  <span className="relative h-[13px] pb-col-bar" aria-hidden="true">
                    <span
                      className="absolute inset-y-0 left-0 rounded-[2px]"
                      style={{ width: pct(r.rating), background: c }}
                    />
                    {r.ci && (
                      <span
                        className="absolute top-1/2 h-[1.5px] -translate-y-1/2 bg-ink opacity-50"
                        style={{ left: pct(r.ci[0]), width: `calc(${pct(r.ci[1])} - ${pct(r.ci[0])})` }}
                      />
                    )}
                  </span>
                  <span className="text-right font-mono tabular-nums text-ink">{fmt(r.rating)}</span>
                  <span
                    className={`text-right font-mono tabular-nums text-[12px] pb-col-delta ${r.delta == null || Math.abs(r.delta) < 1 ? "text-grey" : r.delta > 0 ? "text-[var(--good)]" : "text-[var(--danger)]"}`}
                  >
                    {r.delta == null ? "new" : Math.abs(r.delta) < 1 ? "0" : `${r.delta > 0 ? "+" : ""}${fmt(r.delta)}`}
                  </span>
                  <span
                    className={`text-right font-mono tabular-nums text-[12px] pb-col-gap ${gap == null || gap === 0 ? "text-grey" : gap > 0 ? "text-indigo" : "text-ink-2"}`}
                    title={
                      r.benchRank != null
                        ? `#${r.benchRank} on ${data.benchIndexName ?? "benchmarks"}`
                        : "Not on the default benchmark mix"
                    }
                  >
                    {gap == null ? "-" : gap === 0 ? "0" : gap > 0 ? `+${gap}` : gap}
                  </span>
                  <span className="text-right font-mono tabular-nums text-[12px] text-grey pb-col-ranks">
                    {fmt(r.rankings)}
                  </span>
                  <span className="flex items-center justify-end gap-0.5">
                    <button
                      type="button"
                      className="pb-row-btn hit"
                      aria-pressed={plotted}
                      aria-label={plotted ? `Remove ${r.name} from chart` : `Plot ${r.name} on chart`}
                      title={plotted ? "Remove from Over time chart" : "Plot on Over time chart"}
                      onClick={() => onTogglePlot(r.id)}
                    >
                      <IconChartLine size={14} stroke={1.8} />
                    </button>
                    <button
                      type="button"
                      className="pb-row-btn hit"
                      aria-expanded={expanded}
                      aria-label={expanded ? `Hide ${r.name} breakdown` : `Show ${r.name} breakdown`}
                      title="Breakdown and matchups"
                      onClick={() => onExpand(expanded ? null : r.id)}
                    >
                      {expanded ? (
                        <IconChevronDown size={14} stroke={1.8} />
                      ) : (
                        <IconChevronRight size={14} stroke={1.8} />
                      )}
                    </button>
                  </span>
                </div>
                {expanded && (
                  <RowDetail
                    data={data}
                    view={view}
                    row={r}
                    rank={rank}
                    onPlotWithRivals={onPlotWithRivals}
                    onInspectPair={onInspectPair}
                  />
                )}
              </div>
            </Fragment>
          );
        })}

        {!rows.length && <p className="cap py-8 text-center">No models match those filters.</p>}
      </div>

      {!filtering && sorted.length > SHOWN && (
        <button type="button" className="cap text-left hover:text-ink hit w-fit" onClick={() => setAll(!all)}>
          {all ? "Show top 15" : `Show all ${sorted.length} models`}
        </button>
      )}
    </section>
  );
}

function Movers({
  rows,
  plottedSet,
  onTogglePlot,
}: {
  rows: BoardRow[];
  plottedSet: Set<string>;
  onTogglePlot: (id: string) => void;
}) {
  const moved = rows.filter((r) => r.delta != null && Math.abs(r.delta) >= 1);
  const up = [...moved]
    .sort((a, b) => b.delta! - a.delta!)
    .filter((r) => r.delta! > 0)
    .slice(0, 3);
  const down = [...moved]
    .sort((a, b) => a.delta! - b.delta!)
    .filter((r) => r.delta! < 0)
    .slice(0, 3);
  const fresh = rows.filter((r) => r.delta == null).slice(0, 3);
  const list = (title: string, items: BoardRow[], tone: string) =>
    items.length > 0 && (
      <div className="grid gap-1 content-start min-w-0">
        <h3 className="cap">{title}</h3>
        {items.map((r) => (
          <div key={r.id} className="flex items-center gap-1.5 min-w-0 text-[13.5px] text-ink h-[28px]">
            <Link href={`/models/${r.id}`} className="flex items-center gap-2 min-w-0 hover:underline flex-1">
              <LabLogo lab={r.labId} name={r.labName || r.labId} color={r.color} size={15} />
              <span className="truncate">{r.name}</span>
            </Link>
            <span className={`font-mono text-[12px] tabular-nums shrink-0 ${tone}`}>
              {r.delta == null ? fmt(r.rating) : `${r.delta > 0 ? "+" : ""}${fmt(r.delta)}`}
            </span>
            <button
              type="button"
              className="pb-row-btn shrink-0"
              aria-pressed={plottedSet.has(r.id)}
              aria-label={`Plot ${r.name}`}
              title="Toggle on Over time chart"
              onClick={() => onTogglePlot(r.id)}
            >
              <IconChartLine size={13} stroke={1.8} />
            </button>
          </div>
        ))}
      </div>
    );
  if (!up.length && !down.length && !fresh.length) return null;
  return (
    <section
      aria-label="Changes since a week ago"
      className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3 gap-x-6 gap-y-4"
    >
      {list("Up this week", up, "text-[var(--good)]")}
      {list("Down this week", down, "text-[var(--danger)]")}
      {list("New this week", fresh, "text-grey")}
    </section>
  );
}

function HeadToHead({
  view,
  plottedIds,
  pair,
  onPair,
  sideTab,
  onSideTab,
  onPlotPair,
}: {
  view: BoardView;
  plottedIds: string[];
  pair: [string, string] | null;
  onPair: (p: [string, string]) => void;
  sideTab: "closest" | "upsets" | "lookup";
  onSideTab: (t: "closest" | "upsets" | "lookup") => void;
  onPlotPair: (ids: string[]) => void;
}) {
  const [scope, setScope] = useState<"top10" | "plotted" | "custom">("top10");
  const [customIds, setCustomIds] = useState<string[]>([]);
  const [hover, setHover] = useState<[number, number] | null>(null);
  const [allScope, setAllScope] = useState(true);

  const lookup = useMemo(() => pairLookup(view.h2h), [view.h2h]);
  const rowById = useMemo(() => new Map(view.rows.map((r) => [r.id, r])), [view.rows]);

  const activeModels = useMemo<ModelRef[]>(() => {
    const valid = new Map(view.h2h.models.map((m) => [m.id, m]));
    let ids: string[];
    if (scope === "plotted") ids = plottedIds.filter((id) => valid.has(id)).slice(0, H2H_CAP);
    else if (scope === "custom" && customIds.length >= 2)
      ids = customIds.filter((id) => valid.has(id)).slice(0, H2H_CAP);
    else ids = view.rows.slice(0, 10).map((r) => r.id);
    if (ids.length < 2) ids = view.rows.slice(0, 10).map((r) => r.id);
    return ids.flatMap((id) => {
      const m = valid.get(id);
      return m ? [m] : [];
    });
  }, [view, scope, plottedIds, customIds]);

  const subsetSet = useMemo(
    () => (allScope ? undefined : new Set(activeModels.map((m) => m.id))),
    [allScope, activeModels],
  );
  const closest = useMemo(() => closestPairs(view, subsetSet, 6), [view, subsetSet]);
  const upsets = useMemo(() => upsetPairs(view, subsetSet, 6), [view, subsetSet]);

  const effectivePair: [string, string] = useMemo(() => {
    if (pair && rowById.has(pair[0]) && rowById.has(pair[1]) && pair[0] !== pair[1]) return pair;
    return [view.rows[0]?.id ?? "", view.rows[1]?.id ?? ""];
  }, [pair, rowById, view.rows]);

  const n = activeModels.length;
  if (n < 2) return null;

  const hoverRec = hover ? lookup(activeModels[hover[0]].id, activeModels[hover[1]].id) : null;
  const tip =
    hover && hoverRec && hoverRec.both >= 5
      ? `${activeModels[hover[0]].name} placed above ${activeModels[hover[1]].name} in ${Math.round(hoverRec.share * 100)}% of ${fmt(hoverRec.both)} rankings. Click to inspect.`
      : "Share of rankings where the row model is placed above the column model. Click any cell for 1v1 detail.";

  const pairA = rowById.get(effectivePair[0]),
    pairB = rowById.get(effectivePair[1]);
  const pairRec = pairA && pairB ? lookup(pairA.id, pairB.id) : null;
  const pairExp = pairA && pairB ? eloExpected(pairA.rating, pairB.rating) : null;

  return (
    <div id="h2h-section" className="grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,auto)_minmax(0,1fr)] items-start">
      <section aria-labelledby="h2h" className="grid gap-3 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="h2h" className="font-serif text-[26px] leading-tight text-ink">
            Head to head
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="seg" role="group" aria-label="Matrix models">
              <button type="button" aria-pressed={scope === "top10"} onClick={() => setScope("top10")}>
                Top 10
              </button>
              <button
                type="button"
                aria-pressed={scope === "plotted"}
                disabled={plottedIds.length < 3}
                onClick={() => setScope("plotted")}
              >
                Plotted
              </button>
            </div>
            <ModelPicker
              label="Models"
              models={view.rows}
              selected={activeModels.map((m) => m.id)}
              max={H2H_CAP}
              onChange={(ids) => {
                setCustomIds(ids);
                setScope(ids.length >= 2 ? "custom" : "top10");
              }}
              onPreset={() => setScope("top10")}
            />
          </div>
        </div>
        <p className="cap min-h-[17px]" aria-live="polite">
          {tip}
        </p>
        <div className="h2h-scroll">
          <div
            className="h2h"
            style={{ gridTemplateColumns: `minmax(78px,152px) repeat(${n}, minmax(26px, 44px))` }}
            onMouseLeave={() => setHover(null)}
          >
            <span />
            {activeModels.map((m, j) => (
              <span key={m.id} className={`h2h-col ${hover?.[1] === j ? "text-ink" : ""}`} title={m.name}>
                <LabLogo lab={m.labId} name={m.labName || m.labId} color={m.color} size={14} />
              </span>
            ))}
            {activeModels.map((row, i) => [
              <span
                key={`${row.id}-name`}
                className={`truncate text-[12.5px] pr-2 self-center ${hover?.[0] === i ? "text-ink" : "text-ink-2"}`}
              >
                {row.name}
              </span>,
              ...activeModels.map((col, j) => {
                const rec = i === j ? null : lookup(row.id, col.id);
                const s = rec && rec.both >= 5 ? rec.share : null;
                const picked =
                  (effectivePair[0] === row.id && effectivePair[1] === col.id) ||
                  (effectivePair[1] === row.id && effectivePair[0] === col.id);
                const tint =
                  s == null
                    ? undefined
                    : s >= 0.5
                      ? `color-mix(in oklab, var(--indigo) ${Math.round((s - 0.5) * 2 * 85)}%, transparent)`
                      : `color-mix(in oklab, var(--danger) ${Math.round((0.5 - s) * 2 * 85)}%, transparent)`;
                return (
                  <button
                    key={`${row.id}-${col.id}`}
                    type="button"
                    disabled={i === j}
                    data-picked={sideTab === "lookup" && picked ? "true" : undefined}
                    className={`h2h-cell ${i === j ? "h2h-self" : ""} ${s != null && Math.abs(s - 0.5) > 0.3 ? "h2h-strong" : ""}`}
                    style={{ background: tint }}
                    onMouseEnter={() => setHover([i, j])}
                    onClick={() => {
                      if (i !== j) {
                        onPair([row.id, col.id]);
                        onSideTab("lookup");
                      }
                    }}
                    aria-label={
                      s == null ? `${row.name} vs ${col.name}` : `${row.name} above ${col.name} ${Math.round(s * 100)}%`
                    }
                  >
                    {s == null ? "" : Math.round(s * 100)}
                  </button>
                );
              }),
            ])}
          </div>
        </div>
      </section>

      <section aria-label="Matchup insights" className="grid gap-4 min-w-0 max-w-[480px] lg:pt-[4px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="seg" role="group" aria-label="Matchup view">
            <button type="button" aria-pressed={sideTab === "closest"} onClick={() => onSideTab("closest")}>
              Closest calls
            </button>
            <button type="button" aria-pressed={sideTab === "upsets"} onClick={() => onSideTab("upsets")}>
              Upsets
            </button>
            <button type="button" aria-pressed={sideTab === "lookup"} onClick={() => onSideTab("lookup")}>
              1v1 lookup
            </button>
          </div>
          {sideTab !== "lookup" && (
            <button type="button" className="cap underline hover:text-ink" onClick={() => setAllScope((v) => !v)}>
              {allScope ? `All ${view.rows.length} models` : "Grid only"}
            </button>
          )}
        </div>

        {sideTab === "closest" && (
          <div className="grid gap-3.5">
            {closest.map(({ a, b, share: sh, both }) => {
              const lead = sh >= 0.5 ? a : b,
                other = sh >= 0.5 ? b : a,
                pc = Math.round(Math.max(sh, 1 - sh) * 100);
              return (
                <button
                  key={`${a.id}-${b.id}`}
                  type="button"
                  className="grid gap-1.5 text-left group"
                  onClick={() => {
                    onPair([lead.id, other.id]);
                    onSideTab("lookup");
                  }}
                >
                  <div className="flex items-start gap-3 text-[13.5px] text-ink min-w-0">
                    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0 group-hover:underline">
                      <LabLogo lab={lead.labId} name={lead.labName || lead.labId} color={lead.color} size={15} />
                      <span>{lead.name}</span>
                      <span className="text-grey">over</span>
                      <LabLogo lab={other.labId} name={other.labName || other.labId} color={other.color} size={15} />
                      <span>{other.name}</span>
                    </span>
                    <span className="ml-auto font-mono text-[12px] tabular-nums text-ink-2 shrink-0">{pc}%</span>
                  </div>
                  <div className="flex h-[4px] rounded-full overflow-hidden bg-[var(--hair)]" aria-hidden="true">
                    <span className="bg-indigo" style={{ width: `${pc}%` }} />
                  </div>
                  <span className="cap">{fmt(both)} rankings</span>
                </button>
              );
            })}
            {!closest.length && <p className="cap">Not enough shared rankings in this selection.</p>}
          </div>
        )}

        {sideTab === "upsets" && (
          <div className="grid gap-3.5">
            <p className="cap">Pairs where the lower-Elo model outperforms what ratings predict head to head.</p>
            {upsets.map(({ a, b, share: sh, both, expected }) => {
              const pc = Math.round(sh * 100),
                exp = expected != null ? Math.round(expected * 100) : null;
              return (
                <button
                  key={`${a.id}-${b.id}`}
                  type="button"
                  className="grid gap-1.5 text-left group"
                  onClick={() => {
                    onPair([a.id, b.id]);
                    onSideTab("lookup");
                  }}
                >
                  <div className="flex items-start gap-3 text-[13.5px] text-ink min-w-0">
                    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0 group-hover:underline">
                      <LabLogo lab={a.labId} name={a.labName || a.labId} color={a.color} size={15} />
                      <span>{a.name}</span>
                      <span className="text-grey">vs</span>
                      <LabLogo lab={b.labId} name={b.labName || b.labId} color={b.color} size={15} />
                      <span>{b.name}</span>
                    </span>
                    <span className="ml-auto font-mono text-[12px] tabular-nums text-indigo shrink-0">{pc}%</span>
                  </div>
                  <div className="flex h-[4px] rounded-full overflow-hidden bg-[var(--hair)]" aria-hidden="true">
                    <span className="bg-indigo" style={{ width: `${pc}%` }} />
                  </div>
                  <span className="cap">
                    {fmt(both)} rankings{exp != null ? ` · Elo expected ${exp}%` : ""}
                  </span>
                </button>
              );
            })}
            {!upsets.length && <p className="cap">No notable upsets in this selection.</p>}
          </div>
        )}

        {sideTab === "lookup" && pairA && pairB && (
          <div className="grid gap-4 border hairline rounded-[4px] bg-[var(--white)] p-4">
            <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
              <select
                aria-label="First model"
                value={pairA.id}
                onChange={(e) => onPair([e.target.value, e.target.value === pairB.id ? pairA.id : pairB.id])}
                className="h-9 pl-2.5 pr-7 border hairline rounded-[4px] bg-[var(--bone)] text-[13px] text-ink"
              >
                {view.rows.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({fmt(r.rating)})
                  </option>
                ))}
              </select>
              <span className="cap text-center">vs</span>
              <select
                aria-label="Second model"
                value={pairB.id}
                onChange={(e) => onPair([e.target.value === pairA.id ? pairB.id : pairA.id, e.target.value])}
                className="h-9 pl-2.5 pr-7 border hairline rounded-[4px] bg-[var(--bone)] text-[13px] text-ink"
              >
                {view.rows.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({fmt(r.rating)})
                  </option>
                ))}
              </select>
            </div>

            {pairRec && pairRec.both > 0 ? (
              <div className="grid gap-2.5">
                <div className="flex items-baseline justify-between text-[14px]">
                  <span className="flex items-center gap-1.5 text-ink font-medium">
                    <LabLogo lab={pairA.labId} name={pairA.labName || pairA.labId} color={pairA.color} size={15} />
                    {pairA.name}
                  </span>
                  <span className="font-mono text-[18px] tabular-nums text-indigo">
                    {Math.round(pairRec.share * 100)}%
                  </span>
                </div>
                <div className="flex h-[6px] rounded-full overflow-hidden bg-[var(--hair)]" aria-hidden="true">
                  <span className="bg-indigo" style={{ width: `${pairRec.share * 100}%` }} />
                </div>
                <div className="flex items-baseline justify-between text-[14px]">
                  <span className="flex items-center gap-1.5 text-ink-2">
                    <LabLogo lab={pairB.labId} name={pairB.labName || pairB.labId} color={pairB.color} size={15} />
                    {pairB.name}
                  </span>
                  <span className="font-mono text-[14px] tabular-nums text-grey">
                    {Math.round((1 - pairRec.share) * 100)}%
                  </span>
                </div>
                <p className="cap pt-1 border-t border-hair-2">
                  {fmt(pairRec.both)} shared rankings ({fmt(pairRec.above)} to {fmt(pairRec.both - pairRec.above)}) ·
                  Rating gap {fmt(Math.abs(pairA.rating - pairB.rating))} Elo
                  {pairExp != null ? ` (Elo expected ${Math.round(pairExp * 100)}%)` : ""}
                </p>
              </div>
            ) : (
              <p className="cap py-2">
                No shared rankings between {pairA.name} and {pairB.name} in this focus yet.
              </p>
            )}

            <div className="flex flex-wrap items-center gap-4 text-[12px]">
              <button
                type="button"
                className="text-indigo hover:underline"
                onClick={() => onPlotPair([pairA.id, pairB.id])}
              >
                Plot both over time
              </button>
              <Link
                href={`/models/${pairA.id}/compare?with=${pairB.id}`}
                className="text-ink-2 hover:text-ink underline"
              >
                Compare benchmarks
              </Link>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export function PriorsBenchBoard({ data, initial }: { data: BoardData; initial?: Partial<ExploreState> }) {
  const [focus, setFocus] = useState(initial?.focus ?? "all");
  const [chartTab, setChartTab] = useState<ChartTab>(initial?.chart ?? "elo");
  const [range, setRange] = useState<RangeKey>(initial?.range ?? "all");
  const [preset, setPreset] = useState<HistoryPreset>(initial?.preset ?? "top10");
  const [customIds, setCustomIds] = useState<string[]>(initial?.models ?? []);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [pair, setPair] = useState<[string, string] | null>(initial?.pair ?? null);
  const [h2hTab, setH2hTab] = useState<"closest" | "upsets" | "lookup">(initial?.pair ? "lookup" : "closest");

  const view = useMemo(() => data.views.find((v) => v.key === focus) ?? data.views[0], [data.views, focus]);

  const selectedIds = useMemo(() => {
    const valid = new Set(view.history.series.map((s) => s.id));
    if (preset === "custom") return customIds.filter((id) => valid.has(id));
    return presetModelIds(view, preset).filter((id) => valid.has(id));
  }, [view, preset, customIds]);

  const plottedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  // Keep URL in sync with exploration state without interrupting navigation.
  useEffect(() => {
    if (leaving()) return;
    const next = formatExploreSearch({
      focus: view.key,
      chart: chartTab,
      range,
      preset,
      models: selectedIds,
      pair: pair ?? undefined,
    });
    if (next !== window.location.search) window.history.replaceState(null, "", `/priorsbench${next}`);
  }, [view.key, chartTab, range, preset, selectedIds, pair]);

  const handleFocus = useCallback((next: string) => {
    setFocus(next);
    track("priorsbench_explored", { action: "focus", value: next });
  }, []);
  const handleChartTab = useCallback((next: ChartTab) => {
    setChartTab(next);
    track("priorsbench_explored", { action: "chart", value: next });
  }, []);
  const handlePreset = useCallback((p: Exclude<HistoryPreset, "custom">) => {
    setPreset(p);
    setCustomIds([]);
    track("priorsbench_explored", { action: "preset", value: p });
  }, []);
  const handleSelectIds = useCallback((ids: string[]) => {
    setPreset("custom");
    setCustomIds(ids);
    track("priorsbench_explored", { action: "custom_models", count: ids.length });
  }, []);
  const handleExpand = useCallback((id: string | null) => {
    setExpandedId(id);
    if (id) track("priorsbench_explored", { action: "expand", model: id });
  }, []);
  const handleTogglePlot = useCallback(
    (id: string) => {
      const base = preset === "custom" ? customIds : presetModelIds(view, preset);
      const next = base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
      setPreset("custom");
      setCustomIds(next);
      if (chartTab !== "elo" && chartTab !== "rank") setChartTab("elo");
      track("priorsbench_explored", { action: "plot_toggle", model: id });
    },
    [preset, customIds, view, chartTab],
  );

  const handlePlotIds = useCallback(
    (ids: string[]) => {
      setPreset("custom");
      setCustomIds(ids);
      if (chartTab !== "elo" && chartTab !== "rank") setChartTab("elo");
      track("priorsbench_explored", { action: "plot_rivals", count: ids.length });
      document.getElementById("explore-chart")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    },
    [chartTab],
  );

  const handleInspectPair = useCallback((a: string, b: string) => {
    setPair([a, b]);
    setH2hTab("lookup");
    track("priorsbench_explored", { action: "lookup", pair: `${a},${b}` });
    document.getElementById("h2h-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const stats: [string, string][] = [
    [
      fmt(view.key === "all" ? data.totals.rankings : view.rankings),
      view.key === "all" ? "rankings" : `${view.label.toLowerCase()} rankings`,
    ],
    [fmt(data.totals.votes), "head-to-head votes"],
    [String(view.rows.length), "models rated"],
    [shortDate(data.totals.since), "first ranking"],
  ];

  const floor = Math.min(...view.rows.map((r) => r.rating));

  return (
    <div className="grid gap-12">
      <div className="grid gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-end">
        <div className="grid gap-6">
          <div className="grid gap-2">
            <h1 className="font-serif text-[40px] sm:text-[52px] leading-none text-ink">PriorsBench</h1>
            <p className="text-[15px] text-ink-2">The models people rank highest on Priors.</p>
          </div>
          <dl className="grid grid-cols-2 sm:grid-cols-[repeat(4,auto)] gap-x-8 gap-y-4 w-fit">
            {stats.map(([n, label]) => (
              <div key={label} className="flex flex-col">
                <dt className="cap order-2 whitespace-nowrap">{label}</dt>
                <dd className="order-1 font-mono text-[22px] sm:text-[24px] tabular-nums text-ink leading-tight whitespace-nowrap">
                  {n}
                </dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap items-center gap-3">
            {data.views.length > 1 && (
              <>
                <div className="max-sm:hidden">
                  <div className="seg" role="group" aria-label="Focus">
                    {data.views.map((v) => (
                      <button
                        key={v.key}
                        type="button"
                        aria-pressed={v.key === view.key}
                        onClick={() => handleFocus(v.key)}
                      >
                        {v.label}
                      </button>
                    ))}
                  </div>
                </div>
                <select
                  className="sm:hidden h-9 px-3 border hairline rounded-[4px] bg-[var(--white)] text-[14px] text-ink"
                  aria-label="Focus"
                  value={view.key}
                  onChange={(e) => handleFocus(e.target.value)}
                >
                  {data.views.map((v) => (
                    <option key={v.key} value={v.key}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </>
            )}
            <Link
              href="/rank"
              className="btn-quiet inline-flex items-center h-9 px-3.5 text-[13px] text-ink hover:border-ink"
            >
              Add your ranking
            </Link>
          </div>
        </div>
        <Podium rows={view.rows.slice(0, 3)} floor={floor} />
      </div>

      <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] items-start">
        <Board
          data={data}
          view={view}
          plottedSet={plottedSet}
          onTogglePlot={handleTogglePlot}
          onHover={setHighlightId}
          expandedId={expandedId}
          onExpand={handleExpand}
          onPlotWithRivals={handlePlotIds}
          onInspectPair={handleInspectPair}
        />
        <div className="grid gap-8 min-w-0">
          <ExploreCharts
            data={data}
            view={view}
            tab={chartTab}
            onTab={handleChartTab}
            range={range}
            onRange={setRange}
            preset={preset}
            selectedIds={selectedIds}
            onPreset={handlePreset}
            onSelectIds={handleSelectIds}
            highlightId={highlightId}
            onPickModel={(id) => {
              setExpandedId(id);
              setHighlightId(id);
            }}
          />
          <Movers rows={view.rows} plottedSet={plottedSet} onTogglePlot={handleTogglePlot} />
        </div>
      </div>

      <HeadToHead
        view={view}
        plottedIds={selectedIds}
        pair={pair}
        onPair={setPair}
        sideTab={h2hTab}
        onSideTab={setH2hTab}
        onPlotPair={handlePlotIds}
      />
    </div>
  );
}
