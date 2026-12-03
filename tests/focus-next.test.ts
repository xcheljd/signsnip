import { describe, expect, it } from "vitest";
import { firstRemoved, focusAfterRemoval } from "../web/src/focusNext";

const list = ["a", "b", "c", "d", "e"];

describe("focusAfterRemoval", () => {
  it("goes to the next item that is still there", () => {
    expect(focusAfterRemoval(list, ["b"], "b")).toBe("c");
  });
  it("skips the others removed with it (a bulk removal)", () => {
    expect(focusAfterRemoval(list, ["b", "c", "e"], "b")).toBe("d");
  });
  it("goes back to the one before when nothing follows", () => {
    expect(focusAfterRemoval(list, ["e"], "e")).toBe("d");
    expect(focusAfterRemoval(list, ["d", "e"], "d")).toBe("c");
  });
  it("is null when nothing is left (the caller's heading or input takes it)", () => {
    expect(focusAfterRemoval(["a"], ["a"], "a")).toBeNull();
    expect(focusAfterRemoval(list, list, "c")).toBeNull();
  });
  it("counts the anchor as removed even when the list doesn't say so", () => {
    expect(focusAfterRemoval(list, [], "c")).toBe("d");
  });
  it("an anchor that wasn't in the list: the first item left", () => {
    expect(focusAfterRemoval(list, ["a"], "zz")).toBe("b");
  });
});

describe("firstRemoved", () => {
  it("is the first removed item in list order, not in the order they were picked", () => {
    expect(firstRemoved(list, ["d", "b"])).toBe("b");
    expect(firstRemoved(list, ["x"])).toBeNull();
  });
});
