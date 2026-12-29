const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9.]+/g, " ")
    .trim();

/** Prepare the catalog once when the palette loads, instead of normalizing every alias per keystroke. */
export function searchNames(...names: (string | undefined)[]) {
  return names
    .filter((s): s is string => !!s)
    .map((s) => {
      const text = norm(s);
      const compact = text.replace(/ /g, "");
      return { text, compact, words: text.split(" "), letters: compact.replace(/[\d.]+/g, "") };
    });
}

type Name = ReturnType<typeof searchNames>[number];

/**
 * Whether two words are at most one slip apart: a letter changed, added, dropped, or swapped with its neighbour. The slip can only be where they
 * first differ, so one pass is enough. The bar asks this for every word of every name on each key, so it must not build an edit table.
 */
export function withinOneEdit(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const same = (x: number, y: number) => a.length - x === b.length - y && a.startsWith(b.slice(y), x);
  if (a.length !== b.length) return a.length > b.length ? same(i + 1, i) : same(i, i + 1);
  return i === a.length || same(i + 1, i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && same(i + 2, i + 2));
}

/** A typo ("inteli", "genma"), a longer form of a word ("agentic") or a name without its version ("gptsol"). */
function looseWord(w: string) {
  const digit = /\d/.test(w),
    seen = new Map<string, boolean>();
  // One slip leaves one of the first two letters where it was or next door: most words end here.
  const near = (t: string) =>
    (t[0] === w[0] || t[1] === w[1] || t[0] === w[1] || t[1] === w[0]) &&
    ((t.length >= 5 && w.startsWith(t)) ||
      [w.length - 1, w.length, w.length + 1].some((n) => n >= 4 && n <= t.length && withinOneEdit(w, t.slice(0, n))));
  return ({ words, letters }: Name) => {
    if (!digit && letters.includes(w)) return true;
    if (w.length < 4) return false;
    // Names share most of their words ("claude", "gpt", "bench"), so each is judged once.
    for (const t of words) {
      let is = seen.get(t);
      if (is === undefined) seen.set(t, (is = near(t)));
      if (is) return true;
    }
    return false;
  };
}
/** The last few words typed keep what they learned: a new letter changes only the word it is in. */
const recent = new Map<string, ReturnType<typeof looseWord>>();
function slackOf(w: string) {
  let slack = recent.get(w);
  if (!slack) {
    if (recent.size >= 24) recent.clear();
    recent.set(w, (slack = looseWord(w)));
  }
  return slack;
}

/**
 * A full display name beats an alias, then a full prefix beats scattered words. Keep loose matches last. `loose` also accepts a word one
 * typo away from a name's word: the palette uses it only when the exact pass finds nothing.
 */
export function siteQuery(query: string, { loose = false } = {}) {
  const q = norm(query),
    words = q.split(" "),
    joined = words.join(""),
    slack = loose ? words.map(slackOf) : [];
  /** Plain loops: this runs for thousands of names several times a key. */
  const inside = (compact: string) => {
    for (const w of words) if (!compact.includes(w)) return false;
    return true;
  };
  const close = (name: Name) => {
    for (let k = 0; k < words.length; k++) if (!name.compact.includes(words[k]) && !slack[k](name)) return false;
    return true;
  };
  return (names: ReturnType<typeof searchNames>) => {
    if (!q) return 0;
    let best = 0;
    for (let i = 0; i < names.length; i++) {
      const name = names[i],
        { text, compact } = name;
      if (i === 0 && text === q) return 7;
      if (compact === joined) {
        best = Math.max(best, i === 0 ? 6 : 5);
        continue;
      }
      if (compact.startsWith(joined)) {
        best = Math.max(best, 4);
        continue;
      }
      if (best >= 3) continue;
      if (inside(compact)) {
        best = Math.max(best, text.startsWith(words[0]) ? 3 : ` ${text}`.includes(` ${words[0]}`) ? 2 : 1);
        continue;
      }
      if (loose && !best && close(name)) best = 0.5;
    }
    return best;
  };
}

// The Russian ЙЦУКЕН keys over QWERTY ones: "куыу" typed on that layout was meant as "rese".
const RU = "йцукенгшщзхъфывапролджэячсмитьбю",
  EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.";
/** The query as the same keys would type it on a Latin layout, or the query itself when it has no Cyrillic. */
export function latinLayout(query: string) {
  if (!/[а-яё]/i.test(query)) return query;
  return [...query.toLowerCase()].map((c) => (c === "ё" ? "`" : RU.includes(c) ? EN[RU.indexOf(c)] : c)).join("");
}
