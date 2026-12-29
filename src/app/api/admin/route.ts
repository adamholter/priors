import { NextResponse } from "next/server";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { adminBackend, adminState } from "@/lib/admin";

export const dynamic = "force-dynamic";
const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "cache-control": "private, no-store" } });
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** One admin action. Only for Adam, only as JSON from this site: a form on another site cannot send either. */
export async function POST(req: Request) {
  const origin = req.headers.get("origin"),
    host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  let sameSite = false;
  try {
    sameSite = !!origin && new URL(origin).host === host;
  } catch {
    /* not an origin */
  }
  if (!sameSite || !/^application\/json/i.test(req.headers.get("content-type") ?? ""))
    return json({ ok: false, error: "Not allowed." }, 403);
  if ((await adminState()) !== "admin") return json({ ok: false, error: "Sign in as Adam." }, 403);
  const backend = adminBackend();
  if (!backend) return json({ ok: false, error: "The backend is not set up here." }, 503);
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const id = str(b?.id) as Id<"requests">,
    handle = str(b?.handle, 40),
    benchmarkId = str(b?.benchmarkId, 120),
    status = str(b?.status);
  const act =
    b?.do === "approve" && id && handle
      ? { do: "approve" as const, id, handle }
      : b?.do === "decline" && id
        ? { do: "decline" as const, id }
        : b?.do === "grant" && benchmarkId && handle
          ? { do: "grant" as const, benchmarkId, handle }
          : b?.do === "revoke" && benchmarkId && handle
            ? { do: "revoke" as const, benchmarkId, handle }
            : b?.do === "clear" && benchmarkId
              ? { do: "clear" as const, benchmarkId }
              : b?.do === "request" && id && (status === "new" || status === "seen" || status === "done")
                ? { do: "request" as const, id, status: status as "new" | "seen" | "done" }
                : null;
  if (!act) return json({ ok: false, error: "Not an action." }, 400);
  try {
    const r = await backend.convex.mutation(api.claims.adminAct, { secret: backend.secret, act });
    return json(r, r.ok ? 200 : 400);
  } catch {
    return json({ ok: false, error: "That did not work. Try again." }, 500);
  }
}
