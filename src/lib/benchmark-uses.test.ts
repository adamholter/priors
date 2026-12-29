import { convexTest } from "convex-test";
import { expect, it } from "vitest";
import { api } from "../../convex/_generated/api";
import schema from "../../convex/schema";
import type { IndexConfig } from "../engine";
import { countUses } from "./benchmark-uses";

it("counts the pages /explore lists by their main index, each page once, weightless benchmarks never", async () => {
  const t = convexTest(schema, {
    "./_generated/server.js": () => import("../../convex/_generated/server"),
    "./profiles.ts": () => import("../../convex/profiles"),
  });
  const mix = (id: string, weights: Record<string, number>): IndexConfig => ({
    id,
    name: id,
    weights,
    required: [],
    optional: [],
    cutoff: 5,
    estimateMissing: true,
    variants: "all",
  });
  const page = (n: number, indices: IndexConfig[]) => ({
    clerkId: `c${n}`,
    handle: `page-${n}`,
    displayName: "Page",
    indices,
    sections: [],
    updatedAt: n,
  });
  await t.run(async (ctx) => {
    // Older than the 300 newest pages, so not listed.
    await ctx.db.insert("profiles", page(0, [mix("a", { old: 100 })]));
    for (let n = 1; n <= 297; n++) await ctx.db.insert("profiles", page(n, []));
    await ctx.db.insert(
      "profiles",
      page(298, [mix("a", { aa: 60, zero: 0, "import:x": 40 }), mix("b", { second: 100 })]),
    );
    await ctx.db.insert("profiles", page(299, [mix("a", { aa: 100 })]));
    await ctx.db.insert("profiles", page(300, []));
  });
  const uses = await t.query(api.profiles.benchmarkUses, {});
  expect(Object.fromEntries(uses)).toEqual({ aa: 2, "import:x": 1 });
  expect(new Map(uses)).toEqual(new Map(countUses(await t.query(api.profiles.explore, {}))));
});
