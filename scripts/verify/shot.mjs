#!/usr/bin/env node
/**
 * Screenshots of pages of this app, ready the moment each page stops changing: no networkidle, no guessed sleeps.
 *   npm run shot -- /models /benchmarks                      desktop and phone, light, from BASE (default http://localhost:48740)
 *   npm run shot -- /builder --sizes 1440x900 --dark         light and dark; --sizes takes any list of WxH
 *   npm run shot -- /rank --click "text=Start" --eval "document.title"
 * --click SEL, --hover SEL, --press KEY, --scroll SEL and --eval JS run in the order given, each once the page has settled
 * from the one before. --full takes the whole page, --sel SEL one element, --out DIR the folder, --base URL another server.
 * All pages share one browser and load side by side. Each line says what an eye would miss: the HTTP status, sideways
 * scroll, console errors, what --eval returned. Exits 1 on an error status, a script error, a step that failed or sideways
 * scroll. Analytics is blocked, so looking at the live site does not count as a visit.
 */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const STEPS = ["click", "hover", "press", "scroll", "eval"];
const targets = [],
  steps = [],
  opt = { sizes: "1440x900,390x844", base: process.env.BASE ?? "http://localhost:48740" };
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  const name = args[i].replace(/^--/, "");
  if (!args[i].startsWith("--")) targets.push(args[i]);
  else if (name === "dark" || name === "full") opt[name] = true;
  else if (![...STEPS, "sizes", "base", "out", "sel"].includes(name) || args[i + 1] === undefined) {
    console.error(`unknown or empty option ${args[i]}`);
    process.exit(2);
  } else if (STEPS.includes(name)) steps.push([name, args[++i]]);
  else opt[name] = args[++i];
}
if (!targets.length) {
  console.error(
    "usage: npm run shot -- <path or URL>... [--sizes 1440x900,390x844] [--dark] [--click SEL] [--eval JS] [--full] [--sel SEL] [--out DIR]",
  );
  process.exit(2);
}
const out = path.resolve(opt.out ?? mkdtempSync(path.join(tmpdir(), "priors-shot-")));
mkdirSync(out, { recursive: true });
const SETTLE_MS = 10_000,
  STILL_MS = 120;

/** Waits until nothing is loading and two pictures in a row are the same. Returns the picture, and whether it did settle. */
async function settle(page, loading, take) {
  const until = Date.now() + SETTLE_MS;
  await page.evaluate(() => document.fonts.ready.then(() => {}));
  let before;
  while (Date.now() < until) {
    const now = await take();
    if (!loading.size && before?.equals(now)) return { image: now, still: true };
    before = now;
    await page.waitForTimeout(STILL_MS);
  }
  return { image: before ?? (await take()), still: false };
}

const browser = await chromium.launch();
let bad = false;
async function shoot({ target, size, scheme }) {
  const t0 = Date.now(),
    [width, height] = size.split("x").map(Number),
    phone = width < 700;
  const url = new URL(target, opt.base).href;
  const context = await browser.newContext({
    viewport: { width, height },
    colorScheme: scheme,
    deviceScaleFactor: phone ? 2 : 1,
    isMobile: phone,
    hasTouch: phone,
  });
  const notes = [],
    errors = [],
    loading = new Set();
  let failed = false;
  try {
    const page = await context.newPage();
    await page.route("**/ingest/**", (r) => r.abort());
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error" && !/\/ingest\/|ERR_FAILED/.test(m.text() + m.location().url)) errors.push(m.text());
    });
    page.on("request", (r) => {
      if (!/\/ingest\//.test(r.url()) && !["websocket", "eventsource", "ping"].includes(r.resourceType()))
        loading.add(r);
    });
    for (const done of ["requestfinished", "requestfailed"]) page.on(done, (r) => loading.delete(r));
    const take = () =>
      opt.sel ? page.locator(opt.sel).first().screenshot() : page.screenshot({ fullPage: !!opt.full });
    const res = await page.goto(url, { waitUntil: "load", timeout: 60_000 });
    // While stepping, the window is enough to tell the page is still; the picture asked for is taken at the end.
    const look = () => page.screenshot();
    for (const [step, value] of steps) {
      await settle(page, loading, look);
      const at = page.locator(value).first(),
        limit = { timeout: 5000 };
      if (step === "eval") notes.push(`eval ${JSON.stringify(await page.evaluate(value))}`);
      else if (step === "press") await page.keyboard.press(value);
      else if (step === "scroll") await at.scrollIntoViewIfNeeded(limit);
      else await at[step](limit);
    }
    const { image, still } = await settle(page, loading, take);
    if (!still) notes.push(loading.size ? `still loading ${[...loading][0].url().slice(0, 90)}` : "still moving");
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    if (sideways > 0) {
      failed = true;
      notes.push(`scrolls ${sideways}px sideways`);
    }
    if (!res?.ok()) failed = true;
    notes.unshift(String(res?.status() ?? "no answer"));
    const name = `${new URL(url).pathname.replace(/[^a-z0-9.]+/gi, "-").replace(/^-|-$/g, "") || "home"}-${targets.indexOf(target)}-${size}${scheme === "dark" ? "-dark" : ""}.png`;
    writeFileSync(path.join(out, name), image);
    notes.push(path.join(out, name));
  } catch (e) {
    failed = true;
    notes.push(e.message.split("\n")[0]);
  } finally {
    await context.close();
  }
  if (errors.length) {
    failed = true;
    notes.push(`${errors.length} errors: ${errors[0].slice(0, 200)}`);
  }
  bad ||= failed;
  console.log(
    `${failed ? "FAIL" : "ok  "} ${target} ${size} ${scheme} ${((Date.now() - t0) / 1000).toFixed(1)}s  ${notes.join("  ")}`,
  );
}

const queue = targets.flatMap((target) =>
  opt.sizes
    .split(",")
    .flatMap((size) => (opt.dark ? ["light", "dark"] : ["light"]).map((scheme) => ({ target, size, scheme }))),
);
await Promise.all(
  Array.from({ length: Math.min(4, queue.length) }, async () => {
    while (queue.length) await shoot(queue.shift());
  }),
);
await browser.close();
process.exit(bad ? 1 : 0);
