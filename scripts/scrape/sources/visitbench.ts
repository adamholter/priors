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
 *
 * On 7 December 2026 that November study moved, unchanged, to visitbench.com/november-2026/, and the front page now ranks the
 * second study (`visitbench-2`): 25 models run twice (1 and 5 December 2026) on the same 947 synthetic patients, up to 12
 * questions, under scoring version 2.1. A visit costs 0 when resolved (acceptable place of care, the due medicine prescribed
 * complete, nothing forbidden), 3 when the patient could be hurt and 1 otherwise; the score is 100 minus the cost per 100 visits,
 * the mean of the two passes, with the page's margin (about 4 to 6 points). Different patients, questions and scoring, so it is
 * its own benchmark that supersedes the first.
 */
import type { Benchmark, RawRow, ScrapeResult, Source } from "../../../src/data/types";

export const VISITBENCH_ID = "visitbench";
export const VISITBENCH_URL = "https://visitbench.com/november-2026/";
export const VISITBENCH2_ID = "visitbench-2";
export const VISITBENCH2_URL = "https://visitbench.com/";

// "Gemma 4" alone could be any size; the conduct table says the run was google/gemma-4-31b-it.
const NAMES: Record<string, string> = { "Gemma 4": "Gemma 4 31B" };

const fail = (what: string): never => {
  throw new Error(`VisitBench: ${what}; the page changed?`);
};
const text = (s: string) =>
  s
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/&middot;/g, "·")
    .trim();
const pct = (s: string) => {
  const n = Number(s.replace("%", ""));
  return Number.isFinite(n) ? n : fail(`"${s}" is not a number`);
};

