import { BatchSchema, type Batch } from "../../src/core/types";

/**
 * Do two batches say the same thing? Stored copies come back with their keys in the schema's order and its
 * defaults filled in, so both are read through the schema first: a tab's own save is never taken for a change.
 */
export function sameBatch(a: Batch, b: Batch): boolean {
  const x = BatchSchema.safeParse(a), y = BatchSchema.safeParse(b);
  return x.success && y.success && JSON.stringify(x.data) === JSON.stringify(y.data);
}
