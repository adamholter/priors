import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { applyDelta } from "../../src/lib/core-delta";
import { coreDeltas, KEEP_CORES, keepCore } from "./core-history";

let root = "";
beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "priors-cores-"));
  vi.stubEnv("PRIORS_SOURCE_CACHE", root);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});
const hash = (text: string) => createHash("sha256").update(text).digest("hex");
const keep = (text: string, at: number) => keepCore(hash(text), gzipSync(text), at);
const dataset = (change: number) =>
  JSON.stringify(
    Array.from({ length: 2000 }, (_, i) => ({ id: hash(`${i}`).slice(0, 12), value: i === 7 ? change : i })),
  );
const deltas = (text: string) => coreDeltas(text, hash(text), gzipSync(text).length);

it("makes what changed since each dataset kept", () => {
  const [a, b, c] = [1, 2, 3].map(dataset);
  keep(a, 1);
  keep(b, 2);
  const made = deltas(c);
  expect(made.map((d) => d.from)).toEqual([hash(b).slice(0, 12), hash(a).slice(0, 12)]);
  for (const [i, from] of [b, a].entries()) {
    const delta = JSON.parse(gunzipSync(made[i].bytes).toString("utf8"));
    expect(delta).toMatchObject({ from: made[i].from, to: hash(c) });
    expect(applyDelta(from, delta)).toBe(c);
    expect(made[i].bytes.length).toBeLessThan(gzipSync(c).length / 20);
  }
});

it("leaves out what saves little and files that cannot be read, and keeps only the last few", () => {
  const now = dataset(1);
  keep(Array.from({ length: 3000 }, (_, i) => hash(`noise ${i}`)).join(""), 1);
  writeFileSync(path.join(root, "cores", `2-${"0".repeat(12)}.json.gz`), "not gzip");
  keep(now, 3);
  keep(now, 4);
  expect(readdirSync(path.join(root, "cores"))).toHaveLength(3);
  expect(deltas(now)).toEqual([]);
  for (let i = 0; i < KEEP_CORES + 3; i++) keep(dataset(100 + i), 10 + i);
  expect(readdirSync(path.join(root, "cores"))).toHaveLength(KEEP_CORES);
});
