import { v, type Infer } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  action,
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type QueryCtx,
} from "./_generated/server";
import { sha256 } from "./agentToken";
import { tokenMatches } from "./requestRules";
import { fieldChange, webhook } from "./validators";
import {
  ALL_WATCHES,
  addressOf,
  diffFields,
  flatten,
  matcher,
  MAX_ANSWER_BYTES,
  SENDER_WATCHES,
  shownWatch,
  targetOf,
  watched,
  type FieldChange,
  type Watch,
} from "./watchRules";
import {
  cleanHook,
  DAILY_HOOKS,
  diffBoard,
  HOST_CAP,
  inOrder,
  MAX_STORED,
  newSecret,
  PAUSE_AFTER_MS,
  RETRY_MS,
  SENDER_ACTIVE,
  SENDER_DAILY,
  signed,
  TEST_WAIT_MS,
  wants,
  webhookBody,
  type Change,
  type ScoreRow,
} from "./webhookRules";

/**
 * Webhooks: a POST to anyone who asked, when the published data changes, so they need not poll `/api/v1`.
 *
 * Every two minutes `check` reads the public API's `/status`. When its version is new, it fetches the benchmarks whose own version
 * changed, works out what is different (`diffBoard`), stores that as one event, and sends it to each webhook it matches. Reading our own
 * public API keeps this apart from the scrape job, and a message can never name data a reader cannot fetch yet.
 * `look` does the same for watches: any answer of the API somebody follows is read once per publish, however many webhooks follow it.
 * The routes are `src/app/api/v1/webhooks`; the rules and limits are in `webhookRules.ts`.
 */
const API = () => `${process.env.PRIORS_SITE_URL ?? "https://mypriors.com"}/api/v1`;
const AGENT = "Priors-Webhooks/1.0 (+https://mypriors.com/webhooks)";
const DAY_MS = 86_400_000;
const PAGES_AT_ONCE = 8,
  PAGES_PER_WRITE = 100,
  VERSIONS_KEPT = 30,
  ANSWERS_AT_ONCE = 6,
  WATCH_AGAIN_MS = 3_600_000;

// ---- what changed

const page = v.object({
  id: v.string(),
  name: v.string(),
  version: v.string(),
  categories: v.optional(v.array(v.string())),
  rows: v.array(
    v.object({
      model: v.string(),
      name: v.optional(v.string()),
      lab: v.optional(v.string()),
      effort: v.optional(v.string()),
      harness: v.optional(v.string()),
      score: v.number(),
      estimated: v.optional(v.boolean()),
    }),
  ),
});
type Page = Infer<typeof page>;

export const state = internalQuery({ args: {}, handler: (ctx) => ctx.db.query("webhookState").first() });

/** Stores what the API says now and, once a first full copy is in, records and sends what is different. `done` is the last write for this version. */
export const apply = internalMutation({
  args: {
    date: v.string(),
    version: v.string(),
    pages: v.array(page),
    models: v.array(v.object({ id: v.string(), name: v.string(), lab: v.optional(v.string()) })),
    done: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, { date, version, pages, models, done }) => {
    const was = await ctx.db.query("webhookState").first(),
      ready = was?.ready ?? false,
      boards = new Map(was?.boards.map((b) => [b.id, b.version])),
      known = new Set(was?.models),
      changes: Change[] = [];
    for (const m of models) {
      if (known.has(m.id)) continue;
      known.add(m.id);
      changes.push({ event: "model.added", model: m.id, modelName: m.name, ...(m.lab && { lab: m.lab }) });
    }
    for (const p of pages) {
      const old = await ctx.db
        .query("webhookBoards")
        .withIndex("by_benchmark", (q) => q.eq("benchmarkId", p.id))
        .unique();
      const next = diffBoard(old ?? undefined, p);
      changes.push(...next.changes);
      if (old) await ctx.db.replace(old._id, { benchmarkId: p.id, ...next.board });
      else await ctx.db.insert("webhookBoards", { benchmarkId: p.id, ...next.board });
      boards.set(p.id, p.version);
    }
    const now = {
      ready: ready || done,
      versions: done ? [version, ...(was?.versions ?? [])].slice(0, VERSIONS_KEPT) : (was?.versions ?? []),
      boards: [...boards].map(([id, version]) => ({ id, version })),
      models: [...known],
      checkedAt: Date.now(),
    };
    if (was) await ctx.db.replace(was._id, now);
    else await ctx.db.insert("webhookState", now);
    if (!ready || !changes.length) return null;
    const eventId = await ctx.db.insert("webhookEvents", {
      at: Date.now(),
      date,
      version,
      changes: inOrder(changes).slice(0, MAX_STORED),
      cut: Math.max(0, changes.length - MAX_STORED),
    });
    await ctx.scheduler.runAfter(0, internal.webhooks.fan, { eventId, cursor: null });
    return null;
  },
});

