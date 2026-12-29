/**
 * Asks publishers whether anything a source read last time changed: each recorded request again, conditionally
 * (If-None-Match / If-Modified-Since) where the server gave validators, else by comparing body hashes.
 *
 * One connection per site, every request on it at once (HTTP/2 where the server speaks it), and a hard deadline: an
 * answer that has not arrived by then is "unknown", never "unchanged". The same address asked by several sources is
 * asked once. Any doubt (an error, another status, other bytes) counts as changed, so the source is scraped.
 */
import type * as Http2 from "node:http2";
import type * as Https from "node:https";
import type * as Http from "node:http";
import { bodyHash, inputKey, sha, type Input } from "./fetch-record";
import { SEAL_MARK, sealKeys, unseal } from "./sealed";

// Loaded on first use: a run with nothing in its fast lane, or all of it answered 304, should not pay for what it does not touch.
const builtin = <T>(name: string) => {
  let m: T | undefined;
  return () => (m ??= process.getBuiltinModule(name) as T);
};
const http2 = builtin<typeof Http2>("node:http2"),
  https = builtin<typeof Https>("node:https"),
  http = builtin<typeof Http>("node:http");
const tls = builtin<typeof import("node:tls")>("node:tls"),
  zlibOf = builtin<typeof import("node:zlib")>("node:zlib");

export type Verdict = "same" | "changed" | "unknown";
export interface ProbeResult {
  verdict: Verdict;
  ms: number;
  bytes: number;
  etag?: string;
  lastModified?: string;
  /** The body's hash when one was read. */ hash?: string;
  /** The new body, when the address answered with other bytes: the scrape that follows reads it from here instead of asking again. */
  body?: Buffer;
  mime?: string;
  /** Keys to sealed files that the page names now (sealed.ts), when it answered with a body that names any. Such a body is
   * kept even when it compares the same, so a scrape that follows reads the page that matches the files. */
  keys?: Map<string, string>;
}
export interface SourceVerdict {
  verdict: Verdict;
  /** The slowest answer (ms). */ ms: number;
  bytes: number;
  quick: number;
  carried?: number;
}
export interface ProbeStats {
  requests: number;
  notModified: number;
  bytes: number;
  unknown: number;
  connections: number;
  resumed: number;
  /** ms from the first request to the first connection and the first answer. */ firstConnect?: number;
  firstAnswer?: number;
  t0?: number;
}
export const newStats = (): ProbeStats => ({
  requests: 0,
  notModified: 0,
  bytes: 0,
  unknown: 0,
  connections: 0,
  resumed: 0,
});

/** TLS sessions by host, kept between runs in the source cache: a Map that knows whether it changed. */
export class Sessions extends Map<string, Buffer> {
  changed = false;
  set(host: string, ticket: Buffer) {
    this.changed = true;
    return super.set(host, ticket);
  }
  static from(json: string | undefined): Sessions {
    const out = new Sessions();
    try {
      for (const [h, t] of Object.entries(JSON.parse(json ?? "{}") as Record<string, string>))
        Map.prototype.set.call(out, h, Buffer.from(t, "base64"));
    } catch {
      /* start without */
    }
    return out;
  }
  toJSON() {
    return JSON.stringify(Object.fromEntries([...this].map(([h, t]) => [h, t.toString("base64")])));
  }
}

/** What Node's own fetch sends unless a source says otherwise: a body compared by hash has to be asked for the same way. */
const DEFAULT_HEADERS: Record<string, string> = {
  accept: "*/*",
  "accept-language": "*",
  "sec-fetch-mode": "cors",
  "user-agent": "node",
  "accept-encoding": "gzip, deflate, br",
};

