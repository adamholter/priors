import { ConvexError, v } from "convex/values";
import { internalMutation, internalQuery, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { profileByToken } from "./agentToken";
import { noteRevoked } from "./claims";
import { BENCHMARK_ID, checkAbout, checkBlocks } from "./benchmarkPageRules";
import { benchmarkBlock, benchmarkLink, type BenchmarkBlock } from "./validators";

/**
 * Benchmark pages their creators edit. Adam verifies a creator himself (he reaches out, gets their Priors handle) and grants it with
 * `npx convex run --prod benchmarkPages:grant '{"benchmarkId":"…","handle":"…"}'` (or `npm run creators -- grant …`, which checks the
 * benchmark id first). Creators ask on `/benchmarks/claim`, which stores a request of kind `claim`; `npm run creators -- approve <id>`
 * turns one into a grant. Grants have no public write path. A creator then edits on the page itself (`save`), or their agent does with
 * the page's agent token through the tool API (`src/mcp/tools.ts`), the same token that edits their profile page.
 */

/** A creator as visitors see them: never the account id or token hash. */
async function creatorCard(ctx: QueryCtx, p: Doc<"profiles">) {
  const avatarUrl = p.avatarStorageId ? await ctx.storage.getUrl(p.avatarStorageId) : p.avatarUrl;
  return { handle: p.handle, displayName: p.displayName, avatarUrl: avatarUrl ?? undefined };
}

async function creatorsOf(ctx: QueryCtx, benchmarkId: string) {
  const grants = await ctx.db
    .query("benchmarkCreators")
    .withIndex("by_benchmark", (q) => q.eq("benchmarkId", benchmarkId))
    .collect();
  const pages = await Promise.all(grants.map((g) => ctx.db.get(g.profileId)));
  return pages.filter((p): p is Doc<"profiles"> => !!p);
}

async function isCreator(ctx: QueryCtx, benchmarkId: string, profileId: Id<"profiles">) {
  const grants = await ctx.db
    .query("benchmarkCreators")
    .withIndex("by_profile", (q) => q.eq("profileId", profileId))
    .collect();
  return grants.some((g) => g.benchmarkId === benchmarkId);
}

const pageOf = (ctx: QueryCtx, benchmarkId: string) =>
  ctx.db
    .query("benchmarkPages")
    .withIndex("by_benchmark", (q) => q.eq("benchmarkId", benchmarkId))
    .unique();

/** Blocks as they are drawn: an image carries the address of its file. One whose file is gone has none. */
const withFiles = (ctx: QueryCtx, blocks: BenchmarkBlock[]) =>
  Promise.all(blocks.map(async (b) => (b.image ? { ...b, src: (await ctx.storage.getUrl(b.image)) ?? undefined } : b)));
const coverOf = async (ctx: QueryCtx, page: Doc<"benchmarkPages"> | null) =>
  page?.cover ? ((await ctx.storage.getUrl(page.cover)) ?? undefined) : undefined;

const myPage = async (ctx: QueryCtx) => {
  const identity = await ctx.auth.getUserIdentity();
  return identity
    ? ctx.db
        .query("profiles")
        .withIndex("by_clerk", (q) => q.eq("clerkId", identity.subject))
        .unique()
    : null;
};

/**
 * Every image a page shows must be one its creators uploaded for this benchmark (`addImage`), so a file id from anywhere else (someone's
 * photo, a file sent with a report) can never be put on a page. Images already on the page stay allowed.
 */
async function strayImage(
  ctx: QueryCtx,
  benchmarkId: string,
  page: Doc<"benchmarkPages"> | null,
  ids: Id<"_storage">[],
) {
  const here = new Set<string>([
    ...(page?.blocks ?? []).flatMap((b) => (b.image ? [b.image] : [])),
    ...(page?.cover ? [page.cover] : []),
  ]);
  for (const id of ids) {
    if (here.has(id)) continue;
    const row = await ctx.db
      .query("uploads")
      .withIndex("by_storage", (q) => q.eq("storageId", id))
      .unique();
    if (row?.benchmarkId !== benchmarkId) return true;
  }
  return false;
}
/** Ids that came as plain strings (an agent's JSON): the ones that really are storage ids. */
const imageIds = (ctx: QueryCtx, blocks: BenchmarkBlock[]) =>
  blocks.flatMap((b) => (b.image ? [ctx.db.system.normalizeId("_storage", b.image)] : []));
const NOT_YOURS = "An image has to be uploaded on this page first.";

/** What visitors see: the verified creators, the visible blocks, and the creators' description, links and cover. Null when there is none of it. */
export const byBenchmark = query({
  args: { benchmarkId: v.string() },
  handler: async (ctx, { benchmarkId }) => {
    if (!BENCHMARK_ID.test(benchmarkId)) return null;
    const [creators, page] = await Promise.all([creatorsOf(ctx, benchmarkId), pageOf(ctx, benchmarkId)]);
    const blocks = (page?.blocks ?? []).filter((b) => !b.hidden);
    if (!creators.length && !blocks.length && !page?.description && !page?.links?.length && !page?.cover) return null;
    return {
      creators: await Promise.all(creators.map((p) => creatorCard(ctx, p))),
      blocks: await withFiles(ctx, blocks),
      description: page?.description,
      links: page?.links,
      coverUrl: await coverOf(ctx, page),
      updatedAt: page?.updatedAt ?? null,
    };
  },
});

/** For a signed-in creator of this benchmark: everything on it, hidden blocks too. Null for anyone else. */
export const forEditor = query({
  args: { benchmarkId: v.string() },
  handler: async (ctx, { benchmarkId }) => {
    const me = BENCHMARK_ID.test(benchmarkId) ? await myPage(ctx) : null;
    if (!me || !(await isCreator(ctx, benchmarkId, me._id))) return null;
    const page = await pageOf(ctx, benchmarkId);
    return {
      handle: me.handle,
      blocks: await withFiles(ctx, page?.blocks ?? []),
      description: page?.description,
      links: page?.links,
      cover: page?.cover,
      coverUrl: await coverOf(ctx, page),
      updatedAt: page?.updatedAt ?? null,
    };
  },
});

/** For the claim page: the benchmarks the signed-in person may edit, and the ones they have claimed and are waiting on. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const me = await myPage(ctx);
    const grants = me
      ? await ctx.db
          .query("benchmarkCreators")
          .withIndex("by_profile", (q) => q.eq("profileId", me._id))
          .collect()
      : [];
    const sent = await ctx.db
      .query("requests")
      .withIndex("by_client", (q) => q.eq("client", `u:${identity.subject}`))
      .order("desc")
      .take(50);
    const editable = grants.map((g) => g.benchmarkId);
    const waiting = sent
      .flatMap((r) =>
        r.kind === "claim" && r.status !== "done" && r.benchmarkId && !editable.includes(r.benchmarkId)
          ? [{ benchmarkId: r.benchmarkId }]
          : [],
      )
      .filter((x, i, all) => all.findIndex((y) => y.benchmarkId === x.benchmarkId) === i);
    return { handle: me?.handle ?? null, editable, waiting };
  },
});

async function writePage(
  ctx: MutationCtx,
  page: Doc<"benchmarkPages"> | null,
  benchmarkId: string,
  row: {
    blocks: BenchmarkBlock[];
    updatedBy: Id<"profiles">;
    description?: string;
    links?: { label: string; url: string }[];
    cover?: Id<"_storage">;
  },
) {
  // Always later than the version it replaces, so an editor can tell the two apart.
  const updatedAt = Math.max(Date.now(), (page?.updatedAt ?? 0) + 1);
  if (page) await ctx.db.patch(page._id, { ...row, updatedAt });
  else await ctx.db.insert("benchmarkPages", { benchmarkId, ...row, updatedAt });
  return updatedAt;
}

/**
 * The page editor's save: everything the creator controls at once. `base` is the version the editor started from; when the page has
 * moved on since (their agent, a co-creator, another tab) nothing is written and the editor says so. Expected refusals come back as a sentence.
 */
export const save = mutation({
  args: {
    benchmarkId: v.string(),
    base: v.union(v.number(), v.null()),
    description: v.optional(v.string()),
    links: v.optional(v.array(benchmarkLink)),
    cover: v.optional(v.id("_storage")),
    blocks: v.array(benchmarkBlock),
  },
  returns: v.union(
    v.object({ ok: v.literal(true), updatedAt: v.number() }),
    v.object({
      ok: v.literal(false),
      reason: v.union(v.literal("invalid"), v.literal("conflict"), v.literal("forbidden")),
      error: v.string(),
    }),
  ),
  handler: async (ctx, { benchmarkId, base, description, links, cover, blocks }) => {
    const me = BENCHMARK_ID.test(benchmarkId) ? await myPage(ctx) : null;
    if (!me || !(await isCreator(ctx, benchmarkId, me._id)))
      return { ok: false as const, reason: "forbidden" as const, error: "You can no longer edit this page." };
    const page = await pageOf(ctx, benchmarkId);
    if ((page?.updatedAt ?? null) !== base)
      return { ok: false as const, reason: "conflict" as const, error: "This page changed somewhere else." };
    const about = checkAbout({ description, links }),
      checked = checkBlocks(blocks);
    if (!about.ok) return { ok: false as const, reason: "invalid" as const, error: about.error };
    if (!checked.ok) return { ok: false as const, reason: "invalid" as const, error: checked.error };
    const images = checked.blocks.flatMap((b) => (b.image ? [b.image] : []));
    if (await strayImage(ctx, benchmarkId, page, [...images, ...(cover ? [cover] : [])]))
      return { ok: false as const, reason: "invalid" as const, error: NOT_YOURS };
    // Named even when empty: a patch with the field undefined clears it.
    const updatedAt = await writePage(ctx, page, benchmarkId, {
      blocks: checked.blocks,
      description: about.description,
      links: about.links,
      cover,
      updatedBy: me._id,
    });
    return { ok: true as const, updatedAt };
  },
});

/** Whether the signed-in person may add an image to this benchmark's page, asked before a byte of it is read. */
export const canEdit = internalQuery({
  args: { benchmarkId: v.string() },
  handler: async (ctx, { benchmarkId }) => {
    const me = BENCHMARK_ID.test(benchmarkId) ? await myPage(ctx) : null;
    return !!me && (await isCreator(ctx, benchmarkId, me._id));
  },
});

/** Records an image `/upload` has just stored as this benchmark's, and gives the editor its id and address. */
export const addImage = internalMutation({
  args: { benchmarkId: v.string(), storageId: v.id("_storage") },
  handler: async (ctx, { benchmarkId, storageId }) => {
    const me = await myPage(ctx);
    if (!me || !(await isCreator(ctx, benchmarkId, me._id))) throw new ConvexError("You can no longer edit this page.");
    await ctx.db.insert("uploads", { storageId, profileId: me._id, benchmarkId });
    return { id: storageId, url: await ctx.storage.getUrl(storageId) };
  },
});

/** Deletes benchmark images no page shows, a day after they were uploaded (crons.ts). The day is so an undo can still bring one back. */
export const sweepImages = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    let gone = 0;
    const used = new Map<string, Set<string>>();
    for (const u of await ctx.db
      .query("uploads")
      .withIndex("by_benchmark", (q) => q.gt("benchmarkId", ""))
      .take(1000)) {
      if (Date.now() - u._creationTime < 86_400_000) continue;
      const id = u.benchmarkId!;
      if (!used.has(id)) {
        const page = await pageOf(ctx, id);
        used.set(
          id,
          new Set<string>([
            ...(page?.blocks ?? []).flatMap((b) => (b.image ? [b.image] : [])),
            ...(page?.cover ? [page.cover] : []),
          ]),
        );
      }
      if (used.get(id)!.has(u.storageId)) continue;
      if (await ctx.db.system.get(u.storageId)) await ctx.storage.delete(u.storageId);
      await ctx.db.delete(u._id);
      gone++;
    }
    return gone;
  },
});

