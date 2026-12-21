/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { computeCounts, undoStepsFor } from '@/widgets/note/widget'
import widgetType from '@/widgets/note'
import { Settings } from '@/widgets/note/settings';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { SetupWidgetSutOptional, setupWidgetSut } from '@tests/widgets/setupSut'
import { SHARED_DATA_CHANGED_EVENT } from '@/base/sharedDataEvents';
import { Editor } from 'tiny-markdown-editor';

jest.mock('tiny-markdown-editor', () => {
  class Editor {
    static last: Editor | null = null;
    e: HTMLDivElement;
    private content: string;
    constructor(props?: { content?: string }) {
      this.content = props?.content ?? '';
      this.e = document.createElement('div');
      this.e.className = 'TinyMDE';
      document.body.appendChild(this.e);
      Editor.last = this;
    }
    addEventListener() { }
    setContent(c: string) { this.content = c; }
    getContent() { return this.content; }
    destroy = jest.fn(() => this.e.remove());
  }
  return { Editor };
});

jest.useFakeTimers();

function setupNoteWidgetSut(optional?: SetupWidgetSutOptional) {
  return setupWidgetSut<Settings>(widgetType, { spellCheck: false, markdown: false, sharedKeyId: null }, optional);
}

describe('undoStepsFor()', () => {
  it.each([
    [0, 100],
    [10_000, 100],
    [100_000, 50],
    [1_000_000, 5],
    [10_000_000, 2],
  ])('keeps %p-character documents to %p undo steps', (length, steps) => {
    expect(undoStepsFor(length)).toBe(steps);
  });
});

describe('computeCounts()', () => {
  it('should count whitespace-separated words and all chars', () => {
    expect(computeCounts('hello world')).toEqual({ words: 2, chars: 11 });
    expect(computeCounts('  ')).toEqual({ words: 0, chars: 2 });
  })
  it('should count each Han/kana character as a word (no whitespace segmentation)', () => {
    expect(computeCounts('日本語のテスト')).toEqual({ words: 7, chars: 7 });
  })
  it('should keep counting Korean by spaces', () => {
    expect(computeCounts('안녕하세요 세계')).toEqual({ words: 2, chars: 8 });
  })
  it('should count mixed CJK and latin text', () => {
    expect(computeCounts('한국어 and 漢字')).toEqual({ words: 4, chars: 10 });
  })
})

describe('Note Widget AI api', () => {
  it('lets an agent write while the AceDeck window is not focused, even if the note kept the focus', async () => {
    const exposeApi = jest.fn();
    setupNoteWidgetSut({ mockWidgetApi: { exposeApi, dataStorage: { getText: jest.fn().mockResolvedValue('saved'), setText: jest.fn() } } });
    const textarea = await screen.findByDisplayValue('saved');
    act(() => textarea.focus());
    const hasFocus = jest.spyOn(document, 'hasFocus').mockReturnValue(false);
    const api = exposeApi.mock.calls.at(-1)?.[0] as { note: { set(t: string): boolean } };
    let ok = false;
    act(() => {
      ok = api.note.set('from AI');
    });
    expect(ok).toBe(true);
    expect(textarea).toHaveValue('from AI');
    hasFocus.mockRestore();
  });


  it('takes a write the user allowed in the confirm box while the note has the focus', async () => {
    const exposeApi = jest.fn();
    setupNoteWidgetSut({ mockWidgetApi: { exposeApi, dataStorage: { getText: jest.fn().mockResolvedValue('saved'), setText: jest.fn() } } });
    const textarea = await screen.findByDisplayValue('saved');
    act(() => textarea.focus());
    const hasFocus = jest.spyOn(document, 'hasFocus').mockReturnValue(true);
    const api = exposeApi.mock.calls.at(-1)?.[0] as { note: { set(t: string, allowedByUser?: boolean): boolean } };
    let ok = false;
    act(() => {
      ok = api.note.set('allowed', true);
    });
    expect(ok).toBe(true);
    expect(textarea).toHaveValue('allowed');
    hasFocus.mockRestore();
  });

  it('exposes get/set that show and save like a user edit, refuses while focused, and clears on unmount', async () => {
    const exposeApi = jest.fn();
    const setText = jest.fn();
    const { comp } = setupNoteWidgetSut({ mockWidgetApi: { exposeApi, dataStorage: { getText: jest.fn().mockResolvedValue('saved'), setText } } });
    const textarea = await screen.findByDisplayValue('saved');
    const api = exposeApi.mock.calls.at(-1)?.[0] as { note: { get(): string | undefined; set(t: string): boolean } };
    expect(api.note.get()).toBe('saved');
    let ok = false;
    act(() => {
      ok = api.note.set('from AI');
    });
    expect(ok).toBe(true);
    expect(textarea).toHaveValue('from AI');
    expect(api.note.get()).toBe('from AI');
    expect(setText).toHaveBeenLastCalledWith('note', 'from AI');
    act(() => textarea.focus());
    expect(api.note.set('typing clash')).toBe(false);
    expect(textarea).toHaveValue('from AI');
    comp.unmount();
    expect(exposeApi).toHaveBeenLastCalledWith({});
  });
});

