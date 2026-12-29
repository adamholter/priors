"use client";
import { planResetsProps, usePlanResetsOn, withResetsPref } from "@/lib/plan-resets-pref";
import {
  planPicker,
  useAdjustedSnapshot,
  useSubscriptionPlansPref,
  withPlansPref,
} from "@/lib/subscription-plans-pref";
import Link from "next/link";
import { HeaderAccount } from "@/components/AccountMenu";
import type { ProfileTheme, Section } from "../../../convex/validators";
import { AskPageRemote } from "../ask/AskPageRemote";
import { VersionNotices, type PageNotices } from "../VersionNotices";
import { upgradeIndex } from "@/lib/version-notices";
import { SettingsButton } from "../SiteSettings";
import {
  createContext,
  Fragment,
  memo,
  startTransition,
  useCallback,
  useContext,
  useDeferredValue,
  useEffect,
  useMemo,
  useOptimistic,
  useState,
  type ReactNode,
} from "react";
import type { Snapshot } from "@/data/types";
import {
  chartVariantMode,
  computeIndex,
  PAGE_VIEW,
  DEFAULT_EFFORTS,
  EFFORT_CHOICES,
  filterEfforts,
  rankingRows,
  type IndexConfig,
} from "@/engine";
import { track } from "@/lib/analytics";
import { indexNote, withoutPristineDefault } from "@/lib/default-index";
import { effectiveBasis, planReadingSettings } from "@/data/subscription";
import { costDescription, hasSubscriptionPrices, taskMetricOptions } from "@/data/task-metrics";
import { formulaInputs, pickPoints, speedChart } from "@/lib/metrics";
import { encodeIndices, PAGE_KEY, pageRef, prettyQuery } from "@/lib/url";
import { ShareCards } from "../ShareCards";
import { BuilderIcon, CompareIcon } from "../compare/icons";
import { IconSettings } from "@tabler/icons-react";
import { MixTiles, mixTiles } from "../MixTiles";
import { pageRef as refForPage, threeDUrl } from "@/lib/compare-ref";
import { useTripleD } from "@/lib/use-triple-d";
import { everyVersion } from "@/lib/model-lineage";
import { Wordmark } from "../Wordmark";
import { SiteNav } from "../SiteNav";
import { Rankings } from "../Rankings";
import { ParetoChart } from "../chart/ParetoChart";
import { toOwnerView, useScatterView, type OwnerView, type ScatterView } from "../chart/ScoreScatter";
import { SpeedChart } from "../chart/SpeedChart";
import { BenchmarkTable } from "./BenchmarkTable";
import { MetricGallery } from "./MetricGallery";
import { ChartMethod } from "../chart/ChartMethod";
import { speedTierLegend, speedTierSettings, withSpeedTiers } from "@/data/speed-tiers";
import { freeTierSettings } from "@/data/free-tier";
import { authEnabled } from "@/app/providers";
import { PageSettings } from "./PageEditor";
import {
  AddSection,
  Autosave,
  InlineText,
  OwnerProbe,
  PageTabs,
  SECTION_KINDS,
  SectionFrame,
  type SaveState,
} from "./PageEdit";
import { findTab, pageLayout, removeIndex, sectionTab, tabKey, tabSections } from "@/lib/page-layout";
import { ChartSettings } from "../chart/ChartSettings";
import { indexNotes } from "@/lib/mix-efforts";
import { presetOf, presetStyle, resolveAccent, resolvePreset } from "@/lib/page-presets";
import { useTheme } from "../Theme";
import { hiddenIds, toggleVisibility, SHOW_ALL } from "@/lib/model-visibility";
import { anchorOf } from "../chart/ChartLink";
import { ChartPaletteContext, markColor, paletteFor } from "../chart/echarts";
import { HighlightContext, type HighlightModel } from "../chart/highlight";
import { STAR_CAP } from "../chart/star-menu";
import { indexScoreAxis, ScoreAxisContext } from "../chart/score-axis";
import { setHighlightParams, viewParam } from "@/lib/highlight-link";
import "./page-themes.css";
import { VIA_KEY } from "@/lib/share";
import { useNewModels } from "@/lib/seen-models";
import { avatarSrc, bannerSrc } from "@/lib/avatar";
import { SiteSearchButton } from "../SiteSearch";
import { RankButton } from "../RankButton";
import { indexTask } from "@/lib/ranking-task";
import { RankColumns } from "../RankColumns";
import { ChartTabs, type Entry } from "../ChartTabs";
import type { ChartsModel } from "../Builder";
import { useBuilderSize, useMedia } from "../builder-size";
import { arrangeMetrics } from "@/lib/gallery-layout";
import { resolveProfileChart } from "@/lib/profile-chart";
import type { GalleryMetric } from "../../../convex/validators";

/** Stored shapes come from the Convex validators, so the page and the database can't disagree. */
export type { Section };
export interface Profile {
  _id: string;
  handle: string;
  displayName: string;
  avatarUrl?: string;
  bannerUrl?: string;
  bio?: string;
  socials?: { label: string; url: string }[];
  indices: IndexConfig[];
  sections: Section[];
  theme?: ProfileTheme;
  imports?: { benchmark: Snapshot["benchmarks"][0]; rows: import("@/data/types").RawRow[] }[];
}

/** Whose ranking this is and how to make your own. In the server-rendered page too, so it does not push the page down when it arrives. */
export function VisitorBanner({ name, surface }: { name: string; surface: string }) {
  return (
    <div
      className="border-b hairline px-4 sm:px-8 py-2 sm:py-2.5 flex items-center justify-center gap-x-4 text-[13px]"
      style={{ background: surface }}
    >
      <span className="text-ink-2 min-w-0">
        <span className="text-ink">{name}</span>’s ranking of AI models
        <span className="max-sm:hidden">. What’s yours?</span>
      </span>
      <Link href="/rank" className="btn !py-1 !text-[12.5px] shrink-0">
        Rank models<span className="max-sm:hidden"> · 1 min</span>
      </Link>
    </div>
  );
}

