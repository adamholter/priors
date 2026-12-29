/**
 * What the scheduled job does on each run (job.ts), as plain functions of the source cache and the clock.
 *
 * The job has a budget of run time a day (BUDGET_MS, a hundredth of what it used before the cache). A run costs as
 * long as its slowest request, so sources are grouped into lanes by how long a check of them takes:
 *   fast    asked on every run (every 15 minutes): sites that answer a conditional request in about a quarter second
 *   sweep   every two hours: slower sites, pages that must be downloaded to compare, sources checked by scraping them
 *   slow    twice a day: checks that take a few seconds (a slow server, a small browser page)
 *   heavy   every three days: checks that take longer than that (a browser page with a slow site behind it)
 * Each lane has a hard deadline; a check that misses it twice moves to the next lane, and comes back when it is quick
 * again. New models and benchmarks are published at once; other changes wait for the next routine batch.
 */
import { askable, probeBytes } from "./probe";
import type { CacheState, Lane, SourceState } from "./source-cache";

export const MIN = 60_000,
  HOUR = 3_600_000,
  DAY = 24 * HOUR;
/** Run time a day the job aims to stay under (ms). The job before the source cache ran 7,873 s a day. */
export const BUDGET_MS = Number(process.env.PRIORS_SCRAPE_BUDGET_S ?? 72) * 1000;

export interface Cadence {
  sweepMs: number;
  slowMs: number;
  heavyMs: number;
  /** Changes that are not new models or benchmarks are published this often. */
  routineMs: number;
  /** Live sources (stats and votes that move all day) and side data are read this often. */
  liveMs: number;
  /** New models on further boards are published at most this often; a model new to Priors is never held. */
  urgentGapMs: number;
  /** Every askable source is scraped unasked this often, to catch a change its probes cannot see. */
  auditMs: number;
  /** How far the budget has stretched these (1 = on budget). */
  stretch: number;
}
const BASE: Omit<Cadence, "stretch"> = {
  sweepMs: 2 * HOUR,
  slowMs: 12 * HOUR,
  heavyMs: 3 * DAY,
  routineMs: 6 * HOUR,
  liveMs: 12 * HOUR,
  urgentGapMs: HOUR,
  auditMs: 7 * DAY,
};
/** A round counts as due this much early: launchd's 15 minutes drift by a few seconds. */
export const SLACK = 90_000;
/** How long each lane waits for its checks (ms from the start of the round). */
export const DEADLINE: Record<Lane, number> = {
  fast: Number(process.env.PRIORS_FAST_DEADLINE_MS ?? 600),
  sweep: 1_800,
  slow: 5_000,
  heavy: 180_000,
};
/** A source asked this long without one answer of "unchanged" is read instead (ms). */
export const UNCONFIRMED: Record<Lane, number> = { fast: 2 * HOUR, sweep: 8 * HOUR, slow: 36 * HOUR, heavy: 9 * DAY };
/** A failed source tried again gets this long: one that is back answers at once, one that is not would spend seconds retrying. */
export const RETRY_DEADLINE = 2_000;
/**
 * A lane's round ends before its deadline once, from this many ms in, the only addresses still unanswered are a few
 * (half of their source's, or its one) that answered "unchanged" in the round before: those are carried once, and
 * the next round waits for them. So every address is confirmed at least every other round, most of them every round.
 */
export const SOFT: Partial<Record<Lane, number>> = { fast: 200, sweep: 600 };
/** A check slower than this belongs in the next lane. */
const FITS: Record<Exclude<Lane, "heavy">, number> = { fast: 280, sweep: 1_400, slow: 4_000 };
const FAST_BYTES = 300_000,
  SWEEP_BYTES = 4_000_000;
const ORDER: Lane[] = ["fast", "sweep", "slow", "heavy"];

