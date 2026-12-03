import { useCallback, useRef, useState } from "react";
import { TYPEAHEAD_MS, isTypeaheadKey, rovingIndex, rovingMove, typeahead, typeaheadIndex, type Typed } from "./roving";

/**
 * One Tab stop for a group of items, arrows inside (the roving tabindex pattern; roving.ts decides).
 * Items carry `data-roving-id`; their order is the page's, read when a key is pressed, so items
 * that are folded away or not rendered simply aren't there. The tab stop is the item focused last;
 * until then (or once it is gone) `preferred` (the selected item), else the first.
 *
 * `labels`: turns on typeahead (type the start of an item's name to move to it).
 * `onActivate`: Enter or Space on an item that isn't a button (a list option).
 */
export function useRoving({ ids, preferred, orientation, wrap, labels, onActivate }: {
  ids: readonly string[]; preferred?: string | null; orientation: "horizontal" | "vertical"; wrap: boolean;
  labels?: (id: string) => string; onActivate?: (id: string) => void;
}) {
  const [last, setLast] = useState<string | null>(null);
  const reset = useCallback(() => setLast(null), []);
  const typed = useRef<Typed | null>(null);
  const stop = last && ids.includes(last) ? last : preferred && ids.includes(preferred) ? preferred : (ids[0] ?? null);

  const items = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>("[data-roving-id]")].filter((el) => el.getClientRects().length > 0);
  const onKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    const root = e.currentTarget;
    const list = items(root);
    const at = list.findIndex((el) => el === document.activeElement);
    if (at < 0) return; // from something inside an item, not the item itself
    const mods = { alt: e.altKey, ctrl: e.ctrlKey, meta: e.metaKey };
    const now = performance.now();
    const typing = !!typed.current && now - typed.current.at <= TYPEAHEAD_MS;
    if (onActivate && !mods.alt && !mods.ctrl && !mods.meta && (e.key === "Enter" || (e.key === " " && !typing))) {
      e.preventDefault();
      onActivate(list[at]!.dataset.rovingId!);
      return;
    }
    const move = rovingMove(e.key, orientation, mods, getComputedStyle(root).direction === "rtl");
    let to = -1;
    if (move) {
      e.preventDefault();
      to = rovingIndex(at, move, list.length, { wrap });
    } else if (labels && isTypeaheadKey(e.key, mods, typing)) {
      e.preventDefault();
      typed.current = typeahead(typed.current, e.key, now);
      to = typeaheadIndex(list.map((el) => labels(el.dataset.rovingId!)), typed.current.text, at);
    }
    if (to >= 0 && to !== at) list[to]!.focus();
  };
  /** focus anywhere in the group (a click, a script, Tab) makes that item the tab stop */
  const onFocus = (e: React.FocusEvent<HTMLElement>) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>("[data-roving-id]")?.dataset.rovingId;
    if (id && id !== last) setLast(id);
  };
  return {
    groupProps: { onKeyDown, onFocus },
    itemProps: (id: string) => ({ "data-roving-id": id, tabIndex: id === stop ? 0 : -1 }),
    /** forget the remembered item: the tab stop goes back to `preferred` */
    reset,
  };
}
