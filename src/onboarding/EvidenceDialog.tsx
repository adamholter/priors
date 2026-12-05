"use client";
/** The one dialog behind "Choose models" and "About the evidence". */
import type { RefObject } from "react";
import { IconX } from "@tabler/icons-react";
import type { OnboardingModel } from "@/data/client-snapshot";
import type { OnboardingQuality } from "./Onboarding";
import { Arrow, type Describe } from "./parts";

type Props = {
  dialogRef: RefObject<HTMLDialogElement | null>; kind: "models" | "quality";
  order: string[]; info: Describe;
  /** The models the search box matches, chosen ones first, each group best score first. */
  options: OnboardingModel[]; query: string; setQuery: (q: string) => void; toggle: (id: string) => void;
  /** The tests worth listing: the preferred ones and whatever the mix uses. */
  quality: OnboardingQuality[]; nameOf: Map<string, string>; reasons: Record<string, string>;
};

export function EvidenceDialog({ dialogRef, kind, order, info, options, query, setQuery, toggle, quality, nameOf, reasons }: Props) {
  const close = () => dialogRef.current?.close();
  return <dialog ref={dialogRef} className="evidence-dialog" aria-labelledby="dialog-heading" onClick={(e) => { if (e.target === e.currentTarget) { const r = e.currentTarget.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close(); } }}>
    <div className="dialog-heading"><div><h2 id="dialog-heading">{kind === "models" ? "Who’s in your lineup?" : "Better evidence, fewer benchmarks."}</h2><p>{kind === "models" ? `Choose 3 to 18 models. ${order.length} selected.` : "Your preferences guide the search. Quality helps break close calls."}</p></div><button type="button" aria-label="Close dialog" className="icon-close" onClick={close}><IconX size={18} stroke={1.5} aria-hidden="true" /></button></div>
    {kind === "models" ? <>
      <input className="model-search" type="search" placeholder="Find a model…" aria-label="Find a model" value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="model-options">{options.map((m) => <label key={m.id} data-pick={m.id}><input type="checkbox" checked={order.includes(m.id)} disabled={order.includes(m.id) ? order.length <= 3 : order.length >= 18} onChange={() => toggle(m.id)} /><i style={{ background: info(m.id).color }} /><span>{m.name}</span></label>)}{!options.length && <p>No models found.</p>}</div>
      <button type="button" className="primary-action" onClick={close}>Use this lineup <Arrow /></button>
    </> : <>
      <div className="quality-explainer"><p><strong>Coverage</strong> counts how many models have measured results: a test most models took beats a niche one.</p><p><strong>Recency</strong> rewards recent test releases. An unknown release date gets a neutral score. A fresh scrape is not a fresh benchmark.</p><p><strong>Headroom</strong> measures saturation and score spread. Tests that separate models beat tests everyone passes.</p><p><strong>Objectivity</strong> favors verifiable outcomes over preferences and subjective judging.</p></div>
      <p className="quality-caveat">Quality combines 25% coverage, 25% recency, 30% headroom, and 20% objectivity, plus a bonus for preferred benchmarks, minus a penalty for superseded versions. Objectivity is an assigned judgment score. This heuristic does not measure contamination or scientific validity.</p>
      <div className="quality-table"><div className="quality-table-head"><span>Benchmark</span><span>Recent</span><span>Headroom</span><span>Objective</span><span>Quality</span></div>{quality.map((q) => <div className="quality-entry" key={q.id}><div className="quality-table-row"><span>{q.preferred && <span className="preferred-star">✳ </span>}{nameOf.get(q.id) ?? q.id}</span><span>{q.dateUnknown ? "?" : Math.round(q.recency)}</span><span>{Math.round(q.saturation)}</span><span>{Math.round(q.objectivity)}</span><strong>{Math.round(q.score)}</strong></div><details><summary>{q.releaseDate ? `Released ${q.releaseDate}` : "Release date unverified"} · Why this score</summary><p>{reasons[q.id]} <a href={q.sourceUrl} target="_blank" rel="noreferrer">Source ↗</a></p></details></div>)}</div>
    </>}
  </dialog>;
}
