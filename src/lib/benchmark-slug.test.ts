import { describe, expect, it } from "vitest";
import type { Benchmark } from "@/data/types";
import { resolveBenchmark } from "./benchmark-slug";

const b = (id: string, name: string, extra: Partial<Benchmark> = {}) =>
  ({
    id,
    name,
    sourceId: "s",
    url: "",
    description: "",
    unit: "percent",
    higherIsBetter: true,
    category: "coding",
    ...extra,
  }) as unknown as Benchmark;
const list = [
  b("frontiercode-1.1-main", "FrontierCode 1.1 Main", { shortName: "FrontierCode 1.1" }),
  b("frontiercode-1.1-extended", "FrontierCode 1.1 Extended", { variantOf: "frontiercode-1.1-main" }),
  b("frontiercode-2.0-main", "FrontierCode 2.0", {
    shortName: "FrontierCode",
    versionPolicy: { kind: "fresh", supersedes: "frontiercode-1.1-main" },
  }),
  b("aa-gpqa-diamond", "GPQA Diamond"),
];

describe("resolveBenchmark", () => {
  it("sends old and unversioned AA index links to the latest index, preserving exact archived links", () => {
    const boards = [
      b("aa-cost-per-task-index", "AA Intelligence Index Cost per Task"),
      b("aa-intelligence-index-v5.0.2", "AA Intelligence Index v5.0.2"),
      b("aa-intelligence-index-v5.0.10", "AA Intelligence Index v5.0.10"),
    ];
    const old = "aa-intelligence-index-v4.3.2";
    for (const slug of [old, "aa-intelligence-index", "aa-intelligence-index-v5.0.1", "aa-intelligence-index-v5.0.9"])
      expect(resolveBenchmark(boards, slug)).toEqual({ benchmark: boards[2], canonical: false });
    expect(resolveBenchmark([...boards, b(old, "Old")], old)?.canonical).toBe(true);
    expect(resolveBenchmark(boards, "aa-intelligence-index-v7.9.9")).toBeUndefined();
  });
  it("takes an exact id as canonical", () => {
    expect(resolveBenchmark(list, "frontiercode-2.0-main")).toMatchObject({
      canonical: true,
      benchmark: { id: "frontiercode-2.0-main" },
    });
  });
  it("reads how people say it: punctuation and spacing don't matter", () => {
    expect(resolveBenchmark(list, "frontier-code-2")?.benchmark.id).toBe("frontiercode-2.0-main");
    expect(resolveBenchmark(list, "Frontier_Code_2.0")?.benchmark.id).toBe("frontiercode-2.0-main");
    expect(resolveBenchmark(list, "gpqa-diamond")?.benchmark.id).toBe("aa-gpqa-diamond");
  });
  it("finds an Artificial Analysis board typed without its aa- prefix", () => {
    const boards = [b("aa-tau3-banking", "τ³-Banking"), b("aa-tau2-bench", "τ²-Bench Telecom")];
    expect(resolveBenchmark(boards, "tau3-banking")).toEqual({ benchmark: boards[0], canonical: false });
    expect(resolveBenchmark(boards, "tau4-banking")).toBeUndefined();
  });
  it("prefers the current version when a name fits several", () => {
    expect(resolveBenchmark(list, "frontiercode")?.benchmark.id).toBe("frontiercode-2.0-main");
    expect(resolveBenchmark(list, "frontier-code-1.1")?.benchmark.id).toBe("frontiercode-1.1-main");
  });
  it("follows a board that came back under another id", () => {
    const boards = [b("frontier-rsi", "FrontierRSI"), b("frontier-rsi-kernels", "FrontierRSI: Kernels")];
    expect(resolveBenchmark(boards, "bg-frontier-rsi")).toEqual({ benchmark: boards[0], canonical: false });
  });
  it("returns nothing for an unknown address", () => {
    expect(resolveBenchmark(list, "nope")).toBeUndefined();
    expect(resolveBenchmark(list, "--")).toBeUndefined();
  });
});
