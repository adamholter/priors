import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ScrapeResult } from "../../src/data/types";
import {
  bodyFile,
  bodyHash,
  firstDifference,
  inputKey,
  noiseIn,
  recording,
  recordPageResponse,
  sha,
  siteOf,
  unsafeUrl,
  type Input,
  type Recording,
} from "./fetch-record";
import { carryLimit, immutableUrl, Prober, Sessions } from "./probe";
import {
  cadence,
  countsAsTrial,
  DEADLINE,
  everyRun,
  FAST_OK,
  kindOf,
  laneOf,
  stalledLanes,
  measured,
  missed,
  noisy,
  planTick,
  spent24,
  steady,
  addSpend,
  tried,
  unanswered,
  unchanged,
  BUDGET_MS,
  HOUR,
  DAY,
} from "./schedule";
import { bodiesDir, replayFrom } from "./source-run";
import { announce, failingNote, isoLocal } from "./scheduled";
import {
  freshIn,
  loadResult,
  loadState,
  recordScrape,
  saveState,
  stableResultHash,
  type CacheState,
  type SourceState,
} from "./source-cache";
import { inSide } from "./side-data";

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "priors-cache-"));
  process.env.PRIORS_SOURCE_CACHE = dir;
});
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
  delete process.env.PRIORS_SOURCE_CACHE;
});
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  vi.restoreAllMocks();
});

const result = (labels: string[], value = 1, bench = "b1"): ScrapeResult => ({
  benchmarks: [{ id: bench, name: bench } as ScrapeResult["benchmarks"][number]],
  rows: labels.map((l) => ({ benchmarkId: bench, modelLabel: l, value })) as ScrapeResult["rows"],
  raw: { "x.json": "{}" },
  notes: ["n"],
});
const res = (body: string, status = 200, headers: Record<string, string> = {}) =>
  new Response(status === 304 ? null : body, { status, headers });
const src = (over: Partial<SourceState> = {}): SourceState => ({
  id: "x",
  file: "x.ts",
  at: 0,
  ok: true,
  hash: "h",
  inputs: [{ url: "https://a.test/d", hash: sha("same"), bytes: 4, etag: '"e1"' }],
  unprobeable: [],
  ms: 300,
  ...over,
});
const empty = (): CacheState => ({ version: 2, sources: {} });

describe("fetch recording", () => {
  it("records each GET's body hash, validators and the headers that can change the answer, and hands the body to the source intact", async () => {
    globalThis.fetch = vi.fn(async () => res("hello", 200, { etag: '"v1"' })) as typeof fetch;
    const { value, rec } = await recording(async () =>
      (
        await fetch("https://a.test/data.json", {
          headers: { accept: "application/json", "Cache-Control": "no-cache", "User-Agent": "ua" },
        })
      ).text(),
    );
    expect(value).toBe("hello");
    const [i] = [...rec.inputs.values()];
    expect(i).toMatchObject({
      url: "https://a.test/data.json",
      hash: sha("hello"),
      bytes: 5,
      etag: '"v1"',
      headers: { accept: "application/json", "cache-control": "no-cache", "user-agent": "ua" },
    });
    expect(rec.unprobeable.size).toBe(0);
  });
  it("marks POSTs, credentials and secret or one-off URLs as not askable again, and never writes such a URL down", async () => {
    globalThis.fetch = vi.fn(async () => res("x")) as typeof fetch;
    const { rec } = await recording(async () => {
      await fetch("https://a.test/q", { method: "POST", body: "{}" });
      await fetch("https://b.test/x", { headers: { Cookie: "s=1" } });
      await fetch("https://c.test/x?api_key=1");
    });
    expect([...rec.unprobeable].sort()).toEqual([
      "POST a.test",
      "credentials for b.test",
      "one-off or secret URL on c.test",
    ]);
    expect([...rec.inputs.values()].map((i) => i.url)).toEqual(["https://b.test/x"]);
    expect([...rec.inputs.values()][0].headers).toBeUndefined();
    expect(unsafeUrl("https://x.test/a?t=1733500000")).toBe(true);
    expect(unsafeUrl("https://x.test/a?format=json&page=2")).toBe(false);
  });
  it("records a 404 a source tolerated, so its appearance later counts as a change", async () => {
    globalThis.fetch = vi.fn(async () => res("", 404)) as typeof fetch;
    const { rec } = await recording(async () => {
      await fetch("https://a.test/maybe.json");
    });
    expect(rec.inputs.get("https://a.test/maybe.json")?.hash).toBe("status 404");
  });
  it("compares a page without the parts that differ on every load: Cloudflare's email keys and challenge id, render-time stamps", () => {
    const page = (key: string, at: string) =>
      Buffer.from(
        `<a href="/cdn-cgi/l/email-protection#${key}"><span data-cfemail="${key}"></span></a><script>window.__CF$cv$params={r:'${key}',t:'x'};</script>{"dateModified":"${at}","score":61.5}{\\"dehydratedAt\\":17965${key.length},\\"dateModified\\":\\"${at}\\"}`,
      );
    const a = page("aa11", "2026-12-06T22:51:16.294Z"),
      b = page("bb22cc", "2026-12-06T22:51:16.919Z");
    const strip = noiseIn(a);
    expect(strip).toBeTruthy();
    expect(bodyHash(a, strip)).toBe(bodyHash(b, strip));
    expect(bodyHash(a, strip)).not.toBe(bodyHash(Buffer.from(a.toString().replace("61.5", "62.0")), strip));
    expect(noiseIn(Buffer.from('{"score": 1, "updated": "2026-12-06"}'))).toBeUndefined();
  });
  it("leaves fetches outside a recording alone", async () => {
    globalThis.fetch = vi.fn(async () => res("x")) as typeof fetch;
    await recording(async () => undefined);
    expect(await (await fetch("https://a.test/")).text()).toBe("x");
  });
  it("of what a browser page loads, keeps the site's own documents, scripts and data: not ads, not link prefetches, and a POST of its own makes it unaskable", async () => {
    const rec: Recording = { inputs: new Map(), unprobeable: new Set(), replayed: 0, sent: 0 };
    const r = (url: string, over: Partial<Parameters<typeof recordPageResponse>[1]> = {}) =>
      recordPageResponse(
        rec,
        {
          url,
          method: "GET",
          type: "document",
          status: 200,
          requestHeaders: { referer: "https://zapier.com/", accept: "text/html" },
          responseHeaders: { etag: '"p1"' },
          body: async () => Buffer.from("page"),
          ...over,
        },
        "https://zapier.com/benchmarks",
      );
    await r("https://zapier.com/benchmarks");
    await r("https://cdn.zapier.com/app.js", { type: "script" });
    await r("https://www.googletagmanager.com/gtm.js", { type: "script" });
    await r("https://zapier.com/pricing?_rsc=abc123", { type: "fetch" });
    await r("https://zapier.com/logo.png", { type: "image" });
    await r("https://ad.doubleclick.net/track", { method: "POST", type: "xhr" });
    expect([...rec.inputs.values()].map((i) => i.url)).toEqual([
      "https://zapier.com/benchmarks",
      "https://cdn.zapier.com/app.js",
    ]);
    expect([...rec.inputs.values()][0]).toMatchObject({
      page: "document",
      etag: '"p1"',
      headers: { accept: "text/html" },
    });
    expect(rec.unprobeable.size).toBe(0);
    await r("https://zapier.com/api/graphql", { method: "POST", type: "fetch" });
    expect([...rec.unprobeable]).toEqual(["page POST zapier.com"]);
    expect(siteOf("assets.andonlabs.com")).toBe("andonlabs.com");
    expect(siteOf("leaderboard.example.co.uk")).toBe("example.co.uk");
  });
});

