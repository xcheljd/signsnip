import type { PageMeter as Meter } from "../pageMeter";
import { Button } from "@/components/ui/button";
import type { Update } from "./shared";

/** The one-line page meter under the batch table and its Fill button (pageMeter.ts decides the text). */
export function PageMeter({ meter, update }: { meter: Meter; update: Update }) {
  return (
    <div data-slot="page-meter" className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground tabular-nums">
      <span>{meter.text}</span>
      {meter.fill && (
        <Button type="button" size="sm" variant="outline"
          onClick={() => { const f = meter.fill!; update((b) => ({ ...b, items: b.items.map((x, j) => (j === b.items.length - 1 ? { ...x, copies: x.copies + f.more } : x)) }), { undo: f.undo }); }}>
          {meter.fill.label}
        </Button>
      )}
    </div>
  );
}
