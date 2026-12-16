// Workspace: Back up downloads a backup, Restore backup (one dialog) brings it back, Start over empties,
// the damaged-data notice shows for a bad stored value and stays closed after Close. Hosted also: the start
// page (scratch / samples / restore), the "doesn't save your work" bar, and the stale-tab notice with two tabs.
import fs from "node:fs";
import path from "node:path";
import { newPage, openApp, playwright, run, serveStatic, size, startLocal, storedState, targets, tempData } from "./lib.mjs";

const MARK = "E2E BACKUP ROW";
const notice = (page) => page.locator("[data-notice=data-problems]");
const dialogs = (page) => page.locator("[role=dialog]:visible, [role=alertdialog]:visible").count();

async function download(page, click) {
  const [dl] = await Promise.all([page.waitForEvent("download"), click()]);
  return dl;
}

/** Header "Restore backup": pick the file, check the one dialog, replace everything. The page reloads. */
async function restoreFromHeader(page, file) {
  await page.getByRole("group", { name: "Your work" }).getByRole("button", { name: /^Restore/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  await dialog.locator("input[type=file][aria-label='Backup file']").setInputFiles(file);
  await dialog.locator("[data-slot=backup-summary]").waitFor();
  const summary = await dialog.locator("[data-slot=backup-summary]").innerText();
  const count = await dialogs(page);
  await Promise.all([page.waitForEvent("load"), dialog.getByRole("button", { name: "Replace everything with this backup" }).click()]);
  await page.getByRole("tab", { name: "Make signs" }).waitFor();
  await page.waitForTimeout(800);
  return { summary, count };
}

await run("workspace", async (t, cleanup) => {
  const { chromium } = await playwright();
  const browser = await chromium.launch();
  cleanup(() => browser.close());
  const scratch = tempData();
  cleanup(() => fs.rmSync(scratch, { recursive: true, force: true }));

  for (const kind of targets()) {
    const app = kind === "local" ? await startLocal() : await serveStatic();
    cleanup(() => app.stop());
    const tag = `${kind} 1280`;
    const s = size("1280");

    // ---- hosted start page: the three ways in, and the plain statement about saving
    if (kind === "hosted") {
      const p = await newPage(browser, s);
      try {
        await p.goto(app.url);
        await p.getByRole("button", { name: "Load samples" }).waitFor();
        const buttons = ["Start from scratch", "Load samples", "Choose backup file…"];
        const shown = await Promise.all(buttons.map((n) => p.getByRole("button", { name: n }).isVisible()));
        t.ok(`${tag}: start page offers scratch / samples / restore`, shown.every(Boolean), buttons.filter((_, i) => !shown[i]).join(", ") || "all three");
        t.ok(`${tag}: start page says the site does not save your work`, await p.getByText("This site does not save your work.").first().isVisible());
        await p.getByRole("button", { name: "Start from scratch" }).click();
        await p.getByRole("tab", { name: "Make signs" }).waitFor();
        const st = await storedState(p, app);
        t.ok(`${tag}: Start from scratch gives an empty workspace`, st.brands.length === 0 && st.batch.items.length === 0, `${st.brands.length} brands, ${st.batch.items.length} rows`);
        const bar = await p.locator("[data-app-chrome] [role=status]").first().innerText();
        t.ok(`${tag}: status bar says the site doesn't save your work`, /This site doesn't save your work\./.test(bar), bar.replace(/\s+/g, " ").slice(0, 100));
        t.ok(`${tag}: start page: no console errors`, p.errors.length === 0, p.errors.slice(0, 3).join(" | "));
      } finally { await p.context().close(); }
    }

    // ---- Back up (with an extra row), change things, Restore backup into a FRESH context
    const a = await newPage(browser, s);
    let backupFile;
    try {
      await openApp(a, app);
      await a.fill("#collection", MARK);
      await a.press("#collection", "Enter");
      await a.waitForTimeout(800);
      const before = await storedState(a, app);
      const dl = await download(a, () => (kind === "local"
        ? a.getByRole("group", { name: "Your work" }).getByRole("button", { name: "Back up" }).click()
        : a.locator("[data-app-chrome]").getByRole("button", { name: "Back up now" }).click()));
      backupFile = path.join(scratch, `${kind}-${dl.suggestedFilename()}`);
      await dl.saveAs(backupFile);
      const backup = JSON.parse(fs.readFileSync(backupFile, "utf8"));
      t.ok(`${tag}: Back up downloads a workspace backup`, backup.format === "signsnip/workspace" && /\.signsnip-backup\.json$/.test(dl.suggestedFilename()),
        `${dl.suggestedFilename()}, ${fs.statSync(backupFile).size} bytes`);
      if (kind === "hosted") {
        const bar = await a.locator("[data-app-chrome] [role=status]").first().innerText();
        t.ok(`${tag}: status bar notes the backup`, /Last backup/.test(bar), bar.replace(/\s+/g, " ").slice(0, 100));
      }

      // a fresh context (local: the same server, emptied by Start over first)
      const b = await newPage(browser, s);
      try {
        await openApp(b, app, { start: "scratch" });
        if (kind === "local") {
          await b.getByRole("group", { name: "Your work" }).getByRole("button", { name: "Start over" }).click();
          await Promise.all([b.waitForEvent("load"), b.getByRole("dialog").getByRole("button", { name: "Start from scratch" }).click()]);
          await b.getByRole("tab", { name: "Make signs" }).waitFor();
          const st = await storedState(b, app);
          t.ok(`${tag}: Start over (scratch) empties the workspace`, st.brands.length === 0 && st.batch.items.length === 0, `${st.brands.length} brands, ${st.batch.items.length} rows`);
        }
        const { summary, count } = await restoreFromHeader(b, backupFile);
        const after = await storedState(b, app);
        t.ok(`${tag}: Restore backup is one dialog with a summary`, count === 1 && /brand/.test(summary), `${count} dialog; ${summary.replace(/\s+/g, " ").slice(0, 120)}`);
        t.ok(`${tag}: Restore backup brings the work back`, after.batch.items.some((x) => x.collection === MARK) && after.brands.length === before.brands.length && after.batch.items.length === before.batch.items.length,
          `${after.brands.length} brands, ${after.batch.items.length} rows`);
        t.ok(`${tag}: restore: no console errors`, b.errors.length === 0, b.errors.slice(0, 3).join(" | "));
      } finally { await b.context().close(); }

      // hosted: the start page's "Continue your work" restores the same file in a fresh context
      if (kind === "hosted") {
        const c = await newPage(browser, s);
        try {
          await c.goto(app.url);
          await c.getByRole("button", { name: "Choose backup file…" }).waitFor();
          await c.locator("input[type=file][aria-label='Backup file']").setInputFiles(backupFile);
          await c.getByRole("dialog").getByRole("button", { name: "Restore backup" }).click();
          await c.getByRole("tab", { name: "Make signs" }).waitFor();
          const st = await storedState(c, app);
          t.ok(`${tag}: start page restore brings the work back`, st.batch.items.some((x) => x.collection === MARK), `${st.brands.length} brands, ${st.batch.items.length} rows`);
        } finally { await c.context().close(); }
      }
    } finally { await a.context().close(); }

    // ---- stale tab (hosted): a second tab saves, the first says so
    if (kind === "hosted") {
      const one = await newPage(browser, s);
      try {
        await openApp(one, app);
        const two = await one.context().newPage();
        await two.goto(app.url);
        await two.getByRole("tab", { name: "Make signs" }).waitFor();
        await two.waitForTimeout(600);
        await two.fill("#collection", "E2E OTHER TAB");
        await two.press("#collection", "Enter");
        const heading = one.getByRole("heading", { name: "SignSnip changed in another tab" });
        await heading.waitFor({ timeout: 5000 }).catch(() => {});
        t.ok(`${tag}: stale-tab notice in the first tab`, await heading.isVisible());
        t.ok(`${tag}: the tab that saved shows no notice`, !(await two.getByRole("heading", { name: "SignSnip changed in another tab" }).isVisible()));
      } finally { await one.context().close(); }
    }

    // ---- damaged data: a bad stored value -> the notice (and it stays closed after Close)
    const d = await newPage(browser, s);
    try {
      await openApp(d, app);
      if (kind === "local") fs.writeFileSync(path.join(app.dir, "presets.json"), "{\"not\": \"a list\"}\n");
      else {
        await d.evaluate(() => new Promise((resolve, reject) => {
          const open = indexedDB.open("signsnip");
          open.onsuccess = () => { const tx = open.result.transaction("json", "readwrite"); tx.objectStore("json").put({ not: "a list" }, "presets"); tx.oncomplete = () => { open.result.close(); resolve(); }; tx.onerror = () => reject(tx.error); };
          open.onerror = () => reject(open.error);
        }));
      }
      await d.reload();
      await d.getByRole("tab", { name: "Make signs" }).waitFor();
      await notice(d).waitFor({ timeout: 6000 }).catch(() => {});
      const text = (await notice(d).isVisible()) ? await notice(d).innerText() : "";
      t.ok(`${tag}: damaged-data notice shows`, /presets/i.test(text), text.replace(/\s+/g, " ").slice(0, 140));
      if (text) {
        await notice(d).getByRole("button", { name: "Close" }).click();
        await d.reload();
        await d.getByRole("tab", { name: "Make signs" }).waitFor();
        await d.waitForTimeout(3000); // a poll or two (local polls every 2.5 s)
        t.ok(`${tag}: closed notice stays closed after a reload`, !(await notice(d).isVisible()));
      }
      // the app itself logs nothing for damaged data (local: the 400s/500s would show up here)
      t.ok(`${tag}: damaged data: no console errors`, d.errors.length === 0, d.errors.slice(0, 3).join(" | "));
    } finally { await d.context().close(); }
  }
});
