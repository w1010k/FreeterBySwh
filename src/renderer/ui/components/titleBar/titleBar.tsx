/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import clsx from 'clsx';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { appTitleBarHeight } from '@common/base/titleBar';
import { logo150Svg } from '@/ui/assets/images/appIcons';
import { SvgIcon } from '@/ui/components/basic/svgIcon';
import styles from './titleBar.module.scss';
import { OPEN_APP_MENU_EVENT, OpenAppMenuEventDetail } from '@/base/appMenuEvents';
import { TitleBarViewModelHook } from './titleBarViewModel';

type Deps = {
  useTitleBarViewModel: TitleBarViewModelHook;
}

/** '&File' -> 'f': the letter after '&', which Alt+letter opens. */
export function mnemonicOf(label: string): string {
  const i = label.indexOf('&');
  return i >= 0 && i + 1 < label.length ? label[i + 1].toLowerCase() : '';
}

function MenuLabel({ label }: { label: string }) {
  const i = label.indexOf('&');
  if (i < 0 || i + 1 >= label.length) {
    return <>{label}</>;
  }
  return <>{label.slice(0, i)}<span className={styles['mnemonic']}>{label[i + 1]}</span>{label.slice(i + 2)}</>;
}

/**
 * The window's title bar on Windows and Linux (the window has no OS title bar, so it takes the theme colors). It shows
 * the app menu names; a click, Alt+letter, or Alt then the arrow keys and Enter open the menu, which main draws
 * (`popup-app-menu`). The OS draws the window buttons on the right (titleBarOverlay), over this bar. D83.
 * `--app-title-bar-height` is set in a layout effect: set after the first paint, the app shows under the bar, then jumps down.
 */
export function createTitleBarComponent({
  useTitleBarViewModel,
}: Deps) {
  function TitleBar() {
    const { visible, labels, menuBar, windowTitle, popupMenu } = useTitleBarViewModel();
    const barRef = useRef<HTMLDivElement>(null);
    const prevFocusRef = useRef<HTMLElement | null>(null);
    const altAloneRef = useRef(false);
    const [openIndex, setOpenIndex] = useState<number | null>(null);
    /** Same as `openIndex !== null`. A ref, so that opening a menu does not recreate `open` and the window listeners. */
    const isOpenRef = useRef(false);

    useLayoutEffect(() => {
      if (!visible) {
        return undefined;
      }
      document.documentElement.style.setProperty('--app-title-bar-height', `${appTitleBarHeight}px`);
      return () => {
        document.documentElement.style.removeProperty('--app-title-bar-height');
      };
    }, [visible]);

    const buttons = useCallback(() => [...(barRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])], []);

    const enterBar = useCallback((index: number) => {
      const active = document.activeElement;
      if (!barRef.current?.contains(active)) {
        prevFocusRef.current = active instanceof HTMLElement && active !== document.body ? active : null;
      }
      buttons()[index]?.focus();
    }, [buttons]);

    const leaveBar = useCallback(() => {
      const prev = prevFocusRef.current;
      prevFocusRef.current = null;
      if (prev && prev.isConnected && !prev.closest('[inert]')) {
        prev.focus();
      } else if (document.activeElement instanceof HTMLElement && barRef.current?.contains(document.activeElement)) {
        document.activeElement.blur();
      }
    }, []);

    const open = useCallback(async (index: number) => {
      const button = buttons()[index];
      if (!button || isOpenRef.current) {
        return;
      }
      enterBar(index);
      const rect = button.getBoundingClientRect();
      isOpenRef.current = true;
      setOpenIndex(index);
      try {
        await popupMenu(index, rect.left, rect.bottom);
      } finally {
        isOpenRef.current = false;
        setOpenIndex(null);
        leaveBar();
      }
    }, [buttons, enterBar, leaveBar, popupMenu]);

    useEffect(() => {
      if (!visible) {
        return undefined;
      }
      /** In the capture phase, to see the keys a focused element stops too (xterm stops Alt+F): after one, Alt was not alone. */
      const onKeyDownCapture = (e: KeyboardEvent) => {
        if (e.key !== 'Alt') {
          altAloneRef.current = false;
        } else if (!e.repeat) {
          altAloneRef.current = !e.ctrlKey && !e.shiftKey && !e.metaKey;
        }
      };
      const onMouseDownCapture = () => {
        altAloneRef.current = false;
      };
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Alt' || e.defaultPrevented) {
          return;
        }
        if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code.startsWith('Key')) {
          /** From the key's position: with a Korean IME on, `e.key` is a jamo or 'Process'. */
          const letter = e.code.slice(3).toLowerCase();
          const index = labels.findIndex(label => mnemonicOf(label) === letter);
          if (index >= 0) {
            e.preventDefault();
            open(index);
          }
        }
      };
      const onKeyUp = (e: KeyboardEvent) => {
        if (e.key !== 'Alt' || !altAloneRef.current || e.defaultPrevented) {
          return;
        }
        altAloneRef.current = false;
        e.preventDefault();
        if (barRef.current?.contains(document.activeElement)) {
          leaveBar();
        } else {
          enterBar(0);
        }
      };
      const onOpenMenu = (e: Event) => {
        open((e as CustomEvent<OpenAppMenuEventDetail>).detail.index);
      };
      const onBlur = () => {
        altAloneRef.current = false;
      };
      window.addEventListener('keydown', onKeyDownCapture, true);
      window.addEventListener('mousedown', onMouseDownCapture, true);
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', onBlur);
      window.addEventListener(OPEN_APP_MENU_EVENT, onOpenMenu);
      return () => {
        window.removeEventListener('keydown', onKeyDownCapture, true);
        window.removeEventListener('mousedown', onMouseDownCapture, true);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', onBlur);
        window.removeEventListener(OPEN_APP_MENU_EVENT, onOpenMenu);
      };
    }, [visible, labels, open, enterBar, leaveBar]);

    const onMenuKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
      const count = labels.length;
      switch (e.key) {
        case 'ArrowRight':
          e.preventDefault();
          buttons()[(index + 1) % count]?.focus();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          buttons()[(index - 1 + count) % count]?.focus();
          break;
        case 'ArrowDown':
        case 'Enter':
        case ' ':
          e.preventDefault();
          open(index);
          break;
        case 'Escape':
          e.preventDefault();
          leaveBar();
          break;
      }
    };

    if (!visible) {
      return null;
    }
    return (
      <div className={styles['title-bar']} data-testid="title-bar">
        <div
          ref={barRef}
          role="menubar"
          aria-label="Application menu"
          className={clsx(styles['menu-bar'], !menuBar && styles['is-auto-hidden'])}
        >
          {labels.map((label, index) => (
            <button
              key={label}
              type="button"
              role="menuitem"
              aria-label={label.replace('&', '')}
              aria-haspopup="menu"
              aria-expanded={openIndex === index}
              tabIndex={-1}
              className={clsx(styles['menu'], openIndex === index && styles['is-open'])}
              onClick={() => open(index)}
              onKeyDown={e => onMenuKeyDown(e, index)}
            >
              <MenuLabel label={label}/>
            </button>
          ))}
        </div>
        <div className={styles['title']}>
          <SvgIcon svg={logo150Svg} className={styles['title-logo']} aria-hidden/>
          <span className={styles['title-text']}>{windowTitle}</span>
        </div>
      </div>
    );
  }

  return TitleBar;
}
