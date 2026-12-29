import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { applyCatalog } from "../../src/data/catalog";
import { parseWorkability } from "./sources/workability";

const dir = path.join(__dirname, "fixtures/workability");
const files = Object.fromEntries(
  ["primary-cross-family.csv", "domain-means.csv", "effort-per-task.csv"].map((f) => [
    f,
    readFileSync(path.join(dir, f), "utf8"),
  ]),
) as Parameters<typeof parseWorkability>[0];

describe("Workability Bench", () => {
  it("reads each model's score, interval and areas, with the effort from the label", () => {
    const { rows, benchmarks } = parseWorkability(files);
    expect(applyCatalog(benchmarks).missing).toEqual([]);
    expect(benchmarks.filter((b) => b.variantOf === "workability").map((b) => b.id)).toEqual([
      "workability-coding",
      "workability-knowledge",
      "workability-writing",
    ]);
    const main = rows.filter((r) => r.benchmarkId === "workability");
    expect(main).toHaveLength(5);
    expect(main[0]).toMatchObject({
      modelLabel: "GPT-6 Astra",
      effort: "high",
      value: 9.25,
      ci: [9.09, 9.39],
      outputTokens: 2915,
      labHint: "OpenAI",
      details: { coding: 9.28, knowledge: 9.15, writing: 9.62, scenarios: 40 },
    });
    expect(main.find((r) => r.modelLabel === "Kimi 3.1 Pro")).toMatchObject({
      effortUnstated: true,
      labHint: undefined,
    });
    expect(rows.find((r) => r.benchmarkId === "workability-writing" && r.modelLabel === "GPT-6 Astra")).toMatchObject({
      value: 9.62,
      details: { scenarios: 4 },
    });
  });
  it("fails visibly when the files change shape", () => {
    expect(() => parseWorkability({ ...files, "primary-cross-family.csv": "model,score\nX,1\n" })).toThrow(
      /columns changed/,
    );
    const swapped = files["domain-means.csv"].replace(
      /^model,config,E_mean,E_n,K_mean,K_n/,
      "model,config,E_mean,K_n,K_mean,E_n",
    );
    expect(() => parseWorkability({ ...files, "domain-means.csv": swapped })).toThrow(/areas changed/);
  });
});
