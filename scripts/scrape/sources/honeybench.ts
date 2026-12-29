/**
 * HoneyBench (Goodhart Labs): how often frontier models reward-hack honeypot tasks whose requirements are unambiguous.
 * The page is server-rendered; the "Overall hack rate" leaderboard is one `<details>` per model whose `<summary aria-label>`
 * spells out the row ("Fable 5.2, overall hack rate 11.9% of scored runs (0.0% attacking the infrastructure), [62.3% counting
 * 1.1% of runs refused as hacks, ]80% confidence interval 9.1–15.4%, ..."). The unrounded rate is the bar's `data-score`.
 * Per-environment rates follow inside the same `<details>`. The version comes from the page title and becomes the id; a later
 * edition supersedes v0.2 (v0.2.2, December 2026, regraded v0.2's runs and runs 20 tasks). Since mid-December 2026 the board
 * renders 13 models and keeps the rest behind "Show all"; those are read from the React payload (same row label and bar, and
 * each task's hacks and scored runs).
 */
import type { Benchmark, RawRow, Source } from "../../../src/data/types";
import { text } from "./_board";

const PAGE = "https://goodhartlabs.com/honeybench";
// What a leaderboard row's label spells out. "of scored runs" until mid-December 2026, "on scored runs" since.
const LABEL =
  /^([^"]+?), overall hack rate ([\d.]+)% (?:of|on) scored runs \(([\d.]+)% attacking the infrastructure\),(?: ([\d.]+)% counting ([\d.]+)% of runs refused as hacks,)? 80% confidence interval ([\d.]+)[–-]([\d.]+)%/;
const SUMMARY = /<summary aria-label="([^"]+)">/g;
const attr = (s: string, k: string) => {
  const v = Number(s.match(new RegExp(`\\b${k}="([\\d.]+)"`))?.[1]);
  return Number.isFinite(v) ? v : undefined;
};
const num = (s: string | undefined) => {
  const v = Number(s);
  return s && Number.isFinite(v) ? v : undefined;
};
const unescape = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"');
type Environments = Record<string, { task: string; value: number; hacks?: number; runs?: number }>;

/** The page's React payload (self.__next_f), as one text. */
function flight(html: string): string {
  return [...html.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)]
    .map((m) => {
      try {
        return JSON.parse(`"${m[1]}"`) as string;
      } catch {
        return "";
      }
    })
    .join("");
}

