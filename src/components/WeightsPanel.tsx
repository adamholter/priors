"use client";
import { categoryName, categoryOrder } from "@/data/categories";
import { startTransition, useCallback, useDeferredValue, useId, useMemo, useOptimistic, useRef, useState } from "react";
import type { Benchmark, Snapshot } from "@/data/types";
import type { IndexConfig, IndexResult } from "@/engine";
import Link from "next/link";

import { useLightDismiss } from "@/lib/useLightDismiss";
import { fromSlider, SLIDER_MAX, SLIDER_TOP, sliderUnit, toSlider } from "@/lib/mix-slider";
import { searchBenchmarks } from "@/lib/benchmark-search";
import { BenchmarkInfo, InfoIcon } from "./BenchmarkInfo";
import { useLabColor } from "./chart/echarts";
import { groupBySource, groupByTopic, tierBenchmarks } from "@/lib/benchmark-groups";
import { benchmarkFamilies } from "@/lib/benchmark-family";
import { FamilyGear } from "./FamilyGear";
import { pickerQuality, type BenchmarkQuality } from "@/onboarding/quality";
import { benchmarkStats, leaderReleases } from "@/lib/benchmark-leaders";

export function WeightsPanel({
  snapshot,
  config: saved,
  onChange: save,
  onAdjustStart,
}: {
  onAdjustStart: (input: number | string) => void;
  snapshot: Snapshot;
  config: IndexConfig;
  result: IndexResult;
  onChange: (c: IndexConfig) => void;
}) {
  // A tick or a slider shows at once; the ranking and charts it changes redraw behind it, so the panel never waits for them.
  const [config, preview] = useOptimistic(saved);
  const onChange = (c: IndexConfig) =>
    startTransition(() => {
      preview(c);
      save(c);
    });
  const [open, setOpen] = useState(false);
  const picker = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [info, setInfo] = useState<string | null>(null);
  // The info dialog sits outside the picker, so clicking or focusing inside it must not read as leaving the list.
  const dismiss = useCallback(
    (reason: "outside" | "escape") => {
      if (info) return;
      setOpen(false);
      if (reason === "escape") search.current?.focus();
    },
    [info],
  );
  useLightDismiss(picker, dismiss);
  const resultsId = useId();
  const benches = useMemo(() => new Map(snapshot.benchmarks.map((b) => [b.id, b])), [snapshot]);
  const active = Object.entries(config.weights)
    .filter(([, w]) => w > 0)
    .map(([id]) => benches.get(id))
    .filter((b): b is Benchmark => !!b);
  const total = active.reduce((a, b) => a + config.weights[b.id], 0) || 1;
  const shareOf = (id: string) => (config.weights[id] / total) * 100;
  const isRequired = (id: string) => config.required.includes(id);
  // A slider is its own benchmark's weight (`mix-slider.ts`), so moving one leaves the other thumbs where they are and only the
  // percentages change. The scale is set when the mix opens and then kept: it is set again for another index or an emptied mix, and
  // grows only when a weight from elsewhere (undo, the assistant, a link) no longer fits on the track.
  const [scale, setScale] = useState(() => ({ id: config.id, unit: sliderUnit(config.weights) }));
  const fresh = scale.id !== config.id || !active.length;
  const unit = fresh
    ? sliderUnit(config.weights)
    : Math.max(scale.unit, ...active.map((b) => config.weights[b.id] / SLIDER_TOP));
  if (scale.id !== config.id || scale.unit !== unit) setScale({ id: config.id, unit });
  /** A benchmark joins the mix at the middle of its slider. */
  const added = Number(unit.toPrecision(4));
  const set = (patch: Partial<IndexConfig>) => onChange({ ...config, ...patch });
  const setW = (id: string, w: number) => set({ weights: { ...config.weights, [id]: w } });
  const [recent, setRecent] = useState<string | null>(null);
  const searchable = useMemo(
    () =>
      snapshot.benchmarks
        .filter((b) => !b.proxy && b.category !== "speed")
        .sort((a, b) => categoryOrder(a.category) - categoryOrder(b.category) || a.name.localeCompare(b.name)),
    [snapshot],
  );
  // A benchmark's other cuts (categories, prompts, subsets) hide behind its gear; searching still finds them.
  const listable = useMemo(() => searchable.filter((b) => !b.variantOf), [searchable]);
  const families = useMemo(() => benchmarkFamilies(snapshot.benchmarks), [snapshot]);
  // Who is on top of each benchmark right now, shown as a lab-colored dot.
  const { leaders, counts } = useMemo(() => benchmarkStats(snapshot), [snapshot]);
  // Slider edits keep the same set of ids. Score the rest once, when the visitor browses benchmarks.
  const [browsed, setBrowsed] = useState(false);
  const quality = pickerQuality(snapshot, browsed ? undefined : [...active.map((b) => b.id), ...(info ? [info] : [])]);
  const labs = useMemo(() => new Map(snapshot.labs.map((l) => [l.id, l.color])), [snapshot]);
  const tiers = useMemo(
    () =>
      !browsed
        ? { main: [], popular: [], old: [] }
        : tierBenchmarks(listable, pickerQuality(snapshot), leaderReleases(snapshot), snapshot.date),
    [browsed, listable, snapshot],
  );
  const [by, setBy] = useState<"topic" | "source">("topic");
  // Rows hold still while the list is open: what was in the mix when it opened stays pinned on top,
  // and anything added while browsing is checked in place instead of jumping away.
  const [pinnedIds, setPinnedIds] = useState<Set<string>>(new Set());
  const openList = () => {
    setBrowsed(true);
    if (!open) setPinnedIds(new Set(active.map((b) => b.id)));
    setOpen(true);
  };
  // Typing stays ahead of the list, which is a few hundred rows.
  // Commit a screen of choices with the input. Filling in the rest is interruptible by typing.
  const fullList = useDeferredValue(open);
  const listed = useDeferredValue(query);
  const terms = listed.trim().split(/\s+/).filter(Boolean);
  const inactive = (terms.length ? searchable : listable).filter((b) => !pinnedIds.has(b.id));
  // Names rank first, then other fields, then descriptions (src/lib/benchmark-search.ts). A search shows one list, best match first; browsing groups by category.
  const matches = !open ? [] : searchBenchmarks(inactive, listed, categoryName);
  const pinned = !open
    ? []
    : searchBenchmarks(
        searchable.filter((b) => pinnedIds.has(b.id)),
        listed,
        categoryName,
      );
  /** The best match for what is typed now, not for the list still on screen. */
  const addBest = () => {
    const best =
      query.trim() &&
      searchBenchmarks(
        searchable.filter((b) => !pinnedIds.has(b.id)),
        query,
        categoryName,
      )[0];
    if (best) addBenchmark(best.id);
  };
  const unpinned = (l: Benchmark[]) => l.filter((b) => !pinnedIds.has(b.id));
  const mainList = unpinned(tiers.main),
    popularList = unpinned(tiers.popular),
    oldList = unpinned(tiers.old);
  const groups =
    !open || terms.length
      ? []
      : by === "source"
        ? groupBySource(mainList)
        : groupByTopic([...popularList, ...mainList]);
  const sections = open && !fullList ? firstGroups(groups, Math.ceil(window.innerHeight / 28)) : groups;
  const row = (b: Benchmark) => (
    <BenchRow
      key={b.id}
      b={b}
      on={config.weights[b.id] > 0}
      models={counts.get(b.id) ?? 0}
      fresh={recent === b.id}
      quality={quality.get(b.id)}
      leader={leaders.get(b.id)}
      labColor={labs.get(leaders.get(b.id)?.labId ?? "")}
      gear={gear(b, "add")}
      onToggle={() => toggle(b.id)}
      onInfo={() => setInfo(b.id)}
    />
  );
  // Adding keeps the list open and the query intact: people often add several while browsing.
  const toggle = (id: string) => {
    const on = config.weights[id] > 0;
    setW(id, on ? 0 : added);
    setRecent(on ? null : id);
  };
  const addBenchmark = (id: string) => {
    setW(id, added);
    setRecent(id);
  };
  /** Rank on another cut of the same benchmark: it takes the weight (and the required or optional mark) of the one it replaces. */
  const swap = (from: string, to: string) => {
    if (from === to) return;
    // A version already in the mix takes the other's weight on top of its own.
    const had = Math.max(0, config.weights[to] ?? 0);
    const weights = Object.fromEntries(
      Object.entries(config.weights)
        .filter(([k]) => k !== to)
        .map(([k, v]) => (k === from ? [to, v + had] : [k, v])),
    );
    const map = (l: string[]) => [...new Set(l.map((x) => (x === from ? to : x)))],
      required = map(config.required);
    onChange({
      ...config,
      weights,
      required,
      ...(config.optional ? { optional: map(config.optional).filter((x) => !required.includes(x)) } : {}),
    });
    setRecent(to);
  };
  const gear = (b: Benchmark, mode: "swap" | "add") => {
    const f = families.get(b.id);
    return f ? (
      <FamilyGear
        family={f}
        name={b.name}
        mode={mode}
        selected={f.options.map((o) => o.id).filter((id) => config.weights[id] > 0)}
        onPick={(id) => (mode === "swap" ? swap(b.id, id) : toggle(id))}
      />
    ) : null;
  };

  return (
    <div className="grid gap-5">
      <div className="grid gap-2.5">
        {active.map((b) => {
          const share = shareOf(b.id),
            req = isRequired(b.id);
          return (
            <div key={b.id} className="grid gap-1.5">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <span className="flex items-center gap-1 min-w-0">
                  <LeaderDot leader={leaders.get(b.id)} color={labs.get(leaders.get(b.id)?.labId ?? "")} />
                  <span
                    className="truncate text-[13px] max-lg:whitespace-normal max-lg:overflow-visible"
                    title={b.description}
                  >
                    {b.name}
                  </span>
                  <InfoIcon name={b.name} onClick={() => setInfo(b.id)} />
                  {gear(b, "swap")}
                  {weak(quality.get(b.id)) && (
                    <span
                      className="cap shrink-0"
                      title={`${quality.get(b.id)!.score} of 100. ${weak(quality.get(b.id))}`}
                    >
                      low quality
                    </span>
                  )}
                  {req && (
                    <span
                      className="cap shrink-0"
                      title="Models without a measured score here are not ranked. Change this in Calculation settings."
                    >
                      required
                    </span>
                  )}
                </span>
                <span className="flex items-center shrink-0">
                  <span className="num text-right text-[12.5px] w-9">{share.toFixed(0)}%</span>
                  <button
                    type="button"
                    onClick={() => setW(b.id, 0)}
                    className="bench-remove hit"
                    aria-label={`Remove ${b.name}`}
                    title={`Remove ${b.name}`}
                  >
                    ×
                  </button>
                </span>
              </div>
              <input
                type="range"
                onPointerDown={(e) => onAdjustStart(e.pointerId)}
                onKeyDown={(e) => {
                  if (!e.repeat && /^(Arrow|Page|Home|End)/.test(e.key)) onAdjustStart(e.key);
                }}
                min={0}
                max={SLIDER_MAX}
                step={1}
                value={Math.round(toSlider(config.weights[b.id], unit))}
                onChange={(e) => setW(b.id, fromSlider(+e.target.value, unit))}
                className="w-full h-[3px]"
                aria-label={`${b.name} weight`}
                aria-valuetext={`${share.toFixed(0)}% of the mix`}
              />
            </div>
          );
        })}
      </div>

      <div ref={picker}>
        <div className="flex items-center gap-2 border hairline rounded-sm px-2.5 py-1.5 focus-within:border-indigo">
          <input
            ref={search}
            type="search"
            aria-label="Add a benchmark"
            aria-controls={resultsId}
            autoComplete="off"
            placeholder="Add a benchmark"
            value={query}
            onFocus={(e) => {
              if (!picker.current?.contains(e.relatedTarget as Node | null)) openList();
            }}
            onClick={openList}
            onChange={(e) => {
              setQuery(e.target.value);
              openList();
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                setQuery("");
                setOpen(false);
              }
              if (e.key === "Enter" && open) {
                e.preventDefault();
                addBest();
              }
            }}
            className="min-w-0 flex-1 bg-transparent text-[12.5px] text-ink-2 outline-none placeholder:text-ink-2"
          />
          <button
            type="button"
            aria-label={open ? "Hide benchmarks" : "Browse all benchmarks"}
            aria-expanded={open}
            aria-controls={resultsId}
            onClick={() => (open ? setOpen(false) : openList())}
            className="cap shrink-0 hover:text-ink"
          >
            {open ? "Close" : `Browse ${listable.length}`}
          </button>
        </div>
        {open && (
          // A sheet beside the sidebar (full screen on phones): one scroll area, room to browse,
          // and the sliders stay visible while benchmarks are toggled.
          <div id={resultsId} aria-label="Benchmarks" className="bench-sheet">
            <div className="bench-sheet-head">
              <div className="flex items-center gap-2 border hairline rounded-sm px-2.5 py-1.5 focus-within:border-indigo bg-white">
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  className="text-grey shrink-0"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="6.5" />
                  <path d="m20 20-4.2-4.2" />
                </svg>
                <input
                  autoFocus
                  type="search"
                  aria-label="Search benchmarks"
                  placeholder="Search by name, topic, lab or category"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.preventDefault();
                      setOpen(false);
                      setQuery("");
                      search.current?.focus();
                    }
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addBest();
                    }
                  }}
                  className="min-w-0 flex-1 bg-transparent text-[13px] outline-none"
                />
              </div>
              <div className="flex items-center justify-between mt-2.5">
                <span className="cap">
                  {terms.length
                    ? `${pinned.length + matches.length} matching`
                    : `${active.length} in your mix · ${listable.length - active.length} more`}
                </span>
                <span className="flex items-center gap-3">
                  <Link
                    className="text-[12.5px] text-indigo hover:underline"
                    href="/benchmarks"
                    transitionTypes={["nav-forward"]}
                  >
                    Explore benchmarks
                  </Link>
                  <button
                    type="button"
                    className="btn-quiet !py-1"
                    onClick={() => {
                      setOpen(false);
                      setQuery("");
                    }}
                  >
                    Done
                  </button>
                </span>
              </div>
            </div>
            <div className="bench-sheet-body grid gap-4">
              <p className="text-[12px] text-ink-2">
                Best first. The number on the right is quality out of 100: whether the questions are private, how much
                room is left, how new it is, how it is graded.{" "}
                <Link
                  className="text-indigo hover:underline"
                  href="/benchmarks/methodology"
                  transitionTypes={["nav-forward"]}
                >
                  How it is scored
                </Link>
              </p>
              {pinned.length > 0 && <BenchGroup label="In your mix">{pinned.map(row)}</BenchGroup>}
              {!matches.length && !pinned.length && (
                <p className="cap py-2" role="status">
                  No matching benchmarks.
                </p>
              )}
              {terms.length ? (
                matches.length > 0 && <BenchGroup label="Best matches">{matches.map(row)}</BenchGroup>
              ) : (
                <>
                  {popularList.length > 0 && <BenchGroup label="Highest quality">{popularList.map(row)}</BenchGroup>}
                  <div className="flex items-center justify-between gap-3 border-t hairline pt-3">
                    <span className="cap">All benchmarks</span>
                    <div className="seg text-[12.5px]" role="group" aria-label="Group benchmarks">
                      <button type="button" aria-pressed={by === "topic"} onClick={() => setBy("topic")}>
                        By topic
                      </button>
                      <button type="button" aria-pressed={by === "source"} onClick={() => setBy("source")}>
                        By source
                      </button>
                    </div>
                  </div>
                  {sections.map(([label, list]) => (
                    <BenchGroup key={label} label={label}>
                      {list.map(row)}
                    </BenchGroup>
                  ))}
                  {fullList && oldList.length > 0 && (
                    <details className="bench-old">
                      <summary className="disclosure disclosure-inline cap hover:text-ink">
                        Older and niche · {oldList.length}
                      </summary>
                      <p className="text-[12px] text-ink-2 my-2 max-w-[48ch]">
                        Earlier-generation tests, superseded versions and benchmarks no top model has been run on.
                      </p>
                      <div className="grid">{oldList.map(row)}</div>
                    </details>
                  )}
                </>
              )}
              <p className="text-[12px] text-ink-2 border-t hairline pt-3">
                Missing one?{" "}
                <Link className="text-indigo hover:underline" href="/docs/skill" transitionTypes={["nav-forward"]}>
                  Have your agent add it
                </Link>
                ,{" "}
                <Link className="text-indigo hover:underline" href="/import" transitionTypes={["nav-forward"]}>
                  import JSON
                </Link>{" "}
                or{" "}
                <Link
                  className="text-indigo hover:underline"
                  href="/request?kind=benchmark"
                  transitionTypes={["nav-forward"]}
                >
                  request it
                </Link>
                .
              </p>
            </div>
          </div>
        )}
      </div>

      <BenchmarkInfo
        snapshot={snapshot}
        quality={info ? quality.get(info) : undefined}
        benchmarkId={info}
        inMix={!!info && config.weights[info] > 0}
        onAdd={(id) => setW(id, added)}
        onClose={() => setInfo(null)}
      />
    </div>
  );
}

