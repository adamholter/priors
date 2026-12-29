import { NextResponse } from "next/server";
import { loadSnapshot } from "@/data/load";
import { benchmarkInfo } from "@/lib/benchmark-info";
import { DATA_TAG_HEADER } from "@/lib/data-cache-tag";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };

/** What the "About this benchmark" popup draws. `date` is the day the asking page was drawn from, so a tab left open past midnight gets its own day's results, and `version` the exact snapshot. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params,
    q = new URL(req.url).searchParams,
    date = q.get("date") ?? undefined,
    version = q.get("version");
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date))
    return NextResponse.json({ error: "Invalid snapshot date." }, { status: 400, headers: NO_STORE });
  const snapshot = await loadSnapshot(date);
  // Also a server that has not read a just published day yet, so it is worth asking again.
  if (!snapshot || (date && snapshot.date !== date))
    return NextResponse.json({ error: "Snapshot not available." }, { status: 503, headers: NO_STORE });
  const info = benchmarkInfo(snapshot, id);
  if (!info) return NextResponse.json({ error: "Benchmark not found." }, { status: 404, headers: NO_STORE });
  // Kept for the day under the version it was asked for, as in /api/snapshot; a minute when newer data answered.
  return NextResponse.json(info, {
    headers: {
      "Cache-Control": `public, max-age=0, s-maxage=${version === snapshot.generatedAt ? 86_400 : 60}, stale-while-revalidate=300`,
      ...DATA_TAG_HEADER,
    },
  });
}