describe("probe", () => {
  const input = (over: Partial<Input> = {}): Input => ({
    url: "https://a.test/d",
    hash: sha("same"),
    bytes: 4,
    etag: '"e1"',
    ...over,
  });
  const answer =
    (status: number, body = "", headers: Record<string, string> = {}) =>
    async () => ({ status, headers, body: Buffer.from(body) });
  it("a 304 is unchanged, and the request was conditional and carried the source's own headers", async () => {
    const seen: Record<string, string>[] = [];
    const p = new Prober(undefined, async (_u, h) => {
      seen.push(h);
      return { status: 304, headers: {}, body: Buffer.alloc(0) };
    });
    expect((await p.probe(input({ headers: { "user-agent": "ua", "cache-control": "no-cache" } }))).verdict).toBe(
      "same",
    );
    expect(seen[0]).toMatchObject({ "if-none-match": '"e1"', "user-agent": "ua" });
    // A conditional question may be answered by the publisher's CDN: the source's "no-cache" would send it to the origin for nothing.
    expect(seen[0]["cache-control"]).toBeUndefined();
    // With no validator to send, the question is the source's own request, headers and all.
    await p.probe(input({ etag: undefined, headers: { "cache-control": "no-cache" } }));
    expect(seen[1]).toMatchObject({ "cache-control": "no-cache" });
  });
  it("the same bytes are unchanged and bring newer validators; other bytes, another status or an error are changed", async () => {
    expect(await new Prober(undefined, answer(200, "same", { etag: '"e2"' })).probe(input())).toMatchObject({
      verdict: "same",
      etag: '"e2"',
    });
    expect((await new Prober(undefined, answer(200, "other")).probe(input())).verdict).toBe("changed");
    expect((await new Prober(undefined, answer(410)).probe(input())).verdict).toBe("changed");
    expect(
      (
        await new Prober(undefined, async () => {
          throw new Error("down");
        }).probe(input())
      ).verdict,
    ).toBe("changed");
    expect((await new Prober(undefined, answer(404)).probe(input({ hash: "status 404" }))).verdict).toBe("same");
    expect(
      (await new Prober(undefined, answer(200, "it exists now")).probe(input({ hash: "status 404" }))).verdict,
    ).toBe("changed");
  });
  it("a body is compared without what its input says to strip", async () => {
    const strip = 'views="\\d+"';
    const i = input({ etag: undefined, strip, hash: bodyHash(Buffer.from('<v views="1"/>new video'), strip) });
    expect((await new Prober(undefined, answer(200, '<v views="999"/>new video')).probe(i)).verdict).toBe("same");
    expect((await new Prober(undefined, answer(200, '<v views="999"/>another video')).probe(i)).verdict).toBe(
      "changed",
    );
  });
  it("a redirect that names the same entity as before is unchanged without being followed", async () => {
    let calls = 0;
    const p = new Prober(undefined, async () => {
      calls++;
      return { status: 307, headers: { location: "/elsewhere", "x-linked-etag": '"abc"' }, body: Buffer.alloc(0) };
    });
    expect((await p.probe(input({ etag: '"abc"' }))).verdict).toBe("same");
    expect(calls).toBe(1);
  });
  it("past the deadline nothing is known, and the same address asked by two sources is asked once", async () => {
    let calls = 0;
    const p = new Prober(
      undefined,
      (_u, _h, signal) =>
        new Promise((_ok, no) => {
          calls++;
          signal.addEventListener("abort", () => no(new Error("deadline")));
        }),
    );
    const both = Promise.all([p.source([input()]), p.source([input()])]);
    p.deadline();
    expect((await both).map((r) => r.verdict)).toEqual(["unknown", "unknown"]);
    expect(calls).toBe(1);
  });
  it("up to half of a source's addresses may be carried for one round; more than half may not", async () => {
    expect([carryLimit(1), carryLimit(2), carryLimit(5), carryLimit(56)]).toEqual([1, 1, 2, 28]);
    const now = 1_000_000_000_000;
    const hang = (late: string[]) => (u: URL, _h: Record<string, string>, signal: AbortSignal) =>
      late.includes(u.pathname)
        ? new Promise<never>((_ok, no) => signal.addEventListener("abort", () => no(new Error("deadline"))))
        : Promise.resolve({ status: 304, headers: {}, body: Buffer.alloc(0) });
    const six = () =>
      ["a", "b", "c", "d", "e", "f"].map((n) => input({ url: `https://a.test/${n}`, sameAt: now - 15 * 60_000 }));
    const run = async (late: string[]) => {
      const p = new Prober(undefined, hang(late));
      const r = p.source(six(), { now, carryMs: 20 * 60_000 });
      setTimeout(() => p.deadline(), 5);
      return r;
    };
    expect(await run(["/d", "/e", "/f"])).toMatchObject({ verdict: "same", carried: 3 });
    expect((await run(["/c", "/d", "/e", "/f"])).verdict).toBe("unknown");
  });
  it("a source is changed if any address is; an address late once is carried by a recent answer, late twice is not", async () => {
    const now = 1_000_000_000_000;
    const slow = (late: string) => (u: URL, _h: Record<string, string>, signal: AbortSignal) =>
      u.pathname === late
        ? new Promise<never>((_ok, no) => signal.addEventListener("abort", () => no(new Error("deadline"))))
        : Promise.resolve({ status: 304, headers: {}, body: Buffer.alloc(0) });
    const inputs = () =>
      ["a", "b", "c", "d", "e", "f"].map((n) => input({ url: `https://a.test/${n}`, sameAt: now - 15 * 60_000 }));
    const run = async (list: Input[], late: string, carryMs: number, at = now) => {
      const p = new Prober(undefined, slow(late));
      const r = p.source(list, { now: at, carryMs, quickMs: 300 });
      setTimeout(() => p.deadline(), 5);
      return r;
    };
    expect(await run(inputs(), "/f", 35 * 60_000)).toMatchObject({ verdict: "same", carried: 1 });
    expect((await run(inputs(), "/f", 0)).verdict).toBe("unknown");
    const list = inputs();
    await run(list, "/f", 35 * 60_000);
    expect((await run(list, "/f", 35 * 60_000, now + 30 * 60_000)).verdict).toBe("unknown"); // /f last answered 45 minutes ago
    expect(
      (
        await new Prober(undefined, async (u) => ({
          status: u.pathname === "/c" ? 200 : 304,
          headers: {},
          body: Buffer.from("new"),
        })).source(inputs())
      ).verdict,
    ).toBe("changed");
    expect((await new Prober().source([])).verdict).toBe("changed");
  });
  it("content-hashed files are not asked: only the page naming them can change", async () => {
    expect(immutableUrl("https://x.test/_app/immutable/nodes/0.Sjvd2mX0.js")).toBe(true);
    expect(immutableUrl("https://x.test/assets/index-CD1Jl5Tt.js")).toBe(true);
    expect(immutableUrl("https://x.test/data/ai-leaderboards.3d8918a394e7f5566b50d13b0bf8ff7e.js")).toBe(true);
    expect(immutableUrl("https://x.test/data/leaderboard.json")).toBe(false);
    expect(immutableUrl("https://x.test/data/results-20261206.json")).toBe(false);
    let calls = 0;
    const p = new Prober(undefined, async () => {
      calls++;
      return { status: 304, headers: {}, body: Buffer.alloc(0) };
    });
    expect((await p.source([input(), input({ url: "https://a.test/app-CD1Jl5Tt.js" })])).verdict).toBe("same");
    expect(calls).toBe(1);
  });
  it("TLS sessions and the sites that refuse HTTP/2 survive a round trip to disk", () => {
    const s = new Sessions();
    s.set("a.test", Buffer.from("ticket"));
    s.set("h1:b.test", Buffer.alloc(0));
    const back = Sessions.from(s.toJSON());
    expect(back.get("a.test")?.toString()).toBe("ticket");
    expect(back.has("h1:b.test")).toBe(true);
    expect(back.changed).toBe(false);
    expect(Sessions.from("not json").size).toBe(0);
  });
});

describe("an address that refused the source", () => {
  it("is not asked when a wall refused it (how it treats one client says nothing about the next); a 404 and a busy server still are", async () => {
    const asked: string[] = [];
    const p = new Prober(undefined, async (u) => {
      asked.push(u.pathname);
      return u.pathname === "/soon"
        ? { status: 404, headers: {}, body: Buffer.alloc(0) }
        : u.pathname === "/busy"
          ? { status: 503, headers: {}, body: Buffer.alloc(0) }
          : { status: 200, headers: {}, body: Buffer.from("same") };
    });
    const v = await p.source([
      { url: "https://a.test/blocked", hash: "status 403", bytes: 0 },
      { url: "https://a.test/busy", hash: "status 503", bytes: 0 },
      { url: "https://a.test/soon", hash: "status 404", bytes: 0 },
      { url: "https://a.test/d", hash: sha("same"), bytes: 4 },
    ]);
    expect(v.verdict).toBe("same");
    expect(asked.sort()).toEqual(["/busy", "/d", "/soon"]);
  });
  it("a probe that is rate-limited or hits a failing server knows nothing; one that is refused outright, or finds the page gone, counts as changed", async () => {
    const status = (n: number) =>
      new Prober(undefined, async () => ({ status: n, headers: {}, body: Buffer.alloc(0) })).probe({
        url: "https://a.test/d",
        hash: sha("same"),
        bytes: 4,
        etag: '"e"',
      });
    expect((await status(429)).verdict).toBe("unknown");
    expect((await status(503)).verdict).toBe("unknown");
    expect((await status(403)).verdict).toBe("changed");
    expect((await status(404)).verdict).toBe("changed");
  });
});

