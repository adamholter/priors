"use client";
import { track } from "@/lib/analytics";
import { useUser } from "@/lib/auth";
import { storableIndex } from "../../../convex/validators";
import Link from "next/link";
import type { Route } from "next";
import { useMutation, useQueries, useQuery, useConvexAuth } from "convex/react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../../convex/_generated/api";
import { Wordmark } from "@/components/Wordmark";
import { decodeIndices } from "@/lib/url";
import { publishedHref, saveToPage } from "@/lib/page-layout";
import { cleanHandle, pageFromAccount, suggestedHandle, takeIntent } from "@/lib/publish-intent";
import { markPublished } from "@/lib/publish-mark";
import { authEnabled } from "@/app/providers";
import { PageTransition } from "@/components/PageTransition";
import { PublishForm } from "./PublishForm";

/**
 * After sign-in: pick a handle. Seeds the page with the indices from the URL the user came from. Someone who pressed Publish before signing in
 * (`publish-intent.ts`) is not asked again: their page is made, or the one they have gets the index.
 */
export default function ClaimPage() {
  if (!authEnabled)
    return (
      <main className="p-10 grid gap-4">
        <Wordmark />
        <p className="text-ink-2">Sign-in isn’t configured yet.</p>
      </main>
    );
  return (
    <PageTransition>
      <Claim />
    </PageTransition>
  );
}

