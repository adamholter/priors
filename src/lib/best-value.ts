import type { ModelAvailability } from "./model-availability";
import { isClosedPlan } from "./plan-subsidies";

/**
 * The cheapest ways to run a model: the plan on sale that gives the most API value per dollar (the lower fee when plans tie), the lowest-fee
 * plan when that is another one, a free tier, and the first provider (they come cheapest first).
 */
export function bestValue({ plans, providers }: Pick<ModelAvailability, "plans" | "providers">) {
  const sold = plans.filter((p) => !p.free && !isClosedPlan(p.plan) && p.feeUsd != null),
    byFee = [...sold].sort((a, b) => a.feeUsd! - b.feeUsd!);
  const best = byFee.filter((p) => p.ratio).sort((a, b) => a.ratio! - b.ratio!)[0];
  const cheapest = byFee.find((p) => p.ratio) ?? byFee[0];
  const api = providers.find((p) => p.input != null && p.output != null);
  return { best, cheapest: cheapest !== best ? cheapest : undefined, free: plans.find((p) => p.free), api };
}
