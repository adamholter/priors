"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LabLogo } from "@/components/LabLogo";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import type { Snapshot } from "@/data/types";
import type { BenchmarkLink } from "@/lib/benchmark-seo";
import type { ModelAvailability } from "@/lib/model-availability";
import { buildEfforts } from "@/lib/model-efforts";
import type { RankingOption } from "@/lib/model-ranking-param";
import type { RankSummary } from "@/lib/model-rank-text";
import type { OwnRanking } from "@/lib/model-ranks";
import type { ModelTab } from "@/lib/model-tabs";
import type { ModelView } from "@/lib/model-view";
import { BenchmarkInfo } from "../BenchmarkInfo";
import { markColor, useChartPalette } from "../chart/echarts";
import { FIRST_FILTER, ModelBenchmarks, type BenchFilter } from "./ModelBenchmarks";
import { ModelCostSpeed } from "./ModelCostSpeed";
import { BestEffortContext, ModelEfforts } from "./ModelEfforts";
import { ModelHeader } from "./ModelHeader";
import { ModelOverview } from "./ModelOverview";
import { ModelRun } from "./ModelRun";
import { ModelPanel, ModelTabBar } from "./ModelTabs";
import type { useBenchmarkInfo } from "./use-benchmark-info";
import "./model-page.css";

interface Props {
  view: ModelView;
  summary?: string;
  availability?: ModelAvailability;
  /** The tab the link names (`?tab=`). */
  initialTab: ModelTab;
  /** Where a server-drawn page gets the rest of its benchmarks. */
  othersUrl: string;
  /** Set for search engines only. */ links?: BenchmarkLink[];
  options: RankingOption[];
  current: string;
  onPick: (param: string) => void;
  /** Where the model stands in each ranking the picker lists, and the ranking made from its own benchmarks when no standard ranking places it. */
  ranks: Record<string, RankSummary | undefined>;
  own?: OwnRanking;
  /** The ranking picker opened or closed. */
  onMenu: (open: boolean) => void;
  /** The chosen ranking is still downloading, or could not. */
  pending: boolean;
  error: string;
  retry: () => void;
  /** The dataset behind a benchmark's popup, or `null` on a page without one: `about` then has what the server sent for it. */
  infoSnapshot: Snapshot | null;
  about: ReturnType<typeof useBenchmarkInfo>;
  info: string | null;
  onInfo: (id: string | null) => void;
  probe: ReactNode;
}

