/**
 * Monthly bills, in dollars, as of November 2026. Vercel is mostly rebuilds, and it grows with traffic. PostHog went to its paid,
 * usage-billed plan on 2026-11-16 once session replays passed the free 5,000 a month: about 1,350 recordings and 52,000 events a day
 * (Nov 16 to 18) is about 40,000 recordings ($137 at PostHog's tiers) and 1.6M events ($28) a month.
 */
const HOSTING = 70, SMALL = 1.1, CLERK_PRO = 25, POSTHOG = 165;
export const BILL = Math.round(HOSTING + SMALL + CLERK_PRO + POSTHOG);

export type CostId = "analytics" | "hosting" | "signin" | "small" | "database";
export const COSTS: { id: CostId; name: string; usd: number; note: string; detail: string }[] = [
  { id: "analytics", name: "Analytics (PostHog)", usd: POSTHOG, note: "~$165", detail: "Usage stats and session replays, billed by use past the free allowance. Estimated from this month's traffic" },
  { id: "hosting", name: "Hosting (Vercel)", usd: HOSTING, note: "$70", detail: "Servers and the work of rebuilding the site" },
  { id: "signin", name: "Sign-in (Clerk Pro)", usd: CLERK_PRO, note: "$25", detail: "Keeps you signed in for months instead of 7 days. Funded by supporters" },
  { id: "small", name: "Domain and AI assistant", usd: SMALL, note: "$1", detail: "mypriors.com plus about ten cents of AI" },
  { id: "database", name: "Database (Convex)", usd: 0, note: "Free", detail: "On Convex's free plan" },
];
