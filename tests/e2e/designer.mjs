// Designer: canvas and inspector side by side at 1024 (touch), a free drag lands within 0.2 mm, the keyboard
// shortcuts (arrows nudge, Ctrl+Z, Ctrl+D, Delete, Escape), the toolbar's one Tab stop with arrow keys,
// and Save template reaching storage. Local app and hosted build.
import { newPage, openApp, openTab, playwright, run, serveStatic, size, startLocal, storedState, targets } from "./lib.mjs";

const toolbar0 = (page) => page.getByRole("toolbar", { name: "Design tools" });
const CANVAS = "svg[role=application]";
const num = (v) => Number(Number(v).toFixed(2));

async function objectBox(page, id) {
  return page.locator(`${CANVAS} rect[data-object="${id}"]`).evaluate((r) => ({ x: Number(r.getAttribute("x")), y: Number(r.getAttribute("y")) }));
}
const objectCount = (page) => page.locator(`${CANVAS} rect[data-object]`).count();
const focusName = (page) => page.evaluate(() => {
  const el = document.activeElement;
  return { text: (el?.getAttribute("aria-label") || el?.textContent || "").trim(), inToolbar: !!el?.closest("[role=toolbar]") };
});

await run("designer", async (t, cleanup) => {
  const { chromium } = await playwright();
  const browser = await chromium.launch();
  cleanup(() => browser.close());
  for (const kind of targets()) {
    const app = kind === "local" ? await startLocal() : await serveStatic();
    cleanup(() => app.stop());

    // ---- 1024 touch: canvas and inspector beside each other
    const ipad = await newPage(browser, size("1024t"));
    try {
      await openApp(ipad, app);
      await openTab(ipad, "Templates");
      await ipad.locator(CANVAS).waitFor();
      const c = await ipad.locator(CANVAS).boundingBox();
      const ins = await ipad.locator("section[aria-label=Template]").boundingBox();
      t.ok(`${kind} 1024t: canvas and inspector side by side`, ins && ins.x >= c.x + c.width && ins.y < c.y + c.height,
        `canvas x ${c.x.toFixed(0)}-${(c.x + c.width).toFixed(0)}, inspector x ${ins?.x.toFixed(0)}`);
    } finally { await ipad.context().close(); }

    const page = await newPage(browser, size("1280"));
    try {
      await openApp(page, app);
      await openTab(page, "Templates");
      await page.locator(CANVAS).waitFor();
      const tag = `${kind} 1280`;
      const templateId = await page.locator("[data-template][aria-selected=true]").getAttribute("data-template");

      // ---- fixed text the sign font can't print is said while it is typed
      await toolbar0(page).getByRole("button", { name: "Add text" }).click();
      await page.getByRole("menuitem", { name: /^Fixed text/ }).click();
      const box = page.locator("[data-object-inspector]").getByRole("textbox").first();
      await box.fill("STAR ★");
      const note = page.getByRole("button", { name: /the sign font has no “★”/ });
      t.ok(`${tag}: warns about fixed text that can't print`, await note.waitFor().then(() => true, () => false), await note.innerText().catch(() => ""));
      await box.fill("STAR Š");
      t.ok(`${tag}: the warning goes when the text is fixed`, await note.waitFor({ state: "detached" }).then(() => true, () => false));
      await page.getByRole("button", { name: "Discard changes" }).click();

      // ---- toolbar: one Tab stop, arrows / Home / End move, Tab leaves
      const toolbar = page.getByRole("toolbar", { name: "Design tools" });
      await toolbar.getByRole("button", { name: "Add text" }).focus();
      await page.keyboard.press("ArrowRight");
      const right = await focusName(page);
      await page.keyboard.press("End");
      const end = await focusName(page);
      await page.keyboard.press("Home");
      const home = await focusName(page);
      await page.keyboard.press("Tab");
      const out = await focusName(page);
      t.ok(`${tag}: toolbar arrows`, right.text === "Add logo" && /Print preview/.test(end.text) && home.text === "Add text",
        `→ ${right.text} · End ${end.text} · Home ${home.text}`);
      t.ok(`${tag}: toolbar is one Tab stop`, !out.inToolbar, `Tab went to “${out.text.slice(0, 40)}”`);

      // ---- free drag (Alt): 2.73 mm right, 1.38 mm down (off the 0.1 mm grid on purpose), within 0.2 mm
      const id = "offer";
      const svg = await page.locator(CANVAS).boundingBox();
      const vbW = await page.locator(CANVAS).evaluate((s) => s.viewBox.baseVal.width);
      const pxPerMm = svg.width / vbW;
      const r = await page.locator(`${CANVAS} rect[data-object="${id}"]`).boundingBox();
      const p0 = await objectBox(page, id);
      const [dx, dy] = [2.73, 1.38];
      const sx = r.x + r.width / 2, sy = r.y + r.height / 2;
      await page.mouse.move(sx, sy);
      await page.keyboard.down("Alt");
      await page.mouse.down();
      await page.mouse.move(sx + dx * pxPerMm, sy + dy * pxPerMm, { steps: 10 });
      await page.mouse.up();
      await page.keyboard.up("Alt");
      const p1 = await objectBox(page, id);
      const err = Math.max(Math.abs(p1.x - (p0.x + dx)), Math.abs(p1.y - (p0.y + dy)));
      t.ok(`${tag}: drag lands within 0.2 mm`, err <= 0.2, `(${p0.x}, ${p0.y}) -> (${p1.x}, ${p1.y}), off by ${err.toFixed(2)} mm at ${pxPerMm.toFixed(2)} px/mm`);

      // ---- shortcuts on the selected object (focus is on the canvas after the drag)
      await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(1000); // nudges within 0.9 s are one undo step
      await page.keyboard.press("Shift+ArrowDown");
      const p2 = await objectBox(page, id);
      t.ok(`${tag}: arrows nudge 0.1 mm, Shift 1 mm`, num(p2.x - p1.x) === 0.1 && num(p2.y - p1.y) === 1, `dx ${num(p2.x - p1.x)}, dy ${num(p2.y - p1.y)}`);
      await page.keyboard.press("Control+z");
      const u1 = await objectBox(page, id);
      await page.keyboard.press("Control+z");
      const u2 = await objectBox(page, id);
      t.ok(`${tag}: Ctrl+Z undoes one nudge at a time`, num(u1.y) === num(p1.y) && num(u1.x) === num(p2.x) && num(u2.x) === num(p1.x), `(${u1.x}, ${u1.y}) then (${u2.x}, ${u2.y})`);
      const n0 = await objectCount(page);
      await page.keyboard.press("Control+d");
      const n1 = await objectCount(page);
      await page.keyboard.press("Control+z");
      const n2 = await objectCount(page);
      t.ok(`${tag}: Ctrl+D duplicates, Ctrl+Z takes it back`, n1 === n0 + 1 && n2 === n0, `${n0} -> ${n1} -> ${n2}`);
      await page.locator(`${CANVAS} rect[data-object="${id}"]`).click({ modifiers: [] });
      await page.keyboard.press("Delete");
      const n3 = await objectCount(page);
      await page.keyboard.press("Control+z");
      const n4 = await objectCount(page);
      t.ok(`${tag}: Delete removes, Ctrl+Z brings it back`, n3 === n0 - 1 && n4 === n0, `${n0} -> ${n3} -> ${n4}`);
      await page.locator(`${CANVAS} rect[data-object="${id}"]`).click();
      await page.keyboard.press("Escape");
      t.ok(`${tag}: Escape deselects`, (await page.locator(`${CANVAS} [data-handle]`).count()) === 0);

      // ---- Save template: the dragged position is what is stored
      const after = await objectBox(page, id);
      await page.getByRole("button", { name: "Save template" }).click();
      await page.waitForTimeout(800);
      const st = await storedState(page, app);
      const saved = (st.templates ?? []).find((x) => x.id === templateId)?.objects.find((o) => o.id === id);
      t.ok(`${tag}: Save template stores the layout`, saved && num(saved.x) === num(after.x) && num(saved.y) === num(after.y), `stored (${saved?.x}, ${saved?.y}), canvas (${after.x}, ${after.y})`);
      t.ok(`${tag}: Save clears the unsaved badge`, (await page.getByText("unsaved", { exact: true }).count()) === 0);
      t.ok(`${tag}: no console errors`, page.errors.length === 0, page.errors.slice(0, 3).join(" | "));
    } finally { await page.context().close(); }
  }
});
