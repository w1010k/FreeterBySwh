/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const mockShow = jest.fn();
const mockFromWebContents = jest.fn((): unknown => 'POPUP');
jest.mock('electron', () => ({
  BrowserWindow: { fromWebContents: () => mockFromWebContents() },
  dialog: { showMessageBox: (...args: unknown[]) => mockShow(...args) },
  webContents: { fromId: () => ({}) }
}), { virtual: true });

import { askInPopupWindow } from '@/infra/permissions/popupPermissionDialog';

const question = { id: 1, origin: 'https://a.test', topOrigin: 'https://a.test', kinds: ['camera'] as const };

describe('askInPopupWindow()', () => {
  let time = 0;
  const answerWith = (response: number, afterMs: number) => {
    jest.spyOn(Date, 'now').mockImplementation(() => time);
    mockShow.mockImplementation(async () => { time += afterMs; return { response }; });
    return askInPopupWindow(9, question, new AbortController().signal);
  };
  afterEach(() => { jest.restoreAllMocks(); mockFromWebContents.mockReturnValue('POPUP'); });

  it('asks over the popup, with "Not now" for Enter and Esc', async () => {
    expect(await answerWith(0, 600)).toBe('allow');
    expect(mockShow).toHaveBeenCalledWith('POPUP', expect.objectContaining({
      message: 'a.test wants to use your camera.', buttons: ['Allow', 'Block', 'Not now'], defaultId: 2, cancelId: 2
    }));
    expect(await answerWith(1, 600)).toBe('block');
    expect(await answerWith(2, 600)).toBe('dismiss');
  });

  it('does not take an answer that comes right after it opens', async () => {
    expect(await answerWith(0, 100)).toBe('dismiss');
    expect(await answerWith(1, 100)).toBe('dismiss');
  });

  it('refuses when the popup is gone', async () => {
    mockFromWebContents.mockReturnValue(null);
    expect(await answerWith(0, 600)).toBe('dismiss');
  });
});