/** The budget governs the cadence: over it, sweeps and batches spread out; back under, they return. */
export function cadence(spent24: number, budget = BUDGET_MS): Cadence {
  const r = spent24 / budget,
    stretch = r <= 0.92 ? 1 : r <= 1 ? 1.25 : r <= 1.15 ? 1.5 : 2;
  return {
    sweepMs: BASE.sweepMs * stretch,
    slowMs: Math.min(BASE.slowMs * stretch, DAY),
    heavyMs: BASE.heavyMs,
    routineMs: Math.min(BASE.routineMs * stretch, 12 * HOUR),
    liveMs: Math.min(BASE.liveMs * stretch, DAY),
    urgentGapMs: BASE.urgentGapMs * stretch,
    auditMs: BASE.auditMs,
    stretch,
  };
}

/** Run time of the last 24 hours (ms), from the hourly totals the job keeps. */
export function spent24(state: CacheState, now: number): number {
  const from = Math.floor(now / HOUR) - 23;
  return Object.entries(state.spend ?? {}).reduce((n, [h, ms]) => (Number(h) >= from ? n + ms : n), 0);
}
export function addSpend(state: CacheState, now: number, ms: number) {
  const h = Math.floor(now / HOUR),
    spend = state.spend ?? {};
  spend[h] = (spend[h] ?? 0) + ms;
  for (const k of Object.keys(spend)) if (Number(k) < h - 48) delete spend[k];
  state.spend = spend;
}

/** How a source is checked: its addresses asked again, the source itself scraped, or (a live source) not at all between batches. */
export type Kind = "ask" | "scrape" | "live";
export function kindOf(s: SourceState): Kind {
  if (s.watching?.length) return s.distrust ? (s.live ? "live" : "scrape") : "ask";
  if (s.live) return "live";
  if (s.unprobeable.length || !s.inputs.some(askable) || s.distrust) return "scrape";
  // A page that differs on every load is still asked: the scrape that follows reads the probe's download (source-run.ts
  // `replayFrom`), so checking it costs that one download. A source that reads more than is asked (a browser page, a
  // source asked only some of its addresses) would load all of that again, so that one is scraped on its own schedule.
  return noisy(s) && !s.replayable ? "scrape" : "ask";
}
/** Its addresses keep answering "changed" while its result stays the same. */
export const noisy = (s: SourceState) => (s.probeMisses ?? 0) >= 2;
/** The addresses asked for this source. */
export const asked = (s: SourceState) => (s.watching?.length ? s.watching : s.inputs);

/**
 * An answer this quick (ms) in a trial counts toward the fast lane. Artificial Analysis answers 55 pages in 270 to 435 ms
 * and belongs in it; at 300 it failed every trial and was asked with the sweeps.
 */
export const FAST_OK = 450;
/** Bytes a lane will download to compare a page that offers no validator. */
export const fastBytes = (s: SourceState) => probeBytes(asked(s)) <= FAST_BYTES;

/**
 * The boards the site leans on most: Artificial Analysis, Vals AI, Epoch AI (FrontierMath included) and OpenRouter. They
 * are asked on every run, whatever their answers have cost lately: a deploy that changed every page, a slow round, pages
 * that keep differing, or a network outage never move them out of the fast lane. Their checks cost little (they answer
 * 304 in a fifth of a second) except when they really changed, and a new model there is published in the run that finds it.
 */
export const EVERY_RUN = /^(?:aa|aa-[a-z]+|vals|vals-[a-z0-9-]+|epoch-[a-z]+|frontiermath|openrouter)$/;
export const everyRun = (s: Pick<SourceState, "id">) => EVERY_RUN.test(s.id);

/**
 * The fast lane is earned: a source asked from the sweep or slow lane is tried in ordinary runs, and two quick answers
 * running move it up (job.ts). Two late answers running move it back down. The other lanes follow the smoothed time of a
 * check. The sources in EVERY_RUN are in the fast lane whenever they can be asked.
 */
