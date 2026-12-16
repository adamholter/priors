"use client";
import Link from "next/link";
import type { IndexConfig } from "@/engine";
import { SettingsButton } from "./SiteSettings";
import { SiteFooter } from "./SiteFooter";
import { PhoneTabs, SiteNav } from "./SiteNav";
import { RankButton } from "./RankButton";
import { Wordmark } from "./Wordmark";
import { Builder } from "./Builder";
import { useEffect } from "react";
import { loadECharts } from "./chart/echarts";
import { useCoreSnapshot } from "./use-core-snapshot";
import { ChartSkeleton } from "./chart/ChartSkeleton";
import "./builder.css";

/** The top of the default ranking, drawn from the server's HTML so the page has data before its scripts and dataset arrive. */
export interface RankingPreview { name: string; si: boolean; rows: { id: string; rank: number; name: string; score: number; color: string }[] }

/** The columns as the server can draw them: bars to one scale, names under them, until the page's own ranking takes over. */
function Preview({ name, si, rows }: RankingPreview) {
  const max = Math.max(...rows.map((r) => r.score), 1);
  return <section className="dp-board min-w-0" data-ranking-preview>
    <div id="rankings"><h1>{name}</h1></div>
    <div className="source-line mb-3 min-h-7">{si ? "Singularity Index" : "Artificial Analysis"}</div>
    <ol className="dp-preview" style={{ gridTemplateColumns: `repeat(${rows.length}, minmax(0, 1fr))` }}>{rows.map((r) => <li key={r.id}>
      <span className="dp-preview-plot"><span className="num">{r.score.toFixed(1)}</span><i style={{ height: `${(r.score / max * 100).toFixed(2)}%`, background: r.color }} /></span>
      <span className="cap">{r.rank}</span><Link prefetch={false} href={`/models/${encodeURIComponent(r.id)}?r=${si ? "si" : "aa"}` as "/"} className="dp-preview-name no-underline text-inherit hover:underline">{r.name}</Link>
    </li>)}</ol>
  </section>;
}

/** Keep the large calculation dataset out of the HTML response. */
export function BuilderLoader({ initialIndices, preview }: { initialIndices: IndexConfig[]; preview?: RankingPreview }) {
  const { snapshot, error, retry: load } = useCoreSnapshot();
  // The builder opens on a chart: fetch its library alongside the data rather than after it.
  useEffect(() => { void loadECharts(); }, []);
  if (snapshot) return <Builder snapshot={snapshot} initialIndices={initialIndices} />;
  if (preview && !error) return <div className="builder min-h-screen">
    <header className="top-bar builder-header flex items-center gap-5 px-4 sm:px-8 h-14 border-b hairline"><Wordmark /><span className="max-sm:hidden"><SiteNav current="builder" /></span><span className="ml-auto flex items-center gap-1 sm:gap-2"><RankButton /><SettingsButton /></span></header>
    <PhoneTabs current="builder" />
    <main className="dp-main" aria-busy="true"><Preview {...preview} /><ChartSkeleton /></main>
    <SiteFooter />
    <div role="status" className="sr-only">Loading benchmark data…</div>
  </div>;
  return <div className="builder min-h-screen">
    <header className="top-bar builder-header flex items-center px-4 sm:px-8 h-14 border-b hairline"><Wordmark /><span className="ml-auto flex items-center gap-1 sm:gap-2"><RankButton /><SettingsButton /></span></header>
    <PhoneTabs current="builder" />
    <main className="dp-main" aria-busy={!error}>
      <section className="grid content-start gap-4"><div className="load-bar w-72 max-w-full h-11" /><div className="load-bar w-44 h-4" /><div className="load-bar w-full h-72" /></section>
      <div className="load-bar w-full h-96" />
    </main>
    <div role="status" className="px-4 sm:px-8 text-[12px] text-grey">{error ? <>{error} <button type="button" className="underline" onClick={load}>Retry</button></> : "Loading benchmark data…"}</div>
  </div>;
}
