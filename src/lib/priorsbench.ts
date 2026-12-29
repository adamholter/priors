/**
 * PriorsBench: what Priors visitors believe, as a leaderboard. Every finished ranking on /rank (`convex/lineups.ts`) puts a lineup
 * of models in order, best first; each ordered pair in it counts as one vote that the higher model is better. The votes are fitted
 * with a Bradley-Terry model, the method behind arena leaderboards, and shown on an Elo scale. Shared by the scraper source
 * (`scripts/scrape/sources/priorsbench.ts`), which files the ratings as an ordinary board, and the /priorsbench page.
 *
 * - A ranking of n models gives n(n-1)/2 pairs, each weighted 1/(n-1), so a long lineup is not worth many short ones.
 * - The same lineup saved again within a day is one ranking (people refit, go back, save twice).
 * - Older rankings count less: a ranking's weight halves every `HALF_LIFE_DAYS`, so the board follows what people think now.
 * - Every model also plays one virtual game, drawn, against a fixed 1000-rated opponent. That keeps a model seen in few
 *   rankings near the middle instead of at an extreme, and pins the scale so ratings on different days line up.
 * - The rankings are anonymous, so the votes are untrusted: only the focuses the page offers count, and a day with far more rankings
 *   than usual (`BURST`) is scaled down to that cap, so a flood of saved rankings cannot move the board much on its own.
 */
import { FOCUS_IDS } from "@/data/types";

export const PRIORSBENCH_ID = "priorsbench";
export const PRIORSBENCH_URL = "https://mypriors.com/priorsbench";
/** Production Convex, the same public address the site's client uses. */
export const PRIORS_CONVEX_URL = "https://small-eel-326.convex.cloud";
export const HALF_LIFE_DAYS = 30;
/** Rankings a model needs, in the weighted window, to get a rating. */
export const MIN_RANKINGS = 15;
const DAY = 86_400_000;
/** A day counts as at most this many times the median day, and never less than `BURST_FLOOR` rankings. */
const BURST = 3,
  BURST_FLOOR = 60;
const FOCUSES = new Set<string>(FOCUS_IDS);

export interface Ranking {
  lineup: string[];
  focus: string;
  createdAt: number;
}
export interface Rating {
  modelId: string;
  rating: number;
  ci?: [number, number];
  rankings: number;
  weight: number;
}

/** Reads every finished ranking from Convex's public HTTP query API, a page at a time. */
export async function fetchRankings(
  convexUrl = PRIORS_CONVEX_URL,
  fetchJson: (url: string, init: RequestInit) => Promise<unknown> = async (url, init) =>
    (await fetch(url, init)).json(),
): Promise<Ranking[]> {
  const out: Ranking[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 200; page++) {
    const res = (await fetchJson(`${convexUrl}/api/query`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        path: "lineups:forBench",
        args: { paginationOpts: { numItems: 1000, cursor } },
        format: "json",
      }),
    })) as {
      status?: string;
      value?: { page: Ranking[]; isDone: boolean; continueCursor: string };
      errorMessage?: string;
    };
    if (res.status !== "success" || !res.value)
      throw new Error(`PriorsBench: Convex query failed: ${res.errorMessage ?? JSON.stringify(res).slice(0, 200)}`);
    out.push(...res.value.page);
    if (res.value.isDone) return out;
    cursor = res.value.continueCursor;
  }
  throw new Error("PriorsBench: too many pages");
}

/** Drops a ranking that repeats the same focus and lineup within a day of the last copy kept. */
export function dedupe(rankings: Ranking[]): Ranking[] {
  const last = new Map<string, number>();
  return [...rankings]
    .sort((a, b) => a.createdAt - b.createdAt)
    .filter((r) => {
      const key = `${r.focus}|${r.lineup.join(",")}`,
        prev = last.get(key);
      if (prev != null && r.createdAt - prev < DAY) return false;
      last.set(key, r.createdAt);
      return true;
    });
}

/** The most rankings a day counts as, given how many every day with rankings had. */
const dayCap = (sizes: Int32Array) => Math.max(BURST_FLOOR, BURST * (sizes.sort()[Math.floor(sizes.length / 2)] ?? 0));

/** Per ranking, the share of its weight it keeps once its day is capped at `BURST` times the median day. */
function dayScale(rankings: Ranking[]): Map<Ranking, number> {
  const byDay = new Map<number, Ranking[]>();
  for (const r of rankings) {
    const d = Math.floor(r.createdAt / DAY),
      list = byDay.get(d);
    if (list) list.push(r);
    else byDay.set(d, [r]);
  }
  const cap = dayCap(Int32Array.from(byDay.values(), (l) => l.length));
  const out = new Map<Ranking, number>();
  for (const list of byDay.values()) for (const r of list) out.set(r, Math.min(1, cap / list.length));
  return out;
}

