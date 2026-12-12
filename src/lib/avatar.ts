/** Shared by the optimizer and share cards. A local or preview build can also display its own uploads. */
export function storageHosts(deployment = process.env.NEXT_PUBLIC_CONVEX_URL) {
  const hosts = new Set(["small-eel-326.convex.cloud"]);
  if (deployment) {
    const url = new URL(deployment);
    if (url.protocol === "https:" && !url.port && !url.username && !url.password) hosts.add(url.hostname);
  }
  return [...hosts];
}

const storage = new Set(storageHosts());
const storagePhoto = (u: URL) => u.protocol === "https:" && !u.username && !u.password && !u.port && !u.search &&
  storage.has(u.hostname) && /^\/api\/storage\/[a-zA-Z0-9_-]+$/.test(u.pathname);

/** The widths `/_next/image` makes (Next's defaults) that a photo is shown at. */
const WIDTHS = [32, 48, 64, 96, 128, 256, 384];

/** Clerk's image host resizes on request; a sign-in photo is otherwise sent at full size for a small circle. Twice the shown size, for sharp screens. An upload stored before
 * uploads were shrunk can be megabytes (one is 2.2 MB, shown at 36px), so those go through the site's own image resizer (`next.config.ts` lists the host). */
export function avatarSrc(url: string, shownPx: number): string {
  try {
    const u = new URL(url);
    if (storagePhoto(u)) return `/_next/image?url=${encodeURIComponent(url)}&w=${WIDTHS.find((w) => w >= shownPx * 2) ?? 384}&q=75`;
    if (u.hostname !== "img.clerk.com") return url;
    u.searchParams.set("width", String(shownPx * 2));
    u.searchParams.set("height", String(shownPx * 2));
    u.searchParams.set("fit", "crop");
    return u.toString();
  } catch { return url; }
}

/** Hosts of Clerk sign-in photos and Google account photos. */
const SIGN_IN_HOSTS = [/^img\.clerk\.com$/, /^images\.clerk\.dev$/, /^lh\d\.googleusercontent\.com$/];

/**
 * A page's photo when the server is to fetch it (share cards draw it with next/og, which downloads the image): https on a known photo
 * host, else nothing. A page owner can set any string as their photo, so without this a card would fetch any address they name.
 */
export function serverAvatar(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return undefined;
    return storagePhoto(u) || SIGN_IN_HOSTS.some((h) => h.test(u.hostname)) ? u.toString() : undefined;
  } catch { return undefined; }
}

/** The size to shrink a photo to: it fits inside `max` and keeps its shape, and a smaller photo stays as it is. */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}
