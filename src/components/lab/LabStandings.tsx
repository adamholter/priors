"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { LabLogo } from "@/components/LabLogo";
import { useMarkColor } from "@/components/model/directory-ui";
import type { LabStanding, LabSummary } from "@/lib/lab-page";
import "./lab-standings.css";

const PLACES = [1, 2, 3] as const,
  WORD = ["", "First", "Second", "Third"];
/** The lab a result is read against: the one it beat, or the one ahead of it. */
const otherOf = (s: LabStanding) => (s.place === 1 ? s.next : s.ahead);

/** Where a lab's best model beats every other lab's best, or comes second or third: one row per subject, a square per benchmark, opening to the results. */
export function LabStandings({ standings, lab }: { standings: LabStanding[]; lab: LabSummary }) {
  const [off, setOff] = useState<ReadonlySet<number>>(new Set()),
    [open, setOpen] = useState<string | null>(null),
    [at, setAt] = useState<LabStanding | null>(null),
    mark = useMarkColor();
  const cats = useMemo(() => {
    const by = new Map<string, LabStanding[]>();
    for (const s of standings) (by.get(s.category) ?? by.set(s.category, []).get(s.category)!).push(s);
    return [...by]
      .map(([cat, all]) => ({ cat, all, n: PLACES.map((p) => all.filter((s) => s.place === p).length) }))
      .sort((a, b) => b.n[0] - a.n[0] || b.all.length - a.all.length);
  }, [standings]);
  if (!standings.length) return null;
  // The last place left on stays on, so the chart is never empty.
  const toggle = (p: number) =>
    setOff((was) => {
      const next = new Set(was);
      if (!next.delete(p) && standings.some((s) => s.place !== p && !next.has(s.place))) next.add(p);
      return next;
    });
  const vs = at && otherOf(at);
  return (
    <section
      className="ls"
      style={{ ["--c" as string]: mark({ labId: lab.id, labColor: lab.color }) }}
      aria-labelledby="lab-standings"
    >
      <header className="ls-head">
        <h2 id="lab-standings">Where {lab.name} places</h2>
        <div className="ls-key" role="group" aria-label="Places shown">
          {PLACES.map((p) => {
            const n = standings.filter((s) => s.place === p).length;
            return (
              <button key={p} type="button" aria-pressed={!off.has(p)} disabled={!n} onClick={() => toggle(p)}>
                <i className="ls-sq" data-p={p} aria-hidden="true" />
                {WORD[p]}
                <span className="num">{n}</span>
              </button>
            );
          })}
        </div>
      </header>
      <p className="ls-now" aria-hidden="true">
        {at && (
          <>
            <b>{at.name}</b>
            <span>{at.model.name}</span>
            <span className="num">{at.value}</span>
            {at.tied && <span className="ls-dim">tied</span>}
            {vs && (
              <span className="ls-dim">
                {at.place === 1 ? "over" : "behind"} {vs.model} <span className="num">{vs.value}</span>
              </span>
            )}
          </>
        )}
      </p>
      <ul
        className="ls-subjects"
        style={{ ["--most" as string]: Math.max(1, ...cats.map((c) => c.all.length)) }}
        onMouseLeave={() => setAt(null)}
      >
        {cats.map(({ cat, all, n }) => {
          const rows = all.filter((s) => !off.has(s.place)),
            isOpen = open === cat;
          if (!rows.length) return null;
          return (
            <li key={cat}>
              <button
                type="button"
                className="ls-subject"
                aria-expanded={isOpen}
                onClick={() => {
                  setOpen(isOpen ? null : cat);
                  setAt(null);
                }}
                aria-label={`${cat}: first on ${n[0]}, second on ${n[1]}, third on ${n[2]}`}
              >
                <span className="ls-cat">{cat}</span>
                <span className="ls-squares">
                  {rows.map((s) => (
                    <i
                      key={s.benchmarkId}
                      className="ls-sq"
                      data-p={s.place}
                      data-on={at === s || undefined}
                      onMouseEnter={() => setAt(s)}
                    />
                  ))}
                </span>
                <span className="num ls-count">{n[0]}</span>
              </button>
              {isOpen && (
                <ul className="ls-benches">
                  {rows.map((s) => {
                    const other = otherOf(s);
                    return (
                      <li key={s.benchmarkId}>
                        <i className="ls-sq" data-p={s.place} aria-label={WORD[s.place]} role="img" />
                        <Link
                          href={`/benchmarks/${encodeURIComponent(s.benchmarkId)}` as "/"}
                          prefetch={false}
                          className="ls-cut"
                          title={s.name}
                        >
                          {s.name}
                        </Link>
                        <Link
                          href={`/models/${encodeURIComponent(s.model.id)}` as "/"}
                          prefetch={false}
                          className="ls-cut ls-dim ls-model"
                          title={s.model.name}
                        >
                          {s.model.name}
                        </Link>
                        <span className="num">{s.value}</span>
                        <span
                          className="ls-other ls-dim"
                          title={other ? `${other.name}: ${other.model}, ${other.value}` : undefined}
                        >
                          {s.tied
                            ? "tied"
                            : other && (
                                <>
                                  <LabLogo lab={other.labId} name={other.name} size={14} />
                                  <span className="num">{other.value}</span>
                                </>
                              )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      <details className="ls-how">
        <summary className="disclosure disclosure-inline">What counts</summary>
        <p>
          Each lab&apos;s best model on each benchmark, any reasoning effort, against every other lab&apos;s best.
          Current boards with four or more labs; cost, speed, reliability and safety boards are left out.
        </p>
      </details>
    </section>
  );
}
