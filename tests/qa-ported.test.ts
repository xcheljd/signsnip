import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addToBatch, buildSign, csvToSigns, money } from "../src/core/batch";
import { checkSigns, expandCopies, renderCalibration, renderPdf } from "../src/core/pdf";
import {
  deleteBrand, deleteTemplate, duplicateTemplate, getBrand, listBrands, listTemplates, parseTemplateSet, readBatch, readRules,
  restoreLogo, saveLogo, saveNamedBatch, savedBatchMatches, saveTemplate, upsertBrand, writeBatch, writeRules,
} from "../src/core/store";
import { applyAbbreviation, resolveTemplate } from "../src/core/template";
import { OptionsSchema, type Sign, type Template, type TextObject } from "../src/core/types";
import { assertSafeRepo, startServer, tmpWorkspace, useNodeWorkspace } from "./helpers";

/**
 * The command-line QA cases (scripts/qa-cli.sh, removed with the CLI) that checked app behaviour
 * which still exists, ported to the core and the local server. Cases already covered elsewhere are
 * listed in the handoff of the card that ported them, not repeated here.
 */
beforeAll(async () => {
  await useNodeWorkspace(tmpWorkspace("signsnip-qa-"));
  assertSafeRepo();
});

const clear = () => writeBatch({ ...readBatch(), items: [] });
const add = (input: Parameters<typeof buildSign>[0]) => addToBatch([buildSign(input)]);
const exportBatch = async () => { const b = readBatch(); return renderPdf(expandCopies(b.items), b.options, "sheet"); };
const tpl = (id: string) => listTemplates().find((t) => t.id === id)!;
const png = (width: number, height: number, alpha = 1) =>
  sharp({ create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha } } }).png().toBuffer();

describe("signs: what a sign may hold", () => {
  it("percent must be a whole number from 1 to 99", () => {
    for (const percent of [0, 100, 12.5, Number.NaN]) expect(() => buildSign({ brand: "northwind", percent }), String(percent)).toThrow(/^percent:/);
    expect(buildSign({ brand: "northwind", percent: 1 }).percent).toBe(1);
    expect(buildSign({ brand: "northwind", percent: 99 }).percent).toBe(99);
  });
  it("a price must be above 0 and at most 999,999; money text like $1,295.50 reads as 1295.5", () => {
    for (const price of [0, -5, 9_999_999]) expect(() => buildSign({ brand: "northwind", price }), String(price)).toThrow(/^price:/);
    expect(money("$1,295.50")).toBe(1295.5);
    expect(buildSign({ brand: "northwind", price: money("$1,295.50") })).toMatchObject({ kind: "price", price: 1295.5 });
  });
  it("copies run from 1 to 200", () => {
    for (const copies of [0, 500]) expect(() => buildSign({ brand: "northwind", percent: 50, copies }), String(copies)).toThrow(/^copies:/);
    expect(buildSign({ brand: "northwind", percent: 50, copies: 200 }).copies).toBe(200);
  });
  it("a collection is at most 60 characters", () => {
    expect(() => buildSign({ brand: "northwind", percent: 50, collection: "A".repeat(61) })).toThrow(/^collection:/);
    expect(buildSign({ brand: "northwind", percent: 50, collection: "A".repeat(60) }).collection).toHaveLength(60);
  });
  it("an unknown template or preset is refused by name", () => {
    expect(() => buildSign({ brand: "northwind", percent: 50, template: "nope" })).toThrow('No template matching "nope"');
    expect(() => buildSign({ preset: "nope" })).toThrow('No preset "nope"');
    expect(() => buildSign({ brand: "", percent: 50 })).toThrow(/Need a brand/);
  });
});

