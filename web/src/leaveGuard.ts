import { useEffect } from "react";

/** set when the app itself reloads after the person already chose to replace everything */
let leaving = false;
export function reloadWithoutAsking(): void { leaving = true; window.location.reload(); }

/** While `unsaved`, the browser asks before the page is closed or reloaded (iPad and iPhone browsers never ask). */
export function useLeaveGuard(unsaved: boolean): void {
  useEffect(() => {
    if (!unsaved) return;
    const ask = (e: BeforeUnloadEvent) => { if (!leaving) e.preventDefault(); };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [unsaved]);
}
