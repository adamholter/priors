import { normalizeLabel } from "./normalize";
import { isBaselineVariant } from "./variant-identity";
import { withFamilies } from "./benchmark-families";
import { chainVersions } from "./benchmark-versions";
import type { Model, Snapshot, Variant } from "./types";

/** Repair the source-scoped alias regression in both old snapshots and new scrape output.
 * All observations survive, with their source IDs, URLs, harnesses and measured costs.
 * Unknown configurations and conflicting same-benchmark measurements remain separate.
 */
export function canonicalizeSnapshot(snapshot: Snapshot): Snapshot {
  snapshot = splitEmber(nameHy41Flash(splitHy4Preview(snapshot)));
  // Older AA snapshots may have matched the base model inside a derived release's
  // description. Repair those identities before merging ordinary source aliases.
  const repairs = new Map<string, string>();
  const models = [...(snapshot.models ?? [])];
  const inputVariants = snapshot.variants.map((v) => {
    const source = v.sourceModel;
    if (!source?.url.startsWith("https://artificialanalysis.ai/")) return v;
    // AA's first Persistent results were kept as a source-scoped default. Move only that exact setting.
    if (
      v.effort === "default" &&
      source.slug.endsWith("-persistent") &&
      isBaselineVariant(v.modelId, "persistent", source.slug, source.name)
    ) {
      const id = v.modelId + "@persistent";
      repairs.set(v.id, id);
      return {
        ...v,
        id,
        effort: "persistent" as const,
        configuration: undefined,
        aliases: [...new Set([...(v.aliases ?? []), v.id])],
      };
    }
    if (!/\bbased\s+on\b/i.test(source.name)) return v;
    const n = normalizeLabel(source.name, v.effort);
    const modelId = n.ok ? n.modelId : `aa-${source.slug}`;
    if (modelId === v.modelId) return v;
    const base = `${modelId}@${v.effort}`;
    const configuration = isBaselineVariant(modelId, v.effort, source.slug, source.name) ? undefined : v.configuration;
    const id = `${base}${configuration ? `~${configuration}` : ""}`;
    repairs.set(v.id, id);
    if (!models.some((m) => m.id === modelId))
      models.push({
        id: modelId,
        name: n.ok ? n.modelName : source.name.replace(/\s*\([^)]*\bbased\s+on\b[^)]*\)/gi, ""),
        labId: n.ok ? n.labId : "other",
        kind: "llm",
        reasoning: source.metadata?.isReasoning === true,
        aliases: [source.name.toLowerCase()],
        ...(typeof source.metadata?.releaseDate === "string" ? { releaseDate: source.metadata.releaseDate } : {}),
      });
    return { ...v, id, modelId, configuration, aliases: [...new Set([...(v.aliases ?? []), v.id])] };
  });
  const repaired = (id: string) => repairs.get(id) ?? id;
  snapshot = {
    ...snapshot,
    models,
    variants: inputVariants,
    observations: snapshot.observations.map((o) => {
      const id = repaired(o.variantId);
      return id === o.variantId ? o : { ...o, variantId: id };
    }),
    series: snapshot.series.map((s) => ({ ...s, variantId: repaired(s.variantId) })),
    ...(snapshot.estimates
      ? {
          estimates: snapshot.estimates.map((e) => ({
            ...e,
            variantId: repaired(e.variantId),
            ...(e.sourceVariantId ? { sourceVariantId: repaired(e.sourceVariantId) } : {}),
          })),
        }
      : {}),
  };
  const proposed = new Map(
    snapshot.variants.map((v) => [
      v.id,
      v.sourceModel && isBaselineVariant(v.modelId, v.effort, v.sourceModel.slug, v.sourceModel.name)
        ? `${v.modelId}@${v.effort}`
        : v.id,
    ]),
  );
  // Only an id that several source ids merge into can conflict; the rest need no comparing.
  const firstSource = new Map<string, string>(),
    merging = new Set<string>();
  for (const o of snapshot.observations) {
    const target = proposed.get(o.variantId) ?? o.variantId,
      first = firstSource.get(target);
    if (first === undefined) firstSource.set(target, o.variantId);
    else if (first !== o.variantId) merging.add(target);
  }
  const measurements = new Map<string, { variantId: string; signature: string }>();
  const ambiguous = new Set<string>();
  for (const o of snapshot.observations) {
    const target = proposed.get(o.variantId) ?? o.variantId;
    if (!merging.has(target)) continue;
    const key = JSON.stringify([o.benchmarkId, target, o.harness ?? ""]);
    const signature = JSON.stringify([o.value, o.sourceModelId, o.costUsd, o.durationSec, o.outputTokens, o.steps]);
    const previous = measurements.get(key);
    if (previous && previous.variantId !== o.variantId && previous.signature !== signature) ambiguous.add(target);
    else measurements.set(key, { variantId: o.variantId, signature });
  }
  const ids = new Map([...proposed].map(([old, target]) => [old, ambiguous.has(target) ? old : target]));
  const groups = new Map<string, Variant[]>();
  for (const v of snapshot.variants) {
    const id = ids.get(v.id)!;
    const group = groups.get(id) ?? [];
    group.push(v);
    groups.set(id, group);
  }
  const variants = [...groups]
    .map(([id, group]): Variant => {
      const sources = [
        ...new Map(
          group
            .flatMap((v) => [v.sourceModel, ...(v.sourceModels ?? [])])
            .filter((s): s is NonNullable<Variant["sourceModel"]> => !!s)
            .map((s) => [JSON.stringify([s.id, s.url]), s]),
        ).values(),
      ].sort(
        (a, b) =>
          Number(b.url.startsWith("https://artificialanalysis.ai/")) -
            Number(a.url.startsWith("https://artificialanalysis.ai/")) ||
          a.id.localeCompare(b.id) ||
          a.url.localeCompare(b.url),
      );
      // Future full scrapes already emit canonical AA IDs. Reconstruct the previous
      // UUID-qualified alias from retained provenance so older saved links keep working.
      const legacyAaIds = id.includes("~")
        ? []
        : sources
            .filter((s) => s.url.startsWith("https://artificialanalysis.ai/"))
            .map(
              (s) =>
                `${id}~aa-${s.slug}-${s.id
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/g, "-")
                  .replace(/^-|-$/g, "")
                  .slice(0, 8)}`,
            );
      const aliases = [
        ...new Set([...legacyAaIds, ...group.flatMap((v) => [...(v.aliases ?? []), ...(v.id !== id ? [v.id] : [])])]),
      ]
        .filter((a) => a !== id)
        .sort();
      const representative = group.find((v) => v.id === id) ?? group[0];
      return {
        ...representative,
        id,
        configuration: id.includes("~") ? representative.configuration : undefined,
        ...(sources.length ? { sourceModel: sources[0], sourceModels: sources.length > 1 ? sources : undefined } : {}),
        ...(aliases.length ? { aliases } : {}),
      };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
  const remap = (id: string) => ids.get(id) ?? id;
  return {
    ...snapshot,
    variants,
    ...(snapshot.benchmarks ? { benchmarks: withFamilies(chainVersions(snapshot.benchmarks)) } : {}),
    observations: snapshot.observations.map((o) => {
      const id = remap(o.variantId);
      return id === o.variantId ? o : { ...o, variantId: id };
    }),
    series: snapshot.series.map((s) => ({ ...s, variantId: remap(s.variantId) })),
    ...(snapshot.estimates
      ? {
          estimates: snapshot.estimates.map((e) => ({
            ...e,
            variantId: remap(e.variantId),
            ...(e.sourceVariantId ? { sourceVariantId: remap(e.sourceVariantId) } : {}),
          })),
        }
      : {}),
  };
}
/** Whether the repair changes nothing in this snapshot file. Compared with the file's own text, so any difference, even in key order, says no. */
export const isRepaired = (json: string) => JSON.stringify(canonicalizeSnapshot(JSON.parse(json))) === json;
/** Gives one model a new id and name, with every row that points at it. */
function renameModel(s: Snapshot, old: Model, to: Pick<Model, "id" | "name"> & Partial<Model>): Snapshot {
  const own = `${old.id}@`;
  const move = (v: string) => (v.startsWith(own) ? `${to.id}@${v.slice(own.length)}` : v);
  const row = <T extends { variantId: string }>(r: T) =>
    r.variantId.startsWith(own) ? { ...r, variantId: move(r.variantId) } : r;
  return {
    ...s,
    models: s.models.map((m) => (m === old ? { ...m, ...to } : m)),
    variants: s.variants.map((v) =>
      v.modelId === old.id ? { ...v, id: move(v.id), modelId: to.id, aliases: v.aliases?.map(move) } : v,
    ),
    observations: s.observations.map(row),
    series: s.series.map(row),
    ...(s.estimates
      ? {
          estimates: s.estimates.map((e) =>
            e.sourceVariantId ? { ...row(e), sourceVariantId: move(e.sourceVariantId) } : row(e),
          ),
        }
      : {}),
    ...(s.speedTiers
      ? {
          speedTiers: {
            ...s.speedTiers,
            rates: s.speedTiers.rates.map((r) => (r.modelId === old.id ? { ...r, modelId: to.id } : r)),
          },
        }
      : {}),
  };
}

/** The preview occupied hy-4 until the November 4 snapshot. The final model can have a November 3
 * release date and older snapshots have no release dates, so check the file date and both identities. */
export function splitHy4Preview(s: Snapshot): Snapshot {
  if (!s.date || s.date >= "2026-11-04") return s;
  const old = s.models?.find((m) => m.id === "hy-4");
  if (!old || (old.releaseDate && old.releaseDate >= "2026-11-04") || s.models.some((m) => m.id === "hy-4-preview"))
    return s;
  return renameModel(s, old, {
    id: "hy-4-preview",
    name: "Hy4 preview",
    aliases: old.aliases.filter((a) => /preview/i.test(a)),
  });
}

/** Hy4.1 Flash was filed as hy-4.1 from its release on 2026-12-24 until 2027-01-01. Only an entry whose every label says Flash
 * moves, so a larger Hy4.1 can take that id later. */
export function nameHy41Flash(s: Snapshot): Snapshot {
  const old = s.models?.find((m) => m.id === "hy-4.1");
  if (!old?.aliases.length || !old.aliases.every((a) => /flash/i.test(a))) return s;
  if (s.models.some((m) => m.id === "hy-4.1-flash")) return s;
  return renameModel(s, old, { id: "hy-4.1-flash", name: "Hy4.1 Flash" });
}

// Older scrapes discarded Ember's version before grouping by effort. A shared
// effort can contain both releases, so only move rows carrying release evidence.
function splitEmber(snapshot: Snapshot): Snapshot {
  const old = "aa-muse-ember",
    current = "muse-ember-1.1",
    stub = "vals-model-eb5c6fca6aff";
  const version = /\bember[ ._-]1[ ._-]1(?!\d)/i;
  const original = snapshot.models?.find((m) => m.id === old);
  if (!original || snapshot.models.some((m) => m.id === current)) return snapshot;
  const variants = new Map(snapshot.variants.map((v) => [v.id, v]));
  const moved = new Map<string, string>();
  for (const v of snapshot.variants) {
    if (v.modelId !== old && v.modelId !== stub) continue;
    const source = v.sourceModel;
    if (v.modelId !== stub && !(source && (version.test(source.slug) || version.test(source.name)))) continue;
    const id = current + "@" + v.effort;
    variants.delete(v.id);
    moved.set(v.id, id);
    const previous = variants.get(id);
    const sources = [...(previous?.sourceModels ?? []), ...(v.sourceModels ?? []), ...(source ? [source] : [])];
    variants.set(id, {
      ...v,
      id,
      modelId: current,
      configuration: undefined,
      sourceModel: previous?.sourceModel ?? source,
      sourceModels: sources,
      aliases: [...(previous?.aliases ?? []), ...(v.aliases ?? []), v.id],
    });
  }
  const remap = (id: string) => moved.get(id) ?? id;
  const observations = snapshot.observations.map((o) => {
    if (moved.has(o.variantId)) return { ...o, variantId: remap(o.variantId) };
    if (!o.variantId.startsWith(old + "@")) return o;
    const v = variants.get(o.variantId);
    // GameFeel's partial RE run is explicitly named in the original leaderboard CSV.
    const partial =
      o.benchmarkId === "gamefeel-re-v1.5.3" && v?.effort === "high" && o.note?.includes("Partial RE run");
    if (
      !v ||
      !(
        partial ||
        [o.sourceModelId, o.note, o.details?.sourceRow, o.sourceUrl].some(
          (s) => typeof s === "string" && version.test(s),
        )
      )
    )
      return o;
    const id = current + "@" + v.effort;
    if (!variants.has(id)) variants.set(id, { id, modelId: current, effort: v.effort });
    return { ...o, variantId: id };
  });
  if (variants.size === snapshot.variants.length && !moved.size) return snapshot;
  const models = snapshot.models
    .filter((m) => m.id !== stub)
    .map((m) => (m.id === old ? { ...m, aliases: m.aliases.filter((a) => !version.test(a)) } : m));
  models.push({
    id: current,
    name: "Muse Ember 1.1",
    labId: "meta",
    kind: "llm",
    reasoning: true,
    releaseDate: "2026-12-08",
    openWeights: false,
    aliases: [...new Set(["muse ember 1.1", ...original.aliases.filter((a) => version.test(a))])],
  });
  return {
    ...snapshot,
    models,
    variants: [...variants.values()],
    observations,
    series: snapshot.series.map((s) => ({ ...s, variantId: remap(s.variantId) })),
    ...(snapshot.estimates
      ? {
          estimates: snapshot.estimates.map((e) => ({
            ...e,
            variantId: remap(e.variantId),
            ...(e.sourceVariantId ? { sourceVariantId: remap(e.sourceVariantId) } : {}),
          })),
        }
      : {}),
  };
}
