"use client";
import { WarmLink } from "@/components/WarmLink";
import { LabLogo } from "@/components/LabLogo";
import { useDirectoryRows } from "@/components/use-directory-rows";
import {
  memo,
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import {
  IconAdjustmentsHorizontal,
  IconArrowDown,
  IconArrowUp,
  IconBolt,
  IconBook2,
  IconBrain,
  IconBriefcase,
  IconChartPie,
  IconCheck,
  IconChess,
  IconChevronDown,
  IconCode,
  IconDots,
  IconEye,
  IconFileText,
  IconFilter,
  IconFlask,
  IconLanguage,
  IconMathFunction,
  IconMoodSmile,
  IconPalette,
  IconReceipt,
  IconRepeat,
  IconRobot,
  IconRosetteDiscountCheckFilled,
  IconSearch,
  IconShieldCheck,
  IconStack2,
  IconThumbUp,
} from "@tabler/icons-react";
import { createPortal } from "react-dom";
import { QUALITY_FACTORS, RECOMMENDED_NAME, RECOMMENDED_TIP, type QualityFactorId } from "@/onboarding/quality";
import type { TestSet } from "@/data/benchmark-facts";
import { BenchmarkStar, BenchmarkStars } from "./BenchmarkStar";
import type { Benchmark } from "@/data/types";
import { categoriesOf, categoryBlurb, categoryName, categoryOrder } from "@/data/categories";
import { dateWords } from "@/lib/ask-answers";
import { searchBenchmarks } from "@/lib/benchmark-search";
import { recommendedScore } from "@/lib/benchmark-recommended";
import {
  clickColumn,
  DIRECTORY_SORTS,
  dirNames,
  naturalDir,
  sortDirectory,
  withQualityAdjustments,
  type DirectorySort,
  type SortDir,
} from "@/lib/benchmark-directory-sort";
import { useDragSelect } from "@/lib/useDragSelect";
import { COLLECTORS, sourceFamily } from "@/lib/benchmark-groups";
import { benchmarkPath } from "@/lib/benchmark-slug";
import { BenchmarkCard, part } from "./BenchmarkCard";
import { BulkBar, mixWith, weighable } from "./BulkBar";
import "./benchmarks.css";

/** One row of the directory: what the benchmark is, how much it covers, how good and how used it is. */
export interface DirectoryItem {
  id: string;
  name: string;
  shortName?: string;
  sourceId: string;
  category: Benchmark["category"];
  categories?: Benchmark["category"][];
  description: string;
  host: string;
  /** Its own page, at its publisher. */ url: string;
  models: number;
  quality: number;
  baseQuality?: number;
  uses: number;
  lastUpdated?: string;
  /** People who starred it. */
  stars: number;
  /** Each part of the quality score, 0 to 100 (`QUALITY_FACTORS`), and what two of them rest on: whether the test set is public, the release date, and the typical days it takes to score a new model. */
  factors: Partial<Record<QualityFactorId, number>>;
  testSet: TestSet | "unknown";
  released?: string;
  addDays?: number;
  /** The model with the best score the publisher reports on this board, older models included. */
  leader?: { name: string; labId: string; color: string; value: number };
  /** An older version of a benchmark that has a newer one. */
  superseded?: boolean;
  /** Priors Recommended: Priors adds `QUALITY_ADJUST.preferred` to its quality. */
  recommended?: true;
  /** A category split of another board (arena categories, subsets); `splits` counts them on the main board. */
  variantOf?: string;
  splits?: number;
}

type Icon = ComponentType<{ size?: number; stroke?: number; className?: string; "aria-hidden"?: boolean }>;
const CATEGORY_ICON: Record<Benchmark["category"], Icon> = {
  coding: IconCode,
  agentic: IconRobot,
  professional: IconBriefcase,
  science: IconFlask,
  math: IconMathFunction,
  reasoning: IconBrain,
  games: IconChess,
  knowledge: IconBook2,
  vision: IconEye,
  "long-context": IconFileText,
  creative: IconPalette,
  behavior: IconMoodSmile,
  safety: IconShieldCheck,
  multilingual: IconLanguage,
  preference: IconThumbUp,
  composite: IconChartPie,
  speed: IconBolt,
  cost: IconReceipt,
  reliability: IconRepeat,
  other: IconDots,
};
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

type Order = { sort: DirectorySort; dir: SortDir };
/** What a column means, on hover. */
const TIP: Partial<Record<DirectorySort, string>> = {
  leader: "The model with the best score this benchmark reports, older models included.",
  models: "How many models the publisher has measured here. Priors' estimates don't count.",
  uses: "How many published Priors pages give this benchmark weight.",
  quality: "How useful this benchmark is for telling current models apart, from 0 to 100.",
  stars: "People who starred it.",
  ...Object.fromEntries(QUALITY_FACTORS.map((f) => [f.id, f.how])),
};
/** Sorts whose value every row already shows, or that have none to show. Any other gets a column of its own while the list is sorted by it. */
const SHOWN: DirectorySort[] = ["recommended", "quality", "name", "leader"];
const sortName = (id: DirectorySort) => DIRECTORY_SORTS.find((s) => s.id === id)!.name;
function sortedValue(x: DirectoryItem, sort: DirectorySort): string {
  if (sort === "newest" || sort === "updated") {
    const day = sort === "newest" ? x.released : x.lastUpdated;
    return day ? dateWords(day) : "";
  }
  return sort === "uses" || sort === "stars" || sort === "models" ? String(x[sort]) : part(x, sort as QualityFactorId);
}

/** Rows drawn at first and each time the end of the list comes near. */
const CHUNK = 60;
/** How far down this visit has read, so coming back from a benchmark finds the same rows. */
let reached = CHUNK;

/** A list to scan, one line each, and beside it a card to read about the row last pointed at. */
export function BenchmarkDirectory({ items }: { items: DirectoryItem[] }) {
  const [q, setQ] = useState(""),
    [category, setCategory] = useState("all"),
    [order, setOrder] = useState<Order>({ sort: "recommended", dir: "desc" });
  const [everything, setEverything] = useState(false),
    [withAdjustments, setWithAdjustments] = useState(true),
    input = useRef<HTMLInputElement>(null);
  const { sort, dir } = order,
    searching = q.trim().length > 0;
  // "/" jumps to search from anywhere on the page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && !(e.target as HTMLElement)?.closest("input,textarea,select")) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  const effective = useMemo(() => withQualityAdjustments(items, withAdjustments), [items, withAdjustments]);
  // A dashboard's copy of a benchmark that is also here from its own site has the same name: its row says where it was collected.
  const own = useMemo(() => new Set(items.flatMap((x) => (COLLECTORS.has(x.sourceId) ? [] : [x.name]))), [items]);
  const base = useMemo(
    () => effective.filter((x) => everything || (!x.superseded && !x.variantOf)),
    [effective, everything],
  );
  const categories = useMemo(() => {
    const count = new Map<string, number>();
    for (const x of base) for (const c of categoriesOf(x)) count.set(c, (count.get(c) ?? 0) + 1);
    // A fixed order, so a category is always in the same place.
    return [...count.keys()]
      .sort((a, b) => categoryOrder(a) - categoryOrder(b))
      .map((id) => ({ id, count: count.get(id)! }));
  }, [base]);
  // A search over everything: an older version or a category split is often exactly what someone typed.
  // Equal matches keep input order, so feed it current boards before older versions and splits, then by recommendation.
  const ranked = useMemo(
    () =>
      [...effective].sort(
        (a, b) =>
          Number(!!a.superseded) - Number(!!b.superseded) ||
          Number(!!a.variantOf) - Number(!!b.variantOf) ||
          recommendedScore(b) - recommendedScore(a),
      ),
    [effective],
  );
  const found = useMemo(() => {
    const inCategory = (x: DirectoryItem) => category === "all" || categoriesOf(x).some((c) => c === category);
    // While searching, Recommended means best match first; any other sort orders the matches.
    if (searching) {
      const hits = searchBenchmarks(ranked.filter(inCategory), q, categoryName, { loose: true });
      return sort === "recommended" && dir === "desc" ? hits : sortDirectory(hits, sort, dir);
    }
    return sortDirectory(base.filter(inCategory), sort, dir);
  }, [base, ranked, category, sort, dir, q, searching]);
  const column = (id: DirectorySort) => setOrder((o) => clickColumn(o, id));
  // Every benchmark is listed, so a new one is never hidden below a cut-off: rows are added as the end of the list comes near, and all of them
  // when the browser's find is opened. Only search results stop at 60. All ~400 rows at once were 19,000 elements, which froze a phone for two
  // seconds when session replay read them. Row icons are references to one shared sprite rather than a full inline SVG each.
  const list = `${category}|${sort}|${dir}|${everything}|${searching}`;
  const [drawn, setDrawn] = useState({ list, limit: reached });
  if (drawn.list !== list) setDrawn({ list, limit: CHUNK });
  const limit = drawn.list === list ? drawn.limit : CHUNK,
    shown = found.slice(0, searching ? CHUNK : limit),
    more = !searching && shown.length < found.length;
  const visible = useDirectoryRows("benchmarks", shown);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    reached = limit;
    const el = end.current;
    if (!more || !el) return;
    const grow = (to: (n: number) => number) => startTransition(() => setDrawn((d) => ({ ...d, limit: to(d.limit) })));
    const seen = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) grow((n) => n + CHUNK);
      },
      { rootMargin: "1500px 0px" },
    );
    const find = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f") grow(() => Infinity);
    };
    // Not while only the first screen is drawn: the end is in view then, and would draw every row.
    if (visible.length === shown.length) seen.observe(el);
    addEventListener("keydown", find);
    return () => {
      seen.disconnect();
      removeEventListener("keydown", find);
    };
  }, [limit, more, visible.length, shown.length]);
  /* The card shows the row last pointed at, once the pointer has rested a moment, so crossing the list on the way to the card leaves it alone. */
  const [at, setAt] = useState<string | null>(null),
    rest = useRef(0),
    next = useRef<string | undefined>(undefined);
  const point = useCallback((id?: string, ms = 90) => {
    window.clearTimeout(rest.current);
    next.current = id;
    if (id)
      rest.current = window.setTimeout(() => {
        next.current = undefined;
        setAt(id);
      }, ms);
  }, []);
  useEffect(() => () => window.clearTimeout(rest.current), []);
  const over = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType === "mouse") point((e.target as Element).closest<HTMLElement>("[data-drag-id]")?.dataset.dragId);
  };
  // Heading right is heading for the card: the rows crossed on the way wait until the pointer slows down.
  const toward = (e: ReactPointerEvent<HTMLElement>) => {
    if (next.current && e.movementX > 0 && e.movementX > Math.abs(e.movementY) / 2) point(next.current, 160);
  };
  const card = found.find((x) => x.id === at) ?? found[0];

  /* Selecting: a click on a row's icon starts it, and then the whole row is the box. */
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set()),
    [selecting, setSelecting] = useState(false),
    anchor = useRef<string | null>(null);
  const set = (ids: string[], on: boolean) => {
    setSelecting(true);
    setPicked((was) => {
      const next = new Set(was);
      for (const id of ids)
        if (on) next.add(id);
        else next.delete(id);
      return next;
    });
  };
  const stop = () => {
    setSelecting(false);
    setPicked(new Set());
    anchor.current = null;
  };
  const drag = useDragSelect(
    (id) => picked.has(id),
    (ids, on) => {
      anchor.current = null;
      set(ids, on);
    },
    { page: true, grab: selecting ? ".bench-pick, .bench-line" : ".bench-pick" },
  );
  // Shift takes every row from the last one ticked.
  const tick = (id: string, range: boolean) => {
    const on = !picked.has(id),
      order = shown.map((x) => x.id),
      from = range && anchor.current ? order.indexOf(anchor.current) : -1,
      to = order.indexOf(id);
    set(from < 0 ? [id] : order.slice(Math.min(from, to), Math.max(from, to) + 1), from < 0 ? on : true);
    anchor.current = id;
  };
  // The same function for every row and every draw, so ticking one redraws that one alone.
  const latest = useRef(tick);
  useEffect(() => {
    latest.current = tick;
  });
  const onTick = useCallback((id: string, range: boolean) => latest.current(id, range), []);
  useEffect(() => {
    if (!selecting) return;
    const esc = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        !e.defaultPrevented &&
        !document.querySelector(".ask, dialog[open], .bench-sort-menu, .bench-pop")
      )
        stop();
    };
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, [selecting]);
  const left = selecting ? found.filter((x) => !picked.has(x.id)).length : 0,
    dragging = "data-dragging" in drag.list && drag.list["data-dragging"] != null;

  const extra = SHOWN.includes(sort) ? undefined : sort;

  return (
    <BenchmarkStars>
      <div
        className="bench-dir"
        data-extra={extra ? "" : undefined}
        data-selecting={selecting || dragging || undefined}
      >
        <CategorySprite />
        <div className="min-w-0">
          <h1>Benchmarks</h1>
          <div className="bench-bar">
            <label className="bench-search">
              <IconSearch size={17} stroke={1.6} aria-hidden />
              <input
                ref={input}
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={`Search ${base.length} benchmarks`}
                aria-label="Search benchmarks"
                autoComplete="off"
                spellCheck={false}
              />
              <kbd aria-hidden="true">/</kbd>
            </label>
            <CategoryMenu now={category} total={base.length} categories={categories} onChange={setCategory} />
            <SortMenu sort={sort} dir={dir} searching={searching} onChange={setOrder} />
            <Pop
              label="More options"
              face={<IconAdjustmentsHorizontal size={17} stroke={1.6} aria-hidden />}
              className="bench-more"
            >
              {() => (
                <>
                  {/* A search always looks through them. */}
                  <label>
                    <input
                      type="checkbox"
                      checked={everything || searching}
                      disabled={searching}
                      onChange={(e) => setEverything(e.target.checked)}
                    />
                    Older versions and sub-boards
                  </label>
                  <label title="+15 Priors Recommended or Epoch verified, -25 superseded, -20 stale">
                    <input
                      type="checkbox"
                      data-quality-adjustments
                      checked={withAdjustments}
                      onChange={(e) => setWithAdjustments(e.target.checked)}
                    />
                    Bonuses and penalties in quality
                  </label>
                </>
              )}
            </Pop>
            <span className="sr-only" role="status">
              {searching ? plural(found.length, "match", "matches") : plural(found.length, "benchmark")}
            </span>
          </div>
          {shown.length ? (
            <>
              <div className="bench-head" role="toolbar" aria-label="Sort by column">
                <Head id="name" order={order} onClick={column} />
                <Head id="leader" order={order} onClick={column} />
                {extra && <Head id={extra} order={order} onClick={column} />}
                <Head id="quality" order={order} onClick={column} />
              </div>
              <ul
                {...drag.list}
                onPointerOver={over}
                onPointerMove={toward}
                onPointerLeave={() => point()}
                onFocus={(e) => point((e.target as Element).closest<HTMLElement>("[data-drag-id]")?.dataset.dragId)}
              >
                {visible.map((x) => (
                  <Row
                    key={x.id}
                    x={x}
                    on={drag.on(x.id)}
                    selecting={selecting}
                    shown={x.id === card?.id}
                    via={COLLECTORS.has(x.sourceId) && own.has(x.name) ? sourceFamily(x.sourceId) : undefined}
                    extra={extra}
                    onTick={onTick}
                  />
                ))}
              </ul>
              {more && <div ref={end} aria-hidden="true" style={{ height: 1 }} />}
            </>
          ) : (
            <p className="bench-none">
              Nothing matches &ldquo;{q}&rdquo;. Try a word for what you want measured, such as coding, math or agents.
            </p>
          )}
        </div>
        {card && (
          <aside className="bench-side" aria-label="Benchmark details">
            <BenchmarkCard x={card} onAdd={weighable(card) ? () => mixWith([card], false) : undefined} />
          </aside>
        )}
        {(selecting || dragging) && (
          <BulkBar
            picked={items.filter((x) => drag.on(x.id))}
            found={{ total: found.length, left }}
            onAll={(on) => set(on ? found.map((x) => x.id) : [...picked], on)}
            onClose={stop}
          />
        )}
      </div>
    </BenchmarkStars>
  );
}

