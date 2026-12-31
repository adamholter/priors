import { createHash } from "node:crypto";
import { loadSnapshot } from "@/data/load";
import { BATON_PATH, withMessage, withNotice } from "@/lib/api-notice";
import { DATA_TAG_HEADER, publishedHeader } from "@/lib/data-cache-tag";
import { matchesETag } from "@/lib/etag";
import { answer } from "@/lib/public-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const OPEN = { "Access-Control-Allow-Origin": "*", "Access-Control-Expose-Headers": "ETag" };
/** The CDN answers for 15 minutes, and a data publish drops its copies (the tag). */
const KEPT = {
  ...OPEN,
  "Cache-Control": "public, max-age=60, s-maxage=900, stale-while-revalidate=3600",
  ...DATA_TAG_HEADER,
};
const problem = (error: string, status: number) =>
  Response.json({ error }, { status, headers: { ...OPEN, "Cache-Control": "public, max-age=0, s-maxage=60" } });

/** The public API (`src/lib/public-api.ts`). Read-only, no key. */
export async function GET(req: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await params,
    snapshot = await loadSnapshot();
  if (!snapshot) return problem("The data is not available right now. Try again in a minute.", 503);
  const toBaton = path.join("/") === `status/${BATON_PATH}`,
    found = answer(snapshot, toBaton ? ["status"] : path, new URL(req.url).searchParams);
  if ("error" in found) return problem(found.error, found.status);
  if ("redirect" in found) return new Response(null, { status: 302, headers: { ...KEPT, Location: found.redirect } });
  const csv = "csv" in found,
    body = csv ? found.csv : JSON.stringify(withMessage(withNotice(found.body), toBaton)),
    etag = `"${createHash("sha256").update(body).digest("hex").slice(0, 16)}"`,
    headers = { ...KEPT, ...publishedHeader(snapshot), ETag: etag };
  if (matchesETag(req, etag)) return new Response(null, { status: 304, headers });
  return new Response(body, {
    headers: {
      ...headers,
      "Content-Type": `${csv ? "text/csv" : "application/json"}; charset=utf-8`,
      ...(csv && { "Content-Disposition": `inline; filename="${found.name}"` }),
    },
  });
}
