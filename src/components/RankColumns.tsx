"use client";
import Link from "next/link";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { ListProps } from "./Rankings";
import { LabLogo } from "./LabLogo";
import { useLogoWarmup } from "./use-logo-warmup";
import { useWidth } from "./builder-size";
import { useDrawerBeside } from "./MixDrawer";
import { markColor, markFillCss, useChartPalette } from "./chart/echarts";
import { variantLabel } from "./chart/ParetoChart";
import { useRankingSpotlight } from "./chart/ranking-spotlight";
import { barShare, scoringNote, type RankedVariant } from "@/engine";
import { labTitle, shownScore, tieLabel, tiesOf } from "@/lib/ranking-rows";
import "./rank-columns.css";

/** The smallest a name is drawn, and the step its size is tried in. */
const SMALLEST = 11, STEP = 0.5;
/** A name keeps 3px clear on either side of its column, and half a pixel for rounding. */
const PAD = 6.5;
/** The least plot a ranking fitted to the window keeps. */
const LEAST_PLOT = 120;

const wordsOf = (name: string) => name.split(/\s+/).filter(Boolean);
/** Where a word too long for its column may break: after a hyphen or a slash, before an opening bracket. Never inside a syllable. */
const piecesOf = (word: string) => word.replace(/([-/])(?=.)/g, "$1\n").replace(/(.)(?=[([])/g, "$1\n").split("\n");

/**
 * Text widths as the list draws them: every word at every size a name may take, read from a hidden line inside the list. Small text is
 * set on whole pixels, so a word at 11px is not its 100px width scaled down, and a canvas knows neither the page's spacing nor a font
 * that has yet to arrive. The widths are read again whenever the line's own sample changes size: a late font, another theme's face.
 */
function useInk(texts: string[], sizes: number[]) {
  const probe = useRef<HTMLSpanElement>(null);
  const [face, setFace] = useState(0), [ink, setInk] = useState({ stamp: 0, at: new Map<string, number>() });
  const key = `${face}|${sizes.join()}|${texts.join("\n")}`;
  useLayoutEffect(() => {
    const el = probe.current;
    if (!el) return;
    const line = document.createElement("span");
    line.className = "cl-rule";
    line.append(...texts.map((text) => { const word = document.createElement("span"); word.textContent = text; return word; }));
    el.after(line);
    const at = new Map<string, number>();
    for (const size of sizes) { line.style.fontSize = `${size}px`; [...line.children].forEach((c, i) => at.set(`${size}|${texts[i]}`, c.getBoundingClientRect().width)); }
    line.remove();
    setInk((was) => ({ stamp: was.stamp + 1, at }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key holds the texts and the sizes
  }, [key]);
  useEffect(() => {
    const el = probe.current;
    if (!el) return;
    let was = el.getBoundingClientRect().width;
    const again = () => setFace((n) => n + 1);
    const size = new ResizeObserver(() => { const now = el.getBoundingClientRect().width; if (now !== was) { was = now; again(); } });
    size.observe(el);
    document.fonts?.addEventListener?.("loadingdone", again);
    return () => { size.disconnect(); document.fonts?.removeEventListener?.("loadingdone", again); };
  }, []);
  return { probe, ...ink };
}

/** What the window leaves under the list's top edge with the page at its start: the height a ranking fitted to the window may take. */
function useRoom(list: RefObject<HTMLElement | null>) {
  const [room, setRoom] = useState(0);
  // Read after every draw (a title that wraps or a notice above the page moves the list without telling it) and when the window changes.
  useLayoutEffect(() => {
    const read = () => { const el = list.current, now = el ? Math.round(window.innerHeight - el.getBoundingClientRect().top - window.scrollY - 12) : 0; setRoom((was) => (el ? now : was)); };
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  });
  return room;
}

/**
 * The leaderboard as upright columns, best first: score on top, the model under the baseline. On a phone the columns sit on one
 * horizontally scrollable row; wider narrow pages wrap them into rows on one shared scale. Under a row, rank, logo, name, effort,
 * cost and time each sit on one line across it.
 */
export function RankColumns({ ranked, labs, limit, expanded, onToggle, showEffort, task, fresh, href, listRef }: ListProps) {
  const pal = useChartPalette();
  const [measure, width] = useWidth<HTMLDivElement>();
  const attachList = useCallback((el: HTMLDivElement | null) => { listRef.current = el; }, [listRef]);
  const labById = useMemo(() => new Map(labs.map((l) => [l.id, l])), [labs]);
  const ties = useMemo(() => tiesOf(ranked.map((r) => ({ id: r.variant.id, rank: r.rank, text: r.score.toFixed(1) }))), [ranked]);
  useLogoWarmup(ranked.map((r) => r.model.labId));
  const phone = width > 0 && width < 560;
  const t = pal.size?.row ?? 1;
  // Pointing at a column lights the model on the charts, as a row of the list does.
  useRankingSpotlight(listRef);
  const fitting = useDrawerBeside() && !phone, room = useRoom(listRef);
  // A model's name wraps between words and is never cut. Its size gives way first, a step at a time down to the smallest; then the
  // number of columns in a row, to the longest word among the closed length's names and the longest unbreakable piece of any name shown.
  const largest = phone ? 11.5 : 12 * t;
  const sizes = useMemo(() => { const all = [largest]; for (let s = Math.ceil(largest / STEP) * STEP - STEP; s >= SMALLEST; s -= STEP) all.push(s); return all; }, [largest]);
  const names = useMemo(() => (expanded ? ranked : ranked.slice(0, Math.max(24, limit * 2))).map((r) => r.model.name), [expanded, ranked, limit]);
  const texts = useMemo(() => [...new Set(names.flatMap(wordsOf).flatMap((word) => [word, ...piecesOf(word)]))], [names]);
  const { probe, at, stamp } = useInk(texts, sizes);
  const inked = (text: string, size: number) => at.get(`${size}|${text}`) ?? text.length * size * 0.62;
  const whole = (word: string) => [word];
  const fits = (list: string[], room: number, by: (word: string) => string[]) => list.every((name) => wordsOf(name).flatMap(by).every((x) => inked(x, SMALLEST) <= room));
  // Beside the drawer one row is kept while the names fit it. On a phone all shown columns stay in one scrollable row.
  const wanted = !width ? 20 : fitting ? limit : Math.max(6, Math.min(width > 1500 ? 24 : 20, Math.floor(width / 60)));
  // Closed, the columns show at least as many models as the list they replace, in full rows: a narrower page takes more rows. The count
  // in a row comes down until every word under it is whole; from three in a row a long word may break at its hyphens instead.
  // A short ranking (the default view keeps only the models near the cost frontier) is laid out as long as it is.
  const length = Math.max(1, Math.min(limit, ranked.length));
  let closed = Math.min(wanted, length), lines = 1;
  if (!phone) {
    for (let n = closed; width > 0 && n >= 1; n--) {
      lines = Math.ceil(length / n); closed = lines > 1 ? Math.ceil(length / lines) : n;
      if (fits(names.slice(0, lines * closed), width / closed - PAD, closed > 3 ? whole : piecesOf)) break;
    }
  }
  const first = phone ? length : lines * closed;
  let per = closed;
  if (!phone) while (expanded && width > 0 && per > 1 && !fits(names, width / per - PAD, piecesOf)) per--;
  const rows = expanded ? ranked : ranked.slice(0, first);
  if (phone) per = Math.max(1, rows.length);
  // On a phone size columns so ~4 fit and the 5th peeks in at the edge as a scroll cue; a very short list fills the width cleanly.
  const phoneCol = Math.max(74, Math.min(88, Math.floor(width / 4.35)));
  const col = phone ? (rows.length > 0 && rows.length * phoneCol < width ? width / rows.length : phoneCol) : width / per;
  const inner = col - PAD;
  const trackW = phone ? Math.max(width, rows.length * col) : undefined;
  const long = (word: string) => inked(word, SMALLEST) > inner;
  const groups: RankedVariant[][] = [];
  for (let i = 0; i < rows.length; i += per) groups.push(rows.slice(i, i + per));
  // A row's names take the largest size that keeps every word whole. The closed length's rows share one size; a later row may be smaller.
  const own = groups.map((g) => { const words = g.flatMap((r) => wordsOf(r.model.name)).flatMap((x) => (long(x) ? piecesOf(x) : [x])); return sizes.find((s) => words.every((x) => inked(x, s) <= inner)) ?? SMALLEST; });
  const shared = Math.min(largest, ...own.slice(0, lines)), nameSize = own.map((s) => Math.min(s, shared));
  // Room above the tallest column for its score, at the page's text scale.
  const top = Math.round(18 * t) + 8, gap = phone ? 14 : 28;
  // What is under each column is as tall as it comes out: [the name's own height, everything else]. A row's names share the tallest
  // name's height, so what follows them lines up across the row.
  const [feet, setFeet] = useState<Record<string, readonly [number, number]>>({});
  const drawn = `${width} ${per} ${col} ${nameSize.join()} ${t} ${phone} ${stamp} ${showEffort} ${!!task} ${fresh?.size ?? 0} ${rows.map((r) => r.variant.id).join()}`;
  useLayoutEffect(() => {
    const found = [...(listRef.current?.querySelectorAll<HTMLElement>(".cl-col") ?? [])].map((c) => {
      const name = c.querySelector<HTMLElement>(".cl-name")!, foot = c.querySelector<HTMLElement>(".cl-foot")!;
      return [c.dataset.k!, [Math.ceil(name.firstElementChild!.getBoundingClientRect().height), Math.round(foot.getBoundingClientRect().height - name.getBoundingClientRect().height)]] as const;
    });
    // Measured before paint; the same heights keep the same state.
    setFeet((f) => (found.some(([k, [n, r]]) => f[k]?.[0] !== n || f[k]?.[1] !== r) ? { ...f, ...Object.fromEntries(found) } : f));
  }, [drawn, listRef]);
  const best = shownScore(Math.max(...ranked.map((r) => r.score), 1), false);
  const share = (r: RankedVariant) => barShare({ score: shownScore(r.score, false), method: r.method }, best);
  const packs = groups.map((g, i) => ({ lead: Math.max(...g.map(share)), name: Math.max(...g.map((r) => feet[r.variant.id]?.[0] ?? Math.ceil(nameSize[i] * 2.5))), rest: Math.max(...g.map((r) => feet[r.variant.id]?.[1] ?? Math.round((phone ? 52 : 57) * t) + (showEffort ? 15 : 0) + (task ? 32 : 0))) }));
  const usual = phone ? 148 : width < 900 ? (lines > 1 ? 200 : 250) : Math.round((lines > 1 ? 220 : 300) * t);
  // Fitted to the window, the closed length's rows share its height: each keeps its own text, and the one scale takes what is left.
  const fold = packs.slice(0, lines), reach = fold.reduce((sum, p) => sum + p.lead, 0);
  const plot = fitting && room > 0 && reach > 0 ? Math.max(LEAST_PLOT, Math.min(usual, Math.floor((room - fold.reduce((sum, p) => sum + top + p.name + p.rest + 6, 0) - (fold.length - 1) * gap) / reach))) : usual;
  const barOf = (r: RankedVariant) => Math.max(2, share(r) * plot);
  // One scale for every row. A row is only as tall as its own tallest column, so the later places do not open onto empty space.
  const bands: { y: number; plot: number; h: number }[] = [];
  for (let i = 0, y = 0; i < packs.length; i++) {
    const tall = Math.max(...groups[i].map(barOf)), h = top + tall + packs[i].name + packs[i].rest + 6;
    bands.push({ y, plot: tall + top, h });
    y += h + gap;
  }
  const last = bands[bands.length - 1], listH = last ? last.y + last.h : top + plot + Math.round(100 * t);
  const column = (r: RankedVariant, i: number) => {
    const lab = labById.get(r.model.labId), name = labTitle(lab?.name, r.model.labId);
    const fill = markFillCss(markColor(lab?.color, pal, r.model.labId), pal);
    const extra = task?.of(r), note = scoringNote(r), tie = ties.get(r.variant.id), base = r.variant.sourceModel?.name ?? variantLabel(r), score = r.score.toFixed(1), isNew = !!fresh?.has(r.model.id);
    const row = Math.floor(i / per), h = barOf(r), band = bands[row];
    return <Link key={showEffort ? r.variant.id : r.model.id} href={href(r) as "/"} prefetch={false} transitionTypes={["nav-forward"]} className="cl-col" data-k={r.variant.id} data-spotlight-model={r.model.id} data-mixed={r.mixedEfforts || undefined}
      title={`${base} · ${name}${note ? ` · ${note}` : ""}${tie ? ` · Tied at ${tie.text}` : ""}`} aria-label={`${r.rank}. ${base}, ${name}${isNew ? ", new" : ""}, ${score}${extra ? `, cost per task ${extra[0]}, time per task ${extra[1]}` : ""}${tie ? `, tied for rank ${tie.first}` : ""}`}
      style={{ width: col, height: band.h, transform: `translate(${(i % per) * col}px, ${band.y}px)` }}>
      <span className="cl-plot" style={{ height: band.plot }}>
        <span className="num cl-sc" style={{ bottom: h + 4 }}>{score}</span>
        <i className="cl-bar" style={{ height: h, background: fill }} />
      </span>
      <span className="cl-foot">
        <span className="cap cl-rk">{tieLabel(tie, r.rank)}</span>
        <LabLogo lab={r.model.labId} name={name} color={lab?.color} size={phone ? 20 : Math.round(22 * t)} />
        <span className="cl-name" style={{ fontSize: nameSize[row], minHeight: packs[row].name }}><span>{wordsOf(r.model.name).map((word, j) => <Fragment key={j}>{j > 0 && " "}{long(word)
          ? <span className="cl-word" data-long>{piecesOf(word).map((piece, k) => <Fragment key={k}>{k > 0 && <wbr />}{piece}</Fragment>)}</span> : <span className="cl-word">{word}</span>}</Fragment>)}</span></span>
        {showEffort && <span className="cap cl-effort">{r.variant.effort !== "default" ? r.variant.effort : " "}</span>}
        {extra && <span className="num cl-task"><span>{extra[0]}</span><span>{extra[1]}</span></span>}
        {isNew && <span className="cap cl-new" data-new-model>New</span>}
      </span>
    </Link>;
  };
  return <div ref={measure} className="cl-chart" data-phone={phone || undefined}>
    <div ref={attachList} className="cl-list ranking-list" data-lab-ready data-fit={fitting || undefined} style={{ height: listH }}>
      <div className="cl-track" style={{ width: trackW, height: listH }}>
        <span ref={probe} className="cl-rule" aria-hidden="true">Hydrogen 5.5 (Preview)</span>
        {width > 0 && rows.map(column)}
      </div>
    </div>
    {task && <p className="cap mt-2" data-task-note>{task.note}</p>}
    {ranked.length > first && <button type="button" className="cap cl-all hover:text-ink" onClick={onToggle}>{expanded ? "Show fewer" : `Show all ${ranked.length} ${showEffort ? "variants" : "models"}`}</button>}
  </div>;
}

// A picture of this leaderboard is upright columns too.
RankColumns.picture = "columns" as const;
