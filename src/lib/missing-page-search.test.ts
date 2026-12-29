import { describe, expect, it } from "vitest";
import { missingPageSearch } from "./missing-page-search";

describe("missingPageSearch", () => {
  it("reads a model or benchmark address as a name", () => {
    expect(missingPageSearch("/models/kimi-k3.2")).toBe("kimi k3.2");
    expect(missingPageSearch("/models/gpt-6.2/")).toBe("gpt 6.2");
    expect(missingPageSearch("/benchmarks/browsecomp")).toBe("browsecomp");
    expect(missingPageSearch("/models/Claude%20Opus%205.5")).toBe("Claude Opus 5.5");
  });
  it("leaves other addresses, broken escapes and markup safe", () => {
    expect(missingPageSearch("/someone")).toBeUndefined();
    expect(missingPageSearch("/models")).toBeUndefined();
    expect(missingPageSearch(null)).toBeUndefined();
    expect(missingPageSearch("/models/%E0%A4%A")).toBe("E0 A4 A");
    expect(missingPageSearch("/models/%3Cscript%3Ealert(1)%3C%2Fscript%3E")).toBe("script alert 1 script");
    expect(missingPageSearch("/models/%2F%2F")).toBeUndefined();
    expect(missingPageSearch(`/models/${"a".repeat(500)}`)?.length).toBe(60);
  });
});
