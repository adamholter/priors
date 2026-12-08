import { unstable_cache } from "next/cache";
import { loadSnapshot } from "@/data/load";
import { PNG_HEADERS } from "@/lib/og-kit";
import { PLAIN_CARDS, renderBenchmarksCard, renderClaimCard, renderExploreCard, renderLabsCard, renderModelCompareCard, renderModelsCard, renderPlainCard, renderPriorsBenchCard, renderRankCard, renderSiteCard, renderSubsidiesCard, renderSupportCard, renderToolsCard } from "@/lib/og-pages";
import { fetchRankings, PRIORS_CONVEX_URL } from "@/lib/priorsbench";
import { buildBoard } from "@/lib/priorsbench-board";

export const dynamic = "force-dynamic";

/** PriorsBench's votes, fetched at most every 15 minutes, as its page does. */
const board = unstable_cache(async (date: string) => { void date; return buildBoard(await fetchRankings(PRIORS_CONVEX_URL), await loadSnapshot()); }, ["og-priorsbench-board"], { revalidate: 900 });

/** A page's own link-preview card: /og/<page>. Each draws today's data the way its page shows it (`src/lib/og-pages.ts`). */
export async function GET(req: Request, { params }: { params: Promise<{ card: string }> }) {
  const { card } = await params, sp = new URL(req.url).searchParams;
  const snapshot = await loadSnapshot();
  if (!snapshot) return new Response("no data", { status: 503 });
  const plain = PLAIN_CARDS[card];
  const png = plain ? await renderPlainCard(snapshot, plain.title, plain.lead, plain.path)
    : card === "site" ? await renderSiteCard(snapshot)
    : card === "models" ? await renderModelsCard(snapshot)
    : card === "benchmarks" ? await renderBenchmarksCard(snapshot)
    : card === "labs" ? await renderLabsCard(snapshot)
    : card === "explore" ? await renderExploreCard(snapshot)
    : card === "subsidies" ? await renderSubsidiesCard(snapshot)
    : card === "priorsbench" ? await renderPriorsBenchCard(await board(snapshot.date).catch(() => null), snapshot)
    : card === "rank" ? await renderRankCard(snapshot)
    : card === "tools" ? await renderToolsCard()
    : card === "claim" ? await renderClaimCard(snapshot)
    : card === "support" ? await renderSupportCard()
    : card === "model-compare" ? await renderModelCompareCard(snapshot, sp.get("a") ?? "", sp.get("b") ?? "")
    : null;
  if (!png) return new Response("not found", { status: 404 });
  return new Response(new Uint8Array(png), { headers: PNG_HEADERS });
}
