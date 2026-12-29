/**
 * The shared model-effort report contains only aggregate counts, timings and tokens. It covers
 * completed turns with token counts over complete days, including subagents. Keep time and cost
 * on the same report, with a shorter token window where the dashboard also publishes that row.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { EFFORT_ORDER, type RawRow, type ScrapeResult, type Source } from "../../../src/data/types";
import { T3_MIN_USERS } from "../../../src/data/task-metrics";

export const T3_TURN_TIME_ID = "t3-turn-time";
const SITE = "https://t3.codes";
const DASHBOARD = "https://slophouse.ineededadomain.com";
/** The least installs and turns behind a published figure. Low on purpose: every effort of a new model should show; the time chart's Advanced filter raises it. */
export const MIN_USERS = T3_MIN_USERS,
  MIN_TURNS = 30;
const DAYS = 30,
  CACHE_MAX_DAYS = 7;
export const TOKEN_DAYS = 7;
/** Explicit-effort turns that count as a setting even when unstated turns outnumber them twenty to one. */
const EXPLICIT_MIN_TURNS = 1_000;
const EFFORTS = new Set<string>(EFFORT_ORDER);
/** Ids that are not the plain model: provider or region prefixes (`openai.`, `us.anthropic.`), fast and sovereign modes, composites, an effort in a non-Gemini id, and aliases with no version (`opus`). */
const NOT_PLAIN =
  /[:[\]"\s/]|^[a-z-]+\.|^fusion-|^claude-deepseek-|-dd-los-|-(fast|build|turbo|sidekick|ultrafast|sovereign|latest|contributor)(-|$)|-(minimal|low|medium|high|xhigh|max|persistent)$|^[^0-9]*$/;

/**
 * Token columns (older cached payloads stop at outputTokens): turns with token counts, then their average tokens by kind. T3's
 * inputTokens includes cached reads and cache writes for every harness (cached plus written never exceeds it), so fresh input is
 * the rest.
 */
type Effort = [
  eff: string,
  turns: number,
  users: number,
  meanSec: number | null,
  medianSec: number | null,
  p90Sec: number | null,
  outputTokens: number | null,
  tokenTurns?: number,
  fresh?: number | null,
  cached?: number | null,
  written?: number | null,
  tokenOutput?: number | null,
  tokenUsers?: number,
  recentTurns?: number,
  recentFresh?: number | null,
  recentCached?: number | null,
  recentWritten?: number | null,
  recentOutput?: number | null,
  recentUsers?: number,
];
/** Bumped when the query changes, so a cached payload from the old query is refetched instead of served for up to a day. */
export const T3_PAYLOAD_VERSION = 7;
export type T3Payload = {
  version?: number;
  fetchedAt: string;
  start: string;
  end: string;
  /** First day of the token window (version 6 on). */ tokenStart?: string;
  rows: [base: string, total: number, efforts: Effort[]][];
  /** Provider, regional and fast-mode ids already dropped from `rows`. */ leftOut?: number;
};

export function parseT3Telemetry(p: T3Payload): Pick<ScrapeResult, "benchmarks" | "rows" | "notes"> {
  const window = `${p.start} to ${p.end}`,
    tokenWindow = p.tokenStart ? `${p.tokenStart} to ${p.end}` : window;
  const rows: RawRow[] = [];
  let skipped = p.leftOut ?? 0;
  for (const [base, , efforts] of p.rows) {
    if (!base || NOT_PLAIN.test(base)) {
      skipped++;
      continue;
    }
    const usable = efforts.filter(
      ([eff, n, u, mean]) =>
        (eff === "" || EFFORTS.has(eff)) && n >= MIN_TURNS && u >= MIN_USERS && typeof mean === "number" && mean > 0,
    );
    // No effort recorded means the harness default, which differs by harness: it stands in only for a model run (almost) without an
    // explicit effort, such as Composer 2.5, where a stray handful of "high" turns is noise rather than a setting. A thousand explicit
    // turns are a setting however many go unstated: Gemini 4 Hydrogen, 7,143 turns across four efforts beside 191,246 unstated
    // (Antigravity) on 27 November 2026, lost its per-effort rows, and with them its cost per task, under the 5% share alone.
    const explicit = usable.filter(([eff]) => eff !== ""),
      unstated = usable.filter(([eff]) => eff === "");
    const turns = (list: Effort[]) => list.reduce((a, [, n]) => a + n, 0);
    const pick =
      explicit.length && turns(explicit) >= Math.min(0.05 * turns(usable), EXPLICIT_MIN_TURNS) ? explicit : unstated;
    for (const [eff, n, u, mean, median, p90, out, ...tok] of pick) {
      // Tokens by kind for an average turn, which scripts/scrape/t3-costs.ts prices at the model's list price: from the token window
      // (TOKEN_DAYS) when it clears the bar, else the full window. Some harnesses send no token counts (Antigravity often), so the
      // turns and users behind the tokens must clear the same bar on their own.
      const tokens = (
        [
          [tok[6], tok[7], tok[8], tok[9], tok[10], tok[11], tokenWindow],
          [tok[0], tok[1], tok[2], tok[3], tok[4], tok[5], window],
        ] as const
      ).find(
        ([turns, , , , output, users]) =>
          (turns ?? 0) >= MIN_TURNS &&
          (users ?? 0) >= MIN_USERS &&
          typeof output === "number" &&
          output > 0 &&
          turns !== undefined,
      );
      const perTurn = tokens && {
        fresh: tokens[1] ?? 0,
        cached: tokens[2] ?? 0,
        written: tokens[3] ?? 0,
        output: tokens[4]!,
      };
      rows.push({
        benchmarkId: T3_TURN_TIME_ID,
        modelLabel: base.replace(/(\d)p(\d)/g, "$1.$2"),
        ...(eff ? { effort: eff } : { effortUnstated: true }),
        value: Math.round((mean! / 60) * 100) / 100,
        durationSec: mean!,
        ...(typeof out === "number" && out > 0 ? { outputTokens: out } : {}),
        sourceUrl: SITE,
        note: `mean of ${n.toLocaleString("en-US")} completed turns from ${u.toLocaleString("en-US")} T3 Code installs, ${window}${eff ? "" : "; effort not recorded (harness default)"}`,
        details: {
          users: u,
          turns: n,
          medianSec: median ?? undefined,
          p90Sec: p90 ?? undefined,
          window,
          ...(tokens ? { perTurn, tokenTurns: tokens[0], tokenUsers: tokens[5], tokenWindow: tokens[6] } : {}),
        },
      });
    }
  }
  if (rows.length < 10) throw new Error(`T3 telemetry: ${rows.length} rows; query or schema changed?`);
  return {
    benchmarks: [
      {
        id: T3_TURN_TIME_ID,
        name: "T3 Code minutes per turn by effort",
        shortName: "T3 min/turn (effort)",
        sourceId: "t3-telemetry",
        url: SITE,
        lastUpdated: p.fetchedAt.slice(0, 10),
        description: `Mean time for a completed T3 Code turn with token counts, including tool calls, waits and subagent turns (${window}). Each result covers at least ${MIN_USERS} installs and ${MIN_TURNS} turns.`,
        unit: "score",
        higherIsBetter: false,
        category: "speed",
        eligibleForDefault: false,
        defaultWeight: 0,
      },
    ],
    rows,
    notes: [
      `${rows.length} model-efforts from ${p.rows.length + (p.leftOut ?? 0)} model ids (${skipped} provider, regional or fast-mode ids left out), ${window}`,
    ],
  };
}

type Report = { columns: { name: string }[]; rows: unknown[][]; fetchedAt: string };
const fields = [
  "model",
  "effort",
  "turns",
  "installs",
  "avg_s",
  "median_s",
  "p90_s",
  "fresh",
  "cached",
  "written",
  "output",
];
type Row = [string, string, number, number, number, number, number, number, number, number, number];

/** The chart exposes distinct installs per label. Summing across aliases would count some installs twice.
 * Keep the largest qualifying sample per normalized id and effort, and price that same label only. */
function chartRows(report: Report) {
  if (!Array.isArray(report.columns) || !Array.isArray(report.rows) || !Number.isFinite(Date.parse(report.fetchedAt)))
    throw new Error("Invalid model-effort report");
  const indexes = fields.map((key) => report.columns.findIndex((c) => c.name === key));
  if (indexes.includes(-1)) throw new Error("Missing model-effort columns");
  const rows = new Map<string, Row>();
  for (const row of report.rows) {
    const values = indexes.map((i) => row[i]);
    if (
      typeof values[0] !== "string" ||
      typeof values[1] !== "string" ||
      !values.slice(2).every((v) => typeof v === "number" && Number.isFinite(v) && v >= 0)
    )
      continue;
    const [model, effort, n, u, mean] = values as Row;
    if (n < MIN_TURNS || u < MIN_USERS || !mean) continue;
    rows.set(JSON.stringify([model, effort]), values as Row);
  }
  return rows;
}

const offsetDay = (t: number, days: number) => day(t - days * 86_400_000);
export function sharedTelemetry(month: Report, week?: Report): T3Payload {
  const samples = chartRows(month),
    now = Date.parse(month.fetchedAt);
  const recent = week && day(Date.parse(week.fetchedAt)) === day(now) ? chartRows(week) : undefined;
  const models = new Map<string, Map<string, Effort>>(),
    leftOut = new Set<string>();
  for (const [key, [model, raw, n, u, mean, median, p90, fresh, cached, written, out]] of samples) {
    const suffix = /^(gemini-.+)-(minimal|low|medium|high|xhigh|max)$/.exec(model);
    if (suffix && raw && raw !== suffix[2]) continue;
    const base = (suffix?.[1] ?? model)
      .replace(/\[1m\]$/, "")
      .replace(/^(claude-[a-z]+-[0-9]+)\.([0-9]+)$/, "$1-$2")
      .replace(/^deepseek-v([0-9])([0-9])-/, "deepseek-v$1.$2-");
    const eff = suffix?.[2] ?? raw;
    if (NOT_PLAIN.test(base)) {
      leftOut.add(base);
      continue;
    }
    if (eff && !EFFORTS.has(eff)) continue;
    const byEffort = models.get(base) ?? new Map<string, Effort>();
    if ((byEffort.get(eff)?.[1] ?? 0) >= n) continue;
    const short = recent?.get(key);
    const value: Effort = [eff, n, u, mean, median, p90, out, n, fresh, cached, written, out, u];
    if (short) value.push(short[2], short[7], short[8], short[9], short[10], short[3]);
    byEffort.set(eff, value);
    models.set(base, byEffort);
  }
  const rows: T3Payload["rows"] = Array.from(models, ([base, efforts]) => [
    base,
    [...efforts.values()].reduce((n, e) => n + e[1], 0),
    [...efforts.values()],
  ]);
  rows.sort((a, b) => b[1] - a[1]); // Prefer the most common spelling during cross-source deduplication.
  return {
    version: T3_PAYLOAD_VERSION,
    fetchedAt: month.fetchedAt,
    start: offsetDay(now, DAYS),
    end: offsetDay(now, 1),
    tokenStart: offsetDay(now, TOKEN_DAYS),
    rows,
    ...(leftOut.size ? { leftOut: leftOut.size } : {}),
  };
}

/** Netscape cookie jar (curl -c) to a Cookie header. The value is Adam's session: never logged or written anywhere else. */
function cookieHeader(jar: string): string {
  return readFileSync(jar, "utf8")
    .split("\n")
    .map((l) => l.replace(/^#HttpOnly_/, ""))
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => l.split("\t"))
    .filter((f) => f.length >= 7)
    .map((f) => `${f[5]}=${f[6].trim()}`)
    .join("; ");
}

const day = (t: number) => new Date(t).toISOString().slice(0, 10);

/**
 * One aggregate query on T3's telemetry dashboard, signed with this machine's agent token (`~/.config/slophouse/token`, from the
 * dashboard's own connect flow: `POST /agent/connect`, approved on its /device page). The browser session cookie it replaced lasted
 * 30 days and expired on 2026-12-06; it stays as a fallback. Either goes only to the dashboard and is never logged.
 */
async function sharedChart(days: number): Promise<Report> {
  const tokenFile = process.env.PRIORS_SLOPHOUSE_TOKEN_FILE ?? path.join(homedir(), ".config/slophouse/token");
  const jar = process.env.PRIORS_SLOPHOUSE_JAR ?? path.join(homedir(), "Projects/overnight-2026-10-20/data/b81/.jar");
  const auth: Record<string, string> | undefined = existsSync(tokenFile)
    ? { Authorization: `Bearer ${readFileSync(tokenFile, "utf8").trim()}` }
    : existsSync(jar)
      ? { Cookie: cookieHeader(jar), Origin: DASHBOARD, "Sec-Fetch-Site": "same-origin" }
      : undefined;
  if (!auth) throw new Error("no slophouse token on this machine");
  const res = await fetch(`${DASHBOARD}/api/query`, {
    method: "POST",
    signal: AbortSignal.timeout(150_000),
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify({ chartId: "model-effort", days }),
  });
  if (res.status === 401 || res.status === 403)
    throw new Error(
      `slophouse token refused (${res.status}); connect again: POST ${DASHBOARD}/agent/connect and approve it on the dashboard`,
    );
  if (!res.ok) throw new Error(`slophouse ${res.status}`);
  return (await res.json()) as Report;
}

const source: Source = {
  id: "t3-telemetry",
  name: "T3 Code telemetry (by effort)",
  url: SITE,
  // A signed-in dashboard with its own day-long cache: read with each routine batch.
  live: true,
  async scrape(ctx): Promise<ScrapeResult> {
    const cacheFile = path.join(homedir(), ".cache", "priors", "t3-telemetry.json");
    let cached: T3Payload | undefined;
    try {
      cached = JSON.parse(readFileSync(cacheFile, "utf8")) as T3Payload;
    } catch {
      /* first run */
    }
    const age = cached ? (Date.parse(ctx.now) - Date.parse(cached.fetchedAt)) / 3_600_000 : Infinity;
    // The report excludes today, so the same UTC day needs no second query.
    let payload =
      cached && cached.version === T3_PAYLOAD_VERSION && day(Date.parse(cached.fetchedAt)) === day(Date.parse(ctx.now))
        ? cached
        : undefined;
    if (!payload) {
      try {
        // One after the other: asked at once, the dashboard answers no sooner (cold, 21 s in turn against 22 to 37 s at once, 2026-12-26).
        const month = await sharedChart(DAYS);
        const week = await sharedChart(TOKEN_DAYS).catch((e) => {
          ctx.log(`T3 telemetry: weekly tokens unavailable: ${(e as Error).message}`);
          return undefined;
        });
        payload = sharedTelemetry(month, week);
        parseT3Telemetry(payload); // Never replace a good cache with a truncated or incompatible report.
        mkdirSync(path.dirname(cacheFile), { recursive: true });
        writeFileSync(cacheFile, JSON.stringify(payload));
      } catch (e) {
        // A day or two old is still the same 30-day window give or take; past a week the build carries the last snapshot's rows instead.
        if (!cached || cached.version !== T3_PAYLOAD_VERSION || age > CACHE_MAX_DAYS * 24) throw e;
        ctx.log(`T3 telemetry: ${(e as Error).message}; using the ${Math.round(age)} h old result`);
        payload = cached;
      }
    }
    return { ...parseT3Telemetry(payload), raw: { "t3-telemetry.json": JSON.stringify(payload) } };
  },
};
export default source;
