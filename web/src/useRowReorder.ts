import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Batch, Sign } from "../../src/core/types";
import { dropIndex, edgeSpeed, moveItem, passedThreshold, reorderText, shiftFor, slotOffset, stepIndex } from "./rowReorder";
import { animateRows, rowsThatMove } from "./viewTransition";

type Update = (fn: (b: Batch) => Batch, opts?: { undo?: string; coalesce?: string; animate?: "now" | "undo"; also?: () => void }) => boolean | void;

/** A pointer drag in progress (kept in a ref: it changes every frame and nothing re-renders for it). */
interface PointerDrag {
  id: string; from: number; pointerId: number;
  x0: number; y0: number; scroll0: number; started: boolean;
  row: HTMLElement | null; rows: HTMLElement[]; mids: number[]; tops: number[]; bottoms: number[]; height: number;
  /** the px each other row is shifted by now (0: in its place) */
  shifts: number[];
  lastY: number; to: number; raf: number; at: number;
  /** Escape while dragging, on the window: the grip may not have focus (a finger doesn't focus it) */
  esc: ((e: KeyboardEvent) => void) | null;
}

/**
 * Moving batch rows by their grip, with one code path for mouse, pen and touch (pointer events with
 * capture; the grip alone has touch-action: none, so the rest of the page still scrolls) and with the
 * keyboard (Space picks up, arrows move, Space drops, Escape cancels; Alt+arrow moves one place).
 *
 * A pointer drag moves the real row with a transform (so its cells keep the table's column widths),
 * and the rows between where it was and where it would land move aside by its height (transform
 * too), so the gap is always where it will land; the row itself sits in that gap (`slotOffset`), never
 * over its neighbours. The batch changes once, on release. A keyboard move
 * shows the rows in the new order while the row is held, and changes the batch once, on drop.
 * Every finished move is one `update(..., { undo: "Moved row" })`; rows slide into place
 * (viewTransition.ts) unless the system asks for reduced motion.
 */
