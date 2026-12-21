/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { debounce } from '@/widgets/helpers';
import { ReactComponent, WidgetReactComponentProps } from '@/widgets/appModules';
import styles from './widget.module.scss';
import { Settings } from './settings';
import { ChangeEventHandler, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createContextMenuFactory, textAreaContextId } from '@/widgets/note/contextMenu';
import { createActionBarItems } from '@/widgets/note/actionBar';
import { Editor } from 'tiny-markdown-editor';
import { useSharedDataChangedEffect } from '@/widgets/sharedDataSync';
import { NoteAiApi } from '@/widgets/note/aiActions';

const keyNote = 'note';
const noteWidgetType = 'note';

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
 * one old snapshot per edit, so after a large paste the copies would otherwise stay for many edits.
 */
function limitUndoHistory(editor: Editor, length: number) {
  const internals = editor as unknown as { maxHistory: number; undoStack?: unknown[] };
  const steps = undoStepsFor(length);
  internals.maxHistory = steps;
  if (Array.isArray(internals.undoStack) && internals.undoStack.length > steps) {
    internals.undoStack.splice(0, internals.undoStack.length - steps);
  }
}

function NoteInner({widgetApi, settings}: WidgetReactComponentProps<Settings>) {
  const {updateActionBar, setContextMenuFactory, dataStorage, exposeApi} = widgetApi;
  const textAreaRef = useRef<HTMLTextAreaElement>(null);
  const loadedNote = useRef('');
  const loadVersion = useRef(0);
  const pendingReload = useRef(false);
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

  const saveNote = useMemo(() => {
    const write = dataStorage.captureTextWriter?.() ?? dataStorage.setText;
    return debounce((note: string) => write(keyNote, note), 800);
  }, [dataStorage]);
  const updNote = useCallback((note: string) => {
    loadVersion.current++;
    loadedNote.current = note;
    saveNote(note);
    updateCounts(note);
  }, [saveNote, updateCounts])

  const loadNote = useCallback(async function () {
    const version = ++loadVersion.current;
    pendingReload.current = false;
    let next: string;
    try {
      next = await dataStorage.getText(keyNote) || '';
    } catch {
      if (version === loadVersion.current) {
        setLoadFailed(true);
      }
      return;
    }
    if (version !== loadVersion.current) {
      return;
    }
    loadedNote.current = next;
    setLoadFailed(false);
    updateCounts.cancel();
    setCounts(computeCounts(next));
    if (editorRef.current) {
      if (editorRef.current.getContent() !== next) {
        editorRef.current.setContent(next);
      }
    } else if (textAreaRef.current && textAreaRef.current.value !== next) {
      textAreaRef.current.value = next;
    }
    setIsLoaded(true);
  }, [dataStorage, updateCounts]);

  const handleChange = useCallback<ChangeEventHandler<HTMLTextAreaElement>>((e) => {
    const newNote = e.target.value;
    updNote(newNote)
  }, [updNote])

  const handleBlur = useCallback(() => {
    saveNote.flush();
    if (pendingReload.current) {
      loadNote();
    }
  }, [saveNote, loadNote])

  useEffect(() => {
    const versions = loadVersion;
    loadNote();
    return () => {
      versions.current++;
      updateCounts.cancel();
    };
  }, [loadNote, updateCounts])

  useEffect(() => {
    const flush = () => saveNote.flush();
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }, [saveNote])

  const attachTextArea = useCallback((el: HTMLTextAreaElement | null) => {
    textAreaRef.current = el;
    if (el) {
      el.value = loadedNote.current;
    }
  }, []);

  const isEditing = useCallback(() => {
    const editorEl = editorRef.current?.e;
    return editorEl ? editorEl.contains(document.activeElement) : document.activeElement === textAreaRef.current;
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

  const aiSetRef = useRef<(text: string, allowedByUser?: boolean) => boolean>(() => false);
  useEffect(() => {
    aiSetRef.current = (text, allowedByUser) => {
      if (isEditing() && document.hasFocus() && !allowedByUser) {
        return false;
      }
      if (editorRef.current) {
        editorRef.current.setContent(text);
      } else if (textAreaRef.current) {
        textAreaRef.current.value = text;
      }
      updNote(text);
      saveNote.flush();
      return true;
    };
  }, [isEditing, updNote, saveNote]);
  useEffect(() => {
    if (!isLoaded) {
      return undefined;
    }
    const note: NoteAiApi = { get: () => loadedNote.current, set: (text, allowedByUser) => aiSetRef.current(text, allowedByUser) };
    exposeApi({ note });
    return () => exposeApi({});
  }, [exposeApi, isLoaded]);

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
      updNote(e.content);
    });
    const editorEl = editor.e;
    if (editorEl) {
      editorEl.spellcheck = settings.spellCheck;
      editorEl.addEventListener('focusout', handleBlur);
    }
    return () => {
      editorRef.current = null;
      if (editorEl) {
        editorEl.removeEventListener('focusout', handleBlur);
      }
      editor.destroy();
    };
  }, [isLoaded, settings.markdown, settings.spellCheck, updNote, handleBlur])

  return (
    isLoaded
    ? <>
        <textarea
          key={settings.markdown?'md':undefined}
          ref={attachTextArea}
          className={styles['textarea']}
          onChange={handleChange}
          onBlur={handleBlur}
          placeholder='Write a note here'
          aria-label='Note'
          data-widget-context={textAreaContextId}
          spellCheck={settings.spellCheck}
        ></textarea>
        <div className={styles['note-count']}>{counts.words} words · {counts.chars} chars</div>
      </>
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
