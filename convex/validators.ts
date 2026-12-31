import { v, type Infer } from "convex/values";
import type { IndexConfig } from "../src/engine";

const taskMetricSource = v.union(
  v.literal("aa"),
  v.literal("terminalbench-4"),
  v.literal("deepswe-1.1"),
  v.literal("frontierswe-v2"),
  v.literal("t3-code"),
);

/**
 * The stored shape of an index. It must describe exactly the engine's `IndexConfig`: the assertion
 * below fails `npm run check:types` (and therefore the Vercel build) the moment either side gains,
 * loses or changes a field, so a config the app can produce is always one the database accepts.
 */
export const indexConfig = v.object({
  id: v.string(),
  name: v.string(),
  weights: v.record(v.string(), v.number()),
  required: v.array(v.string()),
  cutoff: v.number(),
  estimateMissing: v.boolean(),
  variants: v.union(v.literal("all"), v.literal("best")),
  effortMatching: v.optional(v.union(v.literal("calibrated"), v.literal("nearest"), v.literal("strict"))),
  strictness: v.optional(v.number()),
  optional: v.optional(v.array(v.string())),
  rankingVariants: v.optional(v.union(v.literal("all"), v.literal("best"))),
  costSource: v.optional(taskMetricSource),
  costBasis: v.optional(v.union(v.literal("api"), v.literal("subscription"))),
  planResets: v.optional(v.boolean()),
  fableResets: v.optional(v.number()),
  freeTiers: v.optional(v.union(v.boolean(), v.literal("limited"))),
  planReading: v.optional(v.string()),
  subscriptionPlans: v.optional(v.record(v.string(), v.string())),
  timeSource: v.optional(taskMetricSource),
  paretoVariants: v.optional(v.union(v.literal("all"), v.literal("best"))),
  efforts: v.optional(v.array(v.string())),
  speedTiers: v.optional(v.array(v.string())),
  rankingEfforts: v.optional(v.array(v.string())),
  taskColumns: v.optional(v.boolean()),
  labs: v.optional(v.array(v.string())),
  excludeModels: v.optional(v.array(v.string())),
  onlyModels: v.optional(v.array(v.string())),
  releasedAfter: v.optional(v.string()),
  highlight: v.optional(v.array(v.string())),
  focus: v.optional(
    v.union(v.literal("capabilities"), v.literal("knowledge"), v.literal("problem-solving"), v.literal("general")),
  ),
  /** Scoring method. Absent on every index saved before it existed, and on any index using the default: the weighted average. */
  scoring: v.optional(v.union(v.literal("irt"), v.literal("eci"))),
});

/**
 * An owner's default for one chart. Visitors start from it; their own tweaks stay in their browser.
 * Model membership is never stored here (the model list stays live as new models arrive).
 */
export const chartView = v.object({
  kind: v.optional(v.union(v.literal("scatter"), v.literal("bars"))),
  mode: v.optional(v.union(v.literal("all"), v.literal("best"))),
  scale: v.optional(v.union(v.literal("log"), v.literal("linear"))),
  frontier: v.optional(v.boolean()),
  links: v.optional(v.boolean()),
  guides: v.optional(v.boolean()),
  density: v.optional(v.number()),
  labelScale: v.optional(v.number()),
  /** Custom formula replacing the chart's metric, and whether higher or lower is better. */
  formula: v.optional(v.string()),
  formulaBetter: v.optional(v.union(v.literal("higher"), v.literal("lower"))),
});
export type ChartViewDefault = Infer<typeof chartView>;
/** One More-metrics panel: shown or hidden, open by default, and its chart default. Order is array order. */
export const galleryMetric = v.object({
  id: v.string(),
  hidden: v.optional(v.boolean()),
  open: v.optional(v.boolean()),
  view: v.optional(chartView),
});
export type GalleryMetric = Infer<typeof galleryMetric>;

