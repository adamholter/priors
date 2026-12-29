/// <reference lib="webworker" />
import type { Snapshot } from "../data/types";
import { mixScorer } from "../engine";
import { candidateIds, fitPriors, type FitPriorities, type FitUpdate } from "./optimizer";
import type { FocusId } from "./focus";
import type { MixLibrary } from "./library";

declare const self: DedicatedWorkerGlobalScope;

/** The page paints about every 650 ms, so it needs no more than a few updates between paints; the result always goes out at once. */
const POST_EVERY = 200;

self.onmessage = async (
  event: MessageEvent<{
    snapshot: Snapshot;
    target: string[];
    quality?: Record<string, number>;
    priorities?: FitPriorities;
    focus?: FocusId;
    library?: MixLibrary;
  }>,
) => {
  const { snapshot, target, quality, priorities, focus, library } = event.data;
  let posted = -Infinity;
  const post = (update: FitUpdate) => {
    const now = performance.now();
    if (update.phase !== "complete" && now - posted < POST_EVERY) return;
    posted = now;
    self.postMessage(update);
  };
  try {
    // The tests this lineup can use go first, so the search panel draws only those.
    self.postMessage({ candidates: candidateIds(snapshot, target) });
    await fitPriors(snapshot, target, post, quality, 0, priorities, { focus, library, scorer: mixScorer, alone: true });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};

export {};
