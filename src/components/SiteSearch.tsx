"use client";
import type { Command } from "@/lib/ask-commands";
import { useSyncExternalStore, type ComponentType } from "react";
import {
  IconArrowsLeftRight,
  IconArrowsSort,
  IconBox,
  IconBuilding,
  IconChartBar,
  IconCoin,
  IconCompass,
  IconCube,
  IconListCheck,
  IconLock,
  IconMathFunction,
  IconMessageReport,
  IconRefresh,
  IconScale,
  IconSearch,
  IconSitemap,
  IconTool,
  IconTrophy,
} from "@tabler/icons-react";

/**
 * The way into the site's one bar for searching and asking (`ask/AskBar.tsx`), and the pages it lists. Every header's trigger opens the bar
 * the root layout mounts (`ask/AskHost.tsx`), as do ⌘K and Ctrl+K anywhere.
 */
export const OPEN_SEARCH = "priors:search",
  RUN_COMMAND = "priors:ask-run";
/** Opens the bar, with something already typed if given. */
export const openSiteSearch = (text?: string) =>
  window.dispatchEvent(new CustomEvent(OPEN_SEARCH, { detail: typeof text === "string" ? text : undefined }));
/** Has the bar carry out a change to the visitor's ranking, with its notice and Undo, without opening it. */
export const runCommand = (command: Command) => window.dispatchEvent(new CustomEvent(RUN_COMMAND, { detail: command }));
/** Fetches the bar's code before it is needed: on the way to its trigger. */
export const warmSiteSearch = () => window.dispatchEvent(new Event("priors:search-warm"));

export type Icon = ComponentType<{
  size?: number;
  stroke?: number;
  className?: string;
  "aria-hidden"?: boolean | "true";
}>;
export const PAGES: { href: string; label: string; icon: Icon; aka?: string }[] = [
  { href: "/builder", label: "Data", icon: IconChartBar, aka: "rankings charts" },
  { href: "/models", label: "Models", icon: IconCube },
  { href: "/labs", label: "Labs", icon: IconBuilding, aka: "companies makers" },
  { href: "/benchmarks", label: "Benchmarks", icon: IconListCheck },
  { href: "/explore", label: "Explore", icon: IconCompass, aka: "published rankings" },
  { href: "/rank", label: "Rank models", icon: IconArrowsSort, aka: "new mix priors" },
  {
    href: "/subsidies",
    label: "Plan subsidies",
    icon: IconCoin,
    aka: "subscription plans price best value per dollar subs",
  },
  { href: "/subsidies#resets", label: "Limit resets", icon: IconRefresh, aka: "reset rate limits refill early weekly" },
  { href: "/sitemap", label: "Sitemap", icon: IconSitemap, aka: "all pages" },
  { href: "/compare", label: "Compare rankings", icon: IconArrowsLeftRight },
  { href: "/priorsbench", label: "PriorsBench", icon: IconTrophy },
  {
    href: "/docs",
    label: "Docs and API",
    icon: IconTool,
    aka: "tools documentation cli agent skill import export api",
  },
  { href: "/3d", label: "3D view", icon: IconBox },
  { href: "/methods/scoring", label: "How scores work", icon: IconMathFunction, aka: "methodology" },
  { href: "/benchmarks/methodology", label: "Benchmark quality", icon: IconScale },
  { href: "/benchmarks/methodology#cost", label: "How cost per task is measured", icon: IconScale, aka: "price token" },
  { href: "/methods/scoring#irt", label: "IRT ability scoring", icon: IconMathFunction, aka: "item response theory" },
  { href: "/methods/scoring#eci", label: "ECI-style scoring", icon: IconMathFunction, aka: "epoch capabilities" },
  { href: "/docs/webhooks", label: "Webhooks", icon: IconTool, aka: "api notify alert subscribe changes" },
  { href: "/docs/agents", label: "MCP server", icon: IconTool, aka: "claude code connect agent" },
  { href: "/docs/terminal", label: "CLI", icon: IconTool, aka: "command line terminal install" },
  { href: "/docs/skill", label: "Agent skill", icon: IconTool, aka: "skill.md codex" },
  { href: "/docs/import", label: "Import a benchmark", icon: IconTool, aka: "add upload own" },
  { href: "/docs/export", label: "Export data", icon: IconTool, aka: "download csv json api snapshot" },
  { href: "/docs/http", label: "Tools over HTTP", icon: IconTool, aka: "rest endpoint json" },
  { href: "/request", label: "Report or request", icon: IconMessageReport, aka: "bug feedback" },
  { href: "/privacy", label: "Privacy", icon: IconLock },
];

/** The trigger in every header: a search field on wide screens, an icon below that. */
export function SiteSearchButton({ wide = false }: { wide?: boolean }) {
  const mac = useSyncExternalStore(
    () => () => {},
    () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent),
    () => true,
  );
  if (!wide)
    return (
      <button
        type="button"
        onClick={() => openSiteSearch()}
        onPointerEnter={warmSiteSearch}
        aria-label="Search or ask"
        title={`Search or ask (${mac ? "⌘" : "Ctrl+"}K)`}
        className="icon-btn inline-flex items-center justify-center"
      >
        <IconSearch size={18} stroke={1.6} aria-hidden="true" />
      </button>
    );
  return (
    <button
      type="button"
      onClick={() => openSiteSearch()}
      onPointerEnter={warmSiteSearch}
      aria-label="Search or ask"
      className="site-search-trigger inline-flex items-center gap-2 h-8 w-full pl-2.5 pr-1.5 rounded-md border hairline bg-white text-[13px] text-grey hover:border-ink"
    >
      <IconSearch size={15} stroke={1.75} aria-hidden="true" />
      <span className="flex-1 min-w-0 text-left truncate">Search or ask</span>
      <kbd className="cap px-1.5 py-0.5 rounded border hairline">{mac ? "⌘K" : "Ctrl K"}</kbd>
    </button>
  );
}