/** Row icons as references to one shared sprite: a Tabler icon inline is an <svg> with several paths, a <use> is two nodes. The referenced paths keep stroke="currentColor", so each use takes its row's color. */
function CategorySprite() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" focusable="false">
      <defs>
        {Object.entries(CATEGORY_ICON).map(([k, I]) => (
          <symbol key={k} id={`bd-${k}`} viewBox="0 0 24 24">
            <I size={24} stroke={1.5} />
          </symbol>
        ))}
      </defs>
    </svg>
  );
}

/** A column label that sorts by its column: the first click in the column's natural direction (names A to Z, numbers highest first), the next click the other way. */
function Head({ id, order, onClick }: { id: DirectorySort; order: Order; onClick: (id: DirectorySort) => void }) {
  const on = order.sort === id,
    [first, second] = dirNames(id),
    now = on ? (order.dir === naturalDir(id) ? first : second) : undefined,
    Arrow = on && order.dir === "asc" ? IconArrowUp : IconArrowDown;
  return (
    <button
      type="button"
      data-sort={id}
      data-on={on || undefined}
      aria-pressed={on}
      title={TIP[id]}
      aria-label={`Sort by ${sortName(id)}${now ? `, ${now.toLowerCase()}` : ""}`}
      onClick={() => onClick(id)}
    >
      {sortName(id)}
      <Arrow size={12} stroke={2} aria-hidden />
    </button>
  );
}