/** A page is a list of sections; the editor and the agent skill both manipulate this. */
export const section = v.object({
  id: v.string(),
  kind: v.union(
    v.literal("rankings"),
    v.literal("pareto"),
    v.literal("speed"),
    v.literal("benchmark"),
    v.literal("text"),
    v.literal("links"),
    v.literal("history"),
    v.literal("gallery"),
  ),
  title: v.optional(v.string()),
  indexId: v.optional(v.string()), // rankings/pareto/speed/history
  benchmarkId: v.optional(v.string()), // benchmark
  body: v.optional(v.string()), // text (markdown-lite)
  links: v.optional(v.array(v.object({ label: v.string(), url: v.string() }))),
  hidden: v.optional(v.boolean()),
  /** pareto/speed: the owner's default chart view. */
  view: v.optional(chartView),
  /** gallery: which metrics show, in what order, open or not. Metrics missing from the list are new and stay hidden. */
  metrics: v.optional(v.array(galleryMetric)),
});
export type Section = Infer<typeof section>;

/** Owner-chosen page appearance. */
export const profileTheme = v.object({
  accent: v.optional(v.string()),
  surface: v.optional(v.union(v.literal("bone"), v.literal("white"))),
  preset: v.optional(v.string()),
  /** "fixed" locks the chosen light/dark version; default follows the visitor. */ mode: v.optional(
    v.union(v.literal("auto"), v.literal("fixed")),
  ),
  cardDesign: v.optional(v.string()),
  serif: v.optional(v.string()),
  mono: v.optional(v.string()),
  css: v.optional(v.string()),
});
export type ProfileTheme = Infer<typeof profileTheme>;

/**
 * A visitor's request for a benchmark or a feature (requests.ts). `handle` is set by the server from the sign-in, never by
 * the sender. `client` is the sender's cooldown key and never leaves the server. A `claim` is someone asking to edit the page of the
 * benchmark they made (`/benchmarks/claim`); only it has a `benchmarkId`.
 */
export const requestKind = v.union(
  v.literal("bug"),
  v.literal("feature"),
  v.literal("benchmark"),
  v.literal("other"),
  v.literal("claim"),
);
export const requestStatus = v.union(v.literal("new"), v.literal("seen"), v.literal("done"));
export const claimReview = v.object({
  at: v.number(),
  /** The proof link it looked at. */ url: v.optional(v.string()),
  codeFound: v.boolean(),
  /** Where the code was found. */ where: v.optional(v.string()),
  verdict: v.union(v.literal("maker"), v.literal("unsure"), v.literal("not_maker")),
  notes: v.string(),
  /** How many reviews this claim has had. */ count: v.optional(v.number()),
});
export const request = v.object({
  kind: requestKind,
  benchmarkId: v.optional(v.string()),
  text: v.string(),
  url: v.optional(v.string()),
  contact: v.optional(v.string()),
  context: v.optional(v.string()),
  handle: v.optional(v.string()),
  client: v.optional(v.string()),
  createdAt: v.number(),
  status: requestStatus,
  /** A bug report from a verified creator of `benchmarkId`, set by the server. */
  creator: v.optional(v.boolean()),
  /** A claim sent by a signed-in account: the code that account proves the benchmark is theirs with (claims.ts), and when they last said where it is (`url`). */
  code: v.optional(v.string()),
  proofAt: v.optional(v.number()),
  /** What the automatic review made of a claim, and how the claim ended. */
  review: v.optional(claimReview),
  outcome: v.optional(v.union(v.literal("approved"), v.literal("declined"))),
});
/**
 * A file sent with a report (a screenshot, a log). The server stores it and writes this row itself (http.ts), so a file id
 * never comes from a browser. A row is written before the body is read, with no `storageId` yet, so uploads still arriving count against the limits.
 * `requestId` is set when its report is sent; a file still without one after a day is deleted.
 */
export const requestFile = v.object({
  storageId: v.optional(v.id("_storage")),
  name: v.string(),
  type: v.string(),
  size: v.number(),
  client: v.optional(v.string()),
  createdAt: v.number(),
  requestId: v.optional(v.id("requests")),
});
export type StoredRequest = Infer<typeof request>;
export type StoredRequestFile = Infer<typeof requestFile>;

/** Field names the database stores; used to drop transient client-only keys before saving. */
export const INDEX_CONFIG_FIELDS = Object.keys(indexConfig.fields) as (keyof IndexConfig)[];

type Exact<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Assert<T extends true> = T;
// If this line errors, convex/validators.ts and IndexConfig (src/engine/index.ts) have drifted apart.
export type IndexConfigMatchesEngine = Assert<Exact<Required<Infer<typeof indexConfig>>, Required<IndexConfig>>>;

/**
 * Exactly the stored fields of an index. Configs travel through URLs, React state, the assistant and
 * agent payloads, where transient keys can ride along at runtime; every write goes through this.
 */
