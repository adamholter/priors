/** Pure rules for webhooks (`webhooks.ts`), shared with the API routes and the tests. No Convex imports. */
import {
  addressOf,
  cleanWatch,
  MAX_CHANGES,
  MAX_WATCH_TEXT,
  MAX_WATCHES,
  shownWatch,
  watched,
  type FieldChange,
  type Watch,
} from "./watchRules";

export const WEBHOOK_EVENTS = [
  "benchmark.added",
  "model.added",
  "leader.changed",
  "benchmark.updated",
  "score.added",
  "score.changed",
] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

/** One thing that changed. `webhookBody` adds the address of its JSON. */
export interface Change {
  event: WebhookEvent;
  benchmark?: string;
  benchmarkName?: string;
  categories?: string[];
  /** The benchmark's new version, on benchmark events. */ version?: string;
  model?: string;
  modelName?: string;
  lab?: string;
  effort?: string;
  harness?: string;
  score?: number;
  previousScore?: number;
  /** Where the result puts the model among every model on the benchmark, 1 being first. */ place?: number;
  previousModel?: string;
  previousLab?: string;
}
export interface Filters {
  events: WebhookEvent[];
  benchmarks?: string[];
  models?: string[];
  /** Lab ids, such as "anthropic". */ labs?: string[];
  categories?: string[];
  /** Only results that place this high. */ top?: number;
  /** Answers of the API to follow, field by field (`watchRules.ts`). */ watch?: Watch[];
}
export interface ScoreRow {
  model: string;
  name?: string;
  lab?: string;
  effort?: string;
  harness?: string;
  score: number;
  estimated?: boolean;
}
/** What is remembered of a benchmark: its leader and the last score seen for each entry. */
export interface Board {
  leader?: string;
  scores: { k: string; s: number }[];
}

export const MAX_FILTER_IDS = 200,
  MAX_HOOK_URL = 500,
  /** Changes kept per publish and sent per message; a message says how many it left out. */
  MAX_STORED = 2000,
  MAX_SENT = 1000,
  SENDER_ACTIVE = 20,
  SENDER_DAILY = 30,
  HOST_CAP = 200,
  DAILY_HOOKS = 500,
  TEST_WAIT_MS = 10_000,
  PAUSE_AFTER_MS = 5 * 86_400_000;
/** The waits before each new try of a message nobody took. */
export const RETRY_MS = [60_000, 600_000, 3_600_000, 6 * 3_600_000, 24 * 3_600_000];

/**
 * An address a message may go to: https on its usual port, a public domain name, and not this site. A public name can still point at a
 * private address, but messages leave from Convex's servers, which share no network with anything of ours.
 */
export function hookUrl(raw: unknown): URL | null {
  if (typeof raw !== "string" || !raw || raw.length > MAX_HOOK_URL || !URL.canParse(raw)) return null;
  const url = new URL(raw),
    host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (url.protocol !== "https:" || url.port || url.username || url.password) return null;
  // The last label must be letters, which no IP address has.
  if (!/^([a-z0-9_]([a-z0-9_-]*[a-z0-9])?\.)+(xn--[a-z0-9-]+|[a-z]{2,})$/.test(host)) return null;
  if (/(^|\.)(localhost|local|localdomain|internal|intranet|lan|home|corp|arpa|test|invalid|example)$/.test(host))
    return null;
  if (/(^|\.)mypriors\.com$/.test(host)) return null;
  url.hash = "";
  return url;
}

const ids = (raw: unknown): string[] | null =>
  Array.isArray(raw) &&
  raw.length > 0 &&
  raw.length <= MAX_FILTER_IDS &&
  raw.every((x) => typeof x === "string" && x.length > 0 && x.length <= 160)
    ? [...new Set(raw as string[])]
    : null;

