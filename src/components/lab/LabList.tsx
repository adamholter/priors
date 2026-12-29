"use client";
import { WarmLink } from "@/components/WarmLink";
import { useMemo, useState } from "react";
import { LabLogo } from "@/components/LabLogo";
import { useMarkColor } from "@/components/model/directory-ui";
import type { LabSummary } from "@/lib/lab-page";
import { labPath } from "@/lib/lab-path";
import "./lab-list.css";

/** A ranked model as the page draws it: a dot on its lab's row. */
export interface LabDot {
  id: string;
  name: string;
  labId: string;
  rank: number;
  score: number;
}

/** Every lab with a ranked model as a row of dots, one per model, on one score scale; pointing at a dot names it at the row's end. The labs with none wait behind a disclosure. */
export function LabList({ labs, ranked }: { labs: LabSummary[]; ranked: LabDot[] }) {
  const [sort, setSort] = useState<"best" | "leads">("best"),
    [at, setAt] = useState<LabDot | null>(null),
    mark = useMarkColor();
  const { on, off } = useMemo(() => {
    const by = new Map<string, LabDot[]>();
    for (const x of [...ranked].sort((a, b) => a.rank - b.rank))
      (by.get(x.labId) ?? by.set(x.labId, []).get(x.labId)!).push(x);
    const all = labs.map((l) => ({ ...l, field: by.get(l.id) ?? [] }));
    return { on: all.filter((l) => l.field.length), off: all.filter((l) => !l.field.length) };
  }, [labs, ranked]);
  const scores = ranked.map((m) => m.score),
    lo = Math.floor(Math.min(...scores) / 10) * 10,
    hi = Math.max(...scores) + 2,
    x = (v: number) => `${(((v - lo) / (hi - lo)) * 100).toFixed(2)}%`;
  const ticks = on.length ? Array.from({ length: Math.floor((hi - lo) / 10) + 1 }, (_, i) => lo + i * 10) : [];
  const rows = sort === "best" ? on : [...on].sort((a, b) => b.leads - a.leads || a.field[0].rank - b.field[0].rank);
  return (
    <div className="li">
      {on.length > 0 && (
        <section aria-label="Labs" data-sort={sort}>
          <div className="li-row li-head">
            <button type="button" className="li-sort" aria-pressed={sort === "best"} onClick={() => setSort("best")}>
              Best model
            </button>
            <span className="li-axis" aria-hidden="true">
              {ticks.map((t) => (
                <span key={t} className="num" style={{ left: x(t) }}>
                  {t}
                </span>
              ))}
            </span>
            <span className="li-best" />
            <button
              type="button"
              className="li-sort li-leads"
              aria-pressed={sort === "leads"}
              title="Benchmarks where its best model beats every other lab's best"
              onClick={() => setSort("leads")}
            >
              First on
            </button>
          </div>
          <ul className="li-rows">
            {rows.map((l) => {
              const best = l.field[0],
                shown = at?.labId === l.id ? at : best,
                color = mark({ labId: l.id, labColor: l.color });
              return (
                <li key={l.id} className="li-row" onMouseLeave={() => setAt(null)}>
                  <WarmLink href={labPath(l.id) as "/"} prefetch={false} className="li-name">
                    <LabLogo lab={l.id} name={l.name} color={l.color} size={20} />
                    <span className="li-cut" title={l.name}>
                      {l.name}
                    </span>
                  </WarmLink>
                  <span className="li-strip">
                    {ticks.map((t) => (
                      <i key={t} className="li-grid" style={{ left: x(t) }} aria-hidden="true" />
                    ))}
                    {l.field.length > 1 && (
                      <i
                        className="li-span"
                        style={{
                          left: x(l.field.at(-1)!.score),
                          right: `calc(100% - ${x(best.score)})`,
                          background: color,
                        }}
                        aria-hidden="true"
                      />
                    )}
                    {[...l.field].reverse().map((m) => (
                      <WarmLink
                        key={m.id}
                        href={`/models/${encodeURIComponent(m.id)}` as "/"}
                        prefetch={false}
                        aria-label={`${m.name}, ${m.score.toFixed(1)}`}
                        className="li-dot"
                        data-best={m === best || undefined}
                        style={{ left: x(m.score), ["--c" as string]: color }}
                        onMouseEnter={() => setAt(m)}
                        onFocus={() => setAt(m)}
                        onBlur={() => setAt(null)}
                      />
                    ))}
                  </span>
                  <span className="li-best">
                    <span className="li-cut" title={shown.name}>
                      {shown.name}
                    </span>
                    <b className="num">{shown.score.toFixed(1)}</b>
                    <b className="num li-lead-m">{l.leads || ""}</b>
                  </span>
                  <span className="num li-leads">{l.leads || ""}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {off.length > 0 && (
        <details className="li-off" open={!on.length || undefined}>
          <summary className="disclosure disclosure-inline">
            {off.length} lab{off.length === 1 ? "" : "s"} with no ranked model
          </summary>
          <ul className="li-compact">
            {off.map((l) => (
              <li key={l.id}>
                <WarmLink href={labPath(l.id) as "/"} prefetch={false}>
                  <LabLogo lab={l.id} name={l.name} color={l.color} size={20} />
                  <span className="li-cut" title={l.name}>
                    {l.name}
                  </span>
                  <span className="num" title={`${l.models} model${l.models === 1 ? "" : "s"}`}>
                    {l.models}
                  </span>
                </WarmLink>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
