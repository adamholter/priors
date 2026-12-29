"use client";
import { usePlanResetsOn, withResetsPref } from "@/lib/plan-resets-pref";
import { useAdjustedSnapshot, useSubscriptionPlansPref, withPlansPref } from "@/lib/subscription-plans-pref";
import { AskPageRemote } from "../ask/AskPageRemote";
import { VersionNotices, type PageNotices } from "../VersionNotices";
import { upgradeIndex } from "@/lib/version-notices";
import { Fragment, startTransition, useCallback, useEffect, useMemo, useOptimistic, useState } from "react";
import type { Snapshot } from "@/data/types";
import { computeIndex, PAGE_VIEW, rankingRows, type IndexConfig } from "@/engine";
import { indexNote } from "@/lib/default-index";
import { encodeIndices, PAGE_KEY, pageRef, prettyQuery } from "@/lib/url";
import { mixTiles } from "../MixTiles";
import { pageRef as refForPage, threeDUrl } from "@/lib/compare-ref";
import { useTripleD } from "@/lib/use-triple-d";
import { everyVersion } from "@/lib/model-lineage";
import { authEnabled } from "@/app/providers";
import { PageSettings } from "./PageEditor";
import { AddSection, Autosave, OwnerProbe, PageTabs, SECTION_KINDS, SectionFrame, type SaveState } from "./PageEdit";
import { findTab, sectionTab, tabKey, tabSections } from "@/lib/page-layout";
import { presetOf, presetStyle, resolveAccent, resolvePreset } from "@/lib/page-presets";
import { useTheme } from "../Theme";
import { ChartPaletteContext, paletteFor } from "../chart/echarts";
import { viewParam } from "@/lib/highlight-link";
import { drawSection, EditedSection, type SectionPage } from "./PageSection";
import { SectionsContext } from "./section-text";
import { CHART_KINDS } from "./ProfileCharts";
import { PageHeader } from "./PageHeader";
import { PageFooter } from "./PageFooter";
import { PageMasthead } from "./PageMasthead";
import { PublishedBanner, VisitorBanner } from "./PageBanners";
import { EditBar } from "./EditBar";
import { useProfileEdits } from "./use-profile-edits";
import { perIndex, sameButName, sanitizeCss, type Profile, type Section } from "./profile";
import "./page-themes.css";
import { VIA_KEY } from "@/lib/share";
import { useNewModels } from "@/lib/seen-models";
import { bannerSrc } from "@/lib/avatar";
import { useBuilderSize, useMedia } from "../builder-size";
import { resolveProfileChart } from "@/lib/profile-chart";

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
  // Edit mode: the owner edits the page in place; changes autosave.
  const [editing, setEditing] = useState(false);
  const { p, setP, setSavedPage, savedPage, change, canUndo, undo, pageSections, patchSection, ...edits } =
    useProfileEdits(profile, editing);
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
    [p.handle, setP, setSavedPage],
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
  const shownSections = tabSections(pageSections, p.indices, active?.id);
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
  const editIndex = useCallback(
    (id: string, to: (now: IndexConfig) => Partial<IndexConfig>) =>
      // While editing, index tweaks (effort mode, filters, hidden models, highlights) are page edits; otherwise they stay local to this visit.
      (editing ? change : setP)((now) => ({
        ...now,
        indices: now.indices.map((i) => (i.id === id ? { ...i, ...to(i) } : i)),
      })),
    [editing, change, setP],
  );
  const sectionPage = useMemo<SectionPage>(
    () => ({
      indices: drawn,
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
      editIndex,
      patchSection,
    }),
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
      editIndex,
      patchSection,
    ],
  );
  /** What a section added now is about. */
  const newSection = { indexId: active?.id, benchmarkId: activeResult?.benchmarks[0]?.benchmark.id };
  const drawEdited = useCallback((s: Section) => drawSection(sectionPage, s), [sectionPage]);
  const share = active && {
    indices: p.indices,
    active,
    profile: p,
    pageUrl: pageUrl.toString(),
    defaultDesign: p.theme?.cardDesign,
    top: topNames,
    pageTheme: p.theme?.preset,
  };
  return (
    <ChartPaletteContext.Provider value={palette}>
      <div
        className={`page-root min-h-screen ${editing ? "is-editing" : ""}`}
        data-dark={preset.dark || undefined}
        data-family={preset.family ?? "priors"}
        style={presetStyle(preset, accent) as React.CSSProperties}
      >
        {customCss && <style>{customCss}</style>}
        <PageHeader
          handle={p.handle}
          surface={surface}
          share={share}
          isOwner={isOwner}
          editing={editing}
          compareHref={compareHref}
          builderHref={builderHref}
          settingsNote={settingsNote}
          onBuilder={keepPageKey}
          onEdit={toggleEditing}
          onSettings={openSettings}
        />
        {authEnabled && <OwnerProbe handle={p.handle} onOwner={onOwner} />}
        {editing && <Autosave profile={p} onState={setSaveState} />}
        {editing && (
          <EditBar
            saveState={saveState}
            canUndo={canUndo}
            onUndo={undo}
            onSettings={() => setSettingsOpen(true)}
            onDone={() => {
              toggleEditing();
              setSettingsOpen(false);
            }}
          />
        )}
        <PageSettings
          profile={p}
          set={(patch) => change((now) => ({ ...now, ...patch }))}
          open={editing && settingsOpen}
          onClose={() => setSettingsOpen(false)}
        />

        {!viewer?.owner && !edit && <VisitorBanner name={p.displayName} surface={surface} />}
        {viewer?.published && <PublishedBanner handle={p.handle} surface={surface} share={share} />}
        {p.bannerUrl && (
          <div className="page-banner-frame">
            <img {...bannerSrc(p.bannerUrl)} alt="" className="page-banner" />
          </div>
        )}
        <main
          className={`page-main max-w-[1784px] mx-auto px-4 sm:px-8 grid grid-cols-[minmax(0,1fr)] gap-11 sm:gap-16 ${p.bannerUrl ? "pb-12" : "py-5 sm:py-12"}`}
        >
          <PageMasthead profile={p} surface={surface} accent={accent} editing={editing} change={change} />

          {p.indices.length > 1 && active && (
            <PageTabs
              indices={p.indices}
              activeId={shownTab ?? active.id}
              accent={accent}
              editing={editing}
              note={indexNote(active, p.displayName) || undefined}
              onSelect={openTab}
              onRename={(id, name) => edits.patchIndex(id, { name })}
              onMove={edits.moveIndex}
              onRemove={(id) => {
                const next = edits.dropIndex(id);
                if (next) setTab(next);
              }}
            />
          )}

          <SectionsContext.Provider value={pageSections}>
            {shownSections
              .filter((s) => editing || !s.hidden)
              .map((s, i, list) => {
                if (!editing) {
                  if (!CHART_KINDS.has(s.kind)) return drawSection(sectionPage, s);
                  // A visitor sees an index's charts as one block of tabs, where its first chart section sits.
                  const tab = sectionTab(s, p.indices),
                    group = list.filter((x) => CHART_KINDS.has(x.kind) && sectionTab(x, p.indices) === tab);
                  return group[0] === s
                    ? drawSection(sectionPage, s, { sections: group, resolve: resolveChart })
                    : null;
                }
                const at = pageSections.indexOf(s);
                return (
                  <Fragment key={s.id}>
                    <AddSection onAdd={(kind) => edits.addSection(kind, at, newSection)} />
                    <SectionFrame
                      section={s}
                      index={i}
                      count={list.length}
                      label={SECTION_KINDS.find((k) => k.kind === s.kind)?.label ?? s.kind}
                      onMove={(to) => edits.moveSection(at, pageSections.indexOf(list[to]))}
                      onDrop={(from) => edits.moveSection(pageSections.indexOf(list[from]), at)}
                      onPatch={(change) => patchSection(s.id, change)}
                      onRemove={() => edits.setSections(pageSections.filter((x) => x.id !== s.id))}
                    >
                      <EditedSection section={s} draw={drawEdited} />
                    </SectionFrame>
                  </Fragment>
                );
              })}
            {editing && <AddSection onAdd={(kind) => edits.addSection(kind, pageSections.length, newSection)} />}
          </SectionsContext.Provider>

          <PageFooter
            owner={!!viewer?.owner}
            indexName={active?.name}
            mix={footerMix}
            date={snapshot.date}
            sources={footerSources}
          />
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
