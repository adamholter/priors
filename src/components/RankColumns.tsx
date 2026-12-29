"use client";
import Link from "next/link";
import {
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { RankMovement } from "./rank-movement";
import type { ListProps } from "./Rankings";
import { LabLogo } from "./LabLogo";
import { useLogoWarmup } from "./use-logo-warmup";
import { useDrawerBeside } from "./builder-size";
import { markColor, markFillCss, useChartPalette } from "./chart/echarts";

import { useRankingSpotlight } from "./chart/ranking-spotlight";
import { barShare, scoringNote, type RankedVariant } from "@/engine";
import { labTitle, shownScore, tieLabel, tiesOf } from "@/lib/ranking-rows";
import "./rank-columns.css";

/** The smallest a name is drawn, and the step its size is tried in. */
const SMALLEST = 11,
  STEP = 0.5;
/** A name keeps 3px clear on either side of its column, and half a pixel for rounding. */
const PAD = 6.5;
/** The least plot a ranking fitted to the window keeps. */
const LEAST_PLOT = 120;

const wordsOf = (name: string) => name.split(/\s+/).filter(Boolean);
/** Where a word too long for its column may break: after a hyphen or a slash, before an opening bracket. Never inside a syllable. */
const piecesOf = (word: string) =>
  word
    .replace(/([-/])(?=.)/g, "$1\n")
    .replace(/(.)(?=[([])/g, "$1\n")
    .split("\n");

/**
 * Text widths as the list draws them: every word at every size a name may take, read from a hidden line inside the list. Small text is
 * set on whole pixels, so a word at 11px is not its 100px width scaled down, and a canvas knows neither the page's spacing nor a font
 * that has yet to arrive. The widths are read again whenever the line's own sample changes size: a late font, another theme's face.
 */
function useInk(
  texts: string[],
  sizes: number[],
  chart: RefObject<HTMLDivElement | null>,
  setWidth: (w: number) => void,
) {
  const probe = useRef<HTMLSpanElement>(null);
  const [face, setFace] = useState(0),
    [ink, setInk] = useState({ stamp: 0, at: new Map<string, number>() });
  const key = `${face}|${sizes.join()}|${texts.join("\n")}`;
  useLayoutEffect(() => {
    const el = probe.current;
    if (!el) return;
    // Insert every size together so the first width read lays out the whole batch.
    const lines = sizes.map((size) => {
      const line = document.createElement("span");
      line.className = "cl-rule";
      line.style.fontSize = size + "px";
      line.append(
        ...texts.map((text) => {
          const word = document.createElement("span");
          word.textContent = text;
          return word;
        }),
      );
      return line;
    });
    el.after(...lines);
    // Measure the chart and its hidden words in one layout, before removing the probes.
    if (chart.current) setWidth(Math.round(chart.current.getBoundingClientRect().width));
    const at = new Map<string, number>();
    lines.forEach((line, n) =>
      [...line.children].forEach((c, i) => at.set(`${sizes[n]}|${texts[i]}`, c.getBoundingClientRect().width)),
    );
    lines.forEach((line) => line.remove());
    setInk((was) => ({ stamp: was.stamp + 1, at }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key holds the texts and the sizes
  }, [key, chart, setWidth]);
  useEffect(() => {
    const el = probe.current;
    if (!el) return;
    let was = el.getBoundingClientRect().width;
    const again = () => setFace((n) => n + 1);
    const size = new ResizeObserver(() => {
      const now = el.getBoundingClientRect().width;
      if (now !== was) {
        was = now;
        again();
      }
    });
    size.observe(el);
    document.fonts?.addEventListener?.("loadingdone", again);
    return () => {
      size.disconnect();
      document.fonts?.removeEventListener?.("loadingdone", again);
    };
  }, []);
  return { probe, ...ink };
}

/** What the window leaves under the list's top edge with the page at its start: the height a ranking fitted to the window may take. */
function useRoom(list: RefObject<HTMLElement | null>, fitting: boolean) {
  const [room, setRoom] = useState(0);
  // Read after every draw (a title that wraps or a notice above the page moves the list without telling it) and when the window changes.
  useLayoutEffect(() => {
    if (!fitting) return;
    const read = () => {
      const el = list.current,
        now = el ? Math.round(window.innerHeight - el.getBoundingClientRect().top - window.scrollY - 12) : 0;
      setRoom((was) => (el ? now : was));
    };
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  });
  return room;
}

export type ColumnRow = Pick<RankedVariant, "score" | "rank" | "method" | "eciScale" | "mixedEfforts"> & {
  model: Pick<RankedVariant["model"], "id" | "name" | "labId">;
  variant: Pick<RankedVariant["variant"], "id" | "effort" | "sourceModel">;
};
type Columns<R extends ColumnRow> = Omit<ListProps, "rows" | "ranked" | "href" | "task"> & {
  rows: R[];
  ranked: R[];
  href: (row: R) => string;
  task?: { of: (row: R) => [string, string]; note: string };
  initial?: boolean;
};

/** A single baseline at every width. Shrink names before scrolling the track, never split the ranking. */
export function RankColumns<R extends ColumnRow>({
  initial,
  ranked,
  rows,
  labs,
  limit,
  expanded,
  onToggle,
  showEffort,
  task,
  fresh,
  href,
  listRef,
}: Columns<R>) {
  const movement = useContext(RankMovement);
  const pal = useChartPalette();
  const chart = useRef<HTMLDivElement>(null),
    [width, setWidth] = useState(0);
  useEffect(() => {
    if (!chart.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(chart.current);
    return () => ro.disconnect();
  }, [initial]);
  const attachList = useCallback(
    (el: HTMLDivElement | null) => {
      listRef.current = el;
    },
    [listRef],
  );
  const labById = useMemo(() => new Map(labs.map((l) => [l.id, l])), [labs]);
  const ties = useMemo(
    () => tiesOf(ranked.map((r) => ({ id: r.variant.id, rank: r.rank, text: r.score.toFixed(1) }))),
    [ranked],
  );
  useLogoWarmup(ranked.map((r) => r.model.labId));
  const phone = width > 0 && width < 560;
  const t = pal.size?.row ?? 1;
  // Pointing at a column lights the model on the charts, as a row of the list does.
  useRankingSpotlight(listRef);
  const fitting = useDrawerBeside() && !phone,
    room = useRoom(listRef, fitting);
  const largest = 12 * t;
  const sizes = useMemo(() => {
    const all = [largest];
    for (let s = Math.ceil(largest / STEP) * STEP - STEP; s >= SMALLEST; s -= STEP) all.push(s);
    return all;
  }, [largest]);
  const names = useMemo(
    () => (expanded ? ranked : ranked.slice(0, limit)).map((r) => r.model.name),
    [ranked, expanded, limit],
  );
  const texts = useMemo(
    () => [...new Set(names.flatMap(wordsOf).flatMap((word) => [word, ...piecesOf(word)]))],
    [names],
  );
  // The first measurement tells us whether this is a phone. Measure both sets
  // together so a narrow chart never repeats layout for a subset of the sizes.
  const samples = useMemo(() => [...new Set([...sizes, 11.5, SMALLEST])], [sizes]);
  const { probe, at, stamp } = useInk(texts, samples, chart, setWidth);
  const inked = (text: string, size: number) => at.get(`${size}|${text}`) ?? text.length * size * 0.62;
  // Reserve enough for each unbreakable piece, not the longest hyphenated word.
  // On phones let the next column peek in as a scroll cue.
  const pieces = names.flatMap(wordsOf).flatMap(piecesOf);
  const minCol = Math.max(
    phone ? Math.max(74, Math.min(88, Math.floor(width / 4.35))) : 72,
    Math.ceil(PAD + Math.max(0, ...pieces.map((x) => inked(x, SMALLEST)))),
  );
  const trackW = Math.max(width, rows.length * minCol);
  const col = trackW / Math.max(1, rows.length),
    inner = col - PAD;
  const nameSize =
    (phone ? [11.5, SMALLEST] : sizes).find((s) => pieces.every((x) => inked(x, s) <= inner)) ?? SMALLEST;
  const long = (word: string) => inked(word, nameSize) > inner;
  const top = Math.round(18 * t) + 8;
  // Align the effort and task metrics below the tallest name.
  const [feet, setFeet] = useState<Record<string, readonly [number, number]>>({});
  const drawn = `${width} ${col} ${nameSize} ${t} ${phone} ${stamp} ${showEffort} ${!!task} ${fresh?.size ?? 0} ${rows.map((r) => r.variant.id).join()}`;
  useLayoutEffect(() => {
    if (initial || !width || !stamp) return;
    const found = [...(listRef.current?.querySelectorAll<HTMLElement>(".cl-col") ?? [])].map((c) => {
      const name = c.querySelector<HTMLElement>(".cl-name")!,
        foot = c.querySelector<HTMLElement>(".cl-foot")!;
      return [
        c.dataset.k!,
        [
          Math.ceil(name.firstElementChild!.getBoundingClientRect().height),
          Math.round(foot.getBoundingClientRect().height - name.getBoundingClientRect().height),
        ],
      ] as const;
    });
    // Measured before paint; the same heights keep the same state.
    setFeet((f) =>
      found.some(([k, [n, r]]) => f[k]?.[0] !== n || f[k]?.[1] !== r) ? { ...f, ...Object.fromEntries(found) } : f,
    );
  }, [drawn, listRef, initial, width, stamp]);
  // The first measured draws (the width, then the names' feet) set the ranking's height. Drawn without motion: easing from the unmeasured
  // guess moved everything under the ranking (the chart, the footer) for half a second as the page loaded, a layout shift on every visit.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (settled || initial || !width || !stamp) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setSettled(true));
    });
    return () => cancelAnimationFrame(frame);
  }, [settled, initial, width, stamp]);
  const best = shownScore(Math.max(...ranked.map((r) => r.score), 1), false);
  const share = (r: R) => barShare({ score: shownScore(r.score, false), method: r.method, eciScale: r.eciScale }, best);
  // Room for two lines even when every name fits on one: a model ticked in a chart's settings must not move the chart below.
  const nameHeight = Math.max(
    Math.ceil(largest * 2.5),
    ...rows.map((r) => feet[r.variant.id]?.[0] ?? Math.ceil(nameSize * 2.5)),
  );
  const rest = Math.max(
    0,
    ...rows.map(
      (r) => feet[r.variant.id]?.[1] ?? Math.round((phone ? 52 : 57) * t) + (showEffort ? 15 : 0) + (task ? 32 : 0),
    ),
  );
  const usual = phone ? 148 : width < 900 ? 250 : Math.round(300 * t);
  const plot = fitting && room > 0 ? Math.max(LEAST_PLOT, Math.min(usual, room - top - nameHeight - rest - 6)) : usual;
  const listH = top + plot + nameHeight + rest + 6;
  const column = (r: R, i: number) => {
    const lab = labById.get(r.model.labId),
      name = labTitle(lab?.name, r.model.labId);
    const fill = markFillCss(markColor(lab?.color, pal, r.model.labId), pal);
    const extra = task?.of(r),
      note = scoringNote(r),
      tie = ties.get(r.variant.id),
      base =
        r.variant.sourceModel?.name ??
        (r.variant.effort === "default" ? r.model.name : `${r.model.name} ${r.variant.effort}`),
      score = r.score.toFixed(1),
      isNew = !!fresh?.has(r.model.id);
    const previous = movement?.ranks.get(showEffort ? r.variant.id : r.model.id);
    const delta = previous === undefined ? 0 : previous - (tie?.first ?? r.rank);
    // The first paint has no width to read, so its columns take a share of whatever height the stylesheet gives, less the same room for the score.
    const h = Math.max(2, share(r) * plot),
      fluid = `(100% - ${top}px) * ${share(r)}`;
    return (
      <Link
        key={showEffort ? r.variant.id : r.model.id}
        href={href(r) as "/"}
        prefetch={false}
        transitionTypes={["nav-forward"]}
        className="cl-col"
        data-k={r.variant.id}
        data-spotlight-model={r.model.id}
        data-mixed={r.mixedEfforts || undefined}
        title={`${base} · ${name}${note ? ` · ${note}` : ""}${tie ? ` · Tied at ${tie.text}` : ""}`}
        aria-label={`${r.rank}. ${base}, ${name}${isNew ? ", new" : ""}, ${score}${extra ? `, cost per task ${extra[0]}, time per task ${extra[1]}` : ""}${tie ? `, tied for rank ${tie.first}` : ""}${delta ? `, ${delta > 0 ? "up" : "down"} ${Math.abs(delta)} since weight edit` : ""}`}
        style={initial ? undefined : { width: col, height: listH, transform: `translateX(${i * col}px)` }}
      >
        <span className="cl-plot" style={initial ? undefined : { height: top + plot }}>
          <span className="num cl-sc" style={{ bottom: initial ? `calc(${fluid} + 4px)` : h + 4 }}>
            {score}
          </span>
          <i className="cl-bar" style={{ height: initial ? `calc(${fluid})` : h, background: fill }} />
        </span>
        <span className="cl-foot">
          <span className="cap cl-rk">
            {tieLabel(tie, r.rank)}
            {delta !== 0 && (
              <span className="cl-move" data-up={delta > 0 || undefined} data-fade={movement?.fading || undefined}>
                {delta > 0 ? "↑" : "↓"}
                {Math.abs(delta)}
              </span>
            )}
          </span>
          <LabLogo lab={r.model.labId} name={name} color={lab?.color} size={phone ? 20 : Math.round(22 * t)} />
          <span className="cl-name" style={{ fontSize: initial ? SMALLEST : nameSize, minHeight: nameHeight }}>
            <span>
              {wordsOf(r.model.name).map((word, j) => (
                <Fragment key={j}>
                  {j > 0 && " "}
                  {long(word) ? (
                    <span className="cl-word" data-long>
                      {piecesOf(word).map((piece, k) => (
                        <Fragment key={k}>
                          {k > 0 && <wbr />}
                          {piece}
                        </Fragment>
                      ))}
                    </span>
                  ) : (
                    <span className="cl-word">{word}</span>
                  )}
                </Fragment>
              ))}
            </span>
          </span>
          {showEffort && (
            <span className="cap cl-effort">{r.variant.effort !== "default" ? r.variant.effort : " "}</span>
          )}
          {extra && (
            <span className="num cl-task">
              <span>{extra[0]}</span>
              <span>{extra[1]}</span>
            </span>
          )}
          {isNew && (
            <span className="cap cl-new" data-new-model>
              New
            </span>
          )}
        </span>
      </Link>
    );
  };
  return (
    <div ref={initial ? undefined : chart} className="cl-chart" data-phone={phone || undefined}>
      <div
        ref={attachList}
        className={initial ? "cl-list" : "cl-list ranking-list"}
        data-lab-ready
        data-fit={fitting || undefined}
      >
        <div
          className="cl-track"
          data-fluid={initial || undefined}
          data-settling={(!initial && !settled) || undefined}
          style={initial ? undefined : { width: trackW, height: listH }}
        >
          {!initial && (
            <span ref={probe} className="cl-rule" aria-hidden="true">
              Hydrogen 5.5 (Preview)
            </span>
          )}
          {(width > 0 || initial) && rows.map(column)}
        </div>
      </div>
      {task && (
        <p className="cap mt-2" data-task-note>
          {task.note}
        </p>
      )}
      {ranked.length > limit && (
        <button type="button" className="cap cl-all hover:text-ink" onClick={onToggle}>
          {expanded ? "Show fewer" : `Show all ${ranked.length} ${showEffort ? "variants" : "models"}`}
        </button>
      )}
    </div>
  );
}

// A picture of this leaderboard is upright columns too.
RankColumns.picture = "columns" as const;
