import { useEffect } from "react";
import { dropAllDrafts } from "./designer/draftStore";

/** set when the app itself reloads after the person already chose to replace everything */
let leaving = false;
export function reloadWithoutAsking(): void { leaving = true; dropAllDrafts(); window.location.reload(); }

/** While `unsaved`, the browser asks before the page is closed or reloaded (iPad and iPhone browsers never ask; draftStore.ts brings the edits back there). */
export function useLeaveGuard(unsaved: boolean): void {
  useEffect(() => {
    if (!unsaved) return;
    const ask = (e: BeforeUnloadEvent) => { if (!leaving) e.preventDefault(); };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [unsaved]);
}
