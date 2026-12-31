import { api } from "../../../../../../../convex/_generated/api";
import { backend, bearer, closed, say } from "@/lib/webhook-api";

export const dynamic = "force-dynamic";

/** Sends a test message, and turns a paused webhook back on when it is taken. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const convex = backend();
  if (!convex) return closed();
  try {
    const r = await convex.action(api.webhooks.test, { id: (await params).id, secret: bearer(req) });
    return r.ok ? say(r.webhook) : say({ error: r.error }, r.status);
  } catch {
    return closed();
  }
}
