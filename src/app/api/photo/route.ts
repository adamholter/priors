import { photoRequest } from "@/lib/avatar";
import { shrinkPhoto } from "@/lib/shrink-photo";

const MAX_BYTES = 8 * 1024 * 1024; // The upload limit in convex/http.ts.
/** A stored file never changes (a new photo gets a new id), so a copy is made once and kept. */
const KEEP = { "Cache-Control": "public, max-age=2592000, immutable", "Vercel-CDN-Cache-Control": "public, max-age=31536000" };

/** A page's uploaded photo at the size it is shown, still moving if it was. `avatarSrc` writes the address; any other is refused. */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams, photo = photoRequest(params);
  // One address per copy, so nobody can fill the cache with the same photo under different ones.
  if (!photo || params.size !== 2) return new Response("Not a stored photo", { status: 400 });
  try {
    const res = await fetch(photo.url, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10_000) });
    if (res.status === 404) return new Response("Not found", { status: 404 });
    if (!res.ok || Number(res.headers.get("content-length")) > MAX_BYTES) throw new Error(`Storage answered ${res.status}`);
    return new Response(await shrinkPhoto(new Uint8Array(await res.arrayBuffer()), photo.width), { headers: { ...KEEP, "Content-Type": "image/webp" } });
  } catch (error) {
    console.error("photo", error instanceof Error ? error.message : error);
    return new Response(null, { status: 307, headers: { Location: photo.whole, "Cache-Control": "public, max-age=60" } });
  }
}
