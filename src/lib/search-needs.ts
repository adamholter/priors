import { CATEGORIES, categoryName } from "@/data/categories";
import type { ModelFact } from "./search-facts";
import { searchNames, siteQuery } from "./site-search";

/**
 * Reads what a search asks for from plain words ("open coding under $0.10", "cheaper than Opus 5.5", "fastest above 50") and answers it
 * from the ranking. No model reads the query: it is a fixed vocabulary over the site's own numbers, so it answers on every keystroke and
 * a word it does not know is left alone. A model with no measured value for something asked is left out, never guessed.
 */
export type Metric = "score" | "cost" | "speed" | "time" | "date" | "params" | `cat:${string}`;
export interface SearchModel extends ModelFact {
  name: string;
  lab: string;
  labId: string;
  old?: true;
  names: ReturnType<typeof searchNames>;
}
export interface SearchLab {
  id: string;
  names: ReturnType<typeof searchNames>;
}

export interface Bound {
  metric: Metric;
  op: "max" | "min";
  value: number;
  /** Equal does not count: "cheaper than" a model. */ strict?: true;
}
export interface Need {
  labs: string[];
  notLabs: string[];
  open?: boolean;
  cats: string[];
  bounds: Bound[];
  sort?: { metric: Metric; dir: 1 | -1 };
  /** The least that counts for "cheapest", when the query sets none. Said beside the answer. */
  floor?: { metric: Metric; value: number };
  /** Only the first so many. */
  top?: number;
  /** "best value": nothing else is both better and cheaper. */
  value?: true;
  /** The model the others are held against. */
  ref?: string;
  /** Exactly these models ("opus vs astra"). */
  only?: string[];
  /** Words that name models, kept as a filter ("flash under $0.05"). */
  name?: string;
}
export interface Span {
  start: number;
  end: number;
}
export interface Reading {
  need: Need;
  /** The parts of the query that were understood, in order: one per ask, so each can be marked, or taken out, alone. */ spans: Span[];
  /** Words it could not place. Any at all means the query may be asking for more than the ranking can answer. */ rest: string[];
}

/** Words for each category, as people say them. */
const CATEGORY_WORDS: Record<string, string> = {
  coding: "coding|code|coder|programming|software|developers?|swe",
  agentic: "agents?|agentic|computer use|tool use|browsing",
  professional:
    "professional work|professional|office work|office|finance|financial|legal|law|medical|medicine|accounting|business",
  science: "science|scientific|research|physics|biology|chemistry",
  math: "maths?|mathematics",
  reasoning: "reasoning|puzzles?|logic",
  games: "games?|gaming|chess|strategy",
  knowledge: "knowledge|facts|factual|accuracy|accurate|hallucinations?",
  vision: "vision|images?|visual|multimodal|video|charts",
  "long-context": "long context|long documents?|long docs|documents?",
  creative: "writing|creative|design|stories|storytelling|roleplay|front.?end",
  behavior: "behaviou?r|personality|tone|following instructions|instruction following",
  safety: "safety|security|cyber",
  multilingual: "languages?|multilingual|translation",
  preference: "human preference|preference|preferred",
};
const CATEGORY = new RegExp(
  `(?:${Object.entries(CATEGORY_WORDS)
    .map(([id, w]) => `(?<${id.replace("-", "_")}>${w})`)
    .join("|")})(?![\\w])`,
  "y",
);
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH =
  "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const FILLER =
  /^(?:a|an|the|ai|llms?|models?|that|which|is|are|was|for|with|and|but|or|of|at|in|on|to|me|my|show|find|give|list|what|whats|who|i|need|want|get|all|any|per|task|tasks|released|from|by|made|weights?|than|priced?|cost|costs|costing|score|scores|scoring|tokens?|speed|something|one|ones|good|great|really|very|most|do|does|can|it|its|their|out|there|now|today|please)$/;

const OPEN = /(?:open[ -]?(?:source|weights?|models?)|open|downloadable|self.?hosted|local)(?!\w)/y,
  CLOSED = /(?:closed(?:[ -]?(?:source|weights?|models?))?|proprietary)(?!\w)/y;