export type CleanHook = { ok: true; url: string; host: string; filters: Filters } | { ok: false; error: string };
export function cleanHook(raw: unknown): CleanHook {
  const no = (error: string): CleanHook => ({ ok: false, error });
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return no('Send JSON like {"url": "https://..."}.');
  const input = raw as Record<string, unknown>,
    known = ["url", "events", "benchmarks", "models", "labs", "categories", "top", "watch"],
    extra = Object.keys(input).find((k) => !known.includes(k));
  if (extra) return no(`Unknown field "${extra.slice(0, 60)}". Fields: ${known.join(", ")}.`);
  const url = hookUrl(input.url);
  if (!url) return no("url must be a public https address on the usual port, up to 500 characters.");
  let watch: Watch[] | undefined;
  if (input.watch !== undefined) {
    const list = Array.isArray(input.watch) ? input.watch : [input.watch];
    if (!list.length || list.length > MAX_WATCHES) return no(`watch must be a list of 1 to ${MAX_WATCHES}.`);
    watch = [];
    for (const w of list) {
      const one = cleanWatch(w);
      if (!one.ok) return no(one.error);
      if (!watch.some((x) => JSON.stringify(x) === JSON.stringify(one.watch))) watch.push(one.watch);
    }
    if (JSON.stringify(watch).length > MAX_WATCH_TEXT)
      return no(`That is too much to watch in one webhook. The most is ${MAX_WATCH_TEXT} characters.`);
  }
  // Someone who only names what to watch gets only that.
  let events: WebhookEvent[] = watch && input.events === undefined ? [] : [...WEBHOOK_EVENTS];
  if (input.events !== undefined) {
    const asked = ids(input.events);
    if (!asked || !asked.every((e) => (WEBHOOK_EVENTS as readonly string[]).includes(e)))
      return no(`events must be a list of: ${WEBHOOK_EVENTS.join(", ")}.`);
    events = asked as WebhookEvent[];
  }
  const filters: Filters = { events, ...(watch && { watch }) };
  for (const kind of ["benchmarks", "models", "labs", "categories"] as const) {
    if (input[kind] === undefined) continue;
    const list = ids(input[kind]);
    if (!list) return no(`${kind} must be a list of 1 to ${MAX_FILTER_IDS} ids.`);
    filters[kind] = list;
  }
  if (input.top !== undefined) {
    if (typeof input.top !== "number" || !Number.isInteger(input.top) || input.top < 1)
      return no("top must be a whole number from 1.");
    filters.top = input.top;
  }
  const { benchmarks, models, labs, categories, top } = filters;
  if (!events.length)
    return benchmarks || models || labs || categories || top
      ? no("benchmarks, models, labs, categories and top narrow events. Add events, or put fields in the watch.")
      : { ok: true, url: url.href, host: url.hostname, filters };
  // A filter only keeps changes that name one of its ids, so some pairs could never send anything.
  const can = events.some(
    (e) =>
      (!(benchmarks || categories || top) || e !== "model.added") &&
      (!(models || labs || top) || !e.startsWith("benchmark.")),
  );
  if (!can)
    return no(
      "Those events never match those filters: model.added has no benchmark or place, benchmark.* has no model, lab or place.",
    );
  return { ok: true, url: url.href, host: url.hostname, filters };
}

const keyOf = (r: ScoreRow) => `${r.model}|${r.effort ?? ""}|${r.harness ?? ""}`;
const LIST_ORDER = new Map<string, number>(WEBHOOK_EVENTS.map((e, i) => [e, i]));

/**
 * What changed on one benchmark since `before` (absent: a new benchmark), and what to remember. `rows` come best first. A score
 * that disappears stays remembered, so a publisher's bad hour does not announce the same results again when they return.
 */
export function diffBoard(
  before: Board | undefined,
  page: { id: string; name: string; version: string; categories?: string[]; rows: ScoreRow[] },
): { changes: Change[]; board: Board } {
  const about = {
      benchmark: page.id,
      benchmarkName: page.name,
      ...(page.categories && { categories: page.categories }),
    },
    top = page.rows.find((r) => !r.estimated),
    now = new Map<string, ScoreRow>();
  for (const r of page.rows) if (!now.has(keyOf(r))) now.set(keyOf(r), r);
  const seen = new Map(before?.scores.map((x) => [x.k, x.s])),
    // Models tied for first keep the leader that was there.
    leads =
      before?.leader && page.rows.some((r) => r.model === before.leader && !r.estimated && r.score === top?.score),
    leader = leads ? before.leader : (top?.model ?? before?.leader),
    changes: Change[] = [];
  // Each model's best measured score, best first. A result's place is one more than the models that beat it, so ties share it.
  const best = new Map<string, number>();
  for (const r of page.rows) if (!r.estimated && !best.has(r.model)) best.set(r.model, r.score);
  const order = [...new Set(page.rows.map((r) => r.score))],
    rankOf = new Map(order.map((score, i) => [score, i])),
    placeOf = (r: ScoreRow) =>
      1 + [...best].filter(([model, score]) => model !== r.model && rankOf.get(score)! < rankOf.get(r.score)!).length;
  if (!before) changes.push({ event: "benchmark.added", ...about, version: page.version });
  else {
    const lost = page.rows.find((r) => r.model === before.leader);
    changes.push({ event: "benchmark.updated", ...about, version: page.version });
    if (top && before.leader && leader !== before.leader)
      changes.push({
        event: "leader.changed",
        ...about,
        model: top.model,
        ...(top.name && { modelName: top.name }),
        ...(top.lab && { lab: top.lab }),
        score: top.score,
        place: 1,
        previousModel: before.leader,
        ...(lost?.lab && { previousLab: lost.lab }),
      });
    for (const [k, r] of now) {
      const was = seen.get(k);
      if (was === r.score) continue;
      changes.push({
        event: was === undefined ? "score.added" : "score.changed",
        ...about,
        model: r.model,
        ...(r.name && { modelName: r.name }),
        ...(r.lab && { lab: r.lab }),
        ...(r.effort && { effort: r.effort }),
        ...(r.harness && { harness: r.harness }),
        score: r.score,
        ...(was !== undefined && { previousScore: was }),
        ...(!r.estimated && { place: placeOf(r) }),
      });
    }
  }
  for (const [k, r] of now) seen.set(k, r.score);
  return { changes, board: { ...(leader && { leader }), scores: [...seen].map(([k, s]) => ({ k, s })) } };
}

