import { describe, expect, it } from "vitest";
import { moveItem, shiftFor } from "../web/src/rowReorder";
import { barsNeeded, rowsThatMove, transitionAllowed } from "../web/src/viewTransition";

describe("barsNeeded: when the sticky bars are captured above moving rows", () => {
  const box = (top: number, bottom: number) => ({ top, bottom, left: 0, right: 1000 });
  const header = box(0, 57), printBar = box(740, 800);
  it("a swap of two rows clear of every bar: not needed", () => {
    expect(barsNeeded([box(300, 345), box(345, 390)], [header, printBar], true)).toBe(false);
  });
  it("a swap where a row touches a bar (half under the header, or the print bar): needed", () => {
    expect(barsNeeded([box(40, 85), box(85, 130)], [header, printBar], true)).toBe(true);
    expect(barsNeeded([box(700, 745), box(655, 700)], [header, printBar], true)).toBe(true);
  });
  it("anything but a swap (a long move, an add, a remove): always needed", () => {
    expect(barsNeeded([box(300, 345)], [header, printBar], false)).toBe(true);
    expect(barsNeeded([], [header], false)).toBe(true);
  });
  it("rows side by side with a bar but not under it don't count", () => {
    expect(barsNeeded([box(300, 345), box(345, 390)], [{ top: 300, bottom: 400, left: 1000, right: 1200 }], true)).toBe(false);
  });
});

describe("shiftFor: rows a dragged row passes move aside by its height", () => {
  const H = 45;
  const shifts = (n: number, from: number, to: number) => Array.from({ length: n }, (_, k) => shiftFor(k, from, to, H));
  it("dragging down: the rows after it up to the target move up", () => {
    expect(shifts(6, 1, 4)).toEqual([0, 0, -H, -H, -H, 0]);
  });
  it("dragging up: the rows from the target to it move down", () => {
    expect(shifts(6, 4, 1)).toEqual([0, H, H, H, 0, 0]);
  });
  it("back at its own place nothing moves; the dragged row itself is never shifted", () => {
    expect(shifts(6, 3, 3)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(shiftFor(2, 2, 5, H)).toBe(0);
  });
  it("the gap opens exactly where moveItem puts the row", () => {
    // layout tops of 6 equal rows; after shifting, the free slot must be the dropped row's new index
    for (const [from, to] of [[1, 4], [4, 1], [0, 5], [5, 0], [2, 3]] as const) {
      const tops = Array.from({ length: 6 }, (_, k) => k * H + shiftFor(k, from, to, H));
      const taken = new Set(tops.filter((_, k) => k !== from));
      const free = Array.from({ length: 6 }, (_, k) => k * H).filter((t) => !taken.has(t));
      expect(free).toEqual([to * H]);
      expect(moveItem([0, 1, 2, 3, 4, 5], from, to).indexOf(from)).toBe(to);
    }
  });
});

describe("rowsThatMove: which rows take part in the transition", () => {
  it("a move: the rows between the two places", () => {
    expect(rowsThatMove(["a", "b", "c", "d", "e"], ["a", "d", "b", "c", "e"]).sort()).toEqual(["b", "c", "d"]);
  });
  it("a remove: the removed row and every row after it", () => {
    expect(rowsThatMove(["a", "b", "c", "d"], ["a", "c", "d"]).sort()).toEqual(["b", "c", "d"]);
  });
  it("an add at the end: only the new row", () => {
    expect(rowsThatMove(["a", "b"], ["a", "b", "n"])).toEqual(["n"]);
  });
  it("nothing moved: no rows", () => {
    expect(rowsThatMove(["a", "b"], ["a", "b"])).toEqual([]);
  });
});

describe("transitionAllowed: when rows may slide", () => {
  it("only with the API, without reduced motion, in a visible tab", () => {
    expect(transitionAllowed({ supported: true, reducedMotion: false, hidden: false })).toBe(true);
    expect(transitionAllowed({ supported: false, reducedMotion: false, hidden: false })).toBe(false);
    expect(transitionAllowed({ supported: true, reducedMotion: true, hidden: false })).toBe(false);
    expect(transitionAllowed({ supported: true, reducedMotion: false, hidden: true })).toBe(false);
  });
});
