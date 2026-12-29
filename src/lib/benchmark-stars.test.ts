import { convexTest } from "convex-test";
import { expect, it } from "vitest";
import { api } from "../../convex/_generated/api";
import schema from "../../convex/schema";

const modules = {
  "./_generated/server.js": () => import("../../convex/_generated/server"),
  "./benchmarkStars.ts": () => import("../../convex/benchmarkStars"),
};
const state = (t: ReturnType<typeof convexTest>) =>
  t.run(async (ctx) => ({
    stars: (await ctx.db.query("benchmarkStars").collect()).map((r) => `${r.userId} ${r.benchmarkId}`).sort(),
    counts: (await ctx.db.query("benchmarkStarCounts").collect()).map((r) => `${r.benchmarkId} ${r.count}`).sort(),
  }));

it("starring many at once leaves the same stars and counts as starring them one by one", async () => {
  const one = convexTest(schema, modules),
    many = convexTest(schema, modules),
    ids = ["a", "b", "c", "d"];
  for (const t of [one, many])
    for (const [subject, id] of [
      ["ann", "a"],
      ["bob", "a"],
      ["bob", "c"],
    ])
      await t.withIdentity({ subject }).mutation(api.benchmarkStars.toggle, { benchmarkId: id });
  // Ann already holds "a": it is left alone, not flipped.
  for (const id of ["b", "c", "d"])
    await one.withIdentity({ subject: "ann" }).mutation(api.benchmarkStars.toggle, { benchmarkId: id });
  expect(
    await many
      .withIdentity({ subject: "ann" })
      .mutation(api.benchmarkStars.setMany, { benchmarkIds: [...ids, "b", "not an id!"], on: true }),
  ).toEqual({ changed: 3 });
  expect(await state(many)).toEqual(await state(one));
  expect((await state(many)).counts).toEqual(["a 2", "b 1", "c 2", "d 1"]);
  for (const id of ids)
    await one.withIdentity({ subject: "ann" }).mutation(api.benchmarkStars.toggle, { benchmarkId: id });
  await many.withIdentity({ subject: "ann" }).mutation(api.benchmarkStars.setMany, { benchmarkIds: ids, on: false });
  expect(await state(many)).toEqual(await state(one));
  expect((await state(many)).stars).toEqual(["bob a", "bob c"]);
  await expect(many.mutation(api.benchmarkStars.setMany, { benchmarkIds: ids, on: true })).rejects.toThrow("Sign in");
});

it("starring many at once stops at the account's limit, where starring one by one does", async () => {
  const one = convexTest(schema, modules),
    many = convexTest(schema, modules),
    ids = Array.from({ length: 520 }, (_, i) => `b${i}`);
  await many.withIdentity({ subject: "ann" }).mutation(api.benchmarkStars.setMany, { benchmarkIds: ids, on: true });
  await one
    .withIdentity({ subject: "ann" })
    .mutation(api.benchmarkStars.setMany, { benchmarkIds: ids.slice(0, 500), on: true });
  for (const benchmarkId of ids.slice(500))
    await one
      .withIdentity({ subject: "ann" })
      .mutation(api.benchmarkStars.toggle, { benchmarkId })
      .catch(() => {});
  expect(await state(many)).toEqual(await state(one));
});
