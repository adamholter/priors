/**
 * Who a page is being drawn for. Link-preview crawlers cap page size, so they get the tags and a tiny body; search engines get the app plus a
 * summary; browsers get the app. Shared by the pages (`link-preview.tsx`), the CDN rules (`next.config.ts`) and the Cloudflare edge (`edge-cache.ts`).
 */
const PREVIEW =
  "twitterbot|facebookexternalhit|facebot|linkedinbot|slackbot|slack-imgproxy|discordbot|telegrambot|whatsapp|applebot|redditbot|embedly|skypeuripreview|iframely|bluesky|cardyb|mastodon|pinterest|vkshare";
/** Search engines, and the assistants that search for people. Most assistants run no scripts, so what is not in the response does not exist for them. */
const SEARCH =
  "googlebot|google-inspectiontool|bingbot|duckduckbot|yandex|baiduspider|gptbot|oai-searchbot|chatgpt-user|perplexity|claudebot|claude-user|claude-searchbot";
const BROWSER = "applewebkit|gecko/|chrome/|safari/|firefox/";
const PREVIEW_RE = new RegExp(PREVIEW, "i"),
  SEARCH_RE = new RegExp(SEARCH, "i"),
  BROWSER_RE = new RegExp(BROWSER, "i");

export const isSearchAgent = (ua: string) => SEARCH_RE.test(ua);
/** Named preview crawlers, plus anything that isn't a real browser (X also fetches with a bare "Mozilla/5.0"). */
export const isPreviewAgent = (ua: string) => PREVIEW_RE.test(ua) || (!SEARCH_RE.test(ua) && !BROWSER_RE.test(ua));
/** A browser, which gets the same page as every other browser. */
export const isBrowserAgent = (ua: string) => BROWSER_RE.test(ua) && !PREVIEW_RE.test(ua) && !SEARCH_RE.test(ua);

/** Header rules match case and the whole value, so each letter lists both cases. */
const anyCase = (names: string) => `.*(?:${names.replace(/[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`)}).*`;
const agent = (names: string) => [{ type: "header" as const, key: "user-agent", value: anyCase(names) }];
/** `isBrowserAgent` as conditions for a rule in `next.config.ts`. */
export const FROM_BROWSER = { has: agent(BROWSER), missing: agent(`${PREVIEW}|${SEARCH}`) };
/** Everyone else, as two rules: a named crawler or search engine, or nothing that looks like a browser. */
export const FROM_CRAWLER = [{ has: agent(`${PREVIEW}|${SEARCH}`) }, { missing: agent(BROWSER) }];
/** The query a crawler's request is given on the way in, so the CDN looks it up apart from a browser's copy of the same page. */
export const CRAWLER_PARAM = "crawler";
