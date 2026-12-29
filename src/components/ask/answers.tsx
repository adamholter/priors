"use client";
import type { ReactNode } from "react";
import { useLabColor } from "../chart/echarts";
import { LabLogo } from "../LabLogo";
import {
  boardPlace,
  boardText,
  dateWords,
  leadersOf,
  metricText,
  ordinal,
  placeOf,
  versusRows,
  type Place,
} from "@/lib/ask-answers";
import type { Read } from "@/lib/ask-read";
import { age } from "@/lib/model-list";
import { benchmarkOf, type Catalog } from "@/lib/search-catalog";
import { leadsIn } from "@/lib/search-compare";
import { metricName, valueOf, type Answer, type Metric, type SearchModel } from "@/lib/search-needs";

/* The bar's own answers, each small enough to sit above a list of results. The full pages are one Enter away. */

export function Mark({
  catalog,
  lab,
  name,
  size = 18,
}: {
  catalog: Catalog | null;
  lab: string;
  name: string;
  size?: number;
}) {
  return <LabLogo lab={lab} name={name} color={catalog?.colors.get(lab)} size={size} />;
}
const count = (n: number) => `${n} model${n === 1 ? "" : "s"}`;

/** Two models, a row per number, each side's bar growing out from the middle. */
export function Versus({ a, b, focus, catalog }: { a: SearchModel; b: SearchModel; focus?: Metric; catalog: Catalog }) {
  const color = useLabColor(),
    of = (m: SearchModel) => color(m.labId, catalog.colors.get(m.labId)),
    leads = leadsIn([a, b]),
    rows = versusRows(catalog, a, b, focus);
  const strong = [a, b].map((m) => (leads.get(m.id) ?? []).slice(0, 2).join(", "));
  return (
    <div className="ask-versus" role="group" aria-label={`${a.name} against ${b.name}`}>
      <p className="ask-versus-head">
        <span>
          <b title={a.name}>{a.name}</b>
          <Mark catalog={catalog} lab={a.labId} name={a.lab} size={20} />
        </span>
        <i aria-hidden="true">vs</i>
        <span>
          <Mark catalog={catalog} lab={b.labId} name={b.lab} size={20} />
          <b title={b.name}>{b.name}</b>
        </span>
      </p>
      {rows.map((r) => (
        <p key={r.label} className="ask-versus-row">
          <span className="num" data-win={r.win === 0 || undefined}>
            {r.text[0]}
          </span>
          <span className="ask-half" aria-hidden="true">
            <i style={{ width: `${r.share[0] * 100}%`, background: of(a) }} />
          </span>
          <span className="ask-versus-label">{r.label}</span>
          <span className="ask-half" aria-hidden="true">
            <i style={{ width: `${r.share[1] * 100}%`, background: of(b) }} />
          </span>
          <span className="num" data-win={r.win === 1 || undefined}>
            {r.text[1]}
          </span>
        </p>
      ))}
      {(strong[0] || strong[1]) && (
        <p className="ask-versus-row is-words">
          <span>{strong[0]}</span>
          <span className="ask-versus-label">Stronger at</span>
          <span>{strong[1]}</span>
        </p>
      )}
    </div>
  );
}

/** One number, said large, and where it falls among today's models. */
export function Figure({
  m,
  label,
  text,
  place,
  lower,
  fmt,
  catalog,
  note,
}: {
  m: SearchModel;
  label: string;
  text: string;
  place?: Place;
  lower?: boolean;
  fmt: (v: number) => string;
  catalog: Catalog;
  note?: string;
}) {
  const color = useLabColor();
  return (
    <div className="ask-figure">
      <p className="ask-figure-who">
        <Mark catalog={catalog} lab={m.labId} name={m.lab} size={20} />
        <span>{m.name}</span>
      </p>
      <p className="ask-figure-value">
        <b className="num">{text || "Not measured"}</b>
        <span>
          {label}
          {note ? ` · ${note}` : ""}
          {place && place.all.length > 1 ? ` · ${ordinal(place.place)} of ${place.all.length}` : ""}
        </span>
      </p>
      {place && place.all.length > 4 && (
        <Strip place={place} id={m.id} color={color(m.labId, catalog.colors.get(m.labId))} lower={lower} fmt={fmt} />
      )}
    </div>
  );
}
/** Every current model as a dot, better to the right. A range too wide to read evenly is drawn by ratio. */
function Strip({
  place,
  id,
  color,
  lower,
  fmt,
}: {
  place: Place;
  id: string;
  color: string;
  lower?: boolean;
  fmt: (v: number) => string;
}) {
  const values = place.all.map((x) => x.value),
    min = Math.min(...values),
    max = Math.max(...values),
    ratio = min > 0 && max / min > 12;
  const at = (v: number) => {
    const k = max === min ? 0.5 : ratio ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min);
    return `${(lower ? 1 - k : k) * 100}%`;
  };
  return (
    <div className="ask-strip" aria-hidden="true">
      <span className="ask-strip-line">
        {place.all.map((x) => (
          <i key={x.id} style={{ left: at(x.value) }} />
        ))}
        <b style={{ left: at(place.value), background: color }} data-id={id} />
      </span>
      <span className="cap num">{fmt(lower ? max : min)}</span>
      <span className="cap num">{fmt(lower ? min : max)}</span>
    </div>
  );
}