/** What a comparison word holds a model against, and which side of it to keep. */
const THAN: [RegExp, Metric, "max" | "min"][] = [
  [/(?:cheaper|less expensive)(?!\w)/y, "cost", "max"],
  [/(?:more expensive|pricier)(?!\w)/y, "cost", "min"],
  [/(?:faster|quicker)(?!\w)/y, "speed", "min"],
  [/slower(?!\w)/y, "speed", "max"],
  [/newer(?!\w)/y, "date", "min"],
  [/older(?!\w)/y, "date", "max"],
  [/smaller(?!\w)/y, "params", "max"],
  [/(?:bigger|larger)(?!\w)/y, "params", "min"],
  [/(?:better|smarter|stronger|beats?|beating)(?!\w)/y, "score", "min"],
  [/(?:worse|weaker)(?!\w)/y, "score", "max"],
];
const SORTS: [RegExp, Metric, 1 | -1][] = [
  [/(?:cheapest|least expensive|lowest cost|lowest price|by cost|by price)(?!\w)/y, "cost", 1],
  [/(?:most expensive|priciest)(?!\w)/y, "cost", -1],
  [/(?:fastest|quickest|by speed)(?!\w)/y, "speed", -1],
  [/slowest(?!\w)/y, "speed", 1],
  [/(?:newest|latest|most recent|by date)(?!\w)/y, "date", -1],
  [/oldest(?!\w)/y, "date", 1],
  [/(?:smallest|by size)(?!\w)/y, "params", 1],
  [/(?:biggest|largest)(?!\w)/y, "params", -1],
];
/** "Small" in the sense people run it themselves; "big" is the other end. Parameters, in billions. */
const SMALL = 40,
  BIG = 500;
/** A score this close below another model's still counts as being like it. */
const LIKE = 3;
const DAY = 864e5;
const iso = (t: number) => Number(new Date(t).toISOString().slice(0, 10).replace(/-/g, ""));
/** A release date as a number that sorts and compares. */
export const dateNumber = (d: string) => Number(d.replace(/-/g, ""));

export function valueOf(m: ModelFact, metric: Metric): number | undefined {
  if (metric === "date") return m.date ? dateNumber(m.date) : undefined;
  if (metric.startsWith("cat:")) return m.cats?.[metric.slice(4)];
  return m[metric as "score" | "cost" | "speed" | "time" | "params"];
}

const third = (values: number[], low: boolean) => {
  const s = [...values].sort((a, b) => a - b);
  return s.length ? s[low ? Math.floor(s.length / 3) : Math.ceil((s.length * 2) / 3) - 1] : low ? 0 : Infinity;
};
const currentOf = (models: SearchModel[]) => models.filter((m) => m.rank != null);

/**
 * How well a name fits a model, for picking one: an exact name first, even an old model's, then the current ranking's models, so "astra" is
 * GPT-6.3 Astra and not an unranked model whose name starts with it. The name on screen counts for more than another name it goes by.
 */
export function nameFit(match: ReturnType<typeof siteQuery>, m: Pick<SearchModel, "names" | "rank">): number {
  const s = match(m.names);
  return s >= 5 ? s + 10 : s > 0 ? s + (m.rank ? 5 : 0) + (match(m.names.slice(0, 1)) > 0 ? 1.5 : 0) : 0;
}

const NAMED_KEPT = 500,
  named = new WeakMap<SearchModel[], Map<string, SearchModel | undefined>>();
/** The model a name means: the best fit, the best ranked of equals. Kept: one key asks for the same few words many times, and the next key asks again. */
export function modelNamed(text: string, models: SearchModel[]): SearchModel | undefined {
  let kept = named.get(models);
  if (!kept || kept.size >= NAMED_KEPT) named.set(models, (kept = new Map()));
  if (!kept.has(text)) kept.set(text, findNamed(text, models));
  return kept.get(text);
}
function findNamed(text: string, models: SearchModel[]): SearchModel | undefined {
  if (text.replace(/[^a-z0-9]/gi, "").length < 2) return undefined;
  const match = siteQuery(text);
  let best: SearchModel | undefined,
    top = 0;
  for (const m of models) {
    const fit = nameFit(match, m),
      s = fit && fit - (m.rank ?? 999) / 1000;
    if (s > top && match(m.names) >= 1) {
      top = s;
      best = m;
    }
  }
  return best;
}

