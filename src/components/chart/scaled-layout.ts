import { FRAME_H, FRAME_W, TITLE_PITCH, type ImagePlace } from "./export-frame";

/** Words onto two lines as even as they allow, so one short word is never left alone. */
function balance(title: string, width: (line: string) => number): string[] {
  const words = title.split(/\s+/).filter(Boolean);
  let best = [title],
    long = Infinity;
  for (let i = 1; i < words.length; i++) {
    const lines = [words.slice(0, i).join(" "), words.slice(i).join(" ")],
      w = Math.max(...lines.map(width));
    if (w < long) {
      long = w;
      best = lines;
    }
  }
  return best;
}

/**
 * The standard layout of a scaled picture whose plot is `w` by `h`: a title sized to the picture (one line, or two balanced ones),
 * the chart moved down to clear it with the picture's size unchanged, and a footer to match. `measure` is a line's width at a size.
 */
export function scaledLayout(
  w: number,
  h: number,
  text: number,
  title: string,
  measure: (line: string, size: number) => number,
): { heading: string; place: Required<Pick<ImagePlace, "ts" | "py" | "ph" | "fs">> } {
  const u = Math.sqrt((w + FRAME_W) * (h + FRAME_H)) / 720,
    want = Math.round(34 * u * text);
  let ts = want,
    lines = [title];
  while (ts > want * 0.8 && measure(title, ts) > w) ts--;
  if (measure(title, ts) > w)
    for (
      ts = want, lines = balance(title, (l) => measure(l, ts));
      ts > 14 && lines.some((l) => measure(l, ts) > w);
      lines = balance(title, (l) => measure(l, ts))
    )
      ts--;
  const first = 46 + ((ts - 24) * 14) / 24,
    py = Math.round(first + (lines.length - 1) * ts * TITLE_PITCH + Math.max(8, ts * 0.45) - 54);
  return {
    heading: lines.join("\n"),
    place: { ts, py, ph: -py, fs: Math.round(13 * u * Math.min(1.3, Math.max(0.9, text)) * 10) / 10 },
  };
}
