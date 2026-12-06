import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ScrapeResult } from "../../src/data/types";
import { markUnprobeable, recording, sha, unsafeUrl } from "./fetch-record";
import { inputChanged, sourceChanged } from "./probe";
import { isNoisy, loadResult, loadState, newItems, recordScrape, saveState, stableResultHash, type CacheState } from "./source-cache";
import { sourceFiles } from "./source-run";
import { codeRefresh, MAX_AGE_MS, planSource, tick, TIMER_MS } from "./tick";

let dir: string;
beforeAll(() => { dir = mkdtempSync(path.join(os.tmpdir(), "priors-cache-")); process.env.PRIORS_SOURCE_CACHE = dir; });
afterAll(() => { rmSync(dir, { recursive: true, force: true }); delete process.env.PRIORS_SOURCE_CACHE; });
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; vi.restoreAllMocks(); });

const result = (labels: string[], value = 1, bench = "b1"): ScrapeResult => ({
  benchmarks: [{ id: bench, name: bench } as ScrapeResult["benchmarks"][number]],
  rows: labels.map((l) => ({ benchmarkId: bench, modelLabel: l, value })) as ScrapeResult["rows"], raw: { "x.json": "{}" }, notes: ["n"],
});
const res = (body: string, status = 200, headers: Record<string, string> = {}) => new Response(status === 304 ? null : body, { status, headers });

describe("fetch recording", () => {
  it("records each GET's body hash and validators, and hands the body to the source intact", async () => {
    globalThis.fetch = vi.fn(async () => res("hello", 200, { etag: '"v1"' })) as typeof fetch;
    const { value, rec } = await recording(async () => (await fetch("https://a.test/data.json")).text());
    expect(value).toBe("hello");
    expect([...rec.inputs.values()]).toEqual([{ url: "https://a.test/data.json", hash: sha("hello"), bytes: 5, etag: '"v1"' }]);
    expect(rec.unprobeable.size).toBe(0);
  });
  it("marks POSTs, credentials, secret or one-off URLs and browser pages as not askable again", async () => {
    globalThis.fetch = vi.fn(async () => res("x")) as typeof fetch;
    const { rec } = await recording(async () => {
      await fetch("https://a.test/q", { method: "POST", body: "{}" });
      await fetch("https://b.test/x", { headers: { Cookie: "s=1" } });
      await fetch("https://c.test/x?api_key=1");
      markUnprobeable("reads a browser page");
    });
    expect([...rec.unprobeable].sort()).toEqual(["POST a.test", "credentials for b.test", "one-off or secret URL on c.test", "reads a browser page"].sort());
    expect([...rec.inputs.keys()]).toEqual(["https://b.test/x"]);
  });
  it("records a 404 a source tolerated, so its appearance later counts as a change", async () => {
    globalThis.fetch = vi.fn(async () => res("", 404)) as typeof fetch;
    const { rec } = await recording(async () => { await fetch("https://a.test/maybe.json"); });
    expect(rec.inputs.get("https://a.test/maybe.json")?.hash).toBe("status 404");
  });
  it("never writes down a URL that may carry a secret or a timestamp", () => {
    expect(unsafeUrl("https://x.test/a?token=abc")).toBe(true);
    expect(unsafeUrl("https://x.test/a?t=1733500000")).toBe(true);
    expect(unsafeUrl("https://x.test/a?format=json&page=2")).toBe(false);
  });
  it("leaves fetches outside a recording alone", async () => {
    const f = vi.fn(async () => res("x"));
    globalThis.fetch = f as typeof fetch;
    await recording(async () => undefined);
    const r = await fetch("https://a.test/");
    expect(await r.text()).toBe("x");
  });
});

