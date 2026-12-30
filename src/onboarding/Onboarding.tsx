"use client";
import { track } from "@/lib/analytics";
import { readCoreSnapshot } from "@/data/packed-snapshot";
import { WarmLink } from "@/components/WarmLink";
import { useLabColor } from "@/components/chart/echarts";
import { useTheme } from "@/components/Theme";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Snapshot } from "@/data/types";
import type { OnboardingSnapshot } from "@/data/client-snapshot";
import { decodeIndices, encodeIndex, encodeIndices, prettyQuery } from "@/lib/url";
import { PREFERRED, type BenchmarkQuality } from "./quality";
/** The quality fields the ranking page reads; the page sends only these (its HTML has a size budget). */
/** Names come from the snapshot's benchmark list, and only true flags are sent. */
export type OnboardingQuality = Pick<
  BenchmarkQuality,
  "id" | "score" | "recency" | "saturation" | "objectivity" | "releaseDate" | "sourceUrl"
> & { preferred?: true; dateUnknown?: true };
import type { FitUpdate } from "./optimizer";
import { DEFAULT_FOCUS, FOCUSES, FOCUS_IDS, type FocusId } from "./focus";
import type { MixLibrary } from "./library";
import { useUser } from "@/lib/auth";
import { authEnabled, convexEnabled } from "@/app/providers";
import { Intro } from "./Intro";
import { PRIORS_MIX_COOKIE, savedLineup } from "./defaults";
import { Bracket, resetSavedBracket, undoSavedCall } from "./BracketDuel";
import type { Answer, BracketOptions, BracketStep } from "./bracket";
import { readVia, type Via } from "@/lib/share";
import type { RankingEvidence } from "./adaptive";
import { Finish } from "./Finish";
import { Review } from "./Review";
import { FitStage } from "./FitStage";
import { EvidenceDialog } from "./EvidenceDialog";
import { Arrow, Foot, Modal, TopBar, type Describe } from "./parts";
import { liveOrder } from "./view";
import "./onboarding.css";
import { copyLink } from "@/lib/short-link";
function searchMessage(u: FitUpdate, snapshot: OnboardingSnapshot) {
  if (u.log.startsWith("Exploring ")) return "Trying a fresh search direction.";
  if (u.log.startsWith("Read a new search path")) return "Testing another mix against your lineup.";
  if (u.phase === "complete")
    return u.exactMatch ? "Your selected models match your order." : "No exact match found for this lineup.";
  const benchmark = snapshot.benchmarks.find((b) =>
    ["Refining ", "Kept ", "Removed "].some((prefix) => u.log === `${prefix}${b.id}`),
  );
  const name = benchmark?.shortName ?? benchmark?.name;
  if (name)
    return `${u.log.startsWith("Removed ") ? "Simplified the mix without" : u.log.startsWith("Kept ") ? "Kept" : "Adjusted"} ${name}.`;
  if (u.phase === "preparing" || u.log.startsWith("Read ")) return "Checking evidence for your selected models.";
  if (u.log.startsWith("Check ")) return "Comparing weights and reasoning settings.";
  return "Refining the remaining disagreements.";
}
type LineupArgs = {
  focus: string;
  lineup: string[];
  weights: Record<string, number>;
  strictness: number;
  fitScore: number;
  exact: boolean;
  snapshotDate: string;
};
/** Extra calls each time the review list reopens the matchups. */
const MORE_CALLS = 6;
/** Smart sprint: ask the pairs the benchmark evidence is least sure about, at most this many calls. */
const SMART_CALLS = 6;
/** Without ranking evidence, the plain bracket: about 9 calls when you agree with the index, never more than 10; seeds 11–16 keep index order. */
const BRACKET: BracketOptions = { challengers: 5, cap: 10 };
/** The finish opens this long after the search ends, once the lines have settled. */
const FINISH_AFTER = 900;
/** The browser computes the fit. Opening it never depends on cookies, sign-in or vote acceptance. */
function useLineupRecorder() {
  const ready = useRef<Promise<boolean> | null>(null);
  useEffect(() => {
    if (!convexEnabled) return;
    ready.current ??= fetch("/api/rank", { method: "POST", headers: { "x-priors-rank": "start" } })
      .then((r) => r.ok)
      .catch(() => false);
  }, []);
  return (fit: LineupArgs) => {
    track("onboarding_completed", { focus: fit.focus, lineup_size: fit.lineup.length, exact: fit.exact });
    void ready.current
      ?.then((ok) => {
        if (ok)
          return fetch("/api/rank", {
            method: "POST",
            keepalive: true,
            headers: { "content-type": "application/json", "x-priors-rank": "finish" },
            body: JSON.stringify(fit),
          });
      })
      .catch(() => {});
  };
}

