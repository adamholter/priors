import { configItem } from "@/data/load";

/**
 * What Priors costs a month, in dollars, from the latest bills. `scripts/ops/update-costs.mts` writes them to the site's config, so a new bill needs
 * no deploy (docs/operations.md, "The support page's costs").
 */
export interface Bills {
  hosting: number;
  signin: number;
  database: number;
  analytics: number;
}
/** For local runs, tests and a failed read: the bills paid in December 2026, with PostHog's paid usage capped at $0 since the 16th. */
export const LAST_KNOWN: Bills = { hosting: 216.27, signin: 25, database: 5.44, analytics: 0 };
/** The domain is $11.08 a year. */
const DOMAIN_AND_AI = 11.08 / 12 + 0.1;

export type CostId = keyof Bills | "small";
export interface CostLine {
  id: CostId;
  name: string;
  usd: number;
  detail: string;
}
export interface Costs {
  bill: number;
  lines: CostLine[];
}

/** Each line in whole dollars, and the bill as the sum of those, so the page always adds up. */
export function costsOf(b: Bills): Costs {
  const lines = (
    [
      {
        id: "hosting",
        name: "Hosting (Vercel)",
        usd: b.hosting,
        detail: "Servers and the work of rebuilding the site",
      },
      {
        id: "signin",
        name: "Sign-in (Clerk Pro)",
        usd: b.signin,
        detail: "Keeps you signed in for months instead of 7 days. Funded by supporters",
      },
      {
        id: "database",
        name: "Database (Convex)",
        usd: b.database,
        detail: "Accounts and saved rankings. Shared with my smaller apps",
      },
      {
        id: "small",
        name: "Domain and AI assistant",
        usd: DOMAIN_AND_AI,
        detail: "mypriors.com plus about ten cents of AI",
      },
      {
        id: "analytics",
        name: "Analytics (PostHog)",
        usd: b.analytics,
        detail: `Usage stats, errors and some session replays${b.analytics ? "" : ", within the free allowance"}`,
      },
    ] satisfies CostLine[]
  ).map((l): CostLine => ({ ...l, usd: Math.round(l.usd) }));
  return { bill: lines.reduce((t, l) => t + l.usd, 0), lines };
}

export const validBills = (b: Bills | null | undefined): b is Bills =>
  !!b && (Object.keys(LAST_KNOWN) as (keyof Bills)[]).every((k) => Number.isFinite(b[k]) && b[k] >= 0);

export async function loadCosts(): Promise<Costs> {
  const live = await configItem<Bills>("supportCosts").catch(() => null);
  return costsOf(validBills(live) ? live : LAST_KNOWN);
}