/** The longest run of words from here that names a model. */
function modelAt(q: string, at: number, models: SearchModel[]): { model: SearchModel; end: number } | undefined {
  const words = [...q.slice(at).matchAll(/\S+/g)].slice(0, 6);
  for (let n = words.length; n > 0; n--) {
    const last = words[n - 1],
      text = q.slice(at + words[0].index, at + last.index + last[0].length).replace(/[,?!]+$/, "");
    if (FILLER.test(last[0]) || /^(?:cheaper|faster|better|open|closed|under|over|above|below)$/.test(last[0]))
      continue;
    const model = modelNamed(text, models);
    if (model) return { model, end: at + words[0].index + text.length };
  }
}

/** Reads a query. Undefined when it is only a name, or nothing in it is an ask. */
export function readNeed(
  query: string,
  models: SearchModel[],
  labs: SearchLab[],
  now = Date.now(),
): Reading | undefined {
  const q = query.toLowerCase().replace(/[’]/g, "'"),
    trimmed = q.trim();
  if (!trimmed) return undefined;
  const current = currentOf(models);

  // "opus vs astra": those models and no others.
  const sides = [...q.matchAll(/(?:^|\s(?:vs\.?|versus)\s)\s*/g)];
  if (sides.length > 1) {
    const parts = sides
      .map((s, i) => ({ start: s.index + s[0].length, end: sides[i + 1]?.index ?? q.trimEnd().length }))
      .filter((p) => p.end > p.start);
    const found = parts.map((p) => modelNamed(q.slice(p.start, p.end), models));
    const only = [...new Set(found.flatMap((m) => (m ? [m.id] : [])))];
    if (only.length)
      return {
        need: { labs: [], notLabs: [], cats: [], bounds: [], only },
        spans: parts.filter((_, i) => found[i]),
        rest: [],
      };
  }
  // Several words that together name a model are its name, whatever else they could mean: "Inkling 2 Small", "Mistral Large".
  if (/\s/.test(trimmed)) {
    const match = siteQuery(trimmed);
    if (models.some((m) => match(m.names) >= 2)) return undefined;
  }

  const need: Need = { labs: [], notLabs: [], cats: [], bounds: [] },
    spans: Span[] = [],
    left: { text: string; start: number; end: number }[] = [];
  const loose: { metric: Metric; op: "max" | "min" }[] = [];
  let at = 0,
    asks = false,
    alternative = false;
  /** Tries a pattern here; on a match, marks it understood and moves past it. */
  const take = (re: RegExp, ask = true): RegExpExecArray | null => {
    re.lastIndex = at;
    const m = re.exec(q);
    if (!m) return null;
    spans.push({ start: at, end: at + m[0].trimEnd().length });
    at += m[0].length;
    asks ||= ask;
    return m;
  };
  const bound = (metric: Metric, op: "max" | "min", value: number, strict?: true) => {
    need.bounds.push({ metric, op, value, ...(strict ? { strict } : {}) });
  };
  /** A bare number is read for its size: a few dollars, a score out of 100, tokens a second. */
  const amount = (n: number, unit: string | undefined, dollar: boolean, op: "max" | "min") => {
    if (/^(?:c|¢|cents?)$/.test(unit ?? "")) return bound("cost", op, n / 100);
    if (dollar || /^(?:\$|dollars?|bucks|usd)$/.test(unit ?? "")) return bound("cost", op, n);
    if (/^(?:tok|t\/s|tps|tokens)/.test(unit ?? "")) return bound("speed", op, n);
    if (/^b(?:illion)?$/.test(unit ?? "")) return bound("params", op, n);
    const cat = need.cats.at(-1),
      before = spans.at(-2);
    if (
      cat &&
      before &&
      at - before.end < 16 &&
      new RegExp(`^(?:${CATEGORY_WORDS[cat]})$`).test(q.slice(before.start, before.end))
    )
      return bound(`cat:${cat}`, op, n);
    bound(op === "max" && n <= 5 ? "cost" : n > 100 ? "speed" : "score", op, n);
  };
  const versus = (metric: Metric, op: "max" | "min", model: SearchModel) => {
    const v = valueOf(model, metric);
    need.ref = model.id;
    // Held against a model nobody measured for this, nothing can be said to pass.
    bound(metric, op, v ?? (op === "max" ? -Infinity : Infinity), true);
  };
  const UNIT =
    "\\s*(tok(?:ens?)?(?:\\/s| per second| a second)?|t\\/s|tps|b(?:illion)?(?!\\w)|cents?|c(?!\\w)|¢|\\$|dollars?|bucks|usd)?";
  const NUM = "(\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d*\\.?\\d+)",
    num = (s: string) => Number(s.replace(/,/g, ""));
  const MAX = new RegExp(
    `(?:under|below|less than|at most|no more than|up to|max|within|<=?)\\s*(\\$)?\\s*${NUM}${UNIT}(?:\\s*(?:a|per) task)?(?![\\w.])`,
    "y",
  );
  const MIN = new RegExp(`(?:above|over|more than|at least|min|from|>=?)\\s*(\\$)?\\s*${NUM}${UNIT}(?![\\w.])`, "y");

  const NUMBER = new RegExp(`\\s+than\\s+\\$?${NUM}${UNIT}(?![\\w.])`, "y");
  // "from 2026", "newer than March": a day, not an amount or a model.
  const YEAR =
      /(?:released |new |out )?(since|after|from|before|until|in)\s+(20\d\d)(?![\w.,]|\s*(?:tok|t\/s|tps|b\b))/y,
    THAN_DATE = new RegExp(`\\s+than\\s+(?:${MONTH}(?:\\s+(20\\d\\d))?|(20\\d\\d))(?![\\w.])`, "y");
  /** The first day of a month or a year, and of the one after it. A month with no year is its latest. */
  const period = (month: string | undefined, year: string | undefined): [number, number] => {
    if (!month) return [Number(year) * 1e4 + 101, (Number(year) + 1) * 1e4 + 101];
    const m = MONTHS.indexOf(month.slice(0, 3)),
      d = new Date(now),
      y = year ? Number(year) : d.getUTCFullYear() - (m > d.getUTCMonth() ? 1 : 0);
    return [iso(Date.UTC(y, m, 1)), iso(Date.UTC(y, m + 1, 1))];
  };
  const dated = (word: string, [start, next]: [number, number]) => {
    if (/before|until/.test(word)) bound("date", "max", start, true);
    else {
      bound("date", "min", word === "after" ? next : start);
      if (word === "in") bound("date", "max", next, true);
    }
  };

  scan: while (at < q.length) {
    const gap = /[\s,;?!.()]+/y;
    gap.lastIndex = at;
    const skipped = gap.exec(q);
    if (skipped) {
      at += skipped[0].length;
      continue;
    }
    let m: RegExpExecArray | null;
    if ((m = take(YEAR))) {
      dated(m[1], period(undefined, m[2]));
      continue;
    }
    if ((m = take(MAX))) {
      amount(num(m[2]), m[3], !!m[1], "max");
      continue;
    }
    if ((m = take(MIN))) {
      amount(num(m[2]), m[3], !!m[1], "min");
      continue;
    }
    if ((m = take(/\$(\d*\.?\d+)\s*(?:or less|or under|max|tops)?(?![\w.])/y))) {
      bound("cost", "max", Number(m[1]));
      continue;
    }
    if ((m = take(/(\d+(?:\.\d+)?)\s*(?:\+|or (?:more|higher|better|above))(?!\w)/y))) {
      bound(Number(m[1]) > 100 ? "speed" : "score", "min", Number(m[1]));
      continue;
    }

    if (take(/(?:best value|good value|great value|value for money|bang for (?:the|your|my)? ?buck|worth it)(?!\w)/y)) {
      need.value = true;
      continue;
    }
    // "better at math than Opus 5.5" holds the category, not the score.
    const better = /(?:better|stronger|smarter)\s+(?:at|in|for|with)\s+/y;
    better.lastIndex = at;
    if ((m = better.exec(q))) {
      CATEGORY.lastIndex = at + m[0].length;
      const c = CATEGORY.exec(q),
        id =
          c &&
          Object.entries(c.groups!)
            .find(([, v]) => v)?.[0]
            .replace("_", "-");
      if (c && id) {
        const than = /\s+than\s+/y;
        than.lastIndex = CATEGORY.lastIndex;
        const t = than.exec(q),
          ref = t ? modelAt(q, than.lastIndex, models) : undefined,
          end = ref?.end ?? CATEGORY.lastIndex;
        spans.push({ start: at, end });
        at = end;
        asks = true;
        need.cats.push(id);
        if (ref) versus(`cat:${id}`, "min", ref.model);
        continue;
      }
    }
    for (const [re, metric, op] of THAN) {
      const start = at;
      if (!take(re)) continue;
      // A number, not a name: "smaller than 100b", "cheaper than $0.10".
      if (metric === "date" && (m = take(THAN_DATE))) {
        dated(op === "min" ? "after" : "before", period(m[1], m[2] ?? m[3]));
        spans.splice(-2, 2, { start, end: spans.at(-1)!.end });
        continue scan;
      }
      if ((m = take(NUMBER))) {
        const n = num(m[1]);
        bound(metric, op, /^[c¢]/.test(m[2] ?? "") ? n / 100 : n, true);
        spans.splice(-2, 2, { start, end: spans.at(-1)!.end });
        continue scan;
      }
      const than = /\s+(?:than\s+)?/y;
      than.lastIndex = at;
      const t = than.exec(q),
        ref =
          t && (/than/.test(t[0]) || /^beat/.test(q.slice(start, at))) ? modelAt(q, than.lastIndex, models) : undefined;
      if (ref) {
        versus(metric, op, ref.model);
        at = ref.end;
      } else {
        if (t && /than/.test(t[0])) at = than.lastIndex;
        loose.push({ metric, op });
      }
      spans[spans.length - 1].end = q.slice(0, at).trimEnd().length;
      continue scan;
    }
    const like =
      /(?:as (?:good|smart|strong|capable) as|(?:something |models? )?(?:similar|close|equal) to|like|alternatives? to|instead of)\s+/y;
    like.lastIndex = at;
    if ((m = like.exec(q))) {
      const ref = modelAt(q, at + m[0].length, models);
      if (ref) {
        need.ref = ref.model.id;
        if (ref.model.score != null) bound("score", "min", ref.model.score - LIKE);
        spans.push({ start: at, end: ref.end });
        at = ref.end;
        asks = true;
        continue;
      }
    }
    if (take(/(?:alternatives?|replacement)(?!\w)/y)) {
      alternative = true;
      continue;
    }
    for (const [re, metric, dir] of SORTS)
      if (take(re)) {
        need.sort = { metric, dir };
        continue scan;
      }
    if ((m = take(/(?:in the )?top\s+(\d+)(?!\w)/y))) {
      need.top = Number(m[1]);
      continue;
    }
    if (
      take(
        /(?:best|top|smartest|strongest|highest|leading|most (?:capable|intelligent|powerful))(?:\s+(?:at|in|for)(?=\s))?(?!\w)/y,
      )
    ) {
      need.sort ??= { metric: "score", dir: -1 };
      continue;
    }

    if (take(OPEN)) {
      need.open = true;
      continue;
    }
    if (take(CLOSED)) {
      need.open = false;
      continue;
    }
    if (take(/free(?!\w)/y)) {
      bound("cost", "max", 0);
      continue;
    }
    if (take(/(?:cheap|affordable|inexpensive|budget|low[ -]cost)(?!\w)/y)) {
      bound(
        "cost",
        "max",
        third(
          current.flatMap((x) => (x.cost != null ? [x.cost] : [])),
          true,
        ),
      );
      continue;
    }
    if (take(/(?:fast|quick|speedy)(?!\w)/y)) {
      bound(
        "speed",
        "min",
        third(
          current.flatMap((x) => (x.speed != null ? [x.speed] : [])),
          false,
        ),
      );
      continue;
    }
    if (take(/(?:small|tiny|lightweight)(?!\w)/y)) {
      bound("params", "max", SMALL);
      continue;
    }
    if (take(/(?:big|large|huge)(?!\w)/y)) {
      bound("params", "min", BIG);
      continue;
    }

    if (
      (m = take(/(?:new |released |out )?(?:in )?(?:the )?(?:last|past)\s+(\d+)?\s*(day|week|month|year)s?(?!\w)/y))
    ) {
      bound(
        "date",
        "min",
        iso(now - Number(m[1] ?? 1) * { day: 1, week: 7, month: 30.4, year: 365 }[m[2] as "day"] * DAY),
      );
      continue;
    }
    if ((m = take(/(?:new |released |out )?this\s+(week|month|year)(?!\w)/y))) {
      const d = new Date(now);
      bound(
        "date",
        "min",
        m[1] === "week"
          ? iso(now - 7 * DAY)
          : iso(Date.UTC(d.getUTCFullYear(), m[1] === "year" ? 0 : d.getUTCMonth(), 1)),
      );
      continue;
    }
    if (
      (m = take(
        new RegExp(
          `(?:released |new |out )?(since|after|from|before|until|in)\\s+${MONTH}(?:\\s+(20\\d\\d))?(?!\\w)`,
          "y",
        ),
      ))
    ) {
      dated(m[1], period(m[2], m[3]));
      continue;
    }
    if (take(/(?:new|recent)(?!\w)/y)) {
      bound("date", "min", iso(now - 30 * DAY));
      continue;
    }

    CATEGORY.lastIndex = at;
    if ((m = CATEGORY.exec(q))) {
      take(CATEGORY);
      need.cats.push(
        Object.entries(m.groups!)
          .find(([, v]) => v)![0]
          .replace("_", "-"),
      );
      continue;
    }

    const not = /(?:not|no|without|except|excluding|besides|other than)\s+(?:by |from |an? |the |very )?/y;
    not.lastIndex = at;
    const no = not.exec(q),
      from = no ? at + no[0].length : at,
      lab = labAt(q, from, labs);
    if (lab) {
      (no ? need.notLabs : need.labs).push(lab.id);
      spans.push({ start: at, end: lab.end });
      at = lab.end;
      asks ||= !!no;
      continue;
    }
    if (no) {
      const opened = [OPEN, CLOSED].map((re) => {
          re.lastIndex = from;
          return re.exec(q);
        }),
        hit = opened[0] ?? opened[1];
      if (hit) {
        need.open = !opened[0];
        spans.push({ start: at, end: from + hit[0].length });
        at = from + hit[0].length;
        asks = true;
        continue;
      }
      // "not cheap", "not under $1": what follows is left unread, since read on its own it would ask for the opposite.
      const next = [MAX, MIN, /[^\s,;?!()]+/y]
          .map((re) => {
            re.lastIndex = from;
            return re.exec(q);
          })
          .find(Boolean),
        end = from + (next?.[0].length ?? 0);
      left.push({ text: q.slice(at, end).trim(), start: at, end });
      at = Math.max(end, at + 1);
      continue;
    }

    const word = /[^\s,;?!()]+/y;
    word.lastIndex = at;
    const w = word.exec(q)!,
      text = w[0].replace(/[.]+$/, "") || w[0];
    if (!FILLER.test(text)) left.push({ text, start: at, end: at + text.length });
    at += w[0].length;
  }
  if (!asks) return undefined;

  // Words left over: the model a dangling "but cheaper" or "alternative" is about, else a filter on names. If they name nothing they are left alone.
  const text = left.map((w) => w.text).join(" "),
    named = text ? modelNamed(text, models) : undefined;
  if (loose.length || alternative) {
    const ref = need.ref ? models.find((x) => x.id === need.ref) : named;
    if (ref) {
      if (!need.ref) {
        if (ref.score != null && !loose.some((l) => l.metric === "score")) bound("score", "min", ref.score - LIKE);
        spans.push(...runs(left, q));
      }
      for (const l of loose) versus(l.metric, l.op, ref);
      return { need, spans: spans.sort((a, b) => a.start - b.start), rest: [] };
    }
    // Nothing to hold it against yet: "cheaper" alone puts the cheapest first.
    if (loose.length) need.sort ??= { metric: loose[0].metric, dir: loose[0].op === "max" ? 1 : -1 };
  }
  if (text) {
    const match = siteQuery(text);
    // Only words that start one of a name's, and not a letter or two still being typed.
    if (left.every((w) => w.text.length > 2 || /\d/.test(w.text)) && current.some((x) => match(x.names) >= 2)) {
      need.name = text;
      spans.push(...runs(left, q));
    }
  }
  // "Cheapest" with nothing said about how good: free models that can barely do the work are not the answer, so half the best is the least that counts.
  if (
    need.sort?.metric === "cost" &&
    need.sort.dir === 1 &&
    !need.bounds.some((b) => b.metric === "score" || b.metric.startsWith("cat:"))
  ) {
    const by: Metric = need.cats.length ? `cat:${need.cats[0]}` : "score",
      best = Math.max(0, ...current.map((x) => valueOf(x, by) ?? 0));
    need.floor = { metric: by, value: Math.round(best / 2) };
  }
  return { need, spans: spans.sort((a, b) => a.start - b.start), rest: need.name ? [] : left.map((w) => w.text) };
}

