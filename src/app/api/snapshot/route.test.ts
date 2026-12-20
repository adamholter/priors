import { beforeEach, describe, expect, it, vi } from "vitest";
import { clientSnapshot, coreSnapshot } from "@/data/client-snapshot";
import { liveCore, loadSnapshot } from "@/data/load";
import { packSnapshot } from "@/data/packed-snapshot";
import type { Snapshot } from "@/data/types";
import { GET } from "./route";

vi.mock("@/data/load", () => ({ loadSnapshot: vi.fn(), liveCore: vi.fn(() => null) }));
vi.mock("@/data/packed-snapshot", { spy: true });

const snapshot = (value: number): Snapshot => ({
  version: 1, date: "2026-12-15", generatedAt: "2026-12-15T10:00:00Z",
  labs: [], models: [], variants: [], benchmarks: [], series: [], sources: [],
  observations: [{ benchmarkId: "b", variantId: "m", value, ci: [40, 60], observedAt: "", sourceUrl: "https://example.com" }],
});
const read = (query = "packed=2", tag?: string) => GET(new Request(`https://test.local/api/snapshot?view=core&${query}`, {
  headers: tag ? { "If-None-Match": tag } : {},
}));

describe("core snapshot responses", () => {
  beforeEach(() => { vi.clearAllMocks(); });
  it("uses the live version before downloading bytes and rechecks the fallback version", async () => {
    const s = snapshot(45), body = vi.fn(async (): Promise<ArrayBuffer | null> => new TextEncoder().encode("packed").buffer);
    vi.mocked(liveCore).mockResolvedValue({ date: s.date, generatedAt: s.generatedAt, body });
    try {
      expect((await read("packed=2", `"${s.generatedAt}-p2-dev"`)).status).toBe(304);
      expect(await (await GET(new Request("https://test.local/api/snapshot?view=meta"))).json()).toMatchObject({ generatedAt: s.generatedAt });
      expect(body).not.toHaveBeenCalled();
      expect(await (await read()).text()).toBe("packed");
      expect(loadSnapshot).not.toHaveBeenCalled();
      vi.mocked(loadSnapshot).mockResolvedValue({ ...s, generatedAt: "old" });
      expect((await read("packed=2&version=old")).status).toBe(200);
      body.mockResolvedValue(null);
      vi.mocked(loadSnapshot).mockResolvedValue({ ...s, generatedAt: "older" });
      expect((await read("packed=2&version=" + s.generatedAt)).status).toBe(409);
      expect(await (await read()).json()).toMatchObject({ snapshot: { generatedAt: "older" } });
    } finally { vi.mocked(liveCore).mockResolvedValue(null); }
  });

  it("packs once per loaded snapshot and gives each request its own readable body", async () => {
    const first = snapshot(45), replacement = snapshot(54);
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
    const s = snapshot(52), tag = `"${s.generatedAt}-p2-dev"`;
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
