import { beforeAll, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/search/route";
import { loadSnapshot } from "@/data/load";
import type { Snapshot } from "@/data/types";
import { defaultConfig } from "@/engine";
import { compareView } from "./model-view";
import { catalogOf, type Catalog, type SearchIndex } from "./search-catalog";
import { headToHead, leadsIn, splitVersus } from "./search-compare";
import { searchFacts } from "./search-facts";
import { FINISHED_DAY } from "@/data/finished-day";

// The search route and the tools read the newest snapshot: give them a finished day.
vi.mock("@/data/load", async (original) => {
  const m = await original<typeof import("@/data/load")>();
  return { ...m, loadSnapshot: (date = FINISHED_DAY) => m.loadSnapshot(date) };
});

let c: Catalog, s: Snapshot;
beforeAll(async () => {
  s = (await loadSnapshot())!;
  c = catalogOf((await (await GET(new Request("https://x.test/"))).json()) as SearchIndex, searchFacts(s));
});
const id = (name: string) => c.models.find((m) => m.name === name)!.id;

describe("side by side", () => {
  it("shows the compare page's own numbers for a pair", () => {
    const mix = defaultConfig(s);
    for (const [x, y] of [
      ["Opus 5.5", "GPT-6.3 Astra"],
      ["Kimi K3.1", "Sonnet 5.5"],
      ["Haiku 5.5", "Gemini 4 Helium"],
    ].map((p) => p.map(id))) {
      const page = compareView(s, x, y, mix, mix),
        mine = headToHead(c, [x, y]);
      const wins = page.benches.reduce(
        (n, b) => {
          if (b.a === b.b) n.tied++;
          else n[b.a > b.b === (b.higherIsBetter !== false) ? "a" : "b"]++;
          return n;
        },
        { a: 0, b: 0, tied: 0 },
      );
      expect(
        { shared: mine.shared, tied: mine.tied, a: mine.wins.get(x), b: mine.wins.get(y) },
        `${x} vs ${y}`,
      ).toEqual({ shared: page.benches.length, ...wins });
      for (const [m, side] of [
        [c.byId.get(x)!, page.a],
        [c.byId.get(y)!, page.b!],
      ] as const) {
        expect(m.score ?? 0).toBeCloseTo(side.score ?? 0, 1);
        if (side.costUsd == null) expect(m.cost).toBeUndefined();
        else expect(m.cost! / Math.max(side.costUsd, 1e-9)).toBeCloseTo(side.costUsd ? 1 : 0, 4);
        expect(m.speed == null ? undefined : Math.round(m.speed)).toBe(
          side.speed == null ? undefined : Math.round(side.speed),
        );
      }
    }
  });
  it("names a category for one model only, and only when it is ahead there", () => {
    const pair = ["Opus 5.5", "GPT-6.3 Astra"].map((n) => c.byId.get(id(n))!),
      leads = leadsIn(pair),
      [a, b] = pair.map((m) => leads.get(m.id)!);
    expect(a.filter((x) => b.includes(x))).toEqual([]);
    expect(b).toContain("Math");
  });
  it("splits what is settled from what is being typed", () => {
    expect(splitVersus("opus")).toEqual({ before: [], typing: "opus" });
    expect(splitVersus("opus vs astra")).toEqual({ before: ["opus"], typing: "astra" });
    expect(splitVersus("opus, astra vs. son")).toEqual({ before: ["opus", "astra"], typing: "son" });
    expect(splitVersus("opus vs ")).toEqual({ before: ["opus"], typing: "" });
  });
});
