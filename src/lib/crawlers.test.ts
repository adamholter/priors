import { expect, it } from "vitest";
import config from "../../next.config";
import { isBrowserAgent, isPreviewAgent, isSearchAgent } from "./crawlers";

const BROWSERS = [
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; rv:140.0) Gecko/20100101 Firefox/140.0",
];
const CRAWLERS = ["Twitterbot/1.0", "Mozilla/5.0", "curl/8.5.0", "", "facebookexternalhit/1.1",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.1.1 Safari/605.1.15 (Applebot/0.1)",
  "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)"];
const SEARCH = ["Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/140.0.0.0 Safari/537.36"];

/** Whether the header rule for a page applies, tested as Next and Vercel do: the whole value, case kept. */
async function stored(source: string, ua: string, dest?: string) {
  const rule = (await config.headers!()).find((r) => r.source === source)!;
  const sent: Record<string, string | undefined> = { "user-agent": ua, "sec-fetch-dest": dest };
  const holds = (c: { key?: string; value?: string }) => { const v = sent[c.key!]; return !!v && new RegExp(`^${c.value}$`).test(v); };
  expect(rule.headers.find((h) => h.key === "Vary")?.value).toContain("sec-fetch-dest");
  return rule.has!.every(holds) && !rule.missing!.some(holds);
}

// These pages answer crawlers with a different body, so a crawler's copy in the CDN would be served to people.
it.each(["/", "/builder", "/labs/:id", "/models/:id", "/benchmarks/:slug((?!claim$)[^/]+)"])("stores only a browser's copy of %s", async (source) => {
  for (const ua of BROWSERS) {
    expect(isBrowserAgent(ua) && !isPreviewAgent(ua) && !isSearchAgent(ua)).toBe(true);
    for (const dest of ["document", "empty"]) expect(await stored(source, ua, dest)).toBe(true);
    expect(await stored(source, ua)).toBe(false);
  }
  for (const ua of [...CRAWLERS, ...SEARCH]) for (const dest of [undefined, "document"]) expect(await stored(source, ua, dest)).toBe(false);
});
it("tells crawlers, search engines and browsers apart", () => {
  for (const ua of CRAWLERS) expect(isPreviewAgent(ua)).toBe(true);
  for (const ua of SEARCH) { expect(isPreviewAgent(ua)).toBe(false); expect(isSearchAgent(ua)).toBe(true); expect(isBrowserAgent(ua)).toBe(false); }
});
