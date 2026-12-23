import type { ChartSize } from "./palette";

/**
 * Builder chart scale by viewport width. Mirrors the `--t` steps in builder.css: text and ranking rows
 * grow 1.1× from 1280px and 1.2× from 1600px, chart dots a little more, so big screens read as big.
 */
export const BUILDER_SIZES: [number, ChartSize][] = [[0, { mark: 1.15 }], [1280, { text: 1.1, mark: 1.3, height: 1.12, row: 1.1 }], [1600, { text: 1.2, mark: 1.45, height: 1.25, row: 1.2 }]];
/** Plot height before the scale: beside nothing on a laptop, shorter on phones. */
export const PLOT_HEIGHT = { wide: 580, phone: 420 };
