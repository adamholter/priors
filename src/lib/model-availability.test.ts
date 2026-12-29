import { describe, expect, it } from "vitest";
import { computeIndex, defaultConfig, PAGE_VIEW, selectVariants } from "@/engine";
import { aaComponentWeights } from "@/data/aa-index";
import { categoriesOf } from "@/data/categories";
import { clientSnapshot } from "@/data/client-snapshot";
import { loadSnapshot } from "@/data/load";
import { labLogo } from "@/data/lab-logos";
import { featuredMixes } from "./featured-mixes";
import { existsSync } from "node:fs";
import { modelAvailability, planSubsidies, plansOf, subsidySellers } from "./model-availability";
import { compareView, modelView, NOT_A_DOMAIN } from "./model-view";
import type { PlanPriceModel } from "./plan-prices";
import { rankStability } from "./rank-stability";
import { groupsOf, winsOf } from "./versus";

const model = (over: Partial<PlanPriceModel>): PlanPriceModel => ({
  id: "m",
  name: "M",
  lab: "l",
  aa: [],
  plan: "Pro",
  ratio: 0.1,
  confidence: "medium",
  ...over,
});

describe("plans of a model", () => {
  it("lists one row per plan, cheapest first, without peak-hour and student repeats", () => {
    const rows = plansOf(
      model({
        plan: "Max (off-peak)",
        plans: {
          "Max (off-peak)": { ratio: 0.1, feeUsd: 100 },
          "Max (peak)": { ratio: 0.2, feeUsd: 100 },
          "Max (mixed)": { ratio: 0.15, feeUsd: 100 },
          "Lite (Student)": { ratio: 0.01, feeUsd: 5 },
          Lite: { ratio: 0.05, feeUsd: 10 },
        },
      }),
    );
    expect(rows.map((p) => p.plan)).toEqual(["Lite", "Max (off-peak)"]);
  });
  it("marks a share taken from another model, and names the plan without that note", () => {
    expect(plansOf(model({ plan: "Pro (assumed same as X)", confidence: "assumed", feeUsd: 20 }))).toEqual([
      { plan: "Pro", feeUsd: 20, ratio: 0.1, assumed: true },
    ]);
  });
  it("marks only the plans whose own figure is assumed: one measured on a model priced by assumption is not", () => {
    const rows = plansOf(
      model({
        plan: "Pro (assumed same as X)",
        confidence: "assumed",
        plans: {
          Pro: { ratio: 0.1, feeUsd: 20, confidence: "assumed" },
          "Devin Max": { ratio: 0.3, feeUsd: 200, confidence: "medium" },
        },
      }),
    );
    expect(rows.map((p) => [p.plan, p.assumed ?? false])).toEqual([
      ["Pro", true],
      ["Devin Max", false],
    ]);
  });
  it("puts a free tier first, then the paid plan behind it", () => {
    const rows = plansOf(
      model({
        plan: "Zen free tier",
        ratio: 0,
        feeUsd: 0,
        free: true,
        paid: { plan: "Go", ratio: 0.2, feeUsd: 10, confidence: "medium" },
      }),
    );
    expect(rows.map((p) => [p.plan, p.free ?? false])).toEqual([
      ["Zen free tier", true],
      ["Go", false],
    ]);
  });
});

