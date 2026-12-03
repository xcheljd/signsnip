import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Batch, Sign } from "../../src/core/types";
import { dropIndex, edgeSpeed, moveItem, passedThreshold, reorderText, stepIndex } from "./rowReorder";

type Update = (fn: (b: Batch) => Batch, opts?: { undo?: string; coalesce?: string }) => boolean | void;

/** A pointer drag in progress (kept in a ref: it changes every frame and only the drop line re-renders). */
interface PointerDrag {
  id: string; from: number; pointerId: number;
  x0: number; y0: number; scroll0: number; started: boolean;
  row: HTMLElement | null; mids: number[]; tops: number[]; bottoms: number[]; wrapTop: number;
  lastY: number; to: number; raf: number; at: number;
  /** Escape while dragging, on the window: the grip may not have focus (a finger doesn't focus it) */
  esc: ((e: KeyboardEvent) => void) | null;
}

/**
 * Moving batch rows by their grip, with one code path for mouse, pen and touch (pointer events with
 * capture; the grip alone has touch-action: none, so the rest of the page still scrolls) and with the
 * keyboard (Space picks up, arrows move, Space drops, Escape cancels; Alt+arrow moves one place).
 *
 * A pointer drag moves the real row with a transform (so its cells keep the table's column widths)
 * and shows a line where it will land; the rows only change order on release. A keyboard move
 * shows the rows in the new order while the row is held, and changes the batch once, on drop.
 * Every finished move is one `update(..., { undo: "Moved row" })`.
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

  const commit = useCallback((id: string, to: number, row: number) => {
    const from = itemsRef.current.findIndex((s) => s.id === id);
    if (from < 0 || from === to) return false;
    update((b) => {
      const at = b.items.findIndex((s) => s.id === id);
      return at < 0 || at === to ? b : { ...b, items: moveItem(b.items, at, to) };
    }, { undo: "Moved row" });
    announce(reorderText.moved(row, to + 1));
    setFocusId({ id, n: Date.now() });
    return true;
  }, [update, announce]);

  // ---- keyboard: the held row and where it would go
  const [held, setHeld] = useState<{ id: string; row: number; to: number } | null>(null);
  const heldRef = useRef(held);
  heldRef.current = held;
  const heldFrom = held ? items.findIndex((s) => s.id === held.id) : -1;
  const order = held && heldFrom >= 0 ? moveItem(items, heldFrom, Math.min(held.to, items.length - 1)) : items;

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

  const onKeyDown = (e: React.KeyboardEvent<HTMLElement>, s: Sign, i: number) => {
    const n = itemsRef.current.length;
    const h = heldRef.current;
    const plain = !e.altKey && !e.ctrlKey && !e.metaKey;
    if (h && h.id === s.id) {
      const step = stepIndex(h.to, e.key, n);
      if (step !== null && plain) {
        e.preventDefault();
        if (step !== h.to) { setHeld({ ...h, to: step }); announce(reorderText.position(h.row, step + 1, n)); }
        return;
      }
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        setHeld(null);
        if (!commit(s.id, h.to, h.row)) announce(reorderText.cancelled());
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
  const [marker, setMarker] = useState<number | null>(null);

  /** the part of the window rows can be seen in: under the sticky header, above the sticky print bar */
  const bounds = () => {
    const chrome = document.querySelector("[data-app-chrome]")?.getBoundingClientRect().bottom ?? 0;
    const bar = document.querySelector("[data-slot=print-bar]")?.getBoundingClientRect();
    const bottom = bar && bar.height ? Math.min(window.innerHeight, bar.top) : window.innerHeight;
    return { top: Math.max(0, chrome), bottom };
  };
  /** move the lifted row under the pointer and work out where it would land */
  const follow = (d: PointerDrag) => {
    const y = d.lastY + window.scrollY;
    if (d.row) d.row.style.transform = `translateY(${y - (d.y0 + d.scroll0)}px)`;
    const to = dropIndex(d.mids, d.from, y);
    if (to === d.to) return;
    d.to = to;
    if (to === d.from) { setMarker(null); return; }
    const others = d.mids.map((_, k) => k).filter((k) => k !== d.from);
    const line = to < others.length ? d.tops[others[to]!]! : d.bottoms[others[others.length - 1]!]!;
    setMarker(line - d.wrapTop);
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
    if (d.row) { d.row.style.transform = ""; d.row.removeAttribute("data-dragging"); }
    setMarker(null);
    if (!d.started) return;
    if (keep && d.to !== d.from) commit(d.id, d.to, d.from + 1);
    else {
      if (!keep) announce(reorderText.cancelled());
      setFocusId({ id: d.id, n: Date.now() });
    }
  };

  const onPointerDown = (e: React.PointerEvent<HTMLElement>, s: Sign, i: number) => {
    if (drag.current || e.button !== 0 || !e.isPrimary) return;
    if (heldRef.current) cancelHeld();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      id: s.id, from: i, pointerId: e.pointerId, x0: e.clientX, y0: e.clientY, scroll0: window.scrollY, started: false,
      row: null, mids: [], tops: [], bottoms: [], wrapTop: 0, lastY: e.clientY, to: i, raf: 0, at: 0, esc: null,
    };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    d.lastY = e.clientY;
    if (!d.started) {
      if (!passedThreshold(e.clientX - d.x0, e.clientY - d.y0)) return;
      // layout positions, measured once: only the lifted row moves (by transform) until release
      const rows = [...(wrap.current?.querySelectorAll<HTMLElement>("tbody > tr[data-row-id]") ?? [])];
      const sy = window.scrollY;
      const rects = rows.map((r) => r.getBoundingClientRect());
      d.tops = rects.map((r) => r.top + sy);
      d.bottoms = rects.map((r) => r.bottom + sy);
      d.mids = rects.map((r) => r.top + sy + r.height / 2);
      d.wrapTop = (wrap.current?.getBoundingClientRect().top ?? 0) + sy;
      d.row = rows[d.from] ?? null;
      d.row?.setAttribute("data-dragging", "");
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

  const gripProps = (s: Sign, i: number) => ({
    "data-grip": s.id,
    "aria-pressed": held?.id === s.id,
    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => onKeyDown(e, s, i),
    onBlur: () => onBlur(s),
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => onPointerDown(e, s, i),
    onPointerMove, onPointerUp, onPointerCancel, onLostPointerCapture: onPointerCancel,
  });

  return { order, held, status, marker, gripProps };
}
