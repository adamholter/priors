/**
 * Our own copy of the analytics events. PostHog drops events once the month's free allowance is used (docs/operations.md, "Our own copy"),
 * so the /ingest proxy also sends every event batch to the `priors-analytics` Worker (edge/analytics), which keeps the useful fields.
 */

/** The proxy paths that carry events. Session recordings (`s`), flags and scripts are not copied. */
const EVENT_PATHS = new Set(["e", "i/v0/e", "batch", "capture", "track"]);
export const isEventPath = (path: string[]) => EVENT_PATHS.has(path.join("/"));

/** The largest request body we copy. Real batches are a few KB. */
export const MAX_COPY_BYTES = 1_000_000;

/** The whole stream, or an error as soon as it passes `max` bytes, before the rest is read into memory. */
export async function readCapped(stream: ReadableStream<Uint8Array>, max: number): Promise<Uint8Array<ArrayBuffer>> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      throw new Error("too large");
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.byteLength;
  }
  return all;
}

/**
 * PostHog's answer without `quota_limited`. The browser library stops sending for a minute each time it sees that field, and the
 * events it holds back would be missing from our copy too.
 */
export function withoutQuota(text: string): string {
  if (!text.includes("quota_limited")) return text;
  try {
    const answer = JSON.parse(text) as Record<string, unknown>;
    delete answer.quota_limited;
    return JSON.stringify(answer);
  } catch {
    return text;
  }
}

export const BACKUP_COLUMNS = [
  "id",
  "ts",
  "event",
  "visitor",
  "session",
  "user",
  "path",
  "referrer",
  "device",
  "browser",
  "os",
  "country",
  "label",
  "element",
  "props",
] as const;
export type BackupRow = Record<(typeof BACKUP_COLUMNS)[number], string | number | null>;

/** Bulky or meaningless without PostHog. */
const SKIP = new Set(["$$heatmap", "$set", "$snapshot", "$$client_ingestion_warning"]);
/** PostHog's own properties worth keeping. Everything else that starts with "$" is dropped, and our own properties are all kept. */
const KEEP = new Set([
  "$web_vitals_LCP_value",
  "$web_vitals_INP_value",
  "$web_vitals_CLS_value",
  "$web_vitals_FCP_value",
  "$exception_types",
  "$exception_values",
  "$prev_pageview_duration",
  "$prev_pageview_max_scroll_percentage",
  "$session_entry_pathname",
  "$session_entry_referring_domain",
  "$viewport_width",
  "$browser_language",
]);
const DAY = 86_400_000;
const MAX_EVENTS = 500;

const text = (value: unknown, max: number) => (typeof value === "string" && value ? value.slice(0, max) : null);

/** One request body from posthog-js, already unzipped, as rows. `now` replaces a clock that is more than a day out. */
export function backupRows(body: unknown, country: string | null, now: number): BackupRow[] {
  const batch = Array.isArray(body) ? body : ((body as { batch?: unknown } | null)?.batch ?? [body]);
  if (!Array.isArray(batch)) return [];
  return batch.slice(0, MAX_EVENTS).flatMap((item): BackupRow[] => {
    const event = item as {
      uuid?: unknown;
      event?: unknown;
      timestamp?: unknown;
      properties?: Record<string, unknown>;
    };
    if (!event || typeof event !== "object" || typeof event.event !== "string" || SKIP.has(event.event)) return [];
    const p = event.properties ?? {};
    const sent = Date.parse(String(event.timestamp));
    const extra = Object.entries(p).filter(
      ([k]) => KEEP.has(k) || (!k.startsWith("$") && k !== "token" && k !== "distinct_id"),
    );
    const props = extra.length ? JSON.stringify(Object.fromEntries(extra)) : null;
    return [
      {
        id: text(event.uuid, 64) ?? crypto.randomUUID(),
        ts: Math.abs(sent - now) < DAY ? sent : now,
        event: event.event.slice(0, 100),
        // The device id outlives a sign-in, so one person stays one visitor.
        visitor: text(p.$device_id, 64) ?? text(p.distinct_id, 64),
        session: text(p.$session_id, 64),
        user: p.$is_identified === true ? text(p.distinct_id, 64) : null,
        path: text(p.$pathname, 300),
        referrer: text(p.$referring_domain, 120),
        device: text(p.$device_type, 20),
        browser: text(p.$browser, 40),
        os: text(p.$os, 40),
        country: text(country, 2),
        label: text(p.$el_text, 80),
        // The clicked element itself; its ancestors are what makes these long.
        element: text(p.$elements_chain, 5000)?.split(";")[0].slice(0, 200) ?? null,
        // A cut string would not be JSON any more, so an oversized one is left out whole.
        props: props && props.length <= 2000 ? props : null,
      },
    ];
  });
}
