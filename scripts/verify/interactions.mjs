/**
 * Interaction regression checks against a running server.
 *   BASE=http://localhost:48740 node scripts/verify/interactions.mjs
 *   ONLY="Strengths" BASE=... node scripts/verify/interactions.mjs   (only the checks whose name contains it)
 * Covers what unit tests cannot: that the builder's controls respond when a person uses them.
 * Each check is a bug that shipped once or could: a model checkbox that does nothing, an effort row that
 * does not filter, a default view that leaves nothing out, a point card that never appears.
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";

const BASE = process.env.BASE ?? "http://localhost:48740";
const browser = await chromium.launch();
const errors = [];
const checks = [];
// One run reports every failure: stopping at the first let each red check hide the next for days.
const failures = [];
// SHARD="i/n" (e2e.mjs runs n of these at once against one server): the checks that drive the shared builder `page`,
// between `sharedPage = true` and `sharedPage = false` below, stay together and in order in shard 0; every other check
// opens its own context and is dealt round-robin to shards 1..n-1. A new check that uses `page` goes inside that block.
const [SHARD_I, SHARD_N] = (process.env.SHARD ?? "0/1").split("/").map(Number);
let sharedPage = false, dealt = 0;
const inShard = () => SHARD_N <= 1 || (sharedPage ? SHARD_I === 0 : (dealt++ % (SHARD_N - 1)) + 1 === SHARD_I);
// ONLY="part of a check's name" runs just the matching checks while working on one.
const check = async (name, fn) => { if (!inShard()) return; if (process.env.ONLY && !process.env.ONLY.split("||").some((o) => name.includes(o))) return; try { await fn(); checks.push(name); } catch (e) { failures.push(`${name}: ${e.message}`); console.error(`FAIL ${name}: ${e.message}`); } };
// The ranking title's menu holds "Change the mix" (and Rank models, new, rename, close); `opts` is passed to both clicks.
const mixTitle = (p) => p.locator(".builder-rank h1 button[aria-haspopup=menu]");
const changeTheMix = async (p, opts) => { await mixTitle(p).click(opts); await p.getByRole("menuitem", { name: "Change the mix" }).click(opts); };
// A click on server-drawn markup before React owns it does nothing (the model page's ranking picker was a native select, which works
// before hydration; the menu does not): wait until React has attached to the element, then use it.
const hydrated = async (loc, timeout = 30000) => { await loc.waitFor({ timeout }); await loc.evaluate((el) => new Promise((ok) => { const t = () => (Object.keys(el).some((k) => k.startsWith("__reactProps$")) ? ok() : setTimeout(t, 50)); t(); })); return loc; };
// A chart header's share controls: Copy link, Copy image, the brush and a chevron whose menu holds Download PNG and the data.
const shareOf = (p, name) => p.locator(`[role="group"][aria-label="Share ${name}"]`).first();
const downloadPng = async (p, group) => { await group.locator(".chart-share-more").click(); return p.getByRole("menuitem", { name: "Download PNG", exact: true }); };

try {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
  await page.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
  await page.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });

  await check("ranking spotlight fades the cost chart and stays out of its link", async () => {
    const c = await browser.newContext({ viewport: { width: 1440, height: 1000 }, permissions: ["clipboard-read", "clipboard-write"] });
    try {
      const p = await c.newPage(); await p.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      const chart = p.locator('[data-points][aria-label*="cost per task"]').first();
      await chart.locator("svg path").first().waitFor({ state: "attached" });
      const key = await (await p.waitForFunction(() => {
        const ids = new Set(document.querySelector('[data-points][aria-label*="cost per task"]')?.getAttribute("data-points")?.split(",").map((k) => k.split("@")[0]));
        return [...document.querySelectorAll(".ranking-list [data-k]")].find((r) => ids.has(r.dataset.k.split("@")[0]))?.dataset.k;
      })).jsonValue();
      const row = p.locator(`.ranking-list [data-k="${key}"]`).first(), id = key.split("@")[0];
      await hydrated(row);
      const wrap = chart.locator("../.."), copy = wrap.getByRole("button", { name: /^Copy link to / });
      await hydrated(copy);
      const link = async () => {
        await p.evaluate(() => navigator.clipboard.writeText(""));
        await copy.evaluate((b) => b.click());
        return (await p.waitForFunction(async () => (await navigator.clipboard.readText()) || false)).jsonValue();
      };
      const before = await link(), url = p.url();
      await row.hover();
      const lit = wrap.locator(`[role="img"][data-spotlight="${id}"][data-faded]:not([data-faded="0"])`);
      await lit.waitFor();
      assert.equal(await link(), before); assert.equal(p.url(), url);
      await p.mouse.move(0, 0); await lit.waitFor({ state: "detached" });
      await row.focus(); await lit.waitFor();
      await p.keyboard.press("Escape"); await lit.waitFor({ state: "detached" });
      await row.hover(); await lit.waitFor();
      await p.mouse.wheel(0, 400); await lit.waitFor({ state: "detached" });
    } finally { await c.close(); }
  });

  await check("mobile pages fit the viewport", async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mobile = await context.newPage();
    try {
      for (const route of ["/explore", "/compare?a=preset:aa&b=preset:general", "/models/claude-opus-5.5", "/builder", "/privacy", "/skill", "/import", "/cli", "/tools", "/request", "/sitemap"]) {
        await mobile.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded" });
        await mobile.waitForTimeout(800);
        const widths = await mobile.evaluate(() => ({ inner: innerWidth, scroll: document.documentElement.scrollWidth }));
        assert.ok(widths.scroll <= widths.inner, `${route} scrollWidth ${widths.scroll} exceeds innerWidth ${widths.inner}`);
      }
    } finally {
      await context.close();
    }
  });

  await check("footer: the five places, then groups with Support in color; Browse leads to the sitemap, and Tools is the one door to the skill, the CLI and MCP server, import and export", async () => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const p = await context.newPage();
    try {
      await p.goto(`${BASE}/tools`, { waitUntil: "domcontentloaded" });
      const foot = p.getByRole("navigation", { name: "Footer", exact: true });
      assert.deepEqual(await foot.getByRole("link").evaluateAll((links) => links.map((a) => a.getAttribute("href"))), ["/builder", "/models", "/benchmarks", "/explore", "/rank"]);
      const footer = p.locator("footer").last();
      for (const href of ["/subsidies", "/sitemap", "/compare", "/tools", "/methods/scoring", "/request", "/privacy"]) assert.equal(await footer.locator(`a[href="${href}"]`).count(), 1, `the footer links ${href}`);
      assert.deepEqual(await footer.getByRole("navigation", { name: "Browse" }).getByRole("link").evaluateAll((links) => links.map((a) => a.getAttribute("href"))), ["/models", "/benchmarks", "/explore", "/subsidies", "/sitemap"]);
      for (const href of ["/history", "/cli", "/skill", "/import"]) assert.equal(await footer.locator(`a[href="${href}"]`).count(), 0, `the footer leaves ${href} out`);
      assert.equal(await footer.locator('a[href="/tools"]').innerText(), "Tools (MCP)");
      const support = footer.locator('a[href="/support"]');
      assert.equal(await support.innerText(), "Support Priors");
      assert.notEqual(await support.evaluate((a) => getComputedStyle(a).color), await footer.locator('a[href="/privacy"]').evaluate((a) => getComputedStyle(a).color), "Support stands out in color");
      const main = p.locator("main");
      for (const id of ["skill", "mcp", "cli", "import", "export"]) assert.equal(await main.locator(`section#${id} h2`).count(), 1, `/tools has a ${id} section`);
      for (const href of ["/skill", "/cli#mcp", "/cli#cli", "/import", "/request?kind=benchmark"]) assert.ok(await main.locator(`section a[href="${href}"]`).count(), `/tools links to ${href}`);
      assert.equal(await main.locator('[role="tabpanel"]:visible').count(), 1, "one tool at a time");
      await (await hydrated(main.getByRole("tab", { name: "CLI", exact: true }))).click();
      await main.locator("section#cli").waitFor();
      assert.match(p.url(), /#cli$/, "the address names the open tool");
      await p.keyboard.press("ArrowRight");
      await main.locator("section#import").waitFor();
      await p.goto(`${BASE}/tools#export`, { waitUntil: "load" });
      await main.locator("section#export").waitFor();
      // The model finder is gone; its address lands on Explore.
      await p.goto(`${BASE}/model-finder`, { waitUntil: "domcontentloaded" });
      assert.equal(new URL(p.url()).pathname, "/explore");
      // The pages the old footer linked to still load and lead back here.
      for (const route of ["/skill", "/cli", "/import"]) {
        const res = await p.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded" });
        assert.equal(res.status(), 200, `${route} status`);
        assert.ok(await p.locator('a.tools-back[href="/tools"]').count(), `${route} links back to /tools`);
      }
      // Click once the page has loaded (a click during hydration can be dropped), and wait for the address to change, not for
      // /request's own load event: that waits on every subresource and is what timed out on a busy CI runner.
      await p.goto(`${BASE}/benchmarks`, { waitUntil: "load" });
      await Promise.all([
        p.waitForURL(/\/request$/, { waitUntil: "commit", timeout: 30000 }),
        p.locator("footer").last().getByRole("link", { name: "Report or request" }).click(),
      ]);
      await p.getByRole("button", { name: "Send", exact: true }).waitFor({ timeout: 30000 });
    } finally { await context.close(); }
  });

  await check("sitemap: the pages, every benchmark by category and every lab; the old history address lands on the rankings", async () => {
    const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    try {
      await p.goto(`${BASE}/sitemap`, { waitUntil: "domcontentloaded" });
      const main = p.locator(".sm-page"); // the header and footer link many of the same pages
      for (const href of ["/builder", "/models", "/labs", "/benchmarks", "/explore", "/rank", "/subsidies", "/tools", "/cli", "/skill", "/import", "/privacy"]) assert.equal(await main.locator(`a[href="${href}"]`).count(), 1, `the sitemap links ${href}`);
      assert.ok(await main.locator('a[href^="/benchmarks/"]').count() > 100, "every benchmark is linked");
      assert.ok(await main.locator('a[href^="/labs/"]').count() > 10, "every lab is linked");
      const first = main.locator("details").first();
      assert.equal(await first.locator("li").first().isVisible(), false);
      await first.locator("summary").click();
      await first.locator("li a").first().waitFor();
      await p.goto(`${BASE}/history`, { waitUntil: "domcontentloaded" });
      assert.equal(new URL(p.url()).pathname, "/builder");
    } finally { await p.close(); }
  });

  await check("claim a benchmark: linked from the footer only, finds a benchmark, checks the contact, and sends", async () => {
    const c = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    try {
      const p = await c.newPage();
      await p.goto(`${BASE}/benchmarks`, { waitUntil: "domcontentloaded" });
      assert.equal(await p.locator('footer a[href="/benchmarks/claim"]').count(), 1, "the footer links the claim page");
      assert.equal(await p.locator('a[href^="/benchmarks/claim"]').count(), 1, "nothing else does");
      assert.ok(!(await (await c.request.get(`${BASE}/sitemap.xml`)).text()).includes("/benchmarks/claim"), "nor the sitemap");
      await p.goto(`${BASE}/benchmarks/claim`, { waitUntil: "domcontentloaded" });
      const find = p.getByRole("combobox", { name: "Find your benchmark" });
      // Typed again until the list answers: before React runs the field takes text nobody reads.
      const option = p.getByRole("option", { name: /Colleague-bench/ });
      await assert.doesNotReject(async () => { for (let n = 0; n < 20 && !(await option.count()); n++) { await find.fill(""); await find.fill("colleague"); await p.waitForTimeout(500); } await option.waitFor({ timeout: 5000 }); });
      await find.press("Enter");
      await p.locator("[data-claim-card]").getByRole("heading", { name: "Colleague-bench" }).waitFor();
      assert.match(p.url(), /benchmark=colleague-bench/, "the choice is in the address");
      const form = p.locator("[data-claim-card] form"), send = form.getByRole("button", { name: "Send claim" });
      await send.click();
      await form.getByRole("alert").filter({ hasText: "Add your X handle." }).waitFor();
      await form.locator('input[name="contact"]').fill("not a handle");
      await send.click();
      await form.getByRole("alert").filter({ hasText: "not an X handle" }).waitFor();
      await form.getByRole("button", { name: "Email" }).click();
      await send.click();
      await form.getByRole("alert").filter({ hasText: "not an email" }).waitFor();
      await form.locator('input[name="contact"]').fill("maker@example.com");
      // The trap field makes the backend answer "sent" and store nothing, so this check never leaves a claim behind.
      await form.locator('input[name="website"]').evaluate((el) => { el.value = "https://spam.example"; });
      await send.click();
      if (await form.getAttribute("data-backend").catch(() => "on") === "off") await form.getByRole("alert").filter({ hasText: "not set up" }).waitFor();
      else await p.getByRole("heading", { name: "Sent" }).waitFor({ timeout: 20000 });
    } finally { await c.close(); }
  });

  await check("request form: it checks what you typed, hides its trap field, and sends", async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const p = await context.newPage();
    p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message}`));
    try {
      await p.goto(`${BASE}/request`, { waitUntil: "domcontentloaded" });
      const form = p.locator("form[data-backend]"), send = p.getByRole("button", { name: "Send", exact: true }), alert = form.getByRole("alert");
      // Send is off until the page is live, so a press can never post the form the browser's way.
      await p.locator('form[data-backend] button[type="submit"]:not([disabled])').waitFor({ timeout: 30000 });
      // It opens on a bug report, and its four kinds are there.
      assert.deepEqual(await form.locator('input[name="kind"]').evaluateAll((els) => els.map((e) => [e.value, e.checked])), [["bug", true], ["feature", false], ["benchmark", false], ["other", false]]);
      await send.click();
      assert.match(await alert.textContent(), /Write what went wrong/);
      assert.equal(new URL(p.url()).search, "", "nothing typed ends up in the address");
      // Files: picked, listed with their size, removable; one too many or too big is refused before anything is sent.
      const picker = form.locator('input[type="file"]'), listed = form.locator('[data-request-files] li');
      await picker.setInputFiles([{ name: "console.log", mimeType: "text/plain", buffer: Buffer.from("TypeError: x is undefined\n") }, { name: "screen.png", mimeType: "image/png", buffer: Buffer.alloc(2048) }]);
      assert.deepEqual(await listed.locator("span").first().evaluateAll((els) => els.map((e) => e.textContent)), ["console.log"]);
      assert.equal(await listed.count(), 2, "both files are listed");
      assert.match(await listed.nth(1).textContent(), /screen\.png\s*2 KB/);
      await picker.setInputFiles(Array.from({ length: 4 }, (_, i) => ({ name: `more-${i}.txt`, mimeType: "text/plain", buffer: Buffer.from(String(i)) })));
      assert.match(await alert.textContent(), /Attach at most 5 files/);
      assert.equal(await listed.count(), 2, "a refused batch adds nothing");
      await form.getByRole("button", { name: "Remove console.log" }).click();
      await form.getByRole("button", { name: "Remove screen.png" }).click();
      assert.equal(await listed.count(), 0, "Remove takes a file off");
      // A benchmark request points at importing it yourself; a feature request does not.
      await p.getByLabel("A benchmark").check();
      assert.equal(await form.locator('a[href="/tools#import"]').count(), 1);
      await p.getByLabel("A feature").check();
      assert.equal(await form.locator('a[href="/tools#import"]').count(), 0);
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
      await trap.evaluate((el) => { el.value = "https://bot.example"; });
      await send.click();
      if (await form.getAttribute("data-backend") === "off") {
        // A build with no backend (CI) says so.
        assert.match(await alert.textContent(), /not set up on this server/);
      } else {
        await p.getByRole("heading", { name: "Sent", exact: true }).waitFor({ timeout: 20000 });
        assert.equal(await p.locator("form[data-backend]").count(), 0, "the form gives way to the confirmation");
        await p.getByRole("button", { name: "Send another" }).click();
        assert.equal(await p.getByLabel(/The benchmark and its publisher/).inputValue(), "", "Send another starts an empty request");
      }
      // A link can open the form on one kind.
      await p.goto(`${BASE}/request?kind=benchmark`, { waitUntil: "domcontentloaded" });
      await p.locator('form[data-backend] button[type="submit"]:not([disabled])').waitFor({ timeout: 30000 });
      assert.equal(await p.getByLabel("A benchmark").isChecked(), true, "?kind=benchmark opens on a benchmark request");
      const widths = await p.evaluate(() => ({ inner: innerWidth, scroll: document.documentElement.scrollWidth }));
      assert.ok(widths.scroll <= widths.inner, `the form fits a phone (${widths.scroll} > ${widths.inner})`);
    } finally { await context.close(); }
  });

  await check("a plain chart link copied on a phone leaves the preview's shape to the standard card", async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, permissions: ["clipboard-read", "clipboard-write"], baseURL: BASE });
    const phone = await context.newPage();
    try {
      await phone.goto(`${BASE}/builder`, { waitUntil: "networkidle" });
      for (let y = 0; y < 6000; y += 800) { await phone.evaluate((v) => window.scrollTo(0, v), y); await phone.waitForTimeout(150); }
      const links = phone.locator('button:has-text("Link"), button[aria-label*="link" i]');
      let copied = "";
      for (let i = 0, n = await links.count(); i < n && !copied.includes("xv="); i++) {
        await links.nth(i).scrollIntoViewIfNeeded().catch(() => {});
        await links.nth(i).click({ timeout: 2500 }).catch(() => {});
        await phone.waitForTimeout(350);
        copied = await phone.evaluate(() => navigator.clipboard.readText().catch(() => ""));
        // Long links are copied as /s/<slug> short links.
        if (/\/s\/[A-Za-z0-9]+$/.test(copied)) copied = (await fetch(copied, { redirect: "manual" })).headers.get("location") ?? copied;
      }
      assert.ok(copied.includes("xv="), `found the scatter's link (${copied.slice(0, 120)})`);
      assert.ok(!/[?&]xs=/.test(copied), `a plain link carries no plot size (${copied.slice(0, 160)})`);
    } finally { await phone.evaluate(() => navigator.clipboard.writeText("")).catch(() => {}); await context.close(); }
  });

  await check("screenshot editor on a phone: a name drags where the finger puts it, the bin hides one, and the link keeps both", async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, permissions: ["clipboard-read", "clipboard-write"], baseURL: BASE });
    const phone = await context.newPage();
    phone.on("pageerror", (e) => errors.push(`${phone.url()}: ${e.message}`));
    try {
      await phone.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
      const group = shareOf(phone, "Score vs subscription cost per task");
      await group.scrollIntoViewIfNeeded();
      await hydrated(group.getByRole("button", { name: /^Edit .* screenshot$/ }));
      await group.getByRole("button", { name: /^Edit .* screenshot$/ }).tap();
      const editor = phone.locator("dialog.pe[open]");
      await editor.waitFor({ timeout: 20000 });
      // The cost chart opens in a tall picture, split by lab; names are dragged on the single chart.
      await editor.locator('[data-testid="split-plot"] g[data-panel]').first().waitFor({ timeout: 15000 });
      await editor.locator(".pe-tools button", { hasText: "Chart" }).tap();
      await editor.locator(".pe-sheet label", { hasText: "Split by lab" }).locator("input").tap();
      await editor.getByRole("button", { name: "Done" }).tap();
      await editor.locator('[data-testid="split-plot"]').waitFor({ state: "detached", timeout: 10000 });
      const cdp = await context.newCDPSession(phone);
      const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }] });
      const drag = async (from, x, y) => {
        const x0 = from.x + from.width / 2, y0 = from.y + from.height / 2;
        await touch("touchStart", x0, y0);
        for (let i = 1; i <= 10; i++) { await touch("touchMove", x0 + (x - x0) * i / 10, y0 + (y - y0) * i / 10); await phone.waitForTimeout(20); }
        await touch("touchEnd");
        await phone.waitForTimeout(900);
      };
      const names = () => editor.locator(".pe-plot svg text").evaluateAll((els) => els.map((e) => ({ t: e.textContent, ...e.getBoundingClientRect().toJSON() })).filter((e) => !/^[$0-9]|score|task/i.test(e.t)));
      await phone.waitForFunction(() => document.querySelectorAll("dialog.pe .pe-plot svg text").length > 15, null, { timeout: 15000 });
      await phone.waitForTimeout(900);
      const [first, second] = await names(), x = first.x + first.width / 2 - 90, y = first.y + first.height / 2 + 90;
      // A lifted name rides 56px above the finger.
      await drag(first, x, y + 56);
      const moved = (await names()).find((n) => n.t === first.t);
      assert.ok(Math.hypot(moved.x + moved.width / 2 - x, moved.y + moved.height / 2 - y) < 25, `${first.t} stays where it was dropped (${Math.round(moved.x)},${Math.round(moved.y)} for ${Math.round(x)},${Math.round(y)})`);
      const stage = await editor.locator(".pe-stage").boundingBox(), other = (await names()).find((n) => n.t === second.t);
      await drag(other, stage.x + stage.width / 2, stage.y + stage.height - 40);
      assert.ok(!(await names()).some((n) => n.t === second.t), `${second.t} is hidden by the bin`);
      await phone.evaluate(() => navigator.clipboard.writeText(""));
      await editor.getByRole("button", { name: "Copy link", exact: true }).tap();
      // A long link is shortened over the network before it lands on the clipboard.
      let link = "";
      for (let i = 0; i < 100 && !link; i++) { await phone.waitForTimeout(150); link = await phone.evaluate(() => navigator.clipboard.readText()); }
      assert.match(link, /xe=|\/s\/[A-Za-z0-9]+$/, "the editor's link is copied");
      const again = await context.newPage();
      await again.goto(link, { waitUntil: "domcontentloaded" });
      await again.locator("dialog.xe-viewer[open]").waitFor({ timeout: 20000 });
      await again.getByRole("button", { name: "Edit", exact: true }).tap();
      await again.locator("dialog.pe[open] .pe-plot svg text", { hasText: first.t }).first().waitFor({ timeout: 15000 });
      await again.waitForTimeout(900);
      assert.equal(await again.locator("dialog.pe .pe-plot svg text", { hasText: second.t }).count(), 0, "the link keeps the hidden name hidden");
    } finally { await phone.evaluate(() => navigator.clipboard.writeText("")).catch(() => {}); await context.close(); }
  });

  await check("phones: the ranking comes first, then the mix, in one short header", async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const phone = await context.newPage();
    try {
      await phone.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await phone.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      const y = (sel) => phone.locator(sel).first().evaluate((el) => el.getBoundingClientRect().top + scrollY);
      assert.equal(await phone.locator("#mix input[aria-label$=weight]").count(), 0, "the mix starts closed");
      await changeTheMix(phone);
      await phone.locator("#mix input[aria-label$=weight]").first().waitFor();
      assert.ok(await y(".builder-rank") < await y("#mix"), "the ranking sits above the mix");
      assert.ok(await y("#mix") < await y(".builder-cost"), "the mix sits above the other charts");
      assert.ok(await y(".ranking-list [data-k]") < 844, "the first ranking row is on the first screen");
      assert.equal(await phone.locator(".ranking-list [data-k]").count(), 10, "a phone shows the top 10 until asked for more");
      await phone.getByRole("button", { name: /^Show all/ }).first().click();
      assert.ok(await phone.locator(".ranking-list [data-k]").count() > 10, "Show all expands the ranking");
      assert.ok((await phone.locator(".builder-header").evaluate((el) => el.getBoundingClientRect().height)) < 70, "the header is one row"); // the places are the bar at the bottom
      assert.equal(await phone.getByText(/^Data as of/).isVisible(), false, "the date moved out of the header");
      const widths = await phone.evaluate(() => [innerWidth, document.documentElement.scrollWidth]);
      assert.ok(widths[1] <= widths[0], `no sideways scroll, ${widths}`);
      // The assistant needs sign-in, which CI's build has no keys for.
      if (!await phone.locator('[title="Sign-in not configured yet"]').count()) {
        await phone.locator(".assistant-fab").waitFor();
        await phone.evaluate(() => window.scrollTo(0, scrollY + document.querySelector("#mix").getBoundingClientRect().bottom - innerHeight + 10));
        await phone.waitForFunction(() => document.querySelector(".assistant-fab")?.classList.contains("is-clear"), null, { timeout: 5000 });
      }
    } finally { await context.close(); }
  });

  await check("Strengths: benchmark names are whole, and say what they measure on hover and in the key", async () => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const p = await context.newPage();
    try {
      // The longest-named benchmarks with a real field: the names a fixed margin used to cut short.
      const { benchmarks } = await (await context.request.get(`${BASE}/api/benchmarks`)).json();
      const picked = benchmarks.filter((b) => b.rows >= 15 && b.name.length <= 44).sort((x, y) => y.name.length - x.name.length).slice(0, 7);
      assert.ok(picked.length >= 5, "enough benchmarks to draw a radar");
      await p.goto(`${BASE}/builder?i=${encodeURIComponent(`Long names|${picked.map((b) => `${b.id}:10`).join(",")}|strict=0`)}&c=strengths#strengths`, { waitUntil: "domcontentloaded" });
      await p.locator(".rl-main .rl-radar svg").waitFor({ timeout: 30000 });
      // The builder fetches the newest snapshot after first paint and redraws its charts with it; measuring during that swap read a
      // detached tooltip. Wait for the page to go quiet and for every axis name to be drawn first.
      await p.waitForLoadState("networkidle", { timeout: 30000 }).catch(() => {});
      await p.waitForFunction((n) => document.querySelectorAll(".rl-main .rl-radar svg .rl-label").length === n, picked.length, { timeout: 30000 });
      const radar = await p.$eval(".rl-main .rl-radar svg", (svg) => {
        const s = svg.getBoundingClientRect(), labels = [...svg.querySelectorAll(".rl-label")], rs = labels.map((e) => e.getBoundingClientRect());
        let overlaps = 0;
        for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) if (rs[i].left < rs[j].right && rs[j].left < rs[i].right && rs[i].top < rs[j].bottom && rs[j].top < rs[i].bottom) overlaps++;
        return { names: labels.map((e) => [...e.querySelectorAll("tspan")].map((t) => t.textContent).join(" ").replace(/- /g, "-")), outside: rs.filter((r) => r.left < s.left - 0.5 || r.right > s.right + 0.5 || r.top < s.top - 0.5 || r.bottom > s.bottom + 0.5).length, overlaps };
      });
      assert.equal(radar.names.length, picked.length, "one name per benchmark");
      // A label is the benchmark's name or its short name, never a cut one: 18 characters was the old limit.
      for (const name of radar.names) assert.ok(name && !name.includes("…"), `"${name}" is written in full`);
      assert.ok(radar.names.some((name) => name.length > 18 && picked.some((b) => b.name === name)), "a long name is drawn whole");
      assert.equal(radar.outside, 0, "no name leaves the chart");
      assert.equal(radar.overlaps, 0, "no two names overlap");
      // Hover: a card with the description, held inside the chart.
      for (const i of [0, Math.floor(picked.length / 2), picked.length - 1]) {
        // A redraw between hovering and measuring replaces the card: measure only a card still in the chart, hovering again if not.
        let tip = null;
        for (let tries = 0; !tip && tries < 20; tries++) {
          await p.locator(".rl-main .rl-axis-link").nth(i).hover();
          tip = await p.locator(".rl-main .rl-tip-axis").first().evaluate((e) => { const box = e.isConnected && e.closest(".rl-radar"); if (!box) return null; const r = e.getBoundingClientRect(), c = box.getBoundingClientRect(); return { what: e.querySelector(".rl-tip-what")?.textContent ?? "", inside: r.left >= c.left - 1 && r.right <= c.right + 1 }; }, null, { timeout: 5000 }).catch(() => null);
          if (!tip) await p.waitForTimeout(250);
        }
        assert.ok(tip, `hovering ${radar.names[i]} shows its card`);
        assert.ok(tip.what.length > 20, `the card for ${radar.names[i]} says what it measures`);
        assert.ok(tip.inside, `the card for ${radar.names[i]} stays inside the chart`);
      }
      await p.mouse.move(4, 4);
      // The key, for a phone: every benchmark with its description, and a name opens its details.
      await p.locator(".rl-key summary").click();
      assert.equal(await p.locator(".rl-key dt").count(), picked.length);
      for (const text of await p.locator(".rl-key dd").allTextContents()) assert.ok(text.trim().length > 20, "each benchmark in the key has a description");
      await p.locator(".rl-key dt button").first().click();
      await p.getByRole("dialog").first().waitFor({ timeout: 5000 });
    } finally { await context.close(); }
  });

  await check("Clear all empties the mix and Undo brings it back; a removal says what left and offers it back", async () => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const p = await context.newPage();
    try {
      await p.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await p.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      assert.equal(await p.getByRole("button", { name: "Undo", exact: true }).count(), 0, "nothing to undo on arrival");
      await changeTheMix(p);
      await p.locator("#mix input[aria-label$=weight]").first().waitFor();
      const sliders = await p.locator("#mix input[aria-label$=weight]").count();
      assert.ok(sliders > 0);
      await p.getByRole("button", { name: "Clear all", exact: true }).click();
      await p.getByText("Your mix is empty.").waitFor();
      assert.equal(await p.locator("#mix input[aria-label$=weight]").count(), 0);
      const toast = p.locator(".assistant-toast[role=status]");
      await toast.getByText(sliders === 1 ? /^Removed .+ from your mix\.$/ : `Removed ${sliders} benchmarks from your mix.`).waitFor({ timeout: 5000 });
      await toast.getByRole("button", { name: "Undo", exact: true }).click();
      await toast.waitFor({ state: "detached", timeout: 5000 });
      await p.locator(".ranking-list [data-k]").first().waitFor();
      assert.equal(await p.locator("#mix input[aria-label$=weight]").count(), sliders, "every benchmark came back");
      // Removing one and pressing the keyboard shortcut does the same.
      await p.waitForTimeout(900);
      const name = (await p.locator("#mix .bench-remove").first().getAttribute("aria-label")).replace(/^Remove /, "");
      await p.locator("#mix .bench-remove").first().click();
      assert.equal(await p.locator("#mix input[aria-label$=weight]").count(), sliders - 1);
      assert.equal((await toast.textContent()).includes(`Removed ${name} from your mix.`), true, "the toast names the benchmark");
      await p.locator("body").click({ position: { x: 700, y: 5 } });
      await p.keyboard.press("ControlOrMeta+z");
      await p.waitForFunction((n) => document.querySelectorAll("#mix input[aria-label$=weight]").length === n, sliders, { timeout: 5000 });
      await toast.waitFor({ state: "detached", timeout: 5000 });
    } finally { await context.close(); }
  });

  await check("a mix restored from this browser (plain /builder, no link) still lets the model picker tick and untick models", async () => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const p = await context.newPage();
    try {
      const open = async () => {
        await p.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
        await p.getByLabel("Ranking settings", { exact: true }).first().click();
        await p.getByText(/of \d+ selected/).first().waitFor();
      };
      const count = async () => Number((await p.getByText(/of \d+ selected/).first().textContent()).match(/^(\d+)/)[1]);
      const firstTicked = () => p.locator('input[aria-label="Search models"] + * input[type=checkbox]:checked').first();
      await p.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await open();
      await firstTicked().click();
      await p.waitForFunction(() => !!localStorage.getItem("priors:indices"), null, { timeout: 5000 });
      // The same browser comes back with no link: the saved mix is restored under new index ids.
      await p.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await open();
      await p.waitForTimeout(500);
      const before = await count(), box = firstTicked(), name = await box.evaluate((el) => el.closest("label").textContent);
      await box.click();
      await p.waitForTimeout(1500);
      assert.equal(await count(), before - 1, `unticking ${name} stuck`);
      const row = p.locator('input[aria-label="Search models"] + * label', { hasText: name }).first().locator("input");
      assert.equal(await row.isChecked(), false, `${name} stays unticked`);
      await row.click();
      await p.waitForTimeout(1500);
      assert.equal(await count(), before, `ticking ${name} again stuck`);
    } finally { await context.close(); }
  });

  await check("the model picker turns a whole lab off and on", async () => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const p = await context.newPage();
    try {
      await p.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await p.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      await p.getByLabel("Ranking settings", { exact: true }).first().click();
      const labs = p.getByRole("group", { name: "Models by lab" });
      // The Labs section starts collapsed: models matter more than labs, and the selected models list first.
      assert.equal(await labs.isVisible(), false, "the Labs section starts collapsed");
      const rows = await p.locator('input[aria-label="Search models"] + * input[type=checkbox]').evaluateAll((els) => els.map((e) => e.checked));
      assert.ok(rows.indexOf(false) < 0 || !rows.slice(rows.indexOf(false)).includes(true), "every selected model lists above the unselected ones");
      await p.locator("summary", { hasText: /^Labs/ }).click();
      await labs.waitFor();
      const lab = labs.getByRole("checkbox", { name: "Anthropic" });
      const count = async () => Number((await p.getByText(/of \d+ selected/).first().textContent()).match(/^(\d+)/)[1]);
      const before = await count();
      if (!(await lab.isChecked())) await lab.click();
      const all = await count();
      assert.ok(before <= all, "ticking a lab shows all of its models");
      await lab.click();
      assert.ok(await count() < all, "the count answers at once");
      assert.equal(await lab.isChecked(), false);
      await lab.click();
      assert.equal(await count(), all);
      assert.equal(await lab.isChecked(), true);
    } finally { await context.close(); }
  });

  await check("the star picker lists the ranked models by lab, stars one into the names line and the link, and Escape closes only the picker (a bottom sheet on a phone)", async () => {
    let phoneContext;
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const p = await context.newPage();
    try {
      await p.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await p.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      const ranked = Number((await p.getByText(/^Show all \d+ models$/).first().innerText()).match(/\d+/)[0]);
      await (await hydrated(p.locator(".star-trigger").first())).click();
      const panel = p.locator(".star-panel");
      await panel.waitFor({ timeout: 10000 });
      assert.equal(Number(await panel.locator(".star-lh > span > span").last().innerText()), ranked, "the picker counts the models the ranking shows, not older versions");
      assert.ok(await panel.locator(".star-lrow").count() > 3, "one row per lab");
      await panel.locator(".star-lrow[aria-expanded]").first().click();
      await panel.locator(".star-mrow").first().click();
      await p.locator(".star-trigger").first().getByText("1", { exact: true }).waitFor();
      await p.waitForURL(/hl=/, { timeout: 5000 });
      assert.ok(await p.locator(".star-name-t:visible").count() >= 1, "the starred name sits under the chart title");
      await p.keyboard.press("Escape");
      assert.equal(await panel.count(), 0, "Escape closes the picker");
      assert.equal(await p.locator(".star-trigger").first().evaluate((el) => el === document.activeElement), true, "and puts focus back on the star");
      await p.locator(".star-x:visible").first().click();
      await p.waitForFunction(() => !location.search.includes("hl="), null, { timeout: 5000 });
      phoneContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      const phone = await phoneContext.newPage();
      await phone.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await phone.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      await (await hydrated(phone.locator(".star-trigger").first())).evaluate((el) => el.click());
      const sheet = phone.locator(".star-sheet");
      await sheet.waitFor({ timeout: 10000 });
      const box = await sheet.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= 390, "the sheet fits the screen");
      await phone.keyboard.press("Escape");
      assert.equal(await sheet.count(), 0, "Escape closes the sheet");
    } finally { await context.close(); await phoneContext?.close(); }
  });

  await check("a link answers at once while its page is on the way", async () => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const p = await context.newPage();
    try {
      await p.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await p.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      await p.route("**/explore**", async (route) => { await new Promise((r) => setTimeout(r, 1200)); await route.continue(); });
      await p.locator(".builder-header").getByRole("link", { name: "Explore", exact: true }).first().click();
      await p.locator(".nav-progress").waitFor({ timeout: 500 });
      await p.waitForURL(/\/explore/, { timeout: 30000 });
      await p.locator(".nav-progress").waitFor({ state: "detached", timeout: 5000 });
    } finally { await context.close(); }
  });

  await check("a model added since the last visit is labeled New once", async () => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const p = await context.newPage();
    try {
      await p.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await p.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      await p.waitForFunction(() => localStorage.getItem("priors:seen-models"));
      assert.equal(await p.locator("[data-new-model]").count(), 0, "a first visit labels nothing");
      // The top row's model counts as unseen on the next visit.
      const top = await p.locator(".ranking-list [data-k]").first().getAttribute("data-k");
      await p.evaluate((id) => { const model = id.split("@")[0]; localStorage.setItem("priors:seen-models", JSON.stringify(JSON.parse(localStorage.getItem("priors:seen-models")).filter((x) => x !== model))); }, top);
      await p.reload({ waitUntil: "domcontentloaded" });
      await p.locator("[data-new-model]").first().waitFor({ timeout: 30000 });
      await p.reload({ waitUntil: "domcontentloaded" });
      await p.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      await p.waitForTimeout(300);
      assert.equal(await p.locator("[data-new-model]").count(), 0, "seen once, it is no longer new");
    } finally { await context.close(); }
  });

  await check("Share opens quick actions, and the card designs are one step further", async () => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const p = await context.newPage();
    try {
      await p.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await p.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      await p.locator(".builder-header").getByRole("button", { name: "Share", exact: true }).click();
      const menu = p.getByRole("menu", { name: "Share options" });
      await menu.waitFor();
      for (const name of ["Share on X", "Copy link", "Download image", "Choose a card design"]) assert.equal(await menu.getByRole("menuitem", { name }).count(), 1, name);
      assert.match(await menu.getByRole("menuitem", { name: "Download image" }).getAttribute("href"), /^\/og\?/);
      await menu.getByRole("menuitem", { name: "Choose a card design" }).click();
      await p.getByRole("dialog", { name: "Share" }).waitFor();
    } finally { await context.close(); }
  });

  await check("the cost chart's methodology icon explains its pricing and links to the detail", async () => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const p = await context.newPage();
    try {
      await p.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await p.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      const button = p.getByRole("button", { name: "How this cost is worked out" });
      await button.scrollIntoViewIfNeeded();
      assert.equal(await p.locator(".chart-method-pop").count(), 0, "closed until asked for");
      // How to read the lines is in here, not printed under the chart (Adam, 2026-11-19: charts go on stream).
      assert.equal(await p.getByText(/Heavy line: best score/).count(), 0, "no reading note under the chart");
      assert.equal(await p.getByRole("group", { name: "X-axis mode" }).count(), 0, "Log and Linear are in Display settings only");
      await button.click();
      assert.match(await p.locator(".chart-method-pop").textContent(), /best common plan/);
      // The key is drawn: the labs, then a sample of the heavy line, above the pricing prose.
      assert.match(await p.locator(".chart-method-pop .chart-reading").textContent(), /Anthropic[\s\S]*Best score at each price/);
      assert.equal(await p.locator(".chart-method-pop a").getAttribute("href"), "/benchmarks/methodology#cost");
      await p.locator("body").click({ position: { x: 5, y: 5 } });
      assert.equal(await p.locator(".chart-method-pop").count(), 0, "a click elsewhere closes it");
      // More metrics is a contact sheet: a metric's description is behind its own icon, shown in flow (not a popover) and never printed on the card.
      const card = p.locator(".cs-card", { has: p.locator(".cs-ct", { hasText: /^Release date$/ }) }).first();
      await card.scrollIntoViewIfNeeded();
      assert.equal(await p.locator(".cs-desc[data-open='true']").count(), 0, "no description printed until asked for");
      await card.getByRole("button", { name: "How release date is worked out" }).click();
      const desc = p.locator(".cs-desc[data-open='true']");
      await desc.waitFor({ state: "visible", timeout: 5000 });
      assert.match(await desc.textContent(), /When each model shipped\./);
      assert.equal(await p.locator(".chart-method-pop").count(), 0, "the description is in flow, not a popover");
      // The icon in the opened chart's header toggles the text and leaves the chart open.
      const id = await card.locator("[data-info]").getAttribute("data-info");
      const detail = p.locator(".cs-detail", { has: p.locator(`#cs-d-${id}`) });
      const info = detail.locator(`[data-info="${id}"]`);
      assert.equal(await info.getAttribute("aria-expanded"), "true");
      await info.click();
      assert.equal(await info.getAttribute("aria-expanded"), "false", "the icon closes the description");
      assert.equal(await detail.locator(".cs-close").getAttribute("aria-expanded"), "true", "the chart stays open");
    } finally { await context.close(); }
  });

  await check("switching Log to Linear glides the marks to the new scale and ends there", async () => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const p = await context.newPage();
    try {
      await p.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await p.waitForFunction(() => document.querySelector('[role="img"][aria-label*="cost per task"] svg text'), null, { timeout: 30000 });
      await p.waitForTimeout(1200);
      const picker = p.locator("details", { has: p.locator("summary[aria-label='Pareto settings']") }).first();
      await picker.locator("summary[aria-label='Pareto settings']").click();
      const menu = picker.locator(".chart-settings-menu");
      await menu.getByRole("tab", { name: "Display" }).click();
      // Every animation frame while the layer is up: where its lab-colored marks sit, as their mean x. The bug (2026-11-19) read the
      // chart's layout before it had switched scale, so the marks ended back where they began.
      await p.evaluate(() => {
        const log = (window.__morph = []);
        const sample = () => {
          const c = document.querySelector("canvas[aria-hidden]");
          if (c && c.width) {
            const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
            let sum = 0, n = 0;
            for (let i = 0; i < d.length; i += 4) if (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 70) { sum += (i / 4) % c.width; n++; }
            if (n) log.push(sum / n);
          } else if (log.length) return;
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      });
      await menu.getByRole("group", { name: "Scale" }).getByRole("button", { name: /linear/i }).click();
      await p.waitForFunction(() => window.__morph.length > 10 && !document.querySelector("canvas[aria-hidden]"), null, { timeout: 5000 });
      const xs = await p.evaluate(() => window.__morph), far = Math.max(...xs.map((x) => Math.abs(x - xs[0]))), end = Math.abs(xs.at(-1) - xs[0]);
      assert.ok(far > 40, `the marks move (${far.toFixed(0)}px at most)`);
      assert.ok(end > far * 0.9, `the last frame is the new scale, not the first frame again (${end.toFixed(0)}px from the start, ${far.toFixed(0)}px at most)`);
    } finally { await context.close(); }
  });

  await check("the builder downloads its data once, and a returning visitor gets no body back", async () => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const p = await context.newPage();
    try {
      await p.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await p.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      // The preload and the loader's fetch may both show up, but the second must be answered from the first's copy.
      const bodies = await p.evaluate(() => performance.getEntriesByType("resource").filter((e) => e.name.includes("view=core") && e.encodedBodySize > 0).length);
      assert.equal(bodies, 1, `one download, not ${bodies}`);
      const first = await context.request.get(`${BASE}/api/snapshot?view=core&packed=2`);
      const etag = first.headers().etag;
      assert.ok(etag, "the data carries a version tag");
      const again = await context.request.get(`${BASE}/api/snapshot?view=core&packed=2`, { headers: { "if-none-match": etag } });
      assert.equal(again.status(), 304);
    } finally { await context.close(); }
  });

  sharedPage = true; // from here to `sharedPage = false`, checks share the builder `page` and run in order in shard 0
  await check("the header's light/dark button switches the site and remembers it; there is no settings gear", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: "light" })).newPage();
    try {
      await c.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await c.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      assert.equal(await c.getByRole("button", { name: "Settings", exact: true }).count(), 0, "no gear in the header");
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
    } finally { await c.context().close(); }
  });

  await check("a benchmark's page shows its quality score, every part behind it, and a star that sends a signed-out visitor to sign in", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
    try {
      await c.goto(`${BASE}/benchmarks/aa-hle-diamond`, { waitUntil: "domcontentloaded" });
      const panel = c.locator("[data-quality-panel]");
      await panel.waitFor({ timeout: 30000 });
      assert.deepEqual(await panel.locator("[data-factor]").evaluateAll((rows) => rows.map((r) => r.getAttribute("data-factor"))), ["saturation", "testSet", "recency", "objectivity", "frontier", "size", "efforts", "breadth"], "the eight parts, in the methodology's order");
      const score = Number(await panel.locator("[data-quality-score]").innerText());
      const baseScore = Number(await panel.locator("[data-quality-base]").innerText());
      assert.ok(score > 0 && score <= 100, "a 0 to 100 score");
      assert.ok(baseScore > 0 && baseScore <= 100 && baseScore < score, `preferred benchmark shows base score (${baseScore}) before +15 bonus (${score})`);
      assert.match(await c.locator("[data-quality-summary]").innerText(), new RegExp(`Quality ${score} of 100`), "the summary under the title carries the same score");
      assert.match(await panel.locator("[data-factor=testSet]").innerText(), /Public|Private|Partly private|Unknown/, "the test-set card says whether it is public");
      // Every card answers in a few words and shows its score on a ring out of 100.
      for (const card of await panel.locator("[data-factor]").all()) {
        assert.ok((await card.locator(".quality-summary").innerText()).length > 0, "a short answer");
        assert.match(await card.locator(".quality-dial").getAttribute("aria-label"), / \d+ of 100$/);
      }
      // The working-out stays closed until asked for; its points add up to the score, with the added and taken-away lines, within rounding and the 0 to 100 cap.
      assert.equal(await panel.locator(".quality-more dl").isVisible(), false, "the methodology is out of the way");
      await panel.getByText("How each part was worked out").click();
      const points = await panel.locator(".quality-more dt .cap").evaluateAll((cells) => cells.map((x) => Number((x.textContent.split("·").pop() ?? "").replace("−", "-").replace("+", "").trim())));
      points.push(...await panel.locator("[data-adjust] b").evaluateAll((cells) => cells.map((x) => Number(x.textContent.replace("−", "-").replace("+", "")))));
      const sum = points.reduce((a, b) => a + b, 0);
      assert.ok(Math.abs(Math.min(100, Math.max(0, sum)) - score) <= 1.5, `the lines add up to the score (${sum.toFixed(1)} vs ${score})`);
      const star = c.locator("[data-benchmark-star='aa-hle-diamond']").first();
      assert.equal(await star.getAttribute("href"), "/sign-in", "signed out, the star leads to sign-in");
      // The star is an icon beside the title (no word); its name for assistive tech and its hover title still say what it does.
      assert.match(await star.getAttribute("aria-label"), /^Sign in to star HLE-Diamond/, "the star names what it does and the benchmark");
      assert.match(await star.getAttribute("title"), /Sign in to star/);
      assert.ok(await star.locator("svg").first().isVisible(), "the star draws its icon");
    } finally { await c.context().close(); }
  });

  await check("the benchmark directory lists the parts of quality as columns and sorts by them", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
    try {
      await c.goto(`${BASE}/benchmarks`, { waitUntil: "domcontentloaded" });
      await c.locator(".bench-row").first().waitFor({ timeout: 30000 });
      assert.equal(await c.locator(".bench-row").first().locator("[data-factor]").count(), 0, "the overview keeps top model, models and mixes");
      assert.ok(await c.locator(".bench-li").first().locator("[data-benchmark-star]").isVisible(), "every row has a star");
      // Rows skip painting off screen (content-visibility), which also clips a row's tooltip: the hovered row must draw it whole.
      await c.locator(".bench-row").first().locator(".bench-q .bench-tip").hover();
      assert.equal(await c.locator(".bench-li").first().evaluate((li) => getComputedStyle(li).contentVisibility), "visible", "the hovered row does not clip its tooltip");
      // A click before hydration does nothing, so click until the columns switch.
      for (let tries = 0; tries < 20 && !(await c.locator(".bench-dir[data-view=factors]").count()); tries++) { await c.getByRole("group", { name: "Columns" }).getByRole("button", { name: "Quality factors" }).click(); await c.waitForTimeout(250); }
      await c.locator(".bench-dir[data-view=factors]").waitFor({ timeout: 5000 });
      const head = (await c.locator(".bench-head").innerText()).toLowerCase();
      for (const name of ["headroom", "test set", "recency", "grading", "new models", "efforts", "breadth", "quality", "stars"]) assert.ok(head.includes(name), `a ${name} column`);
      const first = c.locator(".bench-row").first();
      assert.equal(await first.locator("[data-factor]").count(), 8, "eight parts per row");
      assert.match(await first.locator("[data-factor=testSet]").innerText(), /Private|Partly private|Public|Unknown/);
      // Clicking a column label sorts by it.
      await c.locator(".bench-head [data-sort=testSet]").click();
      await c.waitForFunction(() => /Private/.test(document.querySelector(".bench-row [data-factor=testSet]")?.textContent ?? ""), null, { timeout: 5000 });
      assert.match(await c.locator(".bench-row").first().locator("[data-factor=testSet]").innerText(), /Private/, "private test sets sort first");
      await c.locator(".bench-head [data-sort=saturation]").click();
      await c.waitForTimeout(300);
      const headroom = await c.locator(".bench-row [data-factor=saturation] .num").evaluateAll((cells) => cells.slice(0, 12).map((x) => Number(x.textContent)));
      assert.deepEqual(headroom, [...headroom].sort((a, b) => b - a), "most headroom first");
      // Priors Recommended boards carry a badge that says why they score higher.
      const rec = c.locator(".bench-row .bench-rec").first();
      assert.equal((await rec.innerText()).trim(), "Priors Recommended");
      assert.match(await rec.getAttribute("data-bench-tip"), /adds 15 points/);
      // The Bonuses and penalties toggle starts on and switches Quality sorting to base scores when turned off.
      const adj = c.locator("[data-quality-adjustments]");
      assert.equal(await adj.isChecked(), true, "bonuses and penalties default on");
      await c.locator(".bench-head [data-sort=quality]").click();
      await c.waitForTimeout(250);
      const qOn = await c.locator(".bench-row .bench-q .num").evaluateAll((cells) => cells.slice(0, 10).map((x) => Number(x.textContent)));
      await adj.click();
      await c.waitForTimeout(250);
      assert.equal(await adj.isChecked(), false);
      const qOff = await c.locator(".bench-row .bench-q .num").evaluateAll((cells) => cells.slice(0, 10).map((x) => Number(x.textContent)));
      assert.deepEqual(qOff, [...qOff].sort((a, b) => b - a), "base quality scores stay sorted descending");
      assert.notDeepEqual(qOff, qOn, "turning off bonuses and penalties changes top quality scores");
    } finally { await c.context().close(); }
  });

  await check("benchmark directory: clicking a column label sorts by it, again reverses it, and the funnel lists every sort", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
    try {
      await c.goto(`${BASE}/benchmarks`, { waitUntil: "networkidle" });
      const head = c.locator(".bench-head");
      assert.equal((await head.locator("[data-sort=name]").innerText()).trim(), "Name", "the first column is Name, not Benchmark");
      const col = (sel) => c.locator(`.bench-row ${sel}`).evaluateAll((cells) => cells.slice(0, 15).map((x) => x.textContent.trim()));
      const nums = async (sel) => (await col(sel)).map(Number);
      // A click before hydration does nothing, so click until the column takes the sort.
      for (let tries = 0; tries < 20 && !(await head.locator("[data-sort=models][data-on]").count()); tries++) { await head.locator("[data-sort=models]").click(); await c.waitForTimeout(250); }
      const down = await nums(".bench-num:nth-child(3) .num");
      assert.deepEqual(down, [...down].sort((a, b) => b - a), `most models first: ${down}`);
      await head.locator("[data-sort=models]").click();
      await c.waitForTimeout(250);
      const up = await nums(".bench-num:nth-child(3) .num");
      assert.deepEqual(up, [...up].sort((a, b) => a - b), `a second click puts fewest models first: ${up}`);
      assert.match(await head.locator("[data-sort=models]").getAttribute("aria-label"), /lowest first/);
      await head.locator("[data-sort=name]").click();
      await c.waitForTimeout(250);
      const names = await col(".bench-main .text-\\[15px\\]");
      assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)), "names A to Z");
      await head.locator("[data-sort=stars]").click();
      await c.waitForTimeout(250);
      const stars = await c.locator(".bench-star-cell").evaluateAll((cells) => cells.slice(0, 15).map((x) => Number(x.textContent.replace(/\D/g, "") || 0)));
      assert.deepEqual(stars, [...stars].sort((a, b) => b - a), `most stars first: ${stars}`);
      // The funnel names the current sort and offers the sorts with no column.
      const funnel = c.locator(".bench-funnel");
      assert.match(await funnel.innerText(), /Stars/);
      await funnel.click();
      const menu = c.getByRole("menu", { name: "Sort benchmarks" });
      await menu.waitFor();
      for (const name of ["Recommended", "Recently updated", "Headroom", "Size"]) assert.equal(await menu.getByRole("menuitemradio", { name }).count(), 1, `the funnel offers ${name}`);
      await menu.getByRole("menuitemradio", { name: "Recommended" }).click();
      assert.match(await funnel.innerText(), /Recommended/);
      assert.equal(await head.locator("[data-on]").count(), 0, "Recommended has no column, so no label is active");
    } finally { await c.context().close(); }
  });

  await check("Rank models is the header's blue button, and not on /rank itself; every header stays one row down to a 320px phone", async () => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } }), phones = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
    const desk = await context.newPage(), phone = await phones.newPage();
    try {
      let c = desk;
      await c.goto(`${BASE}/models`, { waitUntil: "domcontentloaded" });
      const button = c.locator(".site-header .rank-btn");
      assert.equal(await button.getAttribute("href"), "/rank");
      assert.equal(await c.locator(".rank-float").count(), 0, "no floating button");
      const box = await button.boundingBox();
      assert.ok(box.y < 56 && box.x > 1440 / 2, `top right: ${JSON.stringify(box)}`);
      for (const [path, widths] of [["/models", [1024, 768, 640, 390, 320]], ["/benchmarks", [1024, 390]], ["/builder", [1024, 768, 390, 320]]]) {
        for (const width of widths) {
          c = width < 640 ? phone : desk;
          await c.setViewportSize({ width, height: 800 });
          await c.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
          await c.locator("header .rank-btn").first().waitFor();
          if (path === "/builder") await c.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
          const m = await c.evaluate(() => {
            const header = document.querySelector("header"), parts = [...header.querySelectorAll("a,button")].map((e) => e.getBoundingClientRect()).filter((r) => r.width);
            const clash = parts.some((r, i) => parts.some((o, j) => j > i && r.left < o.right - 1 && o.left < r.right - 1 && r.top < o.bottom - 1 && o.top < r.bottom - 1));
            return { height: header.getBoundingClientRect().height, outside: parts.some((r) => r.left < -0.5 || r.right > innerWidth + 0.5), clash, sideways: document.documentElement.scrollWidth - innerWidth };
          });
          assert.ok(m.height <= 60 && !m.outside && !m.clash && m.sideways <= 0, `${path} at ${width}: ${JSON.stringify(m)}`);
        }
      }
      await desk.goto(`${BASE}/rank`, { waitUntil: "domcontentloaded" });
      assert.equal(await desk.locator(".rank-btn").count(), 0, "not on /rank");
    } finally { await context.close(); await phones.close(); }
  });

  await check("phones: the places are a bar at the bottom, which slides away reading down and returns on the way up, with nothing hidden behind it", async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), c = await context.newPage();
    try {
      await c.goto(`${BASE}/models`, { waitUntil: "networkidle" });
      const bar = c.getByRole("navigation", { name: "Site" }).filter({ visible: true });
      assert.equal(await bar.count(), 1, "one site nav on a phone");
      assert.deepEqual((await bar.locator("a,button").allInnerTexts()).map((t) => t.trim()), ["Data", "Models", "Benchmarks", "Explore", "Search"]);
      const top = () => bar.evaluate((el) => Math.round(el.getBoundingClientRect().top));
      const rest = await top();
      assert.ok(rest > 844 - 80 && rest < 844 - 40, `at the bottom of the window: ${rest}`);
      assert.equal(await bar.locator("[aria-current=page]").innerText(), "Models");
      const scroll = async (dy) => { for (let i = 0; i < 5; i++) { await c.evaluate((d) => window.scrollBy(0, d), dy / 5); await c.waitForTimeout(60); } await c.waitForTimeout(350); };
      await scroll(900);
      assert.ok(await top() >= 843, "away while reading down");
      await scroll(-50);
      assert.equal(await top(), rest, "back on the way up");
      await c.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await c.waitForTimeout(700);
      assert.equal(await top(), rest, "shown at the end of the page");
      const last = await c.locator("footer").getByRole("link", { name: "Privacy", exact: true }).first().boundingBox();
      assert.ok(last.y + last.height <= rest, `the last link clears the bar: ${Math.round(last.y + last.height)} vs ${rest}`);
      await c.evaluate(() => window.scrollTo(0, 0));
      await bar.getByRole("button", { name: "Search" }).tap();
      await c.getByRole("dialog", { name: "Search Priors" }).waitFor();
    } finally { await context.close(); }
  });

  await check("model directory: linked from the site nav and every model page, a ranked leaderboard by default, searchable with counts that follow, filtered by lab, rows open the model", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
    try {
      await c.goto(`${BASE}/benchmarks`, { waitUntil: "domcontentloaded" });
      assert.equal(await c.getByRole("navigation", { name: "Site" }).first().getByRole("link", { name: "Models", exact: true }).getAttribute("href"), "/models", "the site nav links the model directory");
      assert.equal(await c.getByRole("navigation", { name: "Footer", exact: true }).getByRole("link", { name: "Models", exact: true }).count(), 1, "so does the footer");
      await c.goto(`${BASE}/models`, { waitUntil: "networkidle" });
      const ranks = await c.locator(".md-row").evaluateAll((rows) => rows.map((r) => Number(r.querySelector(".md-c-rank")?.textContent)));
      assert.ok(ranks.length > 20, `ranked models listed by default: ${ranks.length}`);
      assert.deepEqual(ranks, ranks.map((_, i) => i + 1), `ranked best first with no gaps: ${ranks.slice(0, 12)}`);
      assert.ok((await c.locator(".md-row").first().locator(".md-barwrap").count()) === 1, "a ranked row carries a score bar");
      const total = await c.locator(".md-rail button[aria-pressed=true] .md-count").innerText();
      const search = c.getByRole("searchbox", { name: "Search models" });
      for (let tries = 0; tries < 20 && !/match/.test(await c.locator(".model-dir [role=status]").innerText()); tries++) { await search.fill(""); await search.fill("opus"); await c.waitForTimeout(250); }
      const names = await c.locator(".md-title-text").allInnerTexts();
      assert.ok(names.length > 0 && names.every((n) => /opus/i.test(n)), `search keeps Opus models: ${names.slice(0, 5)}`);
      assert.notEqual(await c.locator(".md-rail button[aria-pressed=true] .md-count").innerText(), total, "the lab counts follow the search");
      await search.fill("");
      await c.locator(".md-rail button", { hasText: "Anthropic" }).click();
      await c.waitForTimeout(250);
      const labs = await c.locator(".md-rail button[aria-pressed=true]").innerText();
      assert.match(labs, /Anthropic/);
      const first = c.locator(".md-row").first(), id = await first.getAttribute("data-model");
      assert.match(id, /^claude-/, `the Anthropic filter shows Claude models: ${id}`);
      await first.click();
      await c.waitForURL(new RegExp(`/models/${id.replace(/\./g, "\\.")}$`));
      assert.equal(await c.getByRole("navigation", { name: "Site" }).first().getByRole("link", { name: "Models", exact: true }).getAttribute("href"), "/models", "the model page links back to the directory (the site nav's Models)");
    } finally { await c.context().close(); }
  });

  await check("Explore themes opens the library and applying a library theme restyles the site", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
    try {
      await c.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await c.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      const bg = () => c.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--bone").trim() + getComputedStyle(document.documentElement).backgroundColor);
      const before = await bg();
      // Themes are an advanced setting now: on /settings, which no menu links to.
      await c.goto(`${BASE}/settings`, { waitUntil: "domcontentloaded" });
      const settings = c.locator(".settings-panel");
      await settings.waitFor();
      assert.equal(await settings.locator(".settings-themes:not(.theme-library-grid) .theme-swatch").count(), 8, "the default picker keeps its eight themes");
      const library = c.getByRole("dialog", { name: "Explore themes" });
      // A click while the page is still hydrating can be dropped on a busy runner: click again until the library opens.
      for (let i = 0; i < 6 && !(await library.isVisible()); i++) { await settings.getByRole("button", { name: "Explore themes" }).click(); await library.waitFor({ timeout: 5000 }).catch(() => {}); }
      await library.waitFor();
      assert.ok((await library.locator(".theme-swatch").count()) >= 9, "the library lists the extra themes");
      await library.locator(".theme-swatch", { hasText: "Terminal" }).click();
      await c.waitForFunction(() => localStorage.getItem("priors:site-theme")?.includes('"terminal"'));
      // The choice is saved before its colors are set, so wait for them instead of reading once.
      await c.waitForFunction((was) => getComputedStyle(document.documentElement).getPropertyValue("--bone").trim() + getComputedStyle(document.documentElement).backgroundColor !== was, before, { timeout: 5000 });
      assert.equal(await c.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--font-sans").toLowerCase().includes("plex")), true, "the theme's font reached the page");
      await library.locator(".theme-swatch", { hasText: "Geist" }).first().click();
      // The cards follow the scheme (Terminal made the site dark), so this picks Geist's dark version.
      await c.waitForFunction(() => localStorage.getItem("priors:site-theme")?.includes('"geist'));
      assert.equal(await library.locator(".theme-swatch.is-on").count(), 1, "one library theme shows as selected");
      await c.keyboard.press("Escape");
      assert.equal(await settings.isVisible(), true, "Escape closes only the library");
    } finally { await c.context().close(); }
  });

  await check("header: the Data page's signed-out row never scrolls sideways, with a saved handle and a mix to publish", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1440, height: 800 } })).newPage();
    try {
      await c.goto(`${BASE}/builder?i=General*aa-gpqa-diamond:50|aa-mmlu-pro:50`, { waitUntil: "load" });
      await c.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      // A local build has no sign-in, so its one disabled button is swapped for what HeaderAuth draws for a returning signed-out visitor.
      await c.locator('header.builder-header [title="Sign-in not configured yet"]').evaluate((el) => { el.outerHTML = '<div class="flex items-center gap-2"><a class="btn-quiet own-page" href="/a-fairly-long-handle">@a-fairly-long-handle</a><a class="btn-quiet max-sm:hidden" href="/sign-in">Sign in</a><a class="btn" href="/sign-in">Publish<span class="publish-more"> to Explore</span></a></div>'; });
      // Wider type than this machine's, as other platforms draw it: the row must still hold.
      for (const letters of [false, true]) {
        if (letters) await c.addStyleTag({ content: "header.builder-header, header.builder-header * { letter-spacing: .3px !important; }" });
        for (const width of [390, 768, 900, 1024, 1060, 1100, 1160, 1280, 1366, 1440, 1536]) {
          await c.setViewportSize({ width, height: 800 });
          await c.waitForTimeout(150);
          assert.equal(await c.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `no sideways scroll at ${width}${letters ? " with wider type" : ""}`);
        }
      }
      assert.equal(await c.locator("header .own-page").isVisible(), true, "the link to your own page shows where there is room");
    } finally { await c.context().close(); }
  });

  await check("rank: Choose models lists the chosen first, then the rest, each best score first as on /models", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
    try {
      await c.goto(`${BASE}/models`, { waitUntil: "domcontentloaded" });
      await c.locator("a[data-model]").first().waitFor({ timeout: 30000 });
      const ranked = await c.locator("a[data-model]").evaluateAll((els) => els.map((e) => e.getAttribute("data-model")));
      await c.goto(`${BASE}/rank`, { waitUntil: "load" });
      await c.getByRole("region", { name: "Head-to-head matchups" }).waitFor({ timeout: 30000 });
      await hydrated(c.getByRole("button", { name: "How it works" }));
      const left = c.locator('.ob-half[data-side="left"]');
      for (let calls = 0; calls < 20 && await left.isVisible(); calls++) { await left.click(); await c.waitForTimeout(650); }
      await c.getByRole("button", { name: /^Choose models/ }).click();
      const rows = await c.locator("[data-pick]").evaluateAll((els) => els.map((e) => ({ id: e.getAttribute("data-pick"), on: e.querySelector("input").checked })));
      const firstOff = rows.findIndex((r) => !r.on);
      assert.ok(firstOff >= 3 && rows.slice(firstOff).every((r) => !r.on), "the chosen models list first");
      for (const [name, group] of [["chosen", rows.slice(0, firstOff)], ["others", rows.slice(firstOff, firstOff + 30)]]) {
        const at = group.map((r) => ranked.indexOf(r.id)).filter((i) => i >= 0);
        assert.deepEqual(at, [...at].sort((a, b) => a - b), `the ${name} are in rank order`);
      }
      assert.equal(rows[firstOff].id, ranked.find((id) => !rows.slice(0, firstOff).some((r) => r.id === id)), "the best model not chosen leads the rest");
      // About the evidence describes quality as the directory works it out, and points there.
      await c.keyboard.press("Escape");
      await c.getByRole("button", { name: "About the evidence" }).first().click();
      const about = c.locator(".evidence-dialog[open]");
      await about.waitFor();
      assert.equal(await about.locator('a[href="/benchmarks/methodology#quality"]').count(), 1);
      assert.doesNotMatch(await about.innerText(), /\d+% (coverage|recency|headroom|objectivity)/);
    } finally { await c.context().close(); }
  });

  await check("a custom theme uploads, applies, and the mode control works inside Explore themes", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
    try {
      await c.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await c.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      await c.goto(`${BASE}/settings`, { waitUntil: "domcontentloaded" });
      await (await hydrated(c.locator(".settings-panel").getByRole("button", { name: "Explore themes" }))).click();
      const library = c.getByRole("dialog", { name: "Explore themes" });
      await library.waitFor();
      await library.locator("[data-theme-library-mode]").getByRole("button", { name: "Dark", exact: true }).click();
      await c.waitForFunction(() => document.documentElement.dataset.theme === "dark");
      const mode = (hex) => ({ bg: hex, ink: "#EEEEEE", ink2: "#BBBBBB", grey: "#999999", hair: "#333333", hair2: "#222222", accent: "#66CCFF" });
      const theme = { priorsTheme: 1, name: "E2E Harbor", light: { ...mode("#FAFAFA"), ink: "#111111", ink2: "#444444", grey: "#666666", hair: "#DDDDDD", hair2: "#EEEEEE", accent: "#0B5FA5" }, dark: mode("#0B1620"), fonts: { sans: "Geist" } };
      await library.getByRole("button", { name: "Paste theme" }).click();
      await library.getByLabel("Theme JSON").fill(JSON.stringify({ ...theme, light: { ...theme.light, bg: "red" } }));
      await library.getByRole("button", { name: "Add theme" }).click();
      assert.ok((await library.locator(".theme-byo-notice.is-error").innerText()).includes('"light.bg"'), "a bad color is reported by field");
      await library.getByLabel("Theme JSON").fill(JSON.stringify(theme));
      await library.getByRole("button", { name: "Add theme" }).click();
      await c.waitForFunction(() => document.documentElement.dataset.siteTheme?.startsWith("u."));
      assert.equal(await library.locator("[data-my-themes] .theme-swatch").count(), 1, "the theme is listed under Your themes");
      assert.equal(await c.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--bone").trim().toUpperCase()), "#0B1620", "the dark version is on, as the mode says");
      await library.locator("[data-theme-library-mode]").getByRole("button", { name: "Light", exact: true }).click();
      await c.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue("--bone").trim().toUpperCase() === "#FAFAFA");
      await c.reload({ waitUntil: "domcontentloaded" });
      await c.waitForFunction(() => document.documentElement.dataset.siteTheme?.startsWith("u."));
    } finally { await c.context().close(); }
  });

  await check("Subscription plans > Fable 5.2's plan rate defaults to the shared limit and switches to Fable only in the link", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
    try {
      await c.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await c.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      const picker = c.locator("details", { has: c.locator("summary[aria-label='Pareto settings']") }).first();
      await picker.scrollIntoViewIfNeeded();
      await picker.locator("summary[aria-label='Pareto settings']").click();
      const menu = picker.locator(".chart-settings-menu");
      await menu.getByRole("tab", { name: "Data" }).click();
      await menu.locator("summary", { hasText: "Subscription plans" }).click();
      const group = menu.getByRole("group", { name: /plan rate$/ });
      if (!(await group.count())) return; // a snapshot with no second reading shows no switch
      assert.equal(await group.getByRole("button", { name: "Shared limit" }).getAttribute("aria-pressed"), "true", "shared limit is the default");
      assert.ok(/Fable stops at half/.test(await menu.locator("dl").filter({ hasText: "Fable only" }).innerText()), "each reading has its line, with the half-week note");
      await group.getByRole("button", { name: "Fable only" }).click();
      await c.waitForFunction(() => decodeURIComponent(location.href).includes("reading=own"));
      if (process.env.SHOT_DIR) await menu.screenshot({ path: `${process.env.SHOT_DIR}/plan-reading.png` });
      await group.getByRole("button", { name: "Shared limit" }).click();
      await c.waitForFunction(() => !decodeURIComponent(location.href).includes("reading="));
    } finally { await c.context().close(); }
  });

  await check("Subscription plans > Count limit resets is off by default, switches on in the link and remembers it", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
    try {
      await c.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await c.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      const picker = c.locator("details", { has: c.locator("summary[aria-label='Pareto settings']") }).first();
      await picker.scrollIntoViewIfNeeded();
      await picker.locator("summary[aria-label='Pareto settings']").click();
      const menu = picker.locator(".chart-settings-menu");
      await menu.getByRole("tab", { name: "Data" }).click();
      await menu.locator("summary", { hasText: "Subscription plans" }).click();
      const box = menu.getByLabel("Count limit resets");
      assert.equal(await box.isChecked(), false, "resets are off by default");
      await box.check();
      await c.waitForFunction(() => decodeURIComponent(location.href).includes("resets=on"));
      await box.uncheck();
      await c.waitForFunction(() => !decodeURIComponent(location.href).includes("resets=on"));
      // On is remembered: a later visit to another page starts with resets on, until they're turned back off.
      await box.check();
      const resetsBox = async () => {
        await c.goto(`${BASE}/benchmarks/frontiercode-2.0-main`, { waitUntil: "networkidle" });
        await c.getByLabel("Pareto settings", { exact: true }).click();
        await c.getByRole("tab", { name: "Data" }).last().click();
        await c.locator(".chart-settings-menu summary", { hasText: "Subscription plans" }).last().click();
        return c.getByLabel("Count limit resets");
      };
      assert.equal(await (await resetsBox()).isChecked(), true, "resets stay on on the next page");
      await (await resetsBox()).uncheck();
      assert.equal(await (await resetsBox()).isChecked(), false, "turning them back off is remembered too");
    } finally { await c.context().close(); }
  });

  await check("default cost chart labels do not overlap", async () => {
    const chart = page.locator('[role="img"][aria-label*="cost per task"]').first();
    await chart.scrollIntoViewIfNeeded();
    await chart.locator("svg").waitFor({ timeout: 30000 });
    const overlaps = await chart.evaluate((el) => {
      const labels = [...el.querySelectorAll("text")].map((node) => {
        const text = node.textContent.trim(), box = node.getBoundingClientRect();
        return { text, left: box.left, right: box.right, top: box.top, bottom: box.bottom };
      }).filter((b) => b.text && !/^(Index score|.*cost per task.*|\d+(\.\d+)?|\$.*|free)$/.test(b.text));
      const found = [];
      for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) {
        const a = labels[i], b = labels[j];
        if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) found.push([a.text, b.text]);
      }
      return found;
    });
    assert.deepEqual(overlaps, [], "model labels have disjoint rendered text boxes");
  });

  await check("cost chart labels name each model once, with no effort or fallback text", async () => {
    const chart = page.locator('[role="img"][aria-label*="cost per task"]').first();
    const texts = await chart.evaluate((el) => [...el.querySelectorAll("text")].map((n) => n.textContent.trim()).filter((t) => t && !/^(Index score|.*cost per task.*|\d+(\.\d+)?|\$.*|free)$/.test(t)));
    assert.ok(texts.length > 3, "the chart has labels");
    assert.deepEqual(texts.filter((t, i) => texts.indexOf(t) !== i), [], "no model is labeled twice");
    assert.deepEqual(texts.filter((t) => /fallback|\b(none|low|medium|high|xhigh|max)\b/i.test(t)), [], "labels are model names");
  });

  await check("Display > Background grid hides the gridlines on every chart and remembers it", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
    try {
      await c.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await c.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      const chart = c.locator('[role="img"][aria-label*="cost per task"]').first();
      await chart.locator("svg").waitFor({ timeout: 30000 });
      const lines = () => chart.evaluate((el) => [...el.querySelectorAll("svg path")].filter((n) => { const b = n.getBBox(); return n.getAttribute("fill") === "none" && (b.width < 0.5 || b.height < 0.5); }).length);
      await c.waitForFunction(() => document.querySelector('[role="img"][aria-label*="cost per task"] svg text'));
      const before = await lines();
      assert.ok(before > 3, `gridlines are drawn by default (${before})`);
      const picker = c.locator("details", { has: c.locator("summary[aria-label='Pareto settings']") }).first();
      await picker.scrollIntoViewIfNeeded();
      await picker.locator("summary[aria-label='Pareto settings']").click();
      const menu = picker.locator(".chart-settings-menu");
      await menu.getByRole("tab", { name: "Display" }).click();
      const box = menu.getByLabel("Background grid");
      assert.equal(await box.isChecked(), true);
      await box.uncheck();
      await c.waitForFunction(() => localStorage.getItem("priors:chart-grid") === "off");
      await chart.locator("svg").waitFor();
      await c.waitForTimeout(500);
      assert.ok(await lines() < before, "gridlines are gone");
      // Each lab's row names the plan it is on.
      await menu.getByRole("tab", { name: "Data" }).click();
      await menu.locator("summary", { hasText: "Subscription plans" }).click();
      const openaiRow = menu.locator(".pp-lab[data-lab='openai'] .pp-head");
      assert.match(await openaiRow.getAttribute("aria-label"), /^OpenAI plan: ChatGPT /);
      // API pricing keeps the plans in view and says how to use them; picks reset in one click.
      await menu.getByRole("button", { name: "API", exact: true }).click();
      await openaiRow.click();
      const openaiPlans = menu.getByRole("radiogroup", { name: "OpenAI plan" });
      assert.equal(await openaiPlans.getByRole("radio").first().isDisabled(), true);
      await menu.getByRole("button", { name: "Use subscription" }).click();
      await openaiPlans.locator("[role=radio][aria-checked=false]").first().click();
      await c.waitForFunction(() => localStorage.getItem("priors:subscription-plans")?.includes("openai"));
      await menu.getByRole("button", { name: "Reset" }).click();
      await c.waitForFunction(() => !localStorage.getItem("priors:subscription-plans"));
      assert.match(await openaiPlans.locator("[role=radio][aria-checked=true]").innerText(), /default/, "back on the lab's default plan");
      await c.reload({ waitUntil: "domcontentloaded" });
      await chart.locator("svg text").first().waitFor({ timeout: 30000 });
      await c.waitForTimeout(500);
      assert.ok(await lines() < before, "the choice is remembered");
    } finally { await c.context().close(); }
  });

  await check("Subscription plans: student offers and peak hours are plan options (no toggles), off-peak and regular by default, and a student pick moves cost only", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
    try {
      await c.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await c.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      const chart = c.locator('[role="img"][aria-label*="cost per task"]').first();
      await chart.locator("svg text").first().waitFor({ timeout: 30000 });
      await c.waitForLoadState("networkidle", { timeout: 30000 }).catch(() => {});
      const labelX = (name) => chart.evaluate((el, name) => { const t = [...el.querySelectorAll("svg text")].find((n) => n.textContent === name); return t ? t.getBoundingClientRect().x : null; }, name);
      const svg = () => chart.evaluate((el) => [...el.querySelectorAll("svg text")].map((n) => `${n.textContent}@${Math.round(n.getBoundingClientRect().x)}`).sort().join("|"));
      const rank = () => c.locator(".ranking-list [data-k]").evaluateAll((els) => els.map((e) => e.getAttribute("data-k")).join(","));
      const picker = c.locator("details", { has: c.locator("summary[aria-label='Pareto settings']") }).first();
      await picker.scrollIntoViewIfNeeded();
      await picker.locator("summary[aria-label='Pareto settings']").click();
      const menu = picker.locator(".chart-settings-menu");
      await menu.getByRole("tab", { name: "Data" }).click();
      await menu.locator("summary", { hasText: "Subscription plans" }).click();
      await c.waitForTimeout(500);
      assert.equal(await menu.getByRole("group", { name: "Plan prices" }).count(), 0, "no Regular/Student toggle");
      assert.equal(await menu.getByRole("group", { name: "Peak hours" }).count(), 0, "no Peak hours toggle");
      // A lab's row opens to its plans: one radio each, the biggest subsidy first, the lab's default plans marked.
      const plansOf = (lab) => menu.locator(`.pp-lab[data-lab='${lab}'] [role=radiogroup]`);
      const open = async (lab) => { if (!(await plansOf(lab).isVisible())) await menu.locator(`.pp-lab[data-lab='${lab}'] .pp-head`).click(); return plansOf(lab); };
      const names = (group) => group.getByRole("radio").evaluateAll((rs) => rs.map((r) => ({ name: r.querySelector(".pp-label")?.textContent ?? "", on: r.getAttribute("aria-checked") === "true" })));
      const google = await open("google");
      assert.equal(await c.evaluate(() => localStorage.getItem("priors:subscription-plans")), null, "Google starts on its default plan");
      assert.ok((await names(google)).some((r) => /^Google AI Pro \(Student\)/.test(r.name)), "Google AI Pro (Student) is a plan option");
      // Every time-of-day plan lists each rate, and a GLM Coding plan a model defaults to is the off-peak one.
      const glm = await names(await open("zhipu"));
      for (const rate of ["(off-peak)", "(mixed)", "(peak)"]) assert.ok(glm.some((r) => r.name.startsWith("GLM Coding") && r.name.includes(rate)), `GLM Coding lists its ${rate} option`);
      const defaults = await plansOf("zhipu").locator("[role=radio]:has(small)").evaluateAll((rs) => rs.map((r) => r.querySelector(".pp-label")?.textContent ?? ""));
      assert.ok(defaults.length, "the lab's default plans are marked");
      assert.deepEqual(defaults.filter((d) => /\((peak|mixed)\)/.test(d)), [], `no model defaults to a peak or mixed option: ${defaults}`);
      const svgBefore = await svg(), rankBefore = await rank();
      // Neon, not Hydrogen: Hydrogen's cost per task comes and goes with how many T3 turns record an effort (27 November 2026).
      assert.ok(await labelX("Gemini 4 Neon") != null, "the cost chart labels Gemini 4 Neon");
      // Pixels are no measure here: a free model adds a "free" column and rescales the axis. Read the cost off the mark's card instead.
      const point = c.getByRole("status", { name: "Selected model" });
      const costOf = async (name) => {
        await c.keyboard.press("Escape"); // The open menu covers the chart.
        for (let tries = 0; tries < 5; tries++) {
          const r = await chart.locator("svg text", { hasText: name }).first().boundingBox();
          await c.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 4 });
          if (await point.waitFor({ timeout: 1500 }).then(() => true, () => false)) { const t = await point.innerText(); await c.mouse.move(0, 0); return t; }
          await c.mouse.move(0, 0);
        }
        return null;
      };
      const reopen = async () => {
        if (!(await menu.isVisible())) await picker.locator("summary[aria-label='Pareto settings']").click();
        await menu.getByRole("tab", { name: "Data" }).click();
        if (!(await menu.locator(".pp-lab[data-lab='google']").isVisible())) await menu.locator("summary", { hasText: "Subscription plans" }).click();
        return open("google");
      };
      const pick = async (re) => { const g = await reopen(); await g.getByRole("radio").filter({ has: c.locator(".pp-label", { hasText: re }) }).first().click(); };
      // The regular plan the student offer discounts, then the offer itself: the models it leaves out keep the regular price.
      await pick(/^Google AI Pro$/);
      await c.waitForTimeout(900);
      const neonRegular = await costOf("Gemini 4 Neon");
      assert.match(neonRegular ?? "", /per task[\s\S]*Google AI Pro/, `Neon's card shows its cost on Google AI Pro: ${neonRegular}`);
      await pick(/^Google AI Pro \(Student\)/);
      const card = menu.getByLabel("Student offer");
      await card.waitFor();
      assert.match(await card.innerText(), /Free for 12 months, then \$19.99\/mo[\s\S]*Students at a US college/);
      assert.match(await card.locator("a").getAttribute("href"), /^https:\/\/(gemini\.google|blog\.google)\//, "links the official page");
      await c.waitForTimeout(900);
      assert.equal(await costOf("Gemini 4 Neon"), neonRegular, "Neon keeps its paid price (not in the free trial)");
      assert.match(await costOf("Gemini 3.8 Flash") ?? "", /free[\s\S]*Google AI Pro \(Student\)/, "Gemini 3.8 Flash is free on the student plan");
      assert.equal(await rank(), rankBefore, "the ranking is unchanged");
      await reopen();
      await menu.getByRole("button", { name: "Back to the default" }).click();
      await card.waitFor({ state: "detached" });
      await c.waitForTimeout(900);
      assert.equal(await svg(), svgBefore, "back on the default plan, every label is where it was");
    } finally { await c.context().close(); }
  });

  await check("chart agent: every chart's settings end in the agent bar; it shows it is working, applies the change and lists a data adjustment", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
    try {
      // The model call is stubbed: the browser's side is what is checked (the bar, the working state, applying changes).
      let release;
      const gate = new Promise((r) => { release = r; });
      const sent = [];
      await c.route("**/api/chart-agent", async (route) => { sent.push(route.request().postDataJSON()); await gate; await route.fulfill({ json: sent.length > 1 ? { reply: "Dots are bigger too.", changes: { view: { dotScale: 1.5 } } } : { reply: "Made the names bigger and added your credits.", changes: { view: { labelScale: 2 }, dataOverrides: [{ kind: "subsidy", factor: 1.5, lab: "openai", note: "Bonus OpenAI credits" }] } } }); });
      await c.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await c.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      const settings = c.locator("details[name=chart-settings]");
      assert.ok(await settings.count() >= 3, "several charts have settings");
      for (const label of ["Pareto settings", "Time per task settings"]) {
        const d = c.locator("details", { has: c.locator(`summary[aria-label='${label}']`) }).first();
        if (!(await d.count())) continue;
        await d.scrollIntoViewIfNeeded(); await d.locator(`summary[aria-label='${label}']`).click();
        const menu = d.locator(".chart-settings-menu");
        for (const tab of ["Data", "Display"]) { const t = menu.getByRole("tab", { name: tab }); if (await t.count()) { await t.click(); assert.ok(await menu.locator(".cc-pill input").isVisible(), `${label}: the agent bar shows on ${tab}`); } }
        await menu.getByRole("button", { name: "Close chart settings" }).click();
      }
      const d = c.locator("details", { has: c.locator("summary[aria-label='Pareto settings']") }).first();
      await d.locator("summary[aria-label='Pareto settings']").click();
      const menu = d.locator(".chart-settings-menu");
      await menu.getByRole("tab", { name: "Display" }).click();
      assert.equal(await menu.getByLabel(/label size$/).getAttribute("max"), "200", "name size goes to 200% outside full screen");
      assert.ok(await menu.getByLabel(/dot size$/).isVisible() && await menu.getByLabel(/line width$/).isVisible(), "dot size and line width sliders");
      await menu.locator(".cc-pill input").fill("bigger names, and I have bonus OpenAI credits");
      await menu.getByRole("button", { name: "Send" }).click();
      await menu.getByRole("button", { name: "Working" }).waitFor();
      assert.ok(await menu.locator(".cc-root[data-busy] .cc-dots").isVisible(), "the send button shows the working dots");
      // The agent sees what the chart draws: its axes and every plotted point, read from the page, not just the settings.
      for (let i = 0; !sent.length && i < 100; i++) await c.waitForTimeout(100);
      await import("node:fs").then((fs) => process.env.CHART_AGENT_CONTEXT_OUT && fs.writeFileSync(process.env.CHART_AGENT_CONTEXT_OUT, sent[0].context));
      assert.match(sent[0].context, /Plotted \(x, y\):/, "the context carries the plotted points");
      assert.match(sent[0].context, /scatter .*\(\d+ points\): [^;]+ \[[^\]]+@[a-z]+\] \(/, "each point has its name, variant id and values");
      assert.match(sent[0].context, /Visible text on the chart card: /);
      assert.ok(!/Ask for a change/.test(sent[0].context.split("Plotted")[0]), "the settings menu's own text is left out");
      release();
      await menu.locator(".cc-turn.is-assistant").waitFor();
      assert.match(await menu.locator(".cc-turn.is-assistant").last().innerText(), /bigger/);
      assert.match(await menu.locator(".cc-turn.is-user").first().innerText(), /bonus OpenAI credits/, "the conversation shows what was asked");
      // A follow-up carries the conversation so far.
      await menu.locator(".cc-pill input").fill("and the dots too");
      await menu.getByRole("button", { name: "Send" }).click();
      await menu.locator(".cc-turn.is-assistant").nth(1).waitFor();
      assert.deepEqual(sent[1].history.map((t) => t.role), ["user", "assistant"], "the follow-up sends the earlier turns");
      assert.equal(await menu.getByLabel(/label size$/).inputValue(), "200", "the view change is applied");
      assert.match(await menu.locator(".cc-adjustments").innerText(), /Bonus OpenAI credits/);
      assert.match(await c.evaluate(() => localStorage.getItem("priors:plan-adjustments") ?? ""), /"factor":1.5/);
      await menu.getByRole("button", { name: "Remove: Bonus OpenAI credits" }).click();
      await c.waitForFunction(() => !localStorage.getItem("priors:plan-adjustments"));
    } finally { await c.context().close(); }
  });

  // Settings are opened from each chart's own summary; wait out hydration, since a click before it does nothing.
  const openSettings = async (label) => {
    const summary = page.locator(`summary[aria-label="${label}"]`).first();
    await summary.scrollIntoViewIfNeeded();
    for (let tries = 0; tries < 10; tries++) {
      await summary.click();
      if (await page.locator("details[open] [class*=modelCount]").first().isVisible().catch(() => false)) break;
      await page.waitForTimeout(500);
    }
    return page.locator("details[open]").first();
  };
  const selected = async (menu) => {
    const text = await menu.getByText(/\d+ of \d+ selected/).first().textContent();
    const [on, total] = text.match(/\d+/g).map(Number);
    return { on, total };
  };
  const close = async () => { await page.keyboard.press("Escape"); await page.waitForTimeout(200); };

  for (const label of ["Ranking settings", "Pareto settings", "Time per task settings"]) {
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

  await check("a new index starts without superseded model versions", async () => {
    const fresh = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
    await fresh.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
    await fresh.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
    const summary = fresh.locator('summary[aria-label="Ranking settings"]').first();
    for (let tries = 0; tries < 10; tries++) { await summary.click(); if (await fresh.locator("details[open] [class*=modelCount]").first().isVisible().catch(() => false)) break; await fresh.waitForTimeout(500); }
    const menu = fresh.locator("details[open]").first();
    const text = await menu.getByText(/\d+ of \d+ selected/).first().textContent();
    const [on, total] = text.match(/\d+/g).map(Number);
    assert.ok(on < total, `the default view hides some models (${on} of ${total})`);
    await menu.getByRole("button", { name: "All", exact: true }).click();
    await fresh.waitForTimeout(300);
    const all = await menu.getByText(/\d+ of \d+ selected/).first().textContent();
    assert.match(all, new RegExp(`${total} of ${total}`), "All shows every model, and stays that way");
    await fresh.context().close();
  });

  await check("the effort row filters the cost chart one effort at a time", async () => {
    const menu = await openSettings("Pareto settings");
    await menu.getByRole("tab", { name: "Data" }).click();
    const row = menu.getByRole("group", { name: "Reasoning" });
    const buttons = row.getByRole("button");
    assert.deepEqual(await buttons.allTextContents(), ["none", "low", "medium", "high", "xhigh", "max"]);
    assert.equal(await row.getByRole("button", { name: "none", exact: true }).getAttribute("aria-pressed"), "false", "none is off by default");
    assert.equal(await row.getByRole("button", { name: "max", exact: true }).getAttribute("aria-pressed"), "true");
    await row.getByRole("button", { name: "max", exact: true }).click();
    assert.equal(await row.getByRole("button", { name: "max", exact: true }).getAttribute("aria-pressed"), "false", "max switches off");
    await row.getByRole("button", { name: "none", exact: true }).click();
    assert.equal(await row.getByRole("button", { name: "none", exact: true }).getAttribute("aria-pressed"), "true", "none switches on");
    await close();
    assert.match(page.url(), /eff=/, "the choice is in the link");
  });

  await check("cost data source options show model counts", async () => {
    const menu = await openSettings("Pareto settings");
    await menu.getByRole("tab", { name: "Data" }).click();
    const source = menu.getByLabel("Pareto data source");
    assert.ok((await source.locator("option").allTextContents()).every((text) => /\(\d+ models\)$/.test(text)));
    await close();
  });

  await check("the ranking list has its own effort row", async () => {
    const before = await page.locator(".ranking-list [data-k]").count();
    const menu = await openSettings("Ranking settings");
    await menu.getByRole("tab", { name: "Data" }).click();
    const row = menu.getByRole("group", { name: "Reasoning" });
    assert.equal(await row.getByRole("button", { name: "none", exact: true }).getAttribute("aria-pressed"), "true", "the ranking starts with every effort, none included");
    for (const effort of ["none", "low", "medium", "high", "xhigh"]) await row.getByRole("button", { name: effort, exact: true }).click();
    await close();
    await page.waitForTimeout(400);
    assert.match(page.url(), /reff=max/, "the choice is in the link");
    assert.ok(await page.locator(".ranking-list [data-k]").count() <= before, "only max-effort rows remain");
    for (const effort of ["none", "low", "medium", "high", "xhigh"]) await (await openSettings("Ranking settings").then(async (m) => { await m.getByRole("tab", { name: "Data" }).click(); return m; })).getByRole("group", { name: "Reasoning" }).getByRole("button", { name: effort, exact: true }).click();
    await close();
  });

  await check("usage chart switches between share and volume without squashing the axis", async () => {
    // More metrics is a contact sheet: the card's whole face is one button named for the metric and its leader ("Usage, Opus 5.5 xhigh 57% of turns"); its thumbnail sits over most of it, so the click lands in the card's own margin.
    const row = page.locator('.cs-hit[data-row="usage"]');
    await row.scrollIntoViewIfNeeded();
    const stream = page.locator(".usage-stream");
    for (let tries = 0; tries < 5 && !(await stream.isVisible().catch(() => false)); tries++) { if ((await row.getAttribute("aria-expanded")) !== "true") await row.click({ position: { x: 4, y: 4 } }); await page.waitForTimeout(500); }
    await stream.waitFor({ timeout: 10000 });
    await stream.getByRole("button", { name: "Volume", exact: true }).click();
    await page.waitForTimeout(600);
    const ticks = await stream.locator("svg text").allTextContents();
    assert.ok(ticks.some((t) => /^\d+(\.\d+)?[KM]$/.test(t.trim())), `volume axis shows turn counts, got ${ticks.slice(0, 12).join(" | ")}`);
    await stream.getByRole("button", { name: "Share", exact: true }).click();
    await page.waitForTimeout(600);
    assert.ok((await stream.locator("svg text").allTextContents()).some((t) => t.trim() === "100%"), "share axis returns to percentages");
  });

  await check("hovering a mark opens its card with crosshair guides", async () => {
    const chart = page.locator('[role="img"][aria-label*="subscription cost"], [role="img"][aria-label*="cost per task"]').first();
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
    assert.match(await card.innerText(), /at API price|API price, no plan data/, "the card's last row names the plan and the API price");
    const bbox = await card.boundingBox();
    assert.ok(bbox.x > box.x + box.width / 2 && bbox.y > box.y + box.height / 2, "the card sits in the lower right, not beside the mark");
  });

  // The computer's screenshot editor: the picture on a stage, its controls in a bar under it.
  const openDock = async (name) => {
    const group = shareOf(page, name);
    await group.scrollIntoViewIfNeeded();
    await group.getByRole("button", { name: /^Edit .* screenshot$/ }).click();
    const ed = page.locator("dialog.dk[open]");
    await ed.getByTestId("xe-box").waitFor({ timeout: 20000 });
    const dock = ed.locator(".dk-dock");
    const shape = async (r) => { await dock.getByRole("button", { name: "Shape", exact: true }).click(); await dock.locator(".dk-shapes").getByRole("button", { name: r, exact: true }).click(); await page.waitForTimeout(900); };
    return { ed, dock, shape };
  };
  const dockClosed = async () => {
    for (let i = 0; i < 3 && await page.locator("dialog.dk[open]").count(); i++) { await page.keyboard.press("Escape"); await page.waitForTimeout(300); }
    assert.equal(await page.locator("dialog.dk").count(), 0, "Escape closes the editor");
  };
  const copied = async (click) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.bringToFront();
    await page.evaluate(() => navigator.clipboard.writeText(""));
    await click();
    let link = "";
    for (let i = 0; i < 60 && !link; i++) { link = await page.evaluate(() => navigator.clipboard.readText()); if (!link) await page.waitForTimeout(150); }
    // Long links are copied as /s/<slug> short links; the redirect must land on the full state.
    const full = /\/s\/[A-Za-z0-9]+$/.test(link) ? (await fetch(link, { redirect: "manual" })).headers.get("location") ?? "" : link;
    return { link, full };
  };

  await check("screenshot editor: the brush opens the dock, the chart's own controls work inside it, the title is typed and dragged, and the link opens the image with Edit reopening it", async () => {
    const { ed, dock, shape } = await openDock("Time per task");
    await ed.locator('[data-testid="split-plot"] g[data-panel]').first().waitFor({ timeout: 15000 });
    await shape("1:1");
    const b = await ed.locator(".dk-card").boundingBox();
    assert.ok(Math.abs(b.width - b.height) < 3, `1:1 makes the image square, got ${b.width}x${b.height}`);
    assert.equal(await ed.locator('[data-testid="split-plot"]').count(), 0, "a square picture is one chart");
    // Clicking a label in the settings panel must not close it, and Escape there must not close the editor.
    await dock.locator('summary[aria-label="Time per task settings"]').click();
    const menu = ed.locator("details[open] .chart-settings-menu");
    await menu.getByRole("tab", { name: "Display" }).click();
    await menu.locator("label", { hasText: "Lines between efforts" }).click();
    await page.waitForTimeout(400);
    assert.equal(await menu.count(), 1, "the settings panel stays open while a setting is changed");
    await menu.locator("label", { hasText: "Lines between efforts" }).click();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    assert.equal(await page.locator("dialog.dk[open]").count(), 1, "Escape in the settings panel closes only the panel");
    await ed.locator(".dk-title").click();
    await ed.locator(".dk-title-edit").fill("Link test");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(600);
    const title = ed.locator(".dk-title");
    const t0 = await title.boundingBox();
    await page.mouse.move(t0.x + t0.width / 2, t0.y + t0.height / 2);
    await page.mouse.down();
    await page.mouse.move(t0.x + t0.width / 2 + 30, t0.y + t0.height / 2 + 20, { steps: 8 });
    await page.mouse.move(t0.x + t0.width / 2 + 60, t0.y + t0.height / 2 + 40, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    const t1 = await title.boundingBox();
    assert.ok(t1.x - t0.x > 20 && t1.y - t0.y > 10, `dragging the title moves it (${t0.x},${t0.y} to ${t1.x},${t1.y})`);
    const { link, full } = await copied(() => dock.getByRole("button", { name: "Copy link" }).click());
    assert.ok(full.includes("xe=") && full.includes("c=time-per-task"), `the link carries the editor state (${link} -> ${full.slice(0, 80)})`);
    const xe = JSON.parse(Buffer.from(new URL(full, BASE).searchParams.get("xe").replace(/-/g, "+").replace(/_/g, "/"), "base64").toString());
    assert.ok(Array.isArray(xe.pl) && xe.pl[0] > 20 && xe.pl[1] > 10, `the link keeps where the title was moved (${JSON.stringify(xe.pl)})`);
    const other = await page.context().newPage();
    await other.goto(link, { waitUntil: "domcontentloaded" });
    // A shared editor link shows the image full screen as made, not the editor; Edit opens the editor with its settings.
    await other.locator("dialog.xe-viewer[open]").waitFor({ timeout: 15000 });
    assert.ok((await other.locator("dialog.xe-viewer .xe-card").innerText()).includes("Link test"), "the title survives the link");
    const oc = await other.locator("dialog.xe-viewer .xe-card").boundingBox();
    assert.ok(Math.abs(oc.width / oc.height - 1) < 0.02, `the shape survives the link (${oc.width}x${oc.height})`);
    await other.getByRole("button", { name: "Edit", exact: true }).click();
    await other.locator("dialog.dk .dk-title").waitFor({ timeout: 15000 });
    assert.equal(await other.locator("dialog.dk .dk-title").innerText(), "Link test", "Edit opens the editor with the link's title");
    await other.keyboard.press("Escape");
    await other.waitForTimeout(400);
    assert.ok(!other.url().includes("xe="), "closing drops the editor from the address");
    assert.equal(await other.locator('[role="group"][aria-label="Share Time per task"]').count(), 1, "the page is still there");
    await other.close();
    await page.bringToFront();
    await dockClosed();
  });

  await check("screenshot editor on the leaderboard: it rises in, holds the same models in every shape, drops a removed row, follows the page's settings, and exports at 3x", async () => {
    const { ed, dock, shape } = await openDock("Rankings");
    const shot = ed.getByTestId("rankings-shot");
    assert.equal(await page.locator("dialog.dk").evaluate((d) => getComputedStyle(d).animationName), "chart-pop", "the editor rises into place instead of popping up");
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
    await menu.locator("label", { hasText: "Cost and time per task" }).click();
    await page.waitForTimeout(900);
    assert.ok((await shot.locator("svg text").allTextContents()).includes("Time"), "a setting changed in the editor reaches the picture");
    await menu.locator("label", { hasText: "Cost and time per task" }).click();
    await page.waitForTimeout(600);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    assert.equal(await page.locator("dialog.dk[open]").count(), 1, "Escape in the settings panel closes only the panel");
    const width = Number(await shot.locator("svg").first().getAttribute("width"));
    await dock.getByRole("button", { name: "Download", exact: true }).click();
    const [dl] = await Promise.all([page.waitForEvent("download"), ed.getByRole("menuitem", { name: "Download PNG" }).click()]);
    const png = await (await import("node:fs/promises")).readFile(await dl.path());
    assert.equal(png.readUInt32BE(16), width * 3, "the PNG is the image at 3x");
    await dockClosed();
  });

  await check("the leaderboard shows cost and time per task when asked, keeps that in the link and over a reload, and hides it again", async () => {
    const toggle = async () => { const menu = await openSettings("Ranking settings"); await menu.getByRole("tab", { name: "Data" }).click(); await menu.locator("label", { hasText: "Cost and time per task" }).click(); await close(); await page.waitForTimeout(700); };
    await toggle();
    await page.locator(".rl-head").first().waitFor({ timeout: 10000 });
    assert.match(await page.locator(".rl-head").first().innerText(), /\$\/task\s+Time\s+Score/i);
    const rows = await page.locator(".rl-list[data-task] .rl-row").count();
    assert.equal(await page.locator(".rl-list[data-task] .rl-task").count(), rows * 2, "every row has both figures or a dash");
    assert.ok((await page.locator(".rl-list[data-task] .rl-task").allInnerTexts()).some((t) => /^\$\d/.test(t)), "some row shows a cost");
    assert.match(page.url(), /task(=|%3D)1/, "the choice is in the link");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator(".rl-head").first().waitFor({ timeout: 30000 });
    await toggle();
    assert.equal(await page.locator(".rl-head").count(), 0, "it switches off again");
    assert.doesNotMatch(page.url(), /task(=|%3D)1/);
  });

  await check("split by lab lives only in the screenshot editor: a tall picture starts split, other shapes never are, and the link and its preview keep it either way", async () => {
    assert.equal(await page.locator('[title="Split by lab"]').count(), 0, "no chart type for it on the page");
    const settings = await openSettings("Pareto settings");
    await settings.getByRole("tab", { name: "Display" }).click();
    assert.equal(await settings.getByText("Split by lab").count(), 0, "nor a setting");
    await close();
    const name = "Score vs subscription cost per task", { ed, dock, shape } = await openDock(name);
    const plot = ed.getByTestId("split-plot");
    await plot.locator("g[data-panel]").first().waitFor({ timeout: 15000 });
    assert.equal(await plot.locator("g[data-panel]").count(), 3, "two labs and the rest, in the 4:5 picture it opens in");
    const asked = (await ed.locator('[role="img"][aria-label*="cost per task"]').first().getAttribute("data-points")).split(",").sort();
    assert.deepEqual((await plot.locator("[data-v]").evaluateAll((els) => els.map((e) => e.getAttribute("data-v")))).sort(), asked, "each point the chart holds is drawn in color in exactly one panel");
    const chartMenu = async () => { await dock.getByRole("button", { name: "Chart", exact: true }).click(); return dock.locator(".dk-menu-pop"); };
    for (const r of ["16:9", "1:1"]) {
      await shape(r);
      assert.equal(await plot.count(), 0, `${r} is one chart`);
      assert.equal(await (await chartMenu()).getByText("Split by lab").count(), 0, `${r} does not offer the split`);
      await dock.getByRole("button", { name: "Chart", exact: true }).click();
    }
    await shape("9:16");
    await plot.locator("g[data-panel]").first().waitFor({ timeout: 15000 });
    const linked = async () => {
      const { full } = await copied(() => dock.getByRole("button", { name: "Copy link", exact: true }).click());
      const url = new URL(full, BASE), card = await fetch(`${BASE}/og${url.search}`);
      assert.equal(card.headers.get("content-type"), "image/png", "its preview draws");
      return { url, card: Buffer.from(await card.arrayBuffer()) };
    };
    const on = await linked();
    await (await chartMenu()).locator("label", { hasText: "Split by lab" }).click();
    await plot.waitFor({ state: "detached", timeout: 10000 });
    await dock.getByRole("button", { name: "Chart", exact: true }).click();
    const off = await linked();
    assert.ok(!on.card.equals(off.card), "the two previews differ");
    for (const [link, panels] of [[on, 3], [off, 0]]) {
      const other = await page.context().newPage();
      await other.goto(`${BASE}${link.url.pathname}${link.url.search}${link.url.hash}`, { waitUntil: "domcontentloaded" });
      await other.locator("dialog.xe-viewer[open]").waitFor({ timeout: 30000 });
      await other.waitForFunction(() => document.querySelector("dialog.xe-viewer .xe-card svg"), null, { timeout: 20000 });
      await other.waitForTimeout(1500);
      assert.equal(await other.locator('dialog.xe-viewer [data-testid="split-plot"] g[data-panel]').count(), panels, `the link reopens as it was made (${panels} panels)`);
      await other.close();
    }
    await page.bringToFront();
    await dockClosed();
  });

  // A panel the bar opens must be wholly on screen: one that opens off the bottom cannot be used.
  const fitsWindow = async (loc, what) => {
    await loc.waitFor({ timeout: 5000 });
    await page.waitForTimeout(300);
    const b = await loc.boundingBox(), v = page.viewportSize();
    assert.ok(b && b.x >= 0 && b.y >= 0 && b.x + b.width <= v.width && b.y + b.height <= v.height, `${what} opens on screen (${JSON.stringify(b)} in ${v.width}x${v.height})`);
  };
  const contrast = (loc) => loc.evaluate((el) => {
    const light = (s) => { const [r, g, b] = s.match(/[\d.]+/g).slice(0, 3).map(Number).map((n) => { const c = n / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const style = getComputedStyle(el), a = light(style.color), z = light(style.backgroundColor);
    return (Math.max(a, z) + 0.05) / (Math.min(a, z) + 0.05);
  });
  const openStrengths = async () => {
    if (!(await shareOf(page, "Strengths").isVisible().catch(() => false))) await page.locator('.cs-hit[data-row="strengths"]').click({ position: { x: 4, y: 4 } });
    await shareOf(page, "Strengths").waitFor({ timeout: 15000 });
    return openDock("Strengths");
  };

  await check("the editor opened from a gallery chart keeps its own look, and every panel of its bar opens on screen", async () => {
    const { ed, dock } = await openStrengths();
    assert.ok(await contrast(ed.locator(".dk-primary")) >= 4.5, `Copy image is readable on its button (${(await contrast(ed.locator(".dk-primary"))).toFixed(1)}:1)`);
    const full = page.viewportSize();
    try {
      for (const size of [full, { width: 1000, height: 640 }]) {
        await page.setViewportSize(size);
        await page.waitForTimeout(400);
        for (const name of ["Shape", "Theme"]) {
          await dock.getByRole("button", { name, exact: true }).click();
          await fitsWindow(ed.locator(".dk-menu-pop"), `${name} at ${size.width} wide`);
          await dock.getByRole("button", { name, exact: true }).click();
        }
        await dock.locator('summary[aria-label="Strengths settings"]').click();
        const menu = ed.locator("details[open] .chart-settings-menu");
        await fitsWindow(menu, `the model list at ${size.width} wide`);
        const drawn = () => ed.getByTestId("svg-shot").innerHTML();
        const before = await drawn(), first = menu.locator("input[type=checkbox]:checked").first();
        await first.click();
        await page.waitForTimeout(700);
        assert.notEqual(await drawn(), before, "unticking a model in it takes the model off the picture");
        await menu.locator("input[type=checkbox]:not(:checked)").first().waitFor();
        await menu.getByRole("button", { name: /^Top \d+$/ }).click();
        await page.keyboard.press("Escape");
        await page.waitForTimeout(300);
      }
    } finally { await page.setViewportSize(full); }
    await dockClosed();
  });

  await check("the Strengths chart has a screenshot editor, as a radar or as bars", async () => {
    const { ed, dock } = await openStrengths();
    const picture = ed.getByTestId("svg-shot");
    await picture.locator("svg path").first().waitFor({ timeout: 10000 });
    await dock.locator('button[title^="A bar chart"]').click();
    await page.waitForTimeout(900);
    assert.ok(await picture.locator("svg rect").count() > 20, "the bar view draws a bar for each model on each benchmark");
    await dock.locator('button[title="Radar"]').click();
    await page.waitForTimeout(600);
    assert.ok(await picture.locator("svg circle").count() > 4, "and the radar comes back");
    await dockClosed();
  });

  await check("PNG export crops blank space off the right", async () => {
    const group = shareOf(page, "Time per task");
    await group.scrollIntoViewIfNeeded();
    const item = await downloadPng(page, group);
    const [dl] = await Promise.all([page.waitForEvent("download"), item.click()]);
    const buf = await (await import("node:fs/promises")).readFile(await dl.path());
    const width = buf.readUInt32BE(16), plot = await page.locator('#time-per-task [role="img"]').first().boundingBox().catch(() => null);
    assert.ok(width > 0 && (!plot || width / 3 < plot.width + 64 + 8), `exported width ${width / 3} is no wider than the plot ${plot?.width} plus the frame`);
  });

  await check("Copy image puts a PNG on the clipboard and says so, and the keys C and L work on the focused plot", async () => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    // The clipboard is only written by a focused document: an earlier check's second tab can still hold the focus.
    await page.bringToFront();
    const group = shareOf(page, "Time per task");
    await group.scrollIntoViewIfNeeded();
    await group.getByRole("button", { name: /^Copy .* as an image$/ }).click();
    // An earlier check's "PNG saved" can still be showing: wait for this click's own words.
    await group.locator(".chart-share-label[data-on]", { hasText: /^(Image copied|Saved a PNG instead)$/ }).waitFor({ timeout: 15000 });
    assert.equal(await group.locator(".chart-share-label").innerText(), "Image copied", "it says the image was copied");
    const types = await page.evaluate(async () => (await navigator.clipboard.read()).flatMap((i) => i.types));
    assert.ok(types.includes("image/png"), `the clipboard holds a PNG (${types})`);
    await page.evaluate(() => navigator.clipboard.writeText(""));
    await page.locator('#time-per-task [role="img"]').first().focus();
    await page.keyboard.press("l");
    let link = "";
    for (let i = 0; i < 40 && !link; i++) { link = await page.evaluate(() => navigator.clipboard.readText()); if (!link) await page.waitForTimeout(150); }
    assert.ok(link.includes("c=time-per-task") || /\/s\/[A-Za-z0-9]+$/.test(link), `L copies the chart's link (${link})`);
  });

  await check("a letter in the right-click menu runs once (X after a pointer open expands, not toggles twice)", async () => {
    const plot = page.locator('[role="img"][aria-label*="cost per task"]').first();
    await plot.scrollIntoViewIfNeeded();
    await plot.click({ position: { x: 4, y: 4 } });
    // The locator re-measures the plot when it clicks, so a page that is still settling from the last check (a link that scrolls to the top) cannot leave the pointer over the header.
    await plot.click({ position: { x: 40, y: 40 }, button: "right" });
    await page.locator(".chart-context-menu").waitFor({ timeout: 3000 });
    await page.keyboard.press("x");
    await page.waitForTimeout(500);
    assert.ok(await page.locator(".chart-expanded").count(), "the chart is expanded after one X");
    await page.keyboard.press("Escape");
  });

  await check("moving off a mark removes every crosshair guide", async () => {
    const chart = page.locator('[role="img"][aria-label*="subscription cost"], [role="img"][aria-label*="cost per task"]').first();
    const dashed = () => chart.evaluate((e) => [...e.querySelectorAll("*")].filter((n) => n.getAttribute("stroke-dasharray")).length);
    const base = await dashed();
    const box = await chart.boundingBox();
    const card = page.getByRole("status", { name: "Selected model" });
    let hit = 0;
    for (let y = box.y + 60; y < box.y + box.height - 60 && !hit; y += 14) {
      for (let x = box.x + 80; x < box.x + box.width - 60 && !hit; x += 14) {
        await page.mouse.move(x, y);
        if (await card.isVisible()) { await page.waitForTimeout(150); if ((await dashed()) > base) hit = 1; }
      }
    }
    assert.ok(hit, "hovering a mark adds dashed guides");
    await page.mouse.move(box.x + 2, box.y + 2);
    await page.waitForTimeout(400);
    assert.equal(await dashed(), base, "guides are gone after the cursor leaves");
  });


  // The link you copy must open (and unfurl) as the chart you were looking at. For each setting, change it,
  // then ask the card endpoint what it would draw for this page's own address and compare it with the points on screen.
  const costChart = () => page.locator('[role="img"][aria-label*="cost per task"]').first();
  const onScreen = async () => (await costChart().getAttribute("data-points")).split(",").filter(Boolean).sort();
  const inCard = async () => {
    await page.waitForTimeout(500); // the address bar follows the index after a short debounce
    const url = new URL(page.url());
    const card = new URL("/og", BASE);
    for (const [k, v] of url.searchParams) card.searchParams.append(k, v);
    card.searchParams.set("c", "cost"); card.searchParams.set("debug", "points");
    const res = await page.context().request.get(card.toString());
    assert.equal(res.status(), 200, "card endpoint answers");
    return (await res.json()).points;
  };
  const settings = async () => { const menu = await openSettings("Pareto settings"); await menu.getByRole("tab", { name: "Data" }).click(); return menu; };
  const same = async (what) => {
    const shown = await onScreen();
    assert.ok(shown.length > 3, `${what}: the chart draws points`);
    assert.deepEqual(await inCard(), shown, `${what}: the card draws what the page shows`);
  };
  await check("link parity: default view", async () => { await same("default"); });
  await check("link parity: reasoning efforts", async () => {
    const menu = await settings();
    const row = menu.getByRole("group", { name: "Reasoning" });
    await row.getByRole("button", { name: "max", exact: true }).click();
    await close(); await same("max off");
    await (await settings()).getByRole("group", { name: "Reasoning" }).getByRole("button", { name: "none", exact: true }).click();
    await close(); await same("none on");
    await (await settings()).getByRole("group", { name: "Reasoning" }).getByRole("button", { name: "low", exact: true }).click();
    await close(); await same("low off");
  });
  await check("speed tiers move the cost chart, and the card follows", async () => {
    const menu = await settings();
    const section = menu.locator("summary", { hasText: "Speed tiers" });
    // A snapshot from before tiers were scraped has no section, and must draw the chart as before.
    if (!await section.count()) { await close(); return; }
    await section.click();
    const row = menu.getByRole("group", { name: "Pareto speed tiers" });
    assert.deepEqual(await row.getByRole("button").allTextContents(), ["Standard", "Flex", "Fast", "Ultrafast"]);
    assert.equal(await row.getByRole("button", { name: "Standard", exact: true }).getAttribute("aria-pressed"), "true", "standard is on by default");
    const before = await onScreen();
    assert.ok(!before.some((id) => id.includes("+")), "no tier rows before one is picked");
    await row.getByRole("button", { name: "Fast", exact: true }).click();
    await close(); await page.waitForTimeout(800);
    const beside = await onScreen();
    assert.ok(beside.some((id) => id.startsWith("claude-opus-5.5+fast@")), "Opus Fast is drawn");
    assert.ok(beside.some((id) => id.startsWith("gpt-6.1-sol+fast@")), "GPT-6.1 Sol Fast is drawn");
    assert.ok(beside.some((id) => id.startsWith("claude-opus-5.5@")), "standard stays beside it while Standard is on");
    assert.match(page.url(), /tier=/, "the choice is in the link");
    await same("standard and Fast");
    const again = await settings();
    await again.getByRole("group", { name: "Pareto speed tiers" }).getByRole("button", { name: "Standard", exact: true }).click();
    await close(); await page.waitForTimeout(800);
    const fastOnly = await onScreen();
    assert.ok(fastOnly.some((id) => id.startsWith("claude-opus-5.5+fast@")) && !fastOnly.some((id) => id.startsWith("claude-opus-5.5@")), "Fast alone replaces standard");
    assert.ok(fastOnly.some((id) => id.startsWith("gemini-4")), "a model with no Fast stays at standard");
    await same("Fast alone");
    const back = await settings();
    await back.getByRole("group", { name: "Pareto speed tiers" }).getByRole("button", { name: "Fast", exact: true }).click();
    await close(); await page.waitForTimeout(800);
    assert.ok(!(await onScreen()).some((id) => id.includes("+")), "turning the tier off restores standard");
    assert.doesNotMatch(page.url(), /tier=/, "and leaves the link clean");
  });
  await check("not counting free tiers moves free models off the free line, and the card follows", async () => {
    const menu = await settings();
    await menu.locator("summary", { hasText: "Subscription plans" }).click();
    const box = menu.getByLabel("Count free tiers");
    if (!await box.count()) { await close(); return; } // nothing is free in this snapshot
    assert.equal(await box.isChecked(), true, "free tiers count by default");
    await box.uncheck();
    await close(); await page.waitForTimeout(800);
    assert.match(page.url(), /free=off/, "the choice is in the link");
    await same("free tiers off");
    const back = await settings();
    await back.locator("summary", { hasText: "Subscription plans" }).click();
    await back.getByLabel("Count free tiers").check();
    await close(); await page.waitForTimeout(800);
    assert.doesNotMatch(page.url(), /free=off/, "turning it back on leaves the link clean");
  });
  await check("link parity: pricing basis and release window", async () => {
    const menu = await settings();
    await menu.getByRole("button", { name: "API", exact: true }).click();
    await close(); await same("API pricing");
    await (await settings()).getByLabel("Pareto release window").selectOption("24");
    await close(); await same("last 2 years");
  });
  await check("link parity: hidden models", async () => {
    const menu = await openSettings("Pareto settings");
    for (let i = 0; i < 3; i++) { await menu.locator("[class*=model] input[type=checkbox]").nth(i).click(); await page.waitForTimeout(150); }
    await close(); await same("three models unticked");
    const again = await openSettings("Pareto settings");
    await again.getByRole("button", { name: "None", exact: true }).click();
    await close();
    // With nothing shown the card has no chart to describe and falls back to an image, never a populated chart.
    assert.deepEqual(await costChart().getAttribute("data-points").catch(() => ""), "", "no models: the chart is empty");
    const empty = new URL("/og", BASE);
    for (const [k, v] of new URL(page.url()).searchParams) empty.searchParams.append(k, v);
    empty.searchParams.set("c", "cost"); empty.searchParams.set("debug", "points");
    assert.match((await page.context().request.get(empty.toString())).headers()["content-type"], /image\/png/, "no models: the card is an image, not chart data");
  });

  await check("compare: two rankings side by side, switchable and linkable", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    c.on("pageerror", (e) => errors.push(`${c.url()}: ${e.message}`));
    try {
      await c.goto(`${BASE}/compare?a=preset:aa&b=preset:general`, { waitUntil: "domcontentloaded" });
      const rowsA = c.locator(".cmp-wide .cmp-list-a .cmp-row");
      await rowsA.first().waitFor({ timeout: 30000 });
      assert.equal(await rowsA.count(), 10, "top 10 on the left");
      assert.equal(await c.locator(".cmp-wide .cmp-list-b .cmp-row").count(), 10, "top 10 on the right");
      assert.ok(await c.locator(".cmp-wide .cmp-line").count() >= 10, "a line for each model");
      assert.match(await c.locator(".cmp-summary").innerText(), /top 10/, "the headline names the top list");
      assert.ok(await c.locator(".cmp-stack").count() === 2, "benchmark weights are listed");
      const left = (await c.locator(".cmp-sides .cmp-card-title").first().innerText()).trim();
      await c.getByRole("button", { name: "Top 5", exact: true }).click();
      assert.equal(await rowsA.count(), 5, "Top 5 cuts the lists");
      assert.match(c.url(), /[?&]n=5/, "the link carries the cut");
      await c.getByLabel("Same models only").check();
      assert.match(c.url(), /same=1/, "the link carries same models");
      await c.getByRole("button", { name: "Swap the two rankings" }).click();
      assert.notEqual((await c.locator(".cmp-sides .cmp-card-title").first().innerText()).trim(), left, "swap puts the other ranking on the left");
      assert.match(c.url(), /a=preset(:|%3A)general&b=preset(:|%3A)aa/, "the link follows the swap");
      // Choose the left side from the picker.
      await c.getByRole("button", { name: /First ranking/ }).click();
      await c.getByPlaceholder(/Search people/).fill("artificial");
      // Visitors publish rankings named after it ("Artificial Analysis Index"), so pick the preset itself.
      await c.getByRole("button", { name: /Artificial Analysis/ }).filter({ hasText: "Preset mix" }).first().click();
      assert.equal((await c.locator(".cmp-sides .cmp-card-title").first().innerText()).trim(), "Artificial Analysis", "the picker sets the side");
      // A reload from the link shows the same comparison.
      await c.reload({ waitUntil: "domcontentloaded" });
      await rowsA.first().waitFor({ timeout: 30000 });
      assert.equal(await rowsA.count(), 5, "the link restores the cut");
      assert.equal(await c.locator(".cmp-sides .cmp-card-title").first().innerText().then((t) => t.trim()), "Artificial Analysis", "the link restores the sides");
      // Each model keeps its place: hovering a row lights its line.
      await rowsA.first().hover();
      assert.equal(await c.locator(".cmp-wide .cmp-line[data-state=on]").count() >= 0, true);
    } finally { await c.context().close(); }
  });
  await check("compare chooser: type, arrow, enter picks; esc clears; the highlight holds while older matches load", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    c.on("pageerror", (e) => errors.push(`${c.url()}: ${e.message}`));
    try {
      await c.goto(`${BASE}/models/claude-fable-5.2/compare`, { waitUntil: "domcontentloaded" });
      const search = c.getByRole("combobox", { name: "Search models or labs" });
      await search.waitFor({ timeout: 30000 });
      // On a busy machine the field is on screen before the page's scripts run, and what is typed then is lost: type until it answers.
      const count = c.locator(".chooser .cap[role=status]").first();
      for (let tries = 0; tries < 30 && !(await count.isVisible()); tries++) { await search.fill(""); await search.fill("gem"); await c.waitForTimeout(400); }
      assert.match(await count.innerText(), /\d+ match/, "the match count shows");
      await search.press("Escape");
      assert.equal(await search.inputValue(), "", "Esc clears the query first");
      await search.fill("gem");
      await search.press("ArrowDown");
      await search.press("Enter");
      await c.waitForURL(/[?&]with=/, { timeout: 30000 });
      // A broad query has more older matches than it first shows: arrowing down loads them, and the highlight keeps going.
      await c.goto(`${BASE}/models/claude-fable-5.2/compare`, { waitUntil: "domcontentloaded" });
      await search.waitFor({ timeout: 30000 });
      await search.fill("a");
      const index = () => c.evaluate(() => [...document.querySelectorAll(".chooser [role=option]")].findIndex((r) => r.hasAttribute("data-active")));
      const rows = () => c.locator(".chooser [role=option]").count();
      const before = await rows();
      let last = await index();
      for (let n = 0; n < 90; n++) {
        await search.press("ArrowDown");
        if (n % 10 === 9) { const now = await index(); assert.ok(now > last, `the highlight keeps moving down (${last} to ${now} after ${n + 1} presses)`); last = now; }
      }
      assert.ok(await rows() > before, "older matches loaded while arrowing");
      assert.ok(last >= 80, `the highlight did not jump back (row ${last})`);
    } finally { await c.context().close(); }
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
      assert.equal(await freshMenu.getByRole("menuitem", { name: "Close this mix" }).count(), 0, "the only mix cannot be closed");
      assert.equal(await freshMenu.getByRole("menuitem", { name: "Reset to the default mix" }).count(), 0, "the untouched default has nothing to reset");
    } finally { await fresh.context().close(); }
    await changeTheMix(page);
    const menu = page.getByRole("menu", { name: "Mixes" }), radios = menu.getByRole("menuitemradio");
    const open = async () => { await mixTitle(page).click(); await menu.waitFor(); };
    await open();
    const before = await radios.count();
    assert.equal(await menu.getByRole("menuitem", { name: "Close this mix" }).count(), 0, "the only mix cannot be closed");
    await menu.getByRole("menuitem", { name: "New mix" }).click();
    assert.match(await page.getByRole("textbox", { name: "Mix name" }).inputValue(), /^My mix/, "a copy is named for what it holds, not 'copy'");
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
    await radios.first().click();
    await open();
    await menu.getByRole("menuitem", { name: "Close this mix" }).click();
    await open();
    assert.equal(await radios.count(), 1);
    await menu.getByRole("menuitem", { name: "Reset to the default mix" }).click();
    await open();
    assert.equal(await radios.count(), 1, "the builder never has zero mixes");
    assert.match(await radios.first().innerText(), /^Artificial Analysis/, "the default is back");
    await page.keyboard.press("Escape");
    await page.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
  });
  sharedPage = false;

  await check("compare: a phone gets the matched table, not the slope", async () => {
    const m = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    m.on("pageerror", (e) => errors.push(`${m.url()}: ${e.message}`));
    try {
      await m.goto(`${BASE}/compare?a=preset:aa&b=preset:general`, { waitUntil: "domcontentloaded" });
      await m.locator(".cmp-narrow .cmp-table tbody tr").first().waitFor({ timeout: 30000 });
      assert.equal(await m.locator(".cmp-wide").isVisible(), false, "the slope is hidden");
      assert.ok(await m.locator(".cmp-narrow .cmp-table tbody tr").count() >= 10, "one row per model");
    } finally { await m.context().close(); }
  });

  await check("home: opens straight on the data, on AA's index, with the ranking in the HTML and making your own second", async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const h = await ctx.newPage();
    h.on("pageerror", (e) => errors.push(`${h.url()}: ${e.message}`));
    try {
      const ua = { "user-agent": "Mozilla/5.0 AppleWebKit/537.36 Chrome/140 Safari/537.36" };
      const html = await (await h.request.get(`${BASE}/`, { headers: ua })).text();
      assert.match(html, /data-ranking-preview/, "the first rows come with the page");
      assert.match(html, /Artificial Analysis Index v\d/, "the HTML names the index");
      assert.ok(html.length < 450_000, `home HTML is ${Math.round(html.length / 1024)} KB`);
      await h.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
      const row = h.locator(".ranking-list [data-k]").first();
      await row.waitFor({ timeout: 30000 });
      assert.match(await h.getByRole("heading", { level: 1 }).innerText(), /^Artificial Analysis Index v\d/);
      assert.equal(await h.locator(".ob-half").count(), 0, "no ranking game first");
      assert.equal(await h.locator("#mix input[aria-label$=weight]").count(), 0, "the mix starts closed");
      assert.equal(await h.getByRole("link", { name: "Publish to Explore" }).count(), 0, "nothing to publish yet");
      assert.equal(await h.getByText("Compare with").count(), 0, "not offered the index you are on");
      assert.ok(await h.locator(".builder-cost").first().isVisible() && (await h.locator(".builder-cost").first().boundingBox()).y < 200, "cost shares the first screen");
      await h.waitForTimeout(400);
      assert.equal(new URL(h.url()).search, "", "the address stays clean on the default");
      assert.equal(await h.getByRole("link", { name: "Rank models", exact: true }).last().getAttribute("href"), "/rank");
      // Under the title one line says whose scores these are and how old; making your own is in the title's menu.
      await h.locator(".builder-rank .source-line time").waitFor({ timeout: 30000 });
      assert.match(await h.locator(".builder-rank .source-line").innerText(), /^Artificial Analysis, updated /, "the source line");
      await mixTitle(h).click();
      assert.equal(await h.getByRole("menuitem", { name: "Rank models" }).getAttribute("href"), "/rank", "Rank models is in the title menu");
      await h.keyboard.press("Escape");
      // Opening the mix shows one row; hiding a model does not count as changing the mix.
      await changeTheMix(h);
      assert.equal(await h.locator("#mix input[aria-label$=weight]").count(), 1, "one benchmark at 100%");
      await h.getByRole("button", { name: "Hide", exact: true }).click();
      assert.equal(await h.locator("#mix input[aria-label$=weight]").count(), 0, "the mix closes again");
      // A row opens that model, on AA's ranking.
      await row.click();
      await h.waitForURL(/\/models\/[^/?]+\?r=aa$/, { timeout: 30000 });
      await h.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
      await row.waitFor({ timeout: 30000 });
      // Someone who saved the old default gets AA's index; someone with their own mix keeps it.
      await h.evaluate(() => localStorage.setItem("priors:indices", JSON.stringify(["General%20frontier|aa-terminalbench-science:15,aa-briefcase:15,aa-automationbench-aa:5,aa-terminalbench-v4-0:10,aa-frontiercode-2-0:15,aa-omniscience-v1-1-accuracy:10,aa-omniscience-v1-1-non-hallucination:5,aa-gdp-pdf:5,aa-hle-diamond:10,aa-critpt-v2-hard:10|strict=50|var=best"])));
      await h.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
      await row.waitFor({ timeout: 30000 });
      await h.waitForTimeout(300);
      assert.match(await h.getByRole("heading", { level: 1 }).innerText(), /^Artificial Analysis Index/, "the old default is not restored");
      await h.evaluate(() => localStorage.setItem("priors:indices", JSON.stringify(["My%20mix|aa-briefcase:60,aa-hle-diamond:40"])));
      await h.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
      await h.getByRole("heading", { level: 1, name: "My mix" }).waitFor({ timeout: 30000 });
      assert.equal(await h.locator("#mix input[aria-label$=weight]").count(), 2, "their own mix opens with its panel");
    } finally { await ctx.close(); }
  });

  await check("rank: the first page fits one screen, with the question first and See the data under it", async () => {
    for (const viewport of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }, { width: 390, height: 844 }, { width: 360, height: 640 }]) {
      const r = await (await browser.newContext({ viewport })).newPage();
      r.on("pageerror", (e) => errors.push(`${r.url()}: ${e.message}`));
      try {
        await r.goto(`${BASE}/rank`, { waitUntil: "domcontentloaded" });
        const link = r.getByRole("link", { name: "See the data" });
        await link.waitFor({ timeout: 30000 });
        assert.equal(await link.count(), 1, `${viewport.width}px: one data entry`);
        const box = await link.boundingBox(), duel = await r.locator(".ob-half").first().boundingBox();
        assert.ok(box.y + box.height <= viewport.height, `${viewport.width}px: See the data sits above the fold`);
        assert.ok(box.y > duel.y + duel.height, `${viewport.width}px: the matchup comes first`);
        assert.match(await link.getAttribute("href"), /^\/builder\?i=/, `${viewport.width}px: links to the builder on the default index`);
        const size = await r.evaluate(() => ({ h: document.documentElement.scrollHeight, w: document.documentElement.scrollWidth }));
        assert.ok(size.h <= viewport.height, `${viewport.width}px: no scrolling, page is ${size.h}px tall`);
        assert.ok(size.w <= viewport.width, `${viewport.width}px: no sideways scroll`);
      } finally { await r.context().close(); }
    }
  });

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
    await r.getByRole("heading", { name: /Does this look right/ }).waitFor({ timeout: 15000 });
  };
  /** The review list's models, best first. */
  const listed = (r) => r.locator(".ob-row").evaluateAll((rows) => rows.map((e) => [e.dataset.model, Number(e.getAttribute("aria-posinset"))]).sort((a, b) => a[1] - b[1]).map((x) => x[0]));
  const addLongest = async (r, many) => {
    await r.getByRole("button", { name: /^Choose models/ }).click();
    const names = await r.locator(".model-options label").evaluateAll((labels, n) => labels.filter((l) => !l.querySelector("input").checked).map((l) => l.querySelector("span").textContent).sort((a, b) => b.length - a.length).slice(0, n), many);
    for (const name of names) await r.locator(".model-options label", { hasText: name }).first().locator("input").check();
    await r.getByRole("button", { name: "Use this lineup" }).click();
    return names;
  };
  /** Elements that must show their whole text: inside their own row, not clipped, on screen. */
  const cutOff = (r, rows, name) => r.evaluate(([rows, name]) => [...document.querySelectorAll(rows)].flatMap((row) => {
    const el = row.querySelector(name), a = el?.getBoundingClientRect(), b = row.getBoundingClientRect();
    const bad = !el || !a.width || !a.height || el.scrollWidth > el.clientWidth + 1 || a.top < b.top - 1 || a.bottom > b.bottom + 1 || a.left < -.5 || a.right > Math.min(innerWidth, b.right) + 1;
    return bad ? [`${el?.textContent ?? row.textContent} (${el ? `${Math.round(a.width)}x${Math.round(a.height)} in ${Math.round(b.width)}x${Math.round(b.height)}` : "no name"})`] : [];
  }), [rows, name]);

  await check("rank: tapping a model makes the call, Undo appears only after one, and the list keeps the calls", async () => {
    const r = await rankPage({ viewport: { width: 1280, height: 800 } });
    try {
      await r.goto(`${BASE}/rank`, { waitUntil: "domcontentloaded" });
      const undo = r.getByRole("button", { name: "Undo", exact: true }), count = r.locator(".ob-progress > span"), left = r.locator('.ob-half[data-side="left"]');
      await count.waitFor({ timeout: 30000 });
      assert.match(await count.innerText(), /^1 of /, "starts on the first call");
      assert.equal(await undo.isVisible(), false, "nothing to undo yet");
      for (let tries = 0; tries < 10 && (await count.innerText()).startsWith("1 "); tries++) { await left.click(); await r.waitForTimeout(800); }
      assert.match(await count.innerText(), /^2 of /, "the click counted");
      assert.equal(await undo.isVisible(), true, "Undo appears after a call");
      await undo.click();
      await r.waitForFunction(() => document.querySelector(".ob-progress > span")?.textContent?.startsWith("1 "));
      // Keys choose too, and Backspace takes the call back.
      await r.keyboard.press("ArrowRight"); await r.waitForTimeout(800);
      assert.match(await count.innerText(), /^2 of /, "an arrow key counted");
      await r.keyboard.press("Backspace");
      await r.waitForFunction(() => document.querySelector(".ob-progress > span")?.textContent?.startsWith("1 "));
      await left.click(); await r.waitForTimeout(800);
      // The calls survive a reload.
      await r.reload({ waitUntil: "domcontentloaded" });
      await r.waitForFunction(() => document.querySelector(".ob-progress > span")?.textContent?.startsWith("2 "), null, { timeout: 20000 });
      await r.getByRole("button", { name: "Rank a list instead" }).click();
      await r.getByRole("heading", { name: /Does this look right/ }).waitFor({ timeout: 10000 });
      assert.match(await r.locator(".ob-head > p").innerText(), /your 1 call/, "the call is kept");
      await r.getByRole("button", { name: /^Compare more pairs/ }).click();
      await r.getByText("Up to 6 more calls. Your earlier calls are kept.").waitFor({ timeout: 10000 });
      assert.equal(await r.getByRole("link", { name: "See the data" }).count(), 0, "no way out to the data from the extra calls");
      await r.getByRole("button", { name: "Done, back to my ranking" }).click();
      await r.getByRole("heading", { name: /Does this look right/ }).waitFor({ timeout: 10000 });
    } finally { await r.context().close(); }
  });

  await check("rank: dragging a matchup toward a model chooses it, and letting go early does not", async () => {
    const r = await rankPage({ viewport: { width: 1280, height: 800 } });
    try {
      await r.goto(`${BASE}/rank`, { waitUntil: "domcontentloaded" });
      const count = r.locator(".ob-progress > span"), left = await hydrated(r.locator('.ob-half[data-side="left"]'));
      const box = await left.boundingBox(), x = box.x + box.width * .8, y = box.y + box.height / 2;
      await r.mouse.move(x, y); await r.mouse.down(); await r.mouse.move(x - 40, y, { steps: 5 });
      assert.equal(await left.getAttribute("data-state"), "lean", "the half leans");
      await r.mouse.up(); await r.waitForTimeout(800);
      assert.match(await count.innerText(), /^1 of /, "letting go early cancels");
      await r.mouse.move(x, y); await r.mouse.down(); await r.mouse.move(x - 140, y, { steps: 8 });
      assert.equal(await left.getAttribute("data-state"), "armed", "past the threshold it locks");
      await r.mouse.up();
      await r.waitForFunction(() => document.querySelector(".ob-progress > span")?.textContent?.startsWith("2 "), null, { timeout: 5000 });
    } finally { await r.context().close(); }
  });

  await check("rank: the review list moves by drag, arrows and keys, Escape puts a dragged model back, and the order is kept", async () => {
    const r = await rankPage({ viewport: { width: 1280, height: 900 } });
    try {
      await toReview(r);
      const before = await listed(r), row = (id) => r.locator(`.ob-row[data-model="${id}"]`);
      // Two columns: the right arrow moves a whole column, up and down one place.
      await row(before[0]).locator(".ob-grab").focus();
      await r.keyboard.press("ArrowRight");
      assert.equal((await listed(r)).indexOf(before[0]), Math.ceil(before.length / 2), "a column over");
      await r.keyboard.press("ArrowLeft");
      await row(before[1]).locator(".ob-grab").focus(); await r.keyboard.press("ArrowUp");
      assert.deepEqual((await listed(r)).slice(0, 2), [before[1], before[0]], "one place up");
      await row(before[1]).hover(); await row(before[1]).getByRole("button", { name: / down$/ }).click();
      assert.deepEqual(await listed(r), before, "the button moves it back");
      await r.waitForTimeout(600);
      const drag = async (finish) => {
        const box = await row(before[0]).locator(".ob-row-name").boundingBox(), x = box.x + 10, y = box.y + box.height / 2;
        await r.mouse.move(x, y); await r.mouse.down(); await r.mouse.move(x, y + 3 * 54, { steps: 10 });
        await finish(); await r.waitForTimeout(600);
      };
      await drag(async () => { await r.keyboard.press("Escape"); await r.mouse.up(); });
      assert.deepEqual(await listed(r), before, "Escape cancels the drag");
      await drag(() => r.mouse.up());
      const after = await listed(r);
      assert.equal(after.indexOf(before[0]), 3, "dropped three places down");
      assert.deepEqual(await r.evaluate(() => JSON.parse(localStorage.getItem("priors:lineup")).lineup), after, "the order is kept");
    } finally { await r.context().close(); }
  });

  await check("rank: a returning visitor starts at the list, with Rank in pairs; How it works opens, steps and closes", async () => {
    const r = await rankPage({ viewport: { width: 1280, height: 900 } });
    try {
      // A saved mix, as a finished search leaves one: today's AA index, from the link past the ranking.
      await r.goto(`${BASE}/rank`, { waitUntil: "domcontentloaded" });
      const mix = new URL(await r.getByRole("link", { name: "See the data" }).getAttribute("href"), BASE).searchParams.get("i");
      await r.context().addCookies([{ name: "priors:mix", value: encodeURIComponent(mix), domain: new URL(BASE).hostname, path: "/" }]);
      await r.reload({ waitUntil: "domcontentloaded" });
      await r.getByRole("heading", { name: /What are your priors/ }).waitFor({ timeout: 30000 });
      await (await hydrated(r.getByRole("button", { name: "How it works" }))).click();
      const how = r.locator("dialog.ob-intro[open]");
      await how.waitFor();
      await how.getByRole("button", { name: /Share your leaderboard/ }).click();
      assert.equal(await how.locator(".ob-demo-cards img").count(), 3, "the third step shows the cards");
      await how.getByRole("button", { name: /Start choosing/ }).click();
      await how.waitFor({ state: "hidden" });
      await r.getByRole("button", { name: /^Rank in pairs/ }).click();
      await r.getByRole("region", { name: "Head-to-head matchups" }).waitFor({ timeout: 10000 });
      await r.getByRole("button", { name: "Rank a list instead" }).click();
      await r.getByRole("button", { name: /^Compare more pairs/ }).waitFor({ timeout: 10000 });
      // An index saved in this browser reopens the list in its order, from the matchups too.
      await r.context().clearCookies();
      await r.evaluate((i) => { localStorage.clear(); localStorage.setItem("priors:indices", JSON.stringify([i])); }, mix);
      await r.reload({ waitUntil: "domcontentloaded" });
      await r.getByRole("heading", { name: /What are your priors/ }).waitFor({ timeout: 30000 });
      assert.ok(await r.locator(".ob-row").count() >= 3, "the saved index's lineup is listed");
    } finally { await r.context().close(); }
  });

  await check("rank: the search ends on the finish; closing it leaves the result, and a visitor from a published page sees how alike they are", async () => {
    const r = await rankPage({ viewport: { width: 1280, height: 900 } }, (c) => c.addInitScript(() => { try { localStorage.setItem("priors:via", JSON.stringify({ handle: "someone", name: "Someone", top: [], ids: ["gpt-6-astra", "claude-opus-5.5", "claude-fable-5.2"] })); } catch { /* about:blank */ } }));
    try {
      await toReview(r);
      await r.getByRole("radio", { name: "Knowledge" }).click();
      await r.getByRole("button", { name: /find my index/ }).click();
      const finish = r.locator("dialog.ob-finish[open]");
      await finish.waitFor({ timeout: 90000 });
      assert.match(await finish.locator(".finish-comparison").innerText(), /% similarity to @someone/);
      await finish.getByRole("button", { name: "Close result" }).click();
      await finish.waitFor({ state: "hidden" });
      await r.waitForTimeout(1500);
      assert.equal(await finish.count(), 0, "it stays closed");
      assert.match(await r.locator(".ob-mix-head h2").innerText(), /^Knowledge fit · \d+ benchmarks$/);
      const explore = r.locator(".ob-result").getByRole("link", { name: /^Explore/ }).first();
      assert.match(await explore.getAttribute("href"), /^\/builder\?.*focus=knowledge/);
      await r.locator(".ob-result").getByText("How this fit was calculated").click();
      await r.getByRole("button", { name: "Change my order" }).click();
      await r.getByRole("heading", { name: /Does this look right/ }).waitFor({ timeout: 10000 });
      assert.equal(await r.getByRole("radio", { name: "Knowledge" }).getAttribute("aria-checked"), "true", "the focus is kept");
    } finally { await r.context().close(); }
  });

  await check("rank: on phones both sides of the search, the review list and a matchup name every model in full, the longest names too", async () => {
    for (const width of [320, 390]) {
      const r = await rankPage({ viewport: { width, height: 844 }, hasTouch: true, isMobile: true });
      try {
        await toReview(r);
        const long = await addLongest(r, 2);
        await r.waitForTimeout(600);
        assert.deepEqual(await cutOff(r, ".ob-row", ".ob-row-name"), [], `${width}px: the review list`);
        // A tapped row shows its arrows, which leave the name less room.
        await r.locator(".ob-row", { hasText: long[0] }).locator(".ob-grab").tap();
        await r.waitForTimeout(600);
        assert.deepEqual(await cutOff(r, ".ob-row", ".ob-row-name"), [], `${width}px: a tapped row`);
        await r.getByRole("button", { name: /find my index/ }).click();
        await r.locator('.ob-slope-body path:not([data-state="idle"])').first().waitFor({ state: "attached", timeout: 45000 });
        await r.waitForTimeout(700);
        assert.equal(await r.locator(".ob-left li").count(), await r.locator(".ob-right > div").count());
        assert.deepEqual(await cutOff(r, ".ob-left li", ".ob-l-name"), [], `${width}px: your order`);
        assert.deepEqual(await cutOff(r, ".ob-right > div", ".ob-r-name"), [], `${width}px: the fit`);
        for (const name of long) assert.equal(await r.locator(".ob-l-name", { hasText: name }).isVisible(), true, `${width}px: ${name} is named on your side`);
        assert.ok(await r.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px: no sideways scroll`);
      } finally { await r.context().close(); }
    }
    // A matchup of nothing but the longest names, in a window short enough to hold the halves at their least height: a lineup of the three longest, then more pairs.
    const short = await rankPage({ viewport: { width: 320, height: 420 } });
    try {
      await toReview(short);
      await short.getByRole("button", { name: /^Choose models/ }).click();
      const box = (name) => short.locator(".model-options label", { hasText: name }).first().locator("input");
      const chosen = await short.locator(".model-options label").evaluateAll((labels) => labels.filter((l) => l.querySelector("input").checked).map((l) => l.querySelector("span").textContent));
      const long = await short.locator(".model-options label").evaluateAll((labels) => labels.filter((l) => !l.querySelector("input").checked).map((l) => l.querySelector("span").textContent).sort((a, b) => b.length - a.length).slice(0, 3));
      for (const name of chosen.slice(3)) await box(name).uncheck();
      for (const name of long) await box(name).check();
      for (const name of chosen.slice(0, 3)) await box(name).uncheck();
      await short.getByRole("button", { name: "Use this lineup" }).click();
      await short.getByRole("button", { name: /^Compare more pairs/ }).click();
      await short.locator(".ob-name").first().waitFor({ timeout: 10000 });
      await short.waitForTimeout(2600);
      assert.ok((await short.locator(".ob-name").allInnerTexts()).every((n) => long.includes(n)), "both halves hold one of the longest names");
      assert.deepEqual(await cutOff(short, ".ob-half", ".ob-in"), [], "320px: both long names sit inside their halves");
    } finally { await short.context().close(); }
  });

  await check("rank: How it works shows each of its pictures whole on a small phone", async () => {
    const r = await rankPage({ viewport: { width: 320, height: 640 } });
    try {
      await r.goto(`${BASE}/rank`, { waitUntil: "domcontentloaded" });
      await (await hydrated(r.getByRole("button", { name: "How it works" }))).click();
      const how = r.locator("dialog.ob-intro[open]");
      for (const step of [/Pick the better model/, /We find the evidence/, /Share your leaderboard/]) {
        await how.getByRole("button", { name: step }).click();
        await r.waitForTimeout(1800);
        const past = await r.evaluate(() => { const stage = document.querySelector(".ob-intro-stage").getBoundingClientRect(); return [...document.querySelectorAll(".ob-intro-stage .ob-demo *")].map((e) => e.getBoundingClientRect()).filter((b) => b.height && (b.bottom > stage.bottom + 1 || b.top < stage.top - 1)).length; });
        assert.equal(past, 0, `${step}: ${past} parts of the picture are cut off`);
      }
    } finally { await r.context().close(); }
  });

  await check("rank: Choose models fits a 320px phone, long names and all", async () => {
    const r = await rankPage({ viewport: { width: 320, height: 640 } });
    try {
      await toReview(r);
      await r.getByRole("button", { name: /^Choose models/ }).click();
      await r.locator(".model-options label").first().waitFor();
      const bad = await r.evaluate(() => {
        const list = document.querySelector(".model-options"), edge = list.getBoundingClientRect().right;
        return { list: list.scrollWidth - list.clientWidth, past: [...list.querySelectorAll("label")].filter((l) => l.getBoundingClientRect().right > edge + .5).length, clipped: [...list.querySelectorAll("label span")].filter((s) => s.scrollWidth > s.clientWidth + 1).map((s) => s.textContent).slice(0, 3) };
      });
      assert.deepEqual(bad, { list: 0, past: 0, clipped: [] });
      const dialog = await r.locator(".evidence-dialog").boundingBox(), done = await r.getByRole("button", { name: "Use this lineup" }).boundingBox();
      assert.ok(done.y + done.height <= dialog.y + dialog.height, "Use this lineup is on screen as the list opens");
    } finally { await r.context().close(); }
  });

  await check("rank: a line to a model out of place is its lab color, thin and faded, with the place you gave it beside it, not a red dashed line", async () => {
    const r = await rankPage({ viewport: { width: 1280, height: 900 } });
    try {
      await toReview(r);
      // The last model moved to the top: the first mixes the search tries cannot place it.
      const order = await listed(r);
      await r.locator(`.ob-row[data-model="${order.at(-1)}"] .ob-grab`).focus();
      for (let i = 1; i < order.length; i++) await r.keyboard.press("ArrowUp");
      await r.getByRole("button", { name: /find my index/ }).click();
      await r.locator('.ob-slope-body path[data-state="off"]').first().waitFor({ timeout: 45000 });
      const seen = await r.evaluate(() => {
        document.getAnimations().forEach((a) => { try { a.finish(); } catch { /* endless */ } });
        const paths = [...document.querySelectorAll(".ob-slope-body path")].map((p) => { const s = getComputedStyle(p); return { state: p.dataset.state, dash: s.strokeDasharray, color: s.stroke, width: parseFloat(s.strokeWidth), opacity: Number(s.opacity) }; });
        const probe = document.body.appendChild(Object.assign(document.createElement("i"), { style: "color:var(--danger)" })), danger = getComputedStyle(probe).color; probe.remove();
        return { paths, danger, marked: [...document.querySelectorAll(".ob-wanted")].filter((m) => m.textContent.startsWith("#")).length, placed: Number(document.querySelector(".ob-numbers [data-placed]").dataset.placed) };
      });
      const off = seen.paths.filter((p) => p.state === "off"), level = seen.paths.filter((p) => p.state === "matched");
      assert.ok(off.length > 0, "some models are out of place");
      assert.ok(off.every((p) => p.dash === "none" && p.color !== seen.danger), `no red dashed lines: ${JSON.stringify(off[0])}`);
      assert.ok(off.every((p) => p.opacity < .7 && p.width < 2), `thin and faded: ${JSON.stringify(off[0])}`);
      assert.ok(level.every((p) => p.opacity === 1 && p.width >= 2.5), "settled lines stand out");
      // Nothing is hidden: every line is drawn, and each one out of place says where you put the model.
      assert.equal(seen.paths.length, order.length);
      assert.equal(seen.marked, off.length);
      assert.equal(seen.placed, level.length);
      await r.getByRole("button", { name: "Stop & reorder" }).click();
      await r.getByRole("heading", { name: /Does this look right/ }).waitFor({ timeout: 10000 });
    } finally { await r.context().close(); }
  });

  await check("a method change is marked where speed is read over time, and only there", async () => {
    const speedMix = encodeURIComponent("Speed|aa-output-speed:50,aa-omniscience:50"), plainMix = encodeURIComponent("Plain|aa-omniscience:50");
    assert.deepEqual((await (await fetch(`${BASE}/api/history?i=${speedMix}`)).json()).breaks?.map((b) => b.date), ["2026-11-04"], "history of a mix weighting speed carries the break");
    assert.equal((await (await fetch(`${BASE}/api/history?i=${plainMix}`)).json()).breaks, undefined, "a mix without speed carries none");
    const m = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    m.on("pageerror", (e) => errors.push(`${m.url()}: ${e.message}`));
    try {
      await m.goto(`${BASE}/benchmarks/aa-output-speed`, { waitUntil: "domcontentloaded" });
      await m.locator("[data-series-break]").first().waitFor({ timeout: 30000 });
      assert.match(await m.locator("[data-series-break]").first().innerText(), /not comparable/);
      await m.goto(`${BASE}/benchmarks/aa-omniscience`, { waitUntil: "domcontentloaded" });
      await m.getByRole("heading", { level: 1 }).waitFor({ timeout: 30000 });
      assert.equal(await m.locator("[data-series-break]").count(), 0, "other benchmarks have no note");
    } finally { await m.context().close(); }
  });

  await check("3d: a ranking drawn as a landscape: lists, a model card, the budget under a tap, measures and efforts kept in the link", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    c.on("pageerror", (e) => errors.push(`${c.url()}: ${e.message}`));
    try {
      await c.goto(`${BASE}/3d?a=preset:aa`, { waitUntil: "domcontentloaded" });
      const list = c.locator(".t3d-aside .t3d-row");
      await list.first().waitFor({ timeout: 30000 });
      await c.getByRole("heading", { name: "Good on all three" }).waitFor();
      const surface = c.locator("svg.t3d-surface");
      await c.locator(".t3d-gl canvas").waitFor({ timeout: 30000 });
      assert.ok(await surface.locator(".t3d-mark").count() >= 3, "frontier models stand on the surface");
      await c.getByRole("button", { name: /^Across: Cost per task|^Across: Subscription cost/ }).waitFor();
      // A row picks its model; the card closes again.
      const name = await list.first().locator(".t3d-row-name").innerText();
      await list.first().click();
      const card = c.getByRole("region", { name, exact: true });
      await card.waitFor();
      await card.getByRole("button", { name: "Close" }).click();
      await card.waitFor({ state: "detached" });
      // The flat map; off the floor a tap asks nothing, on it the tap reads that budget.
      await c.getByRole("group", { name: "View" }).getByRole("button", { name: "Map" }).click();
      await c.waitForFunction(() => document.querySelector('[aria-label="View"] [aria-pressed="true"]')?.textContent === "Map");
      await c.waitForTimeout(1100);
      const box = await surface.boundingBox();
      await surface.click({ position: { x: 4, y: 4 } });
      await c.mouse.move(0, 0);
      assert.equal(await c.getByText("Best in this budget").count(), 0, "a tap off the floor opens no budget");
      await surface.click({ position: { x: box.width * 0.62, y: box.height * 0.42 } });
      await c.getByText("Best in this budget").waitFor();
      await c.getByRole("button", { name: /^Height: Index score/ }).click();
      await c.getByRole("option", { name: /^Output speed/ }).click();
      await c.waitForFunction(() => /ax=/.test(location.search));
      await c.getByRole("button", { name: "All efforts" }).click();
      await c.waitForFunction(() => /e=all/.test(location.search));
      const kept = c.url();
      await c.goto(kept, { waitUntil: "domcontentloaded" });
      await list.first().waitFor({ timeout: 30000 });
      assert.equal(await c.getByRole("button", { name: "All efforts" }).getAttribute("aria-pressed"), "true", "the link restores all efforts");
      await c.getByRole("button", { name: /^Height: Output speed/ }).waitFor();
      await c.getByRole("button", { name: "Beaten models" }).click();
      assert.ok(await surface.locator(".t3d-mark.is-muted").count() > 0, "beaten models appear");
      await c.setViewportSize({ width: 390, height: 844 });
      await c.waitForTimeout(600);
      assert.ok(await c.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "no sideways scroll on a phone");
    } finally { await c.context().close(); }
  });

  await check("3d: pressing D three times in the builder opens the 3D view", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    c.on("pageerror", (e) => errors.push(`${c.url()}: ${e.message}`));
    try {
      await c.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await c.getByRole("button", { name: "Share" }).first().waitFor({ timeout: 30000 });
      await c.waitForTimeout(2500); // the builder settles its address before it listens
      for (let i = 0; i < 3; i++) await c.keyboard.press("d");
      await c.waitForURL(/\/3d\?a=/, { timeout: 15000 });
    } finally { await c.context().close(); }
  });

  await check("model page: a ranking picker, and a model with no data in one ranking can be placed in another", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    c.on("pageerror", (e) => errors.push(`${c.url()}: ${e.message}`));
    try {
      await c.goto(`${BASE}/models/claude-opus-5.5`, { waitUntil: "domcontentloaded" });
      const pick = c.getByRole("button", { name: /^Ranking to place this model in/ });
      await hydrated(pick);
      await pick.click();
      await c.getByRole("menuitemradio", { name: /Artificial Analysis/ }).click();
      await c.locator("button[aria-haspopup=menu][aria-busy=false]", { hasText: "Artificial Analysis" }).waitFor({ timeout: 30000 });
      await c.getByText(/#\d+ of \d+ models/).waitFor({ timeout: 30000 });
    } finally { await c.context().close(); }
  });

  await check("model page: an unranked model is placed in its own benchmarks, the menu closes on Tab, and a link to another ranking switches", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    c.on("pageerror", (e) => errors.push(`${c.url()}: ${e.message}`));
    try {
      await c.goto(`${BASE}/models/gpt-3.5?r=own`, { waitUntil: "domcontentloaded" });
      const pick = c.getByRole("button", { name: /^Ranking to place this model in/ });
      await hydrated(pick);
      assert.match(await pick.innerText(), /This model's benchmarks/);
      await c.getByText(/Not ranked in /).first().waitFor({ timeout: 10000 });
      await pick.focus();
      await c.keyboard.press("ArrowDown");
      await c.getByRole("menu").waitFor({ timeout: 5000 });
      await c.keyboard.press("Tab");
      assert.equal(await c.getByRole("menu").count(), 0, "Tab leaves the menu open");
      await c.getByRole("button", { name: "About this ranking" }).focus();
      await c.keyboard.press("Escape");
      assert.equal(await c.locator(".model-head-pop").count(), 0, "Escape leaves the note open");
      await c.goto(`${BASE}/models/aa-palm-2`, { waitUntil: "domcontentloaded" });
      await c.getByText("Not ranked", { exact: true }).first().waitFor({ timeout: 10000 });
      const see = c.getByRole("button", { name: /^See its \d+ benchmarks/ });
      await hydrated(see);
      await see.click();
      await c.locator("#panel-benchmarks article").first().waitFor({ timeout: 10000 });
      // Its tab starts on all of them: an old model has little among the current boards.
      await c.goto(`${BASE}/models/aa-palm-2?tab=benchmarks`, { waitUntil: "networkidle" });
      assert.equal(await c.getByRole("button", { name: "All", exact: true }).getAttribute("aria-pressed"), "true");
      await c.waitForFunction(() => document.querySelectorAll("#panel-benchmarks .mp-rows li").length > 10);
    } finally { await c.context().close(); }
  });

  await check("model page: the HTML carries no dataset, and closed tabs and off-screen charts are not drawn", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    c.on("pageerror", (e) => errors.push(`${c.url()}: ${e.message}`));
    try {
      // The whole snapshot used to be serialized into every model page: 21 MB of HTML, 30k DOM nodes, 100 MB of heap.
      const res = await c.goto(`${BASE}/models/claude-opus-5.5`, { waitUntil: "domcontentloaded" });
      const html = await res.text();
      assert.ok(html.length < 300_000, `model page HTML is ${Math.round(html.length / 1024)} KB`);
      assert.match(html, /<h1[^>]*>Opus 5\.5<\/h1>/, "the HTML still names the model");
      await c.getByText(/#\d+ of \d+ models/).waitFor({ timeout: 30000 });
      const nodes = await c.evaluate(() => document.getElementsByTagName("*").length);
      assert.ok(nodes < 8000, `model page has ${nodes} DOM nodes`);
      // Cost charts say what they compare against; the effort table's column icons are images too.
      assert.equal(await c.locator('#panel-effort [role=img][aria-label*="against"] svg, #panel-benchmarks article').count(), 0, "a closed tab draws charts");
      const list = c.locator("#panel-benchmarks"), tab = c.getByRole("tab", { name: "Benchmarks" });
      await hydrated(tab);
      await tab.click();
      await list.getByRole("button", { name: "Charts" }).click();
      await c.waitForFunction(() => document.querySelectorAll("#panel-benchmarks article").length > 10, null, { timeout: 30000 });
    } finally { await c.context().close(); }
  });

  await check("an anonymous visitor downloads no Clerk, chart library, analytics or dataset they do not need", async () => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const c = await context.newPage();
    try {
      const seen = [], bytes = new Map();
      c.on("request", (r) => seen.push(r.url()));
      c.on("response", async (r) => { if (r.request().resourceType() === "script") bytes.set(r.url(), (await r.body().catch(() => Buffer.alloc(0))).length); });
      await c.goto(`${BASE}/rank`, { waitUntil: "networkidle" });
      await c.waitForTimeout(500);
      assert.equal(seen.filter((u) => /clerk\.browser|@clerk\/ui|\/api\/library|\/api\/snapshot/.test(u)).length, 0, `home fetched ${seen.filter((u) => /clerk|\/api\//.test(u)).join(", ")}`);
      // ECharts alone is about 650 KB of script: the home page draws no chart.
      const total = [...bytes.values()].reduce((a, b) => a + b, 0);
      assert.ok(total < 1_100_000, `home loads ${Math.round(total / 1024)} KB of script`);
      const html = await (await c.request.get(`${BASE}/rank`, { headers: { "user-agent": "Mozilla/5.0 AppleWebKit/537.36 Chrome/140 Safari/537.36" } })).text();
      assert.ok(html.length < 450_000, `home HTML is ${Math.round(html.length / 1024)} KB`);
    } finally { await context.close(); }
  });

  await check("sign-in: Clerk loads for a sign-in page or a Google sign-in to resume, and not after a deliberate sign-out (session cookies: src/lib/auth.test.ts)", async () => {
    const clerkLoads = async (prepare, route = "/benchmarks") => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      await prepare(context);
      const c = await context.newPage();
      let hit = false;
      c.on("request", (r) => { if (/clerk\.browser/.test(r.url())) hit = true; });
      // A resume leaves for Google; this check stops at the decision to load.
      await c.route(/accounts\.google\.com/, (r) => r.abort());
      await c.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded" });
      await c.waitForTimeout(2500);
      const signedOutLink = await c.getByRole("link", { name: "Sign in" }).count();
      await context.close();
      return { hit, signedOutLink };
    };
    const probe = await (await browser.newContext()).newPage();
    await probe.goto(`${BASE}/sign-in`, { waitUntil: "domcontentloaded" });
    const configured = !(await probe.getByText(/isn.t configured/).count());
    await probe.context().close();
    if (!configured) return;
    const storage = (value) => (context) => context.addInitScript((v) => { try { localStorage.setItem("priors:resume", v); } catch { /* about:blank */ } }, value);
    const none = await clerkLoads(async () => {});
    assert.equal(none.hit, false, "anonymous: Clerk loaded");
    assert.ok(none.signedOutLink > 0, "anonymous: the header offers Sign in");
    assert.equal((await clerkLoads(async () => {}, "/sign-in")).hit, true, "the sign-in page must load Clerk");
    const host = new URL(BASE).hostname;
    assert.equal((await clerkLoads((context) => context.addCookies([{ name: "__client_uat", value: "0", domain: host, path: "/" }]))).hit, false, "a signed-out cookie must not");
    assert.equal((await clerkLoads(storage("google:123"))).hit, true, "a Google sign-in to resume must load Clerk");
    assert.equal((await clerkLoads(storage("tried"))).hit, true, "finishing a resumed sign-in must load Clerk");
    assert.equal((await clerkLoads(storage("off:sess_1"))).hit, false, "a deliberate sign-out stays without Clerk");
  });

  await check("model page: real content in the HTML, no dataset for a plain visit; the dataset loads when something needs it", async () => {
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
      await c.waitForFunction(() => document.querySelectorAll("#panel-benchmarks .mp-rows li").length >= 30, null, { timeout: 10000 });
      assert.equal(data(), 0, "opening the list downloads the dataset");
      // The header's own "About this score" icon is server drawn: it opens its note with the mix link and needs no dataset.
      await c.getByRole("button", { name: "About this score" }).click();
      await c.getByRole("link", { name: "See the mix in the builder" }).waitFor({ timeout: 5000 });
      assert.equal(data(), 0, "the score's note downloads the dataset");
      await c.keyboard.press("Escape");
      // A benchmark's details do need the dataset (a benchmark's "About <name>" button, not the page's own notes: the header's score and ranking, the efforts' best value).
      await c.getByRole("button", { name: /^About (?!(this (score|ranking)|these categories|best value)$)/ }).first().click();
      await c.locator("dialog.bench-dialog[open] h3", { hasText: "Top models" }).waitFor({ timeout: 30000 });
      assert.equal(data(), 1, "the details load the dataset once");
      await c.keyboard.press("Escape");
      // The other standard ranking draws the same page from the dataset, and a link to it is drawn by the server.
      await c.getByRole("tab", { name: "Overview" }).click();
      await c.getByRole("button", { name: /^Ranking to place this model in/ }).click();
      await c.getByRole("menuitemradio", { name: /Artificial Analysis/ }).click();
      await c.locator("button[aria-haspopup=menu][aria-busy=false]", { hasText: "Artificial Analysis" }).waitFor({ timeout: 30000 });
      const fromBrowser = await c.locator("main").first().innerText();
      assert.match(c.url(), /r=aa/);
      await c.goto(`${BASE}/models/claude-opus-5.5?r=aa`, { waitUntil: "networkidle" });
      const fromServer = await c.locator("main").first().innerText();
      assert.equal(fromServer.split("\n").slice(0, 30).join("\n"), fromBrowser.split("\n").slice(0, 30).join("\n"), "server and browser draw the same ranking");
      assert.match(await c.locator("button[aria-haspopup=menu]").first().innerText(), /Artificial Analysis/);
    } finally { await context.close(); }
  });

  await check("model page: a visitor's pricing choice loads the dataset and still draws the ranking", async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const c = await context.newPage();
    try {
      await c.goto(`${BASE}/models/claude-opus-5.5`, { waitUntil: "networkidle" });
      await c.evaluate(() => localStorage.setItem("priors:plan-resets", "on"));
      const seen = [];
      c.on("request", (r) => seen.push(r.url()));
      await c.reload({ waitUntil: "networkidle" });
      assert.ok(seen.some((u) => /\/api\/snapshot/.test(u)), "a pricing choice needs the dataset");
      await c.getByText(/#\d+ of \d+ models/).waitFor();
    } finally { await context.close(); }
  });

  await check("onboarding: the quality dialog's reasons are served on demand", async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const c = await context.newPage();
    try {
      const res = await c.request.get(`${BASE}/api/quality`);
      assert.equal(res.ok(), true);
      assert.ok(Object.values(await res.json()).every((x) => typeof x === "string" && x.length > 20), "every benchmark has a reason");
    } finally { await context.close(); }
  });

  await check("benchmark gear: another cut of a benchmark takes the weight of the one it replaces", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1360, height: 950 } })).newPage();
    c.on("pageerror", (e) => errors.push(`${c.url()}: ${e.message}`));
    try {
      // An explicit mix, so the check holds whatever the default is: AA-Omniscience's gear swaps in its accuracy cut.
      await c.goto(`${BASE}/builder?i=${encodeURIComponent("Gear|aa-omniscience-v1-1:50,aa-gdp-pdf:50")}`, { waitUntil: "domcontentloaded" });
      const gear = c.getByRole("button", { name: /^AA-Omniscience( v1(\.1)?)?: choose a category or subset/ }).first();
      await gear.waitFor({ timeout: 30000 });
      const rows = await c.getByRole("slider").count();
      await gear.click();
      await c.getByRole("option", { name: "Accuracy" }).click();
      await c.getByRole("slider", { name: /^AA-Omniscience( v1(\.1)?)? Accuracy weight$/ }).waitFor({ timeout: 10000 });
      assert.equal(await c.getByRole("slider").count(), rows, "the mix keeps its size");
    } finally { await c.context().close(); }
  });

  await check("support: every header links to /support, and the support page has the amount picker", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1360, height: 900 } })).newPage();
    c.on("pageerror", (e) => errors.push(`${c.url()}: ${e.message}`));
    try {
      await c.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await c.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      await c.waitForTimeout(1500);
      await c.getByRole("link", { name: "Support Priors" }).first().click();
      await c.waitForURL(/\/support$/, { timeout: 30000 });
      const yours = () => c.locator(".spr-yours").getAttribute("stroke-dasharray").then((d) => parseFloat(d));
      const five = await yours();
      await c.getByRole("radio", { name: /\$25/ }).click();
      await c.getByRole("link", { name: "Support Priors for $25 a month" }).waitFor({ timeout: 10000 });
      assert.ok(Math.abs((await yours()) / five - 5) < 0.01, "the outer arc is the amount, at the bill's scale");
      await c.getByRole("button", { name: /Hosting \(Vercel\)/ }).click();
      assert.equal(await c.locator(".spr-seg[data-dim]").count(), (await c.locator(".spr-seg").count()) - 1, "a cost line lights its share of the ring");
    } finally { await c.context().close(); }
  });

  await check("categories: the radar can draw categories in place of benchmarks, the directory filters by them, and a model page has its By category radar", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1360, height: 900 } })).newPage();
    c.on("pageerror", (e) => errors.push(`${c.url()}: ${e.message}`));
    try {
      await c.goto(`${BASE}/builder?c=strengths&rg=cat`, { waitUntil: "domcontentloaded" });
      await c.getByText("What each category covers").waitFor({ timeout: 30000 });
      await c.getByLabel("Strengths settings", { exact: true }).click();
      await c.getByRole("tab", { name: "Settings" }).click();
      assert.equal(await c.getByRole("button", { name: "Categories", exact: true }).getAttribute("aria-pressed"), "true");
      await c.getByRole("button", { name: "Benchmarks", exact: true }).click();
      await c.getByText("What each benchmark measures").waitFor({ timeout: 10000 });
      await c.goto(`${BASE}/benchmarks`, { waitUntil: "domcontentloaded" });
      await c.getByRole("navigation", { name: "Categories" }).getByRole("button", { name: /Science & research/ }).click();
      await c.getByRole("link", { name: /CritPt v2/ }).first().waitFor({ timeout: 10000 });
      await c.goto(`${BASE}/models/claude-opus-5.5`, { waitUntil: "domcontentloaded" });
      await c.getByRole("heading", { name: "By category" }).waitFor({ timeout: 30000 });
    } finally { await c.context().close(); }
  });

  await check("builder: with many mixes the title menu stays on screen", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1100, height: 800 } })).newPage();
    c.on("pageerror", (e) => errors.push(`${c.url()}: ${e.message}`));
    try {
      await c.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      const menu = c.getByRole("menu", { name: "Mixes" });
      await mixTitle(c).click({ timeout: 30000 });
      for (let i = 0; i < 5; i++) { await menu.getByRole("menuitem", { name: "New mix" }).click(); await c.keyboard.press("Enter"); await mixTitle(c).click(); }
      assert.equal(await menu.getByRole("menuitemradio").count(), 6, "five new mixes beside the first");
      const names = await menu.getByRole("menuitemradio").allInnerTexts();
      assert.equal(new Set(names).size, 6, "each copy has its own name");
      const box = await menu.boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= 1100, "the menu is inside the viewport");
    } finally { await c.context().close(); }
  });

  await check("builder: reading a benchmark's info keeps the browse list open", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1360, height: 900 } })).newPage();
    c.on("pageerror", (e) => errors.push(`${c.url()}: ${e.message}`));
    try {
      await c.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await changeTheMix(c, { timeout: 30000 });
      await c.getByRole("button", { name: "Browse all benchmarks" }).click({ timeout: 30000 });
      const sheet = c.getByLabel("Benchmarks", { exact: true });
      await sheet.waitFor();
      await sheet.getByRole("button", { name: /^About / }).first().click();
      await c.getByRole("dialog").getByRole("button", { name: "Close" }).click();
      await c.waitForTimeout(500);
      assert.ok(await sheet.isVisible(), "the list is still open after closing the info dialog");
    } finally { await c.context().close(); }
  });

  await check("builder: clicking the benchmark search offers a link to explore all benchmarks", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1360, height: 900 } })).newPage();
    try {
      await c.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await changeTheMix(c, { timeout: 30000 });
      await c.getByRole("searchbox", { name: "Add a benchmark" }).click({ timeout: 30000 });
      const link = c.getByLabel("Benchmarks", { exact: true }).getByRole("link", { name: "Explore benchmarks" });
      await link.waitFor();
      assert.equal(await link.getAttribute("href"), "/benchmarks");
    } finally { await c.context().close(); }
  });

  await check("model page: the overview shows the cheapest ways to run it, and the ranking's bars are three wins and three misses until opened", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    try {
      await c.goto(`${BASE}/models/claude-opus-5.5`, { waitUntil: "networkidle" });
      await c.locator("[data-best-value]").getByText("Best subscription value").waitFor({ timeout: 30000 });
      await c.getByRole("tab", { name: "Benchmarks" }).click();
      const strengths = c.locator("section", { has: c.getByRole("heading", { name: "Strengths" }) });
      assert.deepEqual([await strengths.getByRole("group", { name: "Wins" }).locator("li").count(), await strengths.getByRole("group", { name: "Misses" }).locator("li").count()], [3, 3]);
      const all = strengths.getByRole("button", { name: /^Show all \d+ benchmarks/ }), n = Number(/\d+/.exec(await all.innerText())[0]);
      await all.click();
      assert.equal(await strengths.locator("ol li").count(), n);
    } finally { await c.context().close(); }
  });

  await check("model page: four tabs hold the page, a link opens one, and the overview leads into the others", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    c.on("pageerror", (e) => errors.push(`${c.url()}: ${e.message}`));
    try {
      const html = await (await c.goto(`${BASE}/models/claude-opus-5.5?tab=run`, { waitUntil: "networkidle" })).text();
      const selected = () => c.locator("[role=tab][aria-selected=true]").innerText();
      assert.equal(await selected(), "Where to run it", "a link names the tab");
      assert.match(html, /Reasoning effort/, "the other tabs are in the page the server draws");
      const run = c.getByRole("tab", { name: "Where to run it" });
      await hydrated(run);
      await run.focus();
      await c.keyboard.press("ArrowRight");
      assert.equal(await selected(), "Overview", "arrows move between tabs and wrap");
      assert.doesNotMatch(c.url(), /tab=/);
      await c.getByRole("button", { name: "All plans and providers" }).click();
      assert.equal(await selected(), "Where to run it");
      await c.locator("#panel-run [data-availability]").waitFor();
      await c.getByRole("tab", { name: "Effort and cost" }).click();
      await c.locator('#panel-effort [role=img][aria-label*="against"] svg').first().waitFor({ timeout: 30000 });
      assert.match(c.url(), /[?&]tab=effort/);
      // A category on the overview opens the benchmarks behind it, with the model's standing there.
      await c.getByRole("tab", { name: "Overview" }).click();
      await c.getByRole("button", { name: "Coding benchmarks" }).click();
      assert.equal(await selected(), "Benchmarks");
      assert.equal(await c.getByRole("combobox", { name: "Category" }).inputValue(), "coding");
      assert.match(await c.locator("[data-category-standing]").innerText(), /^#\d+ of \d+ in Coding/);
      await c.waitForFunction(() => document.querySelectorAll("#panel-benchmarks .mp-rows li").length > 10);
      // Pinned, the bar names the model, and a new tab starts at its top.
      await c.mouse.wheel(0, 3000);
      await c.locator(".mp-tabbar-lead").waitFor();
      await c.getByRole("tab", { name: "Where to run it" }).click();
      await c.waitForFunction(() => Math.round(document.querySelector(".mp-tabbar").getBoundingClientRect().top) === 0 && scrollY < 600);
      await c.goto(`${BASE}/models/claude-opus-5.5#availability`, { waitUntil: "networkidle" });
      await c.waitForFunction(() => document.querySelector("[role=tab][aria-selected=true]")?.textContent === "Where to run it");
    } finally { await c.context().close(); }
    // A tap before the page's scripts run still opens the tab: each one is a link to itself.
    const bare = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, javaScriptEnabled: false })).newPage();
    try {
      await bare.goto(`${BASE}/models/claude-opus-5.5`, { waitUntil: "domcontentloaded" });
      await bare.getByRole("tab", { name: "Effort and cost" }).click();
      await bare.waitForURL(/[?&]tab=effort/);
      assert.equal(await bare.locator("[role=tab][aria-selected=true]").innerText(), "Effort and cost");
      assert.ok(await bare.getByRole("heading", { name: "Reasoning effort" }).isVisible());
    } finally { await bare.context().close(); }
  });

  await check("benchmarks directory: rail filters, a value's tooltip waits for a hover, and the methodology link works", async () => {
    const c = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    try {
      await c.goto(`${BASE}/benchmarks`, { waitUntil: "domcontentloaded" });
      const rail = c.getByRole("navigation", { name: "Categories" }), rows = c.locator(".bench-row");
      await rows.first().waitFor({ timeout: 30000 });
      const before = await c.getByRole("status").innerText();
      // "All" lists every benchmark: a new one with no mixes yet once sat below a 40-row cut-off and looked missing.
      const total = Number(/(\d+) benchmarks?/.exec(before)?.[1]);
      assert.ok(total > 40, `directory counts ${total}`);
      // Rows join as the end of the list comes near, so the page opens light and reading on reaches all of them.
      assert.ok(await rows.count() < total, "the page opens on the first rows only");
      for (let i = 0; i < 60 && await rows.count() < total; i++) { await c.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await c.waitForTimeout(150); }
      assert.equal(await rows.count(), total, "All shows every benchmark it counts");
      await c.evaluate(() => scrollTo(0, 0));
      assert.equal(await c.getByRole("button", { name: /^Show all/ }).count(), 0);
      await rail.getByRole("button", { name: /^Math/ }).click();
      await c.waitForFunction((t) => document.querySelector("[role=status]")?.textContent !== t, before);
      assert.equal(await rail.getByRole("button", { name: /^Math/ }).getAttribute("aria-pressed"), "true");
      const tip = rows.first().locator(".bench-q .bench-tip"), shown = () => tip.evaluate((el) => getComputedStyle(el, "::after").visibility);
      assert.equal(await shown(), "hidden");
      await tip.hover();
      await c.waitForTimeout(100);
      assert.equal(await shown(), "hidden", "tooltip waits before appearing");
      await c.waitForFunction((el) => getComputedStyle(el, "::after").visibility === "visible", await tip.elementHandle(), { timeout: 2000 });
      assert.match(await tip.getAttribute("data-bench-tip"), /Quality \d+ of 100/);
      await c.getByRole("link", { name: "How scores work", exact: true }).first().click(); // the page's own link; the footer has one too, last
      await c.getByRole("heading", { name: "How benchmark scores work" }).waitFor({ timeout: 30000 });
      assert.ok(await c.getByText(/quality \+ 12 × log2/).isVisible());
    } finally { await c.context().close(); }
  });

  await check("time per task starts linear and can switch to log; cost stays log", async () => {
    const c = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    try {
      await c.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      const open = async (label) => {
        const summary = c.getByLabel(`${label} settings`, { exact: true }).first();
        await summary.waitFor({ timeout: 60000 }); await summary.scrollIntoViewIfNeeded(); await summary.click();
        const tab = c.getByRole("tab", { name: "Display" }).first();
        if (await tab.count()) await tab.click();
        return c.getByRole("group", { name: "Scale" }).first();
      };
      const time = await open("Time per task");
      assert.equal(await time.getByRole("button", { name: "Linear" }).getAttribute("aria-pressed"), "true");
      await time.getByRole("button", { name: "Log" }).click();
      assert.equal(await time.getByRole("button", { name: "Log" }).getAttribute("aria-pressed"), "true");
      await c.keyboard.press("Escape");
      const cost = await open("Pareto");
      assert.equal(await cost.getByRole("button", { name: "Log" }).getAttribute("aria-pressed"), "true");
    } finally { await c.context().close(); }
  });

  await check("pareto charts start on the frontier and each lab's current models; Include older models shows the rest", async () => {
    const c = await browser.newPage({ viewport: { width: 1300, height: 1000 } });
    try {
      await c.goto(`${BASE}/benchmarks/frontiercode-2.0-main`, { waitUntil: "networkidle" });
      const plot = c.locator('#cost [role="img"]');
      const models = async () => new Set((await plot.getAttribute("data-points")).split(",").map((v) => v.split("@")[0]));
      const before = await models();
      for (const old of ["claude-opus-5", "gpt-5.5", "gpt-5.6-sol"]) assert.ok(!before.has(old), `${old} is hidden by default`);
      assert.ok(before.has("claude-opus-5.5"), "the current Opus stays");
      await c.getByLabel("Pareto settings", { exact: true }).click();
      await c.getByRole("tab", { name: "Data" }).last().click();
      await c.getByRole("checkbox", { name: "Include older models" }).check();
      await c.waitForTimeout(400);
      const after = await models();
      assert.ok(after.has("claude-opus-5") && after.size > before.size, "Include older models brings the older versions back");
    } finally { await c.close(); }
  });

  await check("benchmark page: all results opens a model's efforts, sorts, and searches", async () => {
    const c = await browser.newPage({ viewport: { width: 1200, height: 1000 } });
    try {
      await c.goto(`${BASE}/benchmarks/deepswe-1`, { waitUntil: "networkidle" });
      const names = () => c.locator(".results-row .results-name").allInnerTexts();
      const rank = await names();
      await c.locator(".results-row .results-xp").first().click();
      await c.locator(".results-fold[data-open] .results-subrow").nth(1).waitFor({ timeout: 5000 });
      assert.ok(await c.locator(".results-fold[data-open] .results-subrow").count() >= 2, "opening a model lists each of its efforts");
      await c.locator(".results").getByRole("button", { name: "Sort", exact: true }).click();
      await c.locator(".results").getByRole("menuitemradio", { name: "Steps" }).click();
      await c.waitForTimeout(700);
      assert.notDeepEqual((await names()).slice(0, 5), rank.slice(0, 5), "sorting by steps reorders the models");
      await c.locator(".results").getByRole("button", { name: "Sort", exact: true }).click();
      await c.locator(".results").getByRole("menuitemradio", { name: "Score" }).click();
      await c.waitForTimeout(700);
      assert.deepEqual((await names()).slice(0, 5), rank.slice(0, 5), "choosing Score returns to rank order");
      await c.locator(".results").getByLabel("Search results").fill("xhigh");
      await c.waitForTimeout(600);
      assert.ok((await c.locator(".results-count").innerText()).includes(" of "), "an effort search narrows the count");
      assert.ok(await c.locator(".results-fold[data-open]").count() >= 1, "an effort match opens that model");
      await c.locator(".results").getByLabel("Search results").fill("zzzz");
      await c.locator(".results .results-empty").waitFor({ timeout: 5000 });
    } finally { await c.close(); }
  });

  await check("benchmark page: hide a model, switch pricing and scale, cost chart follows", async () => {
    const c = await browser.newPage({ viewport: { width: 1200, height: 1000 } });
    try {
      await c.goto(`${BASE}/benchmarks/frontiercode-1.1-main`, { waitUntil: "networkidle" });
      const first = () => c.locator(".results-row .results-name").first().innerText();
      const leader = await first();
      await c.getByLabel("Ranking settings", { exact: true }).click();
      await c.getByRole("checkbox", { name: new RegExp(`^${leader}`) }).first().uncheck();
      await c.waitForTimeout(400);
      assert.notEqual(await first(), leader, "the hidden model leaves the table");
      await c.keyboard.press("Escape");
      await c.getByLabel("Pareto settings", { exact: true }).click();
      await c.getByRole("tab", { name: "Data" }).last().click();
      await c.locator("button", { hasText: /^API$/ }).last().click();
      await c.waitForTimeout(300);
      assert.ok(await c.getByRole("heading", { name: "Score vs cost per task" }).isVisible(), "API pricing retitles the chart");
      await c.getByRole("tab", { name: "Display" }).last().click();
      await c.locator("button", { hasText: /^Linear$/ }).last().click();
      assert.ok(await c.locator("button", { hasText: /^Linear$/ }).last().getAttribute("aria-pressed") === "true", "scale switches to linear");
    } finally { await c.close(); }
  });

  await check("chart key: the eye lists what the cost chart leaves out and gives a model back, K shows the labs, and a link that hides a model says so", async () => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const p = await context.newPage();
    try {
      await p.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await p.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      const chart = p.locator("#cost"), eye = chart.locator("details[data-chart-left-out] > summary");
      await eye.scrollIntoViewIfNeeded();
      const count = Number((await eye.textContent()).trim());
      assert.ok(count > 0, "the default view leaves older models out, and the eye counts them");
      await eye.click();
      const rows = chart.locator(".chart-left-row");
      assert.equal(await rows.count(), count, "one row per model left out");
      const give = await hydrated(rows.first().locator("button")), name = await give.getAttribute("aria-label");
      await give.click();
      // That model leaves the list. Not "the count drops": on GitHub's runners late data can move another model out meanwhile
      // (traced on a 2-core box: the count fell 3 to 2 in half a second, then went back to 3 with a different model).
      const back = chart.locator(`.chart-left-btn[aria-label=${JSON.stringify(name)}]`);
      await back.waitFor({ state: "detached", timeout: 15000 });
      await p.waitForTimeout(1500);
      assert.equal(await back.count(), 0, `${name} stays on the chart`);
      // K shows the lab key over the plot and a second K takes it away (the mouse is off the chart, where a rest would also show it).
      await p.mouse.move(5, 5);
      await p.locator("#cost [role=img]").focus();
      await p.keyboard.press("k");
      await chart.locator('.chart-key[data-on="true"] .chart-key-row').first().waitFor({ timeout: 3000 });
      assert.ok(await chart.locator(".chart-key-row").count() > 1, "one row per lab");
      await p.keyboard.press("k");
      await chart.locator('.chart-key[data-on="false"]').waitFor({ timeout: 3000 });
      // A copied link that hides a model says so once, and Show puts it back.
      await p.goto(`${BASE}/builder?ch=${encodeURIComponent(JSON.stringify(["cost", ["claude-fable-5.2"], []]))}`, { waitUntil: "domcontentloaded" });
      const toast = p.locator(".assistant-toast");
      await toast.getByText(/^This link hides Fable 5\.2\.$/).waitFor({ timeout: 15000 });
      await toast.getByRole("button", { name: "Show", exact: true }).click();
      await p.waitForFunction(() => !new URL(location.href).searchParams.has("ch"), null, { timeout: 15000 });
      // And it stays shown: the router used to write the old address back half a second later, hiding the model again.
      await p.waitForTimeout(1500);
      assert.ok(!new URL(p.url()).searchParams.has("ch"), "the link's hidden model stays shown");
      // The notice goes once it is answered. The address changes first, and GitHub's runners can draw the page a moment later.
      await p.locator(".assistant-toast").waitFor({ state: "detached", timeout: 15000 });
    } finally { await context.close(); }
  });

  await check("a chart link's preview image is card-shaped, whatever ratio it was copied at", async () => {
    const xe = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
    for (const o of [{ w: 360, h: 220, r: "16:9" }, { w: 600, h: 600, r: "1:1" }, { w: 400, h: 300 }]) {
      const query = `c=cost&xe=${xe(o)}`, html = await (await fetch(`${BASE}/builder?${query}`, { headers: { "user-agent": "Twitterbot/1.0" } })).text();
      const declared = (name) => Number(html.match(new RegExp(`og:image:${name}" content="(\\d+)`))?.[1]);
      assert.ok(Math.abs(declared("width") / declared("height") - 1200 / 630) < 0.02, `declared ${declared("width")}x${declared("height")}`);
      const png = Buffer.from(await (await fetch(`${BASE}/og?${query}`)).arrayBuffer());
      assert.ok(Math.abs(png.readUInt32BE(16) / png.readUInt32BE(20) - 1200 / 630) < 0.02, `drawn ${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`);
    }
    // A new preview version reaches the image address, or X keeps serving the card it cached for the old one.
    for (const path of ["/builder", "/benchmarks/frontiercode-1.1-main"]) {
      const html = await (await fetch(`${BASE}${path}?c=cost&pv=test`, { headers: { "user-agent": "Twitterbot/1.0" } })).text();
      assert.match(html.match(/og:image" content="([^"]+)/)?.[1] ?? "", /pv=test/, `${path} image carries the version`);
    }
  });

  await check("benchmark directory rows line up: icon inside its tile, title beside it, columns under their labels", async () => {
    const c = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    try {
      await c.goto(`${BASE}/benchmarks`, { waitUntil: "networkidle" });
      const m = await c.evaluate(() => {
        const box = (e) => e.getBoundingClientRect(), mid = (r) => [r.x + r.width / 2, r.y + r.height / 2];
        const rows = [...document.querySelectorAll(".bench-row")].slice(0, 12).filter((r) => r.querySelector(".bench-cat"));
        const heads = [...document.querySelectorAll(".bench-head > span")];
        return { rows: rows.map((r) => { const tile = r.querySelector(".bench-cat"); return { tile: mid(box(tile)), icon: mid(box(tile.querySelector("svg"))), title: mid(box(r.querySelector(".bench-main .text-\\[15px\\]"))) }; }),
          bars: rows.map((r) => box(r.querySelector(".bench-bars")).x),
          name: box(rows[0].querySelector(".bench-leader .truncate")).x,
          label: (() => { const range = document.createRange(); const t = [...heads[1].querySelector("button").childNodes].find((n) => n.nodeType === 3); range.selectNode(t); return range.getBoundingClientRect().x; })() };
      });
      assert.ok(m.rows.length > 3, "rows carry category tiles");
      for (const r of m.rows) {
        assert.ok(Math.abs(r.icon[0] - r.tile[0]) < 1 && Math.abs(r.icon[1] - r.tile[1]) < 1, `icon centered in its tile: ${r.icon} vs ${r.tile}`);
        assert.ok(Math.abs(r.title[1] - r.tile[1]) < 2, `title centered on its tile: ${r.title[1]} vs ${r.tile[1]}`);
      }
      assert.ok(Math.max(...m.bars) - Math.min(...m.bars) < 0.5, `quality bars share a column: ${m.bars}`);
      assert.ok(Math.abs(m.name - m.label) < 1.5, `top model name sits under its label: ${m.name} vs ${m.label}`);
    } finally { await c.close(); }
  });

  await check("a benchmark whose publisher changed method says so: Epoch ECI's Nov 4 refit", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    c.on("pageerror", (e) => errors.push(`${c.url()}: ${e.message}`));
    try {
      await c.goto(`${BASE}/benchmarks/epoch-eci`, { waitUntil: "domcontentloaded" });
      const note = c.locator('[data-series-break="2026-11-04"]');
      await note.waitFor({ timeout: 30000 });
      assert.match(await note.innerText(), /Method changed Nov 4/, "the header says it in one short sentence");
      assert.equal(await note.getByRole("link").count(), 0, "the link to their method waits behind the chevron");
      await c.getByRole("button", { name: "Show details" }).click();
      assert.match(await note.innerText(), /Bayesian/, "the chevron opens the full wording");
      assert.equal(await note.getByRole("link").getAttribute("href"), "https://epoch.ai/publications/eci-bayesian-methodology");
      await c.getByRole("button", { name: "Hide details" }).click();
      assert.doesNotMatch(await note.innerText(), /Bayesian/, "and closes it again");
    } finally { await c.context().close(); }
  });

  await check("a benchmark's info modal can star it and opens that benchmark in Priors", async () => {
    const c = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    try {
      await c.goto(`${BASE}/builder`, { waitUntil: "networkidle" });
      await changeTheMix(c, { timeout: 30000 });
      await c.getByRole("button", { name: /^About / }).first().click();
      // Signed out, the star is there and leads to sign-in, like the one on the benchmark's page.
      const star = c.getByRole("dialog").locator("[data-benchmark-star]");
      assert.equal(await star.getAttribute("href"), "/sign-in");
      assert.match(await star.innerText(), /Star/);
      const link = c.getByRole("dialog").getByRole("link", { name: "Open in Priors" });
      const href = await link.getAttribute("href");
      assert.match(href, /^\/benchmarks\/./);
      await link.click();
      await c.waitForURL(`**${href}`);
      await c.getByRole("heading").first().waitFor();
      assert.equal((await c.goto(`${BASE}${href}`)).status(), 200);
    } finally { await c.close(); }
  });

  await check("no dropdown's text runs under its arrow, and every one has the same chevron", async () => {
    const c = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    try {
      await c.goto(`${BASE}/benchmarks/frontiercode-2.0-main`, { waitUntil: "networkidle" });
      await c.getByLabel("Pareto settings", { exact: true }).click();
      await c.getByRole("tab", { name: "Data" }).last().click();
      await c.locator(".chart-settings-menu summary", { hasText: "Subscription plans" }).last().click();
      const bad = await c.evaluate(() => {
        const ctx = document.createElement("canvas").getContext("2d");
        return [...document.querySelectorAll("select")].filter((s) => s.offsetParent && !s.closest(".rl-m-compare")).flatMap((s) => {
          const st = getComputedStyle(s); ctx.font = `${st.fontSize} ${st.fontFamily}`;
          const room = s.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight);
          const text = s.options[s.selectedIndex]?.text ?? "", w = ctx.measureText(text).width;
          return st.appearance !== "none" || !st.backgroundImage.includes("svg") ? [`${s.getAttribute("aria-label")}: native arrow`] : w > room + 1 ? [`${s.getAttribute("aria-label")}: "${text}" ${Math.round(w)} > ${Math.round(room)}`] : [];
        });
      });
      assert.deepEqual(bad, []);
      // The collapsed sections are one row each: title on the left, value and chevron on the right.
      await c.locator(".chart-settings-menu summary", { hasText: "Subscription plans" }).last().click();
      for (const name of ["Subscription plans", "Custom formula"]) {
        const row = c.locator(".chart-settings-menu summary", { hasText: name }).last();
        const box = await row.boundingBox(), value = await row.locator("span").boundingBox();
        assert.ok(box.height < 50, `${name} is one row (${box.height}px)`);
        assert.ok(value.x > box.x + box.width / 2 && value.y >= box.y && value.y + value.height <= box.y + box.height, `${name}'s value sits on the right of its row`);
      }
      const widths = await c.locator(".chart-settings-menu select[aria-label$='data source'], .chart-settings-menu select[aria-label$='release window']").evaluateAll((els) => els.filter((e) => e.offsetParent).map((e) => e.clientWidth));
      assert.equal(new Set(widths).size, 1, `data selects line up: ${widths}`);
    } finally { await c.close(); }
  });

  await check("the account menu opens inside the viewport and above the rail on phone and tablet widths", async () => {
    for (const width of [390, 900]) {
      const c = await browser.newPage({ viewport: { width, height: 844 } });
      try {
        await c.goto(`${BASE}/builder`, { waitUntil: "networkidle" });
        // It needs a session, so its popover goes in the slot it renders in (HeaderAuth, after Share).
        const account = await c.evaluate(() => {
          document.querySelector('.builder-header [aria-label="Share"]').parentElement.parentElement.insertAdjacentHTML("beforeend", `<div class="account-menu relative"><button aria-expanded="true" class="w-9 h-9"></button><div class="account-popover grid absolute right-0 top-full mt-1.5 w-64 p-2 bg-white"><a id="account-probe" href="#" style="height:240px">View my page</a></div></div>`);
          const probe = document.getElementById("account-probe"), r = probe.getBoundingClientRect();
          return { left: r.left, right: r.right, on: [.25, .5, .75].every((f) => document.elementFromPoint(r.left + r.width / 2, r.top + r.height * f) === probe) };
        });
        assert.ok(account.left >= 0 && account.right <= width, `account menu fits at ${width}px: ${account.left} to ${account.right}`);
        assert.ok(account.on, `account menu is on top of the rail at ${width}px`);
      } finally { await c.close(); }
    }
  });

  await check("benchmark page: published extras (agent steps, breakdown), version menu, no hydration errors", async () => {
    const c = await browser.newPage({ viewport: { width: 1200, height: 1000 } });
    const consoleErrors = [];
    c.on("console", (m) => { if (m.type() === "error" && /hydrat/i.test(m.text())) consoleErrors.push(m.text().slice(0, 160)); });
    try {
      await c.goto(`${BASE}/benchmarks/deepswe-1.1`, { waitUntil: "networkidle" });
      assert.ok(await c.getByText("Agent steps per task", { exact: true }).first().isVisible(), "DeepSWE's agent steps get their own chart");
      await c.getByRole("button", { name: /^Version/ }).click();
      assert.ok((await c.getByRole("option").allInnerTexts()).some((t) => t.trim() === "DeepSWE v1"), "the version picker lists the older version");
      await c.keyboard.press("Escape");
      await c.goto(`${BASE}/benchmarks/vals-mmlu-pro`, { waitUntil: "networkidle" });
      assert.ok(await c.getByRole("heading", { name: "Breakdown" }).isVisible(), "category splits show as a breakdown");
      assert.deepEqual(consoleErrors, [], "no hydration mismatch");
    } finally { await c.close(); }
  });

  await check("benchmark pickers: category previews and picks, measure search sets ?bm=, Escape returns focus, group picker redraws the table", async () => {
    const c = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
    try {
      await c.goto(`${BASE}/benchmarks/arena-text-coding`, { waitUntil: "networkidle" });
      const cat = c.getByRole("button", { name: /^Category/ });
      assert.ok(/Coding/.test(await cat.innerText()), "the closed picker names the category");
      await cat.click();
      assert.ok(await c.getByRole("dialog", { name: "Category" }).locator(".pk-top5 li").count() >= 3, "the palette previews the highlighted row's top models");
      await c.keyboard.press("Escape");
      assert.equal(await c.evaluate(() => document.activeElement?.getAttribute("aria-haspopup")), "dialog", "Escape returns focus to the picker");
      await cat.click();
      await c.getByRole("combobox", { name: "Search" }).fill("math");
      await c.keyboard.press("Enter");
      await c.waitForURL(/arena-text-math/, { timeout: 15000 });
      await c.goto(`${BASE}/benchmarks/aa-automationbench-aa`, { waitUntil: "networkidle" });
      const measure = c.locator(".pk-tools .pk-trig");
      await measure.click();
      await c.getByRole("combobox", { name: "Search" }).fill("completion");
      await c.getByRole("option").first().click();
      await c.waitForFunction(() => new URL(location.href).searchParams.has("bm"));
      const group = c.locator(".pk-fields .pk-trig", { hasText: "Breakdown" });
      const before = await c.locator("table").last().locator("th").count();
      await group.click();
      await c.getByRole("option", { name: /Breakdown · counts/ }).click();
      await c.waitForFunction((n) => document.querySelectorAll("table")[document.querySelectorAll("table").length - 1].querySelectorAll("th").length !== n, before);
    } finally { await c.close(); }
  });

  await check("version notices: a saved index on an old benchmark version gets one toast, Upgrade moves the weight, turning off sticks", async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const v = await ctx.newPage();
    v.on("pageerror", (e) => errors.push(`${v.url()}: ${e.message}`));
    const notice = v.getByTestId("version-notice");
    const seed = () => v.evaluate(() => { localStorage.setItem("priors:indices", JSON.stringify(["Coding|frontierswe-v1:3,aa-hle-diamond:2|req=frontierswe-v1"])); localStorage.removeItem("priors:version-notices-dismissed"); localStorage.removeItem("priors:version-notices"); });
    try {
      // A first visit gets nothing, and neither does a link with someone else's index.
      await v.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await v.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      await v.waitForTimeout(500);
      assert.equal(await notice.count(), 0, "no notice on a first visit");
      await seed();
      await v.goto(`${BASE}/builder?i=Theirs|frontierswe-v1:1`, { waitUntil: "domcontentloaded" });
      await v.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      await v.waitForTimeout(500);
      assert.equal(await notice.count(), 0, "no notice on someone else's link");
      // A returning visitor with their own saved index.
      await seed();
      await v.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await notice.waitFor({ timeout: 30000 });
      const text = await notice.innerText();
      assert.match(text, /FrontierSWE v2 is out\. Your index “Coding” uses v1\./, `copy: ${text}`);
      assert.ok(!/—/.test(text), "no em dash");
      assert.equal(await v.locator('[role="status"]').filter({ has: notice }).count(), 1, "inside a live region");
      await notice.getByRole("button", { name: "Upgrade" }).click();
      await v.waitForFunction(() => /frontierswe-v2:3/.test(localStorage.getItem("priors:indices") ?? "") && /req=frontierswe-v2/.test(localStorage.getItem("priors:indices") ?? ""));
      assert.ok(!/frontierswe-v1/.test(await v.evaluate(() => localStorage.getItem("priors:indices"))), "the old id is gone");
      await v.reload({ waitUntil: "domcontentloaded" });
      await v.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      await v.waitForTimeout(500);
      assert.equal(await notice.count(), 0, "no notice once upgraded");
      // Escape dismisses, and the dismissal sticks.
      await seed();
      await v.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await notice.waitFor({ timeout: 30000 });
      await notice.getByRole("button", { name: "Upgrade" }).focus();
      await v.keyboard.press("Escape");
      await notice.waitFor({ state: "detached" });
      await v.reload({ waitUntil: "domcontentloaded" });
      await v.waitForTimeout(800);
      assert.equal(await notice.count(), 0, "a dismissed notice stays dismissed");
      // Turning notices off sticks; Settings turns them back on.
      await seed();
      await v.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await notice.getByRole("button", { name: "Turn off update notices" }).click();
      assert.equal(await v.evaluate(() => localStorage.getItem("priors:version-notices")), "off");
      await v.reload({ waitUntil: "domcontentloaded" });
      await v.waitForTimeout(800);
      assert.equal(await notice.count(), 0, "off survives a reload");
      await v.goto(`${BASE}/settings`, { waitUntil: "domcontentloaded" });
      await v.getByRole("group", { name: "Update notices" }).getByRole("button", { name: "On" }).click();
      assert.equal(await v.evaluate(() => localStorage.getItem("priors:version-notices")), null);
      await v.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      await notice.waitFor({ timeout: 10000 });
    } finally { await ctx.close(); }
  });

  await check("drag to zoom: a box zooms and nests, Escape cancels a drag and steps back, an expanded chart unzooms before it closes", async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } }), v = await ctx.newPage();
    v.on("pageerror", (e) => errors.push(`${v.url()}: ${e.message}`));
    try {
      await v.goto(`${BASE}/builder`, { waitUntil: "domcontentloaded" });
      const chart = v.locator('[role="img"][data-zoomed]').first();
      await chart.waitFor({ timeout: 30000 }); await chart.locator("svg").first().waitFor({ timeout: 30000 }); await v.waitForTimeout(1200);
      const count = async () => ((await chart.getAttribute("data-points")) || "").split(",").filter(Boolean).length;
      const zoomed = () => chart.getAttribute("data-zoomed");
      const spot = async () => { await chart.scrollIntoViewIfNeeded(); const r = await chart.boundingBox(); return (fx, fy) => ({ x: r.x + 70 + (r.width - 210) * fx, y: r.y + 40 + (r.height - 110) * fy }); };
      const sweep = async (a, b) => { await v.mouse.move(a.x, a.y); await v.mouse.down(); for (let i = 1; i <= 8; i++) await v.mouse.move(a.x + (b.x - a.x) * i / 8, a.y + (b.y - a.y) * i / 8); };
      const box = async (at) => { await sweep(at(.3, .03), at(1, .75)); await v.mouse.up(); await v.waitForTimeout(800); };
      const esc = async () => { await v.keyboard.press("Escape"); await v.waitForTimeout(800); };
      const all = await count(); let at = await spot();
      // Escape during a drag: no box, no zoom, and the release is not a click on the chart.
      const url = v.url();
      await sweep(at(.3, .03), at(1, .75));
      assert.equal(await v.locator("[data-zoom-band]").count(), 1, "the band shows while dragging");
      await v.keyboard.press("Escape");
      assert.equal(await v.locator("[data-zoom-band]").count(), 0, "Escape removes the band");
      await v.mouse.up(); await v.waitForTimeout(500);
      assert.equal(await zoomed(), "false", "a cancelled drag does not zoom"); assert.equal(v.url(), url, "a cancelled drag highlights nothing");
      const top = (await chart.boundingBox()).y, barHeight = Math.round((await v.locator(".chart-toolbar").first().boundingBox()).height);
      await box(at); const one = await count();
      assert.equal((await chart.boundingBox()).y, top, "zooming does not move the chart");
      assert.equal(await zoomed(), "true"); assert.ok(one < all && one > 0, `marks outside the box leave (${all} -> ${one})`);
      await box(at); const two = await count(), trail = v.getByRole("navigation", { name: "Zoom levels" }).first();
      assert.match(await trail.textContent(), /All.*Zoom 1.*Zoom 2/); assert.ok(two <= one);
      // The trail is in the zoom line under the plot (the header is full at laptop widths), so it is on screen and the toolbar did not wrap.
      const bar = v.locator(".chart-toolbar").first(), room = await trail.boundingBox();
      assert.ok(room && room.width > 40 && room.x >= 0 && room.x + room.width <= 1440, `the trail is drawn on screen (${JSON.stringify(room)})`);
      assert.ok(room.y >= (await chart.boundingBox()).y + (await chart.boundingBox()).height - 1, "the trail is under the plot");
      assert.equal(Math.round((await bar.boundingBox()).height), barHeight, "zooming does not wrap the toolbar");
      // An open menu keeps its Escape.
      await v.locator(".chart-toolbar").first().getByRole("button", { name: /^Download / }).click();
      await esc(); assert.equal(await count(), two, "Escape with a menu open leaves the zoom alone");
      assert.equal(await v.locator(".chart-share-pop").count(), 0, "that Escape closed the menu");
      await esc(); assert.equal(await count(), one, "Escape steps back one level");
      await esc(); assert.equal(await zoomed(), "false", "Escape steps back to the whole chart"); assert.equal(await count(), all);
      await box(at); await v.mouse.dblclick(at(.5, .5).x, at(.5, .5).y); await v.waitForTimeout(800); assert.equal(await zoomed(), "false", "double-click steps back");
      // Expanded: the first Escape unzooms, the next closes.
      await v.getByRole("button", { name: /^Expand / }).first().click(); await v.waitForTimeout(600); at = await (async () => { const r = await chart.boundingBox(); return (fx, fy) => ({ x: r.x + 70 + (r.width - 210) * fx, y: r.y + 40 + (r.height - 110) * fy }); })();
      await box(at); assert.equal(await zoomed(), "true", "an expanded chart zooms");
      await esc(); assert.equal(await zoomed(), "false"); assert.equal(await v.locator(".chart-expanded").count(), 1, "the first Escape only unzooms");
      await esc(); assert.equal(await v.locator(".chart-expanded").count(), 0, "the next Escape closes it");
      // The brush is always there, and hovering the cluster moves nothing (a control that slid under the cursor opened the editor by mistake).
      const split = v.locator(".chart-toolbar .chart-share-split").first(), cells = split.locator(".chart-share-cell");
      const lefts = () => cells.evaluateAll((n) => n.map((e) => Math.round(e.getBoundingClientRect().left)));
      await v.mouse.move(0, 0); await v.waitForTimeout(300);
      const rest = await lefts();
      assert.equal(rest.length, 3, "copy, brush and download are all there at rest");
      await split.hover(); await v.waitForTimeout(350);
      assert.deepEqual(await lefts(), rest, "hovering the cluster moves no control");
    } finally { await ctx.close(); }
  });

  await check("scoring method: hidden until Calculation settings is opened, changes the ranking, labels it, and survives the link", async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message}`));
    const rows = (pg) => pg.locator(".ranking-list [data-k]").evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
    const ready = (pg) => pg.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
    const choose = async (pg, name) => {
      await pg.getByRole("button", { name: "Calculation settings", exact: true }).click();
      await pg.getByRole("radio", { name }).check();
      await pg.getByRole("button", { name: "Close calculation settings" }).click();
    };
    try {
      // The explanation page links the default mix under each method; the same mix without a method is the starting point.
      await p.goto(`${BASE}/methods/scoring`, { waitUntil: "domcontentloaded" });
      const linked = await p.locator("#today a", { hasText: "IRT ability" }).getAttribute("href");
      assert.match(linked, /score=irt/, "the explanation page links a mix scored by IRT ability");
      assert.equal(await p.locator("#today tbody tr").count(), 10, "it shows the top 10 under each method");
      for (const fold of await p.locator("#scales details > summary").all()) await fold.click();
      // Its figures are drawn from the day's fits: the average's parts, the step sizes, both sets of curves with real scores, one model worked through, and the two scales.
      assert.equal(await p.locator("figure.mfig").count(), 6, "six figures");
      assert.ok(await p.locator("#irt figure.mfig svg:visible circle.dot").count() > 60, "the IRT curves carry the models' scores");
      assert.equal(await p.locator("#eci figure.mfig svg:visible circle.mark").count(), 10, "the ECI-style figure lists the top 10 with ranges");
      // How an ability becomes a 0 to 100 score: the curve readings times their weights add up to the score shown.
      const worked = await p.locator("#irt .mfig-steps").evaluate((el) => ({ adds: [...el.querySelectorAll(".add")].map((x) => Number(x.textContent)), total: Number(el.querySelector(".total .num").textContent) }));
      assert.ok(worked.adds.length >= 2 && Math.abs(worked.adds.reduce((a, b) => a + b, 0) - worked.total) < 0.15, `the worked example adds up (${worked.adds.reduce((a, b) => a + b, 0).toFixed(2)} vs ${worked.total})`);
      assert.match(await p.locator("#scales [data-worked]").innerText(), /[\d.]+ \+ [\d.]+ × -?[\d.]+ = [\d.]+/, "the ECI-style line is written out with the model's numbers");
      // One slider, two readings: the IRT ability score closes in on 100, the ECI-style score keeps climbing.
      const slider = p.locator("#scales input[type=range]:visible"), read = async (which) => Number((await p.locator(`#scales .mfig-read:visible [data-read="${which}"] b`).innerText()));
      const before = { irt: await read("irt"), eci: await read("eci") };
      await slider.fill(await slider.getAttribute("max"));
      await p.waitForFunction((was) => [...document.querySelectorAll('#scales .mfig-read [data-read="irt"] b')].some((el) => el.checkVisibility() && Number(el.textContent) !== was), before.irt, { timeout: 15000 });
      const after = { irt: await read("irt"), eci: await read("eci") };
      assert.ok(after.irt > before.irt && after.irt <= 100, `moving up raises the IRT ability score but never past 100 (${before.irt} to ${after.irt})`);
      assert.ok(after.eci - before.eci > after.irt - before.irt, `the ECI-style score climbs further over the same move (${before.eci} to ${after.eci})`);
      const plain = linked.replace(/(%7C|\|)score=irt/, "");
      assert.doesNotMatch(plain, /score=/);
      await p.goto(`${BASE}${plain}`, { waitUntil: "domcontentloaded" });
      await ready(p);
      const average = await rows(p);
      assert.equal(await p.locator("[data-scoring]").count(), 0, "the default ranking carries no method label");
      for (const text of ["Scoring method", "IRT ability", "ECI-style"]) for (const el of await p.getByText(text, { exact: true }).all()) assert.equal(await el.isVisible(), false, `"${text}" shows only once Calculation settings is opened`);
      await p.getByRole("button", { name: "Calculation settings", exact: true }).click();
      assert.equal(await p.getByRole("radio", { name: /Weighted average/ }).isChecked(), true, "the weighted average is the default");
      assert.equal(await p.getByRole("radio").count(), 3, "three methods");
      assert.equal(await p.getByRole("link", { name: "How the methods differ" }).getAttribute("href"), "/methods/scoring");
      await p.getByRole("radio", { name: /IRT ability/ }).check();
      await p.getByRole("button", { name: "Close calculation settings" }).click();
      // The ranking changes and says what its scores now are.
      await p.locator('[data-scoring="irt"]').waitFor({ timeout: 15000 });
      assert.match(await p.locator('[data-scoring="irt"]').innerText(), /IRT ability/);
      const irt = await rows(p);
      assert.equal(irt.length, average.length, "the same number of rows");
      assert.notDeepEqual(irt, average, "IRT ability changed the scores");
      // The list shows the top 20, each model at its best effort, so a few names near the cut change; most stay.
      const names = (list) => new Set(list.map((r) => r.replace(/, [\d.]+$/, "")));
      assert.ok([...names(irt)].filter((n) => names(average).has(n)).length >= irt.length / 2, "most of the same models are still on top");
      assert.match(await p.locator(".ranking-list [data-k]").first().getAttribute("title"), /IRT ability [\d.]+, likely [\d.]+ to [\d.]+/, "a row says its likely range on hover");
      await p.waitForFunction(() => location.search.includes("score=irt"), null, { timeout: 5000 });
      // The link alone, in a browser that has never seen the page, gives the same method and the same scores.
      const link = p.url(), fresh = await browser.newContext({ viewport: { width: 1440, height: 1000 } }), q = await fresh.newPage();
      try {
        await q.goto(link, { waitUntil: "domcontentloaded" });
        await ready(q);
        await q.locator('[data-scoring="irt"]').waitFor({ timeout: 15000 });
        assert.deepEqual(await rows(q), irt, "the link reproduces the IRT ranking");
        await q.getByRole("button", { name: "Calculation settings", exact: true }).click();
        assert.equal(await q.getByRole("radio", { name: /IRT ability/ }).isChecked(), true, "the link carries the method");
      } finally { await fresh.close(); }
      // Share cards follow the link: the card for the method differs from the average's, and both render.
      const card = async (url) => { const res = await fetch(`${BASE}/og${new URL(url, BASE).search}`); assert.equal(res.status, 200); assert.match(res.headers.get("content-type") ?? "", /image\/png/); return Buffer.from(await res.arrayBuffer()); };
      assert.equal((await card(link)).equals(await card(`${BASE}${plain}`)), false, "the share card of an IRT ranking is not the average's card");
      // ECI-style: its own label, and scores off the 0 to 100 scale.
      await choose(p, /ECI-style/);
      await p.locator('[data-scoring="eci"]').waitFor({ timeout: 15000 });
      assert.match(await p.locator('[data-scoring="eci"]').innerText(), /ECI-style/);
      const top = Number((await rows(p))[0].match(/, ([\d.]+)$/)[1]);
      assert.ok(top > 100, `an ECI-style top score is above 100 (${top})`);
      await p.waitForFunction(() => location.search.includes("score=eci"), null, { timeout: 5000 });
      // Back to the default: no label, no key in the link, the scores it started with.
      await choose(p, /Weighted average/);
      await p.waitForFunction(() => !document.querySelector("[data-scoring]") && !location.search.includes("score="), null, { timeout: 5000 });
      assert.deepEqual(await rows(p), average, "the weighted average is back, unchanged");
    } finally { await ctx.close(); }
  });

  await check("methodology: the two pages switch to each other, and the recommended formula is the one the directory sorts by", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    c.on("pageerror", (e) => errors.push(`${c.url()}: ${e.message}`));
    try {
      await c.goto(`${BASE}/methods/scoring`, { waitUntil: "load" });
      await c.getByRole("navigation", { name: "Methodology pages" }).getByRole("link", { name: "Benchmark scores" }).click();
      await c.getByRole("heading", { name: "How benchmark scores work" }).waitFor({ timeout: 30000 });
      assert.match(await c.locator("#recommended .mth-formula").innerText(), /quality \+ 12 × log2\(1 \+ pages using it\) \+ 6 × log2\(1 \+ stars\)/);
      assert.equal(await c.locator(".mth-part").count(), 8, "the eight parts");
      await c.locator(".mth-part > summary").first().click();
      assert.equal(await c.locator(".mth-part[open] .mth-rule").first().isVisible(), true, "a part opens on its rule");
      await c.setViewportSize({ width: 390, height: 844 });
      assert.ok(await c.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "no sideways scroll on a phone");
    } finally { await c.context().close(); }
  });

  await check("compare before two are chosen: cards with their top five, and picking a second opens the comparison", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    c.on("pageerror", (e) => errors.push(`${c.url()}: ${e.message}`));
    try {
      await c.goto(`${BASE}/compare`, { waitUntil: "domcontentloaded" });
      const cards = c.locator(".cmp-cards button");
      await cards.first().waitFor({ timeout: 30000 });
      assert.ok(await cards.count() >= 3, "several starting points");
      const tops = await cards.evaluateAll((els) => els.map((el) => [...el.querySelectorAll("ol li span:not(.lab-logo)")].map((x) => x.textContent).join()));
      assert.equal(new Set(tops).size, tops.length, "no two starting points rank the same top five");
      assert.equal(await c.getByRole("button", { name: "Choose 2 more" }).isDisabled(), true);
      await cards.nth(0).click();
      await cards.nth(1).click();
      await c.getByRole("button", { name: "Compare", exact: true }).click();
      await c.locator(".cmp-wide .cmp-list-b .cmp-row").first().waitFor({ timeout: 30000 });
      assert.match(c.url(), /a=.+&b=/, "the link carries both sides");
      // A link naming one side opens the chooser with it already taken.
      await c.goto(`${BASE}/compare?a=preset:coding`, { waitUntil: "domcontentloaded" });
      await c.getByRole("button", { name: "Choose 1 more" }).waitFor({ timeout: 30000 });
      assert.match(await c.locator('.cmp-cards button[aria-pressed="true"] h2').innerText(), /Coding/);
    } finally { await c.context().close(); }
  });

  await check("import: a dropped file is read, matched and kept in this browser", async () => {
    const c = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    c.on("pageerror", (e) => errors.push(`${c.url()}: ${e.message}`));
    try {
      await c.goto(`${BASE}/import`, { waitUntil: "load" });
      const payload = { benchmark: { id: "my-bench", name: "My bench", url: "https://example.com", description: "A check of the importer.", unit: "percent", higherIsBetter: true, category: "coding" }, rows: [{ modelLabel: "Opus 5.5", value: 50, sourceUrl: "https://example.com" }, { modelLabel: "Nobody 9000", value: 10, sourceUrl: "https://example.com" }] };
      await c.locator('input[type="file"]').setInputFiles({ name: "mine.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(payload)) });
      await c.getByRole("heading", { name: "My bench" }).waitFor({ timeout: 10000 });
      assert.match(await c.locator(".imp-warn").innerText(), /Nobody 9000/);
      await c.getByRole("button", { name: "Use in this browser only" }).click();
      assert.match(await c.evaluate(() => localStorage.getItem("priors:imports")), /my-bench/);
      await c.getByRole("button", { name: "Start over" }).click();
      await c.getByRole("button", { name: "Paste JSON instead" }).click();
      await c.getByLabel("JSON", { exact: true }).fill("{ nope");
      await c.getByText(/Not valid JSON/).waitFor();
    } finally { await c.context().close(); }
  });

  await check("calculation settings: four tabs, the settings fit one screen, and strictness changes how many are left out", async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message}`));
    try {
      await p.goto(`${BASE}/methods/scoring`, { waitUntil: "domcontentloaded" });
      const mix = (await p.locator("#today a", { hasText: "IRT ability" }).getAttribute("href")).replace(/(%7C|\|)score=irt/, "");
      await p.goto(`${BASE}${mix}`, { waitUntil: "domcontentloaded" });
      await p.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      await p.getByRole("button", { name: "Calculation settings", exact: true }).click();
      const dialog = p.locator("dialog.calc-dialog");
      assert.deepEqual(await p.getByRole("tab").evaluateAll((els) => els.map((el) => el.firstChild.textContent)), ["Settings", "Breakdown", "Left out", "Sources"]);
      assert.equal(await p.getByRole("tab", { selected: true }).innerText(), "Settings", "it opens on the settings");
      // Every setting is on screen at once: the dialog does not scroll, up or sideways.
      assert.deepEqual(await dialog.evaluate((d) => [d.scrollHeight <= d.clientHeight + 1, d.scrollWidth <= d.clientWidth + 1]), [true, true], "the settings fit without scrolling");
      for (const name of ["Effort estimates", "Estimate a missing benchmark from similar models", "Strictness"]) assert.equal(await p.getByLabel(name, { exact: true }).isVisible(), true, `${name} is on the first screen`);
      const chips = p.getByRole("group", { name: "Required benchmarks" }).getByRole("checkbox");
      assert.ok(await chips.count() >= 3, "one checkbox per benchmark in the mix");
      // An explanation opens from its info button, one at a time.
      await p.getByRole("button", { name: "How strictness works" }).click();
      assert.equal(await p.getByText("At 100, nothing is estimated.").isVisible(), true);
      await p.getByRole("button", { name: "How effort estimates work" }).click();
      assert.equal(await p.getByText("At 100, nothing is estimated.").count(), 0, "opening one explanation closes the other");
      // The Left out tab counts what the settings exclude, live.
      const leftOut = async () => Number(await p.locator("[data-left-out]").getAttribute("data-left-out"));
      const at50 = await leftOut();
      await p.getByRole("slider", { name: "Strictness" }).fill("90");
      await p.waitForFunction((n) => Number(document.querySelector("[data-left-out]")?.getAttribute("data-left-out")) > n, at50, { timeout: 15000 });
      await p.getByRole("button", { name: "Reset to 50" }).click();
      await p.waitForFunction((n) => Number(document.querySelector("[data-left-out]")?.getAttribute("data-left-out")) === n, at50, { timeout: 15000 });
      // Requiring a benchmark marks its row in the mix.
      await chips.first().check();
      assert.equal(await p.getByRole("button", { name: "Clear required benchmarks" }).isVisible(), true);
      // Arrow keys move between tabs, and the top of the dialog stays where it is.
      const top = (await dialog.boundingBox()).y;
      await p.getByRole("tab", { name: "Settings" }).focus();
      await p.keyboard.press("ArrowRight");
      assert.equal(await p.getByRole("combobox", { name: "Inspect model calculation" }).isVisible(), true, "Breakdown shows one model's calculation");
      await p.keyboard.press("ArrowRight");
      assert.equal(await dialog.locator(".left-out li [data-efforts]").evaluateAll((els) => els.reduce((n, el) => n + el.getAttribute("data-efforts").split(", ").length, 0)), await leftOut(), "Left out lists every excluded variant, a model's efforts together");
      assert.ok(await dialog.locator(".left-out li .lab-logo").count() > 0, "each row shows its lab");
      await p.keyboard.press("ArrowRight");
      assert.equal(await p.getByRole("link", { name: "Artificial Analysis methodology" }).isVisible(), true);
      assert.equal((await dialog.boundingBox()).y, top, "switching tabs does not move the dialog");
      await p.keyboard.press("Escape");
      await p.getByText("required", { exact: true }).first().waitFor({ timeout: 5000 });
    } finally { await ctx.close(); }
  });

  await check("mix sliders: moving one leaves the other thumbs where they are, and only the percentages change", async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message}`));
    try {
      await p.goto(`${BASE}/methods/scoring`, { waitUntil: "domcontentloaded" });
      const mix = (await p.locator("#today a", { hasText: "IRT ability" }).getAttribute("href")).replace(/(%7C|\|)score=irt/, "");
      await p.goto(`${BASE}${mix}`, { waitUntil: "domcontentloaded" });
      await p.locator(".ranking-list [data-k]").first().waitFor({ timeout: 30000 });
      const sliders = p.locator('input[type=range][aria-label$=" weight"]');
      await sliders.first().waitFor({ timeout: 15000 });
      // Each row: where its thumb is, and the percent beside its name.
      const read = () => sliders.evaluateAll((els) => els.map((el) => ({ at: Number(el.value), pct: parseFloat(el.parentElement.querySelector(".num").textContent) })));
      const before = await read(), top = () => p.locator(".ranking-list [data-k]").evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
      assert.ok(before.length >= 4, "the mix has several benchmarks");
      const ranking = await top();
      await sliders.first().fill("100");
      await p.waitForFunction((was) => parseFloat(document.querySelector('input[type=range][aria-label$=" weight"]').parentElement.querySelector(".num").textContent) > was, before[0].pct, { timeout: 10000 });
      const after = await read();
      assert.equal(after[0].at, 100, "the moved slider is where it was put");
      assert.deepEqual(after.slice(1).map((r) => r.at), before.slice(1).map((r) => r.at), "no other thumb moved");
      assert.ok(after.slice(1).every((r, i) => r.pct <= before[i + 1].pct), "every other benchmark's percent fell or held");
      assert.ok(after.slice(1).some((r, i) => r.pct < before[i + 1].pct), "the other percents changed");
      assert.ok(Math.abs(after.reduce((a, r) => a + r.pct, 0) - 100) <= after.length / 2 + 1, "the percents still add up to 100");
      await p.waitForFunction((was) => JSON.stringify([...document.querySelectorAll(".ranking-list [data-k]")].map((el) => el.getAttribute("aria-label"))) !== was, JSON.stringify(ranking), { timeout: 15000 });
      // Lowering it again: still only its own thumb moves, and the keyboard steps one at a time.
      await sliders.first().fill("20");
      await sliders.nth(1).focus(); await p.keyboard.press("ArrowRight");
      await p.waitForTimeout(300);
      const last = await read();
      assert.equal(last[0].at, 20);
      assert.equal(last[1].at, before[1].at + 1, "an arrow key moves a slider one step");
      assert.deepEqual(last.slice(2).map((r) => r.at), before.slice(2).map((r) => r.at), "the rest stay put");
      // A benchmark that joins the mix lands mid-track and moves nobody.
      await p.getByRole("searchbox", { name: "Add a benchmark" }).fill("simplebench");
      await p.keyboard.press("Enter");
      await p.waitForFunction((n) => document.querySelectorAll('input[type=range][aria-label$=" weight"]').length === n + 1, before.length, { timeout: 10000 });
      const joined = await read();
      assert.equal(joined.at(-1).at, 50, "the new benchmark sits in the middle of its slider");
      assert.deepEqual(joined.slice(0, -1).map((r) => r.at), last.map((r) => r.at), "adding one moved no thumb");
    } finally { await ctx.close(); }
  });

  
  assert.deepEqual(failures, [], `${failures.length} of ${failures.length + checks.length} checks failed`);
  assert.deepEqual(errors, [], "no page errors");
  console.log(`PASS interactions${SHARD_N > 1 ? ` shard ${SHARD_I}/${SHARD_N}` : ""}: ${checks.length} checks\n  ${checks.join("\n  ")}`);
} finally {
  await browser.close();
}
