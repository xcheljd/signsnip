import type { Batch } from "../../../src/core/types";

export type Update = (fn: (b: Batch) => Batch, opts?: { undo?: string; coalesce?: string; onUndo?: (focused: boolean) => void; animate?: "now" | "undo"; also?: () => void }) => boolean | void;
export const uid = () => crypto.randomUUID();
