/**
 * prinzbench (prinz, prinzbench.prinzai.com): a lawyer's private benchmark of 25 legal research questions in a niche
 * area of U.S. law and 8 needle-in-the-haystack web search questions. Each question is asked three times and graded by
 * hand at pass@1 by the author (not blind), 99 points in all (75 legal, 24 search). Models are run in their own apps and
 * CLIs (ChatGPT, Codex, claude.ai, AI Studio, kimi.com, ...) with web search.
 *
 * Since v1.1 (2026-11-28) the board lives on its own site, behind a Cloudflare challenge, so it is read in the shared
 * headless browser: the page's own `/api/models` JSON (name, legal, search, ARL, early access). If the site cannot be
 * read, the older GitHub README table (v1, frozen at July 2026) is the fallback. Value is legal + search; the
 * sub-scores and ARL (average response length in words) are in `details`. API efforts in parentheses ("(Max)",
 * "(xhigh)") go to `effort`. ChatGPT's thinking-time settings ("(Extended)", "(Heavy)") have no published API
 * equivalent, so they stay in the label and the row takes the model's highest known effort. Rows are emitted best
 * first, so where several settings land on one variant the build keeps the best.
 */
import type { RawRow, ScrapeResult, Source } from "../../../src/data/types";
import { num } from "../harness";
import { splitLabel } from "./_board";

const REPO = "https://github.com/prinz-ai/prinzbench";
const SITE = "https://prinzbench.prinzai.com/";
const LEGAL_OUT_OF = 75, SEARCH_OUT_OF = 24;
const RAW = "https://raw.githubusercontent.com/prinz-ai/prinzbench";
const README = `${RAW}/main/README.md`, README_COMMITS = "https://api.github.com/repos/prinz-ai/prinzbench/commits?path=README.md&per_page=10";
export const PRINZBENCH_ID = "prinzbench";

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** "Last updated on July 18, 2026" → "2026-07-18". */
function updatedOn(block: string): string | undefined {
  const m = block.match(/Last updated on\s+([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})/i);
  const month = m ? MONTHS.indexOf(m[1].toLowerCase()) + 1 : 0;
  return m && month ? `${m[3]}-${String(month).padStart(2, "0")}-${m[2].padStart(2, "0")}` : undefined;
}

export function parsePrinzbench(md: string): { rows: RawRow[]; outOf: number; updated?: string } {
  const block = md.match(/<!--\s*LEADERBOARD_START\s*-->([\s\S]*?)<!--\s*LEADERBOARD_END\s*-->/)?.[1];
  if (!block) throw new Error("prinzbench README has no LEADERBOARD_START/END block");
  const cells = (line: string) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
  const lines = block.split(/\r?\n/).filter((l) => l.trim().startsWith("|"));
  const header = cells(lines[0] ?? "");
  const col = (re: RegExp) => header.findIndex((h) => re.test(h));
  const outOfCol = (i: number) => num(header[i]?.match(/x\s*\/\s*(\d+)/i)?.[1]);
  // "\bsearch" so the "Legal Research" column does not match.
  const iModel = col(/^model$/i), iFull = col(/full/i), iLegal = col(/legal/i), iSearch = col(/\bsearch\b/i);
  const outOf = outOfCol(iFull);
  if (iModel < 0 || iFull < 0 || !outOf) throw new Error(`prinzbench leaderboard columns changed: ${header.join(" | ")}`);
  const legalOutOf = outOfCol(iLegal), searchOutOf = outOfCol(iSearch);

  const rows: RawRow[] = [];
  for (const line of lines.slice(1)) {
    const c = cells(line);
    if (c.every((x) => /^:?-+:?$/.test(x))) continue;
    const shown = c[iModel] ?? "", value = num(c[iFull]);
    if (!shown || value == null) continue;
    const earlyAccess = /\*\s*$/.test(shown);
    const plain = shown.replace(/\s*\*+\s*$/, "").trim();
    const { label, effort } = splitLabel(plain);
    const legal = iLegal >= 0 ? num(c[iLegal]) : undefined, search = iSearch >= 0 ? num(c[iSearch]) : undefined;
    const parts = [plain];
    if (legal != null) parts.push(`Legal Research ${legal}/${legalOutOf ?? "?"}`);
    if (search != null) parts.push(`Search ${search}/${searchOutOf ?? "?"}`);
    if (earlyAccess) parts.push("accessed in early testing, before public release");
    rows.push({
      benchmarkId: PRINZBENCH_ID, modelLabel: label, effort, value, sourceUrl: REPO,
      note: parts.join(" · "),
      details: { legalResearch: legal, legalResearchOutOf: legalOutOf, search, searchOutOf, earlyAccess },
    });
  }
  if (!rows.length) throw new Error("prinzbench leaderboard had no rows");
  rows.sort((a, b) => b.value - a.value);
  return { rows, outOf, updated: updatedOn(block) };
}

type SiteModel = { name?: unknown; legal?: unknown; search?: unknown; arl?: unknown; earlyAccess?: unknown };

