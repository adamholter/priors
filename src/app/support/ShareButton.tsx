"use client";
import { useState } from "react";

/** Copies the site link, or opens the phone share sheet when there is one. */
export function ShareButton() {
  const [done, setDone] = useState<"copied" | "failed" | null>(null);
  const share = async () => {
    const url = "https://mypriors.com";
    if (navigator.share) {
      try {
        await navigator.share({ title: "Priors", url });
        return;
      } catch {
        /* dismissed: fall through to copy */
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setDone("copied");
    } catch {
      setDone("failed");
    }
    setTimeout(() => setDone(null), 2000);
  };
  return (
    <button type="button" className="btn-quiet" onClick={share}>
      {done === "copied" ? "Link copied" : done ? "Could not copy" : "Share Priors"}
    </button>
  );
}
