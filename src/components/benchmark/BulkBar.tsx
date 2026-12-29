"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { IconCheck, IconLink, IconPlus, IconStar, IconX } from "@tabler/icons-react";
import { stashReturn } from "@/lib/share";
import { benchmarkPath } from "@/lib/benchmark-slug";
import { runCommand } from "@/components/SiteSearch";
import { addBenchmarks } from "@/lib/ask-commands";
import { track } from "@/lib/analytics";
import { useStarMany } from "./BenchmarkStar";
import type { DirectoryItem } from "./BenchmarkDirectory";

/** Speed and cost are not scores, so they have no weight in a mix. */
export const weighable = (x: Pick<DirectoryItem, "category">) => x.category !== "speed" && x.category !== "cost";
const some = (n: number) => `${n} benchmark${n === 1 ? "" : "s"}`;

/** Opens the data page ranked by these alone (`fresh`), or with these beside what the visitor's mix already has. The notice there has Undo. */
export function mixWith(items: DirectoryItem[], fresh: boolean) {
  const ids = items.filter(weighable).map((x) => x.id),
    one = items.length === 1 ? items[0].name : some(ids.length);
  track("benchmarks_to_mix", { count: ids.length, fresh });
  runCommand({
    key: "bulk",
    verb: fresh ? "rank" : "add",
    label: "",
    done: fresh ? `Ranking by ${one}` : `Added ${one}`,
    change: addBenchmarks(ids, fresh),
  });
}

/** What can be done with the benchmarks that are ticked. It stays through a search or a change of category, so a selection can be gathered from several. */
export function BulkBar({
  picked,
  found,
  onAll,
  onClose,
}: {
  picked: DirectoryItem[];
  /** How many the list shows now, and how many of those are not ticked. */ found: { total: number; left: number };
  onAll: (on: boolean) => void;
  onClose: () => void;
}) {
  const router = useRouter(),
    stars = useStarMany(),
    [copied, setCopied] = useState("");
  const n = picked.length,
    able = picked.some(weighable),
    ids = picked.map((x) => x.id),
    key = ids.join(),
    starred = n > 0 && !!stars && ids.every((id) => stars.mine.has(id));
  const star = () => {
    if (!stars) {
      stashReturn();
      router.push("/sign-in");
    } else void stars.set(ids, !starred);
  };
  const copy = () =>
    void navigator.clipboard
      .writeText(picked.map((x) => `${x.name} ${location.origin}${benchmarkPath(x.id)}`).join("\n"))
      .then(
        () => setCopied(key),
        () => {},
      );
  return (
    <div className="bench-bulk" role="toolbar" aria-label="Selected benchmarks">
      <button
        type="button"
        className="bench-bulk-x"
        onClick={onClose}
        aria-label="Stop selecting"
        title="Stop selecting (Esc)"
      >
        <IconX size={17} stroke={1.8} aria-hidden="true" />
      </button>
      <b role="status">
        <span className="num">{n}</span> selected
      </b>
      <button type="button" className="text-control" onClick={() => onAll(found.left > 0)}>
        {found.left > 0 ? `Select all ${found.total}` : "Clear"}
      </button>
      <span className="bench-bulk-acts">
        <button
          type="button"
          className="btn-quiet"
          disabled={!n || stars?.ready === false}
          aria-pressed={starred}
          onClick={star}
        >
          <IconStar size={15} stroke={1.6} aria-hidden="true" />
          <span>{starred ? "Unstar" : "Star"}</span>
        </button>
        <button type="button" className="btn-quiet" disabled={!n} onClick={copy}>
          {copied === key && n ? (
            <IconCheck size={15} stroke={1.8} aria-hidden="true" />
          ) : (
            <IconLink size={15} stroke={1.6} aria-hidden="true" />
          )}
          <span>{copied === key && n ? "Copied" : "Copy links"}</span>
        </button>
        <button type="button" className="btn-quiet" disabled={!able} onClick={() => mixWith(picked, false)}>
          <IconPlus size={15} stroke={1.8} aria-hidden="true" />
          <span>Add to mix</span>
        </button>
        <button type="button" className="rank-btn" disabled={!able} onClick={() => mixWith(picked, true)}>
          Rank models by {n === 1 ? "it" : "these"}
        </button>
      </span>
    </div>
  );
}
