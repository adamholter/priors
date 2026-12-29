/**
 * prinzbench (prinz, prinzbench.prinzai.com): a lawyer's private benchmark of 25 legal research questions in a niche
 * area of U.S. law and 8 needle-in-the-haystack web search questions. Each question is asked three times and graded by
 * hand at pass@1 by the author (not blind), 99 points in all (75 legal, 24 search). Models are run in their own apps and
 * CLIs (ChatGPT, Codex, claude.ai, AI Studio, kimi.com, ...) with web search.
 *
 * Since v1.1 (2026-11-28) the board lives on its own site, behind a Cloudflare challenge, so it is read in the shared
 * headless browser: the page's own `/api/models` JSON (name, legal, search, ARL, early access). If the site cannot be
 * read the scrape fails and the last good rows stay: the GitHub README table is v1, frozen at July 2026. Value is legal + search; the
 * sub-scores and ARL (average response length in words) are in `details`. API efforts in parentheses ("(Max)",
 * "(xhigh)") go to `effort`. ChatGPT's thinking-time settings ("(Extended)", "(Heavy)") have no published API
 * equivalent, so they stay in the label and the row takes the model's highest known effort. Rows are emitted best
 * first, so where several settings land on one variant the build keeps the best.
 */
import type { RawRow, ScrapeResult, Source } from "../../../src/data/types";
import { num } from "../harness";
import { splitLabel } from "./_board";

const SITE = "https://prinzbench.prinzai.com/";
const LEGAL_OUT_OF = 75,
  SEARCH_OUT_OF = 24;
export const PRINZBENCH_ID = "prinzbench";

type SiteModel = { name?: unknown; legal?: unknown; search?: unknown; arl?: unknown; earlyAccess?: unknown };

/** The site's `/api/models` body: `{ models: [{ name, legal, search, arl, earlyAccess, ... }] }`. */
export function parseSiteModels(body: unknown): RawRow[] {
  const models = (body as { models?: SiteModel[] })?.models;
  if (!Array.isArray(models) || !models.length) throw new Error("prinzbench /api/models has no models");
  const rows: RawRow[] = [];
  for (const m of models) {
    const name = typeof m.name === "string" ? m.name.trim() : "",
      legal = num(m.legal as number),
      search = num(m.search as number);
    if (!name || legal == null || search == null)
      throw new Error(`prinzbench /api/models row changed shape: ${JSON.stringify(m)}`);
    if (legal > LEGAL_OUT_OF || search > SEARCH_OUT_OF)
      throw new Error(`prinzbench scale changed: ${name} legal ${legal}, search ${search}`);
    const earlyAccess = m.earlyAccess === true || m.earlyAccess === 1,
      arl = num(m.arl as number);
    const { label, effort } = splitLabel(name.replace(/\s*\*+\s*$/, ""));
    const parts = [name, `Legal Research ${legal}/${LEGAL_OUT_OF}`, `Search ${search}/${SEARCH_OUT_OF}`];
    if (arl != null) parts.push(`average response ${Math.round(arl)} words`);
    if (earlyAccess) parts.push("accessed in early testing, before public release");
    rows.push({
      benchmarkId: PRINZBENCH_ID,
      modelLabel: label,
      effort,
      value: legal + search,
      sourceUrl: SITE,
      note: parts.join(" · "),
      details: {
        legalResearch: legal,
        legalResearchOutOf: LEGAL_OUT_OF,
        search,
        searchOutOf: SEARCH_OUT_OF,
        earlyAccess,
        ...(arl != null ? { arlWords: Math.round(arl * 10) / 10 } : {}),
      },
    });
  }
  rows.sort((a, b) => b.value - a.value);
  return rows;
}

const source: Source = {
  id: "prinzbench",
  name: "PrinzBench",
  url: SITE,
  // The page only carries the challenge; the scores are this one answer.
  watchUrls: /\/api\/models$/,
  async scrape(ctx): Promise<ScrapeResult> {
    const outOf = LEGAL_OUT_OF + SEARCH_OUT_OF;
    const body = await ctx.withPage(SITE, async (page) => {
      await page.waitForFunction(() => !/just a moment/i.test(document.title), undefined, { timeout: 60_000 });
      return page.evaluate(async () => {
        const r = await fetch("/api/models", { cache: "no-store" });
        if (!r.ok) throw new Error(`${r.status} /api/models`);
        return r.text();
      });
    });
    const rows = parseSiteModels(JSON.parse(body));
    return {
      benchmarks: [
        {
          id: PRINZBENCH_ID,
          name: "PrinzBench",
          shortName: "PrinzBench",
          sourceId: this.id,
          url: SITE,
          description: `A lawyer's private benchmark: 25 legal research questions in a niche area of U.S. law (find the statutes, regulations and guidance online, then reach the right conclusion) and 8 needle-in-the-haystack web search questions. Each is asked three times and hand-graded by the author at pass@1, not blind; score out of ${outOf}. Version 1.1 (November 2026) also reports average response length. OpenAI's Pro models are no longer tested.`,
          normalization: { kind: "linear", min: 0, max: outOf },
          unit: "score",
          higherIsBetter: true,
          category: "knowledge",
          eligibleForDefault: false,
          defaultWeight: 0,
        },
      ],
      rows,
      raw: { "models.json": body },
      notes: [`${rows.length} rows from prinzbench.prinzai.com`],
    };
  },
};
export default source;
