/**
 * The scheduled scrape, one run (scripts/ops/daily-scrape.sh starts it every 15 minutes).
 *
 * A run asks the publishers in the lanes that are due whether anything changed (schedule.ts, probe.ts), scrapes only
 * the sources that did, and decides what that is worth:
 *   - a model new to Priors, or a new benchmark: build and publish now
 *   - a recent model reaching another board: publish now, at most once an hour
 *   - anything else (scores moving, live stats, votes): the next routine batch
 * With nothing to do it ends after the last answer, in well under a second, having loaded neither the scrapers nor the
 * build. Every run writes one line to <cache dir>/ledger.jsonl: what it asked, what it cost, what it did.
 *
 * Usage: node <bundle>/job.mjs --date YYYY-MM-DD [--only ids] [--full] [--interactive] [--no-publish]
 *        (from a checkout: npx tsx scripts/scrape/job.ts ...)
 */
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Source } from "../../src/data/types";
import {
  askable,
  carryLimit,
  immutableUrl,
  newStats,
  Prober,
  Sessions,
  type SourceVerdict,
  type Verdict,
} from "./probe";
import {
  addSpend,
  asked,
  BUDGET_MS,
  cadence,
  carryMs,
  DEADLINE,
  FAST_OK,
  measured,
  missed,
  noisy,
  planTick,
  RETRY_DEADLINE,
  SLACK,
  SOFT,
  spent24,
  stalledLanes,
  steady,
  tried,
  unanswered,
  unchanged,
  countsAsTrial,
  type Check,
} from "./schedule";
import { cacheDir, loadState, readJson, saveState, writeJson, type Lane } from "./source-cache";
import type { SourceRunOut } from "./source-run";

export interface JobOptions {
  date?: string;
  now?: number;
  /** Scrape these sources (ids or files) now, build and publish: `npm run scrape:now -- ids`. */
  only?: string[];
  /** Scrape every source now (the first run, or after the cache was lost). */
  full?: boolean;
  /** Someone is waiting for the result: wait for every site instance to see the new pointer before dropping the CDN's copies. */
  interactive?: boolean;
  /** false builds without publishing (tests, dry runs). */
  publish?: boolean;
  /** When the wrapper started, ms since 1970: the run's time is counted from there. */
  startedAt?: number;
  /** The shell moved the checkout to new code before this run (a push to main): that is deploying, and is not held against the budget. */
  synced?: boolean;
  /** Called before the run's time is taken, with what it has to say: notifications, names no rule matched, failing sources. */
  finish?: (x: { notes: string[]; unknown: string[]; failing: string[] }) => void | Promise<void>;
}
export interface Ledger {
  t: string;
  wall: number;
  cpu: number;
  did: "quiet" | "scraped" | "built" | "published";
  lanes: string;
  asked: number;
  same: number;
  changed: number;
  unknown: number;
  requests: number;
  bytes: number;
  scraped: string[];
  reasons: string[];
  stretch: number;
  spent24: number;
  /** Not a scheduled run's work: someone asked for it, or code changed and sources were read again. */
  extra?: true;
  build?: number;
  push?: number;
  pushed?: number;
  misses?: string[];
}

/** How long the questions are in the air before anything else starts (ms). */
const HEAD_START_MS = 300;

/** Models as the last build knew them: release date and the day this job first saw each. */
type Known = Record<string, [release: string, firstSeen: string]>;
const day = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;
/** A model people are still watching: released in the last 30 days, or first seen here in the last 14. */
export const isHot = (k: [string, string], today: string) =>
  (!!k[0] && daysBetween(k[0], today) <= 30) || daysBetween(k[1], today) <= 14;

