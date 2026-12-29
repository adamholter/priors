import { beforeAll, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/search/route";
import { loadSnapshot } from "@/data/load";
import { catalogOf, type Catalog, type SearchIndex } from "./search-catalog";
import { searchFacts } from "./search-facts";
import { answerNeed, completion, modelNamed, readNeed, relaxed, valueOf, type Need } from "./search-needs";
import { FINISHED_DAY } from "@/data/finished-day";

// The search route and the tools read the newest snapshot: give them a finished day.
vi.mock("@/data/load", async (original) => {
  const m = await original<typeof import("@/data/load")>();
  return { ...m, loadSnapshot: (date = FINISHED_DAY) => m.loadSnapshot(date) };
});

const NOW = Date.parse("2026-12-21T12:00:00Z");
let c: Catalog;
beforeAll(async () => {
  c = catalogOf(
    (await (await GET(new Request("https://x.test/"))).json()) as SearchIndex,
    searchFacts((await loadSnapshot())!),
  );
});
const read = (q: string) => readNeed(q, c.models, c.labs, NOW);
const ask = (q: string) => {
  const r = read(q);
  if (!r) throw new Error(`"${q}" was not read as an ask`);
  return { ...answerNeed(r.need, c.models), need: r.need, understood: r.spans.map((s) => q.slice(s.start, s.end)) };
};
const model = (name: string) => c.models.find((m) => m.name === name)!;
/** The family's best-ranked model today, which its short name means. */
const best = (family: string) =>
  c.models.filter((m) => m.rank && m.name.includes(family)).sort((a, b) => a.rank! - b.rank!)[0].name;

describe("search by need", () => {
  it("leaves names to the name search", () => {
    for (const q of [
      "",
      "opus",
      "gpt",
      "claude",
      "gemini neon",
      "Mistral Large",
      "inkling 2 small",
      "deepseek v4.1 flash",
      "aime",
      "limit resets",
      "what",
      "zzzz",
    ])
      expect(read(q), q).toBeUndefined();
  });

  it("reads limits, sorts and filters in any order", () => {
    const cases: [string, Partial<Need>][] = [
      ["cheapest open model", { open: true, sort: { metric: "cost", dir: 1 } }],
      ["best coding model", { cats: ["coding"], sort: { metric: "score", dir: -1 } }],
      ["coding under $0.10", { cats: ["coding"], bounds: [{ metric: "cost", op: "max", value: 0.1 }] }],
      ["under 10 cents", { bounds: [{ metric: "cost", op: "max", value: 0.1 }] }],
      ["$1 or less open source", { open: true, bounds: [{ metric: "cost", op: "max", value: 1 }] }],
      ["fastest above 50", { sort: { metric: "speed", dir: -1 }, bounds: [{ metric: "score", op: "min", value: 50 }] }],
      ["over 200 tok/s", { bounds: [{ metric: "speed", op: "min", value: 200 }] }],
      ["open under 100b", { open: true, bounds: [{ metric: "params", op: "max", value: 100 }] }],
      [
        "google or openai under $0.10",
        { labs: ["google", "openai"], bounds: [{ metric: "cost", op: "max", value: 0.1 }] },
      ],
      ["best not anthropic", { notLabs: ["anthropic"] }],
      ["new this month", { bounds: [{ metric: "date", op: "min", value: 20261201 }] }],
      ["best since november", { bounds: [{ metric: "date", op: "min", value: 20261101 }] }],
      ["top 5 math", { top: 5, cats: ["math"] }],
      ["best long documents", { cats: ["long-context"] }],
      ["free", { bounds: [{ metric: "cost", op: "max", value: 0 }] }],
      ["best value", { value: true }],
      [
        "smaller than 100b and good at coding",
        { cats: ["coding"], bounds: [{ metric: "params", op: "max", value: 100, strict: true }] },
      ],
      ["cheaper than $0.10", { bounds: [{ metric: "cost", op: "max", value: 0.1, strict: true }] }],
    ];
    for (const [q, want] of cases) expect(ask(q).need, q).toMatchObject(want);
  });

  it("holds models against a named one, and never lists it or a model nobody measured", () => {
    const opus = model("Opus 5.5"),
      cheaper = ask("cheaper than opus 5.5");
    expect(cheaper.ref?.id).toBe(opus.id);
    expect(cheaper.understood).toEqual(["cheaper than opus 5.5"]);
    expect(cheaper.rows.length).toBeGreaterThan(3);
    for (const m of cheaper.rows) {
      expect(m.id).not.toBe(opus.id);
      expect(m.cost, m.name).toBeLessThan(opus.cost!);
    }
    expect(cheaper.rows.map((m) => m.score!)).toEqual(cheaper.rows.map((m) => m.score!).sort((a, b) => b - a));
    for (const q of [
      "like opus 5.5 but cheaper",
      "opus 5.5 but cheaper",
      "as good as opus 5.5 but cheaper",
      "cheaper opus 5.5 alternative",
    ]) {
      const a = ask(q);
      expect(a.ref?.id, q).toBe(opus.id);
      for (const m of a.rows) {
        expect(m.cost, `${q}: ${m.name}`).toBeLessThan(opus.cost!);
        expect(m.score, `${q}: ${m.name}`).toBeGreaterThanOrEqual(opus.score! - 3);
      }
    }
    const math = ask("better at math than opus 5.5");
    expect(math.columns[0]).toBe("cat:math");
    for (const m of math.rows) expect(m.cats!.math, m.name).toBeGreaterThan(opus.cats!.math);
    expect(ask("cheaper than opus 5.5 open").rows.every((m) => m.open)).toBe(true);
  });

  it("shows only what fits, current models only, ordered by what was asked", () => {
    const fast = ask("fastest open");
    expect(fast.columns[0]).toBe("speed");
    expect(fast.rows.every((m) => m.open && m.rank != null)).toBe(true);
    const speeds = fast.rows.map((m) => m.speed!);
    expect(speeds).toEqual([...speeds].sort((a, b) => b - a));
    const value = ask("best value").rows;
    for (const m of value)
      expect(
        c.models.some((x) => x.rank != null && x.cost != null && x.cost <= m.cost! && x.score! > m.score!),
        m.name,
      ).toBe(false);
    expect(ask("flash under $0.10").rows.every((m) => /flash/i.test(m.name))).toBe(true);
    expect(
      ask("opus vs gpt-6.3 astra")
        .rows.map((m) => m.name)
        .sort(),
    ).toEqual(["GPT-6.3 Astra", best("Opus")].sort());
  });

  it("leaves a word it does not know alone, and says which parts it read", () => {
    const a = ask("best purple coding model under $0.10");
    expect(a.understood).toEqual(["best", "coding", "under $0.10"]);
    expect(a.rows.length).toBeGreaterThan(0);
  });

  it("says so when the named model was never measured, rather than that nothing passes", () => {
    const old = c.models.find((m) => !m.rank && m.cost == null && /^Opus/.test(m.name))!,
      a = ask(`cheaper than ${old.name}`);
    expect(a.ref?.name).toBe(old.name);
    expect(a.rows).toEqual([]);
    expect(a.unmeasured).toBe("cost");
    expect(ask("cheaper than opus 5.5").unmeasured).toBeUndefined();
  });

  it("offers what would fit when nothing does", () => {
    const q = "open above 60 under $0.10",
      r = read(q)!;
    expect(answerNeed(r.need, c.models).rows).toHaveLength(0);
    const ways = relaxed(q, r, c.models, c.labs, NOW);
    expect(ways.length).toBeGreaterThan(0);
    for (const w of ways) expect(ask(w.query).rows).toHaveLength(w.count);
  });

  it("picks the current model a short name means, and an old one by its full name", () => {
    for (const [q, name] of [
      ["astra", "GPT-6.3 Astra"],
      ["op", best("Opus")],
      ["opus", best("Opus")],
      ["neon", "Gemini 4 Neon"],
      ["opus 4.1", "Opus 4.1"],
      ["sonnet", best("Sonnet")],
    ])
      expect(modelNamed(q, c.models)?.name, q).toBe(name);
  });

  it("finishes a word only while it cannot be a name", () => {
    expect(completion("chea", c.models)).toBe("pest");
    expect(completion("op", c.models)).toBe("");
    expect(completion("cheaper than op", c.models)).toBe(best("Opus").slice(2));
    expect(completion("zz", c.models)).toBe("");
    expect(completion("like fable 5.2 but che", c.models)).toBe("apest");
  });

  it("has a measured value behind every number it shows", () => {
    for (const q of ["best coding model", "cheapest", "fastest", "newest", "best value"]) {
      const a = ask(q);
      for (const m of a.rows) expect(valueOf(m, a.columns[0]), `${q}: ${m.name}`).not.toBeUndefined();
    }
  });

  it('does not answer the opposite of a "not"', () => {
    for (const q of ["best not open source", "best model that is not open", "best except open models"])
      expect(read(q)?.need.open, q).toBe(false);
    expect(read("best not proprietary")?.need.open).toBe(true);
    expect(read("not cheap")).toBeUndefined();
    for (const q of ["best not cheap", "best not under $1"]) {
      expect(read(q)?.need.bounds, q).toEqual([]);
      expect(read(q)?.rest.length, q).toBeGreaterThan(0);
    }
    expect(read("best not openai")?.need.notLabs).toEqual(["openai"]);
  });

  it("reads a year or a month as a date, and a number with commas whole", () => {
    expect(read("best from 2026")?.need.bounds).toEqual([{ metric: "date", op: "min", value: 20260101 }]);
    expect(read("newer than march")?.need.bounds).toEqual([{ metric: "date", op: "min", value: 20260401 }]);
    expect(read("older than 2026")?.need.bounds).toEqual([
      { metric: "date", op: "max", value: 20260101, strict: true },
    ]);
    expect(read("over 1,000 tokens per second")?.need.bounds).toEqual([{ metric: "speed", op: "min", value: 1000 }]);
    expect(read("cheaper than 10¢")?.need.bounds).toEqual(read("cheaper than 10 cents")?.need.bounds);
  });
});