async function read<T>(path: string): Promise<T> {
  const res = await fetch(`${API()}${path}`, { headers: { "user-agent": AGENT } });
  if (!res.ok) throw new Error(`${path} answered ${res.status}`);
  return (await res.json()) as T;
}
interface Stamp {
  date: string;
  version: string;
  published?: string;
}

export const check = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx): Promise<null> => {
    if (process.env.WEBHOOKS_OFF) return null; // the dev deployment, except while testing
    const [status, was] = await Promise.all([
      read<Stamp>("/status"),
      ctx.runQuery(internal.webhooks.state, {}) as Promise<Doc<"webhookState"> | null>,
    ]);
    // A cached answer can briefly be older than one already handled, so any version seen lately counts as handled.
    if (was?.versions.includes(status.version)) return null;
    const [boards, models] = await Promise.all([
      read<Stamp & { benchmarks: { id: string; version: string; categories?: string[] }[] }>("/benchmarks"),
      read<Stamp & { models: { id: string; name: string; lab?: string }[] }>("/models"),
    ]);
    if (boards.version !== status.version || models.version !== status.version) return null; // mid-publish: next time
    const seen = new Map(was?.boards.map((b) => [b.id, b.version])),
      known = new Set(was?.models),
      todo = boards.benchmarks.filter((b) => seen.get(b.id) !== b.version),
      fresh = models.models.filter((m) => !known.has(m.id)).map(({ id, name, lab }) => ({ id, name, lab })),
      labs = new Map(models.models.map((m) => [m.id, m.lab])),
      pages: Page[] = [];
    let next = 0;
    await Promise.all(
      Array.from({ length: PAGES_AT_ONCE }, async () => {
        while (next < todo.length) {
          const want = todo[next++];
          const got = await read<{ id: string; name: string; version: string; scores: ScoreRow[] }>(
            `/benchmarks/${encodeURIComponent(want.id)}`,
          ).catch(() => null);
          if (got?.version !== want.version) continue; // an old copy, or an error: the next check asks again
          pages.push({
            id: got.id,
            name: got.name,
            version: got.version,
            categories: want.categories,
            rows: got.scores.map(({ model, name, effort, harness, score, estimated }) => ({
              model,
              name,
              lab: labs.get(model),
              effort,
              harness,
              score,
              estimated,
            })),
          });
        }
      }),
    );
    const { date, version } = status,
      all = pages.length === todo.length;
    for (let i = 0; i === 0 || i < pages.length; i += PAGES_PER_WRITE)
      await ctx.runMutation(internal.webhooks.apply, {
        date,
        version,
        pages: pages.slice(i, i + PAGES_PER_WRITE),
        models: i ? [] : fresh,
        done: all && i + PAGES_PER_WRITE >= pages.length,
      });
    return null;
  },
});

// ---- watched answers

