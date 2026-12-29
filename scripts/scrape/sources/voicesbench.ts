/**
 * VoicesBench 6.3, a meme benchmark (added 2026-12-10 on Adam's request): @Ananth7e's post
 * x.com/Ananth7e/status/2131106892747514296 charts an "intelligence index" that is "powered by voices, the only source that
 * matters", with GPT-6.3 Astra (labelled "trust me", before release) at 847.3 over Claude Fable 5.2 at 64.8.
 * There are no tasks or method, so it is a joke: never in a default mix, no quality score (NOT_SERIOUS in
 * src/onboarding/quality.ts), and only found by looking for it.
 *
 * Data: the chart image has no machine-readable copy, so its seven released models are written out here with the effort under
 * each bar. Each scrape reads the post through the fxtwitter API: if it is deleted the source fails (rows carried, then dropped),
 * and the scores its text names must still match. GPT-6.3 Astra is not a row, so it does not create a model page; its score is
 * in the description.
 */
import type { RawRow, ScrapeResult, Source } from "../../../src/data/types";

export const VOICES_ID = "voicesbench";
export const VOICES_POST = "https://x.com/Ananth7e/status/2131106892747514296";
const API = "https://api.fxtwitter.com/Ananth7e/status/2131106892747514296";

/** The chart's bars, left to right after GPT-6.3 Astra, with the effort printed under each. */
export const BARS: { model: string; effort: string; value: number }[] = [
  { model: "Claude Fable 5.2", effort: "max", value: 64.8 },
  { model: "GPT-6.2 Astra", effort: "max", value: 62.2 },
  { model: "Gemini 4 Neon", effort: "xhigh", value: 61.5 },
  { model: "Claude Opus 5.5", effort: "max", value: 59.1 },
  { model: "Muse Wonder Full", effort: "max", value: 49.9 },
  { model: "MiniMax M4", effort: "max", value: 46.7 },
  { model: "Grok 4.7", effort: "xhigh", value: 35.4 },
];
export const ASTRA_63 = 847.3;

export function parseVoicesBench(postText: string): Pick<ScrapeResult, "benchmarks" | "rows" | "notes"> {
  // The post's text names four scores; if it no longer says them, the chart may have changed too.
  for (const n of [ASTRA_63, 64.8, 61.5, 59.1])
    if (!postText.includes(String(n))) throw new Error(`VoicesBench: the post no longer says ${n}; check the chart`);
  const rows: RawRow[] = BARS.map((b, i) => ({
    benchmarkId: VOICES_ID,
    modelLabel: b.model,
    effort: b.effort,
    value: b.value,
    sourceUrl: VOICES_POST,
    note: `Read from the chart in @Ananth7e's post. GPT-6.3 Astra, then unreleased, is first at ${ASTRA_63}.`,
  }));
  return {
    benchmarks: [
      {
        id: VOICES_ID,
        name: "VoicesBench 6.3 (meme)",
        shortName: "VoicesBench (meme)",
        sourceId: VOICES_ID,
        url: VOICES_POST,
        version: "6.3",
        description: `Meme benchmark from one X post by @Ananth7e: GPT-6.3 Astra, unreleased when the post appeared, scores ${ASTRA_63}, 13.1 times Claude Fable 5.2's 64.8. The "intelligence index" is "powered by voices", with no tasks or method.`,
        unit: "score",
        higherIsBetter: true,
        category: "other",
        normalization: { kind: "linear", min: 0, max: 100 },
        eligibleForDefault: false,
        defaultWeight: 0,
        lastUpdated: "2026-12-10",
      },
    ],
    rows,
    notes: [`${rows.length} models from the chart; post still up and its scores match`],
  };
}

const source: Source = {
  id: VOICES_ID,
  name: "VoicesBench (meme)",
  url: VOICES_POST,
  // The fxtwitter answer carries live counts (the author's followers and likes, the post's views and replies) that move
  // on every ask; only the post's text is read, so they are left out of the comparison.
  strip: String.raw`"(?:followers|following|likes|media_count|tweets|statuses|bookmarks|quotes|replies|retweets|views)":\d+`,
  async scrape(ctx): Promise<ScrapeResult> {
    const text = await ctx.fetchText(API);
    const post = (JSON.parse(text) as { tweet?: { text?: string } }).tweet?.text;
    if (!post) throw new Error("VoicesBench: the post is gone");
    return { ...parseVoicesBench(post), raw: { "post.json": text } };
  },
};
export default source;
