"use client";
/** The matchups: one decision fills the screen, split down a seam. The bracket itself is a pure replay of the answers (`bracket.ts`, `adaptive.ts`). */
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { IconCheck } from "@tabler/icons-react";
import type { OnboardingModel as Model } from "@/data/client-snapshot";
import {
  QUICK,
  finishWithIndex,
  pairKey,
  runBracket,
  withoutLastCall,
  type Answer,
  type BracketOptions,
  type BracketStep,
} from "./bracket";
import { track } from "@/lib/analytics";
import { runAdaptive, type AdaptiveOptions } from "./adaptive";
import { Mark, labStyle, type Describe } from "./parts";
import { SWIPE, alongX, dragLean, nameStep } from "./view";

const KEY = "priors:bracket";
type Side = "left" | "right" | "tie";

/** Starts a fresh production run when the user explicitly chooses Rank in pairs. */
export function resetSavedBracket() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* storage can be disabled */
  }
}

/** Drops the last real call from the saved bracket, so reopening the matchups resumes one step back. */
export function undoSavedCall() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as { v?: number; answers?: Answer[] } | null;
    if (!saved?.answers?.length) return;
    localStorage.setItem(KEY, JSON.stringify({ ...saved, answers: withoutLastCall(saved.answers) }));
  } catch {
    /* ignore */
  }
}