/** A lab named here, by any name it goes by. The longest one, so "moonshot ai" is not "moonshot". */
function labAt(q: string, at: number, labs: SearchLab[]): { id: string; end: number } | undefined {
  const words = [...q.slice(at).matchAll(/[^\s,;?!]+/g)].slice(0, 3);
  if (!words.length || words[0].index > 0) return undefined;
  for (let n = words.length; n > 0; n--) {
    const last = words[n - 1],
      end = at + last.index + last[0].length,
      key = q.slice(at, end).replace(/[^a-z0-9]/g, "");
    if (key.length < 2) continue;
    const lab = labs.find((l) => l.names.some((x) => x.compact.replace(/\./g, "") === key));
    if (lab) return { id: lab.id, end };
  }
}

/** Words with only a space between them, as one part. */
function runs(words: Span[], q: string): Span[] {
  const out: Span[] = [];
  for (const { start, end } of words) {
    const last = out.at(-1);
    if (last && !q.slice(last.end, start).trim()) last.end = end;
    else out.push({ start, end });
  }
  return out;
}

export interface Answer {
  rows: SearchModel[];
  /** What the rows are ordered by, then the other numbers worth showing, most relevant first. */
  columns: Metric[];
  ref?: SearchModel;
  /** Nobody has measured this of the model the others are held against, so there is nothing to compare. */
  unmeasured?: Metric;
}

