import { useEffect, useState } from "react";
import { count } from "../../../src/core/words";
import { DownloadIcon, UploadIcon } from "lucide-react";
import { toast } from "sonner";
import { type Template } from "../../../src/core/types";
import * as api from "../api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { LABEL_TEXT } from "../inputHints";

/** Pick templates and download them as one set file. */
export function ExportDialog({ open, onOpenChange, templates, current, dirty }: { open: boolean; onOpenChange: (o: boolean) => void; templates: Template[]; current: string; dirty: boolean }) {
  const [picked, setPicked] = useState<Set<string>>(new Set([current]));
  const [name, setName] = useState("");
  useEffect(() => { if (open) setPicked(new Set([current])); }, [open, current]);
  const all = picked.size === templates.length;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Export a template set</DialogTitle>
          <DialogDescription>Saves the chosen layouts to a .signsnip.json file you can keep, back up or import on another computer.</DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor="set-name">Set name</FieldLabel>
          <Input id="set-name" placeholder="e.g. Holiday 2026" value={name} {...LABEL_TEXT} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field>
          <div className="flex items-center justify-between">
            <FieldLabel>Templates</FieldLabel>
            <Button type="button" size="xs" variant="ghost" onClick={() => setPicked(all ? new Set() : new Set(templates.map((t) => t.id)))}>{all ? "Select none" : "Select all"}</Button>
          </div>
          <div className="flex max-h-64 flex-col gap-2 overflow-y-auto rounded-lg border p-3">
            {templates.map((t) => (
              <Field key={t.id} orientation="horizontal">
                <Checkbox id={`ex-${t.id}`} checked={picked.has(t.id)} onCheckedChange={(c) => { const n = new Set(picked); if (c) n.add(t.id); else n.delete(t.id); setPicked(n); }} />
                <FieldLabel htmlFor={`ex-${t.id}`} className="font-normal">{t.name} <span className="text-muted-foreground">· {t.kind === "price" ? "price" : "percent"}</span></FieldLabel>
              </Field>
            ))}
          </div>
          {dirty && picked.has(current) && <FieldDescription>The current template has unsaved edits. The file gets the last saved version.</FieldDescription>}
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={!picked.size} onClick={async () => {
            try {
              api.saveDownload(await api.exportTemplates([...picked], name));
              onOpenChange(false); toast(`Exported ${count(picked.size, "template")}`);
            } catch (e) { toast.error((e as Error).message); }
          }}>
            <DownloadIcon data-icon="inline-start" />Download
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** What a set file holds, which of it to take, and what to do with templates that differ from yours. */
export function ImportDialog({ data, onClose, onDone }: { data: { raw: unknown; preview: api.SetPreview }; onClose: () => void; onDone: (r: api.ImportResult) => Promise<void> }) {
  const rows = data.preview.templates;
  const [picked, setPicked] = useState<Set<string>>(new Set(rows.filter((r) => r.status !== "same").map((r) => r.id)));
  const [mode, setMode] = useState<"keep-both" | "replace">("keep-both");
  const conflicts = rows.filter((r) => r.status === "conflict" && picked.has(r.id)).length;
  const STATUS = { new: { label: "New", variant: "secondary" }, same: { label: "Already have it", variant: "outline" }, conflict: { label: "Differs from yours", variant: "destructive" } } as const;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Import {data.preview.name ? `“${data.preview.name}”` : "template set"}</DialogTitle>
          <DialogDescription>{count(rows.length, "template")}, exported {new Date(data.preview.exportedAt).toLocaleDateString()}.</DialogDescription>
        </DialogHeader>
        <div className="flex max-h-64 flex-col gap-2 overflow-y-auto rounded-lg border p-3">
          {rows.map((r) => (
            <Field key={r.id} orientation="horizontal" data-disabled={r.status === "same" || undefined}>
              <Checkbox id={`im-${r.id}`} disabled={r.status === "same"} checked={picked.has(r.id)} onCheckedChange={(c) => { const n = new Set(picked); if (c) n.add(r.id); else n.delete(r.id); setPicked(n); }} />
              <FieldLabel htmlFor={`im-${r.id}`} className="flex-1 font-normal">{r.name}</FieldLabel>
              <Badge variant={STATUS[r.status].variant}>{STATUS[r.status].label}</Badge>
            </Field>
          ))}
        </div>
        {conflicts > 0 && (
          <Field>
            <FieldLabel>When a template differs from yours</FieldLabel>
            <RadioGroup value={mode} onValueChange={(v) => setMode(v as "keep-both" | "replace")}>
              <Field orientation="horizontal"><RadioGroupItem value="keep-both" id="m-keep" /><FieldLabel htmlFor="m-keep" className="font-normal">Keep both (import as a copy)</FieldLabel></Field>
              <Field orientation="horizontal"><RadioGroupItem value="replace" id="m-replace" /><FieldLabel htmlFor="m-replace" className="font-normal">Replace mine with the imported one</FieldLabel></Field>
            </RadioGroup>
          </Field>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!picked.size} onClick={async () => {
            try { const r = await api.importSet(data.raw, mode, [...picked]); onClose(); await onDone(r); } catch (e) { toast.error((e as Error).message); }
          }}><UploadIcon data-icon="inline-start" />Import {picked.size || ""}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
