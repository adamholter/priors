"use client";
/** What someone puts in the bar beside their words: pictures, shrunk here before they are sent, and text files, read as text. */
export interface Attachment {
  id: string;
  name: string;
  kind: "image" | "text";
  /** A picture as a data URL, or the file's text. */ data: string;
  /** A picture small enough to keep with the chat. */ thumb?: string;
}
export const MAX_ATTACHMENTS = 3;
const MAX_SIDE = 1568,
  THUMB = 160,
  TEXT_LIMIT = 12000;
export const ACCEPT = "image/png,image/jpeg,image/webp,image/gif,.csv,.tsv,.json,.md,.txt";

function draw(image: ImageBitmap, side: number, quality: number): string {
  const k = Math.min(1, side / Math.max(image.width, image.height)),
    canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * k));
  canvas.height = Math.max(1, Math.round(image.height * k));
  const ctx = canvas.getContext("2d")!;
  // JPEG has no see-through: a screenshot with one gets white behind it instead of black.
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", quality);
}

export async function readAttachment(file: File): Promise<Attachment | { error: string }> {
  const id = `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 7)}`;
  if (file.type.startsWith("image/")) {
    try {
      const image = await createImageBitmap(file);
      const out = {
        id,
        name: file.name || "Screenshot",
        kind: "image" as const,
        data: draw(image, MAX_SIDE, 0.85),
        thumb: draw(image, THUMB, 0.7),
      };
      image.close();
      // The API takes about 900 KB a picture; a busy screenshot goes smaller to fit.
      return out.data.length < 900_000 ? out : { ...out, data: draw(await createImageBitmap(file), 1100, 0.7) };
    } catch {
      return { error: `${file.name || "That picture"} could not be read.` };
    }
  }
  if (!/\.(?:csv|tsv|json|md|txt)$/i.test(file.name) && !file.type.startsWith("text/"))
    return { error: `${file.name} is not a picture or a text file.` };
  const text = (await file.text()).trim();
  return text
    ? { id, name: file.name, kind: "text", data: text.slice(0, TEXT_LIMIT) }
    : { error: `${file.name} is empty.` };
}
