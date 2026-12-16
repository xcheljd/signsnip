import { useRef, useState } from "react";
import { ArchiveIcon, FileDownIcon, FileUpIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { count } from "../../../src/core/words";
import type { Batch, SavedBatch } from "../../../src/core/types";
import * as api from "../api";
import { OpenBatchFile, ShareBatchDialog } from "../BatchFile";
import { enterToAct } from "../enterKey";
import { focusAfterRemoval } from "../focusNext";
import { byAttr, focusEl, focusInside, focusWhen } from "../focusRecovery";
import { LABEL_TEXT } from "../inputHints";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { IconButton } from "./IconButton";
import type { Update } from "./shared";

export function SavedBatches({ batch, saved, update, refresh }: { batch: Batch; saved: api.SavedSummary[]; update: Update; refresh: () => Promise<unknown> }) {
  const [name, setName] = useState("");
  const [open, setOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  /** the saved batch last loaded or saved here: the default name when sharing */
  const [current, setCurrent] = useState("");
  const sharedFile = useRef<HTMLInputElement>(null);
  const save = async () => {
    if (!name.trim()) return;
    try { await api.saveBatchAs(name.trim(), batch); await refresh(); toast(`Saved “${name.trim()}”`); setCurrent(name.trim()); setName(""); } catch (e) { toast.error((e as Error).message); }
  };
  /**
   * One tap deletes; the toast's Undo writes back exactly what was deleted (see restoreSavedBatch for a name reused since).
   * Focus, if it was on that Delete, goes to the next saved batch's Delete, else the one before, else the name box above the list.
   */
  const remove = async (s: api.SavedSummary, from: Element | null) => {
    const order = saved.map((x) => x.id);
    let full: SavedBatch;
    try {
      full = await api.loadSaved(s.id); // the whole thing, kept by the toast for Undo
      await api.deleteSaved(s.id);
      // focus moves before the row goes: the popover would otherwise take it itself
      const next = focusAfterRemoval(order, [s.id], s.id);
      if (from && document.activeElement === from) focusEl((next && byAttr("data-saved", next)?.querySelector<HTMLElement>("[data-saved-delete]")) || document.getElementById("save-name")!);
      await refresh();
    } catch (e) { toast.error((e as Error).message); return; }
    toast(`Deleted “${s.name}”`, {
      action: {
        label: "Undo",
        onClick: async (e) => {
          const undoFrom = focusInside(e.currentTarget);
          try {
            const back = await api.restoreSaved(full);
            await refresh();
            // the restored batch, if the list is still open; else the button that opens it
            if (undoFrom) focusWhen(() => true, () => byAttr("data-saved", back.id)?.querySelector<HTMLElement>("[data-saved-load]") ?? document.querySelector<HTMLElement>("[data-saved-trigger]"));
            toast(back.renamed ? `A batch called “${full.name}” was saved since, so the deleted one is back as “${back.name}”` : `“${full.name}” is back`);
          } catch (e) { toast.error(`Couldn't bring back “${full.name}”: ${(e as Error).message}`); }
        },
      },
    });
  };
  const load = async (s: api.SavedSummary) => {
    try {
      const full = await api.loadSaved(s.id);
      update(() => full.batch, { undo: `Loaded “${s.name}”` });
      setCurrent(s.name);
      setOpen(false);
    } catch (e) { toast.error((e as Error).message); }
  };
  return (
    <>
    <ShareBatchDialog open={sharing} onClose={() => setSharing(false)} batch={batch} defaultName={current || `Batch ${new Date().toLocaleDateString()}`} />
    <OpenBatchFile fileRef={sharedFile} update={update} refresh={refresh} />
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button type="button" variant="outline" size="sm" data-saved-trigger="" />}><ArchiveIcon data-icon="inline-start" />Saved batches</PopoverTrigger>
      <PopoverContent align="end" className="w-80" aria-label="Saved batches">
        <div className="flex flex-col gap-3">
          <Field>
            <FieldLabel htmlFor="save-name">Save this batch</FieldLabel>
            <InputGroup>
              <InputGroupInput id="save-name" placeholder="e.g. Holiday sale" value={name} {...LABEL_TEXT}
                onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (enterToAct(e)) void save(); }} />
              <InputGroupAddon align="inline-end"><InputGroupButton variant="default" disabled={!name.trim() || !batch.items.length} onClick={save}>Save</InputGroupButton></InputGroupAddon>
            </InputGroup>
          </Field>
          <Separator />
          {saved.length === 0 ? <p className="text-sm text-muted-foreground">No saved batches yet.</p> : (
            <div className="flex max-h-72 flex-col gap-1 overflow-y-auto">
              {saved.map((s) => (
                <div key={s.id} data-saved={s.id} className="flex items-center gap-2 rounded-md p-1 hover:bg-muted">
                  <button type="button" data-saved-load="" className="flex min-w-0 flex-1 flex-col items-start rounded-sm px-1 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50" onClick={() => load(s)}>
                    <span className="truncate text-sm font-medium">{s.name}</span>
                    <span className="text-xs text-muted-foreground">{count(s.signs, "sign")} · {new Date(s.savedAt).toLocaleDateString()}</span>
                  </button>
                  <IconButton label={`Delete “${s.name}”`} data-saved-delete="" onClick={(e) => remove(s, focusInside(e.currentTarget))}><Trash2Icon /></IconButton>
                </div>
              ))}
            </div>
          )}
          <p className="text-xs text-muted-foreground">Loading replaces the current batch. You can undo it.</p>
          <Separator />
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">Send to another device or store</p>
            <div className="flex flex-col gap-2 *:justify-start">
              <Button type="button" variant="outline" size="sm" disabled={!batch.items.length} onClick={() => { setOpen(false); setSharing(true); }}>
                <FileDownIcon data-icon="inline-start" />Share as a file…
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => { setOpen(false); sharedFile.current?.click(); }}>
                <FileUpIcon data-icon="inline-start" />Open a shared file…
              </Button>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
    </>
  );
}
