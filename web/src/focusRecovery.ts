/**
 * Putting focus somewhere sensible after the focused thing went away (focusNext.ts picks where).
 * The change renders a little later (a save, a refresh, a dialog closing), so this waits for it:
 * once `ready()` says the change is on screen, it focuses `target()`.
 *
 * `from`: the element focus was on when the action started. Focus only moves while it is still
 * there or was lost: on the page body, or on a box that held `from` (a popover or dialog takes
 * focus itself when its focused control goes). If the user put it somewhere else meanwhile, it
 * stays. Without `from` (a dialog's confirm button, an Undo in a toast) focus always moves.
 */
export function focusWhen(ready: () => boolean, target: () => HTMLElement | null | undefined, from?: Element | null, frames = 90) {
  const holders = new Set<Element>();
  for (let p = from?.parentElement; p; p = p.parentElement) holders.add(p);
  let n = 0;
  const step = () => {
    if (from) {
      const a = document.activeElement;
      const lost = !a || a === document.body || a === from || !a.isConnected || holders.has(a);
      if (!lost) return;
    }
    const el = ready() ? target() : null;
    if (el && el.isConnected) { focusEl(el); return; }
    if (++n < frames) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/**
 * Focus an element; headings and other non-controls become focusable from script only (tabindex -1).
 * Focus leaving the toasts makes sonner put it back where it was before them, once: so a second
 * focus() wins when the first one was taken back at once.
 */
export function focusEl(el: HTMLElement) {
  if (el.tabIndex < 0 && !el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
  el.focus();
  if (document.activeElement !== el) el.focus();
}

/** The element focus is on now, when it is inside `scope` (the thing about to be removed); else null. */
export function focusInside(scope: Element | null | undefined): HTMLElement | null {
  const a = document.activeElement;
  return scope && a instanceof HTMLElement && a !== document.body && scope.contains(a) ? a : null;
}

export const byAttr = (attr: string, value: string, root: ParentNode = document) =>
  root.querySelector<HTMLElement>(`[${attr}="${CSS.escape(value)}"]`);
