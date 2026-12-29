/**
 * /explore comes from the CDN, so a copy can be older than a page its visitor just published, edited or deleted. The browser remembers when
 * it last did that, and an older copy of Explore is asked for again at an address the CDN has never seen.
 */
const KEY = "priors:published-at";
export function markPublished(now = Date.now()) {
  try {
    localStorage.setItem(KEY, String(now));
  } catch {
    /* storage can be disabled */
  }
}
/** The address to load instead when this copy of Explore predates the visitor's own change, or null. */
export function fresherExplore(here: string, renderedAt: number, mark: string | null): string | null {
  const at = Number(mark);
  if (!mark || !Number.isFinite(at) || at <= renderedAt) return null;
  const url = new URL(here);
  // Already asked for: a clock that runs ahead of the server's must not ask forever.
  if (url.pathname !== "/explore" || url.searchParams.get("v") === mark) return null;
  url.searchParams.set("v", mark);
  return `${url.pathname}${url.search}`;
}
export const publishMark = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
