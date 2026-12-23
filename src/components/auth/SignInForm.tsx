"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { requireClerk, setSignInSlot } from "@/lib/auth";
import { isMark } from "@/lib/publish-intent";
import { inAppBrowser } from "@/lib/in-app-browser";
import { FirstStep, handOver, type Early } from "./FirstStep";
import { InAppNotice } from "./InAppNotice";

// This page always needs Clerk: fetch its layer with the page, not after it has mounted.
if (typeof window !== "undefined") void import("./ClerkLayer").catch(() => {});

const noSubscribe = () => () => {};

/** Someone Clerk will send on or bring back mid-way (an open session, a return from Google or an email link) never sees the first step. */
const midway = () => /[?&#]__clerk_/.test(location.href) || /(?:^|;\s*)__client_uat(?:_[^=]*)?=[1-9]/.test(document.cookie);

/** Where Clerk's sign-in form appears, once its code arrives. Until then `first` shows its first step. Inside an app's built-in browser it says how to get out, and leaves Google off the form. */
export function SignInForm({ first }: { /** The address is /sign-in itself, not a later step. */ first: boolean }) {
  const node = useRef<HTMLDivElement>(null);
  const ua = useSyncExternalStore(noSubscribe, () => navigator.userAgent, () => "");
  const inApp = useMemo(() => inAppBrowser(ua), [ua]);
  const hideSocial = !!inApp;
  const passing = useSyncExternalStore(noSubscribe, midway, () => false);
  const [here, setHere] = useState(false), waiting = first && !here && !passing;
  const email = useRef<HTMLInputElement>(null), [early, setEarly] = useState<Early>(), wanted = useRef<Early>(undefined);
  useLayoutEffect(() => { wanted.current = early; }, [early]);
  useEffect(() => {
    if (!waiting || !node.current) return;
    const slot = node.current;
    // Clerk's form is ready once it has a title or a button: a card alone is still its spinner.
    const look = () => { if (!slot.querySelector(".cl-formButtonPrimary, .cl-headerTitle")) return; seen.disconnect(); const focused = document.activeElement === held; flushSync(() => setHere(true)); handOver(slot, held?.value ?? "", focused, wanted.current); };
    const held = email.current, seen = new MutationObserver(look);
    seen.observe(slot, { childList: true, subtree: true });
    look();
    return () => seen.disconnect();
  }, [waiting]);
  useEffect(() => {
    requireClerk();
    // A sign-in that Publish started comes back to /claim with its mark (publish-intent.ts).
    const publish = new URLSearchParams(location.search).get("publish"), next = isMark(publish) ? `/claim?publish=${publish}` : "/claim";
    if (node.current) setSignInSlot({ node: node.current, forceRedirectUrl: next, signUpForceRedirectUrl: next, hideSocial });
    return () => setSignInSlot(null);
  }, [hideSocial]);
  return <>{inApp && <InAppNotice browser={inApp} />}<div className={first ? "sign-in-slot" : undefined} data-waiting={waiting || undefined}>{waiting && <FirstStep email={email} social={!hideSocial} early={early} onEarly={setEarly} />}<div ref={node} className="ph-no-capture" /></div></>;
}