describe("probe", () => {
  const input = () => ({ url: "https://a.test/d", hash: sha("same"), bytes: 4, etag: '"e1"' });
  it("a 304 is unchanged, and the request was conditional", async () => {
    const f = vi.fn(async (_u: string | URL | Request, init?: RequestInit) => { expect((init?.headers as Record<string, string>)["if-none-match"]).toBe('"e1"'); return res("", 304); });
    expect(await inputChanged(input(), f as typeof fetch)).toBe(false);
  });
  it("the same bytes are unchanged and refresh the validators; different bytes, a new status or an error are changed", async () => {
    const i = input();
    expect(await inputChanged(i, (async () => res("same", 200, { etag: '"e2"' })) as typeof fetch)).toBe(false);
    expect(i.etag).toBe('"e2"');
    expect(await inputChanged(input(), (async () => res("other")) as typeof fetch)).toBe(true);
    expect(await inputChanged(input(), (async () => res("", 500)) as typeof fetch)).toBe(true);
    expect(await inputChanged(input(), (async () => { throw new Error("down"); }) as typeof fetch)).toBe(true);
    expect(await inputChanged({ url: "https://a.test/m", hash: "status 404", bytes: 0 }, (async () => res("", 404)) as typeof fetch)).toBe(false);
  });
  it("a source with no recorded inputs always counts as changed", async () => {
    expect(await sourceChanged([])).toBe(true);
  });
});

describe("source cache", () => {
  it("stores results, sees changes and new models or boards, and tracks failure streaks", () => {
    const st: CacheState = { version: 1, sources: {} };
    const run = (r?: ScrapeResult, error?: string, urls = ["https://a.test/1"]) => recordScrape(st, "s", "s.ts", { result: r, error, inputs: urls.map((url) => ({ url, hash: "h", bytes: 1 })), unprobeable: [], ms: 5, at: Date.now() });
    expect(run(result(["GPT-6"]))).toMatchObject({ changed: true, fresh: [] });
    expect(loadResult("s")?.rows).toHaveLength(1);
    expect(loadResult("s")?.raw).toEqual({});
    expect(run(result(["GPT-6"]))).toMatchObject({ changed: false });
    expect(run(result(["GPT-6", "Kimi K4"]))).toMatchObject({ changed: true, fresh: ['model "Kimi K4"'] });
    expect(run(undefined, "403")).toMatchObject({ changed: true, statusChanged: true });
    expect(run(undefined, "403")).toMatchObject({ changed: false, statusChanged: false });
    expect(st.sources.s.fails).toBe(2);
    expect(run(result(["GPT-6", "Kimi K4"]))).toMatchObject({ statusChanged: true });
    expect(st.sources.s.fails).toBeUndefined();
    // Same result from different URLs: the old URLs prove nothing, so the source goes on a timer.
    run(result(["GPT-6", "Kimi K4"]), undefined, ["https://a.test/2"]);
    expect(st.sources.s.unprobeable).toContain("its URLs change between runs");
  });
  it("notes do not count as a change; scores and discoveries do", () => {
    const a = result(["x"]);
    expect(stableResultHash({ ...a, notes: ["other"], raw: {} })).toBe(stableResultHash(a));
    expect(stableResultHash(result(["x"], 2))).not.toBe(stableResultHash(a));
    expect(stableResultHash({ ...a, discoveries: ["new board"] })).not.toBe(stableResultHash(a));
    expect(newItems(a, result(["x"], 1, "b2"))).toEqual(["benchmark b2"]);
  });
  it("a source that changes on most scrapes is noisy", () => {
    const s = (h: boolean[]) => ({ id: "x", file: "x.ts", at: 0, ok: true, inputs: [], unprobeable: [], history: h, ms: 0 });
    expect(isNoisy(s([true, true, true, true, false, true]))).toBe(true);
    expect(isNoisy(s([false, false, true, false, false, false]))).toBe(false);
    expect(isNoisy(s([true, true]))).toBe(false);
  });
});

describe("tick planning", () => {
  const base = { id: "x", file: "x.ts", ok: true, inputs: [], unprobeable: [] as string[], history: [], ms: 0 };
  const now = 1_000_000_000_000;
  it("probes a probeable source, times the rest, retries failures", () => {
    expect(planSource({ ...base, at: now - 60_000 }, now)).toMatchObject({ probe: true });
    expect(planSource({ ...base, at: now - MAX_AGE_MS }, now)).toMatchObject({ due: true });
    expect(planSource({ ...base, unprobeable: ["POST a"], at: now - TIMER_MS + 1 }, now)).toMatchObject({ due: false });
    expect(planSource({ ...base, unprobeable: ["POST a"], at: now - TIMER_MS }, now)).toMatchObject({ due: true });
    expect(planSource({ ...base, unprobeable: ["reads a browser page"], at: now - TIMER_MS }, now)).toMatchObject({ due: false });
    expect(planSource({ ...base, ok: false, fails: 2, at: now - 1 }, now)).toMatchObject({ due: true });
    expect(planSource({ ...base, ok: false, fails: 9, at: now - 60_000 }, now)).toMatchObject({ due: false });
  });
  it("a scraper file change rescrapes that source; shared code rescrapes all; page code none", () => {
    expect(codeRefresh(["scripts/scrape/sources/aa.ts", "scripts/scrape/aa.test.ts", "docs/data.md"])).toEqual({ all: false, files: ["aa.ts"] });
    expect(codeRefresh(["scripts/scrape/harness.ts"]).all).toBe(true);
    expect(codeRefresh(["src/data/normalize.ts"]).all).toBe(true);
    expect(codeRefresh(["src/components/Header.tsx", "src/app/page.tsx"])).toEqual({ all: false, files: [] });
  });
});

