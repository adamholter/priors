import { unstable_cache } from "next/cache";
import { loadSnapshot } from "@/data/load";
import { fetchRankings, PRIORS_CONVEX_URL } from "./priorsbench";
import { buildBoard, type BoardData } from "./priorsbench-board";

const building = new Map<string, Promise<BoardData>>();

/** Requests that arrive while a board is being built wait for that one instead of each building their own. */
function build(date: string): Promise<BoardData> {
  let board = building.get(date);
  if (!board) {
    board = (async () => buildBoard(await fetchRankings(PRIORS_CONVEX_URL), await loadSnapshot()))().finally(() =>
      building.delete(date),
    );
    building.set(date, board);
  }
  return board;
}

/**
 * The votes and the whole board, for the page and its preview card, recomputed at most every 15 minutes (and when the snapshot changes).
 * `unstable_cache` puts the function's text in its key, and the page's bundle and the card's name things differently. A bound function has the same
 * text everywhere, so both read one entry. It outlives a deploy: raise the version when `BoardData` or the ratings change.
 */
export const priorsBenchBoard = unstable_cache(build.bind(null), ["priorsbench-board-v5"], { revalidate: 900 });