export function laneOf(s: SourceState): Lane {
  const kind = kindOf(s);
  if (kind === "live") return "slow";
  if (kind === "ask" && everyRun(s)) return "fast";
  if (kind === "scrape") {
    const ms = s.checkMs ?? s.ms;
    return ms <= FITS.sweep ? "sweep" : ms <= FITS.slow ? "slow" : "heavy";
  }
  // A noisy source is read after every ask, which loads its scraper: that belongs with the sweeps, not in every run.
  if (s.lane === "fast" && fastBytes(s) && !noisy(s)) return "fast";
  const ms = s.checkMs ?? 0,
    bytes = noisy(s)
      ? asked(s)
          .filter(askable)
          .reduce((n, i) => n + i.bytes, 0)
      : probeBytes(asked(s));
  if (ms <= FITS.sweep && bytes <= SWEEP_BYTES) return "sweep";
  return ms <= FITS.slow ? "slow" : "heavy";
}

/** Folds one measured check into the source's smoothed time; a check that missed its deadline twice running moves down a lane. */
export function measured(s: SourceState, lane: Lane, ms: number | undefined, now = Date.now()) {
  if (ms === undefined) {
    s.late = (s.late ?? 0) + 1;
    if (s.late < 2) return;
    s.late = 0;
    if (lane === "fast") {
      s.lane = "sweep";
      s.quick = 0;
      s.trialAfter = now + 6 * HOUR;
    } else s.checkMs = Math.max(s.checkMs ?? 0, DEADLINE[lane] * 1.3);
    return;
  }
  s.late = 0;
  s.checkMs = Math.round(s.checkMs === undefined ? ms : 0.6 * s.checkMs + 0.4 * ms);
}

/** A trial's outcome: answering quickly twice running (nine in ten of its addresses, for a source with many) earns the fast lane; otherwise it waits six hours for the next try (a run with a trial in it waits for the trial). */
export function tried(s: SourceState, quick: number, now: number) {
  s.triedAt = now;
  if (quick >= 0.9) {
    s.quick = (s.quick ?? 0) + 1;
    if (s.quick >= 2) {
      s.lane = "fast";
      s.quick = 0;
      s.late = 0;
    }
  } else {
    s.quick = 0;
    s.trialAfter = now + 6 * HOUR;
  }
}
/**
 * The lanes in which most sources heard nothing this run: no answer, or only answers carried from the round before. The
 * trouble is then here (the network was down, the Mac busy or asleep), not with each site, and nobody changes lane for
 * it. Carried answers count as silence: on Dec 7 two rounds with the network down answered nothing at all, but most
 * sources were carried, a quarter of the lane was "late", and 60 sources were sent out of the fast lane for hours.
 */
export function stalledLanes(checks: Check[], heard: (id: string) => boolean): Set<Lane> {
  const out = new Set<Lane>();
  for (const lane of new Set(checks.map((c) => c.lane))) {
    const all = checks.filter((c) => c.lane === lane);
    if (all.filter((c) => !heard(c.id)).length / all.length > 0.4) out.add(lane);
  }
  return out;
}
/** A failed source that did not answer inside its retry either: a failed attempt like any other, so it moves on to the slower retries (planTick). */
export function unanswered(s: SourceState | undefined) {
  if (s?.ok === false) s.fails = (s.fails ?? 1) + 1;
}
/**
 * A probe said "changed" and the scrape after it returned the same result. Two of these with no answer of "unchanged"
 * between them (job.ts clears the count on one) and the source is noisy: its pages differ on every load.
 */
export function missed(s: SourceState, now: number) {
  const was = s.probeMisses ?? 0;
  s.probeMisses = Math.min(3, was + 1);
  if (was < 2 && s.probeMisses >= 2) {
    s.relapses = (s.relapses ?? 0) + 1;
    s.missAt = now;
  }
}
/**
 * A scrape checked such a source and its addresses answered the same right after: one step back toward being asked. A
 * page that drifts (steady for a minute, different in an hour) would come back and miss again, so the wait before each
 * step doubles with every time it has: 12 hours, a day, two, four, then eight.
 */
