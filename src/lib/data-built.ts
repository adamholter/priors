import { unstable_cache } from "next/cache";
import { liveCommit } from "@/data/load";

/**
 * How long results that depend on nothing but the data are kept before one server works them out again. The data's commit is in the key, so new data is
 * never late; this only bounds how long a copy made from the previous data (its download failed) can stand.
 */
export const RANKED_SECONDS = 900;

/**
 * A page's data as built from the live snapshot, shared by every server (Vercel's data cache) and kept until new data is published, so a server that
 * has just started reads it instead of loading the snapshot and ranking everything again. Past `seconds` the next request is answered with
 * what is there and a new build follows. Where the live commit is unknown (local runs, tests, Cloudflare) it builds every time. Must be plain JSON.
 */
export async function builtFromData<T>(name: string, build: () => Promise<T>, seconds = 60): Promise<T> {
  const sha = await liveCommit();
  if (!sha) return build();
  return unstable_cache(build, ["data-built", name, sha, process.env.VERCEL_GIT_COMMIT_SHA ?? ""], {
    revalidate: seconds,
  })();
}

/** Equal arrays made one array again, as they were before they were stored: React sends each once, however many cards hold it. */
export function reshare<T extends object>(rows: T[], keys: (keyof T)[]): T[] {
  const seen = new Map<string, unknown>();
  return rows.map((r) => {
    const out = { ...r };
    for (const k of keys) {
      const s = JSON.stringify(r[k]),
        hit = seen.get(s);
      if (hit) out[k] = hit as T[keyof T];
      else seen.set(s, r[k]);
    }
    return out;
  });
}
