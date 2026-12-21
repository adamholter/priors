"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentType } from "react";
import {
  IconArrowBackUp, IconArrowsLeftRight, IconArrowsSort, IconBox, IconBuilding, IconChartBar, IconCoin, IconCompass, IconCube, IconHeart, IconListCheck, IconLock,
  IconMathFunction, IconMessageReport, IconMoon, IconRefresh, IconScale, IconSearch, IconSitemap, IconSun, IconTool, IconTrophy, IconUser,
} from "@tabler/icons-react";
import { LabLogo } from "./LabLogo";
import { useLabColor } from "./chart/echarts";
import { useTheme } from "./Theme";
import { labPath } from "@/lib/lab-path";
import { benchmarkPath } from "@/lib/benchmark-slug";
import { latinLayout, searchNames, siteQuery } from "@/lib/site-search";
import { track } from "@/lib/analytics";

/**
 * The header's universal search (from Faye Quepeerzade's header mockups, November 2026): one box for models, benchmarks, published pages,
 * plans, pages and the sections people look for inside them, and a few actions. Every header's trigger opens the one palette the root
 * layout mounts (`SiteSearchHost`), as do ⌘K and Ctrl+K anywhere. All but the pages come from /api/search, fetched the first time it opens.
 */
const OPEN = "priors:search";
export const openSiteSearch = () => window.dispatchEvent(new Event(OPEN));

type Icon = ComponentType<{ size?: number; stroke?: number; className?: string; "aria-hidden"?: boolean | "true" }>;
interface Hit { key: string; group: "Models" | "Labs" | "Benchmarks" | "People" | "Plans" | "Pages" | "Actions"; label: string; meta?: string; model?: Index["models"][number]; icon: Icon; run: () => void }
interface Index { models: { id: string; name: string; lab: string; labId?: string; rank?: number; score?: number; old?: true; aka: string[] }[]; benchmarks: { id: string; name: string; short?: string; category: string }[]; labs?: { id: string; name: string; color?: string; rank?: number; aka: string[] }[]; profiles?: { handle: string; name: string; aka?: string[] }[]; plans?: { seller: string; sellerName: string; plan: string }[] }

const PAGES: { href: string; label: string; icon: Icon; aka?: string }[] = [
  { href: "/builder", label: "Data", icon: IconChartBar, aka: "rankings charts" }, { href: "/models", label: "Models", icon: IconCube }, { href: "/labs", label: "Labs", icon: IconBuilding, aka: "companies makers" }, { href: "/benchmarks", label: "Benchmarks", icon: IconListCheck },
  { href: "/explore", label: "Explore", icon: IconCompass, aka: "published rankings" }, { href: "/rank", label: "Rank models", icon: IconArrowsSort, aka: "new mix priors" },
  { href: "/subsidies", label: "Plan subsidies", icon: IconCoin, aka: "subscription plans price best value per dollar subs" }, { href: "/subsidies#resets", label: "Limit resets", icon: IconRefresh, aka: "reset rate limits refill early weekly" }, { href: "/sitemap", label: "Sitemap", icon: IconSitemap, aka: "all pages" },
  { href: "/compare", label: "Compare rankings", icon: IconArrowsLeftRight }, { href: "/priorsbench", label: "PriorsBench", icon: IconTrophy },
  { href: "/tools", label: "Tools (MCP)", icon: IconTool, aka: "cli agent skill import export api" }, { href: "/3d", label: "3D view", icon: IconBox }, { href: "/methods/scoring", label: "How scores work", icon: IconMathFunction, aka: "methodology" },
  { href: "/benchmarks/methodology", label: "Benchmark quality", icon: IconScale }, { href: "/benchmarks/methodology#cost", label: "How cost per task is measured", icon: IconScale, aka: "price token" },
  { href: "/methods/scoring#irt", label: "IRT ability scoring", icon: IconMathFunction, aka: "item response theory" }, { href: "/methods/scoring#eci", label: "ECI-style scoring", icon: IconMathFunction, aka: "epoch capabilities" },
  { href: "/tools#mcp", label: "MCP server", icon: IconTool, aka: "claude code connect agent" }, { href: "/tools#cli", label: "CLI", icon: IconTool, aka: "command line terminal install" }, { href: "/tools#skill", label: "Agent skill", icon: IconTool, aka: "skill.md codex" },
  { href: "/tools#import", label: "Import a benchmark", icon: IconTool, aka: "add upload own" }, { href: "/tools#export", label: "Export data", icon: IconTool, aka: "download csv json api snapshot" }, { href: "/cli#rest", label: "HTTP API", icon: IconTool, aka: "rest endpoint json" }, { href: "/request", label: "Report or request", icon: IconMessageReport, aka: "bug feedback" }, { href: "/privacy", label: "Privacy", icon: IconLock },
];

