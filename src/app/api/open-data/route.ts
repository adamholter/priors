import { NextResponse } from "next/server";
import { loadHistoryArchive, loadSnapshot } from "@/data/load";
import { DATA_TAG_HEADER } from "@/lib/data-cache-tag";
import { openData } from "@/lib/open-data";

/** Published scores from boards that allow reuse (`data/open-sources.ts`), for the paid Actors on Apify. Public, read-only. */
export async function GET() {
  const [s, archive] = await Promise.all([loadSnapshot(), loadHistoryArchive().catch(() => null)]);
  if (!s) return NextResponse.json({ error: "no snapshot" }, { status: 503 });
  return NextResponse.json(openData(s, archive), {
    headers: {
      "access-control-allow-origin": "*",
      "cache-control": "public, max-age=0, s-maxage=900, stale-while-revalidate=86400",
      ...DATA_TAG_HEADER,
    },
  });
}
