/**
 * Where a plan's figures apply, for plans whose allowance is spent in one tool. Google AI's are Antigravity's: Google's other coding access is a
 * separate, much smaller pool that SemiAnalysis measured on both Ultra plans (11 December 2026). Antigravity's Claude models have a pool of their
 * own that nobody has published a figure for, so they stay "not measured". Shown on `/subsidies` and sent by `/api/plan-prices`.
 */
export interface PlanNote {
  /** The tool the plan's figures were measured in. */ usedIn: string;
  note: string;
  source?: string;
}

const outside = (usd: number): PlanNote => ({
  usedIn: "Antigravity",
  note: `Measured in Antigravity. In other coding tools the plan gives about $${usd} of Gemini 4 Neon a month at API prices.`,
  source: "https://x.com/SemiAnalysis_/status/2131419553854865842",
});
const NOTES: Record<string, PlanNote> = {
  "Google AI Pro": { usedIn: "Antigravity", note: "Measured in Antigravity." },
  "Google AI Ultra 5x": outside(100),
  "Google AI Ultra 20x": outside(200),
};
export const planNote = (plan: string): PlanNote | undefined => NOTES[plan];
