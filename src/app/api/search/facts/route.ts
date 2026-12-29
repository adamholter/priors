import { NextResponse } from "next/server";
import { loadSnapshot } from "@/data/load";
import { searchFacts } from "@/lib/search-facts";
import { taggedJson } from "@/lib/tagged-json";

/** The numbers behind the search bar's answers: cost, speed, category standing and every benchmark result, per model. Loaded with `/api/search` when the search first opens. */
export async function GET(req: Request) {
  const s = await loadSnapshot();
  if (!s) return NextResponse.json({ error: "no snapshot" }, { status: 503 });
  return taggedJson(req, searchFacts(s), {
    "Cache-Control": "public, max-age=0, s-maxage=900, stale-while-revalidate=3600",
  });
}
