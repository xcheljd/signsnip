/**
 * Compressed streams remembered across PDFs. pdf-lib deflates every logo (its colours and its
 * transparency) and every font subset again for each PDF it makes, although a preview rebuild of the
 * same batch hands it exactly the same bytes: on a 45-row batch that was about half of each rebuild.
 * Here a stream whose bytes were deflated before gets those same compressed bytes back (looked up by
 * a hash of its content, then checked byte for byte), so the PDF comes out the same, only sooner.
 * Small streams (page contents, short tables) are left alone: they change on every edit and cost little.
 */
import type { PDFContext } from "pdf-lib";

/** below this many bytes a stream is compressed as before */
export const DEFLATE_CACHE_MIN_BYTES = 2048;
/** raw + compressed bytes kept in all; past this the cache starts over */
export const DEFLATE_CACHE_MAX_BYTES = 24 * 1024 * 1024;

interface Kept { raw: Uint8Array; packed: Uint8Array }

const fnv = (b: Uint8Array) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i]!, 0x01000193);
  return `${(h >>> 0).toString(36)}:${b.length}`;
};
const same = (a: Uint8Array, b: Uint8Array) => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

/** `hash` only for tests (a hash that always collides proves the byte-for-byte check) */
export function deflateCache(maxBytes = DEFLATE_CACHE_MAX_BYTES, minBytes = DEFLATE_CACHE_MIN_BYTES, hash: (b: Uint8Array) => string = fnv) {
  const kept = new Map<string, Kept[]>();
  let size = 0;
  const stats = { hits: 0, misses: 0 };
  /** make this PDF's context use the cache for its deflated streams */
  const attach = (context: PDFContext) => {
    const deflate = context.flateStream.bind(context);
    context.flateStream = ((contents, dict = {}) => {
      if (!(contents instanceof Uint8Array) || contents.length < minBytes) return deflate(contents, dict);
      const key = hash(contents);
      const hit = kept.get(key)?.find((k) => same(k.raw, contents));
      // what flateStream itself does with the compressed bytes: the same dictionary, plus the filter
      if (hit) { stats.hits++; return context.stream(hit.packed, { ...dict, Filter: "FlateDecode" }); }
      const stream = deflate(contents, dict);
      stats.misses++;
      const add = contents.length + stream.contents.length;
      if (size + add > maxBytes) { kept.clear(); size = 0; }
      if (add <= maxBytes) {
        kept.set(key, [...(kept.get(key) ?? []), { raw: contents.slice(), packed: stream.contents }]);
        size += add;
      }
      return stream;
    }) as PDFContext["flateStream"];
  };
  return { attach, stats, size: () => size };
}
