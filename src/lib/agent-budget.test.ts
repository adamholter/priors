import { convexTest } from "convex-test";
import { afterEach, expect, it, vi } from "vitest";
import { api } from "../../convex/_generated/api";
import schema from "../../convex/schema";

const modules = {
  "./_generated/server.js": () => import("../../convex/_generated/server"),
  "./agentBudget.ts": () => import("../../convex/agentBudget"),
};
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it("a call that ends after midnight settles on the day it was reserved from", async () => {
  vi.stubEnv("AGENT_SERVER_SECRET", "s");
  vi.useFakeTimers({ toFake: ["Date"] });
  const t = convexTest(schema, modules),
    at = (time: string) => vi.setSystemTime(new Date(time));
  const hold = { secret: "s", estimateUsd: 0.5 },
    bill = { secret: "s", userId: "ann", estimateUsd: 0.5, actualUsd: 0.1 };
  at("2026-12-24T23:59:50Z");
  const day = (await t.mutation(api.agentBudget.reserve, hold)) as string;
  at("2026-12-25T00:00:05Z");
  await t.mutation(api.agentBudget.reserve, hold);
  await t.mutation(api.agentBudget.settle, { ...bill, day });
  const rows = await t.run(async (ctx) =>
    (await ctx.db.query("agentSpend").collect()).map(({ day, reservedUsd, spentUsd }) => ({
      day,
      reservedUsd,
      spentUsd,
    })),
  );
  expect(rows).toEqual([
    { day: "2026-12-24", reservedUsd: 0, spentUsd: 0.1 },
    { day: "2026-12-25", reservedUsd: 0.5, spentUsd: 0 },
  ]);
});