describe("tick", () => {
  const date = "2026-12-06";
  async function warmState(): Promise<CacheState> {
    const st: CacheState = { version: 1, sources: {}, lastBuildDate: date, lastBuildAt: Date.now(), code: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim() };
    for (const f of await sourceFiles()) {
      const id = f.replace(/\.ts$/, "");
      st.sources[id] = { id, file: f, at: Date.now(), ok: true, hash: "h", inputs: [{ url: `https://pub.test/${id}`, hash: sha("same"), bytes: 4 }], unprobeable: [], history: [], ms: 1 };
    }
    return st;
  }
  it("a first run, or a new day, scrapes everything", async () => {
    expect((await tick(date, Date.now(), { version: 1, sources: {} })).decision).toBe(11);
    expect((await tick(date, Date.now(), { ...(await warmState()), lastBuildDate: "2026-12-05" })).decision).toBe(11);
  });
  it("with every publisher answering unchanged, nothing is scraped and no build runs", async () => {
    globalThis.fetch = vi.fn(async () => res("", 304)) as typeof fetch;
    const r = await tick(date, Date.now(), await warmState());
    expect(r).toMatchObject({ decision: 0, scraped: [] });
    expect(r.unchanged).toBe(r.probed);
  });
  it("a changed page gets its source scraped, and a source that breaks triggers a build", async () => {
    const st = await warmState();
    const id = Object.keys(st.sources).find((k) => k === "simplebench")!;
    globalThis.fetch = vi.fn(async (u: string | URL | Request) => String(u) === `https://pub.test/${id}` ? res("new") : String(u).startsWith("https://pub.test/") ? res("", 304) : res("", 503)) as typeof fetch;
    const r = await tick(date, Date.now(), st);
    expect(r.scraped).toEqual([id]);
    expect(r.decision).toBe(10);
    expect(st.sources[id].ok).toBe(false);
  });
  it("state survives a save and load", async () => {
    const st = await warmState();
    saveState(st);
    expect(Object.keys(loadState().sources).length).toBe(Object.keys(st.sources).length);
  });
});

describe("scrape health", () => {
  it("sums the last day's runs from the job log: quiet ones, builds, publishes and time", async () => {
    const { summarizeLog } = await import("../ops/scrape-health");
    const log = [
      "== 2026-12-05T10:00:00-05:00 scrape 2026-12-05", "TICK build in 7.0s", "TIMING published 40s", "== done 2026-12-05T10:00:50-05:00",
      "== 2026-12-06T10:00:00-05:00 scrape 2026-12-06", "TICK quiet in 3.0s", "== done 2026-12-06T10:00:04-05:00 (nothing new, 4s)",
      "== 2026-12-06T10:15:00-05:00 scrape 2026-12-06", "TICK build in 6.0s", "TIMING published 38s", "== done 2026-12-06T10:15:45-05:00",
    ].join("\n");
    expect(summarizeLog(log, Date.parse("2026-12-06T00:00:00-05:00"))).toEqual({ runs: 2, quiet: 1, builds: 1, published: 1, wallSec: 49, quietSec: [4] });
  });
});

describe("scrape health: failure start", () => {
  it("takes when a streak began from the published snapshot, which predates the cache", async () => {
    const { snapshotFailingSince } = await import("../ops/scrape-health");
    const m = snapshotFailingSince({ sources: [{ sourceId: "chessbench", status: "failed", failingSince: "2026-11-22" }, { sourceId: "aa", status: "ok" }] });
    expect([...m.keys()]).toEqual(["chessbench"]);
    expect(m.get("chessbench")).toBe(Date.parse("2026-11-22"));
  });
});
