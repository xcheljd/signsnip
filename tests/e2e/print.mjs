// Print: Download PDF on the samples batch gives a PDF whose page 1, rendered with pdftoppm, matches the
// committed fingerprint (reference/print-samples-p1.json: average grey of a 44 x 34 grid at 50 dpi) within a
// tolerance. Local app and hosted build; each run also prints the exact render's sha256, so two targets
// (e.g. the live site and a local build) can be compared byte for byte.
// SIGNSNIP_E2E_UPDATE=1 rewrites the reference from the local app (only after a deliberate print change).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fingerprint, newPage, openApp, playwright, renderPdfPage, run, serveStatic, size, startLocal, targets, tempData } from "./lib.mjs";

const REF = path.join(path.dirname(new URL(import.meta.url).pathname), "reference/print-samples-p1.json");
/** per grid cell (0-255 grey): the largest difference allowed, and the average over all cells */
const MAX_CELL = 12, MAX_MEAN = 1.0;

await run("print", async (t, cleanup) => {
  const { chromium } = await playwright();
  const browser = await chromium.launch();
  cleanup(() => browser.close());
  const dir = tempData();
  cleanup(() => fs.rmSync(dir, { recursive: true, force: true }));
  let ref = fs.existsSync(REF) ? JSON.parse(fs.readFileSync(REF, "utf8")) : null;

  for (const kind of targets()) {
    const app = kind === "local" ? await startLocal() : await serveStatic();
    cleanup(() => app.stop());
    const page = await newPage(browser, size("1280"));
    const tag = `${kind} 1280`;
    try {
      await openApp(page, app);
      await page.waitForTimeout(1500); // the checks run 400 ms after a change
      const button = page.locator("[data-slot=print-bar]").getByRole("button", { name: "Download PDF" });
      const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 15_000 }), (async () => {
        await button.click();
        // the soft gate (a sign below the readable minimum) asks first: the samples shouldn't, but don't hang on it
        const anyway = page.getByRole("button", { name: "Download anyway" });
        if (await anyway.isVisible({ timeout: 1500 }).catch(() => false)) { t.fail(`${tag}: samples pass the readable-minimum gate`, "gate dialog shown"); await anyway.click(); }
      })()]);
      const file = path.join(dir, `${kind}.pdf`);
      await dl.saveAs(file);
      const bytes = fs.readFileSync(file);
      const pages = Number(/Pages:\s+(\d+)/.exec(execFileSync("pdfinfo", [file], { encoding: "utf8" }))?.[1]);
      t.ok(`${tag}: Download PDF gives a PDF`, bytes.subarray(0, 5).toString() === "%PDF-" && pages >= 1, `${dl.suggestedFilename()}, ${bytes.length} bytes, ${pages} page(s)`);

      const img = renderPdfPage(file, { page: 1, dpi: 50 });
      const sha = crypto.createHash("sha256").update(img.pixels).digest("hex");
      const fp = fingerprint(img);
      const ink = fp.filter((v) => v < 250).length;
      t.ok(`${tag}: page 1 renders with signs on it`, ink > 100, `${img.width} x ${img.height} px, ${ink}/${fp.length} cells with ink, render sha256 ${sha.slice(0, 16)}`);

      if (process.env.SIGNSNIP_E2E_UPDATE === "1" && kind === "local") {
        fs.mkdirSync(path.dirname(REF), { recursive: true });
        fs.writeFileSync(REF, JSON.stringify({ about: "page 1 of the samples batch, 50 dpi grey, 44 x 34 cell averages (tests/e2e/print.mjs)", width: img.width, height: img.height, cells: fp }) + "\n");
        ref = JSON.parse(fs.readFileSync(REF, "utf8"));
        t.ok(`${tag}: reference written`, true, path.relative(process.cwd(), REF));
      } else if (!ref) {
        t.fail(`${tag}: page 1 matches the reference`, `no reference at ${REF} (run with SIGNSNIP_E2E_UPDATE=1)`);
      } else {
        const diffs = fp.map((v, i) => Math.abs(v - ref.cells[i]));
        const max = Math.max(...diffs), mean = diffs.reduce((a, b) => a + b, 0) / diffs.length;
        t.ok(`${tag}: page 1 matches the reference`, img.width === ref.width && img.height === ref.height && max <= MAX_CELL && mean <= MAX_MEAN,
          `largest cell difference ${max} (max ${MAX_CELL}), mean ${mean.toFixed(3)} (max ${MAX_MEAN})`);
      }
      t.ok(`${tag}: no console errors`, page.errors.length === 0, page.errors.slice(0, 3).join(" | "));
    } finally { await page.context().close(); }
  }
});
