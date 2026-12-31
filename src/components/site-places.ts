import {
  IconApi,
  IconArrowsLeftRight,
  IconArrowsSort,
  IconBox,
  IconChartBar,
  IconCoin,
  IconCompass,
  IconCube,
  IconListCheck,
  IconLock,
  IconMathFunction,
  IconMessageReport,
  IconScale,
  IconSitemap,
  IconTool,
  IconTrophy,
  IconUserCheck,
  IconWebhook,
} from "@tabler/icons-react";

export type SiteId = "builder" | "models" | "benchmarks" | "explore" | "rank";
type Href = "/builder" | "/models" | "/benchmarks" | "/explore" | "/rank";

/** The five site-level places, each with the icon the header, the phone row and the footer share. */
export const SITE_PLACES: {
  id: SiteId;
  href: Href;
  label: string;
  short: string;
  icon: typeof IconCube;
  title: string;
}[] = [
  {
    id: "builder",
    href: "/builder",
    label: "Data",
    short: "Data",
    icon: IconChartBar,
    title: "Rankings and charts for every model",
  },
  {
    id: "models",
    href: "/models",
    label: "Models",
    short: "Models",
    icon: IconCube,
    title: "Every model Priors tracks, with its rank, benchmarks and price",
  },
  {
    id: "benchmarks",
    href: "/benchmarks",
    label: "Benchmarks",
    short: "Benchmarks",
    icon: IconListCheck,
    title: "Every benchmark Priors reads, with its quality and leaderboard",
  },
  {
    id: "explore",
    href: "/explore",
    label: "Explore",
    short: "Explore",
    icon: IconCompass,
    title: "See rankings people have published",
  },
  {
    id: "rank",
    href: "/rank",
    label: "Rank models",
    short: "Rank",
    icon: IconArrowsSort,
    title: "Find your priors by ranking models",
  },
];

export type FootLink = { href: string; label: string; icon: typeof IconCube };
const place = (id: SiteId): FootLink => SITE_PLACES.find((p) => p.id === id)!;

/** The footer's four groups, which the sitemap page lists too. "support" is the one link in color. */
export const FOOT_GROUPS: { title: string; links: (FootLink | "support")[] }[] = [
  {
    title: "Browse",
    links: [
      place("models"),
      place("benchmarks"),
      place("explore"),
      { href: "/subsidies", label: "Plan subsidies", icon: IconCoin },
      { href: "/sitemap", label: "Sitemap", icon: IconSitemap },
    ],
  },
  {
    title: "Community",
    links: [
      { href: "/compare", label: "Compare rankings", icon: IconArrowsLeftRight },
      { href: "/priorsbench", label: "PriorsBench", icon: IconTrophy },
    ],
  },
  // The docs hold the API, webhooks, the MCP server, the agent skill, the CLI, import and export.
  {
    title: "Build on Priors",
    links: [
      { href: "/docs", label: "API docs", icon: IconApi },
      { href: "/docs/webhooks", label: "Webhooks", icon: IconWebhook },
      { href: "/docs/agents", label: "MCP server", icon: IconTool },
      { href: "/benchmarks/claim", label: "Claim a benchmark", icon: IconUserCheck },
      { href: "/3d", label: "3D view", icon: IconBox },
    ],
  },
  {
    title: "About",
    links: [
      { href: "/methods/scoring", label: "How scores work", icon: IconMathFunction },
      { href: "/benchmarks/methodology", label: "Benchmark quality", icon: IconScale },
      "support",
      { href: "/request", label: "Report or request", icon: IconMessageReport },
      { href: "/privacy", label: "Privacy", icon: IconLock },
    ],
  },
];
