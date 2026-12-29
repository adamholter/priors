import type { Snapshot } from "@/data/types";

/** The dataset this tab already holds. Apart from `snapshot-sync.ts`, so the site's nav can ask for it on pages that never load one. */
export const FRESH_MS = 5 * 60_000;
let sequence = 0;
let cached: { order: number; at: number; snapshot: Snapshot } | undefined;

export const nextOrder = () => ++sequence;

// Only raw public snapshots belong here. Imports and pricing overrides stay in the page.
// A rollback changes the version backwards. Order writes by request start, not dataset date.
export function rememberSnapshot(snapshot: Snapshot, order = nextOrder()) {
  if (cached && cached.order > order) return cached.snapshot;
  cached = { order, at: Date.now(), snapshot };
  return snapshot;
}

export function cachedCoreSnapshot(version = "") {
  return cached && (version ? cached.snapshot.generatedAt === version : Date.now() - cached.at < FRESH_MS)
    ? cached.snapshot
    : null;
}
