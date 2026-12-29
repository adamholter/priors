import { describe, expect, it } from "vitest";
import {
  idsByScore,
  modelView,
  NO_FILTERS,
  RANK_ORDER,
  searchModels,
  sortModels,
  type Filters,
  type ModelItem,
} from "./model-list";

const item = (id: string, extra: Partial<ModelItem> = {}): ModelItem => ({
  id,
  name: id,
  labId: "lab",
  labName: "Lab",
  labColor: "#000",
  reasoning: false,
  benchmarks: 1,
  aliases: [],
  ...extra,
});
const NOW = Date.parse("2026-11-28");
const view = (items: ModelItem[], f: Partial<Filters> = {}, order = RANK_ORDER) =>
  modelView(items, { ...NO_FILTERS, ...f }, order, NOW);

describe("sorting", () => {
  it("sorts by a column; a worst-first rank list starts with the unranked", () => {
    const xs = [item("a", { rank: 2 }), item("b"), item("c", { rank: 1 })];
    expect(sortModels(xs, "rank", "asc").map((x) => x.id)).toEqual(["c", "a", "b"]);
    expect(sortModels(xs, "rank", "desc").map((x) => x.id)).toEqual(["b", "a", "c"]);
    expect(
      sortModels(
        [item("old", { releaseDate: "2025-01-01" }), item("new", { releaseDate: "2026-11-01" })],
        "released",
        "desc",
      )[0].id,
    ).toBe("new");
  });
  it("puts older versions after the ranked by score, then the rest by how much is measured", () => {
    const xs = [
      item("thin", { benchmarks: 2 }),
      item("old-lo", { score: 30, superseded: true }),
      item("r1", { rank: 1, score: 50 }),
      item("old-hi", { score: 40, superseded: true }),
      item("wide", { benchmarks: 9 }),
    ];
    expect(sortModels(xs, "rank", "asc").map((x) => x.id)).toEqual(["r1", "old-hi", "old-lo", "wide", "thin"]);
  });
  it("puts bare ids in the best-first order, by score rather than name", () => {
    const xs = [
      item("alpha", { rank: 3, score: 20 }),
      item("zulu", { rank: 1, score: 60, aliases: ["zulu-twin"] }),
      item("mike", { rank: 2, score: 40 }),
      item("old", { score: 50, superseded: true }),
    ];
    expect(idsByScore(["unlisted", "alpha", "old", "mike", "zulu-twin"], xs)).toEqual([
      "zulu-twin",
      "mike",
      "alpha",
      "old",
      "unlisted",
    ]);
  });
});

describe("search", () => {
  it("puts an exact older model ahead of newer variants unless a column is chosen", () => {
    const xs = [
      item("Kimi K3.1", { rank: 1, benchmarks: 10 }),
      item("Kimi K3", { superseded: true, score: 20 }),
      item("Kimi K3 Mini", { rank: 2 }),
    ];
    expect(view(xs, { q: "kimi k3" }).rows).toEqual([xs[1], xs[0], xs[2]]);
    expect(view(xs, { q: "kimi k3" }, { sort: "benchmarks", dir: "desc" }).rows[0]).toBe(xs[0]);
  });
  it("finds a model by name words, lab or alias, name matches first", () => {
    const xs = [
      item("x", { name: "Claude Opus 5.5", labName: "Anthropic" }),
      item("y", { name: "Gemini 4 Neon", labName: "Google", aliases: ["neon"] }),
      item("z", { name: "Opus-like", labName: "Other" }),
    ];
    expect(searchModels(xs, "opus 5").map((x) => x.id)).toEqual(["x"]);
    expect(searchModels(xs, "google").map((x) => x.id)).toEqual(["y"]);
    expect(searchModels(xs, "anthropic opus").map((x) => x.id)).toEqual(["x"]);
    expect(searchModels(xs, "nothing")).toEqual([]);
  });
});

describe("labs and the view", () => {
  const items = [
    item("a1", { labId: "a", labName: "A", rank: 1, score: 60 }),
    item("a2", { labId: "a", labName: "A", rank: 3, score: 50, openWeights: true, releaseDate: "2026-11-10" }),
    item("a3", { labId: "a", labName: "A", superseded: true, score: 40 }),
    item("b1", { labId: "b", labName: "B", rank: 2, score: 55, releaseDate: "2026-07-01" }),
    item("b2", { labId: "b", labName: "B", benchmarks: 7 }),
    item("o1", { labId: "other", labName: "Other", rank: 4, score: 45 }),
    item("c1", { labId: "c", labName: "C" }),
  ];
  it("lists ranked models by default and counts ranked over total per lab, older versions left out", () => {
    const v = view(items);
    expect(v.rows.map((x) => x.id)).toEqual(["a1", "b1", "a2", "o1"]);
    expect(v.counts.get("a")).toEqual({ ranked: 2, total: 2 });
    expect(v.counts.get("b")).toEqual({ ranked: 1, total: 2 });
    expect(v.total).toEqual({ ranked: 4, total: 6 });
    expect(v.rankedN).toBe(4);
    expect(v.allN).toBe(6);
  });
  it("All adds unranked models; Older versions adds the older ones with their scores", () => {
    expect(view(items, { tier: "all" }).rows.map((x) => x.id)).toEqual(["a1", "b1", "a2", "o1", "b2", "c1"]);
    const v = view(items, { older: true });
    expect(v.rows.map((x) => x.id)).toEqual(["a1", "b1", "a2", "o1", "a3"]);
    expect(v.counts.get("a")).toEqual({ ranked: 2, total: 3 });
  });
  it("a lab filter narrows the rows but not the counts", () => {
    const v = view(items, { lab: "b", tier: "all" });
    expect(v.rows.map((x) => x.id)).toEqual(["b1", "b2"]);
    expect(v.total.total).toBe(6);
    expect(v.rankedN).toBe(1);
    expect(v.allN).toBe(2);
  });
  it("searching looks at every model, older versions included, and the counts follow it", () => {
    const xs = [
      item("n1", { name: "Nemo One", labId: "a", labName: "A", rank: 1, score: 9 }),
      item("n2", { name: "Nemo Two", labId: "a", labName: "A", superseded: true, score: 5 }),
      item("n3", { name: "Nemo Three", labId: "b", labName: "B" }),
      item("z", { name: "Zed", labId: "b", labName: "B", rank: 2 }),
    ];
    const v = view(xs, { q: "nemo" });
    expect(v.searching).toBe(true);
    expect(v.rows.map((x) => x.id)).toEqual(["n1", "n2", "n3"]);
    expect(v.counts.get("a")).toEqual({ ranked: 1, total: 2 });
    expect(v.counts.get("b")).toEqual({ ranked: 0, total: 1 });
    expect(view(xs, { q: "nemo" }, { sort: "name", dir: "desc" }).rows.map((x) => x.id)).toEqual(["n2", "n3", "n1"]);
    expect(view(xs, { q: "nothing" }).rows).toEqual([]);
  });
});
