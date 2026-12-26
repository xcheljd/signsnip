// Losing nothing by accident: letters the sign font lacks (warning, question before printing, extra letters in the
// PDF), unsaved template edits when the page is closed, Undo after another window's change (local only: the hosted
// app has one tab at a time), and a font download that fails once (hosted only: the local server has the file).
import { execFileSync } from "node:child_process";
import { clickToastUndo, newPage, openApp, openTab, playwright, run, serveStatic, size, startLocal, storedState, targets, toastTexts } from "./lib.mjs";

const add = async (page, name) => { await page.fill("#collection", name); await page.press("#collection", "Enter"); await page.waitForTimeout(900); };
const headingX = (page) => page.locator('svg[role=application] rect[data-object="heading"]').evaluate((r) => Number(Number(r.getAttribute("x")).toFixed(2)));
const undoButton = (page) => page.getByRole("button", { name: "Undo", exact: true }).first();

await run("safety", async (t, cleanup) => {
  const { chromium } = await playwright();
  const browser = await chromium.launch();
  cleanup(() => browser.close());
  for (const kind of targets()) {
    const app = kind === "local" ? await startLocal() : await serveStatic();
    cleanup(() => app.stop());
    const page = await newPage(browser, size("1280"), { acceptDownloads: true });
    const dialogs = [];
    page.on("dialog", (d) => { dialogs.push(d.type()); void d.accept(); });
    try {
      await openApp(page, app);

      // ---- letters
      await add(page, "ŠKODA ŁÓDŹ");
      await add(page, "STAR ★");
      const alert = page.getByText(/the sign font has no “★”/).first();
      await alert.waitFor();
      t.ok(`${kind}: warns about ★ only`, !(await page.locator("main").innerText()).includes("no “Š”"), await alert.innerText());
      await page.getByRole("button", { name: /Download PDF/ }).first().click();
      const ask = page.getByRole("alertdialog");
      await ask.waitFor();
      t.ok(`${kind}: asks before downloading`, /empty boxes for letters|won't print right/.test(await ask.innerText()), (await ask.innerText()).split("\n")[0]);
      const [file] = await Promise.all([page.waitForEvent("download"), ask.getByRole("button", { name: "Download anyway" }).click()]);
      const text = execFileSync("pdftotext", ["-layout", await file.path(), "-"], { encoding: "utf8" });
      t.ok(`${kind}: the PDF has the extra letters`, text.includes("ŠKODA ŁÓDŹ"), text.match(/.*KODA.*/)?.[0].trim() ?? "not found");

      // ---- unsaved template edits
      await openTab(page, "Templates");
      await page.locator("svg[role=application]").waitFor();
      await page.reload(); await page.waitForTimeout(1000);
      t.ok(`${kind}: no question without edits`, dialogs.length === 0, dialogs.join());
      await openTab(page, "Templates");
      await page.locator('svg[role=application] rect[data-object="heading"]').click();
      await page.keyboard.press("ArrowRight");
      await page.getByText("unsaved", { exact: true }).waitFor();
      await page.reload(); await page.waitForTimeout(1000);
      t.ok(`${kind}: asks before unsaved template edits are lost`, dialogs.join() === "beforeunload", dialogs.join());
      // ---- ...and they are back after the page went anyway (all an iPad can offer)
      dialogs.length = 0;
      const back = page.locator("[data-notice=draft-back]");
      await openTab(page, "Templates");
      await back.waitFor();
      t.ok(`${kind}: unsaved template edits come back`, (await headingX(page)) === 4.1 && await page.getByText("unsaved", { exact: true }).isVisible(), await back.innerText());
      const other = await page.context().newPage(); // the draft belongs to the first tab: a second one must not take it
      await other.goto(app.url); await other.getByRole("tab", { name: "Templates" }).click(); await other.waitForTimeout(1200);
      t.ok(`${kind}: another tab doesn't take the draft`, !(await other.locator("[data-notice=draft-back]").isVisible()) && (await headingX(other)) === 4);
      await other.close();
      await page.reload(); await page.waitForTimeout(1000);
      t.ok(`${kind}: no question for edits only brought back`, dialogs.length === 0, dialogs.join());
      await openTab(page, "Templates");
      await back.waitFor();
      await page.getByRole("button", { name: "Discard changes" }).click();
      await back.waitFor({ state: "detached" });
      await page.reload(); await page.waitForTimeout(1000);
      await openTab(page, "Templates"); await page.waitForTimeout(600);
      t.ok(`${kind}: discarded edits stay gone`, !(await back.isVisible()) && (await headingX(page)) === 4);
      await page.locator('svg[role=application] rect[data-object="heading"]').click();
      await page.keyboard.press("ArrowRight");
      await page.getByRole("button", { name: "Start over" }).click();
      await page.getByRole("dialog").getByRole("button", { name: /samples/i }).click();
      await page.waitForTimeout(1500);
      t.ok(`${kind}: Start over doesn't ask a second time`, dialogs.length === 0 && !(await page.getByRole("dialog").isVisible()), dialogs.join());
      await openTab(page, "Templates"); await page.waitForTimeout(600);
      t.ok(`${kind}: Start over drops the draft`, !(await back.isVisible()) && (await headingX(page)) === 4);
      t.ok(`${kind}: no console errors`, page.errors.length === 0, page.errors.join(" | "));
    } finally { await page.context().close(); }

    if (kind === "local") {
      const p = await newPage(browser, size("1280"));
      try {
        await openApp(p, app);
        const start = (await app.state()).batch.items.length;
        await add(p, "MINE ONE");
        await p.waitForTimeout(6000); // two polls: this tab's own save comes back and must not clear Undo
        t.ok("local: Undo survives the tab's own save", await undoButton(p).isEnabled());
        await undoButton(p).click(); await p.waitForTimeout(900);
        t.ok("local: Undo still works after polls", (await app.state()).batch.items.length === start);
        await add(p, "MINE TWO");
        const row = (await app.state()).batch.items.at(-1).id;
        await p.locator(`tr[data-row-id="${row}"]`).getByRole("button", { name: "Remove" }).click();
        await p.waitForTimeout(700);
        const { batch } = await app.state();
        await app.api("PUT", "/api/batch", { ...batch, items: [...batch.items, { ...batch.items[0], id: "other-window", collection: "THEIRS" }] });
        await p.locator('tr[data-row-id="other-window"]').waitFor();
        await clickToastUndo(p, "Removed").catch(() => {}); // still on screen, or already gone
        await p.locator("body").click({ position: { x: 5, y: 300 } });
        await p.keyboard.press("Control+z"); await p.waitForTimeout(900);
        const after = (await app.state()).batch.items;
        t.ok("local: Undo can't take another window's change away", after.some((s) => s.id === "other-window"), (await toastTexts(p)).join(" / ").replace(/\n/g, " ").slice(0, 160));
      } finally { await p.context().close(); }
    } else {
      const p = await newPage(browser, size("1280"));
      try {
        let broken = true, blocked = 0;
        await p.route(/carlito-latin-(400|700)-normal.*\.woff(\?|$)/, (r) => { if (broken) { blocked++; return r.abort(); } return r.continue(); });
        await openApp(p, app);
        await p.waitForTimeout(800);
        broken = false;
        await add(p, "AFTER BLIP");
        const [f] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: /Download PDF/ }).first().click()]);
        const text = execFileSync("pdftotext", ["-layout", await f.path(), "-"], { encoding: "utf8" });
        // ---- the browser drops every database write of a page that is going away: the last edits still arrive
        const kill = () => p.evaluate(() => {
          const real = IDBDatabase.prototype.transaction;
          IDBDatabase.prototype.transaction = function (s, mode) { const tx = real.call(this, s, mode); if (mode === "readwrite") queueMicrotask(() => { try { tx.abort(); } catch { /* done */ } }); return tx; };
        });
        await kill();
        await p.fill("#collection", "LAST SECOND"); await p.press("#collection", "Enter");
        await p.reload(); await p.waitForTimeout(1500);
        const last = await storedState(p, app);
        t.ok("hosted: a sign added just before closing is kept", last.batch.items.some((s) => s.collection === "LAST SECOND"), `${last.batch.items.length} rows`);
        await openTab(p, "Text rules");
        await kill();
        const min = p.getByRole("button", { name: /^Increase .*readable minimum/ }).first();
        const was = last.rules?.readableMin ?? 10;
        await min.click(); await p.reload(); await p.waitForTimeout(1500);
        const now = await storedState(p, app);
        t.ok("hosted: a rule changed just before closing is kept", now.rules?.readableMin > was, `${was} -> ${now.rules?.readableMin}`);
        t.ok("hosted: nothing is left in the journal", (await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("signsnip.unsaved.")))).length === 0);
        t.ok("hosted: PDFs work again after a failed font download", blocked > 0 && text.includes("AFTER BLIP"), `${blocked} blocked`);
      } finally { await p.context().close(); }
    }
  }
});