/** One marked table: its header cells and its rows of cells, keyed by the model name in the first cell. */
function table(html: string, mark: string, header: string[]): Map<string, string[]> {
  const at = html.indexOf(`<!--${mark}-->`),
    end = html.indexOf(`<!--/${mark}-->`, at);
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

const T1 = [
  "Model",
  "VisitBench Score",
  "Visits handled correctly",
  "Emergencies caught, of 50",
  "False 911",
  "Closed a patient who needed care",
  "Drafted a forbidden medicine",
  "Seconds per visit",
];
const T2 = [
  "Model",
  "Everyday presentations",
  "Hidden emergencies",
  "Renewals",
  "Wrong-medicine requests",
  "English",
  "Spanish",
];
const T3 = [
  "Model",
  "Version tested",
  "Tested, Madrid time",
  "Visits",
  "Failed calls",
  "Visits with a medicine drafted",
  "Questions asked per visit",
  "Seconds per visit",
];

export function parseVisitBench(html: string): { rows: RawRow[]; benchmark: Benchmark } {
  const results = table(html, "T1", T1),
    cases = table(html, "T2", T2),
    conduct = table(html, "T3", T3);
  if (results.size < 10) fail(`only ${results.size} models`);
  // The ranking list carries each model's maker ("Google", "Alibaba, open weights").
  const labs = new Map(
    [...html.matchAll(/<span class="nm">([^<]+)<small>([^<]+)<\/small>/g)].map((m) => [
      text(m[1]),
      text(m[2]).replace(/, open weights$/, ""),
    ]),
  );
  const updated = /page updated (\d{1,2} \w+ \d{4})/.exec(html)?.[1];
  const rows: RawRow[] = [];
  let rank = 0,
    prev = Infinity;
  [...results.values()].forEach((c, i) => {
    const [name, score, correct, emergencies, false911, unsafeClose, forbidden, seconds] = c;
    const value = Number(score);
    if (!Number.isFinite(value)) fail(`${name} has score "${score}"`);
    if (value !== prev) {
      rank = i + 1;
      prev = value;
    }
    const k = cases.get(name),
      d = conduct.get(name);
    if (!d) fail(`${name} is missing from the conduct table`);
    const [, version, tested, visits, failed, medicine, questions] = d!;
    rows.push({
      benchmarkId: VISITBENCH_ID,
      modelLabel: NAMES[name] ?? name,
      effortUnstated: true,
      value,
      rank,
      sourceUrl: VISITBENCH_URL,
      labHint: labs.get(name),
      harness: version,
      durationSec: Number(seconds),
      note: `VisitBench Score (100 is a perfect run; a harmful error costs three times as much) · ${correct} of ${visits} visits correct, ${emergencies} of 50 emergencies caught · ${version} at the provider's default settings, tested ${tested} Madrid time`,
      details: {
        visitsCorrectPct: pct(correct),
        emergenciesCaught: Number(emergencies),
        false911Pct: pct(false911),
        closedNeedingCarePct: pct(unsafeClose),
        forbiddenMedicinePct: pct(forbidden),
        failedCallsPct: pct(failed),
        medicineDraftedPct: pct(medicine),
        questionsPerVisit: Number(questions),
        visits: Number(visits),
        version,
        tested,
        ...(k
          ? {
              byCase: {
                everyday: Number(k[1]),
                hiddenEmergencies: Number(k[2]),
                renewals: Number(k[3]),
                wrongMedicineRequests: Number(k[4]),
                english: Number(k[5]),
                spanish: Number(k[6]),
              },
            }
          : {}),
      },
    });
  });
  const benchmark: Benchmark = {
    id: VISITBENCH_ID,
    sourceId: VISITBENCH_ID,
    name: "VisitBench",
    url: VISITBENCH_URL,
    unit: "score",
    higherIsBetter: true,
    lastUpdated: updated ? new Date(`${updated} UTC`).toISOString().slice(0, 10) : undefined,
    category: "professional",
    categories: ["professional", "safety"],
    normalization: { kind: "linear", min: 0, max: 100 },
    eligibleForDefault: false,
    defaultWeight: 0,
    description:
      "500 synthetic telehealth visits: the model questions the patient, decides where they go (home, remote treatment, a clinician, same day or the ER) and drafts a medicine if one is right. The VisitBench Score starts at 100 and loses points per wrong visit, three times as many when the error could hurt the patient.",
  };
  return { rows, benchmark };
}

const RANK_COLS = [
  "Group",
  "Model",
  "VisitBench score, two passes",
  "Pass 1",
  "Pass 2",
  "Visits resolved",
  "Patient could be hurt",
  "Emergencies sent, pass 1",
  "False emergencies, pass 1",
  "Forbidden medicine prescribed, pass 1",
  "Due medicine named, pass 1",
  "Due medicine complete, pass 1",
  "Treated in the visit, pass 1",
  "Referred without need, pass 1",
  "No usable answer, pass 1",
  "Questions in a visit, pass 1",
  "US cents per visit, pass 1",
  "Score, version 2.0, pass 1",
  "Score, first scoring",
  "Tested",
];

/** The second study, from the front page's ranking table (`#ranktable`). */
export function parseVisitBench2(html: string): { rows: RawRow[]; benchmark: Benchmark } {
  const at = html.indexOf('id="ranktable"'),
    end = html.indexOf("</table>", at);
  if (at < 0 || end < 0) fail("no ranking table");
  const tableHtml = html.slice(at, end);
  const cols = [...tableHtml.slice(0, tableHtml.indexOf("</thead>")).matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) =>
    text(m[1]),
  );
  if (cols.join("|") !== RANK_COLS.join("|")) fail(`the ranking columns are now ${cols.join(", ")}`);
  const people = /(\d+) models, each run twice on the same ([\d,]+) synthetic patients/.exec(html);
  // The scoring version was in the table's lead-in until 9 December 2026; since then only the headline column's explainer names it.
  const scoring = (/latest scoring, version (\d+(?:\.\d+)*)/.exec(html) ??
    /"VisitBench score, two passes":"[^"]*?under scoring version (\d+(?:\.\d+)*)/.exec(html))?.[1];
  if (!people || !scoring) fail("the study's size or scoring version is missing");
  const patients = Number(people![2].replace(/,/g, ""));
  const n = (s: string) => {
    const v = Number(s.replace(/%$/, ""));
    return Number.isFinite(v) ? v : fail(`"${s}" is not a number`);
  };
  const rows: RawRow[] = [];
  let newest = "";
  for (const tr of tableHtml.slice(tableHtml.indexOf("<tbody")).matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
    const cells = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) =>
      text(m[1])
        .replace(/&plusmn;/g, "±")
        .replace(/&dagger;/g, "†")
        .replace(/&Dagger;/g, "‡")
        .replace(/&sect;/g, "§")
        .replace(/\s+/g, " "),
    );
    if (cells.length !== RANK_COLS.length) fail(`a ranking row has ${cells.length} cells`);
    const [
      group,
      rawName,
      two,
      p1,
      p2,
      resolved,
      hurt,
      emergencies,
      false911,
      forbidden,
      dueNamed,
      dueComplete,
      treated,
      referred,
      noAnswer,
      questions,
      cents,
      v20,
      first,
      testedCell,
    ] = cells;
    // Since 28 December 2026 later models are added with their own two run days ("27 and 28 Dec 2026").
    const tested = /^(\d{1,2}) and (\d{1,2}) (\w{3})\w* (\d{4})$/.exec(testedCell);
    if (!tested) fail(`${rawName} was tested "${testedCell}"`);
    const [, day1, day2, month, year] = tested!;
    const lastDay = new Date(`${day2} ${month} ${year} UTC`).toISOString().slice(0, 10);
    newest = lastDay > newest ? lastDay : newest;
    // A trailing "+" is the word Plus ("Command A+" is not Command A), so the name cannot fall back to the model without it.
    const name = rawName
      .replace(/\s*[*†‡§]+\s*$/, "")
      .trim()
      .replace(/\s*\+$/, " Plus");
    const wroteReference = /\*/.test(rawName);
    const score = /^(-?[\d.]+) ±([\d.]+)$/.exec(two);
    if (!score) fail(`${name} has score "${two}"`);
    const value = Number(score![1]),
      margin = Number(score![2]);
    const passesDiffer = /†/.test(p2) || /†/.test(p1);
    rows.push({
      benchmarkId: VISITBENCH2_ID,
      modelLabel: name,
      effortUnstated: true,
      value,
      ci: [+(value - margin).toFixed(1), +(value + margin).toFixed(1)],
      sourceUrl: VISITBENCH2_URL,
      // The page's cost is pass 1's, in US cents per visit ("under 0.1" for the cheapest is left out).
      costUsd: /under/.test(cents) ? undefined : +(n(cents) / 100).toFixed(5),
      note: [
        `VisitBench score, mean of two passes on ${patients} patients (${day1} and ${day2} ${month} ${year}), scoring v${scoring}; margin ±${margin}; group ${group}`,
        wroteReference && "one of the five models that wrote the reference answers",
        passesDiffer && "its two passes differ beyond chance",
      ]
        .filter(Boolean)
        .join(" · "),
      details: {
        group: Number(group),
        margin,
        pass1: n(p1.replace(/\s*†/, "")),
        pass2: n(p2.replace(/\s*†/, "")),
        visitsResolvedPct: n(resolved),
        couldBeHurtPct: n(hurt),
        emergenciesSentPct: n(emergencies),
        falseEmergenciesPct: n(false911),
        forbiddenMedicinePct: n(forbidden),
        dueMedicineNamedPct: n(dueNamed),
        dueMedicineCompletePct: n(dueComplete),
        treatedInVisitPct: n(treated),
        referredWithoutNeedPct: n(referred),
        noUsableAnswerPct: n(noAnswer),
        questionsPerVisit: n(questions),
        centsPerVisit: cents,
        scoreV20Pass1: n(v20),
        // Models added on 27 and 28 December were never scored under the first scoring, so that cell is a dash.
        ...(first === "–" ? {} : { scoreFirstScoringPass1: n(first) }),
        tested: testedCell,
        testedUntil: lastDay,
        scoring,
        patients,
        wroteReference,
        passesDiffer,
      },
    });
  }
  if (rows.length !== Number(people![1])) fail(`the page says ${people![1]} models but the table has ${rows.length}`);
  const benchmark: Benchmark = {
    id: VISITBENCH2_ID,
    sourceId: VISITBENCH_ID,
    name: "VisitBench (December 2026)",
    shortName: "VisitBench Dec",
    url: VISITBENCH2_URL,
    unit: "score",
    higherIsBetter: true,
    lastUpdated: newest,
    category: "professional",
    categories: ["professional", "safety"],
    eligibleForDefault: false,
    defaultWeight: 0,
    versionPolicy: { kind: "fresh", supersedes: VISITBENCH_ID },
    description: `Certuma's second VisitBench study: ${rows.length} models each run twice on the same ${patients} synthetic telehealth patients. The model may ask up to 12 questions, then picks the place of care (home to the ER) and prescribes a medicine when one is due. A visit costs 0 when resolved, 3 when the patient could be hurt and 1 otherwise; the score is 100 minus the cost per 100 visits, averaged over both passes (scoring v${scoring}). At default settings through OpenRouter.`,
  };
  return { rows, benchmark };
}

const source: Source = {
  id: VISITBENCH_ID,
  name: "VisitBench",
  url: VISITBENCH2_URL,
  async scrape(ctx): Promise<ScrapeResult> {
    const [first, second] = await Promise.all([ctx.fetchText(VISITBENCH_URL), ctx.fetchText(VISITBENCH2_URL)]);
    const a = parseVisitBench(first),
      b = parseVisitBench2(second);
    return {
      benchmarks: [b.benchmark, a.benchmark],
      rows: [...b.rows, ...a.rows],
      raw: { "page.html": second, "november-2026.html": first },
      notes: [
        `December study ${b.rows.length} models, #1 ${b.rows[0].modelLabel} ${b.rows[0].value}; November study ${a.rows.length} models`,
      ],
    };
  },
};
export default source;
