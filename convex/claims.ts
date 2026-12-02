import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalAction, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { MAX_REVIEWS } from "./claimRules";
import { BENCHMARK_ID, cleanUrl, tokenMatches } from "./requestRules";
import { claimReview } from "./validators";

/**
 * Claims on benchmark pages (requests of kind `claim`): proving one, the automatic review, and Adam's admin page.
 * - The claimant says where they put their code: `prove`, signed in.
 * - The reviewer on Adam's Mac (`scripts/ops/review-claims.mts`) reads open claims and settles them with `CLAIMS_TOKEN`. It can grant a claim
 *   only to the account that sent it, and only while the claim still says what it said when it was reviewed.
 * - /admin reads and acts with `AGENT_SERVER_SECRET`, which only the site's server holds; the server checks the visitor is Adam first.
 */
const guard = (given: string, want: string | undefined) => { if (!tokenMatches(given, want)) throw new ConvexError("forbidden"); };
const PROVE_WAIT_MS = 20_000;

async function senderOf(ctx: QueryCtx, r: Doc<"requests">) {
  return r.client?.startsWith("u:") ? ctx.db.query("profiles").withIndex("by_clerk", (q) => q.eq("clerkId", r.client!.slice(2))).unique() : null;
}
/** Everything one account has claimed on one benchmark, so sending it again does not start over. */
async function siblings(ctx: QueryCtx, r: Doc<"requests">) {
  if (!r.client?.startsWith("u:")) return [r];
  return (await ctx.db.query("requests").withIndex("by_client", (q) => q.eq("client", r.client)).collect()).filter((x) => x.kind === "claim" && x.benchmarkId === r.benchmarkId);
}
const REMOVED = "access removed";
/** Whether a claim may still be granted without Adam: never declined, never judged not the maker's, never taken away, and not past its share of reviews. */
async function mayAuto(ctx: QueryCtx, r: Doc<"requests">) {
  const all = await siblings(ctx, r);
  // Once access to a benchmark has been taken from anyone, every claim on it is Adam's, whoever sends it.
  const removed = await ctx.db.query("requests").withIndex("by_client", (q) => q.eq("client", `removed:${r.benchmarkId}`)).first();
  return !removed && all.every((x) => x.outcome !== "declined" && x.review?.verdict !== "not_maker") && all.reduce((n, x) => n + (x.review?.count ?? 0), 0) < MAX_REVIEWS;
}
async function grantTo(ctx: MutationCtx, r: Doc<"requests">, p: Doc<"profiles">, note: string) {
  const held = await ctx.db.query("benchmarkCreators").withIndex("by_profile", (q) => q.eq("profileId", p._id)).collect();
  if (!held.some((g) => g.benchmarkId === r.benchmarkId)) await ctx.db.insert("benchmarkCreators", { benchmarkId: r.benchmarkId!, profileId: p._id, grantedAt: Date.now(), note });
  await ctx.db.patch(r._id, { status: "done", outcome: "approved" });
}
const claimRow = async (ctx: QueryCtx, r: Doc<"requests">) => ({
  id: r._id, benchmarkId: r.benchmarkId!, contact: r.contact ?? "", text: r.text, url: r.url ?? null, code: r.code ?? null, proofAt: r.proofAt ?? null,
  sentBy: (await senderOf(ctx, r))?.handle ?? null, createdAt: r.createdAt, status: r.status, outcome: r.outcome ?? null, review: r.review ?? null,
});
const recentClaims = async (ctx: QueryCtx) => (await ctx.db.query("requests").withIndex("by_created").order("desc").take(2000)).filter((r) => r.kind === "claim" && r.benchmarkId);

/** Remembers that access was taken away, as a closed claim of its own, for as long as the claims are kept. */
export async function noteRevoked(ctx: MutationCtx, p: Doc<"profiles">, benchmarkId: string) {
  await ctx.db.insert("requests", { kind: "claim", benchmarkId, text: REMOVED, client: `removed:${benchmarkId}`, handle: p.handle, createdAt: Date.now(), status: "done", outcome: "declined" });
}

/** Rings the reviewer's webhook. It carries nothing a claimant wrote: the reviewer reads the claims itself. */
export const ring = internalAction({
  args: {},
  returns: v.null(),
  handler: async () => {
    const url = process.env.CLAIMS_WEBHOOK_URL;
    if (url) await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ event: "claim" }), signal: AbortSignal.timeout(10_000) }).catch(() => {});
    return null;
  },
});

