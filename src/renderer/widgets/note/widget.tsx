/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { debounce } from '@/widgets/helpers';
import { ReactComponent, WidgetReactComponentProps } from '@/widgets/appModules';
import styles from './widget.module.scss';
import { Settings } from './settings';
import { ChangeEventHandler, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { createContextMenuFactory, textAreaContextId } from '@/widgets/note/contextMenu';
import { createActionBarItems } from '@/widgets/note/actionBar';
import { Editor } from 'tiny-markdown-editor';
import { useSharedDataChangedEffect } from '@/widgets/sharedDataSync';
import { createStoredValue, StoredValue } from '@/widgets/storedValue';

const keyNote = 'note';
const noteWidgetType = 'note';

/**
 * Each of these counts as a word, as in word processors: Chinese and Japanese are written without spaces. Korean is
 * spaced, so it is not here.
 */
const cjkCharRe = /[぀-ヿ㐀-䶿一-鿿豈-﫿]/g;

export function computeCounts(text: string) {
  const cjkChars = text.match(cjkCharRe)?.length ?? 0;
  const rest = text.replace(cjkCharRe, ' ').trim();
  return { words: (rest === '' ? 0 : rest.split(/\s+/).length) + cjkChars, chars: text.length };
}

const undoHistoryChars = 5_000_000;
const maxUndoSteps = 100;

/**
 * How many undo snapshots the Markdown editor keeps for a document of `length` characters. Each snapshot is the whole
 * document, so a fixed 100 steps would hold up to 100 copies of a large note.
 */
export function undoStepsFor(length: number): number {
  return Math.max(2, Math.min(maxUndoSteps, Math.floor(undoHistoryChars / Math.max(1, length))));
}

/**
 * Applies `undoStepsFor` to a TinyMDE editor. It sets the private `maxHistory` and also trims the stack: the editor drops only
 * one old snapshot per edit, so after a large paste the copies would otherwise stay for many edits. Check both field
 * names when the library is upgraded.
 */
function limitUndoHistory(editor: Editor, length: number) {
  const internals = editor as unknown as { maxHistory: number; undoStack?: unknown[] };
  const steps = undoStepsFor(length);
  internals.maxHistory = steps;
  if (Array.isArray(internals.undoStack) && internals.undoStack.length > steps) {
    internals.undoStack.splice(0, internals.undoStack.length - steps);
  }
}

/** Shows `text` in the editor. When the caret is in it, the caret stays at its place, or (`setSelection` sees to that) at the nearest one left. */
function setEditorText(editor: Editor, text: string) {
  const focus = editor.e?.contains(document.activeElement) ? editor.getSelection() : null;
  const anchor = focus && editor.getSelection(true);
  editor.setContent(text);
  if (focus) {
    editor.setSelection(focus, anchor);
  }
}

/** Setting the value moves the caret to an end, so it is put back. */
function setTextAreaText(textArea: HTMLTextAreaElement, text: string) {
  const { selectionStart, selectionEnd } = textArea;
  textArea.value = text;
  if (document.activeElement === textArea) {
    textArea.setSelectionRange(selectionStart, selectionEnd);
  }
}

/**
 * Turns off every way to change the text. TinyMDE's inline style wins over the attribute, and its click handler toggles
 * task checkboxes regardless. Making the element inert instead would also stop the wheel in a long note.
 */
function makeReadOnly(editorEl: HTMLElement) {
  editorEl.setAttribute('contenteditable', 'false');
  editorEl.style.removeProperty('-webkit-user-modify');
  editorEl.addEventListener('click', e => e.stopPropagation(), true);
}

function NoteInner({env, widgetApi, settings}: WidgetReactComponentProps<Settings>) {
  const {updateActionBar, setContextMenuFactory, dataStorage} = widgetApi;
  const isPreview = !!env.isPreview;
  const textAreaRef = useRef<HTMLTextAreaElement>(null);
  const loadedNote = useRef('');
  const pendingReload = useRef(false);
  /**
   * A focus without typing does not hold back a remote change: typing one letter would then save old text over what was
   * just written in the other note. The Markdown editor sends no `change` while a Korean syllable is composed, so the
   * DOM `input` sets this too; and a new text would break the composition.
   */
  const hasOwnEdits = useRef(false);
  /**
   * True only while a loaded text goes into the editor: `setContent` sends a `change`, and as an edit it would save the
   * text that was only read, over a newer one of another note. Comparing the texts does not work: the editor gives `\n`
   * back for `\r\n`.
   */
  const isShowingLoadedNote = useRef(false);
  const editorRef = useRef<Editor | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [counts, setCounts] = useState({ words: 0, chars: 0 });

  const updateCounts = useMemo(() => debounce((text: string) => setCounts(computeCounts(text)), 250), []);

  useEffect(() => {
    if (isLoaded) {
      const getTextArea = () => textAreaRef.current;
      updateActionBar(createActionBarItems(getTextArea, widgetApi));
      setContextMenuFactory(createContextMenuFactory(getTextArea, widgetApi));
    }
  }, [isLoaded, updateActionBar, setContextMenuFactory, widgetApi]);

  /** The user has typed here since the last read or blur, so a loaded text must wait for the blur. */
  const isEditing = useCallback(() => {
    const editorEl = editorRef.current?.e;
    const isFocused = editorEl ? editorEl.contains(document.activeElement) : document.activeElement === textAreaRef.current;
    return isFocused && hasOwnEdits.current;
  }, []);

  const showLoadedNote = useEffectEvent((next: string) => {
    if (isEditing()) {
      pendingReload.current = true;
      return;
    }
    loadedNote.current = next;
    hasOwnEdits.current = false;
    setLoadFailed(false);
    updateCounts.cancel();
    setCounts(computeCounts(next));
    if (editorRef.current) {
      if (editorRef.current.getContent() !== next) {
        isShowingLoadedNote.current = true;
        try {
          setEditorText(editorRef.current, next);
        } finally {
          isShowingLoadedNote.current = false;
        }
      }
    } else if (textAreaRef.current && textAreaRef.current.value !== next) {
      setTextAreaText(textAreaRef.current, next);
    }
    setIsLoaded(true);
  });
  const showLoadFailure = useEffectEvent(() => {
    setIsLoaded(false);
    setLoadFailed(true);
  });

  /**
   * Saved 800 ms after the last key: with the earlier 3 s, notes of the same key looked out of step. The writer is
   * taken when the storage is chosen, so a late save goes to the old key's storage.
   */
  const storedNote = useRef<StoredValue<string> | null>(null);
  const updNote = useCallback((note: string) => {
    loadedNote.current = note;
    hasOwnEdits.current = true;
    storedNote.current?.save(note);
    updateCounts(note);
  }, [updateCounts])

  const loadNote = useCallback(() => {
    pendingReload.current = false;
    void storedNote.current?.load();
  }, []);

  const handleChange = useCallback<ChangeEventHandler<HTMLTextAreaElement>>((e) => {
    const newNote = e.target.value;
    updNote(newNote)
  }, [updNote])

  const handleBlur = useCallback(() => {
    storedNote.current?.flush();
    hasOwnEdits.current = false;
    if (pendingReload.current) {
      loadNote();
    }
  }, [loadNote])

  useEffect(() => {
    const write = dataStorage.captureTextWriter?.() ?? dataStorage.setText;
    const stored = createStoredValue<string>({
      read: async () => await dataStorage.getText(keyNote) || '',
      write: note => write(keyNote, note),
      isPreview,
      saveDelay: 800,
      onLoad: note => showLoadedNote(note),
      onLoadFail: () => showLoadFailure(),
    });
    storedNote.current = stored;
    loadNote();
    window.addEventListener('beforeunload', stored.flush);
    return () => {
      window.removeEventListener('beforeunload', stored.flush);
      storedNote.current = null;
      stored.close();
    };
  }, [dataStorage, isPreview, loadNote])

  useEffect(() => () => updateCounts.cancel(), [updateCounts])

  /** Runs again after Markdown is turned off: the textarea has a `key` that makes a new element then. */
  const attachTextArea = useCallback((el: HTMLTextAreaElement | null) => {
    textAreaRef.current = el;
    if (el) {
      el.value = loadedNote.current;
    }
  }, []);

  useSharedDataChangedEffect(
    noteWidgetType,
    settings.sharedKeyId,
    () => {
      if (isEditing()) {
        pendingReload.current = true;
        return true;
      }
      return false;
    },
    loadNote
  );

  useEffect(() => {
    const textarea = textAreaRef.current;
    if (!isLoaded || !textarea || !settings.markdown) {
      return undefined;
    }
    const editor = new Editor({ textarea, content: loadedNote.current });
    editorRef.current = editor;
    limitUndoHistory(editor, loadedNote.current.length);
    editor.addEventListener('change', e => {
      limitUndoHistory(editor, e.content.length);
      if (!isShowingLoadedNote.current) {
        updNote(e.content);
      }
    });
    const handleInput = () => { hasOwnEdits.current = true; };
    const editorEl = editor.e;
    if (editorEl) {
      editorEl.spellcheck = settings.spellCheck;
      if (isPreview) {
        makeReadOnly(editorEl);
      }
      editorEl.addEventListener('input', handleInput);
      editorEl.addEventListener('focusout', handleBlur);
    }
    return () => {
      editorRef.current = null;
      if (editorEl) {
        editorEl.removeEventListener('input', handleInput);
        editorEl.removeEventListener('focusout', handleBlur);
      }
      editor.destroy();
    };
  }, [isLoaded, isPreview, settings.markdown, settings.spellCheck, updNote, handleBlur])

  return (
    isLoaded
    ? <div className={styles['note']}>
        <textarea
          key={settings.markdown?'md':undefined}
          ref={attachTextArea}
          className={styles['textarea']}
          onChange={handleChange}
          onBlur={handleBlur}
          readOnly={isPreview}
          placeholder='Write a note here'
          aria-label='Note'
          data-widget-context={textAreaContextId}
          spellCheck={settings.spellCheck}
        ></textarea>
        <div className={styles['note-count']}>{counts.words} words · {counts.chars} chars</div>
      </div>
    : <>{loadFailed ? 'Unable to load note. Restart the app to retry.' : 'Loading note…'}</>
  )
}

function WidgetComp(props: WidgetReactComponentProps<Settings>) {
  return <NoteInner key={props.settings.sharedKeyId ?? '__self__'} {...props} />;
}

export const widgetComp: ReactComponent<WidgetReactComponentProps<Settings>> = {
  type: 'react',
  Comp: WidgetComp
}