export async function runJob(o: JobOptions = {}): Promise<{ exit: number; ledger: Ledger }> {
  const t0 = performance.now(),
    cpu0 = process.cpuUsage();
  const now = o.now ?? Date.now(),
    date = o.date ?? day(now);
  const state = loadState();
  const first = !Object.keys(state.sources).length;
  const before24 = spent24(state, now),
    c = cadence(before24);
  // The scrapers' runner is loaded only by a run that scrapes: the bundle lists the source files itself.
  let runner: typeof import("./source-run") | undefined;
  const run = async () => (runner ??= await import("./source-run"));
  const files = globalThis.__PRIORS_SOURCES__
    ? Object.keys(globalThis.__PRIORS_SOURCES__)
    : await (await run()).sourceFiles();
  const code = globalThis.__PRIORS_CODE__;
  const plan = planTick(state, now, {
    date,
    cadence: c,
    files,
    code: code?.sources,
    only: o.only,
    full: o.full || first,
  });
  const reasons: string[] = [],
    notes: string[] = [],
    misses: string[] = [];
  const say = (line: string) => console.log(line);
  const pending = new Set(state.pending ?? []);
  for (const id of plan.gone) {
    delete state.sources[id];
    pending.add(id);
    reasons.push(`${id} is gone`);
  }

  // ---- ask every due source, and scrape the ones that can only be checked that way, each inside its lane's deadline
  const stats = newStats(),
    probers = new Map<Lane, Prober>(),
    timers: NodeJS.Timeout[] = [];
  const sessionFile = path.join(cacheDir(), "tls-sessions.json");
  let sessions: Sessions | undefined;
  if (plan.ask.length + plan.trial.length) {
    let json: string | undefined;
    try {
      json = readFileSync(sessionFile, "utf8");
    } catch {
      /* none kept yet */
    }
    sessions = Sessions.from(json);
  }
  // A deadline falls two turns of the event loop after its timer: answers that arrived while the thread was busy are read first.
  const prober = (ms: number) => {
    const p = new Prober(stats, undefined, sessions);
    timers.push(setTimeout(() => setImmediate(() => setImmediate(() => p.deadline())), ms));
    return p;
  };
  for (const lane of plan.lanes) probers.set(lane, prober(DEADLINE[lane]));
  // A trial has to answer quicker than the fast lane's deadline to count, so it is not waited for any longer than that.
  const trying = plan.trial.length ? prober(FAST_OK) : undefined;
  const verdicts = new Map<string, SourceVerdict>(),
    askedBy = new Map<string, Prober>();
  const outs = new Map<string, SourceRunOut>();
  const mods = new Map<string, { src: Source; file: string }>();
  const load = async (wanted: string[]) => {
    const need = [...new Set(wanted)].filter((f) => ![...mods.values()].some((m) => m.file === f));
    if (need.length) for (const m of await (await run()).loadSources(undefined, need)) mods.set(m.src.id, m);
  };
  const liveDue = (plan.live || !!o.full || first) && !o.only?.length;
  let sent = 0,
    reread = 0;
  /**
   * Reads a source that answered "changed" from what its probe already has: the bodies that answered the same are on disk,
   * the ones that did not came with the answer. Only an address it has not read before is asked for.
   */
  const readChanged = async (id: string) => {
    const R = await run(),
      p = askedBy.get(id),
      was = state.sources[id];
    // A new source file has nothing cached yet: it was loaded with the run's new files and is read in full.
    if (was) await load([was.file]);
    const m = mods.get(id);
    if (!m) return;
    const replay =
      was && p && verdicts.get(id)?.verdict === "changed"
        ? R.replayFrom(was, (i) => p.answer(i), immutableUrl)
        : undefined;
    const lines: string[] = [];
    let out = await R.scrapeOne(m.src, m.file, date, state, (l) => lines.push(l), undefined, replay);
    // A read from this run's answers that failed is read once more from the site itself: the answers may not fit together
    // (a page and a file from two renders), and a source must not stay failing on what only the replay got wrong.
    if (out.error && out.replayed) {
      say(`[${id}] failed from the run's answers (${out.error.slice(0, 120)}); reading it from the site`);
      lines.length = 0;
      sent += out.sent ?? 0;
      reread += out.replayed ?? 0;
      out = await R.scrapeOne(m.src, m.file, date, state, (l) => lines.push(l));
    }
    outs.set(id, out);
    sent += out.sent ?? 0;
    reread += out.replayed ?? 0;
    if (out.changed && !out.error) lines.forEach((l) => say(`[${id}] ${l}`));
    return out;
  };
  // A source that can be read that way is read the moment its answer is in, beside the questions still out: it asks the
  // site for nothing, so it holds nobody up. The rest (a browser page, a watched source) wait for the round to end.
  const early: Promise<unknown>[] = [];
  const readsAtOnce = (id: string) => {
    const x = state.sources[id];
    return !!x.replayable && !(liveDue && x.live);
  };
  const asking = [
    ...plan.ask.map((a) => [a, probers.get(a.lane)!] as const),
    ...plan.trial.map((a) => [a, trying!] as const),
  ].map(async ([a, p]) => {
    askedBy.set(a.id, p);
    const v = await p.source(asked(state.sources[a.id]), { now, carryMs: carryMs(a.lane, c), quickMs: FAST_OK });
    verdicts.set(a.id, v);
    if (v.verdict === "changed" && readsAtOnce(a.id))
      early.push(
        readChanged(a.id).catch((e) => say(`[${a.id}] could not be read: ${e instanceof Error ? e.message : e}`)),
      );
  });
  // A lane's round does not wait out its deadline for a few addresses that answered "unchanged" the round before (schedule.ts
  // SOFT): once those are all that is missing (and, in the fast lane, any trial has had its chance), the round is over.
  const carriable = (a: Check) => {
    const p = askedBy.get(a.id),
      ins = asked(state.sources[a.id]).filter(askable);
    if (!p) return false;
    const open = ins.filter((i) => !p.answer(i));
    return open.length <= carryLimit(ins.length) && open.every((i) => (i.sameAt ?? 0) >= now - carryMs(a.lane, c));
  };
  const softLanes = new Set(plan.lanes.filter((l) => SOFT[l] !== undefined && plan.ask.some((a) => a.lane === l)));
  const soft = softLanes.size
    ? setInterval(() => {
        const t = performance.now() - t0;
        for (const lane of softLanes) {
          if (t < SOFT[lane]! || (lane === "fast" && t < FAST_OK && plan.trial.some((a) => !verdicts.has(a.id))))
            continue;
          if (!plan.ask.every((a) => a.lane !== lane || verdicts.has(a.id) || carriable(a))) continue;
          softLanes.delete(lane);
          probers.get(lane)!.deadline();
          if (lane === "fast") trying?.deadline();
        }
        if (!softLanes.size) clearInterval(soft);
      }, 10)
    : undefined;
  const quiet = () => {};
  const guarded = async (x: Check) => {
    const m = mods.get(x.id);
    if (!m) return;
    let alive = true,
      timer: NodeJS.Timeout | undefined;
    const wait = state.sources[x.id]?.ok === false ? Math.min(RETRY_DEADLINE, DEADLINE[x.lane]) : DEADLINE[x.lane];
    const late = new Promise<undefined>((r) => {
      timer = setTimeout(() => {
        alive = false;
        r(undefined);
      }, wait);
    });
    const out = await Promise.race([(await run()).scrapeOne(m.src, m.file, date, state, quiet, () => alive), late]);
    clearTimeout(timer);
    if (out) outs.set(x.id, out);
    // A failed source that did not answer inside its retry is a failed attempt like any other: it moves on to the slower retries.
    else unanswered(state.sources[x.id]);
  };
  const checks = [...plan.scrape, ...plan.audit];
  // Housekeeping rides with the sweeps; a pointer the last publish could not set is tried again on every run until it takes.
  const unpointed = !!state.live?.sha && state.live.pointed !== state.live.sha;
  const house =
    plan.lanes.includes("sweep") || unpointed
      ? import("./housekeeping")
          .then((h) =>
            h.housekeeping(state, now, {
              slow: plan.lanes.includes("slow"),
              notes,
              only: plan.lanes.includes("sweep") ? undefined : "pointer",
            }),
          )
          .catch((e) => {
            say(`housekeeping failed: ${e instanceof Error ? e.message : e}`);
          })
      : undefined;
  if (checks.length) {
    // The questions go out first and get a head start: loading scrapers is work on the one thread that also has to read the
    // answers, and a deadline that passes while it is busy would count answers that had arrived as late.
    await Promise.race([Promise.all(asking), new Promise((r) => setTimeout(r, HEAD_START_MS))]);
    await load(checks.map((x) => state.sources[x.id].file));
  }
  const mark = (name: string) => {
    if (process.env.PRIORS_DEBUG) console.log(`  [${name} +${Math.round(performance.now() - t0)}ms]`);
  };
  // Live sources and side data, when their batch is due, are read beside the checks: nothing they do waits on an answer.
  const liveOuts = new Map<string, SourceRunOut>();
  const liveWork = liveDue
    ? (async () => {
        if (!checks.length) await Promise.race([Promise.all(asking), new Promise((r) => setTimeout(r, HEAD_START_MS))]);
        const live = Object.values(state.sources).filter((s) => s.live && !plan.refresh.has(s.id));
        await load(live.map((s) => s.file));
        const sides = import("./build")
          .then((b) => b.refreshSides())
          .catch((e) => say(`side data: ${e instanceof Error ? e.message : e}`));
        await Promise.all([
          sides,
          ...live.map(async (s) => {
            const m = mods.get(s.id);
            if (m) liveOuts.set(s.id, await (await run()).scrapeOne(m.src, m.file, date, state, quiet));
          }),
        ]);
        state.lastLiveAt = now;
      })()
    : undefined;
  mark("checks start");
  await Promise.all([...asking, ...checks.map(guarded)]);
  await Promise.all(early);
  mark(
    `checks done; first connection +${stats.firstConnect}ms, first answer +${stats.firstAnswer}ms after the first request, ${stats.resumed} of ${stats.connections} sessions resumed`,
  );
  timers.forEach(clearTimeout);
  clearInterval(soft);
  for (const p of probers.values()) p.close();
  trying?.close();

  // ---- scrape what answered "changed", what is new, and what was asked for, however long it takes
  const follow = new Map([...plan.refresh, ...plan.read]);
  for (const [id, v] of verdicts) {
    if (v.verdict !== "changed" || outs.has(id)) continue;
    if (liveDue && state.sources[id].live) continue; // the live batch is reading it in this run
    // A signal that moves before its source does (a repository a site is deployed from): read with the next sweep, once.
    if (state.sources[id].watching?.some((i) => i.lag)) {
      state.sources[id].dirty = 1;
      reasons.push(`${id} is about to change`);
      continue;
    }
    follow.set(id, "changed upstream");
  }
  await load([...[...follow.keys()].map((id) => state.sources[id].file), ...plan.newFiles]);
  for (const m of mods.values())
    if (plan.newFiles.includes(m.file) && !state.sources[m.src.id]) follow.set(m.src.id, "new");
  // A file under sources/ that exports no source (shared tables) is remembered, with its code, so it is not opened every run.
  for (const f of plan.newFiles)
    if (![...mods.values()].some((m) => m.file === f)) (state.noSource ??= {})[f] = code?.sources[f] ?? "";
  if (follow.size) {
    // Slowest first, many at once, but one publisher's pages a few at a time (VALS: 3).
    const laneOf = (id: string) => (id.startsWith("vals") || id === "programbench" ? "vals" : id),
      active = new Map<string, number>();
    const queue = [...follow.keys()]
      .filter((id) => mods.has(id))
      .sort((a, b) => (state.sources[b]?.ms ?? 0) - (state.sources[a]?.ms ?? 0));
    await Promise.all(
      Array.from({ length: Math.min(16, queue.length) }, async () => {
        while (queue.length) {
          const i = queue.findIndex((id) => (active.get(laneOf(id)) ?? 0) < (laneOf(id) === "vals" ? 3 : Infinity));
          if (i < 0) {
            await new Promise((r) => setTimeout(r, 25));
            continue;
          }
          const id = queue.splice(i, 1)[0];
          active.set(laneOf(id), (active.get(laneOf(id)) ?? 0) + 1);
          try {
            await readChanged(id);
          } finally {
            active.set(laneOf(id), active.get(laneOf(id))! - 1);
          }
        }
      }),
    );
  }
  mark("scrapes done");
  await liveWork;
  // A live source whose watched address changed (a model added on OpenRouter) is judged like any change; the rest of the batch is routine.
  for (const [id, out] of liveOuts) if (verdicts.get(id)?.verdict === "changed") outs.set(id, out);
  if (mods.size) await (await import("./harness")).closeBrowser();
  mark("live sources done");

  // ---- what each check showed
  // When most of a lane missed its deadline the trouble is here (the network, a busy machine), not with each site: nobody changes lane for it.
  const stalled = stalledLanes([...plan.ask, ...plan.trial], (id) => {
    const v = verdicts.get(id);
    return (
      !!v && v.verdict !== "unknown" && !(v.carried && v.carried >= asked(state.sources[id]).filter(askable).length)
    );
  });
  // The fast lane's times count only from runs that ask nothing else: beside a sweep's scrapes an answer waits for the thread, not the site.
  const pure = plan.lanes.length === 1;
  for (const a of plan.ask) {
    const s = state.sources[a.id],
      v = verdicts.get(a.id)!;
    // An unchanged page whose body took longer than the lane allows (it has no validator, and is read to compare) is late for the lane, even though it was read.
    const late = v.verdict === "unknown" || (v.verdict === "same" && v.ms > DEADLINE[a.lane]);
    if ((!late || !stalled.has(a.lane)) && (a.lane !== "fast" || pure))
      measured(s, a.lane, late ? undefined : v.ms, now);
    if (v.verdict === "same" && !v.carried) s.checkedAt = now;
    // An answer of "unchanged" ends a run of misses: a page that differs on every load never gives one, while a site that
    // changes something its scores do not depend on (a model added to a list on every page) gives one at the next ask.
    // For a source already noisy it is a step back toward the fast lane, when it is due one.
    if (v.verdict === "same" && !v.carried) unchanged(s, now);
  }
  for (const a of plan.trial) {
    const s = state.sources[a.id],
      v = verdicts.get(a.id)!;
    // A trial that lands on a change says nothing about how quickly the source answers "unchanged" (it was sending bodies): it is tried again.
    if (!stalled.has("fast") && countsAsTrial(v.verdict)) tried(s, v.quick, now);
    if (v.verdict === "same") s.checkedAt = now;
  }
  if (stalled.size) reasons.push(`most of the ${[...stalled].join(" and ")} lane answered late`);
  const lateIds = [...plan.ask, ...plan.trial]
    .filter((a) => verdicts.get(a.id)?.verdict === "unknown")
    .map((a) => a.id);
  for (const x of plan.scrape) {
    const s = state.sources[x.id],
      out = outs.get(x.id);
    if (s && (s.ok || out)) measured(s, x.lane, out?.ms);
  }
  const audited = new Set(plan.audit.map((x) => x.id));
  for (const [id, out] of outs) {
    const s = state.sources[id],
      v = verdicts.get(id)?.verdict;
    if (!s) continue;
    if (audited.has(id)) s.auditAt = now;
    if (out.error) {
      if (out.statusChanged) {
        pending.add(id);
        reasons.push(`${id} started failing`);
        say(`[${id}] FAILED: ${out.error}`);
      }
      continue;
    }
    if (out.statusChanged) reasons.push(`${id} recovered`);
    if (v === "changed" && !out.changed) {
      // A page that answers differently while its result stays the same is, after two of these, checked by scraping instead.
      // A watched address is a signal chosen by hand: it moving without the result moving is expected (a video that is not a benchmark run).
      if (!s.watching?.length) missed(s, now);
      for (const d of out.differed ?? []) say(`PROBE_DIFF ${id}: ${d}`);
    } else if (v === "changed") {
      if (!noisy(s)) s.probeMisses = 0;
      s.dirty = 0;
    }
    // Scraped to check it, and asked again right after it answered the same (source-run.ts): a step back toward being asked, when it is due one.
    else if (!v && !out.volatile && !s.watching?.length) steady(s, now);
    if (plan.read.has(id) && (s.dirty ?? 0) > 0) s.dirty = out.changed ? 0 : s.dirty! - 1;
    if (out.held) {
      s.dirty = 1;
      say(
        `HELD ${id}: this read lost ${out.held.slice(0, 6).join(", ")}${out.held.length > 6 ? ` (+${out.held.length - 6})` : ""}; the last result stays until a read an hour on agrees`,
      );
      reasons.push(`${id} held`);
    }
    if (audited.has(id) && v === "same" && out.changed) {
      s.distrust = true;
      misses.push(id);
      say(
        `PROBE_MISS ${id}: its addresses answered "unchanged" but a scrape found a change; it is checked by scraping from now on`,
      );
      notes.push(`Priors scrape: ${id} changed without its page saying so; now checked by scraping`);
    }
    if (out.changed || out.statusChanged) {
      pending.add(id);
      if (out.changed) reasons.push(`${id} changed`);
    }
  }

  // ---- what the changes are worth
  const now_: string[] = [],
    soon: string[] = [],
    unknown: string[] = [];
  const fresh = [...outs].filter(
    ([, x]) =>
      !x.error && x.changed && (x.fresh.labels.length || x.fresh.benchmarks.length || x.fresh.discoveries.length),
  );
  if (fresh.length) {
    // One line per item; daily-scrape.sh notifies once for each it has not announced before.
    for (const [id, x] of fresh) for (const d of x.fresh.discoveries) say(`NEW_BENCHMARK ${id}: ${d}`);
    for (const [id, x] of fresh) for (const b of x.fresh.benchmarks) now_.push(`${id}: new benchmark ${b}`);
    if (fresh.some(([, x]) => x.fresh.labels.length)) {
      const { normalizeLabel } = await import("../../src/data/normalize");
      const known = readJson<Known>("models.json");
      for (const [id, x] of fresh)
        for (const l of x.fresh.labels) {
          const n = normalizeLabel(l.label);
          // VALS scores stay under their own key until a rule matches the name, so even an unmatched name there is a new row.
          if (!n.ok) {
            unknown.push(`UNKNOWN_LABEL ${id} "${l.label.replace(/"/g, "'")}"`);
            if (id.startsWith("vals") || id === "programbench") soon.push(`${id}: ${l.label}`);
          } else if (!known || !known[n.modelId]) now_.push(`${id}: ${n.modelName} is new to Priors`);
          else if (isHot(known[n.modelId], date)) soon.push(`${id}: ${n.modelName}`);
        }
    }
  }
  if (soon.length) state.urgent = [...new Set([...(state.urgent ?? []), ...soon])];

  // ---- the live batch joins what waits for the next publish
  const dayRolled = state.lastBuildDate !== date;
  for (const [id, out] of liveOuts) {
    if (!outs.has(id)) outs.set(id, out);
    if (out.changed || out.statusChanged) pending.add(id);
  }
  await house;
  mark("housekeeping done");

  // ---- build and publish
  const urgentDue = !!state.urgent?.length && now - (state.lastUrgentAt ?? 0) >= c.urgentGapMs - SLACK;
  const codeChanged = !!code?.build && !!state.buildCode && code.build !== state.buildCode;
  const why = now_.length
    ? `new: ${now_.slice(0, 4).join("; ")}${now_.length > 4 ? ` (+${now_.length - 4})` : ""}`
    : urgentDue
      ? `new on a board: ${state.urgent!.slice(0, 4).join("; ")}${state.urgent!.length > 4 ? ` (+${state.urgent!.length - 4})` : ""}`
      : o.only?.length
        ? "asked for"
        : o.full || first
          ? "everything scraped"
          : codeChanged
            ? "the build's code changed"
            : plan.routine && (pending.size || dayRolled)
              ? dayRolled
                ? `new day (${date})`
                : `routine batch (${pending.size} changed)`
              : "";
  let build: number | undefined,
    push: number | undefined,
    pushed: number | undefined,
    published = false,
    failed = false;
  state.pending = [...pending];
  if (plan.routine && !why) state.lastRoutineAt = now; // nothing waiting: the next batch is a full interval away
  if (why) {
    reasons.unshift(why);
    try {
      const b0 = performance.now();
      const { buildSnapshot } = await import("./build"),
        pub = await import("./publish");
      mark("build loaded");
      if (o.publish !== false) {
        pub.ensureLiveRepo();
        if (!pub.liveSha()) pub.fetchLive();
        pub.materializeLive();
      }
      mark("live files in place");
      const built = await buildSnapshot({ date, state, cache: true, sides: "cache" });
      mark("snapshot built");
      unknown.length = 0;
      unknown.push(...built.unknown);
      const { snapshotChanged } = await import("../ops/snapshot-changed");
      const changed = !built.previous || snapshotChanged(built.previous, built.snapshot);
      mark("compared");
      build = Math.round(performance.now() - b0);
      state.buildCode = code?.build ?? state.buildCode;
      say(changed ? "Snapshot data changed; publishing update." : "No new snapshot data; nothing to publish.");
      if (changed && o.publish !== false) {
        const extras = await import("./extras");
        const libraryBuiltAt = extras.placeExtras(state, date);
        const p0 = performance.now();
        const { chartGaps } = await import("../ops/chart-gaps");
        const { parseSnapshot } = await import("../../src/data/load");
        const { coreBody } = await import("../../src/data/core-body");
        const { coreVersion } = await import("../core-version");
        const { isRepaired } = await import("../../src/data/canonical-snapshot");
        const { gunzipSync, gzipSync } = await import("node:zlib");
        const file = readFileSync("data/snapshots/latest.json.gz"),
          latest = parseSnapshot(file),
          version = coreVersion();
        // Lets the site skip the repair. Proven on the finished file, and only by a bundle made from the code that `version` names.
        const repaired = (!code || code.core === version) && isRepaired(gunzipSync(file).toString("utf8"));
        if (!repaired)
          say(
            "identity repair still changes the published snapshot, or the job's bundle is older than its checkout: the site repairs it on load",
          );
        const { coreDeltas, keepCore } = await import("./core-history");
        const { coreHash } = await import("../../src/lib/core-delta");
        const body = Buffer.from(coreBody(latest)),
          bytes = gzipSync(body),
          text = body.toString("utf8"),
          hash = await coreHash(text),
          d0 = performance.now();
        // An extra: without them a returning browser downloads the whole dataset, as a new one does.
        let deltas: Awaited<ReturnType<typeof coreDeltas>> = [];
        try {
          deltas = coreDeltas(text, hash, bytes.length);
        } catch (e) {
          say(`dataset differences: none made (${e instanceof Error ? e.message : e})`);
        }
        if (deltas.length)
          say(
            `dataset differences: ${deltas.length}, ${Math.round(deltas.reduce((n, d) => n + d.bytes.length, 0) / deltas.length / 1e3)} KB each against ${Math.round(bytes.length / 1e3)} KB, in ${((performance.now() - d0) / 1000).toFixed(1)}s`,
          );
        const core = { version, repaired, date: latest.date, generatedAt: latest.generatedAt, bytes, hash, deltas };
        const out = pub.publishLive(date, { libraryBuiltAt, core });
        try {
          keepCore(hash, bytes);
        } catch (e) {
          say(`dataset not kept for the next differences: ${e instanceof Error ? e.message : e}`);
        }
        const at = new Date().toISOString();
        state.live = {
          sha: out.sha,
          pointed: state.live?.pointed,
          confirmedAt: state.live?.confirmedAt,
          published: at,
        };
        try {
          await pub.pointSite(out.sha, at);
          state.live.pointed = out.sha;
          state.live.confirmedAt = Date.now();
          say(`data pointer set: ${out.sha.slice(0, 8)}`);
          // The pointer is read by each site instance at most 8 s late. Someone waiting gets the wait, so no instance can refill
          // the CDN from the old commit; a scheduled publish drops the copies at once and lets the last few seconds catch up.
          if (o.interactive) await new Promise((r) => setTimeout(r, 9_000));
          await pub.purgeSite().then(
            () => say("purged CDN tag priors-data"),
            (e) =>
              say(
                `CDN purge failed: tagged answers expire on their own within a minute (${e instanceof Error ? e.message : e})`,
              ),
          );
        } catch (e) {
          // The next runs try again (below); until one succeeds the site keeps the commit it has, and after 13 hours reads the branch.
          say(`data pointer: not updated; tried again next run (${e instanceof Error ? e.message : e})`);
          notes.push(
            "Priors: the site could not be pointed at the new data (Vercel refused or timed out); the next run tries again",
          );
        }
        // Reported, never a reason to hold data back: the other few hundred boards in this snapshot are good.
        try {
          const gaps = chartGaps(latest, built.previous),
            news = gaps.filter((g) => !state.gaps?.includes(g));
          for (const g of gaps) say(`MISSING ${g}`);
          if (news.length) notes.push(`Priors: models are missing from the charts. ${news[0]}`.slice(0, 220));
          state.gaps = gaps;
        } catch (e) {
          say(`missing-models check failed: ${e instanceof Error ? e.message : e}`);
        }
        push = Math.round(performance.now() - p0);
        pushed = out.bytes;
        published = out.changed;
        const known = readJson<Known>("models.json") ?? {};
        writeJson(
          "models.json",
          Object.fromEntries(
            built.snapshot.models.map((m) => [
              m.id,
              [m.releaseDate ?? "", known[m.id]?.[1] ?? (Object.keys(known).length ? date : "2000-01-01")],
            ]),
          ),
        );
        state.lastPublishAt = now;
        if (out.changed)
          await extras
            .requestExtras(built.snapshot, state, out.sha, date, say)
            .catch((e) => say(`library and intro cards: ${e instanceof Error ? e.message : e}`));
      } else if (o.publish !== false) pub.materializeLive(); // what is on disk is what is published: the next build starts from that
      state.pending = [];
      state.urgent = [];
      if (now_.length || urgentDue) state.lastUrgentAt = now;
      state.lastRoutineAt = now;
      say(
        `TIMING build ${(build / 1000).toFixed(1)}s${push !== undefined ? `, published in ${(push / 1000).toFixed(1)}s (${((pushed ?? 0) / 1e6).toFixed(1)} MB)` : ""}`,
      );
    } catch (e) {
      failed = true;
      state.lastRoutineAt = 0; // try again on the next run
      say(`Build or publish failed: ${e instanceof Error ? (e.stack ?? e.message) : e}`);
      notes.push(`Priors scrape failed for ${date} — see logs/scrape.log`);
    }
  }

  // ---- the books
  if (plan.lanes.includes("sweep")) state.lastSweepAt = now;
  if (plan.lanes.includes("slow")) state.lastSlowAt = now;
  if (plan.lanes.includes("heavy")) state.lastHeavyAt = now;
  const failing = Object.values(state.sources)
    .filter((s) => !s.ok)
    .map((s) => s.id)
    .sort();
  if (o.finish) {
    try {
      await o.finish({ notes, unknown, failing });
    } catch (e) {
      say(`announcements failed: ${e instanceof Error ? e.message : e}`);
    }
  }
  if (sessions?.changed) {
    try {
      (await import("./source-cache")).atomicWrite(sessionFile, sessions.toJSON());
    } catch {
      /* connect in full next time */
    }
  }
  const cpu = process.cpuUsage(cpu0);
  const wall = Math.round(o.startedAt ? Date.now() - o.startedAt : performance.now() - t0);
  // The budget is for the schedule: a run someone asked for, or one that re-read sources because their code changed, is not held against it.
  const asked4 =
    !!o.only?.length ||
    !!o.full ||
    first ||
    plan.refresh.size > 0 ||
    plan.newFiles.length > 0 ||
    codeChanged ||
    !!o.synced;
  if (o.synced) reasons.push("the job's code was updated");
  if (!asked4) addSpend(state, now, wall);
  const after24 = before24 + (asked4 ? 0 : wall);
  saveState(state);
  const count = (v: Verdict) => [...verdicts.values()].filter((x) => x.verdict === v).length;
  const scraped = [...outs.keys()];
  const ledger: Ledger = {
    t: new Date(now).toISOString(),
    wall,
    cpu: Math.round((cpu.user + cpu.system) / 1000),
    did: published ? "published" : build !== undefined ? "built" : scraped.length ? "scraped" : "quiet",
    lanes: plan.lanes.join("+"),
    asked: plan.ask.length + plan.trial.length,
    same: count("same"),
    changed: count("changed"),
    unknown: count("unknown"),
    requests: stats.requests,
    bytes: stats.bytes + [...outs.values()].reduce((n, x) => n + (x.bytes ?? 0), 0),
    scraped,
    reasons,
    stretch: c.stretch,
    spent24: Math.round(after24),
    ...(asked4 ? { extra: true as const } : {}),
    ...(build !== undefined ? { build } : {}),
    ...(push !== undefined ? { push, pushed } : {}),
    ...(misses.length ? { misses } : {}),
  };
  try {
    mkdirSync(cacheDir(), { recursive: true });
    appendFileSync(path.join(cacheDir(), "ledger.jsonl"), JSON.stringify(ledger) + "\n");
  } catch {
    /* the log line below still says what happened */
  }
  say(
    `TICK ${ledger.did} ${(wall / 1000).toFixed(2)}s: ${ledger.lanes}; asked ${ledger.asked} (${ledger.same} same, ${ledger.changed} changed, ${ledger.unknown} late${lateIds.length ? `: ${lateIds.slice(0, 5).join(" ")}${lateIds.length > 5 ? " …" : ""}` : ""}), ${stats.notModified} of ${stats.requests} requests 304, ${(ledger.bytes / 1e6).toFixed(1)} MB` +
      `${scraped.length ? `; scraped ${scraped.length} [${scraped.slice(0, 30).join(" ")}${scraped.length > 30 ? " …" : ""}]${reread ? ` (${reread} of ${reread + sent} requests read from the answers already in hand)` : ""}` : ""}${reasons.length ? `; ${reasons.slice(0, 8).join("; ")}${reasons.length > 8 ? ` (+${reasons.length - 8})` : ""}` : ""}` +
      `; 24 h: ${(after24 / 1000).toFixed(0)}s of ${BUDGET_MS / 1000}s${asked4 ? " (this run not counted)" : ""}${c.stretch > 1 ? `, cadence x${c.stretch}` : ""}`,
  );
  return { exit: failed ? 1 : 0, ledger };
}

if (process.argv[1] && /(?:^|\/)job\.(?:ts|mjs)$/.test(process.argv[1])) {
  const args = process.argv.slice(2),
    opt = (k: string) => {
      const i = args.indexOf(`--${k}`);
      return i >= 0 ? args[i + 1] : undefined;
    };
  // --scheduled is the run as launchd starts it (scheduled.ts: the lock, the log lines, the announcements).
  // --now <ms since 1970> runs as if it were that moment (replaying a day against the real sites, tests).
  const done = args.includes("--scheduled")
    ? import("./scheduled").then((m) => m.scheduled(args))
    : runJob({
        date: opt("date"),
        now: Number(opt("now")) || undefined,
        only: opt("only")
          ?.split(",")
          .map((x) => x.trim())
          .filter(Boolean),
        full: args.includes("--full"),
        interactive: args.includes("--interactive"),
        publish: !args.includes("--no-publish"),
        startedAt: Number(process.env.PRIORS_RUN_T0) || undefined,
      }).then((r) => r.exit);
  done.then(
    (code) => process.exit(code),
    (e) => {
      console.error("JOB failed:", e);
      process.exit(1);
    },
  );
}
