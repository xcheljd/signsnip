import { useId, useMemo, useRef, useState } from "react";
import { count } from "../../src/core/words";
import { RulerIcon, Trash2Icon, Undo2Icon } from "lucide-react";
import { MAX_PAGES, pageFill, sheetGeometry } from "../../src/core/geometry";
import type { Batch, Template, Warning } from "../../src/core/types";
import type * as api from "./api";
import { pageMeter } from "./pageMeter";
import { panelGroups } from "./warningPanel";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { warningsByRow, type WarningAction } from "./rowWarnings";
import { firstRemoved, focusAfterRemoval } from "./focusNext";
import { byAttr, focusWhen } from "./focusRecovery";
import { moveItem } from "./rowReorder";
import { useRowReorder } from "./useRowReorder";
import type { RowApi } from "./batch/BatchRow";
import { BatchTable } from "./batch/BatchTable";
import { BulkBar } from "./batch/BulkBar";
import { PageMeter } from "./batch/PageMeter";
import { SavedBatches } from "./batch/SavedBatches";
import type { Update } from "./batch/shared";
import { useHeaderHeight } from "./batch/useHeaderHeight";
import { WarningsPanel } from "./batch/WarningsPanel";

// the Make signs batch card. Its parts live in ./batch/; these were exported from here before the split
// and still are, so App and BrandsTab import them as they did
export { moveItem };
export { offerText } from "./batch/BatchRow";
export { PrintSettings } from "./batch/PrintSettings";
export { RowLogo } from "./batch/RowLogo";
export { useHeaderHeight };

const rowEl = (id: string) => byAttr("data-row-id", id);
const batchHeading = () => document.getElementById("batch-heading");

