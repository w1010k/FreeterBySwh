/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Settings, SettingsSessionPersist, SettingsSessionScope } from '@/widgets/webpage/settings';
import { NOTIFICATION_CLICK_MARKER } from '@/widgets/webpage/guestPage'
import widgetType from '@/widgets/webpage'
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { SetupWidgetSutOptional, setupWidgetSut } from '@tests/widgets/setupSut'
import { fixtureSettings } from './fixtures';
import { WidgetEnv, EntityId } from '@/widgets/appModules';
import { ActionBarItem } from '@/base/actionBar';
import { MenuItem, MenuItems } from '@common/base/menu';
import { WebpagePermissions } from '@common/base/sitePermission';
import { sumUnread } from '@/base/unread';
import { TRANSLATE_MUTATION_MARKER, translateApplyJs, translateCollectJs, translateRestoreJs } from '@/widgets/webpage/translate';
import { WEBPAGE_FIND_EVENT } from '@/widgets/webpage/findEvents';
import { WEBPAGE_NEW_TAB_EVENT } from '@/widgets/webpage/newTabEvents';
import { forgetTempTabs } from '@/widgets/webpage/tempTabs';
import { applyAiEvent, forgetAiChat, openAiPanel, sayToAi } from '@/widgets/webpage/aiChat';
import { AiEvent } from '@common/base/webpageAi';
import { setWebpagePermissions } from '@/widgets/webpage/sitePermissions';
import { WEBPAGE_WINDOW_BLOCKED_EVENT } from '@/widgets/webpage/windowBlockedEvents';

HTMLElement.prototype.checkVisibility = function() {
  return !this.closest('[style*="visibility: hidden"]');
};

function setupWebpageWidgetSut(settings: Settings, optional?: SetupWidgetSutOptional) {
  const { comp, ...rest } = setupWidgetSut(widgetType, settings, optional);
  const webview = comp.container.getElementsByTagName('webview')[0];
  return {
    comp,
    webview,
    ...rest
  }
}

