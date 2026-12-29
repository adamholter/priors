import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, cpSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { clientSnapshot } from "../data/client-snapshot";
import { packSnapshot, unpackSnapshot } from "../data/packed-snapshot";
import type { Snapshot } from "../data/types";
import { fitPriors, SETTINGS } from "../onboarding/optimizer";
import { benchmarkQuality } from "../onboarding/quality";
import { GOLDEN_DATE, goldenConfigs, goldenJson, withVirtualClock } from "./golden-cases";
import {
  computeIndex,
  defaultConfig,
  mixScorer,
  PAGE_VIEW,
  type IndexConfig,
  type IndexResult,
  type PoolReuse,
  type ViewOptions,
} from "./index";

/**
 * The columnar engine against what the map-based one produced before it, byte for byte (src/engine/fixtures/expected.json,
 * written by scripts/verify/engine-goldens.mts): real data for one finished day, and a small fixture with the rarer row shapes.
 */
const FIXTURES = path.resolve("src/engine/fixtures");
const expected = JSON.parse(readFileSync(path.join(FIXTURES, "expected.json"), "utf8")) as {
  real: Record<string, string>;
  index: Record<string, string>;
  fit: Record<string, string>;
  lineup: string[];
};
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const clientOf = (s: Snapshot) => unpackSnapshot(JSON.parse(JSON.stringify(packSnapshot(clientSnapshot(s)))));
const mismatches = (s: Snapshot, cases: Snapshot, prefix: string, want: Record<string, string>) =>
  goldenConfigs(cases, defaultConfig(cases), PAGE_VIEW)
    .filter(({ id, config, view }) => sha(goldenJson(computeIndex(s, config, view ?? {}))) !== want[`${prefix}/${id}`])
    .map((c) => c.id);

