import { describe, expect, it } from "vitest";
import type { Benchmark } from "../types";
import { CATEGORY_IDS, categoriesOf, categoryName, normalizeCategory } from "../categories";
import { CATALOG, applyCatalog, withCatalog } from "./index";

const bench = (over: Partial<Benchmark>): Benchmark => ({
  id: "x",
  name: "X",
  sourceId: "s",
  url: "https://x.test",
  description: "Source words.",
  unit: "percent",
  higherIsBetter: true,
  category: "other",
  ...over,
});

describe("benchmark catalog", () => {
  it("every entry has known categories and a plain description", () => {
    for (const [id, e] of Object.entries(CATALOG)) {
      expect(e.c.length, id).toBeGreaterThan(0);
      for (const c of e.c) expect(CATEGORY_IDS, `${id}: ${c}`).toContain(c);
      if (!e.d) continue;
      expect(e.d, id).not.toMatch(/[—–]/);
      expect(e.d.length, id).toBeGreaterThan(40);
      expect(e.d.length, id).toBeLessThan(420);
      expect(e.d, id).toMatch(/[.?]$/);
    }
  });
  it("puts a benchmark in several categories, the first being its main one", () => {
    const b = withCatalog(bench({ id: "aa-critpt-v2-hard", category: "reasoning" }));
    expect(b.category).toBe("science");
    expect(b.categories).toEqual(["science", "reasoning"]);
    expect(b.description).toMatch(/^The 40 hardest CritPt v2 problems: research-level physics/);
  });
  it("writes a family's descriptions from its pattern", () => {
    for (const id of ["arena-agent", "arena-agent-steerability"]) {
      expect(categoriesOf(withCatalog(bench({ id })))).toEqual(["agentic", "preference", "behavior"]);
    }
    expect(withCatalog(bench({ id: "arena-text-chinese", name: "Arena Text · Chinese" }))).toMatchObject({
      category: "preference",
      categories: ["preference", "multilingual"],
    });
    expect(
      withCatalog(bench({ id: "bh-matharena-arxivmath-2027-01", name: "ArXivMath 01/2027 (MathArena)" })).description,
    ).toContain("arXiv papers of January 2027");
    expect(withCatalog(bench({ id: "aa-omniscience-v1-1-law" })).categories).toEqual(["knowledge", "professional"]);
  });
  it("keeps a source's own words where it has none, and names what is missing", () => {
    const { benchmarks, missing } = applyCatalog([
      bench({ id: "brand-new", category: "economics" as never, categories: ["agentic"] }),
      bench({ id: "arc-agi-1" }),
    ]);
    expect(missing).toEqual(["brand-new"]);
    expect(benchmarks[0]).toMatchObject({
      description: "Source words.",
      category: "professional",
      categories: ["professional", "agentic"],
    });
  });
  it("files a new version in its board's categories until it has an entry", () => {
    const version = (board: string, v: string) =>
      withCatalog(
        bench({
          id: `${board}-v${v}`,
          category: "creative",
          version: v,
          versionPolicy: { kind: "fresh", supersedes: board },
        }),
      );
    for (const board of ["gamefeel", "gamefeel-re", "siliconval-ai-ml"]) {
      expect(version(board, "99.0"), board).toMatchObject({
        category: CATALOG[board].c[0],
        categories: CATALOG[board].c,
        description: "Source words.",
      });
    }
    expect(version("brand-new", "2.0").categories).toEqual(["creative"]);
    expect(
      applyCatalog([
        bench({ id: "gamefeel-v99.0", version: "99.0", versionPolicy: { kind: "fresh", supersedes: "gamefeel" } }),
      ]).missing,
    ).toEqual(["gamefeel-v99.0"]);
  });
  it("files another site's copy of a benchmark like the site's own", () => {
    for (const [copy, own] of [
      ["bg-gdpx", "gdpx"],
      ["gdpx-partial", "gdpx"],
      ["bg-hle-diamond", "aa-hle-diamond"],
      ["bg-honeybench", "honeybench-v0.2.2"],
      ["bg-rwe-bench", "rwe-bench"],
      ["bg-solidworks-bench", "solidworks-bench"],
    ]) {
      expect(CATALOG[copy]?.c, copy).toEqual(CATALOG[own].c);
    }
  });
  it("is stable when applied twice, as a snapshot is at build and again on load", () => {
    const source = bench({
      id: "aa-personality-warmth",
      description: "AA-PersonalityBench Warmth index: friendly, humorous. Percentile rank (1 to 100).",
    });
    const once = withCatalog(source);
    expect(once.description).toContain("friendly, humorous");
    expect(withCatalog(once)).toEqual(once);
  });
});

describe("categories", () => {
  it("reads snapshots saved under the old names", () => {
    expect(normalizeCategory("economics")).toBe("professional");
    expect(normalizeCategory("instruction")).toBe("behavior");
    expect(normalizeCategory("nonsense")).toBe("other");
    expect(categoryName("agentic")).toBe("Agents & computer use");
    expect(categoriesOf({ category: "economics" as never })).toEqual(["professional"]);
    expect(categoriesOf({ category: "science", categories: ["science", "agentic"] })).toEqual(["science", "agentic"]);
  });
});