interface Answer {
  text: string;
  /** The publish it was made from. */ published?: string;
}
/** Reads one watched answer. `wrong` is an answer that will not get better by itself: a model or address that is gone. */
async function readAnswer(key: string): Promise<Answer | { wrong: string } | null> {
  const target = targetOf(key),
    stop = new AbortController(),
    timer = setTimeout(() => stop.abort(), 30_000),
    // `addressOf` names the public site; the dev deployment reads its own.
    url = addressOf(key).replace("https://mypriors.com/api/v1", API()),
    headers = { "user-agent": AGENT };
  try {
    const res = await fetch(
      url,
      "path" in target
        ? { headers, signal: stop.signal }
        : {
            ...{ method: "POST", signal: stop.signal, body: JSON.stringify(target.args) },
            headers: { ...headers, "content-type": "application/json" },
          },
    );
    if (res.status >= 500 || res.status === 429) return null;
    const text = await res.text();
    if (!res.ok) {
      const said = (() => {
        try {
          return (JSON.parse(text) as { error?: string }).error;
        } catch {
          return undefined;
        }
      })();
      return { wrong: (said ?? `It answered ${res.status}.`).slice(0, 300) };
    }
    if (new TextEncoder().encode(text).length > MAX_ANSWER_BYTES)
      return { wrong: "That answer is too big to watch. Ask for a smaller one." };
    JSON.parse(text);
    return { text, published: res.headers.get("x-priors-published") ?? undefined };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
const fieldsIn = (key: string, text: string) => flatten(JSON.parse(text), key === "/api/v1/status");

const rowOf = (ctx: QueryCtx, key: string) =>
  ctx.db
    .query("webhookWatches")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();
const copyOf = (ctx: QueryCtx, watchId: Id<"webhookWatches">) =>
  ctx.db
    .query("webhookCopies")
    .withIndex("by_watch", (q) => q.eq("watchId", watchId))
    .unique();

/** Every answer an active webhook follows, with what each of them wants from it. */
export const wanted = internalQuery({
  args: {},
  handler: async (ctx) => {
    const byKey = new Map<string, Watch[]>();
    for await (const h of ctx.db.query("webhooks").withIndex("by_status", (q) => q.eq("status", "active")))
      for (const w of h.watch ?? []) byKey.set(w.key, [...(byKey.get(w.key) ?? []), w]);
    return await Promise.all(
      [...byKey].map(async ([key, watches]) => {
        const row = await rowOf(ctx, key);
        return { key, watches, published: row?.published, checkedAt: row?.checkedAt };
      }),
    );
  },
});
export const copy = internalQuery({
  args: { key: v.string() },
  handler: async (ctx, { key }): Promise<string | null> => {
    const row = await rowOf(ctx, key);
    return (row && (await copyOf(ctx, row._id))?.text) ?? null;
  },
});

/** Records a read, and what changed in it as an event of its own. */
export const saw = internalMutation({
  args: {
    key: v.string(),
    published: v.string(),
    text: v.optional(v.string()),
    error: v.optional(v.string()),
    event: v.optional(
      v.object({ date: v.string(), version: v.string(), fields: v.array(fieldChange), cut: v.number() }),
    ),
  },
  returns: v.null(),
  handler: async (ctx, { key, published, text, error, event }) => {
    const at = Date.now(),
      was = await rowOf(ctx, key),
      now = { key, published, checkedAt: at, ...(error && { error }) };
    if (was) await ctx.db.replace(was._id, now);
    const watchId = was?._id ?? (await ctx.db.insert("webhookWatches", now));
    if (text !== undefined) {
      const old = await copyOf(ctx, watchId);
      if (old) await ctx.db.patch(old._id, { text });
      else await ctx.db.insert("webhookCopies", { watchId, text });
    }
    if (event) {
      const eventId = await ctx.db.insert("webhookEvents", { at, ...event, changes: [], watch: key });
      await ctx.scheduler.runAfter(0, internal.webhooks.fan, { eventId, cursor: null });
    }
    return null;
  },
});

/** As many changes as one stored event can hold (Convex keeps a row under a megabyte). */
function fitting(fields: FieldChange[]) {
  let room = 700_000;
  const n = fields.findIndex((f) => (room -= JSON.stringify(f).length * 1.2) < 0);
  return n < 0 ? { fields, cut: 0 } : { fields: fields.slice(0, n), cut: fields.length - n };
}

/**
 * Reads the watched answers again after a publish, and every hour besides, because a deploy or an edited page can change one too. An
 * answer made before the newest publish is a cached copy on its way out: it is left for the next look.
 */
export const look = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx): Promise<null> => {
    if (process.env.WEBHOOKS_OFF) return null;
    const all: { key: string; watches: Watch[]; published?: string; checkedAt?: number }[] = await ctx.runQuery(
      internal.webhooks.wanted,
      {},
    );
    if (!all.length) return null;
    const { date, version, published = "" } = await read<Stamp>("/status"),
      due = all.filter(
        (w) =>
          (w.published ?? "") <= published &&
          (w.published !== published || Date.now() - (w.checkedAt ?? 0) >= WATCH_AGAIN_MS),
      );
    let next = 0;
    await Promise.all(
      Array.from({ length: ANSWERS_AT_ONCE }, async () => {
        while (next < due.length) {
          const { key, watches } = due[next++],
            got = await readAnswer(key);
          if (!got) continue;
          if ("wrong" in got) {
            await ctx.runMutation(internal.webhooks.saw, { key, published, error: got.wrong });
            continue;
          }
          if ((got.published ?? published) < published) continue;
          const old: string | null = await ctx.runQuery(internal.webhooks.copy, { key }),
            changes =
              old === null || old === got.text
                ? []
                : watched(diffFields(fieldsIn(key, old), fieldsIn(key, got.text)), watches);
          await ctx.runMutation(internal.webhooks.saw, {
            key,
            published: got.published ?? published,
            ...(old !== got.text && { text: got.text }),
            ...(changes.length && { event: { date, version, ...fitting(changes) } }),
          });
        }
      }),
    );
    return null;
  },
});

