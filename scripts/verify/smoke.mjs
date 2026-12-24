/**
 * End-to-end smoke check against a running dev server.
 *   BASE=http://localhost:48740 node scripts/verify/smoke.mjs
 * Loads every public route, then walks the ranking onboarding from the first matchup to the builder.
 * Fails on a non-200 route, a page error, a missing landmark, or text a box cuts through (clipped-text.mjs), at 1440 and 390 wide.
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { clippedText } from "./clipped-text.mjs";

const BASE = process.env.BASE ?? "http://localhost:48740";
const browser = await chromium.launch();
const errors = [];
const watch = (page) => page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
const clipped = [];
const checkClipping = async (page, label) => { for (const c of await clippedText(page)) clipped.push(`${label}: "${c.text}" in ${c.selector}, cut ${c.cut} by ${c.clippedBy} (font ${c.fontSize}, line ${c.lineHeight})`); };

try {
  const site = async () => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    watch(page);

    // Routes: each loads and shows its landmark.
    const routes = [
      ["/", () => page.locator(".ranking-list [data-k]").first()],
      ["/builder", () => page.locator(".ranking-list [data-k]").first()],
      ["/explore", () => page.getByRole("heading").first()],
      ["/skill", () => page.getByRole("heading").first()],
      ["/import", () => page.getByRole("heading").first()],
      ["/cli", () => page.getByRole("heading", { name: "CLI and MCP" })],
      ["/tools", () => page.getByRole("heading", { name: "Tools", exact: true })],
      ["/request", () => page.getByRole("button", { name: "Send", exact: true })],
      ["/benchmarks", () => page.getByRole("heading", { name: "Benchmarks" })],
      ["/subsidies", () => page.getByRole("heading", { name: "Plan subsidies" })],
      ["/models/claude-opus-5.5/compare", () => page.getByRole("searchbox").or(page.getByLabel("Search models or labs")).first()],
      ["/benchmarks/claim", () => page.getByRole("combobox", { name: "Find your benchmark" })],
      ["/benchmarks/methodology", () => page.getByRole("heading", { name: "How benchmark scores work" })],
      ["/methods/scoring", () => page.getByRole("heading", { name: "Scoring methods", exact: true })],
      ["/priorsbench", () => page.getByRole("heading", { name: "Leaderboard", exact: true })],
      ["/privacy", () => page.getByRole("heading").first()],
      ["/settings", () => page.getByRole("heading", { name: "Settings", exact: true })],
      ["/models", () => page.getByRole("heading").first()],
      ["/labs/anthropic", () => page.getByRole("heading").first()],
      ["/compare", () => page.getByRole("heading").first()],
      ["/3d?a=preset:aa", () => page.locator(".t3d-gl canvas")],
      ["/support", () => page.getByRole("heading").first()],
      ["/sitemap", () => page.getByRole("heading").first()],
      ["/benchmarks/frontiercode-2.0-main", () => page.locator(".bench-top-facts")],
    ];
    for (const [path, landmark] of routes) {
      const res = await page.goto(BASE + path, { waitUntil: "domcontentloaded" });
      assert.equal(res.status(), 200, `${path} status`);
      const headers = res.headers();
      assert.match(headers["content-security-policy"] ?? "", /frame-ancestors 'self'/, `${path} frame policy`);
      assert.equal(headers["x-content-type-options"], "nosniff", `${path} content type policy`);
      assert.match(headers["permissions-policy"] ?? "", /camera=\(\)/, `${path} device permissions`);
      await landmark().waitFor({ timeout: 30000 });
      // Every header carries the same light/dark button, published pages included. Themes are on /settings, in no menu.
      assert.ok(await page.locator("[data-theme-toggle]").first().isVisible(), `${path} has the light/dark button`);
      assert.equal(await page.getByRole("button", { name: "Settings", exact: true }).count(), 0, `${path} has no settings gear`);
      await checkClipping(page, `1440 ${path}`);
    }

    // A model page, reached the way a visitor does.
    await page.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
    const modelId = await page.locator(".ranking-list [data-k]").first().getAttribute("data-k");
    const model = await page.goto(`${BASE}/models/${encodeURIComponent(modelId.split("@")[0])}`, { waitUntil: "domcontentloaded" });
    assert.equal(model.status(), 200, "model page status");
    await page.getByRole("heading").first().waitFor();
    await checkClipping(page, "1440 model page");

    // The chart's lab key: hidden at rest, on while the pointer is over the chart, gone when it leaves.
    await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
    const key = page.locator(".chart-key").first();
    await key.waitFor({ state: "attached", timeout: 30000 });
    await page.mouse.move(2, 2);
    await page.waitForTimeout(200);
    assert.equal(await key.getAttribute("data-on"), "false", "the lab key is hidden while the pointer is off the chart");
    const mid = await key.evaluate((e) => { let a = e; while (a && !a.querySelector('[role="img"]')) a = a.parentElement; const plot = a.querySelector('[role="img"]'); plot.scrollIntoView({ block: "center" }); const r = plot.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    await page.mouse.move(mid.x, mid.y, { steps: 4 });
    await page.waitForFunction(() => document.querySelector(".chart-key")?.getAttribute("data-on") === "true", null, { timeout: 5000 });
    await page.mouse.move(2, 2, { steps: 4 });
    await page.waitForFunction(() => document.querySelector(".chart-key")?.getAttribute("data-on") === "false", null, { timeout: 5000 });

    // Phone width: the same check where boxes are narrowest.
    const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    watch(phone);
    for (const path of ["/", "/benchmarks", "/benchmarks/frontiercode-2.0-main", `/models/${encodeURIComponent(modelId.split("@")[0])}`]) {
      await phone.goto(BASE + path, { waitUntil: "networkidle" });
      await checkClipping(phone, `390 ${path}`);
    }

    // Share card image.
    const card = await context.request.get(`${BASE}/og`);
    assert.equal(card.status(), 200, "/og status");
    assert.match(card.headers()["content-type"], /image\/png/, "/og is a PNG");
    return routes.length + 2;
  };

  const onboarding = async () => {
    // Onboarding: how it works, matchups, review list, search, finish, builder.
    const fresh = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const rank = await fresh.newPage();
    watch(rank);
    // Automated fits must never cast votes when the smoke walk runs against production.
    await rank.route("**/api/rank", route => route.fulfill({ status: 204 }));
    await rank.goto(`${BASE}/rank`, { waitUntil: "domcontentloaded" });
    await rank.getByRole("region", { name: "Head-to-head matchups" }).waitFor();
    // The page is server-rendered: a click before hydration does nothing, so retry until the dialog opens.
    const how = rank.locator("dialog.ob-intro[open]");
    for (let tries = 0; tries < 10 && !await how.isVisible(); tries++) { await rank.getByRole("button", { name: "How it works" }).click(); await rank.waitForTimeout(800); }
    await how.waitFor();
    await rank.keyboard.press("Escape");
    await how.waitFor({ state: "hidden" });
    const left = rank.locator('.ob-half[data-side="left"]');
    for (let calls = 0; calls < 20 && await left.isVisible(); calls++) { await left.click(); await rank.waitForTimeout(650); }
    await rank.getByRole("heading", { name: /Does this look right/ }).waitFor({ timeout: 10000 });
    const wanted = await rank.locator(".ob-row").count();
    assert.ok(wanted >= 3, "review list has the lineup");
    await rank.getByRole("button", { name: /Looks right, find my index/ }).click();
    await rank.getByRole("region", { name: "Optimization monitor" }).waitFor();
    assert.equal(await rank.locator(".ob-left li").count(), wanted, "the search shows your order");
    assert.equal(await rank.locator(".ob-right [data-model]").count(), wanted, "and the fit, one line each");
    assert.equal(await rank.locator(".ob-slope-body path").count(), wanted);
    await rank.getByRole("status", { name: "Search complete", exact: true }).waitFor({ timeout: 90000 });
    const finish = rank.locator("dialog.ob-finish[open]");
    await finish.waitFor({ timeout: 5000 });
    await finish.locator(".ob-card[aria-busy=false] img").waitFor({ timeout: 30000 });
    // A guest can take the main action without an account, even when publishing is configured.
    const explore = finish.getByRole("link", { name: "Explore your index" });
    assert.ok(await explore.evaluate(el => el.classList.contains("primary-action")), "the guest action opens the index");
    assert.equal(await finish.locator("[data-publish-step]").count(), 0);
    const publish = finish.getByRole("button", { name: "Publish a page" });
    if (await publish.count()) {
      await publish.click();
      await finish.getByRole("button", { name: "Sign in & publish" }).waitFor();
      await publish.click();
    }
    await explore.click();
    await rank.waitForURL(/\/builder\?/);
    await rank.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });

    // Just want the data: past the ranking from the first screen.
    const skipping = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    watch(skipping);
    await skipping.goto(`${BASE}/rank`, { waitUntil: "networkidle" });
    await skipping.getByRole("link", { name: "See the data" }).click();
    await skipping.waitForURL(/\/builder\?/, { timeout: 30000 });
    await skipping.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
    return wanted;
  };

  // Side by side, each in its own browser contexts: one after the other they were the longest lane of e2e.
  const [pages, wanted] = await Promise.all([site(), onboarding()]);
  assert.deepEqual(errors, [], "no page errors");
  assert.deepEqual(clipped, [], "no text cut by its box (a descender or cap sliced off: give the box line-height 1.3 or more, or padding)");
  console.log(`PASS smoke: ${pages} routes, onboarding end to end (${wanted} models), no page errors, no clipped text`);
} finally {
  await browser.close();
}
