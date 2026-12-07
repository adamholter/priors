/**
 * How T3 Code is used, model by model, from the turns people send (`provider.turn.sent`) in T3's own telemetry dashboard
 * (slophouse, shared with Adam by Theo): one row per UTC day and model over the last 30 whole days, every provider included.
 * It replaced Slopalytics' feed for usage share on 4 December 2026, which was showing little beyond Anthropic and OpenAI
 * models. Only turn counts leave the dashboard; it keeps install ids from accounts outside the team, so figures count turns, not
 * people, and the users floor the time figures use cannot be applied. In its place a model is listed (with its daily series) only
 * from MIN_USAGE_TURNS turns in the window, so a few people's sessions are never published as a model's usage; smaller ones count
 * toward the totals alone. One query a day, cached; a day-old answer stands for up to a week, past that the caller falls back.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { normalizeLabel } from "../../src/data/normalize";

export const T3_USAGE_DAYS = 30;
/** The least turns in the window behind a listed model. */
export const MIN_USAGE_TURNS = 1_000;
const CACHE_HOURS = 20, CACHE_MAX_DAYS = 7;
export const T3_USAGE_SQL = `SELECT toString(toDate(timestamp, 'UTC')) d, model, groupUniqArray(provider) p, count() n FROM events
 WHERE event = 'provider.turn.sent' AND timestamp >= toStartOfDay(now()) - toIntervalDay({days:UInt32}) AND timestamp < toStartOfDay(now()) AND position(provider, ':') = 0
 GROUP BY d, model ORDER BY d, n DESC LIMIT 100000`;

export type T3UsageRows = [day: string, model: string, providers: string[], turns: number][];

/** A model id as a harness sends it, without the route it took: provider, cloud (`vertex:`) and region prefixes, context and speed tags, and an effort written into the id. */
export function foldModelId(raw: string): string {
  return raw.trim().replace(/\[1m\]$/i, "").split("/").pop()!
    .replace(/^(?:vertex|bedrock):/, "").replace(/^antigravity-(?=gemini-)/, "")
    .replace(/^(?:us|eu|apac|global)\./, "").replace(/^(?:openai|anthropic|google)\./, "")
    .replace(/-(?:us|eu)-sovereign$/, "").replace(/-(?:ultrafast|fast)$/, "")
    .replace(/^((?:gemini|swe)-.+?)-(?:minimal|low|medium|high|xhigh|max)$/, "$1")
    .replace(/(\d)p(\d)/g, "$1.$2");
}

export interface UsageCount { label: string; turns: number; daily: number[]; harnesses: string[] }
export interface UsageCounts { days: string[]; total: number; dayTotals: number[]; /** By Priors model id. */ models: Map<string, UsageCount>; /** Turns on ids Priors cannot place, unrecorded ones included. */ unplaced: number; /** Turns on models under the floor. */ small: number }

/** Turns per model and day. Every turn counts toward the totals; only ids Priors knows, with MIN_USAGE_TURNS or more, are listed. */
export function countUsage(rows: T3UsageRows): UsageCounts {
  const days = [...new Set(rows.map((r) => r[0]))].sort(), at = new Map(days.map((d, i) => [d, i]));
  const dayTotals = days.map(() => 0), models = new Map<string, UsageCount & { spellings: Map<string, number> }>();
  let total = 0, unplaced = 0;
  for (const [day, model, providers, n] of rows) {
    const i = at.get(day)!, turns = Number(n);
    if (!(turns > 0)) continue;
    total += turns; dayTotals[i] += turns;
    const label = foldModelId(model), named = label ? normalizeLabel(label) : undefined;
    if (!named?.ok) { unplaced += turns; continue; }
    const mine = models.get(named.modelId) ?? models.set(named.modelId, { label, turns: 0, daily: days.map(() => 0), harnesses: [], spellings: new Map() }).get(named.modelId)!;
    mine.turns += turns; mine.daily[i] += turns;
    mine.spellings.set(label, (mine.spellings.get(label) ?? 0) + turns);
    mine.harnesses = [...new Set([...mine.harnesses, ...providers])].sort();
  }
  // The commonest spelling names the row.
  const listed = [...models].filter(([, m]) => m.turns >= MIN_USAGE_TURNS), small = [...models.values()].reduce((a, m) => a + (m.turns < MIN_USAGE_TURNS ? m.turns : 0), 0);
  return { days, total, dayTotals, unplaced, small, models: new Map(listed.map(([id, { spellings, ...c }]) => [id, { ...c, label: [...spellings].sort((a, b) => b[1] - a[1])[0][0] }])) };
}

/** The day's rows: cached under a day old, else asked for; an older answer (up to a week) if the dashboard cannot be read. */
export async function t3Usage(now: string, ask: (sql: string, days: number) => Promise<unknown[]>, log: (m: string) => void, cacheFile = path.join(homedir(), ".cache", "priors", "t3-usage.json")): Promise<T3UsageRows | undefined> {
  let cached: { fetchedAt: string; rows: T3UsageRows } | undefined;
  try { cached = JSON.parse(readFileSync(cacheFile, "utf8")); } catch { /* first run */ }
  const age = cached ? (Date.parse(now) - Date.parse(cached.fetchedAt)) / 3_600_000 : Infinity;
  if (cached && age < CACHE_HOURS) return cached.rows;
  try {
    const rows = await ask(T3_USAGE_SQL, T3_USAGE_DAYS) as T3UsageRows;
    if (rows.length < 100) throw new Error(`only ${rows.length} rows`);
    mkdirSync(path.dirname(cacheFile), { recursive: true });
    writeFileSync(cacheFile, JSON.stringify({ fetchedAt: now, rows }));
    return rows;
  } catch (e) {
    if (cached && age <= CACHE_MAX_DAYS * 24) { log(`T3 usage: ${(e as Error).message}; using the ${Math.round(age)} h old result`); return cached.rows; }
    log(`T3 usage: ${(e as Error).message}`);
    return undefined;
  }
}