describe("the deadline", () => {
  it("drops a request nobody has answered, and reads to the end a body that had started arriving", async () => {
    const http = await import("node:http");
    // /slow-body answers at once and holds the rest of its body until told; /silent never answers. No step here depends on
    // how fast the machine is: the deadline falls well after the answer began, and the body ends well after the deadline.
    let began!: () => void, finish!: () => void;
    const hasBegun = new Promise<void>((r) => {
        began = r;
      }),
      mayFinish = new Promise<void>((r) => {
        finish = r;
      });
    const server = http.createServer((req, res) => {
      if (req.url === "/slow-body") {
        res.writeHead(200, { "content-type": "text/plain" });
        res.write("new ", () => began());
        void mayFinish.then(() => res.end("page"));
      }
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
    try {
      const p = new Prober();
      const changed: Input = { url: `${base}/slow-body`, hash: sha("old page"), bytes: 8, etag: '"old"' },
        silent: Input = { url: `${base}/silent`, hash: sha("late"), bytes: 4 };
      const asking = Promise.all([p.probe(changed), p.probe(silent)]);
      await hasBegun;
      await pause(400);
      p.deadline();
      await pause(100);
      finish();
      const [a, b] = await asking;
      expect(a.verdict).toBe("changed");
      expect(a.body!.toString()).toBe("new page");
      expect(b.verdict).toBe("unknown");
      p.close();
    } finally {
      finish();
      server.closeAllConnections();
      server.close();
    }
  });
});

describe("a download that was cut short", () => {
  it("never passes for the file: the probe hands on no body, so the scrape asks for it again", async () => {
    const http = await import("node:http");
    const server = http.createServer((req, res) => {
      res.writeHead(200, { "content-type": "application/octet-stream", "content-length": "1000" });
      res.write("only the first part");
      setTimeout(() => res.socket?.destroy(), 30);
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    try {
      const p = new Prober();
      const r = await p.probe({
        url: `http://127.0.0.1:${(server.address() as { port: number }).port}/file.parquet`,
        hash: sha("the whole file"),
        bytes: 1000,
        etag: '"old"',
      });
      expect(r.verdict).toBe("changed");
      expect(r.body).toBeUndefined();
      p.close();
    } finally {
      server.close();
    }
  });
});

describe("a watched address that moves before its source does", () => {
  it("is taken as the new baseline when it changes, so one move is one later read", async () => {
    let body = "commit 1";
    const send = async () => ({ status: 200, headers: {}, body: Buffer.from(body) });
    const watch: Input = { url: "https://api.test/commits", hash: sha("commit 1"), bytes: 8, lag: true };
    expect((await new Prober(undefined, send).source([watch])).verdict).toBe("same");
    body = "commit 2";
    expect((await new Prober(undefined, send).source([watch])).verdict).toBe("changed");
    expect(watch.hash).toBe(sha("commit 2"));
    expect((await new Prober(undefined, send).source([watch])).verdict).toBe("same");
    // An ordinary address keeps its baseline until its source is scraped again: it goes on answering "changed".
    const plain: Input = { url: "https://api.test/data", hash: sha("commit 1"), bytes: 8 };
    expect((await new Prober(undefined, send).source([plain])).verdict).toBe("changed");
    expect((await new Prober(undefined, send).source([plain])).verdict).toBe("changed");
  });
});

describe("a scrape that follows a probe", () => {
  it("reads what the probe already has: kept bodies for what answered the same, the new bytes for what changed, the site only for the rest", async () => {
    const sent: string[] = [];
    let page = "page v1";
    globalThis.fetch = (async (u: string | URL | Request) => {
      const url = String(u);
      sent.push(url);
      return url.endsWith("/missing")
        ? res("", 404)
        : res(url.endsWith("/page") ? page : `data of ${url}`, 200, {
            etag: '"e"',
            "content-type": "application/json",
          });
    }) as typeof fetch;
    const keep = bodiesDir("replayed");
    const read = async () => {
      const out: string[] = [];
      for (const u of [
        "https://r.test/page",
        "https://r.test/a.json",
        "https://r.test/app.0123456789abcdef0123.js",
        "https://r.test/missing",
      ]) {
        const r = await fetch(u);
        out.push(`${r.status} ${await r.text()} ${r.headers.get("content-type") ?? ""}`.trim());
      }
      return out;
    };
    const first = await recording(read, { keep });
    expect(sent.length).toBe(4);
    expect(readFileSync(bodyFile(keep, "https://r.test/a.json"), "utf8")).toBe("data of https://r.test/a.json");
    const s = src({ id: "replayed", inputs: [...first.rec.inputs.values()] });
    // The probe: the page answered with other bytes (which it hands over), a.json answered the same, the 404 is still a 404; the hashed file is not asked.
    page = "page v2";
    sent.length = 0;
    const answers = new Map<
      string,
      {
        verdict: "same" | "changed" | "unknown";
        ms: number;
        bytes: number;
        body?: Buffer;
        mime?: string;
        etag?: string;
      }
    >([
      [
        "https://r.test/page",
        { verdict: "changed", ms: 1, bytes: 7, body: Buffer.from("page v2"), mime: "text/html", etag: '"e2"' },
      ],
      ["https://r.test/a.json", { verdict: "same", ms: 1, bytes: 0 }],
      ["https://r.test/missing", { verdict: "same", ms: 1, bytes: 0 }],
    ]);
    const replay = replayFrom(
      s,
      (i) => answers.get(i.url),
      (u) => /[a-f0-9]{16,}\.js$/.test(u),
    )!;
    const second = await recording(read, { replay, keep });
    expect(second.value).toEqual([
      "200 page v2 text/html",
      "200 data of https://r.test/a.json application/json",
      "200 data of https://r.test/app.0123456789abcdef0123.js application/json",
      "404",
    ]);
    expect(sent).toEqual([]);
    expect(second.rec).toMatchObject({ replayed: 4, sent: 0 });
    // What it recorded is what a real read would have: the page's new hash and validator, the others as they were.
    const by = (rec: Recording, u: string) => [...rec.inputs.values()].find((i) => i.url === u)!;
    expect(by(second.rec, "https://r.test/page")).toMatchObject({ hash: sha("page v2"), etag: '"e2"' });
    expect(by(second.rec, "https://r.test/a.json")).toMatchObject({
      hash: by(first.rec, "https://r.test/a.json").hash,
      etag: '"e"',
    });
    expect(by(second.rec, "https://r.test/missing").hash).toBe("status 404");
    expect(readFileSync(bodyFile(keep, "https://r.test/page"), "utf8")).toBe("page v2");
    // An address that did not answer in time, one the source has not read before, and a kept body that no longer matches are asked for.
    answers.set("https://r.test/a.json", { verdict: "unknown", ms: 1, bytes: 0 });
    writeFileSync(bodyFile(keep, "https://r.test/app.0123456789abcdef0123.js"), "tampered");
    const third = await recording(
      async () => {
        await read();
        await fetch("https://r.test/new");
      },
      { replay, keep },
    );
    expect(sent.sort()).toEqual([
      "https://r.test/a.json",
      "https://r.test/app.0123456789abcdef0123.js",
      "https://r.test/new",
    ]);
    expect(third.rec).toMatchObject({ replayed: 2, sent: 3 });
    // A wall that refused the scraper is answered as it answered then, without asking: the next full scrape tries it.
    const walled = replayFrom(
      src({ id: "replayed", inputs: [{ url: "https://r.test/site", hash: "status 403", bytes: 0 }] }),
      () => undefined,
      () => false,
    )!;
    expect(walled("https://r.test/site")).toMatchObject({ status: 403 });
    // A source that cannot be asked again, a live one and one with watched addresses are always read from the site.
    expect(
      replayFrom(
        src({ unprobeable: ["POST r.test"] }),
        () => undefined,
        () => false,
      ),
    ).toBeUndefined();
    expect(
      replayFrom(
        src({ live: true }),
        () => undefined,
        () => false,
      ),
    ).toBeUndefined();
    expect(
      replayFrom(
        src({ watching: [{ url: "https://r.test/count", hash: "h", bytes: 1 }] }),
        () => undefined,
        () => false,
      ),
    ).toBeUndefined();
  });
  it("keeps both versions of the first pages that changed, and can say where they differ", async () => {
    globalThis.fetch = (async () => res('<p>score 7</p><i data-visit="aaa111">', 200)) as typeof fetch;
    const keep = bodiesDir("moved");
    const first = await recording(
      async () => {
        await fetch("https://m.test/board");
      },
      { keep },
    );
    const s = src({ id: "moved", inputs: [...first.rec.inputs.values()] });
    const replay = replayFrom(
      s,
      () => ({ verdict: "changed", ms: 1, bytes: 9, body: Buffer.from('<p>score 7</p><i data-visit="bbb222">') }),
      () => false,
    )!;
    const second = await recording(
      async () => {
        await fetch("https://m.test/board");
      },
      { replay, keep },
    );
    const [m] = [...second.rec.moved!.values()];
    expect(m.url).toBe("https://m.test/board");
    expect(firstDifference(m.was, m.now)).toMatch(/"aaa111" -> "bbb222" \(6 of 37 bytes replaced by 6\)$/);
    // With that part named as noise, nothing differs.
    expect(firstDifference(m.was, m.now, 'data-visit="[a-z0-9]+"')).toBeUndefined();
    expect(firstDifference(Buffer.from("abc"), Buffer.from("abcd"))).toBe(
      'after "abc": "" -> "d" (0 of 3 bytes replaced by 1)',
    );
  });
  it("names the Next.js row that differs, not the build's file names", () => {
    const page = (chunk: string, score: string) =>
      Buffer.from(
        `<script src="/_next/static/chunks/${chunk}.js"></script><script>self.__next_f.push([1,${JSON.stringify(`1:I[123,["/_next/static/chunks/${chunk}.js"],"Board"]\n2:{"model":"m1","speed":${score}}\n`)}])</script>`,
      );
    // Another build with the same data: nothing the probe counts differs.
    expect(firstDifference(page("aaa", "12.5"), page("bbb", "12.5"))).toBeUndefined();
    expect(firstDifference(page("aaa", "12.5"), page("bbb", "13.1"))).toBe(
      'after "{\\"model\\":\\"m1\\",\\"speed\\":1": "2.5" -> "3.1" (rows: 1 gone, 1 new)',
    );
  });
  it("a probe keeps the new body of an address that changed, and only of that", async () => {
    const p = new Prober(undefined, async (u) => ({
      status: 200,
      headers: { "content-type": "text/plain", etag: '"n"' },
      body: Buffer.from(u.pathname === "/moved" ? "new" : "same"),
    }));
    const moved: Input = { url: "https://a.test/moved", hash: sha("old"), bytes: 3 },
      still: Input = { url: "https://a.test/still", hash: sha("same"), bytes: 4 };
    expect((await p.source([moved, still])).verdict).toBe("changed");
    expect(p.answer(moved)).toMatchObject({ verdict: "changed", mime: "text/plain", etag: '"n"' });
    expect(p.answer(moved)!.body!.toString()).toBe("new");
    expect(p.answer(still)).toMatchObject({ verdict: "same" });
    expect(p.answer(still)!.body).toBeUndefined();
  });
});

describe("what a scrape leaves in the cache", () => {
  it("a scrape that read the probe's answers keeps the time and date of the last full read; only a source read entirely by plain requests can be read that way", () => {
    const st = empty(),
      inputs: Input[] = [{ url: "https://a.test/d", hash: "h", bytes: 1 }];
    recordScrape(st, "r", "r.ts", {
      result: result(["A"]),
      inputs,
      unprobeable: [],
      ms: 4_000,
      at: 1_000,
      replayable: true,
    });
    expect(st.sources.r).toMatchObject({ ms: 4_000, realAt: 1_000, replayable: true });
    recordScrape(st, "r", "r.ts", {
      result: result(["A", "B"]),
      inputs,
      unprobeable: [],
      ms: 30,
      at: 9_000,
      replayed: true,
      replayable: true,
    });
    expect(st.sources.r).toMatchObject({ at: 9_000, ms: 4_000, realAt: 1_000 });
    recordScrape(st, "r", "r.ts", {
      result: result(["A", "B"]),
      inputs,
      unprobeable: ["POST a.test"],
      ms: 5_000,
      at: 12_000,
      replayable: true,
    });
    expect(st.sources.r).toMatchObject({ ms: 5_000, realAt: 12_000, replayable: false });
  });
  it("a read that lost benchmarks or most of its rows is held: the last result stays until a read an hour later agrees", () => {
    const st = empty(),
      inputs: Input[] = [{ url: "https://a.test/d", hash: "h", bytes: 1 }];
    const two: ScrapeResult = {
      ...result(["A", "B"]),
      benchmarks: [
        { id: "b1", name: "b1" },
        { id: "b2", name: "b2" },
      ] as ScrapeResult["benchmarks"],
      rows: [
        { benchmarkId: "b1", modelLabel: "A", value: 1 },
        { benchmarkId: "b2", modelLabel: "A", value: 2 },
      ] as ScrapeResult["rows"],
    };
    const one: ScrapeResult = { ...two, benchmarks: two.benchmarks.slice(0, 1), rows: two.rows.slice(0, 1) };
    const T = 1_800_000_000_000;
    recordScrape(st, "h", "h.ts", { result: two, inputs, unprobeable: [], ms: 1, at: T });
    const full = st.sources.h.hash;
    // The publisher answers badly for a moment: one benchmark is missing.
    const held = recordScrape(st, "h", "h.ts", {
      result: one,
      inputs: [{ url: "https://a.test/d", hash: "h2", bytes: 1 }],
      unprobeable: [],
      ms: 1,
      at: T + 60_000,
    });
    expect(held).toMatchObject({ changed: false, held: ["b2"] });
    expect(st.sources.h).toMatchObject({ hash: full, dirty: 1, held: { lost: ["b2"], at: T + 60_000 } });
    expect(st.sources.h.inputs[0].hash).toBe("h2"); // what is asked next is what this read saw
    expect(loadResult("h")!.benchmarks.length).toBe(2);
    // Half an hour on it still reads that way: still held. An hour on: taken.
    expect(
      recordScrape(st, "h", "h.ts", { result: one, inputs, unprobeable: [], ms: 1, at: T + 31 * 60_000 }).held,
    ).toEqual(["b2"]);
    const taken = recordScrape(st, "h", "h.ts", { result: one, inputs, unprobeable: [], ms: 1, at: T + 62 * 60_000 });
    expect(taken).toMatchObject({ changed: true });
    expect(taken.held).toBeUndefined();
    expect(st.sources.h.held).toBeUndefined();
    expect(loadResult("h")!.benchmarks.length).toBe(1);
    // A read that is whole again clears a hold, and a read by other code is believed at once.
    recordScrape(st, "g", "g.ts", { result: two, inputs, unprobeable: [], ms: 1, at: T, code: "c1" });
    recordScrape(st, "g", "g.ts", { result: one, inputs, unprobeable: [], ms: 1, at: T + 1, code: "c1" });
    expect(st.sources.g.held).toBeDefined();
    recordScrape(st, "g", "g.ts", { result: two, inputs, unprobeable: [], ms: 1, at: T + 2, code: "c1" });
    expect(st.sources.g.held).toBeUndefined();
    expect(
      recordScrape(st, "g", "g.ts", { result: one, inputs, unprobeable: [], ms: 1, at: T + 3, code: "c2" }),
    ).toMatchObject({ changed: true });
  });
  it("a source that works again after failing reports what is new since its last good read, and a short read then is still held", () => {
    const inputs: Input[] = [{ url: "https://a.test/d", hash: "h", bytes: 1 }],
      T = 1_800_000_000_000;
    const failed = (id: string, res: ScrapeResult) => {
      const st = empty();
      recordScrape(st, id, `${id}.ts`, { result: res, inputs, unprobeable: [], ms: 1, at: T });
      Object.assign(st.sources[id], { ok: false, error: "503", fails: 4, failingSince: T + 1 });
      return st;
    };
    const back = failed("back", result(["A"]));
    expect(
      recordScrape(back, "back", "back.ts", {
        result: result(["A", "B"]),
        inputs,
        unprobeable: [],
        ms: 1,
        at: T + 60_000,
      }).fresh.labels.map((x) => x.label),
    ).toEqual(["B"]);
    const two: ScrapeResult = {
      ...result(["A"]),
      benchmarks: [
        { id: "b1", name: "b1" },
        { id: "b2", name: "b2" },
      ] as ScrapeResult["benchmarks"],
    };
    const short = failed("short", two);
    expect(
      recordScrape(short, "short", "short.ts", {
        result: { ...two, benchmarks: two.benchmarks.slice(0, 1) },
        inputs,
        unprobeable: [],
        ms: 1,
        at: T + 60_000,
      }),
    ).toMatchObject({ held: ["b2"], statusChanged: true });
    expect(short.sources.short).toMatchObject({ ok: true });
    expect(short.sources.short.failingSince).toBeUndefined();
  });
  it("what was learned about a source's probes holds for the code that read it then; other code starts clean", () => {
    const st = empty(),
      inputs: Input[] = [{ url: "https://a.test/d", hash: "h", bytes: 1 }];
    recordScrape(st, "t", "t.ts", { result: result(["A"]), inputs, unprobeable: [], ms: 1, at: 1, code: "c1" });
    Object.assign(st.sources.t, { probeMisses: 2, relapses: 3, missAt: 5, distrust: true, lane: "fast", checkMs: 210 });
    recordScrape(st, "t", "t.ts", { result: result(["A"]), inputs, unprobeable: [], ms: 1, at: 2, code: "c1" });
    expect(st.sources.t).toMatchObject({ probeMisses: 2, relapses: 3, distrust: true, lane: "fast" });
    recordScrape(st, "t", "t.ts", { result: result(["A"]), inputs, unprobeable: [], ms: 1, at: 3, code: "c2" });
    expect(st.sources.t).toMatchObject({ lane: "fast", checkMs: 210, code: "c2" });
    expect(st.sources.t.probeMisses ?? 0).toBe(0);
    expect(st.sources.t.distrust).toBeFalsy();
    expect(st.sources.t.relapses).toBeUndefined();
  });
  it("leaves out of a page's hash what differs on every load: a framework's render stamps, a bot check's request id, and what the source names", async () => {
    const page = (stamp: number, ray: string, token: string) =>
      `<script>{"dehydratedAt":${stamp},"state":{"data":{"score":7},"dataUpdatedAt":${stamp}}}</script><script>var u='/cdn-cgi/challenge-platform/scripts/jsd/main.js?ray=${ray}',</script><input value="${token}">`;
    let n = 0;
    const pages = [
      page(1796611598655, "a66036d8e9924584", "a".repeat(64)),
      page(1796611602355, "a66036e50899e41b", "b".repeat(64)),
      page(1796611602355, "a66036e50899e41b", "b".repeat(64)).replace('"score":7', '"score":8'),
    ];
    globalThis.fetch = (async () => res(pages[n++])) as typeof fetch;
    const hashes: string[] = [];
    for (let k = 0; k < 3; k++)
      hashes.push(
        [
          ...(
            await recording(
              async () => {
                await fetch("https://a.test/board");
              },
              { strip: "[0-9a-f]{64}" },
            )
          ).rec.inputs.values(),
        ][0].hash,
      );
    expect(hashes[0]).toBe(hashes[1]);
    expect(hashes[2]).not.toBe(hashes[1]);
    // Without the source's own pattern the per-visit token counts.
    n = 0;
    const plain = [];
    for (let k = 0; k < 2; k++)
      plain.push(
        [
          ...(
            await recording(async () => {
              await fetch("https://a.test/board");
            })
          ).rec.inputs.values(),
        ][0].hash,
      );
    expect(plain[0]).not.toBe(plain[1]);
  });
});

describe("a Next.js page rendered again", () => {
  // The page's content as Next sends it: rows in a quoted string, each with a number, naming each other by number.
  const page = (rows: string[], head = "") =>
    Buffer.from(
      `<html><head>${head}<title>Board</title></head><body><div>markup</div>` +
        rows.map((r) => `<script>self.__next_f.push([1,${JSON.stringify(r + "\n")}])</script>`).join("") +
        "<script>self.__next_f.push([0])</script></body></html>",
    );
  const first = page([
    '1:I[479520,["/_next/static/chunks/a.js"],"default"]',
    '2:["$","div",null,{"children":"$L3"}]',
    '3:{"rows":[{"model":"A","score":71.2},{"model":"B","score":68.4}],"price":"$$5"}',
  ]);
  it("is the same page when only the order, the rows' numbers and the build's module numbers differ", () => {
    const again = page(
      [
        '9:{"rows":[{"model":"A","score":71.2},{"model":"B","score":68.4}],"price":"$$5"}',
        'a:I[901484,["/_next/static/chunks/a.js"],"default"]',
        'b:["$","div",null,{"children":"$L9"}]',
      ],
      '<meta name="next-size-adjust" content=""/>',
    );
    expect(again.equals(first)).toBe(false);
    expect(bodyHash(again)).toBe(bodyHash(first));
  });
  it("is another page when anything a row holds changed: a score, two scores swapped, a price, a row added", () => {
    const h = bodyHash(first),
      other = (row3: string, more: string[] = []) =>
        bodyHash(
          page([
            '1:I[479520,["/_next/static/chunks/a.js"],"default"]',
            '2:["$","div",null,{"children":"$L3"}]',
            row3,
            ...more,
          ]),
        );
    expect(other('3:{"rows":[{"model":"A","score":71.3},{"model":"B","score":68.4}],"price":"$$5"}')).not.toBe(h);
    expect(other('3:{"rows":[{"model":"A","score":68.4},{"model":"B","score":71.2}],"price":"$$5"}')).not.toBe(h);
    expect(other('3:{"rows":[{"model":"A","score":71.2},{"model":"B","score":68.4}],"price":"$$6"}')).not.toBe(h);
    expect(
      other('3:{"rows":[{"model":"A","score":71.2},{"model":"B","score":68.4}],"price":"$$5"}', [
        '4:{"model":"C","score":90}',
      ]),
    ).not.toBe(h);
    expect(other('3:{"rows":[{"model":"A","score":71.2},{"model":"B","score":68.4}],"price":"$$5"}')).toBe(h);
  });
  it("reads a text row by its length: the row after it follows at once, under whatever number", () => {
    const text = "made available under a CC.";
    const withText = (a: string, b: string, words = text) =>
      Buffer.from(
        `<script>self.__next_f.push([1,${JSON.stringify(`${a}:T${Buffer.byteLength(words).toString(16)},${words}${b}:["$","p",null,{"children":"$${a}"}]\n7:{"score":7}\n`)}])</script>`,
      );
    expect(bodyHash(withText("18", "19"))).toBe(bodyHash(withText("11", "12")));
    expect(bodyHash(withText("18", "19"))).not.toBe(bodyHash(withText("18", "19", "made available under a GPL")));
  });
  it("is the same page after a deploy that left the data alone: other build file names, another route head number", () => {
    // Artificial Analysis, Dec 7: a deploy renamed every chunk and moved "h", and all 56 pages read as changed while the scores stood still.
    const built = (chunk: string, h: number, score = 71.2) =>
      page([
        `0:{"P":null,"c":["","models"],"t":{"t":{"s":"","h":${h},"d":{"r":"$L1"}}}}`,
        `1:["$","script","script-8",{"src":"/_next/static/immutable/chunks/${chunk}.js","async":true}]`,
        `2:HL["/_next/static/immutable/chunks/${chunk}-8.css","style"]`,
        `3:{"rows":[{"model":"A","score":${score}}]}`,
      ]);
    expect(bodyHash(built("0z9ch00zs6fxj", 512))).toBe(bodyHash(built("3k-2hvhxy_q7r", 160)));
    expect(bodyHash(built("0z9ch00zs6fxj", 512))).not.toBe(bodyHash(built("3k-2hvhxy_q7r", 160, 71.3)));
  });
  it("leaves out a deploy's own ids on any page: Vercel's deployment id and a build's commit in a meta tag", () => {
    // Vals AI, Dec 7: three deploys in an hour, each one changing all 120 of its pages by these two things alone.
    const vals = (sha: string, dpl: string, score = "68.4") =>
      Buffer.from(
        `<head><meta name="vals-commit-sha" content="${sha}"><script src="/_astro/BenchmarkView.BgHhZkZ8.js?dpl=${dpl}"></script></head><td>${score}</td>`,
      );
    const a = vals("cf209c782c87f093d1746e94dd19a355eb17ac28", "dpl_AH4vwKQHCtqBaz4Tab8Bq8Jou1pD"),
      b = vals("93c08350f53c5585e8be1b9ef668d2651ee07d1f", "dpl_Gk7fwWwdb825o6H2Wwg1nxTKxugM");
    expect(bodyHash(a, noiseIn(a))).toBe(bodyHash(b, noiseIn(b)));
    const moved = vals("93c08350f53c5585e8be1b9ef668d2651ee07d1f", "dpl_Gk7fwWwdb825o6H2Wwg1nxTKxugM", "68.5");
    expect(bodyHash(moved, noiseIn(moved))).not.toBe(bodyHash(a, noiseIn(a)));
  });
  it("leaves every other body compared byte for byte, and a source's own noise still left out", () => {
    expect(bodyHash(Buffer.from("plain"))).toBe(sha(Buffer.from("plain")));
    expect(bodyHash(Buffer.from('{"t":1,"v":7}'), '"t":\\d+')).toBe(bodyHash(Buffer.from('{"t":2,"v":7}'), '"t":\\d+'));
    const stamped = (t: number) => page([`1:{"renderedAt":${t},"score":7}`]);
    expect(bodyHash(stamped(1), '\\\\"renderedAt\\\\":\\d+')).toBe(bodyHash(stamped(2), '\\\\"renderedAt\\\\":\\d+'));
    expect(bodyHash(stamped(1))).not.toBe(bodyHash(stamped(2)));
  });
});

describe("side data", () => {
  it("a refresh keeps every answer; a build from the cache replays them and sends nothing", async () => {
    let calls = 0;
    globalThis.fetch = (async (u: string | URL | Request) => {
      calls++;
      const url = String(u);
      return url.endsWith("/down")
        ? res("no", 503)
        : res(`body of ${url} #${calls}`, 200, { "content-type": "application/json" });
    }) as typeof fetch;
    const read = async () => {
      const a = await fetch("https://s.test/a"),
        down = await fetch("https://s.test/down");
      return { a: await a.text(), type: a.headers.get("content-type"), down: down.status };
    };
    expect(await inSide("t1", "refresh", read)).toEqual({
      a: "body of https://s.test/a #1",
      type: "application/json",
      down: 503,
    });
    expect(calls).toBe(2);
    // From the cache: the kept answer; what failed at the refresh fails at once (a 404 is not retried), and so does an address never read.
    expect(await inSide("t1", "cache", read)).toEqual({
      a: "body of https://s.test/a #1",
      type: "application/json",
      down: 404,
    });
    expect((await inSide("t1", "cache", () => fetch("https://s.test/never"))).status).toBe(404);
    expect(calls).toBe(2);
    // A request made outside a reader is not touched.
    expect(await (await fetch("https://s.test/a")).text()).toBe("body of https://s.test/a #3");
    // The next refresh replaces what was kept.
    expect((await inSide("t1", "refresh", read)).a).toBe("body of https://s.test/a #4");
    expect((await inSide("t1", "cache", read)).a).toBe("body of https://s.test/a #4");
  });
  it("the first read asks the network whatever the mode, and requests are told apart by method and body", async () => {
    let calls = 0;
    globalThis.fetch = (async (_u: string | URL | Request, init?: RequestInit) => {
      calls++;
      return res(`${init?.method ?? "GET"} ${init?.body ?? ""}`);
    }) as typeof fetch;
    const read = async () => [
      await (await fetch("https://s.test/q", { method: "POST", body: "one" })).text(),
      await (await fetch("https://s.test/q", { method: "POST", body: "two" })).text(),
    ];
    expect(await inSide("t2", "cache", read)).toEqual(["POST one", "POST two"]);
    expect(await inSide("t2", "cache", read)).toEqual(["POST one", "POST two"]);
    expect(calls).toBe(2);
  });
});

describe("source cache", () => {
  it("stores results, sees changes and what is new in them, tracks failure streaks, and keeps how a source is scheduled", () => {
    const st = empty();
    const run = (r?: ScrapeResult, error?: string, urls = ["https://a.test/1"]) =>
      recordScrape(st, "s", "s.ts", {
        result: r,
        error,
        inputs: urls.map((url) => ({ url, hash: "h", bytes: 1 })),
        unprobeable: [],
        ms: 5,
        at: Date.now(),
      });
    expect(run(result(["GPT-6"]))).toMatchObject({ changed: true, fresh: { labels: [], benchmarks: [] } });
    expect(loadResult("s")?.rows).toHaveLength(1);
    expect(loadResult("s")?.raw).toEqual({});
    expect(run(result(["GPT-6"])).changed).toBe(false);
    st.sources.s.lane = "fast";
    st.sources.s.checkMs = 120;
    st.sources.s.probeMisses = 1;
    expect(run(result(["GPT-6", "Kimi K4"]))).toMatchObject({
      changed: true,
      fresh: { labels: [{ label: "Kimi K4" }] },
    });
    expect(st.sources.s).toMatchObject({ lane: "fast", checkMs: 120, probeMisses: 1 });
    expect(run(undefined, "403")).toMatchObject({ changed: true, statusChanged: true });
    expect(run(undefined, "403")).toMatchObject({ changed: false, statusChanged: false });
    expect(st.sources.s.fails).toBe(2);
    expect(run(result(["GPT-6", "Kimi K4"])).statusChanged).toBe(true);
    expect(st.sources.s.fails).toBeUndefined();
    // Same result from different addresses: asking the old ones again proves nothing.
    run(result(["GPT-6", "Kimi K4"]), undefined, ["https://a.test/2"]);
    expect(st.sources.s.unprobeable).toContain("its addresses change between runs");
  });
  it("new addresses are no worry when a page read both times changed and named them, or when other code chose them", () => {
    const st = empty(),
      page = (hash: string): Input => ({ url: "https://a.test/article", hash, bytes: 9 }),
      chunk = (name: string): Input => ({ url: `https://a.test/_next/${name}.js`, hash: "c", bytes: 9 });
    const rec = (inputs: Input[], code?: string) =>
      recordScrape(st, "n", "n.ts", { result: result(["A"]), inputs, unprobeable: [], ms: 1, at: 1, code });
    rec([page("p1"), chunk("old")], "c1");
    // The site was deployed again: the article names another chunk, and the article's own bytes say so.
    rec([page("p2"), chunk("new")], "c1");
    expect(st.sources.n.unprobeable).toEqual([]);
    // The article is byte for byte the same and still another file was read: the source made that address up (a date, a counter).
    rec([page("p2"), chunk("newer")], "c1");
    expect(st.sources.n.unprobeable).toEqual(["its addresses change between runs"]);
    // Other code reads other addresses (Benchmark Heaven moved from the site's API to the repository's file).
    rec([{ url: "https://raw.test/dataset.json", hash: "d", bytes: 9 }], "c2");
    expect(st.sources.n.unprobeable).toEqual([]);
  });
  it("notes do not count as a change; scores and announcements do; a new board or announcement is named", () => {
    const a = result(["x"]);
    expect(stableResultHash({ ...a, notes: ["other"], raw: {} })).toBe(stableResultHash(a));
    expect(stableResultHash(result(["x"], 2))).not.toBe(stableResultHash(a));
    expect(stableResultHash({ ...a, discoveries: ["new board"] })).not.toBe(stableResultHash(a));
    expect(
      stableResultHash({
        ...a,
        scoreCurves: [{ benchmarkId: "b", slope: 1, difficulty: 2, scaleMax: 100, weight: 1 }],
      }),
    ).not.toBe(stableResultHash(a));
    expect(freshIn(a, { ...result(["x"], 1, "b2"), discoveries: ["a new eval page"] })).toEqual({
      labels: [],
      benchmarks: ["b2"],
      discoveries: ["a new eval page"],
    });
  });
  it("carries the first cache format over, and survives a save and load", () => {
    writeFileSync(
      path.join(dir, "state.json"),
      JSON.stringify({
        version: 1,
        sources: {
          a: { id: "a", file: "a.ts", at: 5, ok: true, hash: "h", inputs: [], unprobeable: [], history: [true], ms: 9 },
        },
        lastBuildAt: 1,
      }),
    );
    const st = loadState();
    expect(st.version).toBe(2);
    expect(st.sources.a).toMatchObject({ id: "a", at: 5, ok: true, ms: 9 });
    st.lastSweepAt = 7;
    saveState(st);
    expect(loadState().lastSweepAt).toBe(7);
  });
});

describe("schedule", () => {
  const now = 1_800_000_000_000,
    c = cadence(0),
    date = "2026-12-06";
  const state = (sources: SourceState[], over: Partial<CacheState> = {}): CacheState => ({
    version: 2,
    sources: Object.fromEntries(sources.map((s) => [s.id, s])),
    lastBuildDate: date,
    lastSweepAt: now,
    lastSlowAt: now,
    lastHeavyAt: now,
    lastRoutineAt: now,
    lastLiveAt: now,
    ...over,
  });
  it("a source is asked, scraped to check it, or left to the live batch", () => {
    expect(kindOf(src())).toBe("ask");
    expect(kindOf(src({ unprobeable: ["POST a.test"] }))).toBe("scrape");
    // A page that differs on every load is still asked (the scrape after it reads the probe's download), and with the sweeps;
    // a source that reads more than it is asked about (a browser page) would load all of it again, and is scraped instead.
    expect(kindOf(src({ probeMisses: 2, replayable: true }))).toBe("ask");
    expect(laneOf(src({ probeMisses: 2, replayable: true, lane: "fast", checkMs: 200 }))).toBe("sweep");
    expect(kindOf(src({ probeMisses: 2 }))).toBe("scrape");
    // Nothing left to ask (the site refused the scraper, and what a refusal says to a probe means nothing): scraped.
    expect(
      kindOf(
        src({
          inputs: [
            { url: "https://a.test/blocked", hash: "status 403", bytes: 0 },
            { url: "https://a.test/app.0123456789abcdef0123.js", hash: "h", bytes: 9 },
          ],
        }),
      ),
    ).toBe("scrape");
    expect(kindOf(src({ inputs: [{ url: "https://a.test/soon", hash: "status 404", bytes: 0 }] }))).toBe("ask");
    expect(kindOf(src({ distrust: true }))).toBe("scrape");
    expect(kindOf(src({ live: true, inputs: [] }))).toBe("live");
    expect(
      kindOf(src({ live: true, inputs: [], watching: [{ url: "https://a.test/count", hash: "h", bytes: 9 }] })),
    ).toBe("ask");
  });
  it("the fast lane is earned by two quick trials and lost by two late answers; the others follow the time a check takes", () => {
    const s = src({ checkMs: 250 });
    expect(laneOf(s)).toBe("sweep");
    tried(s, 1, now);
    expect(laneOf(s)).toBe("sweep");
    tried(s, 0.95, now);
    expect(laneOf(s)).toBe("fast");
    measured(s, "fast", undefined, now);
    expect(laneOf(s)).toBe("fast");
    measured(s, "fast", 240, now);
    measured(s, "fast", undefined, now);
    expect(laneOf(s)).toBe("fast"); // not two running
    measured(s, "fast", undefined, now);
    expect(laneOf(s)).toBe("sweep");
    expect(s.trialAfter).toBe(now + 6 * HOUR);
    const slow = src({ checkMs: 900 });
    tried(slow, 0.5, now);
    expect(slow.trialAfter).toBe(now + 6 * HOUR);
    expect(laneOf(src({ checkMs: 2_000 }))).toBe("slow");
    expect(laneOf(src({ checkMs: 9_000 }))).toBe("heavy");
    expect(laneOf(src({ unprobeable: ["page POST x"], ms: 900 }))).toBe("sweep");
    expect(laneOf(src({ unprobeable: ["page POST x"], ms: 14_000 }))).toBe("heavy");
    // A page with no validator that is too big to download every run stays out of the fast lane however quick it is.
    expect(laneOf(src({ lane: "fast", inputs: [{ url: "https://a.test/big", hash: "h", bytes: 900_000 }] }))).toBe(
      "sweep",
    );
    const m = src({ checkMs: 1_000 });
    measured(m, "sweep", undefined, now);
    measured(m, "sweep", undefined, now);
    expect(m.checkMs).toBe(DEADLINE.sweep * 1.3);
  });
  it("an ordinary run asks the fast lane and tries a few sweep-lane sources; a sweep adds its lane, the scrape-checked and the audit", () => {
    const fast = src({ id: "fast", lane: "fast", at: now }),
      sweep = src({ id: "sweep", checkMs: 600, at: now }),
      page = src({ id: "page", unprobeable: ["page POST x"], ms: 700, at: now }),
      old = src({ id: "old", checkMs: 600, at: now - 8 * DAY, checkedAt: now });
    const live = src({ id: "live", live: true, inputs: [], at: now }),
      noisy = src({ id: "noisy", probeMisses: 2, replayable: true, lane: "fast", checkMs: 200, ms: 500, at: now });
    const quietRun = planTick(state([fast, sweep, page, old, live, noisy]), now + 15 * 60_000, { date, cadence: c });
    expect(quietRun).toMatchObject({
      lanes: ["fast"],
      ask: [{ id: "fast", lane: "fast" }],
      scrape: [],
      audit: [],
      routine: false,
      live: false,
    });
    expect(quietRun.trial.map((t) => t.id).sort()).toEqual(["old", "sweep"]);
    const sweepRun = planTick(state([fast, sweep, page, old, live, noisy]), now + 2 * HOUR, { date, cadence: c });
    expect(sweepRun.lanes).toEqual(["fast", "sweep"]);
    expect(sweepRun.ask.map((a) => a.id).sort()).toEqual(["fast", "noisy", "old", "sweep"]);
    expect(sweepRun.scrape.map((a) => a.id).sort()).toEqual(["page"]);
    expect(sweepRun.audit.map((a) => a.id)).toEqual(["old"]);
    expect(sweepRun.trial).toEqual([]);
  });
  it("a new day, a code change, a new or removed file and a named source are scraped now; a failed source is retried on a slowing schedule", () => {
    const a = src({ id: "a", file: "a.ts", code: "c1" }),
      b = src({ id: "b", file: "b.ts", code: "c1" }),
      never = src({ id: "never", file: "n.ts" });
    const failing = src({ id: "bad", file: "bad.ts", ok: false, fails: 1, failingSince: now - HOUR, code: "c1" }),
      dead = src({ id: "dead", file: "dead.ts", ok: false, fails: 40, failingSince: now - 15 * DAY, code: "c1" });
    const p = planTick(state([a, b, never, failing, dead]), now + 2 * HOUR, {
      date,
      cadence: c,
      files: ["a.ts", "n.ts", "bad.ts", "dead.ts", "new.ts"],
      code: { "a.ts": "c2", "n.ts": "c9", "bad.ts": "c1", "dead.ts": "c1" },
    });
    expect([...p.refresh]).toEqual([
      ["a", "its code changed"],
      ["never", "first read by this job"],
    ]);
    expect(p.newFiles).toEqual(["new.ts"]);
    expect(p.gone).toEqual(["b"]);
    expect(p.scrape).toEqual([{ id: "bad", lane: "sweep", why: "failed 1x" }]);
    expect(planTick(state([a]), now + 60_000, { date, cadence: c, only: ["a"] }).refresh.get("a")).toBe("asked for");
    expect(planTick(state([a]), now + 60_000, { date: "2026-12-07", cadence: c })).toMatchObject({
      lanes: ["fast", "sweep", "slow"],
      routine: true,
      live: true,
    });
    expect([...planTick(state([a, b]), now, { date, cadence: c, full: true }).refresh.keys()]).toEqual(["a", "b"]);
  });
  it("Artificial Analysis, Vals, Epoch and OpenRouter are asked every run, however noisy, late or slow their last checks were", () => {
    for (const id of [
      "aa",
      "aa-personality",
      "aa-robotics",
      "vals",
      "vals-sage",
      "vals-vibe-code-v1-1-1",
      "epoch-tasks",
      "epoch-furniture",
      "frontiermath",
      "openrouter",
    ])
      expect(everyRun({ id })).toBe(true);
    for (const id of ["arena", "scale", "metr", "aai", "valsy", "epochs"]) expect(everyRun({ id })).toBe(false);
    // Dec 7: AA noisy with a 7 s check sat in the three-day lane; Vals and Epoch, after a slow round, in the daily one.
    expect(laneOf(src({ id: "aa", probeMisses: 2, replayable: true, checkMs: 7_187, lane: "sweep" }))).toBe("fast");
    const vals = src({ id: "vals-sage", lane: "fast", checkMs: 3_178 });
    measured(vals, "fast", undefined, now);
    measured(vals, "fast", undefined, now);
    expect(laneOf(vals)).toBe("fast");
    expect(
      laneOf(
        src({
          id: "epoch-tasks",
          checkMs: 1_926,
          lane: "sweep",
          inputs: [{ url: "https://epoch.ai/data/benchmarks.csv", hash: "h", bytes: 4_303_402, etag: 'W/"e"' }],
        }),
      ),
    ).toBe("fast");
    // Everyone else still earns the lane.
    expect(laneOf(src({ id: "scale", probeMisses: 2, replayable: true, checkMs: 900, lane: "fast" }))).toBe("sweep");
    // And they are asked in an ordinary run, beside the fast lane.
    const p = planTick(
      state([
        src({ id: "aa", probeMisses: 2, replayable: true, checkMs: 7_187, at: now }),
        src({ id: "slowpoke", checkMs: 3_000, at: now }),
      ]),
      now + 15 * 60_000,
      { date, cadence: c },
    );
    expect(p.ask).toEqual([{ id: "aa", lane: "fast" }]);
  });
  it("a source sent to the slow lane by a bad hour is tried for the fast lane again, as one in the sweep lane is", () => {
    const slow = src({ id: "slow", checkMs: 2_500, at: now }),
      later = src({ id: "later", checkMs: 2_500, at: now, trialAfter: now + DAY }),
      noisyOne = src({ id: "noisy", checkMs: 2_500, at: now, probeMisses: 2, replayable: true });
    expect(laneOf(slow)).toBe("slow");
    const p = planTick(state([slow, later, noisyOne]), now + 15 * 60_000, { date, cadence: c });
    expect(p.trial).toEqual([{ id: "slow", lane: "fast" }]);
    tried(slow, 1, now);
    tried(slow, 1, now);
    expect(laneOf(slow)).toBe("fast");
  });
  it("a round in which most sources heard nothing, carried answers included, moves nobody out of a lane", () => {
    const checks = Array.from({ length: 10 }, (_, i) => ({ id: `s${i}`, lane: "fast" as const }));
    // The network down: 2 late, 8 carried by the round before. Counting only the late ones, a fifth of the lane, would send those 2 down.
    expect(stalledLanes(checks, () => false)).toEqual(new Set(["fast"]));
    expect(stalledLanes(checks, (id) => Number(id.slice(1)) < 7)).toEqual(new Set()); // 3 of 10 silent: each site's own trouble
    expect(stalledLanes([...checks, { id: "w", lane: "sweep" }], (id) => id !== "w")).toEqual(new Set(["sweep"]));
  });
  it("a page that keeps answering differently while its result holds leaves the fast lane, and comes back after waits that double", () => {
    const s = src({ lane: "fast" });
    missed(s, now);
    expect(noisy(s)).toBe(false);
    missed(s, now);
    expect(noisy(s)).toBe(true);
    expect(laneOf(s)).toBe("sweep");
    expect(s).toMatchObject({ probeMisses: 2, relapses: 1, missAt: now });
    steady(s, now + 11 * HOUR);
    expect(noisy(s)).toBe(true);
    steady(s, now + 12 * HOUR);
    expect(noisy(s)).toBe(false);
    expect(laneOf(s)).toBe("fast");
    // Back, and it misses again: the next wait is a day.
    missed(s, now + 13 * HOUR);
    expect(s).toMatchObject({ probeMisses: 2, relapses: 2 });
    steady(s, now + 13 * HOUR + 23 * HOUR);
    expect(noisy(s)).toBe(true);
    steady(s, now + 13 * HOUR + DAY);
    expect(noisy(s)).toBe(false);
    const often = src({ probeMisses: 2, relapses: 9, missAt: now });
    steady(often, now + 7 * DAY);
    expect(often.probeMisses).toBe(2);
    steady(often, now + 8 * DAY);
    expect(often.probeMisses).toBe(1);
  });
  it("a source whose watched address moved ahead of it is read with the next sweep, to the end", () => {
    const ahead = src({
      id: "ahead",
      lane: "fast",
      dirty: 1,
      ms: 53_000,
      inputs: [],
      watching: [{ url: "https://api.test/commits", hash: "h", bytes: 9, lag: true }],
    });
    const quiet = planTick(state([ahead]), now + 15 * 60_000, { date, cadence: c });
    expect(quiet.read.size).toBe(0);
    expect(quiet.ask.map((a) => a.id)).toEqual(["ahead"]);
    const sweep = planTick(state([ahead]), now + 2 * HOUR, { date, cadence: c });
    expect([...sweep.read.keys()]).toEqual(["ahead"]);
    expect(sweep.scrape).toEqual([]);
  });
  it("a site that now and then changes something its scores do not depend on is not noisy: an unchanged answer between two misses clears the count", () => {
    // Artificial Analysis adds a model to the list on every page: every page changes, the scores do not. Fifteen minutes on it answers "unchanged".
    const aa = src({ lane: "fast", replayable: true });
    missed(aa, now);
    unchanged(aa, now + 15 * 60_000);
    missed(aa, now + 3 * HOUR);
    unchanged(aa, now + 3 * HOUR + 15 * 60_000);
    expect(noisy(aa)).toBe(false);
    expect(laneOf(aa)).toBe("fast");
    // A page that differs on every load never answers "unchanged" between its misses.
    const page = src({ lane: "fast", replayable: true });
    missed(page, now);
    missed(page, now + 15 * 60_000);
    expect(noisy(page)).toBe(true);
    // Once noisy, an unchanged answer is a step back only when one is due.
    unchanged(page, now + HOUR);
    expect(noisy(page)).toBe(true);
    unchanged(page, now + 13 * HOUR);
    expect(noisy(page)).toBe(false);
  });
  it("a source whose pages take 0.4 s to answer (Artificial Analysis) is quick enough for the fast lane", async () => {
    // The clock is the test's own, so the 0.4 s is exact on any machine.
    vi.useFakeTimers({ toFake: ["setTimeout", "performance"] });
    let v;
    try {
      const p = new Prober(undefined, async () => {
        await new Promise((r) => setTimeout(r, 400));
        return { status: 304, headers: {}, body: Buffer.alloc(0) };
      });
      const asking = p.source(
        [
          { url: "https://aa.test/models", hash: "h", bytes: 9, etag: '"e"' },
          { url: "https://aa.test/trends", hash: "h", bytes: 9, etag: '"e"' },
        ],
        { quickMs: FAST_OK },
      );
      await vi.advanceTimersByTimeAsync(400);
      v = await asking;
    } finally {
      vi.useRealTimers();
    }
    expect(v.ms).toBe(400);
    expect(v.quick).toBe(1);
    const aa = src({ checkMs: 400 });
    tried(aa, v.quick, now);
    tried(aa, v.quick, now);
    expect(laneOf(aa)).toBe("fast");
    expect(FAST_OK).toBeLessThan(DEADLINE.fast);
    // A trial that found the site changed (it was sending whole pages) is not held against it; a late or unchanged answer is a trial.
    expect([countsAsTrial("changed"), countsAsTrial("same"), countsAsTrial("unknown")]).toEqual([false, true, true]);
  });
  it("a failed source whose retry runs out of time has failed again: after two it leaves the sweeps for the slower retries", () => {
    const hung = src({ id: "hung", ok: false, fails: 1, failingSince: now - HOUR });
    const sweep = () => planTick(state([hung]), now + 2 * HOUR, { date, cadence: c }).scrape.map((x) => x.lane);
    expect(sweep()).toEqual(["sweep"]);
    unanswered(hung);
    expect(sweep()).toEqual(["sweep"]);
    unanswered(hung);
    expect(sweep()).toEqual([]); // from now on with the slow lane, twice a day
    expect(
      planTick(state([hung], { lastSlowAt: now - 13 * HOUR }), now + 2 * HOUR, { date, cadence: c }).scrape,
    ).toEqual([{ id: "hung", lane: "slow", why: "failed 3x" }]);
    const fine = src({ id: "fine" });
    unanswered(fine);
    expect(fine.fails).toBeUndefined();
  });
  it("a source asked for hours without one answer, or whose last read was held, is read with the next sweep", () => {
    const silent = src({ id: "silent", lane: "fast", at: now - 5 * HOUR, checkedAt: now - 3 * HOUR }),
      fine = src({ id: "fine", lane: "fast", at: now - 5 * HOUR, checkedAt: now + HOUR });
    const heldBack = src({
      id: "held",
      lane: "fast",
      at: now,
      checkedAt: now + HOUR,
      dirty: 1,
      held: { hash: "x", at: now, lost: ["b2"] },
    });
    const sweep = planTick(state([silent, fine, heldBack]), now + 2 * HOUR, { date, cadence: c });
    expect([...sweep.read].sort()).toEqual([
      ["held", "its last read lost benchmarks"],
      ["silent", "its addresses have not answered"],
    ]);
    expect(sweep.ask.map((a) => a.id)).toEqual(["fine"]);
    expect(planTick(state([silent]), now + 15 * 60_000, { date, cadence: c }).read.size).toBe(0);
    // When most of them are silent the trouble is here, not with each site: they are asked as usual.
    const many = Array.from({ length: 12 }, (_, k) =>
      src({ id: `s${k}`, lane: "fast", at: now - 5 * HOUR, checkedAt: now - 3 * HOUR }),
    );
    const after = planTick(state(many), now + 2 * HOUR, { date, cadence: c });
    expect(after.read.size).toBe(0);
    expect(after.ask.length).toBe(12);
  });
  it("a file under sources/ that exports no source is opened once, and again only when its code changes", () => {
    const a = src({ id: "a", file: "a.ts", code: "c1" });
    const files = ["a.ts", "tables.ts"],
      code = { "a.ts": "c1", "tables.ts": "t1" };
    expect(planTick(state([a]), now + 60_000, { date, cadence: c, files, code }).newFiles).toEqual(["tables.ts"]);
    expect(
      planTick(state([a], { noSource: { "tables.ts": "t1" } }), now + 60_000, { date, cadence: c, files, code })
        .newFiles,
    ).toEqual([]);
    expect(
      planTick(state([a], { noSource: { "tables.ts": "t0" } }), now + 60_000, { date, cadence: c, files, code })
        .newFiles,
    ).toEqual(["tables.ts"]);
  });
  it("the budget stretches the cadence when the last day ran over it, and only then", () => {
    expect(cadence(0.5 * BUDGET_MS)).toMatchObject({ stretch: 1, sweepMs: 2 * HOUR, routineMs: 6 * HOUR });
    expect(cadence(0.97 * BUDGET_MS).stretch).toBe(1.25);
    expect(cadence(1.4 * BUDGET_MS)).toMatchObject({
      stretch: 2,
      sweepMs: 4 * HOUR,
      routineMs: 12 * HOUR,
      slowMs: DAY,
    });
    const st = empty();
    addSpend(st, now, 400);
    addSpend(st, now + 10 * 60_000, 600);
    addSpend(st, now - 30 * HOUR, 9_000);
    expect(spent24(st, now + 20 * 60_000)).toBe(1_000);
  });
});

describe("the scheduled run's announcements", () => {
  it("records a baseline of merged labels and unmatched names first, then announces each new line once", () => {
    const file = path.join(dir, "announced.txt");
    expect(
      announce(
        ['NEW_BENCHMARK aa: AA evaluation page "x"', 'MERGED_LABELS b1 m@max: "A" lost its row to "B"', "TICK quiet"],
        ['UNKNOWN_LABEL s "Mystery 1"'],
        file,
      ),
    ).toEqual(["New benchmark to add: aa: AA evaluation page x"]);
    expect(readFileSync(file, "utf8")).toContain("MERGED_LABELS_BASELINE");
    expect(
      announce(
        ['NEW_BENCHMARK aa: AA evaluation page "x"', 'MERGED_LABELS b1 m@max: "A" lost its row to "B"'],
        ['UNKNOWN_LABEL s "Mystery 1"'],
        file,
      ),
    ).toEqual([]);
    expect(
      announce(
        ['MERGED_LABELS b2 n@max: "C" lost its row to "D"'],
        ['UNKNOWN_LABEL s "Mystery 2"', 'UNKNOWN_LABEL t "Mystery 3"'],
        file,
      ),
    ).toEqual([
      "Possible merged model: b2 n@max: C lost its row to D",
      "Priors: 2 new unmatched model names, dropped until normalize.ts knows them: s Mystery 2;t Mystery 3",
    ]);
    expect(announce([], [], file)).toEqual([]);
  });
  it("says once when the set of failing sources changes, and nothing when it empties", () => {
    const file = path.join(dir, "failing.txt");
    expect(failingNote(["chessbench", "weightbench"], "2026-12-06", file)).toBe(
      "Priors scrape 2026-12-06: failing sources: chessbench weightbench — see logs/scrape.log",
    );
    expect(failingNote(["chessbench", "weightbench"], "2026-12-06", file)).toBeUndefined();
    expect(failingNote([], "2026-12-06", file)).toBeUndefined();
    expect(readFileSync(file, "utf8")).toBe("\n");
  });
  it("writes local time the way `date -Iseconds` does", () => {
    expect(isoLocal(new Date(2026, 11, 6, 9, 5, 7))).toMatch(/^2026-12-06T09:05:07[+-]\d\d:\d\d$/);
  });
});

describe("scrape health", () => {
  it("sums the schedule's runs from the ledger and keeps asked-for runs apart", async () => {
    const { summarize } = await import("../ops/scrape-health");
    const row = (t: string, wall: number, did: string, over = {}) =>
      ({
        t,
        wall,
        cpu: wall / 4,
        did,
        lanes: "fast",
        asked: 80,
        same: 80,
        changed: 0,
        unknown: 0,
        requests: 150,
        bytes: 200_000,
        scraped: [],
        reasons: [],
        stretch: 1,
        spent24: 0,
        ...over,
      }) as import("../scrape/job").Ledger;
    const d = summarize(
      [
        row("2026-12-05T10:00:00Z", 9_000, "published"),
        row("2026-12-06T10:00:00Z", 400, "quiet"),
        row("2026-12-06T10:15:00Z", 420, "quiet"),
        row("2026-12-06T10:30:00Z", 4_000, "published", { pushed: 2_200_000, lanes: "fast+sweep" }),
        row("2026-12-06T10:31:00Z", 60_000, "published", { extra: true, misses: ["aa"] }),
      ],
      Date.parse("2026-12-06T00:00:00Z"),
    );
    expect(d).toMatchObject({
      runs: 3,
      quiet: 2,
      published: 1,
      seconds: 4.82,
      extraRuns: 1,
      extraSeconds: 60,
      medianQuietMs: 420,
      misses: ["aa"],
    });
    expect(d.megabytes).toBeCloseTo(2.8, 5);
    expect(d.slowest[0]).toMatchObject({ wall: 4_000, lanes: "fast+sweep" });
  });
  it("takes when a failure streak began from the published snapshot, which predates the cache", async () => {
    const { snapshotFailingSince } = await import("../ops/scrape-health");
    const m = snapshotFailingSince({
      sources: [
        { sourceId: "chessbench", status: "failed", failingSince: "2026-11-22" },
        { sourceId: "aa", status: "ok" },
      ],
    });
    expect([...m]).toEqual([["chessbench", Date.parse("2026-11-22")]]);
  });
});

describe("publishing the live branch", () => {
  it("pushes only what changed as one commit, drops dated files past three days, and does nothing when nothing changed", async () => {
    const root = mkdtempSync(path.join(os.tmpdir(), "priors-live-")),
      remote = path.join(root, "remote.git"),
      work = path.join(root, "work");
    const env = {
      PRIORS_SOURCE_CACHE: path.join(root, "cache"),
      PRIORS_LIVE_REMOTE: remote,
      PRIORS_VERCEL_AUTH: path.join(root, "auth.json"),
    };
    const saved = { ...process.env };
    Object.assign(process.env, env);
    try {
      execFileSync("git", ["init", "-q", "--bare", remote]);
      mkdirSync(path.join(work, "data/snapshots"), { recursive: true });
      mkdirSync(path.join(work, "public/intro"), { recursive: true });
      const put = (f: string, body: string) => writeFileSync(path.join(work, f), body);
      put("data/snapshots/latest.json.gz", "day one");
      put("data/snapshots/2026-12-02.json.gz", "day one");
      put("public/intro/board.png", "png");
      const pub = await import("./publish");
      const now = Date.parse("2026-12-02T12:00:00Z");
      const first = pub.publishLive("2026-12-02", { workTree: work, now });
      expect(first).toMatchObject({ changed: true, bytes: 10 }); // "day one" once (the dated copy is the same blob) and the image
      const tree = (sha: string) =>
        execFileSync("git", ["--git-dir", remote, "ls-tree", "-r", "--name-only", sha], { encoding: "utf8" })
          .trim()
          .split("\n");
      expect(tree("data-live")).toEqual([
        "data/snapshots/2026-12-02.json.gz",
        "data/snapshots/latest.json.gz",
        "public/intro/board.png",
        "vercel.json",
      ]);
      expect(pub.publishLive("2026-12-02", { workTree: work, now })).toMatchObject({ changed: false, sha: first.sha });
      put("data/snapshots/latest.json.gz", "day six");
      put("data/snapshots/2026-12-06.json.gz", "day six");
      const core = {
        version: "v1",
        repaired: true,
        date: "2026-12-06",
        generatedAt: "2026-12-06T12:00:00Z",
        bytes: Buffer.from([0, 255, 31]),
      };
      let later = pub.publishLive("2026-12-06", { workTree: work, core, now: Date.parse("2026-12-06T12:00:00Z") });
      expect(later.changed).toBe(true);
      expect(later.files).toEqual([
        "data/snapshots/latest.json.gz",
        "data/snapshots/2026-12-06.json.gz",
        "data/snapshots/latest.core-p2.json.gz",
      ]);
      expect(
        execFileSync("git", ["--git-dir", remote, "show", "data-live:data/snapshots/latest.core-p2.json.gz"]),
      ).toEqual(core.bytes);
      expect(tree("data-live")).toEqual([
        "core-p2-meta",
        "data/snapshots/2026-12-06.json.gz",
        "data/snapshots/latest.core-p2.json.gz",
        "data/snapshots/latest.json.gz",
        "public/intro/board.png",
        "vercel.json",
      ]);
      // The pointer carries the proof about this exact latest file, and none once another publisher replaced the file.
      writeFileSync(path.join(root, "auth.json"), '{"token":"t"}');
      delete process.env.PRIORS_POINTER;
      const sent: unknown[] = [];
      globalThis.fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
        sent.push(JSON.parse(String(init?.body)).items[0].value.coreP2);
        return Response.json({});
      }) as unknown as typeof fetch;
      await pub.pointSite(later.sha);
      put("data/snapshots/latest.json.gz", "day six, later");
      await pub.pointSite(
        pub.publishLive("2026-12-06", { workTree: work, now: Date.parse("2026-12-06T13:00:00Z") }).sha,
      );
      expect(sent).toEqual([
        { version: "v1", repaired: true, date: core.date, generatedAt: core.generatedAt },
        undefined,
      ]);
      put("data/snapshots/latest.json.gz", "day six");
      later = pub.publishLive("2026-12-06", { workTree: work, core, now: Date.parse("2026-12-06T14:00:00Z") });
      // What changed since earlier datasets is published with the dataset, named in the pointer, and replaced by the next publish's.
      const withDelta = (from: string, at: string) =>
        pub.publishLive("2026-12-06", {
          workTree: work,
          core: { ...core, bytes: Buffer.from(at), deltas: [{ from, bytes: Buffer.from(from) }] },
          now: Date.parse(at),
        }).sha;
      withDelta("a".repeat(12), "2026-12-06T15:00:00Z");
      await pub.pointSite(withDelta("b".repeat(12), "2026-12-06T16:00:00Z"));
      expect(tree("data-live").filter((f) => f.startsWith("core-deltas/"))).toEqual([
        `core-deltas/${"b".repeat(12)}.json.gz`,
      ]);
      expect(sent.at(-1)).toMatchObject({ deltas: ["b".repeat(12)] });
      later = pub.publishLive("2026-12-06", { workTree: work, core, now: Date.parse("2026-12-06T17:00:00Z") });
      expect(tree("data-live").some((f) => f.startsWith("core-deltas/"))).toBe(false);
      // One commit, no history.
      expect(
        execFileSync("git", ["--git-dir", remote, "rev-list", "--count", "data-live"], { encoding: "utf8" }).trim(),
      ).toBe("1");
      // A checkout that lost its data files gets them back from what was published.
      rmSync(path.join(work, "data"), { recursive: true });
      pub.materializeLive(work);
      expect(readFileSync(path.join(work, "data/snapshots/latest.json.gz"), "utf8")).toBe("day six");
      expect(pub.remoteLiveSha()).toBe(later.sha);
    } finally {
      for (const k of Object.keys(env)) delete process.env[k];
      Object.assign(process.env, saved);
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("input keys", () => {
  it("the same address asked with other headers is another input", () => {
    expect(inputKey({ url: "https://a.test/x" })).toBe("https://a.test/x");
    expect(inputKey({ url: "https://a.test/x", headers: { rsc: "1" } })).not.toBe(
      inputKey({ url: "https://a.test/x" }),
    );
  });
});
