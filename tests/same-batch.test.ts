import { describe, expect, it } from "vitest";
import { DEFAULT_OPTIONS, type Batch, type Sign } from "../src/core/types";
import { sameBatch } from "../web/src/sameBatch";

const s = { id: "a", brandId: "northwind", kind: "percent", prefix: "SELECT", collection: "Harbor", percent: 50, offLabel: "OFF*", priceLabel: "", footer: "*MSRP", copies: 1 } as Sign;
const batch = (o: Partial<Sign> = {}): Batch => ({ items: [{ ...s, ...o }], options: DEFAULT_OPTIONS });

describe("sameBatch (undo is cleared only by a real change from another window)", () => {
  it("ignores key order, defaults and empty optional fields", () => {
    const { options, items } = batch({ price: undefined });
    const back = { options, items: items.map((i) => Object.fromEntries(Object.entries(i).reverse())) } as unknown as Batch;
    expect(sameBatch(batch(), back)).toBe(true);
    const { priceLabel: _p, ...noLabel } = s;
    expect(sameBatch(batch(), { items: [noLabel as Sign], options: DEFAULT_OPTIONS })).toBe(true);
  });
  it("sees a changed, added or moved sign and changed options", () => {
    expect(sameBatch(batch(), batch({ percent: 40 }))).toBe(false);
    expect(sameBatch(batch(), { ...batch(), items: [...batch().items, { ...s, id: "b" }] })).toBe(false);
    expect(sameBatch(batch(), { ...batch(), options: { ...DEFAULT_OPTIONS, cutMarks: !DEFAULT_OPTIONS.cutMarks } })).toBe(false);
  });
});
