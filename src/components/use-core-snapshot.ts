"use client";
import { useCallback, useEffect, useState } from "react";
import { loadCoreSnapshot } from "./snapshot-sync";
import type { Snapshot } from "@/data/types";

export { loadCoreSnapshot };

export function useCoreSnapshot(enabled = true): { snapshot: Snapshot | null; error: string; retry: () => void } {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => { setError(""); setAttempt((n) => n + 1); }, []);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    loadCoreSnapshot().then((s) => { if (live) setSnapshot(s); }, (e) => { if (live) setError(e instanceof Error ? e.message : "Could not load benchmark data."); });
    return () => { live = false; };
  }, [attempt, enabled]);
  return { snapshot, error, retry };
}
