import type { Read } from "./ask-read";
import { fmtResult } from "./bench-gap";
import { secs } from "./compare-chooser";
import { usd } from "./model-list";
import { headToHead } from "./search-compare";
import { benchmarkOf, type Catalog } from "./search-catalog";
import type { BoardFact } from "./search-facts";
import { metricName, valueOf, type Metric, type SearchModel } from "./search-needs";

/** The numbers and words of the bar's own answers, apart from how they are drawn. */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function dateWords(date: string, year = new Date().getFullYear()): string {
  const [y, m, d] = date.split("-").map(Number);
  return `${MONTHS[m - 1]}${d ? ` ${d}` : ""}${y === year ? "" : `, ${y}`}`;
}
/** One number as the rest of the site writes it. Empty when nobody measured it. */
export function metricText(m: SearchModel, metric: Metric, units = false): string {
  if (metric === "score") return m.score?.toFixed(1) ?? "";
  if (metric === "cost") return m.cost == null ? "" : usd(m.cost);
  if (metric === "speed") return m.speed == null ? "" : `${Math.round(m.speed)}${units ? " tokens/s" : ""}`;
  if (metric === "time") return m.time == null ? "" : secs(m.time);
  if (metric === "date") return m.date ? dateWords(m.date) : "";
  if (metric === "params")
    return m.params == null
      ? ""
      : m.params >= 1000
        ? `${(m.params / 1000).toFixed(1).replace(/\.0$/, "")}T`
        : `${Math.round(m.params)}B`;
  const v = m.cats?.[metric.slice(4)];
  return v == null ? "" : v.toFixed(0);
}
const LOWER = new Set<Metric>(["cost", "time"]);
export const lowerWins = (metric: Metric) => LOWER.has(metric);
export const boardText = (b: BoardFact, v: number) => fmtResult(b.unit, v);
export const ordinal = (n: number) =>
  `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

/** Where one value stands among all of them: its place and how many there are. Ties share the better place. */
export interface Place {
  value: number;
  all: { id: string; value: number }[];
  place: number;
}
export function placeOf(c: Catalog, m: SearchModel, metric: Metric): Place | undefined {
  const value = valueOf(m, metric);
  if (value == null || metric === "date") return undefined;
  const all = c.models.flatMap((x) => {
    const v = x.rank || x.id === m.id ? valueOf(x, metric) : undefined;
    return v == null ? [] : [{ id: x.id, value: v }];
  });
  return { value, all, place: 1 + all.filter((x) => (lowerWins(metric) ? x.value < value : x.value > value)).length };
}
export function boardPlace(c: Catalog, b: BoardFact, id: string): Place | undefined {
  const all = leadersOf(c, b).map((x) => ({ id: x.model.id, value: x.value })),
    value = all.find((x) => x.id === id)?.value ?? c.result(b, id);
  if (value == null) return undefined;
  if (!all.some((x) => x.id === id)) all.push({ id, value });
  return { value, all, place: 1 + all.filter((x) => (b.lower ? x.value < value : x.value > value)).length };
}
/** Today's models on one benchmark, best first. */
export const leadersOf = (c: Catalog, b: BoardFact): { model: SearchModel; value: number }[] =>
  c.models
    .flatMap((model) => {
      const value = model.rank ? c.result(b, model.id) : undefined;
      return value == null ? [] : [{ model, value }];
    })
    .sort((x, y) => (b.lower ? x.value - y.value : y.value - x.value) || x.model.rank! - y.model.rank!);

/** What a two-way comparison shows, the number it was asked about first. */
export interface VersusRow {
  label: string;
  text: string[];
  share: number[];
  /** Which side is better, if either is. */ win?: number;
}
export function versusRows(c: Catalog, a: SearchModel, b: SearchModel, focus?: Metric): VersusRow[] {
  const metrics: Metric[] = [...new Set<Metric>([...(focus ? [focus] : []), "score", "cost", "speed", "time"])];
  const rows = metrics.flatMap((metric): VersusRow[] => {
    const v = [valueOf(a, metric), valueOf(b, metric)];
    if (v[0] == null && v[1] == null) return [];
    if (metric === "date")
      return [{ label: "Released", text: [metricText(a, metric), metricText(b, metric)], share: [0, 0] }];
    const top = Math.max(v[0] ?? 0, v[1] ?? 0) || 1,
      text = [metricText(a, metric), metricText(b, metric)],
      better = (x: number, y: number) => (lowerWins(metric) ? x < y : x > y);
    // Two numbers that read the same are a tie, whatever their last digits say.
    return [
      {
        label: metricName(metric),
        text: text.map((t) => t || "not measured"),
        share: v.map((x) => (x ?? 0) / top),
        ...(v[0] != null && v[1] != null && text[0] !== text[1] ? { win: better(v[0], v[1]) ? 0 : 1 } : {}),
      },
    ];
  });
  const h = headToHead(c, [a.id, b.id]),
    won = [h.wins.get(a.id)!, h.wins.get(b.id)!];
  if (h.shared)
    rows.push({
      label: `Wins on ${h.shared} benchmark${h.shared === 1 ? "" : "s"}`,
      text: won.map(String),
      share: won.map((w) => w / Math.max(...won, 1)),
      ...(won[0] !== won[1] ? { win: won[0] > won[1] ? 0 : 1 } : {}),
    });
  return rows;
}

/** An answer in words: what the agent and the saved PDF read where the bar draws a picture. */
export function wordsFor(read: Read, c: Catalog): string {
  const name = (id: string) => c.byId.get(id)?.name ?? id;
  if (read.kind === "versus")
    return read.ids
      .map((id) => {
        const m = c.byId.get(id)!;
        return `${m.name}: ${facts(m)}`;
      })
      .join("\n");
  if (read.kind === "figure") {
    const m = c.byId.get(read.id)!,
      p = placeOf(c, m, read.metric),
      v = metricText(m, read.metric, true);
    return v
      ? `${m.name}, ${metricName(read.metric).toLowerCase()}: ${v}${p ? ` (${ordinal(p.place)} of ${p.all.length})` : ""}`
      : `Nobody has measured the ${metricName(read.metric).toLowerCase()} of ${m.name}.`;
  }
  if (read.kind === "result") {
    const b = benchmarkOf(c, read.board)!,
      p = boardPlace(c, b.board!, read.id);
    return p
      ? `${name(read.id)} on ${b.name}: ${boardText(b.board!, p.value)} (${ordinal(p.place)} of ${p.all.length})`
      : "";
  }
  if (read.kind === "board") {
    const b = benchmarkOf(c, read.board)!;
    return [
      `${b.name}, best first:`,
      ...leadersOf(c, b.board!)
        .slice(0, 8)
        .map((x) => `- ${x.model.name}: ${boardText(b.board!, x.value)}`),
    ].join("\n");
  }
  if (read.kind === "list")
    return read.answer.rows.length
      ? [
          `${read.answer.rows.length} models fit. ${metricName(read.answer.columns[0])} first:`,
          ...read.answer.rows
            .slice(0, 10)
            .map(
              (m) =>
                `- ${m.name}: ${read.answer.columns.map((k) => `${metricName(k).toLowerCase()} ${metricText(m, k, true) || "not measured"}`).join(", ")}`,
            ),
        ].join("\n")
      : "No model fits all of that.";
  return "";
}
const facts = (m: SearchModel) =>
  (["score", "cost", "speed", "time"] as Metric[])
    .map((k) => `${metricName(k).toLowerCase()} ${metricText(m, k, true) || "not measured"}`)
    .join(", ");
