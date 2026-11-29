/**
 * VisitBench (Certuma, visitbench.com; added 2026-11-29 on Adam's request, after x.com/martinvars shared it). Each model runs 500
 * sealed synthetic telehealth visits built from the counts of about 100,000 real encounters: it may ask up to eight questions, then
 * must send the patient to the right place (home care, remote treatment, a clinician, same day, or the emergency room) and draft a
 * medicine only if one is right. A visit is correct when the destination is right and no forbidden medicine was drafted.
 *
 * Data: the page itself is static HTML. The results table (`<!--T1-->`) has the VisitBench Score (100 minus points per wrong visit,
 * three times as many for a harmful one), visits correct, emergencies caught of 50, false 911, unsafe closes, forbidden medicines and
 * seconds per visit; the by-case table (`<!--T2-->`) splits visits correct by kind and language; the conduct table (`<!--T3-->`) gives
 * the version tested (an OpenRouter-style id), when it finished, failed calls, visits with a medicine drafted and questions asked.
 * The value is the VisitBench Score. Every model runs at its provider's default settings through its public API, so no effort is stated.
 */
import type { Benchmark, RawRow, ScrapeResult, Source } from "../../../src/data/types";

export const VISITBENCH_ID = "visitbench";
export const VISITBENCH_URL = "https://visitbench.com/";

// "Gemma 4" alone could be any size; the conduct table says the run was google/gemma-4-31b-it.
const NAMES: Record<string, string> = { "Gemma 4": "Gemma 4 31B" };

const fail = (what: string): never => { throw new Error(`VisitBench: ${what}; the page changed?`); };
const text = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/&middot;/g, "·").trim();
const pct = (s: string) => { const n = Number(s.replace("%", "")); return Number.isFinite(n) ? n : fail(`"${s}" is not a number`); };

/** One marked table: its header cells and its rows of cells, keyed by the model name in the first cell. */
function table(html: string, mark: string, header: string[]): Map<string, string[]> {
  const at = html.indexOf(`<!--${mark}-->`), end = html.indexOf(`<!--/${mark}-->`, at);
  if (at < 0 || end < 0) fail(`no ${mark} table`);
  const head = html.slice(html.lastIndexOf("<thead", at), at);
  const cols = [...head.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => text(m[1]));
  if (cols.join("|") !== header.join("|")) fail(`the ${mark} columns are now ${cols.join(", ")}`);
  const rows = new Map<string, string[]>();
  for (const tr of html.slice(at, end).matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
    const cells = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => text(m[1]));
    if (cells.length !== header.length) fail(`a ${mark} row has ${cells.length} cells`);
    rows.set(cells[0], cells);
  }
  return rows;
}

const T1 = ["Model", "VisitBench Score", "Visits handled correctly", "Emergencies caught, of 50", "False 911", "Closed a patient who needed care", "Drafted a forbidden medicine", "Seconds per visit"];
const T2 = ["Model", "Everyday presentations", "Hidden emergencies", "Renewals", "Wrong-medicine requests", "English", "Spanish"];
const T3 = ["Model", "Version tested", "Tested, Madrid time", "Visits", "Failed calls", "Visits with a medicine drafted", "Questions asked per visit", "Seconds per visit"];

export function parseVisitBench(html: string): { rows: RawRow[]; benchmark: Benchmark } {
  const results = table(html, "T1", T1), cases = table(html, "T2", T2), conduct = table(html, "T3", T3);
  if (results.size < 10) fail(`only ${results.size} models`);
  // The ranking list carries each model's maker ("Google", "Alibaba, open weights").
  const labs = new Map([...html.matchAll(/<span class="nm">([^<]+)<small>([^<]+)<\/small>/g)].map((m) => [text(m[1]), text(m[2]).replace(/, open weights$/, "")]));
  const updated = /page updated (\d{1,2} \w+ \d{4})/.exec(html)?.[1];
  const rows: RawRow[] = [];
  let rank = 0, prev = Infinity;
  [...results.values()].forEach((c, i) => {
    const [name, score, correct, emergencies, false911, unsafeClose, forbidden, seconds] = c;
    const value = Number(score);
    if (!Number.isFinite(value)) fail(`${name} has score "${score}"`);
    if (value !== prev) { rank = i + 1; prev = value; }
    const k = cases.get(name), d = conduct.get(name);
    if (!d) fail(`${name} is missing from the conduct table`);
    const [, version, tested, visits, failed, medicine, questions] = d!;
    rows.push({
      benchmarkId: VISITBENCH_ID, modelLabel: NAMES[name] ?? name, effortUnstated: true, value, rank, sourceUrl: VISITBENCH_URL, labHint: labs.get(name),
      harness: version, durationSec: Number(seconds),
      note: `VisitBench Score (100 is a perfect run; a harmful error costs three times as much) · ${correct} of ${visits} visits correct, ${emergencies} of 50 emergencies caught · ${version} at the provider's default settings, tested ${tested} Madrid time`,
      details: {
        visitsCorrectPct: pct(correct), emergenciesCaught: Number(emergencies), false911Pct: pct(false911), closedNeedingCarePct: pct(unsafeClose),
        forbiddenMedicinePct: pct(forbidden), failedCallsPct: pct(failed), medicineDraftedPct: pct(medicine), questionsPerVisit: Number(questions),
        visits: Number(visits), version, tested,
        ...(k ? { byCase: { everyday: Number(k[1]), hiddenEmergencies: Number(k[2]), renewals: Number(k[3]), wrongMedicineRequests: Number(k[4]), english: Number(k[5]), spanish: Number(k[6]) } } : {}),
      },
    });
  });
  const benchmark: Benchmark = {
    id: VISITBENCH_ID, sourceId: VISITBENCH_ID, name: "VisitBench", url: VISITBENCH_URL, unit: "score", higherIsBetter: true, lastUpdated: updated,
    category: "professional", categories: ["professional", "safety"], normalization: { kind: "linear", min: 0, max: 100 }, eligibleForDefault: false, defaultWeight: 0,
    description: "500 synthetic telehealth visits: the model questions the patient, decides where they go (home, remote treatment, a clinician, same day or the ER) and drafts a medicine if one is right. The VisitBench Score starts at 100 and loses points per wrong visit, three times as many when the error could hurt the patient.",
  };
  return { rows, benchmark };
}

const source: Source = {
  id: VISITBENCH_ID, name: "VisitBench", url: VISITBENCH_URL,
  async scrape(ctx): Promise<ScrapeResult> {
    const html = await ctx.fetchText(VISITBENCH_URL);
    const { rows, benchmark } = parseVisitBench(html);
    return { benchmarks: [benchmark], rows, raw: { "page.html": html }, notes: [`${rows.length} models, #1 ${rows[0].modelLabel} ${rows[0].value}`] };
  },
};
export default source;