/** A benchmark's best models today. */
export function Leaders({
  board,
  catalog,
  n = 5,
  title = true,
}: {
  board: string;
  catalog: Catalog;
  n?: number;
  title?: boolean;
}) {
  const color = useLabColor(),
    b = benchmarkOf(catalog, board);
  if (!b?.board) return null;
  const rows = leadersOf(catalog, b.board),
    max = Math.max(...rows.map((r) => r.value), 1e-9),
    full = b.board.unit === "percent" && !b.board.lower ? Math.max(100, max) : max;
  if (!rows.length) return title ? <p className="ask-note">No current model has a result on {b.name}.</p> : null;
  return (
    <div className="ask-leaders">
      {title && (
        <p className="ask-leaders-head">
          <b>{b.name}</b>
          <span className="cap">{count(rows.length)}</span>
        </p>
      )}
      {rows.slice(0, n).map(({ model: m, value }, i) => (
        <p key={m.id}>
          <span className="num ask-place">{i + 1}</span>
          <Mark catalog={catalog} lab={m.labId} name={m.lab} size={16} />
          <span className="ask-trunc">{m.name}</span>
          <span className="num">{boardText(b.board!, value)}</span>
          <span className="ask-bar" aria-hidden="true">
            <i
              style={{
                width: `${Math.max(1, (value / full) * 100)}%`,
                background: color(m.labId, catalog.colors.get(m.labId)),
              }}
            />
          </span>
        </p>
      ))}
    </div>
  );
}

/** A model's numbers in one line, under its name. */
export function Facts({ m, catalog }: { m: SearchModel; catalog: Catalog }) {
  const best = (leadsIn([m]).get(m.id) ?? []).slice(0, 2).join(", "),
    metrics: Metric[] = ["score", "cost", "speed", "time"];
  return (
    <dl className="ask-facts">
      {metrics.map((k) => {
        const v = metricText(m, k),
          p = v ? placeOf(catalog, m, k) : undefined;
        return (
          v && (
            <div key={k}>
              <dt>{metricName(k)}</dt>
              <dd className="num">
                {v}
                {p && m.rank && <small>{ordinal(p.place)}</small>}
              </dd>
            </div>
          )
        );
      })}
      {m.date && (
        <div>
          <dt>Released</dt>
          <dd className="num">
            {dateWords(m.date)}
            <small>{age(m.date)}</small>
          </dd>
        </div>
      )}
      {best && (
        <div>
          <dt>Best at</dt>
          <dd>{best}</dd>
        </div>
      )}
    </dl>
  );
}

/** What a full bar stands for: 100 for a score or a standing, else the most of anything on the list. */
const scaleOf = (metric: Metric, answer: Answer) =>
  metric === "score" || metric.startsWith("cat:")
    ? 100
    : Math.max(...[...answer.rows, ...(answer.ref ? [answer.ref] : [])].map((m) => valueOf(m, metric) ?? 0), 1e-9);
const drawn = (metric: Metric) => metric !== "date" && metric !== "params";

