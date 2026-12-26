import { GridIcon, ImageIcon, Redo2Icon, ScanEyeIcon, SquareDashedIcon, TypeIcon, Undo2Icon } from "lucide-react";
import { FIELD_LABELS } from "../../../src/core/template";
import { TEXT_FIELDS, type TextField } from "../../../src/core/types";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DesignToolbar, ToolbarButton } from "./DesignToolbar";

/** IconTip inside the design toolbar: an item of its roving focus (disabled, it stays reachable by the arrows) */
function ToolTip({ label, children, disabled, ...p }: { label: string } & React.ComponentProps<typeof Button>) {
  return (
    <Tooltip>
      <TooltipTrigger render={<ToolbarButton disabled={disabled} render={<Button type="button" variant="ghost" size="icon-sm" aria-label={label} focusableWhenDisabled {...p} />} />}>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/** The designer's toolbar: add text or a logo box, undo / redo, snap, boxes, and design or print preview. */
export function CanvasToolbar({ hasLogo, addText, addLogo, canUndo, canRedo, undo, redo, snap, setSnap, showBoxes, setShowBoxes, view, setView }: {
  hasLogo: boolean; addText: (field: TextField) => void; addLogo: () => void;
  canUndo: boolean; canRedo: boolean; undo: () => void; redo: () => void;
  snap: boolean; setSnap: (on: boolean) => void; showBoxes: boolean; setShowBoxes: (on: boolean) => void;
  view: "design" | "print"; setView: (v: "design" | "print") => void;
}) {
  return (
    <DesignToolbar label="Design tools" className="flex flex-wrap items-center gap-1">
      <DropdownMenu>
        <ToolbarButton render={<DropdownMenuTrigger render={<Button type="button" size="sm" variant="outline" />} />}><TypeIcon data-icon="inline-start" />Add text</ToolbarButton>
        <DropdownMenuContent align="start">
          <DropdownMenuGroup>
            <DropdownMenuLabel>What should it show?</DropdownMenuLabel>
            {TEXT_FIELDS.filter((f) => f !== "static").map((f) => <DropdownMenuItem key={f} onClick={() => addText(f)}>{FIELD_LABELS[f]}</DropdownMenuItem>)}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => addText("static")}>Fixed text (same on every sign)</DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {/* disabled (a logo box exists) it stays focusable, so the tooltip saying why still shows */}
      <Tooltip>
        <TooltipTrigger render={<ToolbarButton disabled={hasLogo} render={<Button type="button" size="sm" variant="outline" focusableWhenDisabled className="data-disabled:opacity-50" onClick={addLogo} />} />}>
          <ImageIcon data-icon="inline-start" />Add logo
        </TooltipTrigger>
        <TooltipContent>{hasLogo ? "This template already has a logo box. Select it to move or resize it." : "Add a box for the brand's logo"}</TooltipContent>
      </Tooltip>
      <ToolTip label="Undo (Ctrl+Z)" className="ml-1 data-disabled:opacity-50" disabled={!canUndo} onClick={undo}><Undo2Icon /></ToolTip>
      <ToolTip label="Redo (Ctrl+Shift+Z)" className="data-disabled:opacity-50" disabled={!canRedo} onClick={redo}><Redo2Icon /></ToolTip>
      <Tooltip>
        <TooltipTrigger render={<ToolbarButton render={<Toggle size="sm" variant="outline" className="ml-1" pressed={snap} onPressedChange={setSnap} aria-label="Snap" />} />}>
          <GridIcon /><span className="@max-[40rem]/tb:sr-only pointer-coarse:@max-[42rem]/tb:sr-only">Snap</span>
        </TooltipTrigger>
        <TooltipContent>Snap to 0.5 mm, the centre and other objects. Hold Alt to drag freely.</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger render={<ToolbarButton render={<Toggle size="sm" variant="outline" pressed={showBoxes} onPressedChange={setShowBoxes} aria-label="Show boxes" />} />}>
          <SquareDashedIcon /><span className="@max-[40rem]/tb:sr-only pointer-coarse:@max-[42rem]/tb:sr-only">Boxes</span>
        </TooltipTrigger>
        <TooltipContent>Show boxes</TooltipContent>
      </Tooltip>
      <ToggleGroup variant="outline" size="sm" spacing={0} className="ml-auto" aria-label="View" value={[view]} onValueChange={(v) => v[0] && setView(v[0] as "design" | "print")}>
        <ToggleGroupItem value="design">Design</ToggleGroupItem>
        <ToggleGroupItem value="print"><ScanEyeIcon />Print preview</ToggleGroupItem>
      </ToggleGroup>
    </DesignToolbar>
  );
}
