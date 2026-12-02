"use client";
/**
 * What finishing a ranking leads to: publishing it. Signed out, the visitor names the page here and signs in once; `/claim` then publishes what they
 * asked for without asking again. Signed in, it publishes on the spot. Nothing is public until Publish is pressed, and keeping it private is one
 * press beside it.
 */
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { IconArrowRight } from "@tabler/icons-react";
import { api } from "../../convex/_generated/api";
import { storableIndex } from "../../convex/validators";
import type { IndexConfig } from "@/engine";
import { track } from "@/lib/analytics";
import { useUser } from "@/lib/auth";
import { saveToPage } from "@/lib/page-layout";
import { cleanHandle, pageFromAccount, setIntent, suggestedHandle } from "@/lib/publish-intent";
import { markPublished } from "@/lib/publish-mark";
import { stashForPublish } from "@/lib/share";

const problem = (e: unknown) => /taken|invalid/i.test((e as Error).message) ? "That name is taken or not allowed." : "Could not publish. Try again.";

export function PublishStep({ index }: { index: IndexConfig }) {
  const { isLoaded, isSignedIn, user } = useUser();
  const { isAuthenticated } = useConvexAuth();
  const mine = useQuery(api.profiles.mine, isAuthenticated ? {} : "skip");
  const claim = useMutation(api.profiles.claim), update = useMutation(api.profiles.update);
  const router = useRouter();
  const [typed, setTyped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const handle = typed ?? suggestedHandle(user);
  const free = useQuery(api.profiles.handleAvailable, !mine && handle.length >= 2 ? { handle } : "skip");
  const waiting = !isLoaded || (!!isSignedIn && mine === undefined);
  const replaces = mine?.indices.some((i) => i.name.trim().toLowerCase() === index.name.trim().toLowerCase());

  async function publish() {
    if (busy || waiting) return;
    if (!mine && handle && free === false) { setError("That name is taken or not allowed."); return; }
    setBusy(true); setError("");
    track("publish_clicked", { from: "onboarding", account: mine ? "page" : isSignedIn ? "account" : "none", named: handle.length >= 2 });
    try {
      if (mine) {
        await update({ patch: { indices: saveToPage(mine.indices, [storableIndex(index)]).indices } });
        markPublished(); router.push(`/${mine.handle}?published=1` as "/");
      } else if (isSignedIn && user && handle.length >= 2) {
        await claim({ handle, ...pageFromAccount(user, handle), indices: [storableIndex(index)] });
        localStorage.setItem("priors:handle", handle); markPublished(); track("profile_claimed", { handle });
        router.push(`/${handle}?published=1` as "/");
      } else {
        stashForPublish([index]);
        const mark = setIntent(handle);
        router.push((isSignedIn ? "/claim" : `/sign-in?publish=${mark}`) as "/claim");
      }
    } catch (e) { console.error("Publish failed", e); setError(problem(e)); setBusy(false); }
  }

  return <form className="publish-step" data-publish-step onSubmit={(e) => { e.preventDefault(); void publish(); }}>
    {!mine && <label className="publish-name"><span className="num">mypriors.com/</span>
      <input value={handle} onChange={(e) => { setTyped(cleanHandle(e.target.value)); setError(""); }} aria-label="Your page's name" placeholder="yourname" autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} data-1p-ignore="" data-lpignore="true" />
    </label>}
    <button type="submit" className="primary-action publish-go" disabled={busy || waiting}>{busy ? "Publishing…" : mine ? (replaces ? "Update your page" : "Publish to your page") : "Publish"}<IconArrowRight size={18} aria-hidden="true" /></button>
    {error || (!mine && handle.length >= 2 && free === false)
      ? <p className="publish-note is-bad" role="alert">{error || "That name is taken or not allowed."}</p>
      : <p className="publish-note">{mine ? `mypriors.com/${mine.handle}` : "Public, and listed on Explore."}</p>}
  </form>;
}
