const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9.]+/g, " ").trim();

/** Prepare the catalog once when the palette loads, instead of normalizing every alias per keystroke. */
export function searchNames(...names: (string | undefined)[]) {
  return names.filter((s): s is string => !!s).map((s) => {
    const text = norm(s);
    return { text, compact: text.replace(/ /g, "") };
  });
}

/** Edits between two short strings (a swap of neighbours counts as one), stopping early past one. */
export function withinOneEdit(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let prev2: number[] = [], prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], prev2[j - 2] + 1);
    }
    if (Math.min(...row) > 1) return false;
    prev2 = prev; prev = row;
  }
  return prev[b.length] <= 1;
}

/** A typo ("inteli", "genma"), a longer form of a word ("agentic") or a name without its version ("gptsol"). */
function looseWord(w: string, text: string, compact: string) {
  if (!/\d/.test(w) && compact.replace(/[\d.]+/g, "").includes(w)) return true;
  if (w.length < 4) return false;
  return text.split(" ").some((t) => (t.length >= 5 && w.startsWith(t)) || [w.length - 1, w.length, w.length + 1].some((n) => n >= 4 && n <= t.length && withinOneEdit(w, t.slice(0, n))));
}

/**
 * A full display name beats an alias, then a full prefix beats scattered words. Keep loose matches last. `loose` also accepts a word one
 * typo away from a name's word: the palette uses it only when the exact pass finds nothing.
 */
export function siteQuery(query: string, { loose = false } = {}) {
  const q = norm(query), words = q.split(" "), joined = words.join("");
  return (names: ReturnType<typeof searchNames>) => {
    if (!q) return 0;
    let best = 0;
    for (const [i, { text, compact }] of names.entries()) {
      if (i === 0 && text === q) return 7;
      if (compact === joined) { best = Math.max(best, i === 0 ? 6 : 5); continue; }
      if (compact.startsWith(joined)) { best = Math.max(best, 4); continue; }
      if (best >= 3) continue;
      if (words.every((w) => compact.includes(w))) { best = Math.max(best, text.startsWith(words[0]) ? 3 : ` ${text}`.includes(` ${words[0]}`) ? 2 : 1); continue; }
      if (loose && !best && words.every((w) => compact.includes(w) || looseWord(w, text, compact))) best = 0.5;
    }
    return best;
  };
}

// The Russian ЙЦУКЕН keys over QWERTY ones: "куыу" typed on that layout was meant as "rese".
const RU = "йцукенгшщзхъфывапролджэячсмитьбю", EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.";
/** The query as the same keys would type it on a Latin layout, or the query itself when it has no Cyrillic. */
export function latinLayout(query: string) {
  if (!/[а-яё]/i.test(query)) return query;
  return [...query.toLowerCase()].map((c) => (c === "ё" ? "`" : RU.includes(c) ? EN[RU.indexOf(c)] : c)).join("");
}
