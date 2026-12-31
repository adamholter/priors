/**
 * Pure rules for watches: a webhook that follows one answer of the API and is told which of its fields changed. Used by `webhooks.ts`,
 * the API routes and the tests. No Convex imports.
 *
 * A field has an address, its keys joined with "/": `companies/openai/plans/ChatGPT Plus/feeUsd`. A row of a list is named by its own
 * id, not its number, so a new row at the top never reads as a change to every other row.
 */

/** One answer to follow, and which of its changes to send. `key` names the answer: webhooks that watch the same one share a single read. */
export interface Watch {
  key: string;
  fields?: string[];
  above?: number;
  below?: number;
}
export type Value = string | number | boolean | null;
/** `before` or `after` is null when the field was not there. */
export interface FieldChange {
  field: string;
  before: Value;
  after: Value;
}

export const MAX_WATCHES = 20,
  MAX_FIELDS = 50,
  /** Characters in all the watches of one webhook. */
  MAX_WATCH_TEXT = 8000,
  /** Different answers one address may have us read, and everyone together. */
  SENDER_WATCHES = 60,
  ALL_WATCHES = 500,
  MAX_ANSWER_BYTES = 900_000,
  MAX_CHANGES = 1000,
  MAX_VALUE = 400;
const MAX_KEY = 1500,
  MAX_STEPS = 20,
  MAX_PATTERN = 300,
  SITE = "https://mypriors.com";

/** Tools that only read and answer quickly. */
export const WATCH_TOOLS = [
  "rank_models",
  "pareto_frontier",
  "query_data",
  "compare_models",
  "explain_model",
  "find_benchmarks",
  "get_model",
  "get_benchmark",
  "get_page",
  "list_models",
  "list_benchmarks",
] as const;
const PAGES =
  /^\/api\/(v1\/(status|benchmarks|models|top|places|subsidies)|v1\/(benchmarks|models)\/[^/]+|plan-prices)$/;

/** The answer a watch names: a GET address, or a tool with its arguments. */
export type Target = { path: string } | { tool: string; args: object };
export const targetOf = (key: string): Target =>
  key.startsWith("/")
    ? { path: key }
    : { tool: key.slice(0, key.indexOf(" ")), args: JSON.parse(key.slice(key.indexOf(" ") + 1)) };
export const addressOf = (key: string) => {
  const t = targetOf(key);
  return SITE + ("path" in t ? t.path : `/api/tools/${t.tool}`);
};

/** Keys in order, so the same arguments written another way are the same watch. */
const sorted = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(sorted)
    : v && typeof v === "object"
      ? Object.fromEntries(
          Object.entries(v)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([k, x]) => [k, sorted(x)]),
        )
      : v;

function pathKey(raw: string): string | null {
  // "/top?topic=coding" is short for the full address.
  const short = raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/api/") ? `/api/v1${raw}` : raw;
  if (!URL.canParse(short, SITE)) return null;
  const url = new URL(short, SITE);
  if (url.origin !== SITE || !PAGES.test(url.pathname) || url.searchParams.has("format")) return null;
  // Only these two take parameters. In order, so one question is one watch.
  if (url.search && !/\/(top|places)$/.test(url.pathname)) return null;
  url.searchParams.sort();
  return url.pathname + url.search;
}

export function cleanWatch(raw: unknown): { ok: true; watch: Watch } | { ok: false; error: string } {
  const no = (error: string) => ({ ok: false as const, error });
  const input = typeof raw === "string" ? { get: raw } : raw;
  if (!input || typeof input !== "object" || Array.isArray(input))
    return no('A watch is an address such as "/top?topic=coding", or an object with get or tool.');
  const { get, tool, args, fields, above, below, ...rest } = input as Record<string, unknown>,
    extra = Object.keys(rest)[0];
  if (extra)
    return no(`A watch has no "${extra.slice(0, 60)}". It takes get, or tool and args, and fields, above and below.`);
  if ((get === undefined) === (tool === undefined)) return no("A watch needs either get or tool.");
  let key: string | null;
  if (get !== undefined) {
    if (args !== undefined) return no("args goes with tool, not with get.");
    key = typeof get === "string" ? pathKey(get) : null;
    if (!key)
      return no(
        "get must be /status, /benchmarks, /benchmarks/{id}, /models, /models/{id}, /top, /places, /subsidies or /api/plan-prices, as JSON.",
      );
  } else {
    if (!(WATCH_TOOLS as readonly unknown[]).includes(tool))
      return no(`tool must be one of: ${WATCH_TOOLS.join(", ")}.`);
    if (args !== undefined && (!args || typeof args !== "object" || Array.isArray(args)))
      return no("args must be an object of the tool's arguments.");
    key = `${tool as string} ${JSON.stringify(sorted(args ?? {}))}`;
  }
  if (key.length > MAX_KEY)
    return no(`That address or those arguments are too long. The most is ${MAX_KEY} characters.`);
  const watch: Watch = { key };
  if (fields !== undefined) {
    const list = typeof fields === "string" ? [fields] : fields;
    if (
      !Array.isArray(list) ||
      !list.length ||
      list.length > MAX_FIELDS ||
      !list.every((f) => typeof f === "string" && f && f.length <= MAX_PATTERN && f.split("/").length <= MAX_STEPS)
    )
      return no(`fields must be a list of 1 to ${MAX_FIELDS} field addresses, such as "models/*/rank".`);
    watch.fields = [...new Set(list as string[])];
  }
  for (const [name, n] of [
    ["above", above],
    ["below", below],
  ] as const) {
    if (n === undefined) continue;
    if (typeof n !== "number" || !Number.isFinite(n)) return no(`${name} must be a number.`);
    watch[name] = n;
  }
  return { ok: true, watch };
}

