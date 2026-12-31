import { api } from "../../../../../convex/_generated/api";
import { cleanHook } from "../../../../../convex/webhookRules";
import { loadSnapshot } from "@/data/load";
import { senderAddress } from "@/lib/extension-feedback";
import { networkOf } from "@/lib/network-of";
import { publicApi } from "@/lib/public-api";
import { backend, closed, HOW, say, WEBHOOKS_URL } from "@/lib/webhook-api";

export const dynamic = "force-dynamic";
const MAX_BODY = 64_000;

export const GET = () => say(HOW);

/** Makes a webhook. No key and no account: the secret in the answer is what manages it. */
export async function POST(req: Request) {
  const convex = backend(),
    secret = process.env.AGENT_SERVER_SECRET,
    sender =
      networkOf(senderAddress(req.headers, !!process.env.PRIORS_CLOUDFLARE)) ?? (process.env.VERCEL ? null : "local");
  if (!convex || !secret || !sender) return closed();
  const text = await req.text();
  if (text.length > MAX_BODY) return say({ error: "That is too long." }, 400);
  let hook: unknown;
  try {
    hook = JSON.parse(text);
  } catch {
    return say({ error: `Send JSON like {"url": "https://..."}. How it works: GET ${WEBHOOKS_URL}` }, 400);
  }
  const clean = cleanHook(hook);
  if (!clean.ok) return say({ error: clean.error }, 400);
  // A mistyped id would wait forever for a change that never comes.
  const snapshot = await loadSnapshot();
  if (!snapshot) return closed();
  const data = publicApi(snapshot),
    { benchmarks = [], models = [], labs = [], categories = [] } = clean.filters,
    known = {
      labs: new Set(data.models.map((m) => m.lab)),
      categories: new Set(data.benchmarks.flatMap((b) => b.categories)),
    },
    noBoard = benchmarks.find((id) => !data.benchmark(id)),
    noModel = models.find((id) => !data.model(id)),
    noLab = labs.find((id) => !known.labs.has(id)),
    noCategory = categories.find((id) => !known.categories.has(id));
  if (noBoard) return say({ error: `No benchmark "${noBoard}". Ids are listed at /api/v1/benchmarks` }, 400);
  if (noModel) return say({ error: `No model "${noModel}". Ids are listed at /api/v1/models` }, 400);
  if (noLab) return say({ error: `No lab "${noLab}". Labs: ${[...known.labs].sort().join(", ")}` }, 400);
  if (noCategory)
    return say({ error: `No category "${noCategory}". Categories: ${[...known.categories].sort().join(", ")}` }, 400);
  try {
    const made = await convex.action(api.webhooks.create, { secret, sender, hook });
    if (!made.ok) return say({ error: made.error }, made.status);
    return say({ ...made.webhook, note: "Keep the secret: it signs every message and is not shown again." }, 201);
  } catch {
    return closed();
  }
}
