import { categoriesOf, categoryName, categoryOrder } from "@/data/categories";
import { loadSnapshot } from "@/data/load";
import { PageTransition } from "@/components/PageTransition";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { Sitemap, type SitemapData } from "@/components/sitemap/Sitemap";
import { sourceFamily } from "@/lib/benchmark-groups";
import { benchmarkPath } from "@/lib/benchmark-slug";
import { builtFromData } from "@/lib/data-built";
import { labDirectory } from "@/lib/lab-page";
import { labPath } from "@/lib/lab-path";
import { pageCard, pageMeta } from "@/lib/site-meta";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({
  title: "Sitemap",
  description: "Every page on Priors: its sections, every AI lab, and every benchmark.",
  path: "/sitemap",
  image: pageCard("sitemap", "Every page on Priors"),
});

/** These republish other people's boards, so where two boards share a name theirs say whose copy it is. */
const COPIERS = new Set(["aa", "benchmarkheaven", "boggs"]);

export default async function SitemapPage() {
  const data = await builtFromData("sitemap-tour", async (): Promise<SitemapData> => {
    const snapshot = await loadSnapshot();
    // An error is never stored, so the CDN keeps its last good copy.
    if (!snapshot) throw new Error("No benchmark data");
    const byCategory = new Map<string, { href: string; name: string }[]>();
    const boards = snapshot.benchmarks.filter((b) => !b.proxy && !b.variantOf),
      named = new Map<string, number>();
    for (const b of boards) named.set(b.name, (named.get(b.name) ?? 0) + 1);
    for (const b of boards) {
      const c = categoriesOf(b)[0],
        name = named.get(b.name)! > 1 && COPIERS.has(b.sourceId) ? `${b.name} (${sourceFamily(b.sourceId)})` : b.name;
      (byCategory.get(c) ?? byCategory.set(c, []).get(c)!).push({ href: benchmarkPath(b.id), name });
    }
    return {
      benchmarks: boards.length,
      // Labs with the most models first.
      labs: [...labDirectory(snapshot).labs]
        .sort((a, b) => b.models - a.models || a.name.localeCompare(b.name))
        .map((l) => ({ id: l.id, name: l.name, color: l.color, href: labPath(l.id) })),
      categories: [...byCategory]
        .sort(([a], [b]) => categoryOrder(a) - categoryOrder(b))
        .map(([id, list]) => ({
          id,
          name: categoryName(id),
          list: list.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true })),
        })),
    };
  });
  return (
    <PageTransition>
      <main className="min-h-screen">
        <SiteHeader />
        <Sitemap d={data} />
        <SiteFooter />
      </main>
    </PageTransition>
  );
}