describe("signs that are odd but allowed still print", () => {
  it("empty collection, empty lead word and footer, unicode, emoji, regex characters and one 60-letter word", async () => {
    clear();
    add({ brand: "northwind", percent: 50, collection: "" });
    add({ brand: "northwind", percent: 50, collection: "", prefix: "", footer: "" });
    add({ brand: "northwind", percent: 50, collection: "Café Ñandú ✨" });
    add({ brand: "northwind", percent: 50, collection: "Dive (300m) [Pro]+" });
    add({ brand: "northwind", percent: 50, collection: "W".repeat(60) });
    const items = readBatch().items;
    expect(items.map((s) => [s.prefix, s.collection, s.footer])).toEqual([
      ["SELECT", "", "*MSRP"], ["", "", ""], ["SELECT", "Café Ñandú ✨", "*MSRP"], ["SELECT", "Dive (300m) [Pro]+", "*MSRP"], ["SELECT", "W".repeat(60), "*MSRP"],
    ]);
    expect(await exportBatch()).toMatchObject({ signs: 5, pages: 1 });
    // the 60-letter word can't fit: the checks say so for that row (and only text rows are named)
    const ws = await checkSigns(items);
    expect(ws.some((w) => w.code === "small-text" && w.items.includes(4))).toBe(true);
    clear();
  });
});

describe("CSV rows (the samples batch is built from CSV)", () => {
  it("a BOM and Windows line ends, capitalised headers and quoted money all read", () => {
    expect(csvToSigns("\ufeffbrand,collection,percent\r\nnorthwind,BOM Line,40\r\n").map((s) => [s.brandId, s.collection, s.percent])).toEqual([["northwind", "BOM Line", 40]]);
    expect(csvToSigns("Brand,Collection,Percent,Copies\nnorthwind,Caps,30,2\n").map((s) => [s.collection, s.percent, s.copies])).toEqual([["Caps", 30, 2]]);
    expect(csvToSigns('brand,collection,price,was\nkestrel,P,"$1,295","$1,595"\n').map((s) => [s.brandId, s.kind, s.price, s.wasPrice])).toEqual([["kestrel-vale", "price", 1295, 1595]]);
  });
  it("an empty file gives no rows; a file without a brand column names the row", () => {
    expect(csvToSigns("")).toEqual([]);
    expect(() => csvToSigns("collection,percent\nX,50\n")).toThrow('CSV row 2: needs a brand (add a "brand" column)');
  });
});

describe("text rules", () => {
  it("the readable minimum runs from 4 to 40 pt; nothing is written when refused", () => {
    const before = readRules();
    expect(() => writeRules({ ...before, readableMin: 3 })).toThrow(/readableMin/);
    expect(() => writeRules({ ...before, readableMin: Number.NaN })).toThrow(/readableMin/);
    expect(readRules()).toEqual(before);
  });
  it("an abbreviation needs a word; the same word in other capitals replaces the earlier one", () => {
    const before = readRules();
    expect(() => writeRules({ ...before, abbreviations: [...before.abbreviations, { from: "  ", to: "x" }] })).toThrow(/abbreviations/);
    const after = writeRules({ ...before, abbreviations: [...before.abbreviations, { from: "chronograph", to: "Chr" }] });
    expect(after.abbreviations.filter((a) => a.from.toLowerCase() === "chronograph")).toEqual([{ from: "chronograph", to: "Chr" }]);
    writeRules(before);
  });
  it("an abbreviation with regex characters matches literally, as a whole word", () => {
    expect(applyAbbreviation("Dive (300m) Pro", { from: "(300m)", to: "300" })).toBe("Dive 300 Pro");
    expect(applyAbbreviation("Dive 300m Pro", { from: "(300m)", to: "300" })).toBe("Dive 300m Pro");
    expect(applyAbbreviation("Seaside Chronograph", { from: "c.ronograph", to: "x" })).toBe("Seaside Chronograph");
  });
});

