/**
 * Pressing Publish before signing in. The name they chose waits here while they sign in, so `/claim` can finish what they asked for instead of asking
 * again. Short-lived and used once: someone who turns back and signs in later for something else publishes nothing.
 */
const KEY = "priors:publish";
const FRESH_MS = 15 * 60_000;
/** A page's name as it may be typed: what `profiles.claim` takes. */
export const cleanHandle = (raw: string) => raw.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 30);

export interface PublishIntent { handle: string }
export function readIntent(stored: string | null, now: number): PublishIntent | null {
  try {
    const o = JSON.parse(stored ?? "") as { handle?: unknown; at?: unknown };
    if (typeof o.at !== "number" || o.at > now + 1000 || now - o.at > FRESH_MS) return null;
    return { handle: typeof o.handle === "string" ? cleanHandle(o.handle) : "" };
  } catch { return null; }
}
export function setIntent(handle: string) { try { localStorage.setItem(KEY, JSON.stringify({ handle: cleanHandle(handle), at: Date.now() })); } catch { /* storage can be disabled */ } }
export function clearIntent() { try { localStorage.removeItem(KEY); } catch { /* storage can be disabled */ } }
/** What was asked for, once. */
export function takeIntent(): PublishIntent | null {
  try { const stored = localStorage.getItem(KEY); localStorage.removeItem(KEY); return readIntent(stored, Date.now()); } catch { return null; }
}

type Account = { fullName?: string | null; firstName?: string | null; lastName?: string | null; username?: string | null; hasImage?: boolean; imageUrl?: string; primaryEmailAddress?: { emailAddress: string } | null; externalAccounts: { provider: string; imageUrl?: string }[] };
/** What a new page starts with from the sign-in account: its name and photo. */
export function pageFromAccount(user: Account, handle: string) {
  return {
    displayName: user.fullName || [user.firstName, user.lastName].filter(Boolean).join(" ") || user.username || user.primaryEmailAddress?.emailAddress.split("@")[0] || handle,
    avatarUrl: user.externalAccounts.find((a) => /google/.test(a.provider))?.imageUrl || (user.hasImage ? user.imageUrl : undefined),
  };
}
/** The name a page is offered: the account's username, else the first name. */
export const suggestedHandle = (user: Account | null | undefined) => cleanHandle(user?.username ?? user?.firstName ?? "");
