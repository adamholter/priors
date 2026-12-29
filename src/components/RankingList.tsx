"use client";
import { WarmLink } from "@/components/WarmLink";
import { useRankingSpotlight } from "./chart/ranking-spotlight";
import { memo, useCallback, useEffect, useMemo, useRef, type CSSProperties, type RefObject } from "react";
import type { Lab } from "@/data/types";
import { barShare, scoringNote, type RankedVariant } from "@/engine";
import { variantLabel } from "./chart/ParetoChart";
import { markColor, markFillCss, useChartPalette } from "./chart/echarts";
import { LabLogo } from "./LabLogo";
import { useLogoWarmup } from "./use-logo-warmup";
import { labTitle, shownScore, tieLabel, tiesOf, type Tie } from "@/lib/ranking-rows";
import type { TaskColumns } from "@/lib/ranking-task";
import "./ranking-list.css";

type RowProps = {
  r: RankedVariant;
  index: number;
  showEffort: boolean;
  tie?: Tie;
  labName: string;
  labColor?: string;
  fill: string;
  logo: number;
  share: number;
  text: string;
  /** Cost and time per task, when the list shows them. */ cost?: string;
  time?: string;
  fresh: boolean;
  selected: boolean;
  onPick?: (r: RankedVariant) => void;
  href?: string;
};

/** One row: rank (`=2` when tied), the lab's logo, the name, the effort in its own column when efforts show, the bar and the score. Memoized: a list of 65+ rows re-renders only the rows that changed. */
const Row = memo(function Row({
  r,
  index,
  showEffort,
  tie,
  labName,
  labColor,
  fill,
  logo,
  share,
  text,
  cost,
  time,
  fresh,
  selected,
  onPick,
  href,
}: RowProps) {
  const base = r.variant.sourceModel?.name ?? variantLabel(r);
  const note = scoringNote(r);
  const title = `${base} · ${labName}${note ? ` · ${note}` : ""}${tie ? ` · Tied at ${tie.text}` : ""}`;
  const label = `${base}, ${labName}${fresh ? ", new" : ""}, ${text}${cost !== undefined ? `, cost per task ${cost}, time per task ${time}` : ""}${tie ? `, tied for rank ${tie.first}` : ""}`;
  const attrs = {
    className: "rl-row",
    title,
    "aria-label": label,
    "data-k": r.variant.id,
    "data-spotlight-model": r.model.id,
    "data-mixed": r.mixedEfforts || undefined,
    "data-selected": selected || undefined,
    style: { "--i": index } as CSSProperties,
  };
  const body = (
    <>
      <span className="cap rl-rk">{tieLabel(tie, r.rank)}</span>
      <LabLogo lab={r.model.labId} name={labName} color={labColor} size={logo} />
      <span className="rl-name">
        <span className="rl-nm">{r.model.name}</span>
        {fresh && (
          <em className="not-italic cap rl-new" data-new-model>
            New
          </em>
        )}
      </span>
      {showEffort && <span className="cap rl-effcol">{r.variant.effort !== "default" ? r.variant.effort : ""}</span>}
      <span className="rl-track">
        <i className="bar-fill rl-fill" style={{ width: `${(share * 100).toFixed(2)}%`, background: fill }} />
      </span>
      {cost !== undefined && (
        <>
          <span className="num rl-task">{cost}</span>
          <span className="num rl-task">{time}</span>
        </>
      )}
      <span className="num rl-sc">{text}</span>
    </>
  );
  // A row that opens the model is a real link, so a click always lands (and a middle or Cmd click opens a tab); one that selects is a button.
  return href && !onPick ? (
    <WarmLink href={href as "/"} prefetch={false} transitionTypes={["nav-forward"]} {...attrs}>
      {body}
    </WarmLink>
  ) : (
    <button type="button" onClick={() => onPick?.(r)} {...attrs}>
      {body}
    </button>
  );
});

/**
 * The leaderboard's rows and its Show all button. Rows are absolutely placed in a list whose height and pitch come from CSS,
 * so they slide when the order changes and a phone's 40px rows need no JS.
 */
