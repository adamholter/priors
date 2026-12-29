import { describe, expect, it } from "vitest";
import { PLACE_DEFAULT, cleanPlace } from "./canvas-editor";
import { frameSvg } from "../components/chart/export-frame";
import { decodeEditor, encodeEditor } from "./export-editor";

describe("moved image parts", () => {
  it("leaves unmoved parts where they belong when only some were set", () => {
    const place = cleanPlace({
      ...PLACE_DEFAULT,
      ts: 41,
      tx: undefined as unknown as number,
      fy: undefined as unknown as number,
    });
    expect(place).toEqual({ ts: 41 });
    expect(frameSvg(`<svg width="700" height="400"></svg>`, "T", undefined, undefined, { place })).not.toContain("NaN");
  });
  it("survives the link and ignores nonsense", () => {
    const place = { tx: 12.5, ts: 40, pw: -30, fs: 14 };
    expect(decodeEditor(encodeEditor({ w: 800, h: 500, place }))?.place).toEqual(place);
    expect(decodeEditor(encodeEditor({ w: 800, h: 500 }))?.place).toBeUndefined();
    expect(decodeEditor(encodeEditor({ w: 800, h: 500, place: { ts: 9999 } }))?.place?.ts).toBe(120);
  });
});
