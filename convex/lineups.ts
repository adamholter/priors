import { internalMutation, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { tokenMatches } from "./requestRules";
import { ConvexError, v } from "convex/values";
import { paginationOptsValidator } from "convex/server";

/** New rankings per hour, all visitors together. The busiest day so far had about 260. */
const NEW_PER_HOUR = 300;

const PER_NETWORK = 3;
const DAY = 86_400_000;

export const forgetLimit = internalMutation({
  args: { id: v.id("lineupLimits") },
  handler: async (ctx, { id }) => {
    await ctx.db.delete(id);
  },
});

/** Only the site can submit a checked ranking. Reserve the limits and insert the vote in one transaction. */
export const record = mutation({
  args: {
    secret: v.string(),
    browser: v.string(),
    network: v.string(),
    focus: v.string(),
    lineup: v.array(v.string()),
    weights: v.record(v.string(), v.number()),
    strictness: v.number(),
    fitScore: v.number(),
    exact: v.boolean(),
    snapshotDate: v.string(),
  },
  returns: v.boolean(),
  handler: async (ctx, { secret, browser, network, ...fit }): Promise<boolean> => {
    if (!tokenMatches(secret, process.env.AGENT_SERVER_SECRET)) throw new ConvexError("forbidden");
    const { lineup, focus } = fit;
    if (
      lineup.length < 2 ||
      lineup.length > 40 ||
      new Set(lineup).size !== lineup.length ||
      lineup.some((id) => !id || id.length > 120) ||
      focus.length > 40 ||
      fit.snapshotDate.length > 10 ||
      JSON.stringify(fit.weights).length > 20_000
    )
      return false;
    const now = Date.now();
    const previous = await ctx.db
      .query("lineupLimits")
      .withIndex("by_browser", (q) => q.eq("browser", browser))
      .first();
    if (previous) return false;
    const shared = await ctx.db
      .query("lineupLimits")
      .withIndex("by_network", (q) => q.eq("network", network))
      .take(PER_NETWORK);
    if (shared.length >= PER_NETWORK) return false;
    const recent = await ctx.db
      .query("lineups")
      .withIndex("by_creation_time", (q) => q.gt("_creationTime", now - 3_600_000))
      .take(NEW_PER_HOUR);
    if (recent.length >= NEW_PER_HOUR) return false;

    const id = await ctx.db.insert("lineupLimits", { browser, network });
    await ctx.scheduler.runAfter(DAY, internal.lineups.forgetLimit, { id });
    await ctx.db.insert("lineups", { ...fit, key: `${focus}|${lineup.join(",")}`, createdAt: now });
    return true;
  },
});

/** Most common lineups for a focus: counts plus a representative lineup per key. */
export const top = query({
  args: { focus: v.string(), limit: v.optional(v.number()) },
  handler: async (ctx, { focus, limit }) => {
    const rows = await ctx.db.query("lineups").collect();
    const groups = new Map<string, { count: number; lineup: string[] }>();
    for (const row of rows) {
      if (row.focus !== focus) continue;
      const group = groups.get(row.key);
      if (group) group.count++;
      else groups.set(row.key, { count: 1, lineup: row.lineup });
    }
    return [...groups.entries()]
      .map(([key, g]) => ({ key, count: g.count, lineup: g.lineup }))
      .sort((a, b) => b.count - a.count)
      .slice(0, limit ?? 10);
  },
});

/** Finished rankings, capped at 1,000. The UI labels the ceiling as 1,000+. */
export const count = query({
  args: {},
  returns: v.number(),
  handler: async (ctx) => (await ctx.db.query("lineups").take(1000)).length,
});

/** Every finished ranking, oldest first, without the fitted weights: the votes behind PriorsBench (`src/lib/priorsbench.ts`). */
export const forBench = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const page = await ctx.db
      .query("lineups")
      .order("asc")
      .paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 2000) });
    return { ...page, page: page.page.map((r) => ({ lineup: r.lineup, focus: r.focus, createdAt: r.createdAt })) };
  },
});