/** The claimant, signed in, says where they put their code. */
export const prove = mutation({
  args: { benchmarkId: v.string(), url: v.string() },
  returns: v.union(v.object({ ok: v.literal(true) }), v.object({ ok: v.literal(false), error: v.string() })),
  handler: async (ctx, { benchmarkId, url }) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return { ok: false as const, error: "Sign in first." };
    const clean = cleanUrl(url);
    if (!clean) return { ok: false as const, error: "That is not a link." };
    const r = BENCHMARK_ID.test(benchmarkId) ? (await ctx.db.query("requests").withIndex("by_client", (q) => q.eq("client", `u:${identity.subject}`)).order("desc").take(50)).find((x) => x.kind === "claim" && x.benchmarkId === benchmarkId && x.status !== "done") : undefined;
    if (!r?.code) return { ok: false as const, error: "Send the claim first." };
    if (r.proofAt && Date.now() - r.proofAt < PROVE_WAIT_MS) return { ok: false as const, error: "Being checked. Wait a few seconds." };
    await ctx.db.patch(r._id, { url: clean, proofAt: Date.now() });
    await ctx.scheduler.runAfter(0, internal.claims.ring, {});
    return { ok: true as const };
  },
});

/** Open claims for the reviewer: never reviewed, or with a proof link newer than their review. Oldest first. */
export const toReview = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    guard(token, process.env.CLAIMS_TOKEN);
    const waiting = (await recentClaims(ctx)).filter((r) => r.status !== "done" && (!r.review || (r.proofAt ?? 0) > r.review.at)).reverse(), open: Doc<"requests">[] = [];
    for (const r of waiting) { if (open.length >= 20) break; if (!r.review || await mayAuto(ctx, r)) open.push(r); }
    return Promise.all(open.map((r) => claimRow(ctx, r)));
  },
});

/** The reviewer's answer. `approve` grants the sender's own account, and only if the claim still shows the link and code it was reviewed on. */
export const settle = mutation({
  args: { token: v.string(), id: v.id("requests"), code: v.union(v.string(), v.null()), url: v.union(v.string(), v.null()), proofAt: v.union(v.number(), v.null()), review: claimReview, approve: v.boolean() },
  returns: v.object({ granted: v.boolean(), reason: v.optional(v.string()) }),
  handler: async (ctx, { token, id, code, url, proofAt, review, approve }) => {
    guard(token, process.env.CLAIMS_TOKEN);
    const r = await ctx.db.get(id);
    if (!r || r.kind !== "claim" || !r.benchmarkId || r.status === "done") return { granted: false, reason: "no longer open" };
    if ((r.code ?? null) !== code || (r.url ?? null) !== url || (r.proofAt ?? null) !== proofAt) return { granted: false, reason: "changed while it was reviewed" };
    const was = r.review, may = await mayAuto(ctx, r);
    await ctx.db.patch(id, { review: { ...review, notes: review.notes.slice(0, 600), count: (was?.count ?? 0) + 1 }, status: r.status === "new" ? "seen" : r.status });
    if (!approve) return { granted: false };
    const p = await senderOf(ctx, r);
    // Every condition the reviewer had is asked again here, as far as the stored claim can answer it.
    if (!p || !code || !url || !review.codeFound || review.verdict !== "maker" || !may || !/^https:\/\/([^/]+\/\.well-known\/priors\.txt|github\.com\/[^/]+\/[^/]+)$/.test(review.where ?? "")) return { granted: false, reason: "not provable" };
    await grantTo(ctx, r, p, `claim ${id}, code found at ${review.where ?? url}`.slice(0, 300));
    return { granted: true };
  },
});

/* ---------------- /admin: called by the site's server, after it has checked the visitor is Adam ---------------- */

