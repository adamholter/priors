import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "../../convex/_generated/api";
import schema from "../../convex/schema";

const database = () =>
  convexTest(schema, {
    "./_generated/server.js": () => import("../../convex/_generated/server"),
    "./lineups.ts": () => import("../../convex/lineups"),
  });
const fit = {
  focus: "general",
  lineup: ["one", "two"],
  weights: { aa: 100 },
  fitScore: 99,
  strictness: 50,
  exact: false,
  snapshotDate: "2026-12-12",
};
const vote = { ...fit, secret: "test-relay", browser: "a".repeat(64), network: "b".repeat(64) };

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("AGENT_SERVER_SECRET", vote.secret);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

it("requires the site relay before a ranking reaches the library, counts or PriorsBench", async () => {
  const t = database();
  // A client on an older build only supplies the fit.
  await expect(t.mutation(api.lineups.record, fit as typeof vote)).rejects.toThrow();
  await expect(t.mutation(api.lineups.record, { ...vote, secret: "not-a-key" })).rejects.toThrow();
  vi.stubEnv("AGENT_SERVER_SECRET", "");
  await expect(t.mutation(api.lineups.record, vote)).rejects.toThrow();
  expect(await t.query(api.lineups.count, {})).toBe(0);
});

it("records a browser once even across concurrent refits, without attaching vote checks to the ranking", async () => {
  const t = database();
  const results = await Promise.all([
    t.mutation(api.lineups.record, vote),
    t.mutation(api.lineups.record, { ...vote, network: "c".repeat(64), lineup: ["two", "one"] }),
  ]);
  expect(results.sort()).toEqual([false, true]);
  const rows = await t.run((ctx) => ctx.db.query("lineups").collect());
  expect(rows).toHaveLength(1);
  const { secret, browser, network } = vote;
  for (const value of [secret, browser, network]) expect(JSON.stringify(rows)).not.toContain(value);
  expect((await t.query(api.lineups.forBench, { paginationOpts: { numItems: 10, cursor: null } })).page).toHaveLength(
    1,
  );
  expect((await t.query(api.lineups.top, { focus: fit.focus }))[0].count).toBe(1);
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(await t.run((ctx) => ctx.db.query("lineupLimits").collect())).toEqual([]);
  expect(await t.query(api.lineups.count, {})).toBe(1);
});

it("allows a shared network but caps new browser tickets", async () => {
  const t = database();
  const results = [];
  for (const key of ["c", "d", "e", "f"])
    results.push(await t.mutation(api.lineups.record, { ...vote, browser: key.repeat(64) }));
  expect(results).toEqual([true, true, true, false]);
  expect(await t.query(api.lineups.count, {})).toBe(3);
  await t.finishAllScheduledFunctions(vi.runAllTimers);
});
