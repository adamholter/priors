"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { FitUpdate } from "./optimizer";
import { placedCount, testsOf } from "./view";

type Log = { id: number; text: string };
type Props = {
  update: FitUpdate | null;
  wanted: string[];
  logs: Log[];
  elapsed: number;
  running: boolean;
  complete: boolean;
  error: boolean;
  benchmarks: { id: string; name: string }[];
};

const FILLER = {
  preparing: ["Reading the benchmark evidence.", "Lining up your models.", "Checking who was tested on what."],
  searching: [
    "Trying a new mix of tests.",
    "Weighing the tests against your order.",
    "Swapping one benchmark for another.",
    "Checking the top of your list first.",
    "Looking for tests that agree with you.",
    "Nudging the weights.",
  ],
  simplifying: ["Dropping tests that add nothing.", "Keeping the mix small.", "Checking the fit still holds."],
} as const;
const HOLD = 2300;

/** Loading-screen pacing: one line at a time, each held about as long as the last, however unevenly
 * the search reports. A new search message goes next; with none waiting, a stock line for the phase. */
function useTicker(latest: Log | undefined, phase: FitUpdate["phase"] | undefined, running: boolean) {
  const [lines, setLines] = useState<{ cur: Log; prev?: Log }>({ cur: { id: 0, text: FILLER.preparing[0] } });
  const feed = useRef({ latest, phase, used: 0, turn: 0, text: "" });
  useEffect(() => {
    feed.current.latest = latest;
    feed.current.phase = phase;
  }, [latest, phase]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const show = (text: string) => {
      feed.current.text = text;
      setLines((l) => (l.cur.text === text ? l : { cur: { id: l.cur.id + 1, text }, prev: l.cur }));
    };
    const tick = () => {
      const f = feed.current;
      // A search message already on screen is not news; the line still has to change on the beat.
      if (f.latest && f.latest.id !== f.used && f.latest.text !== f.text) {
        f.used = f.latest.id;
        show(f.latest.text);
      } else {
        const pool = FILLER[f.phase === "complete" || !f.phase ? "preparing" : f.phase].filter(
          (line) => line !== f.text,
        );
        f.used = f.latest?.id ?? f.used;
        show(pool[f.turn++ % pool.length]);
      }
      timer = setTimeout(tick, HOLD + (Math.random() - 0.5) * 500);
    };
    // The verdict is not held back for the line before it.
    if (!running) {
      timer = setTimeout(() => {
        const f = feed.current;
        if (f.latest) {
          f.used = f.latest.id;
          show(f.latest.text);
        }
      }, 0);
      return () => clearTimeout(timer);
    }
    feed.current.used = 0;
    feed.current.turn = 0;
    timer = setTimeout(tick, HOLD);
    return () => clearTimeout(timer);
  }, [running]);
  return lines;
}

/** The search-in-progress panel: the fit so far, how many models sit where you put them, one status line at a time, and every candidate test. */
export function SearchMonitor({ update, wanted, logs, elapsed, running, complete, error, benchmarks }: Props) {
  const lines = useTicker(logs.at(-1), update?.phase, running);
  const tests = testsOf(update, benchmarks),
    placed = placedCount(update, wanted);
  return (
    <section className="ob-monitor" role="region" aria-label="Optimization monitor">
      <div className="ob-status">
        <span
          className="sr-only"
          role="status"
          aria-label={error ? "Search error" : complete ? "Search complete" : "Search running"}
        >
          {error ? "Search stopped" : complete ? "Search complete" : "Searching benchmark combinations"}
        </span>
        <span>{error ? "Search stopped" : complete ? "Search complete" : "Search in progress"}</span>
        <span className="num">{elapsed.toFixed(1)}s</span>
      </div>
      <div className="ob-numbers">
        <p>
          <strong>{Math.round(update?.fitScore ?? 0)}%</strong> <span>fit</span>
        </p>
        <p className="num">
          <span data-placed={placed}>
            {placed}/{wanted.length} <small>in place</small>
          </span>
          <span>
            {update?.benchmarkCount ?? "–"} <small>of {tests.length || "–"} tests</small>
          </span>
        </p>
      </div>
      <p className="ticker" aria-hidden="true">
        {lines.prev && (
          <span key={lines.prev.id} className="tick-out">
            {lines.prev.text}
          </span>
        )}
        <span key={lines.cur.id} className="tick-in">
          {lines.cur.text}
        </span>
      </p>
      <div className="ob-tests">
        <span>The tests</span>
        <div
          className="test-dots"
          role="img"
          aria-label={`${update?.benchmarkCount ?? 0} of ${tests.length} tests in the mix`}
        >
          {tests.map((t) => (
            <i
              key={t.id}
              title={t.name}
              className={`${t.lit ? "on" : ""} ${t.trying ? "trying" : ""}`}
              style={{ "--level": t.level } as CSSProperties}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