/** The counted rankings, oldest first, as flat arrays: one pass over the ids, then the hundreds of fits behind a board only do sums. */
export interface Votes {
  /** Model ids in the order the rankings first name them. */
  ids: string[];
  created: Float64Array;
  /** Which day with rankings each ranking fell on, counted from the first. */
  day: Int32Array;
  days: number;
  /** Ranking `r` holds the models `slots[start[r]..start[r + 1]]`, best first, and the pairs `pairs[pairStart[r]..pairStart[r + 1]]`. */
  start: Int32Array;
  slots: Int32Array;
  pairStart: Int32Array;
  pairs: Int32Array;
  /** The two models of each pair, lower slot first, sorted by the first. */
  lo: Int32Array;
  hi: Int32Array;
}

/** Repeats, other focuses and unknown models dropped. A ranking left with one model holds no pairs, but still counts toward its day's size. */
export function countVotes(
  rankings: Ranking[],
  { known, focus }: { known?: (id: string) => boolean; focus?: string } = {},
): Votes {
  const kept = dedupe(rankings.filter((r) => FOCUSES.has(r.focus) && (!focus || r.focus === focus)));
  const index = new Map<string, number>(),
    ids: string[] = [],
    slots: number[] = [],
    start = new Int32Array(kept.length + 1),
    pairStart = new Int32Array(kept.length + 1),
    day = new Int32Array(kept.length);
  let days = 0;
  kept.forEach((r, k) => {
    if (k && Math.floor(r.createdAt / DAY) !== Math.floor(kept[k - 1].createdAt / DAY)) days++;
    day[k] = days;
    const lineup = [...new Set(r.lineup)].filter((id) => !known || known(id)),
      n = lineup.length < 2 ? 0 : lineup.length;
    if (n)
      for (const id of lineup) {
        let i = index.get(id);
        if (i == null) {
          i = ids.length;
          index.set(id, i);
          ids.push(id);
        }
        slots.push(i);
      }
    start[k + 1] = slots.length;
    pairStart[k + 1] = pairStart[k] + (n * (n - 1)) / 2;
  });
  // Number the pairs as they come up, then renumber them in (lo, hi) order.
  const n = ids.length,
    pairs = new Int32Array(pairStart[kept.length]),
    found = new Map<number, number>();
  let at = 0;
  for (let r = 0; r < kept.length; r++)
    for (let a = start[r]; a < start[r + 1]; a++)
      for (let b = a + 1; b < start[r + 1]; b++) {
        const key = Math.min(slots[a], slots[b]) * n + Math.max(slots[a], slots[b]);
        let g = found.get(key);
        if (g == null) found.set(key, (g = found.size));
        pairs[at++] = g;
      }
  const keys = Float64Array.from(found.keys()).sort(),
    place = new Int32Array(keys.length);
  keys.forEach((key, i) => {
    place[found.get(key)!] = i;
  });
  for (let i = 0; i < pairs.length; i++) pairs[i] = place[pairs[i]];
  return {
    ids,
    created: Float64Array.from(kept, (r) => r.createdAt),
    day,
    days: kept.length ? days + 1 : 0,
    start,
    slots: Int32Array.from(slots),
    pairStart,
    pairs,
    lo: Int32Array.from(keys, (k) => Math.floor(k / n)),
    hi: Int32Array.from(keys, (k) => k % n),
  };
}

/** `strength` is in natural log, so 0 is a 1000 rating. */
interface Fit {
  strength: Float64Array;
  rankings: Int32Array;
  weight: Float64Array;
}

/**
 * The log strengths that best explain the games, each model also having drawn one virtual game against a strength-1 (1000-rated) opponent.
 * Newton's method. The usual one-model-at-a-time updates (Hunter 2004) need thousands of rounds here, because a single virtual game holds
 * the whole scale in place: stopped at 300, they left ratings hundreds of points short and models out of order. `near` is a starting guess.
 */
