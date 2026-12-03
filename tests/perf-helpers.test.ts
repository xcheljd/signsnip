import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { deflateCache } from "../src/core/deflate-cache";
import { cachingFontkit } from "../src/core/font-cache";
import { stableHandlers } from "../web/src/useStableHandlers";

const require = createRequire(import.meta.url);
const carlito = () => new Uint8Array(readFileSync(require.resolve("@fontsource/carlito/files/carlito-latin-700-normal.woff")));

describe("cachingFontkit", () => {
  it("parses one font file once, however many PDFs ask for it", () => {
    const fk = cachingFontkit(fontkit);
    const bytes = carlito();
    const a = fk.create(bytes), b = fk.create(bytes);
    expect(a).toBe(b);
    expect(fk.stats.parsed).toBe(1);
    // another bytes object (another file) is parsed on its own
    expect(fk.create(carlito())).not.toBe(a);
    expect(fk.stats.parsed).toBe(2);
  });
  it("lays a string out once and gives the same glyphs and widths as plain fontkit", () => {
    const fk = cachingFontkit(fontkit);
    const font = fk.create(carlito());
    const plain = fontkit.create(carlito());
    const text = "DEEP FIELD CHRONOGRAPH 30% OFF*";
    const first = font.layout(text), again = font.layout(text);
    expect(again).toBe(first);
    expect(fk.stats).toMatchObject({ layouts: 1, layoutHits: 1 });
    const ref = plain.layout(text);
    expect(first.glyphs.map((g) => g.id)).toEqual(ref.glyphs.map((g) => g.id));
    expect(first.advanceWidth).toBe(ref.advanceWidth);
  });
  it("unpacks each WOFF table once and gives every caller a reader of its own at the start", () => {
    const fk = cachingFontkit(fontkit);
    type Woff = { _getTableStream: (t: string) => { buffer: Uint8Array; pos: number } };
    const font = fk.create(carlito()) as unknown as Woff;
    const plain = fontkit.create(carlito()) as unknown as Woff;
    const a = font._getTableStream("glyf");
    a.pos = 100; // a reader moved by its caller...
    const b = font._getTableStream("glyf");
    expect(b).not.toBe(a); // ...doesn't move the next one
    expect(b.pos).toBe(0);
    expect(fk.stats.tableHits).toBe(1);
    expect(Buffer.from(b.buffer).equals(Buffer.from(plain._getTableStream("glyf").buffer))).toBe(true);
  });
  it("passes calls with features straight through, uncached", () => {
    const fk = cachingFontkit(fontkit);
    const font = fk.create(carlito());
    font.layout("ABC", ["liga"]);
    font.layout("ABC", ["liga"]);
    expect(fk.stats.layouts).toBe(0);
  });
  it("starts over past its size limit, so a long session stays bounded", () => {
    const fk = cachingFontkit(fontkit, 3);
    const font = fk.create(carlito());
    for (const t of ["A", "B", "C", "D"]) font.layout(t);
    expect(fk.stats.layouts).toBe(4);
    font.layout("A"); // dropped when the cache started over at "D"
    expect(fk.stats.layouts).toBe(5);
    font.layout("D");
    expect(fk.stats.layoutHits).toBe(1);
  });
});

describe("deflateCache", () => {
  const bytes = (n: number, seed: number) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + seed * 7) % 251);
  it("gives a repeated stream the same compressed bytes and dictionary, without compressing it again", async () => {
    const cache = deflateCache();
    const a = await PDFDocument.create(), b = await PDFDocument.create();
    cache.attach(a.context); cache.attach(b.context);
    const raw = bytes(10_000, 1);
    const plain = (await PDFDocument.create()).context.flateStream(raw, { Width: 10 });
    const first = a.context.flateStream(raw, { Width: 10 });
    const again = b.context.flateStream(raw.slice(), { Width: 10 });
    expect(cache.stats).toEqual({ hits: 1, misses: 1 });
    expect(again.contents).toEqual(plain.contents);
    expect(first.contents).toEqual(plain.contents);
    expect(again.dict.toString()).toBe(plain.dict.toString());
  });
  it("never hands one stream's bytes to another, even when their hashes collide", async () => {
    const cache = deflateCache(undefined, undefined, () => "same hash");
    const d = await PDFDocument.create();
    cache.attach(d.context);
    const x = d.context.flateStream(bytes(10_000, 1));
    const y = d.context.flateStream(bytes(10_000, 2));
    expect(cache.stats).toEqual({ hits: 0, misses: 2 });
    expect(y.contents).not.toEqual(x.contents);
  });
  it("leaves small streams alone and starts over past its size limit", async () => {
    const cache = deflateCache(15_000);
    const d = await PDFDocument.create();
    cache.attach(d.context);
    d.context.flateStream(bytes(100, 1));
    expect(cache.stats.misses).toBe(0);
    d.context.flateStream(bytes(10_000, 1));
    d.context.flateStream(bytes(10_000, 2)); // over the limit: the first is dropped
    d.context.flateStream(bytes(10_000, 1));
    expect(cache.stats).toEqual({ hits: 0, misses: 3 });
    expect(cache.size()).toBeLessThanOrEqual(15_000);
  });
});

describe("stableHandlers", () => {
  it("calls the newest handler of each name", () => {
    let current: Record<string, (n: number) => number> = { double: (n) => n * 2 };
    const h = stableHandlers(["double"], () => current);
    expect(h.double!(3)).toBe(6);
    current = { double: (n) => n * 20 };
    expect(h.double!(3)).toBe(60);
  });
});