// ---- sending

const eventOf = (e: Doc<"webhookEvents">) => ({ ...e, id: `evt_${e._id}` });

export const fan = internalMutation({
  args: { eventId: v.id("webhookEvents"), cursor: v.union(v.string(), v.null()) },
  returns: v.null(),
  handler: async (ctx, { eventId, cursor }) => {
    const event = await ctx.db.get(eventId);
    if (!event) return null;
    const hooks = await ctx.db
      .query("webhooks")
      .withIndex("by_status", (q) => q.eq("status", "active"))
      .paginate({ cursor, numItems: 200 });
    for (const h of hooks.page)
      if (wants(event, h))
        await ctx.scheduler.runAfter(0, internal.webhooks.send, { hookId: h._id, eventId, attempt: 0 });
    if (!hooks.isDone)
      await ctx.scheduler.runAfter(0, internal.webhooks.fan, { eventId, cursor: hooks.continueCursor });
    return null;
  },
});

export const outgoing = internalQuery({
  args: { hookId: v.id("webhooks"), eventId: v.id("webhookEvents") },
  handler: async (ctx, { hookId, eventId }) => {
    const [hook, event] = await Promise.all([ctx.db.get(hookId), ctx.db.get(eventId)]);
    return hook?.status === "active" && event ? { hook, event } : null;
  },
});

/** One POST. Answers the status code, or 0 when nobody answered in 10 seconds. The answer's body is never read, and a redirect is not followed. */
async function post(url: string, secret: string, body: { id: string }): Promise<number> {
  const text = JSON.stringify(body),
    stop = new AbortController(),
    timer = setTimeout(() => stop.abort(), 10_000);
  try {
    const res = await fetch(url, {
      method: "POST",
      redirect: "manual",
      signal: stop.signal,
      headers: {
        "content-type": "application/json",
        "user-agent": AGENT,
        ...(await signed(secret, body.id, Date.now(), text)),
      },
      body: text,
    });
    return res.status;
  } catch {
    return 0;
  } finally {
    clearTimeout(timer);
  }
}
/** A removed webhook: its row stays a day, so making and removing them in a loop still meets the daily limits. `sweep` then deletes it. */
const gone = () => ({ status: "removed" as const, removedAt: Date.now() });
const taken = (status: number) => status >= 200 && status < 300;

export const send = internalAction({
  args: { hookId: v.id("webhooks"), eventId: v.id("webhookEvents"), attempt: v.number() },
  returns: v.null(),
  handler: async (ctx, { hookId, eventId, attempt }): Promise<null> => {
    const out: { hook: Doc<"webhooks">; event: Doc<"webhookEvents"> } | null = await ctx.runQuery(
      internal.webhooks.outgoing,
      { hookId, eventId },
    );
    if (!out) return null;
    const status = await post(out.hook.url, out.hook.secret, webhookBody(eventOf(out.event), out.hook));
    await ctx.runMutation(internal.webhooks.sent, { hookId, eventId, attempt, status });
    return null;
  },
});