export function storableIndex(c: IndexConfig): IndexConfig {
  const out: Record<string, unknown> = {};
  for (const k of INDEX_CONFIG_FIELDS) if (c[k] !== undefined) out[k] = c[k];
  return out as unknown as IndexConfig;
}

/**
 * One block a benchmark's verified creator puts on its page (`benchmarkPages`). An embed is a full HTML document fragment that runs in
 * a sandboxed frame with the Priors bridge (`src/lib/benchmark-embed.ts`); a text block is plain text; an image is a file stored by
 * `/upload?field=benchmark`; a video is a YouTube or Vimeo address. Limits: `benchmarkPageRules.ts`.
 */
export const benchmarkBlock = v.object({
  id: v.string(),
  kind: v.union(v.literal("embed"), v.literal("text"), v.literal("image"), v.literal("video")),
  title: v.optional(v.string()),
  /** text: the words, shown with line breaks kept. image and video: the caption. */
  body: v.optional(v.string()),
  /** embed: the HTML. */
  html: v.optional(v.string()),
  /** embed: a fixed height in pixels. Without it the frame takes the height its document reports. */
  height: v.optional(v.number()),
  /** image: the stored file. */
  image: v.optional(v.id("_storage")),
  /** video: its page on YouTube or Vimeo. */
  url: v.optional(v.string()),
  /** Above or below the leaderboard; below by default. */
  placement: v.optional(v.union(v.literal("above"), v.literal("below"))),
  /** Shown only to the benchmark's creators while signed in, to check a block before visitors see it. */
  hidden: v.optional(v.boolean()),
});
export type BenchmarkBlock = Infer<typeof benchmarkBlock>;
/** A link under a benchmark's title, added by its creator. */
export const benchmarkLink = v.object({ label: v.string(), url: v.string() });
export type BenchmarkLink = Infer<typeof benchmarkLink>;

/** Webhooks (`webhooks.ts`): what one may be told about, and one thing that changed. The meanings are in `webhookRules.ts`. */
export const webhookEvent = v.union(
  v.literal("benchmark.added"),
  v.literal("model.added"),
  v.literal("leader.changed"),
  v.literal("benchmark.updated"),
  v.literal("score.added"),
  v.literal("score.changed"),
);
/** One answer of the API a webhook follows (`watchRules.ts`). */
export const webhookWatch = v.object({
  key: v.string(),
  fields: v.optional(v.array(v.string())),
  above: v.optional(v.number()),
  below: v.optional(v.number()),
});
const value = v.union(v.string(), v.number(), v.boolean(), v.null());
export const fieldChange = v.object({ field: v.string(), before: value, after: value });
export const webhook = v.object({
  url: v.string(),
  host: v.string(),
  /** Signs each message and is the key to manage the webhook, so it is stored as it is. */ secret: v.string(),
  /** A hash of the address that made it, for the limits. */ sender: v.string(),
  events: v.array(webhookEvent),
  benchmarks: v.optional(v.array(v.string())),
  models: v.optional(v.array(v.string())),
  labs: v.optional(v.array(v.string())),
  categories: v.optional(v.array(v.string())),
  top: v.optional(v.number()),
  watch: v.optional(v.array(webhookWatch)),
  /** `failed`: its address never took the first test message. Nobody can see that one or a `removed` one, and both go after a day. */
  status: v.union(v.literal("active"), v.literal("paused"), v.literal("failed"), v.literal("removed")),
  createdAt: v.number(),
  testedAt: v.optional(v.number()),
  removedAt: v.optional(v.number()),
  last: v.optional(v.object({ at: v.number(), ok: v.boolean(), status: v.number() })),
  failingSince: v.optional(v.number()),
});
export const webhookChange = v.object({
  event: webhookEvent,
  benchmark: v.optional(v.string()),
  benchmarkName: v.optional(v.string()),
  categories: v.optional(v.array(v.string())),
  version: v.optional(v.string()),
  model: v.optional(v.string()),
  modelName: v.optional(v.string()),
  lab: v.optional(v.string()),
  effort: v.optional(v.string()),
  harness: v.optional(v.string()),
  score: v.optional(v.number()),
  previousScore: v.optional(v.number()),
  place: v.optional(v.number()),
  previousModel: v.optional(v.string()),
  previousLab: v.optional(v.string()),
});
