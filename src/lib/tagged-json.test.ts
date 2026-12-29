import { expect, it } from "vitest";
import { taggedJson } from "./tagged-json";

const ask = (data: unknown, tag?: string) =>
  taggedJson(new Request("https://x.test/", tag ? { headers: { "if-none-match": tag } } : {}), data, {
    "Cache-Control": "public",
  });

it("sends the body again only when it changed", async () => {
  const first = ask({ a: 1 }),
    tag = first.headers.get("etag")!;
  expect(await first.json()).toEqual({ a: 1 });
  // The CDN marks the tag weak when it compresses the body.
  for (const held of [tag, `W/${tag}`]) {
    const same = ask({ a: 1 }, held);
    expect(same.status).toBe(304);
    expect(await same.text()).toBe("");
    expect(same.headers.get("cache-control")).toBe("public");
  }
  const changed = ask({ a: 2 }, tag);
  expect(changed.status).toBe(200);
  expect(await changed.json()).toEqual({ a: 2 });
});
