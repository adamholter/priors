import { NextResponse } from "next/server";
import { loadMixLibrary } from "@/data/load";
import { DATA_TAG_HEADER } from "@/lib/data-cache-tag";
import { taggedJson } from "@/lib/tagged-json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The same file for every visitor and it changes only on publish, which drops the tag. A missing one is asked for again every time.
const HEADERS = { "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300", ...DATA_TAG_HEADER };

export async function GET(req: Request) {
  const date = new URL(req.url).searchParams.get("date") ?? undefined;
  const library = await loadMixLibrary(date);
  if (!library)
    return NextResponse.json(
      { error: "No mix library for this snapshot." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  return taggedJson(req, library, HEADERS);
}
