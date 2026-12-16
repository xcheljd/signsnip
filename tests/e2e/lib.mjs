// Shared plumbing for the browser e2e scripts (see README.md). Plain Node, no dependencies in the repo:
// Playwright is loaded from outside it (SIGNSNIP_PW). Never touches the repo's data/ folder.
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
/** Playwright's index.mjs. Default: the copy installed outside the repo, under the home directory. */
export const PW_PATH = process.env.SIGNSNIP_PW
  ?? path.join(os.homedir(), ".local/share/signsnip-pw/node_modules/playwright/index.mjs");
/** axe-core's axe.min.js (contrast sweep only). Default: next to Playwright. */
export const AXE_PATH = process.env.SIGNSNIP_AXE
  ?? path.join(path.dirname(path.dirname(path.dirname(PW_PATH))), "node_modules/axe-core/axe.min.js");
/** A remote hosted copy to test instead of the local static build (e.g. the live site). Hosted-mode checks only. */
export const REMOTE_URL = process.env.SIGNSNIP_E2E_URL ?? "";
/** Where screenshots go when SIGNSNIP_E2E_SHOTS is set (a directory); nothing is written otherwise. */
export const SHOTS = process.env.SIGNSNIP_E2E_SHOTS ?? "";

export async function playwright() {
  if (!fs.existsSync(PW_PATH)) {
    throw new Error(`Playwright not found at ${PW_PATH}. Install it outside the repo (tests/e2e/README.md) or set SIGNSNIP_PW.`);
  }
  return import(pathToFileURL(PW_PATH).href);
}

/** The sizes the app is checked at. `touch`: iPad/phone (isMobile + hasTouch, coarse pointer). */
export const SIZES = [
  { name: "1440", width: 1440, height: 900, touch: false },
  { name: "1280", width: 1280, height: 800, touch: false },
  { name: "1024t", width: 1024, height: 768, touch: true },
  { name: "820t", width: 820, height: 1180, touch: true },
  { name: "390t", width: 390, height: 844, touch: true },
];
export const size = (name) => SIZES.find((s) => s.name === name);
export const contextOptions = (s, extra = {}) => ({
  viewport: { width: s.width, height: s.height }, isMobile: s.touch, hasTouch: s.touch,
  deviceScaleFactor: 1, acceptDownloads: true, reducedMotion: "reduce", ...extra,
});

// ---------------------------------------------------------------- results

/**
 * One script's checks. `ok(name, cond, detail)` records PASS/FAIL; `done()` prints them and sets the exit
 * code (1 when anything failed). `run(fn)` wraps a script body: a thrown error counts as a failure.
 */