// A finished day, not `latest`: this block went red in CI when a day's data moved.
describe("on a finished day's snapshot", async () => {
  const snapshot = (await loadSnapshot("2026-12-05"))!,
    config = defaultConfig(snapshot);
  const ranked = computeIndex(snapshot, { ...config, variants: "all" }).ranked,
    ids = [...new Set(ranked.map((r) => r.model.id))];

  it("subsidies are positive, sorted by median and name real models", () => {
    const plans = planSubsidies(snapshot);
    expect(plans.length).toBeGreaterThan(5);
    expect(plans.map((p) => p.median)).toEqual([...plans.map((p) => p.median)].sort((a, b) => b - a));
    const known = new Set(snapshot.models.map((m) => m.id));
    for (const p of plans)
      for (const m of p.models) {
        if (m.multiple != null) expect(m.multiple).toBeGreaterThan(0);
        expect(known.has(m.id)).toBe(true);
      }
  });

  it("leaves out of a plan's median older versions and the models another on the plan beats at API prices, and still lists them", () => {
    const shown = computeIndex(snapshot, config, PAGE_VIEW),
      older = new Set([
        ...shown.autoHidden,
        ...snapshot.models.map((m) => m.id).filter((id) => !shown.ranked.some((r) => r.model.id === id)),
      ]);
    const api = new Map(
      selectVariants(computeIndex(snapshot, { ...config, variants: "all", costBasis: "api" }).ranked, "best").flatMap(
        (r) => (r.costUsd != null ? [[r.model.id, { score: r.score, cost: r.costUsd }] as const] : []),
      ),
    );
    const beats = (a?: { score: number; cost: number }, b?: { score: number; cost: number }) =>
      !!a && !!b && a.score >= b.score && a.cost <= b.cost && (a.score > b.score || a.cost < b.cost);
    let left = 0;
    const released = new Map(snapshot.models.flatMap((m) => (m.releaseDate ? [[m.name, m.releaseDate] as const] : [])));
    for (const p of planSubsidies(snapshot)) {
      const byName = new Map(p.models.map((m) => [m.name, m]));
      for (const m of p.models) {
        if (m.beatenBy?.why === "replaces it") {
          left++;
          expect(older.has(m.id), `${p.plan}: ${m.name}`).toBe(true);
          // The replacement came out later: Grok 4.20 (March) never replaces Grok 4.7 (September) for having the larger number.
          const was = released.get(m.name),
            by = released.get(m.beatenBy.name);
          if (was && by) expect(by > was, `${p.plan}: ${m.beatenBy.name} replaces ${m.name}`).toBe(true);
        } else if (m.beatenBy) {
          left++;
          expect(beats(api.get(byName.get(m.beatenBy.name)?.id ?? ""), api.get(m.id)), `${p.plan}: ${m.name}`).toBe(
            true,
          );
        } else if (m.multiple != null)
          expect(
            p.models.some((o) => !older.has(o.id) && beats(api.get(o.id), api.get(m.id))),
            `${p.plan}: ${m.name}`,
          ).toBe(false);
      }
      const kept = p.models.flatMap((m) => (m.beatenBy ? [] : (m.multiple ?? []))).sort((a, b) => a - b),
        k = kept.length >> 1;
      expect(p.median).toBeCloseTo(kept.length ? (kept.length % 2 ? kept[k] : (kept[k - 1] + kept[k]) / 2) : 0);
    }
    expect(left).toBeGreaterThan(0);
  });

  it("groups every plan under its seller, with the plan most models use first and a logo for each", () => {
    const sellers = subsidySellers(snapshot),
      counted = sellers.flatMap((s) => s.plans.map((p) => p.plan)).sort();
    expect(counted).toEqual(
      planSubsidies(snapshot)
        .map((p) => p.plan)
        .sort(),
    );
    for (const s of sellers) {
      const file = labLogo(s.id)?.file;
      expect(file, s.id).toBeTruthy();
      expect(existsSync(`public/logos/${file}`)).toBe(true);
    }
    expect(sellers.find((s) => s.id === "anthropic")!.plans.every((p) => p.plan.startsWith("Claude"))).toBe(true);
    expect(sellers.map((s) => s.plans[0].median)).toEqual(sellers.map((s) => s.plans[0].median).sort((a, b) => b - a));
  });

  it("shows a model a plan lists before anyone has measured it, and leads Google with the plan selling its best model", () => {
    const row = (modelId: string, plans: string[]) => ({
      benchmarkId: "plan-listed-models",
      variantId: `${modelId}@max`,
      value: plans.length,
      observedAt: "",
      sourceUrl: "https://antigravity.google/docs/models",
      details: { plans: plans.map((plan) => ({ plan })) },
    });
    const ultra = ["Google AI Ultra 5x", "Google AI Ultra 20x"],
      listed = {
        ...snapshot,
        observations: [
          ...snapshot.observations,
          row("claude-opus-5.5", ["Google AI Pro", ...ultra]),
          row("gemini-4-carbon", ultra),
        ],
      };
    const opus = modelAvailability(listed, "claude-opus-5.5")!.plans.find((p) => p.plan === "Google AI Ultra 5x")!;
    expect(opus.ratio).toBeUndefined();
    expect(opus.feeUsd).toBeGreaterThan(0);
    // Google opens on the plan selling its best-ranked model that any Google plan sells (each model sits on its best-subsidized plan).
    const google = subsidySellers(listed).find((s) => s.id === "google")!,
      onGoogle = new Set(google.plans.flatMap((p) => p.models.map((m) => m.id)));
    const best = ranked.find((r) => r.model.labId === "google" && onGoogle.has(r.model.id))!.model.id;
    expect(
      google.plans[0].models.some((m) => m.id === best),
      best,
    ).toBe(true);
    const plan = google.plans.find((p) => p.plan === "Google AI Ultra 5x")!;
    expect(plan.models.find((m) => m.id === "gemini-4-carbon")?.multiple).toBeGreaterThan(0);
    expect(plan.models.at(-1)!.multiple).toBeUndefined();
    expect(plan.models.some((m) => m.id === "claude-opus-5.5")).toBe(true);
    expect(plan.median).toBeGreaterThan(0);
  });

  it("gives a company one row for all its plans, one it has never heard of included", () => {
    const names = ["Step Plan Pro ¥199 (off-peak)", "Step Plan Max ¥399 (off-peak)", "Acme Code Pro", "Acme Code Max"];
    const row = {
      benchmarkId: "plan-listed-models",
      variantId: "claude-opus-5.5@max",
      value: names.length,
      observedAt: "",
      sourceUrl: "",
      details: { plans: names.map((plan) => ({ plan })) },
    };
    const sellers = subsidySellers({ ...snapshot, observations: [...snapshot.observations, row] }),
      of = (word: string) =>
        sellers.filter((s) => s.plans.some((p) => p.plan.startsWith(word))).map((s) => [s.id, s.name, s.plans.length]);
    expect(of("Step")).toEqual([["stepfun", "StepFun", 2]]);
    expect(of("Acme")).toEqual([["Acme", "Acme Code", 2]]);
  });

  it("never opens a company on a plan it no longer sells", () => {
    for (const s of subsidySellers(snapshot))
      if (s.plans.some((p) => !/legacy|existing subscribers/i.test(p.plan)))
        expect(s.plans[0].plan).not.toMatch(/legacy|existing subscribers/i);
  });

  it("the Intelligence Index is Artificial Analysis' evaluations at its weights, not its one composite", () => {
    const [index] = featuredMixes(snapshot);
    expect(index.weights).toEqual(aaComponentWeights(snapshot));
    expect(Object.keys(index.weights).some((id) => id.startsWith("aa-intelligence-index"))).toBe(false);
  });

  it("drops a mix that lost too much of its weight", () => {
    const names = (benchmarks: typeof snapshot.benchmarks) => featuredMixes({ benchmarks }).map((m) => m.name);
    expect(names(snapshot.benchmarks.filter((b) => !["aa-frontiercode-2-0"].includes(b.id)))).toContain(
      "Science & reasoning",
    );
    expect(
      names(
        snapshot.benchmarks.filter(
          (b) => !["aa-terminalbench-science", "aa-critpt-v2", "aa-hle-diamond"].includes(b.id),
        ),
      ),
    ).not.toContain("Science & reasoning");
  });

  it("rank stability repeats exactly and each band holds the median", async () => {
    const one = await rankStability(snapshot, config, { runs: 12 }),
      two = await rankStability(snapshot, config, { runs: 12 });
    expect(two).toEqual(one);
    for (const m of one.models) {
      expect(m.p10).toBeLessThanOrEqual(m.median);
      expect(m.median).toBeLessThanOrEqual(m.p90);
    }
  });

  it("compares two models from the same numbers as their model pages", () => {
    const [a, b] = ids,
      view = compareView(snapshot, a, b, config, config),
      page = modelView(snapshot, a, config, config);
    expect(view.a.score).toBe(page.mine[0].score);
    expect(view.a.rank).toBe(1);
    expect(view.b?.rank).toBe(2);
    expect(view.benches.length).toBeGreaterThan(0);
    for (const x of view.benches) {
      expect(x.aRank).toBeLessThanOrEqual(x.of);
      expect(x.aPlace).toBeGreaterThanOrEqual(0);
      expect(x.bPlace).toBeLessThanOrEqual(1);
    }
    const gaps = view.benches.map((x) => Math.abs(x.aPlace - x.bPlace));
    expect(gaps).toEqual([...gaps].sort((p, q) => q - p));
  });

  it("a category's numbers, wins and list on a comparison are the same benchmarks: all that both models took there", () => {
    const [a, b] = ids,
      view = compareView(snapshot, a, b, config, config),
      groups = groupsOf(view),
      cats = new Map(snapshot.benchmarks.map((x) => [x.id, categoriesOf(x)]));
    expect(view.benches.some((x) => cats.get(x.id)!.length > 1)).toBe(true);
    // Every skill category of every benchmark both took is there: none can go missing.
    expect(groups.map((g) => g.id).sort()).toEqual(
      [...new Set(view.benches.flatMap((x) => cats.get(x.id)!))].filter((c) => !NOT_A_DOMAIN.has(c)).sort(),
    );
    for (const g of groups) {
      const both = view.benches.filter((x) => (cats.get(x.id) as string[]).includes(g.id)),
        mean = (side: "aPlace" | "bPlace") => (100 * g.benches.reduce((n, x) => n + x[side], 0)) / g.benches.length;
      expect(
        g.benches.map((x) => x.id),
        g.name,
      ).toEqual(both.map((x) => x.id));
      expect(g.wins).toEqual(winsOf(both));
      if (both.length > 1) {
        expect(g.a).toBeCloseTo(mean("aPlace"));
        expect(g.b).toBeCloseTo(mean("bPlace"));
      } else expect([g.a, g.b]).toEqual([undefined, undefined]);
    }
    expect(new Set(view.benches.map((x) => x.id)).size).toBe(view.benches.length);
  });

  it("a comparison is the same whichever of several tied models the data lists first", () => {
    const flipped = { ...snapshot, observations: [...snapshot.observations].reverse() },
      seen = (s: typeof snapshot, b: string) => {
        const v = compareView(s, ids[0], b, config, config);
        return { benches: v.benches, groups: groupsOf(v) };
      };
    let tied = 0;
    for (const b of ranked
      .map((r) => r.model.id)
      .filter((id, i, all) => id !== ids[0] && all.indexOf(id) === i)
      .slice(0, 12)) {
      const one = seen(snapshot, b);
      expect(seen(flipped, b), b).toEqual(one);
      for (const x of one.benches) {
        if (x.a === x.b) expect([x.bRank, x.bPlace]).toEqual([x.aRank, x.aPlace]);
        // A place and a rank only add up to the whole field when nobody shares the result.
        if (Math.round(x.aPlace * (x.of - 1)) + x.aRank < x.of && x.a !== x.b) tied++;
      }
    }
    expect(tied, "a tie with a third model").toBeGreaterThan(0);
  });

  it("provider lists stay out of the browser's dataset", () => {
    const withLists = {
      ...snapshot,
      observations: snapshot.observations.map((o) =>
        o.benchmarkId === "openrouter-providers"
          ? { ...o, details: { endpoints: [{ provider: "X", input: 1, output: 2 }] } }
          : o.benchmarkId === "aa-output-speed"
            ? { ...o, details: { providers: [{ provider: "X" }] } }
            : o,
      ),
    };
    for (const o of clientSnapshot(withLists).observations) {
      expect(o.details?.endpoints).toBeUndefined();
      expect(o.details?.providers).toBeUndefined();
    }
  });
});
