/** A restore error as the dialog shows it: says "nothing was changed" once, and never when the restore stopped part-way. */
export function restoreError(message: string): string {
  const text = /[.!?]$/.test(message.trim()) ? message.trim() : `${message.trim()}.`;
  return /part-way|nothing was changed/i.test(text) ? text : `${text} Nothing here was changed.`;
}
