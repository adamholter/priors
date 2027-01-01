import type { PlanPromo, PlanResetEvent, PlanResets, ScrapeContext } from "../../src/data/types";

export const CLAUDE_RESETS_URL = "https://claude-resets.com/data/resets.json";
/** The newest resets from the trackers claude-resets.com copies its Codex and Gemini lists from, which it can trail by over a week. */
export const CODEX_RESETS_URL = "https://codex-resets.com/api/v1/resets";
export const GEMINI_RESETS_URL = "https://gemini-resets.com/api/v1/resets";

/**
 * Anthropic's Holiday 2026 promotion, from its terms (checked 2026-12-21): usage counts half toward the 5-hour and weekly limits, Fable included
 * on Max and Ultra, from 11am PT on December 21 to 4pm PT on January 3. Plans that started before it also got one banked reset, usable to
 * December 24, that clears 5-hour and weekly usage (Fable's included) and leaves the usual reset times alone.
 */
const HOLIDAY_2026 = "https://support.claude.com/en/articles/19096155";
export const PLAN_PROMOS: Record<string, PlanPromo[]> = {
  anthropic: [
    {
      from: "2026-12-21T19:00:00.000Z",
      until: "2027-01-04T00:00:00.000Z",
      multiple: 2,
      scope: "Pro, Max, Ultra, Team + seat-based Enterprise",
      url: HOLIDAY_2026,
    },
  ],
  // "We've doubled weekly limits for all Grok Bot users through January 4." Every X plan has one weekly pool for Grok, Grok Build and Grok Bot.
  xai: [
    {
      from: "2026-12-22T23:02:58.000Z",
      until: "2027-01-05T08:00:00.000Z",
      multiple: 2,
      url: "https://x.com/bot/status/2135511441415491678",
    },
  ],
};
/**
 * The end date on the promotion's own page ("From December 21, 2026 at 11am PT to January 3, 2027 at 4pm PT"), so an extension reaches plan
 * prices by itself. The date kept above stands when the page can't be read, says something else, or names a day over two months out.
 */
export function parsePromoEnd(html: string, promo: PlanPromo): string | undefined {
  const text = html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|\u00a0/g, " ")
    .replace(/\s+/g, " ");
  const m =
    /From December 21, 2026 at 11 ?am PT to ([A-Z][a-z]+ \d{1,2}, 20\d\d) at (\d{1,2})(?::(\d\d))? ?([ap])m PT/i.exec(
      text,
    );
  const end = m ? Date.parse(`${m[1]} ${m[2]}:${m[3] ?? "00"} ${m[4]}m PST`) : NaN,
    from = Date.parse(promo.from);
  return end > from && end < from + 60 * 86_400_000 ? new Date(end).toISOString() : undefined;
}
/** Resets read from the lab's own page before a tracker lists them. Each gives way once the tracker has one of its kind within three days of it. */
export const KEPT_RESETS: Record<string, PlanResetEvent[]> = {
  anthropic: [{ at: "2026-12-21T19:00:00.000Z", kind: "banked", scope: "Pro, Max, Ultra + Team", url: HOLIDAY_2026 }],
};
export function withKeptResets(labId: string, events: PlanResetEvent[]): PlanResetEvent[] {
  const missing = (KEPT_RESETS[labId] ?? []).filter(
    (k) =>
      !events.some(
        (e) =>
          e.kind === k.kind &&
          e.refills === k.refills &&
          Math.abs(Date.parse(e.at) - Date.parse(k.at)) < 3 * 86_400_000,
      ),
  );
  return missing.length ? [...events, ...missing].sort((a, b) => a.at.localeCompare(b.at)) : events;
}

interface TrackerEvent {
  date?: string;
  kind?: string;
  resetType?: string;
  scope?: string;
  url?: string;
  note?: string;
}
/** One lab's list in claude-resets.com's file. `policy` entries (a limit change, no refill) are not resets. */
function resetsIn(events: TrackerEvent[], scope?: string): PlanResetEvent[] {
  return events
    .filter((e) => e.kind === "reset" && e.date && Number.isFinite(Date.parse(e.date)))
    .map((e): PlanResetEvent => ({
      at: new Date(e.date!).toISOString(),
      kind: e.resetType === "banked" ? "banked" : "reset",
      scope: e.scope ?? scope,
      url: e.url,
    }))
    .sort((a, b) => a.at.localeCompare(b.at));
}

