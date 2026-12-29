import type { BoardRow, BoardSeries, BoardView, CompactH2H, ModelRef } from "./priorsbench-board";

export type ChartTab = "elo" | "rank" | "benchmarks" | "activity";
export type RangeKey = "30d" | "60d" | "all";
export type SortKey = "rating" | "delta" | "rankings" | "gap";
export type HistoryPreset = "top10" | "top5" | "movers" | `lab:${string}` | "custom";

export interface PairRecord {
  above: number;
  both: number;
  share: number;
}
export interface PairSummary {
  a: ModelRef;
  b: ModelRef;
  above: number;
  both: number;
  share: number;
  expected?: number;
  surprise?: number;
}
export interface OpponentRecord {
  opponent: BoardRow;
  above: number;
  both: number;
  share: number;
  expected: number;
}

/** Expected win share from Bradley-Terry / Elo ratings (400 points = 10:1 odds). */
export function eloExpected(ratingA: number, ratingB: number): number {
  return 1 / (1 + 10 ** ((ratingB - ratingA) / 400));
}

/** O(1) bidirectional lookup over the compact upper-triangle head-to-head table. */
export function pairLookup(h2h: CompactH2H): (idA: string, idB: string) => PairRecord | null {
  const index = new Map(h2h.models.map((m, i) => [m.id, i]));
  const byKey = new Map<number, [number, number]>();
  const n = h2h.models.length;
  for (const [i, j, above, both] of h2h.pairs) byKey.set(i * n + j, [above, both]);
  return (idA, idB) => {
    if (idA === idB) return null;
    const i = index.get(idA),
      j = index.get(idB);
    if (i == null || j == null) return null;
    if (i < j) {
      const hit = byKey.get(i * n + j);
      return hit && hit[1] > 0 ? { above: hit[0], both: hit[1], share: hit[0] / hit[1] } : null;
    }
    const hit = byKey.get(j * n + i);
    if (!hit || hit[1] <= 0) return null;
    const above = Math.max(0, hit[1] - hit[0]);
    return { above, both: hit[1], share: above / hit[1] };
  };
}

/** Per-day overall board rank (1 = highest Elo on that day) across every model in the view's history. */
export function dailyRanks(series: BoardSeries[]): Map<string, (number | null)[]> {
  const days = series[0]?.values.length ?? 0;
  const out = new Map<string, (number | null)[]>(series.map((s) => [s.id, Array<number | null>(days).fill(null)]));
  for (let d = 0; d < days; d++) {
    const present = series.flatMap((s) => {
      const v = s.values[d];
      return v == null ? [] : [{ id: s.id, v }];
    });
    present.sort((a, b) => b.v - a.v);
    present.forEach((p, i) => {
      out.get(p.id)![d] = i + 1;
    });
  }
  return out;
}

/** Slice dates and selected series to `30d`, `60d`, or `all`, trimming leading all-null days so newer models fill the plot. */
export function sliceHistory(
  dates: string[],
  series: { id: string; values: (number | null)[] }[],
  range: RangeKey,
): { dates: string[]; start: number } {
  const n = dates.length;
  if (!n) return { dates: [], start: 0 };
  const baseStart = range === "30d" ? Math.max(0, n - 30) : range === "60d" ? Math.max(0, n - 60) : 0;
  let firstNonNull = n;
  for (const s of series) {
    for (let i = baseStart; i < n; i++) {
      if (s.values[i] != null) {
        if (i < firstNonNull) firstNonNull = i;
        break;
      }
    }
  }
  const start = firstNonNull < n ? firstNonNull : baseStart;
  return { dates: dates.slice(start), start };
}

/** Default model IDs for a history preset (`top10`, `top5`, `movers`, or `lab:<id>`). */
export function presetModelIds(view: BoardView, preset: Exclude<HistoryPreset, "custom">): string[] {
  if (preset === "top10") return view.rows.slice(0, 10).map((r) => r.id);
  if (preset === "top5") return view.rows.slice(0, 5).map((r) => r.id);
  if (preset === "movers") {
    const moved = view.rows
      .filter((r) => r.delta != null && Math.abs(r.delta) >= 1)
      .sort((a, b) => Math.abs(b.delta!) - Math.abs(a.delta!));
    const picks = moved.slice(0, 8).map((r) => r.id);
    return picks.length >= 2 ? picks : view.rows.slice(0, 8).map((r) => r.id);
  }
  const labId = preset.slice(4);
  return view.rows.filter((r) => r.labId === labId).map((r) => r.id);
}

/** Closest head-to-head matchups across the given model subset (or whole view when omitted). */
export function closestPairs(view: BoardView, subset?: Set<string>, limit = 6): PairSummary[] {
  const byId = new Map(view.rows.map((r) => [r.id, r]));
  const raw = view.h2h.pairs.flatMap(([i, j, above, both]) => {
    const a = view.h2h.models[i],
      b = view.h2h.models[j];
    if (subset && (!subset.has(a.id) || !subset.has(b.id))) return [];
    const ra = byId.get(a.id),
      rb = byId.get(b.id);
    return [
      { a, b, above, both, share: above / both, expected: ra && rb ? eloExpected(ra.rating, rb.rating) : undefined },
    ];
  });
  const strict = raw.filter((p) => p.both >= 20);
  const pool = strict.length >= limit ? strict : raw.filter((p) => p.both >= 5);
  return pool.sort((x, y) => Math.abs(x.share - 0.5) - Math.abs(y.share - 0.5) || y.both - x.both).slice(0, limit);
}

