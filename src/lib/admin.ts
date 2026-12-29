import "server-only";
import { currentUser } from "@clerk/nextjs/server";
import { ConvexHttpClient } from "convex/browser";
import { authEnabled } from "@/lib/auth-enabled";

/** Who may open /admin. */
const ADMIN_EMAIL = "adamholter@gmail.com";

/** Whether the visitor is signed in as Adam: an address Clerk itself has verified on the account, read from Clerk's server, never from the browser. */
export async function adminState(): Promise<"admin" | "other" | "signed-out"> {
  if (!authEnabled || !process.env.CLERK_SECRET_KEY) return "signed-out";
  const user = await currentUser();
  if (!user) return "signed-out";
  return user.emailAddresses.some(
    (e) => e.emailAddress.toLowerCase() === ADMIN_EMAIL && e.verification?.status === "verified",
  )
    ? "admin"
    : "other";
}

/** Convex and the secret its admin functions ask for, or null where either is not set up. */
export function adminBackend() {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL,
    secret = process.env.AGENT_SERVER_SECRET;
  return url && secret ? { convex: new ConvexHttpClient(url), secret } : null;
}
