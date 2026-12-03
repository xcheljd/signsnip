/** What the key handler needs to know about where the key was pressed (kept DOM-free so it can be tested). */
export interface KeyTarget {
  tag: string;                 // upper-case tag name
  role: string | null;
  editable: boolean;           // isContentEditable
  inOverlay: boolean;          // inside #overlays, or inside any [role=dialog|alertdialog|menu|listbox]
  overlayOpen: boolean;        // any dialog/menu/listbox is currently open on the page
  inGroup?: boolean;           // inside a toolbar or list whose arrow keys move focus (roving focus)
}

/** an arrow key moves focus inside a toolbar or list: it must not also nudge the selected object */
export function arrowsMoveFocus(t: KeyTarget): boolean {
  return controlHasKey(t) || !!t.inGroup;
}

const FIELD_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);
// New Base UI widget kinds used in the inspector need their role added here.
const WIDGET_ROLES = new Set(["slider", "spinbutton", "combobox", "listbox", "option", "menu", "menuitem", "menuitemradio", "menuitemcheckbox", "tab", "switch", "radio", "checkbox", "textbox"]);

/** typing or operating a control: the designer must not treat the key as a canvas shortcut */
export function controlHasKey(t: KeyTarget): boolean {
  return t.editable || FIELD_TAGS.has(t.tag) || (t.role !== null && WIDGET_ROLES.has(t.role)) || t.inOverlay || t.overlayOpen;
}

/** Delete/Backspace on a focused button or link would be a surprise deletion */
export function destructiveAllowed(t: KeyTarget): boolean {
  return !controlHasKey(t) && t.tag !== "BUTTON" && t.tag !== "A";
}

// Base UI removes most closed popups from the DOM, but a Select keeps its closed list mounted inside a
// [data-closed] element (Base UI 1.9, checked in a browser): only popups outside one count as open.
const POPUPS = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';
// open popups: dialogs anywhere; menus and lists only as popups (they portal into #overlays). The designer's
// template list is a listbox in the page, always there: it must not count as an open popup.
const OPEN_POPUPS = '[role="dialog"], [role="alertdialog"], #overlays [role="menu"], #overlays [role="listbox"]';

export function describeTarget(el: HTMLElement): KeyTarget {
  return {
    tag: el.tagName.toUpperCase(), role: el.getAttribute("role"), editable: el.isContentEditable,
    inOverlay: !!el.closest(`#overlays, ${POPUPS}`),
    overlayOpen: [...document.querySelectorAll(OPEN_POPUPS)].some((p) => !p.closest("[data-closed]")),
    inGroup: !!el.closest('[role="toolbar"], [role="listbox"], [role="tablist"], [role="radiogroup"], [role="group"][data-slot="toggle-group"]'),
  };
}
