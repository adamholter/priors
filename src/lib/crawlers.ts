/**
 * Who a page is being drawn for. Link-preview crawlers cap page size, so they get the tags and a tiny body; search engines get the app plus a
 * summary; browsers get the app. Shared by the pages (`link-preview.tsx`), the CDN rules (`next.config.ts`) and the Cloudflare edge (`edge-cache.ts`).
 */
const PREVIEW = "twitterbot|facebookexternalhit|facebot|linkedinbot|slackbot|slack-imgproxy|discordbot|telegrambot|whatsapp|applebot|redditbot|embedly|skypeuripreview|iframely|bluesky|cardyb|mastodon|pinterest|vkshare";
const SEARCH = "googlebot|bingbot|duckduckbot|yandex|baiduspider";
const BROWSER = "applewebkit|gecko/|chrome/|safari/|firefox/";
const PREVIEW_RE = new RegExp(PREVIEW, "i"), SEARCH_RE = new RegExp(SEARCH, "i"), BROWSER_RE = new RegExp(BROWSER, "i");

export const isSearchAgent = (ua: string) => SEARCH_RE.test(ua);
/** Named preview crawlers, plus anything that isn't a real browser (X also fetches with a bare "Mozilla/5.0"). */
export const isPreviewAgent = (ua: string) => PREVIEW_RE.test(ua) || (!SEARCH_RE.test(ua) && !BROWSER_RE.test(ua));
/** A browser, which gets the same page as every other browser. */
export const isBrowserAgent = (ua: string) => BROWSER_RE.test(ua) && !PREVIEW_RE.test(ua) && !SEARCH_RE.test(ua);

/** Header rules match case and the whole value, so each letter lists both cases. */
const anyCase = (names: string) => `.*(?:${names.replace(/[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`)}).*`;
/**
 * The `isBrowserAgent` test as a `next.config.ts` header condition, for requests a browser marks with `Sec-Fetch-Dest`. Crawlers do not send that
 * header, so a response that varies on it is stored apart from what they are served.
 */
export const FROM_BROWSER = {
  has: [{ type: "header" as const, key: "sec-fetch-dest", value: "document|iframe|empty" }, { type: "header" as const, key: "user-agent", value: anyCase(BROWSER) }],
  missing: [{ type: "header" as const, key: "user-agent", value: anyCase(`${PREVIEW}|${SEARCH}`) }],
};
