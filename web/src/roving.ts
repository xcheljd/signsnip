/**
 * One Tab stop per group, arrows inside (roving focus): the decisions, without the DOM.
 * useRoving.ts applies them to a toolbar (preset chips) or a list (designer templates).
 */

export type RovingMove = "next" | "prev" | "first" | "last";

/**
 * Which move a key makes. A horizontal group uses Left/Right (swapped right to left), a vertical one
 * Up/Down; Home/End go to the ends in both. Other keys (and any with Alt/Ctrl/Meta) are not moves.
 */
export function rovingMove(
  key: string, orientation: "horizontal" | "vertical", mods: { alt?: boolean; ctrl?: boolean; meta?: boolean } = {}, rtl = false,
): RovingMove | null {
  if (mods.alt || mods.ctrl || mods.meta) return null;
  if (key === "Home") return "first";
  if (key === "End") return "last";
  if (orientation === "vertical") return key === "ArrowDown" ? "next" : key === "ArrowUp" ? "prev" : null;
  if (key === "ArrowRight") return rtl ? "prev" : "next";
  if (key === "ArrowLeft") return rtl ? "next" : "prev";
  return null;
}

/**
 * Where a move lands among `count` items, from `at`. Disabled items are skipped. `wrap`: past the
 * last item comes the first (and back); without it the move stops at the end. Returns `at` when
 * there is nowhere to go.
 */
export function rovingIndex(at: number, move: RovingMove, count: number, opts: { wrap?: boolean; disabled?: (i: number) => boolean } = {}): number {
  const off = opts.disabled ?? (() => false);
  if (count <= 0) return at;
  const scan = (from: number, step: 1 | -1, wrap: boolean) => {
    for (let n = 0, i = from; n < count; n++, i += step) {
      if (i < 0 || i >= count) {
        if (!wrap) return -1;
        i = (i + count) % count;
      }
      if (!off(i)) return i;
    }
    return -1;
  };
  let to = -1;
  if (move === "first") to = scan(0, 1, false);
  else if (move === "last") to = scan(count - 1, -1, false);
  else if (move === "next") to = scan(at + 1, 1, !!opts.wrap);
  else to = scan(at - 1, -1, !!opts.wrap);
  return to < 0 ? at : to;
}

/** Typed characters gathered for typeahead; a pause longer than `TYPEAHEAD_MS` starts a new search. */
export const TYPEAHEAD_MS = 500;
export interface Typed { text: string; at: number }

/** The search text after one more key (`key` is a single printable character). */
export function typeahead(prev: Typed | null, key: string, now: number): Typed {
  const keep = prev && now - prev.at <= TYPEAHEAD_MS;
  return { text: (keep ? prev.text : "") + key.toLowerCase(), at: now };
}

/** Whether a key adds to the typeahead text (one printable character, no Ctrl/Alt/Meta; a space only mid-word). */
export function isTypeaheadKey(key: string, mods: { alt?: boolean; ctrl?: boolean; meta?: boolean } = {}, typing = false): boolean {
  if (mods.alt || mods.ctrl || mods.meta || key.length !== 1) return false;
  return key !== " " || typing;
}

/**
 * The item typeahead lands on: the first one, going round from the focused item `at`, whose label
 * starts with the typed text (case and leading spaces ignored). The focused item itself counts while
 * a word is being typed ("pri" stays on "Price"); a single letter, or the same letter again ("p", "p"),
 * goes on to the next match, so repeating a letter cycles through the items that start with it.
 * -1: no match.
 */
export function typeaheadIndex(labels: readonly string[], text: string, at: number, disabled?: (i: number) => boolean): number {
  if (!text || !labels.length) return -1;
  text = text.toLowerCase();
  const same = [...text].every((c) => c === text[0]);
  const query = same ? text[0]! : text;
  const start = same ? at + 1 : Math.max(0, at);
  for (let n = 0; n < labels.length; n++) {
    const i = (start + n) % labels.length;
    if (disabled?.(i)) continue;
    if (labels[i]!.trim().toLowerCase().startsWith(query)) return i;
  }
  return -1;
}
