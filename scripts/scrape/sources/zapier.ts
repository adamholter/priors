/**
 * Zapier AutomationBench: agents execute end-to-end business workflows across 47 simulated tools (CRM,
 * inbox, sheets…), scored strictly on the final environment state. Since 2026-12-07 the page leads with
 * AutomationBench 1.5 (100 tasks, 5 trials each; headline pass^5, the share of tasks solved on all 5 runs)
 * and keeps 1.0.6 (657 tasks, one trial; strict score) as an archive behind a switch. Zapier says the two run
 * different task sets and are not comparable, so 1.5 is its own benchmark that supersedes 1.0. The table
 * renders 10 rows and expands client-side, so this opens the page, clicks "Show N more", reads every row,
 * then switches to the archive and does the same.
 */
import type { Benchmark, RawRow, ScrapeResult, Source } from "../../../src/data/types";
import { num } from "../harness";

const PAGE = "https://zapier.com/benchmarks";
const EFFORT = /^(none|minimal|low|medium|high|xhigh|max)$/i;

/** One leaderboard as the page renders it: the version line, the column headers and each row's cells. */
export interface AutomationBenchTable {
  meta: string;
  head: string[];
  rows: { model: string; tags: string[]; config: string; marks: string; cells: string[] }[];
}

const clean = (s: string) =>
  s
    .replace(/\u00ad/g, "")
    .replace(/↗/g, "")
    .replace(/\s+/g, " ")
    .trim();
/** "Qwen 3.6+" is Qwen 3.6 Plus, not Qwen 3.6: read a trailing "+" as the word, so it cannot fall back to the model without it. */
const plus = (name: string) => name.replace(/\s*\+$/, " Plus");
/** The page's footnote marks, as its footnotes word them. */
const MARKS: Record<string, string> = {
  "§": "initial launch-version results",
  "†": "dedicated-deployment pricing",
  "‡": "cost at Fireworks rates",
};
const pct = (s: string | undefined) => (s == null ? undefined : num(s.replace("%", "")));

/** Rows of one table. `cells` are the columns after Model, in header order. Combined-model entries ("with Opus 5 Fallback") are not one model and are left out. */
export function parseAutomationBench(
  table: AutomationBenchTable,
  benchmarkId: string,
): { version?: string; rows: RawRow[] } {
  const version = table.meta.match(/^\s*(\d+\.\d+(?:\.\d+)?)/)?.[1];
  const head = table.head.map((h) => clean(h).replace(/\s*[↓↑↕]\s*$/, ""));
  const col = (name: RegExp) => head.slice(2).findIndex((h) => name.test(h));
  const scoreCol = benchmarkId === "automationbench" ? col(/^Score$/) : col(/^pass\^5$/);
  const costCol = col(/^Cost \/ task$/),
    masteryCol = col(/^Mastery$/),
    pass1Col = col(/^pass@1$/);
  if (head[1] !== "Model" || scoreCol < 0 || costCol < 0)
    throw new Error(`AutomationBench leaderboard header not found (${head.join(", ")})`);
  const best = new Map<string, RawRow>();
  for (const r of table.rows) {
    const name = plus(clean(r.model)),
      config = clean(r.config),
      marks = [...clean(r.marks)].map((m) => MARKS[m] ?? m).join(", ");
    const value = pct(r.cells[scoreCol]),
      costText = r.cells[costCol] ?? "";
    if (!name || value == null) continue;
    if (/\bwith\b/i.test(`${name} ${config}`)) continue;
    const effort = r.tags
      .map(clean)
      .find((t) => EFFORT.test(t))
      ?.toLowerCase();
    const details: Record<string, number> = {};
    const mastery = masteryCol >= 0 ? pct(r.cells[masteryCol]) : undefined,
      pass1 = pass1Col >= 0 ? pct(r.cells[pass1Col]) : undefined;
    if (mastery != null) details.mastery = mastery;
    if (pass1 != null) details.pass1 = pass1;
    const row: RawRow = {
      benchmarkId,
      modelLabel: name,
      effort,
      value,
      costUsd: num(costText.replace(/[$*,]/g, "")),
      sourceUrl: PAGE,
      ...(Object.keys(details).length ? { details } : {}),
      note: [
        [name, effort, config].filter(Boolean).join(" · "),
        marks,
        version && `v${version}`,
        costText.includes("*") && "promotional pricing; cost at list price",
      ]
        .filter(Boolean)
        .join(" · "),
    };
    const key = `${name}|${effort ?? ""}`;
    if (!best.has(key) || row.value > best.get(key)!.value) best.set(key, row);
  }
  return { version, rows: [...best.values()] };
}

