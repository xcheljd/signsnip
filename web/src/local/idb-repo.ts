import { MemoryRepo } from "../../../src/core/repo";
import { forgetUnsaved, noteUnsaved, unsavedValues } from "./journal";

/**
 * Browser storage: everything lives in memory for instant, synchronous reads (the shared
 * store logic is synchronous), and every write is queued to IndexedDB in the background.
 * One database, two object stores: "json" (structured values) and "blobs" (logo PNGs).
 */
const DB = "signsnip", VERSION = 1;

/** "Changed since the last backup?" lives in localStorage so the reminder survives reloads. */
export const BACKUP_KEYS = { changed: "signsnip.lastChange", backup: "signsnip.lastBackup" } as const;
let quiet = false; // restore/start write a lot; they set the timestamps themselves
export function quietly<T>(fn: () => Promise<T>): Promise<T> { quiet = true; return fn().finally(() => { quiet = false; }); }
function markChanged() {
  if (quiet) return;
  localStorage.setItem(BACKUP_KEYS.changed, String(Date.now()));
  window.dispatchEvent(new Event("signsnip:saved-state"));
}
export function markBackedUp(at = Date.now()) {
  localStorage.setItem(BACKUP_KEYS.backup, String(at));
  window.dispatchEvent(new Event("signsnip:saved-state"));
}

/**
 * Each tab works from its own in-memory copy, so a second tab that keeps editing would save
 * over this one's changes. Every write is announced; other tabs stop and ask for a reload.
 */
const tabs = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("signsnip");
/**
 * Set the moment another tab says it saved. From then on this tab writes nothing: its copy is
 * out of date, and a write still waiting (an autosave due a few ms later, before the notice is
 * drawn) would replace the other tab's newer work.
 */
let otherTabSaved = false;
tabs?.addEventListener("message", () => { otherTabSaved = true; });
/**
 * Why this tab's copy is out of date: "changed" = another tab saved something;
 * "closed" = this tab can't save at all any more (the browser's storage for SignSnip was
 * cleared or deleted while the tab was open), so its work exists only in memory.
 */
export type Stale = "changed" | "closed";
/** listeners told when this tab can no longer save (our database was closed or deleted) */
const staleHere = new Set<(why: Stale) => void>();
export function onChangedElsewhere(fn: (why: Stale) => void): () => void {
  const h = () => fn("changed");
  staleHere.add(fn);
  tabs?.addEventListener("message", h);
  return () => { staleHere.delete(fn); tabs?.removeEventListener("message", h); };
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}

export class BrowserRepo extends MemoryRepo {
  private queue: Promise<void> = Promise.resolve();
  onError?: (e: Error) => void;
  private constructor(private db: IDBDatabase) { super(); }

  static async open(): Promise<BrowserRepo> {
    const open = indexedDB.open(DB, VERSION);
    open.onupgradeneeded = () => {
      for (const s of ["json", "blobs"]) if (!open.result.objectStoreNames.contains(s)) open.result.createObjectStore(s);
    };
    const db = await req(open);
    const r = new BrowserRepo(db);
    // A newer SignSnip in another tab (or "clear site data") needs the database: let go of it so
    // that tab doesn't hang. This tab can't save any more, so show the reload notice.
    // `onclose` is the browser closing it for us ("clear site data", storage evicted).
    const lost = () => { if (r.closed) return; r.closed = true; for (const f of staleHere) f("closed"); };
    db.onversionchange = () => { db.close(); lost(); };
    db.onclose = lost;
    const tx = db.transaction(["json", "blobs"], "readonly");
    const [jk, jv, bk, bv] = await Promise.all([
      req(tx.objectStore("json").getAllKeys()), req(tx.objectStore("json").getAll()),
      req(tx.objectStore("blobs").getAllKeys()), req(tx.objectStore("blobs").getAll()),
    ]);
    jk.forEach((k, i) => r.json.set(String(k), jv[i]));
    bk.forEach((k, i) => r.blobs.set(String(k), new Uint8Array(bv[i] as ArrayBuffer)));
    // edits the last visit couldn't finish saving before its page went away (journal.ts)
    for (const [key, value] of unsavedValues(localStorage)) {
      if (JSON.stringify(r.json.get(key)) === JSON.stringify(value)) forgetUnsaved(localStorage, key); else r.setJson(key, value);
    }
    // capture: these run before the app's own handlers, whose last saves then go through setJson below
    const going = (yes: boolean) => () => { r.leaving = yes; if (yes) for (const [key, value] of r.pending) r.note(key, value); };
    const hide = going(true), back = going(false);
    window.addEventListener("visibilitychange", () => (document.visibilityState === "hidden" ? hide() : back()), true);
    window.addEventListener("pagehide", hide, true);
    window.addEventListener("pageshow", back, true);
    return r;
  }
  /** JSON values the database hasn't confirmed yet (the newest per key) */
  private pending = new Map<string, unknown>();
  /** the page is hidden or closing: a write may not finish any more */
  private leaving = false;
  private note(key: string, value: unknown) {
    // not over another tab's newer work, not into storage the person just cleared, not half of a restore
    if (!otherTabSaved && !this.closed && !quiet) noteUnsaved(localStorage, key, value);
  }
  /** the database has this value, or it must not be saved any more */
  private settle(key: string, value: unknown) {
    if (this.pending.get(key) !== value) return; // a newer one is still on its way
    this.pending.delete(key);
    forgetUnsaved(localStorage, key);
  }

