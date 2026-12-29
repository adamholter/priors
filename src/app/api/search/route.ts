import { NextResponse } from "next/server";
import { loadSnapshot } from "@/data/load";
import { modelDirectory } from "@/lib/model-directory";
import { labDirectory } from "@/lib/lab-page";
import { taggedJson } from "@/lib/tagged-json";
import { labLogo } from "@/data/lab-logos";
import { subsidySellers } from "@/lib/model-availability";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../../convex/_generated/api";

/** Published pages by name and handle. A failed read leaves them out; models and benchmarks still search. */
async function profiles(): Promise<{ handle: string; name: string; aka?: string[] }[]> {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url) return [];
  const pages = await new ConvexHttpClient(url).query(api.profiles.explore, {}).catch(() => []);
  // The accounts a page links (x.com/AdamHoltererer) find it by the name people know it by.
  const accounts = (socials?: { url: string }[]) =>
    (socials ?? []).flatMap((s) => {
      try {
        const seg = new URL(s.url).pathname.split("/").filter(Boolean);
        return seg.length === 1 ? [seg[0].replace(/^@/, "")] : [];
      } catch {
        return [];
      }
    });
  return pages.map((p) => {
    const aka = accounts(p.socials).slice(0, 4);
    return { handle: p.handle, name: p.displayName || p.handle, ...(aka.length ? { aka } : {}) };
  });
}

/**
 * What the header's search box searches: every model (with its Priors rank and score on the default index), every lab, every benchmark,
 * every published page and every plan on /subsidies, compact.
 * Loaded once when the search first opens; the CDN keeps it for the scrape interval.
 */
export async function GET(req: Request) {
  const [s, people] = await Promise.all([loadSnapshot(), profiles()]);
  if (!s) return NextResponse.json({ error: "no snapshot" }, { status: 503 });
  const { items } = modelDirectory(s);
  const models = items
    .filter((m) => !m.superseded || m.score != null)
    .map((m) => ({
      id: m.id,
      name: m.name,
      lab: m.labName,
      labId: m.labId,
      ...(m.rank ? { rank: m.rank } : {}),
      ...(m.score != null ? { score: m.score } : {}),
      ...(m.superseded ? { old: true } : {}),
      aka: m.aliases.slice(0, 6),
    }));
  const benchmarks = s.benchmarks
    .filter((b) => !b.proxy)
    .map((b) => ({
      id: b.id,
      name: b.name,
      ...(b.shortName && b.shortName !== b.name ? { short: b.shortName } : {}),
      category: b.category,
    }));
  const labs = labDirectory(s).labs.map((l) => ({
    id: l.id,
    name: l.name,
    color: l.color,
    ...(l.best ? { rank: l.best.rank } : {}),
    aka: (labLogo(l.id)?.aliases ?? []).slice(0, 8),
  }));
  const plans = subsidySellers(s).flatMap((seller) =>
    seller.plans.map((p) => ({ seller: seller.id, sellerName: seller.name, plan: p.plan })),
  );
  return taggedJson(
    req,
    { date: s.date, models, labs, benchmarks, profiles: people, plans },
    { "Cache-Control": "public, max-age=0, s-maxage=900, stale-while-revalidate=3600" },
  );
}
