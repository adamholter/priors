// Monthly estimates in dollars. PostHog paid usage is capped at $0 as of December 16, 2026.
const HOSTING = 70, SMALL = 1.1, CLERK_PRO = 25, POSTHOG = 0;
export const BILL = Math.round(HOSTING + SMALL + CLERK_PRO + POSTHOG);

export type CostId = "analytics" | "hosting" | "signin" | "small" | "database";
export const COSTS: { id: CostId; name: string; usd: number; note: string; detail: string }[] = [
  { id: "hosting", name: "Hosting (Vercel)", usd: HOSTING, note: "$70", detail: "Servers and the work of rebuilding the site" },
  { id: "signin", name: "Sign-in (Clerk Pro)", usd: CLERK_PRO, note: "$25", detail: "Keeps you signed in for months instead of 7 days. Funded by supporters" },
  { id: "small", name: "Domain and AI assistant", usd: SMALL, note: "$1", detail: "mypriors.com plus about ten cents of AI" },
  { id: "analytics", name: "Analytics (PostHog)", usd: POSTHOG, note: "$0", detail: "Usage stats, errors and some session replays, within the free allowance" },
  { id: "database", name: "Database (Convex)", usd: 0, note: "Free", detail: "On Convex's free plan" },
];
