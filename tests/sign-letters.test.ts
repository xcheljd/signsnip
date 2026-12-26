import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildSign } from "../src/core/batch";
import { printable } from "../src/core/layout";
import { checkSigns, renderPdf, setFontSource, unprintable, type FontSource } from "../src/core/pdf";
import { listTemplates, saveTemplate } from "../src/core/store";
import { fixedTexts, letterIssues } from "../src/core/template";
import { DEFAULT_OPTIONS, type Sign, type Warning } from "../src/core/types";
import { gateTitle, gateWarnings } from "../web/src/printGate";
import { groupOf } from "../web/src/warningPanel";
import { warningActions } from "../web/src/rowWarnings";
import { tmpWorkspace, useNodeWorkspace } from "./helpers";

let dir: string;
const asked: string[] = [];
const files = path.join(path.dirname(createRequire(import.meta.url).resolve("@fontsource/carlito/package.json")), "files");
const real: FontSource = async (w, set) => { asked.push(`${w}/${set}`); return new Uint8Array(fs.readFileSync(path.join(files, `carlito-${set}-${w === "bold" ? 700 : 400}-normal.woff`))); };
beforeAll(async () => { dir = await useNodeWorkspace(tmpWorkspace("signsnip-letters-")); });
beforeEach(() => { asked.length = 0; setFontSource(real); });
afterEach(() => setFontSource(real));

const sign = (collection: string, more: Partial<Sign> = {}): Sign => ({ ...buildSign({ brand: "northwind", collection, percent: 50 }), ...more });
const letters = async (s: Sign) => (await checkSigns([s])).filter((w) => w.code === "missing-letters");
const text = async (s: Sign) => {
  const f = path.join(dir, "letters.pdf");
  fs.writeFileSync(f, (await renderPdf([s], DEFAULT_OPTIONS, "single")).bytes);
  const r = spawnSync("pdftotext", ["-layout", f, "-"], { encoding: "utf8" });
  expect(r.status).toBe(0);
  return r.stdout.normalize("NFC");
};

describe("letters on a sign", () => {
  it("prints the extra Latin letters, mixed with everyday ones, and says nothing about them", async () => {
    expect(await text(sign("Škoda Łódź"))).toContain("ŠKODA ŁÓDŹ");
    expect(await letters(sign("Škoda Łódź"))).toEqual([]);
  });
  it("fetches the extra font files only when a text needs them", async () => {
    await renderPdf([sign("Harbor Line é ™")], DEFAULT_OPTIONS, "single");
    expect(asked.filter((a) => a.endsWith("latin-ext"))).toEqual([]);
    await renderPdf([sign("Š")], DEFAULT_OPTIONS, "single");
    expect(asked).toContain("bold/latin-ext");
  });
  it("counts capitals: ÿ prints as Ÿ, which only the extra file has", async () => {
    expect(await text(sign("Louÿs"))).toContain("LOUŸS");
  });
  it("warns about characters no font file has, and asks before printing", async () => {
    const w = await letters(sign("Star ★ 🎁"));
    expect(w).toHaveLength(1);
    expect(w[0]!.message).toBe("Row 1: the sign font has no “★”, “🎁”, so they print as empty boxes. Type something else instead.");
    expect(groupOf(w[0]!)).toBe("letters");
    expect(warningActions(w[0]!, true)).toEqual(["edit-sign"]);
    expect(gateWarnings(w)).toEqual(w);
    expect(gateTitle(w, 10)).toBe("1 sign will print with empty boxes for letters");
  });
  it("points at the designer when the character is in a template's fixed text", async () => {
    const t = structuredClone(listTemplates().find((x) => x.id === "bogo")!);
    for (const o of t.objects) if (o.type === "text" && o.field === "static") { o.text = "BUY → ONE"; break; }
    saveTemplate(t);
    const w = await letters(sign("Harbor", { templateId: "bogo" }));
    expect(w[0]!.message).toContain("“→”, so it prints as an empty box in the fixed text of the");
    expect(warningActions(w[0]!, true)).toEqual(["open-designer"]);
  });
  it("the designer's check: which fixed text can't print, and which object to fix", async () => {
    const t = structuredClone(listTemplates().find((x) => x.id === "final-sale")!);
    const o = t.objects.find((x) => x.id === "static-1")!;
    if (o.type === "text") o.text = "Š → sale ★";
    expect(fixedTexts(t)).toEqual([{ objectId: "static-1", text: "Š → SALE ★" }]);
    const missing = await unprintable("Š → SALE ★");
    expect(missing).toEqual(["→", "★"]);
    expect(letterIssues(t, missing)).toEqual([{ objectId: "static-1", level: "warn", message: "“Š → SALE ★”: the sign font has no “→”, “★”, so they print as empty boxes. Type something else instead." }]);
    expect(letterIssues(t, [])).toEqual([]);
  });
  it("cleans what keyboards and copy-paste add, so it isn't reported", async () => {
    expect(printable("Cafe\u0301\u202Fx\u2011y ™\uFE0F")).toBe("Café x-y ™");
    expect(await letters(sign("Cafe\u0301\u202Fx\u2011y ™\uFE0F"))).toEqual([]);
  });
  it("keeps the old title for small text alone", () => {
    const w = (code: Warning["code"], i: number): Warning => ({ items: [i], brandId: "b", level: "warn", code, message: "" });
    expect(gateTitle([w("small-text", 0), w("small-text", 1)], 10)).toBe("2 signs will print below 10pt");
    expect(gateTitle([w("small-text", 0), w("missing-letters", 0)], 10)).toBe("1 sign won't print right");
  });
});

describe("a font download that fails once", () => {
  it("is asked for again by the next PDF", async () => {
    let fail = true;
    setFontSource(async (w, set) => { if (fail) throw new Error("network blip"); return real(w, set); });
    await expect(renderPdf([sign("Harbor")], DEFAULT_OPTIONS, "single")).rejects.toThrow("network blip");
    fail = false;
    expect((await renderPdf([sign("Harbor")], DEFAULT_OPTIONS, "single")).pages).toBe(1);
  });
});
