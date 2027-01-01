/**
 * Runs every source in ./sources, normalizes labels, resolves variants, and writes
 *   data/snapshots/YYYY-MM-DD.json  (+ latest.json)
 * Usage: npx tsx scripts/scrape/build.ts [--only aa,deepswe] [--date YYYY-MM-DD] [--cache [--refresh all|aa,deepswe]]
 *   --cache    sources come from the source cache (source-cache.ts); a source named in --refresh is scraped now. Without
 *              it every source is scraped. The scheduled job (job.ts) calls `buildSnapshot` itself, always from the cache.
 */
import { applyCatalog } from "../../src/data/catalog";
import { COVERED as BOGGS_COVERED } from "./sources/boggs";
import { mkdir, writeFile, readFile, rename } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import type {
  Benchmark,
  Effort,
  Model,
  Observation,
  PlanResets,
  RawRow,
  RawSeries,
  Series,
  Snapshot,
  SourceRun,
  ScrapeResult,
  Variant,
} from "../../src/data/types";
import { singularityMatch } from "./singularity-match";
import { SI_ID } from "../../src/data/singularity";
import { EFFORT_WORDS, LABS, inferredEffort, normalizeLabel, variantId } from "../../src/data/normalize";
import { closeBrowser, makeContext, saveRaw, sleep } from "./harness";
import { loadResult, loadState, saveState, type CacheState } from "./source-cache";
import { gzipChunks } from "./chunked-gzip";
import { inSide } from "./side-data";
import { loadSources, scrapeOne } from "./source-run";
import { buildLibrary } from "./library";
import { writeHistoryArchive } from "./history-archive";
import { canonicalizeSnapshot, nameHy41Flash, splitHy4Preview } from "../../src/data/canonical-snapshot";
import { failingSince, firstCarry, retainCarried } from "./retain-catalog";
import { fetchPlanResets } from "./plan-resets";
import { fetchSpeedTiers } from "./speed-tiers";
import { labelCollisions, swallowedTiers } from "./label-collisions";
import { applyLaunchClaims } from "./launch-claims";
import { applySIEfforts } from "./si-efforts";
import { applyT3Costs } from "./t3-costs";
import { withCommonDefaults, withListedPlans } from "../../src/data/plan-defaults";
import { PLAN_MEASUREMENTS } from "./sources/semianalysis-plans";
import { newModelStats, withToday } from "../../src/data/new-models";
import { decodeHistoryArchive, HISTORY_ARCHIVE } from "../../src/lib/history-archive";
import { inferredObservation } from "../../src/engine";
import { applyVersionSplits, loadFrozen, saveFrozen } from "./version-splits";
import { fetchFreeTiers } from "./free-tiers";
import { applyFreeTiers, carriedFreeTiers } from "../../src/data/free-tier";
import { SUBSCRIPTION_BENCHMARK } from "../../src/data/subscription";
import { applyOpenWeights } from "../../src/data/open-weights";
import { applyDateHint, fillReleaseDates, openRouterDates, type OpenRouterCreated } from "../../src/data/release-dates";

const SNAP_DIR = path.resolve("data/snapshots");

export interface BuildOptions {
  date: string;
  /** The source cache as the caller holds it; scrapes made here are recorded in it. The caller saves it. */
  state: CacheState;
  /** Sources come from the cache; only those named in `refresh` (ids or files, or "all") are scraped now. Without it every source is scraped. */
  cache?: boolean;
  refresh?: "all" | Set<string>;
  /** Without `cache`: scrape only these and carry the rest from the last snapshot (the old partial run). */
  only?: string[];
  /** Side data (free tiers, plan resets, speed tiers, OpenRouter's listing dates): read fresh and remembered, or replayed from the last read. */
  sides?: "refresh" | "cache";
  /** The history archive is rewritten when a finished day was added or changed; "always" rewrites it regardless. */
  history?: "auto" | "always";
}
export interface BuildResult {
  snapshot: Snapshot;
  previous?: Snapshot;
  runs: SourceRun[];
  unknown: string[];
  cached: number;
  scraped: number;
}

/**
 * Reads the side data from the network and remembers it (side-data.ts), so the builds until the next refresh need no
 * request. Speed tiers ask per model, so the models are the last snapshot's: one that appears later waits for the next refresh.
 */
export async function refreshSides(): Promise<void> {
  const json = await previousJson(),
    last: Snapshot | undefined = json ? JSON.parse(json) : undefined;
  const ctx = (name: string) => makeContext(name, () => {});
  const tiers = async () => {
    if (!last) return;
    const bySlug = new Map(
      last.variants.flatMap((v) =>
        [v.sourceModel, ...(v.sourceModels ?? [])].flatMap((s) => (s?.slug ? [[s.slug, v.modelId] as const] : [])),
      ),
    );
    const ids = new Set(last.models.map((m) => m.id));
    await fetchSpeedTiers(
      ctx("speed-tiers"),
      (slug) => bySlug.get(slug),
      (id) => ids.has(id),
      last.speedTiers,
    );
  };
  await Promise.allSettled([
    inSide("release-dates", "refresh", () => ctx("release-dates").fetchJson("https://openrouter.ai/api/v1/models")),
    inSide("free-tiers", "refresh", () => fetchFreeTiers(ctx("free-tiers"))),
    inSide("plan-resets", "refresh", () => fetchPlanResets(ctx("plan-resets"))),
    inSide("speed-tiers", "refresh", tiers),
  ]);
}

/** The last snapshot's JSON, read once: several steps start from it. */
async function previousJson(): Promise<string | undefined> {
  try {
    return gunzipSync(await readFile(path.join(SNAP_DIR, "latest.json.gz"))).toString("utf8");
  } catch {
    return undefined;
  }
}

