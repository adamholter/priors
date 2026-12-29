import { withToday } from "@/data/new-models";
import type { Snapshot } from "@/data/types";
import { inferredObservation } from "@/engine";
import type { HistoryArchive } from "@/lib/history-archive";

export interface ChangeDates {
  benchmarks: Map<string, string>;
  models: Map<string, string>;
  latest?: string;
}
const known = new WeakMap<Snapshot, ChangeDates>();

/**
 * The day each page last gained a result: a benchmark's newest model, a model's newest benchmark. Search engines ignore a sitemap whose
 * dates are all the last scrape, so a page nothing was added to keeps its old date, and one whose date is unknown gets none.
 */
export function changeDates(snapshot: Snapshot, archive: HistoryArchive | null): ChangeDates {
  const cached = known.get(snapshot);
  if (cached) return cached;
  const benchmarks = new Map<string, string>(),
    models = new Map<string, string>(),
    later = (to: Map<string, string>, id: string, day: string) => {
      if (day > (to.get(id) ?? "")) to.set(id, day);
    };
  if (archive)
    for (const [benchmark, seen] of withToday(archive.firstSeen(), snapshot, inferredObservation))
      for (const [model, day] of seen) {
        later(benchmarks, benchmark, day);
        later(models, model, day);
      }
  for (const b of snapshot.benchmarks)
    if (/^\d{4}-\d\d-\d\d$/.test(b.lastUpdated ?? "") && b.lastUpdated! <= snapshot.date)
      later(benchmarks, b.id, b.lastUpdated!);
  const dates = { benchmarks, models, latest: [...benchmarks.values()].sort().at(-1) };
  // Without the archive most dates are missing, so the next request tries again.
  if (archive) known.set(snapshot, dates);
  return dates;
}
