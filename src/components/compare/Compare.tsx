"use client";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import type { Snapshot } from "@/data/types";
import { biggestGaps, mixRows, pairUp, topOverlap, type MixRow, type Placed } from "@/lib/compare";
import { compareUrl } from "@/lib/compare-ref";
import { prettyQuery, encodeIndex } from "@/lib/url";
import { track } from "@/lib/analytics";
import { LabLogo } from "../LabLogo";
import { markColor, useChartPalette } from "../chart/echarts";
import { rankSide, type Choice } from "./choice";
import { SidePicker, type Sources } from "./SidePicker";
import "./compare.css";
import { copyLink } from "@/lib/short-link";

export const TOPS = [5, 10, 20] as const;

/** The address that reopens this comparison. */
export const compareHref = (a?: Choice, b?: Choice, opts: { top?: number; same?: boolean } = {}) => compareUrl(a?.ref, b?.ref, opts);

type Logo = (labId: string, size?: number) => ReactNode;

/** The two rankings as a face-off: the page splits down the middle, one ranking per half, with lines across the seam and each mix as mirrored bars. */
export function Compare({ snapshot, a, b, onA, onB, sources, top, onTop, same, onSame, onSwap, labs, note }: {
  snapshot: Snapshot; a?: Choice; b?: Choice; onA: (c: Choice) => void; onB: (c: Choice) => void; sources: Sources;
  top: number; onTop: (n: number) => void; same: boolean; onSame: (v: boolean) => void; onSwap: () => void; labs: Map<string, string>;
  /** Why a side was filled in for the visitor, when it was. */
  note?: ReactNode;
}) {
  const c = useMemo(() => {
    if (!a || !b) return undefined;
    const sa = rankSide(snapshot, a), sb = rankSide(snapshot, b);
    const { a: pa, b: pb, pairs } = pairUp(sa.placed, sb.placed, same);
    const n = Math.min(top, Math.max(pa.length, pb.length));
    return { pa, pb, n, overlap: topOverlap(pa, pb, n), gap: biggestGaps(pairs, 1, 3, n)[0], mix: mixRows(sa.result.benchmarks, sb.result.benchmarks), byId: new Map(pairs.map((p) => [p.modelId, p])) };
  }, [snapshot, a, b, top, same]);
  const pal = useChartPalette();
  const labName = useMemo(() => new Map(snapshot.labs.map((l) => [l.id, l.name])), [snapshot]);
  const logo: Logo = (labId, size = 18) => <LabLogo lab={labId} name={labName.get(labId) ?? labId} color={markColor(labs.get(labId), pal, labId)} size={size} />;
  return <div className="cmp">
    <div className="cmp-split">
      <div className="cmp-in">
        <div className="cmp-heads">
          <div className="cmp-pick cmp-pick-a"><SidePicker tone="a" label="First ranking" value={a} sources={sources} onPick={onA} /></div>
          <button type="button" className="cmp-swap" onClick={onSwap} aria-label="Swap the two rankings" title="Swap sides" disabled={!a && !b}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" /></svg>
          </button>
          <div className="cmp-pick cmp-pick-b"><SidePicker tone="b" label="Second ranking" value={b} sources={sources} onPick={onB} /></div>
        </div>
        {!c ? <Empty a={a} b={b} /> : <>
          <div className="cmp-center">
            {note}
            <Summary c={c} />
            <div className="cmp-controls">
              <div className="cmp-seg" role="group" aria-label="How many models">{TOPS.map((n) => <button key={n} type="button" aria-pressed={top === n} onClick={() => onTop(n)}>Top {n}</button>)}</div>
              <label className="cmp-check"><input type="checkbox" className="accent-indigo" checked={same} onChange={(e) => onSame(e.target.checked)} />Same models only</label>
            </div>
          </div>
          <Board pa={c.pa} pb={c.pb} n={c.n} byId={c.byId} logo={logo} />
          <h2 className="cmp-h2">Why they differ</h2>
          <Butterfly rows={c.mix} names={{ a: a!.title, b: b!.title }} />
        </>}
      </div>
    </div>
    {c && a && b && <div className="cmp-foot"><Actions a={a} b={b} /></div>}
  </div>;
}

function Empty({ a, b }: { a?: Choice; b?: Choice }) {
  const missing = !a && !b ? "two rankings" : "a second ranking";
  return <div className="cmp-empty"><p>Choose {missing} to see them side by side.</p>{!a && <Link href="/rank" className="btn">Rank models to make yours · 1 min</Link>}</div>;
}

