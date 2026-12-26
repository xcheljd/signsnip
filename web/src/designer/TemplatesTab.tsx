import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { count } from "../../../src/core/words";
import {
  CopyIcon, DownloadIcon, FilePlus2Icon, GridIcon, ImageIcon, PlusIcon, Redo2Icon, RotateCcwIcon, SaveIcon,
  ScanEyeIcon, SquareDashedIcon, Trash2Icon, TriangleAlertIcon, TypeIcon, Undo2Icon, UploadIcon,
} from "lucide-react";
import { toast } from "sonner";
import { DEFAULT_TEMPLATES, FIELD_LABELS, describeOverflow, fitSign, fixedTexts, isBuiltin, letterIssues, newObjectId, overflowDetails, resolveTemplate, templateIssues } from "../../../src/core/template";
import { fitLogo } from "../../../src/core/layout";
import { DEFAULT_RULES, TEXT_FIELDS, type Rules, type Sign, type Template, type TemplateObject, type TextField } from "../../../src/core/types";
import * as api from "../api";
import { logoVersion, logosKey } from "../logoVersion";
import { usePdf } from "../App";
import { PdfView } from "../PdfView";
import { Inspector } from "./InspectorPanel";
import { browserMeasure, useSignFonts } from "./measure";
import { SignCanvas, TemplateThumb, type LogoSource } from "./SignCanvas";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { arrowsMoveFocus, controlHasKey, describeTarget, destructiveAllowed } from "./keys";
import { canvasFit } from "./canvasFit";
import { useMedia } from "./useMedia";
import { focusAfterRemoval } from "../focusNext";
import { byAttr, focusInside, focusWhen } from "../focusRecovery";
import { LABEL_TEXT } from "../inputHints";
import { useRoving } from "../useRoving";
import { useLeaveGuard } from "../leaveGuard";
import { dropDraft, findDraft, keepDraft } from "./draftStore";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { DesignToolbar, ToolbarButton } from "./DesignToolbar";

/** key-order-independent fingerprint (server JSON and local objects list keys in different orders) */
const canon = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canon) : v && typeof v === "object"
    ? Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([k, x]) => x !== undefined && k !== "updatedAt").sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, canon(x)]))
    : v;
const strip = (t: Template | null | undefined) => (t ? JSON.stringify(canon(t)) : "");
const OPTIONS = { grid: "landscape-5x2", paper: "letter", cutMarks: false } as const;
const LONG = "Deep Field Chronograph Automatic Edition";

function slugId(name: string, taken: Template[]) {
  const root = name.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 34) || "template";
  if (!taken.some((t) => t.id === root)) return root;
  let n = 2;
  while (taken.some((t) => t.id === `${root}-${n}`)) n++;
  return `${root}-${n}`;
}

export function sampleSign(t: Template, brand: api.BrandWithLogo | undefined, long: boolean): Sign {
  return {
    id: "sample", brandId: brand?.id ?? "sample", kind: t.kind, templateId: t.id, prefix: "SELECT",
    collection: long ? LONG : brand?.collections[0] ?? "Harbor Line", percent: 50, offLabel: "OFF*",
    price: 199, wasPrice: 395, priceLabel: "NOW", footer: "*MSRP", copies: 1,
  };
}
export const logoSource = (b: api.BrandWithLogo | undefined): LogoSource | null =>
  b?.logo ? { url: api.logoUrl(b.id, logoVersion(b)), aspect: b.logo.aspect, scale: b.logoScale } : null;

