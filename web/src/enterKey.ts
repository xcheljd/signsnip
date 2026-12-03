/** The parts of a keydown (DOM or React) that say which key it was and whether an IME is composing. */
export interface KeyLike {
  key: string;
  keyCode?: number;
  isComposing?: boolean;
  nativeEvent?: { isComposing?: boolean };
}

/**
 * An input method (Japanese, Chinese, Korean...) is still composing: its Enter confirms the
 * characters and must not submit. Safari can report isComposing false on that Enter, but its
 * keyCode is then 229, so both are checked.
 */
export const isComposing = (e: KeyLike) => !!(e.isComposing || e.nativeEvent?.isComposing || e.keyCode === 229);

/** Enter pressed to act (save, add, apply), not to confirm an IME composition. */
export const enterToAct = (e: KeyLike) => e.key === "Enter" && !isComposing(e);