export function BatchPanel({
  batch, update, undo, canUndo, brands, saved, warnings, templates, editingId, flashId, selected, setSelected,
  onEdit, onPrint, onExport, onCalibrate, onFixBg, onGoToBrand, onOpenTemplate, refresh, calibrated, setCalibrated,
}: {
  batch: Batch; update: Update; undo: () => void; canUndo: boolean;
  brands: api.BrandWithLogo[]; saved: api.SavedSummary[]; warnings: Warning[]; templates: Template[];
  /** flashId: the row just updated, highlighted for a moment after the page returns to it */
  editingId: string | null; flashId: string | null; selected: Set<string>; setSelected: (s: Set<string>) => void;
  onEdit: (i: number) => void; onPrint: () => void; onExport: () => void; onCalibrate: () => void;
  onFixBg: (brandId: string) => void; onGoToBrand: (brandId: string) => void; onOpenTemplate: (row: number) => void; refresh: () => Promise<unknown>;
  calibrated: boolean; setCalibrated: (v: boolean) => void;
}) {
  const items = batch.items;
  const g = sheetGeometry(batch.options);
  const total = items.reduce((a, s) => a + s.copies, 0);
  const fill = pageFill(total, g.perPage);
  const meter = pageMeter(total, g.perPage, items.length);
  const headerHeight = useHeaderHeight();
  // the same Map (and the same lists in it) until the warnings or the brands change, so rows can skip redrawing
  const warnRows = useMemo(() => warningsByRow(warnings, brands.map((b) => b.id)), [warnings, brands]);
  const act = (a: WarningAction, row: number, brandId: string) => {
    if (a === "remove-background") onFixBg(brandId);
    else if (a === "open-brand") onGoToBrand(brandId);
    else if (a === "open-designer") onOpenTemplate(row);
    else onEdit(row);
  };
  const sel = items.filter((s) => selected.has(s.id));
  /** the table's wrapper: the reorder measures rows in it and draws the drop line in it */
  const tableWrap = useRef<HTMLDivElement>(null);
  const reorder = useRowReorder({ items, update, wrap: tableWrap });
  const helpId = useId();
  /** the bulk bar's "More" (Brand, Template): stays as it was left while this tab is open */
  const [moreOpen, setMoreOpen] = useState(false);

  /** Undo from a removal's toast: when its Undo button had focus, focus goes to the first row it brought back. */
  const focusRestored = (id: string) => (focused: boolean) => {
    if (focused) focusWhen(() => !!rowEl(id), () => rowEl(id));
  };
  /**
   * Remove rows. If focus was on the control that goes away (a row's Remove, the bulk bar's Remove),
   * it moves to the same control on the next row left (else the one before, else the Batch heading).
   */
  const removeRows = (ids: string[], label: string, from: Element | null, control: (row: HTMLElement) => HTMLElement | null) => {
    const order = items.map((s) => s.id);
    const anchor = firstRemoved(order, ids);
    update((b) => ({ ...b, items: b.items.filter((s) => !ids.includes(s.id)) }), { undo: label, onUndo: anchor ? focusRestored(anchor) : undefined, animate: "now" });
    if (!from || !anchor) return;
    const next = focusAfterRemoval(order, ids, anchor);
    focusWhen(() => ids.every((id) => !rowEl(id)), () => { const r = next ? rowEl(next) : null; return (r && control(r)) ?? batchHeading(); }, from);
  };

  /** what a row's buttons do, always the newest (a row that skipped redrawing still calls these) */
  const rowApi = useRef<RowApi>(null!);
  rowApi.current = {
    edit: onEdit, update, act,
    toggle: (id, on) => { const n = new Set(selected); if (on) n.add(id); else n.delete(id); setSelected(n); },
    remove: (s, i, from) => removeRows([s.id], `Removed row ${i + 1}`, from, (r) => r.querySelector<HTMLElement>("[data-row-action=remove]")),
  };

  const setOptions = (patch: Partial<Batch["options"]>) => update((b) => ({ ...b, options: { ...b.options, ...patch } }));

  return (
    // overflow-visible: the card's default overflow-hidden would make it the bulk bar's scroll box, and the bar would never stick
    <Card className="overflow-visible lg:col-span-2">
      <CardHeader>
        <CardTitle id="batch-heading" tabIndex={-1} className="outline-none focus-visible:ring-3 focus-visible:ring-ring/50">Batch</CardTitle>
        <CardDescription>
          {count(total, "sign")} · {count(total ? fill.pages : 0, "page")}
          {total > 0 && fill.pages >= MAX_PAGES - 2 && <span className="font-medium text-warning"> · {fill.pages} of {MAX_PAGES} pages max</span>}
        </CardDescription>
        <CardAction className="flex gap-2">
          <Button type="button" variant="ghost" size="sm" disabled={!canUndo} onClick={undo}><Undo2Icon data-icon="inline-start" />Undo</Button>
          <SavedBatches batch={batch} saved={saved} update={update} refresh={refresh} />
          <Button type="button" variant="ghost" size="sm" className="text-destructive hover:text-destructive" disabled={!items.length}
            onClick={() => { update((b) => ({ ...b, items: [] }), { undo: `Cleared ${count(items.length, "row")}` }); setSelected(new Set()); }}><Trash2Icon data-icon="inline-start" />Clear</Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {/* the one live region for moving rows (always in the page, so its first message is read) */}
        <p role="status" data-slot="reorder-status" className="sr-only">{reorder.status}</p>
        {!calibrated && items.length > 0 && (
          // the buttons sit beside the text while it has room (16rem) and wrap below it otherwise, so the text never runs under them
          <Alert className="has-data-[slot=alert-action]:pr-2.5">
            <RulerIcon />
            <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
              <div className="flex min-w-[min(100%,16rem)] flex-1 flex-col gap-0.5">
                <AlertTitle>First time printing on this printer?</AlertTitle>
                <AlertDescription>Print the check page and measure the box. If it isn't 47 × 70 mm, your print dialog is shrinking the page.</AlertDescription>
              </div>
              <AlertAction className="static ml-auto flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" onClick={onCalibrate}>Print check page</Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setCalibrated(true)}>My printer is fine</Button>
              </AlertAction>
            </div>
          </Alert>
        )}

        <WarningsPanel groups={panelGroups(warnings, brands.map((b) => b.id))} act={act} />

        {items.length === 0 ? (
          <Empty className="border border-dashed">
            <EmptyHeader>
              <EmptyTitle>Nothing in the batch yet</EmptyTitle>
              <EmptyDescription>Build a sign above and press Enter, or load a saved batch.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <>
            {sel.length > 0 && (
              <BulkBar sel={sel} selected={selected} setSelected={setSelected} brands={brands} templates={templates} update={update}
                headerHeight={headerHeight} moreOpen={moreOpen} setMoreOpen={setMoreOpen} removeRows={removeRows} />
            )}

            <BatchTable tableWrap={tableWrap} helpId={helpId} items={items} sel={sel} selected={selected} setSelected={setSelected}
              reorder={reorder} editingId={editingId} flashId={flashId} brands={brands} templates={templates} warnRows={warnRows} rowApi={rowApi} />

            {meter && <PageMeter meter={meter} update={update} />}
          </>
        )}

      </CardContent>
    </Card>
  );
}
