import { describe, expect, it } from "vitest";
import { computeIndex, defaultConfig } from "@/engine";
import { coreSnapshot } from "@/data/client-snapshot";
import { loadSnapshot } from "@/data/load";
import { packSnapshot, unpackSnapshot } from "@/data/packed-snapshot";
import {
  benchRows,
  chosenView,
  compareView,
  defaultPreset,
  modelPlace,
  modelView,
  presetConfig,
  rankingField,
} from "./model-view";
import { rankingOptions } from "./model-ranking-param";
import { FINISHED_DAY } from "@/data/finished-day";

describe("model view", async () => {
  const full = (await loadSnapshot(FINISHED_DAY))!;
  const config = defaultConfig(full);
  const id = computeIndex(full, { ...config, variants: "all" }).ranked[0].model.id;

  it("matches what the index and the benchmark rows say", () => {
    const view = modelView(full, id, config, config);
    const ranked = computeIndex(full, { ...config, variants: "all" }).ranked;
    expect(view.mine.map((r) => [r.id, r.score, r.rank])).toEqual(
      ranked.flatMap((r, i) => (r.model.id === id ? [[r.variant.id, r.score, i + 1]] : [])),
    );
    expect(view.total).toBe(ranked.length);
    expect(view.place).toBe(0);
    for (const b of view.field.benchmarks) {
      const rows = benchRows(view.field, b);
      expect(rows.some((r) => r.modelId === id)).toBe(true);
      expect(rows.map((r) => r.rank)).toEqual(rows.map((_, i) => i + 1));
      const sorted = [...rows.map((r) => r.value)].sort((p, q) => (b.higherIsBetter === false ? p - q : q - p));
      expect(rows.map((r) => r.value)).toEqual(sorted);
    }
  });

  it("shares one results table between rankings and lets old rankings go", () => {
    // Most models have a ranking of their own: a table each kept 1.1 GB once every model page had been opened.
    const mix = (i: number) => ({ ...config, name: `Mix ${i}` }),
      first = rankingField(full, mix(0), config);
    expect(rankingField(full, mix(0), config)).toBe(first);
    for (let i = 1; i <= 40; i++) expect(rankingField(full, mix(i), config).perBench).toBe(first.perBench);
    expect(rankingField(full, mix(40), config)).toBe(rankingField(full, mix(40), config));
    expect(rankingField(full, mix(0), config)).not.toBe(first);
  });

  it("prices a model its ranking's cost source has no cost for on Artificial Analysis' cost per task", () => {
    const has = (rows: { model: { id: string }; costUsd?: number }[], m: string) =>
      rows.some((r) => r.model.id === m && r.costUsd != null && r.costUsd >= 0);
    const own = computeIndex(full, { ...config, variants: "all" }),
      aa = computeIndex(full, { ...config, variants: "all", costSource: "aa" }).ranked;
    if (own.costSource === "aa") return;
    const ids = [...new Set(own.ranked.map((r) => r.model.id))],
      bare = ids.find((m) => !has(own.ranked, m) && has(aa, m)),
      priced = ids.find((m) => has(own.ranked, m))!;
    expect(bare).toBeDefined();
    const view = modelView(full, bare!, config, config);
    expect(view.cost.fallback).toBe("aa");
    expect(view.cost.rows.some((r) => r.modelId === bare && r.costUsd != null && r.costUsd >= 0)).toBe(true);
    expect(modelView(full, priced, config, config).cost.fallback).toBeUndefined();
    // A ranking that names its cost source keeps it.
    expect(modelView(full, bare!, { ...config, costSource: own.costSource }, config).cost.fallback).toBeUndefined();
    // Compare puts both sides on Artificial Analysis then, never one of each.
    const pricedOnAa = ids.find((m) => has(own.ranked, m) && has(aa, m))!,
      pair = compareView(full, pricedOnAa, bare!, config, config);
    expect(pair.costFallback).toEqual({ from: "aa", missing: [full.models.find((m) => m.id === bare)!.name] });
    expect(pair.a.costUsd).toBeDefined();
    expect(pair.b!.costUsd).toBeDefined();
    expect(
      compareView(
        full,
        pricedOnAa,
        priced === pricedOnAa ? ids.find((m) => m !== pricedOnAa && has(own.ranked, m))! : priced,
        config,
        config,
      ).costFallback,
    ).toBeUndefined();
  });

  it("names the best and worst places among this ranking's benchmarks, best first and worst first, with no overlap", () => {
    const view = modelView(full, id, config, config);
    const mix = new Map(view.field.benchmarks.map((b) => [b.id, modelPlace(benchRows(view.field, b), id)!]));
    expect(view.ends.best).toHaveLength(4);
    expect(view.ends.worst).toHaveLength(Math.min(4, mix.size - 4));
    for (const e of [...view.ends.best, ...view.ends.worst])
      expect([e.rank, e.of, e.value]).toEqual([mix.get(e.id)!.rank, mix.get(e.id)!.of, mix.get(e.id)!.value]);
    const places = [...mix.values()].map((p) => p.place).sort((a, b) => b - a);
    expect(view.ends.best.map((e) => e.place)).toEqual(places.slice(0, 4));
    expect(view.ends.worst[0].place).toBe(places.at(-1));
    expect(view.ends.best.map((e) => e.id).filter((x) => view.ends.worst.some((w) => w.id === x))).toEqual([]);
  });

  it("places a model once, at its best result", () => {
    const rows = [
      { modelId: "a", effort: "high", value: 90 },
      { modelId: "a", effort: "max", value: 80 },
      { modelId: "b", effort: "max", value: 70 },
      { modelId: "c", effort: "default", value: 60 },
    ];
    expect(modelPlace(rows, "a")).toEqual({ value: 90, rank: 1, of: 3, place: 1 });
    // A best result from a lower effort than the ranking scores the model at says so, unless the board's scores are not one effort.
    expect(modelPlace(rows, "a", "max")).toMatchObject({ value: 90, effort: "high" });
    expect(modelPlace(rows, "a", "low")).not.toHaveProperty("effort");
    expect(modelPlace(rows, "a", "max", "averaged")).not.toHaveProperty("effort");
    expect(modelPlace(rows, "c", "max")).toEqual({ value: 60, rank: 3, of: 3, place: 0 });
    expect(modelPlace(rows, "d")).toBeUndefined();
  });

  it("the browser's trimmed dataset gives the same view the server sends", () => {
    const wire = unpackSnapshot(JSON.parse(JSON.stringify(packSnapshot(coreSnapshot(full)))));
    const options = rankingOptions(null, []);
    const key = defaultPreset(full, id);
    const server = modelView(full, id, presetConfig(full, key), config, { inlineOthers: true });
    const browser = chosenView(
      wire,
      id,
      options,
      options.find((o) => o.key === key),
      true,
      (c) => c,
    );
    expect(JSON.parse(JSON.stringify(browser.view))).toEqual(JSON.parse(JSON.stringify(server)));
    expect(browser.key).toBe(key);
  });
});

describe("a benchmark scored on each model's best setting", () => {
  it("reaches the model page, so it can't be read as one effort", async () => {
    const { loadSnapshot } = await import("@/data/load");
    const full = structuredClone((await loadSnapshot(FINISHED_DAY))!);
    const eci = full.benchmarks.find((b) => b.id === "epoch-eci")!;
    eci.effortBasis = "best-measured";
    const id = full.variants.find((v) =>
      full.observations.some((o) => o.benchmarkId === eci.id && o.variantId === v.id),
    )!.modelId;
    const config = defaultConfig(full);
    const view = modelView(full, id, config, config, { inlineOthers: true });
    expect(
      [...view.field.benchmarks, ...(view.otherField?.benchmarks ?? [])].find((b) => b.id === eci.id)?.effortBasis,
    ).toBe("best-measured");
  });
});