function settle(
  wins: Float64Array,
  begin: Int32Array,
  rival: Int32Array,
  games: Float64Array,
  near?: Float64Array,
): Float64Array {
  const n = wins.length,
    soft = (x: number) => (x > 0 ? x + Math.log1p(Math.exp(-x)) : Math.log1p(Math.exp(x)));
  /** Minus the log likelihood, which only has one low point. */
  const cost = (t: Float64Array) => {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      sum += soft(t[i]) - (wins[i] + 0.5) * t[i];
      for (let g = begin[i]; g < begin[i + 1]; g++) sum += games[g] * (t[rival[g]] + soft(t[i] - t[rival[g]]));
    }
    return sum;
  };
  let at = near ? near.slice() : new Float64Array(n),
    now = cost(at);
  const h = Array.from({ length: n }, (_, i) => new Float64Array(i + 1)),
    step = new Float64Array(n);
  for (let round = 0; round < 100; round++) {
    for (const row of h) row.fill(0);
    for (let i = 0; i < n; i++) {
      const q = 1 / (1 + Math.exp(-at[i]));
      step[i] = wins[i] + 0.5 - q;
      h[i][i] = q * (1 - q);
    }
    for (let i = 0; i < n; i++)
      for (let g = begin[i]; g < begin[i + 1]; g++) {
        const j = rival[g],
          q = 1 / (1 + Math.exp(at[j] - at[i])),
          c = games[g] * q * (1 - q);
        step[i] -= games[g] * q;
        step[j] -= games[g] * (1 - q);
        h[i][i] += c;
        h[j][j] += c;
        h[j][i] -= c;
      }
    // Cholesky, then solve for the step in place.
    for (let i = 0; i < n; i++) {
      const row = h[i];
      for (let j = 0; j <= i; j++) {
        const other = h[j];
        let sum = row[j];
        for (let k = 0; k < j; k++) sum -= row[k] * other[k];
        row[j] = i === j ? Math.sqrt(sum) : sum / other[j];
      }
      for (let k = 0; k < i; k++) step[i] -= row[k] * step[k];
      step[i] /= row[i];
    }
    for (let i = n - 1; i >= 0; i--) {
      step[i] /= h[i][i];
      for (let k = 0; k < i; k++) step[k] -= h[i][k] * step[i];
    }
    const far = step.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
    // A step that overshoots is halved until it helps. Under 1e-3 it cannot overshoot, and the cost is too flat to compare.
    let size = 1,
      to = at.map((x, i) => x + step[i]),
      then = cost(to);
    while (far > 1e-3 && !(then <= now) && size > 1e-6) {
      size /= 2;
      to = at.map((x, i) => x + size * step[i]);
      then = cost(to);
    }
    at = to;
    now = then;
    // Each step roughly squares the error, so what is left after one this small is about 1e-6.
    if (far < 1e-3) break;
  }
  return at;
}

/** Fits the first `count` rankings as of `asOf`; `times` is how often a resample drew each, and `near` a starting guess. */
function fit(v: Votes, count: number, asOf: number, times?: Int32Array, near?: Float64Array): Fit {
  const n = v.ids.length,
    wins = new Float64Array(n),
    both = new Float64Array(v.lo.length),
    rankings = new Int32Array(n),
    weight = new Float64Array(n),
    size = new Int32Array(v.days);
  for (let r = 0; r < count; r++) size[v.day[r]] += times ? times[r] : 1;
  const cap = dayCap(size.filter((s) => s > 0));
  for (let r = 0; r < count; r++) {
    const drawn = times ? times[r] : 1,
      from = v.start[r],
      to = v.start[r + 1];
    if (!drawn || from === to) continue;
    const decay = 0.5 ** ((asOf - v.created[r]) / (HALF_LIFE_DAYS * DAY)) * Math.min(1, cap / size[v.day[r]]) * drawn,
      w = decay / (to - from - 1);
    for (let a = from; a < to; a++) {
      const i = v.slots[a];
      rankings[i] += drawn;
      weight[i] += decay;
      wins[i] += w * (to - 1 - a);
    }
    for (let k = v.pairStart[r], end = v.pairStart[r + 1]; k < end; k++) both[v.pairs[k]] += w;
  }
  // The games of model i against higher slots are `begin[i]..begin[i + 1]`.
  const begin = new Int32Array(n + 1),
    rival = new Int32Array(both.length),
    games = new Float64Array(both.length);
  let m = 0;
  for (let g = 0; g < both.length; g++)
    if (both[g] > 0) {
      rival[m] = v.hi[g];
      games[m++] = both[g];
      begin[v.lo[g] + 1] = m;
    }
  for (let i = 1; i <= n; i++) if (!begin[i]) begin[i] = begin[i - 1];
  return { strength: settle(wins, begin, rival, games, near), rankings, weight };
}

const elo = (strength: number) => 1000 + (400 / Math.LN10) * strength;
const round1 = (x: number) => Math.round(x * 10) / 10;

