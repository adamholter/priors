import { afterEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const later: (() => Promise<void>)[] = [];
vi.mock("next/server", () => ({ after: (work: () => Promise<void>) => void later.push(work) }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  later.length = 0;
});

const post = (path: string[]) =>
  POST(
    new Request(`https://example.org/ingest/${path.join("/")}/`, {
      method: "POST",
      body: "{}",
      headers: { cookie: "example=local", "x-forwarded-for": "203.0.113.9", "x-vercel-ip-country": "US" },
    }),
    { params: Promise.resolve({ path }) },
  );

it("copies events to our own store, without the visitor's address or cookies", async () => {
  vi.stubEnv("ANALYTICS_BACKUP_URL", "https://copy.example.org");
  vi.stubEnv("ANALYTICS_BACKUP_TOKEN", "local");
  const send = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({ status: 1, quota_limited: ["events"] }),
  );
  vi.stubGlobal("fetch", send);
  expect(await (await post(["i", "v0", "e"])).json()).toEqual({ status: 1 });
  expect(later).toHaveLength(1);
  await later[0]();
  const [url, init] = send.mock.calls[1];
  expect(url).toBe("https://copy.example.org");
  expect(Object.fromEntries(new Headers(init.headers))).toEqual({
    authorization: "Bearer local",
    "x-visitor-country": "US",
  });
});

it("copies events when PostHog is down, and never copies recordings", async () => {
  vi.stubEnv("ANALYTICS_BACKUP_URL", "https://copy.example.org");
  vi.stubEnv("ANALYTICS_BACKUP_TOKEN", "local");
  vi.stubGlobal("fetch", async () => Promise.reject(new Error("down")));
  await expect(post(["e"])).rejects.toThrow("down");
  expect(later).toHaveLength(1);
  await expect(post(["s"])).rejects.toThrow("down");
  expect(later).toHaveLength(1);
});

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
