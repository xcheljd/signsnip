import { TemplateSchema, type Template } from "../../../src/core/types";

/**
 * Unsaved template edits, kept on this device until they are saved or discarded, so a page that is closed,
 * reloaded or dropped by the tablet doesn't lose them (iPads can't ask before closing). One entry per open
 * tab: a tab holds a lock named after its entry, so another tab never takes a draft that is still being worked on.
 */
const PREFIX = "signsnip.templateDraft.";
const mine = PREFIX + (globalThis.crypto?.randomUUID?.() ?? String(Math.random()));
if (typeof navigator !== "undefined") void navigator.locks?.request(mine, () => new Promise(() => {})).catch(() => {});

export interface KeptDraft {
  template: Template;
  /** fingerprint of the saved template the edits were made on */
  base: string;
  at: number;
}

/** Read a stored entry; null when it can't be used. */
export function parseDraft(text: string | null): KeptDraft | null {
  try {
    const d = JSON.parse(text ?? "null") as { template?: unknown; base?: unknown; at?: unknown } | null;
    // a name being retyped may be empty for a moment: that is still a draft
    const name = (d?.template as Template | undefined)?.name;
    const t = TemplateSchema.safeParse({ ...(d?.template as object), name: name || "x" });
    return t.success && typeof name === "string" ? { template: { ...t.data, name }, base: String(d!.base), at: Number(d!.at) || 0 } : null;
  } catch { return null; }
}
/** The newest usable draft that no open tab is working on. */
export function newestFree(entries: [string, string | null][], held: Set<string>): { key: string; draft: KeptDraft } | null {
  return entries.filter(([k]) => !held.has(k)).flatMap(([key, text]) => { const draft = parseDraft(text); return draft ? [{ key, draft }] : []; })
    .sort((a, b) => b.draft.at - a.draft.at)[0] ?? null;
}

const keys = () => Object.keys(localStorage).filter((k) => k.startsWith(PREFIX));

export function keepDraft(template: Template, base: string): void {
  try { localStorage.setItem(mine, JSON.stringify({ template, base, at: Date.now() })); } catch { /* full or blocked: the close question still protects a computer */ }
}
export function dropDraft(key = mine): void { try { localStorage.removeItem(key); } catch { /* blocked */ } }
/** The whole workspace was replaced: drafts of the old one mean nothing now. */
export function dropAllDrafts(): void { try { for (const k of keys()) localStorage.removeItem(k); } catch { /* blocked */ } }

export async function findDraft(): Promise<{ key: string; draft: KeptDraft } | null> {
  try {
    if (!keys().length) return null;
    const held = new Set((await navigator.locks?.query())?.held?.map((l) => l.name ?? ""));
    return newestFree(keys().map((k) => [k, localStorage.getItem(k)]), held);
  } catch { return null; }
}
