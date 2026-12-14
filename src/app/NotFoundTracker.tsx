"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { trackNotFound } from "@/lib/analytics";

/** Renders nothing. Reports one not-found view per missing address after hydration. The path is only a dedupe key and is never sent. */
export function NotFoundTracker() {
  const pathname = usePathname();
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (last.current === pathname) return; // Strict Mode re-runs effects with refs kept, so the second run stops here
    last.current = pathname;
    trackNotFound();
  }, [pathname]);
  return null;
}