/** The models that fit, best first unless the query says otherwise. */
export function answerNeed(need: Need, models: SearchModel[]): Answer {
  const ref = need.ref ? models.find((m) => m.id === need.ref) : undefined;
  const sort =
    need.sort && !(need.sort.metric === "score" && need.cats.length)
      ? need.sort
      : { metric: (need.cats.length ? `cat:${need.cats[0]}` : "score") as Metric, dir: -1 as const };
  const asked = [
    ...need.cats.map((c): Metric => `cat:${c}`),
    ...need.bounds.map((b) => b.metric),
    ...(need.value ? ["cost" as const] : []),
  ];
  const columns = [...new Set<Metric>([sort.metric, ...asked, "cost", "score"])].slice(
    0,
    Math.max(3, Math.min(4, new Set([sort.metric, ...asked]).size)),
  );
  const order = (a: SearchModel, b: SearchModel) => {
    const x = valueOf(a, sort.metric),
      y = valueOf(b, sort.metric);
    return x == null || y == null
      ? Number(x == null) - Number(y == null) || (a.rank ?? 1e4) - (b.rank ?? 1e4)
      : (x - y) * sort.dir || (a.rank ?? 1e4) - (b.rank ?? 1e4);
  };
  if (need.only)
    return {
      rows: need.only.flatMap((id) => models.find((m) => m.id === id) ?? []).sort(order),
      columns: ["score", "cost", "speed"],
    };
  const name = need.name ? siteQuery(need.name) : undefined;
  let rows = currentOf(models).filter(
    (m) =>
      (!need.labs.length || need.labs.includes(m.labId)) &&
      !need.notLabs.includes(m.labId) &&
      (need.open == null || m.open === need.open) &&
      m.id !== ref?.id &&
      (!name || name(m.names) > 0) &&
      valueOf(m, sort.metric) != null &&
      (!need.floor || (valueOf(m, need.floor.metric) ?? 0) >= need.floor.value) &&
      need.bounds.every((b) => {
        const v = valueOf(m, b.metric);
        return (
          v != null &&
          (b.op === "max" ? (b.strict ? v < b.value : v <= b.value) : b.strict ? v > b.value : v >= b.value)
        );
      }),
  );
  if (need.value) {
    // Cheapest first, each one kept only if it scores more than everything cheaper.
    const by = sort.metric === "cost" ? "score" : sort.metric;
    let best = -Infinity;
    rows = rows
      .filter((m) => m.cost != null)
      .sort((a, b) => a.cost! - b.cost! || (valueOf(b, by) ?? 0) - (valueOf(a, by) ?? 0))
      .filter((m) => {
        const v = valueOf(m, by) ?? -Infinity;
        if (v <= best) return false;
        best = v;
        return true;
      });
  }
  rows.sort(order);
  const unmeasured = ref && need.bounds.find((b) => b.strict && !Number.isFinite(b.value))?.metric;
  return {
    rows: need.top ? rows.slice(0, need.top) : rows,
    columns,
    ...(ref ? { ref } : {}),
    ...(unmeasured ? { unmeasured } : {}),
  };
}

