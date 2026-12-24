/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { globalShortcut } from 'electron';
import { BrowserWindow } from '@/application/interfaces/browserWindow';
import { createGlobalShortcutProvider } from '@/infra/globalShortcut/globalShortcutProvider';

jest.mock('electron', () => ({
  globalShortcut: { register: jest.fn(), unregister: jest.fn(), unregisterAll: jest.fn() }
}));

const registerMock = globalShortcut.register as jest.Mock;
const unregisterMock = globalShortcut.unregister as jest.Mock;
const win = {} as BrowserWindow;

beforeEach(() => {
  registerMock.mockReset().mockReturnValue(true);
  unregisterMock.mockReset();
});

describe('globalShortcutProvider.setMainShortcut()', () => {
  it('replaces the previous shortcut', async () => {
    const provider = createGlobalShortcutProvider();
    expect(await provider.setMainShortcut('A', win)).toBe(true);
    expect(await provider.setMainShortcut('B', win)).toBe(true);
    expect(unregisterMock.mock.calls).toEqual([['A']]);
  });

  it('keeps the previous shortcut when the new one is taken by another app', async () => {
    const provider = createGlobalShortcutProvider();
    await provider.setMainShortcut('A', win);
    registerMock.mockReturnValue(false);
    expect(await provider.setMainShortcut('B', win)).toBe(false);
    expect(unregisterMock).not.toHaveBeenCalled();

    expect(await provider.setMainShortcut('A', win)).toBe(true);
    expect(registerMock).toHaveBeenCalledTimes(2);
  });

  it('reports an accelerator Electron cannot read as a failure', async () => {
    registerMock.mockImplementation(() => { throw new TypeError('conversion failure'); });
    expect(await createGlobalShortcutProvider().setMainShortcut('???', win)).toBe(false);
  });

  it('turns the shortcut off with an empty accelerator', async () => {
    const provider = createGlobalShortcutProvider();
    await provider.setMainShortcut('A', win);
    expect(await provider.setMainShortcut('', win)).toBe(true);
    expect(unregisterMock).toHaveBeenCalledWith('A');
    expect(registerMock).toHaveBeenCalledTimes(1);
  });
});
