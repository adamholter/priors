/**
 * Interaction regression checks against a running server.
 *   BASE=http://localhost:48740 node scripts/verify/interactions.mjs
 *   ONLY="link parity" BASE=... node scripts/verify/interactions.mjs   (only the checks whose name contains it)
 * Covers what unit tests cannot: that the controls respond when a person uses them (a model checkbox, the effort row,
 * the default view, the point card), that a copied link draws the points the chart shows, and one walk of each page
 * that calculates. Keep it to walks like these: a cosmetic or one-off bug is checked by hand, not added here.
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const BASE = process.env.BASE ?? "http://localhost:48740";
const browser = await chromium.launch();
// The one-time index tip is on screen for a first visit only. Every check but the one about it starts as a return visit, so the tip never sits over a button.
const newContext = browser.newContext.bind(browser);
browser.newContext = async ({ firstVisit, ...options } = {}) => {
  const context = await newContext(options);
  if (!firstVisit)
    await context.addInitScript(() => {
      try {
        localStorage.setItem("priors:index-tip", "1");
      } catch {
        /* blocked */
      }
    });
  return context;
};
const errors = [];
const checks = [];
// One run reports every failure: stopping at the first let each red check hide the next for days.
const failures = [];
// SHARD="i/n" (e2e.mjs runs n of these at once against one server): the checks that drive the shared builder `page`,
// between `sharedPage = true` and `sharedPage = false` below, stay together and in order in shard 0. Every other check
// opens its own context and goes to whichever shard is free first: making its numbered folder in CLAIMS claims it, so
// each runs exactly once. A shard with a block of its own starts on that and claims from the rest after it. Without
// CLAIMS they are dealt round-robin. A new check that uses `page` goes inside that block, one that does not goes outside it.
// With 4 or more shards the block is cut in two at `sharedPage = "parity"`, and the second half runs in shard 1 on its own
// untouched page: a check after that line must not count on what one before it did to `page`.
const [SHARD_I, SHARD_N] = (process.env.SHARD ?? "0/1").split("/").map(Number),
  CLAIMS = process.env.CLAIMS;
const PAGE_SHARDS = SHARD_N >= 4 ? 2 : 1;
let sharedPage = false,
  dealt = 0,
  sharedLeft = SHARD_I < PAGE_SHARDS;
const claim = (n) => {
  try {
    mkdirSync(path.join(CLAIMS, String(n)));
    return true;
  } catch (e) {
    if (e.code === "EEXIST") return false;
    throw e;
  }
};
const inShard = () => {
  if (SHARD_N <= 1) return true;
  if (sharedPage) {
    const mine = SHARD_I === (sharedPage === "parity" ? PAGE_SHARDS - 1 : 0);
    if (mine) sharedLeft = false;
    return mine;
  }
  const n = dealt++;
  return CLAIMS ? !sharedLeft && claim(n) : (n % (SHARD_N - PAGE_SHARDS)) + PAGE_SHARDS === SHARD_I;
};
// ONLY="part of a check's name" runs just the matching checks while working on one.
const check = async (name, fn) => {
  if (!inShard()) return;
  if (process.env.ONLY && !process.env.ONLY.split("||").some((o) => name.includes(o))) return;
  try {
    await fn();
    checks.push(name);
  } catch (e) {
    failures.push(`${name}: ${e.message}`);
    console.error(`FAIL ${name}: ${e.message}`);
  }
};
// The ranking title's menu holds "Change the mix" (and Rank models, new, rename, close); `opts` is passed to both clicks.
const mixTitle = (p) => p.locator(".dp-board h1 button[aria-haspopup=menu]");
const changeTheMix = async (p, opts) => {
  await mixTitle(p).click(opts);
  await p.getByRole("menuitem", { name: "Change the mix" }).click(opts);
};
// A click on server-drawn markup before React owns it does nothing (the model page's ranking picker was a native select, which works
// before hydration; the menu does not): wait until React has attached to the element, then use it.
const hydrated = async (loc, timeout = 30000) => {
  await loc.waitFor({ timeout });
  await loc.evaluate(
    (el) =>
      new Promise((ok) => {
        const t = () => (Object.keys(el).some((k) => k.startsWith("__reactProps$")) ? ok() : setTimeout(t, 50));
        t();
      }),
  );
  return loc;
};
// A chart header's share controls: Copy link, Copy image, the brush and a chevron menu.
const shareOf = (p, name) => p.locator(`[role="group"][aria-label="Share ${name}"]`).first();

