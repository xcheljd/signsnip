import { useLayoutEffect, useState } from "react";

/**
 * How tall the sticky app header is ([data-app-chrome]: it wraps on narrow screens, and the hosted
 * build adds its status bar), so the bulk bar sticks just under it. Re-measured when it changes size.
 */
export function useHeaderHeight() {
  const [h, setH] = useState(0);
  useLayoutEffect(() => {
    const el = document.querySelector<HTMLElement>("[data-app-chrome]");
    if (!el) return;
    const measure = () => setH(Math.ceil(el.getBoundingClientRect().height));
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(el);
    return () => sizes.disconnect();
  }, []);
  return h;
}
