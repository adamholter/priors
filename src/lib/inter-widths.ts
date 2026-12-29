/** Inter Regular's letter widths, space to tilde, in thousandths of the font size (from og-fonts/Inter-400.ttf). */
const WIDTHS = [
  281, 288, 466, 633, 642, 982, 644, 300, 365, 365, 501, 662, 288, 460, 288, 360, 631, 407, 610, 618, 646, 593, 620,
  566, 619, 620, 288, 302, 662, 662, 662, 511, 966, 690, 654, 730, 722, 601, 590, 746, 743, 269, 571, 672, 565, 903,
  753, 765, 639, 765, 644, 642, 646, 744, 690, 985, 682, 679, 629, 365, 360, 365, 471, 456, 323, 562, 612, 571, 612,
  583, 370, 613, 591, 242, 242, 549, 242, 876, 591, 600, 612, 612, 376, 528, 327, 591, 562, 818, 546, 562, 552, 426,
  333, 426, 662,
];

/** A name's width where there is no canvas to measure it: the server places a chart's names as the page does. */
export const interWidth = (text: string, px: number) =>
  ([...text].reduce((sum, c) => sum + (WIDTHS[c.charCodeAt(0) - 32] ?? (c > "\u2e80" ? 1150 : 600)), 0) * px) / 1000;

/** ECharts' text measuring on the server. Its own counts a monospace letter as a full em, not 0.6, which pushed the plot right of
 * where the page draws it. It takes a line's height from the width of one Chinese character. */
export const measureText = (text: string, font = "") => {
  const px = Number(/([\d.]+)px/.exec(font)?.[1] ?? 12),
    wide = /[\u2e80-\uffff]/.test(text);
  return { width: /mono/i.test(font) && !wide ? text.length * px * 0.6 : interWidth(text, px) };
};
