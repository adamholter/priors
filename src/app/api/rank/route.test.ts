import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const { mutation } = vi.hoisted(() => ({ mutation: vi.fn() }));
vi.mock("convex/browser", () => ({
  ConvexHttpClient: class {
    mutation = mutation;
  },
}));
vi.mock("@/data/load", () => ({
  loadSnapshot: async () => ({
    date: "2026-12-12",
    models: [
      { id: "one", kind: "llm" },
      { id: "two", kind: "llm" },
    ],
    benchmarks: [{ id: "aa" }],
  }),
}));

const origin = "https://example.org";
const fit = {
  focus: "general",
  lineup: ["two", "one"],
  weights: { aa: 100 },
  strictness: 50,
  fitScore: 97,
  exact: false,
  snapshotDate: "2026-12-12",
};
const send = (step: string, cookie = "", payload: unknown = fit, ip = "203.0.113.10") =>
  POST(
    new NextRequest(origin + "/api/rank", {
      method: "POST",
      headers: {
        origin,
        cookie,
        "content-type": "application/json",
        "x-priors-rank": step,
        "x-vercel-forwarded-for": ip,
      },
      ...(step === "finish" ? { body: JSON.stringify(payload) } : {}),
    }),
  );
const start = async () => (await send("start")).headers.get("set-cookie")!.split(";")[0];

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
  vi.stubEnv("PRIORS_CLOUDFLARE", "");
  vi.stubEnv("AGENT_SERVER_SECRET", "server-only");
  vi.useFakeTimers();
  mutation.mockReset().mockResolvedValue(true);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it("lets guests submit without login, keeps the same ticket on reload and forwards only validated fields", async () => {
  const res = await send("start");
  const header = res.headers.get("set-cookie")!,
    cookie = header.split(";")[0];
  for (const attr of ["__Host-priors-rank=", "Max-Age=86400", "HttpOnly", "Secure", "SameSite=lax"])
    expect(header).toContain(attr);
  expect(header).not.toContain("server-only");
  expect((await send("start", cookie)).headers.has("set-cookie")).toBe(false);
  expect((await send("finish", cookie, { ...fit, username: "unused", secret: "unused" })).status).toBe(204);
  expect(mutation.mock.calls[0][1]).toEqual({
    ...fit,
    secret: "server-only",
    network: expect.stringMatching(/^[0-9a-f]{64}$/),
    browser: expect.stringMatching(/^[0-9a-f]{64}$/),
  });
  mutation.mockResolvedValueOnce(false);
  expect((await send("finish", cookie)).status).toBe(429);
});

it("does not count missing, invalid or expired tickets, or an unverified network", async () => {
  const cookie = await start();
  expect((await send("finish")).status).toBe(403);
  expect((await send("finish", cookie + "0")).status).toBe(403);
  expect((await send("finish", cookie, fit, "")).status).toBe(503);
  vi.advanceTimersByTime(86_400_000);
  expect((await send("finish", cookie)).status).toBe(403);
  expect((await send("start", cookie)).headers.has("set-cookie")).toBe(true);
  expect(mutation).not.toHaveBeenCalled();
});

it("groups IPv6 addresses in one /64 and rotates the network key each UTC day", async () => {
  vi.setSystemTime(new Date("2026-12-12T23:59:58Z"));
  const cookie = await start();
  await send("finish", cookie, fit, "2001:db8::1");
  await send("finish", cookie, fit, "2001:0db8:0000:0:1:2:3:4");
  vi.advanceTimersByTime(3000);
  await send("finish", cookie, fit, "2001:db8::1");
  const [a, b, c] = mutation.mock.calls.map((call) => call[1]);
  expect(a.network).toBe(b.network);
  expect(a.network).not.toBe(c.network);
  expect(a.browser).toBe(c.browser);
});

it("only accepts a current fit with distinct known models and valid benchmark weights", async () => {
  const cookie = await start();
  for (const patch of [
    { lineup: ["one", "one"] },
    { lineup: ["one", "unknown"] },
    { focus: "none" },
    { strictness: -1 },
    { fitScore: 101 },
    { weights: { aa: "100" } },
    { weights: { other: 3 } },
    { snapshotDate: "2026-09-01" },
    { padding: "x".repeat(33_000) },
  ]) {
    expect((await send("finish", cookie, { ...fit, ...patch })).status).toBe(400);
  }
  expect(mutation).not.toHaveBeenCalled();
});

it("recognizes the browser origin when Next normalizes a loopback host", async () => {
  const host = "127.0.0.1:48786";
  const startAt = (origin: string) =>
    POST(
      new NextRequest("http://" + host + "/api/rank", {
        method: "POST",
        headers: { host, origin, "x-priors-rank": "start" },
      }),
    );
  expect((await startAt("http://" + host)).status).toBe(204);
  expect((await startAt("https://example.org")).status).toBe(403);
});
