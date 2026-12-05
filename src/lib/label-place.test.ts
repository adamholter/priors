import { describe, expect, it } from "vitest";
import { placeLabels, slotMemory, type Want } from "./label-place";

const bounds = { x: 0, y: 0, w: 300, h: 200 };
const want = (id: string, x: number, y: number): Want => ({ id, x, y, r: 8, w: 70, h: 16 });
const boxes = (wants: Want[], out: ReturnType<typeof placeLabels>) => wants.flatMap((w) => { const p = out.get(w.id); return p ? [{ x: p.x, y: p.y, w: w.w, h: w.h }] : []; });

describe("placeLabels", () => {
  const wants = [want("a", 150, 100), want("b", 160, 104), want("c", 140, 92), want("edge", 296, 4)];
  const out = placeLabels(wants, wants, [{ x: 0, y: 180, w: 300, h: 20 }], bounds);
  it("keeps every placed name inside the frame, off fixed boxes and off other names", () => {
    const all = boxes(wants, out);
    expect(all.length).toBeGreaterThanOrEqual(3);
    for (const a of all) { expect(a.x).toBeGreaterThanOrEqual(0); expect(a.x + a.w).toBeLessThanOrEqual(300); expect(a.y).toBeGreaterThanOrEqual(0); expect(a.y + a.h).toBeLessThanOrEqual(180); }
    for (const a of all) for (const b of all) if (a !== b) expect(a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y).toBe(false);
  });
  it("tries the spot a name had last time first", () => {
    const memory = slotMemory(), one = [want("a", 150, 100)];
    memory.set("a", 1);
    expect(placeLabels(one, one, [], bounds, memory).get("a")!.slot).toBe(1);
  });
});
