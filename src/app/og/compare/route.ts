import { sidesFromQuery } from "@/components/compare/server";
import { loadSnapshot } from "@/data/load";
import { renderCompareCard } from "@/lib/og-compare";
import { PNG_HEADERS } from "@/lib/og-kit";
import { PLAIN_CARDS, renderPlainCard } from "@/lib/og-pages";

export const dynamic = "force-dynamic";

/** Link-preview card for a comparison: /og/compare?a=<ref>&b=<ref>. With a side missing it is the compare page's own card. */
export async function GET(req: Request) {
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const [snapshot, { a, b }] = await Promise.all([loadSnapshot(), sidesFromQuery(sp)]);
  if (!snapshot) return new Response("no data", { status: 503 });
  if (!a || !b) {
    const c = PLAIN_CARDS.compare;
    return new Response(new Uint8Array(await renderPlainCard(snapshot, c.title, c.lead, c.path)), {
      headers: PNG_HEADERS,
    });
  }
  return new Response(new Uint8Array(await renderCompareCard(snapshot, a, b)), {
    headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=300, s-maxage=3600" },
  });
}
