"use client";
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { requireClerk, setSignInSlot } from "@/lib/auth";
import { isMark } from "@/lib/publish-intent";
import { inAppBrowser } from "@/lib/in-app-browser";
import { InAppNotice } from "./InAppNotice";

// This page always needs Clerk: fetch its layer with the page, not after it has mounted.
if (typeof window !== "undefined") void import("./ClerkLayer").catch(() => {});

const noSubscribe = () => () => {};

/** Where Clerk's sign-in form appears, once its code arrives. Inside an app's built-in browser it says how to get out, and leaves Google off the form. */
export function SignInForm() {
  const node = useRef<HTMLDivElement>(null);
  const ua = useSyncExternalStore(noSubscribe, () => navigator.userAgent, () => "");
  const inApp = useMemo(() => inAppBrowser(ua), [ua]);
  const hideSocial = !!inApp;
  useEffect(() => {
    requireClerk();
    // A sign-in that Publish started comes back to /claim with its mark (publish-intent.ts).
    const publish = new URLSearchParams(location.search).get("publish"), next = isMark(publish) ? `/claim?publish=${publish}` : "/claim";
    if (node.current) setSignInSlot({ node: node.current, forceRedirectUrl: next, signUpForceRedirectUrl: next, hideSocial });
    return () => setSignInSlot(null);
  }, [hideSocial]);
  return <>{inApp && <InAppNotice browser={inApp} />}<div ref={node} className="ph-no-capture" /></>;
}