describe("golden outputs", () => {
  let dir: string, fixture: Snapshot;
  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), "priors-golden-"));
    mkdirSync(path.join(dir, "data/snapshots"), { recursive: true });
    for (const f of readdirSync(FIXTURES))
      if (f.endsWith(".json.gz")) cpSync(path.join(FIXTURES, f), path.join(dir, "data/snapshots", f));
    const cwd = vi.spyOn(process, "cwd").mockReturnValue(dir);
    const { loadSnapshot } = await import("../data/load");
    fixture = (await loadSnapshot())!;
    cwd.mockRestore();
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("real data: full and client snapshots", async () => {
    const { readSnapshot } = await import("../data/load");
    const real = (await readSnapshot(GOLDEN_DATE))!;
    expect(mismatches(real, real, "full", expected.real)).toEqual([]);
    expect(mismatches(clientOf(real), real, "client", expected.real)).toEqual([]);
    expect(
      goldenConfigs(real, defaultConfig(real), PAGE_VIEW).some(
        ({ config, view }) => computeIndex(real, config, view ?? {}).autoHidden.length,
      ),
    ).toBe(true);
  });

  it("fixture: full and client snapshots, and it reaches the rare paths", () => {
    expect(mismatches(fixture, fixture, "full", expected.index)).toEqual([]);
    expect(mismatches(clientOf(fixture), fixture, "client", expected.index)).toEqual([]);
    const results: IndexResult[] = goldenConfigs(fixture, defaultConfig(fixture), PAGE_VIEW).map(({ config, view }) =>
      computeIndex(fixture, config, view ?? {}),
    );
    const values = results.flatMap((r) => r.ranked.flatMap((x) => x.values));
    expect(new Set(values.map((v) => v.estimateKind))).toEqual(
      new Set([undefined, "effort", "peer", "calibrated-fallback", "performance"]),
    );
    expect(values.some((v) => v.effortFactor !== undefined && v.evidence?.length)).toBe(true);
    expect(values.some((v) => v.donors && v.donors.length > 5)).toBe(true); // both peer methods
    const evidence = new Set(values.flatMap((v) => v.evidence ?? []));
    for (const e of [
      "paired",
      "efforts",
      "calibration",
      "Release-specific paired calibration",
      "4 paired configurations",
      "Real Index Top-effort assumption; native effort not published",
    ])
      expect(evidence).toContain(e);
    expect(
      results.some((r) => r.excluded.some((x) => x.reason === "required")) &&
        results.some((r) => r.excluded.some((x) => x.reason === "coverage")),
    ).toBe(true);
    expect(results.some((r) => r.estimated.length) && results.some((r) => r.ranked.some((x) => x.costPlan))).toBe(true);
  });

  it("a pool kept between edits ranks exactly as a fresh one", () => {
    let seed = 7;
    const r = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32,
      pick = <T>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
    const ids = fixture.benchmarks.map((b) => b.id),
      llm = fixture.models.filter((m) => m.kind === "llm").map((m) => m.id),
      other: Snapshot = { ...fixture, observations: fixture.observations.filter((_, i) => i % 4 > 0) };
    const settings: (() => Partial<IndexConfig>)[] = [
      () => ({ strictness: pick([0, 30, 75, 100]) }),
      () => ({ releasedAfter: pick([undefined, "", "2026-06-01"]) }),
      () => ({ labs: pick([undefined, ["openai", "anthropic"]]) }),
      () => ({ excludeModels: pick([undefined, llm.slice(0, 9)]) }),
      () => ({ onlyModels: pick([undefined, llm.slice(4)]) }),
      () => ({ required: pick([[], [pick(ids)]]) }),
      () => ({ estimateMissing: r() < 0.7 }),
      () => ({ effortMatching: pick(["strict", undefined]) }),
      () => ({ variants: pick(["all", "best"]) }),
      () => ({ scoring: pick([undefined, undefined, "eci"]) }),
      () => ({ costBasis: pick(["api", "subscription"]), subscriptionPlans: { openai: "ChatGPT Pro 20x" } }),
    ];
    // The caller's own list, changed where it stands: a config edited this way is the same object with other contents.
    const inPlace = (config: IndexConfig) => {
      const list = config[pick(["excludeModels", "onlyModels", "labs", "required"] as const)];
      if (list?.length) list.splice(0, Math.ceil(r() * 3));
      else (config.excludeModels ??= []).push(...llm.slice(3, 9));
    };
    // Everything a result says about its scores, overwritten.
    const wreck = (x: IndexResult) => {
      for (const row of x.ranked) {
        for (const v of row.values) {
          v.value = v.raw = -7;
          v.evidence?.push("wrecked");
          if (v.estimateRange) v.estimateRange[0] = -7;
          v.donors?.forEach((d) => (d.weight = d.value = -7));
          v.donors?.pop();
        }
        row.values.reverse();
      }
      x.candidateModelIds.pop();
      x.benchmarks.pop();
      x.excluded.pop();
    };
    const reuse: PoolReuse = {},
      wrong: string[] = [],
      kept: [IndexResult, IndexResult][] = [];
    let reused = 0,
      joined = 0,
      wrecked = false,
      afterWreck = 0,
      edited = 0;
    for (let mix = 0; mix < 30; mix++) {
      let snap = fixture,
        view: ViewOptions = PAGE_VIEW,
        config: IndexConfig = {
          ...defaultConfig(fixture),
          strictness: pick([0, 30, 50, 75]),
          releasedAfter: "",
          weights: Object.fromEntries(
            Array.from({ length: 1 + Math.floor(r() * 14) }, () => [pick(ids), 1 + r() * 99]),
          ),
        };
      for (let edit = 0; edit < 15; edit++) {
        const x = r(),
          id = pick(Object.keys(config.weights)),
          before = reuse.last?.pool,
          shown = new Set(kept.at(-1)?.[0].ranked.map((row) => row.variant.id));
        if (x < 0.6) config = { ...config, weights: { ...config.weights, [id]: pick([0.01, 5, 50, 900]) } };
        else if (x < 0.7)
          config = { ...config, weights: { ...config.weights, [pick([id, pick(ids)])]: pick([0, 40]) } };
        else if (x < 0.73)
          config = { ...config, weights: Object.fromEntries(Object.entries(config.weights).reverse()) };
        else if (x < 0.76) snap = snap === fixture ? other : fixture;
        else if (x < 0.8) view = pick([PAGE_VIEW, { peerMethod: "mix" }]);
        else if (x < 0.86) {
          inPlace(config);
          edited++;
        } else config = { ...config, ...pick(settings)() };
        const fresh = computeIndex(snap, config, view),
          again = computeIndex(snap, config, view, reuse);
        if (!isDeepStrictEqual(again, fresh)) wrong.push(`${mix}/${edit}`);
        if (reuse.last?.pool === before) {
          reused++;
          if (wrecked) afterWreck++;
          if (fresh.ranked.some((row) => !shown.has(row.variant.id))) joined++;
        }
        if ((wrecked = r() < 0.3)) wreck(again);
        else kept.push([fresh, again]);
      }
    }
    expect(wrong).toEqual([]);
    expect(kept.filter(([fresh, again]) => !isDeepStrictEqual(again, fresh))).toEqual([]); // a result stays as it was through later edits
    expect(reused).toBeGreaterThan(200);
    expect(joined).toBeGreaterThan(20);
    expect(afterWreck).toBeGreaterThan(50);
    expect(edited).toBeGreaterThan(20); // and moving weights brought in rows not yet estimated
    const config = defaultConfig(fixture),
      pool = (computeIndex(fixture, config, {}, reuse), reuse.last!.pool);
    computeIndex(fixture, { ...config, weights: { ...config.weights } }, {}, reuse);
    expect(reuse.last!.pool).toBe(pool);
    for (const change of [{ notYetInvented: 1 }, { notYetInvented: NaN }, { notYetInvented: null }]) {
      const was = reuse.last!.pool;
      computeIndex(fixture, { ...config, ...change }, {}, reuse);
      expect(reuse.last!.pool).not.toBe(was);
    }
    // A snapshot with no date takes its default cutoff from the clock.
    const undated = { ...fixture, date: undefined } as unknown as Snapshot;
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-01") });
    try {
      computeIndex(undated, config, {}, reuse);
      const was = reuse.last!.pool;
      vi.setSystemTime(Date.parse("2027-02-01"));
      computeIndex(undated, config, {}, reuse);
      expect(reuse.last!.pool).not.toBe(was);
    } finally {
      vi.useRealTimers();
    }
  });

  it("the search's scorer ranks every mix exactly as the full engine", () => {
    let seed = 3;
    const r = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32,
      ids = fixture.benchmarks.map((b) => b.id),
      keep = new Set(expected.lineup),
      score = mixScorer(fixture, ids, keep),
      wrong: string[] = [];
    // Every setting the search uses, and some it does not: one scorer serves them all.
    const settings: Partial<IndexConfig>[] = [
      ...SETTINGS,
      { strictness: 0, releasedAfter: "" },
      { strictness: 80, estimateMissing: true, variants: "all" },
      { excludeModels: expected.lineup.slice(0, 2), labs: ["openai", "anthropic", "google"] },
      { scoring: "irt" },
      { scoring: "eci" },
      { effortMatching: "strict", required: ids.slice(0, 2) },
    ];
    let peers = 0,
      moved = 0;
    for (let mix = 0; mix < 240; mix++) {
      const weights = Object.fromEntries(
          Array.from({ length: r() < 0.05 ? ids.length : 1 + Math.floor(r() * 12) }, () => [
            ids[Math.floor(r() * ids.length)],
            1 + r() * 99,
          ]),
        ),
        set = settings[mix % settings.length];
      for (let edit = 0; edit < 3; edit++) {
        if (edit) for (const id in weights) weights[id] *= 0.2 + r() * 3;
        const config = { ...defaultConfig(fixture), ...set, weights: { ...weights } },
          full = computeIndex(fixture, config).ranked,
          fast = score(config)!;
        const text = (rows: IndexResult["ranked"]) =>
          JSON.stringify(
            rows.map((x) => [
              x.variant.id,
              x.score,
              x.coverage,
              x.measuredShare,
              x.rank,
              keep.has(x.model.id) &&
                x.values.map((v) => [v.benchmarkId, v.value, v.estimated, v.estimateKind === "peer"]),
            ]),
          );
        if (text(fast) !== text(full)) wrong.push(`${mix}/${edit}`);
        if (edit && full.length) moved++;
        peers += full.flatMap((x) => x.values).filter((v) => v.estimateKind === "peer").length;
      }
    }
    expect(wrong).toEqual([]);
    expect(peers).toBeGreaterThan(500);
    expect(moved).toBeGreaterThan(200);
    expect(
      mixScorer(fixture, ids.slice(1), keep)({ ...defaultConfig(fixture), weights: { [ids[0]]: 1, [ids[1]]: 1 } }),
    ).toBeUndefined(); // a benchmark it was not given
  });

  it("optimizer: the same fit, step by step, under a virtual clock", async () => {
    const quality = Object.fromEntries(benchmarkQuality(fixture).map((q) => [q.id, q.score]));
    // With the page's fast scorer as well: it may not change a single step.
    for (const extra of [{}, { scorer: mixScorer, alone: true }])
      for (const [id, lineup] of [
        ["default", expected.lineup],
        ["reversed", [...expected.lineup].reverse()],
      ] as const) {
        const updates: string[] = [];
        const done = await withVirtualClock(() =>
          fitPriors(
            fixture,
            [...lineup],
            (u) => updates.push(JSON.stringify(u)),
            quality,
            0,
            { baseline: [...lineup] },
            { focus: "general", budgetMs: { soft: 400, hard: 800 }, ...extra },
          ),
        );
        expect(sha(`${JSON.stringify(done)}\n${updates.join("\n")}`), id).toBe(expected.fit[id]);
      }
  });

  it("a list replaced or grown after the first ranking is ranked as it now stands", () => {
    const s: Snapshot = structuredClone(fixture),
      config = defaultConfig(s),
      benchmarkId = Object.keys(config.weights)[0];
    const row = computeIndex(s, config).ranked[0];
    s.observations.push({ benchmarkId, variantId: "fresh@high", value: 100, observedAt: "", sourceUrl: "" });
    s.variants.push({ id: "fresh@high", modelId: "fresh", effort: "high" });
    s.models.push({ ...row.model, id: "fresh", name: "Fresh" });
    expect(computeIndex(s, { ...config, strictness: 0 }).ranked.some((r) => r.model.id === "fresh")).toBe(true);
    s.observations = s.observations.filter((o) => o.variantId !== "fresh@high");
    expect(computeIndex(s, { ...config, strictness: 0 }).ranked.some((r) => r.model.id === "fresh")).toBe(false);
  });
});
