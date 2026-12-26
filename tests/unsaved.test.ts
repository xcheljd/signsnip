import { describe, expect, it } from "vitest";
import { DEFAULT_TEMPLATES } from "../src/core/template";
import { newestFree, parseDraft } from "../web/src/designer/draftStore";
import { forgetUnsaved, noteUnsaved, unsavedValues } from "../web/src/local/journal";

class FakeStorage {
  m = new Map<string, string>();
  get length() { return this.m.size; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}

describe("journal of edits the database hadn't confirmed", () => {
  it("keeps the newest value per key until it is forgotten, and leaves other entries alone", () => {
    const s = new FakeStorage();
    s.setItem("signsnip.theme", "dark");
    noteUnsaved(s, "rules", { a: 1 }); noteUnsaved(s, "rules", { a: 2 }); noteUnsaved(s, "batches/x", [1]);
    expect(unsavedValues(s)).toEqual([["rules", { a: 2 }], ["batches/x", [1]]]);
    forgetUnsaved(s, "rules");
    expect(unsavedValues(s)).toEqual([["batches/x", [1]]]);
    expect(s.getItem("signsnip.theme")).toBe("dark");
  });
  it("drops a broken entry and survives blocked storage", () => {
    const s = new FakeStorage();
    s.setItem("signsnip.unsaved.batch", "{oops"); noteUnsaved(s, "rules", 1);
    expect(unsavedValues(s)).toEqual([["rules", 1]]);
    expect(s.getItem("signsnip.unsaved.batch")).toBeNull();
    const blocked = new Proxy(s, { get() { throw new Error("blocked"); } });
    expect(() => { noteUnsaved(blocked, "a", 1); forgetUnsaved(blocked, "a"); }).not.toThrow();
    expect(unsavedValues(blocked)).toEqual([]);
  });
});

describe("kept template drafts", () => {
  const t = structuredClone(DEFAULT_TEMPLATES[0]!);
  const text = (at: number, name = t.name) => JSON.stringify({ template: { ...t, name }, base: "b", at });
  it("reads a draft back, also one whose name box is empty; refuses anything that isn't a template", () => {
    expect(parseDraft(text(5))).toMatchObject({ template: { id: t.id, name: t.name }, base: "b", at: 5 });
    expect(parseDraft(text(5, ""))?.template.name).toBe("");
    for (const bad of [null, "", "{", "null", "{}", JSON.stringify({ template: { id: "x" } })]) expect(parseDraft(bad)).toBeNull();
  });
  it("takes the newest draft no open tab is working on", () => {
    const e: [string, string | null][] = [["old", text(1)], ["open", text(9)], ["new", text(5)], ["broken", "{"]];
    expect(newestFree(e, new Set(["open"]))?.key).toBe("new");
    expect(newestFree([["open", text(9)]], new Set(["open"]))).toBeNull();
  });
});
