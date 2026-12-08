import { loadSnapshot } from "@/data/load";
import { resolveLab } from "@/lib/lab-page";
import { PNG_HEADERS } from "@/lib/og-kit";
import { renderLabCard } from "@/lib/og-pages";

export const dynamic = "force-dynamic";

/** A lab page's share card: its logo, what it has on Priors, and its models as columns. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const snapshot = await loadSnapshot();
  const lab = snapshot ? resolveLab(snapshot, decodeURIComponent(id)) : undefined;
  const png = snapshot && lab ? await renderLabCard(snapshot, lab) : null;
  if (!png) return new Response("not found", { status: 404 });
  return new Response(new Uint8Array(png), { headers: PNG_HEADERS });
}
