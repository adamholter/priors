import { createServer, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { letBackRestore, RESTORABLE } from "./instant-back";

const NEXT = "private, no-cache, no-store, max-age=0, must-revalidate";
const original = ServerResponse.prototype.setHeader;
const server = createServer((req, res) => {
  res.setHeader("Cache-Control", (req.headers["x-send"] as string) ?? NEXT);
  res.end();
});
let base = "";
beforeAll(async () => {
  letBackRestore(ServerResponse.prototype);
  await new Promise<void>((done) => server.listen(0, done));
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  ServerResponse.prototype.setHeader = original;
  server.close();
});
const sent = async (path: string, init?: RequestInit) => (await fetch(base + path, init)).headers.get("cache-control");

describe("Back restores public pages", () => {
  it.each([
    "/",
    "/builder?i=x",
    "/models/claude-opus-5.6",
    "/benchmarks/aa-ii",
    "/subsidies",
    "/adamholter?hi=a",
    "/ranking-fan",
    "/apiary",
  ])("%s", async (path) => {
    expect(await sent(path)).toBe(RESTORABLE);
  });
  it.each([
    "/admin",
    "/sign-in/sso-callback",
    "/claim",
    "/benchmarks/claim",
    "/rank",
    "/settings",
    "/api/snapshot",
    "/mcp",
    "/adamholter?edit=1",
  ])("%s keeps no-store", async (path) => {
    expect(await sent(path)).toBe(NEXT);
  });
  it("leaves form posts, client-side page data and headers someone chose alone", async () => {
    expect(await sent("/", { method: "POST" })).toBe(NEXT);
    expect(await sent("/", { headers: { rsc: "1" } })).toBe(NEXT);
    for (const own of ["no-store", "private, no-store", "public, max-age=300"])
      expect(await sent("/", { headers: { "x-send": own } })).toBe(own);
  });
});
