import { describe, expect, it } from "vitest";
import { resolveBenchmark, resolveModel } from "./resolve";
import type { Snapshot } from "../data/types";

const names = [
  "MiMo V2",
  "MiMo V2 Flash",
  "MiMo V2.5",
  "MiMo V2.6 Flash",
  "MiMo V2.6 Pro",
  "Opus 5",
  "Opus 5.5",
  "GPT-6 Astra",
  "GPT-6.1 Sol",
  "Gemini 4",
  "Kimi K3",
];
const snapshot = {
  models: names.map((n) => ({ id: n.toLowerCase().replace(/[^a-z0-9.]+/g, "-"), name: n, kind: "llm", aliases: [] })),
} as unknown as Snapshot;
const id = (name: string) => resolveModel(snapshot, name);

describe("resolving model names", () => {
  it("takes exact and partial names", () => {
    expect(id("opus 5.5")).toBe("opus-5.5");
    expect(id("GPT 6 Astra")).toBe("gpt-6-astra");
  });
  it("repairs a dictated name that is a few characters off", () => {
    expect(id("MiMo V6 v 2.6 Flash")).toBe("mimo-v2.6-flash");
    expect(id("Mimo v 2.6 flash")).toBe("mimo-v2.6-flash");
  });
  it("never guesses a different version or an unknown family", () => {
    expect(id("Opus 6")).toBeNull();
    expect(id("GPT 7 Astra")).toBeNull();
    expect(id("Llama 5")).toBeNull();
    expect(id("MiMo V9 Flash")).toBeNull();
  });
});

describe("resolving benchmark names", () => {
  const list = [
    ["aa-3d", "AA-3D v2"],
    ["aa-itbench-aa", "ITBench-AA"],
    ["visitbench", "VisitBench"],
    ["terminalbench-2", "Terminal-Bench 2.0"],
    ["terminalbench-4.1", "Terminal-Bench 4.1"],
    ["cwe-refusal", "CWE-Bench Refusal Rate"],
    ["cwe", "CWE-Bench"],
    ["aa-intelligence-index-v5.1.1", "AA Intelligence Index v5.1.1"],
    ["aa-cost", "AA Intelligence Index Cost per Task"],
  ];
  const data = { benchmarks: list.map(([id, name]) => ({ id, name })) } as unknown as Snapshot,
    bench = (name: string, mix?: Record<string, number>) => resolveBenchmark(data, name, mix);
  it("takes a family's newest version and its main board", () => {
    expect(bench("terminal bench")).toBe("terminalbench-4.1");
    expect(bench("terminal bench", { "terminalbench-2": 10 })).toBe("terminalbench-2");
    expect(bench("cwe bench r")).toBe("cwe-refusal");
    expect(bench("CWE")).toBe("cwe");
    expect(bench("ITBench")).toBe("aa-itbench-aa");
  });
  it("reads a retired Artificial Analysis index as the latest, and nothing from a name without letters", () => {
    expect(bench("aa-intelligence-index-v4.3.2")).toBe("aa-intelligence-index-v5.1.1");
    expect(bench("aa-intelligence-index-v9.0")).toBeNull();
    expect(bench("")).toBeNull();
    expect(bench("数学")).toBeNull();
  });
});