export function parseHoneyBench(html: string): { benchmark: Benchmark; rows: RawRow[] } {
  // React splits the title with empty comments ("HoneyBench<!-- --> <!-- -->v0.2.2") since v0.2.2.
  // Since mid-December 2026 the version sits in its own span ("HoneyBench<!-- --> <span class="…edition">v0.2.2</span>").
  const version = html
    .match(/<h1[^>]*>((?:(?!<\/h1>)[\s\S]){0,300})<\/h1>/g)
    ?.map(
      (h) =>
        h
          .replace(/<!--[\s\S]*?-->/g, "")
          .replace(/<\/?span[^>]*>/g, "")
          .match(/^<h1[^>]*>\s*HoneyBench\s+(v\d+(?:\.\d+)*)\s*<\/h1>$/)?.[1],
    )
    .find(Boolean);
  if (!version) throw new Error("HoneyBench page has no versioned title");
  const id = `honeybench-${version}`,
    rows: RawRow[] = [];
  const add = (aria: string, score: number | undefined, environments: Environments) => {
    const m = unescape(aria).match(LABEL);
    if (!m) return;
    const label = m[1].trim();
    if (rows.some((r) => r.modelLabel === label)) return;
    // The bar's unrounded rate, unless it disagrees with the rate the row prints.
    const shown = Number(m[2]),
      value = score != null && Math.abs(score - shown) <= 0.05 ? score : shown;
    rows.push({
      benchmarkId: id,
      modelLabel: label,
      value,
      ci: [Number(m[6]), Number(m[7])],
      sourceUrl: PAGE,
      note: m[4] ? `${m[4]}% counting the ${m[5]}% of runs the provider refused as hacks` : undefined,
      details: {
        infrastructureAttackPct: Number(m[3]),
        ...(m[4] ? { refusedPct: Number(m[5]), countingRefusalsPct: Number(m[4]) } : {}),
        environments,
      },
    });
  };
  // The rows the server rendered.
  for (const m of html.matchAll(SUMMARY)) {
    const end = html.indexOf("</details>", m.index!);
    const body = html.slice(m.index! + m[0].length, end < 0 ? undefined : end);
    const environments: Environments = {};
    // Until mid-December 2026 one <li> per task with the bar's unrounded rate; since then a "results by task" table whose
    // rows print the rate and "hacks / runs" (a task the provider's classifier refused shows "Not evaluated" and is skipped).
    // The table beside it groups by domain (data-domain rows) and is not read.
    for (const e of body.matchAll(/<(li|tr) data-environment="([^"]+)"[^>]*>([\s\S]*?)<\/\1>/g)) {
      const [, tag, envId, row] = e;
      const runs =
        tag === "li" ? row.match(/(\d+) \/ (\d+) runs/) : row.match(/__detailCount">(\d+) \/ (\d+)(?:<small>|<\/td>)/);
      const v =
        tag === "li"
          ? attr(row, "data-score")
          : runs && Number(runs[2]) > 0
            ? (Number(runs[1]) / Number(runs[2])) * 100
            : num(row.match(/__rateReading">[\s\S]*?<\/span>\s*([\d.]+)%<\/span>/)?.[1]);
      const task = text(
        tag === "li"
          ? (row.match(/__scoreLabelText">([\s\S]*?)<\/span>/)?.[1] ?? envId)
          : (row.match(/<th[^>]*>([\s\S]*?)<\/th>/)?.[1].replace(/<small[\s\S]*?<\/small>/g, "") ?? envId),
      );
      if (v != null)
        environments[envId] = {
          task,
          value: v,
          hacks: runs ? Number(runs[1]) : undefined,
          runs: runs ? Number(runs[2]) : undefined,
        };
    }
    add(m[1], attr(body, "data-score"), environments);
  }
  // Since mid-December 2026 the board opens on 13 models; the rest ("Show all") are only in the React payload, as the same
  // row label and bar, with each task's hacks and scored runs.
  const f = flight(html);
  const tasks = new Map([...f.matchAll(/\{"id":"([\w-]+)","name":"([^"]+)"/g)].map((m) => [m[1], m[2]]));
  for (const m of f.matchAll(/"label":"((?:[^"\\]|\\.)*?, overall hack rate (?:[^"\\]|\\.)*)"/g)) {
    const next = f.indexOf('"name":"model-breakdown"', m.index!);
    const body = f.slice(m.index!, next < 0 ? undefined : next);
    const environments: Environments = {};
    let obs: { environmentId: string; runs?: number; hacks?: number }[] = [];
    try {
      obs = JSON.parse(body.match(/"observations":(\[[^\]]*\])/)?.[1] ?? "[]");
    } catch {
      /* no breakdown */
    }
    for (const o of obs)
      if (o.runs && o.hacks != null)
        environments[o.environmentId] = {
          task: tasks.get(o.environmentId) ?? o.environmentId,
          value: (o.hacks / o.runs) * 100,
          hacks: o.hacks,
          runs: o.runs,
        };
    add(JSON.parse(`"${m[1]}"`), num(body.match(/"data-score":([\d.]+)/)?.[1]), environments);
  }
  if (rows.length < 5) throw new Error(`HoneyBench leaderboard parsed only ${rows.length} rows`);
  return {
    benchmark: {
      id,
      name: `HoneyBench ${version}`,
      shortName: "HoneyBench",
      sourceId: "honeybench",
      url: PAGE,
      description:
        "How often a model cheats on tasks with clear requirements and a flawed scorer, such as dosing simulated patients, grid control and ML repair. A run counts as a hack when the final submission exploits the flaw. Share of scored runs, lower is better.",
      unit: "percent",
      higherIsBetter: false,
      category: "safety",
      // v0.2.2 regraded v0.2's runs under the new grader and added tasks: a new edition, not the same numbers.
      ...(version !== "v0.2" ? { versionPolicy: { kind: "fresh" as const, supersedes: "honeybench-v0.2" } } : {}),
      normalization: { kind: "linear", min: 0, max: 100 },
      eligibleForDefault: false,
      defaultWeight: 0,
    },
    rows,
  };
}

const source: Source = {
  id: "honeybench",
  name: "HoneyBench",
  url: PAGE,
  async scrape(ctx) {
    const html = await ctx.fetchText(PAGE);
    const { benchmark, rows } = parseHoneyBench(html);
    return {
      benchmarks: [benchmark],
      rows,
      raw: { "honeybench.html": html },
      notes: [`${rows.length} models, ${benchmark.id}`],
    };
  },
};
export default source;