/** The columns' names, and under them the model the rest are held against, on the same grid as the rows. */
export function ListHead({ answer, floor, catalog }: { answer: Answer; floor?: number; catalog: Catalog }) {
  const [main, ...rest] = answer.columns;
  return (
    <div className="ask-list-head">
      <div className="ask-cols cap">
        <span className="ask-count">
          {count(answer.rows.length)}
          {floor != null && ` scoring ${Math.round(floor)} or more`}
        </span>
        {rest.map((k, i) => (
          <span key={k} className="ask-num" data-extra={i || undefined}>
            {metricName(k)}
          </span>
        ))}
        <span
          className="ask-main-name"
          title={
            main.startsWith("cat:")
              ? `Average standing on its ${metricName(main).toLowerCase()} benchmarks, 0 to 100`
              : undefined
          }
        >
          {metricName(main)}
        </span>
      </div>
      {answer.ref && (
        <div className="ask-cols ask-ref">
          <ListRow m={answer.ref} answer={answer} catalog={catalog} />
        </div>
      )}
    </div>
  );
}
export function ListRow({ m, answer, catalog }: { m: SearchModel; answer: Answer; catalog: Catalog }) {
  const color = useLabColor(),
    [main, ...rest] = answer.columns,
    max = scaleOf(main, answer),
    v = valueOf(m, main),
    mark = answer.ref && valueOf(answer.ref, main);
  return (
    <>
      <Mark catalog={catalog} lab={m.labId} name={m.lab} />
      <span className="ask-name">
        <span className="ask-trunc" title={m.name}>
          {m.name}
        </span>
        <small>{m.lab}</small>
      </span>
      {rest.map((k, i) => (
        <span key={k} className="num ask-num" data-extra={i || undefined}>
          {metricText(m, k)}
        </span>
      ))}
      <span className="ask-main">
        <span className="num">{metricText(m, main)}</span>
        {drawn(main) && (
          <span className="ask-bar" aria-hidden="true">
            <i
              style={{
                width: `${Math.max(1, Math.min(100, ((v ?? 0) / max) * 100))}%`,
                background: color(m.labId, catalog.colors.get(m.labId)),
              }}
            />
            {mark != null && <b style={{ left: `${Math.min(100, (mark / max) * 100)}%` }} />}
          </span>
        )}
      </span>
    </>
  );
}
/** Three or four models side by side is a list of just those. */
export const listOf = (ids: string[], catalog: Catalog, focus?: Metric): Answer => ({
  rows: ids.flatMap((id) => catalog.byId.get(id) ?? []).sort((a, b) => (a.rank ?? 1e4) - (b.rank ?? 1e4)),
  columns: [...new Set<Metric>([focus ?? "score", "score", "cost", "speed"])].slice(0, 4),
});

/** The drawn part of an answer, when it has one beside its rows. */
export function Card({ read, catalog }: { read: Read; catalog: Catalog }): ReactNode {
  if (read.kind === "versus" && !read.open) {
    const [a, b] = read.ids.map((id) => catalog.byId.get(id)!);
    return read.ids.length === 2 ? (
      <Versus a={a} b={b} focus={read.focus} catalog={catalog} />
    ) : (
      <ListHead answer={listOf(read.ids, catalog, read.focus)} catalog={catalog} />
    );
  }
  if (read.kind === "figure") {
    const m = catalog.byId.get(read.id)!,
      metric = read.metric;
    return (
      <Figure
        m={m}
        catalog={catalog}
        label={
          metric.startsWith("cat:")
            ? `${metricName(metric)}, average standing out of 100`
            : metric === "speed"
              ? "tokens per second"
              : metricName(metric).toLowerCase()
        }
        text={metricText(m, metric)}
        place={placeOf(catalog, m, metric)}
        lower={metric === "cost" || metric === "time"}
        fmt={(v) =>
          metricText(
            { ...m, [metric]: v, ...(metric.startsWith("cat:") ? { cats: { [metric.slice(4)]: v } } : {}) },
            metric,
          )
        }
        note={metric === "date" && m.date ? age(m.date) : undefined}
      />
    );
  }
  if (read.kind === "result") {
    const m = catalog.byId.get(read.id)!,
      b = benchmarkOf(catalog, read.board)!,
      p = boardPlace(catalog, b.board!, m.id);
    return p ? (
      <Figure
        m={m}
        catalog={catalog}
        label={b.name}
        text={boardText(b.board!, p.value)}
        place={p}
        lower={b.board!.lower}
        fmt={(v) => boardText(b.board!, v)}
      />
    ) : null;
  }
  if (read.kind === "board") return <Leaders board={read.board} catalog={catalog} />;
  if (read.kind === "list" && read.answer.rows.length)
    return <ListHead answer={read.answer} floor={read.reading.need.floor?.value} catalog={catalog} />;
  return null;
}
/** An answer whole, as it sits in the conversation. */
export function InlineAnswer({ read, catalog }: { read: Read; catalog: Catalog }) {
  const list =
    read.kind === "list"
      ? read.answer
      : read.kind === "versus" && read.ids.length > 2
        ? listOf(read.ids, catalog, read.focus)
        : undefined;
  return (
    <div className="ask-inline">
      <Card read={read} catalog={catalog} />
      {list &&
        list.rows.slice(0, 8).map((m) => (
          <div key={m.id} className="ask-cols">
            <ListRow m={m} answer={list} catalog={catalog} />
          </div>
        ))}
      {list && !list.rows.length && <p className="ask-note">No model fits all of that.</p>}
    </div>
  );
}
