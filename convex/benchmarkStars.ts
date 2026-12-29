import { v } from "convex/values";
import { mutation, query } from "./_generated/server";

/**
 * Stars on benchmarks: a signed-in person's way to say a benchmark is worth watching. Counts are public and lift a benchmark in the
 * directory's recommended order (`src/lib/benchmark-recommended.ts`); who starred what is only ever returned to that person.
 */
const ID = /^[a-z0-9][a-z0-9._:-]{0,119}$/i;
/** Enough for anyone, and a ceiling on what one account can write. */
const MAX_PER_USER = 500;

/** More than the benchmarks there are: the most ids one read may ask about. The lookups run at once and Convex allows 1,000
 *  concurrent reads per function, so raising this needs chunks. */
const MAX_IDS = 1000;

/**
 * Star counts for the benchmarks asked about, by id; ones nobody starred are absent. The caller names the ids (the pages pass the
 * snapshot's), and each is one indexed lookup: Convex does not know which ids are real benchmarks, so an account can star a made-up
 * id, but such rows are never read, cannot crowd real ones out, and are bounded by `MAX_PER_USER` per account.
 */
export const counts = query({
  // Optional only so a page built before ids were required gets an empty answer, not an error.
  args: { ids: v.optional(v.array(v.string())) },
  handler: async (ctx, { ids }) => {
    const out: Record<string, number> = {};
    const asked = [...new Set(ids ?? [])].slice(0, MAX_IDS).filter((id) => ID.test(id));
    const rows = await Promise.all(
      asked.map((id) =>
        ctx.db
          .query("benchmarkStarCounts")
          .withIndex("by_benchmark", (q) => q.eq("benchmarkId", id))
          .unique(),
      ),
    );
    for (const row of rows) if (row && row.count > 0) out[row.benchmarkId] = row.count;
    return out;
  },
});

/** The benchmarks the signed-in person starred. Empty when signed out. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return [];
    return (
      await ctx.db
        .query("benchmarkStars")
        .withIndex("by_user", (q) => q.eq("userId", identity.subject))
        .collect()
    ).map((r) => r.benchmarkId);
  },
});

/** Star or unstar a benchmark. Answers the new state and the new count. */
export const toggle = mutation({
  args: { benchmarkId: v.string() },
  handler: async (ctx, { benchmarkId }) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Sign in to star a benchmark.");
    if (!ID.test(benchmarkId)) throw new Error("Unknown benchmark.");
    const existing = await ctx.db
      .query("benchmarkStars")
      .withIndex("by_user", (q) => q.eq("userId", identity.subject).eq("benchmarkId", benchmarkId))
      .unique();
    const counter = await ctx.db
      .query("benchmarkStarCounts")
      .withIndex("by_benchmark", (q) => q.eq("benchmarkId", benchmarkId))
      .unique();
    if (existing) {
      await ctx.db.delete(existing._id);
      const count = Math.max(0, (counter?.count ?? 1) - 1);
      if (counter) {
        if (count > 0) await ctx.db.patch(counter._id, { count });
        else await ctx.db.delete(counter._id);
      }
      return { starred: false, count };
    }
    const held = await ctx.db
      .query("benchmarkStars")
      .withIndex("by_user", (q) => q.eq("userId", identity.subject))
      .take(MAX_PER_USER);
    if (held.length >= MAX_PER_USER) throw new Error("That is a lot of stars. Remove one first.");
    await ctx.db.insert("benchmarkStars", { userId: identity.subject, benchmarkId, createdAt: Date.now() });
    const count = (counter?.count ?? 0) + 1;
    if (counter) await ctx.db.patch(counter._id, { count });
    else await ctx.db.insert("benchmarkStarCounts", { benchmarkId, count });
    return { starred: true, count };
  },
});

/**
 * Give many benchmarks the same answer in one write ("Select all", then "Star"). One call per benchmark read every star the account has
 * each time and reran its live list each time. Ones already that way are left alone. As with `toggle`, an account over its limit keeps
 * what it has: the first ones that fit are starred and the rest are not. Answers how many changed.
 */
export const setMany = mutation({
  args: { benchmarkIds: v.array(v.string()), on: v.boolean() },
  handler: async (ctx, { benchmarkIds, on }) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Sign in to star a benchmark.");
    const rows = await ctx.db
      .query("benchmarkStars")
      .withIndex("by_user", (q) => q.eq("userId", identity.subject))
      .collect();
    const held = new Map(rows.map((r) => [r.benchmarkId, r._id]));
    const asked = [...new Set(benchmarkIds)].slice(0, MAX_IDS).filter((id) => ID.test(id) && held.has(id) !== on);
    const change = on ? asked.slice(0, Math.max(0, MAX_PER_USER - held.size)) : asked;
    await Promise.all(
      change.map(async (id) => {
        const counter = await ctx.db
          .query("benchmarkStarCounts")
          .withIndex("by_benchmark", (q) => q.eq("benchmarkId", id))
          .unique();
        if (on)
          await ctx.db.insert("benchmarkStars", { userId: identity.subject, benchmarkId: id, createdAt: Date.now() });
        else await ctx.db.delete(held.get(id)!);
        const count = Math.max(0, (counter?.count ?? (on ? 0 : 1)) + (on ? 1 : -1));
        if (counter) {
          if (count > 0) await ctx.db.patch(counter._id, { count });
          else await ctx.db.delete(counter._id);
        } else if (count > 0) await ctx.db.insert("benchmarkStarCounts", { benchmarkId: id, count });
      }),
    );
    return { changed: change.length };
  },
});
