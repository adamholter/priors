import type { Benchmark } from "./types";

export const cleanVersion = (v: string) => v.trim().replace(/^v(?=\d)/i, "");
const baseId = (id: string) => id.replace(/-v\d+(?:\.\d+)*$/, "");
export const versionedId = (id: string, version: string) =>
  `${baseId(id)}-v${cleanVersion(version)
    .replace(/[^0-9a-z.]+/gi, "-")
    .toLowerCase()}`;

/** Match only numeric releases filed by the version splitter. Explicit links between other boards stay as published. */
export function splitBase(b: Benchmark): string | undefined {
  const old = b.versionPolicy?.kind === "fresh" && b.versionPolicy.supersedes;
  if (!old || !b.version || !/^\d+(\.\d+)*$/.test(cleanVersion(b.version))) return;
  if (b.id === versionedId(old, b.version)) return baseId(old);
}

/** Early scrapes linked every new release to the first. Rebuild the chain from the releases present on this date. */
export function chainVersions(benchmarks: Benchmark[]): Benchmark[] {
  const groups = new Map<string, Benchmark[]>();
  const byId = new Map(benchmarks.map((b) => [b.id, b]));
  for (const b of benchmarks) {
    const base = splitBase(b);
    if (!base) continue;
    const key = b.sourceId + "/" + base;
    const group = groups.get(key) ?? [];
    group.push(b);
    groups.set(key, group);
  }
  const changes = new Map<string, Benchmark>();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    group.sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
    for (let i = 1; i < group.length; i++) {
      const b = group[i],
        older = group[i - 1].id;
      const old = b.versionPolicy?.kind === "fresh" && b.versionPolicy.supersedes;
      if (old && old !== older && byId.get(old)?.sourceId === b.sourceId)
        changes.set(b.id, { ...b, versionPolicy: { kind: "fresh", supersedes: older } });
    }
  }
  return changes.size ? benchmarks.map((b) => changes.get(b.id) ?? b) : benchmarks;
}
