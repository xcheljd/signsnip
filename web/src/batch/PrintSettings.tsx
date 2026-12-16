import { ChevronDownIcon, RulerIcon, SlidersHorizontalIcon } from "lucide-react";
import type { Batch } from "../../../src/core/types";
import { printSummary } from "../printSummary";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Field, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { Update } from "./shared";

/**
 * Paper, layout, cut lines and the check page: they describe the print sheet, so they sit on it.
 * Closed, they are one line ("Letter · 10 per page · cut lines off") beside a "Print settings"
 * button that opens them in place; App remembers whether they were left open.
 */
export function PrintSettings({ options, update, onCalibrate, open, setOpen }: {
  options: Batch["options"]; update: Update; onCalibrate: () => void; open: boolean; setOpen: (open: boolean) => void;
}) {
  const setOptions = (patch: Partial<Batch["options"]>) => update((b) => ({ ...b, options: { ...b.options, ...patch } }));
  return (
    // controlled: App keeps `open` (and remembers it); keepMounted: the closed settings stay in the page, hidden, as they did
    <Collapsible open={open} onOpenChange={setOpen} className="flex flex-col gap-3">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <CollapsibleTrigger render={<Button type="button" variant="outline" />}>
        <SlidersHorizontalIcon data-icon="inline-start" />Print settings<ChevronDownIcon data-icon="inline-end" className={cn("transition-transform", open && "rotate-180")} />
      </CollapsibleTrigger>
      <span data-slot="print-summary" className="text-sm text-muted-foreground">{printSummary(options)}</span>
    </div>
    <CollapsibleContent keepMounted className="flex flex-wrap items-end gap-4">
      <Field className="w-40">
        <FieldLabel htmlFor="paper">Paper</FieldLabel>
        <Select value={options.paper} items={[{ value: "letter", label: "Letter" }, { value: "a4", label: "A4" }]} onValueChange={(v) => v && setOptions({ paper: v as "letter" | "a4" })}>
          <SelectTrigger id="paper" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent><SelectGroup><SelectItem value="letter">Letter</SelectItem><SelectItem value="a4">A4</SelectItem></SelectGroup></SelectContent>
        </Select>
      </Field>
      <Field className="w-56">
        <FieldLabel htmlFor="grid">Layout</FieldLabel>
        <Select value={options.grid} items={[{ value: "landscape-5x2", label: "Landscape · 5×2 (10/page)" }, { value: "portrait-4x3", label: "Portrait · 4×3 (12/page)" }]}
          onValueChange={(v) => v && setOptions({ grid: v as Batch["options"]["grid"] })}>
          <SelectTrigger id="grid" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent><SelectGroup><SelectItem value="landscape-5x2">Landscape · 5×2 (10/page)</SelectItem><SelectItem value="portrait-4x3">Portrait · 4×3 (12/page)</SelectItem></SelectGroup></SelectContent>
        </Select>
      </Field>
      <Field orientation="horizontal" className="h-8 w-auto items-center">
        <Checkbox id="cut" checked={options.cutMarks} onCheckedChange={(c) => setOptions({ cutMarks: c === true })} />
        <FieldLabel htmlFor="cut">Cut lines</FieldLabel>
      </Field>
      <Button type="button" variant="outline" className="ml-auto" onClick={onCalibrate}><RulerIcon data-icon="inline-start" />Print check page</Button>
    </CollapsibleContent>
    </Collapsible>
  );
}