function prepare(index: Index) {
  return {
    colors: new Map(index.labs?.map((l) => [l.id, l.color])),
    models: index.models.map((m) => ({ ...m, names: searchNames(m.name, ...m.aka) })),
    labs: index.labs?.map((l) => ({ ...l, names: searchNames(l.name, ...l.aka) })),
    benchmarks: index.benchmarks.map((b) => ({ ...b, names: searchNames(b.name, b.short, b.id) })),
    profiles: (index.profiles ?? []).map((p) => ({ ...p, names: searchNames(p.name, p.handle, ...(p.aka ?? [])) })),
    plans: (index.plans ?? []).map((p) => ({ ...p, names: searchNames(p.plan, `${p.sellerName} ${p.plan}`) })),
  };
}

/** The trigger in every header: a search field on wide screens, an icon below that. */
export function SiteSearchButton({ wide = false }: { wide?: boolean }) {
  const mac = useSyncExternalStore(() => () => {}, () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent), () => true);
  if (!wide) return <button type="button" onClick={openSiteSearch} aria-label="Search models, benchmarks and pages" title={`Search (${mac ? "⌘" : "Ctrl+"}K)`}
    className="icon-btn inline-flex items-center justify-center"><IconSearch size={18} stroke={1.6} aria-hidden="true" /></button>;
  return <button type="button" onClick={openSiteSearch} aria-label="Search models, benchmarks and pages"
    className="site-search-trigger inline-flex items-center gap-2 h-8 w-full pl-2.5 pr-1.5 rounded-md border hairline bg-white text-[13px] text-grey hover:border-ink">
    <IconSearch size={15} stroke={1.75} aria-hidden="true" /><span className="flex-1 min-w-0 text-left truncate">Search models, benchmarks, pages</span>
    <kbd className="cap px-1.5 py-0.5 rounded border hairline">{mac ? "⌘K" : "Ctrl K"}</kbd>
  </button>;
}