interface CodexResetsFile {
  providers?: { codex?: { events?: TrackerEvent[] } };
}
/**
 * OpenAI's Codex and ChatGPT resets, from the `codex` list claude-resets.com keeps beside Claude's. It replaced OpenTheRank's
 * page on 2026-12-30: that put a bot check in front of its reader on 29 December, which froze the history, and it listed a post of
 * 14 December that announces no reset.
 */
export function parseCodexResets(file: CodexResetsFile): PlanResetEvent[] {
  const events = file.providers?.codex?.events;
  if (!Array.isArray(events)) throw new Error("claude-resets.com: no Codex list in the file");
  const out = resetsIn(events, "all");
  if (out.length < 30) throw new Error(`claude-resets.com: ${out.length} Codex resets found; file changed?`);
  return out;
}

interface NewestResets {
  data?: {
    kind?: string;
    reset_type?: string;
    scope?: string;
    announced_at?: string;
    source?: { url?: string };
  }[];
}
/** The newest page of codex-resets.com's or gemini-resets.com's API (the same shape). */
export function parseNewestResets(file: NewestResets): PlanResetEvent[] {
  if (!Array.isArray(file.data)) throw new Error("unexpected shape");
  return resetsIn(
    file.data.map((e) => ({
      date: e.announced_at,
      kind: e.kind ?? "reset",
      resetType: e.reset_type,
      scope: e.scope,
      url: e.source?.url,
    })),
    "all",
  );
}
/** Adds the resets a lab's full history lacks. The same post, or one of the same kind within two hours, is the same reset. */
export function withNewest(history: PlanResetEvent[], newest: PlanResetEvent[]): PlanResetEvent[] {
  const missing = newest.filter(
    (n) =>
      !history.some(
        (e) =>
          (e.url && e.url === n.url) ||
          (e.kind === n.kind && Math.abs(Date.parse(e.at) - Date.parse(n.at)) < 2 * 3_600_000),
      ),
  );
  return missing.length ? [...history, ...missing].sort((a, b) => a.at.localeCompare(b.at)) : history;
}

interface ClaudeResetsFile {
  providers?: {
    claude?: { events?: TrackerEvent[] };
  };
}
/** The Nov 9, 2026 kind of grant: "Each restores only Fable usage on the weekly meter". */
const FABLE_ONLY = /restores only Fable|Fable[\s\d.]*reset grant/i;
/** claude-resets.com (CC BY 4.0): Anthropic's resets. `policy` entries (a limit change, no refill) are not resets. */
export function parseClaudeResets(file: ClaudeResetsFile): PlanResetEvent[] {
  const events = file.providers?.claude?.events;
  if (!Array.isArray(events)) throw new Error("claude-resets.com: unexpected file shape");
  const out = events
    .filter((e) => e.kind === "reset" && e.date && Number.isFinite(Date.parse(e.date)))
    .map((e): PlanResetEvent => ({
      at: new Date(e.date!).toISOString(),
      kind: e.resetType === "banked" ? "banked" : "reset",
      scope: e.scope,
      url: e.url,
      ...(e.resetType === "banked" && FABLE_ONLY.test(e.note ?? "") ? { refills: "fable" as const } : {}),
    }))
    .sort((a, b) => a.at.localeCompare(b.at));
  if (out.length < 5) throw new Error(`claude-resets.com: ${out.length} resets found; file changed?`);
  return out;
}

interface GeminiResetsFile {
  providers?: {
    gemini?: { events?: TrackerEvent[] };
  };
}
/**
 * Antigravity's Gemini quota resets, from the `gemini` list claude-resets.com keeps in the same file as Claude's (sourced from
 * gemini-resets.com, each checked against the X post that announced it, at that post's time). Read from that one file because
 * the scrape job replays side data between its twice-daily live reads, and a new address reads as missing until then: the first
 * day on gemini-resets.com's own file kept the hand-kept list's one reset live for hours (7 December 2026). That file ran five days
 * behind over Christmas, so `fetchPlanResets` adds what gemini-resets.com lists and it lacks, when that answers.
 */
