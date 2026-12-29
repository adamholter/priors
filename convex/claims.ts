import { ConvexError, v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { autoGrants } from "./claimRules";
import { BENCHMARK_ID, tokenMatches } from "./requestRules";

/**
 * Claims on benchmark pages (requests of kind `claim`): granting them as they arrive, and Adam's admin page.
 * - A claim from a signed-in account with a Priors page is granted to that account when it is sent (`grantIfAllowed`, called by `requests.submit`),
 *   unless Adam declined one it sent for the benchmark or took access to the benchmark away from anyone (`autoGrants`). Those wait on /admin.
 * - /admin reads and acts with `AGENT_SERVER_SECRET`, which only the site's server holds; the server checks the visitor is Adam first.
 */
const guard = (given: string, want: string | undefined) => {
  if (!tokenMatches(given, want)) throw new ConvexError("forbidden");
};

async function senderOf(ctx: QueryCtx, r: Doc<"requests">) {
  return r.client?.startsWith("u:")
    ? ctx.db
        .query("profiles")
        .withIndex("by_clerk", (q) => q.eq("clerkId", r.client!.slice(2)))
        .unique()
    : null;
}
const REMOVED = "access removed";
async function grantTo(ctx: MutationCtx, r: Doc<"requests">, p: Doc<"profiles">, note: string) {
  const held = await ctx.db
    .query("benchmarkCreators")
    .withIndex("by_profile", (q) => q.eq("profileId", p._id))
    .collect();
  if (!held.some((g) => g.benchmarkId === r.benchmarkId))
    await ctx.db.insert("benchmarkCreators", {
      benchmarkId: r.benchmarkId!,
      profileId: p._id,
      grantedAt: Date.now(),
      note,
    });
  await ctx.db.patch(r._id, { status: "done", outcome: "approved" });
}
/** Grants an open claim to the account that sent it, when Adam has not said no. True when granted. */
export async function grantIfAllowed(ctx: MutationCtx, r: Doc<"requests">): Promise<boolean> {
  if (r.kind !== "claim" || !r.benchmarkId || r.status === "done") return false;
  const p = await senderOf(ctx, r);
  const mine = r.client?.startsWith("u:")
    ? (
        await ctx.db
          .query("requests")
          .withIndex("by_client", (q) => q.eq("client", r.client))
          .collect()
      ).filter((x) => x.kind === "claim" && x.benchmarkId === r.benchmarkId)
    : [];
  const removed = await ctx.db
    .query("requests")
    .withIndex("by_client", (q) => q.eq("client", `removed:${r.benchmarkId}`))
    .first();
  if (
    !p ||
    !autoGrants({
      hasPage: true,
      declinedBefore: mine.some((x) => x.outcome === "declined" || x.review?.verdict === "not_maker"),
      accessRemoved: !!removed,
    })
  )
    return false;
  await grantTo(ctx, r, p, `claim ${r._id}, granted when sent`);
  return true;
}
const claimRow = async (ctx: QueryCtx, r: Doc<"requests">) => ({
  id: r._id,
  benchmarkId: r.benchmarkId!,
  contact: r.contact ?? "",
  text: r.text,
  url: r.url ?? null,
  code: r.code ?? null,
  proofAt: r.proofAt ?? null,
  // A removal (`noteRevoked`) has no sender: it names the page that lost access.
  sentBy: (await senderOf(ctx, r))?.handle ?? (r.client?.startsWith("removed:") ? (r.handle ?? null) : null),
  createdAt: r.createdAt,
  status: r.status,
  outcome: r.outcome ?? null,
  review: r.review ?? null,
});
const recentClaims = async (ctx: QueryCtx) =>
  (await ctx.db.query("requests").withIndex("by_created").order("desc").take(2000)).filter(
    (r) => r.kind === "claim" && r.benchmarkId,
  );

/** Remembers that access was taken away, as a closed claim of its own, for as long as the claims are kept. */
export async function noteRevoked(ctx: MutationCtx, p: Doc<"profiles">, benchmarkId: string) {
  await ctx.db.insert("requests", {
    kind: "claim",
    benchmarkId,
    text: REMOVED,
    client: `removed:${benchmarkId}`,
    handle: p.handle,
    createdAt: Date.now(),
    status: "done",
    outcome: "declined",
  });
}

/** Grants every open claim the rule allows: run once when claims began to be granted as they arrive. `npx convex run --prod claims:grantOpen` */
export const grantOpen = internalMutation({
  args: {},
  returns: v.array(v.string()),
  handler: async (ctx) => {
    const done: string[] = [];
    for (const r of await recentClaims(ctx))
      if (r.status !== "done" && (await grantIfAllowed(ctx, r))) done.push(`${r.benchmarkId} -> ${r.handle ?? "?"}`);
    return done;
  },
});

/* ---------------- /admin: called by the site's server, after it has checked the visitor is Adam ---------------- */

export const adminOverview = query({
  args: { secret: v.string() },
  handler: async (ctx, { secret }) => {
    guard(secret, process.env.AGENT_SERVER_SECRET);
    const [claims, grants, requests, profiles, stars] = await Promise.all([
      recentClaims(ctx),
      ctx.db.query("benchmarkCreators").collect(),
      ctx.db.query("requests").withIndex("by_created").order("desc").take(300),
      ctx.db.query("profiles").collect(),
      ctx.db.query("benchmarkStars").collect(),
    ]);
    const now = Date.now(),
      week = now - 7 * 86_400_000,
      edited = new Map((await ctx.db.query("benchmarkPages").collect()).map((p) => [p.benchmarkId, p]));
    const byId = new Map(profiles.map((p) => [p._id, p]));
    const files = await ctx.db.query("requestFiles").withIndex("by_created").order("desc").take(300);
    return {
      claims: await Promise.all(claims.slice(0, 100).map((r) => claimRow(ctx, r))),
      creators: grants
        .map((g) => ({
          benchmarkId: g.benchmarkId,
          handle: byId.get(g.profileId)?.handle ?? null,
          name: byId.get(g.profileId)?.displayName ?? null,
          grantedAt: g.grantedAt,
          note: g.note ?? null,
          blocks: edited.get(g.benchmarkId)?.blocks.length ?? 0,
          editedAt: edited.get(g.benchmarkId)?.updatedAt ?? null,
        }))
        .sort((a, b) => b.grantedAt - a.grantedAt),
      requests: requests
        .filter((r) => r.kind !== "claim")
        .slice(0, 100)
        .map((r) => ({
          id: r._id,
          kind: r.kind,
          benchmarkId: r.benchmarkId ?? null,
          creator: r.creator ?? false,
          text: r.text,
          url: r.url ?? null,
          contact: r.contact ?? null,
          handle: r.handle ?? null,
          context: r.context ?? null,
          createdAt: r.createdAt,
          status: r.status,
          files: files.filter((f) => f.requestId === r._id).length,
        })),
      stats: {
        pages: profiles.length,
        pagesWeek: profiles.filter((p) => p._creationTime > week).length,
        pagesEditedWeek: profiles.filter((p) => p.updatedAt > week).length,
        stars: stars.length,
        creators: new Set(grants.map((g) => g.profileId)).size,
        openClaims: claims.filter((r) => r.status !== "done").length,
        openRequests: requests.filter((r) => r.kind !== "claim" && r.status !== "done").length,
        signups: Array.from({ length: 30 }, (_, i) => {
          const from = now - (30 - i) * 86_400_000;
          return profiles.filter((p) => p._creationTime > from && p._creationTime <= from + 86_400_000).length;
        }),
      },
    };
  },
});

const act = v.union(
  v.object({ do: v.literal("approve"), id: v.id("requests"), handle: v.string() }),
  v.object({ do: v.literal("decline"), id: v.id("requests") }),
  v.object({ do: v.literal("grant"), benchmarkId: v.string(), handle: v.string() }),
  v.object({ do: v.literal("revoke"), benchmarkId: v.string(), handle: v.string() }),
  v.object({ do: v.literal("clear"), benchmarkId: v.string() }),
  v.object({
    do: v.literal("request"),
    id: v.id("requests"),
    status: v.union(v.literal("new"), v.literal("seen"), v.literal("done")),
  }),
);
export const adminAct = mutation({
  args: { secret: v.string(), act },
  returns: v.object({ ok: v.boolean(), error: v.optional(v.string()) }),
  handler: async (ctx, { secret, act: a }) => {
    guard(secret, process.env.AGENT_SERVER_SECRET);
    const no = (error: string) => ({ ok: false, error });
    const page = (handle: string) =>
      ctx.db
        .query("profiles")
        .withIndex("by_handle", (q) => q.eq("handle", handle.trim().replace(/^@/, "").toLowerCase()))
        .unique();
    if (a.do === "request") {
      const r = await ctx.db.get(a.id);
      if (!r) return no("No such request.");
      await ctx.db.patch(a.id, { status: a.status });
      return { ok: true };
    }
    if (a.do === "approve" || a.do === "decline") {
      const r = await ctx.db.get(a.id);
      if (!r || r.kind !== "claim" || !r.benchmarkId) return no("No such claim.");
      if (r.status === "done") return no("That claim is already closed.");
      if (a.do === "decline") {
        await ctx.db.patch(a.id, { status: "done", outcome: "declined" });
        return { ok: true };
      }
      const p = await page(a.handle);
      if (!p) return no(`No Priors page is called "${a.handle}".`);
      await grantTo(ctx, r, p, `claim ${a.id}, approved in admin`);
      return { ok: true };
    }
    if (!BENCHMARK_ID.test(a.benchmarkId)) return no("Not a benchmark id.");
    if (a.do === "clear") {
      const was = await ctx.db
        .query("benchmarkPages")
        .withIndex("by_benchmark", (q) => q.eq("benchmarkId", a.benchmarkId))
        .unique();
      if (was) await ctx.db.delete(was._id);
      return { ok: true };
    }
    const p = await page(a.handle);
    if (!p) return no(`No Priors page is called "${a.handle}".`);
    const mine = (
      await ctx.db
        .query("benchmarkCreators")
        .withIndex("by_profile", (q) => q.eq("profileId", p._id))
        .collect()
    ).filter((g) => g.benchmarkId === a.benchmarkId);
    if (a.do === "revoke") {
      for (const g of mine) await ctx.db.delete(g._id);
      await noteRevoked(ctx, p, a.benchmarkId);
      return { ok: true };
    }
    if (!mine.length)
      await ctx.db.insert("benchmarkCreators", {
        benchmarkId: a.benchmarkId,
        profileId: p._id,
        grantedAt: Date.now(),
        note: "granted in admin",
      });
    return { ok: true };
  },
});