export const adminOverview = query({
  args: { secret: v.string() },
  handler: async (ctx, { secret }) => {
    guard(secret, process.env.AGENT_SERVER_SECRET);
    const [claims, grants, requests, profiles, stars] = await Promise.all([
      recentClaims(ctx), ctx.db.query("benchmarkCreators").collect(), ctx.db.query("requests").withIndex("by_created").order("desc").take(300), ctx.db.query("profiles").collect(), ctx.db.query("benchmarkStars").collect(),
    ]);
    const now = Date.now(), week = now - 7 * 86_400_000, edited = new Map((await ctx.db.query("benchmarkPages").collect()).map((p) => [p.benchmarkId, p]));
    const byId = new Map(profiles.map((p) => [p._id, p]));
    const files = await ctx.db.query("requestFiles").withIndex("by_created").order("desc").take(300);
    return {
      claims: await Promise.all(claims.slice(0, 100).map((r) => claimRow(ctx, r))),
      creators: grants.map((g) => ({ benchmarkId: g.benchmarkId, handle: byId.get(g.profileId)?.handle ?? null, name: byId.get(g.profileId)?.displayName ?? null, grantedAt: g.grantedAt, note: g.note ?? null, blocks: edited.get(g.benchmarkId)?.blocks.length ?? 0, editedAt: edited.get(g.benchmarkId)?.updatedAt ?? null })).sort((a, b) => b.grantedAt - a.grantedAt),
      requests: requests.filter((r) => r.kind !== "claim").slice(0, 100).map((r) => ({ id: r._id, kind: r.kind, benchmarkId: r.benchmarkId ?? null, creator: r.creator ?? false, text: r.text, url: r.url ?? null, contact: r.contact ?? null, handle: r.handle ?? null, context: r.context ?? null, createdAt: r.createdAt, status: r.status, files: files.filter((f) => f.requestId === r._id).length })),
      stats: {
        pages: profiles.length, pagesWeek: profiles.filter((p) => p._creationTime > week).length, pagesEditedWeek: profiles.filter((p) => p.updatedAt > week).length,
        stars: stars.length, creators: new Set(grants.map((g) => g.profileId)).size, openClaims: claims.filter((r) => r.status !== "done").length, openRequests: requests.filter((r) => r.kind !== "claim" && r.status !== "done").length,
        signups: Array.from({ length: 30 }, (_, i) => { const from = now - (30 - i) * 86_400_000; return profiles.filter((p) => p._creationTime > from && p._creationTime <= from + 86_400_000).length; }),
      },
    };
  },
});

const act = v.union(
  v.object({ do: v.literal("approve"), id: v.id("requests"), handle: v.string() }),
  v.object({ do: v.literal("decline"), id: v.id("requests") }),
  v.object({ do: v.literal("recheck"), id: v.id("requests") }),
  v.object({ do: v.literal("grant"), benchmarkId: v.string(), handle: v.string() }),
  v.object({ do: v.literal("revoke"), benchmarkId: v.string(), handle: v.string() }),
  v.object({ do: v.literal("clear"), benchmarkId: v.string() }),
  v.object({ do: v.literal("request"), id: v.id("requests"), status: v.union(v.literal("new"), v.literal("seen"), v.literal("done")) }),
);
export const adminAct = mutation({
  args: { secret: v.string(), act },
  returns: v.object({ ok: v.boolean(), error: v.optional(v.string()) }),
  handler: async (ctx, { secret, act: a }) => {
    guard(secret, process.env.AGENT_SERVER_SECRET);
    const no = (error: string) => ({ ok: false, error });
    const page = (handle: string) => ctx.db.query("profiles").withIndex("by_handle", (q) => q.eq("handle", handle.trim().replace(/^@/, "").toLowerCase())).unique();
    if (a.do === "request") { const r = await ctx.db.get(a.id); if (!r) return no("No such request."); await ctx.db.patch(a.id, { status: a.status }); return { ok: true }; }
    if (a.do === "approve" || a.do === "decline" || a.do === "recheck") {
      const r = await ctx.db.get(a.id);
      if (!r || r.kind !== "claim" || !r.benchmarkId) return no("No such claim.");
      if (r.status === "done") return no("That claim is already closed.");
      if (a.do === "decline") { await ctx.db.patch(a.id, { status: "done", outcome: "declined" }); return { ok: true }; }
      if (a.do === "recheck") { await ctx.db.patch(a.id, { review: undefined }); await ctx.scheduler.runAfter(0, internal.claims.ring, {}); return { ok: true }; }
      const p = await page(a.handle);
      if (!p) return no(`No Priors page is called "${a.handle}".`);
      await grantTo(ctx, r, p, `claim ${a.id}, approved in admin`);
      return { ok: true };
    }
    if (!BENCHMARK_ID.test(a.benchmarkId)) return no("Not a benchmark id.");
    if (a.do === "clear") { const was = await ctx.db.query("benchmarkPages").withIndex("by_benchmark", (q) => q.eq("benchmarkId", a.benchmarkId)).unique(); if (was) await ctx.db.delete(was._id); return { ok: true }; }
    const p = await page(a.handle);
    if (!p) return no(`No Priors page is called "${a.handle}".`);
    const mine = (await ctx.db.query("benchmarkCreators").withIndex("by_profile", (q) => q.eq("profileId", p._id)).collect()).filter((g) => g.benchmarkId === a.benchmarkId);
    if (a.do === "revoke") { for (const g of mine) await ctx.db.delete(g._id); await noteRevoked(ctx, p, a.benchmarkId); return { ok: true }; }
    if (!mine.length) await ctx.db.insert("benchmarkCreators", { benchmarkId: a.benchmarkId, profileId: p._id, grantedAt: Date.now(), note: "granted in admin" });
    return { ok: true };
  },
});
