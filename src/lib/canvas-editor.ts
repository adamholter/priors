import type { ImagePlace } from "../components/chart/export-frame";

/** The moved and resized parts of a screenshot, as the editors keep them. */
export const PLACE_DEFAULT: Required<ImagePlace> = {
  tx: 0,
  ty: 0,
  ts: 24,
  px: 0,
  py: 0,
  pw: 0,
  ph: 0,
  fx: 0,
  fy: 0,
  fs: 11,
};
/** Only what differs from the standard layout, rounded, so an untouched image stores nothing. */
export function cleanPlace(p: Required<ImagePlace>): ImagePlace | undefined {
  // A part nobody moved may arrive unset: it stays at its default rather than becoming nonsense in the export.
  const out: ImagePlace = {};
  for (const k of Object.keys(PLACE_DEFAULT) as (keyof ImagePlace)[]) {
    const v = Math.round(p[k] * 10) / 10;
    if (Number.isFinite(v) && v !== PLACE_DEFAULT[k]) out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}
