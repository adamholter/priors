/**
 * End-to-end smoke check against a running dev server.
 *   BASE=http://localhost:48740 node scripts/verify/smoke.mjs
 * Loads every public route, then walks the ranking onboarding from the first matchup to the builder.
 * SMOKE_PART=routes or SMOKE_PART=onboarding runs one half, so e2e.mjs can run them on two machines; without it, both run.
 * The walks share nothing but the browser, so they run side by side: in turn they were the slowest part of a push.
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
const PART = process.env.SMOKE_PART;
assert.ok(!PART || PART === "routes" || PART === "onboarding", `unknown SMOKE_PART ${PART}`);
const SIZE = { viewport: { width: 1440, height: 1000 } };
const open = async (options) => {
  const page = await (await browser.newContext(options)).newPage();
  watch(page);
  return page;
};
const checkClipping = async (page, label) => {
  for (const c of await clippedText(page))
    clipped.push(
      `${label}: "${c.text}" in ${c.selector}, cut ${c.cut} by ${c.clippedBy} (font ${c.fontSize}, line ${c.lineHeight})`,
    );
};

try {
  // Routes: each loads and shows its landmark (`page` is the tab that opens it).
  const routes = [
    ["/", (page) => page.locator(".ranking-list [data-k]").first()],
    ["/builder", (page) => page.locator(".ranking-list [data-k]").first()],
    ["/explore", (page) => page.getByRole("heading").first()],
    ["/docs/skill", (page) => page.getByRole("heading", { name: "Agent skill", exact: true })],
    ["/import", (page) => page.getByRole("heading").first()],
    ["/cli", (page) => page.getByRole("heading", { name: "Connect your agent" })],
    ["/docs", (page) => page.getByRole("heading", { name: "What do you want to do?" })],
    ["/tools#api", (page) => page.getByRole("heading", { name: "Best models", exact: true })],
    ["/webhooks#watch", (page) => page.getByRole("heading", { name: "Watch any answer", exact: true })],
    ["/request", (page) => page.getByRole("button", { name: "Send", exact: true })],
    ["/benchmarks", (page) => page.getByRole("heading", { name: "Benchmarks" })],
    ["/subsidies", (page) => page.getByRole("heading", { name: "Plan subsidies" })],
    [
      "/models/claude-opus-5.5/compare",
      (page) => page.getByRole("searchbox").or(page.getByLabel("Search models or labs")).first(),
    ],
    ["/benchmarks/claim", (page) => page.getByRole("combobox", { name: "Find your benchmark" })],
    ["/benchmarks/methodology", (page) => page.getByRole("heading", { name: "How benchmark scores work" })],
    ["/methods/scoring", (page) => page.getByRole("heading", { name: "Scoring methods", exact: true })],
    ["/priorsbench", (page) => page.getByRole("heading", { name: "Leaderboard", exact: true })],
    ["/privacy", (page) => page.getByRole("heading").first()],
    ["/settings", (page) => page.getByRole("heading", { name: "Settings", exact: true })],
    ["/models", (page) => page.getByRole("heading").first()],
    ["/labs/anthropic", (page) => page.getByRole("heading").first()],
    ["/compare", (page) => page.getByRole("heading").first()],
    ["/3d?a=preset:aa", (page) => page.locator(".t3d-gl canvas")],
    ["/support", (page) => page.getByRole("heading").first()],
    ["/sitemap", (page) => page.getByRole("heading").first()],
    ["/benchmarks/frontiercode-2.0-main", (page) => page.locator(".bench-top-facts")],
  ];
  const left = [...routes];
  const walkRoutes = async () => {
    const page = await open(SIZE);
    for (let next = left.shift(); next; next = left.shift()) await checkRoute(page, ...next);
  };
  const checkRoute = async (page, path, landmark) => {
    const res = await page.goto(BASE + path, { waitUntil: "domcontentloaded" });
    assert.equal(res.status(), 200, `${path} status`);
    const headers = res.headers();
    assert.match(headers["content-security-policy"] ?? "", /frame-ancestors 'self'/, `${path} frame policy`);
    assert.equal(headers["x-content-type-options"], "nosniff", `${path} content type policy`);
    assert.match(headers["permissions-policy"] ?? "", /camera=\(\)/, `${path} device permissions`);
    await landmark(page).waitFor({ timeout: 30000 });
    // Every header carries the same light/dark button, published pages included. Themes are on /settings, in no menu.
    assert.ok(await page.locator("[data-theme-toggle]").first().isVisible(), `${path} has the light/dark button`);
    assert.equal(
      await page.getByRole("button", { name: "Settings", exact: true }).count(),
      0,
      `${path} has no settings gear`,
    );
    await checkClipping(page, `1440 ${path}`);
  };

  // A model page, reached the way a visitor does.
  let page, modelId;
  const findModel = async () => {
    page = await open(SIZE);
    await page.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
    modelId = await page.locator(".ranking-list [data-k]").first().getAttribute("data-k");
  };
  const walkModelAndKey = async () => {
    const model = await page.goto(`${BASE}/models/${encodeURIComponent(modelId.split("@")[0])}`, {
      waitUntil: "domcontentloaded",
    });
    assert.equal(model.status(), 200, "model page status");
    await page.getByRole("heading").first().waitFor();
    await checkClipping(page, "1440 model page");

    // The chart's lab key: hidden at rest, on while the pointer is over the chart, gone when it leaves.
    await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
    const key = page.locator(".chart-key").first();
    await key.waitFor({ state: "attached", timeout: 30000 });
    await page.mouse.move(2, 2);
    await page.waitForTimeout(200);
    assert.equal(
      await key.getAttribute("data-on"),
      "false",
      "the lab key is hidden while the pointer is off the chart",
    );
    const mid = await key.evaluate((e) => {
      let a = e;
      while (a && !a.querySelector('[role="img"]')) a = a.parentElement;
      const plot = a.querySelector('[role="img"]');
      plot.scrollIntoView({ block: "center" });
      const r = plot.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await page.mouse.move(mid.x, mid.y, { steps: 4 });
    await page.waitForFunction(() => document.querySelector(".chart-key")?.getAttribute("data-on") === "true", null, {
      timeout: 5000,
    });
    await page.mouse.move(2, 2, { steps: 4 });
    await page.waitForFunction(() => document.querySelector(".chart-key")?.getAttribute("data-on") === "false", null, {
      timeout: 5000,
    });
  };

  // Phone width: the same check where boxes are narrowest.
  const walkPhone = async () => {
    const phone = await open({ viewport: { width: 390, height: 844 } });
    for (const path of [
      "/",
      "/benchmarks",
      "/benchmarks/frontiercode-2.0-main",
      `/models/${encodeURIComponent(modelId.split("@")[0])}`,
    ]) {
      await phone.goto(BASE + path, { waitUntil: "networkidle" });
      await checkClipping(phone, `390 ${path}`);
    }
  };

  // Share card image.
  const checkCard = async () => {
    const card = await page.context().request.get(`${BASE}/og`);
    assert.equal(card.status(), 200, "/og status");
    assert.match(card.headers()["content-type"], /image\/png/, "/og is a PNG");
  };

  // Onboarding: how it works, matchups, review list, search, finish, builder.
  let wanted = 0;
  const walkOnboarding = async () => {
    const rank = await open(SIZE);
    // Automated fits must never cast votes when the smoke walk runs against production.
    await rank.route("**/api/rank", (route) => route.fulfill({ status: 204 }));
    await rank.goto(`${BASE}/rank`, { waitUntil: "domcontentloaded" });
    await rank.getByRole("region", { name: "Head-to-head matchups" }).waitFor();
    // The page is server-rendered: a click before hydration does nothing, so retry until the dialog opens.
    const how = rank.locator("dialog.ob-intro[open]");
    for (let tries = 0; tries < 10 && !(await how.isVisible()); tries++) {
      await rank.getByRole("button", { name: "How it works" }).click();
      await rank.waitForTimeout(800);
    }
    await how.waitFor();
    await rank.keyboard.press("Escape");
    await how.waitFor({ state: "hidden" });
    const pick = rank.locator('.ob-half[data-side="left"]');
    for (let calls = 0; calls < 20 && (await pick.isVisible()); calls++) {
      await pick.click();
      await rank.waitForTimeout(650);
    }
    // The last pick goes straight to the search.
    await rank.getByRole("region", { name: "Optimization monitor" }).waitFor({ timeout: 10000 });
    wanted = await rank.locator(".ob-left li").count();
    assert.ok(wanted >= 3, "the search shows your order");
    assert.equal(await rank.locator(".ob-right [data-model]").count(), wanted, "and the fit, one line each");
    assert.equal(await rank.locator(".ob-slope-body path").count(), wanted);
    await rank.getByRole("status", { name: "Search complete", exact: true }).waitFor({ timeout: 90000 });
    const finish = rank.locator("dialog.ob-finish[open]");
    await finish.waitFor({ timeout: 5000 });
    await finish.locator(".ob-card[aria-busy=false] img").waitFor({ timeout: 30000 });
    // A guest can share, reorder and open the index without an account, even when publishing is configured.
    assert.ok(
      await finish.locator("button.share-go").evaluate((el) => el.classList.contains("primary-action")),
      "sharing is the main action",
    );
    await finish.getByRole("button", { name: "Change the order" }).waitFor();
    const explore = finish.getByRole("link", { name: "Explore your index" });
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
  };

  // Just want the data: past the ranking from the first screen.
  const skipToData = async () => {
    const skipping = await open({ viewport: { width: 390, height: 844 } });
    await skipping.goto(`${BASE}/rank`, { waitUntil: "networkidle" });
    await skipping.getByRole("link", { name: "See the data" }).click();
    await skipping.waitForURL(/\/builder\?/, { timeout: 30000 });
    await skipping.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
  };

  await Promise.all([
    ...(PART === "onboarding"
      ? []
      : [
          walkRoutes(),
          walkRoutes(),
          findModel().then(() => Promise.all([walkModelAndKey(), walkPhone().then(checkCard)])),
        ]),
    ...(PART === "routes" ? [] : [walkOnboarding().then(skipToData)]),
  ]);

  assert.deepEqual(errors, [], "no page errors");
  assert.deepEqual(
    clipped,
    [],
    "no text cut by its box (a descender or cap sliced off: give the box line-height 1.3 or more, or padding)",
  );
  const done = [
    PART !== "onboarding" && `${routes.length + 2} routes`,
    PART !== "routes" && `onboarding end to end (${wanted} models)`,
  ].filter(Boolean);
  console.log(`PASS smoke: ${done.join(", ")}, no page errors, no clipped text`);
} finally {
  await browser.close();
}
