/**
 * Records what each source read while it ran, so a later run can ask the publisher "changed?" instead of re-scraping
 * (scripts/scrape/probe.ts). A source's result is a function of the bodies it read, so when every recorded request
 * answers 304 or the same bytes, its cached result still holds.
 *
 * Recorded: every GET made through `fetch` (the harness's `ctx.fetch*` included), with the request headers that can
 * change the answer, and every document, script and data response a browser page loaded (`recordPageResponse`, called
 * by the harness). A source is only askable again when all of that can be repeated exactly: no credentials, no POST,
 * no local files. Anything else is checked by scraping (tick.ts).
 */
import { AsyncLocalStorage } from "node:async_hooks";

/** One GET a source made. `hash` is of the body, or `status <code>` for an answer that was not 2xx (a source may read a 404 as "not published yet"). */
export interface Input {
  url: string;
  etag?: string;
  lastModified?: string;
  hash: string;
  bytes: number;
  /** Request headers the source set that can change the answer (not credentials: those make a source unaskable). */
  headers?: Record<string, string>;
  /** Loaded by a browser page: what kind of resource it was (document, script, xhr, fetch). */
  page?: string;
  /** How long the request took when it was recorded (ms): the first guess at which lane it belongs in. */
  ms?: number;
  /** A regular expression removed from the body before hashing (a watched feed's view counts, a page's per-load noise). */
  strip?: string;
  /** Last time it answered "unchanged" (ms): an input late once is carried by a recent answer (probe.ts). */
  sameAt?: number;
  /** A watched address that moves before its source does (Source.watch `lag`). */
  lag?: boolean;
  /** The answer's content type, for when its kept body is read again (`Recording.keep`). */
  mime?: string;
  /** A file sealed with a key its page names (sealed.ts): `hash` is of what it holds, opened with the key the page names now. */
  sealed?: boolean;
}
/** A body's hash as probes compare it. */
export function bodyHash(body: Buffer, strip?: string): string {
  const next = body.includes(FLIGHT_MARK);
  if (!strip && !next) return sha(body);
  let text = body.toString("utf8");
  if (strip) text = text.replace(new RegExp(strip, "g"), "");
  return sha((next ? flightRows(text) : undefined) ?? text);
}
const FLIGHT_MARK = "self.__next_f.push(";
/**
 * What a Next.js page says, whatever order it was sent in. Such a page carries its whole content as a stream of rows
 * (`self.__next_f.push([1,"..."])`): each row has a number, rows name each other by number (`"$L1a"`), and a module is
 * named by its number in the build (`I[479520,`). A page rendered again from the same data sends the same rows with
 * other numbers in another order, and two servers behind one address can run two builds. Compared byte for byte that
 * is a changed page every time (Artificial Analysis, Scale's leaderboards). So the rows are compared without their
 * numbers, as a set: any change to what a row holds still changes the hash. Undefined for a page without such a stream.
 */