/** A content-hashed file (a build's `app.3d89...e990.js`, Vite's `index-CD1Jl5Tt.js`, Astro's `View.DFxQqo64.js`): it cannot change, only the page naming it. */
export function immutableUrl(url: string): boolean {
  const name = url.split(/[?#]/)[0].split("/").pop() ?? "";
  if (/[.-][a-f0-9]{16,}\.[a-z0-9]+$/i.test(name)) return true;
  const short = name.match(/[.-]([A-Za-z0-9_-]{8})\.(m?js|css|json|wasm)$/)?.[1];
  return !!short && /[A-Z]/.test(short) && /[a-z0-9]/.test(short) && !/^\d+$/.test(short);
}

/**
 * An address that refused the source outright (401, 403: a sign-in, a bot wall). How such a wall treats one client says
 * nothing about the next (it answers a scraper 403 and a probe 200), so it is not asked: the source's next full scrape
 * tries it again. A 404 is the site saying "not here yet", and a 429 or 5xx passes: those are asked.
 */
export const refused = (i: Pick<Input, "hash">) => /^status (401|403)$/.test(i.hash);
/** An answer that says the server is busy or broken, not what the page holds. */
const busy = (status: number) => status === 429 || status >= 500;
/** The inputs a probe asks: not content-hashed files (they cannot change) and not refusals. */
export const askable = (i: Pick<Input, "url" | "hash">) => !immutableUrl(i.url) && !refused(i);
/** Bytes a probe of these inputs downloads at most: bodies the server gives no validators for. */
export const probeBytes = (inputs: Input[]) =>
  inputs
    .filter((i) => !i.etag && !i.lastModified && askable(i) && !i.hash.startsWith("status "))
    .reduce((n, i) => n + i.bytes, 0);

/** An entity tag without its weakness mark and quotes. */
const tag = (t: string) => t.replace(/^W\//, "").replace(/^"|"$/g, "");

function decode(body: Buffer, encoding: string | undefined): Buffer {
  const e = (encoding ?? "").toLowerCase().trim();
  if (!e || e === "identity") return body;
  const zlib = zlibOf();
  if (e === "gzip" || e === "x-gzip") return zlib.gunzipSync(body);
  if (e === "br") return zlib.brotliDecompressSync(body);
  if (e === "deflate") {
    try {
      return zlib.inflateSync(body);
    } catch {
      return zlib.inflateRawSync(body);
    }
  }
  if (e === "zstd" && "zstdDecompressSync" in zlib)
    return (zlib as unknown as { zstdDecompressSync(b: Buffer): Buffer }).zstdDecompressSync(body);
  throw new Error(`unknown content-encoding ${e}`);
}

interface Answer {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: Buffer;
}
/** An answer whose body is as long as the server said it would be. A connection that closed early can look like an ending; half a file must never pass for the file. */
function whole(a: Answer): Answer {
  const said = a.headers["content-length"],
    n = typeof said === "string" ? Number(said) : NaN;
  if (Number.isFinite(n) && a.status !== 304 && a.body.length !== n)
    throw new Error(`cut short: ${a.body.length} of ${n} bytes`);
  return a;
}
/** How long past the deadline a body that had started arriving may take (ms). */
export const BODY_GRACE_MS = 12_000;
/**
 * What a request does when the deadline passes. One that has not been answered is dropped: nothing is known. One whose
 * answer has begun with a body to read (a 200: the page is not what it was, or has no validator to say so) is read to
 * the end, since dropping it would report a page that changed as merely late.
 */
const pastDeadline = (status: () => number, drop: () => void) => () => {
  const st = status();
  if (st >= 200 && st < 300) {
    const t = setTimeout(drop, BODY_GRACE_MS);
    t.unref();
    return;
  }
  drop();
};
type Send = (url: URL, headers: Record<string, string>, signal: AbortSignal) => Promise<Answer>;

/** HTTP/2 flow-control windows (bytes): how much a server may send on one answer, and on the connection, before it waits for us. */
const STREAM_WINDOW = 8 << 20,
  SESSION_WINDOW = 64 << 20;
/** One site's connection: HTTP/2 when offered, else HTTP/1.1 keep-alive. Made on first use. */
class Site {
  private h2?: Promise<Http2.ClientHttp2Session | null>;
  private agent?: Https.Agent | Http.Agent;
  /** This site refused HTTP/2 from here (a firewall that knows browsers' HTTP/2 by sight): it is asked over HTTP/1.1, and that is remembered between runs. */
  private plain: boolean;
  constructor(
    private origin: string,
    private stats: ProbeStats,
    private sessions?: Sessions,
  ) {
    this.plain = origin.startsWith("http:") || !!sessions?.has(`h1:${new URL(origin).host}`);
  }
  private session(signal: AbortSignal): Promise<Http2.ClientHttp2Session | null> {
    if (this.plain) return Promise.resolve(null);
    return (this.h2 ??= new Promise((resolve) => {
      const u = new URL(this.origin);
      this.stats.connections++;
      // A session kept from the last run skips the certificate exchange: about half the time and work of connecting.
      const kept = this.sessions?.get(u.host);
      const socket = tls().connect({
        host: u.hostname,
        port: Number(u.port) || 443,
        servername: u.hostname,
        ALPNProtocols: ["h2", "http/1.1"],
        ...(kept ? { session: kept } : {}),
      });
      socket.on("session", (ticket: Buffer) => this.sessions?.set(u.host, ticket));
      const fail = () => {
        socket.destroy();
        resolve(null);
      };
      signal.addEventListener("abort", fail, { once: true });
      socket.once("error", fail);
      socket.once("secureConnect", () => {
        // Connected: from here each request decides for itself what the deadline means (a body that has begun is read to its end).
        signal.removeEventListener("abort", fail);
        this.stats.firstConnect ??= Math.round(performance.now() - (this.stats.t0 ?? 0));
        if (socket.isSessionReused()) this.stats.resumed++;
        if (socket.alpnProtocol !== "h2") {
          socket.destroy();
          return resolve(null);
        } // an HTTP/1.1 server
        // Node's default flow-control window is 64 KB for the connection and for each stream: every request at once on one
        // connection then shares 64 KB per round trip, and Artificial Analysis's 43 MB of pages took 9 to 14 s (1 s over
        // separate connections). Windows sized for a whole page let each answer arrive as fast as the line allows.
        const s = http2().connect(this.origin, {
          createConnection: () => socket,
          settings: { initialWindowSize: STREAM_WINDOW },
        });
        try {
          s.setLocalWindowSize(SESSION_WINDOW);
        } catch {
          /* an older runtime: the default window */
        }
        s.once("error", () => {
          this.h2 = Promise.resolve(null);
        });
        s.once("goaway", () => {
          this.h2 = undefined;
        });
        resolve(s);
      });
    }));
  }
  private h1(url: URL, headers: Record<string, string>, signal: AbortSignal): Promise<Answer> {
    return new Promise<Answer>((resolve, reject) => {
      const lib = url.protocol === "http:" ? http() : https(),
        kept = this.sessions?.get(url.host);
      this.agent ??= new lib.Agent({ keepAlive: true, maxSockets: 6 });
      let status = 0;
      const req = lib.get(
        url,
        { headers, agent: this.agent, ...(kept && url.protocol === "https:" ? { session: kept } : {}) },
        (res) => {
          const chunks: Buffer[] = [];
          status = res.statusCode ?? 0;
          res.on("data", (c: Buffer) => chunks.push(c));
          res.on("end", () => {
            signal.removeEventListener("abort", stop);
            try {
              if (!res.complete) throw new Error("cut short");
              resolve(whole({ status, headers: res.headers, body: Buffer.concat(chunks) }));
            } catch (e) {
              reject(e);
            }
          });
          res.on("error", reject);
          res.on("aborted", () => reject(new Error("cut short")));
        },
      );
      const stop = pastDeadline(
        () => status,
        () => req.destroy(new Error("deadline")),
      );
      signal.addEventListener("abort", stop, { once: true });
      if (signal.aborted) stop();
      req.on("socket", (sock) => {
        if ("on" in sock) sock.on("session", (ticket: Buffer) => this.sessions?.set(url.host, ticket));
      });
      req.on("error", reject);
    });
  }
  async send(url: URL, headers: Record<string, string>, signal: AbortSignal): Promise<Answer> {
    const s = await this.session(signal);
    if (signal.aborted) throw new Error("deadline");
    if (!s || s.closed || s.destroyed) return this.h1(url, headers, signal);
    try {
      return await new Promise<Answer>((resolve, reject) => {
        const req = s.request({ ":method": "GET", ":path": url.pathname + url.search, ...headers });
        const chunks: Buffer[] = [];
        let head: Answer["headers"] = {},
          status = 0;
        const stop = pastDeadline(
          () => status,
          () => {
            req.close(http2().constants.NGHTTP2_CANCEL);
            reject(new Error("deadline"));
          },
        );
        signal.addEventListener("abort", stop, { once: true });
        req.on("response", (h) => {
          status = Number(h[":status"]);
          head = h as Answer["headers"];
        });
        req.on("data", (c: Buffer) => chunks.push(c));
        req.on("end", () => {
          signal.removeEventListener("abort", stop);
          try {
            resolve(whole({ status, headers: head, body: Buffer.concat(chunks) }));
          } catch (e) {
            reject(e);
          }
        });
        req.on("aborted", () => reject(new Error("cut short")));
        req.on("error", reject);
        req.end();
      });
    } catch (e) {
      // The stream was refused, not late: ask the old way, and keep asking this site that way.
      if (signal.aborted) throw e;
      this.plain = true;
      this.sessions?.set(`h1:${url.host}`, Buffer.alloc(0));
      return this.h1(url, headers, signal);
    }
  }
  close() {
    void this.h2?.then((s) => s?.destroy());
    this.agent?.destroy();
  }
}

/**
 * How many of a source's addresses a round may leave unanswered when each answered "unchanged" the round before: half
 * of them (a single address: that one). Every address is then confirmed at least every other round, and a change that
 * shows on all of a site's pages (a model added to a list they all carry) is seen in whichever half answers.
 */
export const carryLimit = (addresses: number) => Math.max(1, Math.floor(addresses / 2));
/** A round of probes sharing connections and one deadline. */
export class Prober {
  private sites = new Map<string, Site>();
  private asked = new Map<string, Promise<ProbeResult>>();
  private answers = new Map<string, ProbeResult>();
  private stop = new AbortController();
  readonly stats: ProbeStats;
  /** `send` replaces the network in tests; `sessions` are TLS sessions kept between runs. */
  constructor(
    stats: ProbeStats = newStats(),
    private sendImpl?: Send,
    private sessions?: Sessions,
  ) {
    this.stats = stats;
  }

  private send: Send = (url, headers, signal) => {
    if (this.sendImpl) return this.sendImpl(url, headers, signal);
    let site = this.sites.get(url.origin);
    if (!site) this.sites.set(url.origin, (site = new Site(url.origin, this.stats, this.sessions)));
    return site.send(url, headers, signal);
  };

  /**
   * Whether this input answers differently now. The same input asked twice in a round is asked once. A sealed file
   * (`Input.sealed`) is opened with `seal.keys`, what its source's pages name now; `seal.blind` says one of those pages
   * did not answer, so a file without a key is unknown rather than changed.
   */
  probe(input: Input, seal?: { keys: Map<string, string>; blind: boolean }): Promise<ProbeResult> {
    const key = inputKey(input);
    let p = this.asked.get(key);
    if (!p) {
      this.asked.set(key, (p = this.ask(input, seal)));
      void p.then((r) => this.answers.set(key, r));
    }
    return p;
  }
  /** What an input answered this round, once it has. */
  answer(input: Pick<Input, "url" | "headers">): ProbeResult | undefined {
    return this.answers.get(inputKey(input));
  }

  private async ask(input: Input, seal?: { keys: Map<string, string>; blind: boolean }): Promise<ProbeResult> {
    const t0 = performance.now(),
      signal = this.stop.signal;
    const done = (verdict: Verdict, extra: Partial<ProbeResult> = {}): ProbeResult => {
      if (verdict === "unknown") this.stats.unknown++;
      return { verdict, ms: Math.round(performance.now() - t0), bytes: 0, ...extra };
    };
    if (signal.aborted) return done("unknown");
    const plain = !input.hash.startsWith("status ");
    const headers: Record<string, string> = { ...DEFAULT_HEADERS, ...(input.headers ?? {}) };
    if (plain && input.etag) headers["if-none-match"] = input.etag;
    if (plain && input.lastModified) headers["if-modified-since"] = input.lastModified;
    // A source asks for a fresh copy (cache-control: no-cache), which sends every request past the publisher's CDN to its
    // server. A conditional question does not need that: the CDN answers from its own copy, which is at most its lifetime
    // behind (the next run sees what this one missed). A body compared by hash is asked exactly as the source asked.
    if (plain && (input.etag || input.lastModified)) {
      delete headers["cache-control"];
      delete headers.pragma;
    }
    let url: URL;
    try {
      url = new URL(input.url);
    } catch {
      return done("changed");
    }
    try {
      let res: Answer | undefined;
      this.stats.t0 ??= t0;
      for (let hop = 0; hop < 5; hop++) {
        this.stats.requests++;
        res = await this.send(url, headers, signal);
        this.stats.firstAnswer ??= Math.round(performance.now() - this.stats.t0);
        const loc = res.status >= 300 && res.status < 400 && res.status !== 304 ? res.headers.location : undefined;
        if (!loc) break;
        // A redirect that names the entity it leads to (Hugging Face's X-Linked-ETag): the same tag as before is the same file, without following it.
        const linked = res.headers["x-linked-etag"] ?? res.headers.etag;
        if (plain && input.etag && typeof linked === "string" && tag(linked) === tag(input.etag)) {
          this.stats.notModified++;
          return done("same");
        }
        url = new URL(Array.isArray(loc) ? loc[0] : loc, url);
      }
      if (!res) return done("changed");
      if (res.status === 304) {
        this.stats.notModified++;
        return done(plain ? "same" : "changed");
      }
      if (res.status < 200 || res.status >= 300) {
        if (input.hash === `status ${res.status}`) return done("same");
        // Rate-limited or failing right now: nothing is known about the page, and scraping it now would read the same refusal.
        return done(busy(res.status) ? "unknown" : "changed");
      }
      if (!plain) return done("changed");
      const enc = res.headers["content-encoding"];
      const body = decode(res.body, Array.isArray(enc) ? enc[0] : enc);
      this.stats.bytes += body.length;
      const etag = res.headers.etag,
        lm = res.headers["last-modified"];
      const mime = res.headers["content-type"];
      const tags = {
          ...(typeof etag === "string" ? { etag } : {}),
          ...(typeof lm === "string" ? { lastModified: lm } : {}),
        },
        typed = typeof mime === "string" ? { mime } : {};
      if (input.sealed) {
        // Opened with the key its page names now; other bytes under a new key are the same file if they hold the same.
        // The body is kept either way: only it opens with the key the fresh page names.
        const k = seal?.keys.get(url.pathname);
        let hash: string | undefined;
        try {
          if (k) hash = sha(unseal(body, k));
        } catch {
          /* the key does not open it: changed */
        }
        if (!hash && !k && seal?.blind) return done("unknown");
        return done(hash === input.hash ? "same" : "changed", {
          bytes: body.length,
          hash: hash ?? sha(body),
          ...tags,
          body,
          ...typed,
        });
      }
      const hash = bodyHash(body, input.strip);
      const keys = body.includes(SEAL_MARK) ? sealKeys(body.toString("utf8")) : undefined;
      const named = keys?.size ? { keys, body, ...typed } : undefined;
      return done(hash === input.hash ? "same" : "changed", {
        bytes: body.length,
        hash,
        ...tags,
        ...(hash === input.hash ? (named ?? {}) : { body, ...typed, ...(named ? { keys } : {}) }),
      });
    } catch {
      // Past the deadline nothing is known. Before it, a failure is an answer of its own: the same as last time only if last time failed too.
      return done(signal.aborted ? "unknown" : input.hash === "status 0" ? "same" : "changed");
    }
  }

  /**
   * One source's verdict from its inputs: changed if any changed; the same if every one answered so, or the few that
   * did not answer in time answered so within `carryMs` (a page that is slow once in a while does not lose the source its
   * turn); else unknown. Content-hashed files are not asked. Validators that came back with the same bytes are kept.
   * `quick` is the share of inputs that answered within `quickMs`.
   */
  async source(
    inputs: Input[],
    opts: { now?: number; carryMs?: number; quickMs?: number } = {},
  ): Promise<SourceVerdict> {
    const live = inputs.filter(askable),
      now = opts.now ?? Date.now();
    if (!inputs.length) return { verdict: "changed", ms: 0, bytes: 0, quick: 0 };
    // Sealed files are asked once the pages that name their keys have answered (sealed.ts).
    const pages = live.filter((i) => !i.sealed),
      files = live.filter((i) => i.sealed);
    const asked = await Promise.all(pages.map((i) => this.probe(i)));
    const seal = {
      keys: new Map(asked.flatMap((r) => [...(r.keys ?? [])])),
      blind: asked.some((r) => r.verdict === "unknown"),
    };
    const got = new Map<Input, ProbeResult>(pages.map((i, k) => [i, asked[k]]));
    for (const [k, r] of (await Promise.all(files.map((i) => this.probe(i, seal)))).entries()) got.set(files[k], r);
    const results = live.map((i) => {
      const r = got.get(i)!;
      if (r.verdict === "same") {
        i.sameAt = now;
        if (r.etag) i.etag = r.etag;
        if (r.lastModified) i.lastModified = r.lastModified;
      }
      // A lagging signal that moved is taken as the new baseline now: its source is read later, and must not be read twice for one move.
      else if (r.verdict === "changed" && i.lag && r.hash) {
        i.hash = r.hash;
        i.bytes = r.bytes;
        if (!i.strip) {
          i.etag = r.etag;
          i.lastModified = r.lastModified;
        }
      }
      return r;
    });
    const late = live.filter((_, k) => results[k].verdict === "unknown");
    const carried =
      late.length > 0 &&
      late.length <= carryLimit(live.length) &&
      late.every((i) => (i.sameAt ?? 0) >= now - (opts.carryMs ?? 0));
    const verdict: Verdict = results.some((r) => r.verdict === "changed")
      ? "changed"
      : !late.length || carried
        ? "same"
        : "unknown";
    const answered = results.filter((r) => r.verdict !== "unknown");
    return {
      verdict,
      ms: answered.reduce((m, r) => Math.max(m, r.ms), 0),
      bytes: results.reduce((n, r) => n + r.bytes, 0),
      quick: live.length ? answered.filter((r) => r.ms <= (opts.quickMs ?? Infinity)).length / live.length : 1,
      ...(carried ? { carried: late.length } : {}),
    };
  }

  /** Ends the round: whatever has not answered is unknown from here on. */
  deadline() {
    this.stop.abort();
  }
  close() {
    this.stop.abort();
    for (const s of this.sites.values()) s.close();
  }
}
