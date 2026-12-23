"use client";
import { useEffect, useState, type RefObject } from "react";
import "./first-step.css";

/** What the visitor did before Clerk's form was there to do it. */
export type Early = "google" | "email";

/**
 * The first step of Clerk's sign-in form, as it looks, in the page's own HTML: Clerk draws its form only after about 800 KB of script and two requests.
 * It signs nobody in. It holds a typed address or a pressed button until Clerk's form is here, and `handOver` repeats them there.
 */
export function FirstStep({ email, social, early, onEarly }: { email: RefObject<HTMLInputElement | null>; social: boolean; early?: Early; onEarly: (e: Early) => void }) {
  const [late, setLate] = useState(false);
  useEffect(() => { if (!early) return; const t = setTimeout(() => setLate(true), 12_000); return () => clearTimeout(t); }, [early]);
  // Not a <form>: sent before its script runs, one would put the address in the page's URL.
  const next = () => { if (email.current?.reportValidity()) onEarly("email"); };
  return <div className="first-step ph-no-capture" aria-busy={!!early}>
    <div className="first-step-card">
      <h1>Continue to Priors</h1>
      {social && <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <button type="button" className="first-step-google" disabled={!!early} onClick={() => onEarly("google")}><img src="/logos/google.svg" alt="" width={16} height={16} />{early === "google" ? "Opening Google…" : "Continue with Google"}</button>
        <div className="first-step-or"><span>or</span></div>
      </>}
      <label htmlFor="first-step-email">Email address</label>
      <input ref={email} id="first-step-email" name="identifier" type="email" required autoComplete="username webauthn" placeholder="Enter your email address" readOnly={!!early} onKeyDown={(e) => { if (e.key === "Enter" && !early) next(); }} />
      <button type="button" className="first-step-next" disabled={!!early} onClick={next}>{early === "email" ? "Sending…" : <>Continue<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M6.3 5.4v5.2L10.5 8z" fill="currentColor" /></svg></>}</button>
      {late && <p role="alert">Sign-in is not answering. Check your connection, then <button type="button" onClick={() => location.reload()}>reload the page</button>.</p>}
    </div>
    <p className="first-step-foot">Secured by Clerk</p>
  </div>;
}

/** Repeats on Clerk's form what was done on the first step: the address, the cursor, and the button. Clerk's own handlers do the rest. */
export function handOver(form: HTMLElement, address: string, focused: boolean, early?: Early) {
  const to = form.querySelector<HTMLInputElement>("input[name=identifier]");
  if (to) {
    if (address) {
      // React ignores a value set on the element itself: it has to go through the prototype's setter and be announced.
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(to, address);
      to.dispatchEvent(new Event("input", { bubbles: true }));
    }
    if (focused) to.focus();
  }
  if (!early) return;
  const button = form.querySelector<HTMLButtonElement>(early === "google" ? ".cl-socialButtonsBlockButton__google, .cl-socialButtonsIconButton__google" : ".cl-formButtonPrimary");
  // A frame later, once Clerk's form holds the address.
  requestAnimationFrame(() => button?.click());
}
