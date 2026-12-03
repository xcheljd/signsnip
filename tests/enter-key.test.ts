import { describe, expect, it } from "vitest";
import { enterToAct, isComposing } from "../web/src/enterKey";

describe("enterToAct (IME-safe Enter)", () => {
  it("a plain Enter acts", () => {
    expect(enterToAct({ key: "Enter", keyCode: 13 })).toBe(true);
    expect(enterToAct({ key: "Enter", keyCode: 13, nativeEvent: { isComposing: false } })).toBe(true);
  });
  it("the Enter that confirms an IME composition doesn't", () => {
    expect(enterToAct({ key: "Enter", nativeEvent: { isComposing: true } })).toBe(false); // a React event
    expect(enterToAct({ key: "Enter", isComposing: true })).toBe(false); // a DOM event
    expect(enterToAct({ key: "Enter", keyCode: 229 })).toBe(false); // Safari: isComposing already false
  });
  it("other keys never act", () => {
    expect(enterToAct({ key: "a" })).toBe(false);
    expect(enterToAct({ key: "Escape", keyCode: 27 })).toBe(false);
  });
  it("isComposing reads either flag or keyCode 229", () => {
    expect(isComposing({ key: "Process", keyCode: 229 })).toBe(true);
    expect(isComposing({ key: "Enter" })).toBe(false);
  });
});
