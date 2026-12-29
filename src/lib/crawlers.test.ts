import { expect, it } from "vitest";
import config from "../../next.config";
import { isBrowserAgent, isPreviewAgent, isSearchAgent } from "./crawlers";

const BROWSERS = [
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; rv:140.0) Gecko/20100101 Firefox/140.0",
];
const CRAWLERS = [
  "Twitterbot/1.0",
  "Mozilla/5.0",
  "curl/8.5.0",
  "",
  "facebookexternalhit/1.1",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.1.1 Safari/605.1.15 (Applebot/0.1)",
  "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
];
const SEARCH = [
  "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/140.0.0.0 Safari/537.36",
  "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; OAI-SearchBot/1.3; +https://openai.com/searchbot)",
];

type Rule = { source: string; has?: { key?: string; value?: string }[]; missing?: { key?: string; value?: string }[] };
/** Whether a rule applies, tested as Next and Vercel do: the whole value, case kept. */
const applies = (rule: Rule, ua: string) => {
  const holds = (c: { value?: string }) => new RegExp(`^${c.value}$`).test(ua);
  return (rule.has ?? []).every(holds) && !(rule.missing ?? []).some(holds);
};

// These pages answer crawlers with a different body. The CDN keys a page by its address, so a crawler's copy must never be stored, and a crawler must
// never look up a browser's.
it.each(["/", "/builder", "/labs/:id", "/models/:id", "/benchmarks", "/benchmarks/:id((?!claim$)[^/]+)"])(
  "keeps a browser's copy of %s apart from a crawler's",
  async (source) => {
    const stored = (await config.headers!()).find((r) => r.source === source)!;
    const { beforeFiles } = (await config.rewrites!()) as { beforeFiles: (Rule & { destination: string })[] };
    const apart = beforeFiles.filter((r) => r.source === source);
    expect(apart.every((r) => r.destination.endsWith("?crawler=1"))).toBe(true);
    for (const ua of BROWSERS) {
      expect(applies(stored, ua)).toBe(true);
      expect(apart.some((r) => applies(r, ua))).toBe(false);
    }
    for (const ua of [...CRAWLERS, ...SEARCH]) {
      expect(applies(stored, ua)).toBe(false);
      expect(apart.some((r) => applies(r, ua))).toBe(true);
    }
  },
);
it("tells crawlers, search engines and browsers apart", () => {
  for (const ua of BROWSERS) expect(isBrowserAgent(ua) && !isPreviewAgent(ua) && !isSearchAgent(ua)).toBe(true);
  for (const ua of CRAWLERS) expect(isPreviewAgent(ua)).toBe(true);
  for (const ua of SEARCH) {
    expect(isPreviewAgent(ua)).toBe(false);
    expect(isSearchAgent(ua)).toBe(true);
    expect(isBrowserAgent(ua)).toBe(false);
  }
});
