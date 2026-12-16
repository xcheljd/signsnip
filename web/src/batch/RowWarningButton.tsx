import { useState } from "react";
import { TriangleAlertIcon, WandSparklesIcon } from "lucide-react";
import { count } from "../../../src/core/words";
import { ACTION_LABEL, type RowWarning, type WarningAction } from "../rowWarnings";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * The red triangle on a batch row: a button, so a finger can open it too. It opens a popover with
 * the row's warnings and the same fix-it buttons as the warning list above the batch. Mouse users
 * still get the text as a tooltip on hover; the tooltip stays off while the popover is open.
 */
export function RowWarningButton({ row, list, act }: { row: number; list: RowWarning[]; act: (a: WarningAction, row: number, brandId: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip disabled={open}>
        <TooltipTrigger render={
          <PopoverTrigger render={<Button type="button" variant="ghost" size="icon-xs" className="text-destructive hover:text-destructive aria-expanded:text-destructive" aria-label={`Warning for row ${row + 1}`} />} />
        }>
          <TriangleAlertIcon />
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">{list.map((w) => w.message).join(" ")}</TooltipContent>
      </Tooltip>
      <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)]">
        <PopoverHeader><PopoverTitle>Row {row + 1} has {count(list.length, "warning")}</PopoverTitle></PopoverHeader>
        <ul className="flex flex-col gap-3">
          {list.map((w, k) => (
            <li key={k} className="flex flex-col gap-2">
              <p>{w.message}</p>
              {w.actions.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {w.actions.map((a) => (
                    <Button key={a} type="button" size="sm" variant="outline" onClick={() => { setOpen(false); act(a, row, w.brandId); }}>
                      {a === "remove-background" && <WandSparklesIcon data-icon="inline-start" />}{ACTION_LABEL[a]}
                    </Button>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
