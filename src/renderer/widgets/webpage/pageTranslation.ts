/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { RefObject, useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { translateApplyJs, translateCollectJs, translateLogCaptureJs, translateRestoreJs } from '@/widgets/webpage/translate';

/**
 * Limits a page that keeps adding text while it is translated. The rest of a page with more than 20 x
 * `translateMaxItems` text nodes waits until its text changes again (D78).
 */
const translateMaxRounds = 20;

/** A page without an origin (file:, data:, about:) goes by its whole URL, so two local files are not the same site. */
function translateScope(url: string): string {
  try {
    const { origin } = new URL(url);
    return origin === 'null' ? url : origin;
  } catch {
    return url;
  }
}

export type TranslatablePage = Pick<Electron.WebviewTag, 'executeJavaScript' | 'getURL' | 'isLoading'>;

export interface PageTranslationState {
  /** The page is shown translated. */
  on: boolean;
  status: 'idle' | 'busy' | 'failed';
}

export interface PageTranslation {
  /** Translates the page, or puts the original text back. */
  toggle: () => void;
  /** Call on every dom-ready: a new page on the same site is translated too, a page on another site turns translation off. */
  pageReady: () => void;
  /** Call when the page reports new text. */
  textChanged: () => void;
}

/**
 * Keeps one webview's page translated while the user has it on. `getPage` returns null while there is no page.
 * One run works at a time; a request that comes meanwhile makes it go round again. A failure puts the original text back.
 */
export function createPageTranslation({ getPage, translateTexts, onChange }: {
  getPage: () => TranslatablePage | null;
  translateTexts: (texts: string[]) => Promise<string[]>;
  onChange: (state: PageTranslationState) => void;
}): PageTranslation {
  let state: PageTranslationState = { on: false, status: 'idle' };
  let scope = '';
  let isRunning = false;
  let runAgain = false;
  /** Also set when a request of the user joins a run in the background, so the user sees its status. */
  let showStatus = false;

  const update = (patch: Partial<PageTranslationState>) => {
    state = { ...state, ...patch };
    onChange(state);
  };
  const restorePage = () => {
    getPage()?.executeJavaScript(translateRestoreJs).catch(() => undefined);
  };

  /**
   * True when the translation service failed while translation is on. Rejects when a script fails, which is normal
   * while the page moves on: dom-ready asks for a new run.
   */
  const translateRounds = async (): Promise<boolean> => {
    for (let round = 0; round < translateMaxRounds && state.on; round++) {
      const page = getPage();
      if (!page) {
        return false;
      }
      const texts: unknown = await page.executeJavaScript(translateCollectJs);
      if (!Array.isArray(texts) || texts.length === 0 || !state.on || translateScope(page.getURL()) !== scope) {
        return false;
      }
      let translations: string[];
      try {
        translations = await translateTexts(texts as string[]);
      } catch {
        return state.on;
      }
      if (!state.on) {
        return false;
      }
      await page.executeJavaScript(translateApplyJs(translations));
    }
    return false;
  };

  /**
   * A script that fails in a page that is not loading (a crashed guest) is a failure. A detached webview throws here,
   * and counts as moving on.
   */
  const isPageLoading = () => {
    try {
      return getPage()?.isLoading() ?? false;
    } catch {
      return true;
    }
  };

  const run = async (byUser: boolean) => {
    if (byUser) {
      showStatus = true;
      update({ status: 'busy' });
    }
    if (isRunning) {
      runAgain = true;
      return;
    }
    isRunning = true;
    let failed = false;
    do {
      runAgain = false;
      try {
        failed = await translateRounds();
      } catch {
        failed = !isPageLoading() && state.on;
      }
    } while (runAgain && !failed && state.on);
    isRunning = false;
    const wasShown = showStatus;
    showStatus = false;
    if (failed) {
      update({ on: false, status: 'failed' });
      restorePage();
    } else if (wasShown) {
      update({ status: 'idle' });
    }
  };

  return {
    toggle: () => {
      const page = getPage();
      if (!page) {
        return;
      }
      if (state.on) {
        update({ on: false, status: 'idle' });
        restorePage();
      } else {
        scope = translateScope(page.getURL());
        update({ on: true });
        void run(true);
      }
    },
    pageReady: () => {
      const page = getPage();
      if (!page) {
        return;
      }
      page.executeJavaScript(translateLogCaptureJs).catch(() => undefined);
      if (!state.on) {
        return;
      }
      if (translateScope(page.getURL()) === scope) {
        void run(true);
      } else {
        update({ on: false, status: 'idle' });
      }
    },
    textChanged: () => {
      if (state.on) {
        void run(false);
      }
    },
  };
}

const failedStatusMs = 4000;

/** `createPageTranslation` for a webview, with its state as React state. The failed status goes away after a while. */
export function usePageTranslation(webviewRef: RefObject<TranslatablePage | null>, translateTexts: (texts: string[]) => Promise<string[]>) {
  const [state, setState] = useState<PageTranslationState>({ on: false, status: 'idle' });
  const translationRef = useRef<PageTranslation | null>(null);
  const requestTranslations = useEffectEvent((texts: string[]) => translateTexts(texts));
  useEffect(() => {
    translationRef.current = createPageTranslation({
      getPage: () => webviewRef.current,
      translateTexts: texts => requestTranslations(texts),
      onChange: setState
    });
  }, [webviewRef]);
  useEffect(() => {
    if (state.status !== 'failed') {
      return undefined;
    }
    const timer = setTimeout(() => setState(prev => ({ ...prev, status: 'idle' })), failedStatusMs);
    return () => clearTimeout(timer);
  }, [state.status]);

  const toggle = useCallback(() => translationRef.current?.toggle(), []);
  const pageReady = useCallback(() => translationRef.current?.pageReady(), []);
  const textChanged = useCallback(() => translationRef.current?.textChanged(), []);

  return { ...state, toggle, pageReady, textChanged };
}
