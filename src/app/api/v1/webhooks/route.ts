import { HOW, say, WEBHOOKS_URL } from "@/lib/webhook-api";
import { createWebhook } from "@/lib/webhook-create";

export const dynamic = "force-dynamic";
const MAX_BODY = 64_000;

export const GET = () => say(HOW);

/** Makes a webhook. No key and no account: the secret in the answer is what manages it. */
export async function POST(req: Request) {
  const text = await req.text();
  if (text.length > MAX_BODY) return say({ error: "That is too long." }, 400);
  let hook: unknown;
  try {
    hook = JSON.parse(text);
  } catch {
    return say({ error: `Send JSON like {"url": "https://..."}. How it works: GET ${WEBHOOKS_URL}` }, 400);
  }
  const made = await createWebhook(req.headers, hook);
  return made.ok ? say(made.webhook, 201) : say({ error: made.error }, made.status);
}