function Claim() {
  const { user, isLoaded } = useUser();
  const { isAuthenticated, isLoading: authLoading } = useConvexAuth();
  const mine = useQuery(api.profiles.mine, isAuthenticated ? {} : "skip");
  const router = useRouter();
  const [handleInput, setHandleInput] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false),
    [joining, setJoining] = useState(false);
  const handle = handleInput ?? suggestedHandle(user);
  const setHandle = setHandleInput;
  const available = useQuery(api.profiles.handleAvailable, handle.length >= 2 ? { handle } : "skip");
  // Offered in place of a taken address, once each is known to be free.
  const others = useMemo(
    () =>
      available === false && handle.length >= 2
        ? [
            ...new Set(
              [`${handle}-ai`, `${handle}-ranks`, `the-${handle}`, `${handle}-picks`, `${handle}2`].map(cleanHandle),
            ),
          ].filter((h) => h !== handle)
        : [],
    [available, handle],
  );
  const free = useQueries(
    useMemo(
      () => Object.fromEntries(others.map((h) => [h, { query: api.profiles.handleAvailable, args: { handle: h } }])),
      [others],
    ),
  );
  const claim = useMutation(api.profiles.claim),
    update = useMutation(api.profiles.update);
  const pending = useMemo(() => {
    if (typeof window === "undefined") return [];
    const stored = localStorage.getItem("priors:pending") ?? sessionStorage.getItem("priors:pending");
    return stored ? decodeIndices(new URLSearchParams(stored)) : [];
  }, []);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setStuck(true), 12000);
    return () => clearTimeout(t);
  }, []);

  const clearPending = () => {
    localStorage.removeItem("priors:pending");
    sessionStorage.removeItem("priors:pending");
    localStorage.removeItem("priors:return");
  };
  const publish = useCallback(
    async (as: string) => {
      if (!user) return;
      setBusy(true);
      setErr(null);
      try {
        await claim({ handle: as, ...pageFromAccount(user, as), indices: pending.map(storableIndex) });
        const back = localStorage.getItem("priors:return");
        clearPending();
        localStorage.setItem("priors:handle", as);
        markPublished();
        track("profile_claimed", { handle: as });
        // Someone who made an account to claim a benchmark goes back to that, not to a page with nothing on it yet.
        router.replace(back && /^\/benchmarks\/claim(?:\?|$)/.test(back) ? (back as Route) : `/${as}?published=1`);
      } catch (x) {
        setErr((x as Error).message.replace(/^[\s\S]*Uncaught Error:\s*/, "").split("\n")[0]);
        setBusy(false);
      }
    },
    [user, claim, pending, router],
  );

  // Pressed Publish, then signed in: finish it, once. Anything that stops it leaves the form, with the name they chose.
  const tried = useRef(false),
    publishing = useRef(false);
  useEffect(() => {
    if (!isLoaded || !user || authLoading || mine === undefined || tried.current) return;
    tried.current = true;
    const intent = pending.length ? takeIntent(new URLSearchParams(window.location.search).get("publish")) : null;
    if (!intent) return;
    if (!intent.asked) {
      if (!mine && intent.handle) requestAnimationFrame(() => setHandle(intent.handle));
      return;
    }
    publishing.current = !!mine;
    const run = async () => {
      if (mine) {
        setBusy(true);
        setJoining(true);
        // Joins the page as a tab of its own: they could not see, signed out, what a ranking of the same name would replace.
        const names = new Set(mine.indices.map((i) => i.name.trim().toLowerCase())),
          fresh = (n: string) => {
            let out = n;
            for (let k = 2; names.has(out.trim().toLowerCase()); k++) out = `${n} ${k}`;
            return out;
          };
        const named = pending.map((i) => ({ ...storableIndex(i), name: fresh(i.name) })),
          { indices } = saveToPage(mine.indices, named);
        try {
          await update({ patch: { indices } });
        } catch (e) {
          console.error("Publish after sign-in failed", e);
          setBusy(false);
          setJoining(false);
          publishing.current = false;
          return;
        }
        clearPending();
        localStorage.setItem("priors:handle", mine.handle);
        markPublished();
        router.replace(publishedHref(mine.handle, indices, named[0].name) as Route);
      } else if (intent.handle.length >= 2) {
        setHandle(intent.handle);
        await publish(intent.handle);
      }
    };
    void run();
  }, [isLoaded, user, authLoading, mine, pending, publish, update, router, setHandle]);

  useEffect(() => {
    if (isLoaded && !user) router.replace("/sign-in");
    // Someone who already has a page goes back to where they signed in from. A claim in progress sends
    // them to the new page itself: without the `busy` check this ran too and took them back to the builder.
    else if (mine && !busy && tried.current && !publishing.current) {
      localStorage.setItem("priors:handle", mine.handle);
      const ret = localStorage.getItem("priors:return");
      localStorage.removeItem("priors:return");
      router.replace(
        ret && ret.startsWith("/") && !ret.startsWith("//") && !ret.startsWith("/claim") && !ret.startsWith("/sign-in")
          ? (ret as Route)
          : `/${mine.handle}`,
      );
    }
  }, [mine, router, isLoaded, user, busy]);

  // Someone with a page is on their way to it: the form is only for making one.
  if (!isLoaded || !user || authLoading || mine === undefined || (mine && (joining || !busy)))
    return (
      <main className="min-h-screen grid place-items-center p-8" role="status">
        <div className="grid gap-6 justify-items-center w-full max-w-[320px]">
          <Wordmark size={30} />
          {stuck ? (
            <>
              <p className="text-[13px] text-ink-2 text-center">Couldn’t reach your account.</p>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setStuck(false);
                  window.location.reload();
                }}
              >
                Try again
              </button>
              <Link href="/" className="cap hover:text-ink">
                back to explorer
              </Link>
            </>
          ) : (
            <>
              <p className="cap">{joining ? "publishing" : "loading your account"}</p>
              <span className="claim-load-bar" aria-hidden="true" />
            </>
          )}
        </div>
      </main>
    );

  const { displayName, avatarUrl } = pageFromAccount(user, handle);
  return (
    <PublishForm
      handle={handle}
      setHandle={setHandle}
      free={available}
      like={others.filter((h) => free[h] === true).slice(0, 4)}
      busy={busy}
      error={err}
      onPublish={() => void publish(handle)}
      name={displayName}
      avatarUrl={avatarUrl}
      indices={pending}
    />
  );
}
