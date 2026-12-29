import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Two small snapshots of different days, one served as the live file and one in the checkout, so a test can tell which it got.
const fixture = (date: string) => readFileSync(path.resolve("src/engine/fixtures", `${date}.json.gz`));
const LIVE = "2026-10-31",
  CHECKOUT = "2026-10-15",
  latest = fixture(LIVE);
const checkout = mkdtempSync(path.join(tmpdir(), "priors-load-"));
mkdirSync(path.join(checkout, "data/snapshots"), { recursive: true });
writeFileSync(path.join(checkout, "data/snapshots/latest.json.gz"), fixture(CHECKOUT));
afterAll(() => rmSync(checkout, { recursive: true, force: true }));

async function fresh() {
  vi.resetModules();
  return import("./load");
}

describe("live snapshot source", () => {
  beforeEach(() => {
    vi.stubEnv("SNAPSHOT_BASE_URL", "https://data.example/snapshots/");
    vi.spyOn(process, "cwd").mockReturnValue(checkout);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("shares the pinned core download and retries after a corrupt gzip", async () => {
    vi.stubEnv("SNAPSHOT_BASE_URL", undefined);
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("EDGE_CONFIG", "https://edge.example/config");
    vi.stubEnv("PRIORS_CORE_VERSION", "v1");
    const sha = "a".repeat(40),
      coreP2 = { version: "v1", date: "2026-12-19", generatedAt: "2026-12-19T12:00:00Z" };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ sha, coreP2, checked: new Date().toISOString() }))
      .mockResolvedValueOnce(new Response("broken"))
      .mockResolvedValueOnce(new Response(gzipSync("packed")));
    vi.stubGlobal("fetch", fetchMock);
    const { liveCore } = await fresh();
    const core = await liveCore();
    expect(core).toMatchObject(coreP2);
    expect(await core!.body()).toBeNull();
    const [a, b] = await Promise.all([core!.body(), core!.body()]);
    expect(a).toBe(b);
    expect(new TextDecoder().decode(a!)).toBe("packed");
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock).toHaveBeenLastCalledWith(
      expect.stringContaining("/" + sha + "/data/snapshots/latest.core-p2.json.gz"),
      expect.any(Object),
    );
    vi.stubEnv("PRIORS_CORE_VERSION", "v2");
    fetchMock.mockResolvedValueOnce(Response.json({ sha, coreP2, checked: new Date().toISOString() }));
    expect(await (await fresh()).liveCore()).toBeNull();
  });

  it("uses data-live by default on Cloudflare without pretending to be Vercel", async () => {
    vi.stubEnv("SNAPSHOT_BASE_URL", undefined);
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("PRIORS_CLOUDFLARE", "1");
    const fetchMock = vi.fn(async () => new Response(latest));
    vi.stubGlobal("fetch", fetchMock);
    const { loadSnapshot } = await fresh();
    expect((await loadSnapshot())?.date).toBe(LIVE);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://raw.githubusercontent.com/adamholter/priors/data-live/data/snapshots/latest.json.gz",
      expect.any(Object),
    );
  });

  it("reads the latest snapshot from the live base and keeps it for the TTL", async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response(latest));
    vi.stubGlobal("fetch", fetchMock);
    const { loadSnapshot } = await fresh();
    const a = await loadSnapshot();
    const b = await loadSnapshot();
    expect(a?.date).toBe(LIVE);
    expect(b).toBe(a);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://data.example/snapshots/latest.json.gz");
  });

  it("serves today's dated file from the live latest", async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response(latest));
    vi.stubGlobal("fetch", fetchMock);
    const { loadSnapshot } = await fresh();
    const live = await loadSnapshot();
    expect(await loadSnapshot(live!.date)).toBe(live);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("answers for today's mix library from the live latest, so the smart sprint runs in production", async () => {
    const library = { date: "2031-01-02", settingsKey: "x", columns: {}, mixes: {} };
    const fetchMock = vi.fn(async (_url: string) => new Response(gzipSync(JSON.stringify(library))));
    vi.stubGlobal("fetch", fetchMock);
    const { loadMixLibrary } = await fresh();
    expect((await loadMixLibrary("2031-01-02"))?.date).toBe("2031-01-02");
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://data.example/snapshots/latest.library.json.gz");
    expect(await loadMixLibrary("2031-01-01")).toBeNull();
  });

  it("falls back to the checkout when the live base is down", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    const { loadSnapshot } = await fresh();
    expect((await loadSnapshot())?.date).toBe(CHECKOUT);
  });

  it("ignores a live file that does not parse", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("not gzip")),
    );
    const { loadSnapshot } = await fresh();
    expect((await loadSnapshot())?.date).toBe(CHECKOUT);
  });

  it("reads only the checkout when no live base is set", async () => {
    vi.stubEnv("SNAPSHOT_BASE_URL", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { loadSnapshot } = await fresh();
    expect((await loadSnapshot())?.date).toBe(CHECKOUT);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not fetch dated files outside the last month", async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response(latest));
    vi.stubGlobal("fetch", fetchMock);
    const { loadSnapshot } = await fresh();
    await loadSnapshot();
    expect(await loadSnapshot("2020-01-01")).toBeNull();
    expect(await loadSnapshot("2999-01-01")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("data-live pointer", () => {
  const SHA_A = "a".repeat(40),
    SHA_B = "b".repeat(40);
  beforeEach(() => {
    vi.stubEnv("SNAPSHOT_BASE_URL", undefined);
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("EDGE_CONFIG", "https://edge-config.vercel.com/ecfg_test?token=t0k");
    vi.spyOn(process, "cwd").mockReturnValue(checkout);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  const fetcher = (pointer: () => unknown) =>
    vi.fn(async (url: string, _init?: RequestInit) =>
      url.includes("edge-config") ? Response.json(pointer()) : new Response(latest),
    );

  it("reads files at the commit the pointer names, and again only when it moves", async () => {
    let sha = SHA_A;
    const fetchMock = fetcher(() => ({ sha, checked: new Date().toISOString() }));
    vi.stubGlobal("fetch", fetchMock);
    const { loadSnapshot, resetLiveCommit } = await fresh();
    const a = await loadSnapshot();
    expect(fetchMock.mock.calls.map((c) => c[0])).toContain(
      `https://raw.githubusercontent.com/adamholter/priors/${SHA_A}/data/snapshots/latest.json.gz`,
    );
    expect(
      (fetchMock.mock.calls.find((c) => String(c[0]).includes("edge-config"))?.[1] as RequestInit).headers,
    ).toEqual({ authorization: "Bearer t0k" });
    resetLiveCommit();
    expect(await loadSnapshot()).toBe(a); // same commit: no new file read
    expect(fetchMock.mock.calls.filter((c) => String(c[0]).includes("raw.githubusercontent"))).toHaveLength(1);
    sha = SHA_B;
    resetLiveCommit();
    await loadSnapshot();
    expect(fetchMock.mock.calls.map((c) => c[0])).toContain(
      `https://raw.githubusercontent.com/adamholter/priors/${SHA_B}/data/snapshots/latest.json.gz`,
    );
  });

  it("falls back to the branch when the pointer has not been confirmed for a long time", async () => {
    const fetchMock = fetcher(() => ({ sha: SHA_A, checked: new Date(Date.now() - 14 * 3_600_000).toISOString() }));
    vi.stubGlobal("fetch", fetchMock);
    const { loadSnapshot } = await fresh();
    await loadSnapshot();
    expect(fetchMock.mock.calls.map((c) => c[0])).toContain(
      "https://raw.githubusercontent.com/adamholter/priors/data-live/data/snapshots/latest.json.gz",
    );
  });

  it("trusts a pointer confirmed a few hours ago: the job confirms it with each publish and every six hours, not every run", async () => {
    const fetchMock = fetcher(() => ({ sha: SHA_A, checked: new Date(Date.now() - 7 * 3_600_000).toISOString() }));
    vi.stubGlobal("fetch", fetchMock);
    const { loadSnapshot } = await fresh();
    await loadSnapshot();
    expect(fetchMock.mock.calls.map((c) => c[0])).toContain(
      `https://raw.githubusercontent.com/adamholter/priors/${SHA_A}/data/snapshots/latest.json.gz`,
    );
  });

  it("falls back to the branch when the pointer cannot be read", async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.includes("edge-config") ? new Response("no", { status: 401 }) : new Response(latest),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { loadSnapshot } = await fresh();
    expect((await loadSnapshot())?.date).toBe(LIVE);
    expect(fetchMock.mock.calls.map((c) => c[0])).toContain(
      "https://raw.githubusercontent.com/adamholter/priors/data-live/data/snapshots/latest.json.gz",
    );
  });
});

describe("finished days left out of the build", () => {
  const SHA = "c".repeat(40),
    at = (file: string) => `https://raw.githubusercontent.com/adamholter/priors/${SHA}/data/snapshots/${file}`;
  const library = gzipSync(JSON.stringify({ date: "2026-10-14", settingsKey: "x", columns: {}, mixes: {} }));
  beforeEach(() => {
    vi.stubEnv("SNAPSHOT_BASE_URL", undefined);
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("EDGE_CONFIG", "");
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", SHA);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  /** The loader with an empty checkout, and how often each address at the build's commit was asked for. */
  async function deployed(archive: (file: string) => Response) {
    const asked: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/data-live/"))
          return url.endsWith("/latest.json.gz") ? new Response(latest) : new Response("", { status: 404 });
        asked.push(url);
        return archive(url.split("/").pop()!);
      }),
    );
    const load = await fresh();
    vi.spyOn(await import("@/lib/runtime-files"), "readRuntimeFile").mockRejectedValue(new Error("not bundled"));
    return { ...load, asked };
  }

  it("reads an old day once, for every reader, from the commit the build was made from", async () => {
    const { loadSnapshot, readSnapshot, loadMixLibrary, asked } = await deployed(
      (f) => new Response(f.includes("library") ? library : latest),
    );
    const day = await loadSnapshot("2026-10-14");
    expect(day?.date).toBe(LIVE);
    expect(await loadSnapshot("2026-10-14")).toBe(day);
    expect(await readSnapshot("2026-10-14")).not.toBeNull();
    expect((await loadMixLibrary("2026-10-14"))?.date).toBe("2026-10-14");
    expect((await loadMixLibrary("2026-10-14"))?.date).toBe("2026-10-14");
    expect(asked).toEqual([at("2026-10-14.json.gz"), at("2026-10-14.library.json.gz")]);
  });

  it("remembers a day that does not exist, and asks again after a failure", async () => {
    let status = 404;
    const { loadSnapshot, loadMixLibrary, asked } = await deployed(() =>
      status === 200 ? new Response(latest) : new Response("", { status }),
    );
    for (let i = 0; i < 2; i++) expect(await loadMixLibrary("2026-09-06")).toBeNull();
    expect(asked).toHaveLength(1);
    status = 503;
    expect(await loadSnapshot("2026-10-14")).toBeNull();
    status = 200;
    expect(await loadSnapshot("2026-10-14")).not.toBeNull();
    expect(asked).toHaveLength(3);
  });

  it("asks for nothing outside the archive's days or its folder, or without a commit", async () => {
    const { loadSnapshot, loadMixLibrary, asked } = await deployed(() => new Response(latest));
    for (const date of ["2020-01-01", "2999-01-01", "2026-10-14/../../../../../other/repo/main/x"])
      expect(await loadMixLibrary(date)).toBeNull();
    expect(await loadSnapshot("2999-01-01")).toBeNull();
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "");
    expect(await loadSnapshot("2026-10-14")).toBeNull();
    expect(asked).toEqual([]);
  });
});

describe("bundled snapshots only", () => {
  beforeEach(() => {
    vi.stubEnv("SNAPSHOT_BASE_URL", "");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });
  it("falls back to each latest file only for its own date when dated files are absent", async () => {
    const { loadSnapshot, loadMixLibrary } = await fresh();
    // The mix library rebuilds on lineup changes and can lag the daily snapshot.
    // Exercise the fallback even on days when both dated files are checked in.
    const files = await import("@/lib/runtime-files");
    const read = files.readRuntimeFile;
    vi.spyOn(files, "readRuntimeFile").mockImplementation(async (file) => {
      if (file.startsWith("data/snapshots/latest.")) return read(file);
      throw new Error("No dated file");
    });
    const snapshot = (await loadSnapshot())!;
    const library = (await loadMixLibrary())!;
    expect((await loadSnapshot(snapshot.date))?.generatedAt).toBe(snapshot.generatedAt);
    expect(await loadSnapshot("1999-01-01")).toBeNull();
    expect((await loadMixLibrary(library.date))?.date).toBe(library.date);
    expect(await loadMixLibrary("1999-01-01")).toBeNull();
  });
});

describe("skipping the identity repair", () => {
  const SHA_A = "a".repeat(40),
    SHA_B = "b".repeat(40),
    OLD = "aa-k-exaone-2-0@default~aa-k-exaone-2-0-18721247",
    FIXED = "aa-k-exaone-2-0@default";
  // A file the repair changes, so the id that comes back says whether it ran.
  const file = gzipSync(
    JSON.stringify({
      date: "2026-12-24",
      generatedAt: "2026-12-24T12:00:00Z",
      labs: [],
      models: [],
      benchmarks: [],
      series: [],
      observations: [{ benchmarkId: "x", variantId: OLD, value: 1 }],
      variants: [
        {
          id: OLD,
          modelId: "aa-k-exaone-2-0",
          effort: "default",
          configuration: "aa-k-exaone-2-0-18721247",
          sourceModel: {
            id: "18721247-4e56",
            slug: "k-exaone-2-0",
            name: "K-EXAONE 2.0",
            url: "https://artificialanalysis.ai/models/k-exaone-2-0",
          },
        },
      ],
    }),
  );
  const pointed = (sha: string, core: object = {}) => ({
    sha,
    checked: new Date().toISOString(),
    coreP2: { version: "v1", repaired: true, date: "2026-12-24", generatedAt: "2026-12-24T12:00:00Z", ...core },
  });
  const ids = (s: Awaited<ReturnType<typeof import("./load").loadSnapshot>>) => [
    s?.variants[0].id,
    s?.observations[0].variantId,
  ];
  beforeEach(() => {
    vi.stubEnv("SNAPSHOT_BASE_URL", undefined);
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("EDGE_CONFIG", "https://edge-config.vercel.com/ecfg_test?token=t0k");
    vi.stubEnv("PRIORS_CORE_VERSION", "v1");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  const serve = (pointer: () => unknown) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => (url.includes("edge-config") ? Response.json(pointer()) : new Response(file))),
    );

  it.each([
    ["skips it for a file this build's code was proven on", pointed(SHA_A), undefined, OLD],
    ["repairs without the proof (an older publisher)", pointed(SHA_A, { repaired: undefined }), undefined, FIXED],
    ["repairs when the proof was made by other code", pointed(SHA_A, { version: "v0" }), undefined, FIXED],
    ["repairs without core data", { ...pointed(SHA_A), coreP2: undefined }, undefined, FIXED],
    [
      "repairs the branch's file when the pointer is out of date",
      { ...pointed(SHA_A), checked: "2026-01-01T00:00:00Z" },
      undefined,
      FIXED,
    ],
    ["repairs the branch's file when there is no pointer", null, undefined, FIXED],
    ["repairs a dated file", pointed(SHA_A), "2026-12-23", FIXED],
  ])("%s", async (_name, pointer, date, id) => {
    serve(() => pointer);
    const load = await fresh();
    vi.spyOn(await import("@/lib/runtime-files"), "readRuntimeFile").mockRejectedValue(new Error("not bundled"));
    expect(ids(await load.loadSnapshot(date))).toEqual([id, id]);
    vi.restoreAllMocks();
  });

  it.each([
    [true, OLD, FIXED],
    [false, FIXED, OLD],
  ])("keeps a commit's own proof (%s) when the pointer moves during the download", async (proof, first, second) => {
    let pointer = pointed(SHA_A, { repaired: proof }),
      arrive = () => {};
    const held = new Promise<void>((r) => {
      arrive = r;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("edge-config")) return Response.json(pointer);
        if (url.includes(SHA_A)) await held;
        return new Response(file);
      }),
    );
    const { loadSnapshot, resetLiveCommit, liveCommit } = await fresh();
    const a = loadSnapshot();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    pointer = pointed(SHA_B, { repaired: !proof });
    resetLiveCommit();
    expect(await liveCommit()).toBe(SHA_B);
    arrive();
    expect(ids(await a)).toEqual([first, first]);
    expect(ids(await loadSnapshot())).toEqual([second, second]);
  });
});
