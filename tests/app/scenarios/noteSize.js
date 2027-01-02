/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const settings = { spellCheck: false, markdown: false };
const note = (x, w, h, more) => ({ type: 'note', name: 'Note', settings: { ...settings, ...more }, rect: { x, y: 0, w, h } });

const noteSize = {
  keeps: 'a Note one cell wide or high: its text takes the line of the counts, a larger Note still shows them, and a new Note starts at 1×1',
  limit: 60,
  seed: ({ seed }) => seed([note(0, 1, 1), note(1, 1, 1, { markdown: true }), note(2, 3, 1), note(5, 2, 2), note(7, 2, 2, { markdown: true })]),
  run: async ({ check, inApp, appWindow, waitFor, clickButton }) => {
    const { webContents } = await appWindow();
    const look = () => inApp(`[...document.querySelectorAll('[data-widget-type=note]')].map(widget => {
      const field = widget.querySelector('.TinyMDE') || widget.querySelector('textarea');
      const counts = [...widget.querySelectorAll('div')].find(div => div.children.length === 0 && / words · /.test(div.textContent));
      const box = widget.getBoundingClientRect();
      return { width: Math.round(box.width), below: field && Math.round(box.bottom - field.getBoundingClientRect().bottom), counts: !!counts && counts.getBoundingClientRect().height > 0 };
    })`);
    await waitFor('the notes', async () => (await look()).filter(({ below }) => below !== null).length === 5);
    for (const i of [0, 1, 2, 3, 4]) {
      await inApp(`(widget => (widget.querySelector('.TinyMDE') || widget.querySelector('textarea')).focus())(document.querySelectorAll('[data-widget-type=note]')[${i}])`);
      await webContents.insertText('택배 2건 보내기 확인');
    }
    const notes = await look();
    for (const [i, name] of ['1×1', '1×1 Markdown', '3×1'].entries()) {
      check(`${name}: the text goes to the bottom, no counts`, !notes[i].counts && notes[i].below <= 2, notes[i]);
    }
    for (const [i, name] of ['2×2', '2×2 Markdown'].entries()) {
      check(`${name}: the counts are below the text`, notes[i + 3].counts && notes[i + 3].below >= 18, notes[i + 3]);
    }

    await clickButton('Enable Edit Mode');
    await waitFor('Add Widget', () => inApp(`!!document.querySelector('[data-testid=palette-add]')`));
    await inApp(`[...document.querySelectorAll('[data-testid=palette-add] li')].find(item => item.textContent.startsWith('Note')).click()`);
    await waitFor('the added note', async () => (await look()).length === 6);
    const widths = (await look()).map(({ width }) => width);
    check('a new Note is as wide as a 1×1 one', Math.abs(widths[5] - widths[0]) <= 2, widths);
  }
};

module.exports = { 'note-size': noteSize };
