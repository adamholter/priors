import Link from "next/link";
import { categoriesOf, categoryName, categoryOrder } from "@/data/categories";
import { loadSnapshot } from "@/data/load";
import { LabLogo } from "@/components/LabLogo";
import { PageTransition } from "@/components/PageTransition";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { FOOT_GROUPS, SITE_PLACES, type FootLink } from "@/components/site-places";
import { sourceFamily } from "@/lib/benchmark-groups";
import { benchmarkPath } from "@/lib/benchmark-slug";
import { builtFromData } from "@/lib/data-built";
import { labDirectory } from "@/lib/lab-page";
import { labPath } from "@/lib/lab-path";
import { pageMeta } from "@/lib/site-meta";
import "./sitemap.css";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({ title: "Sitemap", description: "Every page on Priors: its sections, every lab and every benchmark.", path: "/sitemap" });

/** Pages that have no footer link of their own, listed under the one that leads to them. */
const UNDER: Record<string, { href: string; label: string }[]> = {
  "/models": [{ href: "/labs", label: "Labs" }],
  "/tools": [{ href: "/skill", label: "Agent skill" }, { href: "/cli", label: "CLI and MCP server" }, { href: "/import", label: "Import data" }],
};

/** These republish other people's boards, so where two boards share a name theirs say whose copy it is. */
const COPIERS = new Set(["aa", "benchmarkheaven", "boggs"]);

/** The footer's groups, with the two places it leaves to its top row (Data and Rank models) back at the head of Browse. */
function groups(): { title: string; links: { href: string; label: string }[] }[] {
  const place = (id: string) => SITE_PLACES.find((p) => p.id === id)!;
  return FOOT_GROUPS.map((g) => {
    const links = g.links.map((l): { href: string; label: string } => (l === "support" ? { href: "/support", label: "Support Priors" } : (l as FootLink))).filter((l) => l.href !== "/sitemap");
    return { title: g.title, links: g.title === "Browse" ? [place("builder"), ...links, place("rank")] : links };
  });
}

export default async function SitemapPage() {
  const data = await builtFromData("sitemap", async () => {
    const snapshot = await loadSnapshot();
    // An error is never stored, so the CDN keeps its last good copy.
    if (!snapshot) throw new Error("No benchmark data");
    const byCategory = new Map<string, { id: string; name: string }[]>();
    const boards = snapshot.benchmarks.filter((b) => !b.proxy && !b.variantOf), named = new Map<string, number>();
    for (const b of boards) named.set(b.name, (named.get(b.name) ?? 0) + 1);
    for (const b of boards) {
      const c = categoriesOf(b)[0], name = named.get(b.name)! > 1 && COPIERS.has(b.sourceId) ? `${b.name} (${sourceFamily(b.sourceId)})` : b.name;
      (byCategory.get(c) ?? byCategory.set(c, []).get(c)!).push({ id: b.id, name });
    }
    return {
      labs: labDirectory(snapshot).labs.map((l) => ({ id: l.id, name: l.name, color: l.color })).sort((a, b) => a.name.localeCompare(b.name)),
      categories: [...byCategory].sort(([a], [b]) => categoryOrder(a) - categoryOrder(b)).map(([id, list]) => ({ id, list: list.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true })) })),
    };
  });
  return (
    <PageTransition><main className="min-h-screen">
      <SiteHeader />
      <div className="sm-page max-w-[1100px] mx-auto px-4 sm:px-8 py-10 grid gap-12">
        <h1 className="text-[38px] leading-tight">Sitemap</h1>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-8">
          {groups().map((g) => <nav key={g.title} aria-label={g.title} className="grid content-start">
            <h2 className="cap mb-1">{g.title}</h2>
            <ul>{g.links.map((l) => <li key={l.href}>
              <Link href={l.href as "/"} prefetch={false} className="sm-link">{l.label}</Link>
              {UNDER[l.href] && <ul className="sm-under">{UNDER[l.href].map((u) => <li key={u.href}><Link href={u.href as "/"} prefetch={false} className="sm-link">{u.label}</Link></li>)}</ul>}
            </li>)}</ul>
          </nav>)}
        </div>
        <section className="grid gap-3" aria-labelledby="sm-benchmarks">
          <h2 id="sm-benchmarks" className="text-[24px]">Benchmarks</h2>
          <div className="border-b hairline">
            {data.categories.map((c) => <details key={c.id} className="border-t hairline">
              <summary className="disclosure sm-summary"><span>{categoryName(c.id)}</span><span className="cap">{c.list.length}</span></summary>
              <ul className="sm-columns pb-4">{c.list.map((b) => <li key={b.id}><Link href={benchmarkPath(b.id) as "/"} prefetch={false} className="sm-link">{b.name}</Link></li>)}</ul>
            </details>)}
          </div>
        </section>
        <section className="grid gap-3" aria-labelledby="sm-labs">
          <h2 id="sm-labs" className="text-[24px]">Labs</h2>
          <ul className="sm-columns">{data.labs.map((l) => <li key={l.id}><Link href={labPath(l.id) as "/"} prefetch={false} className="sm-link"><LabLogo lab={l.id} name={l.name} color={l.color} size={16} /><span>{l.name}</span></Link></li>)}</ul>
        </section>
      </div>
      <SiteFooter />
    </main></PageTransition>
  );
}