export function suite(title) {
  const lines = [];
  let failed = 0;
  const t0 = Date.now();
  const ok = (name, cond, detail = "") => {
    if (!cond) failed++;
    const line = `${cond ? "PASS" : "FAIL"} ${name}${detail !== "" ? ` :: ${detail}` : ""}`;
    lines.push(line);
    console.log(line);
    return !!cond;
  };
  const fail = (name, detail) => ok(name, false, detail);
  const done = () => {
    console.log(`${title}: ${lines.length - failed}/${lines.length} passed in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    process.exitCode = failed ? 1 : 0;
  };
  return { ok, fail, done, get failed() { return failed; } };
}

/** Run `body(t)`, always clean up, report. Use as: await run("batch", async (t, cleanup) => { ... }). */
export async function run(title, body) {
  const t = suite(title);
  const cleanups = [];
  const cleanup = (fn) => cleanups.push(fn);
  try {
    await body(t, cleanup);
  } catch (e) {
    t.fail("script error", String(e?.stack ?? e).split("\n").slice(0, 4).join(" | "));
  } finally {
    for (const fn of cleanups.reverse()) { try { await fn(); } catch (e) { console.error("cleanup:", e.message); } }
    t.done();
  }
}

// ---------------------------------------------------------------- build + servers

/** Build the local UI (web/dist) and the hosted build (web/dist-static), unless the runner already did. */
export function ensureBuilt() {
  if (process.env.SIGNSNIP_E2E_BUILT === "1") return;
  for (const script of ["build", "build:static"]) {
    const r = spawnSync("pnpm", [script], { cwd: ROOT, stdio: ["ignore", "ignore", "inherit"] });
    if (r.status !== 0) throw new Error(`pnpm ${script} failed (exit ${r.status})`);
  }
  process.env.SIGNSNIP_E2E_BUILT = "1";
}

export function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
}

/** A fresh temp data dir (never the repo's data/). */
export function tempData() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "signsnip-e2e-"));
  if (path.resolve(dir).startsWith(path.join(ROOT, "data"))) throw new Error("refusing to use the repo's data/");
  return dir;
}

async function waitFor(fn, ms, what) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn().catch(() => false)) return; await new Promise((r) => setTimeout(r, 150)); }
  throw new Error(`timed out waiting for ${what}`);
}

/** Stop a child and wait until it is gone (SIGKILL after 5 s). */
function stopChild(child) {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve();
    child.once("exit", () => resolve());
    child.kill();
    setTimeout(() => { if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL"); }, 5000).unref();
  });
}

/**
 * The local app (Hono server + built UI) on a free port with a temp SIGNSNIP_DATA, seeded with the fake
 * samples ("Load samples") unless `samples: false`. Returns { url, dir, api, state, stop }.
 */
export async function startLocal({ samples = true } = {}) {
  ensureBuilt();
  const dir = tempData();
  const port = await freePort();
  const tsx = pathToFileURL(createRequire(path.join(ROOT, "package.json")).resolve("tsx/esm")).href;
  const child = spawn(process.execPath, ["--import", tsx, path.join(ROOT, "src/server/index.ts")], {
    cwd: ROOT, env: { ...process.env, SIGNSNIP_DATA: dir, SIGNSNIP_PORT: String(port) }, stdio: ["ignore", "pipe", "pipe"],
  });
  let out = "";
  child.stdout.on("data", (d) => { if (out.length < 8192) out += d; });
  child.stderr.on("data", (d) => { if (out.length < 8192) out += d; });
  const url = `http://127.0.0.1:${port}`;
  const api = async (method, p, body) => {
    const r = await fetch(url + p, { method, headers: body === undefined ? {} : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    if (!r.ok) throw new Error(`${method} ${p}: ${r.status} ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : null;
  };
  const stop = async () => { await stopChild(child); fs.rmSync(dir, { recursive: true, force: true }); };
  try {
    await waitFor(async () => out.includes(`on http://127.0.0.1:${port}`) && (await fetch(`${url}/api/state`)).ok, 30_000, "the local server");
    if (samples) await api("POST", "/api/workspace/start", { from: "samples" });
  } catch (e) { await stop(); throw new Error(`${e.message}\n${out}`); }
  return { kind: "local", url: url + "/", dir, port, pid: child.pid, api, state: () => api("GET", "/api/state"), stop };
}

/**
 * The hosted build: web/dist-static served by `python3 -m http.server` on a free port, or the remote copy
 * in SIGNSNIP_E2E_URL. Every browser context starts on the start page (empty IndexedDB); `startHosted`
 * in a page picks samples / scratch. Returns { url, stop }.
 */
export async function serveStatic() {
  if (REMOTE_URL) return { kind: "hosted", remote: true, url: REMOTE_URL.endsWith("/") ? REMOTE_URL : REMOTE_URL + "/", stop: async () => {} };
  ensureBuilt();
  const port = await freePort();
  const child = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "--directory", path.join(ROOT, "web/dist-static")], { stdio: "ignore" });
  const url = `http://127.0.0.1:${port}/`;
  try { await waitFor(async () => (await fetch(url)).ok, 15_000, "the static server"); } catch (e) { await stopChild(child); throw e; }
  return { kind: "hosted", remote: false, url, pid: child.pid, stop: () => stopChild(child) };
}

/** Which targets a script runs on: SIGNSNIP_E2E_TARGETS=local,hosted (default both; only hosted with a remote URL). */
export function targets(supported = ["local", "hosted"]) {
  const want = (process.env.SIGNSNIP_E2E_TARGETS ?? (REMOTE_URL ? "hosted" : "local,hosted")).split(",").map((s) => s.trim());
  return supported.filter((k) => want.includes(k));
}

// ---------------------------------------------------------------- pages

/** A page that records console errors and page errors into `page.errors`. */
export async function newPage(browser, s, extra = {}) {
  const ctx = await browser.newContext(contextOptions(s, extra));
  const page = await ctx.newPage();
  page.setDefaultTimeout(10_000);
  page.errors = [];
  page.on("console", (m) => { if (m.type() === "error") page.errors.push(m.text().slice(0, 300)); });
  page.on("pageerror", (e) => page.errors.push(String(e).slice(0, 300)));
  return page;
}

/** Open the app. Hosted: answer the start page (samples / scratch) when it shows. Waits until the tabs are there. */
export async function openApp(page, app, { start = "samples" } = {}) {
  await page.goto(app.url);
  if (app.kind === "hosted") {
    const startPage = page.getByRole("button", { name: start === "samples" ? "Load samples" : "Start from scratch" });
    const tabs = page.getByRole("tab", { name: "Make signs" });
    await startPage.or(tabs).first().waitFor();
    if (await startPage.isVisible()) await startPage.click();
  }
  await page.getByRole("tab", { name: "Make signs" }).waitFor();
  await page.waitForTimeout(600);
}

export const tab = (page, name) => page.getByRole("tab", { name: new RegExp(`^${name}`) });
export async function openTab(page, name) { await tab(page, name).click(); await page.waitForTimeout(400); }

/** What the app stored. Local: GET /api/state. Hosted: the IndexedDB "json" store, shaped like /api/state. */
export async function storedState(page, app) {
  if (app.kind === "local") return app.state();
  await page.waitForTimeout(500); // writes are queued in the background
  const json = await page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open("signsnip");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result, out = {};
      const tx = db.transaction("json", "readonly");
      const cur = tx.objectStore("json").openCursor();
      cur.onsuccess = () => { const c = cur.result; if (c) { out[String(c.key)] = c.value; c.continue(); } else { db.close(); resolve(out); } };
      cur.onerror = () => reject(cur.error);
    };
  }));
  return {
    batch: json.batch ?? { items: [] }, brands: json.brands ?? [], presets: json.presets ?? [], rules: json.rules,
    templates: json.templates, saved: Object.keys(json).filter((k) => k.startsWith("batches/")), raw: json,
  };
}