/** Pairs where the lower-Elo model beat the higher-Elo model head to head (or exceeded Elo expectation most). */
export function upsetPairs(view: BoardView, subset?: Set<string>, limit = 6): PairSummary[] {
  const byId = new Map(view.rows.map((r) => [r.id, r]));
  const raw: PairSummary[] = [];
  for (const [i, j, above, both] of view.h2h.pairs) {
    if (both < 10) continue;
    const a = view.h2h.models[i],
      b = view.h2h.models[j];
    if (subset && (!subset.has(a.id) || !subset.has(b.id))) continue;
    const ra = byId.get(a.id),
      rb = byId.get(b.id);
    if (!ra || !rb) continue;
    // Orient so `underdog` has the lower Elo rating.
    const aHigher = ra.rating >= rb.rating;
    const underdog = aHigher ? b : a,
      fav = aHigher ? a : b;
    const uAbove = aHigher ? Math.max(0, both - above) : above;
    const share = uAbove / both;
    const expected = eloExpected(Math.min(ra.rating, rb.rating), Math.max(ra.rating, rb.rating));
    const surprise = share - expected;
    if (surprise > 0.04) raw.push({ a: underdog, b: fav, above: uAbove, both, share, expected, surprise });
  }
  return raw
    .sort(
      (x, y) =>
        (y.share > 0.5 ? 1 : 0) - (x.share > 0.5 ? 1 : 0) || (y.surprise ?? 0) - (x.surprise ?? 0) || y.both - x.both,
    )
    .slice(0, limit);
}

/** All head-to-head opponents for one model, sorted by opponent rating (best opponents first). */
export function modelOpponents(view: BoardView, modelId: string, minBoth = 5): OpponentRecord[] {
  const me = view.rows.find((r) => r.id === modelId);
  if (!me) return [];
  const lookup = pairLookup(view.h2h);
  const out: OpponentRecord[] = [];
  for (const opp of view.rows) {
    if (opp.id === modelId) continue;
    const rec = lookup(modelId, opp.id);
    if (!rec || rec.both < minBoth) continue;
    out.push({ opponent: opp, ...rec, expected: eloExpected(me.rating, opp.rating) });
  }
  return out;
}

/** Priors rank minus Benchmark rank: positive means humans rate the model higher than benchmarks do. */
export function beliefGap(priorsRank: number, benchRank?: number): number | null {
  return benchRank == null ? null : benchRank - priorsRank;
}

/** Sort rows by Rating, 7d Elo delta, Rankings count, or belief-vs-benchmark gap. */
export function sortRows(rows: BoardRow[], by: SortKey, dir: "asc" | "desc", rankOf: Map<string, number>): BoardRow[] {
  const sign = dir === "desc" ? -1 : 1;
  const val = (r: BoardRow): number | null => {
    if (by === "rating") return r.rating;
    if (by === "delta") return r.delta;
    if (by === "rankings") return r.rankings;
    return beliefGap(rankOf.get(r.id) ?? 0, r.benchRank);
  };
  return [...rows].sort((a, b) => {
    const va = val(a),
      vb = val(b);
    if (va == null && vb == null) return b.rating - a.rating;
    if (va == null) return 1;
    if (vb == null) return -1;
    return (va - vb) * sign || b.rating - a.rating;
  });
}

export interface ExploreState {
  focus: string;
  chart: ChartTab;
  range: RangeKey;
  preset: HistoryPreset;
  models: string[];
  pair?: [string, string];
}

const CHARTS = new Set<ChartTab>(["elo", "rank", "benchmarks", "activity"]);
const RANGES = new Set<RangeKey>(["30d", "60d", "all"]);

export function parseExploreSearch(search: string, views: BoardView[]): Partial<ExploreState> {
  const q = new URLSearchParams(search);
  const out: Partial<ExploreState> = {};
  const f = q.get("focus");
  if (f && views.some((v) => v.key === f)) out.focus = f;
  const c = q.get("chart") as ChartTab | null;
  if (c && CHARTS.has(c)) out.chart = c;
  const r = q.get("range") as RangeKey | null;
  if (r && RANGES.has(r)) out.range = r;
  const view = views.find((v) => v.key === (out.focus ?? "all")) ?? views[0];
  const valid = new Set(view.history.series.map((s) => s.id));
  const m = q.get("models");
  if (m) {
    const list = m.split(",").filter((id) => valid.has(id));
    if (list.length) {
      out.preset = "custom";
      out.models = list;
    }
  } else {
    const p = q.get("preset");
    if (
      p === "top5" ||
      p === "top10" ||
      p === "movers" ||
      (p?.startsWith("lab:") && view.rows.some((x) => x.labId === p.slice(4)))
    ) {
      out.preset = p as HistoryPreset;
      out.models = presetModelIds(view, p as Exclude<HistoryPreset, "custom">);
    }
  }
  const pair = q.get("pair")?.split(",");
  if (pair?.length === 2 && pair[0] !== pair[1] && valid.has(pair[0]) && valid.has(pair[1]))
    out.pair = [pair[0], pair[1]];
  return out;
}

export function formatExploreSearch(s: ExploreState): string {
  const q = new URLSearchParams();
  if (s.focus !== "all") q.set("focus", s.focus);
  if (s.chart !== "elo") q.set("chart", s.chart);
  if (s.range !== "all") q.set("range", s.range);
  if (s.preset === "custom" && s.models.length) q.set("models", s.models.join(","));
  else if (s.preset !== "top10" && s.preset !== "custom") q.set("preset", s.preset);
  if (s.pair) q.set("pair", `${s.pair[0]},${s.pair[1]}`);
  const str = q.toString();
  return str ? `?${str}` : "";
}
