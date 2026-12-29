"use client";
import Link from "next/link";
import { useCoreSnapshot } from "../use-core-snapshot";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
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
import { sideView, starterFor, type FirstBoard } from "./side-view";
import { SiteHeader } from "@/components/SiteHeader";

/** Runs while the page has its board but React has not started: keeps each click on a control, in order, and `useEarlyClicks` makes them again. */
const EARLY = `(()=>{const q=[],f=e=>{const t=e.target.closest(".cmp button,.cmp label");if(t){e.preventDefault();e.stopPropagation();q.push(t)}};addEventListener("click",f,true);window.__cmpEarly=()=>{removeEventListener("click",f,true);delete window.__cmpEarly;return q}})()`;
function useEarlyClicks() {
  const clicks = useRef<HTMLElement[]>([]);
  useLayoutEffect(() => {
    const take = (window as { __cmpEarly?: () => HTMLElement[] }).__cmpEarly;
    if (take) clicks.current = take();
  }, []);
  // One per task, so each sees what the one before it changed.
  useEffect(() => {
    const next = () => {
      const el = clicks.current.shift();
      if (el) {
        el.click();
        setTimeout(next);
      }
    };
    next();
  }, []);
}
const noChange = () => () => {};

/** `/compare`: draws the board the server ranked, then loads the benchmark data and the visitor's own rankings for everything else. */
export function CompareApp({
  initialA,
  initialB,
  wantMine,
  top: top0,
  same: same0,
  published,
  first,
}: {
  initialA?: Choice;
  initialB?: Choice;
  wantMine: boolean;
  top: number;
  same: boolean;
  published: Published[];
  first?: FirstBoard;
}) {
  useEarlyClicks();
  const fromServer = useSyncExternalStore(
    noChange,
    () => false,
    () => true,
  );
  const { snapshot, error, retry } = useCoreSnapshot();
  const { probe, handle, page, builder, builderReady } = useMyRankings();
  const [pickA, setA] = useState(initialA),
    [pickB, setB] = useState(initialB);
  const [top, setTop] = useState(top0),
    [same, setSame] = useState(same0);
  // Set once the visitor changes a starter side, so the note about having no ranking stays.
  const [kept, setKept] = useState(false);
  const presets = useMemo(
    () =>
      snapshot
        ? PICKER_PRESETS.map((id) => choiceFromPreset(snapshot, id)).filter((c): c is Choice => !!c)
        : (first?.presets ?? []),
    [snapshot, first],
  );
  const starters = first?.presets ?? presets;
  // The left side nobody chose is the visitor's own ranking: their page, else the first index in their builder.
  // Without one (93% of those visitors left from an empty chooser), the page opens on two starter mixes instead.
  const mineReady = wantMine && handle !== undefined && builderReady && (!handle || page !== undefined);
  const mine = useMemo(() => {
    const today = (i: IndexConfig) => (snapshot ? onCurrentAA(snapshot, i) : i);
    return page
      ? choiceFromPage({ ...page, indices: page.indices.map(today) }, undefined, true)
      : builder[0]
        ? choiceFromIndex(today(builder[0]), { title: "You", short: "you", mine: true })
        : undefined;
  }, [page, builder, snapshot]);
  const starter = mineReady && !mine && !pickA;
  const b = pickB ?? (starter ? starters[1] : undefined);
  const a = pickA ?? (mineReady ? (mine ?? (starter && b ? starterFor(starters, b) : undefined)) : undefined);
  // The server's ranks stand while both sides are the ones it ranked, in either order, so nothing moves when the dataset lands.
  // Any other pair waits for the dataset and is ranked on it, both sides from the same day.
  const firstB = initialB ?? starters[1],
    firstA = initialA ?? (firstB && starterFor(starters, firstB));
  const ranked = (c?: Choice) =>
    !c || !first ? undefined : c === firstA ? first.a : c === firstB ? first.b : undefined;
  const given = !!ranked(a) && !!ranked(b),
    rankedA = given ? ranked(a) : undefined,
    rankedB = given ? ranked(b) : undefined;
  const views = useMemo(() => {
    if (rankedA && rankedB) return { a: rankedA, b: rankedB };
    return snapshot && a && b ? { a: sideView(snapshot, a), b: sideView(snapshot, b) } : undefined;
  }, [snapshot, a, b, rankedA, rankedB]);
  const known = useMemo(
    () => new Set(given ? first!.known : snapshot?.benchmarks.map((x) => x.id)),
    [given, first, snapshot],
  );
  const noRanking = mineReady && !mine && !!a && !!b && (starter || kept);
  // Until there are two, the page is the chooser.
  const choosing = !a || !b,
    ready = (!!snapshot || given) && (!wantMine || !!pickA || mineReady);
  const sources = useMemo<Sources>(
    () => ({ page: page ?? undefined, builder, published, loadPage, presets }),
    [page, builder, published, presets],
  );
  useEffect(() => {
    if (!ready || leaving()) return;
    history.replaceState(null, "", compareHref(a, b, { top, same }));
  }, [a, b, top, same, ready]);
  // Changing one side keeps the other as shown, starter or not.
  const onA = useCallback(
    (c: Choice) => {
      setA(c);
      if (!pickB) setB(b);
      if (starter) setKept(true);
    },
    [pickB, b, starter],
  );
  const onB = useCallback(
    (c: Choice) => {
      setB(c);
      if (!pickA) setA(a);
      if (starter) setKept(true);
    },
    [pickA, a, starter],
  );
  const swap = useCallback(() => {
    setA(b);
    setB(a);
    if (starter) setKept(true);
  }, [a, b, starter]);
  const labs = useMemo(() => new Map((snapshot?.labs ?? []).map((l) => [l.id, l.color])), [snapshot]);
  const loading = (
    <div role="status" aria-busy={!error} className="grid gap-4 w-full">
      <div className="load-bar h-16 w-full" />
      <div className="load-bar h-64 w-full" />
      <p className="text-[12px] text-grey">
        {error ? (
          <>
            {error}{" "}
            <button type="button" className="underline" onClick={retry}>
              Retry
            </button>
          </>
        ) : (
          "Loading benchmark data…"
        )}
      </p>
    </div>
  );
  const why = !starter
    ? "You have no ranking yet."
    : pickB
      ? `You have no ranking yet, so the left side is ${a?.title}.`
      : "You have no ranking yet, so these are two starter mixes.";
  return (
    <main className="min-h-dvh">
      {fromServer && given && <script dangerouslySetInnerHTML={{ __html: EARLY }} />}
      {probe}
      <SiteHeader />
      {choosing ? (
        <div className="stg-wrap is-wide cmp-choose">
          <header className="stg-head">
            <h1>Compare</h1>
            <p>{(a ?? b) ? "Pick a second ranking to put beside it." : "Pick two rankings to put side by side."}</p>
          </header>
          {ready ? (
            <CompareStart
              snapshot={snapshot!}
              first={a ?? b}
              mine={mine}
              sources={sources}
              labs={labs}
              onPick={(x, y) => {
                setA(x);
                setB(y);
              }}
            />
          ) : (
            loading
          )}
        </div>
      ) : (
        <>
          <h1 className="sr-only">{a && b ? `Compare ${a.title} and ${b.title}` : "Compare"}</h1>
          {snapshot || given || pickA !== initialA || pickB !== initialB ? (
            <Compare
              views={views}
              waiting={loading}
              known={known}
              a={a}
              b={b}
              onA={onA}
              onB={onB}
              sources={sources}
              top={top}
              onTop={setTop}
              same={same}
              onSame={setSame}
              onSwap={swap}
              labs={given ? first!.labs : (snapshot?.labs ?? [])}
              note={
                noRanking ? (
                  <p className="cmp-fallback" role="note">
                    {why} <Link href="/rank">Rank models · 1 min</Link> to put yours here, or switch either side above.
                  </p>
                ) : undefined
              }
            />
          ) : (
            <div className="max-w-[1100px] mx-auto px-4 sm:px-8 py-10">{loading}</div>
          )}
        </>
      )}
      <SiteFooter />
    </main>
  );
}