describe("templates", () => {
  const offer = (t: Template) => t.objects.find((o) => o.id === "offer") as TextObject;
  const withOffer = (t: Template, props: Partial<TextObject>): Template => ({ ...t, objects: t.objects.map((o) => (o.id === "offer" ? { ...o, ...props } as typeof o : o)) });
  it("font size 4-120 pt and a #rrggbb colour; a refused edit changes nothing", () => {
    for (const props of [{ size: 200 }, { size: -1 }, { color: "red" }]) expect(() => saveTemplate(withOffer(tpl("percent"), props)), JSON.stringify(props)).toThrow();
    expect(offer(tpl("percent"))).toMatchObject({ size: 30, color: "#000000" });
  });
  it("a fallback to itself or a loop of fallbacks still prints, with the checks finishing", async () => {
    clear();
    const long = "Field Master Automatic Moonphase Grand Complication";
    add({ brand: "orbital", percent: 50, collection: long });
    saveTemplate({ ...tpl("percent"), fallbackId: "percent" });
    expect((await exportBatch()).pages).toBe(1);
    saveTemplate({ ...tpl("percent"), fallbackId: "percent-long" });
    saveTemplate({ ...tpl("percent-long"), fallbackId: "percent" });
    expect((await exportBatch()).pages).toBe(1);
    expect(Array.isArray(await checkSigns(readBatch().items))).toBe(true);
    saveTemplate({ ...tpl("percent"), fallbackId: undefined });
    saveTemplate({ ...tpl("percent-long"), fallbackId: undefined });
    clear();
  });
  it("a fallback pointing at a template that no longer exists is ignored", async () => {
    clear();
    add({ brand: "orbital", percent: 50, collection: "Field Master Automatic Moonphase Grand Complication" });
    saveTemplate({ ...tpl("percent"), fallbackId: "gone-for-good" });
    expect((await exportBatch()).pages).toBe(1);
    saveTemplate({ ...tpl("percent"), fallbackId: undefined });
    clear();
  });
  it("duplicating twice under the same name gives two templates with their own ids", () => {
    const a = duplicateTemplate("bogo", "QA copy");
    const b = duplicateTemplate("bogo", "QA copy");
    expect([a.id, b.id]).toEqual(["qa-copy", "qa-copy-2"]);
    deleteTemplate(a.id); deleteTemplate(b.id);
  });
  it("deleting a template a sign uses: the sign falls back to the built-in layout and still prints", async () => {
    clear();
    const t = duplicateTemplate("bogo", "QA in use");
    add({ brand: "orbital", percent: 20, template: t.id });
    expect(readBatch().items[0]!.templateId).toBe(t.id);
    deleteTemplate(t.id);
    const sign = readBatch().items[0]!;
    expect(resolveTemplate(sign, listTemplates()).id).toBe("percent");
    expect(await exportBatch()).toMatchObject({ signs: 1, pages: 1 });
    clear();
  });
  it("a template set with no templates, or an object off the sign, is refused as damaged", () => {
    expect(() => parseTemplateSet({ format: "signsnip/template-set", version: 1, exportedAt: "x", templates: [] })).toThrow(/damaged.*templates/);
    const bad = { ...tpl("bogo"), objects: tpl("bogo").objects.map((o, i) => (i === 0 ? { ...o, x: 999 } : o)) };
    expect(() => parseTemplateSet({ format: "signsnip/template-set", version: 1, exportedAt: "x", templates: [bad] })).toThrow(/damaged.*objects\.0\.x/);
  });
});