/**
 * The agent API for creators, called by the tool API with the page's agent token.
 *   mine: the benchmarks this page is a verified creator of, with their blocks (hidden ones too)
 *   get:  one benchmark's blocks, hidden ones too
 *   set:  replace one benchmark's blocks (the tools build upsert and remove on top of this)
 */
export const agentApply = mutation({
  args: {
    token: v.string(),
    action: v.union(v.literal("mine"), v.literal("get"), v.literal("set")),
    benchmarkId: v.optional(v.string()),
    blocks: v.optional(v.any()),
  },
  handler: async (ctx, { token, action, benchmarkId, blocks }) => {
    const me = await profileByToken(ctx, token);
    if (!me) throw new Error("Invalid token");
    if (action === "mine") {
      const grants = await ctx.db
        .query("benchmarkCreators")
        .withIndex("by_profile", (q) => q.eq("profileId", me._id))
        .collect();
      const out = await Promise.all(
        grants.map(async (g) => ({
          benchmarkId: g.benchmarkId,
          blocks: (await pageOf(ctx, g.benchmarkId))?.blocks ?? [],
        })),
      );
      return { handle: me.handle, benchmarks: out };
    }
    if (!benchmarkId || !BENCHMARK_ID.test(benchmarkId)) throw new ConvexError("benchmarkId is required.");
    if (!(await isCreator(ctx, benchmarkId, me._id))) {
      throw new ConvexError(
        `@${me.handle} is not a verified creator of "${benchmarkId}". Only verified creators can edit a benchmark's page. Its maker claims it, signed in, at mypriors.com/benchmarks/claim.`,
      );
    }
    const page = await pageOf(ctx, benchmarkId);
    if (action === "get") return { benchmarkId, blocks: page?.blocks ?? [], updatedAt: page?.updatedAt ?? null };
    const checked = checkBlocks(blocks);
    if (!checked.ok) throw new ConvexError(checked.error);
    const ids = imageIds(ctx, checked.blocks);
    if (ids.some((id) => !id) || (await strayImage(ctx, benchmarkId, page, ids as Id<"_storage">[])))
      throw new ConvexError(NOT_YOURS);
    await writePage(ctx, page, benchmarkId, { blocks: checked.blocks, updatedBy: me._id });
    return {
      ok: true,
      benchmarkId,
      blocks: checked.blocks.map((b) => `${b.id}:${b.kind}${b.hidden ? " (hidden)" : ""}`),
    };
  },
});