/** The palette, mounted once by the root layout. */
export function SiteSearchHost() {
  const router = useRouter(), labColor = useLabColor(), { dark, setMode } = useTheme();
  const [open, setOpen] = useState(false), [q, setQ] = useState(""), [at, setAt] = useState(0), [index, setIndex] = useState<ReturnType<typeof prepare> | null>(null), [failed, setFailed] = useState(false);
  const input = useRef<HTMLInputElement>(null), list = useRef<HTMLDivElement>(null), loading = useRef(false), lastQuery = useRef("");
  useEffect(() => {
    const show = () => { setFailed(false); lastQuery.current = ""; setOpen(true); setQ(""); setAt(0); };
    const key = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); if (open) setOpen(false); else show(); } };
    window.addEventListener(OPEN, show); window.addEventListener("keydown", key);
    return () => { window.removeEventListener(OPEN, show); window.removeEventListener("keydown", key); };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    track("site_search_opened", {});
    requestAnimationFrame(() => input.current?.focus());
  }, [open]);
  useEffect(() => {
    if (!open || index || loading.current) return;
    loading.current = true;
    fetch("/api/search").then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((d: Index) => setIndex(prepare(d))).catch(() => setFailed(true)).finally(() => { loading.current = false; });
  }, [open, index]);
  // A section on the page already open: setting the hash scrolls to it and tells the page (a push alone sends no hashchange).
  const go = (href: string) => () => { setOpen(false); const [path, hash] = href.split("#"); if (hash && path === location.pathname + location.search) location.hash = hash; else router.push(href as "/"); };
  const hits = useMemo((): Hit[] & { loose?: boolean } => {
    const query = q.trim();
    const find = (match: ReturnType<typeof siteQuery>): Hit[] => {
    const out: Hit[] = [];
    const ranked = <T,>(items: T[], score: (x: T) => number, tie: (a: T, b: T) => number) => items.map((x) => [x, score(x)] as const).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1] || tie(a[0], b[0])).map(([x]) => x);
    const models = index ? (query ? ranked(index.models, (m) => match(m.names), (a, b) => (a.old ? 1 : 0) - (b.old ? 1 : 0) || (a.rank ?? 1e4) - (b.rank ?? 1e4)) : index.models.filter((m) => m.rank).sort((a, b) => a.rank! - b.rank!)).slice(0, query ? 6 : 4) : [];
    for (const m of models) out.push({ key: `m:${m.id}`, group: "Models", label: m.name, model: m, icon: IconCube, run: go(`/models/${encodeURIComponent(m.id)}`) });
    if (index?.labs && query) for (const l of ranked(index.labs, (l) => match(l.names), (a, b) => (a.rank ?? 1e4) - (b.rank ?? 1e4)).slice(0, 3)) out.push({ key: `l:${l.id}`, group: "Labs", label: l.name, meta: l.rank ? `#${l.rank}` : undefined, icon: IconBuilding, run: go(labPath(l.id)) });
    if (index && query) for (const b of ranked(index.benchmarks, (b) => match(b.names), (a, b) => a.name.length - b.name.length).slice(0, 5)) out.push({ key: `b:${b.id}`, group: "Benchmarks", label: b.name, meta: b.category, icon: IconChartBar, run: go(benchmarkPath(b.id)) });
    if (index && query) for (const p of ranked(index.profiles, (p) => match(p.names), (a, b) => a.name.length - b.name.length).slice(0, 3)) out.push({ key: `u:${p.handle}`, group: "People", label: p.name, meta: `@${p.handle}`, icon: IconUser, run: go(`/${p.handle}`) });
    if (index && query) for (const p of ranked(index.plans, (p) => match(p.names), (a, b) => a.plan.length - b.plan.length).slice(0, 3)) out.push({ key: `s:${p.plan}`, group: "Plans", label: p.plan, meta: p.sellerName, icon: IconCoin, run: go(`/subsidies?seller=${encodeURIComponent(p.seller)}&plan=${encodeURIComponent(p.plan)}`) });
    for (const p of (query ? ranked(PAGES, (p) => match(searchNames(p.label, p.aka, p.aka && `${p.label} ${p.aka}`)), () => 0) : PAGES.slice(0, 5)).slice(0, query ? 4 : 5)) out.push({ key: `p:${p.href}`, group: "Pages", label: p.label, icon: p.icon, run: go(p.href) });
    const actions: Hit[] = [
      { key: "a:theme", group: "Actions", label: dark ? "Switch to light mode" : "Switch to dark mode", icon: dark ? IconSun : IconMoon, run: () => { setMode(dark ? "light" : "dark"); setOpen(false); } },
      { key: "a:support", group: "Actions", label: "Support Priors", icon: IconHeart, run: () => { track("support_clicked", { from: "search" }); go("/support")(); } },
      { key: "a:report", group: "Actions", label: "Report a bug or request a benchmark", icon: IconMessageReport, run: go("/request") },
    ];
    out.push(...(query ? actions.filter((a) => match(searchNames(a.label, a.key === "a:theme" ? "theme dark light mode" : a.key === "a:support" ? "donate support" : "bug report request feedback"))) : actions));
    return out;
    };
    // The exact pass first, then the query as typed on a Russian keyboard by mistake ("куыу" is "rese"), then a typo pass, each only
    // when nothing but actions matched.
    const found = (h: Hit[]) => h.some((x) => x.group !== "Actions");
    const strict = find(siteQuery(query));
    if (!query || found(strict)) return strict;
    const latin = latinLayout(query), swapped = latin !== query ? find(siteQuery(latin)) : [];
    if (found(swapped)) return swapped;
    return Object.assign(find(siteQuery(latin, { loose: true })), { loose: true });
  }, [q, index, dark, setMode]); // eslint-disable-line react-hooks/exhaustive-deps
  // Log settled search queries (and zero-result queries) once the search index is ready.
  useEffect(() => {
    const trimmed = q.trim();
    if (!open || !index || trimmed.length < 2) return;
    const normQ = trimmed.toLowerCase().slice(0, 80);
    if (normQ === lastQuery.current) return;
    const t = window.setTimeout(() => {
      lastQuery.current = normQ;
      track("site_search_query", { query: normQ, results: hits.length, zero_results: hits.length === 0, ...(hits.loose && { typo_match: true }) });
    }, 900);
    return () => window.clearTimeout(t);
  }, [open, index, q, hits.length, hits.loose]);
  useEffect(() => { list.current?.querySelector(`[data-i="${at}"]`)?.scrollIntoView({ block: "nearest" }); }, [at]);
  if (!open) return null;
  const pickHit = (h: Hit) => {
    const trimmed = q.trim();
    if (index && trimmed.length >= 2) {
      const normQ = trimmed.toLowerCase().slice(0, 80);
      lastQuery.current = normQ;
      track("site_search_query", { query: normQ, results: hits.length, zero_results: false, picked: h.group });
    }
    h.run();
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); setOpen(false); }
    else if (e.key === "ArrowDown" && hits.length) { e.preventDefault(); setAt((i) => Math.min(hits.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setAt((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter" && hits[at]) { e.preventDefault(); pickHit(hits[at]); }
  };
  const scores = hits.some((h) => h.model?.score != null);
  return <div className="fixed inset-0 z-[90] grid justify-items-center items-start pt-[10vh] px-3 bg-[color-mix(in_srgb,var(--ink)_18%,transparent)]" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
    <div role="dialog" aria-modal="true" aria-label="Search Priors" className="site-search min-w-0 w-full max-w-[640px] bg-white border hairline rounded-xl shadow-[0_24px_60px_-20px_var(--shadow)] overflow-hidden" onKeyDown={onKey}>
      <div className="flex items-center gap-2.5 px-4 h-[52px] border-b hairline">
        <IconSearch size={18} stroke={1.75} aria-hidden="true" className="text-grey shrink-0" />
        <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setAt(0); }} placeholder="Search models, benchmarks, pages" aria-label="Search" role="combobox" aria-expanded="true" aria-controls="site-search-results"
          aria-activedescendant={hits[at] ? `site-search-${at}` : undefined} className="flex-1 min-w-0 bg-transparent text-[15px] text-ink placeholder:text-grey" style={{ outline: "none", boxShadow: "none" }} autoComplete="off" spellCheck={false} />
        <button type="button" className="cap px-1.5 py-0.5 rounded border hairline hover:text-ink" onClick={() => setOpen(false)}>esc</button>
      </div>
      <div ref={list} id="site-search-results" role="listbox" aria-label="Results" className="max-h-[min(60vh,460px)] overflow-y-auto p-1.5">
        {!index && !failed && <p className="cap px-3 py-2">Loading models and benchmarks…</p>}
        {failed && <p className="cap px-3 py-2">Models and benchmarks could not load; pages and actions still work.</p>}
        {index && q.trim() && !hits.length && <p className="text-[13px] text-ink-2 px-3 py-3">Nothing matches “{q.trim()}”.</p>}
        {hits.map((h, i) => {
          const m = h.model, id = m?.labId ?? m?.lab, color = id && index?.colors.get(id);
          const head = h.group !== hits[i - 1]?.group ? (<p key={`g:${h.group}`} className="cap flex justify-between px-3 pt-2.5 pb-1">{h.group === "Models" && !q.trim() ? "Top models" : h.group}{scores && h.group === "Models" && <span className="mr-6 sm:mr-[124px]">Score</span>}</p>) : null;
          return [head, <button key={h.key} id={`site-search-${i}`} data-i={i} type="button" role="option" aria-selected={i === at} onMouseMove={() => setAt(i)} onClick={() => pickHit(h)}
            className={`flex w-full items-center gap-2.5 px-3 py-2 rounded-md text-left text-[14px] ${i === at ? "bg-hair-2 text-ink" : "text-ink-2"}`}>
            {m && id ? <LabLogo lab={id} name={m.lab} color={color} size={18} /> : <h.icon size={16} stroke={1.6} aria-hidden="true" className="shrink-0 text-grey" />}
            <span className="flex flex-1 min-w-0 items-baseline gap-2">
              <span className="truncate" title={h.label}>{h.label}</span>
              {m && <span className="hidden sm:block truncate text-[12px] text-grey">{m.lab}</span>}
            </span>
            {m && <span className="flex items-center gap-2 shrink-0 num text-[13px]">
              {m.score != null ? <>
                <span aria-label={`Score ${m.score.toFixed(1)}`}>{m.score.toFixed(1)}</span>
                <span aria-hidden className="hidden sm:block w-[92px] h-[5px] bg-hair rounded-sm overflow-hidden"><i className="block h-full rounded-sm" style={{ background: labColor(id, color), width: `${Math.max(0, Math.min(100, m.score))}%` }} /></span>
              </> : <span className="sm:hidden cap max-w-24 truncate">{m.lab}</span>}
            </span>}
            {h.meta && <span className="cap shrink-0">{h.meta}</span>}{i !== at && m && <span className="w-[14px] shrink-0" aria-hidden />}{i === at && <IconArrowBackUp size={14} stroke={1.75} aria-hidden="true" className="shrink-0 text-grey rotate-180 -scale-y-100" />}
          </button>];
        })}
      </div>
      <div className="flex items-center gap-4 px-4 py-2 border-t hairline cap"><span>↑↓ move</span><span>↵ open</span><span>esc close</span></div>
    </div>
  </div>;
}
