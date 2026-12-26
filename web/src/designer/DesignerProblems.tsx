import { count } from "../../../src/core/words";
import { TriangleAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Item, ItemContent, ItemMedia } from "@/components/ui/item";
import { cn } from "@/lib/utils";
import type { OverflowDetail, TemplateIssue } from "../../../src/core/template";

/** a sign in the batch that doesn't fit this template (or the fallback it switches to) */
export interface RowProblem { i: number; brandId: string; d: OverflowDetail; message: string }

/** Under the canvas: what is wrong with the template, then the batch's signs that don't fit it, then quiet notes. */
export function DesignerProblems({ issues, rowProblems, onSelect, onShowRow }: {
  issues: TemplateIssue[]; rowProblems: RowProblem[]; onSelect: (objectId: string) => void; onShowRow: (p: RowProblem) => void;
}) {
  return (
    <>
      {issues.filter((i) => i.level !== "info").length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">
          {issues.filter((i) => i.level !== "info").map((i, k) => (
            <li key={k}>
              {/* border-0 p-0 w-fit: a line of text as wide as its words, as before (Item's border and padding would move every line) */}
              <Item render={<button type="button" />} className={cn("w-fit items-start gap-2 border-0 p-0 text-left", i.level === "error" ? "text-destructive" : "text-foreground")} onClick={() => i.objectId && onSelect(i.objectId)}>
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
                <Button type="button" size="sm" variant="outline" className="shrink-0" onClick={() => onShowRow(p)}>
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
    </>
  );
}
