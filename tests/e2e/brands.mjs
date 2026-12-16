// Brands & logos: one editor open at a time (accordion), Name and Collections save by themselves on blur,
// refusals (a name another brand has, an empty name, adding an existing brand) change nothing, and a
// refused name keeps its editor open when another row is tapped. Local app and hosted build.
import { newPage, openApp, openTab, playwright, run, serveStatic, size, startLocal, storedState, targets } from "./lib.mjs";

const NEW_NAME = "Brindle Fox"; // made up
const brandOf = (st, id) => st.brands.find((b) => b.id === id);

await run("brands", async (t, cleanup) => {
  const { chromium } = await playwright();
  const browser = await chromium.launch();
  cleanup(() => browser.close());
  for (const kind of targets()) {
    const app = kind === "local" ? await startLocal() : await serveStatic();
    cleanup(() => app.stop());
    const page = await newPage(browser, size("1280"));
    const tag = `${kind} 1280`;
    try {
      await openApp(page, app);
      await openTab(page, "Brands");
      const st0 = await storedState(page, app);
      const [a, b] = st0.brands;
      const row = (id) => page.locator(`[data-brand-row="${id}"]`);
      const trigger = (id) => row(id).locator("[data-slot=accordion-trigger]");
      const openEditors = () => page.locator("[data-brand-row] input[id^='n-']").count();

      // ---- accordion: opening B closes A
      await trigger(a.id).click();
      await page.locator(`#n-${a.id}`).waitFor();
      await trigger(b.id).click();
      await page.locator(`#n-${b.id}`).waitFor();
      t.ok(`${tag}: one editor open at a time`, (await openEditors()) === 1 && await page.locator(`#n-${b.id}`).isVisible(), `${await openEditors()} open`);

      // ---- Collections and Name save on blur
      const cols = page.locator(`#c-${b.id}`);
      await cols.fill([...b.collections, "E2E COLLECTION"].join("\n"));
      await page.locator(`#n-${b.id}`).fill(NEW_NAME);
      await page.locator(`#n-${b.id}`).press("Tab"); // blur
      await page.waitForTimeout(900);
      let st = await storedState(page, app);
      t.ok(`${tag}: Name and Collections autosave`, brandOf(st, b.id)?.name === NEW_NAME && brandOf(st, b.id)?.collections.includes("E2E COLLECTION"),
        `stored “${brandOf(st, b.id)?.name}”, ${brandOf(st, b.id)?.collections.length} collections`);
      t.ok(`${tag}: “Saved” note shows`, await row(b.id).getByText("Saved").first().isVisible().catch(() => false));

      // ---- refused: another brand's name in other case and spacing
      const dup = `  ${a.name.toUpperCase()} `;
      await page.locator(`#n-${b.id}`).fill(dup);
      await page.locator(`#n-${b.id}`).press("Tab");
      await page.waitForTimeout(900);
      st = await storedState(page, app);
      const err = await page.locator(`#n-${b.id}-error`).innerText().catch(() => "");
      t.ok(`${tag}: rename to a taken name is refused`, brandOf(st, b.id)?.name === NEW_NAME && /already called/.test(err), err);

      // ---- a refused name keeps the editor open when another row is tapped
      await trigger(a.id).click();
      await page.waitForTimeout(600);
      t.ok(`${tag}: refused name keeps its editor open`, await page.locator(`#n-${b.id}`).isVisible() && (await openEditors()) === 1);

      // ---- refused: empty name (puts the stored name back)
      await page.locator(`#n-${b.id}`).fill("");
      await page.locator(`#n-${b.id}`).press("Tab");
      await page.waitForTimeout(900);
      st = await storedState(page, app);
      const toast = (await page.locator("[data-sonner-toast]").allInnerTexts()).join(" | ");
      t.ok(`${tag}: empty name is refused`, brandOf(st, b.id)?.name === NEW_NAME && await page.locator(`#n-${b.id}`).inputValue() === NEW_NAME && /needs a name/.test(toast), toast.slice(0, 120));

      // ---- once the refusal has been on screen a moment (REFUSAL_WINDOW_MS, 1 s), another row opens normally
      await page.waitForTimeout(1200);
      await trigger(a.id).click();
      await page.locator(`#n-${a.id}`).waitFor();
      t.ok(`${tag}: switching rows works again`, (await openEditors()) === 1 && await page.locator(`#n-${a.id}`).isVisible());

      // ---- add: a new brand, then the same name again (any case) adds nothing
      const add = page.getByRole("textbox", { name: "Brand name" });
      await add.fill("Quillon Marine"); // made up
      await add.press("Enter");
      await page.waitForTimeout(800);
      st = await storedState(page, app);
      const n1 = st.brands.length;
      await add.fill("  quillon MARINE ");
      await add.press("Enter");
      await page.waitForTimeout(800);
      st = await storedState(page, app);
      const toasts = (await page.locator("[data-sonner-toast]").allInnerTexts()).join(" | ");
      t.ok(`${tag}: add, then the same name again adds nothing`, n1 === st0.brands.length + 1 && st.brands.length === n1 && /already a brand/.test(toasts), `${st0.brands.length} -> ${n1} -> ${st.brands.length}`);
      // ---- Text rules save by themselves: the minimum after the 400 ms pause, an edit made just before leaving the tab at once
      await openTab(page, "Text rules");
      await page.locator("#rules-min").fill("12");
      await page.locator("#rules-min").press("Tab");
      st = await (async () => { let s; for (let i = 0; i < 20; i++) { s = await storedState(page, app); if (s.rules?.readableMin === 12) break; await page.waitForTimeout(250); } return s; })();
      t.ok(`${tag}: Text rules: the minimum autosaves`, st.rules?.readableMin === 12, `stored ${st.rules?.readableMin}`);
      await page.locator("#abbr-from").fill("Moonphase");
      await page.locator("#abbr-to").fill("Moon");
      await page.locator("#abbr-from").press("Enter");
      const word = page.getByRole("textbox", { name: "Short form of Moonphase" });
      await word.fill("Mn");
      await openTab(page, "Make signs"); // straight away: well inside the 400 ms pause
      await page.waitForTimeout(800);
      st = await storedState(page, app);
      const abbr = st.rules?.abbreviations.find((x) => x.from === "Moonphase");
      t.ok(`${tag}: Text rules: an edit is saved when the tab is left`, abbr?.to === "Mn", JSON.stringify(abbr));
      await openTab(page, "Brands");

      // the local server answers a refused save with 400 (its message is the error shown), which Chromium logs
      const errors = page.errors.filter((e) => !(kind === "local" && /status of 400/.test(e)));
      t.ok(`${tag}: no console errors (besides the refusals' 400s)`, errors.length === 0, errors.slice(0, 3).join(" | "));
    } finally { await page.context().close(); }
  }
});
