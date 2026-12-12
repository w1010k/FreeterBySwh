/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

export interface ActionPreset {
  name: string;
  js: string;
}

const scrollAll = (to: string) =>
  '(() => { const root = document.scrollingElement; ' +
  'const boxes = [...document.querySelectorAll(\'body *\')].filter(e => e.scrollHeight > e.clientHeight + 1 && ' +
  '/(auto|scroll)/.test(getComputedStyle(e).overflowY)); ' +
  `[root, ...boxes].forEach(e => { if (e) { e.scrollTo({ top: ${to}, behavior: 'smooth' }); } }); })()`;

export const actionPresets: readonly ActionPreset[] = [
  {
    name: 'Scroll to Top',
    js: scrollAll('0')
  },
  {
    name: 'Scroll to Bottom',
    js: scrollAll('e.scrollHeight')
  },
  {
    name: 'Toggle Dark Filter',
    js: '(() => { const k = \'__acedeckDarkFilter\'; const old = window[k]; ' +
      'if (old) { document.adoptedStyleSheets = document.adoptedStyleSheets.filter(s => s !== old); window[k] = null; return; } ' +
      'const f = \'filter: invert(1) hue-rotate(180deg) !important;\'; ' +
      'const bg = getComputedStyle(document.documentElement).backgroundColor === \'rgba(0, 0, 0, 0)\' ? \' background-color: #fff !important;\' : \'\'; ' +
      'const s = new CSSStyleSheet(); s.replaceSync(\'html { \' + f + bg + \' } img, video, canvas, iframe { \' + f + \' }\'); ' +
      'document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]; window[k] = s; })()'
  },
  {
    name: 'Hide Sticky Elements',
    js: '(() => { document.querySelectorAll(\'body *\').forEach(e => { const p = getComputedStyle(e).position; ' +
      'if (p === \'fixed\' || p === \'sticky\') { e.style.setProperty(\'display\', \'none\', \'important\'); } }); })()'
  },
  {
    name: 'Allow Text Selection',
    js: '(() => { document.querySelectorAll(\'*\').forEach(e => { e.style.setProperty(\'user-select\', \'text\', \'important\'); }); ' +
      '[\'selectstart\', \'copy\', \'cut\', \'contextmenu\'].forEach(t => window.addEventListener(t, ev => ev.stopImmediatePropagation(), true)); })()'
  },
  {
    name: 'Video Speed 1x/2x',
    js: '(() => { const vs = [...document.querySelectorAll(\'video\')]; const fast = vs.some(v => v.playbackRate < 2); ' +
      'vs.forEach(v => { v.playbackRate = fast ? 2 : 1; }); })()'
  },
  {
    name: 'Expand All Sections',
    js: 'document.querySelectorAll(\'details:not([open])\').forEach(d => { d.open = true; })'
  },
];