/** `initial` and `extra` reopen a finished smart sprint from the review list: the earlier calls stay and `extra` more may be asked. */
export function Bracket({
  seeds,
  models,
  info,
  onFinish,
  onHalfway,
  options,
  adaptive,
  initial,
  extra = 0,
}: {
  seeds: string[];
  models: Map<string, Model>;
  info: Describe;
  /** `listed`: the visitor pressed the button for the list instead of making every call. */
  onFinish: (step: BracketStep, answers: Answer[], listed: boolean) => void;
  onHalfway?: () => void;
  options?: BracketOptions;
  adaptive?: AdaptiveOptions;
  initial?: Answer[];
  extra?: number;
}) {
  const [answers, setAnswers] = useState<Answer[]>(initial ?? []);
  const [finishedEarly, setFinishedEarly] = useState(false);
  const listed = useRef(!!extra);
  const cap = (adaptive?.cap ?? options?.cap ?? QUICK.cap) + extra;
  // Past the first sprint every unsettled pair is fair game, not only the high-value ones.
  const step = useMemo(
    () =>
      adaptive
        ? runAdaptive(
            seeds,
            models,
            answers,
            { ...adaptive, cap, threshold: extra ? 0 : adaptive.threshold },
            finishedEarly,
          )
        : runBracket(seeds, answers, options),
    [seeds, models, answers, options, adaptive, finishedEarly, cap, extra],
  );
  // Saved answers replay only against the same seeds and bracket shape.
  const shape = `${seeds.join()}|${JSON.stringify(options ?? {})}|${adaptive ? `smart${adaptive.cap}` : ""}`;
  const [leaving, setLeaving] = useState<Side | null>(null);
  const [travel, setTravel] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const gesture = useRef<{ cleanup: () => void } | null>(null);
  const suppressClick = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restored = useRef(false);
  const stepRef = useRef(step);
  useEffect(() => {
    stepRef.current = step;
  }, [step]);

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as {
          v?: number;
          seeds?: string;
          answers?: Answer[];
        } | null;
        if (!initial && saved?.v === 2 && saved.seeds === shape && Array.isArray(saved.answers))
          setAnswers(saved.answers);
      } catch {
        /* start fresh */
      }
      restored.current = true;
    });
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shape]);
  useEffect(() => {
    if (restored.current)
      try {
        localStorage.setItem(KEY, JSON.stringify({ v: 2, seeds: shape, answers }));
      } catch {
        /* ignore */
      }
  }, [answers, shape]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      gesture.current?.cleanup();
    },
    [],
  );
  const finish = useRef(onFinish);
  useLayoutEffect(() => {
    finish.current = onFinish;
  }, [onFinish]);
  // Before the browser paints: a frame without the matchup slid everything under it up the page.
  useLayoutEffect(() => {
    if (step.done && step.order.length) finish.current(step, answers, listed.current);
  }, [step, answers]);

  function choose(side: Side) {
    const s = stepRef.current;
    if (!s.pair || timer.current) return;
    const [l, r] = s.pair;
    const winner = side === "left" ? l : side === "right" ? r : null;
    const commit = () => {
      timer.current = null;
      setLeaving(null);
      setTravel(null);
      if (!s.asked) track("onboarding_started", { mode: "pairs", first: winner ? "pick" : "unsure" });
      if (s.asked + 1 === Math.ceil(cap / 2)) onHalfway?.();
      setAnswers((a) => [...a, { a: l, b: r, winner, check: s.check }]);
      setAnnouncement(winner ? `${models.get(winner)?.name} is better.` : "Not sure. The index decides this one.");
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      commit();
      return;
    }
    setLeaving(side);
    timer.current = setTimeout(commit, side === "tie" ? 420 : 560);
  }
  function undo() {
    if (timer.current) return;
    setAnswers(withoutLastCall);
    setAnnouncement("Last call undone.");
  }
  function finishRest() {
    listed.current = true;
    if (adaptive) setFinishedEarly(true);
    else setAnswers((a) => finishWithIndex(seeds, a, options));
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector("dialog[open]")) return;
      if ((e.target as HTMLElement)?.closest("input,textarea,select")) return;
      const map: Record<string, Side> = { ArrowLeft: "left", ArrowRight: "right", ArrowDown: "tie", ArrowUp: "tie" };
      if (map[e.key] && stepRef.current.pair) {
        e.preventDefault();
        choose(map[e.key]);
      } else if (e.key === "Backspace" || e.key.toLowerCase() === "z") {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function down(e: ReactPointerEvent<HTMLElement>) {
    if (e.button !== 0 || timer.current || gesture.current) return;
    const g = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false, locked: false };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== g.id) return;
      if (!g.moved && Math.hypot(ev.clientX - g.x, ev.clientY - g.y) < 6) return;
      g.moved = true;
      const d = alongX(ev.clientX - g.x, ev.clientY - g.y),
        locked = Math.abs(d) >= SWIPE;
      setTravel(d);
      if (locked && !g.locked)
        try {
          navigator.vibrate?.(8);
        } catch {
          /* unsupported */
        }
      g.locked = locked;
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      gesture.current = null;
      setTravel(null);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== g.id) return;
      stop();
      if (!g.moved) return;
      suppressClick.current = true;
      setTimeout(() => {
        suppressClick.current = false;
      }, 0);
      const d = alongX(ev.clientX - g.x, ev.clientY - g.y);
      if (Math.abs(d) >= SWIPE) choose(d < 0 ? "left" : "right");
    };
    const cancel = () => stop();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    gesture.current = { cleanup: stop };
  }

  // Dragging toward a model votes for it: its half takes over the screen, outlines and names itself, while the other recedes.
  const dragged = dragLean(travel);
  const lean: Side | null = leaving ?? dragged.lean,
    pull = leaving ? 1 : dragged.pull;
  const state = (side: "left" | "right") =>
    leaving
      ? leaving === "tie"
        ? "unsure"
        : leaving === side
          ? "won"
          : "lost"
      : !dragged.lean
        ? "rest"
        : dragged.lean === side
          ? pull >= 1
            ? "armed"
            : "lean"
          : "recede";
  const half = (id: string, side: "left" | "right") => {
    const m = info(id);
    return (
      <button
        type="button"
        className="ob-half"
        data-side={side}
        data-state={state(side)}
        style={labStyle(m, { "--pull": pull } as CSSProperties)}
        aria-label={`${m.name} is better`}
        onClick={() => {
          if (!suppressClick.current) choose(side);
        }}
      >
        <span className="ob-better" aria-hidden="true">
          <IconCheck size={16} stroke={2.2} />
          Better
        </span>
        <span className="ob-in">
          <span className="ob-logo">
            <Mark m={m} size={120} />
          </span>
          <span className="ob-name" data-long={nameStep(m.name)}>
            {m.name}
          </span>
          <span className="ob-lab">{m.labName}</span>
        </span>
        <kbd className="ob-key" aria-hidden="true">
          {side === "left" ? "←" : "→"}
        </kbd>
      </button>
    );
  };

  return (
    <>
      {!step.done && (
        <>
          <div className="ob-progress">
            <div
              className="ob-segments"
              role="progressbar"
              aria-label="Bracket progress"
              aria-valuemin={0}
              aria-valuemax={cap}
              aria-valuenow={step.asked}
            >
              {Array.from({ length: cap }, (_, i) => (
                <i key={i} data-state={i < step.asked ? "done" : i === step.asked ? "now" : "next"} />
              ))}
            </div>
            <span className="num">
              {step.asked + 1} of {cap}
            </span>
          </div>
          {step.check && <p className="ob-check">Quick check: this one follows from your earlier calls.</p>}
          {/* The first matchup leans both models once, so the drag shows itself and neither looks picked. */}
          <section
            className="ob-halves"
            aria-label="Head-to-head matchups"
            data-dragging={travel !== null || undefined}
            data-first={(answers.length === 0 && travel === null && !leaving) || undefined}
            onPointerDown={leaving ? undefined : down}
          >
            <div className="ob-pair" key={pairKey(step.pair![0], step.pair![1])}>
              {half(step.pair![0], "left")}
              <span className="ob-seam" aria-hidden="true">
                <i data-lean={lean ?? undefined}>
                  {lean === "left" ? "‹" : lean === "right" ? "›" : lean === "tie" ? "?" : "vs"}
                </i>
              </span>
              {half(step.pair![1], "right")}
            </div>
          </section>
          <div className="ob-duel-controls">
            <button type="button" className="text-control" onClick={undo} disabled={!answers.some((a) => !a.auto)}>
              Undo
            </button>
            <button
              type="button"
              className="ob-ghost ob-unsure"
              data-armed={leaving === "tie" || undefined}
              onClick={() => choose("tie")}
            >
              Not sure
            </button>
            <button type="button" className="text-control" onClick={finishRest}>
              {extra ? "Done, back to my ranking" : "Rank a list instead"}
            </button>
          </div>
        </>
      )}
      <span className="sr-only" aria-live="polite">
        {announcement}
      </span>
    </>
  );
}
