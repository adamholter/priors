import { afterEach, expect, it, vi } from "vitest";
import { POST } from "./route";

afterEach(() => vi.unstubAllGlobals());

it("keeps browser credentials and page addresses out of analytics transport headers", async () => {
  const send = vi.fn(
    async (_url: string, _init: RequestInit) =>
      new Response("ok", {
        headers: { "content-type": "text/plain", "set-cookie": "example=ignored" },
      }),
  );
  vi.stubGlobal("fetch", send);
  const result = await POST(
    new Request("https://example.org/ingest/e/", {
      method: "POST",
      body: "{}",
      headers: {
        "content-type": "application/json",
        cookie: "example=local",
        authorization: "Bearer example",
        referer: "https://example.org/my-page?chart=example",
        origin: "https://example.org",
      },
    }),
    { params: Promise.resolve({ path: ["e"] }) },
  );
  const [target, init] = send.mock.calls[0];
  expect(target).toBe("https://us.i.posthog.com/e/");
  expect(init.redirect).toBe("manual");
  const headers = new Headers(init.headers);
  expect(headers.get("origin")).toBe("https://example.org");
  expect(headers.get("content-type")).toBe("application/json");
  for (const key of ["cookie", "authorization", "referer"]) expect(headers.has(key)).toBe(false);
  expect(result.headers.has("set-cookie")).toBe(false);
  expect(await result.text()).toBe("ok");
});
