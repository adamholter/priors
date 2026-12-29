import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadSnapshot } from "@/data/load";
import type { Snapshot } from "@/data/types";
import { GET } from "./route";

vi.mock("@/data/load", () => ({ loadSnapshot: vi.fn() }));

const snapshot = {
  date: "2026-12-15",
  generatedAt: "v1",
  labs: [],
  models: [],
  variants: [],
  observations: [],
  benchmarks: [{ id: "b", name: "B", category: "coding", unit: "percent", higherIsBetter: true }],
} as unknown as Snapshot;
const get = (query: string, id = "b") =>
  GET(new Request(`https://test.local/api/benchmarks/${id}?${query}`), { params: Promise.resolve({ id }) });

describe("a benchmark's popup data", () => {
  beforeEach(() => {
    vi.mocked(loadSnapshot).mockResolvedValue(snapshot);
  });
  it("reads the page's day, and keeps only the version asked for", async () => {
    const exact = await get("date=2026-12-15&version=v1");
    expect(loadSnapshot).toHaveBeenLastCalledWith("2026-12-15");
    expect(exact.headers.get("cache-control")).toContain("s-maxage=86400,");
    expect((await get("date=2026-12-15&version=v0")).headers.get("cache-control")).toContain("s-maxage=60,");
  });
  it("never answers with another day, and stores no error", async () => {
    for (const [r, status] of [
      [await get("date=2026-12-14"), 503],
      [await get("date=2026-12-15", "gone"), 404],
      [await get("date=today"), 400],
    ] as const) {
      expect(r.status).toBe(status);
      expect(r.headers.get("cache-control")).toBe("no-store");
    }
  });
});
