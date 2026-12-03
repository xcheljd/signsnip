/**
 * fontkit for pdf-lib, with two caches. pdf-lib asks fontkit to parse the font file again for every
 * new PDF (unpacking its tables each time) and to lay out the text again for every measurement and
 * every line it draws. A preview rebuild of a full 20-page batch did that thousands of times for the
 * same few strings: most of the time it took, and on the hosted app (where the PDF is made in the
 * page) a frame of over a second while the page couldn't react.
 *
 * Here each font file (the same bytes object) is parsed once, each laid-out string is kept, and each
 * font table is unpacked once.
 * They are the very objects fontkit would build again (pdf-lib only reads them; every PDF still
 * makes its own font subset), so the PDF comes out the same.
 */
import type fontkitModule from "@pdf-lib/fontkit";

type Fontkit = typeof fontkitModule;
type Font = ReturnType<Fontkit["create"]>;

/** Laid-out strings kept per font; past this many the cache starts over (a long session of edits stays bounded). */
export const LAYOUT_CACHE_MAX = 5000;

export interface FontCacheStats { parsed: number; layouts: number; layoutHits: number; tableHits: number }
/** fontkit's table reader (restructure DecodeStream): a buffer and a read position */
interface TableReader { buffer: Uint8Array; pos: number }

export function cachingFontkit(fontkit: Fontkit, max = LAYOUT_CACHE_MAX): Fontkit & { stats: FontCacheStats } {
  const fonts = new WeakMap<Uint8Array, Font>();
  const stats: FontCacheStats = { parsed: 0, layouts: 0, layoutHits: 0, tableHits: 0 };
  const remember = (font: Font): Font => {
    const layout = font.layout.bind(font);
    const kept = new Map<string, ReturnType<Font["layout"]>>();
    // only the plain call is kept (pdf-lib passes no features unless asked); anything else goes straight through
    font.layout = ((text: string, ...more: unknown[]) => {
      if (more.some((x) => x !== undefined)) return (layout as (...a: unknown[]) => ReturnType<Font["layout"]>)(text, ...more);
      const hit = kept.get(text);
      if (hit) { stats.layoutHits++; return hit; }
      if (kept.size >= max) kept.clear();
      const run = layout(text);
      stats.layouts++;
      kept.set(text, run);
      return run;
    }) as Font["layout"];
    // A WOFF font (the Carlito files are WOFF) keeps its tables compressed, and fontkit unpacks a table
    // every time it is asked for it: the subsetter asks for the whole glyph table once per glyph. Keep
    // each unpacked table and hand out a fresh reader over it (readers have a position, so not shared).
    const woff = font as unknown as { _getTableStream?: (tag: string) => TableReader | null; stream?: unknown };
    const table = woff._getTableStream?.bind(font);
    if (table) {
      const unpacked = new Map<string, TableReader>();
      woff._getTableStream = (tag) => {
        const hit = unpacked.get(tag);
        if (hit) { stats.tableHits++; return new (hit.constructor as new (b: Uint8Array) => TableReader)(hit.buffer); }
        const s = table(tag);
        // the font's own stream (a table stored uncompressed) is positioned by fontkit each time: not kept
        if (s && s !== woff.stream && s.buffer instanceof Uint8Array) unpacked.set(tag, s);
        return s;
      };
    }
    return font;
  };
  return {
    ...fontkit,
    create(buffer: Uint8Array, postscriptName?: string) {
      // a font collection asks for one face by name: rare here, so not kept
      if (postscriptName !== undefined) return fontkit.create(buffer, postscriptName);
      let font = fonts.get(buffer);
      if (!font) { font = remember(fontkit.create(buffer)); stats.parsed++; fonts.set(buffer, font); }
      return font;
    },
    stats,
  };
}