/** Records how a message went: tries again later, removes a webhook that answers 410 Gone, and pauses one that has failed for five days. */
export const sent = internalMutation({
  args: { hookId: v.id("webhooks"), eventId: v.id("webhookEvents"), attempt: v.number(), status: v.number() },
  returns: v.null(),
  handler: async (ctx, { hookId, eventId, attempt, status }) => {
    const hook = await ctx.db.get(hookId);
    if (!hook || hook.status === "removed") return null;
    if (status === 410) {
      await ctx.db.patch(hookId, gone());
      return null;
    }
    const at = Date.now(),
      ok = taken(status),
      failingSince = ok ? undefined : (hook.failingSince ?? at),
      paused = !ok && at - failingSince! > PAUSE_AFTER_MS;
    await ctx.db.patch(hookId, {
      last: { at, ok, status },
      failingSince,
      ...(paused && { status: "paused" as const }),
    });
    if (!ok && !paused && attempt < RETRY_MS.length)
      await ctx.scheduler.runAfter(RETRY_MS[attempt], internal.webhooks.send, {
        hookId,
        eventId,
        attempt: attempt + 1,
      });
    return null;
  },
});

// ---- making and managing one

const shown = (h: Doc<"webhooks">) => ({
  id: h._id as string,
  url: h.url,
  events: h.events,
  ...(h.benchmarks && { benchmarks: h.benchmarks }),
  ...(h.models && { models: h.models }),
  ...(h.labs && { labs: h.labs }),
  ...(h.categories && { categories: h.categories }),
  ...(h.top && { top: h.top }),
  ...(h.watch && { watch: h.watch.map(shownWatch) }),
  status: h.status,
  created: new Date(h.createdAt).toISOString(),
  ...(h.last && { lastDelivery: { ...h.last, at: new Date(h.last.at).toISOString() } }),
  ...(h.failingSince && { failingSince: new Date(h.failingSince).toISOString() }),
});
type Shown = ReturnType<typeof shown>;
const refusal = (status: number, error: string) => ({ ok: false as const, status, error });
type Refusal = ReturnType<typeof refusal>;

/** Takes a place before the test message goes out, so a failed try counts against the daily limits too. */
export const reserve = internalMutation({
  args: {
    ...webhook.pick("url", "host", "secret", "sender", "events").fields,
    ...webhook.pick("benchmarks", "models", "labs", "categories", "top", "watch").fields,
  },
  returns: v.union(v.object({ id: v.id("webhooks") }), v.object({ error: v.string() })),
  handler: async (ctx, hook) => {
    const now = Date.now(),
      since = now - DAY_MS;
    const mine = await ctx.db
      .query("webhooks")
      .withIndex("by_sender", (q) => q.eq("sender", hook.sender))
      .take(500);
    if (mine.filter((h) => h.status === "active").length >= SENDER_ACTIVE)
      return { error: `You have ${SENDER_ACTIVE} webhooks, the most from one address. Delete one first.` };
    if (mine.filter((h) => h.createdAt > since).length >= SENDER_DAILY)
      return { error: "Too many new webhooks from this address today. Try again tomorrow." };
    const keys = new Set(hook.watch?.map((w) => w.key));
    if (keys.size) {
      const held = new Set(mine.filter((h) => h.status === "active").flatMap((h) => h.watch?.map((w) => w.key) ?? []));
      if (new Set([...held, ...keys]).size > SENDER_WATCHES)
        return {
          error: `You watch ${held.size} addresses, and ${SENDER_WATCHES} is the most. Remove a webhook first.`,
        };
      const known = new Set((await ctx.db.query("webhookWatches").take(ALL_WATCHES + 1)).map((w) => w.key));
      if (known.size + [...keys].filter((k) => !known.has(k)).length > ALL_WATCHES)
        return { error: "No more new addresses can be watched right now. Try again tomorrow, or use events." };
    }
    const there = await ctx.db
      .query("webhooks")
      .withIndex("by_host", (q) => q.eq("host", hook.host))
      .take(HOST_CAP + DAILY_HOOKS * 2);
    if (there.filter((h) => h.status === "active" || h.status === "paused").length >= HOST_CAP)
      return { error: `${hook.host} has the most webhooks one host may have.` };
    const day = await ctx.db
      .query("webhooks")
      .withIndex("by_created", (q) => q.gt("createdAt", since))
      .take(DAILY_HOOKS);
    if (day.length >= DAILY_HOOKS) return { error: "Too many new webhooks today. Try again tomorrow." };
    return { id: await ctx.db.insert("webhooks", { ...hook, status: "failed", createdAt: now }) };
  },
});