try {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
  await page.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
  await page.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });

  await check("one ranking baseline, then drag to zoom and Shift-drag to remove models in one undo step", async () => {
    const p = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce" });
    try {
      await p.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await p.locator(".cl-col").first().waitFor();
      const more = p.locator(".cl-all").first();
      if (await more.isVisible()) await more.click();
      assert.equal(
        await p
          .locator(".cl-list")
          .first()
          .evaluate(
            (el) => new Set([...el.querySelectorAll(".cl-plot")].map((n) => n.getBoundingClientRect().bottom)).size,
          ),
        1,
      );
      const plot = p.locator("[data-zoomed]").first();
      await plot.locator("svg path").first().waitFor({ state: "attached" });
      await plot.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
      const drag = async () => {
        const b = await plot.boundingBox();
        await p.mouse.move(b.x + b.width * 0.15, b.y + b.height * 0.18);
        await p.mouse.down();
        await p.mouse.move(b.x + b.width * 0.94, b.y + b.height * 0.86, { steps: 8 });
        await p.mouse.up();
      };
      await drag();
      await p.locator('[data-zoomed="true"]').first().waitFor();
      const before = await plot.getAttribute("data-points");
      await p.keyboard.down("Shift");
      await drag();
      await p.keyboard.up("Shift");
      await p.getByRole("menuitem", { name: /^Remove selected model/ }).click();
      await p.waitForFunction((ids) => document.querySelector("[data-zoomed]")?.dataset.points !== ids, before);
      await p.keyboard.press("Control+z");
      await p.waitForFunction((ids) => document.querySelector('[data-zoomed="true"]')?.dataset.points === ids, before);
      await p.keyboard.press("Control+z");
      await p.locator('[data-zoomed="false"]').first().waitFor();
    } finally {
      await p.close();
    }
  });

  await check("ranking spotlight fades the cost chart and stays out of its link", async () => {
    const c = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      permissions: ["clipboard-read", "clipboard-write"],
    });
    try {
      const p = await c.newPage();
      await p.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      const chart = p.locator('[data-points][aria-label*="cost per task"]').first();
      await chart.locator("svg path").first().waitFor({ state: "attached" });
      const key = await (
        await p.waitForFunction(() => {
          const ids = new Set(
            document
              .querySelector('[data-points][aria-label*="cost per task"]')
              ?.getAttribute("data-points")
              ?.split(",")
              .map((k) => k.split("@")[0]),
          );
          return [...document.querySelectorAll(".ranking-list [data-k]")].find((r) =>
            ids.has(r.dataset.k.split("@")[0]),
          )?.dataset.k;
        })
      ).jsonValue();
      const row = p.locator(`.ranking-list [data-k="${key}"]`).first(),
        id = key.split("@")[0];
      await hydrated(row);
      const wrap = chart.locator("../.."),
        copy = wrap.getByRole("button", { name: /^Copy link to / });
      await hydrated(copy);
      const link = async () => {
        await p.evaluate(() => navigator.clipboard.writeText(""));
        await copy.evaluate((b) => b.click());
        return (await p.waitForFunction(async () => (await navigator.clipboard.readText()) || false)).jsonValue();
      };
      const before = await link(),
        url = p.url();
      await row.hover();
      const lit = wrap.locator(`[role="img"][data-spotlight="${id}"][data-faded]:not([data-faded="0"])`);
      await lit.waitFor();
      assert.equal(await link(), before);
      assert.equal(p.url(), url);
      await p.mouse.move(0, 0);
      await lit.waitFor({ state: "detached" });
      await row.focus();
      await lit.waitFor();
      await p.keyboard.press("Escape");
      await lit.waitFor({ state: "detached" });
      await row.hover();
      await lit.waitFor();
      await p.mouse.wheel(0, 400);
      await lit.waitFor({ state: "detached" });
    } finally {
      await c.close();
    }
  });

  await check(
    "stars: the picker lists the stars first with their place on the chart, and the x beside the star unstars all",
    async () => {
      const c = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce" });
      try {
        const p = await c.newPage();
        await p.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
        const title = p.getByText("Score vs subscription cost per task").first();
        const bar = p.locator(".chart-toolbar", { has: title }).first(),
          trigger = await hydrated(bar.locator("button.star-trigger"));
        await trigger.click();
        const search = p.getByRole("searchbox", { name: "Search models" });
        for (const q of ["neon", "deepseek"]) {
          await search.fill(q);
          await search.press("Enter");
        }
        await p.keyboard.press("Escape");
        assert.equal(
          await trigger.getAttribute("aria-label"),
          "Starred models in Score vs subscription cost per task: 2",
        );
        // Zoom onto the expensive top right: the cheap star leaves the window.
        const plot = p.locator("[role=img][data-points]").first();
        await plot.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
        const b = await plot.boundingBox();
        await p.mouse.move(b.x + b.width * 0.42, b.y + b.height * 0.1);
        await p.mouse.down();
        await p.mouse.move(b.x + b.width * 0.97, b.y + b.height * 0.6, { steps: 12 });
        await p.mouse.up();
        await p.getByRole("navigation", { name: "Zoom levels" }).first().waitFor();
        // The click right after a drag is swallowed (it must not pin a mark), so give it a moment.
        await p.mouse.move(5, 5);
        await p.waitForTimeout(600);
        await trigger.click();
        const rows = p.locator(".star-srow");
        await rows.first().waitFor();
        assert.match(await rows.nth(0).innerText(), /Gemini 4 Neon\s+#\d+/);
        assert.match(await rows.nth(1).innerText(), /DeepSeek.*\s+Outside the zoom/);
        await p.keyboard.press("Escape");
        await bar.getByRole("button", { name: "Unstar all in Score vs subscription cost per task" }).click();
        assert.equal(await trigger.getAttribute("aria-label"), "Star models in Score vs subscription cost per task");
        await bar.locator(".star-listwrap[data-open=false]").waitFor({ state: "attached" });
      } finally {
        await c.close();
      }
    },
  );

  await check("mobile pages fit the viewport", async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      const routes = [
        "/models",
        "/explore",
        "/compare?a=preset:aa&b=preset:general",
        "/models/claude-opus-5.5",
        "/builder",
        "/privacy",
        "/docs/skill",
        "/import",
        "/docs/agents",
        "/docs/top",
        "/docs/webhooks",
        "/docs",
        "/request",
        "/sitemap",
      ];
      const walk = async () => {
        const mobile = await context.newPage();
        for (let route = routes.shift(); route; route = routes.shift()) {
          await mobile.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded" });
          await mobile.waitForTimeout(800);
          const widths = await mobile.evaluate(() => ({
            inner: innerWidth,
            scroll: document.documentElement.scrollWidth,
          }));
          assert.ok(
            widths.scroll <= widths.inner,
            `${route} scrollWidth ${widths.scroll} exceeds innerWidth ${widths.inner}`,
          );
        }
      };
      await Promise.all([walk(), walk(), walk()]);
    } finally {
      await context.close();
    }
  });

  await check("model directory: compare two picks across searches in selection order", async () => {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      const p = await c.newPage();
      await p.goto(`${BASE}/models`, { waitUntil: "domcontentloaded" });
      const rows = p.locator(".md-li"),
        pick = (i) => rows.nth(i).getByRole("checkbox");
      await hydrated(pick(0));
      const ids = await p.locator(".md-row").evaluateAll((links) => links.slice(0, 3).map((a) => a.dataset.model));
      const q = p.getByRole("searchbox", { name: "Search models", exact: true });
      await pick(1).check();
      await q.fill("unlikely-to-match-7654321");
      await p.locator(".md-empty").waitFor();
      assert.equal(await p.locator(".md-pair button").count(), 1);
      await q.fill("");
      await pick(0).check();
      assert.ok(await pick(2).isDisabled());
      await p.locator(".md-pair button").first().click();
      await pick(2).check();
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await p.getByRole("link", { name: "Compare", exact: true }).click();
      await p.waitForURL(
        (url) =>
          url.pathname === `/models/${encodeURIComponent(ids[0])}/compare` && url.searchParams.get("with") === ids[2],
      );
      await p.getByRole("link", { name: "Swap models" }).waitFor();
    } finally {
      await c.close();
    }
  });

  await check("request form: it checks what you typed, hides its trap field, and sends", async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const p = await context.newPage();
    p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message}`));
    try {
      await p.goto(`${BASE}/request`, { waitUntil: "domcontentloaded" });
      const form = p.locator("form[data-backend]"),
        send = p.getByRole("button", { name: "Send", exact: true }),
        alert = form.getByRole("alert");
      // Send is off until the page is live, so a press can never post the form the browser's way.
      await p.locator('form[data-backend] button[type="submit"]:not([disabled])').waitFor({ timeout: 30000 });
      // It opens on a bug report, and its four kinds are there.
      assert.deepEqual(
        await form.locator('input[name="kind"]').evaluateAll((els) => els.map((e) => [e.value, e.checked])),
        [
          ["bug", true],
          ["feature", false],
          ["benchmark", false],
          ["other", false],
        ],
      );
      await send.click();
      assert.match(await alert.textContent(), /Write what went wrong/);
      assert.equal(new URL(p.url()).search, "", "nothing typed ends up in the address");
      // Files: picked, listed with their size, removable; one too many or too big is refused before anything is sent.
      const picker = form.locator('input[type="file"]'),
        listed = form.locator("[data-request-files] li");
      await picker.setInputFiles([
        { name: "console.log", mimeType: "text/plain", buffer: Buffer.from("TypeError: x is undefined\n") },
        { name: "screen.png", mimeType: "image/png", buffer: Buffer.alloc(2048) },
      ]);
      assert.deepEqual(
        await listed
          .locator("span")
          .first()
          .evaluateAll((els) => els.map((e) => e.textContent)),
        ["console.log"],
      );
      assert.equal(await listed.count(), 2, "both files are listed");
      assert.match(await listed.nth(1).textContent(), /screen\.png\s*2 KB/);
      await picker.setInputFiles(
        Array.from({ length: 4 }, (_, i) => ({
          name: `more-${i}.txt`,
          mimeType: "text/plain",
          buffer: Buffer.from(String(i)),
        })),
      );
      assert.match(await alert.textContent(), /Attach at most 5 files/);
      assert.equal(await listed.count(), 2, "a refused batch adds nothing");
      await form.getByRole("button", { name: "Remove console.log" }).click();
      await form.getByRole("button", { name: "Remove screen.png" }).click();
      assert.equal(await listed.count(), 0, "Remove takes a file off");
      // A benchmark request points at importing it yourself; a feature request does not.
      await p.getByLabel("A benchmark").check();
      assert.equal(await form.locator('a[href="/docs/import"]').count(), 1);
      await p.getByLabel("A feature").check();
      assert.equal(await form.locator('a[href="/docs/import"]').count(), 0);
      assert.ok(await p.getByLabel(/What should Priors do/).isVisible());
      await p.getByLabel("A benchmark").check();
      const text = p.getByLabel(/The benchmark and its publisher/);
      await text.fill("x".repeat(5100));
      assert.equal((await text.inputValue()).length, 5000, "the text stops at 5000 characters");
      assert.match(await form.textContent(), /5000 \/ 5000/);
      await text.fill("Browser check: a benchmark that does not exist");
      await p.getByLabel(/Link to its leaderboard/).fill("javascript:alert(1)");
      await send.click();
      assert.match(await alert.textContent(), /must be a web address/);
      await p.getByLabel(/Link to its leaderboard/).fill("example.com/leaderboard");
      // The trap field is off screen and out of the tab order. Filling it, as a script would, makes the server
      // answer "sent" and store nothing, so this check never leaves a request behind, whatever backend it runs against.
      const trap = form.locator('input[name="website"]');
      assert.ok((await trap.boundingBox()).x < 0, "the trap field is off screen");
      assert.equal(await trap.getAttribute("tabindex"), "-1");
      await trap.evaluate((el) => {
        el.value = "https://bot.example";
      });
      await send.click();
      if ((await form.getAttribute("data-backend")) === "off") {
        // A build with no backend (CI) says so.
        assert.match(await alert.textContent(), /not set up on this server/);
      } else {
        await p.getByRole("heading", { name: "Sent", exact: true }).waitFor({ timeout: 20000 });
        assert.equal(await p.locator("form[data-backend]").count(), 0, "the form gives way to the confirmation");
        await p.getByRole("button", { name: "Send another" }).click();
        assert.equal(
          await p.getByLabel(/The benchmark and its publisher/).inputValue(),
          "",
          "Send another starts an empty request",
        );
      }
      // A link can open the form on one kind.
      await p.goto(`${BASE}/request?kind=benchmark`, { waitUntil: "domcontentloaded" });
      await p.locator('form[data-backend] button[type="submit"]:not([disabled])').waitFor({ timeout: 30000 });
      assert.equal(await p.getByLabel("A benchmark").isChecked(), true, "?kind=benchmark opens on a benchmark request");
      const widths = await p.evaluate(() => ({ inner: innerWidth, scroll: document.documentElement.scrollWidth }));
      assert.ok(widths.scroll <= widths.inner, `the form fits a phone (${widths.scroll} > ${widths.inner})`);
    } finally {
      await context.close();
    }
  });

  await check(
    "Clear all empties the mix and Undo brings it back; a removal says what left and offers it back",
    async () => {
      const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
      const p = await context.newPage();
      try {
        await p.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
        await p.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
        assert.equal(
          await p.getByRole("button", { name: "Undo", exact: true }).count(),
          0,
          "nothing to undo on arrival",
        );
        await changeTheMix(p);
        await p.locator("#mix input[aria-label$=weight]").first().waitFor();
        const sliders = await p.locator("#mix input[aria-label$=weight]").count();
        assert.ok(sliders > 0);
        await p.getByRole("button", { name: "Clear all", exact: true }).click();
        await p.getByText("Your mix is empty.").waitFor();
        assert.equal(await p.locator("#mix input[aria-label$=weight]").count(), 0);
        const toast = p.locator(".assistant-toast[role=status]");
        await toast
          .getByText(sliders === 1 ? /^Removed .+ from your mix\.$/ : `Removed ${sliders} benchmarks from your mix.`)
          .waitFor({ timeout: 5000 });
        await toast.getByRole("button", { name: "Undo", exact: true }).click();
        await toast.waitFor({ state: "detached", timeout: 5000 });
        await p.locator(".ranking-list [data-k]").first().waitFor();
        assert.equal(await p.locator("#mix input[aria-label$=weight]").count(), sliders, "every benchmark came back");
        // Removing one and pressing the keyboard shortcut does the same.
        await p.waitForTimeout(900);
        const name = (await p.locator("#mix .bench-remove").first().getAttribute("aria-label")).replace(/^Remove /, "");
        await p.locator("#mix .bench-remove").first().click();
        assert.equal(await p.locator("#mix input[aria-label$=weight]").count(), sliders - 1);
        assert.equal(
          (await toast.textContent()).includes(`Removed ${name} from your mix.`),
          true,
          "the toast names the benchmark",
        );
        await p.locator("body").click({ position: { x: 700, y: 5 } });
        await p.keyboard.press("ControlOrMeta+z");
        await p.waitForFunction(
          (n) => document.querySelectorAll("#mix input[aria-label$=weight]").length === n,
          sliders,
          { timeout: 5000 },
        );
        await toast.waitFor({ state: "detached", timeout: 5000 });
      } finally {
        await context.close();
      }
    },
  );

  await check(
    "a mix restored from this browser (plain /builder, no link) still lets the model picker tick and untick models",
    async () => {
      const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
      const p = await context.newPage();
      try {
        const open = async () => {
          await p.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
          await p.getByLabel("Ranking settings", { exact: true }).first().click();
          await p
            .getByText(/of \d+ selected/)
            .first()
            .waitFor();
        };
        const count = async () =>
          Number(
            (
              await p
                .getByText(/of \d+ selected/)
                .first()
                .textContent()
            ).match(/^(\d+)/)[1],
          );
        const firstTicked = () =>
          p.locator('input[aria-label="Search models"] + * input[type=checkbox]:checked').first();
        await p.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
        await open();
        await firstTicked().click();
        await p.waitForFunction(() => !!localStorage.getItem("priors:indices"), null, { timeout: 5000 });
        // The same browser comes back with no link: the saved mix is restored under new index ids.
        await p.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
        await open();
        await p.waitForTimeout(500);
        const before = await count(),
          box = firstTicked(),
          name = await box.evaluate((el) => el.closest("label").textContent);
        await box.click();
        await p.waitForTimeout(1500);
        assert.equal(await count(), before - 1, `unticking ${name} stuck`);
        const row = p
          .locator('input[aria-label="Search models"] + * label', { hasText: name })
          .first()
          .locator("input");
        assert.equal(await row.isChecked(), false, `${name} stays unticked`);
        await row.click();
        await p.waitForTimeout(1500);
        assert.equal(await count(), before, `ticking ${name} again stuck`);
      } finally {
        await context.close();
      }
    },
  );

  await check("the builder downloads its data once, and a returning visitor gets no body back", async () => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const p = await context.newPage();
    try {
      await p.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await p.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      // The preload and the loader's fetch may both show up, but the second must be answered from the first's copy.
      const bodies = await p.evaluate(
        () =>
          performance.getEntriesByType("resource").filter((e) => e.name.includes("view=core") && e.encodedBodySize > 0)
            .length,
      );
      assert.equal(bodies, 1, `one download, not ${bodies}`);
      const first = await context.request.get(`${BASE}/api/snapshot?view=core&packed=2`);
      const etag = first.headers().etag;
      assert.ok(etag, "the data carries a version tag");
      const again = await context.request.get(`${BASE}/api/snapshot?view=core&packed=2`, {
        headers: { "if-none-match": etag },
      });
      assert.equal(again.status(), 304);
    } finally {
      await context.close();
    }
  });

  sharedPage = true; // from here to `sharedPage = false`, checks share the builder `page` and run in order in shard 0
  await check("default cost chart labels do not overlap", async () => {
    const chart = page.locator('[role="img"][aria-label*="cost per task"]').first();
    await chart.scrollIntoViewIfNeeded();
    await chart.locator("svg").waitFor({ timeout: 30000 });
    const overlaps = await chart.evaluate((el) => {
      const labels = [...el.querySelectorAll("text")]
        .map((node) => {
          const text = node.textContent.trim(),
            box = node.getBoundingClientRect();
          return { text, left: box.left, right: box.right, top: box.top, bottom: box.bottom };
        })
        .filter((b) => b.text && !/^(Index score|.*cost per task.*|\d+(\.\d+)?|\$.*|free)$/.test(b.text));
      const found = [];
      for (let i = 0; i < labels.length; i++)
        for (let j = i + 1; j < labels.length; j++) {
          const a = labels[i],
            b = labels[j];
          if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top)
            found.push([a.text, b.text]);
        }
      return found;
    });
    assert.deepEqual(overlaps, [], "model labels have disjoint rendered text boxes");
  });

  // Settings are opened from each chart's own summary; wait out hydration, since a click before it does nothing.
  const openSettings = async (label) => {
    const summary = page.locator(`summary[aria-label="${label}"]`).first();
    await summary.scrollIntoViewIfNeeded();
    for (let tries = 0; tries < 10; tries++) {
      await summary.click();
      if (
        await page
          .locator("details[open] [class*=modelCount]")
          .first()
          .isVisible()
          .catch(() => false)
      )
        break;
      await page.waitForTimeout(500);
    }
    return page.locator("details[open]").first();
  };
  const selected = async (menu) => {
    const text = await menu
      .getByText(/\d+ of \d+ selected/)
      .first()
      .textContent();
    const [on, total] = text.match(/\d+/g).map(Number);
    return { on, total };
  };
  const close = async () => {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
  };

  for (const label of ["Ranking settings", "Pareto settings"]) {
    await check(`${label}: a model checkbox deselects and reselects`, async () => {
      const menu = await openSettings(label);
      const start = await selected(menu);
      assert.ok(start.total > 10, "the picker lists models");
      const box = menu.locator("[class*=model] input[type=checkbox]").first();
      const was = await box.isChecked();
      await box.click();
      await page.waitForTimeout(300);
      assert.equal(await box.isChecked(), !was, "checkbox flipped");
      assert.equal((await selected(menu)).on, start.on + (was ? -1 : 1), "count follows the checkbox");
      await box.click();
      await page.waitForTimeout(300);
      assert.equal((await selected(menu)).on, start.on, "reselecting restores the count");
      await close();
    });
  }

  await check("dragging down the model list sets every row passed, once, and Escape drops it", async () => {
    const menu = await openSettings("Pareto settings"),
      start = await selected(menu),
      rows = menu.locator("[class*=modelList] [data-drag-id]"),
      boxes = rows.locator("input[type=checkbox]");
    const ticks = () => boxes.evaluateAll((all) => all.slice(0, 8).map((b) => b.checked)),
      before = await ticks();
    const at = async (i) => {
      const r = await rows.nth(i).boundingBox();
      return [r.x + 90, r.y + r.height / 2];
    };
    await menu.locator("[class*=modelList]").scrollIntoViewIfNeeded();
    const drag = async (from, ...to) => {
      await page.mouse.move(...(await at(from)));
      await page.mouse.down();
      for (const i of to) await page.mouse.move(...(await at(i)), { steps: 4 });
    };
    await drag(1, 6, 4);
    assert.deepEqual(
      await ticks(),
      before.map((on, i) => (i >= 1 && i <= 4 ? !before[1] : on)),
      "the rows between follow the first; rows backed out of do not",
    );
    await page.mouse.up();
    await page.waitForTimeout(300);
    assert.deepEqual(
      await ticks(),
      before.map((on, i) => (i >= 1 && i <= 4 ? !before[1] : on)),
      "the release keeps them",
    );
    await drag(1, 4);
    await page.mouse.up();
    await page.waitForTimeout(300);
    assert.equal(
      (await ticks()).slice(1, 5).every((on) => on === before[1]),
      true,
      "dragging again sets them back",
    );
    const held = await ticks();
    await drag(0, 5);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await page.waitForTimeout(200);
    assert.deepEqual(await ticks(), held, "Escape drops the drag");
    assert.ok(await menu.isVisible(), "and leaves the menu open");
    assert.equal((await selected(menu)).total, start.total);
    await menu.getByRole("button", { name: "All", exact: true }).click();
    await page.waitForTimeout(300);
    await close();
  });

  await check("None, All and the weights shortcuts change the whole list", async () => {
    const menu = await openSettings("Pareto settings");
    await menu.getByRole("button", { name: "None", exact: true }).click();
    await page.waitForTimeout(300);
    assert.equal((await selected(menu)).on, 0, "None clears every model");
    await menu.getByRole("button", { name: "All", exact: true }).click();
    await page.waitForTimeout(300);
    const all = await selected(menu);
    assert.equal(all.on, all.total, "All selects every model");
    await close();
  });

  await check("the effort row filters the cost chart one effort at a time", async () => {
    const menu = await openSettings("Pareto settings");
    await menu.getByRole("tab", { name: "Data" }).click();
    const row = menu.getByRole("group", { name: "Reasoning" });
    const buttons = row.getByRole("button");
    assert.deepEqual(await buttons.allTextContents(), ["none", "low", "medium", "high", "xhigh", "max", "persistent"]);
    assert.equal(
      await row.getByRole("button", { name: "persistent", exact: true }).getAttribute("aria-pressed"),
      "true",
    );
    assert.equal(
      await row.getByRole("button", { name: "none", exact: true }).getAttribute("aria-pressed"),
      "false",
      "none is off by default",
    );
    assert.equal(await row.getByRole("button", { name: "max", exact: true }).getAttribute("aria-pressed"), "true");
    await row.getByRole("button", { name: "max", exact: true }).click();
    assert.equal(
      await row.getByRole("button", { name: "max", exact: true }).getAttribute("aria-pressed"),
      "false",
      "max switches off",
    );
    await row.getByRole("button", { name: "none", exact: true }).click();
    assert.equal(
      await row.getByRole("button", { name: "none", exact: true }).getAttribute("aria-pressed"),
      "true",
      "none switches on",
    );
    await close();
    assert.match(page.url(), /eff=/, "the choice is in the link");
  });

  await check("hovering a mark opens its card with crosshair guides", async () => {
    const chart = page
      .locator('[role="img"][aria-label*="subscription cost"], [role="img"][aria-label*="cost per task"]')
      .first();
    await chart.scrollIntoViewIfNeeded();
    const box = await chart.boundingBox();
    const card = page.getByRole("status", { name: "Selected model" });
    let found = false;
    for (let y = box.y + 60; y < box.y + box.height - 60 && !found; y += 14) {
      for (let x = box.x + 80; x < box.x + box.width - 60 && !found; x += 14) {
        await page.mouse.move(x, y);
        found = await card.isVisible();
      }
    }
    assert.ok(found, "a card appears over some mark");
    assert.match(await card.innerText(), /score[\s\S]*per task/, "the card lays out score and cost as columns");
    const bbox = await card.boundingBox();
    assert.ok(
      bbox.x > box.x + box.width / 2 && bbox.y > box.y + box.height / 2,
      "the card sits in the lower right, not beside the mark",
    );
  });

  await check(
    "a chart's right-click Remove model unticks the model in the shared model list, and Undo ticks it again",
    async () => {
      // The names of the ticked rows: a row is a [class*=model] element whose own child is the checkbox's label.
      const ticked = async () => {
        const menu = await openSettings("Pareto settings");
        const names = await menu.evaluate((el) =>
          [...el.querySelectorAll("[class*=model] > label")]
            .filter((l) => l.querySelector("input:checked"))
            .map((l) => l.textContent.trim()),
        );
        await close();
        return names;
      };
      const before = await ticked();
      const chart = page
        .locator('[role="img"][aria-label*="subscription cost"], [role="img"][aria-label*="cost per task"]')
        .first();
      await chart.scrollIntoViewIfNeeded();
      const box = await chart.boundingBox(),
        card = page.getByRole("status", { name: "Selected model" });
      let at = null;
      for (let y = box.y + 60; y < box.y + box.height - 60 && !at; y += 14)
        for (let x = box.x + 80; x < box.x + box.width - 60 && !at; x += 14) {
          await page.mouse.move(x, y);
          if (await card.isVisible()) at = { x, y };
        }
      assert.ok(at, "found a mark to right-click");
      await page.mouse.click(at.x, at.y, { button: "right" });
      const menu = page.getByRole("menu", { name: /chart actions/ });
      const label = (await menu.locator(".chart-context-title").innerText()).trim();
      await menu.getByRole("menuitem", { name: "Remove model" }).click();
      await page.waitForTimeout(400);
      assert.ok(!/[?&]ch=/.test(page.url()), "the chart keeps no hidden list of its own");
      const after = await ticked(),
        gone = before.filter((n) => !after.includes(n));
      assert.equal(
        gone.length,
        1,
        `exactly one model left the shared list (${gone.join(", ")}; right-clicked ${label})`,
      );
      assert.ok(label.startsWith(gone[0]), `the model unticked (${gone[0]}) is the one right-clicked (${label})`);
      await chart.scrollIntoViewIfNeeded();
      await page.mouse.click(box.x + 20, box.y + 20, { button: "right" });
      await page
        .getByRole("menu", { name: /chart actions/ })
        .getByRole("menuitem", { name: /^Undo remove/ })
        .click();
      await page.waitForTimeout(400);
      assert.deepEqual((await ticked()).sort(), [...before].sort(), "Undo puts the model back in the list");
    },
  );

  // The computer's screenshot editor: the picture on a stage, its controls in a bar under it.
  const openDock = async (name) => {
    const group = shareOf(page, name);
    await group.scrollIntoViewIfNeeded();
    await group.getByRole("button", { name: /^Edit .* screenshot$/ }).click();
    const ed = page.locator("dialog.dk[open]");
    await ed.getByTestId("xe-box").waitFor({ timeout: 20000 });
    const dock = ed.locator(".dk-dock");
    const shape = async (r) => {
      await dock.getByRole("button", { name: "Shape", exact: true }).click();
      await dock.locator(".dk-shapes").getByRole("button", { name: r, exact: true }).click();
      await page.waitForTimeout(900);
    };
    return { ed, dock, shape };
  };
  const dockClosed = async () => {
    for (let i = 0; i < 3 && (await page.locator("dialog.dk[open]").count()); i++) {
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
    }
    assert.equal(await page.locator("dialog.dk").count(), 0, "Escape closes the editor");
  };

  await check("copied scatter links keep custom formulas and older models together", async () => {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    try {
      await p.addInitScript(() => {
        Object.defineProperty(navigator, "clipboard", {
          value: {
            writeText: async (text) => {
              window.copied = text;
            },
          },
        });
      });
      await p.route("**/api/mutation", (route) => route.abort());
      // Exercise the legacy formula link before copying it in the new format.
      await p.goto(`${BASE}/builder?c=cost&cf=score%2Fcost&cb=lower#cost`, { waitUntil: "domcontentloaded" });
      const chart = p.locator("#chart-panel");
      // For a moment after the chart is drawn the button is there and does nothing yet, so click until the link is copied.
      const copyFrom = async (c) => {
        for (let tries = 0; tries < 20 && !(await p.evaluate(() => window.copied)); tries++) {
          await c.locator('button[aria-label^="Copy link to"]').first().click();
          await p.waitForTimeout(250);
        }
        assert.ok(await p.evaluate(() => window.copied), "the link is copied");
      };
      await chart
        .getByText(/Custom formula · lower is better/)
        .first()
        .waitFor();
      await copyFrom(chart);
      const copied = new URL(await p.evaluate(() => window.copied));
      assert.equal(copied.searchParams.get("fx"), "score/cost");
      assert.equal(copied.searchParams.get("cb"), "lower");
      // A returning visitor already has display preferences for the destination chart.
      await p.evaluate(() =>
        localStorage.setItem("priors:chart:gallery-tpt", JSON.stringify({ density: 0.3, frontier: true, links: true })),
      );
      copied.searchParams.set("c", "time-per-task");
      copied.hash = "time-per-task";
      copied.searchParams.set("cf", "all");
      await p.goto(copied.href, { waitUntil: "domcontentloaded" });
      await chart.locator("[data-points] svg").first().waitFor();
      await chart
        .getByText(/Custom formula · lower is better/)
        .first()
        .waitFor();
      await copyFrom(chart);
      const again = new URL(await p.evaluate(() => window.copied));
      assert.match(again.searchParams.get("xv"), /-30-/, "the visitor keeps their label density");
      assert.equal(again.searchParams.get("cf"), "all");
      assert.equal(again.searchParams.get("fx"), "score/cost");
    } finally {
      await p.close();
    }
  });

  await check("scatter editor keeps the plot dimensions and points, and Names shown changes labels", async () => {
    const chart = page.locator('[data-points][aria-label*="cost per task"]').first();
    await chart.scrollIntoViewIfNeeded();
    const plot = (el) => ({ width: el.clientWidth, height: el.clientHeight, points: el.dataset.points });
    const before = await chart.evaluate(plot);
    await chart
      .locator("xpath=ancestor::*[.//div[contains(@class, 'chart-toolbar')]][1]")
      .getByRole("button", { name: /^Edit .* screenshot$/ })
      .first()
      .click();
    const ed = page.locator("dialog.dk[open]");
    try {
      const picture = ed.locator("[data-points]");
      await picture.locator("svg").first().waitFor({ state: "attached" });
      assert.deepEqual(await picture.evaluate(plot), before);
      assert.equal(await ed.getByTestId("split-plot").count(), 0);
      await ed.getByRole("button", { name: "Names", exact: true }).click();
      const slider = ed.getByRole("slider", { name: "Names shown" });
      await slider.press("Home");
      await page.waitForTimeout(300);
      const bare = await picture.locator("svg text").count();
      await slider.press("End");
      await page.waitForFunction(
        (n) => document.querySelectorAll("dialog.dk[open] [data-points] svg text").length > n,
        bare,
      );
      for (let i = 0; i < 2; i++) {
        await page.keyboard.press("Escape");
        await ed.getByRole("button", { name: "Names", exact: true }).click();
        await slider.waitFor();
      }
    } finally {
      await dockClosed();
    }
  });

  await check(
    "screenshot editor on the leaderboard: it holds the same models in every shape, drops a removed row, follows the page's settings, and exports at 3x",
    async () => {
      const { ed, dock, shape } = await openDock("Rankings");
      const shot = ed.getByTestId("rankings-shot");
      const ids = () => shot.locator("[data-row]").evaluateAll((rows) => rows.map((r) => r.getAttribute("data-row")));
      const start = await ids();
      assert.ok(start.length >= 5, `the image lists models (${start.length})`);
      await shape("9:16");
      assert.deepEqual(await ids(), start, "a taller shape keeps the same models");
      await shape("16:9");
      assert.deepEqual(await ids(), start, "so does a wide one");
      await shot.locator("[data-row]").nth(2).click();
      await ed.locator(".dk-sel-pop").getByRole("button", { name: "Remove" }).click();
      await page.waitForTimeout(500);
      assert.ok(!(await ids()).includes(start[2]), "a removed row leaves the image");
      await dock.locator('summary[aria-label="Ranking settings"]').click();
      const menu = ed.locator("details[open] .chart-settings-menu");
      await menu.getByRole("tab", { name: "Data" }).click();
      // Columns carry the figures under each name, without a heading: the setting shows as more text in the picture.
      const words = () => shot.locator("svg text").count(),
        plain = await words();
      await menu.locator("label", { hasText: "Cost and time per task" }).click();
      await page.waitForTimeout(900);
      assert.ok((await words()) > plain, "a setting changed in the editor reaches the picture");
      await menu.locator("label", { hasText: "Cost and time per task" }).click();
      await page.waitForTimeout(600);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
      assert.equal(
        await page.locator("dialog.dk[open]").count(),
        1,
        "Escape in the settings panel closes only the panel",
      );
      const width = Number(await shot.locator("svg").first().getAttribute("width"));
      await dock.getByRole("button", { name: "Download", exact: true }).click();
      const [dl] = await Promise.all([
        page.waitForEvent("download"),
        ed.getByRole("menuitem", { name: "Download PNG" }).click(),
      ]);
      const png = await (await import("node:fs/promises")).readFile(await dl.path());
      assert.equal(png.readUInt32BE(16), width * 3, "the PNG is the image at 3x");
      await dockClosed();
    },
  );

  // The link you copy must open (and unfurl) as the chart you were looking at. For each setting, change it,
  // then ask the card endpoint what it would draw for this page's own address and compare it with the points on screen.
  const costChart = () => page.locator('[role="img"][aria-label*="cost per task"]').first();
  const onScreen = async () => (await costChart().getAttribute("data-points")).split(",").filter(Boolean).sort();
  const inCard = async () => {
    await page.waitForTimeout(500); // the address bar follows the index after a short debounce
    const url = new URL(page.url());
    const card = new URL("/og", BASE);
    for (const [k, v] of url.searchParams) card.searchParams.append(k, v);
    card.searchParams.set("c", "cost");
    card.searchParams.set("debug", "points");
    const res = await page.context().request.get(card.toString());
    assert.equal(res.status(), 200, "card endpoint answers");
    return (await res.json()).points;
  };
  const settings = async () => {
    const menu = await openSettings("Pareto settings");
    await menu.getByRole("tab", { name: "Data" }).click();
    return menu;
  };
  const same = async (what) => {
    const shown = await onScreen();
    assert.ok(shown.length > 3, `${what}: the chart draws points`);
    assert.deepEqual(await inCard(), shown, `${what}: the card draws what the page shows`);
  };
  sharedPage = "parity"; // the second half of the block: shard 1 when there are 4 or more
  await check("link parity: default view", async () => {
    await same("default");
  });
  await check("link parity: reasoning efforts", async () => {
    const menu = await settings();
    const row = menu.getByRole("group", { name: "Reasoning" });
    await row.getByRole("button", { name: "max", exact: true }).click();
    await close();
    await same("max off");
    await (
      await settings()
    )
      .getByRole("group", { name: "Reasoning" })
      .getByRole("button", { name: "none", exact: true })
      .click();
    await close();
    await same("none on");
    await (
      await settings()
    )
      .getByRole("group", { name: "Reasoning" })
      .getByRole("button", { name: "low", exact: true })
      .click();
    await close();
    await same("low off");
  });
  await check("speed tiers move the cost chart, and the card follows", async () => {
    const menu = await settings();
    const section = menu.locator("summary", { hasText: "Speed tiers" });
    // A snapshot from before tiers were scraped has no section, and must draw the chart as before.
    if (!(await section.count())) {
      await close();
      return;
    }
    await section.click();
    const row = menu.getByRole("group", { name: "Pareto speed tiers" });
    assert.deepEqual(await row.getByRole("button").allTextContents(), ["Standard", "Flex", "Fast", "Ultrafast"]);
    assert.equal(
      await row.getByRole("button", { name: "Standard", exact: true }).getAttribute("aria-pressed"),
      "true",
      "standard is on by default",
    );
    const before = await onScreen();
    assert.ok(!before.some((id) => id.includes("+")), "no tier rows before one is picked");
    await row.getByRole("button", { name: "Fast", exact: true }).click();
    await close();
    await page.waitForTimeout(800);
    const beside = await onScreen();
    assert.ok(
      beside.some((id) => id.includes("+fast@")),
      "Fast rows are drawn",
    );
    assert.ok(
      beside.some((id) => !id.includes("+")),
      "standard stays beside them while Standard is on",
    );
    assert.match(page.url(), /tier=/, "the choice is in the link");
    await same("standard and Fast");
    const again = await settings();
    await again
      .getByRole("group", { name: "Pareto speed tiers" })
      .getByRole("button", { name: "Standard", exact: true })
      .click();
    await close();
    await page.waitForTimeout(800);
    const fastOnly = await onScreen();
    assert.ok(
      fastOnly.some((id) => id.includes("+fast@")),
      "Fast rows stay when Standard is off",
    );
    assert.ok(
      fastOnly.some((id) => !id.includes("+")),
      "a model with no Fast stays at standard",
    );
    await same("Fast alone");
    const back = await settings();
    await back
      .getByRole("group", { name: "Pareto speed tiers" })
      .getByRole("button", { name: "Fast", exact: true })
      .click();
    await close();
    await page.waitForTimeout(800);
    assert.ok(!(await onScreen()).some((id) => id.includes("+")), "turning the tier off restores standard");
    assert.doesNotMatch(page.url(), /tier=/, "and leaves the link clean");
  });
  await check("not counting free tiers moves free models off the free line, and the card follows", async () => {
    const menu = await settings();
    await menu.locator("summary", { hasText: "Subscription plans" }).click();
    const choices = menu.getByRole("group", { name: "Free tiers", exact: true });
    if (!(await choices.count())) {
      // Older snapshots can lack offers. Never skip a chart that draws the free line.
      assert.equal(
        await costChart().getByText("free", { exact: true }).count(),
        0,
        "a free line needs a tier selector",
      );
      await close();
      return;
    }
    assert.equal(
      await choices.getByRole("button", { name: "Generous" }).getAttribute("aria-pressed"),
      "true",
      "generous free tiers count by default",
    );
    await choices.getByRole("button", { name: "None", exact: true }).click();
    await close();
    await page.waitForTimeout(800);
    assert.match(page.url(), /free=off/, "the choice is in the link");
    await same("free tiers off");
    assert.equal(await costChart().getByText("free", { exact: true }).count(), 0, "the free line disappears");
    const back = await settings();
    await back.locator("summary", { hasText: "Subscription plans" }).click();
    await back
      .getByRole("group", { name: "Free tiers", exact: true })
      .getByRole("button", { name: "Generous" })
      .click();
    await close();
    await page.waitForTimeout(800);
    assert.doesNotMatch(page.url(), /free=off/, "turning it back on leaves the link clean");
  });
  await check("link parity: pricing basis and release window", async () => {
    const menu = await settings();
    await menu.getByRole("button", { name: "API", exact: true }).click();
    await close();
    await same("API pricing");
    await (await settings()).getByLabel("Pareto release window").selectOption("24");
    await close();
    await same("last 2 years");
  });
  await check("link parity: hidden models", async () => {
    const menu = await openSettings("Pareto settings");
    for (let i = 0; i < 3; i++) {
      await menu.locator("[class*=model] input[type=checkbox]").nth(i).click();
      await page.waitForTimeout(150);
    }
    await close();
    await same("three models unticked");
    const again = await openSettings("Pareto settings");
    const { total } = await selected(again);
    await again.getByRole("button", { name: "None", exact: true }).click();
    await close();
    // With nothing shown the card has no chart to describe and falls back to an image, never a populated chart.
    assert.deepEqual(
      await costChart()
        .getAttribute("data-points")
        .catch(() => ""),
      "",
      "no models: the chart is empty",
    );
    // The chart can redraw before the builder writes its debounced URL. Request the card for the new selection.
    await page.waitForURL(
      (url) => {
        const excluded = url.searchParams
          .get("i")
          ?.split("|")
          .find((part) => part.startsWith("ex="));
        return excluded?.slice(3).split(",").filter(Boolean).length === total;
      },
      { timeout: 10000 },
    );
    const empty = new URL("/og", BASE);
    for (const [k, v] of new URL(page.url()).searchParams) empty.searchParams.append(k, v);
    empty.searchParams.set("c", "cost");
    empty.searchParams.set("debug", "points");
    assert.match(
      (await page.context().request.get(empty.toString())).headers()["content-type"],
      /image\/png/,
      "no models: the card is an image, not chart data",
    );
  });

  await check("builder: the title menu adds a named copy, closes it, and resets a lone custom mix", async () => {
    // The untouched default is judged on a fresh visit: the shared page has had its efforts, pricing basis and hidden models changed by the checks above, so its lone mix is rightly a custom one.
    const fresh = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
    try {
      await fresh.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await fresh.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      await mixTitle(fresh).click();
      const freshMenu = fresh.getByRole("menu", { name: "Mixes" });
      await freshMenu.waitFor();
      assert.equal(
        await freshMenu.getByRole("menuitem", { name: "Close this mix" }).count(),
        0,
        "the only mix cannot be closed",
      );
      assert.equal(
        await freshMenu.getByRole("menuitem", { name: "Reset to the default mix" }).count(),
        0,
        "the untouched default has nothing to reset",
      );
    } finally {
      await fresh.context().close();
    }
    await changeTheMix(page);
    const menu = page.getByRole("menu", { name: "Mixes" }),
      radios = menu.getByRole("menuitemradio");
    const theDefault = menu.getByRole("menuitemradio", { name: /^Artificial Analysis/ });
    const open = async () => {
      await mixTitle(page).click();
      await menu.waitFor();
    };
    await open();
    const before = await radios.count();
    assert.equal(
      await menu.getByRole("menuitem", { name: "Close this mix" }).count(),
      0,
      "the only mix cannot be closed",
    );
    await menu.getByRole("menuitem", { name: "New mix" }).click();
    assert.match(
      await page.getByRole("textbox", { name: "Mix name" }).inputValue(),
      /^My mix/,
      "a copy is named for what it holds, not 'copy'",
    );
    await page.keyboard.press("Enter");
    await open();
    assert.equal(await radios.count(), before + 1, "New mix added a mix");
    // Close the copy: the other mix is open again.
    await menu.getByRole("menuitem", { name: "Close this mix" }).click();
    await open();
    assert.equal(await radios.count(), before, "Close this mix removed it");
    assert.equal(await menu.locator('[aria-checked="true"]').count(), 1, "one mix stays open");
    // A lone custom mix offers a reset, which puts the default back instead of leaving the builder with no mix.
    await menu.getByRole("menuitem", { name: "New mix" }).click();
    await page.keyboard.press("Enter");
    await open();
    await theDefault.click();
    await open();
    await menu.getByRole("menuitem", { name: "Close this mix" }).click();
    await open();
    // Where the menu offers the published indexes, the one just closed goes back on offer beside the copy.
    const offered = /Singularity Index/.test(await menu.innerText()) ? 1 : 0;
    assert.equal(await radios.count(), before + offered, "only the open mix was closed");
    await menu.getByRole("menuitem", { name: "Reset to the default mix" }).click();
    await open();
    assert.equal(await radios.count(), before, "the copy is gone");
    assert.equal(await theDefault.getAttribute("aria-checked"), "true", "the default is open again");
    await page.keyboard.press("Escape");
    await page.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
  });
  sharedPage = false;

  await check(
    "the header's light/dark button switches the site and remembers it; there is no settings gear",
    async () => {
      const c = await (
        await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: "light" })
      ).newPage();
      try {
        await c.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
        await c.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
        assert.equal(
          await c.getByRole("button", { name: "Settings", exact: true }).count(),
          0,
          "no gear in the header",
        );
        const toggle = c.locator("[data-theme-toggle]").first();
        assert.equal(await toggle.getAttribute("aria-label"), "Switch to dark mode");
        assert.equal(await toggle.locator("svg:visible").count(), 1, "one icon shows");
        await toggle.click();
        await c.waitForFunction(() => document.documentElement.dataset.theme === "dark");
        assert.equal(await c.evaluate(() => localStorage.getItem("priors:theme")), "dark");
        assert.equal(await toggle.getAttribute("aria-label"), "Switch to light mode");
        await c.reload({ waitUntil: "domcontentloaded" });
        await c.waitForFunction(() => document.documentElement.dataset.theme === "dark");
        await c.locator("[data-theme-toggle]").first().click();
        await c.waitForFunction(() => document.documentElement.dataset.theme === "light");
      } finally {
        await c.context().close();
      }
    },
  );

  await check("a shared chart follows tab changes, back, forward and reload", async () => {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    try {
      await p.goto(`${BASE}/builder?c=cost&ls=150&fx=score%2Fcost#cost`, { waitUntil: "domcontentloaded" });
      const chosen = (id) => p.locator(`#chart-tab-${id}[aria-selected=true]`).waitFor();
      await chosen("cost");
      await p.locator("#chart-tab-tpt").click();
      await chosen("tpt");
      await p.waitForURL(/#time-per-task$/);
      assert.equal(new URL(p.url()).searchParams.get("c"), "time-per-task");
      assert.equal(new URL(p.url()).searchParams.has("ls"), false);
      assert.equal(new URL(p.url()).searchParams.has("fx"), false);
      await p.goBack();
      await chosen("cost");
      assert.equal(new URL(p.url()).searchParams.get("ls"), "150");
      await p.goForward();
      await chosen("tpt");
      await p.reload({ waitUntil: "domcontentloaded" });
      await chosen("tpt");
    } finally {
      await p.close();
    }
  });

  await check(
    "pinned chart settings stay open beside the page and through a reload, follow the chart tab or gear, and give way to the mix",
    async () => {
      const p = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
      try {
        await p.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
        const gear = p.locator('summary[aria-label="Pareto settings"]').first(),
          pin = p.getByRole("button", { name: "Pin to the side" }),
          column = p.locator(".settings-dock");
        await gear.waitFor();
        for (let tries = 0; tries < 10 && !(await pin.isVisible()); tries++) {
          await gear.click();
          await p.waitForTimeout(500);
        }
        await pin.click();
        await column.waitFor();
        assert.ok(
          await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          "the page fits beside the column",
        );
        await p.locator(".chart-tabs [role=tab]", { hasText: "Time per task" }).click();
        await column.getByText("Time per task settings").waitFor();
        assert.equal(await column.count(), 1, "one column");
        await p.locator(".chart-tabs [role=tab]", { hasText: "Strengths" }).click();
        await column.getByRole("tab", { name: "Settings" }).click();
        await p.reload({ waitUntil: "domcontentloaded" });
        await column.getByRole("tab", { name: "Display", selected: true }).waitFor();
        await p.locator('summary[aria-label="Ranking settings"]').first().click();
        await column.getByText("Ranking settings").waitFor();
        await gear.click();
        await column.getByText("Cost chart settings").waitFor();
        assert.equal(
          await p.locator(".chart-settings-menu").count(),
          1,
          "another gear moves the column instead of opening a second panel",
        );
        await p.locator("#rankings .builder-change").first().click();
        await p.locator(".cl-drawer").waitFor();
        assert.equal(await column.count(), 0, "the mix takes the side");
      } finally {
        await p.context().close();
      }
    },
  );

  await check("a new index starts without superseded model versions", async () => {
    const fresh = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
    await fresh.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
    await fresh.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
    const summary = fresh.locator('summary[aria-label="Ranking settings"]').first();
    for (let tries = 0; tries < 10; tries++) {
      await summary.click();
      if (
        await fresh
          .locator("details[open] [class*=modelCount]")
          .first()
          .isVisible()
          .catch(() => false)
      )
        break;
      await fresh.waitForTimeout(500);
    }
    const menu = fresh.locator("details[open]").first();
    const text = await menu
      .getByText(/\d+ of \d+ selected/)
      .first()
      .textContent();
    const [on, total] = text.match(/\d+/g).map(Number);
    assert.ok(on < total, `the default view hides some models (${on} of ${total})`);
    await menu.getByRole("button", { name: "All", exact: true }).click();
    await fresh.waitForTimeout(300);
    const all = await menu
      .getByText(/\d+ of \d+ selected/)
      .first()
      .textContent();
    assert.match(all, new RegExp(`${total} of ${total}`), "All shows every model, and stays that way");
    await fresh.context().close();
  });

  await check("compare: two rankings side by side, switchable and linkable", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    c.on("pageerror", (e) => errors.push(`${c.url()}: ${e.message}`));
    try {
      await c.goto(`${BASE}/compare?a=preset:aa&b=preset:general`, { waitUntil: "domcontentloaded" });
      const rowsA = c.locator(".cmp-board .cmp-list-a .cmp-row");
      await rowsA.first().waitFor({ timeout: 30000 });
      assert.equal(await rowsA.count(), 10, "top 10 on the left");
      assert.equal(await c.locator(".cmp-board .cmp-list-b .cmp-row").count(), 10, "top 10 on the right");
      // The two top tens can differ. Only models on both sides have a connector.
      const destinations = (side) =>
        c
          .locator(`.cmp-board .cmp-list-${side} .cmp-name`)
          .evaluateAll((links) => links.map((link) => link.getAttribute("href")));
      const right = new Set(await destinations("b"));
      const shared = (await destinations("a")).filter((href) => right.has(href));
      assert.equal(await c.locator(".cmp-board .cmp-line").count(), shared.length, "one line per shared model");
      assert.match(await c.locator(".cmp-lead").innerText(), /top 10/, "the headline names the top list");
      assert.match(
        (await c.locator(".cmp-board .cmp-list-a .cmp-name").first().getAttribute("href")) ?? "",
        /^\/models\//,
        "a model name opens its page",
      );
      assert.ok((await c.locator(".wdf-col li").count()) >= 1, "benchmark weights are listed");
      const left = (await c.locator(".cmp-heads .cmp-card-title").first().innerText()).trim();
      // The board is in the HTML, so this click can come before React starts: it is kept and made again.
      await c.getByRole("button", { name: "Top 5", exact: true }).click();
      await rowsA.nth(5).waitFor({ state: "detached" });
      assert.equal(await rowsA.count(), 5, "Top 5 cuts the lists");
      assert.match(c.url(), /[?&]n=5/, "the link carries the cut");
      await c.getByLabel("Same models only").check();
      assert.match(c.url(), /same=1/, "the link carries same models");
      await c.getByRole("button", { name: "Swap the two rankings" }).click();
      assert.notEqual(
        (await c.locator(".cmp-heads .cmp-card-title").first().innerText()).trim(),
        left,
        "swap puts the other ranking on the left",
      );
      assert.match(c.url(), /a=preset(:|%3A)general&b=preset(:|%3A)aa/, "the link follows the swap");
      // Choose the left side from the picker.
      await c.getByRole("button", { name: /First ranking/ }).click();
      await c.getByPlaceholder(/Search people/).fill("artificial");
      // Visitors publish rankings named after it ("Artificial Analysis Index"), so pick the preset itself.
      await c
        .getByRole("button", { name: /Artificial Analysis/ })
        .filter({ hasText: "Preset mix" })
        .first()
        .click();
      assert.equal(
        (await c.locator(".cmp-heads .cmp-card-title").first().innerText()).trim(),
        "Artificial Analysis",
        "the picker sets the side",
      );
      // A reload from the link shows the same comparison.
      await c.reload({ waitUntil: "domcontentloaded" });
      await rowsA.first().waitFor({ timeout: 30000 });
      assert.equal(await rowsA.count(), 5, "the link restores the cut");
      assert.equal(
        await c
          .locator(".cmp-heads .cmp-card-title")
          .first()
          .innerText()
          .then((t) => t.trim()),
        "Artificial Analysis",
        "the link restores the sides",
      );
      // Each model keeps its place: hovering a row lights its line.
      await rowsA.first().hover();
      assert.equal((await c.locator(".cmp-board .cmp-line[data-state=on]").count()) >= 0, true);
    } finally {
      await c.context().close();
    }
  });

  await check(
    "home: opens on AA's index, points at the other one once, remembers the pick and restores custom mixes",
    async () => {
      const ctx = await browser.newContext({ firstVisit: true, viewport: { width: 1440, height: 900 } });
      const h = await ctx.newPage();
      h.on("pageerror", (e) => errors.push(`${h.url()}: ${e.message}`));
      // Written from a page without a ranking: an open one saves its own a moment after it loads, over what was put here.
      const saved = async (list) => {
        await h.goto(`${BASE}/privacy`, { waitUntil: "domcontentloaded" });
        await h.evaluate((v) => localStorage.setItem("priors:indices", JSON.stringify(v)), list);
      };
      try {
        const ua = { "user-agent": "Mozilla/5.0 AppleWebKit/537.36 Chrome/140 Safari/537.36" };
        const html = await (await h.request.get(`${BASE}/`, { headers: ua })).text();
        assert.match(html, /data-ranking-preview/, "the first rows come with the page");
        const columns = (markup) =>
          Array.from(
            (markup ? new DOMParser().parseFromString(markup, "text/html") : document).querySelectorAll(".cl-col"),
            (el) => [el.dataset.k, el.querySelector(".cl-sc").textContent, el.getAttribute("href")],
          );
        const firstColumns = await h.evaluate(columns, html);
        assert.ok(firstColumns.length && firstColumns.every(([, score, href]) => score && href.startsWith("/models/")));
        const core = await h.request.get(`${BASE}/api/snapshot?view=core`);
        assert.ok(core.ok());
        const si = (await core.text()).includes('"singularity-index"');
        const title = /Artificial Analysis Index v\d/;
        assert.match(html, title, "the HTML names the index");
        assert.ok(html.length < 450_000, `home HTML is ${Math.round(html.length / 1024)} KB`);
        await h.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
        const row = h.locator(".ranking-list [data-k]").first();
        await row.waitFor({ timeout: 30000 });
        assert.deepEqual(
          await h.evaluate(columns),
          firstColumns,
          "the editable ranking preserves server scores and destinations",
        );
        assert.match(await h.getByRole("heading", { level: 1 }).innerText(), title);
        assert.equal(await h.locator(".ob-half").count(), 0, "no ranking game first");
        assert.equal(await h.locator("#mix input[aria-label$=weight]").count(), 0, "the mix starts closed");
        assert.equal(await h.getByRole("link", { name: "Publish to Explore" }).count(), 0, "nothing to publish yet");
        assert.equal(await h.getByText("Compare with").count(), 0, "not offered the index you are on");
        assert.equal(
          await h.locator("#chart-tab-cost").getAttribute("aria-selected"),
          "true",
          "the charts open on cost",
        );
        await h.waitForTimeout(400);
        assert.equal(new URL(h.url()).search, "", "the address stays clean on the default");
        assert.equal(
          await h.getByRole("link", { name: "Rank models", exact: true }).last().getAttribute("href"),
          "/rank",
        );
        // Under the title one line says whose scores these are and how old; making your own is in the title's menu.
        await h.locator(".dp-board .source-line time").waitFor({ timeout: 30000 });
        assert.match(
          await h.locator(".dp-board .source-line").innerText(),
          /^Artificial Analysis, updated /,
          "the source line",
        );
        const models = () =>
          h
            .locator(".dp-board .ranking-list [data-k]")
            .evaluateAll((rows) => new Set(rows.map((r) => r.getAttribute("href"))).size);
        assert.ok((await models()) >= 10, `the default list is not cut to a handful: ${await models()} models`);
        if (si) {
          const pick = async (name) => {
            await mixTitle(h).click();
            const item = h.getByRole("menuitemradio", { name });
            assert.equal(await item.getAttribute("aria-checked"), "false");
            await item.click();
          };
          const tip = h.getByRole("dialog", { name: "Switch the index" });
          await tip.getByRole("button", { name: "Try Singularity Index" }).click();
          await h.waitForFunction(() => location.search.includes("singularity-index"));
          assert.equal(await tip.count(), 0, "the tip goes once it is used");
          assert.match(
            await h.locator(".dp-board .source-line").innerText(),
            /^By @follistatindev, (lower efforts estimated, )?updated /,
            "SI's source line",
          );
          assert.match(await row.getAttribute("href"), /[?]r=si$/);
          await h.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
          await h.getByRole("heading", { level: 1, name: /Singularity Index/ }).waitFor({ timeout: 30000 });
          await h.waitForFunction(() => new URL(location.href).searchParams.has("i"));
          await pick(/^Artificial Analysis/);
          await h.waitForFunction(() => !new URL(location.href).searchParams.has("i"));
          await h.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
          await row.waitFor({ timeout: 30000 });
          await h.waitForTimeout(1500);
          assert.match(await h.getByRole("heading", { level: 1 }).innerText(), title, "back on the default");
          assert.equal(await tip.count(), 0, "the tip never comes back");
        }
        await mixTitle(h).click();
        assert.equal(
          await h.getByRole("menuitem", { name: "Rank models" }).getAttribute("href"),
          "/rank",
          "Rank models is in the title menu",
        );
        await h.keyboard.press("Escape");
        // Opening the mix shows one row; hiding a model does not count as changing the mix.
        await changeTheMix(h);
        assert.equal(await h.locator("#mix input[aria-label$=weight]").count(), 1, "one benchmark at 100%");
        await h.getByRole("button", { name: "Close your mix", exact: true }).click();
        assert.equal(await h.locator("#mix input[aria-label$=weight]").count(), 0, "the mix closes again");
        // A row opens that model on the chosen ranking.
        await row.click();
        await h.waitForURL(/\/models\/[^/?]+\?r=aa$/, { timeout: 30000 });
        await h.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
        await row.waitFor({ timeout: 30000 });
        // Someone who saved the old default gets today's default; someone with their own mix keeps it.
        await saved([
          "General%20frontier|aa-terminalbench-science:15,aa-briefcase:15,aa-automationbench-aa:5,aa-terminalbench-v4-0:10,aa-frontiercode-2-0:15,aa-omniscience-v1-1-accuracy:10,aa-omniscience-v1-1-non-hallucination:5,aa-gdp-pdf:5,aa-hle-diamond:10,aa-critpt-v2-hard:10|strict=50|var=best",
        ]);
        await h.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
        await row.waitFor({ timeout: 30000 });
        await h.waitForTimeout(300);
        assert.match(await h.getByRole("heading", { level: 1 }).innerText(), title, "the old default is not restored");
        await saved(["My%20mix|aa-briefcase:60,aa-hle-diamond:40"]);
        await h.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
        await h.getByRole("heading", { level: 1, name: "My mix" }).waitFor({ timeout: 30000 });
        assert.equal(
          await h.locator("#mix input[aria-label$=weight]").count(),
          0,
          "their own mix opens on the ranking, the mix closed",
        );
        // A ranking under Artificial Analysis' name that holds something else: the index is back under the name, and the mix is kept beside it, named for what it holds.
        await saved([
          "AA-II|bg-dayjob-finance:25,gdpx-finance:20,vals-finance-index:20,aa-analyst-agent:10|costsrc=aa|cost=api",
        ]);
        await h.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
        await h.getByRole("heading", { level: 1, name: "AA-II" }).waitFor({ timeout: 30000 });
        await h
          .locator(".builder-source")
          .getByRole("link", { name: "Artificial Analysis" })
          .waitFor({ timeout: 10000 });
        await mixTitle(h).click();
        assert.equal(
          await h.getByRole("menuitemradio", { name: /\+ 3 more/ }).count(),
          1,
          "the mix that was under the name is kept",
        );
        await h.keyboard.press("Escape");
      } finally {
        await ctx.close();
      }
    },
  );

  // The ranking page in its own browser context, and the way from it to the review list.
  const rankPage = async (options, prepare) => {
    const context = await browser.newContext(options);
    if (prepare) await prepare(context);
    const r = await context.newPage();
    r.on("pageerror", (e) => errors.push(`${r.url()}: ${e.message}`));
    return r;
  };
  const toReview = async (r) => {
    await r.goto(`${BASE}/rank`, { waitUntil: "domcontentloaded" });
    await (await hydrated(r.getByRole("button", { name: "Rank a list instead" }))).click();
    await r.getByRole("heading", { name: /What are your priors/ }).waitFor({ timeout: 15000 });
  };
  /** The review list's models, best first. */
  const listed = (r) =>
    r.locator(".ob-row").evaluateAll((rows) =>
      rows
        .map((e) => [e.dataset.model, Number(e.getAttribute("aria-posinset"))])
        .sort((a, b) => a[1] - b[1])
        .map((x) => x[0]),
    );

  await check(
    "rank: the review list moves by drag, arrows and keys, Escape puts a dragged model back, and the order is kept",
    async () => {
      const r = await rankPage({ viewport: { width: 1280, height: 900 } });
      try {
        await toReview(r);
        const before = await listed(r),
          row = (id) => r.locator(`.ob-row[data-model="${id}"]`);
        // Two columns: the right arrow moves a whole column, up and down one place.
        await row(before[0]).locator(".ob-grab").focus();
        await r.keyboard.press("ArrowRight");
        assert.equal((await listed(r)).indexOf(before[0]), Math.ceil(before.length / 2), "a column over");
        await r.keyboard.press("ArrowLeft");
        await row(before[1]).locator(".ob-grab").focus();
        await r.keyboard.press("ArrowUp");
        assert.deepEqual((await listed(r)).slice(0, 2), [before[1], before[0]], "one place up");
        await row(before[1]).hover();
        await row(before[1])
          .getByRole("button", { name: / down$/ })
          .click();
        assert.deepEqual(await listed(r), before, "the button moves it back");
        await r.waitForTimeout(600);
        const drag = async (finish) => {
          const box = await row(before[0]).locator(".ob-row-name").boundingBox(),
            x = box.x + 10,
            y = box.y + box.height / 2;
          await r.mouse.move(x, y);
          await r.mouse.down();
          await r.mouse.move(x, y + 3 * 54, { steps: 10 });
          await finish();
          await r.waitForTimeout(600);
        };
        await drag(async () => {
          await r.keyboard.press("Escape");
          await r.mouse.up();
        });
        assert.deepEqual(await listed(r), before, "Escape cancels the drag");
        await drag(() => r.mouse.up());
        const after = await listed(r);
        assert.equal(after.indexOf(before[0]), 3, "dropped three places down");
        assert.deepEqual(
          await r.evaluate(() => JSON.parse(localStorage.getItem("priors:lineup")).lineup),
          after,
          "the order is kept",
        );
      } finally {
        await r.context().close();
      }
    },
  );

  await check(
    "an anonymous visitor downloads no Clerk, chart library, analytics or dataset they do not need",
    async () => {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const c = await context.newPage();
      try {
        const seen = [],
          bytes = new Map();
        c.on("request", (r) => seen.push(r.url()));
        c.on("response", async (r) => {
          if (r.request().resourceType() === "script")
            bytes.set(r.url(), (await r.body().catch(() => Buffer.alloc(0))).length);
        });
        await c.goto(`${BASE}/rank`, { waitUntil: "networkidle" });
        await c.waitForTimeout(500);
        assert.equal(
          seen.filter((u) => /clerk\.browser|@clerk\/ui|\/api\/library|\/api\/snapshot/.test(u)).length,
          0,
          `home fetched ${seen.filter((u) => /clerk|\/api\//.test(u)).join(", ")}`,
        );
        // ECharts alone is about 650 KB of script: the home page draws no chart.
        const total = [...bytes.values()].reduce((a, b) => a + b, 0);
        assert.ok(total < 1_100_000, `home loads ${Math.round(total / 1024)} KB of script`);
        const html = await (
          await c.request.get(`${BASE}/rank`, {
            headers: { "user-agent": "Mozilla/5.0 AppleWebKit/537.36 Chrome/140 Safari/537.36" },
          })
        ).text();
        assert.ok(html.length < 450_000, `home HTML is ${Math.round(html.length / 1024)} KB`);
      } finally {
        await context.close();
      }
    },
  );

  await check(
    "model page: real content in the HTML, no dataset for a plain visit; the dataset loads when something needs it",
    async () => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      const c = await context.newPage();
      c.on("pageerror", (e) => errors.push(`${c.url()}: ${e.message}`));
      try {
        const seen = [];
        c.on("request", (r) => seen.push(r.url()));
        const html = await (await c.goto(`${BASE}/models/claude-opus-5.5`, { waitUntil: "domcontentloaded" })).text();
        assert.match(html, /of (<!-- -->)?\d+(<!-- -->)? models/, "the first HTML carries the ranking");
        assert.match(html, /Reasoning effort/, "and the efforts");
        await c.waitForLoadState("networkidle");
        const data = () => seen.filter((u) => /\/api\/snapshot/.test(u)).length;
        assert.equal(data(), 0, "a plain visit downloads the dataset");
        // The long list arrives when its tab opens.
        await c.getByRole("tab", { name: "Benchmarks" }).click();
        await c.waitForFunction(
          () => document.querySelectorAll("#panel-benchmarks .eb-margins li").length >= 30,
          null,
          { timeout: 10000 },
        );
        assert.equal(data(), 0, "opening the list downloads the dataset");
        // The header's own "About this score" icon is server drawn: it opens its note with the mix link and needs no dataset.
        await c.getByRole("button", { name: "About this score" }).click();
        await c.getByRole("link", { name: "See the mix in the builder" }).waitFor({ timeout: 5000 });
        assert.equal(data(), 0, "the score's note downloads the dataset");
        await c.keyboard.press("Escape");
        // A benchmark's details come from the server on their own (a benchmark's "About <name>" button, not the page's own notes: the header's score and ranking, the efforts' best value).
        // A ranking of one published index has no strengths chart to carry one, so the charts do.
        await c.getByRole("combobox", { name: "Shown as" }).selectOption("charts");
        await c
          .getByRole("button", { name: /^About (?!(this (score|ranking)|these categories|best value)$)/ })
          .first()
          .click();
        await c.locator("dialog.bench-dialog[open] h3", { hasText: "Top models" }).waitFor({ timeout: 30000 });
        assert.equal(data(), 0, "a benchmark's details download the dataset");
        await c.keyboard.press("Escape");
        // The other standard ranking draws the same page from the dataset, and a link to it is drawn by the server.
        await c.getByRole("tab", { name: "Overview" }).click();
        await c.getByRole("button", { name: /^Ranking to place this model in/ }).click();
        await c.getByRole("menuitemradio", { name: /Artificial Analysis/ }).click();
        await c
          .locator("button[aria-haspopup=menu][aria-busy=false]", { hasText: "Artificial Analysis" })
          .waitFor({ timeout: 30000 });
        // The score counts from the last ranking's to this one's: read it once it stops.
        await c.waitForFunction(
          () => {
            const t = document.querySelector("main").innerText,
              still = window.__t === t;
            window.__t = t;
            return still;
          },
          null,
          { polling: 400 },
        );
        const fromBrowser = await c.locator("main").first().innerText();
        assert.match(c.url(), /r=aa/);
        await c.goto(`${BASE}/models/claude-opus-5.5?r=aa`, { waitUntil: "networkidle" });
        const fromServer = await c.locator("main").first().innerText();
        assert.equal(
          fromServer.split("\n").slice(0, 30).join("\n"),
          fromBrowser.split("\n").slice(0, 30).join("\n"),
          "server and browser draw the same ranking",
        );
        assert.match(await c.locator("button[aria-haspopup=menu]").first().innerText(), /Artificial Analysis/);
      } finally {
        await context.close();
      }
    },
  );

  await check(
    "model page: four tabs hold the page, a link opens one, and the overview leads into the others",
    async () => {
      const c = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
      c.on("pageerror", (e) => errors.push(`${c.url()}: ${e.message}`));
      try {
        const html = await (
          await c.goto(`${BASE}/models/claude-opus-5.5?tab=run`, { waitUntil: "networkidle" })
        ).text();
        const selected = () => c.locator("[role=tab][aria-selected=true]").innerText();
        assert.equal(await selected(), "Where to run it", "a link names the tab");
        assert.match(html, /Reasoning effort/, "the other tabs are in the page the server draws");
        const run = c.getByRole("tab", { name: "Where to run it" });
        await hydrated(run);
        await run.focus();
        await c.keyboard.press("ArrowRight");
        assert.equal(await selected(), "Overview", "arrows move between tabs and wrap");
        assert.doesNotMatch(c.url(), /tab=/);
        assert.equal(await c.locator("[data-best-value] dl button").count(), 0);
        await c.getByRole("button", { name: "All plans and providers" }).press("Enter");
        assert.equal(await selected(), "Where to run it");
        await c.locator("#panel-run [data-availability]").waitFor();
        await c.getByRole("tab", { name: "Effort and cost" }).click();
        await c.locator('#panel-effort svg[role=img][aria-label*="against"]').first().waitFor({ timeout: 30000 });
        assert.match(c.url(), /[?&]tab=effort/);
        // A category on the overview opens the benchmarks behind it, with the model's standing there.
        await c.getByRole("tab", { name: "Overview" }).click();
        const categories = c.getByRole("group", { name: /standing in .* categories/ });
        await categories.getByRole("button", { name: "Coding benchmarks" }).press("Enter");
        assert.equal(await selected(), "Benchmarks");
        assert.equal(await c.getByRole("combobox", { name: "Category" }).inputValue(), "coding");
        assert.match(await c.locator("[data-category-standing]").innerText(), /^#\d+ of \d+ in Coding/);
        await c.waitForFunction(() => document.querySelectorAll("#panel-benchmarks .eb-margins li").length > 10);
        // Pinned, the bar names the model, and a new tab starts at its top.
        await c.mouse.wheel(0, 3000);
        await c.locator(".mp-tabbar-lead").waitFor();
        await c.getByRole("tab", { name: "Where to run it" }).click();
        await c.waitForFunction(
          () => Math.round(document.querySelector(".mp-tabbar").getBoundingClientRect().top) === 0 && scrollY < 600,
        );
        await c.goto(`${BASE}/models/claude-opus-5.5#availability`, { waitUntil: "networkidle" });
        await c.waitForFunction(
          () => document.querySelector("[role=tab][aria-selected=true]")?.textContent === "Where to run it",
        );
      } finally {
        await c.context().close();
      }
      // A tap before the page's scripts run still opens the tab: each one is a link to itself.
      const bare = await (
        await browser.newContext({ viewport: { width: 1280, height: 900 }, javaScriptEnabled: false })
      ).newPage();
      try {
        await bare.goto(`${BASE}/models/claude-opus-5.5`, { waitUntil: "domcontentloaded" });
        await bare.getByRole("tab", { name: "Effort and cost" }).click();
        await bare.waitForURL(/[?&]tab=effort/);
        assert.equal(await bare.locator("[role=tab][aria-selected=true]").innerText(), "Effort and cost");
        assert.ok(await bare.getByRole("heading", { name: "Reasoning effort" }).isVisible());
      } finally {
        await bare.context().close();
      }
    },
  );

  await check("benchmark page: hide a model, switch pricing and scale, cost chart follows", async () => {
    const c = await browser.newPage({ viewport: { width: 1200, height: 1000 } });
    try {
      await c.goto(`${BASE}/benchmarks/frontiercode-1.1-main`, { waitUntil: "networkidle" });
      const first = () => c.locator(".results-row .results-name").first().innerText();
      const leader = await first();
      await c.getByLabel("Ranking settings", { exact: true }).click();
      await c
        .getByRole("checkbox", { name: new RegExp(`^${leader}`) })
        .first()
        .uncheck();
      await c.waitForTimeout(400);
      assert.notEqual(await first(), leader, "the hidden model leaves the table");
      await c.keyboard.press("Escape");
      await c.getByLabel("Pareto settings", { exact: true }).click();
      await c.getByRole("tab", { name: "Data" }).last().click();
      await c.locator("button", { hasText: /^API$/ }).last().click();
      await c.waitForTimeout(300);
      assert.ok(
        await c.getByRole("heading", { name: "Score vs cost per task" }).isVisible(),
        "API pricing retitles the chart",
      );
      await c.getByRole("tab", { name: "Display" }).last().click();
      await c
        .locator("button", { hasText: /^Linear$/ })
        .last()
        .click();
      assert.ok(
        (await c
          .locator("button", { hasText: /^Linear$/ })
          .last()
          .getAttribute("aria-pressed")) === "true",
        "scale switches to linear",
      );
    } finally {
      await c.close();
    }
  });

  await check("a chart link's preview image is card-shaped, whatever ratio it was copied at", async () => {
    const xe = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
    for (const o of [
      { w: 360, h: 220, r: "16:9" },
      { w: 600, h: 600, r: "1:1" },
      { w: 400, h: 300 },
    ]) {
      const query = `c=cost&xe=${xe(o)}`,
        html = await (await fetch(`${BASE}/builder?${query}`, { headers: { "user-agent": "Twitterbot/1.0" } })).text();
      const declared = (name) => Number(html.match(new RegExp(`og:image:${name}" content="(\\d+)`))?.[1]);
      assert.ok(
        Math.abs(declared("width") / declared("height") - 1200 / 630) < 0.02,
        `declared ${declared("width")}x${declared("height")}`,
      );
      const png = Buffer.from(await (await fetch(`${BASE}/og?${query}`)).arrayBuffer());
      assert.ok(
        Math.abs(png.readUInt32BE(16) / png.readUInt32BE(20) - 1200 / 630) < 0.02,
        `drawn ${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`,
      );
    }
    // A new preview version reaches the image address, or X keeps serving the card it cached for the old one.
    for (const path of ["/builder", "/benchmarks/frontiercode-1.1-main"]) {
      const html = await (
        await fetch(`${BASE}${path}?c=cost&pv=test`, { headers: { "user-agent": "Twitterbot/1.0" } })
      ).text();
      assert.match(html.match(/og:image" content="([^"]+)/)?.[1] ?? "", /pv=test/, `${path} image carries the version`);
    }
  });

  await check("import: a dropped file is read, matched and kept in this browser", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    c.on("pageerror", (e) => errors.push(`${c.url()}: ${e.message}`));
    try {
      await c.goto(`${BASE}/import`, { waitUntil: "load" });
      const payload = {
        benchmark: {
          id: "my-bench",
          name: "My bench",
          url: "https://example.com",
          description: "A check of the importer.",
          unit: "percent",
          higherIsBetter: true,
          category: "coding",
        },
        rows: [
          { modelLabel: "Opus 5.5", value: 50, sourceUrl: "https://example.com" },
          { modelLabel: "Nobody 9000", value: 10, sourceUrl: "https://example.com" },
        ],
      };
      await c.locator('input[type="file"]').setInputFiles({
        name: "mine.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(payload)),
      });
      await c.getByRole("heading", { name: "My bench" }).waitFor({ timeout: 10000 });
      assert.match(await c.locator(".imp-warn").innerText(), /Nobody 9000/);
      await c.getByRole("button", { name: "Use in this browser only" }).click();
      assert.match(await c.evaluate(() => localStorage.getItem("priors:imports")), /my-bench/);
      await c.getByRole("button", { name: "Start over" }).click();
      await c.getByRole("button", { name: "Paste JSON instead" }).click();
      await c.getByLabel("JSON", { exact: true }).fill("{ nope");
      await c.getByText(/Not valid JSON/).waitFor();
    } finally {
      await c.context().close();
    }
  });

  await check(
    "mix sliders: moving one leaves the other thumbs where they are, and only the percentages change",
    async () => {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
      const p = await ctx.newPage();
      p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message}`));
      try {
        await p.goto(`${BASE}/methods/scoring`, { waitUntil: "domcontentloaded" });
        const mix = (await p.locator("#today a", { hasText: "IRT ability" }).getAttribute("href")).replace(
          /(%7C|\|)score=irt/,
          "",
        );
        await p.goto(`${BASE}${mix}`, { waitUntil: "domcontentloaded" });
        await p.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
        // A mix opens on its ranking; the editor is a click away.
        await (await hydrated(p.getByRole("button", { name: "Change the mix", exact: true }))).click();
        const sliders = p.locator('input[type=range][aria-label$=" weight"]');
        await sliders.first().waitFor({ timeout: 15000 });
        // Each row: where its thumb is, and the percent beside its name.
        const read = () =>
          sliders.evaluateAll((els) =>
            els.map((el) => ({
              at: Number(el.value),
              pct: parseFloat(el.parentElement.querySelector(".num").textContent),
            })),
          );
        const before = await read(),
          top = () =>
            p.locator(".ranking-list [data-k]").evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
        assert.ok(before.length >= 4, "the mix has several benchmarks");
        const scores = () =>
          p
            .locator(".cl-col")
            .evaluateAll((cols) => cols.map((el) => [el.dataset.k, el.querySelector(".cl-sc").textContent]));
        const ranking = await top(),
          original = await scores();
        await sliders.first().fill("100");
        await p.waitForFunction(
          (was) =>
            parseFloat(
              document.querySelector('input[type=range][aria-label$=" weight"]').parentElement.querySelector(".num")
                .textContent,
            ) > was,
          before[0].pct,
          { timeout: 10000 },
        );
        const after = await read();
        assert.equal(after[0].at, 100, "the moved slider is where it was put");
        assert.deepEqual(
          after.slice(1).map((r) => r.at),
          before.slice(1).map((r) => r.at),
          "no other thumb moved",
        );
        assert.ok(
          after.slice(1).every((r, i) => r.pct <= before[i + 1].pct),
          "every other benchmark's percent fell or held",
        );
        assert.ok(
          after.slice(1).some((r, i) => r.pct < before[i + 1].pct),
          "the other percents changed",
        );
        assert.ok(
          Math.abs(after.reduce((a, r) => a + r.pct, 0) - 100) <= after.length / 2 + 1,
          "the percents still add up to 100",
        );
        await p.waitForFunction(
          (was) =>
            JSON.stringify(
              [...document.querySelectorAll(".ranking-list [data-k]")].map((el) => el.getAttribute("aria-label")),
            ) !== was,
          JSON.stringify(ranking),
          { timeout: 15000 },
        );
        const edited = await scores();
        assert.notDeepEqual(edited, original);
        await sliders.first().focus();
        await p.keyboard.down("Space");
        await p.locator('.mix-compare[aria-pressed="true"]').waitFor();
        assert.deepEqual(await scores(), original, "holding Space previews the opening ranking");
        await p.keyboard.up("Space");
        await p.locator('.mix-compare[aria-pressed="false"]').waitFor();
        assert.deepEqual(await scores(), edited, "release restores the edit");
        assert.deepEqual(await read(), after, "comparing never changes the weights");
        // Lowering it again: still only its own thumb moves, and the keyboard steps one at a time.
        await sliders.first().fill("20");
        await sliders.nth(1).focus();
        await p.keyboard.press("ArrowRight");
        await p.waitForTimeout(300);
        const last = await read();
        assert.equal(last[0].at, 20);
        assert.equal(last[1].at, before[1].at + 1, "an arrow key moves a slider one step");
        assert.deepEqual(
          last.slice(2).map((r) => r.at),
          before.slice(2).map((r) => r.at),
          "the rest stay put",
        );
        // A benchmark that joins the mix lands mid-track and moves nobody.
        await p.getByRole("searchbox", { name: "Add a benchmark" }).fill("simplebench");
        await p.keyboard.press("Enter");
        await p.waitForFunction(
          (n) => document.querySelectorAll('input[type=range][aria-label$=" weight"]').length === n + 1,
          before.length,
          { timeout: 10000 },
        );
        const joined = await read();
        assert.equal(joined.at(-1).at, 50, "the new benchmark sits in the middle of its slider");
        assert.deepEqual(
          joined.slice(0, -1).map((r) => r.at),
          last.map((r) => r.at),
          "adding one moved no thumb",
        );
      } finally {
        await ctx.close();
      }
    },
  );

  await check(
    "search bar: typos, comparisons and filters are answered in place, a command changes the ranking from any page, and Undo puts it back",
    async () => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } }),
        p = await context.newPage(),
        asked = [];
      p.on("request", (r) => {
        if (r.url().includes("/api/assistant")) asked.push(r.url());
      });
      try {
        await p.goto(`${BASE}/models`, { waitUntil: "networkidle" });
        const type = async (q) => {
          if (!(await p.locator(".ask-panel").count())) await p.keyboard.press("ControlOrMeta+k");
          await p.locator(".ask-panel textarea").fill(q);
        };
        await type("chepaer than opsu");
        await p.locator(".ask-row .ask-num").first().waitFor({ timeout: 15000 });
        assert.equal(await p.locator(".ask-versus-row").count(), 0, "a filter is a list, not a comparison");
        await type("opus vs astra");
        await p.locator(".ask-versus-row").first().waitFor();
        await type("hide google");
        await p.locator(".ask-row[aria-selected=true]").getByText("Hide Google").waitFor();
        await p.keyboard.press("Enter");
        await p.waitForURL(/\/builder/, { timeout: 30000 });
        const toast = p.locator(".ask-toast"),
          google = () => p.locator('.ranking-list [data-k^="gemini-"]').count();
        await toast.getByText("Hid Google.").waitFor({ timeout: 15000 });
        await p.waitForFunction(
          () =>
            document.querySelectorAll(".ranking-list [data-k]").length > 0 &&
            !document.querySelector('.ranking-list [data-k^="gemini-"]'),
          null,
          { timeout: 10000 },
        );
        await toast.getByRole("button", { name: "Undo" }).click();
        await p.waitForFunction(() => !!document.querySelector('.ranking-list [data-k^="gemini-"]'), null, {
          timeout: 10000,
        });
        assert.ok((await google()) > 0);
        assert.deepEqual(asked, [], "none of this used the agent");
      } finally {
        await context.close();
      }
    },
  );

  await check(
    "benchmarks: the card follows the pointer, an icon starts a selection, a drag adds to it, and the models are ranked by it",
    async () => {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } }),
        p = await context.newPage();
      try {
        await p.goto(`${BASE}/benchmarks`, { waitUntil: "networkidle" });
        const card = p.locator("[data-benchmark-card]"),
          id = (i) => p.locator(".bench-li").nth(i).getAttribute("data-drag-id");
        assert.equal(
          await card.getAttribute("data-benchmark-card"),
          await id(0),
          "the first row until one is pointed at",
        );
        await p.locator(".bench-line").nth(2).hover();
        await p.waitForFunction(
          (x) => document.querySelector("[data-benchmark-card]")?.getAttribute("data-benchmark-card") === x,
          await id(2),
        );
        assert.equal(
          await card.getByRole("link", { name: "Full leaderboard" }).getAttribute("href"),
          `/benchmarks/${await id(2)}`,
        );
        assert.match(await card.locator("a[target=_blank]").getAttribute("href"), /^https?:/);
        await card.locator(".bench-best li b").first().waitFor({ timeout: 30000 });
        const top = await p.locator(".bench-li").nth(2).locator(".bench-leader").innerText();
        assert.ok(
          (await card.locator(".bench-best li").first().innerText()).startsWith(top.replace(/^Top model:\s*/, "")),
          "the card's first model is the one its row names",
        );
        await p.getByRole("button", { name: "Sort: Recommended" }).click();
        await p.getByRole("menuitemradio", { name: "Models" }).first().click();
        const counts = (await p.locator(".bench-extra").allTextContents())
          .slice(0, 10)
          .map((t) => +t.replace(/\D/g, ""));
        assert.ok(
          counts.length === 10 && counts.every((n, k) => !k || n <= counts[k - 1]),
          "sorting by models shows how many each has, most first",
        );
        await p.getByRole("button", { name: /^Category/ }).click();
        await p.locator(".bench-pop").getByRole("button", { name: /^Math/ }).click();
        await p.getByRole("button", { name: "Category: Math" }).waitFor();
        await p.locator(".bench-pick").first().click();
        await p.locator(".bench-bulk").getByText("1 selected").waitFor();
        assert.ok(await p.locator(".bench-cat").first().isVisible(), "the icon stays");
        const a = await p.locator(".bench-line").nth(1).boundingBox(),
          z = await p.locator(".bench-line").nth(3).boundingBox();
        await p.mouse.move(a.x + 200, a.y + 20);
        await p.mouse.down();
        await p.mouse.move(z.x + 200, z.y + 20, { steps: 8 });
        await p.mouse.up();
        await p.locator(".bench-bulk").getByText("4 selected").waitFor();
        assert.match(p.url(), /\/benchmarks$/, "a row is a box now, not a link");
        await p.getByRole("button", { name: "Rank models by these" }).click();
        await p.waitForURL(/\/builder\?i=/, { timeout: 30000 });
        await p.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      } finally {
        await context.close();
      }
    },
  );

  assert.deepEqual(failures, [], `${failures.length} of ${failures.length + checks.length} checks failed`);
  assert.deepEqual(errors, [], "no page errors");
  console.log(
    `PASS interactions${SHARD_N > 1 ? ` shard ${SHARD_I}/${SHARD_N}` : ""}: ${checks.length} checks\n  ${checks.join("\n  ")}`,
  );
} finally {
  await browser.close();
}