/* ---------------- verification: Adam only (internal functions run with the deploy key) ---------------- */

const byHandle = async (ctx: QueryCtx, handle: string) => {
  const p = await ctx.db
    .query("profiles")
    .withIndex("by_handle", (q) => q.eq("handle", handle.trim().replace(/^@/, "").toLowerCase()))
    .unique();
  if (!p)
    throw new ConvexError(`No Priors page has the handle "${handle}". They claim one at mypriors.com/claim first.`);
  return p;
};

/** Makes a page a verified creator of a benchmark. Idempotent. */
export const grant = internalMutation({
  args: { benchmarkId: v.string(), handle: v.string(), note: v.optional(v.string()) },
  handler: async (ctx, { benchmarkId, handle, note }) => {
    if (!BENCHMARK_ID.test(benchmarkId)) throw new ConvexError(`"${benchmarkId}" is not a benchmark id.`);
    const p = await byHandle(ctx, handle);
    if (await isCreator(ctx, benchmarkId, p._id)) return { ok: true, already: true, benchmarkId, handle: p.handle };
    await ctx.db.insert("benchmarkCreators", {
      benchmarkId,
      profileId: p._id,
      grantedAt: Date.now(),
      ...(note ? { note } : {}),
    });
    return { ok: true, benchmarkId, handle: p.handle };
  },
});

