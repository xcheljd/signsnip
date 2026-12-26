import { type Template } from "../../../src/core/types";
import * as api from "../api";
import { TemplateThumb } from "./SignCanvas";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useRoving } from "../useRoving";
import { logoSource, sampleSign } from "./templateUtil";

interface ListProps {
  templates: Template[]; currentId: string; draft: Template; brand: api.BrandWithLogo | undefined; fontsReady: boolean;
  nameOf: (t: Template) => string; kindLine: (t: Template) => string; onOpen: (id: string) => void;
  /** New / Import / Export */
  actions: React.ReactNode;
}

/** The template list beside the canvas (from 1280 px). */
export function TemplateList({ templates, currentId, draft, brand, fontsReady, nameOf, kindLine, onOpen, actions, listRef, listId, roving, dirty }: ListProps & {
  listRef: React.RefObject<HTMLDivElement | null>; listId: string; roving: ReturnType<typeof useRoving>; dirty: boolean;
}) {
  return (
    <Card className="sticky top-[calc(var(--chrome)+0.75rem)] max-h-[calc(100svh-var(--chrome)-1.5rem)]">
      <CardHeader>
        <CardTitle id="template-list-title">Templates</CardTitle>
        <CardDescription>The layout every sign is printed with.</CardDescription>
      </CardHeader>
      {/* a list with one Tab stop (on the open template until another is focused): Up / Down / Home / End move,
          typing a name's first letters jumps to it, Enter or Space opens it (asking first about unsaved edits) */}
      <CardContent ref={listRef} role="listbox" aria-labelledby="template-list-title" aria-orientation="vertical" {...roving.groupProps}
        className="flex min-h-0 flex-col gap-1 overflow-y-auto py-0.5">
        {templates.map((t, k) => (
          // border-0 and p-2: the row keeps the box the plain button had (Item's transparent border would add 2 px per row).
          // Named by the template's name; the kind line is its description.
          <Item key={t.id} role="option" aria-selected={t.id === currentId} aria-labelledby={`${listId}-${k}-name`} aria-describedby={`${listId}-${k}-kind`} {...roving.itemProps(t.id)} onClick={() => onOpen(t.id)} data-template={t.id} title={nameOf(t)}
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
      <CardFooter className="flex flex-wrap gap-2">{actions}</CardFooter>
    </Card>
  );
}

/** The compact template picker above the canvas (below 1280 px). */
export function TemplatePicker({ templates, currentId, draft, brand, fontsReady, nameOf, kindLine, onOpen, actions }: ListProps) {
  return (
    <div className="flex flex-wrap items-center gap-2" data-template-bar>
      {/* contents: the label and the picker stay items of this wrapping row, so they wrap and share the room as before */}
      <Field orientation="horizontal" className="contents *:data-[slot=field-label]:flex-none">
      <FieldLabel htmlFor="template-picker" className="text-sm text-muted-foreground">Template</FieldLabel>
      <Select value={currentId} items={templates.map((t) => ({ value: t.id, label: nameOf(t) }))} onValueChange={(v) => v && onOpen(v as string)}>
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
      <div className="flex flex-wrap gap-2">{actions}</div>
    </div>
  );
}
