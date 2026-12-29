"use client";
import { planResetsProps, usePlanResetsOn, withResetsPref } from "@/lib/plan-resets-pref";
import {
  planPicker,
  useAdjustedSnapshot,
  useSubscriptionPlansPref,
  withPlansPref,
} from "@/lib/subscription-plans-pref";
import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { AskPageRemote } from "./ask/AskPageRemote";
import { SharedChart } from "./SharedChart";
import { track } from "@/lib/analytics";
import { everyVersion } from "@/lib/model-lineage";
import { HighlightContext, type HighlightModel } from "./chart/highlight";
import { STAR_CAP } from "./chart/star-menu";
import type { Snapshot } from "@/data/types";
import { builderInputs, defaultScoreCache } from "./builder-score";
import {
  chartVariantMode,
  computeIndex,
  DATA_PAGE_VIEW,
  DEFAULT_EFFORTS,
  EFFORT_CHOICES,
  filterEfforts,
  rankingRows as rankingRowsOf,
  type IndexConfig,
  type PoolReuse,
  type RankedVariant,
} from "@/engine";
import { ShareCards } from "./ShareCards";
import { encodeIndex, encodeIndices, decodeIndices, prettyQuery, type FromPage } from "@/lib/url";
import { publishedSI, hasSingularity, SI_NAME } from "@/data/singularity";
import { latestAAIndex, onCurrentAA } from "@/data/aa-index";
import { aaIndexMix, defaultScoreMix, singularityMix, PRIORS_MIX_COOKIE } from "@/onboarding/defaults";
import { compositeParts } from "@/data/aa-index";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { IconX } from "@tabler/icons-react";
import { hiddenIds, toggleVisibility, SHOW_ALL, type Vis } from "@/lib/model-visibility";
import { WeightsPanel } from "./WeightsPanel";
import { Rankings } from "./Rankings";
import { ParetoChart } from "./chart/ParetoChart";
import { ChartPaletteContext, useChartPalette, useLabColor } from "./chart/echarts";
import { useBuilderSize, useMedia } from "./builder-size";
import { RankMovement, useRankMovement } from "./rank-movement";
import { RankColumns } from "./RankColumns";
import { MixDrawer, useMixComparison } from "./MixDrawer";
import { ChartTabs } from "./ChartTabs";
import { ChartSkeleton } from "./chart/ChartSkeleton";
import "./builder.css";
import { useScatterView } from "./chart/ScoreScatter";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";
import { MixMenu } from "./MixMenu";
import { IndexTip, useIndexTip } from "./IndexTip";
import { usePageMixes } from "./use-page-mixes";
import { openCopyOf, openedFromPage, tabPageKey } from "@/lib/page-mixes";
import { SourceLine } from "./SourceLine";
import { derivedMixName, renamed, withHonestAA } from "@/lib/mix-name";
import { FEATURED_EFFORTS_KEY, healFeatured, indexNotes, mixEfforts } from "@/lib/mix-efforts";
import { leadersLeftOut, withLeaders } from "@/lib/leaders";
import {
  REFERENCE_ID,
  REFERENCE_LABEL,
  indexNote,
  isAAWeights,
  isPristineDefault,
  scoreSource,
  restorable,
  withoutPristineDefault,
} from "@/lib/default-index";
import { CalculationSettings } from "./CalculationSettings";
import { indexScoreAxis, ScoreAxisContext } from "./chart/score-axis";
import { ChartSettings } from "./chart/ChartSettings";
import { HeaderAuth } from "./HeaderAuth";
import { mergeImports } from "@/lib/import-merge";
import type { ImportPayload } from "@/lib/import";
import { SourceStatus } from "./SourceStatus";
import { effectiveBasis, planReadingSettings } from "@/data/subscription";
import { costDescription, hasSubscriptionPrices, taskMetricOptions } from "@/data/task-metrics";
import { formulaInputs } from "@/lib/metrics";
import { speedTierSettings, withSpeedTiers } from "@/data/speed-tiers";
import { freeTierSettings } from "@/data/free-tier";
import { threeDUrl } from "@/lib/compare-ref";
import { useTripleD } from "@/lib/use-triple-d";
import { useUndoable } from "@/lib/undoable";
import { useRemovalToast } from "./RemovalToast";
import { useNewModels } from "@/lib/seen-models";
import { usePhone } from "./builder-size";
import { leaving } from "./nav-progress";
import { VersionNotices, type BuilderNotices } from "./VersionNotices";
import { ownSavedIndices, upgradeIndex } from "@/lib/version-notices";
import { indexTask } from "@/lib/ranking-task";

/** In the builder, version notices also cover the signed-in user's own page. */
const OWN_PAGE = {};
const scoreBuilder = defaultScoreCache((snapshot: Snapshot, config: IndexConfig, reuse?: PoolReuse) =>
  computeIndex(snapshot, { ...config, variants: "all" }, DATA_PAGE_VIEW, reuse),
);
const scoreStrengths = defaultScoreCache((snapshot: Snapshot, config: IndexConfig) => {
  const r = computeIndex(snapshot, { ...config, variants: "all" }, DATA_PAGE_VIEW);
  return { ranked: filterEfforts(r.ranked, config.efforts), benchmarks: r.benchmarks };
});
const restorableOwn = (list: IndexConfig[] | null) => list && restorable(list);

