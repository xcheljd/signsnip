import { Toolbar } from "@base-ui/react/toolbar";
import { rovingIndex, rovingMove } from "../roving";

/**
 * The designer's canvas toolbar: Base UI Toolbar (role="toolbar", one Tab stop, Left / Right between
 * its controls with wrap-around, the last one used kept as the Tab stop). Base UI leaves Home / End
 * off for toolbars; they are added here (first / last control). Its controls are `ToolbarButton`s,
 * a ToggleGroup's items join the same roving order by themselves.
 */
export function DesignToolbar({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  const ends = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const move = rovingMove(e.key, "horizontal", { alt: e.altKey, ctrl: e.ctrlKey, meta: e.metaKey });
    if (move !== "first" && move !== "last") return;
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>("button[tabindex]")].filter((el) => el.getClientRects().length > 0);
    const at = items.findIndex((el) => el === document.activeElement);
    if (at < 0) return;
    e.preventDefault();
    items[rovingIndex(at, move, items.length)]?.focus();
  };
  return <Toolbar.Root aria-label={label} className={className} onKeyDown={ends}>{children}</Toolbar.Root>;
}

export const ToolbarButton = Toolbar.Button;