/** The funnel: every sort, including the ones with no column (Recommended, Newest, Recently updated), and the direction.  */
function SortMenu({
  sort,
  dir,
  searching,
  onChange,
}: {
  sort: DirectorySort;
  dir: SortDir;
  searching: boolean;
  onChange: (o: { sort: DirectorySort; dir: SortDir }) => void;
}) {
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const root = useRef<HTMLButtonElement>(null),
    menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!at) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!root.current?.contains(t) && !menu.current?.contains(t)) setAt(null);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setAt(null);
        root.current?.focus();
      }
    };
    const close = () => setAt(null);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc, true);
    addEventListener("scroll", close, { passive: true });
    addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc, true);
      removeEventListener("scroll", close);
      removeEventListener("resize", close);
    };
  }, [at]);
  const toggle = () => {
    if (at) return setAt(null);
    const r = root.current!.getBoundingClientRect();
    setAt({ top: r.bottom + 6, left: Math.max(8, Math.min(r.left, innerWidth - 248)) });
  };
  const label =
    sort === "recommended" && searching
      ? "Best match"
      : (DIRECTORY_SORTS.find((s) => s.id === sort)?.name ?? "Recommended");
  const [first, second] = dirNames(sort),
    reversed = dir !== naturalDir(sort);
  const item = (s: (typeof DIRECTORY_SORTS)[number]) => (
    <button
      key={s.id}
      type="button"
      role="menuitemradio"
      aria-checked={s.id === sort}
      className="bench-sort-opt"
      onClick={() => {
        onChange({ sort: s.id, dir: naturalDir(s.id) });
        setAt(null);
      }}
    >
      <IconCheck size={14} stroke={2} className="bench-sort-check" aria-hidden />
      {s.id === "recommended" && searching ? "Best match" : s.name}
    </button>
  );
  return (
    <>
      <button
        ref={root}
        type="button"
        className="bench-btn"
        aria-haspopup="menu"
        aria-expanded={!!at}
        aria-label={`Sort: ${label}${reversed ? `, ${second.toLowerCase()}` : ""}`}
        onClick={toggle}
      >
        <IconFilter size={16} stroke={1.6} aria-hidden />
        <span>{label}</span>
        {reversed && <IconArrowUp size={12} stroke={2} aria-hidden />}
      </button>
      {at &&
        createPortal(
          <div
            ref={menu}
            className="bench-sort-menu"
            role="menu"
            aria-label="Sort benchmarks"
            style={{ top: at.top, left: at.left }}
          >
            <div className="bench-sort-dir" role="group" aria-label="Direction">
              {(
                [
                  [naturalDir(sort), first],
                  [naturalDir(sort) === "asc" ? "desc" : "asc", second],
                ] as const
              ).map(([d, name]) => (
                <button key={d} type="button" aria-pressed={dir === d} onClick={() => onChange({ sort, dir: d })}>
                  {name}
                </button>
              ))}
            </div>
            {DIRECTORY_SORTS.filter((s) => !s.factors).map(item)}
            <p className="cap bench-sort-group">Quality factors</p>
            {DIRECTORY_SORTS.filter((s) => s.factors).map(item)}
          </div>,
          document.body,
        )}
    </>
  );
}