/** When nothing fits: the query with one part taken out, for each part whose loss lets some models through, fewest first. */
export function relaxed(
  query: string,
  reading: Reading,
  models: SearchModel[],
  labs: SearchLab[],
  now = Date.now(),
): { query: string; count: number }[] {
  if (reading.spans.length < 2) return [];
  return reading.spans
    .flatMap(({ start, end }) => {
      const shorter = `${query.slice(0, start)} ${query.slice(end)}`
        .replace(/\s+/g, " ")
        .replace(/^\s*(?:and|but)\s+|\s+(?:and|but)\s*$/g, "")
        .trim();
      const again = shorter && readNeed(shorter, models, labs, now),
        count = again ? answerNeed(again.need, models).rows.length : 0;
      return count ? [{ query: shorter, count }] : [];
    })
    .sort((a, b) => a.count - b.count)
    .slice(0, 3);
}

/** The words this file reads, for spotting a mistyped one (`ask-read.ts`). */
export const ASK_WORDS = [
  ...new Set([
    ...Object.values(CATEGORY_WORDS).join("|").replace(/\?/g, "").split(/[| ]/),
    ..."cheapest cheaper cheap expensive affordable fastest faster quickest quicker slowest slower newest newer latest recent oldest older smallest smaller biggest bigger largest larger better best smarter smartest stronger strongest worse weaker value money above below under over than between without except similar like alternative alternatives open source weights closed proprietary local free month week year since versus compare against price cost speed score released release tokens second task models model benchmark leaderboard".split(
      " ",
    ),
  ]),
].filter((w) => w.length > 2);
export const isFiller = (w: string) => FILLER.test(w);
export const categoryIn = (q: string): string | undefined => {
  for (const [id, w] of Object.entries(CATEGORY_WORDS)) if (new RegExp(`(?:^|\\s)(?:${w})(?:\\s|$)`).test(q)) return id;
};