describe('Note Widget', () => {
  it('flushes the previous note to its captured storage when the shared key changes', async () => {
    const values: Record<string, string> = { self: 'private', shared: 'shared original' };
    let current = 'self';
    const dataStorage = {
      getText: jest.fn(async () => values[current]),
      setText: jest.fn(async (_key: string, text: string) => { values[current] = text; }),
      captureTextWriter: () => {
        const captured = current;
        return async (_key: string, text: string) => { values[captured] = text; };
      },
    };
    const { setSettings } = setupNoteWidgetSut({ mockWidgetApi: { dataStorage } });
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue('private'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'private edit' } });
    current = 'shared';
    setSettings({ spellCheck: false, markdown: false, sharedKeyId: 'KEY' });
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue('shared original'));
    expect(values.self).toBe('private edit');
    expect(values.shared).toBe('shared original');
  });
  it('copies the current text from the action bar and the context menu after the markdown toggle replaced the textarea', async () => {
    const updateActionBar = jest.fn();
    const setContextMenuFactory = jest.fn();
    const writeText = jest.fn();
    const { setSettings } = setupNoteWidgetSut({
      mockWidgetApi: { updateActionBar, setContextMenuFactory, clipboard: { writeText }, dataStorage: { getText: jest.fn().mockResolvedValue('abc') } }
    });
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue('abc'));
    await waitFor(() => expect(updateActionBar).toHaveBeenCalled());
    setSettings({ spellCheck: false, markdown: true, sharedKeyId: null });
    const newTextArea = document.querySelector('textarea') as HTMLTextAreaElement;
    newTextArea.value = 'abcdef';

    await updateActionBar.mock.calls[updateActionBar.mock.calls.length - 1][0][0].doAction();
    expect(writeText).toHaveBeenLastCalledWith('abcdef');

    writeText.mockClear();
    const factory = setContextMenuFactory.mock.calls[setContextMenuFactory.mock.calls.length - 1][0];
    await factory('textarea')[0].doAction();
    expect(writeText).toHaveBeenLastCalledWith('abcdef');
  });
  it('destroys the markdown editor and its document listeners on unmount', async () => {
    const { comp } = setupWidgetSut(widgetType, { spellCheck: false, markdown: true, sharedKeyId: null }, {
      mockWidgetApi: { dataStorage: { getText: jest.fn().mockResolvedValue('saved note') } }
    });
    await waitFor(() => expect(document.querySelector('.TinyMDE')).toBeInTheDocument());
    const editor = (Editor as unknown as { last: { destroy: jest.Mock } }).last;
    comp.unmount();
    expect(editor.destroy).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.TinyMDE')).not.toBeInTheDocument();
  });

  it('keeps unread data protected after a storage read failure', async () => {
    const setText = jest.fn();
    setupNoteWidgetSut({ mockWidgetApi: { dataStorage: {
      getText: jest.fn().mockRejectedValue(new Error('EACCES')), setText
    } } });
    expect(await screen.findByText(/Unable to load note/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(setText).not.toHaveBeenCalled();
  });

  it('should show the loading status and hide the textbox on start', async () => {
    setupNoteWidgetSut();

    await waitFor(() => {
      expect(screen.getByText('Loading note…')).toBeInTheDocument();
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    })
  })

  it('should hide the loading status and show the textbox after loading data', async () => {
    setupNoteWidgetSut();

    await waitFor(() => {
      expect(screen.getByText('Loading note…')).toBeInTheDocument();
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    })

    await waitFor(() => {
      expect(screen.queryByText('Loading note…')).not.toBeInTheDocument();
      expect(screen.getByRole('textbox')).toBeInTheDocument();
    })
  })

  it('should get the note stored in DataStorage on start', async () => {
    const testNote = 'TEST NOTE';
    const getText = jest.fn().mockResolvedValue(testNote);
    setupNoteWidgetSut({
      mockWidgetApi: {
        dataStorage: {
          getText
        }
      }
    });

    await waitFor(() => {
      expect(screen.getByRole('textbox')).toBeInTheDocument();
    })

    expect(getText).toHaveBeenCalledWith('note');
    expect(screen.getByRole<HTMLTextAreaElement>('textbox')).toHaveValue(testNote);
  })

  it('should have an empty note when DataStorage does not have the note data', async () => {
    const getText = jest.fn().mockResolvedValue(undefined);
    setupNoteWidgetSut({
      mockWidgetApi: {
        dataStorage: {
          getText
        }
      }
    });

    await waitFor(() => {
      expect(screen.getByRole('textbox')).toBeInTheDocument();
    })

    expect(getText).toHaveBeenCalledWith('note');
    expect(screen.getByRole<HTMLTextAreaElement>('textbox')).toHaveValue('');
  })

  it('should update the note in DataStorage after an ~800ms idle delay, resetting on each keystroke', async () => {
    const setText = jest.fn();
    const { userEvent } = setupNoteWidgetSut({
      mockWidgetApi: {
        dataStorage: {
          setText
        }
      }
    });
    const user = userEvent.setup({ delay: null });

    await waitFor(() => {
      expect(screen.getByRole('textbox')).toBeInTheDocument();
    })

    const textbox = screen.getByRole('textbox');

    await user.type(textbox, 'AB');
    act(() => jest.advanceTimersByTime(500));
    expect(setText).toHaveBeenCalledTimes(0);

    await user.type(textbox, 'CD');
    act(() => jest.advanceTimersByTime(500));
    expect(setText).toHaveBeenCalledTimes(0);

    act(() => jest.advanceTimersByTime(800));
    expect(setText).toHaveBeenCalledTimes(1);
    expect(setText).toHaveBeenCalledWith('note', 'ABCD');
  })

  it('should flush the pending save immediately on blur (no debounce wait)', async () => {
    const setText = jest.fn();
    const { userEvent } = setupNoteWidgetSut({
      mockWidgetApi: {
        dataStorage: {
          setText
        }
      }
    });
    const user = userEvent.setup({ delay: null });

    await waitFor(() => {
      expect(screen.getByRole('textbox')).toBeInTheDocument();
    })

    const textbox = screen.getByRole('textbox');
    await user.type(textbox, 'HELLO');
    expect(setText).toHaveBeenCalledTimes(0);

    act(() => { fireEvent.blur(textbox); });
    expect(setText).toHaveBeenCalledWith('note', 'HELLO');
  })

  it('should flush the pending save on app quit (beforeunload)', async () => {
    const setText = jest.fn();
    const { userEvent } = setupNoteWidgetSut({
      mockWidgetApi: {
        dataStorage: {
          setText
        }
      }
    });
    const user = userEvent.setup({ delay: null });

    await waitFor(() => {
      expect(screen.getByRole('textbox')).toBeInTheDocument();
    })

    await user.type(screen.getByRole('textbox'), 'BYE');
    expect(setText).toHaveBeenCalledTimes(0);

    act(() => { window.dispatchEvent(new Event('beforeunload')); });
    expect(setText).toHaveBeenCalledWith('note', 'BYE');
  })

  it('should defer a remote change while the note is focused and apply it on blur', async () => {
    const getText = jest.fn().mockResolvedValue('OLD');
    setupWidgetSut(widgetType, { spellCheck: false, markdown: false, sharedKeyId: 'K' }, {
      mockWidgetApi: { dataStorage: { getText } }
    });

    await waitFor(() => expect(screen.getByRole<HTMLTextAreaElement>('textbox')).toHaveValue('OLD'));
    const textbox = screen.getByRole<HTMLTextAreaElement>('textbox');

    act(() => { textbox.focus(); });
    getText.mockResolvedValue('NEW');

    act(() => {
      window.dispatchEvent(new CustomEvent(SHARED_DATA_CHANGED_EVENT, { detail: { widgetType: 'note', sharedKeyId: 'K' } }));
    });

    expect(textbox).toHaveValue('OLD');

    act(() => { fireEvent.blur(textbox); });
    await waitFor(() => expect(textbox).toHaveValue('NEW'));
  })

  it('should preserve edits made while a shared-note reload is pending', async () => {
    let resolveReload!: (text: string) => void;
    const getText = jest.fn().mockResolvedValueOnce('OLD').mockImplementationOnce(
      () => new Promise<string>(resolve => { resolveReload = resolve; })
    );
    const setText = jest.fn();
    setupWidgetSut(widgetType, { spellCheck: false, markdown: false, sharedKeyId: 'K' }, {
      mockWidgetApi: { dataStorage: { getText, setText } }
    });
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue('OLD'));

    act(() => {
      window.dispatchEvent(new CustomEvent(SHARED_DATA_CHANGED_EVENT, { detail: { widgetType: 'note', sharedKeyId: 'K' } }));
    });
    const textbox = screen.getByRole('textbox');
    fireEvent.change(textbox, { target: { value: 'MY EDIT' } });
    await act(async () => { resolveReload('REMOTE'); });

    expect(textbox).toHaveValue('MY EDIT');
    act(() => jest.advanceTimersByTime(800));
    expect(setText).toHaveBeenLastCalledWith('note', 'MY EDIT');
  });

  it('should ignore a shared-note reload superseded by a newer reload', async () => {
    let resolveOlder!: (text: string) => void;
    const getText = jest.fn().mockResolvedValueOnce('OLD').mockImplementationOnce(
      () => new Promise<string>(resolve => { resolveOlder = resolve; })
    ).mockResolvedValueOnce('NEWEST');
    setupWidgetSut(widgetType, { spellCheck: false, markdown: false, sharedKeyId: 'K' }, {
      mockWidgetApi: { dataStorage: { getText } }
    });
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue('OLD'));
    const broadcast = () => window.dispatchEvent(new CustomEvent(SHARED_DATA_CHANGED_EVENT, {
      detail: { widgetType: 'note', sharedKeyId: 'K' }
    }));
    act(() => { broadcast(); broadcast(); });
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue('NEWEST'));
    await act(async () => { resolveOlder('STALE'); });

    expect(screen.getByRole('textbox')).toHaveValue('NEWEST');
  });

  it('markdown mode: should drive the editor via setContent() on a remote change', async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Editor } = require('tiny-markdown-editor') as { Editor: { last: { getContent(): string } | null } };
    const getText = jest.fn().mockResolvedValue('OLD');
    setupWidgetSut(widgetType, { spellCheck: false, markdown: true, sharedKeyId: 'K' }, {
      mockWidgetApi: { dataStorage: { getText } }
    });

    await waitFor(() => expect(screen.getByRole('textbox')).toBeInTheDocument());
    const editor = Editor.last!;
    expect(editor).toBeTruthy();

    getText.mockResolvedValue('NEW');
    act(() => {
      window.dispatchEvent(new CustomEvent(SHARED_DATA_CHANGED_EVENT, { detail: { widgetType: 'note', sharedKeyId: 'K' } }));
    });

    await waitFor(() => expect(editor.getContent()).toBe('NEW'));
  })

  it('should show the word/char count of the loaded note', async () => {
    setupNoteWidgetSut({
      mockWidgetApi: { dataStorage: { getText: jest.fn().mockResolvedValue('Hello world') } }
    });

    await waitFor(() => expect(screen.getByText('2 words · 11 chars')).toBeInTheDocument());
  })

  it('should live-update the word/char count after typing (debounced)', async () => {
    const { userEvent } = setupNoteWidgetSut({
      mockWidgetApi: { dataStorage: { getText: jest.fn().mockResolvedValue('') } }
    });
    const user = userEvent.setup({ delay: null });

    await waitFor(() => expect(screen.getByRole('textbox')).toBeInTheDocument());
    expect(screen.getByText('0 words · 0 chars')).toBeInTheDocument();

    await user.type(screen.getByRole('textbox'), 'one two three');
    act(() => jest.advanceTimersByTime(250));

    expect(screen.getByText('3 words · 13 chars')).toBeInTheDocument();
  })
})
