import { describe, expect, it } from "vitest";
import { fresherExplore } from "./publish-mark";

describe("fresherExplore", () => {
  it("asks again only when the copy is older than the visitor's own change", () => {
    expect(fresherExplore("https://x.test/explore?sort=newest", 1000, "2000")).toBe("/explore?sort=newest&v=2000");
    expect(fresherExplore("https://x.test/explore", 3000, "2000")).toBeNull();
    expect(fresherExplore("https://x.test/explore", 1000, null)).toBeNull();
    expect(fresherExplore("https://x.test/explore", 1000, "junk")).toBeNull();
  });
  it("never asks twice for one change, however far the clocks disagree, and only on Explore", () => {
    expect(fresherExplore("https://x.test/explore?v=2000", 1000, "2000")).toBeNull();
    expect(fresherExplore("https://x.test/explore?v=2000", 1000, "2500")).toBe("/explore?v=2500");
    expect(fresherExplore("https://x.test/models", 1000, "2000")).toBeNull();
  });
});
