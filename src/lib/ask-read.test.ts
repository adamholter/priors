import { beforeAll, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/search/route";
import { loadSnapshot } from "@/data/load";
import { aaIndexMix } from "@/onboarding/defaults";
import type { Snapshot } from "@/data/types";
import { commandsFor, readVerb, type CommandPage } from "./ask-commands";
import { versusRows, wordsFor } from "./ask-answers";
import { readAsk, repair, type Read } from "./ask-read";
import { catalogOf, type Catalog, type SearchIndex } from "./search-catalog";
import { searchFacts } from "./search-facts";
import { FINISHED_DAY } from "@/data/finished-day";

// The search route and the tools read the newest snapshot: give them a finished day.
vi.mock("@/data/load", async (original) => {
  const m = await original<typeof import("@/data/load")>();
  return { ...m, loadSnapshot: (date = FINISHED_DAY) => m.loadSnapshot(date) };
});

let c: Catalog, s: Snapshot;
beforeAll(async () => {
  s = (await loadSnapshot())!;
  c = catalogOf((await (await GET(new Request("https://x.test/"))).json()) as SearchIndex, searchFacts(s));
});
const best = (family: string) =>
  c.models.filter((m) => m.rank && m.name.includes(family)).sort((a, b) => a.rank! - b.rank!)[0];
const read = (q: string) => readAsk(q, c, Date.parse("2026-12-21T12:00:00Z"));
const two = (r: Read) => (r.kind === "versus" ? r.ids : r.kind);

describe("the ask bar's reading", () => {
  it("compares however it is put, slips included", () => {
    const want = [best("Opus").id, best("Astra").id];
    for (const q of [
      "opus vs astra",
      "Opus versus Astra",
      "opus verses astra",
      "oppus v astra",
      "opus or astra",
      "opus and astra",
      "opus, astra",
      "opus astra",
      "compare opus with astra",
      "difference between opus and astra",
      "is opus better than astra",
      "opus vs astra?",
    ])
      expect(two(read(q)), q).toEqual(want);
    expect(two(read("google vs openai"))).toHaveLength(2);
    expect(read("opus vs astra price")).toMatchObject({ kind: "versus", focus: "cost" });
    expect(read("opus vs astra for coding")).toMatchObject({ kind: "versus", focus: "cat:coding" });
    expect(read("opus vs")).toMatchObject({ kind: "versus", ids: [want[0]], open: true });
  });

  it("reads a mistyped ask as the ask", () => {
    for (const [slip, meant] of [
      ["cheeper then opus 5.5", "cheaper than opus 5.5"],
      ["chepaer than opus5.5", "cheaper than opus 5.5"],
      ["cheaper opus 5.5", "cheaper than opus 5.5"],
      ["fastset above 50", "fastest above 50"],
      ["fastest >50", "fastest above 50"],
      ["chepest open source", "cheapest open source"],
      ["best open modle", "best open model"],
    ]) {
      const a = read(slip),
        b = read(meant);
      if (a.kind !== "list" || b.kind !== "list") throw new Error(`"${slip}" was read as ${a.kind}`);
      expect(b.answer.rows.length, meant).toBeGreaterThan(0);
      expect(
        a.answer.rows.map((m) => m.id),
        slip,
      ).toEqual(b.answer.rows.map((m) => m.id));
      expect(a.talk, slip).toBe(false);
    }
  });

  it("puts what it understood where it was typed", () => {
    const q = "  fastset above 50",
      r = read(q);
    expect(r.spans.map((x) => q.slice(x.start, x.end))).toEqual(["fastset", "above 50"]);
  });

  it("never mends a name, half a word or a word it knows", () => {
    for (const q of ["opus", "gemini 4 neon", "gptoss", "deepse", "frontiercode", "gpqa", "kimi k3.1", "qwen"])
      expect(repair(q, c).changed, q).toBe(false);
  });

  it("answers one figure, one result and a leaderboard", () => {
    expect(read("how fast is astra")).toMatchObject({ kind: "figure", id: best("Astra").id, metric: "speed" });
    expect(read("opus price")).toMatchObject({ kind: "figure", metric: "cost" });
    expect(read("how good is opus at math")).toMatchObject({ kind: "figure", metric: "cat:math" });
    expect(read("opus frontiercode")).toMatchObject({ kind: "result", id: best("Opus").id });
    expect(read("who leads frontiercode").kind).toBe("board");
  });

  it("sends requests to the agent and keeps searches", () => {
    for (const q of [
      "why is gemini so high",
      "make coding matter more",
      "what should i use for react apps",
      "why is opus better than astra",
      "chart cost against score for the top 10",
      "i mostly fix ui bugs",
    ])
      expect(read(q).talk, q).toBe(true);
    for (const q of [
      "opus",
      "fastest above 50",
      "what is the cheapest model above 50",
      "which model is best for writing",
      "limit resets",
      "dark mode",
      "how fast is astra",
      "frontier code",
      "claude max",
    ])
      expect(read(q).talk, q).toBe(false);
  });

  it("says every answer in words, for the agent and the PDF", () => {
    for (const q of [
      "opus vs astra",
      "how fast is astra",
      "opus frontiercode",
      "who leads frontiercode",
      "fastest above 50",
    ])
      expect(wordsFor(read(q), c), q).toMatch(/\d/);
    const rows = versusRows(c, best("Opus"), best("Astra"));
    expect(rows[0].label).toBe("Score");
    for (const r of rows) if (r.text[0] === r.text[1]) expect(r.win, r.label).toBeUndefined();
  });
});

describe("the ask bar's commands", () => {
  const page = (): CommandPage => ({
    snapshot: s,
    pool: c.models.filter((m) => m.rank).map((m) => m.id),
    autoHidden: [],
  });
  const done = (q: string) => {
    const mix = aaIndexMix(s),
      p = page(),
      [cmd] = commandsFor(q, c, { ...p, config: mix });
    if (!cmd) throw new Error(`nothing to do for "${q}"`);
    return { was: mix, now: cmd.change(p)(mix), cmd };
  };

  it("hides, narrows and stars", () => {
    const google = new Set(c.models.filter((m) => m.labId === "google").map((m) => m.id));
    for (const q of [
      "hide google",
      "hide gogle",
      "hide all google models",
      "remove gemini models from the chart",
    ].slice(0, 3))
      expect(done(q).now.excludeModels!.filter((id) => google.has(id)).length, q).toBeGreaterThan(0);
    const open = done("show only open weights").now.excludeModels!;
    expect(open.length).toBeGreaterThan(0);
    for (const id of open) expect(c.byId.get(id)!.open, id).not.toBe(true);
    expect(done("star the cheapest above 50").now.highlight!.length).toBeGreaterThan(0);
  });

  it("gives a benchmark the share that was asked for, and ranks by one alone", () => {
    const { now } = done("add frontiercode 30%"),
      total = Object.values(now.weights).reduce((a, w) => a + w, 0),
      id = Object.keys(now.weights).find((k) => k.startsWith("frontiercode"))!;
    expect(now.weights[id] / total).toBeCloseTo(0.3, 2);
    expect(Object.keys(done("rank by gpqa").now.weights)).toHaveLength(1);
  });

  it("leaves what it can't place to the agent", () => {
    for (const q of ["hide the slow ones", "add something about law", "rank by happiness"]) {
      expect(readVerb(q)?.noun, q).toBeTruthy();
      expect(commandsFor(q, c, { ...page(), config: aaIndexMix(s) }), q).toEqual([]);
    }
  });
});