/** Takes a creator's access away. Their blocks stay on the page until someone clears them (`clearPage`). */
export const revoke = internalMutation({
  args: { benchmarkId: v.string(), handle: v.string() },
  handler: async (ctx, { benchmarkId, handle }) => {
    const p = await byHandle(ctx, handle);
    const rows = (
      await ctx.db
        .query("benchmarkCreators")
        .withIndex("by_profile", (q) => q.eq("profileId", p._id))
        .collect()
    ).filter((g) => g.benchmarkId === benchmarkId);
    for (const g of rows) await ctx.db.delete(g._id);
    if (rows.length) await noteRevoked(ctx, p, benchmarkId);
    return { ok: true, removed: rows.length, benchmarkId, handle: p.handle };
  },
});

/** Removes everything creators added to a benchmark's page. */
export const clearPage = internalMutation({
  args: { benchmarkId: v.string() },
  handler: async (ctx, { benchmarkId }) => {
    const page = await pageOf(ctx, benchmarkId);
    if (page) await ctx.db.delete(page._id);
    return { ok: true, cleared: !!page, benchmarkId };
  },
});

/** Every grant, or one benchmark's: who, since when, and how many blocks the page has. */
export const list = internalQuery({
  args: { benchmarkId: v.optional(v.string()) },
  handler: async (ctx, { benchmarkId }) => {
    const grants = benchmarkId
      ? await ctx.db
          .query("benchmarkCreators")
          .withIndex("by_benchmark", (q) => q.eq("benchmarkId", benchmarkId))
          .collect()
      : await ctx.db.query("benchmarkCreators").collect();
    return Promise.all(
      grants.map(async (g) => ({
        benchmarkId: g.benchmarkId,
        handle: (await ctx.db.get(g.profileId))?.handle ?? "(deleted page)",
        grantedAt: new Date(g.grantedAt).toISOString(),
        note: g.note,
        blocks: (await pageOf(ctx, g.benchmarkId))?.blocks.length ?? 0,
      })),
    );
  },
});

