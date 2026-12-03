/**
 * Where focus goes when the thing that had it disappears (a removed row, a deleted preset, brand,
 * template...): the first item after `anchor` that is still there, else the nearest one before it,
 * else null, and the caller falls back to the list's heading or input.
 * `order` is the list as it was before the removal; `anchor` is the removed item focus was on
 * (for several at once, the first of them in the list: see `firstRemoved`).
 */
export function focusAfterRemoval(order: readonly string[], removed: Iterable<string>, anchor: string): string | null {
  const gone = new Set(removed);
  gone.add(anchor);
  const at = order.indexOf(anchor);
  if (at < 0) return order.find((id) => !gone.has(id)) ?? null;
  for (let i = at + 1; i < order.length; i++) if (!gone.has(order[i]!)) return order[i]!;
  for (let i = at - 1; i >= 0; i--) if (!gone.has(order[i]!)) return order[i]!;
  return null;
}

/** The first of the removed items in list order (the anchor for a bulk removal). */
export function firstRemoved(order: readonly string[], removed: Iterable<string>): string | null {
  const gone = new Set(removed);
  return order.find((id) => gone.has(id)) ?? null;
}
