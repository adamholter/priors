import path from "node:path";
import { renderAsync } from "@resvg/resvg-js";

export const CARD_FONTS = [
  "Newsreader-400.ttf",
  "Inter-400.ttf",
  "Inter-500.ttf",
  "Inter-600.ttf",
  "JetBrainsMono-400.ttf",
  "JetBrainsMono-500.ttf",
  "DMSans-400.ttf",
  "DMSans-500.ttf",
  "Switzer-400.ttf",
  "Switzer-500.ttf",
  "SourceSerif4-400.ttf",
];

/** Drawn on another thread: a card takes 0.2 to 0.3 s, and the server answers others meanwhile. */
export async function rasterize(svg: string, bg: string): Promise<Buffer> {
  const card = await renderAsync(svg, {
    fitTo: { mode: "width", value: 2400 },
    background: bg,
    font: {
      fontFiles: CARD_FONTS.map((f) => path.join(process.cwd(), "src/lib/og-fonts", f)),
      loadSystemFonts: false,
      defaultFontFamily: "Inter",
      sansSerifFamily: "Inter",
      serifFamily: "Newsreader",
      monospaceFamily: "JetBrains Mono",
    },
  });
  return Buffer.from(card.asPng());
}
