import { coreSnapshot } from "./client-snapshot";
import { packSnapshot } from "./packed-snapshot";
import type { Snapshot } from "./types";

export const coreBody = (snapshot: Snapshot) =>
  new TextEncoder().encode(JSON.stringify({ snapshot: packSnapshot(coreSnapshot(snapshot)) }));