export function RankingList({
  ranked,
  labs,
  rows,
  limit,
  expanded,
  onToggle,
  showEffort,
  format,
  task,
  fresh,
  onSelect,
  selected,
  href,
  listRef,
}: {
  ranked: RankedVariant[];
  labs: Lab[];
  rows: RankedVariant[];
  limit: number;
  expanded: boolean;
  onToggle: () => void;
  showEffort: boolean;
  format?: (r: RankedVariant) => string;
  task?: TaskColumns;
  fresh?: Set<string>;
  onSelect?: (r: RankedVariant | null) => void;
  selected?: string | null;
  href?: (r: RankedVariant) => string;
  listRef: RefObject<HTMLDivElement | null>;
}) {
  useRankingSpotlight(listRef);
  const pal = useChartPalette();
  const logo = Math.round(16 * (pal.size?.row ?? 1));
  const labById = useMemo(() => new Map(labs.map((l) => [l.id, l])), [labs]);
  const fills = useMemo(
    () => new Map(labs.map((l) => [l.id, markFillCss(markColor(l.color, pal, l.id), pal)])),
    [labs, pal],
  );
  const plain = useMemo(() => markFillCss(markColor(undefined, pal), pal), [pal]);
  const text = useCallback((r: RankedVariant) => (format ? format(r) : r.score.toFixed(1)), [format]);
  const ties = useMemo(
    () => tiesOf(ranked.map((r) => ({ id: r.variant.id, rank: r.rank, text: text(r) }))),
    [ranked, text],
  );
  useLogoWarmup(ranked.map((r) => r.model.labId));
  const max = useMemo(() => Math.max(...rows.map((r) => r.score), 1), [rows]);
  // The click handler reads the latest props through a ref, so it stays the same function and memoized rows are not re-rendered by it.
  const latest = useRef({ onSelect, selected });
  useEffect(() => {
    latest.current = { onSelect, selected };
  });
  const pick = useCallback((r: RankedVariant) => {
    const { onSelect: on, selected: sel } = latest.current;
    on?.(sel === r.variant.id ? null : r);
  }, []);
  const formatted = !!format;
  const topShown = shownScore(max, formatted);
  return (
    <>
      {task && (
        <div
          className="cap rl-head"
          aria-hidden="true"
          data-fmt={formatted || undefined}
          data-eff={showEffort || undefined}
        >
          <span />
          <span />
          <span />
          {showEffort && <span />}
          <span className="rl-track-head" />
          <span>{task.heads[0]}</span>
          <span>{task.heads[1]}</span>
          <span>Score</span>
        </div>
      )}
      <div
        ref={listRef}
        className="ranking-list rl-list relative overflow-hidden isolate"
        data-task={task ? true : undefined}
        data-fmt={formatted || undefined}
        data-eff={showEffort || undefined}
        style={{ "--n": rows.length, "--rp": `${Math.round(30 * (pal.size?.row ?? 1))}px` } as CSSProperties}
      >
        {rows.map((r, i) => {
          const lab = labById.get(r.model.labId),
            extra = task?.of(r);
          return (
            <Row
              key={showEffort ? r.variant.id : r.model.id}
              r={r}
              index={i}
              showEffort={showEffort}
              tie={ties.get(r.variant.id)}
              labName={labTitle(lab?.name, r.model.labId)}
              labColor={lab?.color}
              fill={fills.get(r.model.labId) ?? plain}
              logo={logo}
              share={barShare(
                { score: shownScore(r.score, formatted), method: r.method, eciScale: r.eciScale },
                topShown,
              )}
              text={text(r)}
              cost={extra?.[0]}
              time={extra?.[1]}
              fresh={!!fresh?.has(r.model.id)}
              selected={selected === r.variant.id}
              onPick={onSelect ? pick : undefined}
              href={onSelect ? undefined : href?.(r)}
            />
          );
        })}
        {rows[0] && <span className="sr-only">{variantLabel(rows[0])}</span>}
      </div>
      {task && (
        <p className="cap mt-2" data-task-note>
          {task.note}
        </p>
      )}
      {ranked.length > limit && (
        <button className="cap mt-3 hover:text-ink hit" onClick={onToggle}>
          {expanded ? "Show fewer" : `Show all ${ranked.length} ${showEffort ? "variants" : "models"}`}
        </button>
      )}
    </>
  );
}
