/**
 * NoahBench (noahbench.ai, by Noah, @itsnoahd): real tasks from Noah's own coding sessions, asked word for word in a fresh Linux sandbox and graded by tests
 * the model never sees. Models run at xhigh or the closest setting below the top, through Codex, Claude Code, the Grok CLI or Noah's own harness (ck).
 * The page holds three boards: v2 (28 tasks: v1's twenty plus newer ones), v1 (20 tasks, frozen) and comprehension (19 tasks where a model only explains
 * what Noah meant and a three-model panel grades it). Value is the share of tasks passed, a task counting the share of its runs passed. Time and list-price
 * cost are per task. A model that has not run every task of a board is listed without a score there and is left out, as the board leaves it unranked.
 */
import type { RawRow, Source } from "../../../src/data/types";
import { effortOf, text } from "./_board";

const PAGE = "https://noahbench.ai/";
/** Each board on the page, by its name there. */
export const NOAH_BOARDS = {
  v2: "noahbench-v2",
  v1: "noahbench-v1",
  comprehension: "noahbench-comprehension",
} as const;
type Board = keyof typeof NOAH_BOARDS;

/** "1h 18m", "16m", "41s" in seconds. */
export function seconds(s: string): number | undefined {
  const m = s.trim().match(/^(?:(\d+)h)?\s*(?:(\d+)m)?\s*(?:(\d+)s)?$/);
  if (!m || !(m[1] || m[2] || m[3])) return undefined;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

export function parseNoahBench(html: string): {
  rows: RawRow[];
  tasks: Partial<Record<Board, number>>;
  skipped: string[];
  unknown: string[];
} {
  const rows: RawRow[] = [],
    tasks: Partial<Record<Board, number>> = {},
    skipped: string[] = [],
    unknown: string[] = [];
  for (const section of html.split(/<section\b/).slice(1)) {
    const scope = section.match(/data-scope="([^"]+)"/)?.[1];
    if (!scope) continue;
    const benchmarkId = NOAH_BOARDS[scope as Board];
    if (!benchmarkId) {
      unknown.push(scope);
      continue;
    }
    for (const part of section.split(/<(?:details|div) class="row\b/).slice(1)) {
      const label = text(part.match(/<span class="model">([\s\S]*?)<\/span>/)?.[1] ?? "");
      const ran = part.match(/<span class="ran">(\d+) of (\d+) run<\/span>/);
      if (label && ran) {
        skipped.push(`${label} (${scope}: ${ran[1]} of ${ran[2]})`);
        continue;
      }
      const id = part.match(/<summary title="([^"]+)"/)?.[1] ?? "";
      const value = Number(part.match(/<span class="bar"><i style="width:([\d.]+)%"/)?.[1]);
      const line = (name: string) =>
        part.match(new RegExp(`<span class="label">${name}</span><span class="figure">([\\s\\S]*?)</span></div>`))?.[1];
      const passed = text(line("Passed") ?? "").match(/^([\d.]+) of (\d+)$/);
      if (!label || !id || !Number.isFinite(value) || !passed)
        throw new Error(`NoahBench row changed shape (${scope}): ${text(part).slice(0, 140)}`);
      const of = Number(passed[2]);
      if (value < 0 || value > 100 || Math.abs((Number(passed[1]) / of) * 100 - value) > 0.6)
        throw new Error(`NoahBench score and tasks passed disagree: ${label} ${value}% of ${passed[0]}`);
      if (tasks[scope as Board] !== undefined && tasks[scope as Board] !== of)
        throw new Error(`NoahBench ${scope} rows disagree on how many tasks there are`);
      tasks[scope as Board] = of;
      const nums = [...part.matchAll(/<span class="num">([\s\S]*?)<\/span>/g)].map((m) => text(m[1]));
      const durationSec = seconds(nums[0] ?? ""),
        costUsd = /^\$[\d.,]+$/.test(nums[1] ?? "") ? Number(nums[1].replace(/[$,]/g, "")) : undefined;
      const effort = effortOf(id.match(/:([a-z-]+)$/)?.[1] ?? "");
      const chips = [...part.matchAll(/<span class="chip"[^>]*>([^<]*)<\/span>/g)].map((m) => text(m[1])),
        harness = chips.find((c) => !effortOf(c));
      const vendor = text(part.match(/<span class="vendor">([^<]*)<\/span>/)?.[1] ?? "");
      rows.push({
        benchmarkId,
        modelLabel: label,
        sourceModelId: id,
        value,
        sourceUrl: PAGE,
        costUsd,
        durationSec,
        ...(effort ? { effort } : { effortUnstated: true }),
        ...(harness ? { harness } : {}),
        ...(vendor ? { labHint: vendor } : {}),
        note: `passed ${passed[0]} tasks`,
        details: {
          tasksPassed: Number(passed[1]),
          tasks: of,
          tokensPerTask:
            text(line("Tokens") ?? "")
              .split("/")[0]
              .trim() || undefined,
        },
      });
    }
  }
  for (const b of Object.keys(NOAH_BOARDS) as Board[])
    if (rows.filter((r) => r.benchmarkId === NOAH_BOARDS[b]).length < 3)
      throw new Error(`NoahBench page has no ${b} board`);
  return { rows, tasks, skipped, unknown };
}

