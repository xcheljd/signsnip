// pnpm e2e [script ...]: build once, run the browser scripts one after another, exit 1 if any failed.
// Not part of `pnpm test` or CI (they have no browser). See README.md.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensureBuilt } from "./lib.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ALL = ["smoke", "batch", "designer", "brands", "workspace", "safety", "print", "contrast-sweep"];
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
  const r = spawnSync(process.execPath, [path.join(HERE, `${name}.mjs`)], { stdio: "inherit", env: { ...process.env, SIGNSNIP_E2E_BUILT: "1" } });
  results.push({ name, ok: r.status === 0, s: (Date.now() - s0) / 1000 });
}
console.log("\n=== e2e summary");
for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.name.padEnd(15)} ${r.s.toFixed(1)} s`);
console.log(`total ${((Date.now() - t0) / 1000).toFixed(1)} s`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
