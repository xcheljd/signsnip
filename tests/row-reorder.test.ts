import { describe, expect, it } from "vitest";
import { DRAG_THRESHOLD, dropIndex, edgeSpeed, gripLabel, moveItem, passedThreshold, reorderText, stepIndex } from "../web/src/rowReorder";

// rows 40 px tall from y=100: midpoints 120, 160, 200, 240, 280
const mids = [120, 160, 200, 240, 280];

describe("moveItem", () => {
  it("takes the row out and puts it back at `to`", () => {
    expect(moveItem(["a", "b", "c", "d"], 3, 1)).toEqual(["a", "d", "b", "c"]);
    expect(moveItem(["a", "b", "c", "d"], 0, 3)).toEqual(["b", "c", "d", "a"]);
    expect(moveItem(["a", "b", "c"], 1, 1)).toEqual(["a", "b", "c"]);
  });
  it("row 40 to row 3 in a 45-row batch", () => {
    const rows = Array.from({ length: 45 }, (_, i) => i + 1);
    const out = moveItem(rows, 39, 2);
    expect(out.slice(0, 5)).toEqual([1, 2, 40, 3, 4]);
    expect(out).toHaveLength(45);
    expect(out[39]).toBe(39);
  });
});

describe("dropIndex", () => {
  it("lands before the first other row whose middle is below the pointer", () => {
    expect(dropIndex(mids, 0, 100)).toBe(0); // above everything
    expect(dropIndex(mids, 0, 170)).toBe(1); // past row 2's middle: after it
    expect(dropIndex(mids, 4, 130)).toBe(1); // dragging the last row up past row 1's middle
    expect(dropIndex(mids, 2, 1000)).toBe(4); // below everything: the end
  });
  it("ignores the dragged row's own middle, so a small wiggle stays in place", () => {
    expect(dropIndex(mids, 2, 195)).toBe(2);
    expect(dropIndex(mids, 2, 205)).toBe(2);
    expect(dropIndex(mids, 2, 239)).toBe(2);
    expect(dropIndex(mids, 2, 241)).toBe(3);
  });
});

describe("stepIndex", () => {
  it("moves one place with the up and down arrows, held at either end", () => {
    expect(stepIndex(3, "ArrowUp", 12)).toBe(2);
    expect(stepIndex(3, "ArrowDown", 12)).toBe(4);
    expect(stepIndex(0, "ArrowUp", 12)).toBe(0);
    expect(stepIndex(11, "ArrowDown", 12)).toBe(11);
  });
  it("other keys are not moves", () => {
    expect(stepIndex(3, "ArrowLeft", 12)).toBeNull();
    expect(stepIndex(3, " ", 12)).toBeNull();
  });
});

describe("the drag threshold", () => {
  it("a press becomes a drag after about 3 px", () => {
    expect(DRAG_THRESHOLD).toBe(3);
    expect(passedThreshold(0, 2)).toBe(false);
    expect(passedThreshold(2, 2)).toBe(false);
    expect(passedThreshold(0, 3)).toBe(true);
  });
});

describe("edgeSpeed", () => {
  // visible rows between 60 (under the header) and 800 (above the print bar)
  it("is still away from the edges", () => {
    expect(edgeSpeed(400, 60, 800)).toBe(0);
    expect(edgeSpeed(60 + 56, 60, 800)).toBe(0);
  });
  it("scrolls up near the top and down near the bottom, faster toward the edge, capped", () => {
    expect(edgeSpeed(100, 60, 800)).toBeLessThan(0);
    expect(edgeSpeed(780, 60, 800)).toBeGreaterThan(0);
    expect(Math.abs(edgeSpeed(70, 60, 800))).toBeGreaterThan(Math.abs(edgeSpeed(100, 60, 800)));
    expect(edgeSpeed(-500, 60, 800)).toBe(-24);
    expect(edgeSpeed(5000, 60, 800)).toBe(24);
  });
  it("the two zones never overlap in a short window", () => {
    expect(edgeSpeed(130, 100, 160)).toBe(0); // 60 px tall: zones are 20 px each
  });
});

describe("what a screen reader hears", () => {
  it("says the row and its place in plain words", () => {
    expect(reorderText.pickedUp(5)).toBe("Picked up row 5");
    expect(reorderText.position(5, 3, 12)).toBe("Row 5, position 3 of 12");
    expect(reorderText.moved(5, 2)).toBe("Moved row 5 to position 2");
    expect(reorderText.cancelled()).toBe("Move cancelled");
    expect(gripLabel(7)).toBe("Move row 7");
  });
});
