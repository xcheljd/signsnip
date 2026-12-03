import { describe, expect, it } from "vitest";
import { TYPEAHEAD_MS, isTypeaheadKey, rovingIndex, rovingMove, typeahead, typeaheadIndex } from "../web/src/roving";

describe("rovingMove: which keys move inside a group", () => {
  it("a horizontal group uses Left/Right, a vertical one Up/Down; Home/End in both", () => {
    expect(rovingMove("ArrowRight", "horizontal")).toBe("next");
    expect(rovingMove("ArrowLeft", "horizontal")).toBe("prev");
    expect(rovingMove("ArrowDown", "horizontal")).toBeNull();
    expect(rovingMove("ArrowDown", "vertical")).toBe("next");
    expect(rovingMove("ArrowUp", "vertical")).toBe("prev");
    expect(rovingMove("ArrowRight", "vertical")).toBeNull();
    for (const o of ["horizontal", "vertical"] as const) {
      expect(rovingMove("Home", o)).toBe("first");
      expect(rovingMove("End", o)).toBe("last");
    }
  });
  it("right to left swaps Left and Right; modifier keys are never moves", () => {
    expect(rovingMove("ArrowRight", "horizontal", {}, true)).toBe("prev");
    expect(rovingMove("ArrowLeft", "horizontal", {}, true)).toBe("next");
    expect(rovingMove("ArrowRight", "horizontal", { alt: true })).toBeNull();
    expect(rovingMove("Home", "vertical", { ctrl: true })).toBeNull();
    expect(rovingMove("Tab", "horizontal")).toBeNull();
  });
});

describe("rovingIndex: where a move lands", () => {
  it("steps one item and wraps at the ends when asked", () => {
    expect(rovingIndex(0, "next", 4, { wrap: true })).toBe(1);
    expect(rovingIndex(3, "next", 4, { wrap: true })).toBe(0);
    expect(rovingIndex(0, "prev", 4, { wrap: true })).toBe(3);
  });
  it("without wrap it stays at the ends", () => {
    expect(rovingIndex(3, "next", 4)).toBe(3);
    expect(rovingIndex(0, "prev", 4)).toBe(0);
    expect(rovingIndex(2, "next", 4)).toBe(3);
  });
  it("skips disabled items, also at the ends and when wrapping", () => {
    const off = (i: number) => i === 1 || i === 3;
    expect(rovingIndex(0, "next", 5, { disabled: off })).toBe(2);
    expect(rovingIndex(2, "prev", 5, { disabled: off })).toBe(0);
    expect(rovingIndex(4, "next", 5, { wrap: true, disabled: (i) => i === 0 })).toBe(1);
    expect(rovingIndex(2, "first", 5, { disabled: (i) => i < 2 })).toBe(2);
    expect(rovingIndex(0, "last", 5, { disabled: (i) => i > 2 })).toBe(2);
    // nothing else enabled: stays
    expect(rovingIndex(2, "next", 5, { wrap: true, disabled: (i) => i !== 2 })).toBe(2);
  });
  it("Home/End go to the first/last item", () => {
    expect(rovingIndex(2, "first", 5)).toBe(0);
    expect(rovingIndex(2, "last", 5)).toBe(4);
    expect(rovingIndex(0, "next", 0)).toBe(0);
  });
});

describe("typeahead", () => {
  const names = ["Percent off", "Price", "Bold percent", "Primrose", "price list", "Final sale"];
  it("finds the first name that starts with the typed letters, going round from the focused item", () => {
    expect(typeaheadIndex(names, "pri", 0)).toBe(1);
    expect(typeaheadIndex(names, "pri", 2)).toBe(3);
    expect(typeaheadIndex(names, "fin", 0)).toBe(5);
    expect(typeaheadIndex(names, "bold", 5)).toBe(2);
    expect(typeaheadIndex(names, "zzz", 0)).toBe(-1);
  });
  it("keeps the focused item while a word is being typed, and a repeated letter cycles", () => {
    expect(typeaheadIndex(names, "pri", 1)).toBe(1);
    expect(typeaheadIndex(names, "p", 1)).toBe(3);
    expect(typeaheadIndex(names, "pp", 3)).toBe(4);
    expect(typeaheadIndex(names, "p", 4)).toBe(0);
  });
  it("ignores case and skips disabled items", () => {
    expect(typeaheadIndex(names, "PRICE", 0)).toBe(1);
    expect(typeaheadIndex(names, "pri", 0, (i) => i === 1)).toBe(3);
  });
  it("builds the text from quick keys and starts again after a pause", () => {
    let t = typeahead(null, "P", 0);
    t = typeahead(t, "r", 100);
    t = typeahead(t, "i", 200);
    expect(t.text).toBe("pri");
    expect(typeahead(t, "b", 200 + TYPEAHEAD_MS + 1).text).toBe("b");
  });
  it("only single printable characters count; a space only in the middle of a word", () => {
    expect(isTypeaheadKey("a")).toBe(true);
    expect(isTypeaheadKey("ArrowDown")).toBe(false);
    expect(isTypeaheadKey("a", { ctrl: true })).toBe(false);
    expect(isTypeaheadKey(" ")).toBe(false);
    expect(isTypeaheadKey(" ", {}, true)).toBe(true);
  });
});
