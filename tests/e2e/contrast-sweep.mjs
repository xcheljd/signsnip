// axe sweep for SignSnip: the main views, popovers, dialogs, a toast, the bulk bar, the warnings, the designer
// and the brand editor, in light and dark, on the local app and the hosted build.
// Usage: node tests/e2e/contrast-sweep.mjs [all] [--out <file.json>]
//   default: axe's color-contrast rule only (any violation fails the run)
//   all:     every axe rule; violations are listed and saved, and only color-contrast fails the run
// Needs axe-core's axe.min.js (SIGNSNIP_AXE, default next to Playwright; see README.md).
// (Grew out of the signsnip skill's contrast-sweep.mjs, which held only its usage notes.)
import fs from "node:fs";
import { AXE_PATH, newPage, openApp, openTab, playwright, run, serveStatic, size, startLocal, targets } from "./lib.mjs";

const ALL = process.argv.includes("all");
const outAt = process.argv.indexOf("--out");
const OUT = outAt > 0 ? process.argv[outAt + 1] : "";
const LONG = "W".repeat(60); // too long to print: the warnings panel and the row's warning button show

async function quiet(page) {
  // a toast fading out reads as low contrast: wait until none is left (sonner keeps one ~4 s)
  for (let i = 0; i < 40 && (await page.locator("[data-sonner-toast]").count()); i++) await page.waitForTimeout(250);
}
const esc = async (page) => { await page.keyboard.press("Escape"); await page.waitForTimeout(250); };

/** name -> set the view up (from the Make signs tab, nothing open); `toast` views keep their toast. */
const VIEWS = [
  ["make", async () => {}],
  ["make: bulk bar", async (p) => { await p.getByLabel("Select row 1", { exact: true }).check(); }],
  ["make: row warning popover", async (p) => { await p.getByRole("button", { name: /^Warning for row/ }).first().click(); }],
  ["make: saved batches", async (p) => { await p.getByRole("button", { name: "Saved batches" }).click(); }],
  ["make: save as preset", async (p) => { await p.getByRole("button", { name: "Save as preset" }).click(); }],
  ["make: print settings open", async (p) => { await p.getByRole("button", { name: "Print settings" }).click(); }],
  ["make: toast", async (p) => { await p.locator("tbody tr").first().getByRole("button", { name: "Duplicate" }).click(); await p.locator("tbody tr").nth(1).getByRole("button", { name: "Remove" }).click(); await p.waitForTimeout(900); }, { toast: true }],
  ["restore backup dialog", async (p) => { await p.getByRole("group", { name: "Your work" }).getByRole("button", { name: /^Restore/ }).click(); }],
  ["start over dialog", async (p) => { await p.getByRole("group", { name: "Your work" }).getByRole("button", { name: "Start over" }).click(); }],
  ["templates: object selected", async (p) => { await openTab(p, "Templates"); await p.locator("svg[role=application] rect[data-object=offer]").click(); }],
  ["templates: new menu", async (p) => { await openTab(p, "Templates"); await p.getByRole("button", { name: "New" }).first().click(); }],
  ["text rules", async (p) => { await openTab(p, "Text rules"); }],
  ["brands: editor open", async (p) => { await openTab(p, "Brands"); await p.locator("[data-brand-row] [data-slot=accordion-trigger]").first().click(); }],
  ["hosted: how saving works", async (p) => { await p.getByRole("button", { name: "How saving works" }).click(); }, { hosted: true }],
];

await run("contrast", async (t, cleanup) => {
  if (!fs.existsSync(AXE_PATH)) throw new Error(`axe-core not found at ${AXE_PATH}: set SIGNSNIP_AXE (README.md)`);
  const axe = fs.readFileSync(AXE_PATH, "utf8");
  const { chromium } = await playwright();
  const browser = await chromium.launch();
  cleanup(() => browser.close());
  const report = [];
  for (const kind of targets()) {
    const app = kind === "local" ? await startLocal() : await serveStatic();
    cleanup(() => app.stop());
    for (const scheme of ["light", "dark"]) {
      const page = await newPage(browser, size("1280"), { colorScheme: scheme });
      try {
        await openApp(page, app);
        await page.fill("#collection", LONG);
        await page.press("#collection", "Enter");
        await page.locator("[data-slot=batch-warnings]").waitFor();
        await quiet(page);
        for (const [name, setup, opts = {}] of VIEWS) {
          if (opts.hosted && kind !== "hosted") continue;
          const tag = `${kind} ${scheme} ${name}`;
          try {
            await openTab(page, "Make signs");
            await setup(page);
            await page.waitForTimeout(500);
            if (!opts.toast) await quiet(page);
            await page.evaluate(axe);
            const res = await page.evaluate(async (all) => {
              const r = await window.axe.run(document, all ? {} : { runOnly: { type: "rule", values: ["color-contrast"] } });
              return r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => ({ target: n.target.join(" "), summary: (n.failureSummary ?? "").split("\n").slice(1, 2).join("").trim() })) }));
            }, ALL);
            report.push({ target: kind, scheme, view: name, violations: res });
            const contrast = res.filter((v) => v.id === "color-contrast").flatMap((v) => v.nodes);
            const other = res.filter((v) => v.id !== "color-contrast");
            t.ok(`${tag}: text contrast`, contrast.length === 0, contrast.slice(0, 2).map((n) => `${n.target}: ${n.summary}`).join(" | "));
            if (ALL && other.length) console.log(`NOTE ${tag}: ${other.map((v) => `${v.id} (${v.nodes.length})`).join(", ")}`);
          } catch (e) {
            t.fail(`${tag}: view could not be set up`, e.message.split("\n")[0]);
          } finally {
            await esc(page); await esc(page);
            if (await page.getByLabel("Select row 1", { exact: true }).isChecked().catch(() => false)) await page.getByLabel("Select row 1", { exact: true }).uncheck();
          }
        }
        t.ok(`${kind} ${scheme}: no console errors`, page.errors.length === 0, page.errors.slice(0, 3).join(" | "));
      } finally { await page.context().close(); }
    }
  }
  if (OUT) fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
});