/** Runs a calculation that pauses after each step to its end, without pausing. */
export function finish<T>(steps: Generator<void, T>): T {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/** Ratings as of `asOf`, best first, for models with at least `MIN_RANKINGS` rankings; `bootstrap` resamples give a 95% interval. Pauses after each resample. */
export function* rateSteps(v: Votes, asOf: number, bootstrap = 0, seed = 1): Generator<void, Rating[]> {
  let count = v.created.length;
  while (count && v.created[count - 1] > asOf) count--;
  const f = fit(v, count, asOf);
  const rated = v.ids.flatMap((modelId, i) =>
    f.rankings[i] >= MIN_RANKINGS
      ? [
          {
            i,
            r: {
              modelId,
              rating: round1(elo(f.strength[i])),
              rankings: f.rankings[i],
              weight: round1(f.weight[i]),
            } as Rating,
          },
        ]
      : [],
  );
  if (bootstrap > 0 && count > 0) {
    let s = seed >>> 0 || 1;
    const rand = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
    const samples = rated.map((): number[] => []),
      times = new Int32Array(count);
    for (let b = 0; b < bootstrap; b++) {
      times.fill(0);
      for (let k = 0; k < count; k++) times[Math.floor(rand() * count)]++;
      const g = fit(v, count, asOf, times, f.strength);
      rated.forEach(({ i }, k) => {
        if (g.rankings[i]) samples[k].push(elo(g.strength[i]));
      });
      yield;
    }
    rated.forEach(({ r }, k) => {
      const list = samples[k].sort((a, b) => a - b);
      if (list.length >= bootstrap / 2)
        r.ci = [
          round1(list[Math.floor(list.length * 0.025)]),
          round1(list[Math.min(list.length - 1, Math.floor(list.length * 0.975))]),
        ];
    });
  }
  return rated.map(({ r }) => r).sort((a, b) => b.rating - a.rating);
}

export const rateVotes = (...of: Parameters<typeof rateSteps>): Rating[] => finish(rateSteps(...of));

/** `rateVotes` straight from the rankings. */
export function rate(
  rankings: Ranking[],
  {
    asOf = Date.now(),
    bootstrap = 0,
    known,
    seed = 1,
    focus,
  }: { asOf?: number; bootstrap?: number; known?: (id: string) => boolean; seed?: number; focus?: string } = {},
): Rating[] {
  return rateVotes(countVotes(rankings, { known, focus }), asOf, bootstrap, seed);
}

/** The board every `stepDays` from a week after the first ranking to `now`, each from only the rankings made by then. Pauses after each. */
export function* historySteps(
  rankings: Ranking[],
  {
    now = Date.now(),
    known,
    stepDays = 7,
    votes = countVotes(rankings, { known }),
  }: { now?: number; known?: (id: string) => boolean; stepDays?: number; votes?: Votes } = {},
): Generator<void, { date: string; ratings: Rating[] }[]> {
  if (!rankings.length) return [];
  const first = rankings.reduce((t, r) => Math.min(t, r.createdAt), Infinity);
  const out: { date: string; ratings: Rating[] }[] = [];
  for (let t = first + 7 * DAY; ; t += stepDays * DAY) {
    const asOf = Math.min(t, now);
    out.push({ date: new Date(asOf).toISOString().slice(0, 10), ratings: rateVotes(votes, asOf) });
    if (asOf === now) return out;
    yield;
  }
}
export const history = (...of: Parameters<typeof historySteps>) => finish(historySteps(...of));

/** Where each model could rank given the 95% intervals: best is one plus the models clearly above it, worst counts every model it cannot be told apart from or is below. */
export function rankBands(ratings: Rating[]): Map<string, [number, number]> {
  const lo = (r: Rating) => r.ci?.[0] ?? r.rating,
    hi = (r: Rating) => r.ci?.[1] ?? r.rating;
  return new Map(
    ratings.map((r) => [
      r.modelId,
      [1 + ratings.filter((o) => lo(o) > hi(r)).length, ratings.filter((o) => o === r || hi(o) >= lo(r)).length],
    ]),
  );
}

/** For each ordered pair of `ids`: the rankings that include both, and how many of those put the first above the second. A flooded day counts only up to the same cap as in the ratings. */
export function headToHead(rankings: Ranking[], ids: string[]): { above: number; both: number }[][] {
  const at = new Map(ids.map((id, i) => [id, i]));
  const m = ids.map(() => ids.map(() => ({ above: 0, both: 0 })));
  const kept = dedupe(rankings).filter((r) => FOCUSES.has(r.focus)),
    scale = dayScale(kept);
  for (const r of kept) {
    const w = scale.get(r) ?? 1;
    const seen = r.lineup
      .flatMap((id) => (at.has(id) ? [at.get(id)!] : []))
      .filter((v, k, all) => all.indexOf(v) === k);
    for (let a = 0; a < seen.length; a++)
      for (let b = a + 1; b < seen.length; b++) {
        m[seen[a]][seen[b]].above += w;
        m[seen[a]][seen[b]].both += w;
        m[seen[b]][seen[a]].both += w;
      }
  }
  return m;
}

/** Head-to-head votes: the ordered pairs in every counted ranking. */
export const voteCount = (rankings: Ranking[]) => {
  const kept = dedupe(rankings).filter((r) => FOCUSES.has(r.focus)),
    scale = dayScale(kept);
  return Math.round(
    kept.reduce((t, r) => {
      const n = new Set(r.lineup).size;
      return t + ((scale.get(r) ?? 1) * n * (n - 1)) / 2;
    }, 0),
  );
};