export function steady(s: SourceState, now: number) {
  if (!(s.probeMisses ?? 0)) return;
  if (now - (s.missAt ?? 0) < Math.min(8 * DAY, 6 * HOUR * 2 ** Math.max(1, s.relapses ?? 1))) return;
  s.probeMisses!--;
  s.missAt = now;
}
/** A probe's answer of "unchanged": it ends a run of misses, or for a source already noisy is a step back toward the fast lane when one is due. */
export function unchanged(s: SourceState, now: number) {
  if (noisy(s)) steady(s, now);
  else if (s.probeMisses) s.probeMisses = 0;
}
/** Whether a trial's answer says how quick the source is: one that found the pages changed was reading bodies, and does not. */
export const countsAsTrial = (verdict: "same" | "changed" | "unknown") => verdict !== "changed";
/** An address not answered when its round ended is carried by an answer this recent: the round before, and no further back. */
export const carryMs = (lane: Lane, c: Cadence) =>
  lane === "fast" ? 20 * MIN : lane === "sweep" ? c.sweepMs + 20 * MIN : 0;

export interface Check {
  id: string;
  lane: Lane;
  why?: string;
}
export interface Plan {
  lanes: Lane[];
  /** Sources whose addresses are asked this run. */
  ask: Check[];
  /** Sources checked by scraping them, inside their lane's deadline: unaskable ones, failing ones retried, and those still waiting on a publisher's deploy. */
  scrape: Check[];
  /** Askable sources scraped as well as asked, to verify the answer (the audit). */
  audit: Check[];
  /** Sweep-lane sources asked with the fast lane this run, to see whether they belong in it. */
  trial: Check[];
  /** Sources scraped now whatever it takes: their code changed, they are new, or the caller named them. */
  refresh: Map<string, string>;
  /** Sources read now, to the end, as part of the schedule: a watched address moved ahead of them and the sweep that reads them has come. */
  read: Map<string, string>;
  /** Source files that are new to the cache: every source in them is scraped. */
  newFiles: string[];
  /** Cached sources whose file is gone. */
  gone: string[];
  routine: boolean;
  live: boolean;
}

export interface PlanOptions {
  date: string;
  cadence: Cadence;
  files?: string[];
  code?: Record<string, string>;
  only?: string[];
  full?: boolean;
}