/** The site's `/api/models` body: `{ models: [{ name, legal, search, arl, earlyAccess, ... }] }`. */
export function parseSiteModels(body: unknown): RawRow[] {
  const models = (body as { models?: SiteModel[] })?.models;
  if (!Array.isArray(models) || !models.length) throw new Error("prinzbench /api/models has no models");
  const rows: RawRow[] = [];
  for (const m of models) {
    const name = typeof m.name === "string" ? m.name.trim() : "", legal = num(m.legal as number), search = num(m.search as number);
    if (!name || legal == null || search == null) throw new Error(`prinzbench /api/models row changed shape: ${JSON.stringify(m)}`);
    if (legal > LEGAL_OUT_OF || search > SEARCH_OUT_OF) throw new Error(`prinzbench scale changed: ${name} legal ${legal}, search ${search}`);
    const earlyAccess = m.earlyAccess === true || m.earlyAccess === 1, arl = num(m.arl as number);
    const { label, effort } = splitLabel(name.replace(/\s*\*+\s*$/, ""));
    const parts = [name, `Legal Research ${legal}/${LEGAL_OUT_OF}`, `Search ${search}/${SEARCH_OUT_OF}`];
    if (arl != null) parts.push(`average response ${Math.round(arl)} words`);
    if (earlyAccess) parts.push("accessed in early testing, before public release");
    rows.push({
      benchmarkId: PRINZBENCH_ID, modelLabel: label, effort, value: legal + search, sourceUrl: SITE, note: parts.join(" · "),
      details: { legalResearch: legal, legalResearchOutOf: LEGAL_OUT_OF, search, searchOutOf: SEARCH_OUT_OF, earlyAccess, ...(arl != null ? { arlWords: Math.round(arl * 10) / 10 } : {}) },
    });
  }
  rows.sort((a, b) => b.value - a.value);
  return rows;
}

export const hasLeaderboard = (md: string) => /<!--\s*LEADERBOARD_START\s*-->/.test(md);

/**
 * The README on main, or, when it no longer carries the leaderboard (a November 2026 upload replaced it with another of the
 * author's documents), the newest earlier version that does, so the published scores stay readable.
 */
export async function latestBoard(fetchText: (url: string) => Promise<string>): Promise<{ md: string; commit?: string }> {
  const md = await fetchText(README);
  if (hasLeaderboard(md)) return { md };
  for (const { sha } of JSON.parse(await fetchText(README_COMMITS)) as { sha: string }[]) {
    const old = await fetchText(`${RAW}/${sha}/README.md`);
    if (hasLeaderboard(old)) return { md: old, commit: sha.slice(0, 7) };
  }
  throw new Error("prinzbench: no recent README has a leaderboard");
}

const source: Source = {
  id: "prinzbench",
  name: "PrinzBench",
  url: SITE,
  // The page only carries the challenge; the scores are this one answer.
  watchUrls: /\/api\/models$|README\.md$|\/commits/,
  async scrape(ctx): Promise<ScrapeResult> {
    const outOf = LEGAL_OUT_OF + SEARCH_OUT_OF;
    let rows: RawRow[], raw: Record<string, string>, note: string, updated: string | undefined;
    try {
      const body = await ctx.withPage(SITE, async (page) => {
        await page.waitForFunction(() => !/just a moment/i.test(document.title), undefined, { timeout: 60_000 });
        return page.evaluate(async () => { const r = await fetch("/api/models", { cache: "no-store" }); if (!r.ok) throw new Error(`${r.status} /api/models`); return r.text(); });
      });
      rows = parseSiteModels(JSON.parse(body));
      raw = { "models.json": body };
      note = `${rows.length} rows from prinzbench.prinzai.com`;
    } catch (e) {
      ctx.log(`prinzbench site unreadable (${e instanceof Error ? e.message : e}); falling back to the GitHub README`);
      const { md, commit } = await latestBoard(ctx.fetchText);
      const r = parsePrinzbench(md);
      rows = r.rows; updated = r.updated; raw = { "README.md": md };
      note = `${rows.length} rows from the GitHub README (site unreadable), updated ${updated ?? "?"}${commit ? `, read from ${commit}` : ""}`;
    }
    return {
      benchmarks: [{
        id: PRINZBENCH_ID, name: "PrinzBench", shortName: "PrinzBench", sourceId: this.id, url: SITE, lastUpdated: updated,
        description: `A lawyer's private benchmark: 25 legal research questions in a niche area of U.S. law (find the statutes, regulations and guidance online, then reach the right conclusion) and 8 needle-in-the-haystack web search questions. Each is asked three times and hand-graded by the author at pass@1, not blind; score out of ${outOf}. Version 1.1 (November 2026) also reports average response length. OpenAI's Pro models are no longer tested.`,
        normalization: { kind: "linear", min: 0, max: outOf },
        unit: "score", higherIsBetter: true, category: "knowledge", eligibleForDefault: false, defaultWeight: 0,
      }],
      rows, raw, notes: [note],
    };
  },
};
export default source;