export function flightRows(text: string): string | undefined {
  let stream = "";
  const rows: string[] = [];
  try {
    for (const m of text.matchAll(/self\.__next_f\.push\(\[(\d+)(?:,("(?:[^"\\]|\\.)*"))?[^\]]*\]\)/g)) {
      if (m[1] === "1" && m[2]) stream += JSON.parse(m[2]) as string;
      else rows.push(m[0]);
    }
  } catch {
    return undefined;
  } // not the stream this expects: the page is compared as it is
  if (!stream) return undefined;
  // A row is `<number>:<what it holds>` up to a line feed, except a text row, `<number>:T<length in hex>,<that many bytes>`,
  // which the next row follows at once.
  const buf = Buffer.from(stream, "utf8");
  // A build's own file names (/_next/static/chunks/0z9ch00zs6fxj.js) and a route segment's head number ("s":"models","h":528)
  // change with every deploy and never carry a score: a site that deploys while its data stands still is the same page.
  const hold = (row: string) =>
    row
      .replace(/^I\[\d+,/, "I[")
      .replace(/"\$[L@FQSKWh]?[0-9a-f]+"/g, '"$"')
      .replace(/\/_next\/static\/[\w~./-]+?\.(js|css|woff2?)\b/g, "/_next/static/#.$1")
      .replace(/("s":"[^"]*","h":)\d+/g, "$1#");
  for (let at = 0; at < buf.length;) {
    const colon = buf.indexOf(0x3a, at),
      numbered = colon > at && colon - at <= 8 && /^[0-9a-f]+$/.test(buf.toString("latin1", at, colon));
    if (numbered && buf[colon + 1] === 0x54) {
      const comma = buf.indexOf(0x2c, colon),
        length = comma > 0 && comma - colon <= 10 ? parseInt(buf.toString("latin1", colon + 2, comma), 16) : NaN;
      if (Number.isFinite(length)) {
        rows.push(`T${buf.toString("utf8", comma + 1, comma + 1 + length)}`);
        at = comma + 1 + length;
        continue;
      }
    }
    let end = buf.indexOf(0x0a, at);
    if (end < 0) end = buf.length;
    rows.push(hold(buf.toString("utf8", numbered ? colon + 1 : at, end)));
    at = end + 1;
  }
  return rows.sort().join("\n");
}
/** An answer already in hand for a request a source is about to make. `stored` says its body is already in the kept bodies. */
export interface Replayed {
  status: number;
  body: Buffer;
  etag?: string;
  lastModified?: string;
  mime?: string;
  stored?: boolean;
  /** Other bytes that the probe found the same (sealed.ts): no change to explain. */ same?: boolean;
}
export interface Recording {
  inputs: Map<string, Input>;
  unprobeable: Set<string>;
  /** Answers already in hand, by input key: a GET that has one is not sent (source-run.ts `replayFrom`). */
  replay?: (key: string) => Replayed | undefined;
  /** A directory that keeps the body of every GET the source makes, one file per input (`bodyFile`). */
  keep?: string;
  /** The source's own noise (Source.strip): removed, with the general patterns, from each body before it is hashed. */
  strip?: string;
  /** How many requests were answered from `replay`, and how many were sent. */
  replayed: number;
  sent: number;
  /** The first few addresses whose probe brought other bytes: the kept body and the new one, to say what differed if the result turns out the same. */
  moved?: Map<string, { url: string; was: Buffer; now: Buffer; strip?: string }>;
}
/**
 * Where two versions of a page first differ, for the log: the text just before, and what it was and is. Used when a
 * probe said "changed" and the result stayed the same, so the part that varies can be named in the source (`strip`).
 */
export function firstDifference(was: Buffer, now: Buffer, strip?: string): string | undefined {
  // A Next.js page is compared as the probe hashes it (`flightRows`): its build's file names and row numbers already do not
  // count, so the bytes would only point at them. Show the first row of the old page that the new one lacks, beside its
  // closest row in the new page.
  if (was.includes(FLIGHT_MARK) && now.includes(FLIGHT_MARK)) {
    const rows = (b: Buffer) => {
      let t = b.toString("utf8");
      if (strip) t = t.replace(new RegExp(strip, "g"), "");
      return flightRows(t);
    };
    const ra = rows(was),
      rb = rows(now);
    if (ra !== undefined && rb !== undefined) {
      if (ra === rb) return undefined;
      const setA = ra.split("\n"),
        setB = new Set(rb.split("\n")),
        gone = setA.filter((r) => !setB.has(r)),
        seen = new Set(setA),
        added = [...setB].filter((r) => !seen.has(r));
      const prefix = (x: string, y: string) => {
        let i = 0;
        while (i < x.length && i < y.length && x[i] === y[i]) i++;
        return i;
      };
      const row = gone[0] ?? "",
        near = added.reduce((best, r) => (prefix(row, r) > prefix(row, best) ? r : best), added[0] ?? "");
      const tail = `(rows: ${gone.length} gone, ${added.length} new)`;
      return `${firstDifference(Buffer.from(row, "latin1"), Buffer.from(near, "latin1"))?.replace(/ \(\d+ of \d+ bytes replaced by \d+\)$/, "") ?? "rows reordered"} ${tail}`;
    }
  }
  const cut = (b: Buffer) => {
    const t = b.toString("latin1");
    return strip ? t.replace(new RegExp(strip, "g"), "") : t;
  };
  const a = cut(was),
    b = cut(now),
    n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a.charCodeAt(i) === b.charCodeAt(i)) i++;
  if (i === a.length && i === b.length) return undefined;
  let j = 0;
  while (j < n - i && a.charCodeAt(a.length - 1 - j) === b.charCodeAt(b.length - 1 - j)) j++;
  const show = (t: string) => JSON.stringify(t.slice(0, 90));
  return `after ${show(a.slice(Math.max(0, i - 60), i))}: ${show(a.slice(i, a.length - j))} -> ${show(b.slice(i, b.length - j))} (${a.length - i - j} of ${a.length} bytes replaced by ${b.length - i - j})`;
}
/** Where an input's body is kept under a source's directory. */
export const bodyFile = (dir: string, key: string) => `${dir}/${sha(key)}`;

const store = new AsyncLocalStorage<Recording>();
/** Query parameters that may hold a secret, or make a URL unique to this moment: such a URL is never written down. */
const SECRET_PARAM =
  /(^|_|-)(key|token|secret|sig|signature|auth|password|session|cookie|expires|t|ts|time|timestamp|nonce|cb|_)$/i;
const CREDENTIAL_HEADER = /^(authorization|cookie|x-api-key|api-key|x-auth-token|proxy-authorization)$/i;
/** Request headers that never change what a server sends back, or that the probe sets itself. */
const IGNORED_HEADER =
  /^(:|host$|connection$|content-length$|accept-encoding$|if-|sec-|upgrade-insecure-requests$|priority$|dnt$|keep-alive$|te$|x-playwright|x-devtools)/i;

/**
 * Parts of a page that differ on every load and never carry a score. A body holding one is compared without it (the
 * input's `strip`), so the page can be asked "changed?" instead of being scraped to find out.
 *   - Cloudflare's email obfuscation (a new key per response), its challenge script's request id and its bot check's
 *   - a page's own "published" and "modified" stamps set to the moment it was rendered (schema.org JSON-LD), and the
 *     moment its data was packed for the browser or fetched on the server (React Query's dehydratedAt, dataUpdatedAt)
 *   - a deploy's own ids: Vercel's deployment id (`dpl_...`, in asset addresses and on the page) and the build's commit in
 *     a meta tag (Vals AI deploys several times a day, and every one of its 120 pages changed with each)
 */
const NOISE = [
  String.raw`/cdn-cgi/l/email-protection#[0-9a-f]+|data-cfemail="[0-9a-f]+"`,
  String.raw`__CF\$cv\$params=\{[^}]*\}`,
  String.raw`/cdn-cgi/challenge-platform/[^'"\s]*`,
  String.raw`\\*"(?:dehydratedAt|dataUpdatedAt|errorUpdatedAt)\\*":\d+`,
  String.raw`\\*"date(?:Published|Modified)\\*":\\*"\d{4}-\d\d-\d\dT[\d:.]+Z\\*"`,
  String.raw`dpl_[A-Za-z0-9]{20,}`,
  String.raw`<meta name="[\w-]*commit-sha" content="[0-9a-f]{7,40}"\s*/?>`,
];
/** The noise patterns present in a body (and the source's own, `extra`), as one expression; undefined when there are none or the body is not text. */
export function noiseIn(body: Buffer, extra?: string): string | undefined {
  if (body.length > 4_000_000 || body.includes(0)) return undefined;
  const text = body.toString("latin1"),
    found = [...NOISE, ...(extra ? [extra] : [])].filter((n) => new RegExp(n).test(text));
  return found.length ? found.join("|") : undefined;
}

// The crypto module is loaded on first use: most runs of the scheduled job compare validators, not bodies.
export const sha = (b: Buffer | string) =>
  (process.getBuiltinModule("node:crypto") as typeof import("node:crypto"))
    .createHash("sha256")
    .update(b)
    .digest("hex")
    .slice(0, 32);
export const inputKey = (i: Pick<Input, "url" | "headers">) =>
  i.headers && Object.keys(i.headers).length ? `${i.url}\n${JSON.stringify(Object.entries(i.headers).sort())}` : i.url;

/** Runs `fn` with a fresh recording and returns both. Nested fetches (harness or global) land in it. */
export async function recording<T>(
  fn: () => Promise<T>,
  opts: Pick<Recording, "replay" | "keep" | "strip"> = {},
): Promise<{ value: T; rec: Recording }> {
  installFetchRecorder();
  const rec: Recording = { inputs: new Map(), unprobeable: new Set(), replayed: 0, sent: 0, ...opts };
  const value = await store.run(rec, fn);
  return { value, rec };
}
export const currentRecording = () => store.getStore();

/** A file the running source opened with a key its page named (sealed.ts): it is compared by what it holds from now on. */
export function markSealed(url: string, content: Buffer) {
  const rec = store.getStore();
  if (!rec) return;
  for (const i of rec.inputs.values())
    if (i.url === url && !i.hash.startsWith("status ")) {
      i.hash = sha(content);
      i.sealed = true;
      delete i.strip;
    }
}

/** Marks the running source as not askable again (a local file, a signed-in dashboard). */
export function markUnprobeable(reason: string) {
  store.getStore()?.unprobeable.add(reason);
}

function headerList(h: HeadersInit | Record<string, string> | undefined): [string, string][] {
  if (!h) return [];
  if (h instanceof Headers) return [...h.entries()];
  return Array.isArray(h) ? h.map(([k, v]) => [k, v] as [string, string]) : Object.entries(h);
}
/** The headers worth repeating in a probe, lower-cased; undefined when there are none. */
export function probeHeaders(list: [string, string][]): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  for (const [k, v] of list) {
    const key = k.toLowerCase();
    if (!IGNORED_HEADER.test(key) && !CREDENTIAL_HEADER.test(key) && typeof v === "string") out[key] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

export function unsafeUrl(url: string): boolean {
  try {
    return [...new URL(url).searchParams.keys()].some((k) => SECRET_PARAM.test(k));
  } catch {
    return true;
  }
}
const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return "?";
  }
};

function put(rec: Recording, input: Input) {
  rec.inputs.set(inputKey(input), input);
}

let wrapper: typeof fetch | undefined;
/** Wraps whatever fetch is current (a test may have replaced it since the last wrap). */
function installFetchRecorder() {
  if (wrapper && globalThis.fetch === wrapper) return;
  const original = globalThis.fetch;
  globalThis.fetch = wrapper = async function recordedFetch(
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> {
    const rec = store.getStore();
    if (!rec) return original(input, init);
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const list = [...headerList(input instanceof Request ? input.headers : undefined), ...headerList(init?.headers)];
    if (method !== "GET" && method !== "HEAD") rec.unprobeable.add(`${method} ${hostOf(url)}`);
    if (list.some(([k]) => CREDENTIAL_HEADER.test(k))) rec.unprobeable.add(`credentials for ${hostOf(url)}`);
    const unsafe = unsafeUrl(url);
    if (unsafe) rec.unprobeable.add(`one-off or secret URL on ${hostOf(url)}`);
    const headers = probeHeaders(list),
      t0 = Date.now();
    // An answer the job already has (this run's probe got it, or the probe said the kept body still holds) is read from there.
    const key = inputKey({ url, headers }),
      hit = method === "GET" && !unsafe ? rec.replay?.(key) : undefined;
    if (hit) rec.replayed++;
    else rec.sent++;
    let res: Response;
    try {
      res = hit
        ? Object.defineProperty(
            new Response(hit.status === 204 || hit.status === 304 ? null : new Uint8Array(hit.body), {
              status: hit.status,
              headers: {
                "x-priors-replayed": "1",
                ...(hit.mime ? { "content-type": hit.mime } : {}),
                ...(hit.etag ? { etag: hit.etag } : {}),
                ...(hit.lastModified ? { "last-modified": hit.lastModified } : {}),
              },
            }),
            "url",
            { value: url },
          )
        : await original(input, init);
    } catch (e) {
      if (method === "GET" && !unsafe) put(rec, { url, hash: "status 0", bytes: 0, ...(headers ? { headers } : {}) });
      throw e;
    }
    if (method !== "GET") return res;
    if (!res.ok) {
      if (!unsafe)
        put(rec, { url, hash: `status ${res.status}`, bytes: 0, ...(headers ? { headers } : {}), ms: Date.now() - t0 });
      return res;
    }
    const body = hit ? hit.body : Buffer.from(await res.arrayBuffer());
    if (!unsafe) {
      const strip = noiseIn(body, rec.strip),
        mime = res.headers.get("content-type");
      put(rec, {
        url,
        hash: bodyHash(body, strip),
        bytes: body.length,
        ...(strip ? { strip } : {}),
        ...(headers ? { headers } : {}),
        ms: Date.now() - t0,
        ...(res.headers.get("etag") ? { etag: res.headers.get("etag")! } : {}),
        ...(res.headers.get("last-modified") ? { lastModified: res.headers.get("last-modified")! } : {}),
        ...(mime ? { mime } : {}),
      });
      if (rec.keep && !hit?.stored) {
        const fs = process.getBuiltinModule("node:fs") as typeof import("node:fs");
        if (hit && !hit.same && (rec.moved?.size ?? 0) < 3 && body.length <= 4_000_000) {
          try {
            (rec.moved ??= new Map()).set(key, {
              url,
              was: fs.readFileSync(bodyFile(rec.keep, key)),
              now: body,
              ...(strip ? { strip } : {}),
            });
          } catch {
            /* nothing kept to compare with */
          }
        }
        try {
          fs.mkdirSync(rec.keep, { recursive: true });
          fs.writeFileSync(bodyFile(rec.keep, key), body);
        } catch {
          /* not kept: read from the site next time */
        }
      }
    }
    const copy = new Response(body as unknown as BodyInit, {
      status: res.status,
      statusText: res.statusText,
      headers: res.headers,
    });
    Object.defineProperty(copy, "url", { value: res.url });
    Object.defineProperty(copy, "redirected", { value: res.redirected });
    return copy;
  } as typeof fetch;
}

/** What a browser page loaded, as the harness saw it (a subset of Playwright's Response). */
export interface PageResponse {
  url: string;
  method: string;
  type: string;
  status: number;
  requestHeaders: Record<string, string>;
  responseHeaders: Record<string, string>;
  body(): Promise<Buffer>;
}
/** Resource types a page's content can come from. Images, fonts, styles and media cannot change a scraped table. */
const PAGE_TYPES = new Set(["document", "script", "xhr", "fetch"]);

/** The part of a host name a site owns: example.com for assets.example.com (three labels under a country's .co, .com and the like). */
export function siteOf(host: string): string {
  const parts = host.toLowerCase().split(".");
  const n =
    parts.length > 2 && parts.at(-1)!.length === 2 && /^(co|com|org|net|ac|gov|edu)$/.test(parts.at(-2)!) ? 3 : 2;
  return parts.slice(-n).join(".");
}

/**
 * Records one response a browser page got, if it came from the site the source asked for (`pageUrl`): ads, analytics and
 * consent banners on other sites cannot change a scraped table, and they differ on every load. The site's own link
 * prefetches (`?_rsc=`) are left out for the same reason. A page whose own site sent data another way than GET (a POST,
 * a websocket) cannot be asked again, so that marks its source unaskable.
 */
export async function recordPageResponse(rec: Recording, r: PageResponse, pageUrl: string): Promise<void> {
  if (!/^https?:/.test(r.url)) return;
  let url: URL;
  try {
    url = new URL(r.url);
    if (siteOf(url.host) !== siteOf(new URL(pageUrl).host)) return;
  } catch {
    return;
  }
  if (r.type === "websocket" || r.type === "eventsource") {
    rec.unprobeable.add(`page stream from ${url.host}`);
    return;
  }
  if (!PAGE_TYPES.has(r.type)) return;
  if (r.method !== "GET") {
    if (r.type !== "script" && r.method !== "HEAD" && r.method !== "OPTIONS")
      rec.unprobeable.add(`page ${r.method} ${url.host}`);
    return;
  }
  if (r.status >= 300 && r.status < 400) return; // the redirect's target is recorded when it arrives
  if (url.searchParams.has("_rsc")) return;
  if (unsafeUrl(r.url)) {
    if (r.type !== "script") rec.unprobeable.add(`one-off or secret URL on ${url.host}`);
    return;
  }
  // A page's requests differ in where they came from (referer), which no server here answers by.
  const headers = probeHeaders(Object.entries(r.requestHeaders).filter(([k]) => !/^(referer|origin)$/i.test(k)));
  if (r.status < 200 || r.status >= 300) {
    put(rec, { url: r.url, hash: `status ${r.status}`, bytes: 0, page: r.type, ...(headers ? { headers } : {}) });
    return;
  }
  let body: Buffer;
  try {
    body = await r.body();
  } catch {
    return;
  } // a response the page dropped before it arrived
  const h = r.responseHeaders,
    strip = noiseIn(body, rec.strip);
  put(rec, {
    url: r.url,
    hash: bodyHash(body, strip),
    bytes: body.length,
    ...(strip ? { strip } : {}),
    page: r.type,
    ...(headers ? { headers } : {}),
    ...(h.etag ? { etag: h.etag } : {}),
    ...(h["last-modified"] ? { lastModified: h["last-modified"] } : {}),
  });
}
