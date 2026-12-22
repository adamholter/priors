import { NextResponse } from "next/server";
import { loadSnapshot } from "@/data/load";
import { searchFacts } from "@/lib/search-facts";

/** The numbers behind the search bar's answers: cost, speed, category standing and every benchmark result, per model. Loaded with `/api/search` when the search first opens. */
export async function GET() {
  const s = await loadSnapshot();
  if (!s) return NextResponse.json({ error: "no snapshot" }, { status: 503 });
  return NextResponse.json(searchFacts(s), { headers: { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600" } });
}
