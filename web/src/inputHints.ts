/**
 * What a phone or iPad keyboard should do in each kind of text field (numbers: NumField sets its own
 * inputmode and Return key). Spread on an <input>; attributes after the spread win.
 */

/**
 * The sign's words (collection, lead word, "OFF*", footer, fixed text; printed in capitals): capitals on,
 * so what is typed looks like the sign; no autocorrect or spelling marks, because collection and brand
 * words aren't dictionary words. Enter adds (or updates) the sign: the Return key reads "done".
 */
export const SIGN_TEXT = { autoCapitalize: "characters", autoCorrect: "off", spellCheck: false, enterKeyHint: "done" } as const;

/** Brand names and the words they're made of (brand, collections, abbreviations): as typed, never "corrected". */
export const NAME_TEXT = { autoCapitalize: "words", autoCorrect: "off", spellCheck: false, enterKeyHint: "done" } as const;

/**
 * Labels people give their own things (saved batch, preset, template, template set, shared file): a sentence,
 * but no autocorrect, since they're often made of brand and collection names.
 */
export const LABEL_TEXT = { autoCapitalize: "sentences", autoCorrect: "off", spellCheck: false, enterKeyHint: "done" } as const;

/** Words matched against names (abbreviations): case doesn't matter, so no capitals forced and nothing corrected. */
export const MATCH_TEXT = { autoCapitalize: "none", autoCorrect: "off", spellCheck: false, enterKeyHint: "done" } as const;
