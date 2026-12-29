/**
 * FrontierMemory (frontiermemory.com), Letta's continual-learning benchmark. A model reads trajectories of past agent work and
 * writes memory (Letta Dream harness, highest effort); a task agent (Letta Code) then solves new tasks with that memory, and the
 * score is the share it solves, mean of 3 runs. The site's model table ranks memory models, each at its best task-agent setting
 * (Opus 5.5 max for most; the row names it). The table is server-rendered: one `<tr data-dream-model>` per memory model in
 * `table.unified-leaderboard`. The task cost covers the task agent's runs too, so it is kept in details, never as the model's cost.
 * Since the v1.2 corpus (mid-December 2026) the table is `#leaderboard-table`, a model may have a row per memory harness (Letta
 * Dream, Claude Managed Agents, Prime Agent, Hermes Agent, OpenAI Agents SDK; the build keeps its best), the task agent is
 * Opus 5.5 or GPT-6 Sol at medium, and the memory model's effort is in `data-tip-mem` ("Opus 5.5 (max)") instead of a badge.
 * Since 2026-12-23 the table is `#dream-table`: Letta Dream only (the harness comparison moved to an archive page), one task agent
 * for all (Kimi K3.1 Pro at low effort, named in the heading "Letta Dream · Task model: …"), rows carry `data-provider` instead of
 * `data-harness`, and three baseline rows (provider "Baselines": gold memory, search only, no memory) are left out.
 */
import type { RawRow, ScrapeResult, Source } from "../../../src/data/types";

export const FRONTIERMEMORY_ID = "frontiermemory";
const SITE = "https://frontiermemory.com/";
const attr = (html: string, name: string) => new RegExp(`${name}="([^"]*)"`).exec(html)?.[1];
const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");

export function parseFrontierMemory(html: string): Pick<ScrapeResult, "benchmarks" | "rows" | "notes"> {
  const start =
    ["unified-leaderboard", 'id="leaderboard-table"', 'id="dream-table"']
      .map((k) => html.indexOf(k))
      .find((i) => i >= 0) ?? -1;
  if (start < 0) throw new Error("FrontierMemory: model table not found");
  const table = html.slice(start, html.indexOf("</table>", start));
  const rows: RawRow[] = [];
  // Since the Letta Dream-only table the harness is in the heading ("Letta Dream · Task model: Kimi K3.1 Pro"), not on each row.
  const headHarness = /Leaderboard\s*(?:<[^>]*>\s*)*v[\d.]+\s*(?:<[^>]*>\s*)*([A-Z][\w ]+?)\s*·\s*Task model/
    .exec(html)?.[1]
    ?.trim();
  // Rows past the first ten are marked `data-model-table-extra hidden` (shown by "Show all"): read them too.
  for (const m of table.matchAll(/<tr ([^>]*data-dream-model="[^"]*"[^>]*)>([\s\S]*?)<\/tr>/g)) {
    const [, trAttrs, cells] = m;
    const label = attr(trAttrs, "data-dream-model"),
      harness = attr(trAttrs, "data-harness") ?? headHarness ?? "";
    if (attr(trAttrs, "data-provider") === "Baselines") continue;
    const effort =
      /lb-effort">\[([^\]]+)\]/.exec(cells)?.[1] ??
      /\(([a-z]+)\)$/.exec(decode(attr(cells, "data-tip-mem") ?? ""))?.[1];
    const at = Number(attr(cells, "data-tip-at"));
    if (!label || !Number.isFinite(at) || at < 0 || at > 100) continue;
    const aria = /aria-label="Mean [\d.]+%, ±?([\d.]+) percentage points SD, n=(\d+)"/.exec(cells);
    const cost = /\$([\d.]+)/.exec(cells.slice(cells.lastIndexOf("<td")))?.[1];
    const taskModel = decode(attr(cells, "data-tip-task") ?? "");
    // "Task harness: Letta Code (0.34.15)", or since v1.2 "Memory harness: …; Task harness: …".
    const taskHarness =
      /(?:^|;\s*)Task harness:\s*([^;]+)/.exec(decode(attr(cells, "data-tip-meta") ?? ""))?.[1].trim() ?? "";
    rows.push({
      benchmarkId: FRONTIERMEMORY_ID,
      modelLabel: decode(label),
      effort,
      value: Math.round(at * 100) / 100,
      sourceUrl: SITE,
      harness: decode(harness),
      note: `memory written in ${decode(harness)}; task agent ${taskModel || "?"}${taskHarness ? ` in ${taskHarness}` : ""}${aria ? `; ±${aria[1]} pts SD over ${aria[2]} runs` : ""}${cost ? `; $${cost} per task, task agent included` : ""}`,
      details: {
        taskModel,
        taskHarness,
        ...(aria ? { sdPts: Number(aria[1]), runs: Number(aria[2]) } : {}),
        ...(cost ? { taskCostUsd: Number(cost) } : {}),
      },
    });
  }
  if (rows.length < 5) throw new Error(`FrontierMemory: ${rows.length} rows; page changed?`);
  const version = /v(\d+(?:\.\d+)*) corpus/.exec(html)?.[1];
  return {
    benchmarks: [
      {
        id: FRONTIERMEMORY_ID,
        name: `FrontierMemory${version ? ` v${version}` : ""}`,
        shortName: "FrontierMemory",
        sourceId: FRONTIERMEMORY_ID,
        url: SITE,
        description:
          "How useful the memory a model writes is: it reads trajectories of past agent work and writes memory, then a task agent (Kimi K3.1 Pro at low effort) solves new tasks with that memory. Score is the share of tasks solved, mean of 3 runs, with the memory written in Letta Dream. From Letta.",
        unit: "percent",
        higherIsBetter: true,
        category: "agentic",
        normalization: { kind: "linear", min: 0, max: 100 },
        eligibleForDefault: false,
        defaultWeight: 0,
        ...(version ? { version } : {}),
      },
    ],
    rows,
    notes: [`${rows.length} memory models${version ? `, v${version}` : ""}`],
  };
}

const source: Source = {
  id: FRONTIERMEMORY_ID,
  name: "FrontierMemory",
  url: SITE,
  async scrape(ctx): Promise<ScrapeResult> {
    const html = await ctx.fetchText(SITE);
    return { ...parseFrontierMemory(html), raw: { "index.html": html } };
  },
};
export default source;
