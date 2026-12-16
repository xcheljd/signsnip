import { useId, useState } from "react";
import { InfoIcon, TriangleAlertIcon, WandSparklesIcon } from "lucide-react";
import { ACTION_LABEL, type WarningAction } from "../rowWarnings";
import { PANEL_LIMIT, lineCount, panelTitle, visibleGroups, type PanelGroup } from "../warningPanel";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Everything to check before printing, in one panel above the batch: warnings grouped under short
 * headings (Logos, Text too small, ...), then the quieter notes (auto-fit, tight fits). Each line keeps
 * its message and its buttons; the buttons wrap below the text when the line is too narrow, so the
 * text never runs under them. More than PANEL_LIMIT lines: the first ones and "Show all N"
 * (closed again on every visit, like the preset chips). warningPanel.ts decides what goes where.
 */
export function WarningsPanel({ groups, act }: { groups: PanelGroup[]; act: (a: WarningAction, row: number, brandId: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  const titleId = useId();
  const total = lineCount(groups);
  if (!total) return null;
  const shown = visibleGroups(groups, expanded);
  const capped = total > PANEL_LIMIT;
  const anyWarn = groups.some((g) => g.lines.some((l) => l.level === "warn"));
  return (
    <section data-slot="batch-warnings" aria-labelledby={titleId} className="flex flex-col gap-2 rounded-lg border px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {anyWarn ? <TriangleAlertIcon aria-hidden className="size-4 shrink-0 text-destructive" /> : <InfoIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
        <p id={titleId} data-slot="warning-title" className="text-sm font-medium">{panelTitle(total)}</p>
        {capped && (
          // -my-1: the link takes no more height than the title line beside it
          <Button type="button" variant="link" size="sm" className="-my-1 ml-auto" aria-expanded={expanded} onClick={() => setExpanded((x) => !x)}>
            {expanded ? "Show fewer" : `Show all ${total}`}
          </Button>
        )}
      </div>
      {/* headings in a narrow column beside their lines from md up; above them on a phone */}
      <div className="grid gap-x-4 gap-y-2 md:grid-cols-[8rem_minmax(0,1fr)]">
        {shown.map((g) => {
          const note = g.lines.every((l) => l.level === "info");
          return (
            <div key={g.id} className="contents">
              <p data-slot="warning-group-title" className={cn("text-xs font-medium md:pt-1.5", note ? "text-muted-foreground" : "text-destructive")}>{g.title}</p>
              <ul className="flex min-w-0 flex-col gap-1" aria-label={g.title}>
                {g.lines.map((l, k) => (
                  <li key={k} data-slot="warning-line" className="flex min-h-7 flex-wrap items-start gap-x-3 gap-y-1">
                    {/* pt-1: the first line of text sits level with the button beside it (28 px; 44 px on touch) */}
                    <p className={cn("min-w-[min(100%,16rem)] flex-1 pt-1 text-sm pointer-coarse:pt-3", l.level === "info" ? "text-muted-foreground" : "text-foreground")}>{l.message}</p>
                    {l.actions.length > 0 && (
                      <div className="ml-auto flex shrink-0 flex-wrap gap-2">
                        {l.actions.map((a) => (
                          <Button key={a} type="button" size="sm" variant="outline" onClick={() => act(a, l.row, l.brandId)}>
                            {a === "remove-background" && <WandSparklesIcon data-icon="inline-start" />}{ACTION_LABEL[a]}
                          </Button>
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
