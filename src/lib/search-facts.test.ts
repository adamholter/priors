import { describe, expect, it } from "vitest";
import { loadSnapshot } from "@/data/load";
import { defaultConfig } from "@/engine";
import { compareView } from "./model-view";
import { searchFacts } from "./search-facts";
import { FINISHED_DAY } from "@/data/finished-day";

describe("search facts", () => {
  it("count the same benchmarks and wins as the compare page, for any pair", async () => {
    const s = (await loadSnapshot(FINISHED_DAY))!,
      facts = searchFacts(s),
      mix = defaultConfig(s);
    const ranked = facts.models.filter((m) => m.rank).sort((a, b) => a.rank! - b.rank!),
      at = new Map(facts.models.map((m, i) => [m.id, i]));
    const pairs = [
      [0, 1],
      [3, 11],
      [5, 30],
      [20, 60],
      [1, ranked.length - 1],
    ].map(([i, j]) => [ranked[i].id, ranked[j].id]);
    for (const [a, b] of pairs) {
      const page = compareView(s, a, b, mix, mix),
        mine = { shared: 0, a: 0, b: 0 };
      for (const x of facts.boards) {
        if (!x.counts) continue;
        const of = (id: string) => {
          for (let k = 0; k < x.r.length; k += 2) if (x.r[k] === at.get(id)) return x.r[k + 1];
        };
        const p = of(a),
          q = of(b);
        if (p == null || q == null) continue;
        mine.shared++;
        if (p !== q) mine[p > q === !x.lower ? "a" : "b"]++;
      }
      const wins = page.benches.reduce(
        (n, x) => {
          if (x.a !== x.b) n[x.a > x.b === (x.higherIsBetter !== false) ? "a" : "b"]++;
          return n;
        },
        { a: 0, b: 0 },
      );
      expect(mine, `${a} vs ${b}`).toEqual({ shared: page.benches.length, ...wins });
    }
  });
});