export const metricName = (m: Metric): string =>
  (
    ({
      score: "Score",
      cost: "Cost per task",
      speed: "Tokens/s",
      time: "Time per task",
      date: "Released",
      params: "Size",
    }) as Record<string, string>
  )[m] ?? categoryName(m.slice(4));

/** The words a half-typed one may become, likeliest first. */
const PHRASES = [
  "like",
  "cheapest",
  "cheaper than",
  "fastest",
  "faster than",
  "best value",
  "best at coding",
  "better than",
  "newest",
  "new this month",
  "open",
  "under $0.10",
  "above 50",
  "as good as",
  ...CATEGORIES.map((c) => c.name.toLowerCase().split(/ [&]/)[0]),
];
/** The rest of the word being typed, when only one of the site's words is likely. Nothing while it could still be a model's name. */
export function completion(query: string, models: SearchModel[]): string {
  // The model being named, unless the query has gone on past it ("like Fable 5.2 but ch").
  const than = /(?:than|as good as|like)\s+((?!.*\s(?:but|and)\s)\S.*)?$/i.exec(query);
  if (than) {
    const typed = (than[1] ?? "").toLowerCase(),
      pool = currentOf(models).sort((a, b) => a.rank! - b.rank!);
    if (!typed) return "";
    return (
      pool
        .find((m) => m.name.toLowerCase().startsWith(typed) && m.name.length > typed.length)
        ?.name.slice(typed.length) ?? ""
    );
  }
  const words = query.toLowerCase().split(" ");
  // Two words first ("new th" is "new this month"), then the last one alone.
  for (const word of [words.slice(-2).join(" "), words.at(-1)!]) {
    if (word.length < 2 || !/^[a-z]/.test(word)) continue;
    if (query.trim().toLowerCase() === word && models.some((m) => m.rank && m.name.toLowerCase().startsWith(word)))
      return "";
    const phrase = PHRASES.find((p) => p.startsWith(word) && p.length > word.length);
    if (phrase) return phrase.slice(word.length);
  }
  return "";
}
