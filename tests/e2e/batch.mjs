// Batch: add a sign, edit + Update returns to the row, remove + Undo, reorder by mouse, touch and keyboard
// (+ Undo), preset delete + Undo, the warnings panel for a too-long name, the sheet pager from 3 pages.
// Every change is checked in what the app stored (local: /api/state; hosted: IndexedDB), not only the DOM.
import { clickToastUndo, newPage, openApp, playwright, run, serveStatic, size, startLocal, storedState, targets } from "./lib.mjs";

const ids = (st) => st.batch.items.map((s) => s.id);
const rowLoc = (page, id) => page.locator(`tbody tr[data-row-id="${id}"]`);
const settle = (page, ms = 700) => page.waitForTimeout(ms);

/** Wait until the stored state passes `test` (writes are debounced), up to ~5 s. */
async function until(page, app, test) {
  let st;
  for (let i = 0; i < 20; i++) { st = await storedState(page, app); if (test(st)) return st; await page.waitForTimeout(250); }
  return st;
}

await run("batch", async (t, cleanup) => {
  const { chromium } = await playwright();
  const browser = await chromium.launch();
  cleanup(() => browser.close());
  for (const kind of targets()) {
    const app = kind === "local" ? await startLocal() : await serveStatic();
    cleanup(() => app.stop());
    const page = await newPage(browser, size("1280"));
    try {
      await openApp(page, app);
      const tag = `${kind} 1280`;
      let st = await storedState(page, app);
      const start = st.batch.items.length;
      t.ok(`${tag}: samples batch loaded`, start >= 3, `${start} rows`);

      // ---- add (Enter in the collection box) and a few more rows, so the batch runs below the fold
      for (const name of ["E2E LINE A", "E2E LINE B", "E2E LINE C", "E2E LINE D"]) {
        await page.fill("#collection", name);
        await page.press("#collection", "Enter");
        await settle(page, 400);
      }
      st = await until(page, app, (s) => s.batch.items.length === start + 4);
      t.ok(`${tag}: Enter adds rows`, st.batch.items.length === start + 4 && st.batch.items.at(-1).collection === "E2E LINE D", `${start} -> ${st.batch.items.length}`);

      // ---- edit row 2, change the percent, Update: the page returns to that row and focuses it
      const editId = st.batch.items[1].id;
      await rowLoc(page, editId).getByRole("button", { name: "Edit" }).click();
      await settle(page);
      t.ok(`${tag}: edit fills the form`, (await page.locator("#sign-card-title").innerText()).startsWith("Editing row 2"), await page.locator("#sign-card-title").innerText());
      await page.getByRole("group", { name: "Common percents" }).getByRole("button", { name: "30%" }).click();
      await page.locator("[data-slot=print-bar]").getByRole("button", { name: "Update sign" }).click();
      await settle(page, 1200);
      const box = await rowLoc(page, editId).boundingBox();
      const vh = page.viewportSize().height;
      const focused = await page.evaluate(() => document.activeElement?.getAttribute("data-row-id"));
      t.ok(`${tag}: Update returns to the row`, box && box.y >= 0 && box.y + box.height <= vh && focused === editId, `row y ${box?.y.toFixed(0)} of ${vh}, focused ${focused === editId}`);
      st = await until(page, app, (s) => s.batch.items[1]?.percent === 30);
      t.ok(`${tag}: Update stored`, st.batch.items[1].id === editId && st.batch.items[1].percent === 30, `percent ${st.batch.items[1].percent}`);

      // ---- remove row 3, then the toast's Undo
      const before = ids(st);
      await rowLoc(page, before[2]).getByRole("button", { name: "Remove" }).click();
      st = await until(page, app, (s) => s.batch.items.length === before.length - 1);
      t.ok(`${tag}: Remove`, !ids(st).includes(before[2]), `${before.length} -> ${st.batch.items.length}`);
      await clickToastUndo(page, "Removed row 3");
      st = await until(page, app, (s) => s.batch.items.length === before.length);
      t.ok(`${tag}: Undo brings the row back in place`, ids(st).join() === before.join());

      // ---- reorder by mouse: row 1's grip dragged to row 3's place
      const order0 = ids(st);
      const grip = (id) => page.locator(`[data-grip="${id}"]`);
      await rowLoc(page, order0[0]).scrollIntoViewIfNeeded();
      const g = await grip(order0[0]).boundingBox();
      const r3 = await rowLoc(page, order0[2]).boundingBox();
      await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
      await page.mouse.down();
      await page.mouse.move(g.x + g.width / 2, r3.y + r3.height / 2 + 4, { steps: 12 });
      await page.mouse.up();
      st = await until(page, app, (s) => ids(s)[2] === order0[0]);
      t.ok(`${tag}: mouse drag moves row 1 to 3`, ids(st)[2] === order0[0], ids(st).map((i) => order0.indexOf(i) + 1).join(","));
      await clickToastUndo(page, "Moved row");
      st = await until(page, app, (s) => ids(s).join() === order0.join());
      t.ok(`${tag}: Undo puts it back`, ids(st).join() === order0.join());

      // ---- reorder by keyboard: Space, Down, Down, Space; then Ctrl+Z
      await grip(order0[0]).focus();
      for (const k of ["Space", "ArrowDown", "ArrowDown", "Space"]) { await page.keyboard.press(k); await page.waitForTimeout(150); }
      st = await until(page, app, (s) => ids(s)[2] === order0[0]);
      t.ok(`${tag}: keyboard moves row 1 to 3`, ids(st)[2] === order0[0], ids(st).map((i) => order0.indexOf(i) + 1).join(","));
      await page.locator("#batch-heading").click(); // focus out of any text field, Ctrl+Z is the batch's undo
      await page.keyboard.press("Control+z");
      st = await until(page, app, (s) => ids(s).join() === order0.join());
      t.ok(`${tag}: Ctrl+Z undoes the keyboard move`, ids(st).join() === order0.join());

      // ---- preset delete + Undo
      const presets0 = st.presets.map((p) => p.id);
      const firstChip = page.locator("[data-preset]").first();
      const pid = await firstChip.getAttribute("data-preset");
      await firstChip.locator("[data-preset-delete]").click();
      st = await until(page, app, (s) => s.presets.length === presets0.length - 1);
      t.ok(`${tag}: preset deleted`, !st.presets.some((p) => p.id === pid), `${presets0.length} -> ${st.presets.length}`);
      await clickToastUndo(page, "Deleted preset");
      st = await until(page, app, (s) => s.presets.length === presets0.length);
      t.ok(`${tag}: preset Undo puts it back in place`, st.presets.map((p) => p.id).join() === presets0.join());

      // ---- a name too long to print: the warnings panel lists it
      await page.fill("#collection", "W".repeat(60));
      await page.press("#collection", "Enter");
      const panel = page.locator("[data-slot=batch-warnings]");
      await panel.waitFor({ timeout: 8000 }).catch(() => {});
      const panelText = (await panel.isVisible()) ? await panel.innerText() : "";
      const rowN = (await storedState(page, app)).batch.items.length;
      t.ok(`${tag}: warnings panel names the long row`, new RegExp(`Row ${rowN}\\b`).test(panelText), panelText.replace(/\s+/g, " ").slice(0, 160));

      // ---- 3 pages: the sheet pager (Page 1 of 3, Next)
      const copies = page.getByLabel("Copies for row 1", { exact: true });
      await copies.fill("25");
      await copies.press("Tab");
      const pager = page.locator("[data-slot=sheet-pager]");
      await pager.waitFor({ timeout: 8000 }).catch(() => {});
      const status = pager.getByRole("status");
      const first = (await pager.isVisible()) ? await status.innerText() : "(no pager)";
      if (await pager.isVisible()) { await pager.getByRole("button", { name: "Next" }).click(); await settle(page, 300); }
      const second = (await pager.isVisible()) ? await status.innerText() : "";
      // the pager opens on the page the last added row landed on; Next goes one page on
      const [, a, total] = first.match(/^Page (\d+) of (\d+)/) ?? [];
      const [, b] = second.match(/^Page (\d+) of/) ?? [];
      t.ok(`${tag}: sheet pager from 3 pages`, Number(total) >= 3 && Number(b) === Math.min(Number(a) + 1, Number(total)), `${first} -> Next -> ${second}`);
      t.ok(`${tag}: no console errors (mouse/keyboard)`, page.errors.length === 0, page.errors.slice(0, 3).join(" | "));
    } finally { await page.context().close(); }

    // ---- reorder by touch on an iPad-sized touch screen (CDP touch events), then the toast's Undo
    const tp = await newPage(browser, size("1024t"));
    try {
      await openApp(tp, app);
      const tag = `${kind} 1024t`;
      let st = await storedState(tp, app);
      const order0 = ids(st);
      // a touch outside the window is no touch at all: bring the rows into view first
      await rowLoc(tp, order0[1]).evaluate((el) => el.scrollIntoView({ block: "center" }));
      await tp.waitForTimeout(300);
      const g = await tp.locator(`[data-grip="${order0[0]}"]`).boundingBox();
      const r3 = await rowLoc(tp, order0[2]).boundingBox();
      const cdp = await tp.context().newCDPSession(tp);
      const x = g.x + g.width / 2, y0 = g.y + g.height / 2, y1 = r3.y + r3.height / 2 + 4;
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: y0 }] });
      for (let k = 1; k <= 12; k++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y0 + ((y1 - y0) * k) / 12 }] }); await tp.waitForTimeout(16); }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      st = await until(tp, app, (s) => ids(s)[2] === order0[0]);
      t.ok(`${tag}: touch drag moves row 1 to 3`, ids(st)[2] === order0[0], ids(st).map((i) => order0.indexOf(i) + 1).join(","));
      await clickToastUndo(tp, "Moved row");
      st = await until(tp, app, (s) => ids(s).join() === order0.join());
      t.ok(`${tag}: Undo puts it back`, ids(st).join() === order0.join());
      t.ok(`${tag}: no console errors (touch)`, tp.errors.length === 0, tp.errors.slice(0, 3).join(" | "));
    } finally { await tp.context().close(); }
  }
});
