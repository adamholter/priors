/** Plans a new subscriber can no longer buy. */
export const isClosedPlan = (plan: string) => /\blegacy\b|existing subscribers/i.test(plan);
