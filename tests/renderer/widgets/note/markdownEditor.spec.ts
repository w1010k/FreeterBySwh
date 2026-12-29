/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import widgetType from '@/widgets/note'
import { act, fireEvent, waitFor } from '@testing-library/react';
import { SetupWidgetSutOptional, setupWidgetSut } from '@tests/widgets/setupSut'
import { SHARED_DATA_CHANGED_EVENT } from '@/base/sharedDataEvents';

jest.useFakeTimers();

const getEditor = () => document.querySelector<HTMLElement>('.TinyMDE')!;
const getLines = () => Array.from(getEditor().children, line => line.textContent);
const broadcast = () => act(async () => {
  window.dispatchEvent(new CustomEvent(SHARED_DATA_CHANGED_EVENT, { detail: { widgetType: 'note', sharedKeyId: 'K' } }));
});

async function setup(text: string, optional?: Pick<SetupWidgetSutOptional, 'env'>) {
  const getText = jest.fn().mockResolvedValue(text);
  const setText = jest.fn();
  const { comp } = setupWidgetSut(widgetType, { spellCheck: false, markdown: true, sharedKeyId: 'K' }, {
    ...optional,
    mockWidgetApi: { dataStorage: { getText, setText } }
  });
  await waitFor(() => expect(getEditor()).toBeInTheDocument());
  return { comp, getText, setText };
}

/** jsdom does not focus a contenteditable element without a tabindex. */
function focusEditor() {
  const editor = getEditor();
  editor.tabIndex = 0;
  act(() => editor.focus());
  expect(editor).toHaveFocus();
}

function putCaret(row: number, col: number) {
  const text = document.createTreeWalker(getEditor().children[row], NodeFilter.SHOW_TEXT).nextNode()!;
  window.getSelection()!.collapse(text, col);
}

/** [row, text before the caret] */
function getCaret() {
  const { anchorNode, anchorOffset } = window.getSelection()!;
  const row = Array.from(getEditor().children).findIndex(line => line.contains(anchorNode));
  return [row, anchorNode!.textContent!.slice(0, anchorOffset)];
}

describe('Note Widget with the real Markdown editor', () => {
  it('cannot be edited in the settings preview, also not by a task checkbox', async () => {
    const { setText } = await setup('- [ ] buy milk', { env: { area: 'shelf', isPreview: true } });
    expect(getEditor()).toHaveAttribute('contenteditable', 'false');
    expect((getEditor().style as unknown as Record<string, string | undefined>).webkitUserModify ?? '').toBe('');
    fireEvent.click(getEditor().querySelector('.TMCheckbox')!);
    expect(getLines()).toEqual(['- [ ] buy milk']);
    act(() => jest.advanceTimersByTime(800));
    expect(setText).not.toHaveBeenCalled();
  });

  it('saves a clicked task checkbox outside the preview', async () => {
    const { setText } = await setup('- [ ] buy milk');
    fireEvent.click(getEditor().querySelector('.TMCheckbox')!);
    act(() => jest.advanceTimersByTime(800));
    expect(setText).toHaveBeenCalledWith('note', '- [x] buy milk');
  });

  it.each(['NEW', 'NEW\r\nTEXT'])('does not save a reloaded text again: %j', async reloaded => {
    const { comp, getText, setText } = await setup('OLD');
    getText.mockResolvedValue(reloaded);
    await broadcast();
    expect(getLines()).toEqual(reloaded.split('\r\n'));
    act(() => jest.advanceTimersByTime(800));
    comp.unmount();
    expect(setText).not.toHaveBeenCalled();
  });

  it('shows another note\'s change at once while focused without edits, and keeps the caret', async () => {
    const { getText } = await setup('first\nsecond');
    focusEditor();
    putCaret(1, 3);
    getText.mockResolvedValue('first\nsecond line');
    await broadcast();
    expect(getLines()).toEqual(['first', 'second line']);
    expect(getCaret()).toEqual([1, 'sec']);
  });

  it('moves the caret to the end of the text when its place is gone', async () => {
    const { getText } = await setup('first\nsecond');
    focusEditor();
    putCaret(1, 6);
    getText.mockResolvedValue('one');
    await broadcast();
    expect(getLines()).toEqual(['one']);
    expect(getCaret()).toEqual([0, 'one']);
  });

  it('waits with another note\'s change when a character is composed while that change is being read', async () => {
    const { getText } = await setup('OLD');
    focusEditor();
    let finishRead!: (text: string) => void;
    getText.mockImplementationOnce(() => new Promise<string>(resolve => { finishRead = resolve; })).mockResolvedValue('NEW');
    await broadcast();
    fireEvent.input(getEditor(), { inputType: 'insertCompositionText' });
    await act(async () => finishRead('NEW'));
    expect(getLines()).toEqual(['OLD']);
    await act(async () => getEditor().blur());
    expect(getLines()).toEqual(['NEW']);
  });

  it('waits with another note\'s change while a character is being composed', async () => {
    const { getText } = await setup('OLD');
    focusEditor();
    fireEvent.input(getEditor(), { inputType: 'insertCompositionText' });
    getText.mockResolvedValue('NEW');
    await broadcast();
    expect(getLines()).toEqual(['OLD']);
    await act(async () => getEditor().blur());
    expect(getLines()).toEqual(['NEW']);
  });
});
