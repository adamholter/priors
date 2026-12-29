import { boardFit, boardOrder, type Catalog, type CatalogBenchmark } from "./search-catalog";
import {
  answerNeed,
  ASK_WORDS,
  categoryIn,
  isFiller,
  modelNamed,
  nameFit,
  readNeed,
  type Answer,
  type Metric,
  type Reading,
  type SearchModel,
  type Span,
} from "./search-needs";
import { searchNames, siteQuery, withinOneEdit } from "./site-search";

/**
 * What the bar does with a query, decided here on every keystroke and without a model: rank the models that fit ("fastest above 50"), hold
 * two together ("opus or astra"), give one number ("how fast is neon"), show a benchmark's leaders, or, when it is a request rather than a
 * search ("why is Gemini so high"), hand it to the agent. A mistyped word is read as the word it is one slip away from.
 */
export type Read = {
  /** The parts understood, as placed in what was typed. */ spans: Span[];
  /** More was asked than the data can answer by itself. */ talk: boolean;
} & (
  | { kind: "none" }
  | { kind: "list"; reading: Reading; answer: Answer }
  | {
      kind: "versus";
      ids: string[];
      /** The number the comparison is about, shown first. */ focus?: Metric;
      /** The second side has yet to be typed. */ open?: true;
    }
  | { kind: "figure"; id: string; metric: Metric }
  | { kind: "result"; id: string; board: string }
  | { kind: "board"; board: string }
);

/* ---------- typing slips ---------- */

const words = (s: string) => s.toLowerCase().match(/[a-z]+/g) ?? [];
const vocabularies = new WeakMap<Catalog, { all: Set<string>; pool: string[] }>();
/** Every word that means something here: the ones the reader knows first, then names, those of ranked models before the rest. */
function vocabulary(c: Catalog) {
  let v = vocabularies.get(c);
  if (!v) {
    const ranked = c.models.filter((m) => m.rank),
      pool = [
        ...ASK_WORDS,
        ...ranked.flatMap((m) => words(m.name)),
        ...c.labs.flatMap((l) => l.names.flatMap((n) => words(n.text))),
        ...c.benchmarks.filter((b) => b.board?.counts).flatMap((b) => words(b.name)),
      ].filter((w) => w.length > 3);
    v = {
      all: new Set([
        ...pool,
        ...c.models.flatMap((m) => m.names.flatMap((n) => words(n.text))),
        ...c.benchmarks.flatMap((b) => b.names.flatMap((n) => words(n.text))),
        ...VERBS,
        ...TALK_WORDS,
      ]),
      pool: [...new Set(pool)],
    };
    vocabularies.set(c, v);
  }
  return v;
}
const VERBS = "hide show only star highlight remove drop add compare rank sort undo open".split(" ");
const TALK_WORDS =
  "why how what which explain should could would tell make build create give weight weigh count chart plot draw graph where when does doing about because think mean means want need care help change set put use using work working more less most much many high low dark light theme here there this that these those them they your mine good great".split(
    " ",
  );
const swapped = (a: string, b: string) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

/** The word this one was meant to be, when it is none we know and one slip (two in a long word) from one we do. */
function meant(w: string, c: Catalog): string | undefined {
  if (w.length < 4) return undefined;
  const { all, pool } = vocabulary(c);
  if (all.has(w) || isFiller(w)) return undefined;
  // Still being typed, or the inside of a joined name ("gptoss").
  for (const x of all) if (x.startsWith(w)) return undefined;
  const near =
    pool.find(
      (x) => (w.length > 4 || x.length !== w.length || swapped(w, x)) && x[0] === w[0] && withinOneEdit(w, x),
    ) ?? pool.find((x) => withinOneEdit(w, x) && (w.length > 4 || swapped(w, x)));
  if (near || w.length < 7) return near;
  return pool.find((x) => x.length > 6 && x[0] === w[0] && twoEdits(w, x));
}
/** One slip away from a word one slip away: enough for "antrophic" and "intelegence". */
function twoEdits(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 2) return false;
  for (let i = 0; i <= Math.min(a.length, b.length); i++)
    if (a[i] !== b[i])
      return (
        withinOneEdit(a.slice(i + 1), b.slice(i + 1)) ||
        withinOneEdit(a.slice(i), b.slice(i + 1)) ||
        withinOneEdit(a.slice(i + 1), b.slice(i))
      );
  return true;
}