function IconTip({ label, children, ...p }: { label: string } & React.ComponentProps<typeof Button>) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Button type="button" variant="ghost" size="icon-sm" aria-label={label} {...p} />}>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
/** IconTip inside the design toolbar: an item of its roving focus (disabled, it stays reachable by the arrows) */
function ToolTip({ label, children, disabled, ...p }: { label: string } & React.ComponentProps<typeof Button>) {
  return (
    <Tooltip>
      <TooltipTrigger render={<ToolbarButton disabled={disabled} render={<Button type="button" variant="ghost" size="icon-sm" aria-label={label} focusableWhenDisabled {...p} />} />}>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function TemplatesTab({
  active, templates, brands, items, refresh, rules = DEFAULT_RULES,
  focus, loaded,
}: { /** the stored templates have arrived (until then `templates` are the built-in layouts) */ loaded: boolean; active: boolean; templates: Template[]; brands: api.BrandWithLogo[]; items: Sign[]; refresh: () => Promise<unknown>; rules?: Rules; focus?: { row: number; n: number } | null }) {
  const fontsReady = useSignFonts();
  const [currentId, setCurrentId] = useState(templates[0]?.id ?? "percent");
  const [previewRow, setPreviewRow] = useState<number | null>(null);
  const saved = templates.find((t) => t.id === currentId) ?? templates[0];
  const [draft, setDraftState] = useState<Template | null>(saved ? structuredClone(saved) : null);
  const draftRef = useRef(draft);
  const setDraft = (t: Template | null) => { draftRef.current = t; setDraftState(t); };
  const past = useRef<Template[]>([]);
  const future = useRef<Template[]>([]);
  const lastCoalesce = useRef<{ key: string; at: number } | null>(null);
  const [, bump] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [snap, setSnap] = useState(true);
  const [showBoxes, setShowBoxes] = useState(true);
  const [view, setView] = useState<"design" | "print">("design");
  const [brandId, setBrandId] = useState(brands[0]?.id ?? "");
  const [long, setLong] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  /** a template delete was confirmed: its dialog doesn't hand focus back to the Delete button */
  const deletingTemplate = useRef(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [importPreview, setImportPreview] = useState<{ raw: unknown; preview: api.SetPreview } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const column = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [canvasW, setCanvasW] = useState(420);
  const [chromeH, setChromeH] = useState(0);
  // three columns (list | canvas | inspector) from 1280 px; below that the list becomes a compact picker
  const wide = useMedia("(min-width: 80rem)");

  // canvas size from the space it has: the column's width and (from tablets up) the window's height (canvasFit.ts)
  useEffect(() => {
    const chrome = document.querySelector<HTMLElement>("[data-app-chrome]");
    const measure = () => {
      if (chrome) setChromeH(Math.round(chrome.getBoundingClientRect().height));
      const el = holder.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (!r.width) return; // tab hidden
      const cs = getComputedStyle(el);
      const root = document.documentElement; // clientHeight: the window without the browser's sliding toolbars, so scrolling doesn't resize it
      setCanvasW(canvasFit({
        viewportW: root.clientWidth, viewportH: root.clientHeight,
        holderW: el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
        above: r.top + window.scrollY + parseFloat(cs.paddingTop), below: parseFloat(cs.paddingBottom) + 8,
      }).width);
    };
    const ro = new ResizeObserver(measure);
    for (const el of [holder.current, column.current, chrome]) if (el) ro.observe(el);
    window.addEventListener("resize", measure);
    window.addEventListener("orientationchange", measure);
    measure();
    return () => { ro.disconnect(); window.removeEventListener("resize", measure); window.removeEventListener("orientationchange", measure); };
  }, [active, wide, !!draft]);
  // keep the open template in view inside the list's own scroll (never scrolls the page)
  useEffect(() => {
    const box = listRef.current;
    const el = box?.querySelector<HTMLElement>(`[data-template="${CSS.escape(currentId)}"]`);
    if (!box || !el) return;
    const b = box.getBoundingClientRect(), r = el.getBoundingClientRect();
    if (r.top < b.top) box.scrollTop += r.top - b.top - 4;
    else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom + 4;
  }, [currentId, wide, active, templates.length]);
  useEffect(() => { if (!brandId && brands[0]) setBrandId(brands[0].id); }, [brands, brandId]);

  const dirty = !!draft && strip(draft) !== strip(saved);
  // only real edits (see below: before the saved templates arrive the draft differs without any)
  const edited = dirty && past.current.length > 0;
  /** what a draft brought back from an earlier visit looked like: closing without touching it needs no question, it is still kept */
  const broughtBack = useRef("");
  const [backNote, setBackNote] = useState("");
  useLeaveGuard(edited && strip(draft) !== broughtBack.current);
  // unsaved edits are kept on this device as they are made, and go once they are saved, discarded or undone
  const [looked, setLooked] = useState(false);
  useEffect(() => {
    if (!looked) return;
    if (edited) keepDraft(draft!, strip(saved)); else { dropDraft(); setBackNote(""); }
  }, [looked, edited, draft, saved]);
  const templatesRef = useRef(templates);
  templatesRef.current = templates;
  // once per visit, when the stored templates are here: bring back edits an earlier visit left unsaved
  useEffect(() => {
    if (!loaded) return;
    let live = true;
    void (async () => {
      const found = await findDraft();
      if (found) {
        const { base } = found.draft;
        let t = found.draft.template, note = "";
        // "" = not stored (hosted); a request that fails altogether says nothing about the picture
        const url = t.background && api.backgroundUrl(t.background.image);
        if (url !== undefined && !(url && await fetch(url).then((r) => r.ok, () => true))) { t = { ...t, background: undefined }; note = " Its background picture is gone, so add that again."; }
        const now = templatesRef.current.find((x) => x.id === t.id);
        if (!live || past.current.length) { if (live) setLooked(true); return; } // already editing: it stays for the next visit
        if (now && strip(now) !== strip(t)) {
          if (base !== strip(now)) note += " The saved template has changed since, so saving replaces that newer version.";
          broughtBack.current = strip(t);
          keepDraft(t, base);
          past.current = [structuredClone(now)]; future.current = [];
          setCurrentId(t.id); setDraft(t); setSelected(null);
          setBackNote(`Your unsaved changes to “${t.name || "Untitled"}” from last time are back. Save the template to keep them, or discard them.${note}`);
        }
        dropDraft(found.key);
      }
      if (live) setLooked(true);
    })();
    return () => { live = false; };
  }, [loaded]);
  // follow the saved copy (after save / edits in another window) when nothing local is pending
  useEffect(() => {
    // "nothing pending" = not dirty, or no edits made yet (the first render starts from the built-in
    // layouts before the saved ones arrive, which would otherwise look like unsaved changes)
    if (saved && (!dirty || !past.current.length) && strip(saved) !== strip(draftRef.current)) setDraft(structuredClone(saved));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved?.id, strip(saved)]);

  const open = (id: string) => {
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    setCurrentId(id); setDraft(structuredClone(t)); setSelected(null);
    past.current = []; future.current = []; bump((n) => n + 1);
  };
  const requestOpen = (id: string) => { if (id === currentId) return; if (dirty) setPending(id); else open(id); };
  // the template list's one Tab stop: the open template, or the one focused since it opened
  const templateList = useRoving({
    ids: templates.map((t) => t.id), preferred: currentId, orientation: "vertical", wrap: false,
    labels: (id) => (id === currentId ? draftRef.current?.name : templates.find((t) => t.id === id)?.name) || "Untitled",
    onActivate: requestOpen,
  });
  const resetList = templateList.reset;
  const listId = useId();
  useEffect(() => { resetList(); }, [currentId, resetList]);
  // "See it in the designer" from Make signs: open that row's template and show the row on the canvas
  useEffect(() => {
    if (!focus) return;
    const s = items[focus.row];
    if (!s) return;
    requestOpen(resolveTemplate(s, templates).id);
    setPreviewRow(focus.row); setBrandId(s.brandId); setLong(false); setView("design");
    selectProblem.current = focus.row;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.n]);
  const selectProblem = useRef<number | null>(null);

  /** apply an edit with undo history (coalesce = merge rapid edits of one control into one step) */
  const change = useCallback((fn: (t: Template) => Template, coalesce?: string) => {
    const cur = draftRef.current;
    if (!cur) return;
    const next = fn(cur);
    if (strip(next) === strip(cur)) return;
    const now = Date.now();
    const merge = coalesce && lastCoalesce.current?.key === coalesce && now - lastCoalesce.current.at < 900;
    if (!merge) { past.current.push(cur); if (past.current.length > 200) past.current.shift(); }
    lastCoalesce.current = coalesce ? { key: coalesce, at: now } : null;
    future.current = [];
    setDraft(next); bump((n) => n + 1);
  }, []);
  const undo = useCallback(() => {
    const prev = past.current.pop(); const cur = draftRef.current;
    if (!prev || !cur) return;
    future.current.push(cur); lastCoalesce.current = null; setDraft(prev); bump((n) => n + 1);
  }, []);
  const redo = useCallback(() => {
    const next = future.current.pop(); const cur = draftRef.current;
    if (!next || !cur) return;
    past.current.push(cur); setDraft(next); bump((n) => n + 1);
  }, []);

  const setObj = (id: string, patch: Partial<TemplateObject>, coalesce?: string) =>
    change((t) => ({ ...t, objects: t.objects.map((o) => (o.id === id ? ({ ...o, ...patch } as TemplateObject) : o)) }), coalesce ?? `${id}:${Object.keys(patch).join(",")}`);
  /**
   * Delete an object. When focus was in its inspector (its Delete button), which goes with it, focus moves to the
   * next object in the template's Objects list (else the one before, else the list's heading). The canvas keeps
   * focus after the Delete key: it doesn't go away.
   */
  const removeObj = (id: string) => {
    const from = focusInside(document.querySelector("[data-object-inspector]"));
    const order = draftRef.current?.objects.map((o) => o.id) ?? [];
    change((t) => ({ ...t, objects: t.objects.filter((o) => o.id !== id) })); setSelected(null);
    if (!from) return;
    const next = focusAfterRemoval(order, [id], id);
    focusWhen(() => !from.isConnected, () => (next && byAttr("data-object-item", next)) || document.getElementById("objects-heading"), from);
  };
  const duplicateObj = (id: string) => {
    const t = draftRef.current; const o = t?.objects.find((x) => x.id === id);
    if (!t || !o) return;
    const copy = { ...o, id: newObjectId(t, o.type === "logo" ? "logo" : o.field === "static" ? "static" : o.field), x: o.x + 2, y: o.y + 2 } as TemplateObject;
    change((tt) => ({ ...tt, objects: [...tt.objects, copy] })); setSelected(copy.id);
  };
  /** top of the tallest empty horizontal band (so new text doesn't land on top of something) */
  const freeSpot = (t: Template, want = 8) => {
    const m = t.safeMargin;
    const spans = t.objects.map((o) => [o.y, o.y + o.h] as const).sort((a, b) => a[0] - b[0]);
    let best = { y: 30, gap: 0 }, cursor = m;
    for (const [a, b] of [...spans, [70 - m, 70 - m] as const]) {
      if (a - cursor > best.gap) best = { y: cursor, gap: a - cursor };
      cursor = Math.max(cursor, b);
    }
    const h = Math.max(4, Math.min(want, best.gap));
    return { y: Math.round((best.y + (best.gap - h) / 2) * 2) / 2, h: Math.round(h * 2) / 2 };
  };
  const addText = (field: TextField) => {
    const t = draftRef.current; if (!t) return;
    const spot = freeSpot(t);
    const o: TemplateObject = {
      id: newObjectId(t, field === "static" ? "static" : field), type: "text", field, text: field === "static" ? "NEW TEXT" : "",
      x: 4, y: spot.y, w: 39, h: spot.h, size: Math.min(14, Math.max(7, spot.h * 1.9)), minSize: 7, weight: "bold", align: "center", vAlign: "middle",
      maxLines: field === "heading" ? 3 : field === "collection" ? 2 : 1, balance: false, lineSpacing: 1, uppercase: true, strike: field === "was", color: "#000000",
    };
    change((tt) => ({ ...tt, objects: [...tt.objects, o] })); setSelected(o.id);
  };
  const addLogo = () => {
    const t = draftRef.current; if (!t) return;
    const o: TemplateObject = { id: newObjectId(t, "logo"), type: "logo", x: 4, y: 5, w: 39, h: 15 };
    change((tt) => ({ ...tt, objects: [o, ...tt.objects] })); setSelected(o.id);
  };

  const save = useCallback(async () => {
    const t = draftRef.current; if (!t) return;
    if (!t.name.trim()) { toast.error("Give the template a name"); return; }
    try { await api.saveTemplate(t); await refresh(); toast(`Saved “${t.name}”. Every sign using it is updated.`); } catch (e) { toast.error((e as Error).message); }
  }, [refresh]);
  const revert = () => { if (saved) { setDraft(structuredClone(saved)); past.current = []; future.current = []; setSelected(null); bump((n) => n + 1); } };

  const createFrom = async (base: Template, name: string) => {
    const t: Template = { ...structuredClone(base), id: slugId(name, templates), name, updatedAt: undefined };
    try { await api.saveTemplate(t); await refresh(); open(t.id); setCurrentId(t.id); toast(`Created “${name}”`); } catch (e) { toast.error((e as Error).message); }
  };
  // `open` reads from `templates`, which only updates after refresh; follow currentId once it appears
  useEffect(() => {
    if (draft && draft.id !== currentId) {
      const t = templates.find((x) => x.id === currentId);
      if (t) { setDraft(structuredClone(t)); past.current = []; future.current = []; setSelected(null); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templates, currentId]);

  // keyboard: only while this tab is showing
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const t = describeTarget(e.target as HTMLElement);
      if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); save(); return; } // save works everywhere
      // typing, or operating a menu / dialog / control: the key belongs to it, not to the canvas
      if (controlHasKey(t)) return;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); return; }
      if (!selected) return;
      if (mod && e.key.toLowerCase() === "d") { e.preventDefault(); duplicateObj(selected); return; }
      if (e.key === "Delete" || e.key === "Backspace") { if (!destructiveAllowed(t)) return; e.preventDefault(); removeObj(selected); return; }
      if (e.key === "Escape") { setSelected(null); return; }
      const step = e.shiftKey ? 1 : 0.1;
      const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
      if (d && !arrowsMoveFocus(t)) {
        e.preventDefault();
        const o = draftRef.current?.objects.find((x) => x.id === selected);
        if (o) setObj(selected, { x: Math.round((o.x + d[0]!) * 100) / 100, y: Math.round((o.y + d[1]!) * 100) / 100 }, `nudge:${selected}`);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const brand = brands.find((b) => b.id === brandId) ?? brands[0];
  const row = previewRow !== null && items[previewRow] && resolveTemplate(items[previewRow]!, templates).id === draft?.id ? items[previewRow]! : null;
  const sample = useMemo(() => (draft ? (row ? { ...row, id: "sample", templateId: draft.id, kind: draft.kind } : sampleSign(draft, brand, long)) : null), [draft, brand, long, row]);
  const logoFor = (b: api.BrandWithLogo | undefined) => (b?.logo ? { aspect: b.logo.aspect, scale: b.logoScale ?? 1 } : null);
  // characters in the fixed text that the sign font lacks: the browser draws them from another font, the PDF can't
  const fixed = draft ? fixedTexts(draft).map((x) => x.text).join("\n") : "";
  const [missing, setMissing] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      (fixed ? api.unprintable(fixed.replaceAll("\n", "")) : Promise.resolve([])).then((m) => { if (live) setMissing(m); }, (e) => console.error("letter check failed:", e));
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [fixed]);
  const issues = useMemo(() => (draft && sample && fontsReady
    ? [...letterIssues(draft, missing), ...templateIssues(draft, { sign: sample, measure: browserMeasure, rules, templates, logo: logoFor(brand) })] : []),
    [draft, sample, fontsReady, rules, templates, brand, missing]);
  // the real signs in the batch that use this template and don't fit it (what "Make signs" warns about)
  const rowProblems = useMemo(() => {
    if (!draft || !fontsReady) return [];
    const others = templates.filter((x) => x.id !== draft.id);
    return items.flatMap((s, i) => {
      if (resolveTemplate(s, templates).id !== draft.id) return [];
      const f = fitSign(s, [draft, ...others], browserMeasure, rules, { template: draft });
      const lg = logoFor(brands.find((b) => b.id === s.brandId));
      const logo = lg && f.placed.logo ? fitLogo(lg.aspect, f.placed.logo.box, lg.scale) : null;
      const where = f.template.id === draft.id ? "this template" : `“${f.template.name}” (the fallback it switches to)`;
      return overflowDetails(f.template, f.placed, logo).map((d) => ({ i, brandId: s.brandId, d, message: describeOverflow(d, where) }));
    });
  }, [draft, fontsReady, items, templates, rules, brands]);
  // after a jump from Make signs, select the object that doesn't fit
  useEffect(() => {
    if (selectProblem.current === null) return;
    const hit = rowProblems.find((p) => p.i === selectProblem.current);
    if (hit) { setSelected(hit.d.objectId); selectProblem.current = null; }
  }, [rowProblems]);
  const issueMap = new Map<string, "error" | "warn" | "info">();
  for (const i of issues) if (i.objectId) {
    const rank = { error: 3, warn: 2, info: 1 };
    const cur = issueMap.get(i.objectId);
    if (!cur || rank[i.level] > rank[cur]) issueMap.set(i.objectId, i.level);
  }
  const printPdf = usePdf(view === "print" && sample ? [sample] : [], OPTIONS, "single", `${strip(draft)}:${logosKey(brands)}:${JSON.stringify(rules)}`, draft ? [draft] : undefined);
  const usage = (id: string) => items.filter((s) => resolveTemplate(s, templates).id === id).reduce((a, s) => a + s.copies, 0);
  const sel = draft?.objects.find((o) => o.id === selected) ?? null;
  const resettable = !!draft && DEFAULT_TEMPLATES.some((d) => d.id === draft.id);

  const onFile = async (f?: File) => {
    if (!f) return;
    try {
      let raw: unknown;
      try { raw = JSON.parse(await f.text()); } catch { toast.error(`${f.name} isn't a template-set file`); return; }
      setImportPreview({ raw, preview: await api.inspectSet(raw) });
    } catch (e) { toast.error((e as Error).message); }
    finally { if (fileRef.current) fileRef.current.value = ""; }
  };

  if (!draft || !saved) return null;

  const nameOf = (t: Template) => (t.id === currentId ? draft.name || "Untitled" : t.name);
  const kindLine = (t: Template) => { const n = usage(t.id); return `${t.kind === "price" ? "Price" : "Percent off"} · ${n ? `${n} in batch` : "not in batch"}`; };
  const listActions = (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button type="button" size="sm" variant="outline" />}><PlusIcon data-icon="inline-start" />New</DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Start from</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => createFrom(draft, `${draft.name} copy`)}><CopyIcon />Copy of “{draft.name}”</DropdownMenuItem>
            {DEFAULT_TEMPLATES.filter((d) => isBuiltin(d.id)).map((d) => (
              <DropdownMenuItem key={d.id} onClick={() => createFrom(d, `My ${d.name.toLowerCase()}`)}><FilePlus2Icon />{d.name} layout</DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button type="button" size="sm" variant="outline" onClick={() => fileRef.current?.click()}><UploadIcon data-icon="inline-start" />Import</Button>
      <Button type="button" size="sm" variant="outline" onClick={() => setExportOpen(true)}><DownloadIcon data-icon="inline-start" />Export</Button>
    </>
  );

  return (
    // the inspector is 20rem up to 1280 px (21rem beside the list from there), which leaves the canvas
    // card room for its toolbar on one row at 1024
    <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[15rem_minmax(0,1fr)_21rem]"
      style={{ "--chrome": `${chromeH}px` } as React.CSSProperties}>
      <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => onFile(e.target.files?.[0])} />
      {/* ------- template list (wide screens): as tall as the window at most, scrolls on its own */}
      {wide && (
        <Card className="sticky top-[calc(var(--chrome)+0.75rem)] max-h-[calc(100svh-var(--chrome)-1.5rem)]">
          <CardHeader>
            <CardTitle id="template-list-title">Templates</CardTitle>
            <CardDescription>The layout every sign is printed with.</CardDescription>
          </CardHeader>
          {/* a list with one Tab stop (on the open template until another is focused): Up / Down / Home / End move,
              typing a name's first letters jumps to it, Enter or Space opens it (asking first about unsaved edits) */}
          <CardContent ref={listRef} role="listbox" aria-labelledby="template-list-title" aria-orientation="vertical" {...templateList.groupProps}
            className="flex min-h-0 flex-col gap-1 overflow-y-auto py-0.5">
            {templates.map((t, k) => (
              // border-0 and p-2: the row keeps the box the plain button had (Item's transparent border would add 2 px per row).
              // Named by the template's name; the kind line is its description.
              <Item key={t.id} role="option" aria-selected={t.id === currentId} aria-labelledby={`${listId}-${k}-name`} aria-describedby={`${listId}-${k}-kind`} {...templateList.itemProps(t.id)} onClick={() => requestOpen(t.id)} data-template={t.id} title={nameOf(t)}
                className={cn("shrink-0 cursor-default gap-3 border-0 p-2 text-left hover:bg-muted", t.id === currentId && "bg-accent text-accent-foreground hover:bg-accent")}>
                {/* the thumbnail stays centred beside the name (ItemMedia otherwise drops 2 px and to the top beside a description) */}
                <ItemMedia className="group-has-data-[slot=item-description]/item:translate-y-0 group-has-data-[slot=item-description]/item:self-center">
                  {fontsReady ? <TemplateThumb template={t.id === currentId ? draft : t} sign={sampleSign(t, brand, false)} logo={logoSource(brand)} width={38} /> : <Skeleton className="h-14 w-[38px]" />}
                </ItemMedia>
                <ItemContent className="min-w-0 gap-0">
                  <ItemTitle id={`${listId}-${k}-name`} data-template-name className="line-clamp-2 w-full leading-5 break-words">{nameOf(t)}</ItemTitle>
                  <ItemDescription id={`${listId}-${k}-kind`} className={cn("text-xs leading-4", t.id === currentId && "text-accent-foreground")}>{kindLine(t)}</ItemDescription>
                </ItemContent>
                {t.id === currentId && dirty && <ItemActions><span className="size-2 shrink-0 rounded-full bg-primary" aria-label="unsaved changes" /></ItemActions>}
              </Item>
            ))}
          </CardContent>
          <CardFooter className="flex flex-wrap gap-2">{listActions}</CardFooter>
        </Card>
      )}

      {/* ------- canvas column (with the compact template picker above it below 1280 px) */}
      <div ref={column} className="flex min-w-0 flex-col gap-4">
      {!wide && (
        <div className="flex flex-wrap items-center gap-2" data-template-bar>
          {/* contents: the label and the picker stay items of this wrapping row, so they wrap and share the room as before */}
          <Field orientation="horizontal" className="contents *:data-[slot=field-label]:flex-none">
          <FieldLabel htmlFor="template-picker" className="text-sm text-muted-foreground">Template</FieldLabel>
          <Select value={currentId} items={templates.map((t) => ({ value: t.id, label: nameOf(t) }))} onValueChange={(v) => v && requestOpen(v as string)}>
            <SelectTrigger id="template-picker" data-template-picker title={draft.name || "Untitled"} className="min-w-0 flex-1 basis-56 bg-card"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {templates.map((t) => (
                  <SelectItem key={t.id} value={t.id} title={nameOf(t)} data-template-option={t.id}>
                    <span className="flex min-w-0 flex-1 items-center gap-2 py-0.5 whitespace-normal">
                      {fontsReady ? <TemplateThumb template={t.id === currentId ? draft : t} sign={sampleSign(t, brand, false)} logo={logoSource(brand)} width={24} /> : <Skeleton className="h-9 w-6" />}
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span data-template-name className="line-clamp-2 font-medium break-words">{nameOf(t)}</span>
                        <span className="text-xs text-muted-foreground">{kindLine(t)}</span>
                      </span>
                    </span>
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          </Field>
          <div className="flex flex-wrap gap-2">{listActions}</div>
        </div>
      )}
      {backNote && <Alert role="status" data-notice="draft-back"><RotateCcwIcon /><AlertDescription>{backNote}</AlertDescription></Alert>}
      <Card className="gap-0 overflow-visible pt-0">
        {/* title, Save / Discard and the toolbar stay in view under the app header while the page scrolls */}
        <div data-canvas-head className="z-[2] flex flex-col gap-2 rounded-t-xl bg-card pt-4 pb-2 md:sticky md:top-(--chrome)">
        {/* one row: name, badges and the batch note on the left (the note goes under the name when the row is
            short of room), Discard / Save on the right. A narrow card (phone) puts the buttons on their own line. */}
        <CardHeader className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="flex min-w-[min(100%,12rem)] flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
            <CardTitle className="flex min-w-0 max-w-full items-center gap-2">
              <span className="truncate">{draft.name || "Untitled"}</span>
              {isBuiltin(draft.id) && <Badge variant="secondary">built in</Badge>}
              {dirty && <Badge variant="outline">unsaved</Badge>}
            </CardTitle>
            <CardDescription>{usage(draft.id) ? `${count(usage(draft.id), "sign")} in the batch use this.` : "Not used in the current batch."}</CardDescription>
          </div>
          <CardAction className="ml-auto flex flex-wrap items-center justify-end gap-2 self-center">
            <Button type="button" variant="outline" size="sm" disabled={!dirty} onClick={revert}>Discard changes</Button>
            <Button type="button" size="sm" disabled={!dirty} onClick={save}><SaveIcon data-icon="inline-start" />Save template</Button>
            {resettable && <IconTip label="Reset to the original layout" onClick={() => setConfirmReset(true)}><RotateCcwIcon /></IconTip>}
            {!isBuiltin(draft.id) && <IconTip label="Delete template" className="text-destructive" onClick={() => { deletingTemplate.current = false; setConfirmDelete(true); }}><Trash2Icon /></IconTip>}
          </CardAction>
        </CardHeader>
          {/* one row from 1024 px: when the toolbar is short of room (under 40rem; 42rem on touch, where buttons are
              44 px), Snap and Boxes show only their icons (their names stay for screen readers and in a tooltip) */}
          {/* one Tab stop (Base UI Toolbar): Left / Right / Home / End move between the controls; Design / Print
              preview are part of the same order. Disabled Undo / Redo / Add logo stay reachable and say why. */}
          <div data-designer-toolbar className="@container/tb px-(--card-spacing)">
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
              <TooltipTrigger render={<ToolbarButton disabled={draft.objects.some((o) => o.type === "logo")} render={<Button type="button" size="sm" variant="outline" focusableWhenDisabled className="data-disabled:opacity-50" onClick={addLogo} />} />}>
                <ImageIcon data-icon="inline-start" />Add logo
              </TooltipTrigger>
              <TooltipContent>{draft.objects.some((o) => o.type === "logo") ? "This template already has a logo box. Select it to move or resize it." : "Add a box for the brand's logo"}</TooltipContent>
            </Tooltip>
            <ToolTip label="Undo (Ctrl+Z)" className="ml-1 data-disabled:opacity-50" disabled={!past.current.length} onClick={undo}><Undo2Icon /></ToolTip>
            <ToolTip label="Redo (Ctrl+Shift+Z)" className="data-disabled:opacity-50" disabled={!future.current.length} onClick={redo}><Redo2Icon /></ToolTip>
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
          </div>
        </div>

        <CardContent className="flex flex-col gap-3">
          <div ref={holder} className="flex justify-center rounded-lg bg-muted py-2">
            {view === "design" ? (
              fontsReady && sample ? (
                <SignCanvas
                  template={draft} sign={sample} logo={logoSource(brand)} width={canvasW}
                  selectedId={selected} onSelect={setSelected} snap={snap} showBoxes={showBoxes} issues={issueMap} rules={rules}
                  onChange={(objects) => setDraft({ ...draftRef.current!, objects })}
                  onCommit={(before) => { past.current.push({ ...draftRef.current!, objects: before }); future.current = []; lastCoalesce.current = null; bump((n) => n + 1); }}
                />
              ) : <Skeleton className="bg-background" style={{ width: canvasW, height: canvasW * 78 / 55 }} />
            ) : (
              <div style={{ width: canvasW * 47 / 55 }}>
                <PdfView bytes={printPdf.pdf?.bytes ?? null} width={Math.round(canvasW * 47 / 55)} label="print preview" aspect={47 / 70} />
              </div>
            )}
          </div>

          {/* under the canvas, so the whole sign fits on short screens */}
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed px-3 py-2">
            <Field orientation="horizontal" className="contents *:data-[slot=field-label]:flex-none">
            <FieldLabel htmlFor="sample-brand" className="text-sm text-muted-foreground">Preview with</FieldLabel>
            <Select value={brand?.id ?? ""} items={brands.map((b) => ({ value: b.id, label: b.name }))} onValueChange={(v) => v && setBrandId(v)}>
              <SelectTrigger id="sample-brand" className="w-56"><SelectValue /></SelectTrigger>
              <SelectContent><SelectGroup>{brands.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}</SelectGroup></SelectContent>
            </Select>
            </Field>
            <Toggle variant="outline" pressed={long && !row} onPressedChange={(v) => { setLong(v); setPreviewRow(null); }}>Test a long name</Toggle>
            {row && (
              <span className="flex items-center gap-2 text-sm">
                <Badge variant="secondary">Showing row {previewRow! + 1}</Badge>
                <Button type="button" size="sm" variant="ghost" onClick={() => setPreviewRow(null)}>Back to sample</Button>
              </span>
            )}
          </div>

          <p className="hidden items-center justify-center gap-1.5 text-xs text-muted-foreground lg:flex">
            <Kbd>←↑→↓</Kbd> 0.1 mm <Kbd>Shift</Kbd> 1 mm <Kbd>Del</Kbd> remove <Kbd>Ctrl+S</Kbd> save
          </p>

          {issues.filter((i) => i.level !== "info").length > 0 && (
            <ul className="flex flex-col gap-1 text-sm">
              {issues.filter((i) => i.level !== "info").map((i, k) => (
                <li key={k}>
                  {/* border-0 p-0 w-fit: a line of text as wide as its words, as before (Item's border and padding would move every line) */}
                  <Item render={<button type="button" />} className={cn("w-fit items-start gap-2 border-0 p-0 text-left", i.level === "error" ? "text-destructive" : "text-foreground")} onClick={() => i.objectId && setSelected(i.objectId)}>
                    <ItemMedia variant="icon" className="mt-0.5"><TriangleAlertIcon className={cn(i.level === "warn" && "text-warning")} /></ItemMedia>
                    <ItemContent>{i.message}</ItemContent>
                  </Item>
                </li>
              ))}
            </ul>
          )}
          {rowProblems.length > 0 && (
            <section aria-label="Batch signs that don't fit" className="flex flex-col gap-2 rounded-lg border p-3 text-sm">
              <p className="font-medium">
                {(() => {
                  const bad = new Set(rowProblems.filter((p) => !p.d.harmless).map((p) => p.i)).size;
                  const tight = new Set(rowProblems.filter((p) => p.d.harmless).map((p) => p.i)).size;
                  const n = (k: number) => count(k, "sign");
                  return [bad && `${n(bad)} in your batch ${bad === 1 ? "runs" : "run"} into something`, tight && `${n(tight)} ${tight === 1 ? "is" : "are"} a tight fit but ${tight === 1 ? "prints" : "print"} fine`].filter(Boolean).join(" · ");
                })()}
              </p>
              <ul className="flex flex-col gap-2">
                {rowProblems.toSorted((a, b) => Number(a.d.harmless) - Number(b.d.harmless)).map((p, k) => (
                  <li key={k} className="flex items-start gap-2">
                    <TriangleAlertIcon className={cn("mt-0.5 size-4 shrink-0", p.d.harmless ? "text-muted-foreground" : "text-warning")} />
                    <span className="min-w-0 flex-1">Row {p.i + 1}: {p.message}</span>
                    <Button type="button" size="sm" variant="outline" className="shrink-0" onClick={() => { setPreviewRow(p.i); setBrandId(p.brandId); setLong(false); setSelected(p.d.objectId); setView("design"); }}>
                      Show it
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {issues.some((i) => i.level === "info") && (
            <p className="text-xs text-muted-foreground">{issues.filter((i) => i.level === "info").map((i) => i.message).join(" ")}</p>
          )}
        </CardContent>

      </Card>
      </div>

      {/* ------- inspector: beside the canvas from 768 px; scrolls on its own when taller than the window */}
      <Card className="md:sticky md:top-[calc(var(--chrome)+0.75rem)] md:max-h-[calc(100svh-var(--chrome)-1.5rem)] md:overflow-y-auto">
        <CardHeader>
          <CardTitle>{sel ? "Object" : "Template"}</CardTitle>
          {sel && <CardAction><Button type="button" size="sm" variant="ghost" onClick={() => setSelected(null)}>Done</Button></CardAction>}
        </CardHeader>
        <CardContent className="w-full max-w-sm">
          <Inspector
            template={draft} selected={sel}
            onTemplate={(p) => change((t) => ({ ...t, ...p }), `tpl:${Object.keys(p).join(",")}`)}
            onObject={(p) => sel && setObj(sel.id, p)}
            onPick={setSelected}
            templates={templates} storeMin={rules.readableMin}
            onDelete={() => sel && removeObj(sel.id)}
            onDuplicate={() => sel && duplicateObj(sel.id)}
          />
        </CardContent>
      </Card>

      {/* ------- dialogs */}
      <AlertDialog open={pending !== null} onOpenChange={(o) => !o && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Save changes to “{draft.name}”?</AlertDialogTitle>
            <AlertDialogDescription>You have unsaved edits. Save them before switching, or throw them away.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <Button variant="outline" onClick={() => { const id = pending!; setPending(null); open(id); }}>Discard</Button>
            <AlertDialogAction onClick={async () => { const id = pending!; setPending(null); await save(); open(id); }}>Save &amp; switch</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmDelete && !isBuiltin(draft.id)} onOpenChange={setConfirmDelete}>
        {/* "Keep it" returns focus to the Delete button; after a delete, focus goes to the template that opens instead */}
        <AlertDialogContent finalFocus={() => !deletingTemplate.current}>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{draft.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              {usage(draft.id) ? `${count(usage(draft.id), "sign")} in the batch use it and will switch to the built-in ${draft.kind === "price" ? "Price" : "Percent off"} layout. ` : ""}
              Export it first if you might want it back.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={async () => {
              deletingTemplate.current = true;
              setConfirmDelete(false); // base-nova's Action button doesn't close the dialog by itself
              // the template after it in the list opens (else the one before), and focus goes to it: its row in the
              // list from 1280 px, the template picker below that
              const gone = draft.id;
              const next = focusAfterRemoval(templates.map((t) => t.id), [gone], gone) ?? "percent";
              try {
                await api.deleteTemplate(gone); await refresh(); toast(`Deleted “${draft.name}”`); open(next); setCurrentId(next);
                focusWhen(() => !byAttr("data-template", gone), () => byAttr("data-template", next) ?? document.getElementById("template-picker"));
              } catch (e) { toast.error((e as Error).message); }
            }}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmReset} onOpenChange={setConfirmReset}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset “{draft.name}” to the original layout?</AlertDialogTitle>
            <AlertDialogDescription>Your changes to this template are replaced{usage(draft.id) ? `, and the ${usage(draft.id)} signs using it change too` : ""}. Export it first if you want to keep your version.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep mine</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={async () => {
              setConfirmReset(false);
              try { const t = await api.resetTemplate(draft.id); await refresh(); setDraft(structuredClone(t)); past.current = []; future.current = []; setSelected(null); toast("Back to the original layout"); } catch (e) { toast.error((e as Error).message); }
            }}>Reset</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ExportDialog open={exportOpen} onOpenChange={setExportOpen} templates={templates} current={draft.id} dirty={dirty} />
      {importPreview && (
        <ImportDialog data={importPreview} onClose={() => setImportPreview(null)}
          onDone={async (r) => {
            await refresh();
            const first = r.added[0] ?? r.renamed[0]?.to ?? r.replaced[0];
            if (first) setCurrentId(first);
            const parts = [
              r.added.length && `${r.added.length} added`, r.replaced.length && `${r.replaced.length} replaced`,
              r.renamed.length && `${r.renamed.length} kept as copies`, r.unchanged.length && `${r.unchanged.length} already here`,
            ].filter(Boolean);
            toast(`Imported: ${parts.join(", ") || "nothing new"}`);
          }} />
      )}
    </div>
  );
}

function ExportDialog({ open, onOpenChange, templates, current, dirty }: { open: boolean; onOpenChange: (o: boolean) => void; templates: Template[]; current: string; dirty: boolean }) {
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

function ImportDialog({ data, onClose, onDone }: { data: { raw: unknown; preview: api.SetPreview }; onClose: () => void; onDone: (r: api.ImportResult) => Promise<void> }) {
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
