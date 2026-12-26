// Hosted only: replacing everything (Restore backup, Start over) or adding a batch file is all or nothing, however
// late the browser's storage refuses it, and also when the page dies half-way. Compares the whole IndexedDB
// before and after. (The local server's rollback is covered by tests/restore-safety.test.ts.)
import fs from "node:fs";
import path from "node:path";
import { newPage, openApp, playwright, run, serveStatic, size, targets, tempData } from "./lib.mjs";

/** everything in the database, pictures as a length and checksum */
const dump = (page) => page.evaluate(() => new Promise((resolve, reject) => {
  const open = indexedDB.open("signsnip");
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const db = open.result, out = {}, tx = db.transaction(["json", "blobs"], "readonly");
    for (const store of ["json", "blobs"]) {
      const cur = tx.objectStore(store).openCursor();
      cur.onsuccess = () => {
        const c = cur.result; if (!c) return;
        out[`${store}/${c.key}`] = store === "json" ? JSON.stringify(c.value) : `${c.value.byteLength}:${new Uint8Array(c.value).reduce((a, b) => (a * 31 + b) >>> 0, 7)}`;
        c.continue();
      };
    }
    tx.oncomplete = () => { db.close(); resolve(out); };
  };
}));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const changed = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]);
/** from now on, storing `key` makes the browser drop that transaction ("abort"), or the page go away ("reload") */
const breakAt = (page, key, how) => page.evaluate(([k, h]) => {
  const real = window.__put ??= IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (v, id) {
    const r = real.call(this, v, id);
    if (id === k) { if (h === "abort") this.transaction.abort(); else location.reload(); }
    return r;
  };
}, [key, how]);
const mend = (page) => page.evaluate(() => { IDBObjectStore.prototype.put = window.__put; });

