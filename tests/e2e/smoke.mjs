// Smoke: every tab loads at five sizes (light; dark too at 1280 and 1024), no console errors, no sideways
// scroll, the header is one row on an iPad (820) and keeps its labels on a phone. Local app and hosted build.
import { SIZES, newPage, openApp, openTab, playwright, run, serveStatic, shot, sidewaysScroll, startLocal, targets } from "./lib.mjs";

const TABS = ["Make signs", "Templates", "Text rules", "Brands"];

await run("smoke", async (t, cleanup) => {
  const { chromium } = await playwright();
  const browser = await chromium.launch();
  cleanup(() => browser.close());
  for (const kind of targets()) {
    const app = kind === "local" ? await startLocal() : await serveStatic();
    cleanup(() => app.stop());
    const runs = SIZES.flatMap((s) => (["1280", "1024t"].includes(s.name) ? [[s, "light"], [s, "dark"]] : [[s, "light"]]));
    for (const [s, scheme] of runs) {
      const page = await newPage(browser, s, { colorScheme: scheme });
      const tag = `${kind} ${s.name} ${scheme}`;
      try {
        await openApp(page, app);
        t.ok(`${tag}: theme follows the system`, await page.evaluate(() => document.documentElement.classList.contains("dark")) === (scheme === "dark"));
        for (const name of TABS) {
          await openTab(page, name);
          const panel = page.locator("main [role=tabpanel]:not([hidden])");
          const visible = await panel.first().isVisible();
          const over = await sidewaysScroll(page);
          t.ok(`${tag} ${name}: shows, no sideways scroll`, visible && over <= 0, `scrollWidth - clientWidth = ${over}`);
          await shot(page, `${kind}-${s.name}-${scheme}-${name.split(" ")[0].toLowerCase()}`);
        }
        if (s.name === "820t") {
          // one header row: the title, the tabs and the workspace buttons share a line
          const [h1, tabs, btns] = await Promise.all([page.locator("header h1").boundingBox(), page.getByRole("tablist").boundingBox(), page.getByRole("group", { name: "Your work" }).boundingBox()]);
          const header = await page.locator("header").boundingBox();
          const oneRow = Math.abs((h1.y + h1.height / 2) - (tabs.y + tabs.height / 2)) < 4 && Math.abs((btns.y + btns.height / 2) - (h1.y + h1.height / 2)) < 4;
          t.ok(`${tag}: header is one row`, oneRow, `header ${header.height.toFixed(0)} px; title y ${h1.y.toFixed(0)}, tabs y ${tabs.y.toFixed(0)}, buttons y ${btns.y.toFixed(0)}`);
        }
        if (s.name === "390t") {
          // phone: the workspace buttons keep a visible label under their icon; the tabs get their own row
          const labels = await page.getByRole("group", { name: "Your work" }).locator("button").evaluateAll((bs) => bs.map((b) => {
            const span = b.querySelector("span"); const r = span?.getBoundingClientRect();
            return { text: span?.innerText.trim() ?? "", shown: !!r && r.width > 0 && r.height > 0 };
          }));
          t.ok(`${tag}: workspace buttons keep their labels`, labels.length >= 2 && labels.every((l) => l.text && l.shown), labels.map((l) => l.text.replace(/\s+/g, " ")).join(" / "));
          const [h1, tabs] = await Promise.all([page.locator("header h1").boundingBox(), page.getByRole("tablist").boundingBox()]);
          t.ok(`${tag}: tabs on their own row`, tabs.y >= h1.y + h1.height - 1, `title bottom ${(h1.y + h1.height).toFixed(0)}, tabs top ${tabs.y.toFixed(0)}`);
        }
        t.ok(`${tag}: no console errors`, page.errors.length === 0, page.errors.slice(0, 3).join(" | "));
      } finally { await page.context().close(); }
    }
  }
});