  /** writes dropped because another tab saved first (see otherTabSaved) */
  skipped = 0;
  /** the database was closed for another tab; every later write fails (reload to reopen) */
  closed = false;
  /** One database transaction: all of `fn`'s writes are stored, or none (also when the page dies half-way). */
  private transact(fn: (tx: IDBTransaction) => void): Promise<void> {
    return new Promise<void>((res, rej) => {
      const fail = (e: unknown) => rej((e as Error | null)?.name === "QuotaExceededError" ? new Error("There is no storage space left for this site") : e instanceof Error ? e : new Error("Saving to browser storage failed"));
      if (this.closed) return fail(new Error("This browser's storage for SignSnip was cleared while this tab was open"));
      let tx: IDBTransaction;
      try { tx = this.db.transaction(["json", "blobs"], "readwrite"); } catch (e) { return fail(e); }
      tx.oncomplete = () => { tabs?.postMessage("changed"); res(); };
      tx.onerror = tx.onabort = () => fail(tx.error);
      try { fn(tx); } catch (e) { fail(tx.error ?? e); try { tx.abort(); } catch { /* already finished */ } }
    });
  }
  /** Queue one write. A failed write is reported (onError) and never blocks the next one. */
  private persist(fn: (tx: IDBTransaction) => void, settled?: () => void) {
    markChanged();
    this.queue = this.queue.then(async () => {
      if (otherTabSaved) { this.skipped++; settled?.(); return; } // the reload notice is already on its way
      try { await this.transact(fn); settled?.(); } catch (e) { this.onError?.(e as Error); }
    });
  }

  /** the writes of the allOrNothing() that is running: key -> what to do in the database */
  private group: Map<string, (tx: IDBTransaction) => void> | null = null;
  /**
   * Run `fn` (synchronous) and store everything it writes in one transaction. If it throws, or the
   * database refuses any part of it, nothing is stored, this tab's copy goes back to what it was, and the
   * error says so. For changes that replace or add many things at once: restore, start over, a batch file.
   */
  async allOrNothing<T>(fn: () => T): Promise<T> {
    await this.queue; // earlier saves first
    const before = { json: new Map(this.json), blobs: new Map(this.blobs), stamps: new Map(this.stamps), pending: new Map(this.pending) };
    const group = this.group = new Map();
    const written = new Map<string, number>();
    const undo = () => {
      for (const key of group.keys()) {
        if (written.has(key) && this.stamp(key) !== written.get(key)) continue; // edited again since: that edit stays
        for (const [now, was] of [[this.json, before.json], [this.blobs, before.blobs], [this.stamps, before.stamps], [this.pending, before.pending]] as [Map<string, unknown>, Map<string, unknown>][]) {
          if (was.has(key)) now.set(key, was.get(key)); else now.delete(key);
        }
      }
    };
    let out: T;
    try { out = fn(); } catch (e) { undo(); throw e; } finally { this.group = null; }
    for (const key of group.keys()) written.set(key, this.stamp(key));
    const stored = this.queue.then(() => {
      if (otherTabSaved) throw new Error("SignSnip was changed in another tab. Reload this one first");
      return this.transact((tx) => { for (const write of group.values()) write(tx); });
    });
    this.queue = stored.catch(() => {}); // reported to the caller below
    try { await stored; } catch (e) { undo(); throw new Error(`This browser couldn't store it, so nothing was changed: ${(e as Error).message}`); }
    markChanged();
    for (const key of group.keys()) if (!this.pending.has(key)) forgetUnsaved(localStorage, key);
    return out;
  }

  override setJson(key: string, value: unknown) {
    super.setJson(key, value);
    const v = structuredClone(value);
    if (this.group) { this.pending.delete(key); this.group.set(key, (tx) => { tx.objectStore("json").put(v, key); }); return; }
    this.pending.set(key, v);
    if (this.leaving) this.note(key, v);
    this.persist((tx) => tx.objectStore("json").put(v, key), () => this.settle(key, v));
  }
  override setBlob(key: string, bytes: Uint8Array) {
    super.setBlob(key, bytes);
    const copy = bytes.slice().buffer; // store an ArrayBuffer (structured-clonable everywhere)
    if (this.group) { this.group.set(key, (tx) => { tx.objectStore("blobs").put(copy, key); }); return; }
    this.persist((tx) => tx.objectStore("blobs").put(copy, key));
  }
  override remove(key: string) {
    super.remove(key);
    this.pending.delete(key);
    if (this.group) { this.group.set(key, (tx) => { tx.objectStore("json").delete(key); tx.objectStore("blobs").delete(key); }); return; }
    forgetUnsaved(localStorage, key);
    this.persist((tx) => { tx.objectStore("json").delete(key); tx.objectStore("blobs").delete(key); });
  }
  /** resolves once every queued write has finished, whether or not it reached IndexedDB */
  settled(): Promise<void> { return this.queue; }
}
