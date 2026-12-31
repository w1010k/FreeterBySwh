/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { builtinActionsAfterCustom, builtinActionsBeforeCustom, createActionBarItems } from '@/widgets/webpage/actionBar';
import { WidgetApi } from '@/base/widgetApi';

function setupMocks(currentUrl = 'https://example.com/path?q=1', initialZoom = 1, isMac = false) {
  let zoom = initialZoom;
  const elWebview = {
    getURL: jest.fn(() => currentUrl),
    canGoBack: jest.fn(() => false),
    canGoForward: jest.fn(() => false),
    isLoading: jest.fn(() => false),
    stop: jest.fn(),
    reload: jest.fn(),
    getZoomFactor: jest.fn(() => zoom),
    setZoomFactor: jest.fn((factor: number) => { zoom = factor; }),
  } as unknown as Electron.WebviewTag;

  const clipboard = { writeText: jest.fn(), writeBookmark: jest.fn() };
  const shell = { openExternalUrl: jest.fn(), openApp: jest.fn(), openPath: jest.fn() };
  const process = { getProcessInfo: jest.fn(() => ({ isMac })) };
  const widgetApi = { clipboard, shell, process } as unknown as WidgetApi;

  return { elWebview, widgetApi, clipboard };
}

describe('Webpage action bar', () => {
  it('should include a COPY-URL item that writes the current URL to clipboard', async () => {
    const { elWebview, widgetApi, clipboard } = setupMocks('https://example.com/path?q=1');
    const items = createActionBarItems(elWebview, widgetApi, 'https://example.com', 0, false, () => undefined);

    const copyItem = items.find(item => item.id === 'COPY-URL');
    expect(copyItem).toBeDefined();
    expect(copyItem!.enabled).toBe(true);

    await copyItem!.doAction();
    expect(clipboard.writeText).toHaveBeenCalledWith('https://example.com/path?q=1');
  })

  it('should place COPY-URL immediately before OPEN-IN-BROWSER', () => {
    const { elWebview, widgetApi } = setupMocks();
    const items = createActionBarItems(elWebview, widgetApi, 'https://example.com', 0, false, () => undefined);

    const ids = items.map(item => item.id);
    const copyIdx = ids.indexOf('COPY-URL');
    const openIdx = ids.indexOf('OPEN-IN-BROWSER');

    expect(copyIdx).toBeGreaterThanOrEqual(0);
    expect(openIdx).toBe(copyIdx + 1);
  })

  it('should add a button per custom action with a non-empty js, running the js on click', async () => {
    const { elWebview, widgetApi } = setupMocks();
    const executeJavaScript = jest.fn(() => Promise.resolve());
    (elWebview as unknown as { executeJavaScript: jest.Mock }).executeJavaScript = executeJavaScript;

    const items = createActionBarItems(elWebview, widgetApi, 'https://example.com', 0, false, () => undefined, false, undefined, undefined, [
      { id: 'a1', name: 'Mark all read', js: 'markAllRead()' },
      { id: 'a2', name: 'Empty js is skipped', js: '  ' },
      { id: 'a3', name: '', js: 'doStuff()' }
    ]);

    const customItems = items.filter(item => item.id.startsWith('CUSTOM-ACTION-'));
    expect(customItems.map(item => item.id)).toEqual(['CUSTOM-ACTION-a1', 'CUSTOM-ACTION-a3']);
    expect(customItems[0].title).toBe('Mark all read');
    expect(customItems[1].title).toBe('Custom action 3');

    await customItems[0].doAction();
    expect(executeJavaScript).toHaveBeenCalledWith('markAllRead()');
  })

  it('should list every built-in button in the Actions setting, in the default order around the custom actions', () => {
    const { elWebview, widgetApi } = setupMocks();
    const items = createActionBarItems(
      elWebview,
      widgetApi,
      'https://example.com',
      30,
      false,
      () => undefined,
      false,
      () => undefined,
      () => undefined,
      [{ id: 'a1', name: 'A', js: 'a()' }],
      false,
      () => undefined,
      undefined,
      [],
      () => undefined,
      { isOpen: false, onToggle: () => undefined }
    );

    expect(items.map(item => item.id)).toEqual([
      ...builtinActionsBeforeCustom.map(info => info.id),
      'CUSTOM-ACTION-a1',
      ...builtinActionsAfterCustom.map(info => info.id)
    ]);
  })

  it.each([
    ['https://example.com/new', true],
    ['https://example.com/', false],
    ['about:blank', false],
  ])('should add the page %s as a tab: %s', async (pageUrl, enabled) => {
    const { elWebview, widgetApi } = setupMocks(pageUrl);
    const onAddTab = jest.fn();
    const items = createActionBarItems(
      elWebview,
      widgetApi,
      'https://example.com',
      0,
      false,
      () => undefined,
      false,
      undefined,
      undefined,
      [],
      false,
      undefined,
      undefined,
      ['other.com', 'example.com'],
      onAddTab
    );

    const item = items.find(({ id }) => id === 'ADD-TAB')!;
    expect(item.enabled).toBe(enabled);
    await item.doAction();
    expect(onAddTab).toHaveBeenCalledWith(pageUrl);
  })

  it('should hide and reorder the buttons per the saved layout', () => {
    const { elWebview, widgetApi } = setupMocks();
    const items = createActionBarItems(
      elWebview,
      widgetApi,
      'https://example.com',
      0,
      false,
      () => undefined,
      false,
      undefined,
      undefined,
      [{ id: 'a1', name: 'A', js: 'a()' }],
      false,
      undefined,
      { hidden: ['HOME', 'ZOOM-OUT'], order: ['CUSTOM-ACTION-a1', 'OPEN-IN-BROWSER'] }
    );

    expect(items.map(item => item.id)).toEqual([
      'CUSTOM-ACTION-a1', 'OPEN-IN-BROWSER', 'BACK', 'FORWARD', 'RELOAD', 'ZOOM-IN', 'COPY-URL'
    ]);
  })

  it('should return an empty array when the webview is null', () => {
    const { widgetApi } = setupMocks();
    const items = createActionBarItems(null, widgetApi, 'https://example.com', 0, false, () => undefined);

    expect(items).toHaveLength(0);
  })

  it('should place ZOOM-OUT and ZOOM-IN between RELOAD and COPY-URL in that order', () => {
    const { elWebview, widgetApi } = setupMocks();
    const items = createActionBarItems(elWebview, widgetApi, 'https://example.com', 0, false, () => undefined);

    const ids = items.map(item => item.id);
    expect(ids).toEqual([
      'HOME', 'BACK', 'FORWARD', 'RELOAD',
      'ZOOM-OUT', 'ZOOM-IN',
      'COPY-URL', 'OPEN-IN-BROWSER',
    ]);
  })

  it('should step the webview zoom up when ZOOM-IN is invoked', async () => {
    const { elWebview, widgetApi } = setupMocks('https://x', 1);
    const items = createActionBarItems(elWebview, widgetApi, 'https://x', 0, false, () => undefined);

    const zoomIn = items.find(item => item.id === 'ZOOM-IN');
    await zoomIn!.doAction();

    expect((elWebview as unknown as { setZoomFactor: jest.Mock }).setZoomFactor).toHaveBeenCalledWith(1.1);
  })

  it('should step the webview zoom down when ZOOM-OUT is invoked', async () => {
    const { elWebview, widgetApi } = setupMocks('https://x', 1);
    const items = createActionBarItems(elWebview, widgetApi, 'https://x', 0, false, () => undefined);

    const zoomOut = items.find(item => item.id === 'ZOOM-OUT');
    await zoomOut!.doAction();

    expect((elWebview as unknown as { setZoomFactor: jest.Mock }).setZoomFactor).toHaveBeenCalledWith(0.9);
  })

  it('should append keyboard shortcut hints to the relevant button titles (non-mac)', () => {
    const { elWebview, widgetApi } = setupMocks('https://x', 1, false);
    const items = createActionBarItems(elWebview, widgetApi, 'https://x', 0, false, () => undefined);

    const titleOf = (id: string) => items.find(item => item.id === id)!.title;
    expect(titleOf('HOME')).toBe('Go to start page (Alt+Home)');
    expect(titleOf('BACK')).toBe('Go Back (Alt+←)');
    expect(titleOf('FORWARD')).toBe('Go Forward (Alt+→)');
    expect(titleOf('RELOAD')).toBe('Reload this page (F5 · Ctrl+R)');
    expect(titleOf('ZOOM-OUT')).toBe('Zoom out (Ctrl+-)');
    expect(titleOf('ZOOM-IN')).toBe('Zoom in (Ctrl++)');
    expect(titleOf('OPEN-IN-BROWSER')).toBe('Open in web browser (Ctrl+T)');
  })

  it('should use the Cmd modifier in shortcut hints on macOS', () => {
    const { elWebview, widgetApi } = setupMocks('https://x', 1, true);
    const items = createActionBarItems(elWebview, widgetApi, 'https://x', 0, false, () => undefined);

    const titleOf = (id: string) => items.find(item => item.id === id)!.title;
    expect(titleOf('RELOAD')).toBe('Reload this page (F5 · Cmd+R)');
    expect(titleOf('ZOOM-IN')).toBe('Zoom in (Cmd++)');
    expect(titleOf('OPEN-IN-BROWSER')).toBe('Open in web browser (Cmd+T)');
  })

  it('should leave buttons without a bound shortcut unannotated', () => {
    const { elWebview, widgetApi } = setupMocks('https://x', 1, false);
    const items = createActionBarItems(elWebview, widgetApi, 'https://x', 0, false, () => undefined);

    const titleOf = (id: string) => items.find(item => item.id === id)!.title;
    expect(titleOf('COPY-URL')).toBe('Copy current address');
  })

  it('should not include a MUTE item when no mute toggle is provided', () => {
    const { elWebview, widgetApi } = setupMocks();
    const items = createActionBarItems(elWebview, widgetApi, 'https://example.com', 0, false, () => undefined);

    expect(items.find(item => item.id === 'MUTE')).toBeUndefined();
  })

  it('should include a MUTE item right after ZOOM-IN (before COPY-URL) when a mute toggle is provided', () => {
    const { elWebview, widgetApi } = setupMocks();
    const items = createActionBarItems(elWebview, widgetApi, 'https://example.com', 0, false, () => undefined, false, () => undefined);

    const ids = items.map(item => item.id);
    expect(ids).toEqual([
      'HOME', 'BACK', 'FORWARD', 'RELOAD',
      'ZOOM-OUT', 'ZOOM-IN', 'MUTE',
      'COPY-URL', 'OPEN-IN-BROWSER',
    ]);
  })

  it('should label the MUTE item per current state and call the toggle when invoked', async () => {
    const onToggleMute = jest.fn();
    const { elWebview, widgetApi } = setupMocks();

    const notMuted = createActionBarItems(elWebview, widgetApi, 'https://x', 0, false, () => undefined, false, onToggleMute);
    const muteItem = notMuted.find(item => item.id === 'MUTE')!;
    expect(muteItem.title).toBe('Mute audio');

    await muteItem.doAction();
    expect(onToggleMute).toHaveBeenCalledTimes(1);

    const muted = createActionBarItems(elWebview, widgetApi, 'https://x', 0, false, () => undefined, true, onToggleMute);
    expect(muted.find(item => item.id === 'MUTE')!.title).toBe('Unmute audio');
  })

  it('should not include a FIND item when no find handler is provided', () => {
    const { elWebview, widgetApi } = setupMocks();
    const items = createActionBarItems(elWebview, widgetApi, 'https://example.com', 0, false, () => undefined);

    expect(items.find(item => item.id === 'FIND')).toBeUndefined();
  })

  it('should include FIND (with Ctrl+F hint) before MUTE when both handlers are provided', async () => {
    const onFind = jest.fn();
    const { elWebview, widgetApi } = setupMocks('https://x', 1, false);
    const items = createActionBarItems(elWebview, widgetApi, 'https://x', 0, false, () => undefined, false, () => undefined, onFind);

    const ids = items.map(item => item.id);
    expect(ids).toEqual([
      'HOME', 'BACK', 'FORWARD', 'RELOAD',
      'ZOOM-OUT', 'ZOOM-IN', 'FIND', 'MUTE',
      'COPY-URL', 'OPEN-IN-BROWSER',
    ]);

    const findItem = items.find(item => item.id === 'FIND')!;
    expect(findItem.title).toBe('Find in page (Ctrl+F)');

    await findItem.doAction();
    expect(onFind).toHaveBeenCalledTimes(1);
  })

  it('should include TRANSLATE after FIND only when a translate toggle is provided, pressed while translated', async () => {
    const onToggleTranslate = jest.fn();
    const noop = () => undefined;
    const { elWebview, widgetApi } = setupMocks();
    const make = (translated: boolean, toggle?: () => void) =>
      createActionBarItems(elWebview, widgetApi, 'https://x', 0, false, noop, false, noop, noop, [], translated, toggle);
    expect(make(false).find(item => item.id === 'TRANSLATE')).toBeUndefined();

    const items = make(false, onToggleTranslate);
    const ids = items.map(item => item.id);
    expect(ids.indexOf('TRANSLATE')).toBe(ids.indexOf('FIND') + 1);
    const translateItem = items.find(item => item.id === 'TRANSLATE')!;
    expect(translateItem.title).toBe('Translate to Korean');
    expect(translateItem.pressed).toBe(false);
    await translateItem.doAction();
    expect(onToggleTranslate).toHaveBeenCalledTimes(1);

    const translated = make(true, onToggleTranslate).find(item => item.id === 'TRANSLATE')!;
    expect(translated.pressed).toBe(true);
    expect(translated.title).toBe('Translate to Korean');
  })

  it('should reset zoom to 100% and reload when RELOAD is invoked', async () => {
    const { elWebview, widgetApi } = setupMocks('https://x', 2);
    const items = createActionBarItems(elWebview, widgetApi, 'https://x', 0, false, () => undefined);

    const reload = items.find(item => item.id === 'RELOAD');
    await reload!.doAction();

    const webviewMock = elWebview as unknown as { setZoomFactor: jest.Mock; reload: jest.Mock };
    expect(webviewMock.setZoomFactor).toHaveBeenCalledWith(1);
    expect(webviewMock.reload).toHaveBeenCalledTimes(1);
  })
})