/** Everything the data page does apart from where it puts things: the open mixes, what they rank and every control's handler. The design labs (`src/lab/data`) lay it out differently. */
export function useBuilder(base: Snapshot, initialIndices: IndexConfig[]) {
  // Benchmarks imported in this browser (via /import without an account) are merged client-side.
  const [local] = useState<ImportPayload[]>(() => {
    try {
      const imports = JSON.parse(localStorage.getItem("priors:imports") ?? "[]");
      if (Array.isArray(imports)) return imports;
    } catch {
      /* storage blocked */
    }
    return [];
  });
  const [live, setLive] = useState({ base, snapshot: base });
  const sourceSnapshot = live.base === base ? live.snapshot : base;
  const router = useRouter();
  const receiveSnapshot = useCallback(
    (s: Snapshot) => {
      setLive({ base, snapshot: s });
      // The directory links may have prefetched the previous release, including one just rolled back.
      router.refresh();
    },
    [base, router],
  );
  const merged = useMemo(() => mergeImports(sourceSnapshot, local).snapshot, [sourceSnapshot, local]);
  // The visitor's plan adjustments (bonus credits and the like, from a chart's settings agent) price every chart.
  const snapshot = useAdjustedSnapshot(merged);
  // URL is the source of truth for anonymous builds; multiple `i` params = multiple indices.
  const [start] = useState(() => ({ base, mix: defaultScoreMix(base) }));
  // Builder mounts only on the client. Restore before scoring and before the first save
  // replaces the visitor's indices. Links still win and never inherit another mix's notices.
  const [{ own, restored, opened }] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("priors:indices") ?? "[]") as string[];
      const linked = new URL(window.location.href).searchParams.getAll("i");
      const heal = (list: IndexConfig[] | null) =>
        list && !localStorage.getItem(FEATURED_EFFORTS_KEY) ? healFeatured(list) : list;
      const own = heal(restorableOwn(ownSavedIndices(saved, linked)));
      return {
        own,
        restored: !initialIndices.length && linked.length ? heal(restorable(decodeIndices(saved))) : own,
        opened: own ? heal(initialIndices)! : initialIndices,
      };
    } catch {
      return { own: null, restored: null, opened: initialIndices };
    }
  });
  const {
    value: indices,
    set: setIndices,
    undo,
    canUndo,
  } = useUndoable<IndexConfig[]>(() => {
    // `own`: what is on screen is this visitor's, not a link someone sent, so a ranking whose name stopped fitting gets put right.
    const current = (list: IndexConfig[]) =>
      withHonestAA(
        base,
        list.map((i) => onCurrentAA(base, i)),
        !!own,
      );
    if (!opened.length) return restored?.length ? current(restored) : [start.mix];
    // The first ranking in a shared link is the one the sender selected, even beside a custom mix.
    return current(scoreSource(opened[0]) ? opened : withoutPristineDefault(opened));
  });
  const notices = useMemo<BuilderNotices | null>(
    () =>
      own && {
        indices: own,
        apply: (upgrades) =>
          setIndices((list) => list.map((i) => (upgrades.has(i.name) ? upgradeIndex(i, upgrades.get(i.name)!) : i))),
      },
    [own, setIndices],
  );
  const [activeId, setActiveId] = useState(indices[0].id);
  const active = indices.find((i) => i.id === activeId) ?? indices[0];
  const benchName = useCallback((id: string) => snapshot.benchmarks.find((b) => b.id === id)?.name ?? id, [snapshot]);
  const { toast: removalToast, undo: undoEdit } = useRemovalToast(active, benchName, undo);
  useTripleD(active ? threeDUrl({ kind: "index", config: active }) : null);
  const resetsOn = usePlanResetsOn(),
    plansPref = useSubscriptionPlansPref();
  const [{ inputs, initialScoring }] = useState(() => {
    const inputs = builderInputs();
    return { inputs, initialScoring: inputs(start.mix) };
  });
  const scoring = useMemo(() => inputs(active), [inputs, active]);
  const cacheDefault =
    scoring === initialScoring && snapshot === start.base && !resetsOn && !Object.keys(plansPref).length;
  // One pool per builder, so a weight slider re-weighs the scores without resolving and estimating them again. It goes with the page.
  const [reuse] = useState<PoolReuse>(() => ({}));
  const scored = useMemo(
    () => scoreBuilder(snapshot, withPlansPref(withResetsPref(scoring, resetsOn), plansPref), cacheDefault, reuse),
    [snapshot, scoring, resetsOn, plansPref, cacheDefault, reuse],
  );
  const result = useMemo(() => ({ ...scored, config: { ...active, ...scored.config } }), [scored, active]);
  // Every earlier version, for the model paths Easter egg. Worked out only if someone opens it.
  const versions = useMemo(
    () => everyVersion(snapshot, { ...withPlansPref(withResetsPref(active, resetsOn), plansPref), variants: "all" }),
    [snapshot, active, resetsOn, plansPref],
  );
  const rankingMode = chartVariantMode(active, "ranking"),
    paretoMode = chartVariantMode(active, "pareto");
  const rankingRows = useMemo(() => rankingRowsOf(result.ranked, active), [result, active]);
  const movement = useRankMovement(active, rankingRows, rankingMode === "all");
  // The mix is the secondary thing: a drawer (a sheet on phones) that opens when asked, even on a mix of your own, since it narrows or covers the page.
  const [mixChoice, setMixChoice] = useState<boolean | null>(null);
  const mixOpen = mixChoice === true;
  const comparison = useMixComparison(mixOpen, snapshot, result);
  const pristine = indices.length === 1 && isPristineDefault(active);
  const canSwitch = hasSingularity(snapshot) && !!latestAAIndex(snapshot);
  // The default itself needs no address and no saved copy. Another published index does: it is the visitor's pick.
  const plain = pristine && scoreSource(active) === scoreSource(defaultScoreMix(snapshot));
  /** Worth pointing at the other index: only on the untouched default, and not beside the open mix. */
  const suggestSI = canSwitch && plain && !mixOpen;
  const openMix = () => setMixChoice(true);
  // Wait until chart tabs mount to score the evaluations behind AA’s composite.
  const strengths = useCallback(() => {
    const parts = compositeParts(snapshot, scoring.weights);
    if (!parts) return undefined;
    const config = { ...scoring, weights: parts, strictness: 100 };
    return {
      ...scoreStrengths(snapshot, withPlansPref(withResetsPref(config, resetsOn), plansPref), cacheDefault),
      config,
    };
  }, [snapshot, scoring, resetsOn, plansPref, cacheDefault]);
  // Settings-gear model picker: ranked models first (rank order), then the rest
  // of the candidate pool, then any excluded ids resolved from the catalog so
  // they can be re-checked.
  const labColor = useLabColor();
  const basePalette = useChartPalette(),
    size = useBuilderSize();
  const palette = useMemo(() => ({ ...basePalette, size }), [basePalette, size]);
  const pickerModels = useMemo(() => {
    const col = new Map(snapshot.labs.map((l) => [l.id, labColor(l.id, l.color)])),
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
    for (const r of result.ranked)
      if (!seen.has(r.model.id))
        seen.set(r.model.id, {
          id: r.model.id,
          name: r.model.name,
          color: col.get(r.model.labId),
          open: r.model.openWeights,
          lab: labName.get(r.model.labId),
          labId: r.model.labId,
        });
    for (const id of result.candidateModelIds) add(id);
    for (const id of active.excludeModels ?? []) add(id);
    return [...seen.values()];
  }, [result, active.excludeModels, snapshot, labColor]);
  // The first of them are the ranked models, in rank order: the star picker lists those (plus anything starred), not the older versions after them.
  const rankedCount = useMemo(() => new Set(result.ranked.map((r) => r.model.id)).size, [result.ranked]);
  const pickerIds = useMemo(() => pickerModels.map((m) => m.id), [pickerModels]);
  const excludedIds = useMemo(
    () => hiddenIds(active, pickerIds, result.autoHidden),
    [active, pickerIds, result.autoHidden],
  );
  // The index on screen, not `activeId`: a mix restored from this browser comes back with new ids ("i0"), and `active` falls back to the
  // first one. Matching `activeId` then changed nothing, so a ticked box sprang back as soon as the charts redrew.
  const shownId = active.id;
  const setVisibility = useCallback(
    (vis: Vis) =>
      startTransition(() => setIndices((list) => list.map((i) => (i.id === shownId ? { ...i, ...vis } : i)))),
    [shownId, setIndices],
  );
  const toggleModel = useCallback(
    (id: string) =>
      startTransition(() =>
        setIndices((list) =>
          list.map((i) => {
            if (i.id !== shownId) return i;
            return { ...i, ...toggleVisibility(i, id, pickerIds, result.autoHidden) };
          }),
        ),
      ),
    [shownId, setIndices, pickerIds, result.autoHidden],
  );
  // A chart's "Hide model" (and its Undo) sets the same list the model picker does.
  const setModelHidden = useCallback(
    (id: string, hide: boolean) =>
      startTransition(() =>
        setIndices((list) =>
          list.map((i) =>
            i.id !== shownId || hiddenIds(i, pickerIds, result.autoHidden).has(id) === hide
              ? i
              : { ...i, ...toggleVisibility(i, id, pickerIds, result.autoHidden) },
          ),
        ),
      ),
    [shownId, setIndices, pickerIds, result.autoHidden],
  );
  // Legacy allowlists are converted when the user changes model visibility.
  // Back to the default view (top scores and cost frontier) after "Show all"; any other choice of models stays the visitor's.
  const defaultModels =
    active.excludeModels?.length === 0 && active.onlyModels === undefined
      ? () => setVisibility({ excludeModels: undefined, onlyModels: undefined })
      : undefined;
  const modelPicker = {
    indexNotes: () => indexNotes(result, snapshot.benchmarks),
    models: pickerModels,
    excluded: excludedIds,
    onToggleModel: toggleModel,
    onShowAllModels: () => setVisibility(SHOW_ALL),
    onHideAllModels: () => setVisibility({ excludeModels: pickerIds, onlyModels: undefined }),
    onShowOnly: (ids: string[]) =>
      setVisibility({ excludeModels: pickerIds.filter((id) => !ids.includes(id)), onlyModels: undefined }),
  };
  const [paretoView, setParetoView] = useScatterView("pareto");
  const topNames = useMemo(() => [...new Set(rankingRows.map((r) => r.model.name))].slice(0, 3), [rankingRows]);
  // After a few real edits, one gentle hint beside Share. Never a pop-up, never twice.
  const [shareHint, setShareHint] = useState(false);
  const edits = useRef({ count: 0, first: active });
  useEffect(() => {
    if (active === edits.current.first || ++edits.current.count !== 4) return;
    const id = requestAnimationFrame(() => {
      try {
        if (!localStorage.getItem("priors:share-hint")) {
          localStorage.setItem("priors:share-hint", "1");
          setShareHint(true);
        }
      } catch {
        /* ignore */
      }
    });
    return () => cancelAnimationFrame(id);
  }, [active]);
  useEffect(() => {
    if (!shareHint) return;
    const off = setTimeout(() => setShareHint(false), 9000);
    return () => clearTimeout(off);
  }, [shareHint]);
  // One event per settled weight change (not highlights, pricing, or visibility toggles).
  const weightsSig = useMemo(
    () =>
      JSON.stringify(
        Object.entries(active.weights)
          .filter(([, w]) => w > 0)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([k, w]) => [k, Math.round(w * 100)]),
      ),
    [active.weights],
  );
  const lastWeights = useRef(weightsSig);
  useEffect(() => {
    if (weightsSig === lastWeights.current) return;
    const count = Object.values(active.weights).filter((w) => w > 0).length;
    const t = setTimeout(() => {
      lastWeights.current = weightsSig;
      track("index_changed", { benchmarks: count });
    }, 4000);
    return () => clearTimeout(t);
  }, [weightsSig, active.weights]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        !e.defaultPrevented &&
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "z" &&
        !e.shiftKey &&
        !(e.target as HTMLElement)?.closest("input:not([type=range]),textarea,[contenteditable=true]")
      ) {
        e.preventDefault();
        undoEdit();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undoEdit]);
  const effortProps = {
    efforts: {
      value: active.efforts ?? DEFAULT_EFFORTS,
      onChange: (efforts: string[]) => update({ ...active, efforts }),
    },
  };
  const metricRanked = useMemo(() => filterEfforts(result.ranked, active.efforts), [result.ranked, active.efforts]);
  const metricEstimated = useMemo(
    () => filterEfforts(result.estimated, active.efforts),
    [result.estimated, active.efforts],
  );
  const tierPlans = withPlansPref(active, plansPref).subscriptionPlans;
  const costRanked = useMemo(
    () => withSpeedTiers(metricRanked, snapshot, active.speedTiers, tierPlans, { chart: "cost" }),
    [metricRanked, snapshot, active.speedTiers, tierPlans],
  );
  const speedRanked = useMemo(
    () => withSpeedTiers(metricRanked, snapshot, active.speedTiers, tierPlans, { chart: "speed" }),
    [metricRanked, snapshot, active.speedTiers, tierPlans],
  );
  const speedTiers = speedTierSettings(snapshot, active.speedTiers, (next) => update({ ...active, speedTiers: next }));
  const releaseProps = {
    releasedAfter: active.releasedAfter,
    onChangeReleased: (v: string) => update({ ...active, releasedAfter: v }),
  };

  // write URL (debounced) when indices change
  const t = useRef<number | null>(null);
  useEffect(() => {
    if (t.current) window.clearTimeout(t.current);
    t.current = window.setTimeout(() => {
      const p = encodeIndices([active, ...indices.filter((i) => i.id !== active.id)], true);
      const url = new URL(window.location.href);
      // The untouched default needs no state: the address stays mypriors.com, and a later visit gets whatever index is newest then.
      url.searchParams.delete("i");
      if (!plain) p.getAll("i").forEach((value) => url.searchParams.append("i", value));
      url.searchParams.delete("date");
      url.search = prettyQuery(url.searchParams);
      if (!leaving() && url.href !== window.location.href) window.history.replaceState(null, "", url.href);
      try {
        localStorage.setItem(FEATURED_EFFORTS_KEY, "1");
        if (plain) {
          localStorage.removeItem("priors:indices");
          return;
        }
        localStorage.setItem("priors:indices", JSON.stringify(p.getAll("i")));
        // A published index is not a mix they made: the ranking flow still starts them at the beginning.
        if (isPristineDefault(active)) return;
        // The saved mix seeds the ranking flow and model pages, which score with the weighted average: the method stays with the builder and its links.
        const encoded = encodeIndex({ ...active, onlyModels: undefined, excludeModels: undefined, scoring: undefined });
        if (encoded.length <= 2048)
          document.cookie = `${PRIORS_MIX_COOKIE}=${encodeURIComponent(encoded)}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
      } catch {
        /* ignore */
      }
    }, 150);
    return () => {
      if (t.current) window.clearTimeout(t.current);
    };
  }, [indices, active, plain]);

  // The one way a ranking changes in place, so a name nobody typed always says what is under it.
  const update = useCallback(
    (c: IndexConfig) =>
      setIndices((list) =>
        list.map((i) =>
          i.id === c.id
            ? renamed(
                snapshot,
                i,
                mixEfforts(i, c),
                list.map((x) => x.name),
              )
            : i,
        ),
      ),
    [setIndices, snapshot],
  );
  /** Puts a new ranking beside the open one, which stays as it is. */
  const openBeside = (c: IndexConfig) => {
    const id = `i${Date.now().toString(36)}`,
      next: FromPage = { ...c, id, page: undefined };
    setIndices((l) => [...l, next]);
    setActiveId(id);
  };
  const backTo = (was: IndexConfig) => {
    const open = indices.find((i) => i.id !== active.id && i.name === was.name && encodeIndex(i) === encodeIndex(was));
    if (!open) return false;
    setIndices((l) => l.filter((i) => i.id !== active.id));
    setActiveId(open.id);
    return true;
  };
  const phone = usePhone(),
    fresh = useNewModels(snapshot.models);
  const scoreAxis = useMemo(() => indexScoreAxis(active), [active]);
  const mixEmpty = !Object.values(active.weights).some((w) => w > 0);
  const highlightState = useMemo(
    () => ({
      items: active.highlight ?? [],
      set: (h: string[]) => update({ ...active, highlight: h.length ? h.slice(0, STAR_CAP) : undefined }),
      models: pickerModels,
      ranked: rankedCount,
      linkIndices: [active, ...indices.filter((i) => i.id !== active.id)],
      curated: active.excludeModels !== undefined || active.onlyModels !== undefined,
      setModelHidden,
    }),
    [active, indices, update, pickerModels, rankedCount, setModelHidden],
  );
  // New mix copies the index you are viewing (weights, filters, highlights), so a variation never starts from a blank mix. It is named for what it holds.
  const add = () => {
    const id = `i${Date.now().toString(36)}`;
    const name = derivedMixName(
      snapshot,
      active,
      indices.map((i) => i.name),
    );
    setIndices((l) => [...l, { ...structuredClone(active), id, name }]);
    setActiveId(id);
    return { id, name };
  };
  // Switch published scores in place, retaining chart settings. A personal mix gets a
  // separate reference instead, so switching back never has to reconstruct its weights.
  const switchScore = (source: "si" | "aa") => {
    const next = source === "si" ? singularityMix() : aaIndexMix(snapshot);
    const current = scoreSource(active);
    if (current === source) return;
    const existing = indices.find((i) => scoreSource(i) === source);
    if (existing) {
      setActiveId(existing.id);
      return;
    }
    if (current && !("page" in active && active.page)) {
      update({ ...active, name: next.name, weights: next.weights });
      return;
    }
    const id = indices.some((i) => i.id === REFERENCE_ID) ? `i${Date.now().toString(36)}` : REFERENCE_ID;
    setIndices((list) => [...list, { ...next, id }]);
    setActiveId(id);
  };
  /** The published indexes not open right now, for the title's menu. */
  const published = useMemo(
    () =>
      canSwitch
        ? [singularityMix(), aaIndexMix(snapshot)]
            .filter((p) => !indices.some((i) => scoreSource(i) === scoreSource(p)))
            .map((p) => ({ ...p, id: `published-${p.id}` }))
        : [],
    [canSwitch, snapshot, indices],
  );
  const addReference = () => switchScore("aa");
  // A mix from your page opens beside the others (or is switched to, when a copy is already open), tied to the page so saving updates it.
  const savedPage = usePageMixes();
  const page = useMemo(
    () => savedPage && { ...savedPage, indices: savedPage.indices.map((i) => onCurrentAA(snapshot, i)) },
    [savedPage, snapshot],
  );
  const openPageMix = (mix: IndexConfig) => {
    if (!page) return;
    const key = tabPageKey(),
      have = openCopyOf(indices, page, mix, key);
    if (have) {
      setActiveId(have.id);
      return;
    }
    const next = openedFromPage(indices, page, mix, key);
    setIndices((l) => [...l, next]);
    setActiveId(next.id);
  };
  const remove = (id: string) => {
    setIndices((l) => {
      const n = l.filter((i) => i.id !== id);
      if (!n.length) n.push(defaultScoreMix(snapshot));
      if (active.id === id) setActiveId(n[0].id);
      return n;
    });
  };

  return {
    snapshot,
    sourceSnapshot,
    comparison,
    movement,
    receiveSnapshot,
    indices,
    active,
    scoring,
    update,
    defaultModels,
    undoEdit,
    canUndo,
    removalToast,
    result,
    versions,
    rankingMode,
    paretoMode,
    rankingRows,
    mixChoice,
    setMixChoice,
    mixOpen,
    openMix,
    pristine,
    strengths,
    palette,
    pickerModels,
    modelPicker,
    paretoView,
    setParetoView,
    topNames,
    pickerIds,
    shareHint,
    setShareHint,
    effortProps,
    metricRanked,
    metricEstimated,
    costRanked,
    speedRanked,
    speedTiers,
    tierPlans,
    releaseProps,
    resetsOn,
    plansPref,
    phone,
    fresh,
    scoreAxis,
    mixEmpty,
    highlightState,
    add,
    openBeside,
    backTo,
    addReference,
    switchScore,
    suggestSI,
    published,
    page,
    openPageMix,
    remove,
    setActiveId,
    notices,
  };
}
export type BuilderModel = ReturnType<typeof useBuilder>;
/** What the charts read: the data page's model, or one index of a profile page (IndexPage builds it). */
export type ChartsModel = Pick<
  BuilderModel,
  | "snapshot"
  | "active"
  | "update"
  | "result"
  | "versions"
  | "metricRanked"
  | "metricEstimated"
  | "costRanked"
  | "speedRanked"
  | "paretoMode"
  | "paretoView"
  | "setParetoView"
  | "speedTiers"
  | "releaseProps"
  | "effortProps"
  | "modelPicker"
  | "plansPref"
  | "resetsOn"
> & { scoring?: IndexConfig; strengths?: BuilderModel["strengths"] };

/** The header, the phone's bar, the footer and everything that floats, around a layout of the data page. */
export function BuilderFrame({ b, className, children }: { b: BuilderModel; className?: string; children: ReactNode }) {
  const { indices, active, pristine, topNames, shareHint, setShareHint, update, snapshot, notices } = b;
  return (
    <ChartPaletteContext.Provider value={b.palette}>
      <div className={className ? `builder min-h-dvh ${className}` : "builder min-h-dvh"}>
        <SiteHeader
          current="builder"
          account={false}
          actions={
            <>
              <ShareCards
                indices={indices}
                active={active}
                top={topNames}
                hint={shareHint}
                onOpen={() => setShareHint(false)}
              />
              <HeaderAuth indices={indices} canPublish={!pristine} />
            </>
          }
        />

        <HighlightContext.Provider value={b.highlightState}>
          <ScoreAxisContext.Provider value={b.scoreAxis}>
            {children}
            <SiteFooter />
          </ScoreAxisContext.Provider>
        </HighlightContext.Provider>
        <SharedChart
          highlight={active.highlight}
          onHighlight={(items) => update({ ...active, highlight: items.length ? items : undefined })}
        />
        <AskPageRemote
          config={active}
          onApply={update}
          openBeside={b.openBeside}
          backTo={b.backTo}
          date={snapshot.date}
          snapshot={snapshot}
          rows={b.rankingRows}
          pool={b.pickerIds}
          autoHidden={b.result.autoHidden}
          names={indices.map((i) => i.name)}
          openMix={b.openMix}
        />
        {notices && <VersionNotices benchmarks={snapshot.benchmarks} builder={notices} page={OWN_PAGE} />}
      </div>
    </ChartPaletteContext.Provider>
  );
}

/** The ranking's title: the mix's name, which opens the mix menu, and the one-time pointer to it. */
export function MixTitle({ b, className = "text-[26px] leading-tight" }: { b: BuilderModel; className?: string }) {
  const [tip, closeTip] = useIndexTip(b.suggestSI);
  return (
    <div className="relative">
      <h1 className={className}>
        <MixMenu
          onOpen={closeTip}
          snapshot={b.snapshot}
          indices={b.indices}
          active={b.active}
          published={b.published}
          onPublished={(i) => b.switchScore(scoreSource(i)!)}
          mixOpen={b.mixOpen}
          openMix={b.openMix}
          onSelect={b.setActiveId}
          onAdd={b.add}
          onRename={(id, name) => b.update({ ...b.indices.find((i) => i.id === id)!, name })}
          onRemove={b.remove}
          page={b.page}
          onOpenPage={b.openPageMix}
        />
      </h1>
      {tip && <IndexTip name={SI_NAME} onTry={() => b.switchScore("si")} onClose={closeTip} />}
    </div>
  );
}

/** The leaderboard's own settings. `columns` off leaves the cost and time switch out, for a layout that always shows them. */
export function RankingSettings({ b, columns = true }: { b: BuilderModel; columns?: boolean }) {
  const { active, update } = b;
  return (
    <ChartSettings
      label="Ranking"
      taskColumns={
        columns
          ? { value: !!active.taskColumns, onChange: (on) => update({ ...active, taskColumns: on || undefined }) }
          : undefined
      }
      efforts={{
        value: active.rankingEfforts ?? [...EFFORT_CHOICES],
        onChange: (rankingEfforts) => update({ ...active, rankingEfforts }),
        withMode: true,
      }}
      mode={b.rankingMode}
      onChange={(rankingVariants) => update({ ...active, rankingVariants })}
      {...b.releaseProps}
      {...b.modelPicker}
    />
  );
}

/** Where a leaderboard row goes: the model's page. */
export const rankingHref = (b: BuilderModel) => (r: RankedVariant) =>
  `/models/${encodeURIComponent(r.model.id)}${publishedSI(b.active) ? "?r=si" : isAAWeights(b.active) ? "?r=aa" : ""}`;

/** The leaderboard, wired to the mix. A layout may change its heading line, its length or how its rows are drawn. */
export function Leaderboard({ b, ...props }: { b: BuilderModel } & Partial<ComponentProps<typeof Rankings>>) {
  const { snapshot, active, mixOpen, openMix, rankingMode, comparison } = b;
  const result = comparison.original ?? b.result;
  const rows = comparison.original ? rankingRowsOf(result.ranked, active) : b.rankingRows;
  return (
    <Rankings
      anchor="rankings"
      previewing={!!comparison.original}
      imageTitle={active.name}
      fresh={b.fresh}
      empty={b.mixEmpty ? "Your mix is empty. Add a benchmark to rank models." : undefined}
      limit={b.phone ? 10 : 20}
      title={<MixTitle b={b} />}
      subtitle={
        <div className="builder-source">
          <SourceLine snapshot={snapshot} config={comparison.original?.config ?? active} />
          {!mixOpen && (
            <button type="button" className="builder-change hit" onClick={openMix}>
              Change the mix
            </button>
          )}
        </div>
      }
      task={indexTask(
        snapshot,
        comparison.original ? { ...result.config, taskColumns: active.taskColumns } : active,
        rankingMode === "all",
        result.ranked,
      )}
      actions={<RankingSettings b={b} />}
      href={rankingHref(b)}
      ranked={rows}
      labs={snapshot.labs}
      showEffort={rankingMode === "all"}
      {...props}
    />
  );
}

/** Score against cost per task, with its settings. */
export function CostChart({
  b,
  height,
  titleClass = "text-[22px]",
}: {
  b: ChartsModel;
  height?: number;
  titleClass?: string;
}) {
  const { snapshot, active, update, result, costRanked, paretoMode, paretoView, setParetoView, plansPref, resetsOn } =
    b;
  return (
    <ParetoChart
      everyVersion={b.versions}
      formulaInputs={formulaInputs(snapshot, result.ranked, result.timeSource)}
      basis={effectiveBasis(active.costBasis, hasSubscriptionPrices(snapshot))}
      description={costDescription(
        result.costSource,
        effectiveBasis(active.costBasis, hasSubscriptionPrices(snapshot)),
      )}
      anchor="cost"
      ranked={costRanked}
      mode={paretoMode}
      labs={snapshot.labs}
      view={paretoView}
      onView={setParetoView}
      height={height}
      title={
        <h2 className={titleClass}>
          {effectiveBasis(active.costBasis, hasSubscriptionPrices(snapshot)) === "subscription"
            ? "Score vs subscription cost per task"
            : "Score vs cost per task"}
        </h2>
      }
      actions={(barModels) => (
        <ChartSettings
          anchor="cost"
          defaultScale="log"
          dataSource={{
            value: result.costSource,
            options: () => taskMetricOptions(snapshot, "cost"),
            onChange: (costSource) => update({ ...active, costSource }),
          }}
          pricing={() => ({
            freeTiers: freeTierSettings(snapshot, active.freeTiers, (freeTiers) => update({ ...active, freeTiers })),
            planReading: planReadingSettings(snapshot, active.planReading, (planReading) =>
              update({ ...active, planReading }),
            ),
            costBasis: hasSubscriptionPrices(snapshot)
              ? {
                  value: effectiveBasis(active.costBasis),
                  onChange: (basis) => update({ ...active, costBasis: basis === "subscription" ? undefined : basis }),
                }
              : undefined,
            planResets: planResetsProps(snapshot, active, resetsOn, (p) => update({ ...active, ...p })),
            subscriptionPlans: planPicker(snapshot, active, plansPref, (subscriptionPlans) =>
              update({ ...active, subscriptionPlans }),
            ),
          })}
          speedTiers={b.speedTiers}
          label="Pareto"
          mode={paretoMode}
          onChange={(paretoVariants) => update({ ...active, paretoVariants })}
          view={paretoView}
          onView={setParetoView}
          {...b.releaseProps}
          {...b.effortProps}
          {...b.modelPicker}
          {...(barModels ?? {})}
        />
      )}
    />
  );
}

/** The mix editor's head, sliders, benchmark search and calculation settings. Closed, only the settings dialog stays mounted: it holds the check for newer data. */
export function MixEditor({
  b,
  onHide,
  closeButton,
}: {
  b: BuilderModel;
  onHide?: () => void;
  /** A panel over or beside the page closes from its corner, where Undo and Clear all cannot push the button around, instead of a Hide link. */ closeButton?: boolean;
}) {
  const { snapshot, sourceSnapshot, indices, active, update, result, mixOpen, mixEmpty, canUndo, undoEdit } = b;
  const hide = onHide ?? (() => b.setMixChoice(false));
  return (
    <>
      {mixOpen && (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 mb-1">
            <h2 className="text-[22px]">Your mix</h2>
            <span className="flex items-baseline gap-3 text-[12px]">
              {!closeButton && (
                <button type="button" className="hit text-ink-2 hover:text-ink" onClick={hide}>
                  Hide
                </button>
              )}
              {canUndo && (
                <button type="button" className="hit text-indigo hover:underline" onClick={undoEdit}>
                  Undo
                </button>
              )}
              {!mixEmpty && (
                <button
                  type="button"
                  className="hit text-ink-2 hover:text-ink"
                  onClick={() => update({ ...active, weights: {}, required: [], optional: undefined })}
                >
                  Clear all
                </button>
              )}
              {closeButton && (
                <button
                  type="button"
                  className="mix-close"
                  aria-label="Close your mix"
                  title="Close (Esc)"
                  onClick={hide}
                >
                  <IconX size={18} stroke={1.75} aria-hidden="true" />
                </button>
              )}
            </span>
            {b.comparison.control}
          </div>
          <p className="cap mb-1">
            {result.benchmarks.length} benchmark{result.benchmarks.length === 1 ? "" : "s"} ·{" "}
            {new Set(result.ranked.map((r) => r.model.id)).size} models
            <span className="sm:hidden"> · data as of {snapshot.date}</span>
          </p>
          {indices.length === 1 && !isAAWeights(active) && !publishedSI(active) && (
            <button type="button" onClick={b.addReference} className="cap block underline underline-offset-2 mb-1">
              {REFERENCE_LABEL}
            </button>
          )}
          {!isAAWeights(active) && !publishedSI(active) && indexNote(active, "yours") ? (
            <p className="cap mb-4 text-ink-2">{indexNote(active, "yours")}</p>
          ) : (
            <div className="mb-4" />
          )}
          <WeightsPanel
            snapshot={snapshot}
            config={active}
            result={result}
            onAdjustStart={b.movement.begin}
            onChange={(c) => {
              b.movement.record(c);
              update(c);
            }}
          />
          <p className="cap mt-3">
            Or{" "}
            <Link
              href="/rank"
              className="underline underline-offset-2 hover:text-ink"
              transitionTypes={["nav-forward"]}
            >
              rank a few models
            </Link>{" "}
            and let Priors fit the weights.
          </p>
        </>
      )}
      <CalculationSettings trigger={mixOpen} config={active} result={result} snapshot={snapshot} onChange={update}>
        {(visible) => <SourceStatus snapshot={sourceSnapshot} onSnapshot={b.receiveSnapshot} open visible={visible} />}
      </CalculationSettings>
    </>
  );
}

/** Under the ranking, when today's leading models are off it because too few of its benchmarks have tested them: who, and the way to have them in. */
function LeadersLeftOut({ b }: { b: BuilderModel }) {
  const { snapshot, result, active } = b;
  const left = useMemo(
    () => leadersLeftOut(snapshot, result, b.modelPicker.excluded),
    [snapshot, result, b.modelPicker.excluded],
  );
  if (!left.length) return null;
  const names = left.slice(0, left.length > 3 ? 2 : 3).map((m) => m.name),
    more = left.length - names.length,
    all = more ? [...names, `${more} more`] : names;
  return (
    <p className="cap dp-near">
      {all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all[all.length - 1]} are` : `${all[0]} is`} not ranked:
      too few of these benchmarks have tested {left.length > 1 ? "them" : "it"}.{" "}
      <button
        type="button"
        className="hit underline underline-offset-2 hover:text-ink"
        onClick={() => b.update(withLeaders(snapshot, active, result))}
      >
        Include {left.length > 1 ? "them" : "it"}
      </button>
    </p>
  );
}

/** Under the ranking, while the default view keeps to the top scores and the cost frontier: how many it shows, and the way to all of them. */
function NearFrontier({ b }: { b: BuilderModel }) {
  const shown = new Set(b.rankingRows.map((r) => r.model.id)).size,
    hidden = b.result.autoHidden.length;
  if (hidden)
    return (
      <p className="cap dp-near">
        {shown} models
        {b.result.ranked.some((r) => r.costUsd != null) && !b.active.highlight?.length
          ? ", the best by score and by cost"
          : " shown"}
        .{" "}
        <button
          type="button"
          className="hit underline underline-offset-2 hover:text-ink"
          onClick={b.modelPicker.onShowAllModels}
        >
          Show all {shown + hidden}
        </button>
      </p>
    );
  if (b.defaultModels)
    return (
      <p className="cap dp-near">
        <button type="button" className="hit underline underline-offset-2 hover:text-ink" onClick={b.defaultModels}>
          Show default models
        </button>
      </p>
    );
  return null;
}

function BuilderCharts({ b, height }: { b: ChartsModel; height: number }) {
  // Let the ranking paint before mounting the chart controls and drawing the plot.
  const [charts, setCharts] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => startTransition(() => setCharts(true)));
    return () => cancelAnimationFrame(frame);
  }, []);
  return charts ? <ChartTabs clientOnly b={b} height={height} /> : <ChartSkeleton />;
}

/** The data page: the ranking as upright columns, then one chart at a time under its name, with the mix in a drawer. */
export function Builder({ snapshot: base, initialIndices }: { snapshot: Snapshot; initialIndices: IndexConfig[] }) {
  const b = useBuilder(base, initialIndices);
  const wide = useMedia("(min-width: 1024px)");
  return (
    <BuilderFrame b={b} className={b.mixOpen ? (wide ? "mix-beside" : "mix-sheet-open") : undefined}>
      <main className="dp-main">
        <section className="dp-board">
          <RankMovement.Provider value={b.comparison.original ? null : b.movement.value}>
            <Leaderboard b={b} list={RankColumns} limit={20} />
          </RankMovement.Provider>
          <div className="cap dp-under">
            {!b.comparison.original && (
              <>
                <LeadersLeftOut b={b} />
                <NearFrontier b={b} />
              </>
            )}
          </div>
        </section>
        <BuilderCharts b={b} height={wide ? 580 : 420} />
        <MixDrawer b={b} wide={wide} />
        {b.removalToast}
      </main>
    </BuilderFrame>
  );
}
