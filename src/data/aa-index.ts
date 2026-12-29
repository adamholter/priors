import type { IndexConfig } from "../engine";
import type { Benchmark, Snapshot } from "./types";
import { upgradeIndex } from "./upgrade-index";

/** AA Intelligence Index v5.0's published weights (October 2026), for when no snapshot is at hand. Snapshots carry the fitted ones. */
export const AA_V5_WEIGHTS: Record<string, number> = {
  "aa-briefcase": 15,
  "aa-automationbench-aa": 5,
  "aa-gdp-pdf": 5,
  "aa-frontiercode-2-0": 15,
  "aa-terminalbench-v4-0": 10,
  "aa-terminalbench-science": 15,
  "aa-critpt-v2-hard": 10,
  "aa-omniscience-v1-1-accuracy": 10,
  "aa-omniscience-v1-1-non-hallucination": 5,
  "aa-hle-diamond": 10,
};

export const AA_METHODOLOGY_URL = "https://artificialanalysis.ai/methodology/intelligence-benchmarking";

/** The newest Artificial Analysis Intelligence Index in a snapshot (v5.0 over v4.3.2 over v4.10, by version number). */
export function latestAAIndex(snapshot: Pick<Snapshot, "benchmarks">): Benchmark | undefined {
  return snapshot.benchmarks
    .filter((b) => b.id.startsWith("aa-intelligence-index"))
    .sort((a, b) => b.id.localeCompare(a.id, undefined, { numeric: true }))[0];
}

/** "Artificial Analysis Index v5.0.1": follows whatever version the snapshot's newest index is. */
export function aaIndexName(snapshot: Pick<Snapshot, "benchmarks">): string {
  const version = latestAAIndex(snapshot)?.id.match(/v\d+(?:\.\d+)*$/)?.[0];
  return version ? `Artificial Analysis Index ${version}` : "Artificial Analysis Index";
}

/** Our own name for the index, version included, and what a copy of it is called ("Artificial Analysis Index v5.0.1 copy"). */
const AA_NAME = /^Artificial Analysis Index (v\d+(?:\.\d+)*)(?= |$)/;

/** The newest version's name, for a name whose version has left the data. Any other name is unchanged. */
export function currentAAName(snapshot: Pick<Snapshot, "benchmarks">, name: string): string {
  const version = name.match(AA_NAME)?.[1];
  return version && !snapshot.benchmarks.some((b) => b.id === `aa-intelligence-index-${version}`)
    ? name.replace(AA_NAME, aaIndexName(snapshot))
    : name;
}

/**
 * A ranking with any retired Artificial Analysis Index version moved to the newest one in the snapshot, its name included.
 * AA drops a version's scores when it replaces it, so a link, a saved ranking or a published page that names one would
 * otherwise rank nothing. A version that still has scores stays as it was sent. Returns the same object when nothing moves.
 */
export function onCurrentAA<T extends IndexConfig>(snapshot: Pick<Snapshot, "benchmarks">, index: T): T {
  const old = [...new Set([...Object.keys(index.weights), ...(index.required ?? [])])].filter((id) =>
    id.startsWith("aa-intelligence-index-"),
  );
  if (!old.length) return index;
  const gone = old.filter((id) => !snapshot.benchmarks.some((b) => b.id === id)),
    newest = gone.length ? latestAAIndex(snapshot)?.id : undefined;
  if (!newest) return index;
  return {
    ...index,
    ...upgradeIndex(
      index,
      gone.map((from) => ({ from, to: newest })),
    ),
    name: currentAAName(snapshot, index.name),
  };
}

/**
 * AA's index as a mix of its own evaluations at AA's weights, so a ranking on it shows each model's strengths
 * evaluation by evaluation. Undefined unless every component is in the snapshot: a partial copy would not be AA's index.
 */
export function aaComponentWeights(snapshot: Pick<Snapshot, "benchmarks">): Record<string, number> | undefined {
  const parts = latestAAIndex(snapshot)?.components;
  if (!parts || !Object.keys(parts).length) return undefined;
  const have = new Set(snapshot.benchmarks.map((b) => b.id));
  return Object.keys(parts).every((id) => have.has(id)) ? { ...parts } : undefined;
}

/** The evaluations behind a mix that is only AA's composite, so Strengths can still draw them. Undefined for any other mix. */
export function compositeParts(
  snapshot: Pick<Snapshot, "benchmarks">,
  weights: Record<string, number>,
): Record<string, number> | undefined {
  const on = Object.entries(weights)
    .filter(([, w]) => w > 0)
    .map(([id]) => id);
  return on.length === 1 && on[0] === latestAAIndex(snapshot)?.id ? aaComponentWeights(snapshot) : undefined;
}
