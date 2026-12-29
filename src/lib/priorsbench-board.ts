import { FOCUS_IDS, type Snapshot } from "@/data/types";
import { computeIndex, defaultConfig, selectVariants } from "@/engine";
import { FOCUSES } from "@/onboarding/focus";
import { giveWay } from "./give-way";
import {
  countVotes,
  dedupe,
  headToHead,
  historySteps,
  rankBands,
  rateSteps,
  rateVotes,
  voteCount,
  type Ranking,
} from "./priorsbench";

/** Everything the /priorsbench page draws, computed on the server from the rankings and the snapshot's model names and labs. */
export interface ModelRef {
  id: string;
  name: string;
  labId: string;
  labName: string;
  color?: string;
}
export interface BoardRow extends ModelRef {
  rating: number;
  ci?: [number, number];
  band: [number, number];
  rankings: number;
  /** Rating change over the last week; null when the model was not rated a week ago. */
  delta: number | null;
  /** Places moved up over the last week. */
  move: number | null;
  /** All-time peak daily Elo in this view and the date it was reached. */
  peak?: { rating: number; date: string };
  /** Standing on the default benchmark index, for comparing human belief against measured benchmarks. */
  benchRank?: number;
  benchScore?: number;
}
export interface BoardSeries extends ModelRef {
  values: (number | null)[];
}
/** Compact upper-triangle head-to-head: each entry is `[i, j, above, both]` for i < j with both > 0. */
export interface CompactH2H {
  models: ModelRef[];
  pairs: [number, number, number, number][];
}
export interface BoardView {
  key: string;
  label: string;
  rankings: number;
  rows: BoardRow[];
  history: { dates: string[]; series: BoardSeries[] };
  h2h: CompactH2H;
}
export interface DailyActivity {
  dates: string[];
  total: number[];
  byFocus: Record<string, number[]>;
}
export interface BoardData {
  views: BoardView[];
  totals: { rankings: number; votes: number; models: number; since: string };
  benchIndexName?: string;
  activity: DailyActivity;
}

const DAY = 86_400_000,
  MIN_VIEW = 8;
const round1 = (x: number) => Math.round(x * 10) / 10;

function compactH2H(rankings: Ranking[], models: ModelRef[]): CompactH2H {
  const mat = headToHead(
    rankings,
    models.map((m) => m.id),
  );
  const pairs: [number, number, number, number][] = [];
  for (let i = 0; i < models.length; i++) {
    for (let j = i + 1; j < models.length; j++) {
      const c = mat[i][j];
      if (c.both > 0) pairs.push([i, j, round1(c.above), round1(c.both)]);
    }
  }
  return { models, pairs };
}

function dailyActivity(kept: Ranking[], now: number): DailyActivity {
  if (!kept.length) return { dates: [], total: [], byFocus: {} };
  const firstDay = Math.floor(Math.min(...kept.map((r) => r.createdAt)) / DAY);
  const lastDay = Math.floor(now / DAY);
  const dates: string[] = [],
    total: number[] = [];
  const byFocus: Record<string, number[]> = Object.fromEntries(FOCUSES.map((f) => [f.id, []]));
  const counts = new Map<string, number>(),
    focusCounts = new Map<string, number>();
  for (const r of kept) {
    const iso = new Date(r.createdAt).toISOString().slice(0, 10);
    counts.set(iso, (counts.get(iso) ?? 0) + 1);
    const fk = `${r.focus}|${iso}`;
    focusCounts.set(fk, (focusCounts.get(fk) ?? 0) + 1);
  }
  for (let d = firstDay; d <= lastDay; d++) {
    const iso = new Date(d * DAY).toISOString().slice(0, 10);
    dates.push(iso);
    total.push(counts.get(iso) ?? 0);
    for (const f of FOCUSES) byFocus[f.id].push(focusCounts.get(`${f.id}|${iso}`) ?? 0);
  }
  return { dates, total, byFocus };
}

function benchmarkStandings(snapshot: Snapshot | null): {
  name?: string;
  byId: Map<string, { rank: number; score: number }>;
} {
  const byId = new Map<string, { rank: number; score: number }>();
  if (!snapshot?.benchmarks.length || !snapshot.observations.length) return { byId };
  try {
    const cfg = defaultConfig(snapshot);
    const ranked = selectVariants(computeIndex(snapshot, { ...cfg, variants: "all" }).ranked, "best");
    ranked.forEach((r, i) => byId.set(r.model.id, { rank: i + 1, score: round1(r.score) }));
    return { name: cfg.name, byId };
  } catch {
    return { byId };
  }
}

