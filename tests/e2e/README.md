# Browser e2e

A small Playwright suite that drives the real app in headless Chromium: the local app (built UI + server on a
free port with a temporary `SIGNSNIP_DATA`) and the hosted build (`web/dist-static` served by
`python3 -m http.server`). It uses the fake sample brands only and never touches the repo's `data/` folder.

It is not part of `pnpm test`. The deploy workflow runs it on every push to `main` (job "browser tests", local and
hosted side by side) and deploys only when it passes. Run it by hand after UI work, before pushing.

## Setup (once, outside the repo)

Playwright is not a dependency of this repo. Install it in its own folder and fetch its headless Chromium:

```sh
mkdir -p ~/.local/share/signsnip-pw && cd ~/.local/share/signsnip-pw
npm init -y && npm install playwright@1.64.1 axe-core@4.11.4   # the versions the workflow uses
npx playwright install --only-shell chromium
```

You also need `pdftoppm`, `pdfinfo` and `pdftotext` (poppler-utils) and `python3` on the PATH.

| Variable | Default | What |
| --- | --- | --- |
| `SIGNSNIP_PW` | `~/.local/share/signsnip-pw/node_modules/playwright/index.mjs` | Playwright's `index.mjs` |
| `SIGNSNIP_AXE` | `axe-core/axe.min.js` in the same `node_modules` as Playwright | axe-core, for the contrast sweep |
| `SIGNSNIP_E2E_TARGETS` | `local,hosted` | run on the local app, the hosted build, or both |
| `SIGNSNIP_E2E_URL` | (none) | test a deployed hosted copy instead of the local build (hosted checks only), e.g. the live site |
| `SIGNSNIP_E2E_SHOTS` | (none) | a folder: the smoke script saves a screenshot of every tab and size there |
| `SIGNSNIP_E2E_RETRY` | (none) | `1` (the workflow): a script that fails runs once more; the summary marks it |
| `SIGNSNIP_E2E_UPDATE` | (none) | `1`: the print script rewrites its reference from the local app |

## Run

```sh
pnpm e2e                    # build once, run every script, exit 1 if anything failed
pnpm e2e batch designer     # only these scripts (still builds first)
node tests/e2e/batch.mjs    # one script on its own (it builds too)
SIGNSNIP_E2E_TARGETS=hosted node tests/e2e/workspace.mjs
SIGNSNIP_E2E_URL=https://<user>.github.io/signsnip/ node tests/e2e/smoke.mjs   # a deployed copy
```

Each script prints one `PASS`/`FAIL` line per check (with the measured numbers) and a summary line.

| Script | Checks |
| --- | --- |
| `smoke.mjs` | every tab at 1440, 1280, 1024 (touch), 820 (touch), 390 (touch); dark too at 1280 and 1024: no console errors, no sideways scroll; one header row at 820; labelled buttons and tabs on their own row on a phone |
| `batch.mjs` | add (Enter), edit + Update returns to the row, Remove + Undo, reorder by mouse, keyboard (+ Ctrl+Z) and touch (+ Undo), preset delete + Undo, the warnings panel for a too-long name, the sheet pager from 3 pages |
| `designer.mjs` | canvas beside the inspector at 1024, a free drag lands within 0.2 mm, arrow nudges, Ctrl+Z / Ctrl+D / Delete / Escape, the toolbar's one Tab stop with arrows, Save template stores the layout |
| `brands.mjs` | one editor open at a time, Name and Collections save on blur, a taken or empty name is refused, a refused name keeps its editor open, adding an existing name adds nothing; Text rules save by themselves (after the pause, and when the tab is left) |
| `workspace.mjs` | Back up downloads a backup, Restore backup (one dialog) brings it back in a fresh context, Start over, the damaged-data notice (and Close sticks); hosted: the start page, the "doesn't save your work" bar, restore from the start page, the stale-tab notice with two tabs |
| `restore.mjs` | hosted: a restore or Start over the browser refuses late (or a page that dies half-way) leaves the whole database as it was; the work goes on; a good restore brings back everything |
| `safety.mjs` | a letter the sign font lacks is warned about and asked about before printing, Š and Ł reach the PDF; closing the page with unsaved template edits asks first, and they are back on the next visit (never in a second open tab); hosted: edits made just before closing survive a browser that drops the database write; local: Undo never removes another window's change; hosted: PDFs work again after a font download failed once |
| `print.mjs` | Download PDF on the samples batch; page 1 rendered with `pdftoppm` (50 dpi, grey) matches `reference/print-samples-p1.json` (44 x 34 cell averages) within a tolerance |
| `contrast-sweep.mjs` | axe `color-contrast` over 13-14 views (tabs, popovers, dialogs, a toast, bulk bar, warnings, designer, brand editor) in light and dark; `node tests/e2e/contrast-sweep.mjs all --out <file>` runs every axe rule and saves the report |

Checks read what the app stored (local: `GET /api/state`; hosted: the IndexedDB `json` store), not only the page.

`lib.mjs` holds the shared parts: building, starting and stopping the servers, temp data dirs, opening the app
(the hosted start page is answered with "Load samples"), reading stored state, rendering a PDF page.
Every server and temp folder a script starts is removed when it ends, also after a failure.

## When the print reference changes

A deliberate change to how signs print (template, fonts, layout) moves the fingerprint. Look at the new PDF
first, then rewrite the reference from the local app and commit it with the change:

```sh
SIGNSNIP_E2E_UPDATE=1 node tests/e2e/print.mjs
```
