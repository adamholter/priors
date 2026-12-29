import type { Snapshot } from "./types";
import type { IndexConfig } from "../engine";

export const SI_ID = "singularity-index";
export const SI_NAME = "Singularity Index";
export const SI_URL = "https://singularityindex.xyz/";
/** Who makes it. */
export const SI_AUTHOR = { handle: "@follistatindev", url: "https://x.com/follistatindev" };

/** Historical snapshots can predate the index. */
export const hasSingularity = (s: Pick<Snapshot, "benchmarks">) => s.benchmarks.some((b) => b.id === SI_ID);

/** Only the standalone, published index uses SI units. Mixed scores use Priors' usual scale. */
export function publishedSI(config: Pick<IndexConfig, "weights" | "scoring">): boolean {
  return (
    !config.scoring &&
    config.weights[SI_ID] > 0 &&
    Object.entries(config.weights).every(([k, w]) => k === SI_ID || !(w > 0))
  );
}