/** The query with its slips put right, and where each part of it came from. */
export function repair(query: string, c: Catalog): { text: string; place: (s: Span) => Span; changed: boolean } {
  const parts: { from: number; to: number; at: number; end: number }[] = [];
  let text = "",
    changed = false,
    before = "";
  for (const m of query.matchAll(/\s+|[^\s]+/g)) {
    const raw = m[0],
      at = m.index;
    const put = (s: string, from: number, to: number) => {
      parts.push({ from: text.length, to: text.length + s.length, at: from, end: to });
      text += s;
    };
    if (/^\s/.test(raw)) {
      put(raw, at, at + raw.length);
      continue;
    }
    const low = raw.toLowerCase();
    // "opus5.6", "gpt6.3": the name and its version, joined.
    const joined = /^([a-z]{3,})(\d[\d.]*)([,?!]*)$/.exec(low);
    if (joined && !vocabulary(c).all.has(low)) {
      const name = meant(joined[1], c) ?? joined[1];
      if (vocabulary(c).all.has(name)) {
        put(name, at, at + joined[1].length);
        put(" ", at + joined[1].length, at + joined[1].length);
        put(joined[2] + joined[3], at + joined[1].length, at + raw.length);
        changed = true;
        before = joined[2];
        continue;
      }
    }
    const word = /^([a-z]+)([^a-z]*)$/.exec(low);
    let fix = word ? meant(word[1], c) : undefined;
    if (word && !fix) {
      if (word[1] === "then" && /(?:er|worse|less|more)$/.test(before)) fix = "than";
      else if (/^(?:v|verses|vrs|versu|vss)$/.test(word[1]) && before) fix = "vs";
    }
    if (fix) {
      put(fix + word![2], at, at + raw.length);
      changed = true;
      before = fix;
    } else {
      put(raw, at, at + raw.length);
      before = low;
    }
  }
  const back = (i: number, end: boolean) => {
    const p = parts.find((x) => (end ? i > x.from && i <= x.to : i >= x.from && i < x.to));
    return !p ? (end ? query.length : 0) : p.to - p.from === p.end - p.at ? p.at + i - p.from : end ? p.end : p.at;
  };
  return { text, changed, place: (s) => ({ start: back(s.start, false), end: back(s.end, true) }) };
}

/* ---------- what is being asked ---------- */

