// Production build, three same-origin tabs. Simulate visibility, connectivity and a new snapshot.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";

const base = process.env.BASE ?? "http://127.0.0.1:48802";
const core = "/api/snapshot?view=core&packed=2";
const original = (await (await fetch(base + core)).json()).snapshot;
const version = new Date(Date.parse(original.generatedAt) + 60000).toISOString();
const changed = structuredClone(original);
changed.generatedAt = version;
changed.sources[0].sourceId = "sync-test-marker";
const browser = await chromium.launch();
const context = await browser.newContext();
const pages = [], errors = [], results = {};
let meta = 0, downloads = 0, published = false;
try {
  await context.addInitScript(() => {
    window.visible = window.connected = true;
    Object.defineProperty(document, "visibilityState", { get: () => window.visible ? "visible" : "hidden" });
    Object.defineProperty(document, "hidden", { get: () => !window.visible });
    Object.defineProperty(navigator, "onLine", { get: () => window.connected });
  });
  await context.route("**/api/snapshot?*", async route => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get("view") === "meta") {
      meta++;
      return route.fulfill({ json: { generatedAt: published ? version : original.generatedAt, refreshing: false, canRefresh: false } });
    }
    if (!published) return route.continue();
    downloads++;
    return route.fulfill({ json: { snapshot: changed } });
  });
  for (let i = 0; i < 3; i++) {
    const page = await context.newPage();
    pages.push(page);
    page.on("pageerror", e => errors.push(e.message));
    if (!i) await context.clock.install();
    await page.goto(base);
    await page.locator(".ranking-list [data-k]").first().waitFor({ state: "attached" });
    await page.locator(".calc-sources").waitFor({ state: "attached" });
  }
  await wait(1000);
  assert.ok(meta >= 3);
  const event = async (tabs, key, value) => {
    await Promise.all(tabs.map(page => page.evaluate(([key, value]) => {
      window[key] = value;
      if (key === "visible") document.dispatchEvent(new Event("visibilitychange"));
      else window.dispatchEvent(new Event(value ? "online" : "offline"));
    }, [key, value])));
    await wait(400);
  };
  const tick = async n => {
    for (let i = 0; i < n; i++) {
      await context.clock.fastForward(60000);
      await wait(400);
    }
  };
  const record = key => { results[key] = { meta, downloads }; console.log(key, results[key]); meta = downloads = 0; };
  record("initialMeta");
  await event(pages.slice(1), "visible", false);
  await tick(5);
  record("oneVisibleFiveMinutes");
  await event(pages.slice(1), "visible", true);
  record("resume");
  await event(pages, "connected", false);
  await tick(2);
  record("offlineTwoMinutes");
  await event(pages, "connected", true);
  record("reconnect");
  published = true;
  await tick(1);
  await Promise.all(pages.map(page => page.locator(".calc-sources").getByText("sync-test-marker", { exact: false }).first().waitFor({ state: "attached" })));
  await wait(800);
  record("updateThreeVisible");
  assert.deepEqual(errors, []);
  if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify({ chromium: browser.version(), base, results }, null, 2));
} finally { await browser.close(); }
