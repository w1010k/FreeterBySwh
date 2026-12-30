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
import { TRANSLATE_MUTATION_MARKER, translateApplyJs, translateCollectJs, translateRestoreJs } from '@/widgets/webpage/translate';
import { WEBPAGE_FIND_EVENT } from '@/widgets/webpage/findEvents';
import { WEBPAGE_NEW_TAB_EVENT } from '@/widgets/webpage/newTabEvents';
import { forgetTempTabs } from '@/widgets/webpage/tempTabs';
import { WEBPAGE_WINDOW_BLOCKED_EVENT } from '@/widgets/webpage/windowBlockedEvents';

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

    it('should publish no header tabs when tabs setting is empty', () => {
      const setHeaderTabs = jest.fn();
      setupWebpageWidgetSut(fixtureSettings({ url: 'https://a/', tabs: [] }), { mockWidgetApi: { setHeaderTabs } });

      expect(lastHeaderTabs(setHeaderTabs)).toBeNull();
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

      expect(lastHeaderTabs(setHeaderTabs)).toBeNull();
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

      function setupTemp(override: Partial<Settings> = {}) {
        const setHeaderTabs = jest.fn();
        const updateActionBar = jest.fn();
        const setJson = jest.fn(async () => undefined);
        let settings = fixtureSettings({ url: 'https://a/', openLinksInTab: true, ...override });
        const applied = { settings: (_settings: Settings): void => undefined };
        const updateSettings = jest.fn(update => {
          settings = update(settings);
          applied.settings(settings);
        });
        const exposeApi = jest.fn();
        const sut = setupWebpageWidgetSut(settings, {
          mockWidgetApi: { exposeApi, setHeaderTabs, updateActionBar, updateSettings, dataStorage: { getJson: async () => undefined, setJson } }
        });
        applied.settings = sut.setSettings;
        const webviews = () => Array.from(sut.comp.container.getElementsByTagName('webview'));
        const load = (idx: number, url: string) => {
          const el = webviews()[idx];
          Object.assign(el, {
            getWebContentsId: () => idx + 1,
            getURL: () => url,
            getTitle: () => url,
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
          return tabs && {
            ...tabs,
            urls: tabs.tabs.map((tab: { title: string }) => tab.title),
            closable: tabs.tabs.map((tab: { closable: boolean }) => tab.closable)
          };
        };
        const homeEnabled = () => updateActionBar.mock.lastCall[0].find(({ id }: ActionBarItem) => id === 'HOME').enabled;
        const addFixed = () => {
          act(() => { updateActionBar.mock.lastCall[0].find(({ id }: ActionBarItem) => id === 'ADD-TAB').doAction(); });
        };
        return { ...sut, webviews, load, link, header, homeEnabled, addFixed, getSettings: () => settings, setJson, exposeApi };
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

      it('stays on the page for a middle-click, and leaves the link to the web browser when the setting is off', () => {
        const { load, link, header } = setupTemp();
        load(0, 'https://a/');
        expect(link(0, 'https://x/', true)).toBe(true);
        expect(header()).toMatchObject({ urls: ['https://a/', 'https://x/'], active: 0 });
        forgetTempTabs('WIDGET-ID');

        const off = setupTemp({ openLinksInTab: false });
        off.load(0, 'https://a/');
        expect(off.link(4, 'https://x/')).toBe(false);
        expect(off.header()).toBeNull();
      })

      it('opens the current page with +, and does not close a fixed tab', () => {
        const { load, header } = setupTemp({ tabs: [{ url: 'https://b/', name: '' }] });
        load(0, 'https://a/deep');

        act(() => header().onAdd());
        expect(header()).toMatchObject({ urls: ['https://a/', 'https://b/', 'https://a/deep'], active: 2 });
        act(() => header().onClose(1));
        expect(header().urls).toHaveLength(3);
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
        expect(setupTemp().header()).toBeNull();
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
