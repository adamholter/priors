import { expect, it } from "vitest";
import { coverage, coverageChanges, newUnknownNames } from "./coverage";

function sample(
  n: number,
  {
    status = "ok",
    version = "1",
    costs = true,
    durations = true,
    effort = "high",
    suffix = "",
    unknown = 0,
    proxy = false,
    stoppedPublishing = undefined,
  }: {
    status?: "ok" | "failed";
    version?: string;
    costs?: boolean;
    durations?: boolean;
    effort?: string;
    suffix?: string;
    unknown?: number;
    proxy?: boolean;
    stoppedPublishing?: string;
  } = {},
) {
  return coverage({
    sources: [{ sourceId: "lab", status, unknownLabels: Array.from({ length: unknown }, (_, i) => String(i)) }],
    benchmarks: [{ id: "board", sourceId: "lab", version, proxy, stoppedPublishing }],
    observations: Array.from({ length: n }, (_, i) => ({
      benchmarkId: "board",
      variantId: `m${i}@${effort}${suffix}`,
      costUsd: costs ? 0 : undefined,
      durationSec: durations ? 5 : undefined,
    })),
  });
}

it("reports one row loss even on recovery from a failure that retained the old rows", () => {
  expect(coverageChanges(sample(105, { status: "failed" }), sample(42))).toEqual([
    { source: "lab", benchmark: "board", metric: "rows", before: 105, after: 42 },
  ]);
  expect(coverageChanges(sample(10), sample(6))).toEqual([]);
  expect(coverageChanges(sample(9), sample(0))).toEqual([]);
});

it("catches lost task measurements despite stable scores, counting zero cost as present", () => {
  expect(coverageChanges(sample(20), sample(20, { costs: false, durations: false })).map((c) => c.metric)).toEqual([
    "costs",
    "durations",
  ]);
});

it("checks variant turnover independently of configuration suffixes", () => {
  expect(coverageChanges(sample(20), sample(20, { suffix: "~custom" }))).toEqual([]);
  expect(coverageChanges(sample(20), sample(20, { effort: "max" }))).toMatchObject([
    { metric: "retained variants", before: 20, after: 0 },
  ]);
});

it("skips failed reads, version changes, proxies and discontinued boards", () => {
  for (const next of [
    sample(0, { status: "failed" }),
    sample(0, { version: "2" }),
    sample(0, { proxy: true }),
    sample(0, { stoppedPublishing: "2026-09-10" }),
  ])
    expect(coverageChanges(sample(20), next)).toEqual([]);
});

it("reports a spike in unmatched labels only between successful reads", () => {
  const next = sample(10, { unknown: 13 });
  expect(coverageChanges(sample(10, { unknown: 5 }), next)).toMatchObject([
    { metric: "unknown labels", before: 5, after: 13 },
  ]);
  expect(coverageChanges(sample(10, { unknown: 7 }), next)).toEqual([]);
  expect(coverageChanges(sample(10, { status: "failed" }), next)).toEqual([]);
});

it("reports a missing board on a successful read unless a new version replaces it", () => {
  const sources = [{ sourceId: "lab", status: "ok" as const, unknownLabels: [] }];
  const missing = { sources, benchmarks: [], observations: [] };
  expect(coverageChanges(sample(20), coverage(missing))).toEqual([
    { source: "lab", benchmark: "board", metric: "rows", before: 20, after: 0 },
  ]);
  expect(coverageChanges(sample(20), coverage({ ...missing, sources: [] }))).toEqual([]);
  expect(
    coverageChanges(
      sample(20),
      coverage({
        ...missing,
        benchmarks: [{ id: "board-v2", sourceId: "lab", versionPolicy: { kind: "fresh", supersedes: "board" } }],
      }),
    ),
  ).toEqual([]);
});

it("lists names that are new and unmatched, the widest spread first, whatever effort a board adds", () => {
  const run = (sourceId: string, ...unknownLabels: string[]) => ({
    sourceId,
    status: "ok" as const,
    fetchedAt: "",
    rowCount: 1,
    unknownLabels,
    rawPath: "",
  });
  const before = { sources: [run("a", "Old One"), run("b")] };
  const after = { sources: [run("a", "Old One (high)", "Solo 1"), run("b", "GPT-Ada (max)"), run("c", "GPT-Ada")] };
  expect(newUnknownNames(before, after)).toEqual([
    { name: "GPT-Ada", boards: ["b", "c"] },
    { name: "Solo 1", boards: ["a"] },
  ]);
  const [odd] = newUnknownNames(before, { sources: [run("a", `Model\n\u001b[31m\u202eX ${"y".repeat(200)}`)] });
  expect(odd.name).toMatch(/^Model \[31m X y+$/);
  expect(odd.name).toHaveLength(80);
});
