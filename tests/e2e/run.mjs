// pnpm e2e [script ...]: build once, run the browser scripts one after another, exit 1 if any failed.
// Not part of `pnpm test`; the deploy workflow runs it before every deploy. See README.md.
// SIGNSNIP_E2E_RETRY=1: a script that fails runs once more, and the summary says so (a busy CI machine can miss a wait).
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensureBuilt } from "./lib.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ALL = ["smoke", "batch", "designer", "brands", "workspace", "restore", "safety", "print", "contrast-sweep"];
const pick = process.argv.slice(2).filter((a) => !a.startsWith("-"));
const unknown = pick.filter((p) => !ALL.includes(p));
if (unknown.length) { console.error(`unknown script(s): ${unknown.join(", ")}. Choose from: ${ALL.join(", ")}`); process.exit(2); }
const scripts = pick.length ? pick : ALL;

const t0 = Date.now();
ensureBuilt(); // pnpm build + pnpm build:static, once for every script
const results = [];
for (const name of scripts) {
  const s0 = Date.now();
  console.log(`\n=== ${name}`);
  const once = () => spawnSync(process.execPath, [path.join(HERE, `${name}.mjs`)], { stdio: "inherit", env: { ...process.env, SIGNSNIP_E2E_BUILT: "1" } }).status === 0;
  let ok = once(), retried = false;
  if (!ok && process.env.SIGNSNIP_E2E_RETRY === "1") { console.log(`\n=== ${name} failed, running it once more`); retried = true; ok = once(); }
  results.push({ name, ok, retried, s: (Date.now() - s0) / 1000 });
}
console.log("\n=== e2e summary");
for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.name.padEnd(15)} ${r.s.toFixed(1)} s${r.retried ? (r.ok ? "  (passed on the second try)" : "  (failed twice)") : ""}`);
console.log(`total ${((Date.now() - t0) / 1000).toFixed(1)} s`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
