/** The name a missing model or benchmark address asks for, as a visitor would type it: `/models/kimi-k3.2` is "kimi k3.2". Undefined for any other address. */
export function missingPageSearch(pathname: string | null | undefined): string | undefined {
  const m = /^\/(?:models|benchmarks)\/([^/?#]+)/.exec(pathname ?? "");
  if (!m) return undefined;
  let segment = m[1].slice(0, 200);
  try {
    segment = decodeURIComponent(segment);
  } catch {
    /* a broken escape: read it as written */
  }
  // Letters, digits and the dots and pluses of version names; dashes and underscores are the address's spaces.
  const text = segment
    .replace(/[-_]+/g, " ")
    .replace(/[^\p{L}\p{N}.+ ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60)
    .trim();
  return text || undefined;
}
