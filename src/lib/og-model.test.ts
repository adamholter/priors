import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Snapshot } from "../data/types";
import { FINISHED_DAY } from "../data/finished-day";
import { modelStanding } from "./og-model";

const snapshot = JSON.parse(
  gunzipSync(readFileSync(`data/snapshots/${FINISHED_DAY}.json.gz`)).toString("utf8"),
) as Snapshot;

describe("modelStanding", () => {
  it("ranks once per loaded snapshot: link-preview metadata and the OG image share the answer", () => {
    const id = snapshot.models.find((m) => m.id === "claude-opus-5.5")?.id ?? snapshot.models[0].id;
    const first = modelStanding(snapshot, id);
    expect(first).not.toBeNull();
    expect(modelStanding(snapshot, id)).toBe(first);
    expect(modelStanding(snapshot, "no-such-model")).toBeNull();
  });
  it("puts the lowest result first where lower is better, by each model's lowest", () => {
    const b = snapshot.benchmarks.find((x) => x.id === "aa-ttft")!,
      model = new Map(snapshot.variants.map((v) => [v.id, v.modelId]));
    const results = snapshot.observations.filter((o) => o.benchmarkId === b.id),
      low = Math.min(...results.map((o) => o.value));
    const only = { ...snapshot, observations: results };
    expect(b.higherIsBetter).toBe(false);
    const firsts = [...new Set(results.map((o) => model.get(o.variantId)!))].filter(
      (id) => modelStanding(only, id)?.standouts[0]?.rank === 1,
    );
    expect(firsts).toEqual([...new Set(results.filter((o) => o.value === low).map((o) => model.get(o.variantId)!))]);
  });
});
