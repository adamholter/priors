import { describe, expect, it } from "vitest";
import { computeIndex } from "@/engine";
import { loadSnapshot } from "@/data/load";
import { benchmarkRelatives } from "./benchmark-metrics";
import { newestVersions } from "./version-notices";
import { subscriptionPlanOptions, subscriptionPrices } from "@/data/subscription";
import { benchmarkQuality } from "@/onboarding/quality";
import {
  benchmarkIndex,
  benchmarkPageSnapshot,
  benchmarkSnapshot,
  benchmarkView,
  directoryItems,
  hasOwnCost,
  stuckSince,
} from "./benchmark-page";
import { FINISHED_DAY } from "@/data/finished-day";

describe("benchmark pages", async () => {
  const snap = (await loadSnapshot(FINISHED_DAY))!;
  const id = "frontiercode-1.1-main";

  it("ages a carried failure against the snapshot, even when no new fetch ran", () => {
    const failingSince = "2026-12-12T21:32:22.853Z";
    const run = {
      ...snap.sources[0],
      sourceId: "corpo-bench",
      status: "failed" as const,
      fetchedAt: failingSince,
      failingSince,
    };
    const check = (generatedAt: string) => stuckSince({ sources: [run], generatedAt }, run.sourceId);
    expect(check("2026-12-13T09:32:22.852Z")).toBeUndefined();
    expect(check("2026-12-13T09:32:22.853Z")).toBe(failingSince);
    const generatedAt = "2026-12-27T05:03:45.751Z";
    expect(check(generatedAt)).toBe(failingSince);
    expect(stuckSince({ sources: [{ ...run, status: "ok" }], generatedAt }, run.sourceId)).toBeUndefined();
    expect(stuckSince({ sources: [run], generatedAt }, "another-source")).toBeUndefined();
  });

  it("repairs GameFeel's forked release histories in the first v1.5.3 snapshot", async () => {
    const s = (await loadSnapshot("2026-11-27"))!;
    const quality = new Map(benchmarkQuality(s).map((q) => [q.id, q]));
    const items = directoryItems(s, quality, { stars: {}, uses: new Map() }).filter((b) => b.sourceId === "gamefeel");
    const newest = newestVersions(s.benchmarks);
    for (const root of ["gamefeel", "gamefeel-re"]) {
      const latest = root + "-v1.5.3";
      const ids = [latest, root + "-v1.5.2", root + "-v1.5.1", ...(root === "gamefeel" ? ["gamefeel-v1.5"] : []), root];
      const family = items.filter((b) => ids.includes(b.id));
      expect(family.filter((b) => !b.superseded).map((b) => b.id)).toEqual([latest]);
      expect(family.filter((b) => b.recommended).map((b) => b.id)).toEqual([latest]);
      expect(quality.get(latest)?.factors.find((f) => f.id === "size")?.summary).toBe(
        root === "gamefeel" ? "70,000 tasks" : "18,000 tasks",
      );
      for (const id of ids) {
        const board = s.benchmarks.find((b) => b.id === id)!;
        expect(benchmarkRelatives(s, board).versions.map((v) => v.id)).toEqual(ids);
        if (id !== latest) expect(newest.get(id)).toBe(latest);
      }
    }
  });

  it("names the directory's top model from published scores, lowest first where lower is better, never an estimate", () => {
    const [a, b] = snap.models,
      variant = (m: typeof a) => `${m.id}@default`;
    const benchmark = snap.benchmarks[0],
      row = { benchmarkId: "t", value: 0 } as (typeof snap.observations)[number];
    const fake = (higherIsBetter: boolean) => ({
      ...snap,
      benchmarks: [{ ...benchmark, id: "t", proxy: undefined, higherIsBetter }],
      observations: [
        { ...row, variantId: variant(a), value: 10 },
        { ...row, variantId: variant(b), value: 20 },
        { ...row, variantId: variant(a), value: 99, details: { priorsEstimate: true } },
      ],
    });
    const nobody = { stars: {}, uses: new Map<string, number>() };
    expect(directoryItems(fake(true), new Map(), nobody)[0].leader?.name).toBe(b.name);
    expect(directoryItems(fake(false), new Map(), nobody)[0].leader?.name).toBe(a.name);
    // Stars and the parts of the quality score ride along with each row.
    const starred = directoryItems(fake(true), new Map(benchmarkQuality(fake(true)).map((q) => [q.id, q])), {
      stars: { t: 3 },
      uses: new Map([["t", 2]]),
    })[0];
    expect(starred).toMatchObject({ stars: 3, uses: 2, testSet: "unknown", baseQuality: starred.quality });
    expect(Object.keys(starred.factors).sort()).toEqual([
      "breadth",
      "efforts",
      "frontier",
      "objectivity",
      "recency",
      "saturation",
      "size",
      "testSet",
    ]);
  });

  it("ranks the same from the trimmed snapshot as from the full one", () => {
    const small = benchmarkSnapshot(snap, id);
    expect(small.observations.length).toBeLessThan(snap.observations.length / 5);
    const a = computeIndex(snap, benchmarkIndex(snap, id), benchmarkView(snap, id)),
      b = computeIndex(small, benchmarkIndex(small, id), benchmarkView(small, id));
    expect(b.ranked.length).toBeGreaterThan(10);
    expect(b.ranked.map((r) => [r.variant.id, r.score, r.costUsd])).toEqual(
      a.ranked.map((r) => [r.variant.id, r.score, r.costUsd]),
    );
  });

  it("prices every model at the same plan share as the builder, on every benchmark's page", () => {
    const choices = ([{}, { openai: "ChatGPT Plus" }] as Record<string, string>[]).map((chosen) => ({
      chosen,
      full: subscriptionPrices(snap, chosen),
    }));
    for (const b of snap.benchmarks) {
      if (b.proxy) continue;
      const small = benchmarkSnapshot(snap, b.id);
      const shown = new Set(
        computeIndex(small, benchmarkIndex(small, b.id), benchmarkView(small, b.id)).ranked.map((r) => r.model.id),
      );
      for (const { chosen, full } of choices) {
        const page = subscriptionPrices(small, chosen);
        for (const id of shown)
          expect([b.id, id, page.get(id)?.plan, page.get(id)?.ratio]).toEqual([
            b.id,
            id,
            full.get(id)?.plan,
            full.get(id)?.ratio,
          ]);
      }
    }
  }, 120_000);

  it("sends the browser less and ranks, prices and offers plans the same", () => {
    const text = (x: unknown) => JSON.stringify(x),
      bare = (r: ReturnType<typeof computeIndex>) =>
        text({
          ...r,
          ranked: r.ranked.map((x) => ({ ...x, model: { ...x.model, aliases: [] } })),
          excluded: r.excluded.map((x) => ({ ...x, model: { ...x.model, aliases: [] } })),
        });
    let before = 0,
      after = 0;
    for (const b of snap.benchmarks) {
      const small = benchmarkSnapshot(snap, b.id),
        page = benchmarkPageSnapshot(small, b.id),
        cfg = benchmarkIndex(small, b.id);
      for (const picked of [{}, { subscriptionPlans: { openai: "ChatGPT Plus" } }, { freeTiers: false as const }])
        expect([b.id, bare(computeIndex(page, { ...cfg, ...picked }, benchmarkView(page, b.id)))]).toEqual([
          b.id,
          bare(computeIndex(small, { ...cfg, ...picked }, benchmarkView(small, b.id))),
        ]);
      if (hasOwnCost(small, b.id)) expect(subscriptionPlanOptions(page)).toEqual(subscriptionPlanOptions(small));
      else {
        before += text(small).length;
        after += text(page).length;
      }
    }
    expect(after).toBeLessThan(before / 3);
  }, 120_000);

  it("takes cost from the benchmark and adjusts it by subscription plan", () => {
    const cfg = benchmarkIndex(snap, id);
    expect(hasOwnCost(snap, id)).toBe(true);
    const view = benchmarkView(snap, id);
    expect(view.costBenchmark).toBe(id);
    const api = computeIndex(snap, { ...cfg, costBasis: "api" }, view).ranked,
      sub = computeIndex(snap, cfg, view).ranked;
    const raw = new Map(snap.observations.filter((o) => o.benchmarkId === id).map((o) => [o.variantId, o.costUsd]));
    const priced = api.filter((r) => r.costUsd != null);
    expect(priced.length).toBeGreaterThan(5);
    for (const r of priced) expect(r.costUsd).toBeCloseTo(raw.get(r.variant.id)!, 6);
    const adjusted = sub.filter((r) => r.costPlan);
    expect(adjusted.length).toBeGreaterThan(0);
    for (const r of adjusted) expect(r.costUsd).toBeCloseTo(raw.get(r.variant.id)! * r.costPlan!.ratio, 6);
  });

  it("shows only what the benchmark published: no older-version fallback, no estimates", () => {
    const fb = snap.benchmarks.find((b) => b.versionPolicy?.kind === "fallback");
    expect(fb).toBeDefined();
    const small = benchmarkSnapshot(snap, fb!.id);
    const r = computeIndex(small, benchmarkIndex(small, fb!.id), benchmarkView(small, fb!.id));
    const own = new Set(
      snap.observations.filter((o) => o.benchmarkId === fb!.id && !o.details?.priorsEstimate).map((o) => o.variantId),
    );
    expect(r.ranked.length).toBeGreaterThan(0);
    for (const x of r.ranked) {
      expect(own.has(x.variant.id)).toBe(true);
      expect(x.values.every((v) => !v.estimated)).toBe(true);
    }
    expect(small.observations.every((o) => o.benchmarkId !== fb!.id || !o.details?.priorsEstimate)).toBe(true);
  });

  it("shows the author's own estimates on the benchmark's page only, marked and never as runs", () => {
    const ran = snap.observations.find((o) => o.benchmarkId === id)!,
      base = ran.variantId.split("@")[0];
    const free = snap.variants.find(
      (v) => v.modelId === base && !snap.observations.some((o) => o.benchmarkId === id && o.variantId === v.id),
    ) ?? { ...snap.variants.find((v) => v.id === ran.variantId)!, id: `${base}@minimal`, effort: "minimal" as const };
    const estimate = {
      benchmarkId: id,
      variantId: free.id,
      value: 1,
      estimateKind: "author" as const,
      sourceUrl: "",
      evidence: ["score estimated by the author from its runs at high, ±2"],
    };
    const withAuthor = {
      ...snap,
      variants: [...snap.variants.filter((v) => v.id !== free.id), free],
      estimates: [...(snap.estimates ?? []), estimate],
    };
    const own = benchmarkSnapshot(withAuthor, id).observations.filter(
      (o) => o.benchmarkId === id && o.variantId === free.id,
    );
    expect(own).toMatchObject([{ value: 1, note: estimate.evidence[0] }]);
    const other = snap.benchmarks.find((b) => b.id !== id && snap.observations.some((o) => o.benchmarkId === b.id))!.id;
    expect(
      benchmarkSnapshot(withAuthor, other).observations.some((o) => o.benchmarkId === id && o.variantId === free.id),
    ).toBe(false);
    const quality = (s: typeof snap) => benchmarkQuality(s).find((q) => q.id === id);
    expect(quality(withAuthor)).toEqual(quality(snap));
  });

  it("keeps the benchmark's series and full details, which the shared client snapshot drops", () => {
    const withSeries = {
      ...snap,
      series: [
        {
          benchmarkId: id,
          variantId: snap.observations.find((o) => o.benchmarkId === id)!.variantId,
          x: [1, 2],
          y: [3, 4],
          xLabel: "Day",
          yLabel: "Balance",
          sourceUrl: "",
        },
      ],
    };
    expect(benchmarkSnapshot(withSeries, id).series).toHaveLength(1);
    const detailed = snap.observations.find((o) => o.benchmarkId === "vals-mmlu-pro" && o.details);
    if (detailed)
      expect(
        benchmarkSnapshot(snap, "vals-mmlu-pro").observations.find(
          (o) => o.variantId === detailed.variantId && o.benchmarkId === "vals-mmlu-pro",
        )?.details,
      ).toEqual(detailed.details);
  });
});