async function replaceWith(page, file) {
  await page.getByRole("group", { name: "Your work" }).getByRole("button", { name: /^Restore/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("input[type=file][aria-label='Backup file']").setInputFiles(file);
  await dialog.locator("[data-slot=backup-summary]").waitFor();
  await dialog.getByRole("button", { name: "Replace everything with this backup" }).click();
  return dialog;
}

await run("restore", async (t, cleanup) => {
  if (!targets(["hosted"]).length) return;
  const { chromium } = await playwright();
  const browser = await chromium.launch();
  cleanup(() => browser.close());
  const dir = tempData();
  cleanup(() => fs.rmSync(dir, { recursive: true, force: true }));
  const app = await serveStatic();
  cleanup(() => app.stop());

  // a backup of the samples...
  const file = path.join(dir, "samples.signsnip-backup.json");
  const a = await newPage(browser, size("1280"));
  await openApp(a, app);
  const [dl] = await Promise.all([a.waitForEvent("download"), a.getByRole("button", { name: "Back up now" }).click()]);
  await dl.saveAs(file);
  await a.getByRole("button", { name: "Saved batches" }).click();
  await a.getByRole("button", { name: /^Share as a file/ }).click();
  const shared = path.join(dir, "shared.signsnip-batch.json");
  const [dl2] = await Promise.all([a.waitForEvent("download"), a.getByRole("dialog").getByRole("button", { name: /Download/ }).click()]);
  await dl2.saveAs(shared);
  const samples = await dump(a);
  // what a restore of it stores when nothing goes wrong (the yardstick for the rest)
  await Promise.all([a.waitForEvent("load"), replaceWith(a, file)]);
  await a.waitForTimeout(1200);
  const { "json/meta": _w, ...want } = await dump(a);
  t.ok("a working restore brings back everything in the backup", Object.keys(samples).every((k) => k === "json/meta" || want[k] === samples[k]) && Object.keys(want).every((k) => k in samples || k === "json/templates"),
    changed(samples, { ...want, "json/meta": samples["json/meta"] }).join(", ") + " (built-in templates are written out)");
  await a.context().close();

  // ...and different work it would replace
  const page = await newPage(browser, size("1280"));
  await openApp(page, app, { start: "scratch" });
  await page.getByRole("tab", { name: "Brands" }).click();
  await page.getByLabel("Brand name").fill("Pinecrest"); await page.getByLabel("Brand name").press("Enter");
  await page.waitForTimeout(800);
  const mine = await dump(page);
  t.ok("the work to protect is stored", mine["json/brands"]?.includes("Pinecrest"));

  // "meta" is the last thing a restore writes: everything else has gone in by then
  for (const key of ["rules", "meta"]) {
    await breakAt(page, key, "abort");
    const dialog = await replaceWith(page, file);
    const alert = dialog.getByRole("alert").filter({ hasText: "Couldn't use" });
    const told = await alert.waitFor().then(() => alert.innerText(), () => "no error shown");
    await page.waitForTimeout(400);
    const now = await dump(page);
    t.ok(`restore refused at "${key}": the stored work is untouched`, same(now, mine), changed(mine, now).join(", ") || "identical");
    t.ok(`restore refused at "${key}": the error says so once`, told.match(/nothing (here )?was changed/gi)?.length === 1, told.replace(/\s+/g, " "));
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await mend(page);
  }
  // the tab's own copy went back too: the next save writes the old work, not a mix
  await page.getByLabel("Brand name").fill("Second Pine"); await page.getByLabel("Brand name").press("Enter");
  await page.waitForTimeout(800);
  const next = await dump(page);
  t.ok("work goes on after a refused restore", JSON.parse(next["json/brands"]).map((b) => b.name).join() === "Pinecrest,Second Pine" && same(changed(mine, next).filter((k) => k !== "json/brands"), []), changed(mine, next).join(", "));

  await breakAt(page, "meta", "abort");
  await page.getByRole("button", { name: "Start over" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /samples/i }).click();
  await page.waitForTimeout(1500);
  const over = await dump(page);
  t.ok("Start over refused: the stored work is untouched", same(over, next), changed(next, over).join(", ") || "identical");
  await page.reload(); await page.waitForTimeout(1000);

  // a shared batch file only adds, and adds all of it or nothing (the saved batch is written last)
  await page.evaluate(() => {
    const real = window.__put ??= IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (v, id) { const q = real.call(this, v, id); if (String(id).startsWith("batches/")) this.transaction.abort(); return q; };
  });
  await page.getByLabel("Shared batch file").setInputFiles(shared);
  await page.getByRole("dialog").getByRole("button", { name: /^(Add|Open|Save)/ }).last().click();
  await page.waitForTimeout(1200);
  const open = await dump(page);
  const said = (await page.locator("[data-sonner-toast]").allInnerTexts()).join(" / ");
  t.ok("a shared batch refused: nothing of it is added, and it says so", same(open, next) && /nothing was changed/.test(said), (changed(next, open).join(", ") || "identical") + " :: " + said.replace(/\s+/g, " "));
  await page.reload(); await page.waitForTimeout(1000);

  await breakAt(page, "rules", "reload");
  await Promise.all([page.waitForEvent("load"), replaceWith(page, file)]);
  await page.waitForTimeout(1200);
  const died = await dump(page);
  const { "json/meta": _m, ...rest } = died;
  t.ok("the page dies half-way: all old or all new, never a mix", same(died, next) || same(rest, want), same(died, next) ? "all old" : same(rest, want) ? "all new" : changed(next, died).join(", "));

  await Promise.all([page.waitForEvent("load"), replaceWith(page, file)]);
  await page.waitForTimeout(1200);
  const { "json/meta": _n, ...restored } = await dump(page);
  t.ok("after all that, a restore still works", same(restored, want), changed(want, restored).join(", ") || "identical");
  t.ok("no page errors", !page.errors.some((e) => !/abort/i.test(e)), page.errors.join(" | "));
});
