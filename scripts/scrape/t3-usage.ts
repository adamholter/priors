/**
 * How T3 Code is used, model by model: one row per UTC day and model from Slopalytics' feed (`/data/t3-usage.json`), which counts
 * T3's completed turns (`provider.turn.completed`) and leaves out any install's turns past 10,000 on a day (runaway loops and farms).
 *
 * Completed turns, not sent ones: Antigravity names the model on its completed turns but sends almost no `provider.turn.sent`
 * events (about 6,000 sent against 10.7 million completed in the week to 7 December 2026), so counting sent turns, as Priors did from
 * 4 to 7 December, left Antigravity's Gemini models off the usage chart. Priors cannot count
 * completed turns itself: without install ids (withheld from accounts outside T3's team since 5 December) the runaway installs stay
 * in, and they are most of the raw count (54 million Claude turns in that week against about half a million once capped).
 *
 * A model is listed (with its daily series) only from MIN_USAGE_TURNS turns in the window; smaller ones, and turns the feed could not
 * name ("Unreported model", "Other models"), count toward the totals alone.
 */
import { normalizeLabel } from "../../src/data/normalize";

/** The least turns in the window behind a listed model. */
export const MIN_USAGE_TURNS = 1_000;

/** The feed's rows: day, harness, model as Slopalytics names it, turns. */
export type UsageRow = { day: string; harness: string; model: string; turns: number };

/** A model id as a harness sends it, without the route it took: provider, cloud (`vertex:`) and region prefixes, context and speed tags, and an effort written into the id. */
export function foldModelId(raw: string): string {
  return raw
    .trim()
    .replace(/\[1m\]$/i, "")
    .split("/")
    .pop()!
    .replace(/^(?:vertex|bedrock):/, "")
    .replace(/^antigravity-(?=gemini-)/, "")
    .replace(/^(?:us|eu|apac|global)\./, "")
    .replace(/^(?:openai|anthropic|google)\./, "")
    .replace(/-(?:us|eu)-sovereign$/, "")
    .replace(/-(?:ultrafast|fast)$/, "")
    .replace(/^((?:gemini|swe)-.+?)-(?:minimal|low|medium|high|xhigh|max)$/, "$1")
    .replace(/(\d)p(\d)/g, "$1.$2");
}

export interface UsageCount {
  label: string;
  turns: number;
  daily: number[];
  harnesses: string[];
}
export interface UsageCounts {
  days: string[];
  total: number;
  dayTotals: number[];
  /** By Priors model id. */ models: Map<string, UsageCount>;
  /** Turns on names Priors cannot place, the feed's unnamed buckets included. */ unplaced: number;
  /** Turns on models under the floor. */ small: number;
}

/** Turns per model and day over `days`. Every turn counts toward the totals; only models Priors knows, with MIN_USAGE_TURNS or more, are listed. */
export function countUsage(rows: UsageRow[], days: string[]): UsageCounts {
  const at = new Map(days.map((d, i) => [d, i]));
  const dayTotals = days.map(() => 0),
    models = new Map<string, UsageCount & { spellings: Map<string, number> }>();
  let total = 0,
    unplaced = 0;
  for (const { day, harness, model, turns: n } of rows) {
    const i = at.get(day),
      turns = Number(n);
    if (i === undefined || !(turns > 0)) continue;
    total += turns;
    dayTotals[i] += turns;
    const label = foldModelId(model ?? ""),
      named = label ? normalizeLabel(label) : undefined;
    if (!named?.ok) {
      unplaced += turns;
      continue;
    }
    const mine =
      models.get(named.modelId) ??
      models
        .set(named.modelId, { label, turns: 0, daily: days.map(() => 0), harnesses: [], spellings: new Map() })
        .get(named.modelId)!;
    mine.turns += turns;
    mine.daily[i] += turns;
    mine.spellings.set(label, (mine.spellings.get(label) ?? 0) + turns);
    if (harness && !mine.harnesses.includes(harness)) mine.harnesses = [...mine.harnesses, harness].sort();
  }
  // The commonest spelling names the row.
  const listed = [...models].filter(([, m]) => m.turns >= MIN_USAGE_TURNS),
    small = [...models.values()].reduce((a, m) => a + (m.turns < MIN_USAGE_TURNS ? m.turns : 0), 0);
  return {
    days,
    total,
    dayTotals,
    unplaced,
    small,
    models: new Map(
      listed.map(([id, { spellings, ...c }]) => [
        id,
        { ...c, label: [...spellings].sort((a, b) => b[1] - a[1])[0][0] },
      ]),
    ),
  };
}
