"use client";
import { RankColumns, type ColumnRow } from "./RankColumns";
import type { Lab } from "@/data/types";
import type { IndexConfig } from "@/engine";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";
import { memo, useEffect, useRef } from "react";
import { loadECharts } from "./chart/echarts";
import { loadCoreSnapshot, useCoreSnapshot } from "./use-core-snapshot";
import { ChartSkeleton, PlotSketch } from "./chart/ChartSkeleton";
import "./builder.css";

// Only the browser mounts the editor. Keep it in the initial browser bundle so
// opening the controls never has to wait on another network round trip.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- a dynamic import would split the client bundle too
const Builder = typeof window === "undefined" ? null : (require("./Builder") as typeof import("./Builder")).Builder;

// Consume the HTML preload while React hydrates. An idle prefetch of the Builder route from
// another page must not start a dataset download. The mounted hooks share these requests and retry failures.
if (typeof window !== "undefined" && ["/", "/builder"].includes(window.location.pathname)) {
  void loadCoreSnapshot().catch(() => {});
  void loadECharts().catch(() => {});
}

/** The top of the default ranking, drawn from the server's HTML so the page has data before its scripts and dataset arrive. */
export interface RankingPreview {
  name: string;
  si: boolean;
  rows: ColumnRow[];
  labs: Lab[];
  showEffort: boolean;
}

function Preview({
  name,
  si,
  rows,
  labs,
  showEffort,
  failed,
  retry,
}: RankingPreview & { failed: boolean; retry: () => void }) {
  const listRef = useRef<HTMLDivElement>(null);
  return (
    <section className="dp-board min-w-0" data-ranking-preview>
      <div id="rankings">
        <h1>{name}</h1>
      </div>
      <div className="source-line mb-3 min-h-7">{si ? "Singularity Index" : "Artificial Analysis"}</div>
      {failed && (
        <p role="alert" className="mb-3 text-[13px] text-ink-2">
          The charts and settings did not load.{" "}
          <button type="button" className="underline" onClick={retry}>
            Retry
          </button>
        </p>
      )}
      <RankColumns
        initial
        ranked={rows}
        rows={rows}
        labs={labs}
        limit={rows.length}
        expanded={false}
        onToggle={() => {}}
        showEffort={showEffort}
        href={(r) => `/models/${encodeURIComponent(r.model.id)}?r=${si ? "si" : "aa"}`}
        listRef={listRef}
      />
    </section>
  );
}

// Hydration can finish while the same ranking is still waiting for the editor dataset. If that download fails, the ranking stays: it came with the page.
const RankingShell = memo(function RankingShell({
  preview,
  failed,
  retry,
}: {
  preview: RankingPreview;
  failed: boolean;
  retry: () => void;
}) {
  return (
    <div className="builder min-h-screen">
      <SiteHeader current="builder" account={false} />
      <main className="dp-main" aria-busy={!failed}>
        <Preview {...preview} failed={failed} retry={retry} />
        {failed ? (
          <div className="dp-skeleton w-full max-lg:hidden" aria-hidden="true">
            <div className="chart-skeleton-plot">
              <PlotSketch still />
            </div>
          </div>
        ) : (
          <ChartSkeleton />
        )}
      </main>
      <SiteFooter />
      <div role="status" className="sr-only">
        {failed ? "" : "Loading benchmark data…"}
      </div>
    </div>
  );
});

/** Keep the large calculation dataset out of the HTML response. */
export function BuilderLoader({
  initialIndices,
  preview,
}: {
  initialIndices: IndexConfig[];
  preview?: RankingPreview;
}) {
  const { snapshot, error, retry: load } = useCoreSnapshot();
  // The builder opens on a chart: fetch its library alongside the data rather than after it.
  useEffect(() => {
    void loadECharts();
  }, []);
  if (snapshot && Builder) return <Builder snapshot={snapshot} initialIndices={initialIndices} />;
  if (preview) return <RankingShell preview={preview} failed={!!error} retry={load} />;
  return (
    <div className="builder min-h-screen">
      <SiteHeader current="builder" account={false} />
      <main className="dp-main" aria-busy={!error}>
        <section className="grid content-start gap-4">
          <div className="load-bar w-72 max-w-full h-11" />
          <div className="load-bar w-44 h-4" />
          <div className="load-bar w-full h-72" />
        </section>
        <div className="load-bar w-full h-96" />
      </main>
      <div role="status" className="px-4 sm:px-8 text-[12px] text-grey">
        {error ? (
          <>
            {error}{" "}
            <button type="button" className="underline" onClick={load}>
              Retry
            </button>
          </>
        ) : (
          "Loading benchmark data…"
        )}
      </div>
    </div>
  );
}