export function planTick(state: CacheState, now: number, o: PlanOptions): Plan {
  const c = o.cadence,
    due = (last: number | undefined, every: number) => now - (last ?? 0) >= every - SLACK;
  const dayRolled = state.lastBuildDate !== o.date;
  const lanes = new Set<Lane>(["fast"]);
  if (due(state.lastSweepAt, c.sweepMs)) lanes.add("sweep");
  if (due(state.lastSlowAt, c.slowMs) || dayRolled) {
    lanes.add("sweep");
    lanes.add("slow");
  }
  if (due(state.lastHeavyAt, c.heavyMs)) {
    lanes.add("sweep");
    lanes.add("slow");
    lanes.add("heavy");
  }
  const plan: Plan = {
    lanes: ORDER.filter((l) => lanes.has(l)),
    ask: [],
    scrape: [],
    audit: [],
    trial: [],
    refresh: new Map(),
    read: new Map(),
    newFiles: [],
    gone: [],
    routine: dayRolled || due(state.lastRoutineAt, c.routineMs),
    live: dayRolled || due(state.lastLiveAt, c.liveMs),
  };
  const files = o.files && new Set(o.files),
    known = new Set(Object.values(state.sources).map((s) => s.file));
  const trials: SourceState[] = [],
    silent: string[] = [];
  if (files)
    for (const f of files)
      if (!known.has(f) && !(state.noSource && f in state.noSource && state.noSource[f] === (o.code?.[f] ?? "")))
        plan.newFiles.push(f);
  for (const s of Object.values(state.sources)) {
    if (files && !files.has(s.file)) {
      plan.gone.push(s.id);
      continue;
    }
    if (o.full) {
      plan.refresh.set(s.id, "everything");
      continue;
    }
    if (o.only?.some((x) => x === s.id || x === s.file || x === s.file.replace(/\.ts$/, ""))) {
      plan.refresh.set(s.id, "asked for");
      continue;
    }
    // Scraped by other code than this (or by the job before it kept track): read again, so what it recorded is what this code asks.
    if (o.code?.[s.file] && o.code[s.file] !== s.code) {
      plan.refresh.set(s.id, s.code ? "its code changed" : "first read by this job");
      continue;
    }
    if (!s.ok) {
      // A failed source is tried again with the next two sweeps, then with the slow sweeps, and after three days only with the heavy one.
      const lane: Lane = (s.fails ?? 1) <= 2 ? "sweep" : now - (s.failingSince ?? s.at) < 3 * DAY ? "slow" : "heavy";
      if (lanes.has(lane)) plan.scrape.push({ id: s.id, lane, why: `failed ${s.fails ?? 1}x` });
      continue;
    }
    const kind = kindOf(s),
      lane = laneOf(s);
    if (kind === "live") continue;
    if ((s.dirty ?? 0) > 0 && lanes.has("sweep")) {
      plan.read.set(
        s.id,
        s.held ? "its last read lost benchmarks" : "its watched address changed and its result has not yet",
      );
      continue;
    }
    // Asked but never answered (a site refusing probes, a rate limit that will not lift): after this long without one "unchanged" it is read.
    if (kind === "ask" && lanes.has("sweep") && now - Math.max(s.checkedAt ?? 0, s.at) > UNCONFIRMED[lane])
      silent.push(s.id);
    // A source pushed out of the fast lane by a bad hour is tried again from the slow lane too, not only from the sweeps: a
    // trial costs nothing past the fast lane's deadline, and waiting for its smoothed time to fall kept it out for days.
    if (!lanes.has(lane)) {
      if (
        kind === "ask" &&
        (lane === "sweep" || lane === "slow") &&
        !noisy(s) &&
        fastBytes(s) &&
        (s.trialAfter ?? 0) <= now
      )
        trials.push(s);
      continue;
    }
    if (kind === "scrape") plan.scrape.push({ id: s.id, lane, why: "checked by scraping" });
    else plan.ask.push({ id: s.id, lane });
  }
  // Sources that have not answered for hours are read instead of asked. When that is many of them the trouble is here (the
  // network was down, the Mac asleep), not with each site: they are asked as usual.
  if (silent.length <= Math.max(3, plan.ask.length / 5))
    for (const id of silent) {
      plan.read.set(id, "its addresses have not answered");
      plan.ask = plan.ask.filter((a) => a.id !== id);
    }
  // Trials only in runs that ask nothing else, so the time measured is the site's: more of them while the fast lane is still small.
  if (plan.lanes.length === 1) {
    const room = Math.max(6, Math.min(40, 48 - plan.ask.length));
    for (const s of trials
      .sort((a, b) => (a.triedAt ?? 0) - (b.triedAt ?? 0) || (a.checkMs ?? 0) - (b.checkMs ?? 0))
      .slice(0, room))
      plan.trial.push({ id: s.id, lane: "fast" });
  }
  // The audit: askable sources not scraped for a week, longest first, as many as fit the lanes being run without adding to them.
  const stale = (s: SourceState) => now - (s.realAt ?? s.at);
  const candidates = plan.ask
    .map((a) => state.sources[a.id])
    .filter((s) => !s.live && stale(s) >= c.auditMs)
    .sort((a, b) => stale(b) - stale(a));
  for (const lane of plan.lanes.filter((l) => l !== "fast")) {
    const fits = (s: SourceState) =>
      lane === "sweep"
        ? s.ms <= FITS.sweep
        : lane === "slow"
          ? s.ms > FITS.sweep && s.ms <= FITS.slow
          : s.ms > FITS.slow;
    for (const s of candidates.filter(fits).slice(0, lane === "slow" ? 1 : 2)) plan.audit.push({ id: s.id, lane });
  }
  return plan;
}

declare module "./source-cache" {
  interface CacheState {
    /** Run time by hour (hours since 1970 -> ms): what the budget is measured against. */
    spend?: Record<string, number>;
    lastLiveAt?: number;
  }
}
