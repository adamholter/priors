import Link from "next/link";
import { MixTiles, type mixTiles } from "../MixTiles";

/** Bottom padding clears a version notice, so nothing here sits under it. */
export function PageFooter({
  owner,
  indexName,
  mix,
  date,
  sources,
}: {
  owner: boolean;
  indexName?: string;
  mix: ReturnType<typeof mixTiles>;
  date: string;
  sources: string[];
}) {
  return (
    <footer className="border-t hairline pt-8 pb-28 grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="grid gap-1 min-w-0">
          <p className="text-[16px] text-ink">
            {owner ? "Try a different take" : "What would your ranking look like?"}
          </p>
          <p className="text-[13px] text-ink-2 max-w-[56ch]">
            Rank a few models head to head and Priors finds the benchmark mix that agrees with you. About a minute, no
            sign-in.
          </p>
        </div>
        <Link href="/rank" className="btn shrink-0">
          Build your own
        </Link>
      </div>
      {mix.length > 0 && (
        <div className="grid gap-2 min-w-0">
          <p className="cap">
            {indexName ?? "This index"} · {mix.length} benchmark{mix.length === 1 ? "" : "s"}
          </p>
          <MixTiles tiles={mix} />
        </div>
      )}
      <details className="text-[12px] text-grey">
        <summary className="disclosure disclosure-inline hover:text-ink">
          Data as of {date} · {sources.length} sources
        </summary>
        <p className="mt-2 leading-relaxed max-w-[110ch]">{sources.join(" · ")}</p>
      </details>
    </footer>
  );
}
