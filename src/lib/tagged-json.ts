import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { matchesETag } from "./etag";

/** JSON with a tag of its own text, so a browser that already holds this version gets an empty 304 instead of the body. The CDN answers the same way from its copy. */
export function taggedJson(req: Request, data: unknown, headers: Record<string, string>): NextResponse {
  const body = JSON.stringify(data),
    all = { ...headers, ETag: `"${createHash("sha1").update(body).digest("base64url")}"` };
  return matchesETag(req, all.ETag)
    ? new NextResponse(null, { status: 304, headers: all })
    : new NextResponse(body, { headers: { ...all, "Content-Type": "application/json" } });
}
