import { count } from "../../src/core/words";
import type { Warning } from "../../src/core/types";

/** The checks worth a question before printing: text below the readable minimum, and letters that print as boxes. */
export const gateWarnings = (ws: Warning[]) => ws.filter((w) => w.code === "small-text" || w.code === "missing-letters");

export function gateTitle(ws: Warning[], minPt: number): string {
  const signs = (code: Warning["code"]) => new Set(ws.filter((w) => w.code === code).flatMap((w) => w.items)).size;
  const small = signs("small-text"), letters = signs("missing-letters");
  if (!letters) return `${count(small, "sign")} will print below ${minPt}pt`;
  if (!small) return `${count(letters, "sign")} will print with empty boxes for letters`;
  return `${count(new Set(ws.flatMap((w) => w.items)).size, "sign")} won't print right`;
}
