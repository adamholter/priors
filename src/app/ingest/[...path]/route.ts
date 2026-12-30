import { after } from "next/server";
import { isEventPath, MAX_COPY_BYTES, withoutQuota } from "@/lib/analytics-backup";

/**
 * Same-origin PostHog proxy (/ingest/* → PostHog US) so blockers don't drop analytics.
 * A route handler rather than a rewrite: rewrites forward every request header, including the
 * Clerk session cookie. Send the origin without a page path or query string.
 */
const FORWARD = ["content-type", "content-encoding", "user-agent", "accept", "accept-language", "origin"];

/** Send the same bytes to our own store. It runs after the answer and never fails the request. */
function copyEvents(body: ArrayBuffer, country: string | null) {
  const url = process.env.ANALYTICS_BACKUP_URL?.trim();
  const token = process.env.ANALYTICS_BACKUP_TOKEN?.trim();
  if (!url || !token || !body.byteLength || body.byteLength > MAX_COPY_BYTES) return;
  after(async () => {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, ...(country ? { "x-visitor-country": country } : {}) },
        body,
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) console.error("analytics copy failed", res.status);
    } catch (error) {
      console.error("analytics copy failed", error instanceof Error ? error.name : "unknown");
    }
  });
}

async function proxy(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const host = path[0] === "static" ? "https://us-assets.i.posthog.com" : "https://us.i.posthog.com";
  const url = new URL(req.url);
  const target = `${host}/${path.map(encodeURIComponent).join("/")}${url.pathname.endsWith("/") ? "/" : ""}${url.search}`;
  const headers = new Headers();
  for (const key of FORWARD) {
    const value = req.headers.get(key);
    if (value) headers.set(key, value);
  }
  // PostHog geolocates from the client IP; the cookie header is deliberately not forwarded.
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip");
  if (ip) headers.set("x-forwarded-for", ip);
  const body = req.method === "GET" || req.method === "HEAD" ? undefined : await req.arrayBuffer();
  const events = req.method === "POST" && isEventPath(path);
  // Before PostHog is asked, so an outage there loses nothing here.
  if (events && body) copyEvents(body, req.headers.get("x-vercel-ip-country") ?? req.headers.get("cf-ipcountry"));
  const res = await fetch(target, {
    method: req.method,
    headers,
    body,
    redirect: "manual",
  });
  const out = new Headers();
  for (const key of ["content-type", "cache-control", "etag", "last-modified"]) {
    const value = res.headers.get(key);
    if (value) out.set(key, value);
  }
  if (events) return new Response(withoutQuota(await res.text()), { status: res.status, headers: out });
  return new Response(req.method === "HEAD" ? null : res.body, { status: res.status, headers: out });
}

export { proxy as GET, proxy as POST, proxy as HEAD, proxy as OPTIONS };
