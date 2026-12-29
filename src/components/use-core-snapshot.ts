"use client";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { cachedCoreSnapshot, loadCoreSnapshot } from "./snapshot-sync";
import type { Snapshot } from "@/data/types";

export { loadCoreSnapshot };

const subscribe = () => () => {};

export function useCoreSnapshot(enabled = true): { snapshot: Snapshot | null; error: string; retry: () => void } {
  // Only a client navigation can skip the preview. Hydration must match the server even when
  // the preload finished first. The effect still owns retries and subsequent loads.
  const navigating = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [snapshot, setSnapshot] = useState<Snapshot | null>(() =>
    enabled && navigating ? cachedCoreSnapshot() : null,
  );
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setError("");
    setAttempt((n) => n + 1);
  }, []);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    loadCoreSnapshot().then(
      (s) => {
        if (live) setSnapshot(s);
      },
      (e) => {
        if (live) setError(e instanceof Error ? e.message : "Could not load benchmark data.");
      },
    );
    return () => {
      live = false;
    };
  }, [attempt, enabled]);
  return { snapshot, error, retry };
}
