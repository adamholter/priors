"use client";
import { useMemo, useState } from "react";
import { benchmarkPath } from "@/lib/benchmark-slug";
import type { MixRow, Placed } from "@/lib/compare";
import type { Choice } from "./choice";
import type { Logo } from "./Compare";
import { moversOf, type SideView } from "./side-view";
import "./why-differ.css";

type Side = "a" | "b";
const share = (v: number) => `${v > 0 && v < 1 ? v.toFixed(1) : Math.round(v)}%`;
const bySide = (rows: MixRow[], side: Side) =>
  rows.filter((r) => r[side] > 0).sort((x, y) => y[side] - x[side] || x.name.localeCompare(y.name, "en"));

/** Why two rankings differ: the models they split on most, and for the chosen one its place on every benchmark each ranking weights. */
export function WhyDiffer({
  rows,
  views,
  known,
  a,
  b,
  pa,
  pb,
  top,
  logo,
}: {
  rows: MixRow[];
  views: { a: SideView; b: SideView };
  /** The benchmarks with a page of their own. */ known: Set<string>;
  a: Choice;
  b: Choice;
  pa: Placed[];
  pb: Placed[];
  top: number;
  logo: Logo;
}) {
  const movers = useMemo(() => moversOf(pa, pb, top), [pa, pb, top]);
  const [chosen, setChosen] = useState<string>(),
    m = movers.find((x) => x.modelId === chosen) ?? movers[0];
  const max = Math.max(1, ...rows.flatMap((r) => [r.a, r.b]));
  const column = (side: Side) => (
    <ul
      className={`wdf-col wdf-${side}`}
      data-weights={!m || undefined}
      aria-label={`${m ? `${m.name} on ` : ""}${(side === "a" ? a : b).title}${m ? "'s benchmarks" : "'s weights"}`}
    >
      {bySide(rows, side).map((r) => {
        const on = views[side].places[r.id],
          rank = m && on?.rank[m.modelId];
        return (
          <li key={r.id}>
            {m && (
              <span className="wdf-place num" data-top={(rank && rank <= 3) || undefined}>
                {rank ? (
                  <>
                    #{rank}
                    <small> of {on.of}</small>
                  </>
                ) : (
                  <small>no result</small>
                )}
              </span>
            )}
            {known.has(r.id) ? (
              <a href={benchmarkPath(r.id)} className="wdf-bench">
                {r.name}
              </a>
            ) : (
              <span className="wdf-bench">{r.name}</span>
            )}
            <span className="wdf-weight">
              <i style={{ width: `${(r[side] / max) * 100}%` }} />
              <em className="num">{share(r[side])}</em>
            </span>
          </li>
        );
      })}
    </ul>
  );
  return (
    <div className="wdf">
      {movers.length > 1 && (
        <div className="wdf-movers" role="group" aria-label="Models that moved">
          {movers.map((x) => (
            <button key={x.modelId} type="button" aria-pressed={x === m} onClick={() => setChosen(x.modelId)}>
              {logo(x.labId, 20)}
              <span>{x.name}</span>
              <b className="num">
                #{x.a!.rank} to #{x.b!.rank}
              </b>
            </button>
          ))}
        </div>
      )}
      {m ? (
        <div className="wdf-head">
          <span className="wdf-a">
            <small>{movers.length > 1 ? a.title : `${m.name} on ${a.title}`}</small>
            <b className="num">#{m.a!.rank}</b>
          </span>
          <span className="wdf-b">
            <b className="num">#{m.b!.rank}</b>
            <small>{b.title}</small>
          </span>
        </div>
      ) : (
        <p className="wdf-none">No model changes place.</p>
      )}
      <div className="wdf-cols">
        {column("a")}
        {column("b")}
      </div>
    </div>
  );
}