/** The rare events first, so a cut never drops them. */
export const inOrder = (changes: Change[]) =>
  [...changes].sort((a, b) => LIST_ORDER.get(a.event)! - LIST_ORDER.get(b.event)!);

export const matching = (changes: Change[], f: Filters) => {
  const events = new Set(f.events),
    boards = f.benchmarks && new Set(f.benchmarks),
    models = f.models && new Set(f.models),
    labs = f.labs && new Set(f.labs),
    categories = f.categories && new Set(f.categories);
  return changes.filter(
    (c) =>
      events.has(c.event) &&
      (!boards || boards.has(c.benchmark ?? "")) &&
      (!models || models.has(c.model ?? "") || models.has(c.previousModel ?? "")) &&
      (!labs || labs.has(c.lab ?? "") || labs.has(c.previousLab ?? "")) &&
      (!categories || !!c.categories?.some((x) => categories.has(x))) &&
      (!f.top || (c.place ?? Infinity) <= f.top),
  );
};

const API = "https://mypriors.com/api/v1";
/** What a publish changed: benchmarks, models and scores, or (with `watch`, the key of a watch) the fields of one answer. */
export interface HookEvent {
  id: string;
  at: number;
  date: string;
  version: string;
  changes: Change[];
  cut: number;
  watch?: string;
  fields?: FieldChange[];
}
const watchesOf = (event: Pick<HookEvent, "watch">, f: Filters) => f.watch?.filter((w) => w.key === event.watch) ?? [];
/** Whether this event has anything for a webhook. */
export const wants = (event: Pick<HookEvent, "changes" | "watch" | "fields">, f: Filters) =>
  event.watch === undefined
    ? matching(event.changes, f).length > 0
    : watched(event.fields ?? [], watchesOf(event, f)).length > 0;

export function webhookBody(event: HookEvent, f: Filters) {
  if (event.watch !== undefined) {
    const mine = watchesOf(event, f),
      all = watched(event.fields ?? [], mine),
      more = Math.max(0, all.length - MAX_CHANGES) + event.cut,
      { fields: _, above: __, below: ___, ...watch } = shownWatch({ key: event.watch });
    return {
      type: "watch.changed",
      id: event.id,
      timestamp: new Date(event.at).toISOString(),
      date: event.date,
      version: event.version,
      watch,
      url: addressOf(event.watch),
      changes: all.slice(0, MAX_CHANGES),
      ...(more && { more }),
    };
  }
  const all = matching(event.changes, f),
    more = Math.max(0, all.length - MAX_SENT) + event.cut;
  return {
    type: "data.changed",
    id: event.id,
    timestamp: new Date(event.at).toISOString(),
    date: event.date,
    version: event.version,
    changes: all.slice(0, MAX_SENT).map((c) => ({
      ...c,
      url: c.benchmark
        ? `${API}/benchmarks/${encodeURIComponent(c.benchmark)}`
        : `${API}/models/${encodeURIComponent(c.model ?? "")}`,
    })),
    ...(more && { more }),
  };
}

const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
export const SECRET_PREFIX = "whsec_";
export const newSecret = () => SECRET_PREFIX + base64(crypto.getRandomValues(new Uint8Array(32)));
/** The headers of the Standard Webhooks format (standardwebhooks.com), which has a library for most languages. */
export async function signed(secret: string, id: string, at: number, body: string): Promise<Record<string, string>> {
  const raw = Uint8Array.from(atob(secret.slice(SECRET_PREFIX.length)), (c) => c.charCodeAt(0)),
    ts = String(Math.floor(at / 1000)),
    key = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]),
    mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${ts}.${body}`));
  return { "webhook-id": id, "webhook-timestamp": ts, "webhook-signature": `v1,${base64(new Uint8Array(mac))}` };
}
