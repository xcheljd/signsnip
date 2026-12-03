import { useMemo, useRef } from "react";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Handlers = Record<string, (...args: any[]) => any>;

/**
 * The same functions on every render, each calling the newest version of its handler. A memoised
 * component given these (SignEditor) doesn't redraw just because its parent made new arrow functions.
 * The set of names must not change between renders.
 */
export function useStableHandlers<T extends Handlers>(handlers: T): T {
  const latest = useRef(handlers);
  latest.current = handlers;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => stableHandlers(Object.keys(handlers), () => latest.current) as T, []);
}

/** DOM-free core of useStableHandlers (tested): wrappers that look the handler up at call time. */
export function stableHandlers(names: string[], current: () => Handlers): Handlers {
  return Object.fromEntries(names.map((n) => [n, (...args: unknown[]) => current()[n]!(...args)]));
}
