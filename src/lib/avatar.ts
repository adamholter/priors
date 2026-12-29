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
const storagePhoto = (u: URL) =>
  u.protocol === "https:" &&
  !u.port &&
  u.href === u.origin + u.pathname &&
  storage.has(u.hostname) &&
  /^\/api\/storage\/[a-zA-Z0-9_-]+$/.test(u.pathname);

/** The widths a stored photo is made at. */
const WIDTHS = [32, 48, 64, 96, 128, 256, 384];
/** The widths `/_next/image` makes (some of Next's defaults) that a banner is shown at: phones, laptops, and sharp screens (never larger than the upload). */
const BANNER_WIDTHS = [640, 828, 1200, 1920, 3840];
const optimized = (url: string, w: number) => `/_next/image?url=${encodeURIComponent(url)}&w=${w}&q=75`;

const resized = (url: string, w: number) => `/api/photo?url=${encodeURIComponent(url)}&w=${w}`;

/** Clerk's image host resizes on request; a sign-in photo is otherwise sent at full size for a small circle. Twice the shown size, for sharp screens. An upload stored before
 * uploads were shrunk can be megabytes (one is 2.2 MB, shown at 36px), so those come from `/api/photo`, which also shrinks animated photos: Next's resizer passes them on whole. */
export function avatarSrc(url: string, shownPx: number): string {
  try {
    const u = new URL(url);
    if (storagePhoto(u)) return resized(u.href, WIDTHS.find((w) => w >= shownPx * 2) ?? 384);
    if (u.hostname !== "img.clerk.com") return url;
    u.searchParams.set("width", String(shownPx * 2));
    u.searchParams.set("height", String(shownPx * 2));
    u.searchParams.set("fit", "crop");
    return u.toString();
  } catch {
    return url;
  }
}

/** The stored photo and width an `/api/photo` address asks for. Null unless it is written exactly as `avatarSrc` writes it, so a copy has one address and the cache cannot be filled with others. */
export function photoRequest(address: string): { url: string; width: number; whole: string } | null {
  try {
    const { pathname, search, searchParams } = new URL(address),
      photo = new URL(searchParams.get("url") ?? ""),
      url = photo.href,
      width = Number(searchParams.get("w"));
    return WIDTHS.includes(width) && storagePhoto(photo) && pathname + search === resized(url, width)
      ? { url, width, whole: optimized(url, width) }
      : null;
  } catch {
    return null;
  }
}

/** What a page's banner `<img>` loads. An upload is kept up to 2400px wide, so the browser picks the copy that fits the screen (`.page-banner` stops growing at 1440px). */
export function bannerSrc(url: string): { src: string; srcSet?: string; sizes?: string } {
  try {
    if (!storagePhoto(new URL(url))) return { src: url };
  } catch {
    return { src: url };
  }
  return {
    src: optimized(url, 1920),
    srcSet: BANNER_WIDTHS.map((w) => `${optimized(url, w)} ${w}w`).join(", "),
    sizes: "(min-width: 1440px) 1440px, 100vw",
  };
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
  } catch {
    return undefined;
  }
}

/** The size to shrink a photo to: it fits inside `max` and keeps its shape, and a smaller photo stays as it is. */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}
