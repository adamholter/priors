"use client";
import Link from "next/link";
import { useCoreSnapshot } from "../use-core-snapshot";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useMyRankings } from "../my-rankings";
import { SiteFooter } from "../SiteFooter";
import { leaving } from "../nav-progress";
import { onCurrentAA } from "@/data/aa-index";
import type { IndexConfig } from "@/engine";
import { PICKER_PRESETS } from "@/lib/compare-ref";
import { Compare, compareHref } from "./Compare";
import { CompareStart } from "./CompareStart";
import { choiceFromIndex, choiceFromPage, choiceFromPreset, type Choice, type Published } from "./choice";
import { loadPage } from "./load-page";
import type { Sources } from "./SidePicker";
import { SiteHeader } from "@/components/SiteHeader";

/** Two presets that rank alike ("general" ranks as "aa"), so a starter side never mirrors the other. */
const twin = (x: Choice, y: Choice) => {
  const ids = [x, y].map((c) => (c.ref.kind === "preset" ? (c.ref.id === "general" ? "aa" : c.ref.id) : undefined));
  return !!ids[0] && ids[0] === ids[1];
};

/** `/compare`: loads the benchmark data and the visitor's own rankings, then hands them to the view. */
export function CompareApp({ initialA, initialB, wantMine, top: top0, same: same0, published }: { initialA?: Choice; initialB?: Choice; wantMine: boolean; top: number; same: boolean; published: Published[] }) {
  const { snapshot, error, retry } = useCoreSnapshot();
  const { probe, handle, page, builder, builderReady } = useMyRankings();
  const [pickA, setA] = useState(initialA), [pickB, setB] = useState(initialB);
  const [top, setTop] = useState(top0), [same, setSame] = useState(same0);
  // Set once the visitor changes a starter side, so the note about having no ranking stays.
  const [kept, setKept] = useState(false);
  const presets = useMemo(() => (snapshot ? PICKER_PRESETS.map((id) => choiceFromPreset(snapshot, id)).filter((c): c is Choice => !!c) : []), [snapshot]);
  // The left side nobody chose is the visitor's own ranking: their page, else the first index in their builder.
  // Without one (93% of those visitors left from an empty chooser), the page opens on two starter mixes instead.
  const mineReady = wantMine && handle !== undefined && builderReady && (!handle || page !== undefined);
  const mine = useMemo(() => {
    const today = (i: IndexConfig) => snapshot ? onCurrentAA(snapshot, i) : i;
    return page ? choiceFromPage({ ...page, indices: page.indices.map(today) }, undefined, true) : builder[0] ? choiceFromIndex(today(builder[0]), { title: "You", short: "you", mine: true }) : undefined;
  }, [page, builder, snapshot]);
  const starter = mineReady && !mine && !pickA;
  const b = pickB ?? (starter ? presets[1] : undefined);
  const a = pickA ?? (mineReady ? mine ?? (starter && b ? presets.find((p) => !twin(p, b)) : undefined) : undefined);
  const noRanking = mineReady && !mine && !!a && !!b && (starter || kept);
  // Until there are two, the page is the chooser.
  const choosing = !a || !b, ready = !!snapshot && (!wantMine || !!pickA || mineReady);
  const sources = useMemo<Sources>(() => ({ page: page ?? undefined, builder, published, loadPage, presets }), [page, builder, published, presets]);
  useEffect(() => {
    if (!ready || leaving()) return;
    history.replaceState(null, "", compareHref(a, b, { top, same }));
  }, [a, b, top, same, ready]);
  // Changing one side keeps the other as shown, starter or not.
  const onA = useCallback((c: Choice) => { setA(c); if (!pickB) setB(b); if (starter) setKept(true); }, [pickB, b, starter]);
  const onB = useCallback((c: Choice) => { setB(c); if (!pickA) setA(a); if (starter) setKept(true); }, [pickA, a, starter]);
  const swap = useCallback(() => { setA(b); setB(a); if (starter) setKept(true); }, [a, b, starter]);
  const labs = useMemo(() => new Map((snapshot?.labs ?? []).map((l) => [l.id, l.color])), [snapshot]);
  const loading = <div role="status" aria-busy={!error} className="grid gap-4 w-full"><div className="load-bar h-16 w-full" /><div className="load-bar h-64 w-full" />
    <p className="text-[12px] text-grey">{error ? <>{error} <button type="button" className="underline" onClick={retry}>Retry</button></> : "Loading benchmark data…"}</p></div>;
  const why = !starter ? "You have no ranking yet." : pickB ? `You have no ranking yet, so the left side is ${a?.title}.` : "You have no ranking yet, so these are two starter mixes.";
  return <main className="min-h-dvh">
    {probe}
    <SiteHeader />
    {choosing ? <div className="stg-wrap is-wide cmp-choose">
      <header className="stg-head"><h1>Compare</h1><p>{a ?? b ? "Pick a second ranking to put beside it." : "Pick two rankings to put side by side."}</p></header>
      {ready ? <CompareStart snapshot={snapshot!} first={a ?? b} mine={mine} sources={sources} labs={labs} onPick={(x, y) => { setA(x); setB(y); }} /> : loading}
    </div> : <>
      <h1 className="sr-only">{a && b ? `Compare ${a.title} and ${b.title}` : "Compare"}</h1>
      {snapshot ? <Compare snapshot={snapshot} a={a} b={b} onA={onA} onB={onB} sources={sources} top={top} onTop={setTop} same={same} onSame={setSame} onSwap={swap} labs={labs}
        note={noRanking ? <p className="cmp-fallback" role="note">{why} <Link href="/rank">Rank models · 1 min</Link> to put yours here, or switch either side above.</p> : undefined} />
        : <div className="max-w-[1100px] mx-auto px-4 sm:px-8 py-10">{loading}</div>}
    </>}
    <SiteFooter />
  </main>;
}
