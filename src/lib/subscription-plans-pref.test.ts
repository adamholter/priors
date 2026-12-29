import { afterEach, expect, it, vi } from "vitest";
import { loadSnapshot } from "@/data/load";
import { defaultConfig } from "@/engine";
import { decodeIndex, encodeIndex } from "./url";
import { planPicker, SUBSCRIPTION_PLANS_KEY } from "./subscription-plans-pref";

afterEach(() => vi.unstubAllGlobals());

it("applies a whole tier once, round trips its picks, and allows one lab to change independently", async () => {
  const snapshot = (await loadSnapshot("2026-12-12"))!;
  const notify = vi.fn(),
    setItem = vi.fn(),
    removeItem = vi.fn(),
    update = vi.fn();
  vi.stubGlobal("window", { dispatchEvent: notify });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem, removeItem });
  const config = defaultConfig(snapshot),
    picker = planPicker(snapshot, config, {}, update);
  expect(picker.activeTier).toBeUndefined();
  expect(picker.tiers).toEqual([20, 100, 200]);
  picker.onTier(100);
  expect(update).toHaveBeenCalledTimes(1);
  const subscriptionPlans = update.mock.calls[0][0];
  expect(subscriptionPlans).toMatchObject({
    openai: "ChatGPT Pro 10x",
    anthropic: "Claude Max 5x",
    google: "Google AI Ultra 5x",
  });
  expect(notify).toHaveBeenCalledTimes(1);
  expect(setItem).toHaveBeenCalledWith(SUBSCRIPTION_PLANS_KEY, JSON.stringify(subscriptionPlans));
  const linked = decodeIndex(encodeIndex({ ...config, subscriptionPlans }), "linked")!;
  const picked = planPicker(snapshot, linked, { openai: "ChatGPT Plus" }, update);
  expect(picked.activeTier).toBe(100);
  picked.onChange("openai", "ChatGPT Plus");
  const custom = update.mock.calls[1][0];
  expect(custom).toEqual({ ...subscriptionPlans, openai: "ChatGPT Plus" });
  expect(planPicker(snapshot, { subscriptionPlans: custom }, {}, update).activeTier).toBeUndefined();
  picked.onReset();
  expect(removeItem).toHaveBeenCalledWith(SUBSCRIPTION_PLANS_KEY);
  expect(update).toHaveBeenLastCalledWith(undefined);
});
