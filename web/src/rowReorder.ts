/**
 * Moving a batch row by its grip (pointer or keyboard): the decisions, without the DOM.
 * The row component measures and moves things; these say where a row lands, what a key does,
 * how fast the page scrolls near an edge and what a screen reader hears.
 */

/** `items` with the one at `from` taken out and put back at `to` (a new array). */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x!);
  return next;
}

/** How far (px) a pointer must travel on the grip before a press becomes a drag. */
export const DRAG_THRESHOLD = 3;

export const passedThreshold = (dx: number, dy: number) => Math.hypot(dx, dy) >= DRAG_THRESHOLD;

/**
 * Where a dragged row lands: its index once it is taken out and put back (`moveItem`'s `to`).
 * `mids` are the rows' layout midpoints in page coordinates (the dragged row's own is ignored);
 * the row goes before the first other row whose midpoint is below `y`, or at the end.
 */
export function dropIndex(mids: number[], from: number, y: number): number {
  let to = 0;
  mids.forEach((m, i) => { if (i !== from && m < y) to++; });
  return to;
}

/**
 * While a row is dragged from `from` toward `to`, how far (px) the row at layout index `k` moves
 * aside so the gap is where the dragged row will land: the rows it passes move by its `height`, up
 * when it goes down, down when it goes up. The others stay (0); the dragged row itself follows the
 * pointer instead (0 here).
 */
export function shiftFor(k: number, from: number, to: number, height: number): number {
  if (k === from) return 0;
  if (from < to && k > from && k <= to) return -height;
  if (to < from && k >= to && k < from) return height;
  return 0;
}

/**
 * Where the dragged row is drawn mid-drag (its translateY, px): held to the gap it will drop into, so it
 * never hangs over the rows around it. `tops` / `bottoms` are the rows' layout edges (page px, measured
 * once at the start). Going down, the rows it passes move up by its height and the gap ends where row
 * `to` ended; going up, the gap starts where row `to` started. Where it drops is still decided by the
 * pointer (`dropIndex`), not by this.
 */
export function slotOffset(tops: readonly number[], bottoms: readonly number[], from: number, to: number): number {
  if (to > from) return bottoms[to]! - bottoms[from]!;
  if (to < from) return tops[to]! - tops[from]!;
  return 0;
}

/** A keyboard step: ArrowUp / ArrowDown move one place, held at either end. null: not a move key. */
export function stepIndex(at: number, key: string, length: number): number | null {
  if (key === "ArrowUp") return Math.max(0, at - 1);
  if (key === "ArrowDown") return Math.min(length - 1, at + 1);
  return null;
}

/**
 * Auto-scroll while dragging: px to scroll per 16 ms frame. 0 away from the edges; inside an edge
 * zone (`zone` px from the top or bottom of the visible area) it grows toward the edge and keeps
 * growing past it, up to `max`. Negative scrolls up.
 */
export function edgeSpeed(y: number, top: number, bottom: number, zone = 56, max = 24): number {
  const z = Math.max(1, Math.min(zone, (bottom - top) / 3));
  if (y < top + z) return -Math.min(max, (max * (top + z - y)) / z);
  if (y > bottom - z) return Math.min(max, (max * (y - (bottom - z))) / z);
  return 0;
}

/** What the live region says. `row` is the row's number when it was picked up; positions count from 1. */
export const reorderText = {
  pickedUp: (row: number) => `Picked up row ${row}`,
  position: (row: number, position: number, total: number) => `Row ${row}, position ${position} of ${total}`,
  moved: (row: number, position: number) => `Moved row ${row} to position ${position}`,
  cancelled: () => "Move cancelled",
};

/** The grip's name and its keyboard help (aria-describedby). */
export const gripLabel = (row: number) => `Move row ${row}`;
export const GRIP_HELP = "Press Space to pick up the row, the up and down arrows to move it, Space to drop it, Escape to cancel. Alt with an arrow moves it one place.";