/**
 * The ranking onboarding: a short pairwise sprint, then the search for the benchmark mix that agrees with it. The
 * ranking can be reordered from the result, which searches again; asking first lost one phone visitor in four.
 * "Rank a list instead" and a returning visitor open on the list. All the state lives here; each step draws itself (`BracketDuel`, `Review`, `FitStage`, `Finish`).
 */
export function Onboarding({
  snapshot,
  introMix,
  lineup,
  seeds,
  quality,
  observedModelIds,
  hasSavedMix,
  evidence,
  skipHref,
}: {
  snapshot: OnboardingSnapshot;
  introMix: { name: string; share: number }[];
  /** The builder on the default mix, for visitors who want the data without ranking. */ skipHref?: string;
  lineup: string[];
  seeds: string[];
  quality: OnboardingQuality[];
  observedModelIds: string[];
  hasSavedMix: boolean;
  /** Rankings from today's benchmark mixes; they steer the smart sprint. */ evidence?: RankingEvidence[];
}) {
  const adaptive = useMemo(() => (evidence?.length ? { evidence, cap: SMART_CALLS } : undefined), [evidence]);
  const { dark } = useTheme();
  const models = useMemo(() => new Map(snapshot.models.map((m) => [m.id, m])), [snapshot]);
  const labColor = useLabColor();
  const info = useMemo<Describe>(() => {
    const labs = new Map(snapshot.labs.map((l) => [l.id, { name: l.name, color: labColor(l.id, l.color) }]));
    return (id) => {
      const m = models.get(id),
        lab = m ? labs.get(m.labId) : undefined;
      return {
        name: m?.name ?? id,
        labId: m?.labId ?? "other",
        labName: lab?.name ?? m?.labId ?? "",
        color: lab?.color ?? "var(--grey)",
      };
    };
  }, [snapshot, models, labColor]);
  const [resolvedSeeds, setResolvedSeeds] = useState(seeds);
  const bracketSeeds = useMemo(() => resolvedSeeds.filter((id) => models.has(id)), [resolvedSeeds, models]);
  const qMap = useMemo(() => new Map(quality.map((q) => [q.id, q])), [quality]);
  const nameOf = useMemo(() => new Map(snapshot.benchmarks.map((b) => [b.id, b.name])), [snapshot.benchmarks]);
  /** The tests the running search can use for this lineup (the worker sends them first), best quality first; empty until it does. */
  const [candidates, setCandidates] = useState<string[] | null>(null);
  const searchable = useMemo(() => {
    if (!candidates) return [];
    const names = new Map(snapshot.benchmarks.map((b) => [b.id, b.shortName ?? b.name]));
    const score = (id: string) => qMap.get(id)?.score ?? 0;
    return [...candidates].sort((a, b) => score(b) - score(a)).map((id) => ({ id, name: names.get(id) ?? id }));
  }, [snapshot, candidates, qMap]);
  // Each benchmark's explanation of its quality score is long and only the quality dialog and a fit's mix read it, so it comes with those.
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const reasonsLoad = useRef<Promise<void> | null>(null);
  const loadReasons = () => {
    reasonsLoad.current ??= fetch(`/api/quality?date=${encodeURIComponent(snapshot.date)}`)
      .then((r) => (r.ok ? (r.json() as Promise<Record<string, string>>) : Promise.reject(new Error())))
      .then(setReasons)
      .catch(() => {
        reasonsLoad.current = null;
      });
  };
  const observedModels = useMemo(() => new Map(observedModelIds.map((id, i) => [id, i])), [observedModelIds]);
  const original = useMemo(() => lineup.filter((id) => models.has(id)), [lineup, models]);
  const [order, setOrder] = useState(original);
  const orderRef = useRef(order);
  useEffect(() => {
    orderRef.current = order;
  }, [order]);
  const [stage, setStage] = useState<"compare" | "order" | "fit">(hasSavedMix ? "order" : "compare");
  // Persist only user edits, so untouched visitors track the dynamic default as it changes.
  const restored = useRef(false);
  const edited = useRef(false);
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      restored.current = true;
      {
        try {
          const indices = decodeIndices(JSON.parse(localStorage.getItem("priors:indices") ?? "[]") as string[]);
          const fit = indices[0];
          const handle = localStorage.getItem("priors:handle");
          if (fit || handle) {
            const encoded = fit
              ? encodeURIComponent(encodeIndex({ ...fit, onlyModels: undefined, excludeModels: undefined }))
              : "";
            if (encoded.length > 2048) return;
            const url = fit ? `/api/lineup?mix=${encoded}` : `/api/lineup?handle=${encodeURIComponent(handle!)}`;
            fetch(url, { cache: "no-store" })
              .then((r) => (r.ok ? r.json() : null))
              .then((data) => {
                const ids = (data?.lineup as string[] | undefined)?.filter((id) => models.has(id));
                if (ids) {
                  setResolvedSeeds(ids);
                  setStage("order");
                  setOrder(ids);
                  orderRef.current = ids;
                  edited.current = false;
                  localStorage.removeItem("priors:lineup");
                  document.cookie = `${PRIORS_MIX_COOKIE}=${encodeURIComponent(data.mix)}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
                }
              })
              .catch(() => {});
            return;
          }
        } catch {
          /* use the earlier unfinished lineup below */
        }
      }
      const saved = hasSavedMix
        ? null
        : savedLineup(localStorage.getItem("priors:lineup"), (id) => bracketSeeds.includes(id));
      if (saved) {
        const resumed = [...saved, ...bracketSeeds.filter((id) => !saved.includes(id))].slice(0, 16);
        setOrder(resumed);
        orderRef.current = resumed;
        edited.current = true;
      }
    });
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!restored.current || !edited.current) return;
    try {
      localStorage.setItem("priors:lineup", JSON.stringify({ v: 2, lineup: order }));
    } catch {
      /* ignore */
    }
  }, [order]);
  const [bracket, setBracket] = useState<BracketStep | null>(null);
  // The finished bracket's ranking is the review list; going back reopens the last call so there's something to change.
  const [calls, setCalls] = useState<Answer[]>();
  const [extra, setExtra] = useState(0);
  function backToMatchups() {
    if (bracket) undoSavedCall();
    setStage("compare");
  }
  /** Reopen the matchups from the review list for pairs that never came up. Drag edits survive as settled calls. */
  function compareMore() {
    const pos = new Map((bracket?.order ?? []).map((id, i) => [id, i]));
    const kept = orderRef.current.flatMap((id, i, all): Answer[] => {
      const next = all[i + 1];
      return next && pos.has(id) && pos.has(next) && pos.get(id)! > pos.get(next)!
        ? [{ a: id, b: next, winner: id, auto: true, drag: true }]
        : [];
    });
    if (orderRef.current.length !== bracketSeeds.length || orderRef.current.some((id) => !bracketSeeds.includes(id)))
      setResolvedSeeds(orderRef.current);
    setCalls([...(calls ?? []), ...kept]);
    setExtra(Math.max(1, (bracket?.asked ?? 0) + MORE_CALLS - (adaptive?.cap ?? BRACKET.cap ?? 0)));
    track("onboarding_compare_more", { calls: bracket?.asked ?? 0 });
    setStage("compare");
    window.scrollTo({ top: 0 });
  }
  /** `listed`: the visitor asked for the list, or came from it for more pairs. Everyone else goes straight to their result. */
  function finishBracket(step: BracketStep, answers: Answer[], listed: boolean) {
    setCalls(answers);
    setBracket(step);
    setOrder(step.order);
    orderRef.current = step.order;
    edited.current = true;
    track("onboarding_bracket_done", { calls: step.asked });
    if (listed || step.order.length < 3) {
      setStage("order");
      window.scrollTo({ top: 0 });
    } else void start(step.order, "picks");
  }
  const [focus, setFocus] = useState<FocusId>(DEFAULT_FOCUS);
  const recordLineup = useLineupRecorder();
  // Restore the last focus after mount (localStorage is client-only). Nothing is saved before that, or the default would replace it.
  const focusRead = useRef(false);
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      try {
        const saved = localStorage.getItem("priors:focus");
        if (FOCUS_IDS.includes(saved as FocusId)) setFocus(saved as FocusId);
      } catch {
        /* ignore */
      }
      focusRead.current = true;
    });
    return () => cancelAnimationFrame(raf);
  }, []);
  useEffect(() => {
    if (focusRead.current)
      try {
        localStorage.setItem("priors:focus", focus);
      } catch {
        /* ignore */
      }
  }, [focus]);
  const [announcement, setAnnouncement] = useState("");
  const [update, setUpdate] = useState<FitUpdate | null>(null);
  const [logs, setLogs] = useState<{ id: number; text: string }[]>([]);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false),
    [copyFailed, setCopyFailed] = useState(false);
  const [modal, setModal] = useState<"models" | "quality">("quality");
  const [query, setQuery] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const [how, setHow] = useState(false);
  const [finish, setFinish] = useState(false);
  /** The finish opens by itself once per search; pressing Publish before that counts as it. */
  const finishShown = useRef(false);
  function showFinish() {
    finishShown.current = true;
    setFinish(true);
  }
  function resetFinish() {
    finishShown.current = false;
    setFinish(false);
  }
  const worker = useRef<Worker | null>(null);
  const calculation = useRef<Promise<Snapshot> | null>(null);
  const searchAttempt = useRef(0);
  const latest = useRef<FitUpdate | null>(null);
  const displayTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startTime = useRef(0);
  const [elapsed, setElapsed] = useState(0);
  const complete = update?.phase === "complete";
  const running = stage === "fit" && !complete && !error;
  useEffect(
    () => () => {
      worker.current?.terminate();
      if (displayTimer.current) clearTimeout(displayTimer.current);
    },
    [],
  );
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setElapsed((performance.now() - startTime.current) / 1000), 100);
    return () => clearInterval(timer);
  }, [running]);
  function move(id: string, to: number) {
    const from = orderRef.current.indexOf(id);
    const next = [...orderRef.current];
    next.splice(from, 1);
    next.splice(Math.max(0, Math.min(to, next.length)), 0, id);
    orderRef.current = next;
    setOrder(next);
    setAnnouncement(`${models.get(id)?.name} moved to ${next.indexOf(id) + 1} of ${next.length}.`);
  }
  function openPairwise() {
    setBracket(null);
    setCalls(undefined);
    setExtra(0);
    resetSavedBracket();
    setStage("compare");
    window.scrollTo({
      top: 0,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }
  /** The day's whole dataset, which only a search reads. It starts downloading halfway through the picks, so the search has it when they end. */
  function fullData() {
    calculation.current ??= (async () => {
      const at = `/api/snapshot?view=core&packed=2&date=${encodeURIComponent(snapshot.date)}`;
      // A refresh published mid-ranking (same date) is fine to fit against; reloading would lose the calls made so far.
      let response = await fetch(`${at}&version=${encodeURIComponent(snapshot.generatedAt)}`);
      if (response.status === 409) response = await fetch(at);
      if (!response.ok) throw new Error("Could not load benchmark data.");
      const full = await readCoreSnapshot(response);
      if (full.date !== snapshot.date) throw new Error("Benchmark data changed. Please reload the page.");
      return full;
    })();
    calculation.current.catch(() => {
      calculation.current = null;
    });
    return calculation.current;
  }
  async function start(target: string[] = orderRef.current, from = "list") {
    const attempt = ++searchAttempt.current;
    track("onboarding_fit_started", { from, lineup_size: target.length });
    resetFinish();
    worker.current?.terminate();
    if (displayTimer.current) clearTimeout(displayTimer.current);
    displayTimer.current = null;
    setError("");
    setCopied(false);
    setCopyFailed(false);
    setUpdate(null);
    setCandidates(null);
    latest.current = null;
    setLogs([]);
    setElapsed(0);
    startTime.current = performance.now();
    setStage("fit");
    window.scrollTo({
      top: 0,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
    // Precomputed mix library seeds the search; absent or stale, the worker computes live. Only a search reads it, so it downloads with the search's data.
    loadReasons();
    const library = fetch(`/api/library?date=${encodeURIComponent(snapshot.date)}`)
      .then((r) => (r.ok ? (r.json() as Promise<MixLibrary>) : null))
      .then((l) => (l?.date === snapshot.date ? l : null))
      .catch(() => null);
    let fullSnapshot: Snapshot;
    try {
      fullSnapshot = await fullData();
    } catch (e) {
      if (searchAttempt.current === attempt)
        setError(e instanceof Error ? e.message : "Could not load benchmark data.");
      return;
    }
    const seeds = await library;
    if (searchAttempt.current !== attempt) return;
    try {
      const w = new Worker(new URL("./fit.worker.ts", import.meta.url));
      worker.current = w;
      let lastPaint = -Infinity;
      let logId = 0;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const paint = () => {
        displayTimer.current = null;
        if (worker.current !== w || !latest.current) return;
        const u = latest.current;
        latest.current = null;
        lastPaint = performance.now();
        setUpdate(u);
        const text =
          u.phase === "complete" && !u.exactMatch ? "Closest benchmark mix found." : searchMessage(u, snapshot);
        const entry = { id: ++logId, text };
        setLogs((l) => (l.at(-1)?.text === text ? l : [...l.slice(-2), entry]));
        if (u.phase === "complete") {
          try {
            document.cookie = `${PRIORS_MIX_COOKIE}=${encodeURIComponent(encodeIndex(u.config))}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
          } catch {
            /* storage can be disabled */
          }
          setAnnouncement(
            `Search complete. ${u.exactMatch ? "Your full order matches." : "Your closest benchmark mix is ready."} ${u.matchedPositions} of ${target.length} models are in their requested positions.`,
          );
          recordLineup({
            focus,
            lineup: target,
            weights: u.weights,
            strictness: u.config.strictness ?? 50,
            fitScore: u.fitScore,
            exact: u.exactMatch,
            snapshotDate: snapshot.date,
          });
        }
      };
      w.onmessage = (e: MessageEvent<FitUpdate | { error: string } | { candidates: string[] }>) => {
        if (worker.current !== w) return;
        if ("candidates" in e.data) {
          setCandidates(e.data.candidates);
          return;
        }
        if ("error" in e.data) {
          if (displayTimer.current) clearTimeout(displayTimer.current);
          latest.current = null;
          setError(e.data.error);
          w.terminate();
          return;
        }
        latest.current = e.data;
        if (!displayTimer.current) {
          const delay = reduced ? 0 : Math.max(0, 650 - (performance.now() - lastPaint));
          if (delay === 0) paint();
          else displayTimer.current = setTimeout(paint, delay);
        }
        if (e.data.phase === "complete") w.terminate();
      };
      w.onerror = () => {
        setError("The search stopped unexpectedly. Your order is still here.");
        w.terminate();
      };
      w.postMessage({
        snapshot: fullSnapshot,
        target,
        priorities: { baseline: original },
        quality: Object.fromEntries(quality.map((q) => [q.id, q.score])),
        focus,
        library: seeds,
      });
    } catch {
      setError("Could not start the search. Please try again.");
    }
  }
  function edit() {
    track("onboarding_edit_order", { from: finish ? "result" : "search" });
    ++searchAttempt.current;
    resetFinish();
    worker.current?.terminate();
    worker.current = null;
    if (displayTimer.current) clearTimeout(displayTimer.current);
    displayTimer.current = null;
    latest.current = null;
    setStage("order");
    setUpdate(null);
    setError("");
    window.scrollTo({ top: 0 });
  }
  function openDialog(kind: "models" | "quality") {
    if (kind === "quality") loadReasons();
    setModal(kind);
    setQuery("");
    dialog.current?.showModal();
  }
  const scores = new Map(update?.ranking.map((r) => [r.modelId, r.score]) ?? []);
  const activeWeights = Object.entries(update?.weights ?? {})
    .filter(([, w]) => w > 0)
    .sort((a, b) => {
      const ai = PREFERRED.indexOf(a[0] as (typeof PREFERRED)[number]),
        bi = PREFERRED.indexOf(b[0] as (typeof PREFERRED)[number]);
      return (ai < 0 ? 100 : ai) - (bi < 0 ? 100 : bi) || a[0].localeCompare(b[0]);
    });
  const totalWeight = activeWeights.reduce((sum, [, w]) => sum + w, 0) || 1;
  useEffect(() => {
    if (!complete || stage !== "fit") return;
    const t = setTimeout(() => {
      if (finishShown.current) return;
      finishShown.current = true;
      setFinish(true);
      track("share_card_opened", { from: "onboarding" });
    }, FINISH_AFTER);
    return () => clearTimeout(t);
  }, [complete, stage]);
  const resultQuery = update ? encodeIndices([{ ...update.config, name: "My priors", focus }]) : new URLSearchParams();
  const resultUrl = update ? `/builder?${prettyQuery(resultQuery)}` : "";
  async function copy() {
    try {
      await copyLink(`${location.origin}${resultUrl}`);
      setCopied(true);
      setCopyFailed(false);
    } catch {
      setCopyFailed(true);
    }
  }
  const modelOptions = snapshot.models
    .filter((m) => m.kind === "llm" && m.name.toLowerCase().includes(query.toLowerCase()) && observedModels.has(m.id))
    .sort(
      (a, b) =>
        Number(order.includes(b.id)) - Number(order.includes(a.id)) ||
        observedModels.get(a.id)! - observedModels.get(b.id)!,
    );
  const fittedIndex = update ? { ...update.config, name: "My priors", focus } : null;
  const cardUrl = fittedIndex
    ? `/og?${(() => {
        const q = encodeIndices([fittedIndex]);
        q.set("date", snapshot.date);
        if (dark) q.set("scheme", "dark");
        return q;
      })()}`
    : "";
  const [via, setVia] = useState<Via | null>(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => setVia(readVia()));
    return () => cancelAnimationFrame(id);
  }, []);
  const { isSignedIn } = useUser();
  const publishMode = !authEnabled || !convexEnabled ? "off" : isSignedIn ? "account" : "guest";
  const openEvidence = () => openDialog("quality");

  return (
    <div className={`onboarding stage-${stage}`}>
      <TopBar onHow={() => setHow(true)} />
      {stage === "compare" ? (
        <main className="ob-compare">
          <div className="ob-title">
            <h1>
              Which is <em>better?</em>
            </h1>
            <p>
              {extra
                ? `Up to ${MORE_CALLS} more calls. Your earlier calls are kept.`
                : `Pick the better model up to ${adaptive?.cap ?? BRACKET.cap} times. Get your own leaderboard without signing in.`}
            </p>
          </div>
          <Bracket
            seeds={bracketSeeds}
            models={models}
            info={info}
            options={BRACKET}
            adaptive={adaptive}
            initial={extra ? calls : undefined}
            extra={extra}
            onFinish={finishBracket}
            onHalfway={() => void fullData().catch(() => {})}
          />
          <div className="ob-under">
            {!extra && skipHref && (
              <aside className="ob-skip" aria-labelledby="skip-heading">
                <div>
                  <h2 id="skip-heading">Just want the data?</h2>
                  <p>Every model ranked by Artificial Analysis, with subscription pricing.</p>
                </div>
                <WarmLink
                  className="primary-action"
                  href={skipHref as "/builder"}
                  prefetch={false}
                  transitionTypes={["nav-forward"]}
                  onClick={() => track("onboarding_skipped")}
                >
                  See the data <Arrow />
                </WarmLink>
              </aside>
            )}
            <Foot onEvidence={openEvidence} />
          </div>
        </main>
      ) : stage === "order" ? (
        <Review
          order={order}
          info={info}
          bracket={bracket}
          adaptive={!!adaptive}
          focus={focus}
          setFocus={setFocus}
          move={move}
          reordered={() => {
            edited.current = true;
          }}
          cancelled={() => setAnnouncement("Move cancelled.")}
          find={() => void start(orderRef.current, bracket ? "review" : "list")}
          compareMore={compareMore}
          openPairwise={openPairwise}
          backToMatchups={backToMatchups}
          openDialog={openDialog}
        />
      ) : (
        <FitStage
          order={order}
          live={liveOrder(order, update?.ranking)}
          info={info}
          scores={scores}
          update={update}
          logs={logs}
          elapsed={elapsed}
          running={running}
          complete={complete}
          error={error}
          searchable={searchable}
          mix={activeWeights.map(([id, w]) => ({
            id,
            name: nameOf.get(id) ?? id,
            share: w / totalWeight,
            preferred: !!qMap.get(id)?.preferred,
            reason: reasons[id],
          }))}
          focusName={FOCUSES.find((f) => f.id === focus)?.name ?? ""}
          resultUrl={resultUrl}
          publishMode={publishMode}
          publish={showFinish}
          copy={() => void copy()}
          copied={copied}
          copyFailed={copyFailed}
          edit={edit}
          retry={() => void start()}
          openDialog={openDialog}
        />
      )}
      <span className="sr-only" aria-live="polite">
        {announcement}
      </span>
      <Modal open={how} onClose={() => setHow(false)} className="ob-intro" labelledby="intro-heading">
        {how && <Intro pair={order.slice(0, 2)} info={info} mix={introMix} dark={dark} onClose={() => setHow(false)} />}
      </Modal>
      {/* Drawn as soon as the search ends, so the share card is on its way before the finish opens. */}
      <Modal
        open={finish && complete && stage === "fit"}
        onClose={() => setFinish(false)}
        className="ob-finish"
        labelledby="done-heading"
      >
        {complete && update && fittedIndex && (
          <Finish
            update={update}
            info={info}
            cardUrl={cardUrl}
            resultUrl={resultUrl}
            publicUrl={`https://mypriors.com${resultUrl}`}
            publishMode={publishMode}
            reference={via?.ids}
            referenceLabel={via ? `@${via.handle}` : undefined}
            baseline={original}
            baselineLabel={hasSavedMix ? "your last index" : "the benchmark consensus"}
            index={fittedIndex}
            onEdit={edit}
            onClose={() => setFinish(false)}
          />
        )}
      </Modal>
      <EvidenceDialog
        dialogRef={dialog}
        kind={modal}
        order={order}
        info={info}
        options={modelOptions}
        query={query}
        setQuery={setQuery}
        toggle={(id) => {
          edited.current = true;
          setOrder((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));
        }}
        quality={quality
          .filter((q) => q.preferred || activeWeights.some(([id]) => id === q.id))
          .sort((a, b) => Number(!!b.preferred) - Number(!!a.preferred) || b.score - a.score)}
        nameOf={nameOf}
        reasons={reasons}
      />
    </div>
  );
}
