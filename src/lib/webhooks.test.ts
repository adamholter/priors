import { createHmac } from "node:crypto";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import schema from "../../convex/schema";
import { cleanWatch, diffFields, flatten, inEvents, matcher, watched } from "../../convex/watchRules";
import { cleanHook, diffBoard, hookUrl, matching, type Change, type Filters } from "../../convex/webhookRules";

const row = (model: string, score: number, rest = {}) => ({ model, name: model.toUpperCase(), score, ...rest });
/** The public API as `check` reads it. */
let site: {
  version: string;
  boards: { id: string; name: string; version: string; scores: object[] }[];
  models: string[];
  published: string;
  /** The other answers someone can watch, by address, and the publish each copy was made from. */
  answers: Record<string, { body: object; from?: string }>;
};
let posts: {
  url: string;
  body: { id: string; type: string; changes: Change[]; watch?: object };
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
    published: "2026-12-31T01:00:00Z",
    answers: {},
    models: ["a", "b"],
    boards: [
      { id: "math", name: "Math", version: "m1", scores: [row("a", 90), row("b", 80)] },
      { id: "code", name: "Code", version: "c1", scores: [row("b", 70)] },
    ],
  };
  vi.stubGlobal(
    "fetch",
    async (url: string, init?: { method?: string; body: string; headers: Record<string, string> }) => {
      const watchable = site.answers[url.replace("https://mypriors.com", "")];
      if (watchable)
        return Response.json(watchable.body, {
          headers: { "x-priors-published": watchable.from ?? site.published },
        });
      if (init?.method === "POST") {
        posts.push({ url, body: JSON.parse(init.body), headers: init.headers, raw: init.body });
        return new Response(null, { status: answers });
      }
      const path = url.split("/api/v1")[1],
        stamp = { date: "2026-12-31", version: site.version, published: site.published },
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

const read = async (t: Db) => {
  await t.action(internal.webhooks.look, {});
  await settle(t);
};
const top = (...rows: [string, number][]) => ({
  body: { date: "x", version: "x", models: rows.map(([id, costUsd], i) => ({ rank: i + 1, id, costUsd })) },
});

it("follows any answer, and sends only the fields asked for", async () => {
  const t = database(),
    at = "/api/v1/top?topic=coding";
  site.answers[at] = top(["a", 2], ["b", 5]);
  const cheap = await make(t, { watch: { get: "/top?topic=coding", fields: ["models/*/costUsd"], below: 1 } }),
    order = await make(t, {
      url: "https://hooks.site.com/order",
      watch: [{ get: "https://mypriors.com/api/v1/top?topic=coding", fields: ["models/*/rank"] }],
    });
  expect(order.events).toEqual([]);
  expect(order.watch).toMatchObject([{ get: at, matches: 2, examples: [{ field: "models/a/rank", value: 1 }, {}] }]);
  await read(t);
  expect(posts).toEqual([]);

  // The new publish is out, but this answer is still a copy from before it: nothing yet, and no message lost.
  site.published = "2026-12-31T02:00:00Z";
  site.answers[at].from = "2026-12-31T01:00:00Z";
  await read(t);
  site.answers[at] = top(["c", 3], ["a", 0.5], ["b", 5]);
  await read(t);
  await read(t);
  // Which webhook is sent first is not promised.
  const sent = posts.map((p) => [p.url, p.body.type, p.body.changes]).sort((x, y) => (x[0] < y[0] ? -1 : 1));
  expect(sent).toEqual([
    [cheap.url, "watch.changed", [{ field: "models/a/costUsd", before: 2, after: 0.5 }]],
    [
      order.url,
      "watch.changed",
      [
        { field: "models/c/rank", before: null, after: 1 },
        { field: "models/a/rank", before: 1, after: 2 },
        { field: "models/b/rank", before: 2, after: 3 },
      ],
    ],
  ]);
  expect(posts[0].body.watch).toEqual({ get: at });
});

it("reads a tool's answer too, and refuses to watch what is not there", async () => {
  const t = database();
  site.answers["/api/tools/rank_models"] = { body: { rows: [{ model: "A", effort: "high", score: 1 }] } };
  const { id, secret, watch } = await make(t, { watch: [{ tool: "rank_models", args: { top: 5 } }] });
  expect(watch).toMatchObject([{ tool: "rank_models", args: { top: 5 }, matches: 3 }]);
  expect(await t.query(api.webhooks.get, { id, secret })).toMatchObject({
    watch: [{ tool: "rank_models", args: { top: 5 } }],
  });
  vi.stubGlobal("fetch", async () => Response.json({ error: 'No model "x".' }, { status: 404 }));
  await expect(make(t, { watch: "/models/x" })).rejects.toThrow('No model "x".');
});

it("keeps nothing of a watch whose address never answered, and counts the try", async () => {
  const t = database();
  for (let i = 0; i < 70; i++) site.answers[`/api/v1/models/m${i}`] = { body: { id: `m${i}` } };
  const watch = (from: number) => Array.from({ length: 20 }, (_, i) => `/models/m${from + i}`);
  answers = 404;
  for (const from of [0, 20, 40]) await expect(make(t, { watch: watch(from) })).rejects.toThrow("404");
  expect(await t.run((ctx) => ctx.db.query("webhookWatches").collect())).toEqual([]);
  answers = 200;
  await expect(make(t, { watch: "/models/m65" })).rejects.toThrow("60 is the most");
});

it("names rows by what they are, so a new one on top changes only itself", () => {
  const list = (...ids: string[]) => ({ version: ids.join(), plans: ids.map((name) => ({ name, "a/b": 1 })) });
  const changes = diffFields(flatten(list("x", "y")), flatten(list("new", "x", "y")));
  expect(changes.map((c) => c.field)).toEqual(["plans/new/name", "plans/new/a~1b"]);
  expect(
    flatten({
      scores: [
        { model: "a", effort: "high" },
        { model: "a", effort: "high" },
      ],
    }).has("scores/a@high#2/model"),
  ).toBe(true);
});

it("matches fields by step, and a threshold only when it is crossed", () => {
  const hit = (pattern: string, field: string) => matcher([pattern])(field);
  expect(hit("models/*/rank", "models/gpt-6.3-astra/rank")).toBe(true);
  expect(hit("models/gpt-*/rank", "models/claude-opus-5.6/rank")).toBe(false);
  expect(hit("**/feeUsd", "companies/openai/plans/Plus/feeUsd")).toBe(true);
  expect(hit("companies/openai", "companies/openai/plans/Plus/feeUsd")).toBe(true);
  expect(hit("companies/open", "companies/openai/name")).toBe(false);
  expect(hit("*".repeat(200) + "x", "a".repeat(400))).toBe(false);
  const key = "/api/v1/status",
    move = (before: number | null, after: number | null) =>
      watched([{ field: "f", before, after }], [{ key, above: 80 }]).length;
  expect([move(79, 81), move(81, 82), move(82, 79), move(null, 81), move(81, null)]).toEqual([1, 0, 0, 1, 0]);
});

it("only watches our own readable answers", () => {
  for (const get of [
    "https://evil.com/api/v1/top",
    "//evil.com/top",
    "/webhooks",
    "/dataset",
    "/top?format=csv",
    "/api/admin",
    "/models/../../admin",
  ])
    expect(cleanWatch(get).ok, get).toBe(false);
  expect(cleanWatch({ tool: "upsert_index" }).ok).toBe(false);
  expect(cleanWatch({ get: "/top", field: "x" }).ok).toBe(false);
  expect(cleanWatch({ tool: "rank_models", args: { b: 1, a: 2 } })).toEqual(
    cleanWatch({ tool: "rank_models", args: { a: 2, b: 1 } }),
  );
  expect(cleanHook({ url: "https://a.com/", watch: "/top", top: 3 }).ok).toBe(false);
});

it("narrows events to a lab, a category or the top places", () => {
  const before = { leader: "a", scores: [{ k: "a||", s: 90 }] };
  const page = {
    ...{ id: "x", name: "X", version: "2", categories: ["coding"] },
    rows: [
      row("a", 90, { lab: "l1" }),
      row("b", 80, { lab: "l2" }),
      row("c", 80, { lab: "l3" }),
      row("d", 70, { lab: "l2" }),
    ],
  };
  const { changes } = diffBoard(before, page),
    models = (f: Partial<Filters>) => matching(changes, { events: ["score.added"], ...f }).map((c) => c.model);
  expect(changes.map((c) => c.place)).toEqual([undefined, 2, 2, 4]);
  expect(models({ labs: ["l2"] })).toEqual(["b", "d"]);
  expect(models({ top: 3 })).toEqual(["b", "c"]);
  expect(models({ categories: ["math"] })).toEqual([]);
});

it("splits a very large change into several events and drops nothing", () => {
  const change = (i: number, text = "x") => ({ field: `rows/${i}/name`, before: text, after: `${text}y` });
  const many = Array.from({ length: 9001 }, (_, i) => change(i)),
    long = Array.from({ length: 30 }, (_, i) => change(i, "é".repeat(20_000)));
  expect(inEvents([])).toEqual([]);
  expect(inEvents(many.slice(0, 5))).toHaveLength(1);
  for (const list of [many, long]) {
    const events = inEvents(list);
    expect(events.length).toBeGreaterThan(1);
    expect(events.flat()).toEqual(list);
    for (const e of events) {
      expect(e.length).toBeLessThanOrEqual(4000);
      expect(Buffer.byteLength(JSON.stringify(e))).toBeLessThan(1_000_000);
    }
  }
});