/** The page of the account that sent a claim, as it is named now. Null when it was sent without one. */
async function senderOf(ctx: QueryCtx, r: Doc<"requests">) {
  if (!r.client?.startsWith("u:")) return null;
  const p = await ctx.db
    .query("profiles")
    .withIndex("by_clerk", (q) => q.eq("clerkId", r.client!.slice(2)))
    .unique();
  return p?.handle ?? null;
}

/** Claims from `/benchmarks/claim` still waiting on Adam, oldest first. */
export const claims = internalQuery({
  args: {},
  handler: async (ctx) => {
    const rows = (await ctx.db.query("requests").withIndex("by_created").order("desc").take(2000))
      .filter((r) => r.kind === "claim" && r.status !== "done")
      .reverse();
    return Promise.all(
      rows.map(async (r) => ({
        id: r._id,
        benchmarkId: r.benchmarkId,
        contact: r.contact,
        sentBy: await senderOf(ctx, r),
        proof: r.text || null,
        link: r.url ?? null,
        sent: new Date(r.createdAt).toISOString(),
        creatorsNow: (await creatorsOf(ctx, r.benchmarkId ?? "")).map((p) => p.handle),
      })),
    );
  },
});

/**
 * Grants what a claim asked for and closes it. The handle is always given, as the contact named it to Adam: a claim can be sent by anyone
 * with someone else's X handle or email as the contact, so the account that sent it is shown (`claims`) but never granted by itself.
 * `benchmarkId` is the one Adam saw (`npm run creators` checks it against live data) and must be the claim's.
 */
export const approve = internalMutation({
  args: { id: v.id("requests"), benchmarkId: v.string(), handle: v.string(), note: v.optional(v.string()) },
  handler: async (ctx, { id, benchmarkId, handle, note }) => {
    const r = await ctx.db.get(id);
    if (!r || r.kind !== "claim" || !r.benchmarkId) throw new ConvexError("No such claim.");
    if (r.benchmarkId !== benchmarkId) throw new ConvexError(`That claim is for "${r.benchmarkId}".`);
    if (r.status === "done") throw new ConvexError("That claim is already closed.");
    const p = await byHandle(ctx, handle);
    if (!(await isCreator(ctx, r.benchmarkId, p._id)))
      await ctx.db.insert("benchmarkCreators", {
        benchmarkId: r.benchmarkId,
        profileId: p._id,
        grantedAt: Date.now(),
        note: note ?? `claim ${id}, ${r.contact}`,
      });
    await ctx.db.patch(id, { status: "done", outcome: "approved" });
    return { ok: true, benchmarkId: r.benchmarkId, handle: p.handle, tell: r.contact };
  },
});

/** Closes a claim without granting anything. */
export const decline = internalMutation({
  args: { id: v.id("requests") },
  handler: async (ctx, { id }) => {
    const r = await ctx.db.get(id);
    if (!r || r.kind !== "claim") throw new ConvexError("No such claim.");
    if (r.status === "done") throw new ConvexError("That claim is already closed. To take access away, use revoke.");
    await ctx.db.patch(id, { status: "done", outcome: "declined" });
    return { ok: true, benchmarkId: r.benchmarkId, tell: r.contact };
  },
});