export function parseGeminiResets(file: GeminiResetsFile): PlanResetEvent[] {
  const events = file.providers?.gemini?.events;
  if (!Array.isArray(events)) throw new Error("claude-resets.com: no Gemini list in the file");
  const out = resetsIn(events, "all");
  if (out.length < 10) throw new Error(`claude-resets.com: ${out.length} Gemini resets found; file changed?`);
  return out;
}

/**
 * Each lab's reset history. A lab whose source fails or changed shape is reported in `failed`, so the caller carries
 * its last history forward instead of dropping it (a missing history would silently price plans without resets).
 */
export async function fetchPlanResets(
  ctx: ScrapeContext,
): Promise<{ resets: PlanResets[]; failed: string[]; raw: Record<string, string> }> {
  const resets: PlanResets[] = [],
    failed: string[] = [],
    raw: Record<string, string> = {};
  // One file holds all three labs' lists: read once.
  let file: Promise<unknown> | undefined;
  const claudeFile = () =>
    (file ??= ctx.fetchText(CLAUDE_RESETS_URL).then((text) => {
      raw["claude-resets.json"] = text;
      return JSON.parse(text) as unknown;
    })) as Promise<ClaudeResetsFile & GeminiResetsFile & CodexResetsFile>;
  /** Never fails a lab: without it the full history stands. */
  const newest = (url: string) =>
    ctx
      .fetchText(url)
      .then((text) => {
        raw[`${new URL(url).hostname}.json`] = text;
        return parseNewestResets(JSON.parse(text) as NewestResets);
      })
      .catch((e: unknown): PlanResetEvent[] => {
        ctx.log(`${url}: newest resets not read (${e instanceof Error ? e.message : String(e)})`);
        return [];
      });
  const jobs: { labId: string; plan: string; source: string; url: string; run: () => Promise<PlanResetEvent[]> }[] = [
    {
      labId: "openai",
      plan: "ChatGPT / Codex",
      source: "claude-resets.com and codex-resets.com",
      url: "https://codex-resets.com/",
      run: async () => withNewest(parseCodexResets(await claudeFile()), await newest(CODEX_RESETS_URL)),
    },
    {
      labId: "google",
      plan: "Google AI (Antigravity)",
      source: "claude-resets.com and gemini-resets.com",
      url: "https://gemini-resets.com/",
      run: async () => withNewest(parseGeminiResets(await claudeFile()), await newest(GEMINI_RESETS_URL)),
    },
    {
      labId: "anthropic",
      plan: "Claude",
      source: "claude-resets.com",
      url: CLAUDE_RESETS_URL,
      run: async () => parseClaudeResets(await claudeFile()),
    },
    // Nobody lists resets for the X plans: this row carries their promotion.
    { labId: "xai", plan: "X", source: "x.com/bot", url: "https://x.com/bot", run: async () => [] },
  ];
  const promosOf = (labId: string) =>
    Promise.all(
      (PLAN_PROMOS[labId] ?? []).map(async (p): Promise<PlanPromo> => {
        // Only Anthropic's terms page states an end this can read.
        if (p.url !== HOLIDAY_2026) return p;
        const until = await ctx.fetchText(p.url).then(
          (html) => parsePromoEnd(html, p),
          () => undefined,
        );
        if (!until) ctx.log(`${labId}: promotion end not read from ${p.url}, kept ${p.until}`);
        else if (until !== p.until) ctx.log(`${labId}: promotion now ends ${until}, was ${p.until}`);
        return until ? { ...p, until } : p;
      }),
    );
  await Promise.all(
    jobs.map(async ({ run, ...meta }) => {
      try {
        const [events, promos] = await Promise.all([run(), promosOf(meta.labId)]);
        resets.push({ ...meta, events: withKeptResets(meta.labId, events), ...(promos.length ? { promos } : {}) });
      } catch (e) {
        failed.push(meta.labId);
        ctx.log(`${meta.source}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }),
  );
  if (!resets.some((r) => r.events.length)) throw new Error("no reset history could be read");
  for (const r of resets)
    ctx.log(
      `${r.labId}: ${r.events.length} resets (${r.events.filter((e) => e.kind !== "banked").length} regular), latest ${r.events.at(-1)?.at}`,
    );
  return { resets: resets.sort((a, b) => a.labId.localeCompare(b.labId)), failed, raw };
}