export function IndexPage({
  profile,
  snapshot: base,
  edit,
  tab: linkedTab,
  linkedHighlight,
  linkedView,
}: {
  profile: Profile;
  snapshot: Snapshot;
  edit: boolean;
  /** The index a link opens on (`hi`: an id or a name slug). */ tab?: string;
  /** The id of the index whose display settings came from the link (`hv`: hidden models and so on). */ linkedView?: string;
  /** The id of the index whose selection came from the link (`hl`) rather than the saved page. */ linkedHighlight?: string;
}) {
  const snapshot = useAdjustedSnapshot(base);
  const [{ p, history }, setPage] = useState(() => ({ p: tidyProfile(profile), history: [] as Profile[] }));
  const setP = useCallback(
    (next: Profile | ((now: Profile) => Profile)) =>
      setPage((s) => ({ ...s, p: typeof next === "function" ? next(s.p) : next })),
    [],
  );
  // The page without what its owner changed while only looking: editing starts from this, so a model hidden for a moment is never saved.
  const [savedPage, setSavedPage] = useState(p);
  const [prevProfile, setPrevProfile] = useState(profile);
  if (profile !== prevProfile) {
    const next = tidyProfile(profile);
    setPrevProfile(profile);
    setP(next);
    setSavedPage(next);
  }
  const resetsOn = usePlanResetsOn(),
    plansPref = useSubscriptionPlansPref(),
    fresh = useNewModels(snapshot.models);
  // The indices as the charts draw them. A new name reaches the tab's field at once and the charts when the typing pauses, so no key waits for them.
  const [later, setLater] = useState(p.indices);
  useEffect(() => {
    const t = setTimeout(() => startTransition(() => setLater(p.indices)), 400);
    return () => clearTimeout(t);
  }, [p.indices]);
  const drawn =
    p.indices.length === later.length && p.indices.every((i, k) => sameButName(i, later[k])) ? later : p.indices;
  const scoreAll = useMemo(
    () =>
      perIndex(
        (i) =>
          computeIndex(
            snapshot,
            { ...withPlansPref(withResetsPref(i, resetsOn), plansPref), variants: "all" },
            PAGE_VIEW,
          ),
        (r, i) => ({ ...r, config: { ...r.config, name: i.name } }),
      ),
    [snapshot, resetsOn, plansPref],
  );
  const versionsOfAll = useMemo(
    () =>
      perIndex((i) =>
        everyVersion(snapshot, { ...withPlansPref(withResetsPref(i, resetsOn), plansPref), variants: "all" }),
      ),
    [snapshot, resetsOn, plansPref],
  );
  const results = useMemo(() => scoreAll(drawn), [scoreAll, drawn]),
    versions = useMemo(() => versionsOfAll(drawn), [versionsOfAll, drawn]);
  const { dark: siteDark } = useTheme();
  const theme = p.theme,
    preset = useMemo(() => resolvePreset(theme, siteDark), [theme, siteDark]);
  // The visitor's light/dark toggle matters only when the theme has both versions and the owner didn't lock one.
  const followsSite = !!presetOf(p.theme).pair && p.theme?.mode !== "fixed";
  const settingsNote = followsSite
    ? `This page keeps @${p.handle}'s theme. Mode applies here too.`
    : `This page keeps @${p.handle}'s theme and mode. Your choices apply to the builder, Explore and model pages.`;
  const accent = resolveAccent(p.theme, preset);
  const surface = preset.bg;
  // Dark schemes theme every chart: text, grid, marks, tooltips and exports follow the page palette.
  const size = useBuilderSize(),
    wide = useMedia("(min-width: 1024px)");
  const palette = useMemo(() => ({ ...paletteFor(preset), size }), [preset, size]);
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    const id = requestAnimationFrame(() => setOrigin(window.location.origin));
    return () => cancelAnimationFrame(id);
  }, []);
  // A page with several indices shows one at a time; the tab is the index everything below describes.
  const [tab, setTab] = useState(() => findTab(profile.indices, linkedTab)?.id);
  const active = p.indices.find((i) => i.id === tab) ?? p.indices[0];
  // The selection each index shows on a plain link, so a share link only spells out one that differs.
  const [savedHighlights] = useState(
    () =>
      new Map(
        profile.indices.filter((i) => i.id !== linkedHighlight).map((i) => [i.id, (i.highlight ?? []).join(",")]),
      ),
  );
  // The display settings each index shows on a plain link, so a link only spells out what a visitor changed (hidden models, effort mode and so on).
  const [savedViews] = useState(
    () => new Map(profile.indices.filter((i) => i.id !== linkedView).map((i) => [i.id, i])),
  );
  const viewNow = active ? viewParam(active, savedViews.get(active.id)) : "";
  // Keep the address bar's copy in step, so a link copied from it opens as the page looks now.
  useEffect(() => {
    const url = new URL(window.location.href);
    if ((url.searchParams.get("hv") ?? "") === viewNow) return;
    if (viewNow) url.searchParams.set("hv", viewNow);
    else url.searchParams.delete("hv");
    window.history.replaceState(null, "", url.toString());
  }, [viewNow]);
  const activeResult = active ? results.get(active.id) : undefined;
  // The tab answers the press at once; its charts draw behind it.
  const [shownTab, showTab] = useOptimistic(active?.id);
  const openTab = (id: string) => {
    startTransition(() => {
      showTab(id);
      setTab(id);
    });
    const url = new URL(window.location.href);
    for (const key of ["hl", "hv", "c"]) url.searchParams.delete(key);
    const index = p.indices.find((i) => i.id === id);
    if (!index || index === p.indices[0]) url.searchParams.delete("hi");
    else url.searchParams.set("hi", tabKey(p.indices, index));
    url.hash = "";
    window.history.replaceState(null, "", url.toString());
  };
  // The comparison a visitor carries away is with the page's first index, whichever tab is open.
  const firstIndex = p.indices[0];
  const firstResult = firstIndex ? results.get(firstIndex.id) : undefined;
  const topIds = useMemo(
    () =>
      firstIndex && firstResult
        ? [...new Set(rankingRows(firstResult.ranked, firstIndex).map((r) => r.model.id))].slice(0, 20)
        : [],
    [firstIndex, firstResult],
  );
  const viaNames = useMemo(
    () =>
      firstIndex && firstResult
        ? [...new Set(rankingRows(firstResult.ranked, firstIndex).map((r) => r.model.name))].slice(0, 5)
        : [],
    [firstIndex, firstResult],
  );
  const topNames = useMemo(
    () =>
      active && activeResult
        ? [...new Set(rankingRows(activeResult.ranked, active).map((r) => r.model.name))].slice(0, 5)
        : [],
    [active, activeResult],
  );
  const footerMix = useMemo(() => (activeResult ? mixTiles(activeResult, snapshot) : []), [activeResult, snapshot]);
  // Edit mode: the owner edits the page in place; changes autosave.
  const [editing, setEditing] = useState(false);
  // The editor autosaves what it shows, so a page opened through a link's overrides (hl, hv) must not turn editing on in place:
  // it reloads through the server path that ignores them (the saved page), keeping the tab.
  const toggleEditing = () => switchEditing(false);
  const switchEditing = (openDrawer: boolean) => {
    if (!editing && (linkedView || linkedHighlight)) {
      const tabParam = active && active !== p.indices[0] ? `&hi=${encodeURIComponent(tabKey(p.indices, active))}` : "";
      window.location.assign(`/${p.handle}?edit=1${openDrawer ? "&settings=1" : ""}${tabParam}`);
      return;
    }
    if (editing) setSavedPage(p);
    else setP(savedPage);
    setEditing(!editing);
  };
  const [isOwner, setIsOwner] = useState(false);
  const onOwner = useCallback((o: boolean) => setIsOwner(o), []);
  const ownerNotices = useMemo<PageNotices>(
    () => ({
      handle: p.handle,
      onApplied: (upgrades) => {
        const applied = (prev: Profile) => ({
          ...prev,
          indices: prev.indices.map((i) => (upgrades.has(i.id) ? upgradeIndex(i, upgrades.get(i.id)!) : i)),
        });
        setP(applied);
        setSavedPage(applied);
      },
    }),
    [p.handle, setP],
  );
  // For the owner, each index remembers the page index it came from, so saving from the builder updates that one
  // even after a rename. The key makes the reference good for this tab only (see FromPage); visitors get a plain link.
  const [pageKey] = useState(() => crypto.randomUUID().replace(/-/g, ""));
  const inBuilder = active ? [active, ...p.indices.filter((i) => i.id !== active.id)] : [];
  useTripleD(!active ? null : threeDUrl(refForPage(p.handle, p.indices, active)));
  const compareHref = isOwner
    ? "/compare?a=me"
    : `/compare?a=me&b=@${p.handle}${active && active !== p.indices[0] ? `~${tabKey(p.indices, active)}` : ""}`;
  const builderHref = `/?${prettyQuery(encodeIndices(isOwner ? inBuilder.map((i) => ({ ...i, page: pageRef(p.handle, i.id, pageKey) })) : inBuilder, true))}`;
  const keepPageKey = () => {
    try {
      sessionStorage.setItem(PAGE_KEY, pageKey);
    } catch {
      /* storage can be disabled */
    }
  };
  // The link people share: the bare page address unless it has to name another tab or a changed selection.
  const pageUrl = new URL(`${origin || "https://mypriors.com"}/${p.handle}`);
  if (active && active !== p.indices[0]) pageUrl.searchParams.set("hi", tabKey(p.indices, active));
  if (viewNow) pageUrl.searchParams.set("hv", viewNow);
  if (active && savedHighlights.get(active.id) !== (active.highlight ?? []).join(","))
    pageUrl.searchParams.set("hl", (active.highlight ?? []).join(","));
  const footerSources = useMemo(() => [...new Set(snapshot.benchmarks.map((b) => b.sourceId))].sort(), [snapshot]);
  // Visitors see whose ranking this is and how to make their own; the owner, just after publishing, sees it went live.
  const [viewer, setViewer] = useState<{ owner: boolean; published: boolean } | null>(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      let owner = false;
      try {
        owner = localStorage.getItem("priors:handle") === p.handle;
      } catch {
        /* storage can be disabled */
      }
      setViewer({ owner, published: owner && new URLSearchParams(window.location.search).get("published") === "1" });
      if (!owner && viaNames.length)
        try {
          localStorage.setItem(
            VIA_KEY,
            JSON.stringify({ handle: p.handle, name: p.displayName, top: viaNames, ids: topIds }),
          );
        } catch {
          /* ignore */
        }
    });
    return () => cancelAnimationFrame(id);
  }, [p.handle, p.displayName, viaNames, topIds]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  useEffect(() => {
    if (edit && isOwner) {
      const id = requestAnimationFrame(() => {
        setEditing(true);
        const url = new URL(window.location.href);
        if (url.searchParams.has("settings")) {
          setSettingsOpen(true);
          url.searchParams.delete("settings");
          window.history.replaceState(null, "", url.toString());
        }
      });
      return () => cancelAnimationFrame(id);
    }
  }, [edit, isOwner]);
  // The owner's gear: page settings live in the editor's drawer, so it starts editing and opens it (through the same reload a linked view needs).
  const openSettings = () => {
    if (!editing) switchEditing(true);
    setSettingsOpen(true);
  };
  const [saveState, setSaveState] = useState<SaveState>("saved");
  // An edit: the page before it goes on the undo list. Edits write their own field on the page as it is now, so one that arrives before the last is drawn does not undo it.
  const change = useCallback(
    (edit: (now: Profile) => Profile) => setPage((s) => ({ p: edit(s.p), history: [...s.history.slice(-49), s.p] })),
    [],
  );
  // Pages show some sections without saving them (see pageLayout); editing makes them real, movable sections.
  const pageSections = useMemo(() => pageLayout(p.indices, p.sections), [p.sections, p.indices]);
  // A section keeps its last drawing while the owner types elsewhere (EditedSection), so what its controls call takes the page as it is now, never the one they were drawn with.
  const patchSection = useCallback(
    (id: string, patch: Partial<Section>) =>
      change((now) => ({
        ...now,
        sections: pageLayout(now.indices, now.sections).map((x) => (x.id === id ? { ...x, ...patch } : x)),
      })),
    [change],
  );
  const undo = useCallback(
    () =>
      setPage((s) => (s.history.length ? { p: s.history[s.history.length - 1], history: s.history.slice(0, -1) } : s)),
    [],
  );
  useEffect(() => {
    if (!editing) return;
    const onKey = (e: KeyboardEvent) => {
      if (
        !e.defaultPrevented &&
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "z" &&
        !e.shiftKey &&
        !(e.target as HTMLElement)?.closest("input,textarea")
      ) {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, undo]);
  const shownSections = tabSections(pageSections, p.indices, active?.id);
  const setSections = (sections: Section[]) => change((now) => ({ ...now, sections }));
  const moveSection = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0) return;
    const next = [...pageSections];
    const [m] = next.splice(from, 1);
    next.splice(to, 0, m);
    setSections(next);
  };
  const addSection = (kind: Exclude<Section["kind"], "history">, at: number) => {
    const next = [...pageSections];
    // With several indices a new section belongs to the open tab; on a one-index page text and tables stay page-wide.
    next.splice(at, 0, {
      id: `${kind}-${crypto.randomUUID().slice(0, 8)}`,
      kind,
      ...(kind === "rankings" || kind === "pareto" || kind === "speed" || kind === "gallery" || p.indices.length > 1
        ? { indexId: active?.id }
        : {}),
      ...(kind === "benchmark" ? { benchmarkId: activeResult?.benchmarks[0]?.benchmark.id } : {}),
    });
    setSections(next);
  };
  const patchIndex = (id: string, patch: Partial<IndexConfig>) =>
    change((now) => ({ ...now, indices: now.indices.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));
  const moveIndex = (id: string, by: number) => {
    const from = p.indices.findIndex((i) => i.id === id),
      to = from + by;
    if (from < 0 || to < 0 || to >= p.indices.length) return;
    const indices = [...p.indices];
    indices.splice(to, 0, ...indices.splice(from, 1));
    change((now) => ({ ...now, indices }));
  };
  const dropIndex = (id: string) => {
    if (p.indices.length < 2) return;
    const next = removeIndex(p.indices, pageSections, id);
    change((now) => ({ ...now, ...next }));
    setTab(next.indices[0].id);
  };
  // Owner-controlled theme: preset fields become scoped rules, `css` is a raw
  // stylesheet for their page. .page-root scopes everything to this page.
  const themeSerif = p.theme?.serif,
    themeMono = p.theme?.mono,
    themeCss = p.theme?.css;
  const customCss = useMemo(
    () =>
      sanitizeCss(
        [
          themeSerif
            ? `.page-root h1, .page-root h2, .page-root h3, .page-root .serif { font-family: ${themeSerif}, Newsreader, Georgia, serif; }`
            : "",
          themeMono
            ? `.page-root .mono, .page-root .num, .page-root code { font-family: ${themeMono}, "JetBrains Mono", Menlo, monospace; }`
            : "",
          themeCss ?? "",
        ]
          .filter(Boolean)
          .join("\n"),
      ),
    [themeSerif, themeMono, themeCss],
  );

  // Old chart links name a section by its title (`?c=adams-index-vs-cost-per-task`): the chart tabs map them to the chart.
  const resolveChart = useCallback((c: string) => resolveProfileChart(p, c) ?? c, [p]);
  // What this reads is all in its dependencies, and `npm run ci` fails on one left out: while editing, a section draws again only when this function or the section changes (EditedSection).
  /** `charts`: the chart sections of one index, drawn as the data page draws its charts, one at a time under their names, where the first of them sits. */
  const renderSection = useCallback(
    (s: Section, charts?: Section[], resolveChart?: (c: string) => string): React.ReactNode => {
      const heading = (s: Section, fallback: string, className: string) =>
        editing ? (
          <h2 className={className}>
            <SectionTitle
              id={s.id}
              placeholder={fallback}
              onChange={(title) => patchSection(s.id, { title: title || undefined })}
            />
          </h2>
        ) : (
          <h2 className={className}>{s.title ?? fallback}</h2>
        );
      const idx = drawn.find((i) => i.id === sectionTab(s, drawn));
      const r = idx ? results.get(idx.id) : undefined;
      const title =
        s.title ??
        defaultTitle(s, idx?.name, effectiveBasis(idx?.costBasis, hasSubscriptionPrices(snapshot)) === "subscription");
      if (s.kind === "text")
        return (
          <section key={s.id} className="max-w-[68ch]">
            {(s.title || editing) && heading(s, "Title (optional)", "text-[21px] sm:text-[24px] mb-3")}
            {editing ? (
              <InlineText
                editing
                multiline
                label="Text"
                value={s.body ?? ""}
                placeholder="Write something."
                className="text-[15.5px] leading-[1.7] w-full"
                onChange={(body) => patchSection(s.id, { body })}
              />
            ) : (
              <p className="text-[15.5px] leading-[1.7] text-ink-2 whitespace-pre-wrap">{s.body}</p>
            )}
          </section>
        );
      if (s.kind === "links")
        return (
          <section key={s.id}>
            {heading(s, title, "text-[21px] sm:text-[24px] mb-3")}
            {editing ? (
              <LinksField links={s.links ?? []} onChange={(links) => patchSection(s.id, { links })} />
            ) : (
              <ul className="grid gap-1.5 text-[14px]">
                {s.links?.map((l) => (
                  <li key={l.url}>
                    <a href={l.url} target="_blank" rel="noreferrer" style={{ color: accent }}>
                      {l.label}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      if (s.kind === "benchmark")
        return s.benchmarkId || editing ? (
          <section key={s.id} className="chart-panel min-w-0 max-w-[1100px]">
            {heading(s, title, "text-[21px] sm:text-[24px] mb-3")}
            {editing && (
              <select
                className="inp mb-3"
                aria-label="Benchmark"
                value={s.benchmarkId ?? ""}
                onChange={(e) => patchSection(s.id, { benchmarkId: e.target.value || undefined })}
              >
                <option value="">Choose a benchmark</option>
                {snapshot.benchmarks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}
            {s.benchmarkId && <BenchmarkTable snapshot={snapshot} benchmarkId={s.benchmarkId} />}
          </section>
        ) : null;
      if (!idx || !r) return null;
      const rankingMode = chartVariantMode(idx, "ranking"),
        paretoMode = chartVariantMode(idx, "pareto");
      // While editing, index tweaks (effort mode, filters, hidden models, highlights) are page edits; otherwise they stay local to this visit.
      const updateIndex = (patch: Partial<IndexConfig>) =>
        (editing ? change : setP)((now) => ({
          ...now,
          indices: now.indices.map((i) => (i.id === idx.id ? { ...i, ...patch } : i)),
        }));
      const pickerModels = (() => {
        const col = new Map(snapshot.labs.map((l) => [l.id, markColor(l.color, palette, l.id)])),
          labName = new Map(snapshot.labs.map((l) => [l.id, l.name]));
        const seen = new Map<string, HighlightModel>();
        const add = (id: string) => {
          if (!seen.has(id)) {
            const m = snapshot.models.find((x) => x.id === id);
            if (m)
              seen.set(id, {
                id,
                name: m.name,
                color: col.get(m.labId),
                open: m.openWeights,
                lab: labName.get(m.labId),
                labId: m.labId,
              });
          }
        };
        for (const v of r.ranked)
          if (!seen.has(v.model.id))
            seen.set(v.model.id, {
              id: v.model.id,
              name: v.model.name,
              color: col.get(v.model.labId),
              open: v.model.openWeights,
              lab: labName.get(v.model.labId),
              labId: v.model.labId,
            });
        for (const id of r.candidateModelIds) add(id);
        for (const id of idx.excludeModels ?? []) add(id);
        return [...seen.values()];
      })();
      const effortProps = {
        efforts: { value: idx.efforts ?? DEFAULT_EFFORTS, onChange: (efforts: string[]) => updateIndex({ efforts }) },
      };
      const metricRanked = filterEfforts(r.ranked, idx.efforts);
      const tierPlans = withPlansPref(idx, plansPref).subscriptionPlans;
      const speedRanked = withSpeedTiers(metricRanked, snapshot, idx.speedTiers, tierPlans, { chart: "speed" });
      const speedTiers = speedTierSettings(snapshot, idx.speedTiers, (next) => updateIndex({ speedTiers: next }));
      const pickerIds = pickerModels.map((m) => m.id),
        rankedCount = new Set(r.ranked.map((v) => v.model.id)).size;
      const excludedIds = hiddenIds(idx, pickerIds, r.autoHidden);
      const toggleModel = (id: string) => updateIndex(toggleVisibility(idx, id, pickerIds, r.autoHidden));
      // A chart's "Hide model" and its Undo set this list, as the model picker does.
      const setModelHidden = (id: string, hide: boolean) => {
        if (excludedIds.has(id) !== hide) toggleModel(id);
      };
      const notes = () => indexNotes(r, snapshot.benchmarks);
      const modelPicker = {
        indexNotes: notes,
        models: pickerModels,
        excluded: excludedIds,
        onToggleModel: toggleModel,
        onShowAllModels: () => updateIndex(SHOW_ALL),
        onHideAllModels: () => updateIndex({ excludeModels: pickerIds, onlyModels: undefined }),
        onShowOnly: (ids: string[]) =>
          updateIndex({ excludeModels: pickerIds.filter((id) => !ids.includes(id)), onlyModels: undefined }),
      };
      const wrap = (inner: React.ReactNode) => {
        const el = <ScoreAxisContext.Provider value={indexScoreAxis(idx)}>{inner}</ScoreAxisContext.Provider>;
        return (
          <HighlightContext.Provider
            key={s.id}
            value={{
              items: idx.highlight ?? [],
              indexId: tabKey(drawn, idx),
              view: viewParam(idx, savedViews.get(idx.id)),
              set: (h) => {
                h = h.slice(0, STAR_CAP);
                updateIndex({ highlight: h.length ? h : undefined });
                window.history.replaceState(
                  null,
                  "",
                  setHighlightParams(new URL(window.location.href), tabKey(drawn, idx), h).toString(),
                );
              },
              models: pickerModels,
              ranked: rankedCount,
              curated: idx.excludeModels !== undefined || idx.onlyModels !== undefined,
              setModelHidden,
            }}
          >
            {el}
          </HighlightContext.Provider>
        );
      };
      if (charts) {
        const cost = charts.find((x) => x.kind === "pareto"),
          gallery = charts.find((x) => x.kind === "gallery");
        const model: Omit<ChartsModel, "paretoView" | "setParetoView"> = {
          snapshot,
          active: idx,
          update: (c) => updateIndex(c),
          result: r,
          versions: versions.get(idx.id)!,
          metricRanked,
          metricEstimated: filterEfforts(r.estimated, idx.efforts),
          costRanked: withSpeedTiers(metricRanked, snapshot, idx.speedTiers, tierPlans, { chart: "cost" }),
          speedRanked,
          paretoMode,
          strengths: undefined,
          speedTiers,
          releaseProps: {
            releasedAfter: idx.releasedAfter,
            onChangeReleased: (v: string) => updateIndex({ releasedAfter: v }),
          },
          effortProps,
          modelPicker,
          plansPref,
          resetsOn,
        };
        return wrap(
          <ProfileCharts
            key={s.id}
            model={model}
            costId={cost?.id}
            costView={cost?.view}
            gallery={!!gallery}
            metrics={gallery?.metrics}
            speed={charts.some((x) => x.kind === "speed")}
            height={wide ? 580 : 420}
            resolve={resolveChart!}
          />,
        );
      }
      if (s.kind === "gallery")
        return wrap(
          <section key={s.id} className="chart-panel min-w-0">
            {heading(s, title, `text-[21px] sm:text-[24px] ${editing ? "mb-1" : "mb-3"}`)}
            <MetricGallery
              tiers={{ ranked: speedRanked, settings: speedTiers }}
              layout={s.metrics}
              editing={editing}
              onLayout={(metrics) => patchSection(s.id, { metrics })}
              timeSource={idx.timeSource}
              onTimeSourceChange={(timeSource) => updateIndex({ timeSource })}
              ranked={metricRanked}
              estimated={filterEfforts(r.estimated, idx.efforts)}
              mode={paretoMode}
              snapshot={snapshot}
              labs={snapshot.labs}
              benchmarks={r.benchmarks}
              config={idx}
              settings={{
                releasedAfter: idx.releasedAfter,
                onChangeReleased: (v) => updateIndex({ releasedAfter: v }),
                ...effortProps,
                ...modelPicker,
              }}
            />
          </section>,
        );
      const settings = (label: string, mode: "all" | "best", key: "rankingVariants" | "paretoVariants") => (
        <ChartSettings
          indexNotes={notes}
          label={label}
          taskColumns={
            key === "rankingVariants"
              ? { value: !!idx.taskColumns, onChange: (on) => updateIndex({ taskColumns: on || undefined }) }
              : undefined
          }
          efforts={{
            value: idx.rankingEfforts ?? [...EFFORT_CHOICES],
            onChange: (rankingEfforts) => updateIndex({ rankingEfforts }),
            withMode: true,
          }}
          mode={mode}
          onChange={(v) => updateIndex({ [key]: v })}
          releasedAfter={idx.releasedAfter}
          onChangeReleased={(v) => updateIndex({ releasedAfter: v })}
          models={pickerModels}
          excluded={excludedIds}
          onToggleModel={toggleModel}
          onShowAllModels={() => updateIndex(SHOW_ALL)}
          onHideAllModels={() => updateIndex({ excludeModels: pickerIds, onlyModels: undefined })}
          onShowOnly={modelPicker.onShowOnly}
        />
      );
      if (s.kind === "rankings")
        return wrap(
          <section key={s.id} className="chart-panel min-w-0">
            <Rankings
              list={RankColumns}
              fresh={fresh}
              imageTitle={title}
              anchor={anchorOf(title)}
              title={heading(s, title, "text-[21px] sm:text-[24px]")}
              actions={settings("Ranking", rankingMode, "rankingVariants")}
              task={indexTask(snapshot, idx, rankingMode === "all", r.ranked)}
              ranked={rankingRows(r.ranked, idx)}
              showEffort={rankingMode === "all"}
              labs={snapshot.labs}
              limit={20}
            />
          </section>,
        );
      if (s.kind === "pareto")
        return wrap(
          <section key={s.id} className="chart-panel min-w-0">
            <WithView
              id={`pareto-${s.id}`}
              owner={s.view}
              onOwner={editing ? (view) => patchSection(s.id, { view }) : undefined}
            >
              {(paretoView, setParetoView) => (
                <ParetoChart
                  everyVersion={versions.get(idx.id)}
                  formulaInputs={formulaInputs(snapshot, r.ranked, r.timeSource)}
                  basis={effectiveBasis(idx.costBasis, hasSubscriptionPrices(snapshot))}
                  description={costDescription(
                    r.costSource,
                    effectiveBasis(idx.costBasis, hasSubscriptionPrices(snapshot)),
                  )}
                  anchor={anchorOf(title)}
                  ranked={withSpeedTiers(metricRanked, snapshot, idx.speedTiers, tierPlans, { chart: "cost" })}
                  mode={paretoMode}
                  labs={snapshot.labs}
                  height={440}
                  view={paretoView}
                  onView={setParetoView}
                  title={heading(s, title, "text-[21px] sm:text-[24px]")}
                  actions={(barModels) => {
                    const models = barModels?.models ?? pickerModels,
                      excluded = barModels?.excluded ?? excludedIds;
                    const onToggleModel = barModels?.onToggleModel ?? toggleModel;
                    const onShowAllModels = barModels?.onShowAllModels ?? (() => updateIndex(SHOW_ALL));
                    const onHideAllModels =
                      barModels?.onHideAllModels ??
                      (() => updateIndex({ excludeModels: pickerIds, onlyModels: undefined }));
                    const onShowOnly = barModels?.onShowOnly ?? modelPicker.onShowOnly;
                    return (
                      <ChartSettings
                        indexNotes={notes}
                        pricing={() => ({
                          freeTiers: freeTierSettings(snapshot, idx.freeTiers, (freeTiers) =>
                            updateIndex({ freeTiers }),
                          ),
                          planReading: planReadingSettings(snapshot, idx.planReading, (planReading) =>
                            updateIndex({ planReading }),
                          ),
                          costBasis: hasSubscriptionPrices(snapshot)
                            ? {
                                value: effectiveBasis(idx.costBasis),
                                onChange: (basis) =>
                                  updateIndex({ costBasis: basis === "subscription" ? undefined : basis }),
                              }
                            : undefined,
                          planResets: planResetsProps(snapshot, idx, resetsOn, updateIndex),
                          subscriptionPlans: planPicker(snapshot, idx, plansPref, (subscriptionPlans) =>
                            updateIndex({ subscriptionPlans }),
                          ),
                        })}
                        speedTiers={speedTiers}
                        anchor={anchorOf(title)}
                        defaultScale={barModels ? barModels.defaultScale : "log"}
                        formula={barModels?.formula}
                        dataSource={{
                          value: r.costSource,
                          options: () => taskMetricOptions(snapshot, "cost"),
                          onChange: (costSource) => updateIndex({ costSource }),
                        }}
                        label="Pareto"
                        mode={paretoMode}
                        onChange={(v) => updateIndex({ paretoVariants: v })}
                        {...effortProps}
                        view={paretoView}
                        onView={setParetoView}
                        releasedAfter={idx.releasedAfter}
                        onChangeReleased={(v) => updateIndex({ releasedAfter: v })}
                        models={models}
                        excluded={excluded}
                        onToggleModel={onToggleModel}
                        onShowAllModels={onShowAllModels}
                        onHideAllModels={onHideAllModels}
                        onShowOnly={onShowOnly}
                      />
                    );
                  }}
                />
              )}
            </WithView>
          </section>,
        );
      if (s.kind === "speed")
        return wrap(
          <section key={s.id} className="chart-panel min-w-0">
            <WithView
              id={`speed-${s.id}`}
              owner={s.view}
              onOwner={editing ? (view) => patchSection(s.id, { view }) : undefined}
            >
              {(speedView, setSpeedView) => (
                <SpeedChart
                  onView={setSpeedView}
                  anchor={anchorOf(title)}
                  pts={pickPoints(speedChart, speedRanked, paretoMode)}
                  labs={snapshot.labs}
                  view={speedView}
                  title={
                    <div className="flex items-center gap-1.5 min-w-0">
                      {heading(s, title, "text-[21px] sm:text-[24px]")}
                      {speedTierLegend(speedRanked, "speed") && (
                        <ChartMethod name="output speed">
                          <span>{speedTierLegend(speedRanked, "speed")}</span>
                        </ChartMethod>
                      )}
                    </div>
                  }
                  actions={
                    <ChartSettings
                      speedTiers={speedTiers}
                      anchor={anchorOf(title)}
                      label="Speed"
                      {...effortProps}
                      mode={paretoMode}
                      onChange={(v) => updateIndex({ paretoVariants: v })}
                      view={speedView}
                      onView={setSpeedView}
                      releasedAfter={idx.releasedAfter}
                      onChangeReleased={(v) => updateIndex({ releasedAfter: v })}
                      {...modelPicker}
                    />
                  }
                />
              )}
            </WithView>
          </section>,
        );
      return null;
    },
    [
      drawn,
      results,
      versions,
      snapshot,
      palette,
      accent,
      wide,
      editing,
      savedViews,
      resetsOn,
      plansPref,
      fresh,
      change,
      setP,
      patchSection,
    ],
  );
  return (
    <ChartPaletteContext.Provider value={palette}>
      <div
        className={`page-root min-h-screen ${editing ? "is-editing" : ""}`}
        data-dark={preset.dark || undefined}
        data-family={preset.family ?? "priors"}
        style={presetStyle(preset, accent) as React.CSSProperties}
      >
        {customCss && <style>{customCss}</style>}
        {/* Phones: one short row that scrolls away: logo, Rank models, share, and a menu for the rest. Below 1024px the actions are a second row. */}
        <header
          className="top-bar page-header flex sm:flex-wrap items-center gap-x-2 sm:gap-x-3 xl:gap-x-6 gap-y-2 px-4 sm:px-8 h-14 sm:h-auto sm:min-h-14 sm:py-2 border-b hairline relative lg:sticky top-0 z-10"
          style={{ background: surface + "E6", backdropFilter: "blur(8px)" }}
        >
          <Wordmark />
          <span className="text-grey text-[13px] max-xl:hidden">/ {p.handle}</span>
          <span className="max-sm:hidden">
            <SiteNav />
          </span>
          <span className="max-xl:hidden flex-1 min-w-[100px] max-w-[240px]">
            <SiteSearchButton wide />
          </span>
          <span className="xl:hidden">
            <SiteSearchButton />
          </span>
          <div className="ml-auto hidden sm:flex items-center justify-end gap-2 xl:gap-3 max-lg:w-full">
            <RankButton />
            <span className="flex items-center">
              {active && (
                <ShareCards
                  compact
                  indices={p.indices}
                  active={active}
                  profile={p}
                  pageUrl={pageUrl.toString()}
                  defaultDesign={p.theme?.cardDesign}
                  top={topNames}
                  pageTheme={p.theme?.preset}
                />
              )}
              <Link
                href={compareHref as "/compare"}
                onClick={() => track("compare_opened", { from: "profile", handle: p.handle })}
                className="icon-btn"
                aria-label="Compare"
                data-tip={isOwner ? "Compare with someone" : `Compare with @${p.handle}`}
              >
                <CompareIcon />
              </Link>
              {isOwner && (
                <Link
                  href={builderHref as "/"}
                  onClick={keepPageKey}
                  className="icon-btn"
                  aria-label="Open in builder"
                  data-tip="Open in builder"
                >
                  <BuilderIcon />
                </Link>
              )}
            </span>
            {isOwner ? null : (
              <Link
                href={builderHref as "/"}
                onClick={() => track("remix_clicked", { from: "profile", handle: p.handle })}
                className="btn inline-flex items-center gap-2"
                title={`Open @${p.handle}'s mix in the builder as your own copy`}
              >
                <RemixIcon />
                Remix
              </Link>
            )}
            {isOwner && (
              <button type="button" className="btn" onClick={toggleEditing}>
                {editing ? "Done editing" : "Edit page"}
              </button>
            )}
            {isOwner && (
              <button
                type="button"
                className="icon-btn"
                aria-label="Page settings"
                data-tip="Page settings"
                onClick={openSettings}
              >
                <IconSettings size={18} stroke={1.5} aria-hidden="true" />
              </button>
            )}
            <HeaderAccount />
            <SettingsButton support={false} pageNote={settingsNote} />
          </div>
          <div className="ml-auto flex sm:hidden items-center gap-1">
            <RankButton />
            {active && (
              <ShareCards
                compact
                indices={p.indices}
                active={active}
                profile={p}
                pageUrl={pageUrl.toString()}
                defaultDesign={p.theme?.cardDesign}
                top={topNames}
                pageTheme={p.theme?.preset}
              />
            )}
            {!isOwner && (
              <Link
                href={builderHref as "/"}
                onClick={() => track("remix_clicked", { from: "profile", handle: p.handle })}
                className="btn !px-3 !py-1.5 inline-flex items-center gap-1.5 text-[12.5px]"
                aria-label="Remix"
              >
                <RemixIcon size={13} />
                <span className="remix-word">Remix</span>
              </Link>
            )}
            <SettingsButton support={false} pageNote={settingsNote} />
            <MobileMenu>
              {isOwner && (
                <Link href={builderHref as "/"} onClick={keepPageKey} className="btn-quiet text-center">
                  Open in builder
                </Link>
              )}
              <Link href="/explore" className="btn-quiet text-center">
                Explore rankings
              </Link>
              <Link
                href={compareHref as "/compare"}
                onClick={() => track("compare_opened", { from: "profile", handle: p.handle })}
                className="btn-quiet text-center"
              >
                {isOwner ? "Compare with someone" : "Compare"}
              </Link>
              {isOwner && (
                <button type="button" className="btn text-center" onClick={toggleEditing}>
                  {editing ? "Done editing" : "Edit page"}
                </button>
              )}
              {isOwner && (
                <button type="button" className="btn-quiet text-center" onClick={openSettings}>
                  Page settings
                </button>
              )}
            </MobileMenu>
          </div>
        </header>
        {authEnabled && <OwnerProbe handle={p.handle} onOwner={onOwner} />}
        {editing && <Autosave profile={p} onState={setSaveState} />}
        {editing && (
          <div className="edit-bar" role="region" aria-label="Editing your page">
            <span className="edit-bar-title">Editing your page</span>
            <span className="edit-bar-status" role="status">
              {saveState === "saving"
                ? "Saving…"
                : saveState === "dirty"
                  ? "Unsaved changes"
                  : saveState === "error"
                    ? "Couldn’t save. Retrying on your next change."
                    : "All changes saved"}
            </span>
            <button type="button" className="btn-quiet" disabled={!history.length} onClick={undo}>
              Undo
            </button>
            <button type="button" className="btn-quiet" onClick={() => setSettingsOpen(true)}>
              Settings
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                toggleEditing();
                setSettingsOpen(false);
              }}
            >
              Done
            </button>
          </div>
        )}
        <PageSettings
          profile={p}
          set={(patch) => change((now) => ({ ...now, ...patch }))}
          open={editing && settingsOpen}
          onClose={() => setSettingsOpen(false)}
        />

        {!viewer?.owner && !edit && <VisitorBanner name={p.displayName} surface={surface} />}
        {viewer?.published && (
          <div
            className="border-b hairline px-4 sm:px-8 py-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-[13px]"
            style={{ background: surface }}
            role="status"
          >
            <span>
              <span className="text-ink">Your page is live</span>{" "}
              <span className="text-ink-2">at mypriors.com/{p.handle} and listed on Explore.</span>
            </span>
            {active && (
              <ShareCards
                indices={p.indices}
                active={active}
                profile={p}
                pageUrl={pageUrl.toString()}
                defaultDesign={p.theme?.cardDesign}
                top={topNames}
                pageTheme={p.theme?.preset}
              />
            )}
            <Link href={`/${p.handle}?edit=1` as "/"} className="btn-quiet">
              Customize page
            </Link>
            <Link href="/explore" className="btn-quiet">
              See Explore
            </Link>
          </div>
        )}
        {p.bannerUrl && (
          <div className="page-banner-frame">
            <img {...bannerSrc(p.bannerUrl)} alt="" className="page-banner" />
          </div>
        )}
        <main
          className={`page-main max-w-[1784px] mx-auto px-4 sm:px-8 grid grid-cols-[minmax(0,1fr)] gap-11 sm:gap-16 ${p.bannerUrl ? "pb-12" : "py-5 sm:py-12"}`}
        >
          <section className={`flex items-start gap-4 sm:gap-5 ${p.bannerUrl ? "-mt-8 sm:-mt-10" : ""}`}>
            {p.avatarUrl ? (
              <img
                src={avatarSrc(p.avatarUrl, 80)}
                alt=""
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover shrink-0"
                style={{ boxShadow: `0 0 0 4px ${surface}` }}
              />
            ) : (
              <div
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-hair-2 grid place-items-center serif text-3xl text-ink-2 shrink-0"
                style={{ boxShadow: `0 0 0 4px ${surface}` }}
              >
                {p.displayName[0]}
              </div>
            )}
            <div className={`grid gap-1 sm:gap-1.5 min-w-0 ${p.bannerUrl ? "pt-9 sm:pt-11" : ""}`}>
              <h1 className="text-[28px] sm:text-[34px] leading-tight">
                {editing ? (
                  <InlineText
                    editing
                    label="Your name"
                    value={p.displayName}
                    onChange={(displayName) => change((now) => ({ ...now, displayName }))}
                  />
                ) : (
                  p.displayName
                )}
              </h1>
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[13px] text-ink-2">
                <span className="mono text-grey max-sm:hidden">mypriors.com/{p.handle}</span>
                {p.socials?.map((s) => (
                  <a
                    key={s.url}
                    href={s.url}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-ink"
                    style={{ color: accent }}
                  >
                    {s.label}
                  </a>
                ))}
              </div>
              {editing ? (
                <InlineText
                  editing
                  multiline
                  label="Bio"
                  value={p.bio ?? ""}
                  placeholder="A sentence or two about how you pick models."
                  className="text-[15px] text-ink-2 w-full max-w-[62ch] mt-1"
                  onChange={(bio) => change((now) => ({ ...now, bio: bio || undefined }))}
                />
              ) : (
                p.bio && <p className="text-[15px] text-ink-2 max-w-[62ch] sm:mt-1">{p.bio}</p>
              )}
            </div>
          </section>

          {p.indices.length > 1 && active && (
            <PageTabs
              indices={p.indices}
              activeId={shownTab ?? active.id}
              accent={accent}
              editing={editing}
              note={indexNote(active, p.displayName) || undefined}
              onSelect={openTab}
              onRename={(id, name) => patchIndex(id, { name })}
              onMove={moveIndex}
              onRemove={dropIndex}
            />
          )}

          <SectionsContext.Provider value={pageSections}>
            {shownSections
              .filter((s) => editing || !s.hidden)
              .map((s, i, list) => {
                if (!editing) {
                  if (!CHART_KINDS.has(s.kind)) return renderSection(s);
                  // A visitor sees an index's charts as one block of tabs, where its first chart section sits.
                  const tab = sectionTab(s, p.indices),
                    group = list.filter((x) => CHART_KINDS.has(x.kind) && sectionTab(x, p.indices) === tab);
                  return group[0] === s ? renderSection(s, group, resolveChart) : null;
                }
                const at = pageSections.indexOf(s);
                return (
                  <Fragment key={s.id}>
                    <AddSection onAdd={(kind) => addSection(kind, at)} />
                    <SectionFrame
                      section={s}
                      index={i}
                      count={list.length}
                      label={SECTION_KINDS.find((k) => k.kind === s.kind)?.label ?? s.kind}
                      onMove={(to) => moveSection(at, pageSections.indexOf(list[to]))}
                      onDrop={(from) => moveSection(pageSections.indexOf(list[from]), at)}
                      onPatch={(change) => patchSection(s.id, change)}
                      onRemove={() => setSections(pageSections.filter((x) => x.id !== s.id))}
                    >
                      <EditedSection section={s} draw={renderSection} />
                    </SectionFrame>
                  </Fragment>
                );
              })}
            {editing && <AddSection onAdd={(kind) => addSection(kind, pageSections.length)} />}
          </SectionsContext.Provider>

          {/* Bottom padding clears a version notice, so nothing here sits under it. */}
          <footer className="border-t hairline pt-8 pb-28 grid gap-6">
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
              <div className="grid gap-1 min-w-0">
                <p className="text-[16px] text-ink">
                  {viewer?.owner ? "Try a different take" : "What would your ranking look like?"}
                </p>
                <p className="text-[13px] text-ink-2 max-w-[56ch]">
                  Rank a few models head to head and Priors finds the benchmark mix that agrees with you. About a
                  minute, no sign-in.
                </p>
              </div>
              <Link href="/rank" className="btn shrink-0">
                Build your own
              </Link>
            </div>
            {footerMix.length > 0 && (
              <div className="grid gap-2 min-w-0">
                <p className="cap">
                  {active?.name ?? "This index"} · {footerMix.length} benchmark{footerMix.length === 1 ? "" : "s"}
                </p>
                <MixTiles tiles={footerMix} />
              </div>
            )}
            <details className="text-[12px] text-grey">
              <summary className="disclosure disclosure-inline hover:text-ink">
                Data as of {snapshot.date} · {footerSources.length} sources
              </summary>
              <p className="mt-2 leading-relaxed max-w-[110ch]">{footerSources.join(" · ")}</p>
            </details>
          </footer>
        </main>
        {active &&
          (() => {
            const r = results.get(active.id)!;
            return (
              <AskPageRemote
                config={active}
                date={snapshot.date}
                handle={p.handle}
                snapshot={snapshot}
                rows={r.ranked}
                pool={[...new Set([...r.ranked.map((v) => v.model.id), ...r.candidateModelIds])]}
                autoHidden={r.autoHidden}
                names={p.indices.map((x) => x.name)}
                onApply={(next) =>
                  setP((now) => ({ ...now, indices: now.indices.map((x) => (x.id === next.id ? next : x)) }))
                }
              />
            );
          })()}
        {/* The owner's own page: benchmark version notices, saved through profiles.update and mirrored here. Kept out of the way while editing. */}
        {isOwner && <VersionNotices benchmarks={snapshot.benchmarks} page={ownerNotices} hidden={editing} />}
      </div>
    </ChartPaletteContext.Provider>
  );
}

/** The same index, or one that was only renamed. */
const sameButName = (a: IndexConfig, b: IndexConfig) =>
  a === b ||
  [...new Set([...Object.keys(a), ...Object.keys(b)] as (keyof IndexConfig)[])].every(
    (k) => k === "name" || Object.is(a[k], b[k]),
  );

/** Runs `make` for each index of a page, and again only for an index that changed since the last call. A name is in no score: `rename` puts a new one on the result there is. */
function perIndex<T>(make: (i: IndexConfig) => T, rename: (made: T, i: IndexConfig) => T = (made) => made) {
  let kept = new Map<IndexConfig, T>();
  const madeFor = (i: IndexConfig) => {
    if (kept.has(i)) return kept.get(i)!;
    const was = [...kept.keys()].find((k) => sameButName(k, i));
    return was ? rename(kept.get(was)!, i) : make(i);
  };
  return (indices: IndexConfig[]) => {
    kept = new Map(indices.map((i) => [i, madeFor(i)]));
    return new Map(indices.map((i) => [i.id, kept.get(i)!]));
  };
}

/** The page's sections as they are now, for the title field inside a section that keeps its last drawing. */
const SectionsContext = createContext<Section[]>([]);
function SectionTitle({
  id,
  placeholder,
  onChange,
}: {
  id: string;
  placeholder: string;
  onChange: (v: string) => void;
}) {
  return (
    <InlineText
      editing
      label="Section title"
      value={useContext(SectionsContext).find((s) => s.id === id)?.title ?? ""}
      placeholder={placeholder}
      onChange={onChange}
    />
  );
}

/**
 * A section while the owner edits. It draws again only when the section itself or `draw` changes, so typing a name or a bio leaves the
 * charts alone. A new title reaches the field at once (SectionTitle) and the drawing (chart link, export name) a moment later, without
 * holding up the next key.
 */
function EditedSection({ section, draw }: { section: Section; draw: (s: Section) => ReactNode }) {
  const title = useDeferredValue(section.title);
  return <KeptSection section={title === section.title ? section : { ...section, title }} draw={draw} />;
}
const KeptSection = memo(
  function KeptSection({ section, draw }: { section: Section; draw: (s: Section) => ReactNode }) {
    return draw(section) ?? <p className="cap py-6">Nothing to show for this section yet.</p>;
  },
  (a, b) =>
    a.draw === b.draw &&
    [...new Set([...Object.keys(a.section), ...Object.keys(b.section)] as (keyof Section)[])].every((k) =>
      Object.is(a.section[k], b.section[k]),
    ),
);

/** Three-dots menu. Content stays mounted while closed so the editor keeps its state and drawer. */
function MobileMenu({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent | KeyboardEvent) => {
      if (
        e instanceof KeyboardEvent
          ? e.key === "Escape"
          : !(e.target as HTMLElement).closest(".mobile-menu, .page-editor, dialog")
      )
        setOpen(false);
    };
    addEventListener("pointerdown", close);
    addEventListener("keydown", close);
    return () => {
      removeEventListener("pointerdown", close);
      removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div className="mobile-menu relative">
      <button type="button" className="icon-btn" aria-label="More" aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="5" cy="12" r="1.7" />
          <circle cx="12" cy="12" r="1.7" />
          <circle cx="19" cy="12" r="1.7" />
        </svg>
      </button>
      <div
        className={`${open ? "grid" : "hidden"} absolute right-0 top-full mt-1.5 w-56 gap-2 p-3 bg-white border hairline rounded-md shadow-[0_18px_40px_-18px_var(--shadow)] z-30 [&>*]:w-full`}
        role="menu"
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a,button")) setOpen(false);
        }}
      >
        {children}
      </div>
    </div>
  );
}

/** Owner CSS: their page, their rules — but block style-tag breakout and JS URLs. */
function sanitizeCss(css: string) {
  return css
    .replace(/<\//g, "<\\/")
    .replace(/expression\s*\(|javascript\s*:/gi, "blocked")
    .slice(0, 10_000);
}

const RemixIcon = ({ size = 14 }: { size?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M6 3v6a3 3 0 0 0 3 3h6a3 3 0 0 1 3 3v6M6 3a2 2 0 1 0 0 .01M18 21a2 2 0 1 0 0-.01M6 21a2 2 0 1 0 0-.01M6 9v12" />
  </svg>
);

/** The sections a visitor sees as one block of chart tabs. */
const CHART_KINDS = new Set<Section["kind"]>(["pareto", "speed", "gallery"]);

/**
 * An index's charts as the data page draws them: cost first if the page shows it, then More metrics in the owner's order, hidden ones
 * left out. Each chart opens on the owner's saved view, and the cost chart keeps the view a visitor last chose on it.
 */
function ProfileCharts({
  model,
  costId,
  costView,
  gallery,
  metrics,
  speed,
  height,
  resolve,
}: {
  model: Omit<ChartsModel, "paretoView" | "setParetoView">;
  costId?: string;
  costView?: OwnerView;
  gallery: boolean;
  metrics?: GalleryMetric[];
  speed: boolean;
  height: number;
  resolve: (c: string) => string;
}) {
  const [paretoView, setParetoView] = useScatterView(`page-pareto-${costId ?? "none"}`, "scatter", true, costView);
  const hasCost = !!costId;
  const pick = useMemo(
    () => (list: Entry[]) => {
      const out = hasCost ? list.filter((e) => e.id === "cost") : [],
        rest = list.filter((e) => e.id !== "cost");
      if (gallery) out.push(...arrangeMetrics(rest, metrics).filter((e) => !e.hidden));
      if (speed && !out.some((e) => e.id === "speed")) out.push(...rest.filter((e) => e.id === "speed"));
      return out;
    },
    [hasCost, gallery, metrics, speed],
  );
  const owners = useMemo(
    () => new Map((metrics ?? []).flatMap((m) => (m.view ? [[m.id, m.view] as const] : []))),
    [metrics],
  );
  return (
    <ChartTabs
      b={{ ...model, paretoView, setParetoView }}
      height={height}
      pick={pick}
      resolve={resolve}
      owners={owners}
    />
  );
}

/** A page whose owner has an index of their own does not show the untouched default beside it. */
function tidyProfile(profile: Profile): Profile {
  const indices = withoutPristineDefault(profile.indices);
  if (indices.length === profile.indices.length) return profile;
  const ids = new Set(indices.map((i) => i.id));
  return { ...profile, indices, sections: profile.sections.filter((s) => !s.indexId || ids.has(s.indexId)) };
}

function defaultTitle(s: Section, indexName?: string, subscription = false) {
  switch (s.kind) {
    case "rankings":
      return indexName ?? "Rankings";
    case "pareto":
      return `${indexName ?? "Score"} vs ${subscription ? "subscription " : ""}cost per task`;
    case "speed":
      return `${indexName ?? "Score"} vs speed`;
    case "gallery":
      return "More metrics";
    case "benchmark":
      return "Benchmark";
    case "links":
      return "Links";
    default:
      return "";
  }
}

/** Per-section chart view: the owner's default for visitors, edited in place while the owner edits. */
function WithView({
  id,
  owner,
  onOwner,
  children,
}: {
  id: string;
  owner?: OwnerView;
  onOwner?: (v: OwnerView) => void;
  children: (view: ScatterView, setView: (v: ScatterView) => void) => ReactNode;
}) {
  const [view, setView] = useScatterView(
    `page-${id}`,
    "scatter",
    true,
    owner,
    onOwner ? (v) => onOwner(toOwnerView(v)) : undefined,
  );
  return <>{children(view, setView)}</>;
}

const linkLines = (links: { label: string; url: string }[]) => links.map((l) => `${l.label} ${l.url}`).join("\n");
/** The links as text. What was typed stays as typed while it still reads as these links; anything else (an undo) shows the links themselves. */
function LinksField({
  links,
  onChange,
}: {
  links: { label: string; url: string }[];
  onChange: (links: { label: string; url: string }[]) => void;
}) {
  const [typed, setTyped] = useState(""),
    saved = linkLines(links);
  return (
    <InlineText
      editing
      multiline
      label="Links, one per line: label then URL"
      value={linkLines(parseLinks(typed)) === saved ? typed : saved}
      placeholder="My blog https://example.com"
      className="text-[14px] w-full"
      onChange={(v) => {
        setTyped(v);
        onChange(parseLinks(v));
      }}
    />
  );
}

/** "Label URL" per line; a bare URL is its own label. */
function parseLinks(text: string) {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split(/\s+/);
      const url = parts.pop()!;
      return { label: parts.join(" ") || url, url };
    });
}