describe("brands and logos", () => {
  it("a brand needs a name; a name of only an emoji and a word gets an id from the word", () => {
    expect(() => upsertBrand({ name: "   " })).toThrow("A brand needs a name");
    const fox = upsertBrand({ name: "🦊 Fox" });
    expect(fox).toMatchObject({ id: "fox", name: "🦊 Fox", created: true });
    deleteBrand("fox");
  });
  it("the logo size runs from 0.5 to 1.6", () => {
    expect(() => upsertBrand({ id: "lumen-atelier", name: "Lumen Atelier", logoScale: 9 })).toThrow(/logoScale/);
    expect(getBrand("lumen-atelier")!.logoScale).toBe(1);
  });
  it("very wide, very tall and tiny logos are kept with their shape and print", async () => {
    upsertBrand({ name: "QA Wide" }); upsertBrand({ name: "QA Tall" }); upsertBrand({ name: "QA Tiny" });
    expect((await saveLogo("qa-wide", await png(4000, 40))).aspect).toBeCloseTo(100, 0);
    expect((await saveLogo("qa-tall", await png(40, 4000))).aspect).toBeCloseTo(0.01, 3);
    expect((await saveLogo("qa-tiny", await png(12, 8))).aspect).toBeCloseTo(1.5, 2);
    clear();
    for (const brand of ["qa-wide", "qa-tall", "qa-tiny"]) add({ brand, percent: 30 });
    expect(await exportBatch()).toMatchObject({ signs: 3, pages: 1 });
    clear();
    for (const id of ["qa-wide", "qa-tall", "qa-tiny"]) deleteBrand(id);
  });
  it("restoring an original that was never kept says so", async () => {
    await expect(restoreLogo("northwind")).rejects.toThrow("No original to restore");
  });
  it("deleting a brand a sign uses: the sign still prints (without a logo) and the check names the deleted brand", async () => {
    clear();
    upsertBrand({ name: "QA Gone" });
    add({ brand: "qa-gone", percent: 40 });
    deleteBrand("qa-gone");
    expect(await exportBatch()).toMatchObject({ signs: 1, pages: 1 });
    expect((await checkSigns(readBatch().items)).find((w) => w.code === "no-logo")!.message).toContain("a brand that was deleted (“qa-gone”)");
    clear();
  });
});

describe("saved batches", () => {
  it("a name with a slash gets a plain id; nothing typed that matches nothing loads nothing", () => {
    clear();
    add({ brand: "orbital", percent: 50 });
    expect(saveNamedBatch("Sale 11/28")).toMatchObject({ id: "sale-11-28", name: "Sale 11/28", replaced: false });
    expect(savedBatchMatches("Sale 11/28").map((s) => s.id)).toEqual(["sale-11-28"]);
    expect(savedBatchMatches("nope")).toEqual([]);
    clear();
  });
});

describe("paper", () => {
  it("the check page comes in A4 too, and only the two sheet layouts exist", async () => {
    const doc = await PDFDocument.load(await renderCalibration("a4"));
    const { width, height } = doc.getPage(0).getSize();
    expect([Math.round((width / 72) * 25.4), Math.round((height / 72) * 25.4)]).toEqual([210, 297]);
    expect(() => OptionsSchema.parse({ grid: "3x3" })).toThrow(/landscape-5x2/);
  });
});

describe("the local server refuses bad values with a plain 400", () => {
  let server: Awaited<ReturnType<typeof startServer>>;
  beforeAll(async () => { server = await startServer(tmpWorkspace("signsnip-qa-srv-")); }, 60_000);
  afterAll(async () => { await server?.stop(); });
  const json = (method: string, url: string, body: unknown) => server.call(method, url, { "content-type": "application/json" }, JSON.stringify(body));
  const sign = (over: Partial<Sign>): Sign => ({ id: "s1", brandId: "northwind", kind: "percent", prefix: "SELECT", collection: "MODELS", percent: 50, offLabel: "OFF*", priceLabel: "", footer: "*MSRP", copies: 1, ...over });
  it("a PDF with an unknown sheet layout", async () => {
    const r = await json("POST", "/api/pdf", { items: [sign({})], options: { grid: "3x3" } });
    expect(r.status).toBe(400);
    expect(JSON.parse(r.body).error).toMatch(/options\.grid: .*landscape-5x2/);
  });
  it("a batch row with 500 copies, a rules minimum of 3 pt; nothing is written", async () => {
    const before = JSON.parse((await server.call("GET", "/api/state")).body);
    const b = await json("PUT", "/api/batch", { items: [sign({ copies: 500 })], options: before.batch.options });
    expect(b.status).toBe(400);
    expect(JSON.parse(b.body).error).toMatch(/copies/);
    const r = await json("PUT", "/api/rules", { ...before.rules, readableMin: 3 });
    expect(r.status).toBe(400);
    expect(JSON.parse(r.body).error).toMatch(/readableMin/);
    const after = JSON.parse((await server.call("GET", "/api/state")).body);
    expect([after.batch, after.rules]).toEqual([before.batch, before.rules]);
  });
});
