import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { activeStudentOffers, STUDENT_OFFERS } from "./student-offers";
import { computeIndex, defaultConfig, PAGE_VIEW } from "@/engine/index";
import { subscriptionPlanOptions, subscriptionPrices } from "./subscription";
import type { Snapshot } from "./types";

// A finished day, not `latest`: offers end, and Google's runs out on 2026-12-31.
const snapshot = JSON.parse(gunzipSync(readFileSync("data/snapshots/2026-12-25.json.gz")).toString()) as Snapshot;

describe("student offers", () => {
  it("hides an offer after its deadline and keeps open-ended ones", () => {
    expect(activeStudentOffers("2026-12-31").map((o) => o.plan)).toEqual(STUDENT_OFFERS.map((o) => o.plan));
    expect(activeStudentOffers("2027-01-01").map((o) => o.plan)).toEqual(["Mistral Vibe Pro"]);
  });

  it("lists each open offer as a plan option beside the plan it discounts, at the student fee", () => {
    const options = subscriptionPlanOptions(snapshot),
      lab = (id: string) => options.find((l) => l.labId === id);
    const pro = lab("google")!.plans.find((p) => p.plan === "Google AI Pro (Student)");
    expect(pro).toMatchObject({ feeUsd: 0 });
    // Only the models the free year covers (a trial in Antigravity): fewer than the regular plan's.
    expect(pro!.models).toBeLessThan(lab("google")!.plans.find((p) => p.plan === "Google AI Pro")!.models);
    const vibe = lab("mistral")?.plans.find((p) => p.plan === "Mistral Vibe Pro (Student)");
    if (vibe) expect(vibe.feeUsd).toBe(5.99);
    // Never anyone's median: no model defaults to a student option.
    for (const l of options)
      expect(
        l.median.some((m) => / \(Student\)$/.test(m.plan)),
        l.labId,
      ).toBe(false);
  });

  it("prices a picked student option at the student fee for the models it covers, and leaves the rest at the regular plan", () => {
    const regular = subscriptionPrices(snapshot, { google: "Google AI Pro" }),
      student = subscriptionPrices(snapshot, { google: "Google AI Pro (Student)" });
    const onPro = (re: RegExp) =>
      [...regular.keys()].find((id) => re.test(id) && /^Google AI Pro/.test(regular.get(id)!.plan));
    const helium = onPro(/^gemini-4-helium$/),
      hydrogen = onPro(/^gemini-4-hydrogen$/),
      neon = onPro(/^gemini-4-neon$/),
      carbon = onPro(/^gemini-4-carbon$/);
    expect(helium, "Helium is priced on Google AI Pro").toBeTruthy();
    expect(student.get(helium!)).toMatchObject({ ratio: 0, feeUsd: 0, plan: "Google AI Pro (Student)" });
    // The free year is a trial in Antigravity: Neon and Carbon are not in it, so they keep the paid price.
    for (const id of [neon, carbon]) if (id) expect(student.get(id), id).toEqual(regular.get(id));
    for (const [id, p] of regular) if (id !== helium && id !== hydrogen) expect(student.get(id), id).toEqual(p);
    // The offer covers Mistral's own models: another lab's model a Mistral plan also sells keeps its price.
    const labOf = new Map(snapshot.models.map((m) => [m.id, m.labId])),
      prices = [...subscriptionPrices(snapshot)];
    const mistral = prices.find(([id, p]) => p.plan === "Mistral Vibe Pro" && labOf.get(id) === "mistral");
    const other = prices.find(([id, p]) => p.plan === "Mistral Vibe Pro" && labOf.get(id) !== "mistral");
    if (other)
      expect(subscriptionPrices(snapshot, { mistral: "Mistral Vibe Pro (Student)" }).get(other[0])).toEqual(other[1]);
    if (mistral) {
      const picked = subscriptionPrices(snapshot, { mistral: "Mistral Vibe Pro (Student)" }).get(mistral[0])!;
      expect(picked.ratio).toBeCloseTo((mistral[1].ratio * 5.99) / 14.99, 12);
      expect(picked).toMatchObject({ plan: "Mistral Vibe Pro (Student)", feeUsd: 5.99 });
    }
  });

  it("is never the default: unpicked prices and rankings stay at the regular fee, and a pick moves cost only", () => {
    expect([...subscriptionPrices(snapshot).values()].some((p) => / \(Student\)/.test(p.plan))).toBe(false);
    const config = { ...defaultConfig(snapshot), costBasis: "subscription" as const, variants: "all" as const };
    const before = computeIndex(snapshot, config, PAGE_VIEW),
      after = computeIndex(
        snapshot,
        { ...config, subscriptionPlans: { google: "Google AI Pro (Student)" } },
        PAGE_VIEW,
      );
    const ranks = (r: typeof before) => r.ranked.map((x) => `${x.variant.id}:${x.rank}:${x.score}`);
    expect(ranks(after)).toEqual(ranks(before));
    const cost = (r: typeof before, re: RegExp) => r.ranked.find((x) => re.test(x.model.id) && x.costUsd != null);
    expect(cost(before, /^gemini-4-helium$/)!.costUsd).toBeGreaterThan(0);
    expect(cost(after, /^gemini-4-helium$/)!.costUsd).toBe(0);
    // Models the free year leaves out are priced on the regular plan it discounts (which need not be the lab's default).
    const regular = computeIndex(snapshot, { ...config, subscriptionPlans: { google: "Google AI Pro" } }, PAGE_VIEW);
    // Any Google model priced on the plan but not in the free year (Neon, Carbon: whichever has a cost in this snapshot).
    const left = regular.ranked.find(
      (x) => x.model.labId === "google" && !/^gemini-4-(helium|hydrogen)$/.test(x.model.id) && x.costUsd != null,
    )!;
    expect(left).toBeDefined();
    expect(after.ranked.find((x) => x.variant.id === left.variant.id)!.costUsd).toBe(left.costUsd);
    expect(
      after.ranked
        .filter((x) => x.costUsd !== before.ranked.find((y) => y.variant.id === x.variant.id)!.costUsd)
        .every((x) => x.model.labId === "google"),
    ).toBe(true);
  });
});