const Row = memo(function Row({
  x,
  on,
  selecting,
  shown,
  via,
  extra,
  onTick,
}: {
  x: DirectoryItem;
  /** Ticked. */ on: boolean;
  selecting: boolean;
  /** The card is showing this one. */ shown: boolean;
  /** Whose dashboard it was collected from, on a copy. */ via?: string;
  extra?: DirectorySort;
  onTick: (id: string, range: boolean) => void;
}) {
  const main = categoriesOf(x)[0],
    score = Math.round(x.quality);
  return (
    <li className="bench-li" data-drag-id={x.id} data-on={on || undefined} data-shown={shown || undefined}>
      <WarmLink
        prefetch={false}
        href={benchmarkPath(x.id) as "/"}
        className="bench-line"
        draggable={false}
        onClick={
          selecting
            ? (e) => {
                if (e.metaKey || e.ctrlKey) return;
                e.preventDefault();
                onTick(x.id, e.shiftKey);
              }
            : undefined
        }
      >
        <span className="bench-name">
          <span>
            <b>{x.name}</b>
            {x.recommended && (
              <IconRosetteDiscountCheckFilled size={15} role="img" aria-label={RECOMMENDED_NAME}>
                <title>{RECOMMENDED_TIP}</title>
              </IconRosetteDiscountCheckFilled>
            )}
            {(via || x.superseded) && (
              <em>{[via && `via ${via}`, x.superseded && "older version"].filter(Boolean).join(", ")}</em>
            )}
          </span>
          <small>{x.description}</small>
        </span>
        <span className="bench-leader">
          {x.leader && (
            <>
              <LabLogo lab={x.leader.labId} name={x.leader.name} color={x.leader.color} size={15} />
              <span>
                <span className="sr-only">Top model: </span>
                {x.leader.name}
              </span>
            </>
          )}
        </span>
        {extra && (
          <span className="bench-extra">
            <span className="sr-only">{sortName(extra)}: </span>
            {sortedValue(x, extra)}
          </span>
        )}
        <span className="bench-score">
          <i aria-hidden="true">
            <b style={{ width: `${score}%` }} />
          </i>
          <span className="sr-only">Quality: </span>
          <b>{score}</b>
        </span>
      </WarmLink>
      {/* The category's icon, and the way into selecting: the box beside it shows on hover and on the row the card is about, and on every row once one is ticked. */}
      <button
        type="button"
        className="bench-pick"
        role="checkbox"
        aria-checked={on}
        aria-label={`Select ${x.name}`}
        title={categoriesOf(x).map(categoryName).join(", ")}
        data-drag-box
        onClick={(e) => onTick(x.id, e.shiftKey)}
      >
        <span className={`bench-check ${on ? "on" : ""}`} aria-hidden="true">
          {on && <IconCheck size={11} stroke={3} />}
        </span>
        <span className="bench-cat">
          <svg width={17} height={17} aria-hidden="true" focusable="false">
            <use href={`#bd-${CATEGORY_ICON[main] ? main : "other"}`} />
          </svg>
        </span>
      </button>
      <span className="bench-star-cell">
        <BenchmarkStar id={x.id} name={x.name} count={x.stars} />
      </span>
    </li>
  );
});

