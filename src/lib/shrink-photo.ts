import sharp from "sharp";

/** Every frame's pixels together: about 290 frames of 1280x720. A longer or larger animation shows its first frame. */
const MAX_PIXELS = 268_000_000;

/** A square WebP copy at most `side` pixels wide, cropped to the middle as the page's round frame does. Animation is kept. */
export async function shrinkPhoto(bytes: Uint8Array, side: number): Promise<Uint8Array<ArrayBuffer>> {
  const meta = await sharp(bytes, { limitInputPixels: MAX_PIXELS }).metadata(),
    frames = meta.pages ?? 1;
  const width = meta.width,
    height = meta.pageHeight ?? meta.height,
    size = Math.min(side, width, height);
  const animated = frames > 1 && width * height * frames <= MAX_PIXELS;
  const image = sharp(bytes, { animated, limitInputPixels: MAX_PIXELS }).timeout({ seconds: 10 });
  return new Uint8Array(
    await (animated ? image : image.autoOrient()).resize(size, size, { fit: "cover" }).webp({ quality: 75 }).toBuffer(),
  );
}
