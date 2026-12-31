/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/** A field of the page with what is in it. */
export interface FieldFacts {
  label: string;
  value: string;
  kind: string;
}

export interface FormFacts {
  method: string;
  action: string;
  search: boolean;
  fields: readonly FieldFacts[];
}

/** What the real element on the page is, read in the page right before the AI acts on it. */
export interface ElementFacts {
  tag: string;
  role: string;
  name: string;
  text: string;
  ariaLabel: string;
  title: string;
  value: string;
  editable: boolean;
  secret: boolean;
  file: boolean;
  /** A list, a date, a slider and the like: a page often saves the new value at once. */
  picks: boolean;
  searchBox: boolean;
  link: boolean;
  href: string;
  sameOrigin: boolean;
  /** A link with a click handler of its own: its address does not say what it does. */
  onclick: boolean;
  submit: boolean;
  form: FormFacts | null;
  inDialog: boolean;
  dialogText: string;
  /** The filled fields around the element, for the confirm card. */
  context: readonly FieldFacts[];
  url: string;
  /** The separate pieces of text inside the element. */
  parts: readonly string[];
  /** Holds two pieces of text or more, like a card. */
  rich: boolean;
  /** The element fills an item that repeats next to others. */
  isItem: boolean;
  /** A small button inside such an item. */
  btnInItem: boolean;
  inNav: boolean;
  inTabs: boolean;
  inMenu: boolean;
  inList: boolean;
  hasState: boolean;
  expander: boolean;
  pressed: boolean;
  /** Text was typed in the form, dialog or card the element belongs to. */
  filledNear: boolean;
  inForm: boolean;
  /** An editor that holds a document: large, with some lines in it, and nothing next to it that sends. */
  isDocument: boolean;
}

/** What is around an element, for the user to tell which one of many it is. */
export interface Surroundings {
  text: string;
  /** The text is that of one item among others, like a row of a table. */
  isItem: boolean;
  /** The file name of the picture on a button that has no name. */
  file: string;
}

/** For an action that is about no element, e.g. a mouse move. */
export const noElement: ElementFacts = {
  tag: '', role: '', name: '', text: '', ariaLabel: '', title: '', value: '', editable: false, secret: false, file: false, picks: false, searchBox: false, link: false,
  href: '', sameOrigin: false, onclick: false, submit: false, form: null, inDialog: false, dialogText: '', context: [], url: '', parts: [], rich: false, isItem: false,
  btnInItem: false, inNav: false, inTabs: false, inMenu: false, inList: false, hasState: false, expander: false, pressed: false, filledNear: false,
  inForm: false, isDocument: false
};

export interface GateAction {
  kind: 'click' | 'press' | 'fill' | 'touch' | 'drop';
  /** With `press`: the key with its modifiers, e.g. `Control+Enter`. */
  key?: string;
}

/** How the screen changed after a click. */
export interface ScreenOutcome {
  moved: boolean;
  opened: boolean;
  popped: boolean;
  gone: boolean;
  cleared: boolean;
  echoed: boolean;
  said: boolean;
}