/** A button and what it opens under it. */
function Pop({
  label,
  face,
  className,
  children,
}: {
  label: string;
  face: ReactNode;
  className: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false),
    root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
        if (!root.current?.contains(e.target as Node)) setOpen(false);
      },
      esc = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          e.preventDefault();
          setOpen(false);
          root.current?.querySelector("button")?.focus();
        }
      };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc, true);
    };
  }, [open]);
  return (
    <div ref={root} className={`bench-drop ${className}`}>
      <button
        type="button"
        className="bench-btn"
        aria-label={label}
        title={className === "bench-more" ? label : undefined}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {face}
      </button>
      {open && <div className="bench-pop">{children(() => setOpen(false))}</div>}
    </div>
  );
}

const ALL = "All categories";
function CategoryIcon({ id }: { id: string }) {
  const I = id === "all" ? IconStack2 : (CATEGORY_ICON[id as Benchmark["category"]] ?? IconDots);
  return <I size={17} stroke={1.5} aria-hidden />;
}

function CategoryMenu({
  now,
  total,
  categories,
  onChange,
}: {
  now: string;
  total: number;
  categories: { id: string; count: number }[];
  onChange: (id: string) => void;
}) {
  const name = (id: string) => (id === "all" ? ALL : categoryName(id));
  return (
    <Pop
      label={`Category: ${name(now)}`}
      className="bench-cats"
      face={
        <>
          <CategoryIcon id={now} />
          <span>{name(now)}</span>
          <IconChevronDown size={14} stroke={1.8} aria-hidden />
        </>
      }
    >
      {(close) =>
        [{ id: "all", count: total }, ...categories].map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={now === c.id}
            title={c.id === "all" ? undefined : categoryBlurb(c.id)}
            onClick={() => {
              onChange(c.id);
              close();
            }}
          >
            <CategoryIcon id={c.id} />
            <span>{name(c.id)}</span>
            <small>{c.count}</small>
          </button>
        ))
      }
    </Pop>
  );
}
