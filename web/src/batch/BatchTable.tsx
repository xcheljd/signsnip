import { resolveTemplate } from "../../../src/core/template";
import type { Sign, Template } from "../../../src/core/types";
import type * as api from "../api";
import { GRIP_HELP } from "../rowReorder";
import type { RowWarning } from "../rowWarnings";
import type { useRowReorder } from "../useRowReorder";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { BatchRow, type RowApi } from "./BatchRow";

/**
 * The batch table: its wrapper (the reorder measures rows in it and draws the drop line in it), the
 * header with Select all, and one BatchRow per sign. BatchPanel owns the reorder, the selection and
 * `rowApi`; this only lays them out.
 */
export function BatchTable({ tableWrap, helpId, items, sel, selected, setSelected, reorder, editingId, flashId, brands, templates, warnRows, rowApi }: {
  tableWrap: React.RefObject<HTMLDivElement | null>; helpId: string; items: Sign[]; sel: Sign[]; selected: Set<string>; setSelected: (s: Set<string>) => void;
  reorder: ReturnType<typeof useRowReorder>; editingId: string | null; flashId: string | null;
  brands: api.BrandWithLogo[]; templates: Template[]; warnRows: Map<number, RowWarning[]>; rowApi: React.RefObject<RowApi>;
}) {
  const brandOf = (id: string) => brands.find((b) => b.id === id);
  const allSelected = items.length > 0 && items.every((s) => selected.has(s.id));
  return (
    <>
      {/* phones: each row reflows into a small card (checkbox · brand · actions / full sign text / qty) */}
      {/* From md up the table has a fixed layout, so long names can't push Qty and Actions off the card:
          the narrow columns get set widths (the same as their content needed before; wider on touch, where
          buttons are 44 px), the brand gets 47% of what is left and the sign text the rest (the split
          ordinary names got before). 100cqw = this wrapper's width, i.e. the table's. */}
      <div ref={tableWrap} className="relative @container">
      <span id={helpId} hidden>{GRIP_HELP}</span>
      <Table className="md:table-fixed max-md:block max-md:[&_tbody]:block max-md:[&_thead]:hidden">
        <TableHeader>
          <TableRow>
            <TableHead className="w-8 pointer-coarse:w-15"><span className="sr-only">Reorder</span></TableHead>
            <TableHead className="w-8">
              <Checkbox aria-label="Select all rows" checked={allSelected} indeterminate={!allSelected && sel.length > 0}
                onCheckedChange={(c) => setSelected(c ? new Set(items.map((s) => s.id)) : new Set())} />
            </TableHead>
            <TableHead className="w-8">#</TableHead>
            <TableHead className="md:w-[calc((100cqw-20rem)*0.47)] md:pointer-coarse:w-[calc((100cqw-26rem)*0.47)]">Brand</TableHead>
            <TableHead>Sign</TableHead>
            <TableHead className="w-28 pointer-coarse:w-36">Qty</TableHead>
            <TableHead className="w-28 pointer-coarse:w-37 text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {/* in the batch's order, or while a row is held with the keyboard, in the order it would make
              (k: where it shows; i: the row's place in the batch, which every action and label uses) */}
          {reorder.order.map((s, k) => {
            const i = items.indexOf(s);
            const held = reorder.held?.id === s.id;
            // each row redraws only when something it shows changes (BatchRow): one row ticked, typed in or
            // moved no longer redraws all of them (on a 45-row batch that was most of an interaction's time)
            return (
              <BatchRow key={s.id} s={s} i={i} k={k} held={held} heldRow={held ? reorder.held!.row : undefined}
                checked={selected.has(s.id)} editing={s.id === editingId} flash={s.id === flashId}
                brand={brandOf(s.brandId)} templateName={s.templateId && s.templateId !== s.kind ? resolveTemplate(s, templates).name : undefined}
                warnings={warnRows.get(i)} helpId={helpId} grip={reorder.gripProps} rowApi={rowApi} />
            );
          })}
        </TableBody>
      </Table>
      </div>
    </>
  );
}
