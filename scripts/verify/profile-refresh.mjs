// Run after a production build without NEXT_PUBLIC_CONVEX_URL. No live profile or credentials needed.
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import next from "next";
import { chromium } from "playwright";

async function serve(handler) {
  const server = createServer(handler).listen(0, "127.0.0.1");
  await once(server, "listening");
  return { server, url: `http://127.0.0.1:${server.address().port}` };
}

let profile;
const fixture = await serve(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  const query = JSON.parse(body);
  const match = query.path === "profiles:byHandle" && query.args[0].handle === profile.handle;
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ status: "success", value: match ? profile : null }));
});
process.env.NEXT_PUBLIC_CONVEX_URL = fixture.url;
const app = next({ dev: false });
const browser = await chromium.launch();
let site;
try {
  await app.prepare();
  site = await serve(app.getRequestHandler());
  const core = "/api/snapshot?view=core&packed=2";
  const { snapshot } = await (await fetch(site.url + core)).json();
  const benchmark = snapshot.benchmarks.find((b) => b.id.startsWith("aa-intelligence-index")) ?? snapshot.benchmarks[0];
  profile = {
    _id: "local",
    displayName: "Refresh test",
    handle: "refresh-test",
    sections: [],
    indices: [
      {
        id: "index",
        name: "Test mix",
        weights: { [benchmark.id]: 100 },
        required: [],
        cutoff: 5,
        estimateMissing: false,
        variants: "best",
      },
    ],
    imports: [{ benchmark: { ...benchmark, id: "local-import" }, rows: [] }],
  };
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [],
    versions = [];
  let checks = 0,
    current = snapshot;
  page.on("pageerror", (e) => errors.push(e.message));
  await page.clock.install();
  await page.route("**/api/snapshot?*", async (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get("view") === "meta") {
      checks++;
      return route.fulfill({ json: { generatedAt: current.generatedAt } });
    }
    versions.push(params.get("version"));
    return route.fulfill({ json: { snapshot: current } });
  });
  const response = await page.goto(site.url + "/" + profile.handle);
  assert.equal(response.status(), 200, "Build without a configured Convex URL to use the local profile");
  const displayed = async (date) => {
    const summary = page.locator("footer summary").filter({ hasText: "Data as of " + date });
    await summary.waitFor();
    assert.match(await summary.locator("..").textContent(), /\bimport\b/);
  };
  await displayed(snapshot.date);
  assert.deepEqual(versions, [snapshot.generatedAt]);
  const generatedAt = new Date(Date.parse(snapshot.generatedAt) + 86400000).toISOString();
  current = {
    ...snapshot,
    generatedAt,
    date: new Date(Date.parse(snapshot.date) + 86400000).toISOString().slice(0, 10),
  };
  await page.clock.fastForward(29 * 60000);
  assert.equal(checks, 0);
  await page.clock.fastForward(60000);
  await displayed(current.date);
  assert.equal(checks, 1);
  current = snapshot;
  // A different tab announces a rollback. The profile must verify it and reapply its imports.
  const other = await context.newPage();
  await other.goto(site.url + "/api/snapshot?view=meta");
  await other.evaluate((version) => {
    const channel = new BroadcastChannel("priors:core-p2");
    channel.postMessage(version);
    channel.close();
  }, current.generatedAt);
  await displayed(snapshot.date);
  assert.equal(checks, 2);
  assert.deepEqual(versions, [snapshot.generatedAt, generatedAt, snapshot.generatedAt]);
  assert.deepEqual(errors, []);
  console.log("PASS profile: pinned load, 30-minute refresh, verified rollback and preserved imports");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser.close();
  site?.server.close();
  fixture.server.close();
  await app.close();
}
