/**
 * The Cambridge Union Benchmark (Samuel Fitoussi, https://samuelfitoussi.com/posts/cambridge-union-benchmark): eleven models debate
 * motions really put at the Cambridge Union over the past ten years, each duel four times so every model argues both sides and speaks
 * both first and second; a jury of eight other models votes on who debated better, with the debaters' names hidden. Read from the
 * benchmark's data room (`data/results.json` for the ratings, `data/meta.json` for each model's reasoning setting).
 *
 * The score is the site's headline ranking: the Elo of debating quality (`quality_rating`, with its interval), from verdicts that leave
 * out a judge of the debater's own provider, as the author's ranking does. Wins and losses go in details.
 */
import type { RawRow, Source } from "../../../src/data/types";

const PAGE = "https://samuelfitoussi.com/posts/cambridge-union-benchmark";
const ROOM = "https://samuelfitoussi.com/cambridge-union-benchmark/";
export const CAMBRIDGE_UNION_ID = "cambridge-union";

interface Rating {
  model: string;
  name: string;
  family?: string;
  quality_rating: number;
  quality_lo?: number;
  quality_hi?: number;
  debates?: number;
  won?: number;
  lost?: number;
  win_rate?: number;
  shift_rating?: number;
}
interface Meta {
  generated?: string;
  counts?: { debates?: number; motions?: number; judges?: number };
  models?: { slug: string; name: string; reasoning?: string; role?: string }[];
}

const LABS: Record<string, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  google: "Google",
  xai: "xAI",
  "x-ai": "xAI",
  meta: "Meta",
  moonshot: "Moonshot AI",
  moonshotai: "Moonshot AI",
  zhipu: "Z.ai",
  "z-ai": "Z.ai",
  mistral: "Mistral",
};

export function parseCambridgeUnion(resultsJson: string, metaJson: string): RawRow[] {
  const results = JSON.parse(resultsJson) as { ratings?: Rating[] },
    meta = JSON.parse(metaJson) as Meta;
  if (!Array.isArray(results.ratings)) throw new Error("Cambridge Union Benchmark: results.json has no ratings");
  const effort = new Map((meta.models ?? []).map((m) => [m.slug, m.reasoning]));
  const rows: RawRow[] = [];
  for (const r of results.ratings) {
    if (!Number.isFinite(r.quality_rating) || !r.name) continue;
    const e = effort.get(r.model);
    rows.push({
      benchmarkId: CAMBRIDGE_UNION_ID,
      modelLabel: r.name,
      effort: e || undefined,
      effortUnstated: e ? undefined : true,
      value: r.quality_rating,
      ci: r.quality_lo != null && r.quality_hi != null ? [r.quality_lo, r.quality_hi] : undefined,
      labHint: r.family ? LABS[r.family] : undefined,
      sourceUrl: ROOM,
      sourceModelId: r.model,
      note: r.won != null && r.debates ? `won ${r.won} of ${r.debates} debates` : undefined,
      details: { debates: r.debates, won: r.won, lost: r.lost, winRate: r.win_rate, persuasionShift: r.shift_rating },
    });
  }
  if (rows.length < 5) throw new Error(`Cambridge Union Benchmark had only ${rows.length} rated debaters`);
  return rows;
}

const source: Source = {
  id: "cambridge-union",
  name: "Cambridge Union Benchmark",
  url: PAGE,
  async scrape(ctx) {
    const [results, meta] = await Promise.all([
      ctx.fetchText(`${ROOM}data/results.json`),
      ctx.fetchText(`${ROOM}data/meta.json`),
    ]);
    const rows = parseCambridgeUnion(results, meta),
      m = JSON.parse(meta) as Meta;
    return {
      benchmarks: [
        {
          id: CAMBRIDGE_UNION_ID,
          name: "Cambridge Union Benchmark",
          shortName: "Cambridge Union",
          sourceId: this.id,
          url: PAGE,
          unit: "elo" as const,
          higherIsBetter: true,
          category: "creative" as const,
          eligibleForDefault: false,
          defaultWeight: 0,
          description: `Models debate motions from the Cambridge Union, each duel played four times so every model argues both sides and speaks first and second; a jury of ${m.counts?.judges ?? 8} other models votes on who debated better, names hidden. Elo of debating quality, leaving out verdicts from a judge of the debater's own provider.`,
        },
      ],
      rows,
      raw: { "results.json": results, "meta.json": meta },
      notes: [
        `${rows.length} debaters, ${m.counts?.debates ?? "?"} debates on ${m.counts?.motions ?? "?"} motions, generated ${m.generated ?? "?"}`,
      ],
    };
  },
};
export default source;