function firstGroups(groups: [string, Benchmark[]][], limit: number) {
  const first: typeof groups = [];
  for (const [label, rows] of groups) {
    first.push([label, rows.slice(0, limit)]);
    limit -= rows.length;
    if (limit <= 0) break;
  }
  return first;
}

function BenchGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <div className="cap mb-1">{label}</div>
      <div className="grid">{children}</div>
    </div>
  );
}

/** One benchmark: the whole row toggles it in or out of the mix; the info icon opens its leaderboard. */
function BenchRow({
  b,
  on,
  models,
  quality,
  fresh,
  leader,
  labColor,
  gear,
  onToggle,
  onInfo,
}: {
  b: Benchmark;
  on: boolean;
  models: number;
  quality?: BenchmarkQuality;
  fresh: boolean;
  leader?: Leader;
  labColor?: string;
  gear?: React.ReactNode;
  onToggle: () => void;
  onInfo: () => void;
}) {
  return (
    <div className={`bench-row flex items-center gap-1 min-w-0 rounded-sm ${fresh ? "bench-fresh" : ""}`}>
      <button
        type="button"
        role="checkbox"
        aria-checked={on}
        onClick={onToggle}
        title={b.description}
        className="min-w-0 flex-1 flex items-center gap-2 py-[5px] px-1 text-left text-[12.5px]"
      >
        <span className={`bench-check ${on ? "on" : ""}`} aria-hidden="true">
          {on && (
            <svg viewBox="0 0 12 12" width="10" height="10">
              <path
                d="M2.5 6.2 5 8.6l4.6-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}
        </span>
        <LeaderDot leader={leader} color={labColor} />
        <span className="truncate flex-1">{b.name}</span>
        {quality?.testSet === "public" && (
          <span
            className="cap shrink-0 max-sm:hidden"
            title="The scored questions are public, so labs could train on them."
          >
            public questions
          </span>
        )}
        <span className="cap shrink-0">{models} models</span>
        <span
          className="num shrink-0 w-[26px] text-right"
          title={quality ? `Quality ${quality.score} of 100` : undefined}
        >
          {quality ? Math.round(quality.score) : ""}
        </span>
      </button>
      {gear}
      <InfoIcon name={b.name} onClick={onInfo} />
    </div>
  );
}

type Leader = { name: string; labId: string; value: number };

/** Below this, a benchmark in the mix is called low quality, with the two parts that cost it the most. */
const LOW_QUALITY = 50;
function weak(q: BenchmarkQuality | undefined): string | undefined {
  if (!q || q.score >= LOW_QUALITY) return undefined;
  return [...q.factors]
    .sort((a, b) => (100 - b.score) * b.weight - (100 - a.score) * a.weight)
    .slice(0, 2)
    .map((f) => `${f.name}: ${f.summary}.`)
    .join(" ");
}

/** The lab color of whichever model is on top of this benchmark; hover for who. */
function LeaderDot({ leader, color }: { leader?: Leader; color?: string }) {
  const lab = useLabColor();
  if (!leader) return <span className="bench-dot" aria-hidden="true" />;
  const c = lab(leader.labId, color);
  return (
    <span
      className="bench-dot"
      role="img"
      aria-label={`Top: ${leader.name}`}
      title={`Top: ${leader.name}`}
      style={{ background: c }}
    />
  );
}
