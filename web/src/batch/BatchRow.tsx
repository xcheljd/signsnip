import { memo } from "react";
import { CopyIcon, GripVerticalIcon, PencilIcon, Trash2Icon } from "lucide-react";
import { money } from "../../../src/core/layout";
import type { Sign } from "../../../src/core/types";
import type * as api from "../api";
import { NumField } from "../NumField";
import { focusInside } from "../focusRecovery";
import { gripLabel } from "../rowReorder";
import type { RowWarning, WarningAction } from "../rowWarnings";
import type { useRowReorder } from "../useRowReorder";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { TableCell, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { IconButton } from "./IconButton";
import { RowLogo } from "./RowLogo";
import { RowWarningButton } from "./RowWarningButton";
import { uid, type Update } from "./shared";

export const offerText = (s: Sign) =>
  s.kind === "price" && s.price ? `${s.priceLabel ? s.priceLabel.toUpperCase() + " " : ""}${money(s.price)}` : `${s.percent}%`;

export interface RowApi {
  edit: (i: number) => void; update: Update; act: (a: WarningAction, row: number, brandId: string) => void;
  toggle: (id: string, on: boolean) => void; remove: (s: Sign, i: number, from: Element | null) => void;
}

/**
 * One batch row. Memoised: it redraws only when one of its props changes (its sign, its place, being
 * held, ticked, edited or flashed, its brand, template name or warnings). The props are kept stable for
 * that: `s` is the same object until the row is edited (updates copy only the rows they change), brands
 * and warnings keep their identity while unchanged (App, BatchPanel), and the handlers go through
 * `rowApi`/`grip`, which always reach the newest code.
 */
export const BatchRow = memo(function BatchRow({ s, i, k, held, heldRow, checked, editing, flash, brand, templateName, warnings, helpId, grip, rowApi }: {
  s: Sign; i: number; k: number; held: boolean; heldRow: number | undefined; checked: boolean; editing: boolean; flash: boolean;
  brand: api.BrandWithLogo | undefined; templateName: string | undefined; warnings: RowWarning[] | undefined; helpId: string;
  grip: ReturnType<typeof useRowReorder>["gripProps"]; rowApi: React.RefObject<RowApi>;
}) {
  const text = [s.prefix, s.collection].filter(Boolean).join(" ");
  return (
    <TableRow
      data-row-id={s.id}
      data-flash={flash || undefined}
      data-held={held || undefined}
      // focusable from script only: after Update/Cancel the page returns focus to the row
      tabIndex={-1}
      data-state={editing || checked ? "selected" : undefined}
      // scroll margins: a row brought into view (keyboard move) clears the sticky header and bulk bar, and the print bar
      className={cn("scroll-mt-[calc(var(--chrome,0px)+4rem)] scroll-mb-20 outline-none max-md:grid max-md:grid-cols-[auto_minmax(0,1fr)_auto] max-md:items-center max-md:gap-x-2 max-md:gap-y-2 max-md:px-1 max-md:py-3",
        // lifted by a pointer: the real row moves (transform) into the gap where it would land, above the others, so the
        // cells keep their columns; the rows it passes move aside (transform). All glide unless the system asks for reduced motion
        "data-dragging:relative data-dragging:z-10 data-dragging:bg-card data-dragging:shadow-lg",
        "motion-safe:in-data-reordering:transition-transform motion-safe:in-data-reordering:duration-150",
        // rows that slide into place after a move, an add or a remove share one look (styles.css)
        "[view-transition-class:batch-row]",
        // held with the keyboard: ringed until it is dropped
        "data-held:ring-2 data-held:ring-primary data-held:ring-inset",
        // just updated: a primary tint and ring (not teal: teal means selected)
        flash && "bg-primary/10 ring-2 ring-primary ring-inset")}
    >
      {/* the grip fills its whole cell (32 px wide with a mouse, 60 px on touch, the row's height). It is a
          button: drag it (mouse, pen or finger; only the grip stops the page scrolling), or Space and the arrows */}
      <TableCell className="relative p-0 max-md:hidden">
        <button
          type="button"
          aria-label={gripLabel(heldRow ?? i + 1)}
          aria-describedby={helpId}
          {...grip(s, i)}
          aria-pressed={held}
          className="absolute inset-0 flex cursor-grab touch-none items-center justify-center text-muted-foreground outline-none select-none [-webkit-touch-callout:none] hover:bg-muted hover:text-foreground focus-visible:bg-muted focus-visible:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset active:cursor-grabbing aria-pressed:bg-primary/15 aria-pressed:text-foreground"
        >
          <GripVerticalIcon className="size-4" />
        </button>
      </TableCell>
      <TableCell className="max-md:p-0 max-md:pl-1">
        <Checkbox aria-label={`Select row ${i + 1}`} checked={checked} onCheckedChange={(c) => rowApi.current.toggle(s.id, !!c)} />
      </TableCell>
      <TableCell className="text-muted-foreground max-md:hidden">{k + 1}</TableCell>
      <TableCell className="max-md:min-w-0 max-md:p-0">
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-xs text-muted-foreground tabular-nums md:hidden">{k + 1}</span>
          <RowLogo brand={brand} />
          <span className="truncate" title={brand?.name ?? s.brandId}>{brand?.name ?? s.brandId}</span>
        </div>
      </TableCell>
      <TableCell className="max-md:col-span-3 max-md:row-start-2 max-md:p-0 max-md:pl-1 max-md:whitespace-normal md:whitespace-normal">
        <div className="flex flex-wrap items-center gap-2">
          {/* from md up: at most 2 lines (the title holds the whole text). A long text leaves 8rem beside it for the
              badges, but is never held under 9rem: in a narrower cell the badges move to the next line instead of
              squeezing it (flex-wrap moves them before anything shrinks). Short texts keep their own width. */}
          <span className="uppercase max-md:font-medium md:line-clamp-2 md:max-w-[max(calc(100%-8rem),min(100%,9rem))] md:wrap-break-word" title={text}>{text}</span>
          <Badge variant={s.kind === "price" ? "outline" : "secondary"}>{offerText(s)}</Badge>
          {s.kind === "price" && s.wasPrice && <span className="text-xs text-muted-foreground line-through">{money(s.wasPrice)}</span>}
          {templateName !== undefined && <Badge variant="outline" className="text-muted-foreground">{templateName}</Badge>}
          {warnings && <RowWarningButton row={i} list={warnings} act={(a, row, brandId) => rowApi.current.act(a, row, brandId)} />}
        </div>
      </TableCell>
      <TableCell className="max-md:col-span-3 max-md:row-start-3 max-md:p-0 max-md:pl-1">
        {/* touch screens from md up: 44 px − / + buttons need a wider box to leave room for 3 digits (max 200) */}
        <NumField className="h-7 w-24 max-md:w-40 md:pointer-coarse:w-32" stepper={`copies of row ${i + 1}`} stepWords={["Fewer", "More"]} aria-label={`Copies for row ${i + 1}`} value={s.copies} min={1} max={200}
          onChange={(n) => n && rowApi.current.update((b) => ({ ...b, items: b.items.map((x) => (x.id === s.id ? { ...x, copies: n } : x)) }), { coalesce: `qty-${s.id}` })} />
      </TableCell>
      <TableCell className="max-md:col-start-3 max-md:row-start-1 max-md:p-0">
        <div className="flex justify-end">
          <IconButton label="Edit" onClick={() => rowApi.current.edit(i)}><PencilIcon /></IconButton>
          <IconButton label="Duplicate" onClick={() => rowApi.current.update((b) => ({ ...b, items: [...b.items.slice(0, i + 1), { ...s, id: uid() }, ...b.items.slice(i + 1)] }))}><CopyIcon /></IconButton>
          <IconButton label="Remove" data-row-action="remove" onClick={(e) => rowApi.current.remove(s, i, focusInside(e.currentTarget))}><Trash2Icon /></IconButton>
        </div>
      </TableCell>
    </TableRow>
  );
});
