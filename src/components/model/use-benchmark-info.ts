"use client";
import { useEffect, useState } from "react";
import { benchmarkInfo, type BenchmarkInfoData } from "@/lib/benchmark-info";
import { cachedCoreSnapshot } from "../snapshot-cache";

/** The snapshot the server drew the page from. */
export type PageData = { date: string; version: string };

/** Null when there is no such benchmark. Asks a second time after a failure. */
async function read(url: string, wanted: () => boolean): Promise<BenchmarkInfoData | null> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error();
    return await r.json();
  } catch (e) {
    await new Promise((done) => setTimeout(done, 800));
    if (!wanted()) throw e;
    return read(url, () => false);
  }
}

/**
 * One benchmark's popup on a page without the dataset: from the copy this tab already holds when it is the page's day, else from the
 * server. Answers are kept by address, so a late one never shows under another benchmark and a second open is instant.
 */
export function useBenchmarkInfo(id: string | null, { date, version }: PageData) {
  const url = id && `/api/benchmarks/${encodeURIComponent(id)}?${new URLSearchParams({ date, version })}`;
  const [loaded, setLoaded] = useState<Record<string, BenchmarkInfoData | null>>({});
  const [failed, setFailed] = useState(false),
    [attempt, setAttempt] = useState(0);
  const have = !!url && url in loaded;
  useEffect(() => {
    if (!id || !url || have) return;
    let live = true;
    const held = cachedCoreSnapshot();
    (held?.date === date ? Promise.resolve(benchmarkInfo(held, id)) : read(url, () => live)).then(
      (info) => setLoaded((l) => ({ ...l, [url]: info })),
      () => {
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
      setFailed(false);
    };
  }, [id, url, have, date, attempt]);
  return {
    info: url ? loaded[url] : undefined,
    failed,
    retry: () => {
      setFailed(false);
      setAttempt((n) => n + 1);
    },
  };
}
