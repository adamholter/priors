import { beforeEach, describe, expect, it, vi } from "vitest";
import { clientSnapshot, coreSnapshot } from "@/data/client-snapshot";
import { liveCore, loadSnapshot } from "@/data/load";
import { packSnapshot } from "@/data/packed-snapshot";
import type { Snapshot } from "@/data/types";
import { GET } from "./route";

vi.mock("@/data/load", () => ({ loadSnapshot: vi.fn(), liveCore: vi.fn(() => null) }));
vi.mock("@/data/packed-snapshot", { spy: true });

const snapshot = (value: number): Snapshot => ({
  version: 1,
  date: "2026-12-15",
  generatedAt: "2026-12-15T10:00:00Z",
  labs: [],
  models: [],
  variants: [],
  benchmarks: [],
  series: [],
  sources: [],
  observations: [
    { benchmarkId: "b", variantId: "m", value, ci: [40, 60], observedAt: "", sourceUrl: "https://example.com" },
  ],
});
const read = (query = "packed=2", tag?: string) =>
  GET(
    new Request(`https://test.local/api/snapshot?view=core&${query}`, {
      headers: tag ? { "If-None-Match": tag } : {},
    }),
  );

describe("core snapshot responses", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  it("uses the live version before downloading bytes and rechecks the fallback version", async () => {
    const s = snapshot(45),
      body = vi.fn(async (): Promise<ArrayBuffer | null> => new TextEncoder().encode("packed").buffer);
    vi.mocked(liveCore).mockResolvedValue({ date: s.date, generatedAt: s.generatedAt, body, delta: async () => null });
    try {
      expect((await read("packed=2", `"${s.generatedAt}-p2-dev"`)).status).toBe(304);
      expect(await (await GET(new Request("https://test.local/api/snapshot?view=meta"))).json()).toMatchObject({
        generatedAt: s.generatedAt,
      });
      expect(body).not.toHaveBeenCalled();
      expect(await (await read()).text()).toBe("packed");
      expect(loadSnapshot).not.toHaveBeenCalled();
      vi.mocked(loadSnapshot).mockResolvedValue({ ...s, generatedAt: "old" });
      expect((await read("packed=2&version=old")).status).toBe(200);
      body.mockResolvedValue(null);
      vi.mocked(loadSnapshot).mockResolvedValue({ ...s, generatedAt: "older" });
      expect((await read("packed=2&version=" + s.generatedAt)).status).toBe(409);
      expect(await (await read()).json()).toMatchObject({ snapshot: { generatedAt: "older" } });
    } finally {
      vi.mocked(liveCore).mockResolvedValue(null);
    }
  });

  it("sends only what changed to a browser that names the dataset it has, and the whole one when there is no difference for it", async () => {
    const s = snapshot(45),
      hash = "c".repeat(64),
      body = vi.fn(async () => new TextEncoder().encode("whole").buffer as ArrayBuffer);
    vi.mocked(liveCore).mockResolvedValue({
      date: s.date,
      generatedAt: s.generatedAt,
      hash,
      body,
      delta: async (from) => (from === "a".repeat(12) ? "changes" : null),
    });
    try {
      const from = await read(`packed=2&held=${"a".repeat(12)}`),
        same = await read(`packed=2&held=${"c".repeat(12)}`);
      expect([from.headers.get("x-priors-from"), await from.text()]).toEqual(["a".repeat(12), "changes"]);
      expect(await same.json()).toMatchObject({ to: hash, text: [""] });
      expect(body).not.toHaveBeenCalled();
      const unknown = await read(`packed=2&held=${"b".repeat(12)}`),
        whole = await read();
      expect([unknown.headers.get("x-priors-from"), await unknown.text()]).toEqual([null, "whole"]);
      // A stored answer is only confirmed for the same starting dataset.
      expect(new Set([from, same, unknown, whole].map((r) => r.headers.get("etag"))).size).toBe(4);
      expect((await read(`packed=2&version=old&held=${"a".repeat(12)}`)).status).not.toBe(200);
    } finally {
      vi.mocked(liveCore).mockResolvedValue(null);
    }
  });

  it("packs once per loaded snapshot and gives each request its own readable body", async () => {
    const first = snapshot(45),
      replacement = snapshot(54);
    vi.mocked(loadSnapshot).mockResolvedValue(first);
    const pair = await Promise.all([read(), read()]);
    expect(packSnapshot).toHaveBeenCalledTimes(1);
    const expected = JSON.stringify({ snapshot: packSnapshot(coreSnapshot(first)) });
    for (const res of pair) {
      expect(res.headers.get("content-type")).toContain("application/json");
      expect(await res.text()).toBe(expected);
    }
    vi.mocked(loadSnapshot).mockResolvedValue(replacement);
    expect(await (await read()).text()).toBe(JSON.stringify({ snapshot: packSnapshot(coreSnapshot(replacement)) }));
  });

  it("honors the CDN's weak validators before packing, keeping plain and packed data separate", async () => {
    const s = snapshot(52),
      tag = `"${s.generatedAt}-p2-dev"`;
    vi.mocked(loadSnapshot).mockResolvedValue(s);
    for (const match of [tag, `W/${tag}`, `"older", W/${tag}`, "*"]) {
      const hit = await read("packed=2", match);
      expect(hit.status).toBe(304);
      expect(hit.headers.get("etag")).toBe(tag);
      expect(hit.body).toBeNull();
    }
    expect((await read("packed=2&version=old", tag)).status).toBe(409);
    const plain = await read("packed=1", `W/${tag}`);
    expect(await plain.text()).toBe(JSON.stringify({ snapshot: clientSnapshot(s) }));
    expect(packSnapshot).not.toHaveBeenCalled();
    expect((await read("packed=2", `W/${plain.headers.get("etag")}`)).status).toBe(200);
  });
});
