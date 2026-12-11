const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9.]+/g, " ").trim();

/** Prepare the catalog once when the palette loads, instead of normalizing every alias per keystroke. */
export function searchNames(...names: (string | undefined)[]) {
  return names.filter((s): s is string => !!s).map((s) => {
    const text = norm(s);
    return { text, compact: text.replace(/ /g, "") };
  });
}

/** A full display name beats an alias, then a full prefix beats scattered words. Keep loose matches last. */
export function siteQuery(query: string) {
  const q = norm(query), words = q.split(" "), joined = words.join("");
  return (names: ReturnType<typeof searchNames>) => {
    if (!q) return 0;
    let best = 0;
    for (const [i, { text, compact }] of names.entries()) {
      if (i === 0 && text === q) return 7;
      if (compact === joined) { best = Math.max(best, i === 0 ? 6 : 5); continue; }
      if (compact.startsWith(joined)) { best = Math.max(best, 4); continue; }
      if (best >= 3 || !words.every((w) => compact.includes(w))) continue;
      best = Math.max(best, text.startsWith(words[0]) ? 3 : ` ${text}`.includes(` ${words[0]}`) ? 2 : 1);
    }
    return best;
  };
}
