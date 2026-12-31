import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  benchmarkBlock,
  benchmarkLink,
  indexConfig,
  profileTheme,
  request,
  requestFile,
  section,
  webhook,
  webhookChange,
  fieldChange,
} from "./validators";

export default defineSchema({
  profiles: defineTable({
    clerkId: v.string(),
    handle: v.string(), // lowercase, [a-z0-9-]{2,30}
    displayName: v.string(),
    avatarUrl: v.optional(v.string()),
    avatarStorageId: v.optional(v.id("_storage")),
    bannerStorageId: v.optional(v.id("_storage")),
    bio: v.optional(v.string()),
    socials: v.optional(v.array(v.object({ label: v.string(), url: v.string() }))),
    indices: v.array(indexConfig),
    sections: v.array(section),
    theme: v.optional(profileTheme),
    /** API token hash for agent writes (skill). */
    agentTokenHash: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index("by_clerk", ["clerkId"])
    .index("by_handle", ["handle"])
    .index("by_token", ["agentTokenHash"])
    // Which page shows a stored file, for images stored before `uploads` recorded their owner (fileTaken in profiles.ts).
    .index("by_avatar", ["avatarStorageId"])
    .index("by_banner", ["bannerStorageId"]),

  /** Image uploads per signed-in account per UTC day, for the daily cap (reserveUpload in profiles.ts). */
  uploadUsage: defineTable({ userId: v.string(), day: v.string(), count: v.number() }).index("by_user_day", [
    "userId",
    "day",
  ]),
  /** Which page a stored image belongs to: written by the `/upload` endpoint when it stores one (setImage in profiles.ts). */
  uploads: defineTable({
    storageId: v.id("_storage"),
    profileId: v.id("profiles"),
    /** An image a creator added to this benchmark's page, rather than to their own. */ benchmarkId: v.optional(
      v.string(),
    ),
  })
    .index("by_storage", ["storageId"])
    .index("by_profile", ["profileId"])
    .index("by_benchmark", ["benchmarkId"]),

  /** User-imported benchmark data (from the skill / JSON upload). Merged into the snapshot at render time. */
  imports: defineTable({
    profileId: v.id("profiles"),
    benchmark: v.any(), // Benchmark
    rows: v.any(), // RawRow[] (normalized at read time)
    createdAt: v.number(),
  }).index("by_profile", ["profileId"]),

  /** Mix assistant spend per UTC day (see agentBudget.ts). */
  agentSpend: defineTable({
    day: v.string(),
    spentUsd: v.number(),
    reservedUsd: v.number(),
    calls: v.number(),
    requests: v.number(),
  }).index("by_day", ["day"]),
  /** Mix assistant requests per signed-in user per UTC day. */
  agentUsers: defineTable({ userId: v.string(), day: v.string(), requests: v.number(), spentUsd: v.number() }).index(
    "by_user_day",
    ["userId", "day"],
  ),

  /** Anonymous anti-spam receipts. No link to an account or ranking. Deleted after 24 hours. */
  lineupLimits: defineTable({ browser: v.string(), network: v.string() })
    .index("by_browser", ["browser"])
    .index("by_network", ["network"]),

  /** Completed onboarding lineups — anonymous, feeds the precomputed mix library. */
  lineups: defineTable({
    focus: v.string(),
    lineup: v.array(v.string()), // model ids in the user's requested order
    key: v.string(), // focus + "|" + lineup.join(",")
    weights: v.any(), // fitted benchmark weights
    strictness: v.number(),
    fitScore: v.number(),
    exact: v.boolean(),
    snapshotDate: v.string(),
    createdAt: v.number(),
  }).index("by_key", ["key"]),

  /** Short links (`/s/<slug>` redirects to `path`): same-origin path with query and hash; `hash` is its SHA-256 so one path keeps one slug (shortLinks.ts). */
  shortLinks: defineTable({
    slug: v.string(), // 7 random base62 characters
    path: v.string(),
    hash: v.string(),
    createdAt: v.number(),
  })
    .index("by_slug", ["slug"])
    .index("by_hash", ["hash"])
    .index("by_created", ["createdAt"]),

  /** One row per signed-in account per benchmark it starred (benchmarkStars.ts). `userId` is the Clerk subject, so starring needs no page. */
  benchmarkStars: defineTable({ userId: v.string(), benchmarkId: v.string(), createdAt: v.number() })
    .index("by_user", ["userId", "benchmarkId"])
    .index("by_benchmark", ["benchmarkId"]),
  /** Stars per benchmark, kept in step by the toggle so the directory reads a few hundred small rows, not every star. */
  benchmarkStarCounts: defineTable({ benchmarkId: v.string(), count: v.number() }).index("by_benchmark", [
    "benchmarkId",
  ]),

  /** Who may edit a benchmark's page: verified creators, granted by Adam with `benchmarkPages:grant` (no public way in). By page, so a renamed handle keeps its grants. */
  benchmarkCreators: defineTable({
    benchmarkId: v.string(),
    profileId: v.id("profiles"),
    grantedAt: v.number(),
    note: v.optional(v.string()),
  })
    .index("by_benchmark", ["benchmarkId"])
    .index("by_profile", ["profileId"]),
  /** What a benchmark's creators added to its page (benchmarkPages.ts): an ordered list of blocks, and their own description, links and cover. */
  benchmarkPages: defineTable({
    benchmarkId: v.string(),
    blocks: v.array(benchmarkBlock),
    description: v.optional(v.string()),
    links: v.optional(v.array(benchmarkLink)),
    cover: v.optional(v.id("_storage")),
    updatedAt: v.number(),
    updatedBy: v.id("profiles"),
  }).index("by_benchmark", ["benchmarkId"]),

  /** Requests for a benchmark or a feature, sent from `/request` and read only with `REQUESTS_TOKEN` (requests.ts). */
  requests: defineTable(request).index("by_created", ["createdAt"]).index("by_client", ["client", "createdAt"]),
  /** Files attached to requests, uploaded through `POST /request-file` (http.ts). */
  requestFiles: defineTable(requestFile)
    .index("by_request", ["requestId"])
    .index("by_created", ["createdAt"])
    .index("by_client", ["client", "createdAt"]),

  /** Addresses that get a POST when the data changes (webhooks.ts). */
  webhooks: defineTable(webhook)
    .index("by_status", ["status"])
    .index("by_sender", ["sender"])
    .index("by_host", ["host"])
    .index("by_created", ["createdAt"]),
  /** What each publish changed, kept a week. `cut`: changes past the most one event holds. */
  webhookEvents: defineTable({
    at: v.number(),
    date: v.string(),
    version: v.string(),
    changes: v.array(webhookChange),
    cut: v.number(),
    /** Set when this is about one watched answer: its key, and the fields that changed. */
    watch: v.optional(v.string()),
    fields: v.optional(v.array(fieldChange)),
  }).index("by_at", ["at"]),
  /** Each answer someone watches. `published` and `checkedAt`: the publish it was last read from, and when. `error`: why the last read failed. */
  webhookWatches: defineTable({
    key: v.string(),
    published: v.string(),
    checkedAt: v.number(),
    error: v.optional(v.string()),
  }).index("by_key", ["key"]),
  /** What a watched answer said last time, apart from the row above because it can be close to a megabyte. */
  webhookCopies: defineTable({ watchId: v.id("webhookWatches"), text: v.string() }).index("by_watch", ["watchId"]),
  /** One row: the API versions already handled, each benchmark's version, and every model seen. `ready` once a first full copy is in. */
  webhookState: defineTable({
    ready: v.boolean(),
    versions: v.array(v.string()),
    boards: v.array(v.object({ id: v.string(), version: v.string() })),
    models: v.array(v.string()),
    checkedAt: v.number(),
  }),
  /** The last score seen for each entry (`k`: model, effort, harness) of each benchmark. */
  webhookBoards: defineTable({
    benchmarkId: v.string(),
    leader: v.optional(v.string()),
    scores: v.array(v.object({ k: v.string(), s: v.number() })),
  }).index("by_benchmark", ["benchmarkId"]),
});
