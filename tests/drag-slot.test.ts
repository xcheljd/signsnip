import { describe, expect, it } from "vitest";
import { dropIndex, shiftFor, slotOffset } from "../web/src/rowReorder";

// rows of different heights from y=100: [100,140) [140,200) [200,240) [240,300) [300,340)
const tops = [100, 140, 200, 240, 300];
const bottoms = [140, 200, 240, 300, 340];

describe("slotOffset: the dragged row sits in its gap", () => {
  it("stays put while the drop place is its own", () => {
    expect(slotOffset(tops, bottoms, 2, 2)).toBe(0);
  });
  it("going down, its bottom lines up with where row `to` ended", () => {
    // row 0 (40 px) dropped at 2: rows 1 and 2 move up 40 px, the gap is [200, 240)
    expect(slotOffset(tops, bottoms, 0, 2)).toBe(100);
    expect(tops[0]! + slotOffset(tops, bottoms, 0, 2)).toBe(200);
    // the last place
    expect(bottoms[1]! + slotOffset(tops, bottoms, 1, 4)).toBe(340);
  });
  it("going up, its top lines up with where row `to` started", () => {
    expect(slotOffset(tops, bottoms, 3, 1)).toBe(-100);
    expect(slotOffset(tops, bottoms, 4, 0)).toBe(-200);
  });
  it("never overlaps the rows that moved aside (any from/to)", () => {
    for (let from = 0; from < tops.length; from++) {
      const h = bottoms[from]! - tops[from]!;
      for (let to = 0; to < tops.length; to++) {
        const y0 = tops[from]! + slotOffset(tops, bottoms, from, to), y1 = y0 + h;
        tops.forEach((t, k) => {
          if (k === from) return;
          const s = shiftFor(k, from, to, h);
          const a = t + s, b = bottoms[k]! + s;
          expect(Math.min(y1, b) - Math.max(y0, a)).toBeLessThanOrEqual(0);
        });
      }
    }
  });
  it("doesn't change where the row drops (that is the pointer's job)", () => {
    const mids = tops.map((t, k) => (t + bottoms[k]!) / 2);
    expect(dropIndex(mids, 0, 250)).toBe(2);
    expect(dropIndex(mids, 0, 290)).toBe(3);
  });
});
