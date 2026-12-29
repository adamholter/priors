import { NextResponse } from "next/server";
import { loadSnapshot } from "@/data/load";
import type { Snapshot } from "@/data/types";
import { builtFromData, RANKED_SECONDS } from "@/lib/data-built";
import { DATA_TAG_HEADER } from "@/lib/data-cache-tag";
import { presetConfig } from "@/lib/model-view";
import { rankStability, type RankStability } from "@/lib/rank-stability";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const cache = new WeakMap<Snapshot, Map<string, Promise<RankStability>>>();

/** Counted once per server and snapshot, however many ask at once. */
async function counted(key: string): Promise<RankStability> {
  const snapshot = await loadSnapshot();
  if (!snapshot) throw new Error("no snapshot");
  const bySnapshot = cache.get(snapshot) ?? cache.set(snapshot, new Map()).get(snapshot)!;
  return bySnapshot.get(key) ?? bySnapshot.set(key, rankStability(snapshot, presetConfig(snapshot, key))).get(key)!;
}

/** How much each model's rank moves when a standard ranking's weights are shaken. `?r=general|aa`, `?model=<id>` for one model. No page draws this. */
export async function GET(req: Request) {
  const url = new URL(req.url),
    r = url.searchParams.get("r"),
    key = r === "si" || r === "aa" ? `preset:${r}` : "preset:general",
    model = url.searchParams.get("model");
  // Seconds of work for a few KB: one server does it for all of them.
  const all = await builtFromData(`rank-stability:${key}`, () => counted(key), RANKED_SECONDS).catch((e) => {
    console.error("rank stability", e);
    return null;
  });
  if (!all) return NextResponse.json({ error: "no snapshot" }, { status: 503 });
  return NextResponse.json(model ? { ...all, models: all.models.filter((m) => m.id === model) } : all, {
    headers: { "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=3600", ...DATA_TAG_HEADER },
  });
}