/** Runs a calculation that pauses after each step, letting the server's other requests through at every pause. */
async function inTurns<T>(steps: Generator<void, T>): Promise<T> {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
    await giveWay();
  }
}

/** Some 800 fits over all the votes, 2.5 s of work, made every 15 minutes while people visit: in turns, so nobody else on the server waits for it. */
export async function buildBoard(rankings: Ranking[], snapshot: Snapshot | null, now = Date.now()): Promise<BoardData> {
  const models = new Map(snapshot?.models.map((m) => [m.id, m]));
  const labs = new Map(snapshot?.labs.map((l) => [l.id, l]));
  const known = (id: string) => models.has(id);
  const who = (id: string): ModelRef => {
    const m = models.get(id),
      lab = labs.get(m?.labId ?? "");
    return { id, name: m?.name ?? id, labId: m?.labId ?? "", labName: lab?.name ?? m?.labId ?? "", color: lab?.color };
  };
  const kept = dedupe(rankings).filter(
    (r) => r.createdAt <= now && FOCUS_IDS.includes(r.focus as never) && r.lineup.some(known),
  );
  const bench = benchmarkStandings(snapshot);

  const view = async (key: string, label: string, focus?: string): Promise<BoardView> => {
    const sub = focus ? rankings.filter((r) => r.focus === focus) : rankings;
    const subKept = focus ? kept.filter((r) => r.focus === focus) : kept;
    const votes = countVotes(sub, { known });
    const now_ = await inTurns(rateSteps(votes, now, focus ? 60 : 100));
    const before = rateVotes(votes, now - 7 * DAY);
    const prev = new Map(before.map((r, i) => [r.modelId, { rating: r.rating, place: i + 1 }]));
    const bands = rankBands(now_);

    // Daily history across every model ever rated in this view, ordered by current rank then peak rating.
    const days = await inTurns(historySteps(sub, { now, votes, stepDays: 1 }));
    const dates = days.map((d) => d.date);
    const dayMaps = days.map((d) => new Map(d.ratings.map((r) => [r.modelId, r.rating])));
    const peaks = new Map<string, { rating: number; date: string }>();
    days.forEach((d) => {
      for (const r of d.ratings) {
        const cur = peaks.get(r.modelId);
        if (!cur || r.rating > cur.rating) peaks.set(r.modelId, { rating: r.rating, date: d.date });
      }
    });
    const currentIds = now_.map((r) => r.modelId);
    const currentSet = new Set(currentIds);
    const formerIds = [...peaks.keys()]
      .filter((id) => !currentSet.has(id))
      .sort((a, b) => (peaks.get(b)?.rating ?? 0) - (peaks.get(a)?.rating ?? 0));
    const seriesIds = [...currentIds, ...formerIds];
    const series: BoardSeries[] = seriesIds.map((id) => ({
      ...who(id),
      values: dayMaps.map((m) => m.get(id) ?? null),
    }));

    const rows: BoardRow[] = now_.map((r, i) => {
      const p = prev.get(r.modelId),
        b = bench.byId.get(r.modelId);
      return {
        ...who(r.modelId),
        rating: r.rating,
        ci: r.ci,
        band: bands.get(r.modelId)!,
        rankings: r.rankings,
        delta: p ? round1(r.rating - p.rating) : null,
        move: p ? p.place - (i + 1) : null,
        peak: peaks.get(r.modelId),
        ...(b ? { benchRank: b.rank, benchScore: b.score } : {}),
      };
    });
    const h2h = compactH2H(
      subKept,
      rows.map((r) => ({ id: r.id, name: r.name, labId: r.labId, labName: r.labName, color: r.color })),
    );
    return { key, label, rankings: subKept.length, rows, history: { dates, series }, h2h };
  };

  const all = await view("all", "All"),
    views = [all];
  for (const f of FOCUSES) {
    const v = await view(f.id, f.name, f.id);
    if (v.rows.length >= MIN_VIEW) views.push(v);
  }
  const first = Math.min(...kept.map((r) => r.createdAt));
  return {
    views,
    totals: {
      rankings: kept.length,
      votes: voteCount(kept),
      models: all.rows.length,
      since: new Date(Number.isFinite(first) ? first : now).toISOString().slice(0, 10),
    },
    benchIndexName: bench.name,
    activity: dailyActivity(kept, now),
  };
}
