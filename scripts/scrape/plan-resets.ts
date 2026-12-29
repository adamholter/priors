import type { PlanPromo, PlanResetEvent, PlanResets, ScrapeContext } from "../../src/data/types";

export const CODEX_RESETS_URL = "https://opentherank.com/codex-reset";
export const CLAUDE_RESETS_URL = "https://claude-resets.com/data/resets.json";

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

const attr = (tag: string, name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1];

/**
 * OpenTheRank's Codex reset tracker (Tibo's, linked to his posts). Every reset is a `cx-stamp` element with an ISO
 * time (`data-at`), a type (`regular`, `banked` or `both`) and the X post id. Throws when the page has too few to be right.
 */
export function parseCodexResets(html: string): PlanResetEvent[] {
  const seen = new Set<string>(),
    events: PlanResetEvent[] = [];
  for (const m of html.matchAll(/<(?:a|span)\b[^>]*class="cx-stamp"[^>]*>/g)) {
    const at = attr(m[0], "data-at"),
      type = attr(m[0], "data-type"),
      id = attr(m[0], "data-id");
    if (!at || !Number.isFinite(Date.parse(at)) || seen.has(id ?? at)) continue;
    seen.add(id ?? at);
    events.push({
      at: new Date(at).toISOString(),
      kind: type === "banked" ? "banked" : type === "both" ? "both" : "reset",
      scope: "all",
      url: id ? `https://x.com/thsottiaux/status/${id}` : undefined,
    });
  }
  if (events.length < 30) throw new Error(`OpenTheRank: ${events.length} resets found; page changed?`);
  return events.sort((a, b) => a.at.localeCompare(b.at));
}

interface ClaudeResetsFile {
  providers?: {
    claude?: {
      events?: { date?: string; kind?: string; resetType?: string; scope?: string; url?: string; note?: string }[];
    };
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
    gemini?: { events?: { date?: string; kind?: string; resetType?: string; scope?: string; url?: string }[] };
  };
}
/**
 * Antigravity's Gemini quota resets, from the `gemini` list claude-resets.com keeps in the same file as Claude's (sourced from
 * gemini-resets.com, each checked against the X post that announced it, at that post's time). Read from that one file because
 * the scrape job replays side data between its twice-daily live reads, and a new address reads as missing until then: the first
 * day on gemini-resets.com's own file kept the hand-kept list's one reset live for hours (7 December 2026).
 */
export function parseGeminiResets(file: GeminiResetsFile): PlanResetEvent[] {
  const events = file.providers?.gemini?.events;
  if (!Array.isArray(events)) throw new Error("claude-resets.com: no Gemini list in the file");
  const out = events
    .filter((e) => e.kind === "reset" && e.date && Number.isFinite(Date.parse(e.date)))
    .map((e): PlanResetEvent => ({
      at: new Date(e.date!).toISOString(),
      kind: e.resetType === "banked" ? "banked" : "reset",
      scope: e.scope ?? "all",
      url: e.url,
    }))
    .sort((a, b) => a.at.localeCompare(b.at));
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
  // One file holds Claude's and Gemini's lists: read once for both.
  let file: Promise<unknown> | undefined;
  const claudeFile = () =>
    (file ??= ctx.fetchText(CLAUDE_RESETS_URL).then((text) => {
      raw["claude-resets.json"] = text;
      return JSON.parse(text) as unknown;
    })) as Promise<ClaudeResetsFile & GeminiResetsFile>;
  const jobs: { labId: string; plan: string; source: string; url: string; run: () => Promise<PlanResetEvent[]> }[] = [
    {
      labId: "openai",
      plan: "ChatGPT / Codex",
      source: "OpenTheRank Codex reset tracker",
      url: CODEX_RESETS_URL,
      run: async () => {
        const html = await ctx.fetchText(CODEX_RESETS_URL);
        raw["codex-reset.html"] = html;
        return parseCodexResets(html);
      },
    },
    {
      labId: "google",
      plan: "Google AI (Antigravity)",
      source: "claude-resets.com (from gemini-resets.com)",
      url: CLAUDE_RESETS_URL,
      run: async () => parseGeminiResets(await claudeFile()),
    },
    {
      labId: "anthropic",
      plan: "Claude",
      source: "claude-resets.com",
      url: CLAUDE_RESETS_URL,
      run: async () => parseClaudeResets(await claudeFile()),
    },
  ];
  const promosOf = (labId: string) =>
    Promise.all(
      (PLAN_PROMOS[labId] ?? []).map(async (p): Promise<PlanPromo> => {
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
  if (!resets.length) throw new Error("no reset history could be read");
  for (const r of resets)
    ctx.log(
      `${r.labId}: ${r.events.length} resets (${r.events.filter((e) => e.kind !== "banked").length} regular), latest ${r.events.at(-1)?.at}`,
    );
  return { resets: resets.sort((a, b) => a.labId.localeCompare(b.labId)), failed, raw };
}