const METRIC: [RegExp, Metric][] = [
  [/\b(?:how (?:much|expensive)(?: does| do| is| are)?|what does|pric(?:e|es|ing)|costs?|cost per task)\b/, "cost"],
  [/\b(?:how fast(?: is| are)?|speed|tokens? (?:per|a) second|tok\/s|tps|throughput)\b/, "speed"],
  [/\b(?:how long(?: does| do)?|time per task|minutes per task)\b/, "time"],
  [
    /\b(?:when (?:did|was|is|does)|release[d]?(?: date)?|launch(?:ed)?(?: date)?|come out|came out|how old(?: is)?|age)\b/,
    "date",
  ],
  [/\b(?:how (?:big|large)(?: is| are)?|parameters?|params|size)\b/, "params"],
  [/\b(?:how (?:smart|good)(?: is| are)?|scores?|rank(?:ed|ing)?|intelligence|index)\b/, "score"],
];
/** The number a query is about, and what is left once the words for it are taken out. */
function metricIn(q: string): { metric: Metric; rest: string } | undefined {
  for (const [re, metric] of METRIC) if (re.test(q)) return { metric, rest: tidy(q.replace(new RegExp(re, "g"), " ")) };
}
const tidy = (q: string) =>
  q
    .replace(/[?!,]+/g, " ")
    .replace(/['’]s\b/g, " ")
    .split(/\s+/)
    .filter(
      (w) => w && !(isFiller(w) || /^(?:how|when|much|take|takes|run|task|does|usd|dollars?|per|a|to|use)$/.test(w)),
    )
    .join(" ");

/** The model a phrase names in full: every word of it is part of the name. */
export function exactModel(text: string, c: Catalog): SearchModel | undefined {
  const m = text ? modelNamed(text, c.models) : undefined;
  return m && nameFit(siteQuery(text), m) >= 1 ? m : undefined;
}
/** One side of a comparison: a model, or the best model of the lab it names. */
function side(text: string, c: Catalog): SearchModel | undefined {
  const name = tidy(text);
  if (!name) return undefined;
  const m = exactModel(name, c);
  if (m?.rank) return m;
  const key = name.replace(/[^a-z0-9]/g, ""),
    lab = c.labs.find((l) => l.names.some((n) => n.compact === key));
  return (lab && c.models.filter((x) => x.labId === lab.id && x.rank).sort((a, b) => a.rank! - b.rank!)[0]) ?? m;
}

const VS = /\s+(?:vs\.?|versus|against|compared? (?:to|with))(?:\s+|$)/;
const LOOSE = /\s*(?:,|&|\/|\s(?:or|and|with|to|than|vs\.?|versus|against)\s)\s*/;
function versus(q: string, c: Catalog): { ids: string[]; focus?: Metric; open?: true } | undefined {
  let text = q.trim().replace(/[?!.]+$/, ""),
    said = VS.test(`${text} `);
  const lead =
    /^(?:compare|comparing|comparison (?:of|between)|(?:what(?:'s| is) the )?diff(?:erence)?s? between|which is (?:better|best|faster|cheaper|smarter)[,:]?|is)\s+/.exec(
      text,
    );
  if (lead && !/^is\s/.test(lead[0])) {
    text = text.slice(lead[0].length);
    said = true;
  } else if (/^is\s.+\s(?:better|faster|cheaper|smarter)\s+than\s/.test(text)) {
    text = text.slice(3).replace(/\s+(better|faster|cheaper|smarter)\s+than\s+/, " vs ");
    said = true;
  }
  // "... for coding", "... on price": what the comparison is about.
  let focus: Metric | undefined;
  const about = /\s+(?:for|on|at|in|by)\s+([a-z /&-]+)$/.exec(text),
    tail = about?.[1] ?? (said ? /\s+([a-z]+(?: per [a-z]+)?)$/.exec(text)?.[1] : undefined);
  if (tail && !exactModel(tail, c)) {
    const cat = categoryIn(tail),
      metric = cat ? (`cat:${cat}` as Metric) : metricIn(tail)?.metric;
    if (metric) {
      focus = metric;
      text = text.slice(0, text.length - (about ? about[0].length : tail.length + 1));
    }
  }
  const open = /\s+(?:vs\.?|versus|against)\s*$/.test(`${text} `) && said;
  const parts = text
    .split(said ? new RegExp(`${VS.source}|${LOOSE.source}`) : LOOSE)
    .map((p) => p?.trim())
    .filter(Boolean);
  if (parts.length > 5) return undefined;
  if (parts.length < 2) {
    if (said && open) {
      const m = side(parts[0] ?? "", c);
      return m ? { ids: [m.id], open: true } : undefined;
    }
    if (said || lead) {
      /* "compare opus astra" */
    } else if (text.split(/\s+/).length < 2 || text.split(/\s+/).length > 6) return undefined;
    // Two names and nothing between them: "opus astra", "opus 5.6 sonnet 5.6".
    const w = text.split(/\s+/);
    if (exactModel(text, c)) return undefined;
    for (let i = 1; i < w.length; i++) {
      const a = exactModel(w.slice(0, i).join(" "), c),
        b = exactModel(w.slice(i).join(" "), c);
      if (a?.rank && b?.rank && a.id !== b.id && w[0].length > 2 && w[i].length > 2)
        return { ids: [a.id, b.id], ...(focus ? { focus } : {}) };
    }
    return undefined;
  }
  const found = parts.map((p) => side(p, c));
  // "opus vs a": the second name is still being typed.
  if (said && found[0] && parts.length === 2 && !found[1])
    return parts[1].length < 3 ? { ids: [found[0].id], open: true } : undefined;
  if (found.some((m) => !m)) return undefined;
  const ids = [...new Set(found.map((m) => m!.id))];
  return ids.length > 1 ? { ids: ids.slice(0, 4), ...(focus ? { focus } : {}) } : undefined;
}

export const boardNamed = (text: string, c: Catalog, least = 2): CatalogBenchmark | undefined => {
  if (text.replace(/[^a-z0-9]/g, "").length < 3) return undefined;
  const match = siteQuery(text);
  return c.benchmarks
    .map((b) => [b, b.board ? boardFit(match, b) : 0] as const)
    .filter(([, s]) => s >= least)
    .sort((a, b) => b[1] - a[1] || boardOrder(a[0], b[0]))[0]?.[0];
};

/** "opus frontiercode", "how does astra do on gpqa": one model's result on one benchmark. */
function result(q: string, c: Catalog): { id: string; board: string } | undefined {
  const w = tidy(
    q.replace(/\b(?:how (?:does|do|did|is|are)|doing|performs?|scores?|results?|perform(?:ance)?|do|did)\b/g, " "),
  )
    .split(" ")
    .filter(Boolean);
  if (w.length < 2 || w.length > 7) return undefined;
  for (let i = 1; i < w.length; i++)
    for (const [a, b] of [
      [w.slice(0, i), w.slice(i)],
      [w.slice(i), w.slice(0, i)],
    ]) {
      const m = exactModel(a.join(" "), c),
        board = m?.rank ? boardNamed(b.join(" "), c) : undefined;
      if (m && board && a[0].length > 2 && c.result(board.board!, m.id) != null) return { id: m.id, board: board.id };
    }
}

/** "who leads frontiercode", "best model on gpqa", "terminal bench leaderboard". */
function leaders(q: string, c: Catalog): string | undefined {
  const re =
    /\b(?:who(?:'s| is)?|leads?|leading|leaders?|leaderboard|winning|wins|tops?|best|first|highest|results?|ranking|scores?)\b/g;
  if (!re.test(q)) return undefined;
  const name = tidy(q.replace(re, " "));
  return name && !categoryIn(name) ? boardNamed(name, c)?.id : undefined;
}

/** A request, by how it starts: it wants something explained, made or changed. */
const TALK =
  /^(?:why|explain|how (?:come|do|does|can|should|would|is it|are)|what (?:if|happens|would|should|do|does|did|makes|are|is|about|kind)|should|could|can|would|do|does|did|is|are|if|tell|give me|make|build|create|generate|write|summari[sz]e|weigh|weight|increase|decrease|raise|lower|boost|chart|plot|draw|graph|move|put|set|change|switch|use|help|i(?:'m| am| want| need| mostly| care| think| use| work|'d)|my|we|there|it|but|also|then|and)\b/;

/** The query, read. */
export function readAsk(query: string, c: Catalog, now = Date.now()): Read {
  const fixed = repair(query, c),
    q = fixed.text.toLowerCase().replace(/[’]/g, "'"),
    text = q.trim(),
    whole: Span[] = [{ start: query.length - query.trimStart().length, end: query.trimEnd().length }];
  if (!text) return { kind: "none", spans: [], talk: false };
  const starts = TALK.test(text),
    long = text.split(/\s+/).length;
  // "cheaper opus": the "than" is understood.
  const than = /^(cheaper|faster|smarter|better|newer)\s+(?!than\b)(.+)$/.exec(text);
  if (than && exactModel(than[2], c)) return { ...readAsk(`${than[1]} than ${than[2]}`, c, now), spans: whole };
  const vs = versus(text, c);
  // "Compare opus and astra on long tool loops": more than names and a number, so the agent has something to add.
  if (vs) return { kind: "versus", ...vs, spans: whole, talk: false };
  // A name is a name before anything else it could mean.
  const match = siteQuery(text);
  if (long > 1 && c.models.some((m) => match(m.names) >= 3)) return { kind: "none", spans: [], talk: false };
  const number = metricIn(text),
    about = number && exactModel(number.rest, c);
  if (about && number!.rest) return { kind: "figure", id: about.id, metric: number!.metric, spans: whole, talk: false };
  const cat = long < 7 ? categoryIn(text) : undefined,
    of = cat
      ? exactModel(
          tidy(
            text
              .split(" ")
              .filter((w) => categoryIn(w) !== cat && !/^(?:how|good|does|do|is|are|at|in|on|for)$/.test(w))
              .join(" "),
          ),
          c,
        )
      : undefined;
  if (of?.rank) return { kind: "figure", id: of.id, metric: `cat:${cat}`, spans: whole, talk: false };
  const reading = readNeed(q, c.models, c.labs, now);
  // "frontier code" is a benchmark before it is "code" and a word left over.
  if (reading?.rest.length && boardNamed(text, c, 3)) return { kind: "none", spans: [], talk: false };
  const one = result(text, c);
  if (one && (!reading || reading.rest.length)) return { kind: "result", ...one, spans: whole, talk: false };
  const lead = !reading || reading.rest.length ? leaders(text, c) : undefined;
  if (lead) return { kind: "board", board: lead, spans: whole, talk: false };
  if (reading) {
    // Words nobody placed: a couple beside a search is noise, but a sentence that opens like a request is one.
    const talk = reading.rest.length > 0 && (starts || /\?$/.test(text) || (long > 6 && reading.rest.length > 2));
    return {
      kind: "list",
      reading: { ...reading, spans: reading.spans.map(fixed.place) },
      answer: answerNeed(reading.need, c.models),
      spans: reading.spans.map(fixed.place),
      talk,
    };
  }
  return { kind: "none", spans: [], talk: (starts && long > 1) || (/\?$/.test(text) && long > 2) || long > 6 };
}

/** What the name search should look for: the query with its slips put right. */
export const repaired = (query: string, c: Catalog) => repair(query, c).text;
export { searchNames };