/** What to say first, in one line: how much the top lists agree and the model they split on most. */
function Summary({ c }: { c: { overlap: { shared: string[]; n: number }; gap?: { name: string; a?: Placed; b?: Placed } } }) {
  const { shared, n: m } = c.overlap, gap = c.gap;
  const lead = m === 0 ? "Nothing to compare yet." : shared.length === m ? `The top ${m} are the same on both lists.` : shared.length === 0 ? `No model is in both top ${m} lists.` : `${shared.length} of the top ${m} are on both lists.`;
  return <p className="cmp-lead" aria-live="polite"><b>{lead}</b>{gap && <> Biggest split: {gap.name}, #{gap.a!.rank} against #{gap.b!.rank}.</>}</p>;
}

const ROW = 44;

/** Both top lists, mirrored toward the seam, with a line from each model to its place on the other list. A model off the other top list says where it is there instead. */
function Board({ pa, pb, n, byId, logo }: { pa: Placed[]; pb: Placed[]; n: number; byId: Map<string, { a?: Placed; b?: Placed }>; logo: Logo }) {
  const [focus, setFocus] = useState<string | null>(null);
  const ra = pa.slice(0, n), rb = pb.slice(0, n), h = Math.max(ra.length, rb.length) * ROW;
  const y = (i: number) => i * ROW + ROW / 2;
  const posA = new Map(ra.map((p, i) => [p.modelId, i])), posB = new Map(rb.map((p, i) => [p.modelId, i]));
  const st = (id: string) => (focus == null ? undefined : focus === id ? "on" : "off");
  function row(side: "a" | "b", p: Placed, i: number) {
    const other = byId.get(p.modelId)?.[side === "a" ? "b" : "a"];
    const inOther = (side === "a" ? posB : posA).has(p.modelId);
    const d = other ? other.rank - p.rank : 0;
    return <li key={p.modelId} className="cmp-row" data-state={st(p.modelId)} style={{ top: i * ROW }} onMouseEnter={() => setFocus(p.modelId)} onFocus={() => setFocus(p.modelId)}>
      <span className="cmp-rank num">{p.rank}</span>
      {logo(p.labId, 20)}
      <Link href={`/models/${p.modelId}` as "/"} className="cmp-name">{p.name}</Link>
      <span className="cmp-score num">{p.score.toFixed(1)}</span>
      {!inOther ? <span className="cmp-away cap" title={other ? `#${other.rank} on the other list` : "Not ranked on the other list"}>{other ? `#${other.rank} there` : "not there"}</span>
        : side === "b" && d !== 0 ? <span className="cmp-delta cap" data-up={d > 0 || undefined}>{d > 0 ? "↑" : "↓"}{Math.abs(d)}</span> : null}
    </li>;
  }
  const lines = ra.filter((p) => posB.has(p.modelId)).map((p) => ({ id: p.modelId, y1: y(posA.get(p.modelId)!), y2: y(posB.get(p.modelId)!) }));
  return <section className="cmp-board" aria-label="Rankings side by side" data-focus={focus ?? undefined} onMouseLeave={() => setFocus(null)}>
    <ol className="cmp-list cmp-list-a" style={{ height: h }}>{ra.map((p, i) => row("a", p, i))}</ol>
    <svg className="cmp-seam" viewBox={`0 0 100 ${h}`} preserveAspectRatio="none" style={{ height: h }} aria-hidden="true">
      {lines.map((l) => <path key={l.id} d={`M0 ${l.y1} C50 ${l.y1} 50 ${l.y2} 100 ${l.y2}`} className="cmp-line" data-move={Math.abs(l.y1 - l.y2) >= ROW * 2 || undefined} data-state={st(l.id)} />)}
    </svg>
    <ol className="cmp-list cmp-list-b" style={{ height: h }}>{rb.map((p, i) => row("b", p, i))}</ol>
  </section>;
}

/** Why they differ: each benchmark once, the first ranking's share growing left from the seam and the second's growing right. Up to fourteen, then the rest together. */
function Butterfly({ rows, names }: { rows: MixRow[]; names: { a: string; b: string } }) {
  const sorted = [...rows].sort((x, y) => Math.max(y.a, y.b) - Math.max(x.a, x.b));
  const cut = sorted.length > 14 ? 12 : 14, shown = sorted.slice(0, cut), rest = sorted.slice(cut);
  const all = rest.length ? [...shown, { id: "rest", name: `${rest.length} more`, a: rest.reduce((s, r) => s + r.a, 0), b: rest.reduce((s, r) => s + r.b, 0) }] : shown;
  const max = Math.max(1, ...all.flatMap((r) => [r.a, r.b]));
  const bar = (v: number, side: "a" | "b", r: MixRow) => <span className={`cmp-bf-cell cmp-bf-${side}`}>{v > 0 && <><i style={{ width: `${(v / max) * 100}%` }} title={`${r.name}: ${Math.round(v)}% of ${names[side]}`} /><em className="num">{Math.round(v)}%</em></>}</span>;
  return <ul className="cmp-bf" aria-label={`Benchmark weights: ${names.a} on the left, ${names.b} on the right`}>{all.map((r) => <li key={r.id}>{bar(r.a, "a", r)}<span className="cmp-bf-name" title={r.name}>{r.name}</span>{bar(r.b, "b", r)}</li>)}</ul>;
}

function Actions({ a, b }: { a: Choice; b: Choice }) {
  const [copied, setCopied] = useState(false);
  const remix = (c: Choice) => `/builder?${prettyQuery(new URLSearchParams([["i", encodeIndex({ ...c.config, name: c.handle && !c.mine ? `From @${c.handle}` : c.config.name })]]))}`;
  const copy = async () => { try { await copyLink(location.href); setCopied(true); setTimeout(() => setCopied(false), 1600); track("compare_link_copied", {}); } catch { /* clipboard blocked */ } };
  return <div className="cmp-actions">
    <button type="button" className="btn" onClick={copy}>{copied ? "Link copied" : "Copy link"}</button>
    {[a, b].filter((c) => !c.mine).map((c) => <Link key={c.title + c.sub} href={remix(c) as "/builder"} className="btn-quiet" onClick={() => track("remix_clicked", { from: "compare", handle: c.handle ?? "" })}>Remix {c.title}</Link>)}
    {[a, b].filter((c) => c.href).map((c) => <Link key={`p${c.title}`} href={c.href as "/"} className="btn-quiet">{c.mine ? "Your page" : `${c.title}'s page`}</Link>)}
  </div>;
}
