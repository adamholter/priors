import "server-only";
import { api } from "../../convex/_generated/api";
import { cleanHook } from "../../convex/webhookRules";
import { loadSnapshot } from "@/data/load";
import { senderAddress } from "@/lib/extension-feedback";
import { networkOf } from "@/lib/network-of";
import { publicApi } from "@/lib/public-api";
import { backend } from "@/lib/webhook-api";

export const NOT_NOW = "Webhooks are not available right now. Try again in a minute.";
type Made = { ok: true; webhook: object } | { ok: false; status: number; error: string };
const no = (status: number, error: string): Made => ({ ok: false, status, error });

/** Makes a webhook for whoever sent these headers: the API route and the `create_webhook` tool. */
export async function createWebhook(headers: Headers, hook: unknown): Promise<Made> {
  const convex = backend(),
    secret = process.env.AGENT_SERVER_SECRET,
    sender =
      networkOf(senderAddress(headers, !!process.env.PRIORS_CLOUDFLARE)) ?? (process.env.VERCEL ? null : "local");
  if (!convex || !secret || !sender) return no(503, NOT_NOW);
  const clean = cleanHook(hook);
  if (!clean.ok) return no(400, clean.error);
  // A mistyped id would wait forever for a change that never comes.
  const snapshot = await loadSnapshot();
  if (!snapshot) return no(503, NOT_NOW);
  const data = publicApi(snapshot),
    { benchmarks = [], models = [], labs = [], categories = [] } = clean.filters,
    allLabs = new Set(data.models.map((m) => m.lab)),
    allCategories = new Set(data.benchmarks.flatMap((b) => b.categories)),
    noBoard = benchmarks.find((id) => !data.benchmark(id)),
    noModel = models.find((id) => !data.model(id)),
    noLab = labs.find((id) => !allLabs.has(id)),
    noCategory = categories.find((id) => !allCategories.has(id));
  if (noBoard) return no(400, `No benchmark "${noBoard}". Ids are listed at /api/v1/benchmarks`);
  if (noModel) return no(400, `No model "${noModel}". Ids are listed at /api/v1/models`);
  if (noLab) return no(400, `No lab "${noLab}". Labs: ${[...allLabs].sort().join(", ")}`);
  if (noCategory) return no(400, `No category "${noCategory}". Categories: ${[...allCategories].sort().join(", ")}`);
  try {
    const made = await convex.action(api.webhooks.create, { secret, sender, hook });
    return made.ok
      ? {
          ok: true,
          webhook: { ...made.webhook, note: "Keep the secret: it signs every message and is not shown again." },
        }
      : no(made.status, made.error);
  } catch {
    return no(503, NOT_NOW);
  }
}
