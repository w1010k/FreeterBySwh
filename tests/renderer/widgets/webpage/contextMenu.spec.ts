/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createContextMenuFactory } from '@/widgets/webpage/contextMenu';
import { WidgetApi, WidgetMenuItem } from '@/widgets/appModules';

function setup() {
  const elWebview = {
    getWebContentsId: jest.fn(() => 7), getZoomFactor: jest.fn(() => 1), getURL: jest.fn(() => 'https://page.test/'),
    canGoBack: jest.fn(() => false), canGoForward: jest.fn(() => false)
  } as unknown as Electron.WebviewTag;
  const clipboard = { writeText: jest.fn(), writeBookmark: jest.fn(), copyImageAt: jest.fn() };
  const widgetApi = { clipboard } as unknown as WidgetApi;
  const factory = createContextMenuFactory(elWebview, widgetApi, 'https://home.test/', 0, false, jest.fn());
  return { factory, clipboard, elWebview, widgetApi };
}

const imageParams = {
  x: 10, y: 20, linkURL: '', srcURL: 'https://img.test/a.png', mediaType: 'image', isEditable: false, selectionText: '',
  editFlags: {}
};

describe('webpage context menu', () => {
  it('opens a web link in a temporary tab', async () => {
    const onOpenTempTab = jest.fn();
    const { elWebview, widgetApi } = setup();
    const labelsOf = (linkURL: string, open?: (url: string) => void) => {
      const factory = createContextMenuFactory(elWebview, widgetApi, 'https://home.test/', 0, false, jest.fn(), false, undefined, open);
      return factory('', { ...imageParams, mediaType: 'none', linkURL });
    };
    const find = (items: ReturnType<typeof labelsOf>) => items.find(item => item.label === 'Open link in temporary tab');

    await find(labelsOf('https://a.test/', onOpenTempTab))?.doAction?.();

    expect(onOpenTempTab).toHaveBeenCalledWith('https://a.test/');
    expect(find(labelsOf('mailto:a@b.c', onOpenTempTab))).toBeUndefined();
    expect(find(labelsOf('https://a.test/'))).toBeUndefined();
  })

  it('reopens a closed temporary tab only when there is one', async () => {
    const onReopenTab = jest.fn();
    const { elWebview, widgetApi, factory } = setup();
    const withClosed = createContextMenuFactory(elWebview, widgetApi, 'https://home.test/', 0, false, jest.fn(), false, undefined, undefined, onReopenTab);
    const find = (items: readonly WidgetMenuItem[]) => items.find(item => item.label === 'Reopen closed temporary tab');

    await find(withClosed('', undefined))?.doAction?.();

    expect(onReopenTab).toHaveBeenCalledTimes(1);
    expect(find(factory('', undefined))).toBeUndefined();
  })

  it('turns the unread badge on and off for a widget without a tab bar', async () => {
    const onToggle = jest.fn();
    const { elWebview, widgetApi, factory } = setup();
    const badge = { shown: true, onToggle };
    const withBadge = createContextMenuFactory(elWebview, widgetApi, 'https://home.test/', 0, false, jest.fn(), false, undefined, undefined, undefined, badge);
    const find = (items: readonly WidgetMenuItem[]) => items.find(item => item.label === 'Unread badge');

    expect(find(withBadge('', undefined))).toMatchObject({ type: 'checkbox', checked: true });
    await find(withBadge('', undefined))?.doAction?.();
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(find(factory('', undefined))).toBeUndefined();
  })

  it('keeps the tab, badge and permission items in one group', () => {
    const { elWebview, widgetApi } = setup();
    const badge = { shown: true, onToggle: jest.fn() };
    const permissions = [{ label: 'Site permissions' }];
    const fn = jest.fn();
    const all = createContextMenuFactory(elWebview, widgetApi, 'https://home.test/', 0, false, fn, false, fn, undefined, fn, badge, permissions);
    const labels = (all('', undefined) as readonly WidgetMenuItem[]).map(({ label, type }) => label ?? type);

    expect(labels.slice(labels.indexOf('Zoom') - 1, labels.indexOf('Open in web browser'))).toEqual([
      'separator', 'Zoom', 'Translate to Korean', 'Reopen closed temporary tab', 'Unread badge', 'Site permissions', 'separator'
    ]);
  })

  it('copies the image at the clicked point of the page from the image menu', async () => {
    const { factory, clipboard } = setup();

    const items = factory('', imageParams) as WidgetMenuItem[];
    const copy = items.find(i => i.label === 'Copy image');
    await copy!.doAction!();

    expect(items.map(i => i.label).slice(0, 3)).toEqual(['Save image as…', 'Copy image', 'Copy image address']);
    expect(clipboard.copyImageAt).toHaveBeenCalledWith(7, 10, 20);
  });
});
