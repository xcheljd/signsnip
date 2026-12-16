import { useState } from "react";
import { ChevronDownIcon, CopyIcon, Trash2Icon, XIcon } from "lucide-react";
import { money } from "../../../src/core/layout";
import { withKind, withTemplate } from "../../../src/core/template";
import type { Sign, Template } from "../../../src/core/types";
import { count } from "../../../src/core/words";
import type * as api from "../api";
import { enterToAct } from "../enterKey";
import { focusInside } from "../focusRecovery";
import { NumField } from "../NumField";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Field, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { IconButton } from "./IconButton";
import { uid, type Update } from "./shared";

/**
 * The bar over the table while rows are ticked: Percent, Price and Copies for all of them, Brand and
 * Template behind "More", Duplicate and Remove. BatchPanel keeps `moreOpen` (it outlives the bar, which
 * goes when nothing is ticked) and `removeRows` (rows' own Remove buttons use it too).
 */
export function BulkBar({ sel, selected, setSelected, brands, templates, update, headerHeight, moreOpen, setMoreOpen, removeRows }: {
  sel: Sign[]; selected: Set<string>; setSelected: (s: Set<string>) => void; brands: api.BrandWithLogo[]; templates: Template[];
  update: Update; headerHeight: number; moreOpen: boolean; setMoreOpen: (open: boolean) => void;
  removeRows: (ids: string[], label: string, from: Element | null, control: (row: HTMLElement) => HTMLElement | null) => void;
}) {
  const patchSelected = (patch: Partial<Sign>, label: string) =>
    update((b) => ({ ...b, items: b.items.map((s) => (selected.has(s.id) ? { ...s, ...patch } : s)) }), { undo: `${label} on ${count(sel.length, "row")}` });
  return (
    // From md up the bar sticks just under the app header while the batch card is on screen, so rows
    // picked far down can be changed without scrolling back. The bg-card wrapper is its opaque base
    // (the tinted bar alone would let rows show through); -mt-2/pt-2 keep a strip of it above the bar
    // without moving anything. Phones keep the bar in the flow: there it is several rows tall.
    <div data-slot="bulk-bar-sticky" className="z-[5] bg-card md:sticky md:-mt-2 md:pt-2" style={{ top: headerHeight }}>
    {/* labels sit beside their controls and every control is one height (32 px, 44 px on touch).
        Brand and Template are used less: they sit behind "More", which opens them in place in the same bar,
        so the bar takes one row on a wide screen and two on an iPad instead of three or four. */}
    <div data-slot="bulk-bar" className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-lg border bg-muted/50 px-2.5 py-1.5">
      <div className="flex items-center gap-0.5 text-sm font-medium">
        {count(sel.length, "row")} selected
        <IconButton label="Deselect all" size="icon" onClick={() => setSelected(new Set())}><XIcon /></IconButton>
      </div>
      <BulkNumber label="Percent" className="w-28 pointer-coarse:w-36" after="%" emptyStart={50} min={1} max={99} onApply={(n) => update((b) => ({ ...b, items: b.items.map((s) => (selected.has(s.id) ? { ...withKind(s, "percent", templates), percent: n } : s)) }), { undo: `Set ${n}% off on ${count(sel.length, "row")}` })} />
      <BulkNumber label="Price" className="w-44 pointer-coarse:w-48" before="$" decimals={2} emptyStart={100} min={0.01} max={999999} onApply={(n) => update((b) => ({ ...b, items: b.items.map((s) => (selected.has(s.id) ? { ...withKind(s, "price", templates), price: n } : s)) }), { undo: `Set price ${money(n)} on ${count(sel.length, "row")}` })} />
      <BulkNumber label="Copies" className="w-28 pointer-coarse:w-36" emptyStart={1} min={1} max={200} onApply={(n) => patchSelected({ copies: n }, `Set ${n} copies`)} />
      {/* contents: the trigger and the opened fields stay items of this bar, as before; keepMounted: the closed
          fields stay in the page, hidden, as they did */}
      <Collapsible open={moreOpen} onOpenChange={setMoreOpen} className="contents">
      <CollapsibleTrigger render={<Button type="button" variant="ghost" />}>
        More<ChevronDownIcon data-icon="inline-end" className={cn("transition-transform", moreOpen && "rotate-180")} />
      </CollapsibleTrigger>
      <CollapsibleContent keepMounted className="contents">
      <Field orientation="horizontal" className="w-auto gap-1">
        <FieldLabel htmlFor="bulk-brand">Brand</FieldLabel>
        <Select items={brands.map((b) => ({ value: b.id, label: b.name }))} value={null as unknown as string}
          onValueChange={(v) => v && patchSelected({ brandId: v }, `Brand → ${brands.find((b) => b.id === v)?.name}`)}>
          <SelectTrigger id="bulk-brand" className="w-44"><SelectValue placeholder="Change to…" /></SelectTrigger>
          <SelectContent><SelectGroup>{brands.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}</SelectGroup></SelectContent>
        </Select>
      </Field>
      <Field orientation="horizontal" className="w-auto gap-1">
        <FieldLabel htmlFor="bulk-template">Template</FieldLabel>
        <Select items={templates.map((t) => ({ value: t.id, label: t.name }))} value={null as unknown as string}
          onValueChange={(v) => {
            const t = templates.find((x) => x.id === v);
            if (!t) return;
            update((b) => ({ ...b, items: b.items.map((s) => (selected.has(s.id) ? { ...withTemplate(s, t), price: t.kind === "price" ? (s.price ?? 199) : s.price } : s)) }),
              { undo: `Template → ${t.name} on ${count(sel.length, "row")}` });
          }}>
          <SelectTrigger id="bulk-template" className="w-44"><SelectValue placeholder="Change to…" /></SelectTrigger>
          <SelectContent><SelectGroup>{templates.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectGroup></SelectContent>
        </Select>
      </Field>
      </CollapsibleContent>
      </Collapsible>
      <div className="ml-auto flex gap-1.5">
        <Button type="button" variant="outline" onClick={() => update((b) => ({ ...b, items: b.items.flatMap((s) => (selected.has(s.id) ? [s, { ...s, id: uid() }] : [s])) }), { undo: `Duplicated ${count(sel.length, "row")}` })}>
          <CopyIcon data-icon="inline-start" />Duplicate
        </Button>
        {/* focus (if it was on this button, which goes with the bar) moves to the checkbox of the row after the first one removed */}
        <Button type="button" variant="destructive" onClick={(e) => {
          removeRows(sel.map((s) => s.id), `Removed ${count(sel.length, "row")}`, focusInside(e.currentTarget), (r) => r.querySelector<HTMLElement>("[role=checkbox]"));
          setSelected(new Set());
        }}>
          <Trash2Icon data-icon="inline-start" />Remove
        </Button>
      </div>
    </div>
    </div>
  );
}

function BulkNumber({ label, onApply, className = "w-40", ...num }: { label: string; onApply: (n: number) => void; className?: string } & Pick<React.ComponentProps<typeof NumField>, "min" | "max" | "decimals" | "before" | "after" | "emptyStart">) {
  const [v, setV] = useState<number | undefined>(undefined);
  return (
    <Field orientation="horizontal" className="w-auto gap-1">
      <FieldLabel htmlFor={`bulk-${label.toLowerCase()}`}>{label}</FieldLabel>
      <div className="flex gap-1">
        <NumField {...num} id={`bulk-${label.toLowerCase()}`} stepper={`bulk ${label.toLowerCase()}`} allowEmpty className={className} value={v} onChange={setV}
          onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => { if (enterToAct(e) && v) { e.preventDefault(); onApply(v); } }} />
        <Button type="button" variant="outline" disabled={!v} onClick={() => v && onApply(v)}>Set</Button>
      </div>
    </Field>
  );
}
