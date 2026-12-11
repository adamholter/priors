import { describe, expect, it } from "vitest";
import { searchNames, siteQuery } from "./site-search";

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
});
