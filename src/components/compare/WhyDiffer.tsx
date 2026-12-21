"use client";
import { useMemo, useState } from "react";
import { columnsOf, observationsOf } from "@/data/columns";
import type { Snapshot } from "@/data/types";
import { benchmarkPath } from "@/lib/benchmark-slug";
import { biggestGaps, pairUp, type MixRow, type Placed } from "@/lib/compare";
import { mergeImports } from "@/lib/import-merge";
import type { Choice } from "./choice";
import type { Logo } from "./Compare";
import "./why-differ.css";

type Side = "a" | "b";
interface Place { rank: number; of: number }
const share = (v: number) => `${v > 0 && v < 1 ? v.toFixed(1) : Math.round(v)}%`;
const bySide = (rows: MixRow[], side: Side) => rows.filter((r) => r[side] > 0).sort((x, y) => y[side] - x[side] || x.name.localeCompare(y.name));

/** Every model's place on one benchmark by its best result at any effort. Equal results share a place. */
function placesOn(snapshot: Snapshot, benchmarkId: string): Map<string, Place> {
  const low = snapshot.benchmarks.find((b) => b.id === benchmarkId)?.higherIsBetter === false, modelOf = columnsOf(snapshot).modelOf, best = new Map<string, number>();
  for (const o of observationsOf(snapshot, benchmarkId)) {
    const id = modelOf.get(o.variantId) ?? o.variantId.split("@")[0], had = best.get(id);
    if (had === undefined || (low ? o.value < had : o.value > had)) best.set(id, o.value);
  }
  const sorted = [...best].sort((x, y) => (low ? x[1] - y[1] : y[1] - x[1])), out = new Map<string, Place>();
  let rank = 0;
  sorted.forEach(([id, v], i) => { if (!i || v !== sorted[i - 1][1]) rank = i + 1; out.set(id, { rank, of: sorted.length }); });
  return out;
}

/** Why two rankings differ: the models they split on most, and for the chosen one its place on every benchmark each ranking weights. */
export function WhyDiffer({ rows, snapshot, a, b, pa, pb, top, logo }: { rows: MixRow[]; snapshot: Snapshot; a: Choice; b: Choice; pa: Placed[]; pb: Placed[]; top: number; logo: Logo }) {
  const known = useMemo(() => new Set(snapshot.benchmarks.map((x) => x.id)), [snapshot]);
  const movers = useMemo(() => { const { pairs } = pairUp(pa, pb), near = biggestGaps(pairs, 6, 1, top); return near.length ? near : biggestGaps(pairs, 6, 1); }, [pa, pb, top]);
  const [chosen, setChosen] = useState<string>(), m = movers.find((x) => x.modelId === chosen) ?? movers[0];
  const places = useMemo(() => {
    // Each side is read on its own data: today's, with the owner's imported benchmarks when there are some.
    const of = (side: Side, c: Choice) => { const s = c.imports?.length ? mergeImports(snapshot, c.imports).snapshot : snapshot; return new Map(bySide(rows, side).map((r) => [r.id, placesOn(s, r.id)])); };
    return { a: of("a", a), b: of("b", b) };
  }, [rows, snapshot, a, b]);
  const max = Math.max(1, ...rows.flatMap((r) => [r.a, r.b]));
  const column = (side: Side) => <ul className={`wdf-col wdf-${side}`} data-weights={!m || undefined} aria-label={`${m ? `${m.name} on ` : ""}${(side === "a" ? a : b).title}${m ? "'s benchmarks" : "'s weights"}`}>{bySide(rows, side).map((r) => {
    const p = m && places[side].get(r.id)?.get(m.modelId);
    return <li key={r.id}>
      {m && <span className="wdf-place num" data-top={(p && p.rank <= 3) || undefined}>{p ? <>#{p.rank}<small> of {p.of}</small></> : <small>no result</small>}</span>}
      {known.has(r.id) ? <a href={benchmarkPath(r.id)} className="wdf-bench">{r.name}</a> : <span className="wdf-bench">{r.name}</span>}
      <span className="wdf-weight"><i style={{ width: `${(r[side] / max) * 100}%` }} /><em className="num">{share(r[side])}</em></span>
    </li>;
  })}</ul>;
  return <div className="wdf">
    {movers.length > 1 && <div className="wdf-movers" role="group" aria-label="Models that moved">{movers.map((x) => <button key={x.modelId} type="button" aria-pressed={x === m} onClick={() => setChosen(x.modelId)}>
      {logo(x.labId, 20)}<span>{x.name}</span><b className="num">#{x.a!.rank} to #{x.b!.rank}</b>
    </button>)}</div>}
    {m ? <div className="wdf-head">
      <span className="wdf-a"><small>{movers.length > 1 ? a.title : `${m.name} on ${a.title}`}</small><b className="num">#{m.a!.rank}</b></span>
      <span className="wdf-b"><b className="num">#{m.b!.rank}</b><small>{b.title}</small></span>
    </div> : <p className="wdf-none">No model changes place.</p>}
    <div className="wdf-cols">{column("a")}{column("b")}</div>
  </div>;
}