export async function buildSnapshot(o: BuildOptions): Promise<BuildResult> {
  const { date, state: cache } = o,
    useCache = !!o.cache,
    refresh = o.refresh ?? new Set<string>(),
    only = useCache ? undefined : o.only,
    sides = o.sides ?? "refresh";
  // From the cache, only what has to be scraped is loaded: a source file is a hundred modules the build itself never needs.
  const wanted = (id: string) => refresh === "all" || refresh.has(id) || refresh.has(cache.sources[id]?.file ?? "");
  const cacheOnly = useCache && refresh !== "all" && !refresh.size;
  const loaded = cacheOnly
    ? []
    : await loadSources(
        only,
        useCache && refresh !== "all" && [...refresh].every((r) => r.endsWith(".ts") || cache.sources[r])
          ? [...new Set([...refresh].map((r) => (r.endsWith(".ts") ? r : cache.sources[r].file)))]
          : undefined,
      );
  const srcOf = new Map(loaded.map((x) => [x.src.id, x.src]));
  const fileOf = new Map(loaded.map((x) => [x.src.id, x.file]));
  // Every source in the build: those just loaded and, from the cache, every one it holds.
  const sourceIds = [
    ...new Set([
      ...(useCache ? Object.keys(cache.sources) : []),
      ...(cacheOnly
        ? []
        : loaded
            .filter((x) => !useCache || refresh === "all" || wanted(x.src.id) || !cache.sources[x.src.id])
            .map((x) => x.src.id)),
    ]),
  ];
  if (!sourceIds.length) throw new Error("no sources");
  const sources = sourceIds.map((id) => ({ id }));
  let cachedCount = 0;
  const collected = new Map<string, ScrapeResult>();
  const runs: SourceRun[] = [];
  const timings = new Map<string, number>();
  const scrapeStart = Date.now();
  const benchmarks = new Map<string, Benchmark>();
  const rows: (RawRow & { sourceId: string })[] = [];
  const rawSeries: (RawSeries & { sourceId: string })[] = [];
  const meta = new Map<string, NonNullable<ScrapeResult["modelMeta"]>[number]>();
  const weightFlags: NonNullable<ScrapeResult["modelFlags"]> = [];
  let siCurves: ScrapeResult["scoreCurves"];

  // Side fetches that need no source result start now and run beside the sources (awaited where they are used).
  const wantFree = !only || only.includes("realapipricing") || only.includes("free-tiers");
  const wantResets = !only || only.includes("plan-resets");
  const settle = <T>(p: Promise<T>) =>
    p.then(
      (value) => ({ value }),
      (error: unknown) => ({ error }),
    );
  // Each reader's requests are remembered or replayed (side-data.ts): a build from the cache touches no network.
  const orListing = settle(
    inSide("release-dates", sides, () =>
      makeContext("release-dates", () => {}).fetchJson<{ data?: OpenRouterCreated[] }>(
        "https://openrouter.ai/api/v1/models",
      ),
    ),
  );
  const freeFetch = wantFree
    ? settle(inSide("free-tiers", sides, () => fetchFreeTiers(makeContext("free-tiers"))))
    : undefined;
  const resetFetch = wantResets
    ? settle(inSide("plan-resets", sides, () => fetchPlanResets(makeContext("plan-resets"))))
    : undefined;

  // New publisher versions become new benchmarks (version-splits.ts): the last snapshot shows which version each id had.
  const frozenVersions = await loadFrozen();
  const prevJson = await previousJson();
  // Read-only from here on: steps that change what they are given parse their own copy.
  const lastSnap: Snapshot | undefined = prevJson ? JSON.parse(prevJson) : undefined;

  // Slowest sources first (last run's timings), so the run ends when the slowest one does, not after it.
  const TIMINGS = path.resolve("data/raw/source-timings.json");
  let lastTimings: Record<string, number> = {};
  try {
    lastTimings = JSON.parse(await readFile(TIMINGS, "utf8"));
  } catch {
    /* first run */
  }
  const queue = [...sources].sort((a, b) => (lastTimings[b.id] ?? 0) - (lastTimings[a.id] ?? 0));
  // Many sources at once, but publisher traffic stays bounded where several sources share one host (VALS: 3 at a time).
  const laneOf = (src: { id: string }) => (src.id.startsWith("vals") || src.id === "programbench" ? "vals" : src.id);
  const LANE_LIMIT: Record<string, number> = { vals: 3 };
  const active = new Map<string, number>();
  const take = () => {
    const i = queue.findIndex((x) => (active.get(laneOf(x)) ?? 0) < (LANE_LIMIT[laneOf(x)] ?? Infinity));
    return i < 0 ? undefined : queue.splice(i, 1)[0];
  };
  await Promise.all(
    Array.from({ length: Math.min(16, sources.length) }, async () => {
      while (queue.length) {
        const src = take();
        if (!src) {
          await sleep(25);
          continue;
        }
        const lane = laneOf(src);
        active.set(lane, (active.get(lane) ?? 0) + 1);
        try {
          await runSource(src);
        } finally {
          active.set(lane, (active.get(lane) ?? 1) - 1);
        }
      }
    }),
  );
  await closeBrowser();
  if (timings.size) {
    await mkdir(path.dirname(TIMINGS), { recursive: true });
    await writeFile(TIMINGS, JSON.stringify({ ...lastTimings, ...Object.fromEntries(timings) })).catch(() => {});
  }

  async function runSource(src: { id: string }) {
    const cached = cache.sources[src.id];
    const fromCache = useCache && cached && !wanted(src.id);
    let r: ScrapeResult | undefined,
      error: string | undefined,
      rawPath = "",
      started: string,
      ms = 0;
    const log = makeContext(src.id).log;
    if (fromCache) {
      started = new Date(cached.at).toISOString();
      if (cached.ok) {
        r = loadResult(src.id);
        if (!r) error = "cached result missing";
      } else error = cached.error ?? "failed";
      if (r || cached.ok === false) cachedCount++;
    }
    if (!fromCache || (cached.ok && !r)) {
      const real = srcOf.get(src.id);
      if (!real) {
        runs.push({
          sourceId: src.id,
          status: "failed",
          fetchedAt: new Date().toISOString(),
          rowCount: 0,
          unknownLabels: [],
          rawPath: "",
          error: "its source file is gone",
        });
        return;
      }
      const out = await scrapeOne(real, fileOf.get(src.id)!, date, cache, log);
      ({ result: r, error, rawPath, started, ms } = out);
      timings.set(src.id, ms);
    }
    if (r && !error) {
      try {
        const split = applyVersionSplits(src.id, r, frozenVersions, lastSnap, date);
        for (const f of split.created) {
          await saveFrozen(f);
          console.log(
            `NEW_BENCHMARK ${src.id}: new version of ${f.benchmark.name}, v${f.version} -> v${r.benchmarks.find((b) => b.versionPolicy?.kind === "fresh" && b.versionPolicy.supersedes === f.id)?.version ?? "?"}; old scores frozen in data/frozen-versions/${f.id}.json (commit it to scripts/scrape/sources/frozen/versions)`,
          );
        }
        for (const m of split.moved) log(`VERSION ${m}`);
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
      }
    }
    if (r && !error) {
      const res = r;
      collected.set(src.id, res);
      runs.push({
        sourceId: src.id,
        status: "ok",
        fetchedAt: started!,
        rowCount: res.rows.length,
        unknownLabels: [],
        rawPath,
      });
      if (!fromCache)
        log(
          `${res.rows.length} rows, ${res.benchmarks.length} benchmarks in ${(ms / 1000).toFixed(1)}s${res.notes?.length ? " — " + res.notes.join("; ") : ""}`,
        );
      // One line per item; scripts/ops/daily-scrape.sh notifies once for each it has not announced before.
      for (const d of res.discoveries ?? []) console.log(`NEW_BENCHMARK ${src.id}: ${d}`);
    } else {
      runs.push({
        sourceId: src.id,
        status: "failed",
        fetchedAt: started!,
        rowCount: 0,
        unknownLabels: [],
        rawPath,
        error,
      });
      if (!fromCache) log(`FAILED after ${(ms / 1000).toFixed(1)}s: ${error}`);
    }
  }

  // Merged in a fixed order, not in the order sources finished: which row comes first decides release dates, aliases and
  // metadata, so finishing order made two runs on the same data disagree.
  runs.sort((a, b) => a.sourceId.localeCompare(b.sourceId));
  for (const [id, res] of [...collected].sort(([a], [b]) => a.localeCompare(b))) {
    res.benchmarks.forEach((b) => benchmarks.set(b.id, { ...b, sourceId: id }));
    res.rows.forEach((row) => rows.push({ ...row, sourceId: id }));
    res.series?.forEach((x) => rawSeries.push({ ...x, sourceId: id }));
    res.modelMeta?.forEach((m) => meta.set(m.modelLabel.toLowerCase(), m));
    res.modelFlags?.forEach((f) => weightFlags.push(f));
    if (id === SI_ID) siCurves = res.scoreCurves;
  }
  if (useCache)
    console.log(
      `CACHE ${cachedCount} of ${sources.length} sources from the cache, ${sources.length - cachedCount} scraped now`,
    );
  if (timings.size)
    console.log(
      `TIMING sources ${((Date.now() - scrapeStart) / 1000).toFixed(0)}s wall: ${[...timings]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([id, ms]) => `${id} ${(ms / 1000).toFixed(0)}s`)
        .join(", ")}`,
    );
  // ---- normalize
  // The same label is scored on dozens of benchmarks: each (label, effort) pair is worked out once.
  const memo = new Map<string, ReturnType<typeof normalizeLabel>>();
  const normalize = (label: string, effort?: string) => {
    const k = `${label}\u0000${effort ?? ""}`;
    let n = memo.get(k);
    if (!n) memo.set(k, (n = normalizeLabel(label, effort)));
    return n;
  };
  const models = new Map<string, Model>();
  const pending: { row: RawRow & { sourceId: string }; modelId: string; effort?: Effort }[] = [];
  const unknownBySource = new Map<string, Set<string>>();
  // Models whose date came from a source's own record for them (see applyDateHint).
  const recordDated = new Set<string>();
  const touch = (
    n: ReturnType<typeof normalizeLabel>,
    label: string,
    hint?: { labHint?: string; releaseDateHint?: string; kind?: Model["kind"] },
    fromRecord = false,
  ) => {
    if (!n.ok) return;
    const m = models.get(n.modelId) ?? {
      id: n.modelId,
      name: n.modelName,
      labId: n.labId,
      kind: "llm",
      reasoning: n.reasoningFamily,
      aliases: [],
    };
    if (m.labId === "other" && n.labId !== "other") m.labId = n.labId;
    if (!m.aliases.includes(label.toLowerCase())) m.aliases.push(label.toLowerCase());
    applyDateHint(m, hint?.releaseDateHint, fromRecord, recordDated);
    if (!m.releaseDate && n.releaseDate) m.releaseDate = n.releaseDate;
    if (hint?.kind && hint.kind !== "llm") m.kind = hint.kind;
    if (n.effort) m.reasoning = true;
    models.set(m.id, m);
  };
  // SI reuses Priors model ids, including aliases that a name alone cannot distinguish.
  // Join to a known model but leave effort resolution to the same pass as other best-measured boards.
  const previousModels = new Map(lastSnap?.models.map((m) => [m.id, m]));
  for (const row of rows) {
    if (row.sourceId === SI_ID && row.sourceModelId) {
      const m = singularityMatch(row.sourceModelId, row.modelLabel, row.labHint, models, previousModels);
      if (m) {
        if (!models.has(m.id)) models.set(m.id, { ...m, aliases: [...m.aliases] });
        pending.push({ row, modelId: m.id });
        continue;
      }
    }
    let n = row.identity
      ? { ok: true as const, ...row.identity, reasoningFamily: row.identity.effort !== "none", cleaned: row.modelLabel }
      : normalize(row.modelLabel, row.effort);
    if (!n.ok) {
      (unknownBySource.get(row.sourceId) ?? unknownBySource.set(row.sourceId, new Set()).get(row.sourceId)!).add(
        row.modelLabel,
      );
      // VALS publishes stable model keys. Keep unmatched scores under source-qualified
      // identities so a new name cannot silently delete a score or merge with a different model.
      if ((row.sourceId.startsWith("vals") || row.sourceId === "programbench") && row.sourceModelId) {
        const suffix = createHash("sha256").update(row.sourceModelId).digest("hex").slice(0, 12);
        const labId =
          row.labHint
            ?.toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "") || "other";
        n = {
          ok: true,
          modelId: `vals-model-${suffix}`,
          modelName: row.modelLabel,
          labId,
          effort: row.effort ? EFFORT_WORDS[row.effort.toLowerCase().trim()] : undefined,
          reasoningFamily: false,
          cleaned: row.modelLabel,
        };
      } else continue;
    }
    const record = meta.get(row.modelLabel.toLowerCase());
    touch(
      n,
      row.modelLabel,
      record ?? {
        releaseDateHint: row.releaseDateHint,
        ...(row.sourceId === "vals-voice-code-bench" ? { kind: "audio" as const } : {}),
      },
      !!record && !record.identity?.configuration,
    );
    pending.push({ row, modelId: n.modelId, effort: n.effort ?? (row.effortUnstated ? "default" : undefined) });
  }
  for (const [label, hint] of meta) {
    const n = hint.identity
      ? { ok: true as const, ...hint.identity, reasoningFamily: hint.identity.effort !== "none", cleaned: label }
      : normalize(label);
    touch(n, label, hint, !!hint.identity && !hint.identity.configuration);
  }
  runs.forEach((r) => (r.unknownLabels = [...(unknownBySource.get(r.sourceId) ?? [])]));

  // ---- resolve variants. Unspecified effort -> highest supported effort seen for that model, else "default".
  const effortsSeen = new Map<string, Set<Effort>>();
  pending.forEach((p) => {
    if (p.effort && !p.row.estimated)
      (effortsSeen.get(p.modelId) ?? effortsSeen.set(p.modelId, new Set()).get(p.modelId)!).add(p.effort);
  });
  // Partial (--only) runs never see the skipped sources' rows, so seed effort
  // knowledge from the previous snapshot's variants before resolving.
  if (only) {
    try {
      const prev = lastSnap!;
      for (const v of prev.variants)
        if (v.effort !== "default")
          (effortsSeen.get(v.modelId) ?? effortsSeen.set(v.modelId, new Set()).get(v.modelId)!).add(v.effort);
    } catch {
      /* no previous snapshot */
    }
  }
  const rowKey = (row: Pick<RawRow, "benchmarkId" | "harness">, id: string) =>
    `${row.benchmarkId}|${id}|${row.harness ?? ""}`;
  const explicit = new Set<string>();
  for (const { row, modelId, effort } of pending) {
    if (effort && modelId.startsWith("gemini-4"))
      explicit.add(rowKey(row, row.identity?.variantId ?? variantId(modelId, effort)));
  }
  const variants = new Map<string, Variant>();
  const observations: Observation[] = [];
  const labeled: Parameters<typeof labelCollisions>[0] = [];
  /** What a benchmark's author estimated rather than ran. */
  const authored: NonNullable<Snapshot["estimates"]> = [];
  for (const p of pending) {
    const effort =
      p.effort ?? inferredEffort(p.modelId, effortsSeen.get(p.modelId), (id) => explicit.has(rowKey(p.row, id)));
    // Retain VALS keys until the final canonicalization pass can check all records
    // for conflicts. Ordinary aliases merge; explicit configurations remain scoped.
    const valsConfig =
      (p.row.sourceId.startsWith("vals") || p.row.sourceId === "programbench") && p.row.sourceModelId
        ? `vals-${createHash("sha256").update(p.row.sourceModelId).digest("hex").slice(0, 12)}`
        : undefined;
    const vid = p.row.identity?.variantId ?? `${variantId(p.modelId, effort)}${valsConfig ? `~${valsConfig}` : ""}`;
    const identity = p.row.identity;
    variants.set(vid, {
      ...variants.get(vid),
      id: vid,
      modelId: p.modelId,
      effort,
      ...(p.row.modelMetadata?.apiDefaultEffort === true ? { apiDefaultEffort: true } : {}),
      ...(identity
        ? {
            configuration: identity.configuration,
            sourceModel: {
              id: identity.sourceModelId,
              slug: identity.sourceSlug,
              name: p.row.modelLabel,
              url:
                typeof p.row.modelMetadata?.sourceModelUrl === "string"
                  ? p.row.modelMetadata.sourceModelUrl
                  : `https://artificialanalysis.ai/models/${identity.sourceSlug}`,
              metadata: p.row.modelMetadata,
            },
          }
        : valsConfig
          ? {
              configuration: `VALS model key: ${p.row.sourceModelId}`,
              sourceModel: {
                id: p.row.sourceModelId!,
                slug: p.row.sourceModelId!,
                name: p.row.modelLabel,
                url: p.row.sourceUrl,
                metadata: p.row.modelMetadata,
              },
            }
          : {}),
    });
    if (p.row.estimated) {
      const { benchmarkId, value, costUsd, durationSec, sourceUrl, note } = p.row;
      authored.push({
        benchmarkId,
        variantId: vid,
        value,
        estimateKind: "author",
        ...(costUsd != null ? { costUsd } : {}),
        ...(durationSec != null ? { durationSec } : {}),
        sourceUrl,
        evidence: note ? [note] : [],
      });
      continue;
    }
    const {
      modelLabel,
      identity: _identity,
      modelMetadata: _metadata,
      effort: _e,
      labHint: _l,
      releaseDateHint: _r,
      sourceId: _s,
      ...rest
    } = p.row;
    void _identity;
    void _metadata;
    void modelLabel;
    void _e;
    void _l;
    void _r;
    void _s;
    labeled.push({
      benchmarkId: p.row.benchmarkId,
      variantId: vid,
      harness: rest.harness,
      label: p.row.modelLabel,
      value: p.row.value,
    });
    observations.push({
      ...rest,
      variantId: vid,
      observedAt: date,
      note:
        rest.note ??
        (p.effort ? undefined : effort !== "default" ? `effort unspecified; attributed to ${effort}` : undefined),
    });
  }
  // Keep authoritative AA catalog entries even when no evaluation is measured yet.
  // computeIndex still requires an observed selected benchmark, so they cannot rank.
  const catalogModelIds = new Set<string>();
  for (const hint of meta.values()) {
    const i = hint.identity;
    if (!i) continue;
    catalogModelIds.add(i.modelId);
    if (!variants.has(i.variantId))
      variants.set(i.variantId, {
        id: i.variantId,
        modelId: i.modelId,
        effort: i.effort,
        ...(hint.modelMetadata?.apiDefaultEffort === true ? { apiDefaultEffort: true } : {}),
        configuration: i.configuration,
        sourceModel: {
          id: i.sourceModelId,
          slug: i.sourceSlug,
          name: hint.modelLabel,
          url:
            typeof hint.modelMetadata?.sourceModelUrl === "string"
              ? hint.modelMetadata.sourceModelUrl
              : `https://artificialanalysis.ai/models/${i.sourceSlug}`,
          metadata: hint.modelMetadata,
        },
      });
  }
  const series: Series[] = [];
  for (const s of rawSeries) {
    const n = normalize(s.modelLabel, s.effort);
    if (!n.ok) continue;
    const effort = n.effort ?? inferredEffort(n.modelId, effortsSeen.get(n.modelId));
    const vid = variantId(n.modelId, effort);
    variants.set(vid, { id: vid, modelId: n.modelId, effort });
    series.push({
      benchmarkId: s.benchmarkId,
      variantId: vid,
      x: s.x,
      y: s.y,
      xLabel: s.xLabel,
      yLabel: s.yLabel,
      sourceUrl: s.sourceUrl,
    });
  }

  // A new model filed under an old one. The job notifies once per new line, so a line carries no values that change between runs.
  for (const c of labelCollisions(labeled))
    console.log(`MERGED_LABELS ${c.benchmarkId} ${c.variantId}: "${c.dropped}" lost its row to "${c.kept}"`);
  for (const s of swallowedTiers([...models.values()]))
    console.log(`MERGED_LABELS ${s.modelId}: "${s.label}" says ${s.word}, its model does not`);
  // dedupe observations: same benchmark+variant(+harness) -> keep first
  const seen = new Set<string>();
  const deduped = observations.filter((o) => {
    const k = rowKey(o, o.variantId);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  // Which models have a score or a series: every variant id starts with its model's id and an "@". Looked up, not searched per model.
  const prefixes = new Set<string>();
  for (const id of [...deduped.map((x) => x.variantId), ...series.map((x) => x.variantId)])
    for (let at = id.indexOf("@"); at >= 0; at = id.indexOf("@", at + 1)) prefixes.add(id.slice(0, at));
  const scored = (modelId: string) => prefixes.has(modelId);
  let snap: Snapshot = {
    version: 1,
    date,
    generatedAt: new Date().toISOString(),
    labs: [
      ...LABS,
      ...[...models.values()]
        .filter((m) => !LABS.some((l) => l.id === m.labId))
        .filter((m, i, a) => a.findIndex((x) => x.labId === m.labId) === i)
        .map((m) => ({ id: m.labId, name: m.labId, color: "#A3A39B" })),
    ],
    models: [...models.values()]
      .filter((m) => catalogModelIds.has(m.id) || scored(m.id))
      .sort((a, b) => a.id.localeCompare(b.id)),
    variants: [...variants.values()].sort((a, b) => a.id.localeCompare(b.id)),
    benchmarks: [...benchmarks.values()].sort((a, b) => a.id.localeCompare(b.id)),
    observations: deduped,
    ...(authored.length ? { estimates: authored } : {}),
    series,
    sources: runs,
  };

  // merge with previous snapshot for failed sources so one outage doesn't blank a benchmark
  try {
    if (!prevJson) throw new Error("first run");
    const prev: Snapshot = nameHy41Flash(splitHy4Preview(JSON.parse(prevJson)));
    const unselected = prev.sources.filter((r) => !runs.some((run) => run.sourceId === r.sourceId));
    const retained = [...runs.filter((r) => r.status === "failed"), ...(only ? unselected : [])];
    if (only) snap.sources.push(...unselected);
    for (const r of retained) {
      const prevRun = prev.sources.find((p) => p.sourceId === r.sourceId);
      if (r.status === "failed" && runs.includes(r)) r.failingSince = failingSince(r, prevRun, prev);
      if (!prevRun) continue;
      const prevBench = prev.benchmarks.filter((b) => b.sourceId === r.sourceId);
      prevBench.forEach((b) => snap.benchmarks.push(b));
      const ids = new Set(prevBench.map((b) => b.id));
      // The first carry date stays: appending one per run grew a note to 60 repeats and hid when the scores were last fresh.
      prev.observations
        .filter((o) => ids.has(o.benchmarkId))
        .forEach((o) =>
          snap.observations.push({
            ...o,
            note:
              (only && unselected.includes(r)) || o.note?.includes("carried from")
                ? firstCarry(o.note)
                : [o.note, `carried from ${prev.date}`].filter(Boolean).join("; "),
          }),
        );
      prev.series.filter((s) => ids.has(s.benchmarkId)).forEach((s) => snap.series.push(s));
      const guesses = (prev.estimates ?? []).filter((e) => e.estimateKind === "author" && ids.has(e.benchmarkId));
      if (guesses.length) snap.estimates = [...(snap.estimates ?? []), ...guesses];
      r.note = `carried forward from ${prev.date}`;
    }
    // A source that succeeded but stopped returning a benchmark it returned before (a board blocked or
    // renamed upstream, a dataset that fell below its minimum) keeps its last scores for 21 days, marked as carried.
    const have = new Set(snap.benchmarks.map((x) => x.id));
    const okSources = new Set(runs.filter((r) => r.status === "ok").map((r) => r.sourceId));
    let dropped = 0;
    for (const bm of prev.benchmarks) {
      if (!okSources.has(bm.sourceId) || have.has(bm.id)) continue;
      // A Boggs dashboard copy dropped on purpose (boggs.COVERED: Priors now reads the publisher) goes at once, not after 21 days.
      if (bm.sourceId === "boggs" && BOGGS_COVERED.has(bm.id.replace(/^bg-/, ""))) {
        console.log(`RETIRED ${bm.id}: boggs.COVERED, read from the publisher instead`);
        continue;
      }
      const obs = prev.observations.filter((o) => o.benchmarkId === bm.id);
      const since = obs.map((o) => o.note?.match(/carried from (\d{4}-\d{2}-\d{2})/)?.[1]).find(Boolean) ?? prev.date;
      if ((Date.parse(date) - Date.parse(since)) / 86_400_000 > 21) {
        console.log(`DROPPED ${bm.id}: not returned by ${bm.sourceId} for over 21 days`);
        continue;
      }
      snap.benchmarks.push(bm);
      obs.forEach((o) =>
        snap.observations.push({
          ...o,
          note: o.note?.includes("carried from")
            ? firstCarry(o.note)
            : [o.note, `carried from ${prev.date}`].filter(Boolean).join("; "),
        }),
      );
      prev.series.filter((s) => s.benchmarkId === bm.id).forEach((s) => snap.series.push(s));
      console.log(`CARRIED ${bm.id}: no longer returned by ${bm.sourceId}; keeping the scores from ${since}`);
      dropped++;
    }
    // A board still read, whose curves went missing: the page changed its format (Vending-Bench 2 lost its balances unnoticed on 2026-11-02).
    const curved = new Set(snap.series.map((s) => s.benchmarkId)),
      fresh = new Set(snap.benchmarks.map((x) => x.id));
    for (const id of new Set(prev.series.map((s) => s.benchmarkId)))
      if (have.has(id) && fresh.has(id) && !curved.has(id)) {
        snap.series.push(...prev.series.filter((s) => s.benchmarkId === id));
        console.log(
          `LOST_SERIES ${id}: its source returned scores but no curves; keeping the curves from ${prev.date}`,
        );
        dropped++;
      }
    if (retained.length || dropped) {
      snap = retainCarried(prev, snap);
    }
  } catch {
    /* first run */
  }

  // Launch-day scores a lab published, for boards that have not listed its new model yet (launch-claims.ts).
  {
    const claims = applyLaunchClaims(snap, date);
    if (claims.added.length) console.log(`LAUNCH_CLAIMS filled ${claims.added.length}: ${claims.added.join(", ")}`);
    if (claims.replaced.length)
      console.log(`LAUNCH_CLAIMS superseded by the boards (delete them): ${claims.replaced.join(", ")}`);
    if (claims.untracked.length)
      console.log(`LAUNCH_CLAIMS skipped, benchmark not in this snapshot: ${claims.untracked.join(", ")}`);
  }

  // Models no source dates: lab overrides, then the OpenRouter listing date, then Mistral's YYMM id suffix.
  {
    const dateCtx = makeContext("release-dates");
    let orDates = new Map<string, string>();
    const listing = await orListing;
    if ("value" in listing) orDates = openRouterDates(listing.value.data ?? []);
    else
      dateCtx.log(
        `OpenRouter listing failed, skipping that fallback: ${listing.error instanceof Error ? listing.error.message : String(listing.error)}`,
      );
    const { filled, stillMissing } = fillReleaseDates(snap.models, orDates);
    dateCtx.log(
      `release dates filled: ${filled.override.length} override, ${filled.openrouter.length} OpenRouter, ${filled.suffix.length} id suffix; ${stillMissing.length} still undated`,
    );
  }

  // Models free today on OpenCode Zen or OpenRouter are priced at 0 in the subscription view.
  if (freeFetch) {
    const freeCtx = makeContext("free-tiers");
    try {
      const got = await freeFetch;
      if ("error" in got) throw got.error;
      const { entries, raw } = got.value;
      await saveRaw("free-tiers", date, raw);
      const made = applyFreeTiers(snap, entries, date);
      freeCtx.log(`${made.length} ranked models are free: ${made.join(", ")}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      freeCtx.log(`FAILED: ${msg}`);
      try {
        if (!prevJson) throw new Error("first run");
        const prev: Snapshot = JSON.parse(prevJson);
        const carried = carriedFreeTiers(prev, snap);
        const freeIds = new Set(carried.map((o) => o.variantId));
        const variantModel = new Map(snap.variants.map((v) => [v.id, v.modelId]));
        const freeModels = new Set(carried.map((o) => variantModel.get(o.variantId)));
        snap.observations = [
          ...snap.observations.filter(
            (o) => o.benchmarkId !== SUBSCRIPTION_BENCHMARK || !freeModels.has(variantModel.get(o.variantId)),
          ),
          ...carried,
        ];
        freeCtx.log(`carried ${freeIds.size} free models from ${prev.date}`);
      } catch {
        /* first run */
      }
    }
  }

  // Limit resets (OpenAI's Codex, Anthropic's Claude): not a benchmark but a rate the plan prices read (src/data/plan-resets.ts).
  // Always carried from the last snapshot, replaced by whatever lab's history was read fresh.
  {
    const prevResets: PlanResets[] = lastSnap?.planResets ?? [];
    snap.planResets = prevResets;
    if (resetFetch) {
      const resetCtx = makeContext("plan-resets");
      try {
        const got = await resetFetch;
        if ("error" in got) throw got.error;
        const { resets, failed, raw } = got.value;
        await saveRaw("plan-resets", date, raw);
        snap.planResets = [
          ...resets,
          ...prevResets.filter((p) => failed.includes(p.labId) || !resets.some((r) => r.labId === p.labId)),
        ];
        if (failed.length) resetCtx.log(`carried ${failed.join(", ")} from the last snapshot`);
      } catch (e) {
        resetCtx.log(`FAILED: ${e instanceof Error ? e.message : String(e)}; carried the last reset history`);
      }
    }
  }

  // Speed tiers (Fast, Ultrafast, Flex): not a benchmark but what a tier costs and how fast it runs (src/data/speed-tiers.ts). Carried from the last snapshot when no source can be read.
  {
    const previous: Snapshot["speedTiers"] = lastSnap?.speedTiers;
    if (previous) snap.speedTiers = previous;
    if (!only || only.includes("speed-tiers")) {
      const tierCtx = makeContext("speed-tiers");
      const bySlug = new Map(
        snap.variants.flatMap((v) =>
          [v.sourceModel, ...(v.sourceModels ?? [])].flatMap((s) => (s?.slug ? [[s.slug, v.modelId] as const] : [])),
        ),
      );
      const modelIds = new Set(snap.models.map((m) => m.id));
      try {
        const { data, raw } = await inSide("speed-tiers", sides, () =>
          fetchSpeedTiers(
            tierCtx,
            (slug) => bySlug.get(slug),
            (id) => modelIds.has(id),
            previous,
          ),
        );
        await saveRaw("speed-tiers", date, raw);
        snap.speedTiers = data;
      } catch (e) {
        tierCtx.log(`FAILED: ${e instanceof Error ? e.message : String(e)}; carried the last speed tiers`);
      }
    }
  }

  // A benchmark whose every model is unknown to Priors has nothing to show.
  const observed = new Set(snap.observations.map((o) => o.benchmarkId));
  snap.benchmarks = snap.benchmarks.filter(
    (x) => observed.has(x.id) || snap.series.some((s) => s.benchmarkId === x.id),
  );

  snap = canonicalizeSnapshot(snap);
  // Singularity Index publishes one score per model: each reasoning effort is fitted on SI's own curves from the results above.
  {
    const si = applySIEfforts(snap, siCurves, lastSnap);
    console.log(
      `SI_EFFORTS ${si.estimates} estimates on ${si.models} models${siCurves ? "" : " (carried)"}${si.moved.length ? `; published score moved: ${si.moved.join(", ")}` : ""}`,
    );
  }
  // T3 Code turns priced at today's list prices: T3's ClickHouse rows per effort where they carry tokens, else Slopalytics' model-level rows.
  {
    const t3 = applyT3Costs(snap);
    if (t3.priced.length)
      console.log(
        `T3_COSTS priced ${t3.priced.length} models at list price${t3.perEffort ? ` (${t3.perEffort} model-efforts from T3's ClickHouse)` : " (Slopalytics, model-level)"}`,
      );
    if (t3.held.length)
      console.log(`T3_COSTS held ${t3.held.join(", ")}: new, and cost per turn does not yet rise with effort`);
  }
  // A model its plan's maker no longer lists loses that plan's price.
  {
    const l = withListedPlans(snap);
    snap = l.snapshot;
    if (l.dropped.length)
      console.log(`PLAN_LISTED removed plan prices for models no longer on them: ${l.dropped.join(", ")}`);
  }
  // Each model's default subscription plan: the best simple, common one (src/data/plan-defaults.ts), not the single biggest subsidy.
  const published = new Set(
    PLAN_MEASUREMENTS.flatMap((m) => {
      const n = normalizeLabel(m.display);
      return n.ok ? [`${n.modelId}::${m.plan}`] : [];
    }),
  );
  {
    const d = withCommonDefaults(snap, (modelId, plan) => published.has(`${modelId}::${plan}`));
    snap = d.snapshot;
    console.log(
      `PLAN_DEFAULTS moved ${d.moved} models to their best common plan${d.dropped.length ? `; ${d.dropped.length} sold only on Command Code priced at the API (${d.dropped.join(", ")})` : ""}`,
    );
  }
  // Plain-language descriptions and categories, over whatever each source said.
  const catalogued = applyCatalog(snap.benchmarks);
  snap.benchmarks = catalogued.benchmarks;
  if (catalogued.missing.length)
    console.log(`catalog: no entry for ${catalogued.missing.join(", ")} (source description kept)`);
  // Open-weights flags: AA's per-model metadata, then other sources' flags (Epoch ECI, Benchmark Heaven), then family rules.
  const signals = new Map<string, boolean>();
  for (const f of weightFlags) {
    const n = normalizeLabel(f.modelLabel);
    if (n.ok && !signals.has(n.modelId)) signals.set(n.modelId, f.openWeights);
  }
  const weights = applyOpenWeights(snap, signals);
  snap.models = weights.models;
  console.log(
    `OPEN_WEIGHTS ${weights.models.filter((m) => m.openWeights === true).length} open, ${weights.models.filter((m) => m.openWeights === false).length} closed, ${weights.unknown.length} unknown`,
  );
  await mkdir(SNAP_DIR, { recursive: true });
  // How quickly each benchmark adds new models (src/data/new-models.ts): first-seen dates from the history the last build wrote, plus today's rows.
  // Without that file (a fresh checkout) nothing is measured and the quality score falls back to coverage of today's top models.
  try {
    const archive = decodeHistoryArchive(await readFile(path.join(SNAP_DIR, HISTORY_ARCHIVE)));
    const stats = newModelStats(snap, withToday(archive.firstSeen(), snap, inferredObservation), archive.dates[0]);
    snap.benchmarks = snap.benchmarks.map((b) => {
      const { newModels: _old, ...rest } = b,
        s = stats.get(b.id);
      return s ? { ...rest, newModels: s } : rest;
    });
    console.log(`NEW_MODELS measured on ${stats.size} of ${snap.benchmarks.length} benchmarks`);
  } catch (e) {
    console.log(`NEW_MODELS skipped: ${e instanceof Error ? e.message : String(e)}`);
  }
  const json = JSON.stringify(snap);
  // gz only: ~130 KB/day committed to the repo is the backup and the time-travel archive. Compressed in pieces
  // (chunked-gzip.ts), so a publish uploads the pieces that changed (a few hundred KB) and not the whole 2.3 MB.
  const gz = gzipChunks(json);
  for (const name of [`${date}.json.gz`, "latest.json.gz"]) {
    const temp = path.join(SNAP_DIR, `${name}.${process.pid}.tmp`);
    await writeFile(temp, gz);
    await rename(temp, path.join(SNAP_DIR, name));
  }

  console.log(
    `\nsnapshot ${date}: ${snap.models.length} models, ${snap.variants.length} variants, ${snap.benchmarks.length} benchmarks, ${snap.observations.length} observations, ${(json.length / 1024).toFixed(0)} KB (${(gz.length / 1024).toFixed(0)} KB gz)`,
  );
  for (const r of runs)
    console.log(
      `  ${r.status.padEnd(7)} ${r.sourceId.padEnd(16)} rows=${r.rowCount} unknown=${r.unknownLabels.length}${r.unknownLabels.length ? " [" + r.unknownLabels.slice(0, 6).join(" | ") + (r.unknownLabels.length > 6 ? " …" : "") + "]" : ""}${r.error ? " " + r.error : ""}`,
    );
  // One line per name no rule matched, written where daily-scrape.sh asks, so it can announce new ones: a new model under a new name is
  // dropped until normalize.ts knows it. A file rather than the log, which would gain about 1,500 lines a run.
  const unknown = runs.flatMap((r) =>
    r.unknownLabels.map((l) => `UNKNOWN_LABEL ${r.sourceId} "${l.replace(/"/g, "'")}"`),
  );
  if (process.env.PRIORS_UNKNOWN_FILE)
    await writeFile(process.env.PRIORS_UNKNOWN_FILE, unknown.map((l) => l + "\n").join(""));

  // What /api/history reads. It only saves time: a failure here leaves the site reading the dated snapshots. The site takes
  // today from the live snapshot, never from this file, so it is written again only when a finished day was added or changed.
  try {
    await writeHistoryArchive({ today: date, always: o.history === "always" });
  } catch (e) {
    console.log(`HISTORY_ARCHIVE failed: ${e instanceof Error ? e.message : String(e)}`);
  }

  cache.lastBuildAt = Date.now();
  cache.lastBuildDate = date;
  return {
    snapshot: snap,
    previous: lastSnap,
    runs,
    unknown,
    cached: cachedCount,
    scraped: sources.length - cachedCount,
  };
}

declare module "../../src/data/types" {
  interface SourceRun {
    note?: string;
  }
}

/** `npm run scrape`: every source scraped (or, with --cache, read from the source cache except those named), then the snapshot and the library. */
async function main() {
  const args = process.argv.slice(2);
  const opt = (k: string) => {
    const i = args.indexOf(`--${k}`);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const list = (k: string) =>
    opt(k)
      ?.split(",")
      .map((x) => x.trim())
      .filter(Boolean);
  const cache = args.includes("--cache"),
    refreshArg = opt("refresh");
  const refresh =
    refreshArg === "all"
      ? ("all" as const)
      : new Set([...(list("refresh") ?? []), ...(cache ? (list("only") ?? []) : [])]);
  const date = opt("date") ?? new Date().toISOString().slice(0, 10);
  const state = loadState();
  await buildSnapshot({ date, state, cache, refresh, only: list("only"), history: "always" });
  saveState(state);
  // The scheduled job builds the library once, after it knows the data changed (--no-library here).
  if (!args.includes("--no-library")) await buildLibrary(date);
}
if (process.argv[1]?.endsWith("build.ts"))
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
