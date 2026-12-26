/**
 * Edits that hadn't reached IndexedDB when the page went away. Browsers may drop a database write that is
 * still on its way when a tab is closed; localStorage is written before the page can go. BrowserRepo notes
 * such values here while the page is being hidden or closed, takes each one out once the database has it,
 * and saves whatever is left the next time the app opens.
 */
const PREFIX = "signsnip.unsaved.";
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

export function noteUnsaved(s: Store, key: string, value: unknown): void {
  try { s.setItem(PREFIX + key, JSON.stringify(value)); } catch { /* full or blocked: the database write is still on its way */ }
}
export function forgetUnsaved(s: Store, key: string): void {
  try { s.removeItem(PREFIX + key); } catch { /* blocked: nothing was noted either */ }
}
export function unsavedValues(s: Store): [string, unknown][] {
  const out: [string, unknown][] = [];
  try {
    const keys = Array.from({ length: s.length }, (_, i) => s.key(i)).filter((k): k is string => !!k?.startsWith(PREFIX));
    for (const k of keys) {
      try { out.push([k.slice(PREFIX.length), JSON.parse(s.getItem(k)!)]); } catch { s.removeItem(k); }
    }
  } catch { /* storage blocked */ }
  return out;
}
