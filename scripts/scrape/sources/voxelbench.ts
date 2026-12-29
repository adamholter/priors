/**
 * VoxelBench (voxelbench.ai). Models build 3D voxel scenes from prompts; humans vote head-to-head on the renders and the site
 * publishes ratings. The leaderboard page reads a public JSON API (`/api/leaderboard?type=Text|Image`); both tracks are separate
 * benchmarks.
 * Until 2026-12-23 the API took `type=text|image` and answered `{ leaderboard: [{ modelName: "Claude Opus 5.5 (Max)", rating,
 * deviation, gamesPlayed, … }] }` with Glicko-2 ratings. Since then it takes `Text|Image` (anything else is a 400) and answers
 * `{ type, computedAt, voteCount, entries: [{ name, slug, providerId, rating, ci, votes, wins, losses, ties, winRate, confidence,
 * generations, costUsd }] }`: an Elo rating (the site's own word) with a ± interval, on a restarted vote pool. Names no longer
 * carry the effort; a parenthesised effort is still read if one comes back. Models with no votes yet sit at the starting rating
 * and are left out, as not rated.
 */
import type { Source, ScrapeResult, RawRow } from "../../../src/data/types";

const SITE = "https://www.voxelbench.ai/leaderboard";
const API = "https://voxelbench.ai/api/leaderboard";

type Entry = {
  name: string;
  slug?: string;
  providerId?: string;
  rating: number;
  ci?: number;
  votes?: number;
  winRate?: number;
  confidence?: string;
  generations?: number;
  costUsd?: number;
};

const TRACKS = [
  {
    type: "Text",
    id: "voxelbench-text",
    name: "VoxelBench (text)",
    description: "Models build 3D voxel scenes from text prompts; humans vote head-to-head on the renders. Elo rating.",
  },
  {
    type: "Image",
    id: "voxelbench-image",
    name: "VoxelBench (image)",
    description:
      "Models recreate a reference image as a 3D voxel build; humans vote head-to-head on the renders. Elo rating.",
  },
] as const;

function split(label: string): { model: string; effort?: string } {
  const m = label.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  if (!m) return { model: label.trim() };
  const effort = m[2].trim().toLowerCase().replace(/\s+/g, "");
  return /^(none|minimal|low|medium|high|xhigh|max)$/.test(effort)
    ? { model: m[1].trim(), effort }
    : { model: label.trim() };
}

export function parseVoxelBench(json: { entries?: Entry[] }, track: (typeof TRACKS)[number]): RawRow[] {
  const list = json.entries ?? [];
  if (!list.length) throw new Error(`VoxelBench ${track.type}: empty leaderboard`);
  const rows: RawRow[] = [];
  for (const r of list) {
    if (typeof r.rating !== "number" || !r.name || !r.votes) continue;
    const { model, effort } = split(r.name);
    rows.push({
      benchmarkId: track.id,
      modelLabel: model,
      effort,
      value: r.rating,
      sourceUrl: SITE,
      ci: typeof r.ci === "number" ? [r.rating - r.ci, r.rating + r.ci] : undefined,
      note: `${r.votes} votes · ${r.winRate ?? "?"}% win rate${r.confidence ? ` · ${r.confidence} confidence` : ""} · slug ${r.slug ?? "?"}`,
      details: {
        votes: r.votes,
        ...(r.confidence ? { confidence: r.confidence } : {}),
        ...(r.providerId ? { provider: r.providerId } : {}),
      },
    });
  }
  if (!rows.length) throw new Error(`VoxelBench ${track.type}: no rated models`);
  return rows;
}

const source: Source = {
  id: "voxelbench",
  name: "VoxelBench",
  url: SITE,
  // The API stamps every answer with the moment it was sent (`updatedAt` before 2026-12-23) or computed (`computedAt`).
  strip: String.raw`"(?:updatedAt|computedAt)":"[^"]*"`,
  async scrape(ctx): Promise<ScrapeResult> {
    const raw: Record<string, string> = {};
    const rows: RawRow[] = [];
    const notes: string[] = [];
    for (const t of TRACKS) {
      const json = (await ctx.fetchJson(`${API}?limit=500&type=${t.type}`)) as { entries?: Entry[] };
      raw[`leaderboard-${t.type.toLowerCase()}.json`] = JSON.stringify(json);
      const got = parseVoxelBench(json, t);
      rows.push(...got);
      notes.push(`${t.type}: ${got.length} rated of ${json.entries?.length ?? 0}`);
    }
    return {
      benchmarks: TRACKS.map((t) => ({
        id: t.id,
        name: t.name,
        sourceId: this.id,
        url: SITE,
        description: t.description,
        unit: "elo" as const,
        higherIsBetter: true,
        category: "creative" as const,
        eligibleForDefault: false,
        defaultWeight: 0,
      })),
      rows,
      raw,
      notes,
    };
  },
};
export const VOXEL_TRACKS = TRACKS;
export default source;
