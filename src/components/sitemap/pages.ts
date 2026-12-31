/** The pages `/sitemap` shows as screenshots, grouped by what a visitor came to do. `scripts/verify/sitemap-shots.mts` takes the shots from this list. */
import {
  IconArrowsLeftRight,
  IconArrowsSort,
  IconBox,
  IconBuilding,
  IconChartBar,
  IconCoin,
  IconCompass,
  IconCube,
  IconFileUpload,
  IconHeart,
  IconListCheck,
  IconLock,
  IconMathFunction,
  IconMessageReport,
  IconScale,
  IconSparkles,
  IconTerminal2,
  IconWebhook,
  IconTool,
  IconTrophy,
  IconUserCheck,
} from "@tabler/icons-react";

export interface MapPage {
  href: string;
  label: string;
  icon: typeof IconCube;
  shot: string;
  under?: MapPage[];
}
export interface MapGroup {
  id: string;
  title: string;
  pages: MapPage[];
}
/** A shot is named after its path: `/methods/scoring` is `methods-scoring`. */
const page = (href: string, label: string, icon: typeof IconCube, under?: MapPage[]): MapPage => ({
  href,
  label,
  icon,
  shot: href.slice(1).replace(/\//g, "-"),
  under,
});

export const MAP_GROUPS: MapGroup[] = [
  {
    id: "browse",
    title: "Browse",
    pages: [
      page("/builder", "Data", IconChartBar),
      page("/models", "Models", IconCube, [page("/labs", "Labs", IconBuilding)]),
      page("/benchmarks", "Benchmarks", IconListCheck),
      page("/explore", "Explore", IconCompass),
      page("/subsidies", "Plan subsidies", IconCoin),
    ],
  },
  {
    id: "yours",
    title: "Make and compare",
    pages: [
      page("/rank", "Rank models", IconArrowsSort),
      page("/compare", "Compare rankings", IconArrowsLeftRight),
      page("/3d", "3D view", IconBox),
      page("/priorsbench", "PriorsBench", IconTrophy),
    ],
  },
  {
    id: "build",
    title: "Build on Priors",
    pages: [
      page("/docs", "Docs and API", IconTool, [
        page("/docs/webhooks", "Webhooks", IconWebhook),
        page("/docs/skill", "Agent skill", IconSparkles),
        page("/docs/agents", "MCP server", IconTerminal2),
        page("/import", "Import data", IconFileUpload),
      ]),
      page("/benchmarks/claim", "Claim a benchmark", IconUserCheck),
    ],
  },
  {
    id: "about",
    title: "About",
    pages: [
      page("/methods/scoring", "How scores work", IconMathFunction),
      page("/benchmarks/methodology", "Benchmark quality", IconScale),
      page("/support", "Support Priors", IconHeart),
      page("/request", "Report or request", IconMessageReport),
      page("/privacy", "Privacy", IconLock),
    ],
  },
];

/** The pages shown as screenshots. The ones listed under another are text links. */
export const SHOT_PAGES: MapPage[] = MAP_GROUPS.flatMap((g) => g.pages);
/** Every path the page lists. */
export const MAP_HREFS: string[] = SHOT_PAGES.flatMap((p) => [p.href, ...(p.under ?? []).map((u) => u.href)]);
export const SHOT_THEMES = ["light", "dark"] as const;
export const SHOT_SIZE = { w: 560, h: 350 };
export const shotSrc = (shot: string, theme: (typeof SHOT_THEMES)[number]) => `/sitemap/${shot}-${theme}.jpg`;
