import { NextResponse } from "next/server";
import { defaultConfig } from "@/engine";
import { loadSnapshot } from "@/data/load";
import { otherField, presetConfig } from "@/lib/model-view";
import { OWN_PARAM } from "@/lib/model-ranking-param";
import { ownRanking } from "@/lib/model-ranks";
import { DATA_TAG_HEADER } from "@/lib/data-cache-tag";
import { taggedJson } from "@/lib/tagged-json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The benchmarks outside a standard ranking that measured this model: the long list a model page opens on request. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const snapshot = await loadSnapshot();
  if (!snapshot?.models.some((m) => m.id === id))
    return NextResponse.json({ error: "Model not found." }, { status: 404 });
  const r = new URL(req.url).searchParams.get("r");
  const mix =
    (r === OWN_PARAM ? ownRanking(snapshot, id)?.config : undefined) ??
    presetConfig(snapshot, r === "si" || r === "aa" ? `preset:${r}` : "preset:general");
  return taggedJson(req, otherField(snapshot, id, mix, defaultConfig(snapshot)), {
    "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300",
    ...DATA_TAG_HEADER,
  });
}