describe('Webpage Widget', () => {
  it('clears the exposed API on unmount so the app store cannot retain a detached widget', () => {
    const exposeApi = jest.fn();
    const { comp } = setupWebpageWidgetSut(fixtureSettings({ url: 'https://example.test/' }), { mockWidgetApi: { exposeApi } });
    expect(exposeApi).toHaveBeenLastCalledWith(expect.objectContaining({ openUrl: expect.any(Function), getUrl: expect.any(Function) }));
    comp.unmount();
    expect(exposeApi).toHaveBeenLastCalledWith({});
  });
  it('should render a "not configured" note, if url is empty', () => {
    setupWebpageWidgetSut(fixtureSettings({ url: '' }));

    expect(screen.getByText(/no url configured/i)).toBeInTheDocument();
  })
  it('should not render a "not configured" note, if url is not empty', () => {
    setupWebpageWidgetSut(fixtureSettings({ url: '127.0.0.1' }));

    expect(screen.queryByText(/no url configured/i)).not.toBeInTheDocument();
  })
  it('should render a <webview> element, if url is not empty', () => {
    const { comp } = setupWebpageWidgetSut(fixtureSettings({ url: '127.0.0.1' }));

    expect(comp.container.getElementsByTagName('webview').length).toBe(1);
  })
  it('should not render a <webview> element, if url is empty', () => {
    const { comp } = setupWebpageWidgetSut(fixtureSettings({ url: '' }));

    expect(comp.container.getElementsByTagName('webview').length).toBe(0);
  })
  it('should not re-render <webview> element in DOM, when url changes', () => {
    const { comp, setSettings } = setupWebpageWidgetSut(fixtureSettings({ url: '127.0.0.1' }));
    const elem = comp.container.getElementsByTagName('webview')[0];

    setSettings(fixtureSettings({ url: 'new.url' }));

    expect(comp.container.getElementsByTagName('webview')[0]).toBe(elem);
  })
  it('should not re-render <webview> element in DOM, when sessionScope change does not cause webview partition change', () => {
    const { comp, setSettings } = setupWebpageWidgetSut(fixtureSettings({ sessionScope: 'prj' }), { env: { area: 'shelf' } });
    const elem = comp.container.getElementsByTagName('webview')[0];

    setSettings(fixtureSettings({ sessionScope: 'wfl' }));

    expect(comp.container.getElementsByTagName('webview')[0]).toBe(elem);
  })
  it('should re-render <webview> element in DOM, when sessionScope change causes webview partition change', () => {
    const { comp, setSettings } = setupWebpageWidgetSut(fixtureSettings({ sessionScope: 'wgt' }), { env: { area: 'shelf' } });
    const elem = comp.container.getElementsByTagName('webview')[0];

    setSettings(fixtureSettings({ sessionScope: 'wfl' }));

    expect(comp.container.getElementsByTagName('webview')[0]).not.toBe(elem);
  })
  it('should re-render <webview> element in DOM, when sessionPersist changes', () => {
    const { comp, setSettings } = setupWebpageWidgetSut(fixtureSettings({ sessionPersist: 'persist' }));
    const elem = comp.container.getElementsByTagName('webview')[0];

    setSettings(fixtureSettings({ sessionPersist: 'temp' }));

    expect(comp.container.getElementsByTagName('webview')[0]).not.toBe(elem);
  })
  describe('load failure overlay', () => {
    const failEvent = (props: { isMainFrame: boolean; errorCode: number; validatedURL?: string }) => {
      const evt = new Event('did-fail-load') as Event & typeof props;
      Object.assign(evt, props);
      return evt;
    };

    it('should show an error overlay with the failed URL and a Retry button on a main-frame load failure', () => {
      const { webview } = setupWebpageWidgetSut(fixtureSettings({ url: 'https://nope.invalid/' }));

      act(() => { webview.dispatchEvent(failEvent({ isMainFrame: true, errorCode: -106, validatedURL: 'https://nope.invalid/' })); });

      expect(screen.getByText(/couldn.t be loaded/i)).toBeInTheDocument();
      expect(screen.getByText('https://nope.invalid/')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
    })

    it('should ignore sub-frame failures and aborted (-3) loads', () => {
      const { webview } = setupWebpageWidgetSut(fixtureSettings({ url: 'https://x/' }));

      act(() => {
        webview.dispatchEvent(failEvent({ isMainFrame: false, errorCode: -106, validatedURL: 'https://x/iframe' }));
        webview.dispatchEvent(failEvent({ isMainFrame: true, errorCode: -3, validatedURL: 'https://x/' }));
      });

      expect(screen.queryByText(/couldn.t be loaded/i)).not.toBeInTheDocument();
    })

    it('should re-attempt the failed URL via loadURL when Retry is clicked', () => {
      const { webview } = setupWebpageWidgetSut(fixtureSettings({ url: 'https://x/' }));
      const loadURL = jest.fn(() => Promise.resolve());
      (webview as unknown as { loadURL: jest.Mock }).loadURL = loadURL;

      act(() => { webview.dispatchEvent(failEvent({ isMainFrame: true, errorCode: -106, validatedURL: 'https://x/page' })); });
      fireEvent.click(screen.getByRole('button', { name: /retry/i }));

      expect(loadURL).toHaveBeenCalledWith('https://x/page');
    })

    it('should clear the overlay once a new load starts', () => {
      const { webview } = setupWebpageWidgetSut(fixtureSettings({ url: 'https://x/' }));

      act(() => { webview.dispatchEvent(failEvent({ isMainFrame: true, errorCode: -106, validatedURL: 'https://x/' })); });
      expect(screen.getByText(/couldn.t be loaded/i)).toBeInTheDocument();

      act(() => { webview.dispatchEvent(new Event('did-start-loading')); });
      expect(screen.queryByText(/couldn.t be loaded/i)).not.toBeInTheDocument();
    })
  })

  describe('activity logging', () => {
    it('logs a page_visit on navigation, deduped by URL', () => {
      const logActivity = jest.fn();
      const { webview } = setupWebpageWidgetSut(fixtureSettings({ url: 'https://x.com' }), { mockWidgetApi: { logActivity } });
      (webview as unknown as { getURL: () => string; getTitle: () => string }).getURL = () => 'https://x.com/page';
      (webview as unknown as { getURL: () => string; getTitle: () => string }).getTitle = () => 'Page Title';

      act(() => { webview.dispatchEvent(new Event('did-navigate')); });
      expect(logActivity).toHaveBeenCalledTimes(1);
      expect(logActivity).toHaveBeenCalledWith('page_visit', { text: 'Page Title', detail: 'https://x.com/page' });

      act(() => { webview.dispatchEvent(new Event('did-navigate')); });
      expect(logActivity).toHaveBeenCalledTimes(1);

      (webview as unknown as { getURL: () => string }).getURL = () => 'https://x.com/other';
      act(() => { webview.dispatchEvent(new Event('did-navigate')); });
      expect(logActivity).toHaveBeenCalledTimes(2);
    })
  })

  describe('notification click', () => {
    const clickEvent = (message = NOTIFICATION_CLICK_MARKER) => Object.assign(new Event('console-message'), { message });

    it('reveals the widget and activates the tab whose page raised the notification', () => {
      const revealWidget = jest.fn();
      const setHeaderTabs = jest.fn();
      const { comp } = setupWebpageWidgetSut(
        fixtureSettings({ url: 'https://a/', tabs: [{ url: 'https://b/', name: '' }] }),
        { mockWidgetApi: { revealWidget, setHeaderTabs } }
      );
      const tabB = comp.container.getElementsByTagName('webview')[1];

      act(() => { tabB.dispatchEvent(clickEvent()); });

      expect(revealWidget).toHaveBeenCalledTimes(1);
      expect(setHeaderTabs.mock.calls[setHeaderTabs.mock.calls.length - 1][0]?.active).toBe(1);
    })

    it('ignores the marker without its random part, so a page cannot fake a click', () => {
      const revealWidget = jest.fn();
      const { webview } = setupWebpageWidgetSut(fixtureSettings({ url: 'https://a/' }), { mockWidgetApi: { revealWidget } });

      act(() => { webview.dispatchEvent(clickEvent('__FREETER_WEBPAGE_NOTIFICATION_CLICK_')); });

      expect(NOTIFICATION_CLICK_MARKER).toMatch(/^__FREETER_WEBPAGE_NOTIFICATION_CLICK_[0-9a-z]+__$/);
      expect(revealWidget).not.toHaveBeenCalled();
    })
  })

  describe('blocked new-window notice', () => {
    function setupBlocked() {
      const openExternalUrl = jest.fn();
      const sut = setupWebpageWidgetSut(fixtureSettings({ url: 'https://x/' }), { mockWidgetApi: { shell: { openExternalUrl } } });
      Object.assign(sut.webview, {
        getWebContentsId: jest.fn(() => 7),
        getURL: jest.fn(() => 'https://x/'),
        getTitle: jest.fn(() => ''),
        canGoBack: jest.fn(() => false),
        canGoForward: jest.fn(() => false),
        isLoading: jest.fn(() => false),
        getZoomFactor: jest.fn(() => 1),
        executeJavaScript: jest.fn(async () => undefined),
        insertCSS: jest.fn(async () => 'k'),
        removeInsertedCSS: jest.fn(),
        setAudioMuted: jest.fn(),
        stopFindInPage: jest.fn(),
      });
      act(() => { sut.webview.dispatchEvent(new Event('dom-ready')); });
      const block = (webContentsId: number, url: string, reason: string) => act(() => {
        window.dispatchEvent(new CustomEvent(WEBPAGE_WINDOW_BLOCKED_EVENT, { detail: { webContentsId, url, reason } }));
      });
      return { ...sut, openExternalUrl, block };
    }

    afterEach(() => jest.useRealTimers());

    it('offers to open a meeting app link that the page could not open, and opens it on click only', () => {
      jest.useFakeTimers();
      const { block, openExternalUrl } = setupBlocked();

      block(7, 'zoommtg://zoom.us/join?confno=1', 'scheme');

      expect(screen.getByRole('status')).toHaveTextContent('This page wants to open an app (zoommtg: link).');
      expect(openExternalUrl).not.toHaveBeenCalled();
      act(() => { jest.advanceTimersByTime(500); });
      fireEvent.click(screen.getByRole('button', { name: 'Open zoommtg: link' }));
      expect(openExternalUrl).toHaveBeenCalledWith('zoommtg://zoom.us/join?confno=1');
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('ignores clicks on its button right after it appears (a double-click the page set up)', () => {
      jest.useFakeTimers();
      const { block, openExternalUrl } = setupBlocked();

      block(7, 'zoommtg://zoom.us/', 'scheme');
      fireEvent.click(screen.getByRole('button', { name: 'Open zoommtg: link' }));

      expect(screen.getByRole('button', { name: 'Open zoommtg: link' })).toBeDisabled();
      expect(openExternalUrl).not.toHaveBeenCalled();
    });

    it('keeps the first notice (no address swap under the click) and ignores repeats for a while after Close', () => {
      jest.useFakeTimers();
      const { block } = setupBlocked();

      block(7, 'zoommtg://zoom.us/first', 'scheme');
      block(7, 'msteams:/second', 'scheme');
      expect(screen.getByRole('button', { name: 'Open zoommtg: link' })).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Close notice' }));
      block(7, 'zoommtg://zoom.us/again', 'scheme');
      expect(screen.queryByRole('status')).not.toBeInTheDocument();

      act(() => { jest.advanceTimersByTime(3000); });
      block(7, 'zoommtg://zoom.us/later', 'scheme');
      expect(screen.getByRole('status')).toBeInTheDocument();
    });

    it('only reports a link it does not open, such as file:', () => {
      const { block } = setupBlocked();

      block(7, 'file:///C:/Windows/notepad.exe', 'scheme');

      expect(screen.getByRole('status')).toHaveTextContent('This page tried to open a file: link. AceDeck does not open it from a page.');
      expect(screen.queryByRole('button', { name: /^Open/ })).not.toBeInTheDocument();
    });

    it('ignores a notice for another widget\'s webview', () => {
      const { block } = setupBlocked();

      block(8, 'zoommtg://zoom.us/', 'scheme');

      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('closes with its button, and when the page navigates', () => {
      const { block, webview } = setupBlocked();
      block(7, 'https://idp.test/', 'popupLimit');
      expect(screen.getByRole('button', { name: 'Open in browser' })).toBeInTheDocument();

      act(() => { webview.dispatchEvent(new Event('did-navigate')); });
      expect(screen.queryByRole('status')).not.toBeInTheDocument();

      block(7, 'https://idp.test/', 'popupLimit');
      fireEvent.click(screen.getByRole('button', { name: 'Close notice' }));
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });
  })

  describe('site permission question', () => {
    const question = { id: 4, origin: 'https://call.test', topOrigin: 'https://call.test', kinds: ['camera', 'microphone'] } as const;

    function setupQuestion() {
      const answer = jest.fn(async () => undefined);
      const change = jest.fn(async () => undefined);
      const setContextMenuFactory = jest.fn();
      const sut = setupWebpageWidgetSut(fixtureSettings({ url: 'https://x/' }), { mockWidgetApi: { sitePermissions: { answer, change }, setContextMenuFactory } });
      Object.assign(sut.webview, {
        getWebContentsId: jest.fn(() => 7),
        getURL: jest.fn(() => 'https://x/'),
        getTitle: jest.fn(() => ''),
        canGoBack: jest.fn(() => false),
        canGoForward: jest.fn(() => false),
        isLoading: jest.fn(() => false),
        getZoomFactor: jest.fn(() => 1),
        executeJavaScript: jest.fn(async () => undefined),
        insertCSS: jest.fn(async () => 'k'),
        removeInsertedCSS: jest.fn(),
        setAudioMuted: jest.fn(),
        stopFindInPage: jest.fn(),
      });
      const ready = () => act(() => { sut.webview.dispatchEvent(new Event('dom-ready')); });
      return { ...sut, answer, change, setContextMenuFactory, ready };
    }

    beforeEach(() => jest.useFakeTimers());
    afterEach(() => {
      act(() => setWebpagePermissions(7, { question: null, entries: [] }));
      jest.useRealTimers();
    });

    it('shows a question asked before the page was ready, and sends the answer after a moment', () => {
      const { answer, ready } = setupQuestion();
      act(() => {
        setWebpagePermissions(7, { question, entries: [] });
        setWebpagePermissions(8, { question: { ...question, id: 5, origin: 'https://other.test' }, entries: [] });
      });
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      ready();

      expect(screen.getByRole('status')).toHaveTextContent('call.test wants to use your camera and microphone.');
      fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
      expect(answer).not.toHaveBeenCalled();
      act(() => { jest.advanceTimersByTime(500); });
      fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
      expect(answer).toHaveBeenCalledWith(7, 4, 'allow');
      act(() => setWebpagePermissions(8, { question: null, entries: [] }));
    });

    it('waits again before the next question can be answered', () => {
      const { answer, ready } = setupQuestion();
      ready();
      act(() => setWebpagePermissions(7, { question, entries: [] }));
      act(() => { jest.advanceTimersByTime(500); });
      act(() => setWebpagePermissions(7, { question: { ...question, id: 5, kinds: ['location'] }, entries: [] }));

      expect(screen.getByRole('button', { name: 'Block' })).toBeDisabled();
      fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
      expect(answer).toHaveBeenCalledWith(7, 5, 'dismiss');
    });

    it('goes before a blocked-window notice, whose button then waits again', () => {
      const { ready } = setupQuestion();
      ready();
      act(() => { window.dispatchEvent(new CustomEvent(WEBPAGE_WINDOW_BLOCKED_EVENT, { detail: { webContentsId: 7, url: 'zoommtg://zoom.us/', reason: 'scheme' } })); });
      act(() => { jest.advanceTimersByTime(500); });
      act(() => setWebpagePermissions(7, { question, entries: [] }));
      expect(screen.queryByRole('button', { name: 'Open zoommtg: link' })).not.toBeInTheDocument();
      act(() => setWebpagePermissions(7, { question: null, entries: [] }));

      expect(screen.getByRole('button', { name: 'Open zoommtg: link' })).toBeDisabled();
      act(() => { jest.advanceTimersByTime(500); });
      expect(screen.getByRole('button', { name: 'Open zoommtg: link' })).toBeEnabled();
    });

    it('puts the decisions into the context menu and changes them there', async () => {
      const { change, setContextMenuFactory, ready } = setupQuestion();
      ready();
      const entry = { origin: 'https://x', topOrigin: 'https://x', decisions: { camera: 'block' } } as const;
      act(() => setWebpagePermissions(7, { question: null, entries: [entry] }));

      const items = setContextMenuFactory.mock.lastCall?.[0]('', undefined) as MenuItems;
      const camera = items.find(item => item.label === 'Site permissions')?.submenu?.find(item => item.label === 'Camera: blocked');
      await camera?.submenu?.find(item => item.label === 'Allow')?.doAction?.();
      expect(change).toHaveBeenCalledWith(7, entry, 'camera', 'allow');
    });
  })

  describe('find in page', () => {
    function setupFind() {
      const sut = setupWebpageWidgetSut(fixtureSettings({ url: 'https://x/' }));
      Object.assign(sut.webview, {
        getWebContentsId: jest.fn(() => 7),
        getURL: jest.fn(() => 'https://x/'),
        getTitle: jest.fn(() => ''),
        canGoBack: jest.fn(() => false),
        canGoForward: jest.fn(() => false),
        isLoading: jest.fn(() => false),
        getZoomFactor: jest.fn(() => 1),
        executeJavaScript: jest.fn(async () => undefined),
        insertCSS: jest.fn(async () => 'k'),
        removeInsertedCSS: jest.fn(),
        setAudioMuted: jest.fn(),
        findInPage: jest.fn(),
        stopFindInPage: jest.fn(),
      });
      act(() => { sut.webview.dispatchEvent(new Event('dom-ready')); });
      const pressFind = (webContentsId: number) => act(() => {
        window.dispatchEvent(new CustomEvent(WEBPAGE_FIND_EVENT, { detail: { webContentsId } }));
      });
      return { ...sut, pressFind };
    }

    it('opens the find bar of the webview that got the key only', () => {
      const { pressFind } = setupFind();
      pressFind(8);
      expect(screen.queryByRole('textbox', { name: 'Find in page' })).not.toBeInTheDocument();
      pressFind(7);
      expect(screen.getByRole('textbox', { name: 'Find in page' })).toHaveFocus();
    })

    it('goes back to the open find bar and selects its text when the key is pressed in the page again', () => {
      const { pressFind } = setupFind();
      pressFind(7);
      const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Find in page' });
      fireEvent.change(input, { target: { value: 'word' } });
      act(() => input.blur());

      pressFind(7);
      expect(input).toHaveFocus();
      expect([input.selectionStart, input.selectionEnd]).toEqual([0, 4]);
    })
  })

  describe('translate page', () => {
    function setupTranslate(translateTexts: jest.Mock) {
      const updateActionBar = jest.fn();
      const sut = setupWebpageWidgetSut(fixtureSettings({ url: 'https://x/' }), { mockWidgetApi: { updateActionBar, translate: { translateTexts } } });
      let pendingTexts = ['Hello'];
      const executeJavaScript = jest.fn(async (js: string) => {
        if (js === translateCollectJs) {
          const texts = pendingTexts;
          pendingTexts = [];
          return texts;
        }
        return undefined;
      });
      Object.assign(sut.webview, {
        executeJavaScript,
        insertCSS: jest.fn(async () => 'css-key'),
        removeInsertedCSS: jest.fn(),
        setAudioMuted: jest.fn(),
        stopFindInPage: jest.fn(),
        getWebContentsId: jest.fn(() => 1),
        getURL: jest.fn(() => 'https://x/'),
        getTitle: jest.fn(() => ''),
        canGoBack: jest.fn(() => false),
        canGoForward: jest.fn(() => false),
        isLoading: jest.fn(() => false),
        getZoomFactor: jest.fn(() => 1),
      });
      act(() => { sut.webview.dispatchEvent(new Event('dom-ready')); });
      const translateItem = () => {
        type Item = { id: string; title: string; pressed?: boolean; doAction: () => Promise<void> };
        const items = updateActionBar.mock.calls[updateActionBar.mock.calls.length - 1][0] as Item[];
        return items.find(item => item.id === 'TRANSLATE')!;
      };
      const addText = (texts: string[]) => { pendingTexts = texts; };
      return { ...sut, executeJavaScript, translateItem, addText };
    }

    it('translates the page text through the widget API and puts it back on Show original', async () => {
      const translateTexts = jest.fn(async (texts: string[]) => texts.map(t => `KO:${t}`));
      const { executeJavaScript, translateItem } = setupTranslate(translateTexts);
      expect(translateItem().pressed).toBe(false);

      await act(async () => { await translateItem().doAction(); });

      await waitFor(() => expect(executeJavaScript).toHaveBeenCalledWith(translateApplyJs(['KO:Hello'])));
      expect(translateTexts).toHaveBeenCalledWith(['Hello']);
      expect(translateItem().pressed).toBe(true);
      await waitFor(() => expect(screen.queryByText('Translating...')).not.toBeInTheDocument());

      await act(async () => { await translateItem().doAction(); });

      expect(executeJavaScript).toHaveBeenCalledWith(translateRestoreJs);
      expect(translateItem().pressed).toBe(false);
    })

    it('puts the page back and shows a message when the translation service fails', async () => {
      const translateTexts = jest.fn(async () => { throw new Error('429'); });
      const { executeJavaScript, translateItem } = setupTranslate(translateTexts);

      await act(async () => { await translateItem().doAction(); });

      expect(await screen.findByText('Couldn’t translate this page')).toHaveClass('translate-failed');
      expect(executeJavaScript).toHaveBeenCalledWith(translateRestoreJs);
      expect(translateItem().pressed).toBe(false);
    })

    it('translates new text the page reports, and a new page on dom-ready, while translation is on', async () => {
      const translateTexts = jest.fn(async (texts: string[]) => texts.map(t => `KO:${t}`));
      const { webview, translateItem, addText } = setupTranslate(translateTexts);
      await act(async () => { await translateItem().doAction(); });
      await waitFor(() => expect(translateTexts).toHaveBeenCalledTimes(1));

      addText(['Later']);
      act(() => { webview.dispatchEvent(Object.assign(new Event('console-message'), { message: TRANSLATE_MUTATION_MARKER })); });
      await waitFor(() => expect(translateTexts).toHaveBeenLastCalledWith(['Later']));

      addText(['Next page']);
      act(() => { webview.dispatchEvent(new Event('dom-ready')); });
      await waitFor(() => expect(translateTexts).toHaveBeenLastCalledWith(['Next page']));
    })

    it('turns translation off when the webview opens a page on another site', async () => {
      const translateTexts = jest.fn(async (texts: string[]) => texts);
      const { webview, translateItem, addText } = setupTranslate(translateTexts);
      await act(async () => { await translateItem().doAction(); });
      await waitFor(() => expect(translateTexts).toHaveBeenCalledTimes(1));

      (webview as unknown as { getURL: () => string }).getURL = () => 'https://intranet.example/';
      addText(['Private']);
      act(() => { webview.dispatchEvent(new Event('dom-ready')); });
      await act(async () => { await Promise.resolve(); });

      expect(translateTexts).toHaveBeenCalledTimes(1);
      expect(translateItem().pressed).toBe(false);
    })

    it('does not report a failure for a request the user already cancelled', async () => {
      let rejectRequest: (e: Error) => void = () => undefined;
      const translateTexts = jest.fn(() => new Promise<string[]>((_res, rej) => { rejectRequest = rej; }));
      const { translateItem } = setupTranslate(translateTexts);
      await act(async () => { await translateItem().doAction(); });
      await waitFor(() => expect(translateTexts).toHaveBeenCalledTimes(1));

      await act(async () => { await translateItem().doAction(); });
      await act(async () => { rejectRequest(new Error('late')); await Promise.resolve(); });

      expect(screen.queryByText('Couldn’t translate this page')).not.toBeInTheDocument();
      expect(translateItem().pressed).toBe(false);
    })

    it('sends nothing once the webview has moved to another origin during a run', async () => {
      const translateTexts = jest.fn(async (texts: string[]) => texts);
      const { webview, translateItem, executeJavaScript } = setupTranslate(translateTexts);
      executeJavaScript.mockImplementation(async (js: string) => {
        if (js === translateCollectJs) {
          (webview as unknown as { getURL: () => string }).getURL = () => 'https://intranet.example/';
          return ['Secret'];
        }
        return undefined;
      });

      await act(async () => { await translateItem().doAction(); });
      await waitFor(() => expect(executeJavaScript).toHaveBeenCalledWith(translateCollectJs));

      expect(translateTexts).not.toHaveBeenCalled();
    })

    it('reports a failure when the page script fails while the page is not loading', async () => {
      const translateTexts = jest.fn(async (texts: string[]) => texts);
      const { executeJavaScript, translateItem } = setupTranslate(translateTexts);
      executeJavaScript.mockImplementation(async (js: string) => {
        if (js === translateCollectJs) {
          throw new Error('guest crashed');
        }
        return undefined;
      });

      await act(async () => { await translateItem().doAction(); });

      expect(await screen.findByText('Couldn’t translate this page')).toBeInTheDocument();
      expect(translateItem().pressed).toBe(false);
    })

    it('does not retry forever when the service keeps failing while the page keeps changing', async () => {
      const translateTexts = jest.fn(async () => { throw new Error('timeout'); });
      const { webview, translateItem } = setupTranslate(translateTexts);

      await act(async () => {
        await translateItem().doAction();
        webview.dispatchEvent(Object.assign(new Event('console-message'), { message: TRANSLATE_MUTATION_MARKER }));
      });

      expect(await screen.findByText('Couldn’t translate this page')).toBeInTheDocument();
      expect(translateTexts).toHaveBeenCalledTimes(1);
    })

    it('ignores the page signal while translation is off', async () => {
      const translateTexts = jest.fn(async (texts: string[]) => texts);
      const { webview } = setupTranslate(translateTexts);

      act(() => { webview.dispatchEvent(Object.assign(new Event('console-message'), { message: TRANSLATE_MUTATION_MARKER })); });
      await act(async () => { await Promise.resolve(); });

      expect(translateTexts).not.toHaveBeenCalled();
    })
  })

  describe('webview src attribute', () => {
    it('should be as specified by the url setting', () => {
      const testUrl = 'http://127.0.0.1/';
      const { webview } = setupWebpageWidgetSut(fixtureSettings({ url: testUrl }));

      expect(webview).toHaveAttribute('src', testUrl);
    })
    it('should be trimmed', () => {
      const { webview } = setupWebpageWidgetSut(fixtureSettings({ url: '       http://127.0.0.1/      ' }));

      expect(webview).toHaveAttribute('src', 'http://127.0.0.1/');
    })
    it('should be prefixed with the https:// protocol, if url does not have a protocol', () => {
      const { webview } = setupWebpageWidgetSut(fixtureSettings({ url: '127.0.0.1' }));

      expect(webview).toHaveAttribute('src', 'https://127.0.0.1');
    })
    it('should be empty, if url is invalid after prefixing with the https://', () => {
      const { webview } = setupWebpageWidgetSut(fixtureSettings({ url: ':' }));

      expect(webview).not.toHaveAttribute('src');
    })
  })
  describe('webview partition attribute', () => {
    const projectId = 'PROJECT-ID';
    const workflowId = 'WORKFLOW-ID';
    const widgetId = 'WIDGET-ID';
    it.each<[string, SettingsSessionScope, SettingsSessionPersist, EntityId, WidgetEnv]>([
      ['persist:app', 'app', 'persist', widgetId, { area: 'shelf' }],
      ['persist:shlf', 'prj', 'persist', widgetId, { area: 'shelf' }],
      ['persist:shlf', 'wfl', 'persist', widgetId, { area: 'shelf' }],
      [`persist:wgt:${widgetId}`, 'wgt', 'persist', widgetId, { area: 'shelf' }],

      ['persist:app', 'app', 'persist', widgetId, { area: 'workflow', projectId, workflowId }],
      [`persist:prj:${projectId}`, 'prj', 'persist', widgetId, { area: 'workflow', projectId, workflowId }],
      [`persist:wfl:${workflowId}`, 'wfl', 'persist', widgetId, { area: 'workflow', projectId, workflowId }],
      [`persist:wgt:${widgetId}`, 'wgt', 'persist', widgetId, { area: 'workflow', projectId, workflowId }],

      ['app', 'app', 'temp', widgetId, { area: 'shelf' }],
      ['shlf', 'prj', 'temp', widgetId, { area: 'shelf' }],
      ['shlf', 'wfl', 'temp', widgetId, { area: 'shelf' }],
      [`wgt:${widgetId}`, 'wgt', 'temp', widgetId, { area: 'shelf' }],

      ['app', 'app', 'temp', widgetId, { area: 'workflow', projectId, workflowId }],
      [`prj:${projectId}`, 'prj', 'temp', widgetId, { area: 'workflow', projectId, workflowId }],
      [`wfl:${workflowId}`, 'wfl', 'temp', widgetId, { area: 'workflow', projectId, workflowId }],
      [`wgt:${widgetId}`, 'wgt', 'temp', widgetId, { area: 'workflow', projectId, workflowId }],
    ])(
      'should be "%s" when the sessionScope/sessionPersist settings are "%s"/"%s", widgetId is "%s", env is "%o"',
      (expectedPartition, sessionScope, sessionPersist, widgetId, env) => {
        const { webview } = setupWebpageWidgetSut(fixtureSettings({ sessionScope, sessionPersist }), { env, widgetId });
        expect(webview).toHaveAttribute('partition', expectedPartition);
      }
    )
  })

  describe('tabs', () => {
    type HeaderTabs = {
      tabs: Array<{ label: string; title?: string; icon?: string; loading?: boolean; audioIcon?: string }>;
      active: number;
      onSelect: (i: number) => void;
    } | null;
    const lastHeaderTabs = (mock: jest.Mock): HeaderTabs => mock.mock.calls[mock.mock.calls.length - 1][0];

    it('should publish no header tabs, only a +, when tabs setting is empty', () => {
      const setHeaderTabs = jest.fn();
      setupWebpageWidgetSut(fixtureSettings({ url: 'https://a/', tabs: [] }), { mockWidgetApi: { setHeaderTabs } });

      expect(lastHeaderTabs(setHeaderTabs)).toMatchObject({ tabs: [], addTitle: 'New Tab', addHint: expect.stringContaining('+V'), onAdd: expect.any(Function) });
    })
    it('should publish header tabs and render one webview per url when tabs are set', () => {
      const setHeaderTabs = jest.fn();
      const { comp } = setupWebpageWidgetSut(
        fixtureSettings({ url: 'https://a/', tabs: [{ url: 'https://b/', name: '' }, { url: 'https://c/', name: '' }] }),
        { mockWidgetApi: { setHeaderTabs } }
      );

      expect(lastHeaderTabs(setHeaderTabs)?.tabs.length).toBe(3);
      expect(lastHeaderTabs(setHeaderTabs)?.active).toBe(0);
      expect(comp.container.getElementsByTagName('webview').length).toBe(3);
    })
    it('should render a webview without header tabs when url is empty and tabs has a single url', () => {
      const setHeaderTabs = jest.fn();
      const { comp } = setupWebpageWidgetSut(fixtureSettings({ url: '', tabs: [{ url: 'https://b/', name: '' }] }), { mockWidgetApi: { setHeaderTabs } });

      expect(lastHeaderTabs(setHeaderTabs)).toMatchObject({ tabs: [], addTitle: 'New Tab', onAdd: expect.any(Function) });
      expect(comp.container.getElementsByTagName('webview')[0]).toHaveAttribute('src', 'https://b/');
    })
    it('should show the first tab initially and switch panes on select, keeping inactive webviews mounted', () => {
      const setHeaderTabs = jest.fn();
      const { comp } = setupWebpageWidgetSut(fixtureSettings({ url: 'https://a/', tabs: [{ url: 'https://b/', name: '' }] }), { mockWidgetApi: { setHeaderTabs } });
      const panes = () => Array.from(comp.container.getElementsByTagName('webview')).map(wv => wv.parentElement as HTMLElement);

      expect(lastHeaderTabs(setHeaderTabs)?.active).toBe(0);
      expect(panes()[0]).not.toHaveStyle({ visibility: 'hidden' });
      expect(panes()[0]).not.toHaveAttribute('inert');
      expect(panes()[1]).toHaveStyle({ visibility: 'hidden' });
      expect(panes()[1]).toHaveAttribute('inert');

      const secondWebview = comp.container.getElementsByTagName('webview')[1];
      act(() => lastHeaderTabs(setHeaderTabs)?.onSelect(1));

      expect(lastHeaderTabs(setHeaderTabs)?.active).toBe(1);
      expect(panes()[1]).not.toHaveStyle({ visibility: 'hidden' });
      expect(panes()[0]).toHaveStyle({ visibility: 'hidden' });
      expect(comp.container.getElementsByTagName('webview')[1]).toBe(secondWebview);
    })
    it('takes the focus out of the page of a tab that gets hidden', () => {
      const setHeaderTabs = jest.fn();
      const { webview } = setupWebpageWidgetSut(fixtureSettings({ url: 'https://a/', tabs: [{ url: 'https://b/', name: '' }] }), { mockWidgetApi: { setHeaderTabs } });
      act(() => (webview as unknown as HTMLElement).focus());
      expect(webview).toHaveFocus();

      act(() => lastHeaderTabs(setHeaderTabs)?.onSelect(1));
      expect(document.body).toHaveFocus();
    })
    it('should keep the open page when a second tab is added to a widget with one', () => {
      const { comp, setSettings } = setupWebpageWidgetSut(fixtureSettings({ url: 'https://a/' }));
      const first = comp.container.getElementsByTagName('webview')[0];

      setSettings(fixtureSettings({ url: 'https://new/' }));
      setSettings(fixtureSettings({ url: 'https://new/', tabs: [{ url: 'https://a/', name: '' }] }));

      const webviews = comp.container.getElementsByTagName('webview');
      expect(webviews).toHaveLength(2);
      expect(webviews[0]).toBe(first);
      expect(webviews[1]).toHaveAttribute('src', 'https://a/');
    })
    it('should keep the page title in the header when the url is only written differently', () => {
      const setDynamicTitle = jest.fn();
      const { webview, setSettings } = setupWebpageWidgetSut(fixtureSettings({ url: 'a.com' }), { mockWidgetApi: { setDynamicTitle } });
      Object.assign(webview, { getURL: () => 'https://a.com/', getTitle: () => 'A' });
      act(() => { webview.dispatchEvent(new Event('page-title-updated')); });
      expect(setDynamicTitle.mock.lastCall).toEqual(['A — https://a.com/']);
      setDynamicTitle.mockClear();

      setSettings(fixtureSettings({ url: 'https://a.com' }));

      expect(setDynamicTitle).not.toHaveBeenCalled();
    })
    it('should add the open page as the last tab, say so, and stay on the page', () => {
      jest.useFakeTimers();
      const updateActionBar = jest.fn();
      const setHeaderTabs = jest.fn();
      let settings = fixtureSettings({ url: 'https://a/', tabs: [{ url: 'https://b/', name: 'B' }] });
      const updateSettings = jest.fn(update => { settings = update(settings); });
      const { webview } = setupWebpageWidgetSut(settings, { mockWidgetApi: { updateActionBar, setHeaderTabs, updateSettings } });
      Object.assign(webview, {
        getURL: () => 'https://a/found',
        canGoBack: () => false,
        canGoForward: () => false,
        setAudioMuted: jest.fn(),
        stopFindInPage: jest.fn(),
        insertCSS: jest.fn(async () => 'key'),
        executeJavaScript: jest.fn(async () => undefined),
      });
      act(() => { webview.dispatchEvent(new Event('dom-ready')); });

      const lastItems: ActionBarItem[] = updateActionBar.mock.calls[updateActionBar.mock.calls.length - 1][0];
      act(() => { lastItems.find(({ id }) => id === 'ADD-TAB')?.doAction(); });

      expect(settings.tabs).toEqual([{ url: 'https://b/', name: 'B' }, { url: 'https://a/found', name: '', titleMode: 'page' }]);
      expect(lastHeaderTabs(setHeaderTabs)?.active).toBe(0);
      expect(screen.getByText('Added as the last fixed tab')).toBeInTheDocument();
      act(() => { jest.advanceTimersByTime(2000); });
      expect(screen.queryByText('Added as the last fixed tab')).not.toBeInTheDocument();
      jest.useRealTimers();
    })
    it('should stay on the page when a tab is added and a higher tab was active before', async () => {
      const setHeaderTabs = jest.fn();
      const updateActionBar = jest.fn();
      let settings = fixtureSettings({ url: 'https://a/' });
      const updateSettings = jest.fn(update => { settings = update(settings); });
      const setJson = jest.fn(async () => undefined);
      const { webview, setSettings } = setupWebpageWidgetSut(settings, {
        mockWidgetApi: { setHeaderTabs, updateActionBar, updateSettings, dataStorage: { getJson: async () => 3, setJson } }
      });
      await act(async () => undefined);
      Object.assign(webview, {
        getURL: () => 'https://a/found',
        canGoBack: () => false,
        canGoForward: () => false,
        setAudioMuted: jest.fn(),
        stopFindInPage: jest.fn(),
        insertCSS: jest.fn(async () => 'key'),
        executeJavaScript: jest.fn(async () => undefined),
      });
      act(() => { webview.dispatchEvent(new Event('dom-ready')); });

      act(() => { updateActionBar.mock.lastCall[0].find(({ id }: ActionBarItem) => id === 'ADD-TAB').doAction(); });
      setSettings(settings);

      expect(lastHeaderTabs(setHeaderTabs)?.tabs).toHaveLength(2);
      expect(lastHeaderTabs(setHeaderTabs)?.active).toBe(0);
      expect(setJson).toHaveBeenLastCalledWith('activeTab', 0);
    })
    describe('temporary tabs', () => {
      afterEach(() => forgetTempTabs('WIDGET-ID'));

      function setupTemp(override: Partial<Settings> = {}, startPage = '') {
        const setHeaderTabs = jest.fn();
        const updateActionBar = jest.fn();
        const setContextMenuFactory = jest.fn();
        const setUnread = jest.fn();
        const setJson = jest.fn(async () => undefined);
        let settings = fixtureSettings({ url: 'https://a/', openLinksInTab: true, ...override });
        const applied = { settings: (_settings: Settings): void => undefined };
        const updateSettings = jest.fn(update => {
          settings = update(settings);
          applied.settings(settings);
        });
        const exposeApi = jest.fn();
        const ai = { send: jest.fn(), stop: jest.fn(), answer: jest.fn(), tabOpened: jest.fn(), reload: jest.fn(), close: jest.fn() };
        const sut = setupWebpageWidgetSut(settings, {
          mockWidgetApi: {
            exposeApi, setHeaderTabs, updateActionBar, setContextMenuFactory, setUnread, updateSettings, ai, getNewTabUrl: () => startPage,
            dataStorage: { getJson: async () => undefined, setJson }
          }
        });
        applied.settings = sut.setSettings;
        const webviews = () => Array.from(sut.comp.container.getElementsByTagName('webview'));
        const load = (idx: number, url: string, title = url) => {
          const el = webviews()[idx];
          Object.assign(el, {
            getWebContentsId: () => idx + 1,
            getURL: () => url,
            getTitle: () => title,
            isLoading: () => false,
            reload: jest.fn(),
            canGoBack: () => false,
            canGoForward: () => false,
            getZoomFactor: () => 1,
            setAudioMuted: jest.fn(),
            stopFindInPage: jest.fn(),
            insertCSS: jest.fn(async () => 'key'),
            removeInsertedCSS: jest.fn(async () => undefined),
            executeJavaScript: jest.fn(async () => undefined),
          });
          act(() => {
            el.dispatchEvent(new Event('dom-ready'));
            el.dispatchEvent(new Event('did-navigate'));
          });
          return el;
        };
        const link = (idx: number, url: string, background = false) => {
          const e = new CustomEvent(WEBPAGE_NEW_TAB_EVENT, { detail: { webContentsId: idx + 1, url, background }, cancelable: true });
          act(() => { window.dispatchEvent(e); });
          return e.defaultPrevented;
        };
        const header = () => {
          const tabs = setHeaderTabs.mock.lastCall[0];
          return tabs && tabs.tabs.length > 0 && {
            ...tabs,
            urls: tabs.tabs.map((tab: { title: string }) => tab.title),
            closable: tabs.tabs.map((tab: { closable: boolean }) => tab.closable)
          };
        };
        const add = () => act(() => { setHeaderTabs.mock.lastCall[0].onAdd(); });
        const enabledActions = () => updateActionBar.mock.lastCall[0].filter((action: ActionBarItem) => action.enabled).map(({ id }: ActionBarItem) => id);
        const homeEnabled = () => updateActionBar.mock.lastCall[0].find(({ id }: ActionBarItem) => id === 'HOME').enabled;
        const addFixed = () => {
          act(() => { updateActionBar.mock.lastCall[0].find(({ id }: ActionBarItem) => id === 'ADD-TAB').doAction(); });
        };
        const menu = (idx: number): MenuItem[] => header().menuOf(idx);
        const item = (idx: number, label: string) => {
          const items = menu(idx);
          return [...items, ...items.flatMap(({ submenu }) => submenu ?? [])].find(it => it.label === label);
        };
        const pick = (idx: number, label: string) => act(async () => { await item(idx, label)?.doAction?.(); });
        const pageMenu = (): MenuItem[] => setContextMenuFactory.mock.lastCall[0]('', undefined);
        const pageMenuLabels = () => pageMenu().map(({ label }) => label);
        const unread = () => sumUnread(setUnread.mock.lastCall[0]);
        const tellPermissions = (idx: number, news: Partial<WebpagePermissions>) =>
          act(() => setWebpagePermissions(idx + 1, { question: null, entries: [], ...news }));
        const getSettings = () => settings;
        const views = { webviews, load, link, header, add, enabledActions, homeEnabled, menu, item, pick, pageMenu, pageMenuLabels, unread };
        return { ...sut, ...views, tellPermissions, addFixed, setUnread, getSettings, setJson, exposeApi, ai, container: sut.comp.container };
      }

      it('opens a new-tab link after the fixed tabs, and closing it goes back to the tab it came from', () => {
        const { load, link, header, webviews, getSettings } = setupTemp({ tabs: [{ url: 'https://b/', name: '' }] });
        const first = load(0, 'https://a/');

        expect(link(0, 'https://x/')).toBe(true);

        expect(header()).toMatchObject({ urls: ['https://a/', 'https://b/', 'https://x/'], closable: [false, false, true], active: 2 });
        expect(webviews()[2]).toHaveAttribute('partition', first.getAttribute('partition'));
        act(() => header().onClose(2));
        expect(header()).toMatchObject({ urls: ['https://a/', 'https://b/'], active: 0 });
        expect(webviews()[0]).toBe(first);
        expect(getSettings().tabs).toHaveLength(1);
      })

      describe('of the AI', () => {
        beforeEach(() => openAiPanel('WIDGET-ID', false));
        afterEach(() => forgetAiChat('WIDGET-ID'));
        const news = (event: AiEvent) => act(() => applyAiEvent('WIDGET-ID', event));

        const say = (container: HTMLElement, text: string) => {
          const input = container.querySelector('textarea') as Element;
          fireEvent.change(input, { target: { value: text } });
          fireEvent.keyDown(input, { key: 'Enter' });
        };

        it('opens another tab behind the page of the user in the same login session, and says which page it is', () => {
          const { load, header, webviews, ai } = setupTemp();
          const first = load(0, 'https://a/');
          act(() => sayToAi('WIDGET-ID', 'go', () => undefined));
          news({ type: 'openTab', requestId: 4, openerId: 1 });
          expect(header()).toMatchObject({ active: 0, closable: [false, true] });
          expect(webviews()[1]).toHaveAttribute('partition', first.getAttribute('partition'));
          expect(ai.tabOpened).not.toHaveBeenCalled();
          load(1, 'about:blank');
          load(1, 'https://a/work');
          expect(ai.tabOpened.mock.calls).toEqual([[4, 2]]);
        });

        it('takes the login session of the tab it works in, not of the one that is shown', () => {
          const { load, webviews } = setupTemp({ tabs: [{ url: 'https://a/', name: '' }] });
          load(0, 'https://a/');
          const second = load(1, 'https://a/');
          news({ type: 'openTab', requestId: 4, openerId: 2 });
          expect(webviews()[2]).toHaveAttribute('partition', second.getAttribute('partition'));
        });

        it('closes a tab when the AI is done with it, and tells when there is no room', () => {
          const { load, header, link, ai } = setupTemp();
          load(0, 'https://a/');
          news({ type: 'openTab', requestId: 1, openerId: 1 });
          load(1, 'https://a/work');
          news({ type: 'closeTab', guestId: 2 });
          expect(header()).toBe(false);
          for (let i = 0; i < 100 && link(0, `https://x/${i}`, true);) {
            i++;
          }
          news({ type: 'openTab', requestId: 2, openerId: 1 });
          expect(ai.tabOpened).toHaveBeenLastCalledWith(2, null);
        });

        it('sends a message with the tab that is shown, and leaves its page where it is', () => {
          const { load, link, webviews, ai, container } = setupTemp();
          const first = load(0, 'https://a/deep');
          act(() => openAiPanel('WIDGET-ID', true));
          expect(webviews()[0]).toBe(first);
          say(container, 'go');
          expect(ai.send).toHaveBeenLastCalledWith('go', 1);
          news({ type: 'done' });
          link(0, 'https://x/');
          load(1, 'https://x/');
          say(container, 'and here');
          expect(ai.send).toHaveBeenLastCalledWith('and here', 2);
        });

        it('shows which tab the AI works in, takes the keys and the mouse off it, and gives it back on Stop', () => {
          const { load, link, header, webviews, ai, comp } = setupTemp();
          const paneOf = (idx: number) => webviews()[idx].parentElement as HTMLElement;
          load(0, 'https://a/');
          link(0, 'https://x/', true);
          load(1, 'https://x/');
          news({ type: 'works', guestIds: [1] });
          expect(header().tabs.map((tab: { badge?: { text: string } }) => tab.badge?.text)).toEqual(['AI', undefined]);
          expect(webviews()[0]).toHaveAttribute('inert');
          expect(paneOf(0)).not.toHaveAttribute('inert');
          expect(comp.getByText('The AI is working in this tab')).toBeInTheDocument();

          act(() => header().onSelect(1));
          expect(comp.queryByText('The AI is working in this tab')).not.toBeInTheDocument();
          expect(paneOf(0)).toHaveStyle({ visibility: 'visible' });
          expect(paneOf(1)).not.toHaveAttribute('inert');

          act(() => header().onSelect(0));
          fireEvent.click(comp.getByText('Stop and take over'));
          expect(ai.stop).toHaveBeenCalledTimes(1);
          expect(comp.getByText('Stopping…')).toBeDisabled();
          news({ type: 'works', guestIds: [] });
          expect(webviews()[0]).not.toHaveAttribute('inert');
          expect(header().tabs[0].badge).toBeUndefined();
        });

        it('loads the page again only when the user presses the button after a refusal', () => {
          const { load, ai, comp } = setupTemp();
          load(0, 'https://a/');
          act(() => openAiPanel('WIDGET-ID', true));
          news({ type: 'notSent', guestId: 1 });
          expect(ai.reload).not.toHaveBeenCalled();
          fireEvent.click(comp.getByText('Load the page again'));
          expect(ai.reload).toHaveBeenCalledWith(1);
        });
      })

      describe('+', () => {
        it('opens an empty tab with the login of the shown one, also for a widget with one tab, and leaves the page as it is', () => {
          const { load, header, webviews, add } = setupTemp();
          const first = load(0, 'https://a/deep');
          add();
          expect(header()).toMatchObject({ urls: ['https://a/', 'New Tab'], closable: [false, true], active: 1 });
          expect(header().tabs[1].label).toBe('New Tab');
          expect(webviews()[0]).toBe(first);
          expect(webviews()[1]).toHaveAttribute('src', 'about:blank');
          expect(webviews()[1]).toHaveAttribute('partition', first.getAttribute('partition'));

          act(() => header().onClose(1));
          expect(header()).toBe(false);
          expect(webviews()).toEqual([first]);
        })

        it.each([['https://start.test/', 'https://start.test/'], [' start.test ', 'https://start.test'], ['javascript:alert(1)', 'about:blank'], ['   ', 'about:blank']])('opens the start page %j as %s', (startPage, src) => {
            const { load, webviews, add } = setupTemp({}, startPage);
            load(0, 'https://a/');
            add();
            expect(webviews()[1]).toHaveAttribute('src', src);
          })

        it('has nothing to copy, open elsewhere or keep in an empty tab, until a page is there', () => {
          const { load, enabledActions, pageMenu, item, webviews, add } = setupTemp();
          load(0, 'https://a/');
          add();
          load(1, 'about:blank', '');
          const pageActions = ['TRANSLATE', 'ADD-TAB', 'COPY-URL', 'OPEN-IN-BROWSER'];
          expect(enabledActions().filter((id: string) => pageActions.includes(id))).toEqual([]);
          const enabledIn = (label: string) => pageMenu().find(it => it.label === label)?.enabled;
          expect(['Copy current address', 'Open in web browser', 'Save as…', 'Print…'].map(enabledIn)).toEqual([false, false, false, false]);
          expect(item(1, 'Keep as a fixed tab')).toMatchObject({ enabled: false });
          expect(item(1, 'Open this page in a temporary tab')).toMatchObject({ enabled: false });
          expect(webviews()[1].parentElement).toHaveClass('tab-pane-blank');

          load(1, 'https://b/');
          expect(enabledActions()).toEqual(expect.arrayContaining(pageActions));
          expect(webviews()[1].parentElement).not.toHaveClass('tab-pane-blank');
        })

        const paste = (text: string) => {
          const e = Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData: { getData: () => text } });
          act(() => { document.body.dispatchEvent(e); });
          return e.defaultPrevented;
        };
        const panes = (webviews: () => Element[]) => webviews().map(el => el.parentElement as HTMLElement);

        it('opens the pasted address in the empty tab, at once and in its place, as a link would', () => {
          const { load, header, webviews, add, homeEnabled } = setupTemp();
          const first = load(0, 'https://a/');
          add();
          add();
          act(() => header().onSelect(1));
          expect(panes(webviews)[1]).toHaveFocus();
          expect(paste('b.test/x')).toBe(true);

          expect(header()).toMatchObject({ urls: ['https://a/', 'https://b.test/x', 'New Tab'], closable: [false, true, true], active: 1 });
          const opened = webviews().find(el => el.getAttribute('src') === 'https://b.test/x');
          expect(opened).toHaveAttribute('partition', first.getAttribute('partition'));
          expect(opened).toHaveFocus();
          expect(paste('c.test')).toBe(false);
          load(webviews().indexOf(opened as Electron.WebviewTag), 'https://b.test/x');
          expect(homeEnabled()).toBe(false);

          act(() => header().onClose(2));
          expect(header()).toMatchObject({ urls: ['https://a/', 'https://b.test/x'], active: 1 });
        })

        it('goes back to the opened tab when a tab that came from the empty one is closed', () => {
          const { load, header, webviews, add } = setupTemp({ tabs: [{ url: 'https://z/', name: '' }] });
          load(0, 'https://a/');
          add();
          add();
          add();
          act(() => header().onSelect(2));
          paste('https://b.test/');
          act(() => header().onSelect(3));
          act(() => header().onClose(3));
          expect(header()).toMatchObject({ urls: ['https://a/', 'https://z/', 'https://b.test/', 'New Tab'], active: 2 });
          expect(webviews()).toHaveLength(4);
        })

        it('keeps the keys in the empty tab, and gives them to the page when there is one', () => {
          const { load, header, webviews, add } = setupTemp();
          load(0, 'https://a/');
          add();
          const pane = panes(webviews)[1];
          expect(pane).toHaveAttribute('tabindex', '0');
          expect(webviews()[1]).toHaveAttribute('inert');
          expect(pane).not.toHaveAttribute('inert');

          const page = load(1, 'about:blank', '');
          const history = { canGoBack: () => true, goBack: jest.fn(), goForward: jest.fn() };
          Object.assign(page, history);
          fireEvent.keyDown(pane, { key: 'ArrowLeft', altKey: true });
          fireEvent.keyDown(pane, { key: 'ArrowRight', altKey: true });
          fireEvent.keyDown(pane, { key: 'ArrowLeft' });
          expect(history.goBack).toHaveBeenCalledTimes(1);
          expect(history.goForward).not.toHaveBeenCalled();

          load(1, 'https://b/');
          expect(pane).not.toHaveAttribute('tabindex');
          expect(webviews()[1]).not.toHaveAttribute('inert');
          expect(webviews()[1]).toHaveFocus();
          expect(paste('https://c/')).toBe(false);
          load(1, 'about:blank', '');
          expect(pane).toHaveFocus();
          expect(header().active).toBe(1);
        })

        it('takes the paste in the empty tab that is shown after another one was closed', () => {
          const { load, header, webviews, add } = setupTemp();
          load(0, 'https://a/');
          add();
          add();
          act(() => header().onClose(2));
          expect(panes(webviews)[1]).toHaveFocus();
          act(() => (document.activeElement as HTMLElement).blur());
          act(() => header().onClose(1));
          expect(document.body).toHaveFocus();
        })

        it('keeps what the user chose for the empty tab: no sound, no unread badge', async () => {
          const { load, header, webviews, add, pick, item, pageMenu } = setupTemp();
          load(0, 'https://a/');
          add();
          load(1, 'about:blank', '');
          await pick(1, 'Mute tab');
          await pick(1, 'Unread badge');
          paste('https://b.test/');
          const page = load(1, 'https://b.test/');
          expect(page).toHaveAttribute('src', 'https://b.test/');
          expect((page as Electron.WebviewTag).setAudioMuted).toHaveBeenLastCalledWith(true);
          expect(item(1, 'Unmute tab')).toBeDefined();
          expect(item(1, 'Unread badge')).toMatchObject({ checked: false });
          expect(header().tabs[1].audioIcon).toBeDefined();
          expect(webviews()).toHaveLength(2);

          await pick(1, 'Unmute tab');
          act(() => header().onClose(1));
          await act(async () => { await pageMenu().find(({ label }) => label === 'Reopen closed temporary tab')?.doAction?.(); });
          const reopened = load(1, 'https://b.test/') as Electron.WebviewTag;
          expect(reopened.setAudioMuted).toHaveBeenLastCalledWith(false);
        })

        it('has the unread badge on for a site pasted in a new empty tab, whatever another empty tab has', async () => {
          const { load, header, webviews, add, pick, item } = setupTemp();
          load(0, 'https://a/');
          add();
          await pick(1, 'Unread badge');
          add();
          expect(item(1, 'Unread badge')).toMatchObject({ checked: false });
          paste('https://b.test/');
          expect(item(2, 'Unread badge')).toMatchObject({ checked: true });
          expect(webviews()).toHaveLength(3);
          expect(header().active).toBe(2);
        })

        it('gives the focus to the page once, and does not take it from the AI panel later', () => {
          openAiPanel('WIDGET-ID', true);
          const { load, webviews, add, container } = setupTemp();
          load(0, 'https://a/');
          add();
          load(1, 'about:blank', '');
          act(() => panes(webviews)[1].focus());
          load(1, 'https://b/');
          expect(webviews()[1]).toHaveFocus();
          const input = container.querySelector('textarea') as HTMLElement;
          act(() => input.focus());
          act(() => applyAiEvent('WIDGET-ID', { type: 'works', guestIds: [2] }));
          act(() => applyAiEvent('WIDGET-ID', { type: 'works', guestIds: [] }));
          expect(input).toHaveFocus();
          act(() => input.blur());
          act(() => applyAiEvent('WIDGET-ID', { type: 'works', guestIds: [2] }));
          act(() => applyAiEvent('WIDGET-ID', { type: 'works', guestIds: [] }));
          expect(document.body).toHaveFocus();
          forgetAiChat('WIDGET-ID');
        })

        it('closes the empty tab with Delete, as its tab in the header does', () => {
          const { load, header, webviews, add } = setupTemp();
          load(0, 'https://a/');
          add();
          fireEvent.keyDown(panes(webviews)[1], { key: 'Delete', shiftKey: true });
          expect(header().active).toBe(1);
          fireEvent.keyDown(panes(webviews)[1], { key: 'Delete' });
          expect(header()).toBe(false);
        })

        it('does not move the focus for a start page, nor for a tab with a page', () => {
          const { load, header, add } = setupTemp({ tabs: [{ url: 'https://b/', name: '' }] }, 'https://start.test/');
          load(0, 'https://a/');
          add();
          act(() => header().onSelect(1));
          expect(document.body).toHaveFocus();
          expect(paste('https://c/')).toBe(false);
        })

        it('does not open the pasted address while the AI works in the empty tab', () => {
          openAiPanel('WIDGET-ID', false);
          const { load, header, webviews, add } = setupTemp();
          load(0, 'https://a/');
          add();
          load(1, 'about:blank', '');
          const tellAi = (event: AiEvent) => act(() => applyAiEvent('WIDGET-ID', event));
          tellAi({ type: 'works', guestIds: [2] });
          expect(panes(webviews)[1]).not.toHaveAttribute('tabindex');
          act(() => header().onSelect(1));
          expect(paste('https://c/')).toBe(false);
          expect(header().urls).toEqual(['https://a/', 'New Tab']);
          forgetAiChat('WIDGET-ID');
        })

        it('does not bring back an empty tab that was closed', () => {
          const { load, header, pageMenuLabels, add } = setupTemp();
          load(0, 'https://a/');
          add();
          act(() => header().onClose(1));
          expect(pageMenuLabels()).not.toContain('Reopen closed temporary tab');
        })
      })

      it('stays on the page for a middle-click, and leaves the link to the web browser when the setting is off', () => {
        const { load, link, header } = setupTemp();
        load(0, 'https://a/');
        expect(link(0, 'https://x/', true)).toBe(true);
        expect(header()).toMatchObject({ urls: ['https://a/', 'https://x/'], active: 0 });
        forgetTempTabs('WIDGET-ID');

        const off = setupTemp({ openLinksInTab: false });
        off.load(0, 'https://a/');
        expect(off.link(4, 'https://x/')).toBe(false);
        expect(off.header()).toBe(false);
      })

      it('opens the page of a tab once more from its menu, and does not close a fixed tab', async () => {
        const { load, header, pick } = setupTemp({ tabs: [{ url: 'https://b/', name: '' }] });
        load(0, 'https://a/deep');

        await pick(0, 'Open this page in a temporary tab');
        expect(header()).toMatchObject({ urls: ['https://a/', 'https://b/', 'https://a/deep'], active: 2 });
        act(() => header().onClose(1));
        expect(header().urls).toHaveLength(3);
      })

      it('opens the page once more from the page menu, for a widget with one tab', async () => {
        const { load, header, pageMenu, pageMenuLabels } = setupTemp();
        load(0, 'https://a/deep');

        await act(async () => { await pageMenu().find(({ label }) => label === 'Open this page in a temporary tab')?.doAction?.(); });
        expect(header()).toMatchObject({ urls: ['https://a/', 'https://a/deep'], active: 1 });
        expect(pageMenuLabels()).not.toContain('Open this page in a temporary tab');
      })

      it('makes a temporary tab fixed without loading its page again', () => {
        const { load, link, header, webviews, addFixed, getSettings, setJson } = setupTemp();
        load(0, 'https://a/');
        link(0, 'https://x/');
        link(0, 'https://y/', true);
        const temp = load(1, 'https://x/read');

        addFixed();

        expect(getSettings().tabs).toEqual([{ url: 'https://x/read', name: '', titleMode: 'page' }]);
        expect(header()).toMatchObject({ urls: ['https://a/', 'https://x/read', 'https://y/'], closable: [false, false, true], active: 1 });
        expect(webviews()[1]).toBe(temp);
        expect(temp).toHaveAttribute('src', 'https://x/');
        expect(setJson).toHaveBeenLastCalledWith('activeTab', 1);
      })

      it('loads the fixed page, not the first page of the temporary tab, after a restart of the webviews', () => {
        const { load, link, addFixed, webviews, getSettings, setSettings } = setupTemp();
        load(0, 'https://a/');
        link(0, 'https://x/');
        load(1, 'https://x/read');
        addFixed();

        setSettings({ ...getSettings(), userAgent: 'other' });

        expect(webviews()[1]).toHaveAttribute('src', 'https://x/read');
      })

      it('keeps the login session of the tab it was opened from when it is made fixed', () => {
        const { load, link, addFixed, webviews, getSettings } = setupTemp({ tabs: [{ url: 'https://a/', name: 'Second account' }] });
        load(0, 'https://a/');
        const second = load(1, 'https://a/');
        link(1, 'https://x/');
        const temp = load(2, 'https://x/');
        expect(temp).toHaveAttribute('partition', second.getAttribute('partition'));

        addFixed();

        expect(getSettings().tabs[1]).toEqual({ url: 'https://x/', name: '', titleMode: 'page', dup: 1 });
        expect(webviews()[2]).toBe(temp);
      })

      it('opens at most 20, also when a page asks for many at once', () => {
        const { load, header } = setupTemp();
        load(0, 'https://a/');
        const events = Array.from({ length: 25 }, (_, i) => new CustomEvent(WEBPAGE_NEW_TAB_EVENT, {
          detail: { webContentsId: 1, url: `https://x/${i}`, background: true }, cancelable: true
        }));

        act(() => events.forEach(e => window.dispatchEvent(e)));

        expect(events.filter(e => e.defaultPrevented)).toHaveLength(20);
        expect(header().urls).toHaveLength(21);
        expect(header().onAdd).toBeUndefined();
      })

      it('lets another widget open a page in the last fixed tab while a temporary one is shown', () => {
        const { load, link, header, exposeApi } = setupTemp({ tabs: [{ url: 'https://b/', name: '' }] });
        const first = load(0, 'https://a/');
        Object.assign(first, { loadURL: jest.fn(async () => undefined) });
        link(0, 'https://x/');
        const api = exposeApi.mock.lastCall[0];
        expect(api.getUrl()).toBe('https://a/');

        act(() => api.openUrl('https://a/?q=1'));

        expect(header().active).toBe(0);
        expect((first as unknown as Electron.WebviewTag).loadURL).toHaveBeenCalledWith('https://a/?q=1');
      })

      it('comes back with the page it showed after the widget was unmounted, until the widget is deleted', () => {
        const before = setupTemp();
        before.load(0, 'https://a/');
        before.link(0, 'https://x/');
        before.load(1, 'https://x/read');
        before.comp.unmount();

        const after = setupTemp();
        expect(after.header()).toMatchObject({ urls: ['https://a/', 'https://x/read'], active: 1 });
        expect(after.webviews()[1]).toHaveAttribute('src', 'https://x/read');
        after.load(1, 'https://x/read');
        expect(after.homeEnabled()).toBe(true);
        after.comp.unmount();

        widgetType.onDeleted?.('WIDGET-ID');
        expect(setupTemp().header()).toBe(false);
      })

      describe('site permissions of a tab', () => {
        const question = { id: 3, origin: 'https://b', topOrigin: 'https://b', kinds: ['camera'] } as const;
        const entry = { origin: 'https://b', topOrigin: 'https://b', decisions: { camera: 'block' } } as const;
        const labels = (items: readonly MenuItem[]) => items.map(({ label, type }) => label ?? type);
        afterEach(() => act(() => [1, 2, 3].forEach(id => setWebpagePermissions(id, { question: null, entries: [] }))));

        it('marks a tab that waits for an answer while it is not shown, before its unread count, and does not count it as unread', () => {
          const { load, header, tellPermissions, unread } = setupTemp({ tabs: [{ url: 'https://b/', name: '', titleMode: 'icon' }] });
          load(0, 'https://a/');
          load(1, 'https://b/', '(3) Chat');
          expect(header().tabs[1].badge).toMatchObject({ text: '3' });

          tellPermissions(1, { question });

          expect(header().tabs[1]).toMatchObject({
            badge: { text: '?', label: 'Waiting for your answer', urgent: false }, title: 'https://b/\nb wants to use your camera.'
          });
          expect(unread()).toEqual({ count: 3, more: false, forYou: false });
          act(() => header().onSelect(1));
          expect(header().tabs[1]).toMatchObject({ badge: { text: '3' }, title: 'https://b/' });
          act(() => header().onSelect(0));
          tellPermissions(1, {});
          expect(header().tabs[1].badge).toMatchObject({ text: '3' });
        })

        it('starts the wait of the buttons when the tab is shown, not while it was hidden', () => {
          jest.useFakeTimers();
          const { load, header, tellPermissions } = setupTemp({ tabs: [{ url: 'https://b/', name: '' }] });
          load(0, 'https://a/');
          load(1, 'https://b/');
          tellPermissions(1, { question });
          act(() => { jest.advanceTimersByTime(5000); });

          act(() => header().onSelect(1));
          expect(screen.getByRole('button', { name: 'Allow' })).toBeDisabled();
          act(() => { jest.advanceTimersByTime(400); });
          expect(screen.getByRole('button', { name: 'Allow' })).toBeDisabled();
          act(() => { jest.advanceTimersByTime(200); });
          expect(screen.getByRole('button', { name: 'Allow' })).toBeEnabled();
          act(() => header().onSelect(0));
          act(() => { jest.advanceTimersByTime(100); });
          act(() => header().onSelect(1));
          expect(screen.getByRole('button', { name: 'Allow' })).toBeDisabled();
          jest.useRealTimers();
        })

        it('changes the decision of a tab that is not shown from its menu', async () => {
          const { load, item, menu, tellPermissions, widgetApi, header } = setupTemp({ tabs: [{ url: 'https://b/', name: '' }] });
          load(0, 'https://a/');
          load(1, 'https://b/');
          expect(item(1, 'Site permissions')).toBeUndefined();

          tellPermissions(1, { entries: [entry] });

          expect(labels(menu(1)).slice(0, 5)).toEqual(['Reload', 'Mute tab', 'Unread badge', 'Site permissions', 'separator']);
          expect(item(0, 'Site permissions')).toBeUndefined();
          await act(async () => { await item(1, 'Camera: blocked')?.submenu?.find(({ label }) => label === 'Allow')?.doAction?.(); });
          expect(widgetApi.sitePermissions.change).toHaveBeenCalledWith(2, entry, 'camera', 'allow');
          expect(header().active).toBe(0);
        })

        it('goes with the tab when it is moved or made fixed', async () => {
          const { load, link, header, item, pick, tellPermissions } = setupTemp({ tabs: [{ url: 'https://b/', name: '' }] });
          load(0, 'https://a/');
          load(1, 'https://b/');
          link(0, 'https://x/', true);
          load(2, 'https://x/');
          tellPermissions(1, { entries: [entry] });
          tellPermissions(2, { question });

          act(() => header().onMove(1, 0));
          expect(header().urls.slice(0, 2)).toEqual(['https://b/', 'https://a/']);
          expect([0, 1].map(idx => !!item(idx, 'Site permissions'))).toEqual([true, false]);
          await pick(2, 'Keep as a fixed tab');
          expect(header()).toMatchObject({ closable: [false, false, false] });
          expect(header().tabs[2].badge).toMatchObject({ text: '?' });
        })
      })

      describe('tab menu', () => {
        const labels = (items: MenuItem[]) => items.map(({ label, type }) => label ?? type);

        it('has no way to delete a fixed tab', () => {
          const { menu, header, load } = setupTemp({ tabs: [{ url: 'https://b/', name: '' }] });
          load(0, 'https://a/');

          expect(labels(menu(0))).toEqual([
            'Reload', 'Mute tab', 'Unread badge', 'separator', 'Open this page in a temporary tab', 'Rename…', 'Show', 'separator', 'Reopen closed temporary tab'
          ]);
          expect(labels([...menu(0)[6].submenu ?? []])).toEqual(['Page Title', 'Custom Name', 'Icon Only']);
          expect(header().closable).toEqual([false, false]);
        })

        it('closes or keeps a temporary tab, but gives it no name', () => {
          const { menu, link, load } = setupTemp();
          load(0, 'https://a/');
          link(0, 'https://x/');

          expect(labels(menu(1))).toEqual([
            'Reload', 'Mute tab', 'Unread badge', 'separator', 'Open this page in a temporary tab', 'Keep as a fixed tab', 'Close', 'separator', 'Reopen closed temporary tab'
          ]);
        })

        it('reloads and mutes the tab it was opened on, not the one that is shown', async () => {
          const { load, pick, item, header } = setupTemp({ tabs: [{ url: 'https://b/', name: '' }] });
          const first = load(0, 'https://a/') as unknown as Electron.WebviewTag;
          expect(item(1, 'Reload')).toMatchObject({ enabled: false });
          const second = load(1, 'https://b/') as unknown as Electron.WebviewTag;

          await pick(1, 'Reload');
          await pick(1, 'Mute tab');

          expect(second.reload).toHaveBeenCalledTimes(1);
          expect(second.setAudioMuted).toHaveBeenLastCalledWith(true);
          expect(first.reload).not.toHaveBeenCalled();
          expect(first.setAudioMuted).not.toHaveBeenCalledWith(true);
          expect(header().active).toBe(0);
          await pick(1, 'Unmute tab');
          expect(second.setAudioMuted).toHaveBeenLastCalledWith(false);
        })

        it('changes what a fixed tab shows', async () => {
          const { pick, item, getSettings } = setupTemp({ tabs: [{ url: 'https://b/', name: 'B' }] });
          expect(item(1, 'Custom Name')).toMatchObject({ checked: true });

          await pick(0, 'Icon Only');
          await pick(1, 'Page Title');

          expect(getSettings()).toMatchObject({ urlTitleMode: 'icon', tabs: [{ url: 'https://b/', name: 'B', titleMode: 'page' }] });
          expect(item(0, 'Icon Only')).toMatchObject({ checked: true });
          await pick(1, 'Custom Name');
          expect(getSettings().tabs[0]).toMatchObject({ name: 'B', titleMode: 'custom' });
        })

        it('renames a fixed tab in its place, and an empty name goes back to the page title', async () => {
          const { pick, header, getSettings } = setupTemp({ tabs: [{ url: 'https://b/', name: '' }] });
          await pick(1, 'Rename…');
          expect(header().tabs.map((tab: { rename?: unknown }) => !!tab.rename)).toEqual([false, true]);

          act(() => header().tabs[1].rename.onDone(' Mail '));
          expect(getSettings().tabs[0]).toMatchObject({ name: 'Mail', titleMode: 'custom' });
          expect(header().tabs[1]).toMatchObject({ label: 'Mail', rename: undefined });

          await pick(1, 'Rename…');
          act(() => header().tabs[1].rename.onDone(null));
          expect(getSettings().tabs[0].name).toBe('Mail');
          expect(header().tabs[1].rename).toBeUndefined();

          await pick(1, 'Rename…');
          act(() => header().tabs[1].rename.onDone(''));
          expect(getSettings().tabs[0]).toMatchObject({ name: '', titleMode: 'page' });
        })

        it('keeps Icon Only on a rename, and leaves it when the user picks Custom Name', async () => {
          const { pick, header, getSettings } = setupTemp({ urlTitleMode: 'icon', tabs: [{ url: 'https://b/', name: '', titleMode: 'icon' }] });
          await pick(0, 'Rename…');
          act(() => header().tabs[0].rename.onDone('Chat'));
          expect(getSettings()).toMatchObject({ urlName: 'Chat', urlTitleMode: 'icon' });

          await pick(1, 'Custom Name');
          expect(getSettings().tabs[0].titleMode).toBe('icon');
          act(() => header().tabs[1].rename.onDone('Mail'));
          expect(getSettings().tabs[0]).toMatchObject({ name: 'Mail', titleMode: 'custom' });
        })

        it('keeps a temporary tab in the background without leaving the shown page', async () => {
          const { load, link, pick, item, header, webviews, getSettings } = setupTemp({ tabs: [{ url: 'https://b/', name: '' }] });
          load(0, 'https://a/');
          link(0, 'https://x/', true);
          const temp = load(2, 'https://x/read');

          await pick(2, 'Keep as a fixed tab');

          expect(getSettings().tabs.map(({ url }) => url)).toEqual(['https://b/', 'https://x/read']);
          expect(header()).toMatchObject({ active: 0, closable: [false, false, false] });
          expect(webviews()[2]).toBe(temp);
          expect(item(0, 'Reopen closed temporary tab')).toMatchObject({ enabled: false });
        })

        it('does not keep a page that is a fixed tab already or is not on the web', () => {
          const { load, link, item } = setupTemp();
          load(0, 'https://a/');
          link(0, 'https://x/');
          expect(item(1, 'Keep as a fixed tab')).toMatchObject({ enabled: true });
          load(1, 'https://a/');
          expect(item(1, 'Keep as a fixed tab')).toMatchObject({ enabled: false });
          load(1, 'about:blank');
          expect(item(1, 'Keep as a fixed tab')).toMatchObject({ enabled: false });
        })

        it('brings back closed temporary tabs, the last one first, with the page they showed', async () => {
          const { load, link, pick, item, header, webviews, homeEnabled } = setupTemp({ tabs: [{ url: 'https://b/', name: '' }] });
          load(0, 'https://a/');
          link(0, 'https://x/');
          load(2, 'https://x/read');
          link(0, 'https://y/');
          await pick(3, 'Close');
          await pick(2, 'Close');
          expect(header().urls).toEqual(['https://a/', 'https://b/']);

          await pick(1, 'Reopen closed temporary tab');
          expect(header()).toMatchObject({ urls: ['https://a/', 'https://b/', 'https://x/read'], active: 2 });
          expect(webviews()[2]).toHaveAttribute('src', 'https://x/read');
          load(2, 'https://x/read');
          expect(homeEnabled()).toBe(true);

          await pick(0, 'Reopen closed temporary tab');
          expect(header().urls).toEqual(['https://a/', 'https://b/', 'https://x/read', 'https://y/']);
          expect(item(0, 'Reopen closed temporary tab')).toMatchObject({ enabled: false });
          act(() => header().onClose(3));
          expect(header().active).toBe(0);
        })

        it('remembers the last 10 closed tabs', async () => {
          const { load, link, item, pick, header } = setupTemp();
          load(0, 'https://a/');
          for (let i = 0; i < 11; i++) {
            link(0, `https://x/${i}`);
            act(() => header().onClose(1));
          }
          link(0, 'https://y/', true);
          for (let i = 0; i < 10; i++) {
            await pick(0, 'Reopen closed temporary tab');
          }
          expect(item(0, 'Reopen closed temporary tab')).toMatchObject({ enabled: false });
          expect(header().urls.slice(2)).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(i => `https://x/${i}`));
        })

        it('offers a closed tab in the page menu, for a widget whose tab bar is gone', () => {
          const { load, link, header, pageMenuLabels } = setupTemp();
          load(0, 'https://a/');
          expect(pageMenuLabels()).not.toContain('Reopen closed temporary tab');
          link(0, 'https://x/');
          act(() => header().onClose(1));

          expect(header()).toBe(false);
          expect(pageMenuLabels()).toContain('Reopen closed temporary tab');
        })
      })

      it('marks unread pages on the tabs whose title does not show it', () => {
        const { load, header } = setupTemp({
          urlTitleMode: 'icon',
          tabs: [{ url: 'https://b/', name: 'Chat' }, { url: 'https://c/', name: '' }, { url: 'https://d/', name: '', titleMode: 'custom' }]
        });
        [0, 1, 2, 3].forEach(i => load(i, `https://${i}/`, '(3) Page'));
        const badges = () => header().tabs.map((tab: { badge?: { text: string } }) => tab.badge?.text);

        expect(badges()).toEqual(['3', '3', undefined, undefined]);
        load(0, 'https://a/', '(4) Page');
        expect(badges()).toEqual(['4', '3', undefined, undefined]);
      })

      describe('unread total', () => {
        beforeEach(() => jest.useFakeTimers());
        afterEach(() => jest.useRealTimers());

        const total = (count: number, props = {}) => ({ count, more: false, forYou: false, ...props });
        const threeTabs = { tabs: [{ url: 'https://b/', name: '' }, { url: 'https://c/', name: '', titleMode: 'icon' as const }] };

        it('counts every tab, whatever it shows, and temporary ones', () => {
          const { load, link, unread } = setupTemp(threeTabs);
          load(0, 'https://a/', '(1) A');
          load(1, 'https://b/', '(2) B');
          load(2, 'https://c/', '! C');
          expect(unread()).toEqual(total(3, { forYou: true }));
          link(0, 'https://x/', true);
          load(3, 'https://x/', '(9+) X');
          expect(unread()).toEqual(total(12, { forYou: true, more: true }));
        })

        it('counts one app once per login, and the accounts of Gmail apart', () => {
          const { load, unread } = setupTemp({ url: 'https://n/1', tabs: ['https://n/2', 'https://n/1', 'https://m/1', 'https://m/2'].map(url => ({ url, name: '' })) });
          load(0, 'https://n/1', '(3) One');
          load(1, 'https://n/2', '(3) Two');
          expect(unread()).toEqual(total(3));
          load(2, 'https://n/1', '(4) Another login');
          expect(unread()).toEqual(total(7));
          load(3, 'https://m/1', 'Inbox (1) - a@x.y - Gmail');
          load(4, 'https://m/2', 'Inbox (1) - b@x.y - Gmail');
          expect(unread()).toEqual(total(9));
        })

        it('leaves out a tab whose badge is turned off, at once, and its own badge too', async () => {
          const { load, link, pick, item, header, unread, getSettings } = setupTemp(threeTabs);
          load(0, 'https://a/', '(1) A');
          load(2, 'https://c/', '(9+) C');
          expect(header().tabs[2].badge).toMatchObject({ text: '9+' });

          await pick(2, 'Unread badge');
          expect(unread()).toEqual(total(1));
          expect(header().tabs[2].badge).toBeUndefined();
          expect(item(2, 'Unread badge')).toMatchObject({ checked: false });
          expect(getSettings().tabs[1].hideUnread).toBe(true);

          act(() => header().onSelect(2));
          await pick(2, 'Open this page in a temporary tab');
          load(3, 'https://c/', '(9+) C');
          expect(item(3, 'Unread badge')).toMatchObject({ checked: false });
          link(2, 'https://other/', true);
          expect(item(4, 'Unread badge')).toMatchObject({ checked: true });
          await pick(3, 'Unread badge');
          expect(unread()).toEqual(total(10, { more: true }));
          expect(getSettings().tabs[1].hideUnread).toBeUndefined();

          await pick(3, 'Close');
          expect(unread()).toEqual(total(10, { more: true }));
          await pick(2, 'Unread badge');
          expect(unread()).toEqual(total(1));
        })

        it('turns a site off in all its tabs with the same login, and leaves another login on', async () => {
          const { load, pick, item, unread, getSettings } = setupTemp({ url: 'https://n/1', tabs: ['https://n/2', 'https://n/1'].map(url => ({ url, name: '' })) });
          load(0, 'https://n/1', '(9+) One');
          load(1, 'https://n/2', '(9+) Two');
          load(2, 'https://n/1', '(1) Another login');

          await pick(1, 'Unread badge');
          expect(unread()).toEqual(total(1));
          expect(getSettings()).toMatchObject({ urlHideUnread: true, tabs: [{ hideUnread: true }, { url: 'https://n/1' }] });
          expect(getSettings().tabs[1].hideUnread).toBeUndefined();
          await pick(0, 'Unread badge');
          expect(item(1, 'Unread badge')).toMatchObject({ checked: true });
          expect(unread()).toEqual(total(10, { more: true }));
        })

        it('turns the badge of a page off from its own menu when there is no tab bar', async () => {
          const { load, pageMenu, unread, getSettings } = setupTemp();
          load(0, 'https://a/', '(1) A');
          await act(async () => { await pageMenu().find(({ label }) => label === 'Unread badge')?.doAction?.(); });
          expect(unread()).toBeNull();
          expect(getSettings().urlHideUnread).toBe(true);
        })

        it('does not follow a title that blinks, on the tab or in the total, and drops a number that stays away', () => {
          const { load, setUnread, unread, header } = setupTemp({ urlTitleMode: 'icon', tabs: [{ url: 'https://mail/', name: '' }] });
          const pass = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
          load(0, 'https://a/', '(1) A');
          load(1, 'https://mail/', '(5) Mail');
          setUnread.mockClear();
          load(1, 'https://mail/', 'Mail');
          for (let i = 0; i < 4; i++) {
            load(0, 'https://a/', 'New message!');
            pass(800);
            expect(header().tabs[0].badge).toMatchObject({ text: '1' });
            load(0, 'https://a/', '(1) A');
            pass(800);
          }
          expect(setUnread.mock.calls).toEqual([[[expect.objectContaining({ count: 1 })]]]);

          load(0, 'https://a/', 'A');
          pass(1999);
          expect(unread()).toEqual(total(1));
          pass(1);
          expect(unread()).toBeNull();
          expect(header().tabs[0].badge).toBeUndefined();
        })

        it('goes down to the highest number of a blinking title', () => {
          const { load, unread } = setupTemp();
          load(0, 'https://a/', '(3) A');
          for (let i = 0; i < 4; i++) {
            load(0, 'https://a/', i % 2 ? '(1) A' : 'New message!');
            act(() => { jest.advanceTimersByTime(900); });
          }
          expect(unread()).toEqual(total(1));
        })

        it('keeps the number while the page loads again, but not for ever', () => {
          const { load, unread, webviews } = setupTemp();
          load(0, 'https://a/', '(1) A');
          const page = webviews()[0];
          const pass = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
          act(() => { page.dispatchEvent(new Event('did-start-loading')); });
          load(0, 'https://a/', 'A');
          pass(9000);
          expect(unread()).toEqual(total(1));
          act(() => { page.dispatchEvent(new Event('did-stop-loading')); });
          pass(1999);
          expect(unread()).toEqual(total(1));
          pass(1);
          expect(unread()).toBeNull();

          load(0, 'https://a/', '(1) A');
          act(() => { page.dispatchEvent(new Event('did-start-loading')); });
          load(0, 'https://a/', 'A');
          pass(10000);
          expect(unread()).toBeNull();
        })

        it('leaves nothing behind when the widget goes away', () => {
          const { load, unread, comp } = setupTemp();
          load(0, 'https://a/', '(1) A');
          expect(unread()).toEqual(total(1));
          comp.unmount();
          expect(unread()).toBeNull();
        })
      })
    })
    it('should move a tab, keeping the pages and the active tab', () => {
      const setHeaderTabs = jest.fn();
      let settings = fixtureSettings({ url: 'https://a/', tabs: [{ url: 'https://b/', name: '' }, { url: 'https://c/', name: '' }] });
      const updateSettings = jest.fn(update => { settings = update(settings); });
      const { comp, setSettings } = setupWebpageWidgetSut(settings, { mockWidgetApi: { setHeaderTabs, updateSettings } });
      const before = Array.from(comp.container.getElementsByTagName('webview'));

      act(() => setHeaderTabs.mock.lastCall[0].onMove(0, 2));
      setSettings(settings);

      expect(settings).toMatchObject({ url: 'https://b/', tabs: [{ url: 'https://c/' }, { url: 'https://a/' }] });
      expect(lastHeaderTabs(setHeaderTabs)?.active).toBe(2);
      expect(Array.from(comp.container.getElementsByTagName('webview'))).toEqual(before);
    })
    it('should follow the page title in page mode even when a name is saved', () => {
      const setHeaderTabs = jest.fn();
      setupWebpageWidgetSut(
        fixtureSettings({ url: 'https://a/', urlName: 'A', urlTitleMode: 'page', tabs: [{ url: 'https://b/', name: 'B' }] }),
        { mockWidgetApi: { setHeaderTabs } }
      );

      expect(setHeaderTabs).toHaveBeenLastCalledWith(expect.objectContaining({
        tabs: [expect.objectContaining({ label: 'a' }), expect.objectContaining({ label: 'B' })]
      }));
    })
    it('should pass which tabs show only their icon', () => {
      const setHeaderTabs = jest.fn();
      setupWebpageWidgetSut(
        fixtureSettings({ url: 'https://a/', urlTitleMode: 'icon', tabs: [{ url: 'https://b/', name: '' }, { url: 'https://c/', name: 'C', titleMode: 'icon' }] }),
        { mockWidgetApi: { setHeaderTabs } }
      );

      expect(setHeaderTabs).toHaveBeenLastCalledWith(expect.objectContaining({
        tabs: [expect.objectContaining({ iconOnly: true }), expect.objectContaining({ iconOnly: false }), expect.objectContaining({ iconOnly: true, label: 'C' })]
      }));
    })
    it('should label tabs with the url hostname until a page title is known', () => {
      const setHeaderTabs = jest.fn();
      setupWebpageWidgetSut(fixtureSettings({ url: 'https://first.host/path', tabs: [{ url: 'second.host', name: '' }] }), { mockWidgetApi: { setHeaderTabs } });

      const tabs = lastHeaderTabs(setHeaderTabs)?.tabs;
      expect(tabs?.[0].label).toBe('first.host');
      expect(tabs?.[1].label).toBe('second.host');
    })
    it('should label tabs with the custom name settings when set', () => {
      const setHeaderTabs = jest.fn();
      setupWebpageWidgetSut(
        fixtureSettings({ url: 'https://a/', urlName: 'First', tabs: [{ url: 'https://b/', name: 'Second' }] }),
        { mockWidgetApi: { setHeaderTabs } }
      );

      const tabs = lastHeaderTabs(setHeaderTabs)?.tabs;
      expect(tabs?.[0].label).toBe('First');
      expect(tabs?.[1].label).toBe('Second');
    })
    it('should keep page titles attached to their tab url when a middle tab is removed', () => {
      const setHeaderTabs = jest.fn();
      const { comp, setSettings } = setupWebpageWidgetSut(
        fixtureSettings({ url: 'https://a/', tabs: [{ url: 'https://b/', name: '' }, { url: 'https://c/', name: '' }] }),
        { mockWidgetApi: { setHeaderTabs } }
      );
      const webviews = comp.container.getElementsByTagName('webview');
      (webviews[1] as unknown as { getTitle: () => string }).getTitle = () => 'B Title';
      act(() => { webviews[1].dispatchEvent(new Event('page-title-updated')); });
      expect(lastHeaderTabs(setHeaderTabs)?.tabs[1].label).toBe('B Title');

      setSettings(fixtureSettings({ url: 'https://a/', tabs: [{ url: 'https://c/', name: '' }] }));

      expect(lastHeaderTabs(setHeaderTabs)?.tabs[1].label).toBe('c');
    })
    it('should keep webview elements in place when tabs are reordered', () => {
      const setHeaderTabs = jest.fn();
      const { comp, setSettings } = setupWebpageWidgetSut(
        fixtureSettings({ url: 'https://a/', tabs: [{ url: 'https://b/', name: '' }, { url: 'https://c/', name: '' }] }),
        { mockWidgetApi: { setHeaderTabs } }
      );
      const before = Array.from(comp.container.getElementsByTagName('webview'));

      setSettings(fixtureSettings({ url: 'https://a/', tabs: [{ url: 'https://c/', name: '' }, { url: 'https://b/', name: '' }] }));

      expect(Array.from(comp.container.getElementsByTagName('webview'))).toEqual(before);
      expect(lastHeaderTabs(setHeaderTabs)?.tabs.map(t => t.label)).toEqual(['a', 'c', 'b']);
      act(() => lastHeaderTabs(setHeaderTabs)?.onSelect(1));
      expect(before[2].parentElement).not.toHaveStyle({ visibility: 'hidden' });
    })
    it('should clamp the active tab when the tab list shrinks', () => {
      const setHeaderTabs = jest.fn();
      const { comp, setSettings } = setupWebpageWidgetSut(
        fixtureSettings({ url: 'https://a/', tabs: [{ url: 'https://b/', name: '' }, { url: 'https://c/', name: '' }] }),
        { mockWidgetApi: { setHeaderTabs } }
      );
      act(() => lastHeaderTabs(setHeaderTabs)?.onSelect(2));

      setSettings(fixtureSettings({ url: 'https://a/', tabs: [{ url: 'https://b/', name: '' }] }));

      expect(lastHeaderTabs(setHeaderTabs)?.tabs.length).toBe(2);
      expect(lastHeaderTabs(setHeaderTabs)?.active).toBe(1);
      expect(comp.container.getElementsByTagName('webview').length).toBe(2);
    })
    it('should save the selected tab to dataStorage and restore it on mount', async () => {
      const setHeaderTabs = jest.fn();
      const setJson = jest.fn();
      const getJson = jest.fn(async () => 1);
      const settings = fixtureSettings({ url: 'https://a/', tabs: [{ url: 'https://b/', name: '' }] });

      setupWebpageWidgetSut(settings, { mockWidgetApi: { setHeaderTabs, dataStorage: { getJson, setJson } } });
      expect(getJson).toHaveBeenCalledWith('activeTab');
      await waitFor(() => expect(lastHeaderTabs(setHeaderTabs)?.active).toBe(1));

      act(() => lastHeaderTabs(setHeaderTabs)?.onSelect(0));
      expect(setJson).toHaveBeenCalledWith('activeTab', 0);
    })

    it('should keep the picked tab and go on saving it when the stored tab cannot be read', async () => {
      const setHeaderTabs = jest.fn();
      const setJson = jest.fn();
      let failRead!: (error: Error) => void;
      const getJson = jest.fn(() => new Promise((_resolve, reject) => { failRead = reject; }));
      setupWebpageWidgetSut(fixtureSettings({ url: 'https://a/', tabs: [{ url: 'https://b/', name: '' }, { url: 'https://c/', name: '' }] }), {
        mockWidgetApi: { setHeaderTabs, dataStorage: { getJson, setJson } }
      });
      act(() => lastHeaderTabs(setHeaderTabs)?.onSelect(2));
      await act(async () => failRead(new Error('EBUSY')));
      expect(lastHeaderTabs(setHeaderTabs)?.active).toBe(2);
      act(() => lastHeaderTabs(setHeaderTabs)?.onSelect(1));
      expect(setJson.mock.calls).toEqual([['activeTab', 2], ['activeTab', 1]]);
    })
    it('should ignore a stored tab index that is not a whole number, so a tab stays visible', async () => {
      const setHeaderTabs = jest.fn();
      const getJson = jest.fn(async () => 1.5);
      const settings = fixtureSettings({ url: 'https://a/', tabs: [{ url: 'https://b/', name: '' }] });

      setupWebpageWidgetSut(settings, { mockWidgetApi: { setHeaderTabs, dataStorage: { getJson, setJson: jest.fn() } } });
      await act(async () => undefined);

      expect(lastHeaderTabs(setHeaderTabs)?.active).toBe(0);
    })
    it('should not apply the restored tab over a selection the user already made', async () => {
      const setHeaderTabs = jest.fn();
      let resolveRestore: (v: number) => void;
      const getJson = jest.fn(() => new Promise<number>(resolve => { resolveRestore = resolve; }));
      const settings = fixtureSettings({ url: 'https://a/', tabs: [{ url: 'https://b/', name: '' }, { url: 'https://c/', name: '' }] });

      setupWebpageWidgetSut(settings, { mockWidgetApi: { setHeaderTabs, dataStorage: { getJson, setJson: jest.fn() } } });
      act(() => lastHeaderTabs(setHeaderTabs)?.onSelect(2));
      await act(async () => { resolveRestore(1); });

      expect(lastHeaderTabs(setHeaderTabs)?.active).toBe(2);
    })
    it('should publish the tab favicon reported by its webview', () => {
      const setHeaderTabs = jest.fn();
      const { comp } = setupWebpageWidgetSut(
        fixtureSettings({ url: 'https://a/', tabs: [{ url: 'https://b/', name: '' }] }),
        { mockWidgetApi: { setHeaderTabs } }
      );
      const webviews = comp.container.getElementsByTagName('webview');

      const evt = new Event('page-favicon-updated') as Event & { favicons: string[] };
      evt.favicons = ['https://b/favicon.ico'];
      act(() => { webviews[1].dispatchEvent(evt); });

      expect(lastHeaderTabs(setHeaderTabs)?.tabs[1].icon).toBe('https://b/favicon.ico');
      expect(lastHeaderTabs(setHeaderTabs)?.tabs[0].icon).toBeUndefined();
    })
    it('should publish the tab loading state while its webview is loading', () => {
      const setHeaderTabs = jest.fn();
      const { comp } = setupWebpageWidgetSut(
        fixtureSettings({ url: 'https://a/', tabs: [{ url: 'https://b/', name: '' }] }),
        { mockWidgetApi: { setHeaderTabs } }
      );
      const webviews = comp.container.getElementsByTagName('webview');

      act(() => { webviews[1].dispatchEvent(new Event('did-start-loading')); });
      expect(lastHeaderTabs(setHeaderTabs)?.tabs[1].loading).toBe(true);
      expect(lastHeaderTabs(setHeaderTabs)?.tabs[0].loading).toBe(false);

      act(() => { webviews[1].dispatchEvent(new Event('did-stop-loading')); });
      expect(lastHeaderTabs(setHeaderTabs)?.tabs[1].loading).toBe(false);
    })
    it('should publish an audio icon while the tab plays media, and clear it when paused', () => {
      const setHeaderTabs = jest.fn();
      const { comp } = setupWebpageWidgetSut(
        fixtureSettings({ url: 'https://a/', tabs: [{ url: 'https://b/', name: '' }] }),
        { mockWidgetApi: { setHeaderTabs } }
      );
      const webviews = comp.container.getElementsByTagName('webview');

      expect(lastHeaderTabs(setHeaderTabs)?.tabs[1].audioIcon).toBeUndefined();

      act(() => { webviews[1].dispatchEvent(new Event('media-started-playing')); });
      expect(lastHeaderTabs(setHeaderTabs)?.tabs[1].audioIcon).toBeDefined();
      expect(lastHeaderTabs(setHeaderTabs)?.tabs[0].audioIcon).toBeUndefined();

      act(() => { webviews[1].dispatchEvent(new Event('media-paused')); });
      expect(lastHeaderTabs(setHeaderTabs)?.tabs[1].audioIcon).toBeUndefined();
    })
  })

  describe('auto-reload', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    function setupAutoReload(seconds: number) {
      const sut = setupWebpageWidgetSut(fixtureSettings({ url: 'https://x/', autoReload: seconds }));
      const reload = jest.fn();
      const wv = sut.webview as unknown as { reload: jest.Mock; isLoading: () => boolean };
      wv.reload = reload;
      wv.isLoading = () => false;
      return { ...sut, reload };
    }

    it('reloads every interval while the webview is not focused', () => {
      const { reload } = setupAutoReload(10);

      act(() => jest.advanceTimersByTime(10000));
      expect(reload).toHaveBeenCalledTimes(1);

      act(() => jest.advanceTimersByTime(10000));
      expect(reload).toHaveBeenCalledTimes(2);
    });

    it('does not reload while the webview is focused', () => {
      const { webview, reload } = setupAutoReload(10);

      act(() => { webview.dispatchEvent(new Event('focus')); });
      act(() => jest.advanceTimersByTime(30000));

      expect(reload).not.toHaveBeenCalled();
    });

    it('cancels a pending reload when the page is focused mid-countdown', () => {
      const { webview, reload } = setupAutoReload(10);

      act(() => jest.advanceTimersByTime(5000));
      act(() => { webview.dispatchEvent(new Event('focus')); });
      act(() => jest.advanceTimersByTime(10000));

      expect(reload).not.toHaveBeenCalled();
    });

    it('restarts the countdown from zero when focus leaves (blur)', () => {
      const { webview, reload } = setupAutoReload(10);

      act(() => { webview.dispatchEvent(new Event('focus')); });
      act(() => jest.advanceTimersByTime(30000));
      expect(reload).not.toHaveBeenCalled();

      act(() => { webview.dispatchEvent(new Event('blur')); });
      act(() => jest.advanceTimersByTime(9000));
      expect(reload).not.toHaveBeenCalled();
      act(() => jest.advanceTimersByTime(1000));
      expect(reload).toHaveBeenCalledTimes(1);
    });
  })
})
