import { gunzipSync, gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { cuts, gzipChunks } from "./chunked-gzip";

// A snapshot in miniature: a long array of observations, enough text for a few dozen pieces.
const snapshot = (n: number, change?: (rows: { m: string; b: string; v: number }[]) => void) => {
  const rows = Array.from({ length: n }, (_, i) => ({
    m: `model-${(i * 7919) % 613}`,
    b: `bench-${i % 97}`,
    v: ((i * 2654435761) % 10007) / 100,
  }));
  change?.(rows);
  return JSON.stringify({ generatedAt: "2026-12-06T00:00:00Z", observations: rows });
};
/** The gzip members of a file, each as its own bytes (a member ends where the next gzip header begins after its trailer; here found by splitting the text again). */
const members = (text: string) => {
  const buf = Buffer.from(text);
  const at = [0, ...cuts(buf), buf.length];
  return at.slice(1).map((to, i) => gzipSync(buf.subarray(at[i], to)).toString("base64"));
};

describe("gzip in pieces", () => {
  const text = snapshot(60_000);
  it("is one valid gzip file that reads back to the same text, a little larger than gzip of the whole", () => {
    const gz = gzipChunks(text);
    expect(gunzipSync(gz).toString("utf8")).toBe(text);
    expect(cuts(Buffer.from(text)).length).toBeGreaterThan(10);
    expect(gz.length).toBeLessThan(gzipSync(text).length * 1.15);
    expect(gunzipSync(gzipChunks("{}")).toString()).toBe("{}");
    expect(gunzipSync(gzipChunks("")).toString()).toBe("");
  });
  it("a changed score changes one piece: the rest compress to the bytes they had, which is what lets git send a difference", () => {
    const before = members(text),
      after = members(
        snapshot(60_000, (rows) => {
          rows[31_337].v = 99.99;
        }),
      );
    expect(after.length).toBe(before.length);
    expect(after.filter((m, i) => m !== before[i]).length).toBe(1);
  });
  it("a row added moves only the cuts beside it", () => {
    const before = new Set(members(text)),
      after = members(
        snapshot(60_000, (rows) => {
          rows.splice(20_000, 0, { m: "new-model", b: "bench-1", v: 1 });
        }),
      );
    expect(after.filter((m) => !before.has(m)).length).toBeLessThanOrEqual(2);
  });
});