export function useRowReorder({ items, update, wrap }: { items: Sign[]; update: Update; wrap: React.RefObject<HTMLElement | null> }) {
  const [status, setStatus] = useState("");
  const timer = useRef(0);
  // one polite live region: cleared first and set a moment later (debounced, ~500 ms), so the
  // screen reader re-reading the refocused grip can't swallow it
  const announce = useCallback((text: string) => {
    window.clearTimeout(timer.current);
    setStatus("");
    timer.current = window.setTimeout(() => setStatus(text), 500);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const itemsRef = useRef(items);
  itemsRef.current = items;
  /** the grip to focus after the next render (a moved row's grip, whose node React may have moved) */
  const [focusId, setFocusId] = useState<{ id: string; n: number } | null>(null);

  /** `shown`: the screen already shows the new order (a keyboard drop), so only its Undo animates; `also`: renders with the change */
  const commit = useCallback((id: string, to: number, row: number, opts: { shown?: boolean; also?: () => void } = {}) => {
    const from = itemsRef.current.findIndex((s) => s.id === id);
    if (from < 0 || from === to) return false;
    update((b) => {
      const at = b.items.findIndex((s) => s.id === id);
      return at < 0 || at === to ? b : { ...b, items: moveItem(b.items, at, to) };
    }, { undo: "Moved row", animate: opts.shown ? "undo" : "now", also: () => { opts.also?.(); setFocusId({ id, n: Date.now() }); } });
    announce(reorderText.moved(row, to + 1));
    return true;
  }, [update, announce]);

  // ---- keyboard: the held row and where it would go
  const [held, setHeld] = useState<{ id: string; row: number; to: number } | null>(null);
  const heldRef = useRef(held);
  heldRef.current = held;
  const heldFrom = held ? items.findIndex((s) => s.id === held.id) : -1;
  const order = held && heldFrom >= 0 ? moveItem(items, heldFrom, Math.min(held.to, items.length - 1)) : items;
  const orderRef = useRef(order);
  orderRef.current = order;

  const grip = (id: string) => wrap.current?.querySelector<HTMLElement>(`[data-grip="${CSS.escape(id)}"]`) ?? null;
  // keep focus on the moving row's grip (React may move its node while the rows change order) and the row in view
  useLayoutEffect(() => {
    const id = held?.id ?? focusId?.id;
    if (!id) return;
    const g = grip(id);
    if (!g) return;
    g.closest("tr")?.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (document.activeElement !== g) g.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [held?.id, held?.to, focusId]);

  const cancelHeld = useCallback(() => {
    if (!heldRef.current) return;
    setHeld(null);
    announce(reorderText.cancelled());
  }, [announce]);
  // the held row is gone (removed in another window): nothing to move any more
  useEffect(() => { if (held && heldFrom < 0) setHeld(null); }, [held, heldFrom]);

  const drag = useRef<PointerDrag | null>(null);

  /** a held row steps to `to`: the two rows that swap slide past each other */
  const stepHeld = (h: { id: string; row: number; to: number }, to: number) => {
    const next = { ...h, to };
    const from = itemsRef.current.findIndex((s) => s.id === h.id);
    const ids = rowsThatMove(orderRef.current.map((s) => s.id), moveItem(itemsRef.current, from, to).map((s) => s.id));
    heldRef.current = next;
    animateRows(ids, () => flushSync(() => setHeld(next)), () => setHeld(next));
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLElement>, s: Sign, i: number) => {
    const n = itemsRef.current.length;
    const h = heldRef.current;
    const plain = !e.altKey && !e.ctrlKey && !e.metaKey;
    if (h && h.id === s.id) {
      const step = stepIndex(h.to, e.key, n);
      if (step !== null && plain) {
        e.preventDefault();
        if (step !== h.to) { stepHeld(h, step); announce(reorderText.position(h.row, step + 1, n)); }
        return;
      }
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        setHeld(null);
        if (!commit(s.id, h.to, h.row, { shown: true })) announce(reorderText.cancelled());
        return;
      }
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancelHeld(); }
      return;
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      const to = stepIndex(i, e.key, n);
      if (to !== null) commit(s.id, to, i + 1);
      return;
    }
    if ((e.key === " " || e.key === "Enter") && plain && !e.shiftKey) {
      e.preventDefault();
      if (drag.current) return;
      setHeld({ id: s.id, row: i + 1, to: i });
      announce(reorderText.pickedUp(i + 1));
    }
  };
  /** focus left the held grip (Tab, a click elsewhere): the move is cancelled. A refocus after a step doesn't count. */
  const onBlur = (s: Sign) => {
    if (heldRef.current?.id !== s.id) return;
    requestAnimationFrame(() => {
      if (heldRef.current?.id !== s.id) return;
      if (document.activeElement !== grip(s.id)) cancelHeld();
    });
  };

  // ---- pointer

  /** the part of the window rows can be seen in: under the sticky header, above the sticky print bar */
  const bounds = () => {
    const chrome = document.querySelector("[data-app-chrome]")?.getBoundingClientRect().bottom ?? 0;
    const bar = document.querySelector("[data-slot=print-bar]")?.getBoundingClientRect();
    const bottom = bar && bar.height ? Math.min(window.innerHeight, bar.top) : window.innerHeight;
    return { top: Math.max(0, chrome), bottom };
  };
  /** work out where the lifted row would land, open the gap there and put the row in it (never over its neighbours) */
  const follow = (d: PointerDrag) => {
    const y = d.lastY + window.scrollY;
    const to = dropIndex(d.mids, d.from, y);
    if (d.row) d.row.style.transform = `translateY(${slotOffset(d.tops, d.bottoms, d.from, to)}px)`;
    if (to === d.to) return;
    d.to = to;
    d.rows.forEach((r, k) => {
      const s = shiftFor(k, d.from, to, d.height);
      if (k === d.from || s === d.shifts[k]) return;
      d.shifts[k] = s;
      r.style.transform = s ? `translateY(${s}px)` : "";
    });
  };
  /** put every row back where the layout has it (no transforms, no drag look) */
  const settle = (d: PointerDrag) => {
    wrap.current?.removeAttribute("data-reordering");
    for (const r of d.rows) r.style.transform = "";
    d.row?.removeAttribute("data-dragging");
  };
  const tick = (now: number) => {
    const d = drag.current;
    if (!d?.started) return;
    const dt = d.at ? Math.min(48, now - d.at) : 16;
    d.at = now;
    const { top, bottom } = bounds();
    const v = edgeSpeed(d.lastY, top, bottom) * (dt / 16);
    if (v) {
      const before = window.scrollY;
      window.scrollBy(0, v);
      if (window.scrollY !== before) follow(d);
    }
    d.raf = requestAnimationFrame(tick);
  };
  const end = (keep: boolean) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    cancelAnimationFrame(d.raf);
    if (d.esc) window.removeEventListener("keydown", d.esc, true);
    if (!d.started) return;
    // dropped somewhere new: the rows settle inside the move's transition (they slide from where they are shown)
    if (keep && d.to !== d.from && commit(d.id, d.to, d.from + 1, { also: () => settle(d) })) return;
    settle(d);
    if (!keep) announce(reorderText.cancelled());
    setFocusId({ id: d.id, n: Date.now() });
  };

  const onPointerDown = (e: React.PointerEvent<HTMLElement>, s: Sign, i: number) => {
    if (drag.current || e.button !== 0 || !e.isPrimary) return;
    if (heldRef.current) cancelHeld();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      id: s.id, from: i, pointerId: e.pointerId, x0: e.clientX, y0: e.clientY, scroll0: window.scrollY, started: false,
      row: null, rows: [], mids: [], tops: [], bottoms: [], height: 0, shifts: [], lastY: e.clientY, to: i, raf: 0, at: 0, esc: null,
    };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    d.lastY = e.clientY;
    if (!d.started) {
      if (!passedThreshold(e.clientX - d.x0, e.clientY - d.y0)) return;
      // layout positions, measured once: rows only move by transform until release
      d.rows = [...(wrap.current?.querySelectorAll<HTMLElement>("tbody > tr[data-row-id]") ?? [])];
      const sy = window.scrollY;
      const rects = d.rows.map((r) => r.getBoundingClientRect());
      d.mids = rects.map((r) => r.top + sy + r.height / 2);
      d.tops = rects.map((r) => r.top + sy);
      d.bottoms = rects.map((r) => r.bottom + sy);
      d.shifts = rects.map(() => 0);
      d.row = d.rows[d.from] ?? null;
      d.height = rects[d.from]?.height ?? 0;
      d.row?.setAttribute("data-dragging", "");
      wrap.current?.setAttribute("data-reordering", "");
      d.started = true;
      d.esc = (ev) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); end(false); } };
      window.addEventListener("keydown", d.esc, true);
      d.raf = requestAnimationFrame(tick);
    }
    follow(d);
  };
  const onPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    if (drag.current && e.pointerId === drag.current.pointerId) end(true);
  };
  // pointercancel (the browser took the gesture) or capture lost some other way: the row goes back
  const onPointerCancel = (e: React.PointerEvent<HTMLElement>) => {
    if (drag.current && e.pointerId === drag.current.pointerId) end(false);
  };
  useEffect(() => () => {
    const d = drag.current;
    if (d) { cancelAnimationFrame(d.raf); if (d.esc) window.removeEventListener("keydown", d.esc, true); }
  }, []);

  // the grip's props: one function for the hook's whole life, whose handlers always reach this render's code,
  // so a memoised row (BatchRow) that skipped a redraw still behaves like the newest one
  const latest = useRef({ onKeyDown, onBlur, onPointerDown, onPointerMove, onPointerUp, onPointerCancel });
  latest.current = { onKeyDown, onBlur, onPointerDown, onPointerMove, onPointerUp, onPointerCancel };
  const gripProps = useCallback((s: Sign, i: number) => ({
    "data-grip": s.id,
    "aria-pressed": heldRef.current?.id === s.id,
    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => latest.current.onKeyDown(e, s, i),
    onBlur: () => latest.current.onBlur(s),
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => latest.current.onPointerDown(e, s, i),
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => latest.current.onPointerMove(e),
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => latest.current.onPointerUp(e),
    onPointerCancel: (e: React.PointerEvent<HTMLElement>) => latest.current.onPointerCancel(e),
    onLostPointerCapture: (e: React.PointerEvent<HTMLElement>) => latest.current.onPointerCancel(e),
  }), []);

  return { order, held, status, gripProps };
}
