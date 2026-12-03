/**
 * Batch rows sliding to their new places (a move, an add, a remove, and their Undo) with a
 * same-document View Transition. Only the rows that change place get a `view-transition-name`, only
 * those on screen, and only while the transition runs. No transition without the API (the change
 * happens at once), with `prefers-reduced-motion: reduce`, or in a hidden tab. A new transition
 * skips one still running (the browser finishes it at once), so quick edits never queue up.
 * The look (200 ms, fades for rows that come or go) is in styles.css.
 */

/** Whether to animate at all. Kept DOM-free so it can be tested. */
export function transitionAllowed(env: { supported: boolean; reducedMotion: boolean; hidden: boolean }): boolean {
  return env.supported && !env.reducedMotion && !env.hidden;
}

/** The rows that change place between two orders (ids): moved, added or removed. Rows that stay put are left out. */
export function rowsThatMove(before: readonly string[], after: readonly string[]): string[] {
  const was = new Map(before.map((id, i) => [id, i]));
  const now = new Map(after.map((id, i) => [id, i]));
  const out = new Set<string>();
  for (const [id, i] of was) if (now.get(id) !== i) out.add(id);
  for (const id of after) if (!was.has(id)) out.add(id);
  return [...out];
}

export interface Box { top: number; bottom: number; left: number; right: number }
const overlaps = (a: Box, b: Box) => a.top < b.bottom && b.top < a.bottom && a.left < b.right && b.left < a.right;

/**
 * Whether the sticky bars (and toasts) must be captured above the rows. Capturing them costs a good part
 * of a move's frame, so it is skipped for the common case where it can't matter: two rows that swap
 * places (a one-step move: each lands exactly where the other was) and neither touches a bar now.
 * Anything else (longer moves, rows coming or going, a row under a bar) captures them as before.
 */
export function barsNeeded(moving: readonly Box[], bars: readonly Box[], swap: boolean): boolean {
  if (!swap) return true;
  return moving.some((r) => bars.some((b) => overlaps(r, b)));
}

type Doc = Document & { startViewTransition?: (update: () => void) => { finished: Promise<void>; ready: Promise<void>; updateCallbackDone: Promise<void>; skipTransition: () => void } };

/** sticky bars and toasts are captured too, above the rows (z-index in styles.css), so a sliding row never covers them */
const ABOVE = [
  ["[data-app-chrome]", "vt-app-chrome"], ["[data-slot=print-bar]", "vt-print-bar"],
  ["[data-slot=bulk-bar-sticky]", "vt-bulk-bar"], ["[data-sonner-toaster]", "vt-toasts"],
] as const;
/** how far outside the window a row may be and still get a name: rows about to slide into view */
const MARGIN = 200;
let generation = 0;

const rowEl = (id: string) => document.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(id)}"]`);
const near = (el: HTMLElement) => {
  const r = el.getBoundingClientRect();
  return r.height > 0 && r.bottom > -MARGIN && r.top < window.innerHeight + MARGIN;
};

/**
 * Run `update` (which must change the DOM synchronously, e.g. React's flushSync) as a transition of
 * the rows `ids`. Without a transition `atOnce` runs instead (default: `update`), so React can
 * batch it with the rest of the event.
 */
export function animateRows(ids: readonly string[], update: () => void, atOnce: () => void = update) {
  const doc = document as Doc;
  const allowed = transitionAllowed({
    supported: typeof doc.startViewTransition === "function",
    reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    hidden: document.visibilityState === "hidden",
  });
  const before = allowed ? ids.map(rowEl).filter((el): el is HTMLElement => !!el && near(el)) : [];
  // rows that aren't there yet (an add, an Undo of a remove) may come in on screen: only the render tells
  const coming = allowed && ids.some((id) => !rowEl(id));
  if (!before.length && !coming) { atOnce(); return; }

  const n = ++generation;
  const named = new Set<HTMLElement>();
  const nameOf = new Map(ids.map((id, k) => [id, `vt-row-${n}-${k}`]));
  const name = (el: HTMLElement, value: string) => { el.style.viewTransitionName = value; named.add(el); };
  const nameRows = (els: HTMLElement[]) => { for (const el of els) name(el, nameOf.get(el.dataset.rowId!)!); };
  const bars = ABOVE.flatMap(([sel, v]) => { const el = document.querySelector<HTMLElement>(sel); return el ? [{ el, v }] : []; });
  // a swap is two rows that are both on the page before and after (each takes the other's place)
  const swap = ids.length === 2 && before.length === 2;
  const withBars = barsNeeded(before.map((el) => el.getBoundingClientRect()), bars.map((b) => b.el.getBoundingClientRect()), swap);
  const nameAbove = () => { if (withBars) for (const b of bars) name(b.el, b.v); };

  nameRows(before);
  nameAbove();
  const t = doc.startViewTransition!(() => {
    update();
    // the rows in their new places (and rows that just came in) get the same names
    const after = ids.map(rowEl).filter((el): el is HTMLElement => !!el && near(el));
    nameRows(after);
    nameAbove();
    // nothing that moved is on screen (a row added far below): show the change without a transition
    if (!before.length && !after.length) t.skipTransition();
  });
  t.ready.catch(() => {});
  t.updateCallbackDone.catch(() => {});
  t.finished.catch(() => {}).finally(() => {
    // a newer transition may have named the same element since: leave its names alone
    for (const el of named) if (el.style.viewTransitionName.startsWith(`vt-row-${n}-`) || (n === generation && el.style.viewTransitionName.startsWith("vt-"))) el.style.viewTransitionName = "";
  });
}
