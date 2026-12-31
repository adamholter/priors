import { createHmac } from "node:crypto";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import schema from "../../convex/schema";
import { cleanHook, diffBoard, hookUrl, type Change } from "../../convex/webhookRules";

const row = (model: string, score: number, rest = {}) => ({ model, name: model.toUpperCase(), score, ...rest });
/** The public API as `check` reads it. */
let site: {
  version: string;
  boards: { id: string; name: string; version: string; scores: object[] }[];
  models: string[];
};
let posts: {
  url: string;
  body: { id: string; type: string; changes: Change[] };
  headers: Record<string, string>;
  raw: string;
}[];
let answers: number;
const database = () =>
  convexTest(schema, {
    "./_generated/server.js": () => import("../../convex/_generated/server"),
    "./webhooks.ts": () => import("../../convex/webhooks"),
  });
type Db = ReturnType<typeof database>;
const settle = (t: Db) => t.finishAllScheduledFunctions(vi.runAllTimers);
const look = async (t: Db) => {
  await t.action(internal.webhooks.check, {});
  await settle(t);
};
const make = async (t: Db, hook: object = {}) => {
  const r = await t.action(api.webhooks.create, {
    secret: "relay",
    sender: "1.2.3.4",
    hook: { url: "https://hooks.site.com/in", ...hook },
  });
  if (!r.ok) throw new Error(r.error);
  posts = [];
  return r.webhook;
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("AGENT_SERVER_SECRET", "relay");
  posts = [];
  answers = 200;
  site = {
    version: "v1",
    models: ["a", "b"],
    boards: [
      { id: "math", name: "Math", version: "m1", scores: [row("a", 90), row("b", 80)] },
      { id: "code", name: "Code", version: "c1", scores: [row("b", 70)] },
    ],
  };
  vi.stubGlobal(
    "fetch",
    async (url: string, init?: { method?: string; body: string; headers: Record<string, string> }) => {
      if (init?.method === "POST") {
        posts.push({ url, body: JSON.parse(init.body), headers: init.headers, raw: init.body });
        return new Response(null, { status: answers });
      }
      const path = url.split("/api/v1")[1],
        stamp = { date: "2026-12-31", version: site.version },
        board = site.boards.find((b) => path === `/benchmarks/${b.id}`);
      return Response.json(
        board ??
          (path === "/benchmarks"
            ? { ...stamp, benchmarks: site.boards.map(({ id, version }) => ({ id, version })) }
            : path === "/models"
              ? { ...stamp, models: site.models.map((id) => ({ id, name: id })) }
              : stamp),
      );
    },
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("sends one signed message per publish, with only the changes asked for", async () => {
  const t = database();
  const all = await make(t),
    leaders = await make(t, {
      url: "https://hooks.site.com/leaders",
      events: ["leader.changed"],
      benchmarks: ["math"],
    }),
    code = await make(t, { url: "https://hooks.site.com/code", benchmarks: ["code"] });
  await look(t);
  expect(posts).toEqual([]); // the first full copy is not news

  site.version = "v2";
  site.models.push("c");
  site.boards[0] = { ...site.boards[0], version: "m2", scores: [row("c", 95), row("a", 91), row("b", 80)] };
  await look(t);
  await look(t); // the same version again says nothing
  expect(posts.map((p) => p.url).sort()).toEqual([leaders.url, all.url].sort());
  const full = posts.find((p) => p.url === all.url)!;
  expect(full.body.changes.map((c) => [c.event, c.benchmark, c.model, c.previousScore ?? c.previousModel])).toEqual([
    ["model.added", undefined, "c", undefined],
    ["leader.changed", "math", "c", "a"],
    ["benchmark.updated", "math", undefined, undefined],
    ["score.added", "math", "c", undefined],
    ["score.changed", "math", "a", 90],
  ]);
  expect(posts.find((p) => p.url === leaders.url)!.body.changes).toHaveLength(1);
  const mac = createHmac("sha256", Buffer.from(all.secret.slice(6), "base64"));
  mac.update(`${full.headers["webhook-id"]}.${full.headers["webhook-timestamp"]}.${full.raw}`);
  expect(full.headers["webhook-signature"]).toBe(`v1,${mac.digest("base64")}`);
  expect(full.headers["webhook-id"]).toBe(full.body.id);
  expect(code.status).toBe("active");
});

it("never announces an older cached copy, a half-published one, or a result that only came back", async () => {
  const t = database();
  await make(t);
  await look(t);
  const first = structuredClone(site);
  site.version = "v2";
  site.boards[0] = { ...site.boards[0], version: "m2", scores: [row("a", 90)] };
  await look(t);
  expect(posts[0].body.changes.map((c) => c.event)).toEqual(["benchmark.updated"]);
  posts = [];
  const second = site;
  site = first;
  await look(t);
  expect(posts).toEqual([]);
  site = { ...second, version: "v3", boards: [{ ...first.boards[0], version: "m3" }, second.boards[1]] };
  await look(t);
  expect(posts[0].body.changes.map((c) => c.event)).toEqual(["benchmark.updated"]);
});

it("tries again with the same id, and takes a webhook away when its address says 410", async () => {
  const t = database();
  const { id, secret } = await make(t),
    hook = { id, secret };
  await look(t);
  answers = 500;
  site = { ...site, version: "v2", models: ["a", "b", "c"] };
  await look(t);
  expect(posts).toHaveLength(6);
  expect(new Set(posts.map((p) => p.headers["webhook-id"])).size).toBe(1);
  expect(await t.query(api.webhooks.get, hook)).toMatchObject({
    status: "active",
    lastDelivery: { ok: false, status: 500 },
  });
  answers = 410;
  site = { ...site, version: "v3", models: ["a", "b", "c", "d"] };
  await look(t);
  expect(await t.query(api.webhooks.get, hook)).toBeNull();
}, 20_000);

it("needs a taken test message to start, and the secret to manage", async () => {
  const t = database();
  answers = 404;
  const refused = await t.action(api.webhooks.create, {
    secret: "relay",
    sender: "x",
    hook: { url: "https://hooks.site.com/in" },
  });
  expect(refused).toMatchObject({ ok: false, status: 400 });
  await expect(
    t.action(api.webhooks.create, { secret: "no", sender: "x", hook: { url: "https://hooks.site.com/in" } }),
  ).resolves.toMatchObject({ ok: false, status: 403 });
  answers = 200;
  const { id, secret } = await make(t);
  const wrong = { id, secret: secret.replace(/.$/, "x") };
  expect(await t.query(api.webhooks.get, wrong)).toBeNull();
  expect(await t.mutation(api.webhooks.remove, wrong)).toBe(false);
  expect(await t.query(api.webhooks.get, { id, secret })).not.toHaveProperty("secret");
  expect(await t.mutation(api.webhooks.remove, { id, secret })).toBe(true);
  expect(await t.query(api.webhooks.get, { id, secret })).toBeNull();
  expect(await t.mutation(api.webhooks.remove, { id, secret })).toBe(false);
});

it("counts removed webhooks against the daily limit", async () => {
  const t = database();
  for (let i = 0; i < 30; i++) {
    const { id, secret } = await make(t);
    await t.mutation(api.webhooks.remove, { id, secret });
  }
  await expect(make(t)).rejects.toThrow("Too many new webhooks");
  vi.setSystemTime(Date.now() + 2 * 86_400_000);
  await t.mutation(internal.webhooks.sweep, {});
  await make(t);
});

it("only takes public https addresses", () => {
  for (const url of [
    "http://a.com/x",
    "https://localhost/x",
    "https://127.0.0.1/x",
    "https://2130706433/",
    "https://0x7f.1/",
    "https://[::1]/",
    "https://a.internal/",
    "https://a.com:8443/",
    "https://u:p@a.com/",
    "https://mypriors.com/api",
    "ftp://a.com",
  ])
    expect(hookUrl(url), url).toBeNull();
  expect(hookUrl("https://hooks.zapier.com/hooks/catch/1/?a=b")?.href).toBe(
    "https://hooks.zapier.com/hooks/catch/1/?a=b",
  );
  expect(cleanHook({ url: "https://a.com/", events: ["model.added"], benchmarks: ["x"] }).ok).toBe(false);
  expect(cleanHook({ url: "https://a.com/", event: "model.added" }).ok).toBe(false);
});

it("keeps the leader through a tie", () => {
  const before = { leader: "a", scores: [{ k: "a||", s: 9 }] };
  const page = { id: "x", name: "X", version: "2", rows: [row("b", 9), row("a", 9)] };
  expect(diffBoard(before, page).changes.map((c) => c.event)).toEqual(["benchmark.updated", "score.added"]);
});

it("stays removed when it is removed while a message is on the way", async () => {
  const t = database();
  const { id, secret } = await make(t);
  const place = await t.mutation(internal.webhooks.startTest, { id, secret });
  await t.mutation(api.webhooks.remove, { id, secret });
  if (!place || !("id" in place)) throw new Error("no test started");
  expect(await t.mutation(internal.webhooks.settle, { id: place.id, status: 200 })).toBeNull();
  expect(await t.query(api.webhooks.get, { id, secret })).toBeNull();
  await look(t);
  site = { ...site, version: "v2", models: ["a", "b", "c"] };
  await look(t);
  expect(posts).toEqual([]);
});