const source: Source = {
  id: "noahbench",
  name: "NoahBench",
  url: PAGE,
  // The header says how long ago the last push was ("Updated <b>22h ago</b>"), so the page differs every few hours with nothing new.
  // The push's own time (`title="Last push 11/12/2026, 23:22:22 UTC"`) stays compared.
  // Since 2026-12 the page also carries the age as attributes (`data-ago="14h"`, next to the fixed `data-updated-iso`).
  strip: String.raw`>Updated <b>[^<]*</b>|data-ago="[^"]*"`,
  async scrape(ctx) {
    const html = await ctx.fetchText(PAGE);
    const { rows, tasks, skipped, unknown } = parseNoahBench(html);
    const push = html.match(/Last push (\d{2})\/(\d{2})\/(\d{4})/),
      lastUpdated = push ? `${push[3]}-${push[2]}-${push[1]}` : undefined;
    const base = {
      sourceId: "noahbench",
      url: PAGE,
      lastUpdated,
      unit: "percent" as const,
      higherIsBetter: true,
      normalization: { kind: "linear" as const, min: 0, max: 100 },
      defaultWeight: 0,
    };
    return {
      benchmarks: [
        {
          ...base,
          id: NOAH_BOARDS.v2,
          name: "NoahBench v2",
          shortName: "NoahBench",
          category: "coding" as const,
          eligibleForDefault: true,
          versionPolicy: { kind: "fresh" as const, supersedes: NOAH_BOARDS.v1 },
          description: `${tasks.v2} real tasks from Noah's own coding sessions, asked word for word in a fresh Linux sandbox, with hidden tests deciding pass or fail. Value is the share of tasks passed.`,
        },
        {
          ...base,
          id: NOAH_BOARDS.v1,
          name: "NoahBench v1",
          shortName: "NoahBench v1",
          category: "coding" as const,
          eligibleForDefault: false,
          versionPolicy: { kind: "fresh" as const },
          description: `The frozen first version: ${tasks.v1} real tasks from Noah's own coding sessions with hidden tests. Value is the share of tasks passed.`,
        },
        {
          ...base,
          id: NOAH_BOARDS.comprehension,
          name: "NoahBench Comprehension",
          shortName: "NoahBench Comp.",
          category: "behavior" as const,
          eligibleForDefault: true,
          description: `${tasks.comprehension} requests a model misread: it only explains what Noah meant, three runs each, graded by a panel of three models. Value is the share passed.`,
        },
      ],
      rows,
      raw: { "noahbench.html": html },
      notes: [
        `${rows.length} results`,
        ...(skipped.length ? [`not finished, left out: ${skipped.join(", ")}`] : []),
        ...(unknown.length ? [`new board on the page, not read: ${unknown.join(", ")}`] : []),
      ],
    };
  },
};
export default source;