/** Wider than the window? (the page scrolls sideways) */
export const sidewaysScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

export async function shot(page, name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: false });
}

/** Text of the newest toast (sonner). */
export const toastTexts = (page) => page.locator("[data-sonner-toast]").allInnerTexts();
export async function clickToastUndo(page, text) {
  const toast = page.locator("[data-sonner-toast]", { hasText: text }).last();
  await toast.getByRole("button", { name: "Undo" }).click();
}

/** Render page `n` of a PDF to a greyscale PGM with pdftoppm; returns { width, height, pixels }. */
export function renderPdfPage(pdfPath, { page = 1, dpi = 50 } = {}) {
  const base = path.join(path.dirname(pdfPath), `render-${process.pid}-${page}`);
  execFileSync("pdftoppm", ["-f", String(page), "-l", String(page), "-r", String(dpi), "-gray", "-singlefile", pdfPath, base]);
  const buf = fs.readFileSync(`${base}.pgm`);
  fs.rmSync(`${base}.pgm`);
  // P5 header: "P5\n<w> <h>\n<max>\n" then w*h bytes
  const head = buf.subarray(0, 40).toString("latin1").split(/\s+/);
  const [w, h, max] = [Number(head[1]), Number(head[2]), Number(head[3])];
  const start = buf.length - w * h;
  if (head[0] !== "P5" || max !== 255 || start < 0) throw new Error("unexpected pdftoppm output");
  return { width: w, height: h, pixels: buf.subarray(start) };
}

/** Average grey per cell of a `cols` x `rows` grid: a small, tolerant fingerprint of a rendered page. */
export function fingerprint({ width, height, pixels }, cols = 44, rows = 34) {
  const out = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x0 = Math.floor((c * width) / cols), x1 = Math.floor(((c + 1) * width) / cols);
    const y0 = Math.floor((r * height) / rows), y1 = Math.floor(((r + 1) * height) / rows);
    let sum = 0, n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { sum += pixels[y * width + x]; n++; }
    out.push(Math.round(sum / n));
  }
  return out;
}