export const settle = internalMutation({
  args: { id: v.id("webhooks"), status: v.number() },
  handler: async (ctx, { id, status }): Promise<Shown | null> => {
    const hook = await ctx.db.get(id);
    // Removed while its test message was on the way: it stays removed.
    if (!hook || hook.status === "removed") return null;
    const ok = taken(status);
    await ctx.db.patch(id, {
      last: { at: Date.now(), ok, status },
      ...(ok && { status: "active" as const, failingSince: undefined }),
    });
    return shown((await ctx.db.get(id))!);
  },
});

const ping = () => ({
  type: "ping",
  id: `ping_${crypto.randomUUID()}`,
  timestamp: new Date().toISOString(),
  changes: [],
});
const unanswered = (status: number) =>
  status
    ? `Your address answered ${status} to a test message. It has to answer 2xx.`
    : "Your address did not answer a test message within 10 seconds.";

/** What a watch covers at the moment, so a mistyped field shows up as 0 matches right away. */
type Watching = ReturnType<typeof shownWatch> & {
  matches: number;
  examples: { field: string; value: FieldChange["after"] }[];
};

/** Called by the site's route only (`secret`), which knows the caller's IP address. The webhook is on once its address takes a test message. */
export const create = action({
  args: { secret: v.string(), sender: v.string(), hook: v.any() },
  handler: async (
    ctx,
    { secret, sender, hook },
  ): Promise<{ ok: true; webhook: Omit<Shown, "watch"> & { watch?: Watching[]; secret: string } } | Refusal> => {
    if (!tokenMatches(secret, process.env.AGENT_SERVER_SECRET)) return refusal(403, "Not allowed.");
    const clean = cleanHook(hook);
    if (!clean.ok) return refusal(400, clean.error);
    const key = newSecret();
    const place: { id: Id<"webhooks"> } | { error: string } = await ctx.runMutation(internal.webhooks.reserve, {
      url: clean.url,
      host: clean.host,
      secret: key,
      sender: await sha256(`webhook:${sender}`),
      ...clean.filters,
    });
    if ("error" in place) return refusal(429, place.error);
    const watching: Watching[] = [];
    for (const w of clean.filters.watch ?? []) {
      let text: string | null = await ctx.runQuery(internal.webhooks.copy, { key: w.key });
      if (text === null) {
        const got = await readAnswer(w.key);
        if (!got) return refusal(503, `${addressOf(w.key)} did not answer. Try again in a minute.`);
        if ("wrong" in got) return refusal(400, `Cannot watch ${addressOf(w.key)}: ${got.wrong}`);
        text = got.text;
        await ctx.runMutation(internal.webhooks.saw, { key: w.key, published: got.published ?? "", text });
      }
      const covers = matcher(w.fields),
        now = [...fieldsIn(w.key, text)].filter(([field]) => covers(field));
      watching.push({
        ...shownWatch(w),
        matches: now.length,
        examples: now.slice(0, 5).map(([field, value]) => ({ field, value })),
      });
    }
    const status = await post(clean.url, key, ping());
    const made: Shown | null = await ctx.runMutation(internal.webhooks.settle, { id: place.id, status });
    if (!taken(status) || !made) return refusal(400, unanswered(status));
    return { ok: true, webhook: { ...made, watch: watching.length ? watching : undefined, secret: key } };
  },
});

