import { describe, expect, it } from "vitest";
import type { Snapshot } from "@/data/types";
import { answer, dayFile, LATEST_FILE, publicApi } from "./public-api";

const row = (benchmarkId: string, variantId: string, value: number, extra = {}) => ({
  benchmarkId,
  variantId,
  value,
  observedAt: "2026-12-30",
  sourceUrl: "https://simple-bench.com",
  ...extra,
});
const bench = (id: string, extra = {}) => ({
  id,
  name: id,
  sourceId: id,
  url: "https://simple-bench.com",
  description: "",
  unit: "percent",
  higherIsBetter: true,
  category: "reasoning",
  ...extra,
});
const snapshot = (change = {}): Snapshot =>
  ({
    version: 1,
    date: "2026-12-30",
    generatedAt: "2026-12-30T10:00:00Z",
    labs: [{ id: "lab", name: "Lab", color: "" }],
    models: ["a", "b"].map((id) => ({
      id,
      name: id.toUpperCase(),
      labId: "lab",
      kind: "llm",
      reasoning: true,
      aliases: [],
    })),
    variants: [
      { id: "a@high", modelId: "a", effort: "high" },
      { id: "b@default", modelId: "b", effort: "default" },
    ],
    benchmarks: [
      bench("one"),
      bench("two", { higherIsBetter: false, versionPolicy: { kind: "fresh", supersedes: "one" } }),
      bench("price", { proxy: true }),
    ],
    observations: [
      row("one", "b@default", 40),
      row("one", "a@high", 60, { costUsd: 0.2 }),
      row("two", "a@high", 9),
      row("two", "b@default", 3),
      row("one", "a@low", 99, { details: { priorsEstimate: true } }),
      row("price", "a@high", 1),
    ],
    series: [],
    sources: [],
    ...change,
  }) as unknown as Snapshot;

describe("public API", () => {
  it("lists published scores best first and leaves out our estimates and prices", () => {
    const api = publicApi(snapshot());
    expect(api.benchmarks.map((b) => b.id)).toEqual(["one", "two"]);
    expect(api.benchmark("one")).toMatchObject({
      license: "MIT",
      replacedBy: "two",
      scores: [
        { model: "a", name: "A", effort: "high", score: 60, costUsd: 0.2 },
        { model: "b", score: 40 },
      ],
    });
    expect(api.benchmark("two")).toMatchObject({ scores: [{ model: "b" }, { model: "a" }] });
    expect(api.model("a")).toMatchObject({ scores: [{ benchmark: "one" }, { benchmark: "two" }] });
    expect(api.benchmark("price")).toBeUndefined();
  });

  it("changes a version only when that item's own content changes", () => {
    const before = publicApi(snapshot()),
      // A later scrape that read the same scores again.
      same = publicApi(
        snapshot({
          generatedAt: "2026-12-30T11:00:00Z",
          observations: snapshot().observations.map((o) => ({ ...o, observedAt: "2026-12-31" })),
        }),
      ),
      after = publicApi(snapshot({ observations: [...snapshot().observations, row("two", "a@max", 1)] }));
    expect(same.version).toBe(before.version);
    expect(after.version).not.toBe(before.version);
    const versions = (api: typeof before) => Object.fromEntries(api.benchmarks.map((b) => [b.id, b.version]));
    expect(versions(after).one).toBe(versions(before).one);
    expect(versions(after).two).not.toBe(versions(before).two);
    expect(after.benchmark("two")).toMatchObject({ version: versions(after).two });
  });

  it("sends whole copies to GitHub and explains a wrong address", () => {
    const s = snapshot(),
      day = (date: string) => answer(s, ["dataset"], new URLSearchParams({ date }));
    expect(answer(s, ["dataset"])).toEqual({ redirect: LATEST_FILE });
    expect(day("2026-12-30")).toEqual({ redirect: LATEST_FILE });
    expect(day("2026-11-01")).toEqual({ redirect: dayFile("2026-11-01") });
    expect(day("../x")).toMatchObject({ status: 400 });
    expect(answer(s, ["benchmarks", "nope"])).toMatchObject({ status: 404 });
    expect(answer(s, ["nope"])).toMatchObject({ status: 404 });
    expect(answer(s, [])).toMatchObject({ body: { version: publicApi(s).version } });
  });
});