/** A model's header over four tabs: overview, benchmarks, effort and cost, and where to run it. */
export function ModelPage({
  view,
  summary,
  links,
  availability,
  initialTab,
  othersUrl,
  options,
  current,
  onPick,
  ranks,
  own,
  onMenu,
  pending,
  error,
  retry,
  infoSnapshot,
  about,
  info,
  onInfo,
  probe,
}: Props) {
  const { model, lab, mine, field, cost } = view;
  const pal = useChartPalette();
  const labC = markColor(lab?.color ?? "#2F4FB0", pal, lab?.id);
  const color = useMemo(() => ({ lab: labC, name: (id: string) => field.names[id] ?? id }), [labC, field.names]);
  const efforts = useMemo(() => buildEfforts(view), [view]);
  const bestEffort = efforts.list.find((r) => r.best)?.effort ?? null;
  const [tab, setTab] = useState<ModelTab>(initialTab);
  // The benchmarks tab fetches the long list the first time it is opened.
  const [listed, setListed] = useState(initialTab === "benchmarks");
  // A model a ranking leaves out is mostly an older one, with little among the current boards: its list starts with all of them.
  const unranked = mine.length === 0;
  const first = useMemo<BenchFilter>(() => (unranked ? { ...FIRST_FILTER, scope: "all" } : FIRST_FILTER), [unranked]);
  const [filter, setFilter] = useState(first),
    [wasUnranked, setWasUnranked] = useState(unranked);
  if (unranked !== wasUnranked) {
    setWasUnranked(unranked);
    setFilter(first);
  }
  const spot = useRef<HTMLDivElement>(null);
  const show = useCallback((t: ModelTab) => {
    setTab(t);
    if (t === "benchmarks") setListed(true);
    const url = new URL(window.location.href);
    if (t === "overview") url.searchParams.delete("tab");
    else url.searchParams.set("tab", t);
    url.hash = "";
    window.history.replaceState(window.history.state, "", url);
    // With the bar pinned, a new tab starts at its top rather than wherever the last one was scrolled to.
    const top = spot.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) window.scrollTo({ top: top + window.scrollY, behavior: "instant" });
  }, []);
  const list = useCallback(
    (patch: Partial<BenchFilter>) => {
      setFilter({ ...first, ...patch });
      show("benchmarks");
    },
    [first, show],
  );
  /** The address of a tab, in the ranking on screen. */
  const hrefOf = (t: ModelTab) =>
    `/models/${encodeURIComponent(model.id)}?${new URLSearchParams({ r: current, ...(t === "overview" ? {} : { tab: t }) })}`;
  // Links from before the tabs (`#availability`) still land on the plans and providers.
  useEffect(() => {
    if (window.location.hash !== "#availability") return;
    const id = requestAnimationFrame(() => show("run"));
    return () => cancelAnimationFrame(id);
  }, [show]);
  const top = mine[0];
  const compare = `/models/${encodeURIComponent(model.id)}/compare`;

  return (
    <main className="min-h-screen">
      {probe}
      <SiteHeader current="models" />
      <BestEffortContext.Provider value={bestEffort}>
        <div className="mp-wrap pt-10 pb-3">
          <ModelHeader
            view={view}
            summary={summary}
            availability={availability}
            options={options}
            current={current}
            onPick={onPick}
            ranks={ranks}
            own={own}
            pending={pending}
            error={error}
            retry={retry}
            onMenu={onMenu}
            onShowAll={() => list({ scope: "all", charts: !mine.length })}
          />
        </div>
        <ModelTabBar
          tab={tab}
          onTab={show}
          hrefOf={hrefOf}
          spot={spot}
          lead={
            <>
              {lab && <LabLogo lab={lab.id} name={lab.name} color={lab.color} size={18} />}
              <span className="truncate">{model.name}</span>
              {top && <b className="num">{top.score.toFixed(1)}</b>}
            </>
          }
          trailing={
            <Link href={compare as "/"} prefetch={false} className="btn-quiet inline-flex items-center">
              Compare
            </Link>
          }
        />
        <div className="mp-wrap mp-panels">
          <ModelPanel id="overview" tab={tab}>
            <ModelOverview
              view={view}
              availability={availability}
              color={labC}
              onCategory={(cat) => list({ cat })}
              onAll={() => list({ scope: "all" })}
              onRun={() => show("run")}
            />
          </ModelPanel>
          <ModelPanel id="benchmarks" tab={tab}>
            <ModelBenchmarks
              view={view}
              links={links}
              othersUrl={othersUrl}
              open={listed}
              filter={filter}
              setFilter={setFilter}
              color={color}
              onInfo={onInfo}
            />
          </ModelPanel>
          <ModelPanel id="effort" tab={tab}>
            <ModelEfforts data={efforts} color={labC} pending={pending} />
            {mine.length > 0 ? (
              <ModelCostSpeed data={cost} modelId={model.id} name={model.name} color={labC} />
            ) : (
              <p className="cap">This ranking does not place the model, so there is no cost chart.</p>
            )}
          </ModelPanel>
          <ModelPanel id="run" tab={tab}>
            <ModelRun data={availability} token={cost.token} color={labC} />
          </ModelPanel>
        </div>
      </BestEffortContext.Provider>
      <BenchmarkInfo
        snapshot={infoSnapshot}
        loaded={about.info}
        failed={about.failed}
        onRetry={about.retry}
        benchmarkId={info}
        onClose={() => onInfo(null)}
      />
      <SiteFooter />
    </main>
  );
}