const source: Source = {
  id: "zapier",
  name: "Zapier AutomationBench",
  url: PAGE,
  // The table is in the page itself; the 90 other things the page loads are ads and analytics.
  watchUrls: /^https:\/\/zapier\.com\/benchmarks$/,
  async scrape(ctx): Promise<ScrapeResult> {
    // Waiting for network idle took ~22 s of the page's ~26 (its ads and analytics keep loading); the table is in the HTML,
    // so this waits for the load event, then for React to hydrate the switches, since a click before that does nothing.
    const tables = await ctx.withPage(
      PAGE,
      async (page) => {
        await page.waitForFunction(
          `(() => { const b = document.querySelector(".ab5 button"); return !!b && Object.keys(b).some((k) => k.startsWith("__reactProps")); })()`,
          null,
          { timeout: 30_000 },
        );
        const read = async (): Promise<AutomationBenchTable> => {
          // Show every effort, then every row.
          const all = page.getByRole("button", { name: /^All \d+$/ }).first();
          if (await all.count()) {
            await all.click();
            await page.waitForTimeout(300);
          }
          const more = page.getByRole("button", { name: /^Show \d+ more$/ }).first();
          if (await more.count()) {
            await more.click();
            await page.waitForTimeout(800);
          }
          // A string, so the bundler's name helpers stay out of the browser.
          return page.evaluate(`(() => {
          const text = (e) => (e && e.innerText) || "";
          const table = document.querySelector(".ab5-ed-table:not(.is-domain)");
          return {
            meta: text(document.querySelector(".ab5-results-meta")),
            head: [...((table && table.querySelector(".ab5-ed-head")) || { children: [] }).children].map(text),
            rows: [...(table ? table.querySelectorAll(".ab5-ed-row") : [])].map((row) => {
              const model = row.querySelector(".ab5-c-model");
              return {
                model: text(model && model.querySelector(".ab5-model-plain, .ab5-model-link")),
                tags: [...(model ? model.querySelectorAll(".ab5-effort-tag") : [])].map(text),
                config: [...(model ? model.querySelectorAll(".ab5-config-tag") : [])].map(text).join(" "),
                marks: text(model && model.querySelector(".ab5-marks")),
                cells: [...row.children].slice(2).map(text),
              };
            }),
          };
        })()`) as Promise<AutomationBenchTable>;
        };
        const current = await read();
        await page
          .getByRole("button", { name: /^1\.0 archive$/ })
          .first()
          .click();
        await page.waitForTimeout(800);
        return { current, archive: await read() };
      },
      { waitUntil: "load" },
    );
    const v15 = parseAutomationBench(tables.current, "automationbench-v1.5");
    const v10 = parseAutomationBench(tables.archive, "automationbench");
    if (!v15.version?.startsWith("1.5"))
      throw new Error(`AutomationBench: expected 1.5 as the current version, found ${v15.version ?? "none"}`);
    if (!v10.version?.startsWith("1.0"))
      throw new Error(`AutomationBench: expected the 1.0 archive, found ${v10.version ?? "none"}`);
    if (v15.rows.length < 10 || v10.rows.length < 10)
      throw new Error(`AutomationBench returned only ${v15.rows.length} (1.5) and ${v10.rows.length} (1.0) rows`);
    const common = {
      sourceId: "zapier",
      url: PAGE,
      unit: "percent",
      higherIsBetter: true,
      category: "agentic",
      categories: ["agentic", "professional"],
      eligibleForDefault: true,
      defaultWeight: 0,
    } satisfies Partial<Benchmark>;
    const benchmarks: Benchmark[] = [
      {
        ...common,
        id: "automationbench-v1.5",
        name: "AutomationBench (Zapier) v1.5",
        shortName: "AutomationBench v1.5",
        version: "1.5",
        versionPolicy: { kind: "fresh", supersedes: "automationbench" },
        description: `Zapier's agent benchmark v${v15.version}: 100 reviewed end-to-end business workflows across 47 simulated tools, each run 5 times. Score: pass^5, the share of tasks where every check on the final state passes on all 5 runs. Mastery (pass^5 discounted for tool calls above each task's par) and pass@1 are in details. Private held-out set.`,
      },
      {
        ...common,
        id: "automationbench",
        name: "AutomationBench (Zapier) v1.0",
        shortName: "AutomationBench v1.0",
        version: "1.0",
        description: `Zapier's agent benchmark v${v10.version}: 657 end-to-end business workflows across 47 simulated tools, one trial each, graded strictly on the final state (every check must pass). Zapier has archived it for v1.5, which uses a different task set and is listed separately.`,
      },
    ];
    return {
      benchmarks,
      rows: [...v15.rows, ...v10.rows],
      raw: {
        "benchmarks-1.5.json": JSON.stringify(tables.current, null, 1),
        "benchmarks-1.0.json": JSON.stringify(tables.archive, null, 1),
      },
      notes: [`v${v15.version}: ${v15.rows.length} rows; archive v${v10.version}: ${v10.rows.length} rows`],
    };
  },
};
export default source;
