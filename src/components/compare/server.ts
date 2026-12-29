import { cache } from "react";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../convex/_generated/api";
import { currentAAName, onCurrentAA } from "@/data/aa-index";
import { loadSnapshot } from "@/data/load";
import type { Snapshot } from "@/data/types";
import type { IndexConfig } from "@/engine";
import { parseRef, PICKER_PRESETS, type Ref } from "@/lib/compare-ref";
import {
  choiceFromIndex,
  choiceFromPage,
  choiceFromPreset,
  rankSide,
  type Choice,
  type PageData,
  type Published,
} from "./choice";
import { firstBoard, starterFor, type FirstBoard } from "./side-view";

type SP = Record<string, string | string[] | undefined>;
export const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const client = () => {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  return url ? new ConvexHttpClient(url) : null;
};

async function loadPublishedPage(handle: string, today: (i: IndexConfig) => IndexConfig): Promise<PageData | null> {
  const p = await client()
    ?.query(api.profiles.byHandle, { handle })
    .catch(() => null);
  return p
    ? {
        handle: p.handle,
        displayName: p.displayName,
        avatarUrl: p.avatarUrl,
        indices: (p.indices as IndexConfig[]).map(today),
        imports: p.imports as PageData["imports"],
      }
    : null;
}

export async function loadPublished(): Promise<Published[]> {
  const [found, snapshot] = await Promise.all([
      client()
        ?.query(api.profiles.explore, {})
        .catch(() => []),
      loadSnapshot(),
    ]),
    list = found ?? [];
  const name = (i?: IndexConfig) => i && (snapshot ? currentAAName(snapshot, i.name) : i.name);
  return (list as { handle: string; displayName: string; avatarUrl?: string; indices: IndexConfig[] }[]).map((p) => ({
    handle: p.handle,
    displayName: p.displayName,
    avatarUrl: p.avatarUrl,
    indexName: name(p.indices[0]) ?? "Rankings",
  }));
}

async function resolve(ref: Ref | undefined, snapshot: Snapshot | null): Promise<Choice | undefined> {
  if (!ref || ref.kind === "me") return undefined;
  if (ref.kind === "preset") return snapshot ? choiceFromPreset(snapshot, ref.id) : undefined;
  const today = (i: IndexConfig) => (snapshot ? onCurrentAA(snapshot, i) : i);
  if (ref.kind === "index") return choiceFromIndex(today(ref.config));
  const p = await loadPublishedPage(ref.handle, today);
  return p ? choiceFromPage(p, ref.tab) : undefined;
}

/** Both sides as the address names them. `me` is the visitor's own, which only the browser knows: it is left for the client. */
export const sidesFromQuery = (sp: SP) => sides(one(sp.a), one(sp.b));
const sides = cache(async (qa?: string, qb?: string) => {
  let ra = parseRef(qa, "cmp-a"),
    rb = parseRef(qb, "cmp-b");
  if (rb?.kind === "me" && ra?.kind !== "me") [ra, rb] = [rb, ra];
  if (ra?.kind === "me" && rb?.kind === "me") rb = undefined;
  const snapshot = ra || rb ? await loadSnapshot() : null;
  const [a, b] = await Promise.all([resolve(ra, snapshot), resolve(rb, snapshot)]);
  return { a, b, wantMine: ra?.kind === "me" || (!ra && !rb) || (!ra && !!rb) };
});

/** Each side ranked once per request, for the page's description and its board. */
export const rankOnce = cache(rankSide);

/** The board for an address that names no side: the same for every visitor until the data changes. */
const starters = new WeakMap<Snapshot, FirstBoard | undefined>();

/**
 * The comparison `/compare` opens on, ranked here so the page shows it without the dataset. A left side left to the visitor's own ranking gets
 * the starter mixes, which the page draws once it knows the visitor has none. Undefined when a second side is still to be chosen.
 */
export async function loadFirst({
  a,
  b,
  wantMine,
}: {
  a?: Choice;
  b?: Choice;
  wantMine: boolean;
}): Promise<FirstBoard | undefined> {
  if ((!a || !b) && !wantMine) return undefined;
  try {
    const snapshot = await loadSnapshot();
    if (!snapshot) return undefined;
    if (!a && !b && starters.has(snapshot)) return starters.get(snapshot);
    const presets = PICKER_PRESETS.map((id) => choiceFromPreset(snapshot, id)).filter((c): c is Choice => !!c);
    const right = b ?? presets[1],
      left = a ?? (right && starterFor(presets, right));
    const board = left && right ? firstBoard(snapshot, left, right, presets, rankOnce) : undefined;
    if (!a && !b) starters.set(snapshot, board);
    return board;
  } catch {
    return undefined; /* the browser ranks it once it has the dataset */
  }
}
