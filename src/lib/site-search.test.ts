import { describe, expect, it } from "vitest";
import { latinLayout, searchNames, siteQuery, withinOneEdit } from "./site-search";

describe("header search", () => {
  it("puts a full name before another model's alias, a longer version or a stray digit", () => {
    const score = siteQuery("GPT-5");
    const exact = score(searchNames("GPT-5"));
    expect(exact).toBeGreaterThan(score(searchNames("GPT-5 Mini", "gpt-5")));
    expect(exact).toBeGreaterThan(score(searchNames("GPT-5.1")));
    expect(score(searchNames("GPT-5 Mini"))).toBeGreaterThan(score(searchNames("GPT-2", "gpt-2 1.5b")));
  });
  it("preserves compact aliases, decimal versions and out-of-order words", () => {
    const names = searchNames("Kimi K3", "Moonshot AI K3");
    for (const q of ["kimik3", "K3 Kimi", "moonshotai", "Kimi-K3"]) expect(siteQuery(q)(names)).toBeGreaterThan(0);
    expect(siteQuery("Kimi K3")(names)).toBeGreaterThan(siteQuery("Kimi K3")(searchNames("Kimi K3.1")));
    for (const q of ["Kimi K3.1", "Kimi missing", "-"]) expect(siteQuery(q)(names)).toBe(0);
  });
  it("finds typos, longer word forms and unversioned names only in the loose pass, and ranks them last", () => {
    const pairs: [string, string][] = [
      ["inteli", "AA Intelligence Index"],
      ["genma", "Gemma 4"],
      ["latence", "Provider latency"],
      ["halu", "Tool hallucination"],
      ["agentic", "Agent Arena"],
      ["gptsol", "GPT-6.1 Sol"],
      ["googlr", "Google"],
      ["plan subsidy", "Plan subsidies"],
    ];
    for (const [q, name] of pairs) {
      expect(siteQuery(q)(searchNames(name))).toBe(0);
      expect(siteQuery(q, { loose: true })(searchNames(name))).toBeGreaterThan(0);
      expect(siteQuery(q, { loose: true })(searchNames(name))).toBeLessThan(1);
    }
    for (const q of ["kimi missing", "zzzz", "abc"])
      expect(siteQuery(q, { loose: true })(searchNames("Kimi K3"))).toBe(0);
    expect(siteQuery("Kimi K3", { loose: true })(searchNames("Kimi K3"))).toBe(7);
  });

  it("calls exactly the words one letter changed, added, dropped or swapped apart one slip away", () => {
    const words = [""];
    for (let i = 0; words[i].length < 4; i++) for (const c of "abc") words.push(words[i] + c);
    const slips = (w: string) =>
      new Set([
        w,
        ...[...w, ""].flatMap((_, i) => [
          w.slice(0, i) + w.slice(i + 1),
          w.slice(0, i) + (w[i + 1] ?? "") + (w[i] ?? "") + w.slice(i + 2),
          ...[..."abc"].flatMap((c) => [w.slice(0, i) + c + w.slice(i), w.slice(0, i) + c + w.slice(i + 1)]),
        ]),
      ]);
    for (const a of words) {
      const near = slips(a);
      expect(
        words.filter((b) => withinOneEdit(a, b) !== near.has(b)),
        a,
      ).toEqual([]);
    }
  });

  it("reads a query typed on a Russian keyboard as the Latin keys it was meant for", () => {
    expect(latinLayout("куыу")).toBe("rese");
    expect(latinLayout("вуузыуул")).toBe("deepseek");
    expect(latinLayout("opus 5.5")).toBe("opus 5.5");
    expect(
      siteQuery(latinLayout("куыуе"))(searchNames("Limit resets", "reset rate limits refill early weekly")),
    ).toBeGreaterThan(0);
  });
});
