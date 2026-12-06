/** The widths `/_next/image` makes (Next's defaults) that a photo is shown at. */
const WIDTHS = [32, 48, 64, 96, 128, 256, 384];

/** Clerk's image host resizes on request; a sign-in photo is otherwise sent at full size for a small circle. Twice the shown size, for sharp screens. An upload stored before
 * uploads were shrunk can be megabytes (one is 2.2 MB, shown at 36px), so those go through the site's own image resizer (`next.config.ts` lists the host). */
export function avatarSrc(url: string, shownPx: number): string {
  try {
    const u = new URL(url);
    if (u.hostname.endsWith(".convex.cloud") && u.pathname.startsWith("/api/storage/")) return `/_next/image?url=${encodeURIComponent(url)}&w=${WIDTHS.find((w) => w >= shownPx * 2) ?? 384}&q=75`;
    if (u.hostname !== "img.clerk.com") return url;
    u.searchParams.set("width", String(shownPx * 2));
    u.searchParams.set("height", String(shownPx * 2));
    u.searchParams.set("fit", "crop");
    return u.toString();
  } catch { return url; }
}

/** Hosts a page photo comes from: Clerk sign-in photos, Google account photos and uploads in Convex storage. */
const AVATAR_HOSTS = [/^img\.clerk\.com$/, /^images\.clerk\.dev$/, /^lh\d\.googleusercontent\.com$/, /^[a-z0-9-]+\.convex\.cloud$/];

/**
 * A page's photo when the server is to fetch it (share cards draw it with next/og, which downloads the image): https on a known photo
 * host, else nothing. A page owner can set any string as their photo, so without this a card would fetch any address they name.
 */
export function serverAvatar(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.username && !u.password && !u.port && AVATAR_HOSTS.some((h) => h.test(u.hostname)) ? u.toString() : undefined;
  } catch { return undefined; }
}

/** The size to shrink a photo to: it fits inside `max` and keeps its shape, and a smaller photo stays as it is. */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}
