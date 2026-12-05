"use client";
import Link from "next/link";
import { useCoreSnapshot } from "../use-core-snapshot";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useMyRankings } from "../my-rankings";
import { SiteFooter } from "../SiteFooter";
import { PICKER_PRESETS } from "@/lib/compare-ref";
import { Compare, compareHref } from "./Compare";
import { CompareStart } from "./CompareStart";
import { choiceFromIndex, choiceFromPage, choiceFromPreset, type Choice, type Published } from "./choice";
import { loadPage } from "./load-page";
import type { Sources } from "./SidePicker";
import { SiteHeader } from "@/components/SiteHeader";

/** `/compare`: loads the benchmark data and the visitor's own rankings, then hands them to the view. */
export function CompareApp({ initialA, initialB, wantMine, top: top0, same: same0, published }: { initialA?: Choice; initialB?: Choice; wantMine: boolean; top: number; same: boolean; published: Published[] }) {
  const { snapshot, error, retry } = useCoreSnapshot();
  const { probe, handle, page, builder, builderReady } = useMyRankings();
  const [pickA, setA] = useState(initialA), [pickB, setB] = useState(initialB);
  const [top, setTop] = useState(top0), [same, setSame] = useState(same0);
  // The left side nobody chose is the visitor's own ranking: their page, else the first index in their builder, else (once there is a right side, with a note) the standard one.
  const mineReady = wantMine && handle !== undefined && builderReady && (!handle || page !== undefined);
  const mine = useMemo(() => (page ? choiceFromPage(page, undefined, true) : builder[0] ? choiceFromIndex(builder[0], { title: "You", short: "you", mine: true }) : undefined), [page, builder]);
  const b = pickB, noRanking = mineReady && !mine && !pickA && !!b;
  const a = pickA ?? (mineReady ? mine ?? (b && snapshot ? choiceFromPreset(snapshot, "aa") : undefined) : undefined);
  // Until there are two, the page is the chooser.
  const choosing = !a || !b, ready = !!snapshot && (!wantMine || !!pickA || mineReady);
  const sources = useMemo<Sources>(() => ({
    page: page ?? undefined, builder, published, loadPage,
    presets: snapshot ? PICKER_PRESETS.map((id) => choiceFromPreset(snapshot, id)).filter((c): c is Choice => !!c) : [],
  }), [page, builder, published, snapshot]);
  useEffect(() => {
    if (wantMine && !pickA && !mineReady) return;
    history.replaceState(null, "", compareHref(a, b, { top, same }));
  }, [a, b, top, same, wantMine, pickA, mineReady]);
  const swap = useCallback(() => { setA(b); setB(a); }, [a, b]);
  const labs = useMemo(() => new Map((snapshot?.labs ?? []).map((l) => [l.id, l.color])), [snapshot]);
  const loading = <div role="status" aria-busy={!error} className="grid gap-4 w-full"><div className="load-bar h-16 w-full" /><div className="load-bar h-64 w-full" />
    <p className="text-[12px] text-grey">{error ? <>{error} <button type="button" className="underline" onClick={retry}>Retry</button></> : "Loading benchmark data…"}</p></div>;
  return <main className="min-h-dvh">
    {probe}
    <SiteHeader />
    {choosing ? <div className="stg-wrap is-wide cmp-choose">
      <header className="stg-head"><h1>Compare</h1><p>Pick two rankings to put side by side.</p></header>
      {ready ? <CompareStart snapshot={snapshot!} first={a ?? b} mine={mine} sources={sources} labs={labs} onPick={(x, y) => { setA(x); setB(y); }} /> : loading}
    </div> : <div className="max-w-[1100px] mx-auto px-4 sm:px-8 py-10">
      <h1 className="text-[36px] leading-tight mb-6">Compare</h1>
      {snapshot && noRanking && <p className="cmp-fallback">You have no ranking yet, so the left side is Artificial Analysis. <Link href="/rank">Rank models · 1 min</Link> to compare yours.</p>}
      {snapshot ? <Compare snapshot={snapshot} a={a} b={b} onA={setA} onB={setB} sources={sources} top={top} onTop={setTop} same={same} onSame={setSame} onSwap={swap} labs={labs} /> : loading}
    </div>}
    <SiteFooter />
  </main>;
}
