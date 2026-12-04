import { describe, expect, it } from "vitest";
import { PLACE_DEFAULT, cleanPlace } from "./canvas-editor";
import { frameSvg, placeGeometry } from "../components/chart/export-frame";
import { EDITOR_MAX, EDITOR_MIN, decodeEditor, encodeEditor } from "./export-editor";

describe("moved image parts", () => {
  it("leaves unmoved parts where they belong when only some were set", () => {
    const place = cleanPlace({ ...PLACE_DEFAULT, ts: 41, tx: undefined as unknown as number, fy: undefined as unknown as number });
    expect(place).toEqual({ ts: 41 });
    expect(frameSvg(`<svg width="700" height="400"></svg>`, "T", undefined, undefined, { place })).not.toContain("NaN");
  });
  const raw = `<svg width="700" height="400" viewBox="0 0 700 400"><path d="M0 0"/></svg>`;
  it("leaves an untouched image exactly as it was", () => {
    expect(cleanPlace(PLACE_DEFAULT)).toBeUndefined(); expect(frameSvg(raw, "T", undefined, undefined, { place: {} })).toBe(frameSvg(raw, "T"));
    expect(frameSvg(raw, "T")).toContain(`<text x="32" y="46"`); expect(frameSvg(raw, "T")).toContain(`width="764" height="488"`);
  });
  it("draws moved parts where they were put, in an image of the same size", () => {
    const place = { tx: 100, ty: 20, ts: 48, px: 10, py: 30, pw: -50, ph: -40, fx: 200, fy: -8, fs: 16 }, svg = frameSvg(`<svg width="650" height="360" viewBox="0 0 650 360"></svg>`, "T", undefined, undefined, { place });
    expect(svg).toContain(`width="764" height="488"`); expect(svg).toContain(`<svg x="42" y="84"`); expect(svg).toContain(`font-size="48"`); expect(svg).toContain(`<text x="232" y="464"`); expect(placeGeometry(650, 360, place).title.y).toBe(80);
  });
  it("survives the link and ignores nonsense", () => {
    const place = { tx: 12.5, ts: 40, pw: -30, fs: 14 }; expect(decodeEditor(encodeEditor({ w: 800, h: 500, place }))?.place).toEqual(place); expect(decodeEditor(encodeEditor({ w: 800, h: 500 }))?.place).toBeUndefined();
    expect(decodeEditor(encodeEditor({ w: 800, h: 500, place: { ts: 9999 } }))?.place?.ts).toBe(120);
  });
});
