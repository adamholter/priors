"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef } from "react";
import type { Benchmark, Snapshot } from "@/data/types";
import type { BenchmarkQuality } from "@/onboarding/quality";
import { benchmarkInfo, type BenchmarkInfoData } from "@/lib/benchmark-info";
import { formatBenchValue } from "@/lib/benchmark-format";
import { benchmarkPath } from "@/lib/benchmark-slug";
import { useLabColor } from "./chart/echarts";
import { StandaloneBenchmarkStar } from "./benchmark/BenchmarkStar";

const UNIT: Record<string, string> = {
  percent: "Percent",
  elo: "Elo rating",
  score: "Score",
  usd: "US dollars",
  seconds: "Seconds",
  count: "Count",
};

export function InfoIcon({
  name,
  onClick,
  expanded,
  controls,
}: {
  name: string;
  onClick: () => void;
  expanded?: boolean;
  controls?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={expanded}
      aria-controls={controls}
      aria-label={`About ${name}`}
      title={`About ${name}`}
      className="hit shrink-0 grid place-items-center w-[18px] h-[18px] rounded-full text-grey hover:text-indigo focus-visible:outline-indigo"
    >
      <svg
        width="13"
        height="13"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        aria-hidden="true"
      >
        <circle cx="8" cy="8" r="6.4" />
        <path d="M8 7.2v4" strokeLinecap="round" />
        <circle cx="8" cy="4.9" r=".55" fill="currentColor" stroke="none" />
      </svg>
    </button>
  );
}

/** A benchmark's own leaderboard (best configuration per model, as published), what it measures, and its source. */
/** `snapshot` is null on a page that has not loaded it: `loaded` is then what the server sent (undefined while waiting, null for no such benchmark). */
export function BenchmarkInfo({
  snapshot,
  loaded,
  failed,
  onRetry,
  benchmarkId,
  quality,
  inMix,
  onAdd,
  onClose,
}: {
  snapshot: Snapshot | null;
  loaded?: BenchmarkInfoData | null;
  failed?: boolean;
  onRetry?: () => void;
  benchmarkId: string | null;
  quality?: BenchmarkQuality;
  inMix?: boolean;
  onAdd?: (id: string) => void;
  onClose: () => void;
}) {
  const labColor = useLabColor();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (benchmarkId && !d.open) d.showModal();
    if (!benchmarkId && d.open) d.close();
  }, [benchmarkId]);
  const own = useMemo(
    () => (snapshot && benchmarkId ? benchmarkInfo(snapshot, benchmarkId) : null),
    [snapshot, benchmarkId],
  );
  const b = snapshot ? own : loaded;
  let host = "";
  try {
    host = new URL(b?.url ?? "").hostname.replace(/^www\./, "");
  } catch {
    /* no url */
  }

  return (
    <dialog
      ref={ref}
      className="bench-dialog"
      aria-labelledby="bench-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) ref.current?.close();
      }}
    >
      {!b && benchmarkId && (
        <div role="status" className="p-6 sm:p-7 cap">
          {b === null ? (
            "There is no data for this benchmark."
          ) : failed ? (
            <>
              Could not load this benchmark.{" "}
              <button type="button" className="underline" onClick={onRetry}>
                Retry
              </button>
            </>
          ) : (
            "Loading benchmark data…"
          )}
        </div>
      )}
      {b && (
        <div className="p-6 sm:p-7">
          <div className="flex items-start justify-between gap-6">
            <div className="min-w-0">
              <p className="cap">
                {b.categories}
                {b.lastUpdated ? ` · updated ${b.lastUpdated}` : ""}
              </p>
              <h2 id="bench-title" className="text-[30px] leading-[1.08] mt-1.5">
                {b.name}
              </h2>
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={() => ref.current?.close()}
              className="shrink-0 grid place-items-center w-8 h-8 border hairline rounded-sm text-grey hover:text-ink"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                aria-hidden="true"
              >
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          {b.description && (
            <p className="text-[13.5px] leading-[1.65] text-ink-2 mt-3 max-w-[62ch]">{b.description}</p>
          )}
          <dl className="flex flex-wrap gap-x-6 gap-y-1 mt-4 text-[12px]">
            <div className="flex gap-1.5">
              <dt className="text-grey">Scale</dt>
              <dd>
                {UNIT[b.unit] ?? b.unit}, {b.higherIsBetter ? "higher is better" : "lower is better"}
              </dd>
            </div>
            <div className="flex gap-1.5">
              <dt className="text-grey">Models</dt>
              <dd className="num">{b.total}</dd>
            </div>
            {quality && (
              <div className="flex gap-1.5">
                <dt className="text-grey">Quality</dt>
                <dd>
                  <span className="num">{Math.round(quality.score)}</span> of 100
                </dd>
              </div>
            )}
            {quality?.factors
              .filter((f) => f.id === "testSet" || f.id === "saturation")
              .map((f) => (
                <div key={f.id} className="flex gap-1.5">
                  <dt className="text-grey">{f.name}</dt>
                  <dd>{f.summary}</dd>
                </div>
              ))}
          </dl>
          <div className="mt-5 border-t-2 border-ink pt-3">
            <div className="flex items-baseline justify-between mb-2">
              <h3 className="text-[17px]">Top models</h3>
              <span className="cap">best configuration per model</span>
            </div>
            {b.top.length ? (
              <ol className="grid gap-[5px]">
                {b.top.map((r, i) => (
                  <li
                    key={r.name}
                    className="grid grid-cols-[20px_minmax(0,1.15fr)_minmax(56px,1fr)_60px] items-center gap-2.5 h-[24px] text-[12.5px]"
                  >
                    <span className="cap text-right">{i + 1}</span>
                    <Link href={`/models/${r.id}` as "/"} className="truncate hover:text-indigo">
                      {r.name}
                      {r.effort !== "default" && !b.effortBasis && (
                        <em className="not-italic cap ml-1.5">{r.effort}</em>
                      )}
                    </Link>
                    <span className="h-[9px] bg-hair-2 rounded-[2px] overflow-hidden">
                      <i
                        className="block h-full rounded-[2px]"
                        style={{
                          width: `${r.width}%`,
                          background: r.lab ? labColor(r.lab.id, r.lab.color) : "#A3A39B",
                        }}
                      />
                    </span>
                    <span className="num text-right">{formatBenchValue(b, r.value)}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="cap py-3">No results in this snapshot.</p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 mt-6 pt-4 border-t hairline">
            <span className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <Link href={benchmarkPath(b.id) as "/"} transitionTypes={["nav-forward"]} className="btn-quiet">
                Open in Priors
              </Link>
              <StandaloneBenchmarkStar id={b.id} name={b.name} />
              {b.url && (
                <a href={b.url} target="_blank" rel="noreferrer" className="text-[13px] text-indigo hover:underline">
                  View on {host || "the source"} ↗
                </a>
              )}
            </span>
            {onAdd &&
              (inMix ? (
                <span className="cap">In your mix</span>
              ) : (
                <button
                  type="button"
                  className="btn-quiet"
                  onClick={() => {
                    onAdd(b.id);
                    ref.current?.close();
                  }}
                >
                  Add to your mix
                </button>
              ))}
          </div>
        </div>
      )}
    </dialog>
  );
}
