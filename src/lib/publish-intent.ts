/**
 * Pressing Publish before signing in. The name they chose waits here while they sign in, so `/claim` can finish what they asked for instead of asking
 * again. Short-lived, used once, and only by the sign-in it started: its mark travels in that sign-in's address (`/sign-in?publish=`), so someone who
 * turns back and signs in for something else publishes nothing.
 */
const KEY = "priors:publish";
const FRESH_MS = 15 * 60_000;
/** A page's name as it may be typed: what `profiles.claim` takes. */
export const cleanHandle = (raw: string) =>
  raw
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "")
    .slice(0, 30);

export interface PublishIntent {
  handle: string;
  mark: string;
}
export const isMark = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9]{16}$/.test(v);
export function readIntent(stored: string | null, now: number): PublishIntent | null {
  try {
    const o = JSON.parse(stored ?? "") as { handle?: unknown; at?: unknown; mark?: unknown };
    if (!isMark(o.mark) || typeof o.at !== "number" || o.at > now + 1000 || now - o.at > FRESH_MS) return null;
    return { handle: typeof o.handle === "string" ? cleanHandle(o.handle) : "", mark: o.mark };
  } catch {
    return null;
  }
}
/** Remembers it and returns its mark, for the address of the sign-in. */
export function setIntent(handle: string): string {
  const mark = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  try {
    localStorage.setItem(KEY, JSON.stringify({ handle: cleanHandle(handle), at: Date.now(), mark }));
  } catch {
    /* storage can be disabled */
  }
  return mark;
}
export function clearIntent() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* storage can be disabled */
  }
}
/** What was asked for, once. `asked` is whether this is the sign-in that asked: without it the name may fill the form, and nothing is published. */
export function takeIntent(mark: string | null): (PublishIntent & { asked: boolean }) | null {
  try {
    const stored = localStorage.getItem(KEY);
    localStorage.removeItem(KEY);
    const intent = readIntent(stored, Date.now());
    return intent && { ...intent, asked: intent.mark === mark };
  } catch {
    return null;
  }
}

type Account = {
  fullName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  username?: string | null;
  hasImage?: boolean;
  imageUrl?: string;
  primaryEmailAddress?: { emailAddress: string } | null;
  externalAccounts: { provider: string; imageUrl?: string }[];
};
/** What a new page starts with from the sign-in account: its name and photo. */
export function pageFromAccount(user: Account, handle: string) {
  return {
    displayName:
      user.fullName ||
      [user.firstName, user.lastName].filter(Boolean).join(" ") ||
      user.username ||
      user.primaryEmailAddress?.emailAddress.split("@")[0] ||
      handle,
    avatarUrl:
      user.externalAccounts.find((a) => /google/.test(a.provider))?.imageUrl ||
      (user.hasImage ? user.imageUrl : undefined),
  };
}
/** The name a page is offered: the account's username, else the first name. */
export const suggestedHandle = (user: Account | null | undefined) =>
  cleanHandle(user?.username ?? user?.firstName ?? "");