/** As the person wrote it, for the answer to `GET /webhooks/{id}` and for each message. */
export const shownWatch = ({ key, ...rest }: Watch) => {
  const t = targetOf(key);
  return { ...("path" in t ? { get: t.path } : t), ...rest };
};

// ---- fields

const clean = (k: string) => k.replaceAll("~", "~0").replaceAll("/", "~1");
const text = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");
/** What names a row: its id, or else what it is about, with the effort and tool it ran with. */
function nameOf(row: unknown): string {
  if (!row || typeof row !== "object") return text(row);
  const r = row as Record<string, unknown>,
    id = text(r.id) || text(r.variantId);
  if (id) return id;
  const about = ["benchmark", "model", "plan", "name", "topic", "lab"].map((k) => text(r[k])).find(Boolean);
  return about ? [about, text(r.effort), text(r.harness)].filter(Boolean).join("@") : "";
}
/** Stamps that move with every publish whether or not anything else did. */
const STAMPS = new Set([
  "date",
  "generatedAt",
  "version",
  "published",
  "notice",
  "index/snapshot",
  "settings/releasedAfter",
]);

/** Every value in an answer by its field address. `/status` keeps its stamps, for whoever wants to hear about every publish. */
export function flatten(answer: unknown, keepStamps = false): Map<string, Value> {
  const out = new Map<string, Value>();
  const walk = (v: unknown, at: string) => {
    if (v === undefined || (!keepStamps && STAMPS.has(at))) return;
    const below = (k: string) => (at ? `${at}/${k}` : k);
    if (Array.isArray(v)) {
      const seen = new Map<string, number>();
      v.forEach((x, i) => {
        const name = nameOf(x) || String(i),
          n = (seen.get(name) ?? 0) + 1;
        seen.set(name, n);
        walk(x, below(clean(name) + (n > 1 ? `#${n}` : "")));
      });
    } else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, below(clean(k)));
    else out.set(at, typeof v === "string" && v.length > MAX_VALUE ? `${v.slice(0, MAX_VALUE)}…` : (v as Value));
  };
  walk(answer, "");
  return out;
}

export function diffFields(before: Map<string, Value>, after: Map<string, Value>): FieldChange[] {
  const out: FieldChange[] = [];
  for (const [field, v] of after) {
    const was = before.get(field) ?? null;
    if (was !== v) out.push({ field, before: was, after: v });
  }
  for (const [field, was] of before)
    if (!after.has(field) && was !== null) out.push({ field, before: was, after: null });
  return out;
}

/** "models/*\/rank": `*` is anything within one step, `**` any number of steps. An address with no star covers what is under it. */
export function matcher(patterns: string[] | undefined): (field: string) => boolean {
  if (!patterns) return () => true;
  const steps = patterns.map((p) => p.replace(/^\/|\/$/g, "").split("/"));
  const step = (want: string, have: string) => {
    // Greedy by hand: a pattern with many stars must not make a slow regular expression.
    const parts = want.split("*");
    if (parts.length === 1) return want === have;
    if (!have.startsWith(parts[0])) return false;
    let at = parts[0].length;
    for (const part of parts.slice(1, -1)) {
      const i = have.indexOf(part, at);
      if (i < 0) return false;
      at = i + part.length;
    }
    const last = parts.at(-1)!;
    return have.length - last.length >= at && have.endsWith(last);
  };
  /** Which prefixes of the field the pattern has matched so far: linear in both, whatever the stars. */
  const covers = (want: string[], have: string[]) => {
    let at = new Set([0]);
    for (const w of want) {
      const next = new Set<number>();
      if (w === "**") for (let i = Math.min(...at); i <= have.length; i++) next.add(i);
      else for (const i of at) if (i < have.length && step(w, have[i])) next.add(i + 1);
      if (!next.size) return false;
      at = next;
    }
    return true;
  };
  return (field) => {
    const have = field.split("/");
    return steps.some((want) => covers(want, have));
  };
}

const crossed = (c: FieldChange, w: Watch) => {
  if (w.above === undefined && w.below === undefined) return true;
  const { before, after } = c;
  if (typeof after !== "number") return false;
  const was = typeof before === "number" ? before : null;
  return (
    (w.above !== undefined && after > w.above && !(was !== null && was > w.above)) ||
    (w.below !== undefined && after < w.below && !(was !== null && was < w.below))
  );
};
/** The changes these watches of one answer ask for. */
export function watched(changes: FieldChange[], watches: Watch[]): FieldChange[] {
  const tests = watches.map((w) => ({ w, covers: matcher(w.fields) }));
  return changes.filter((c) => tests.some(({ w, covers }) => crossed(c, w) && covers(c.field)));
}

const MAX_ROWS = 4000,
  MAX_EVENT_BYTES = 700_000;
/** The changes in lists one stored event can hold: Convex keeps a row under a megabyte and a list under 8,192. None is dropped, or one webhook's many changes could hide another's. */
export function inEvents(fields: FieldChange[]): FieldChange[][] {
  const bytes = new TextEncoder(),
    out: FieldChange[][] = [];
  let room = 0;
  for (const f of fields) {
    const size = bytes.encode(JSON.stringify(f)).length + 20;
    if (size > room || out.at(-1)!.length >= MAX_ROWS) {
      out.push([]);
      room = MAX_EVENT_BYTES;
    }
    out.at(-1)!.push(f);
    room -= size;
  }
  return out;
}
