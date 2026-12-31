import { api } from "../../../../../../convex/_generated/api";
import { backend, bearer, closed, say, unknown } from "@/lib/webhook-api";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const convex = backend();
  if (!convex) return closed();
  try {
    const hook = await convex.query(api.webhooks.get, { id: (await params).id, secret: bearer(req) });
    return hook ? say(hook) : unknown();
  } catch {
    return closed();
  }
}

export async function DELETE(req: Request, { params }: Ctx) {
  const convex = backend();
  if (!convex) return closed();
  try {
    const gone = await convex.mutation(api.webhooks.remove, { id: (await params).id, secret: bearer(req) });
    return gone ? say({ ok: true }) : unknown();
  } catch {
    return closed();
  }
}