/** The webhook `id` names, for whoever holds its secret. One that never took its test message does not exist to anyone. */
async function owned(ctx: QueryCtx, id: string, secret: string) {
  const key = ctx.db.normalizeId("webhooks", id),
    hook = key && (await ctx.db.get(key));
  return hook && (hook.status === "active" || hook.status === "paused") && tokenMatches(secret, hook.secret)
    ? hook
    : null;
}
const mine = { id: v.string(), secret: v.string() };

export const get = query({
  args: mine,
  handler: async (ctx, { id, secret }): Promise<Shown | null> => {
    const hook = await owned(ctx, id, secret);
    if (!hook) return null;
    const now = shown(hook);
    if (!hook.watch) return now;
    // A watched model or address that is gone says so here.
    const rows = await Promise.all(hook.watch.map((w) => rowOf(ctx, w.key)));
    return {
      ...now,
      watch: hook.watch.map((w, i) => ({ ...shownWatch(w), ...(rows[i]?.error && { error: rows[i].error }) })),
    };
  },
});
export const remove = mutation({
  args: mine,
  returns: v.boolean(),
  handler: async (ctx, { id, secret }) => {
    const hook = await owned(ctx, id, secret);
    if (hook) await ctx.db.patch(hook._id, gone());
    return !!hook;
  },
});
export const startTest = internalMutation({
  args: mine,
  handler: async (ctx, { id, secret }): Promise<{ id: Id<"webhooks">; url: string } | { wait: true } | null> => {
    const hook = await owned(ctx, id, secret);
    if (!hook) return null;
    if (Date.now() - (hook.testedAt ?? 0) < TEST_WAIT_MS) return { wait: true };
    await ctx.db.patch(hook._id, { testedAt: Date.now() });
    return { id: hook._id, url: hook.url };
  },
});
/** Sends a test message. One that is taken turns a paused webhook back on. */
export const test = action({
  args: mine,
  handler: async (ctx, { id, secret }): Promise<{ ok: true; webhook: Shown } | Refusal> => {
    const hook: { id: Id<"webhooks">; url: string } | { wait: true } | null = await ctx.runMutation(
      internal.webhooks.startTest,
      { id, secret },
    );
    if (!hook) return refusal(404, "No webhook with that id and secret.");
    if ("wait" in hook) return refusal(429, "One test every 10 seconds.");
    const status = await post(hook.url, secret, ping());
    const now: Shown | null = await ctx.runMutation(internal.webhooks.settle, { id: hook.id, status });
    if (!now) return refusal(404, "No webhook with that id and secret.");
    return taken(status) ? { ok: true, webhook: now } : refusal(400, unanswered(status));
  },
});

/** Drops removed webhooks and addresses that never took a test message (a day on), webhooks paused for 60 days, and events nobody is still being told about. */
export const sweep = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const now = Date.now();
    for (const [status, age] of [
      ["failed", DAY_MS],
      ["removed", DAY_MS],
      ["paused", 60 * DAY_MS],
    ] as const) {
      const old = await ctx.db
        .query("webhooks")
        .withIndex("by_status", (q) => q.eq("status", status))
        .take(1000);
      for (const h of old) if (now - (h.removedAt ?? h.last?.at ?? h.createdAt) > age) await ctx.db.delete(h._id);
    }
    // Answers nobody follows any more. A paused webhook keeps its own: a test can turn it back on.
    const followed = new Set<string>();
    for (const status of ["active", "paused"] as const)
      for await (const h of ctx.db.query("webhooks").withIndex("by_status", (q) => q.eq("status", status)))
        for (const w of h.watch ?? []) followed.add(w.key);
    for (const w of await ctx.db.query("webhookWatches").collect()) {
      if (followed.has(w.key) || now - w.checkedAt < DAY_MS) continue;
      const old = await copyOf(ctx, w._id);
      if (old) await ctx.db.delete(old._id);
      await ctx.db.delete(w._id);
    }
    const events = await ctx.db
      .query("webhookEvents")
      .withIndex("by_at", (q) => q.lt("at", now - 7 * DAY_MS))
      .take(10);
    for (const e of events) await ctx.db.delete(e._id);
    if (events.length === 10) await ctx.scheduler.runAfter(0, internal.webhooks.sweep, {});
    return null;
  },
});
