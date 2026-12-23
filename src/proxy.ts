import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

// Clerk is optional until keys are configured; without them the site is fully anonymous.
const enabled = !!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && !!process.env.CLERK_SECRET_KEY;

export default enabled ? clerkMiddleware() : () => NextResponse.next();

// Only the routes that read the session on the server (`auth()`, `currentUser()`), and Clerk's own page. Everywhere else the browser holds the session,
// and running here would put a server between the visitor and a page the CDN already has. `proxy.test.ts` checks the list against the code.
export const config = {
  // Next reads this without running it, so the pattern is `SIGNED_IN` (src/lib/known-visitor.ts) spelled out: a signed-out visitor's /rank is the CDN's.
  matcher: [{ source: "/rank", has: [{ type: "header", key: "cookie", value: "(?:.*;\\s*)?(?:__session(?:_[^=;]*)?=|__client_uat(?:_[^=;]*)?=[1-9]).*" }] }, "/admin", "/sign-in/:path*", "/api/admin", "/api/assistant/:path*", "/api/chart-agent"],
};
