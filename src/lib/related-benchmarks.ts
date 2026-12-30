import { categoriesOf } from "@/data/categories";
import type { Benchmark, Snapshot } from "@/data/types";
import { defaultQuality } from "@/onboarding/quality";
import { benchmarkRelatives } from "./benchmark-metrics";
import { THIN_BOARD } from "./benchmark-header";
import { primaryBenchmark } from "./benchmark-seo";
import { slicePeers } from "./slice-peers";

export interface RelatedBenchmark {
  id: string;
  name: string;
  models: number;
  leader: { name: string; labId: string; color?: string; text: string };
}

const SHOWN = 6;

/** Where to go from a benchmark's leaderboard: the best current boards in its category, with who leads each. */
export function relatedBenchmarks(snapshot: Snapshot, b: Benchmark): RelatedBenchmark[] {
  const category = categoriesOf(b)[0],
    score = new Map(defaultQuality(snapshot).map((q) => [q.id, q.score]));
  const older = new Set(
    snapshot.benchmarks.map((x) =>
      x.versionPolicy?.kind === "fallback" ? x.versionPolicy.fallbackTo : x.versionPolicy?.supersedes,
    ),
  );
  const own = new Set([b.id, ...benchmarkRelatives(snapshot, b).versions.map((v) => v.id)]);
  const list = snapshot.benchmarks
    .filter(
      (x) =>
        !own.has(x.id) &&
        !x.proxy &&
        !x.variantOf &&
        x.id !== b.variantOf &&
        !x.stoppedPublishing &&
        !older.has(x.id) &&
        x.sourceId !== b.sourceId &&
        categoriesOf(x)[0] === category &&
        primaryBenchmark(snapshot.benchmarks, x) === x,
    )
    .sort((x, y) => (score.get(y.id) ?? 0) - (score.get(x.id) ?? 0) || x.id.localeCompare(y.id));
  const out: RelatedBenchmark[] = [];
  for (const x of list) {
    const peer = slicePeers(snapshot, { family: [{ id: x.id, label: x.name }], versions: [] })[x.id],
      top = peer?.top[0];
    if (!top || peer.n < THIN_BOARD) continue;
    out.push({
      id: x.id,
      name: x.name,
      models: peer.n,
      leader: { name: top.name, labId: top.labId, color: top.color, text: top.text },
    });
    if (out.length === SHOWN) break;
  }
  return out;
}
