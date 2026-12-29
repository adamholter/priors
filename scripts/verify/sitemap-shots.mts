/**
 * Takes the screenshots `/sitemap` shows: every page in SHOT_PAGES (src/components/sitemap/pages.ts), light and dark, at 1280x800,
 * written to public/sitemap/<name>-<theme>.jpg at half size. Take them from a production build (`npx next build && npx next start -p 48782`).
 * Explore's published pages come from Convex: a build without .env.local shows none, so take `--only explore` from https://mypriors.com.
 * A page's name is its path with slashes as dashes (`builder`, `methods-scoring`); --only retakes just those, after a redesign.
 * Usage: npx tsx scripts/verify/sitemap-shots.mts [base URL, default $BASE or http://localhost:48740] [--only builder,models]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import sharp from "sharp";
import { SHOT_PAGES, SHOT_SIZE, SHOT_THEMES, shotSrc } from "../../src/components/sitemap/pages";

const args = process.argv.slice(2),
  at = args.indexOf("--only");
const only = at >= 0 ? (args[at + 1] ?? "").split(",").filter(Boolean) : null;
const BASE = (
  args.find((a, i) => !a.startsWith("--") && (at < 0 || i !== at + 1)) ??
  process.env.BASE ??
  "http://localhost:48740"
).replace(/\/$/, "");
const unknown = only?.filter((n) => !SHOT_PAGES.some((p) => p.shot === n)) ?? [];
if (unknown.length || (only && !only.length)) {
  console.error(
    `Unknown page ${unknown.join(", ") || "(none given)"}. Names: ${SHOT_PAGES.map((p) => p.shot).join(", ")}`,
  );
  process.exit(1);
}
const pages = SHOT_PAGES.filter((p) => !only || only.includes(p.shot));
const VIEW = { width: SHOT_SIZE.w * 2, height: SHOT_SIZE.h * 2 },
  OUT = path.join(process.cwd(), "public");

// SwiftShader so the 3D view draws in a headless browser.
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
let total = 0;
try {
  for (const p of pages)
    for (const theme of SHOT_THEMES) {
      // The theme as a returning visitor's choice (what the inline theme script reads), and reduced motion so charts draw without animating.
      const context = await browser.newContext({ viewport: VIEW, colorScheme: theme, reducedMotion: "reduce" });
      await context.addCookies([{ name: "priors_theme", value: theme, url: BASE }]);
      await context.addInitScript((t) => {
        try {
          localStorage.setItem("priors:theme", t);
          localStorage.removeItem("priors:site-theme");
        } catch {
          /* none */
        }
      }, theme);
      const page = await context.newPage();
      const res = await page.goto(BASE + p.href, { waitUntil: "networkidle", timeout: 90_000 });
      if (!res?.ok()) throw new Error(`${p.href}: ${res?.status()}`);
      await page.evaluate(() => document.fonts.ready);
      // Charts, logos and the 3D scene settle after the network does.
      await page.waitForTimeout(p.shot === "3d" ? 4000 : 1500);
      const png = await page.screenshot({ type: "png" });
      const jpg = await sharp(png)
        .resize(SHOT_SIZE.w, SHOT_SIZE.h, { kernel: "lanczos3" })
        .jpeg({ quality: 72, mozjpeg: true })
        .toBuffer();
      const file = path.join(OUT, shotSrc(p.shot, theme));
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, jpg);
      total += jpg.length;
      console.log(`${path.relative(process.cwd(), file)}  ${(jpg.length / 1024).toFixed(1)} KB`);
      await context.close();
    }
} finally {
  await browser.close();
}
console.log(`${pages.length * SHOT_THEMES.length} shots, ${(total / 1024).toFixed(0)} KB`);
