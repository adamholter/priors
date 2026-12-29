import { describe, expect, it } from "vitest";
import type { CompareOption } from "@/lib/model-view";
import { bestOf, searchOptions, sortOptions } from "./compare-chooser";

const o = (id: string, rest: Partial<CompareOption> = {}): CompareOption => ({
  id,
  name: id,
  labId: "lab",
  labName: "Lab",
  ...rest,
});

describe("ordering", () => {
  it("sorts a column both ways and leaves missing values last", () => {
    const rows = [o("a", { rank: 1, cost: 0.5 }), o("b", { rank: 2 }), o("c", { rank: 3, cost: 0.1 })];
    expect(sortOptions(rows, "cost", "asc").map((x) => x.id)).toEqual(["c", "a", "b"]);
    expect(sortOptions(rows, "cost", "desc").map((x) => x.id)).toEqual(["a", "c", "b"]);
    expect(sortOptions(rows, "name", "desc").map((x) => x.id)).toEqual(["c", "b", "a"]);
    expect(rows.map((x) => x.id)).toEqual(["a", "b", "c"]);
  });
});

describe("the best number of each column", () => {
  const anchor = o("me", { score: 60, cost: 1, tpt: 600 });
  it("marks one model per column and only for a clear win", () => {
    const list = [
      o("a", { score: 61, cost: 0.9, tpt: 590 }),
      o("b", { score: 63, cost: 0.5, tpt: 300 }),
      o("c", { score: 64, cost: 0.3, tpt: 200 }),
      o("d", { score: 70, cost: 2, tpt: 900 }),
    ];
    expect(bestOf(list, anchor)).toEqual({ score: "d", cost: "c", tpt: "c" });
  });
  it("marks nothing for near ties, missing numbers or no model to keep", () => {
    expect(bestOf([o("a", { score: 61, cost: 0.9, tpt: 590 }), o("b", {})], anchor)).toEqual({});
    expect(bestOf([o("a", { score: 99 })], undefined)).toEqual({});
    expect(bestOf([o("a", { score: 99, cost: 0, tpt: 1 })], o("me", { score: 60 }))).toEqual({ score: "a" });
  });
});

describe("search", () => {
  const list = [
    o("gpt-6.2-astra", { name: "GPT-6.2 Astra", labName: "OpenAI", rank: 2 }),
    o("gpt-6.2-sol", { name: "GPT-6.2 Sol", labName: "OpenAI", rank: 6 }),
    o("gem", { name: "Gemini 4 Neon", labName: "Google", rank: 3 }),
    o("mix", { name: "Mixtral 8x22B Instruct", labName: "Mistral", aka: ["mixtral"] }),
  ];
  it("needs every typed word to start a word of the name or lab", () => {
    expect(searchOptions(list, "gem neon").map((x) => x.id)).toEqual(["gem"]);
    expect(searchOptions(list, "openai").map((x) => x.id)).toEqual(["gpt-6.2-astra", "gpt-6.2-sol"]);
    expect(searchOptions(list, "zzzq")).toEqual([]);
  });
  it("finds a name typed without its punctuation", () => {
    expect(searchOptions(list, "gpt62").map((x) => x.id)).toEqual(["gpt-6.2-astra", "gpt-6.2-sol"]);
    expect(searchOptions(list, "gpt62 sol").map((x) => x.id)).toEqual(["gpt-6.2-sol"]);
  });
  it("finds another name a model goes by and keeps the order given", () => {
    expect(searchOptions(list, "mixtral").map((x) => x.id)).toEqual(["mix"]);
    expect(searchOptions(list, "g").map((x) => x.id)).toEqual(["gpt-6.2-astra", "gpt-6.2-sol", "gem"]);
  });
});
