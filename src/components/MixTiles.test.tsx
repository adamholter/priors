// @vitest-environment node
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MixTiles } from "./MixTiles";

const html = (tiles: Parameters<typeof MixTiles>[0]["tiles"]) =>
  renderToStaticMarkup(createElement(MixTiles, { tiles }));
const hrefs = (s: string) => [...s.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1]);

describe("MixTiles", () => {
  it("links each benchmark's tile to its page", () => {
    const out = html([
      { id: "a", name: "Alpha", share: 60, href: "/benchmarks/a" },
      { id: "b", name: "Beta", share: 40, href: "/benchmarks/b" },
    ]);
    expect(hrefs(out).sort()).toEqual(["/benchmarks/a", "/benchmarks/b"]);
  });

  it("shows an import, which has no page, without a link", () => {
    const out = html([{ id: "mine", name: "Mine", share: 100 }]);
    expect(hrefs(out)).toEqual([]);
    expect(out).toContain("Mine");
  });
});
